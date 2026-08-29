<%--
  Same-origin proxy: App View → DA REST /rest/devices/<ID>
  Supports GET (read current lat/lon) and PUT (save new lat/lon).

  PUT is sent as POST + ?_method=PUT because the Portal blocks PUT on JSP files.

  Config lives in da-proxy.properties (sibling file, not shipped in the zip):
    da.base.url=https://<your-da-host>/
    da.user=<user>
    da.password=<pass>   (auto-rewritten to {obfuscated}<base64> on first request)
    da.ssl.verify=false  (set true in production when using a trusted cert)
--%>
<%@ page import="java.io.*,java.net.*,java.util.*,java.util.regex.*" %>
<%@ page import="javax.net.ssl.*,java.security.cert.X509Certificate" %>
<%!
    private static final String PROPS_FILENAME   = "da-proxy.properties";
    private static final String OBFUSCATED_PREFIX = "{obfuscated}";

    // SSRF guard — only /rest/devices/<numeric-id>
    private static final Pattern ALLOWED_PATH =
        Pattern.compile("^rest/devices/\\d+$");
    private static final Set<String> ALLOWED_METHODS =
        new HashSet<>(Arrays.asList("GET", "PUT"));

    private static final Object CONFIG_LOCK = new Object();
    private static volatile boolean configLoaded = false;
    private static String daBase;
    private static String authHeader;
    private static SSLSocketFactory permissiveSslFactory;
    private static HostnameVerifier permissiveHostnameVerifier;

    private static void loadConfigIfNeeded(File propsFile) throws IOException {
        if (configLoaded) return;
        synchronized (CONFIG_LOCK) {
            if (configLoaded) return;
            Properties props = new Properties();
            try (InputStream in = new FileInputStream(propsFile)) {
                props.load(in);
            }
            daBase   = require(props, "da.base.url");
            String user    = require(props, "da.user");
            String rawPass = require(props, "da.password");
            boolean verifySsl = Boolean.parseBoolean(
                props.getProperty("da.ssl.verify", "true").trim());

            String password;
            boolean needsRewrite;
            if (rawPass.startsWith(OBFUSCATED_PREFIX)) {
                String encoded = rawPass.substring(OBFUSCATED_PREFIX.length());
                password = new String(Base64.getDecoder().decode(encoded), "UTF-8");
                needsRewrite = false;
            } else {
                password = rawPass;
                needsRewrite = true;
            }
            authHeader = "Basic " + Base64.getEncoder().encodeToString(
                (user + ":" + password).getBytes("UTF-8"));

            if (!verifySsl) {
                buildPermissiveSsl();
            }
            if (needsRewrite) {
                String encoded = Base64.getEncoder().encodeToString(
                    password.getBytes("UTF-8"));
                try {
                    rewritePasswordLine(propsFile, OBFUSCATED_PREFIX + encoded);
                } catch (Exception e) {
                    System.err.println("da-proxy: could not obfuscate password in "
                        + propsFile + " (" + e.getMessage()
                        + "); continuing with in-memory value");
                }
            }
            configLoaded = true;
        }
    }

    private static String require(Properties props, String key) {
        String v = props.getProperty(key);
        if (v == null || v.trim().isEmpty())
            throw new IllegalStateException("Missing required property: " + key);
        return v.trim();
    }

    private static void buildPermissiveSsl() {
        try {
            TrustManager[] trustAll = new TrustManager[]{
                new X509TrustManager() {
                    public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                    public void checkClientTrusted(X509Certificate[] c, String t) {}
                    public void checkServerTrusted(X509Certificate[] c, String t) {}
                }
            };
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, trustAll, new java.security.SecureRandom());
            permissiveSslFactory = ctx.getSocketFactory();
            permissiveHostnameVerifier = (h, s) -> true;
        } catch (Exception e) {
            permissiveSslFactory = null;
            permissiveHostnameVerifier = null;
        }
    }

    private static void rewritePasswordLine(File propsFile, String newValue)
            throws IOException {
        File tmp = new File(propsFile.getParentFile(), propsFile.getName() + ".tmp");
        List<String> lines = new ArrayList<>();
        try (BufferedReader r = new BufferedReader(
                new InputStreamReader(new FileInputStream(propsFile), "UTF-8"))) {
            String line;
            while ((line = r.readLine()) != null) {
                String t = line.trim();
                if (t.startsWith("da.password=") || t.startsWith("da.password "))
                    lines.add("da.password=" + newValue);
                else
                    lines.add(line);
            }
        }
        try (BufferedWriter w = new BufferedWriter(
                new OutputStreamWriter(new FileOutputStream(tmp), "UTF-8"))) {
            for (String line : lines) { w.write(line); w.newLine(); }
        }
        java.nio.file.Files.move(tmp.toPath(), propsFile.toPath(),
            java.nio.file.StandardCopyOption.REPLACE_EXISTING);
    }
