# Device Geo Editor — App View for DX NetOps Portal

An App View that lets operators view and edit the geographic coordinates of managed devices directly from the NetOps Portal — no manual lat/lon lookup needed.

---

## Features

- **Device list** with search by name, IP, or location — dot indicators show which devices already have coordinates set
- **Geocoder** — type a city or address and click Lookup to resolve it to lat/lon via OpenStreetMap Nominatim
- **Interactive map** — a draggable pin lets you fine-tune placement; drag it to adjust the coordinates before saving
- **One-click save** — writes Latitude, Longitude, and LocationDesc back to the DA REST API
- **Debug mode** — append `?debug=1` to load sample data without hitting the portal at all

![Device Geo Editor](docs/screenshot.png)

---

## Prerequisites

- A NetOps Portal admin account with access to **Administration → Configuration Settings → App Deployment**
- SSH access to the Portal server to configure the DA proxy
- Access to a DX NetOps Data Aggregator (DA) with REST WebServices enabled

---

## Download

Go to **[this repository's latest release](../../releases/latest)** and download `device-geo-editor.zip` — that's the pre-built package ready to upload.

> **Do not deploy source directly.** GitHub's "Code → Download ZIP" gives you source code that has not been built and will not run as an App View.

---

## Install

### Step 1 — Allow .jsp and .properties files *(one-time)*

The Portal's App Deployment page validates every file against an extension allowlist. Open:

```
<PC_HOME>/PC/webapps/pc/WEB-INF/cfg/portal.console.properties
```

Find `appDeploymentExtensionWhitelist` and append `,jsp,example` if not already present. Restart the console service:

```bash
sudo systemctl restart caperfcenter_console
```

### Step 2 — Upload the zip

**Administration → Configuration Settings → App Deployment** → select `device-geo-editor.zip` → **Add**.

### Step 3 — Verify

```bash
ls <PC_HOME>/PC/webapps/pc/apps/user/device-geo-editor/
```

Expect `index.html`, `appConfig.properties`, `da-proxy.jsp`, `da-proxy.properties.example`, `geo-proxy.jsp`, `sample-data.json`, and an `assets/` folder.

---

## Configure

All environment-specific values go into `da-proxy.properties` in the deployed folder — **no rebuild required**.

```bash
ssh <user>@<portal-host>
cd <PC_HOME>/PC/webapps/pc/apps/user/device-geo-editor
cp da-proxy.properties.example da-proxy.properties
chmod 600 da-proxy.properties
```

Edit `da-proxy.properties` and fill in your DA host, username, and password:

```properties
da.base.url=https://<your-da-host>:<port>/
da.user=<portal-username>
da.password=<portal-password>
da.ssl.verify=false   # set true if your DA has a valid trusted certificate
```

`da.base.url` is the same address and port used to reach the DA web interface — for example, `https://da.example.com:8443/`. The port varies by customer configuration.

Restart the console service so the JSP picks up the new file:

```bash
sudo systemctl restart caperfcenter_console
```

> If `da.ssl.verify=false` and you later switch to a trusted cert, change the value to `true` and restart again.

---

## Run

1. Open or create a **dashboard** in the NetOps Portal (any context).
2. **Edit → Add App View → Device Geo Editor → Save**.
3. Select a device from the list on the left, type a city in the Location field, click **Lookup**, then **Save Location**.

**Smoke test:** append `?debug=1` to the App View URL to load sample devices without hitting the DA. If debug mode renders a populated list but the live app is blank, the issue is in `da-proxy.properties` — re-check the values and restart the console service.

---

## Data Sources

| Source | Used for |
|---|---|
| [OpenStreetMap / Nominatim](https://nominatim.openstreetmap.org/) | Address-to-coordinate geocoding |
| [OpenStreetMap tile layer](https://www.openstreetmap.org/copyright) | Map tiles (attribution shown in map corner) |
