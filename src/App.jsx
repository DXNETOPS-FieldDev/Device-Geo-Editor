import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import 'leaflet/dist/leaflet.css'
import { fetchAllDevices } from './api/odata.js'
import { fetchDeviceCoords, saveDeviceCoords } from './api/da.js'
import { geocodeAddress } from './api/geocode.js'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow })

const debug = new URLSearchParams(window.location.search).get('debug') === '1'

export default function App() {
  const [devices, setDevices]   = useState(null)
  const [loadErr, setLoadErr]   = useState(null)
  const [search, setSearch]     = useState('')
  const [selected, setSelected] = useState(null)
  const [lat, setLat]           = useState('')
  const [lon, setLon]           = useState('')
  const [loc, setLoc]           = useState('')
  const [saving, setSaving]     = useState(false)
  const [saveMsg, setSaveMsg]   = useState(null)
  const [coordsLoading, setCoordsLoading] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const clearMsgTimer = useRef(null)
  const mapContainerRef = useRef(null)
  const mapRef          = useRef(null)
  const markerRef       = useRef(null)

  useEffect(() => {
    fetchAllDevices(debug).then(setDevices).catch((e) => setLoadErr(e.message))
  }, [])

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return
    const map = L.map(mapContainerRef.current, { zoomControl: true }).setView([20, 0], 2)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://openstreetmap.org">OpenStreetMap</a>',
      maxZoom: 18,
    }).addTo(map)
    mapRef.current = map
    return () => { map.remove(); mapRef.current = null; markerRef.current = null }
  }, [])

  function flyMapTo(latNum, lonNum) {
    const map = mapRef.current
    if (!map || !Number.isFinite(latNum) || !Number.isFinite(lonNum)) return
    map.invalidateSize()
    map.setView([latNum, lonNum], 12)
    if (markerRef.current) {
      markerRef.current.setLatLng([latNum, lonNum])
    } else {
      markerRef.current = L.marker([latNum, lonNum], { draggable: true }).addTo(map)
      markerRef.current.on('dragend', () => {
        const pos = markerRef.current.getLatLng()
        setLat(pos.lat.toFixed(6))
        setLon(pos.lng.toFixed(6))
      })
    }
  }

  function selectDevice(device) {
    setSelected(device)
    setSaveMsg(null)
    if (clearMsgTimer.current) clearTimeout(clearMsgTimer.current)
    if (debug) {
      const lt = device.latitude ?? ''; const ln = device.longitude ?? ''
      setLat(lt); setLon(ln); setLoc(device.location ?? '')
      flyMapTo(parseFloat(lt), parseFloat(ln))
      return
    }
    setCoordsLoading(true)
    fetchDeviceCoords(device.id)
      .then(({ latitude, longitude, locationDesc }) => {
        const lt = latitude ?? ''; const ln = longitude ?? ''
        setLat(lt); setLon(ln)
        setLoc(locationDesc ?? device.location ?? '')
        flyMapTo(parseFloat(lt), parseFloat(ln))
      })
      .catch(() => {
        const lt = device.latitude ?? ''; const ln = device.longitude ?? ''
        setLat(lt); setLon(ln); setLoc(device.location ?? '')
        flyMapTo(parseFloat(lt), parseFloat(ln))
      })
      .finally(() => setCoordsLoading(false))
  }

  function handleGeocode() {
    if (!loc.trim()) return
    setGeocoding(true)
    geocodeAddress(loc.trim())
      .then(({ lat: lt, lon: ln }) => {
        const latStr = lt.toFixed(6)
        const lonStr = ln.toFixed(6)
        setLat(latStr); setLon(lonStr)
        flyMapTo(lt, ln)
      })
      .catch((e) => setSaveMsg({ ok: false, text: e.message }))
      .finally(() => setGeocoding(false))
  }

  function handleSave() {
    const latNum = parseFloat(lat)
    const lonNum = parseFloat(lon)
    if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
      setSaveMsg({ ok: false, text: 'Latitude must be between −90 and 90.' }); return
    }
    if (!Number.isFinite(lonNum) || lonNum < -180 || lonNum > 180) {
      setSaveMsg({ ok: false, text: 'Longitude must be between −180 and 180.' }); return
    }
    setSaving(true); setSaveMsg(null)
    saveDeviceCoords(selected.id, latNum, lonNum, loc.trim() || null)
      .then(() => {
        setSaveMsg({ ok: true, text: `Saved — ${loc.trim() || '(no location)'} · ${latNum}, ${lonNum}` })
        clearMsgTimer.current = setTimeout(() => setSaveMsg(null), 6000)
      })
      .catch((e) => setSaveMsg({ ok: false, text: e.message }))
      .finally(() => setSaving(false))
  }

  const filtered = (devices ?? []).filter(
    (d) =>
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      d.ip.includes(search) ||
      d.location.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="geo-app">
      <header className="geo-header">
        <h1 className="geo-title">Device Geo Editor</h1>
        {devices && (
          <>
            <span className="geo-title-separator" />
            <span className="geo-title-sub">{devices.length} devices</span>
          </>
        )}
        {debug && <span className="geo-debug-badge">debug</span>}
      </header>

      <div className="geo-body">
        {/* ── Left: device list ── */}
        <div className="geo-list-panel">
          <div className="geo-search-wrap">
            <input
              className="geo-search"
              type="search"
              placeholder="Search name, IP, or location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loadErr && <p className="geo-error-banner">{loadErr}</p>}
          {!loadErr && devices === null && <p className="geo-hint" style={{ padding: '10px 12px' }}>Loading…</p>}
          {!loadErr && devices !== null && filtered.length === 0 && (
            <p className="geo-hint" style={{ padding: '10px 12px' }}>No devices match.</p>
          )}

          <ul className="geo-list">
            {filtered.map((d) => (
              <li
                key={d.id}
                className={`geo-list-item${selected?.id === d.id ? ' selected' : ''}`}
                onClick={() => selectDevice(d)}
              >
                <span className={`geo-item-dot${d.location ? ' has-location' : ' no-location'}`} title={d.location ? `Location: ${d.location}` : 'No location set'} />
                <span className="geo-item-text">
                  <span className="geo-item-name">{d.name}</span>
                  <span className="geo-item-ip">{d.ip || '—'}</span>
                </span>
              </li>
            ))}
          </ul>

          {devices && (
            <p className="geo-count">
              {filtered.length === devices.length
                ? `${devices.length} devices`
                : `${filtered.length} of ${devices.length}`}
            </p>
          )}
        </div>

        {/* ── Right: detail + editor + map ── */}
        <div className="geo-detail-panel">
          {!selected && (
            <div className="geo-empty">
              <div className="geo-empty-icon">📡</div>
              <p className="geo-empty-title">Select a device</p>
              <p className="geo-empty-sub">Choose a device from the list to view and edit its geographic coordinates.</p>
            </div>
          )}

          {selected && (
            <>
              {/* Device Info */}
              <div className="geo-card">
                <div className="geo-card-header">
                  <h2 className="geo-card-title">Device Info</h2>
                </div>
                <div className="geo-card-body">
                  <div className="geo-info-grid">
                    <span className="geo-info-label">Name</span>
                    <span className="geo-info-value">{selected.name}</span>
                    <span className="geo-info-label">ID</span>
                    <span className="geo-info-value mono">{selected.id}</span>
                    <span className="geo-info-label">IP Address</span>
                    <span className="geo-info-value mono">{selected.ip || '—'}</span>
                    <span className="geo-info-label">Location</span>
                    <span className="geo-info-value">{selected.location || <span style={{ color: 'var(--text-muted)' }}>Not set</span>}</span>
                  </div>
                </div>
              </div>

              {/* Location & Coordinates */}
              <div className="geo-card">
                <div className="geo-card-header">
                  <h2 className="geo-card-title">Location &amp; Coordinates</h2>
                </div>
                <div className="geo-card-body">
                  {coordsLoading
                    ? <p className="geo-hint">Loading current coordinates…</p>
                    : (
                      <div className="geo-form">
                        {/* City / Location */}
                        <div className="geo-field">
                          <label className="geo-field-label">City / Location</label>
                          <div className="geo-input-row">
                            <div className="geo-input-group geo-input-wide">
                              <input
                                className="geo-input"
                                type="text"
                                placeholder="e.g. Atlanta, GA"
                                value={loc}
                                onChange={(e) => setLoc(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleGeocode()}
                              />
                            </div>
                            <button
                              className="geo-btn-secondary"
                              onClick={handleGeocode}
                              disabled={geocoding || !loc.trim()}
                              title="Look up coordinates from this location name"
                            >
                              {geocoding ? '…' : '↗ Lookup'}
                            </button>
                          </div>
                          <span className="geo-field-hint">Stored as LocationDesc in the DA · press Enter or click Lookup to geocode</span>
                        </div>

                        {/* Lat / Lon in a row */}
                        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                          <div className="geo-field">
                            <label className="geo-field-label">Latitude</label>
                            <div className="geo-input-group">
                              <input
                                className="geo-input mono"
                                type="number"
                                step="any"
                                min="-90"
                                max="90"
                                placeholder="0.000000"
                                value={lat}
                                onChange={(e) => setLat(e.target.value)}
                                style={{ width: '140px' }}
                              />
                              <span className="geo-input-unit">°N/S</span>
                            </div>
                            <span className="geo-field-hint">−90 to 90</span>
                          </div>
                          <div className="geo-field">
                            <label className="geo-field-label">Longitude</label>
                            <div className="geo-input-group">
                              <input
                                className="geo-input mono"
                                type="number"
                                step="any"
                                min="-180"
                                max="180"
                                placeholder="0.000000"
                                value={lon}
                                onChange={(e) => setLon(e.target.value)}
                                style={{ width: '140px' }}
                              />
                              <span className="geo-input-unit">°E/W</span>
                            </div>
                            <span className="geo-field-hint">−180 to 180</span>
                          </div>
                        </div>

                        <div className="geo-form-actions">
                          <button className="geo-btn-primary" onClick={handleSave} disabled={saving}>
                            {saving ? 'Saving…' : '✓ Save Location'}
                          </button>
                          {saveMsg && (
                            <div className={`geo-status ${saveMsg.ok ? 'ok' : 'err'}`}>
                              <span className="geo-status-icon">{saveMsg.ok ? '✓' : '✕'}</span>
                              {saveMsg.text}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            </>
          )}

          {/* Map — always in DOM */}
          <div className={`geo-card geo-card-map${selected ? '' : ' geo-hidden'}`}>
            <div className="geo-card-header">
              <h2 className="geo-card-title">Map Preview</h2>
              <span className="geo-map-hint">drag pin to adjust coordinates</span>
            </div>
            <div ref={mapContainerRef} className="geo-map" />
          </div>
        </div>
      </div>
    </div>
  )
}
