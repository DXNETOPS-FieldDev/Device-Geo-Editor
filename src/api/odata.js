/**
 * Fetch all devices from PC OData4.
 * Same-origin relative path — no proxy needed; portal session auth is inherited.
 * Debug mode reads sample-data.json (no portal required).
 */
const ODATA_URL =
  '/pc/odata4/api/devices' +
  '?$select=ID,Name,PrimaryIPAddress,Location,Latitude,Longitude' +
  '&$top=500'

export async function fetchAllDevices(debug) {
  const url = debug ? './sample-data.json' : ODATA_URL
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`OData4 request failed: HTTP ${res.status}`)
  const json = await res.json()
  return (json.value ?? [])
    .map((d) => ({
      id: d.ID,
      name: d.Name ?? '',
      ip: d.PrimaryIPAddress ?? '',
      location: d.Location ?? '',
      latitude: d.Latitude ?? null,
      longitude: d.Longitude ?? null,
    }))
    .filter((d) => d.name)
    .sort((a, b) => a.name.localeCompare(b.name))
}