%>
<%
    response.setHeader("Cache-Control", "no-store");

    String ctxPath = request.getContextPath();
    String reqUri  = request.getRequestURI();
    String relPath = reqUri.startsWith(ctxPath) ? reqUri.substring(ctxPath.length()) : reqUri;

    // ?diag=1 — 200 plaintext diagnostics, no upstream call. Strip before final ship.
    if ("1".equals(request.getParameter("diag"))) {
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType("text/plain");
        java.io.PrintWriter w = response.getWriter();
        w.println("=== da-proxy diagnostics ===");
        w.println("java.version="  + System.getProperty("java.version"));
        w.println("server="        + application.getServerInfo());
        w.println("requestURI="    + reqUri);
        w.println("contextPath="   + ctxPath);
        w.println("relPath="       + relPath);
        String rp = application.getRealPath(relPath);
        w.println("getRealPath="   + rp);
        if (rp != null) {
            File jspDir = new File(rp).getParentFile();
            File props  = new File(jspDir, PROPS_FILENAME);
            w.println("propsFile="       + props);
            w.println("propsFile.exists=" + props.exists());
            if (props.exists()) {
                w.println("propsFile.canRead="  + props.canRead());
                w.println("propsFile.canWrite=" + props.canWrite());
            }
        }
        w.println("configLoaded=" + configLoaded);
        if (configLoaded) {
            w.println("daBase="     + daBase);
            w.println("authHeader=Basic <" + (authHeader != null
                ? (authHeader.length() - "Basic ".length()) : 0) + " encoded chars>");
        }
        return;
    }

    // Load config
    try {
        String jspReal = application.getRealPath(relPath);
        if (jspReal == null) throw new IOException("Cannot resolve real path: " + relPath);
        File propsFile = new File(new File(jspReal).getParentFile(), PROPS_FILENAME);
        loadConfigIfNeeded(propsFile);
    } catch (Exception e) {
        application.log("da-proxy: config load failed", e);
        response.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
        response.setContentType("text/plain");
        response.getWriter().write("Proxy misconfigured: " + e.getMessage());
        return;
    }

    // Support POST + ?_method=PUT override for portals that block PUT on JSP files
    String method = request.getMethod();
    String methodOverride = request.getParameter("_method");
    if ("POST".equals(method) && methodOverride != null
            && ALLOWED_METHODS.contains(methodOverride.toUpperCase())) {
        method = methodOverride.toUpperCase();
    }
    if (!ALLOWED_METHODS.contains(method)) {
        response.setStatus(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
        return;
    }

    String path = request.getParameter("path");
    if (path == null || !ALLOWED_PATH.matcher(path).matches()) {
        response.setStatus(HttpServletResponse.SC_BAD_REQUEST);
        response.setContentType("text/plain");
        response.getWriter().write("Invalid or missing 'path' parameter");
        return;
    }

    String targetUrl = daBase + path;

    HttpURLConnection conn = null;
    try {
        URL url = new URL(targetUrl);
        conn = (HttpURLConnection) url.openConnection();
        if (conn instanceof HttpsURLConnection && permissiveSslFactory != null) {
            HttpsURLConnection https = (HttpsURLConnection) conn;
            https.setSSLSocketFactory(permissiveSslFactory);
            https.setHostnameVerifier(permissiveHostnameVerifier);
        }
        conn.setRequestMethod(method);
        conn.setRequestProperty("Authorization", authHeader);
        conn.setRequestProperty("Accept", "application/xml");

        if ("PUT".equals(method)) {
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/xml");
            try (InputStream in = request.getInputStream();
                 OutputStream upOut = conn.getOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) upOut.write(buf, 0, n);
            }
        }

        int status = conn.getResponseCode();
        response.setStatus(status);
        String respCT = conn.getHeaderField("Content-Type");
        if (respCT != null) response.setContentType(respCT);

        InputStream src = (status >= 200 && status < 400)
            ? conn.getInputStream() : conn.getErrorStream();
        if (src != null) {
            try (OutputStream clientOut = response.getOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = src.read(buf)) != -1) clientOut.write(buf, 0, n);
            } finally {
                src.close();
            }
        }
    } catch (Exception e) {
        application.log("da-proxy: upstream call failed", e);
        response.setStatus(HttpServletResponse.SC_BAD_GATEWAY);
        response.setContentType("text/plain");
        response.getWriter().write("Proxy error: " + e.getMessage());
    } finally {
        if (conn != null) conn.disconnect();
    }
%>
