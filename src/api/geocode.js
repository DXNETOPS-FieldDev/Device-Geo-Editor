/**
 * Geocode an address string via the same-origin Nominatim proxy.
 * Returns { lat, lon, displayName } or throws if nothing found.
 */
export async function geocodeAddress(query) {
  const res = await fetch(`./geo-proxy.jsp?q=${encodeURIComponent(query)}`, {
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`Geocode proxy error: HTTP ${res.status}`)
  const data = await res.json()
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`No results found for "${query}"`)
  }
  return {
    lat: parseFloat(data[0].lat),
    lon: parseFloat(data[0].lon),
    displayName: data[0].display_name,
  }
}
