/**
 * DA REST calls via the same-origin da-proxy.jsp.
 *
 * GET  ./da-proxy.jsp?path=rest/devices/<id>  → current lat/long XML
 * PUT  ./da-proxy.jsp?path=rest/devices/<id>  → save lat/long, returns <success/>
 *
 * The JSP's SSRF guard only allows path matching ^rest/devices/\d+$.
 */

function proxyUrl(deviceId) {
  return `./da-proxy.jsp?path=rest/devices/${deviceId}`
}

function parseGeoFields(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml')
  const lat = doc.getElementsByTagName('Latitude')[0]?.textContent ?? ''
  const lon = doc.getElementsByTagName('Longitude')[0]?.textContent ?? ''
  const loc = doc.getElementsByTagName('LocationDesc')[0]?.textContent ?? ''
  return {
    latitude: lat !== '' ? Number(lat) : null,
    longitude: lon !== '' ? Number(lon) : null,
    locationDesc: loc || null,
  }
}

/**
 * Fetch current Latitude, Longitude, and LocationDesc for a device from the DA REST API.
 */
export async function fetchDeviceCoords(deviceId) {
  const res = await fetch(proxyUrl(deviceId), { headers: { Accept: 'application/xml' } })
  if (!res.ok) throw new Error(`DA GET failed: HTTP ${res.status}`)
  return parseGeoFields(await res.text())
}

/**
 * Save Latitude, Longitude, and LocationDesc for a device via DA REST PUT.
 * Sent as POST + ?_method=PUT to work around portals that block PUT on JSP files.
 * Throws on non-2xx response.
 */
export async function saveDeviceCoords(deviceId, latitude, longitude, locationDesc) {
  const locXml = locationDesc ? `<LocationDesc>${locationDesc}</LocationDesc>` : ''
  const body =
    `<Device version="1.0.0">` +
    `<Latitude>${latitude}</Latitude>` +
    `<Longitude>${longitude}</Longitude>` +
    locXml +
    `</Device>`
  const res = await fetch(`${proxyUrl(deviceId)}&_method=PUT`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml', Accept: 'application/xml' },
    body,
  })
  if (!res.ok) throw new Error(`DA save failed: HTTP ${res.status}`)
}
