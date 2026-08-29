<%--
  Same-origin geocoding proxy → Nominatim (OpenStreetMap).
  Usage: GET ./geo-proxy.jsp?q=Atlanta%2C+GA
  Returns JSON array from Nominatim (limit 1 result).
  No credentials required — Nominatim is a public API.
  We must send a User-Agent per Nominatim usage policy.
--%>
<%@ page import="java.io.*,java.net.*" %>
<%
    response.setHeader("Cache-Control", "no-store");

    String q = request.getParameter("q");
    if (q == null || q.trim().isEmpty()) {
        response.setStatus(HttpServletResponse.SC_BAD_REQUEST);
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"Missing q parameter\"}");
        return;
    }

    String targetUrl = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q="
        + URLEncoder.encode(q.trim(), "UTF-8");

    HttpURLConnection conn = null;
    try {
        URL url = new URL(targetUrl);
        conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(8000);
        conn.setRequestProperty("User-Agent", "DX-NetOps-DeviceGeoEditor/1.0");
        conn.setRequestProperty("Accept", "application/json");

        int status = conn.getResponseCode();
        response.setStatus(status);
        response.setContentType("application/json");

        InputStream src = (status < 400) ? conn.getInputStream() : conn.getErrorStream();
        if (src != null) {
            try (OutputStream os = response.getOutputStream()) {
                byte[] buf = new byte[4096];
                int n;
                while ((n = src.read(buf)) != -1) os.write(buf, 0, n);
            } finally {
                src.close();
            }
        }
    } catch (Exception e) {
        application.log("geo-proxy: geocode failed", e);
        response.setStatus(HttpServletResponse.SC_BAD_GATEWAY);
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"" + e.getMessage() + "\"}");
    } finally {
        if (conn != null) conn.disconnect();
    }
%>
