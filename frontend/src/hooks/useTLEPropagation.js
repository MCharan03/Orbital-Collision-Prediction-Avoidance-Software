import { useState, useEffect, useRef } from 'react';
import * as satellite from 'satellite.js';


/**
 * useTLEPropagation
 * Fetches raw TLE data from the backend once, parses satrecs,
 * and returns a map of norad_id → satrec for client-side frame propagation.
 */
export function useTLEPropagation(group = 'stations') {
  const [satrecs, setSatrecs] = useState({}); // { norad_id: { satrec, name } }
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    fetch(`/api/tles?group=${group}&limit=300`)
      .then(r => r.json())
      .then(data => {
        if (cancelled || data.status !== 'success') return;
        const map = {};
        for (const tle of data.tles) {
          try {
            const satrec = satellite.twoline2satrec(tle.line1, tle.line2);
            if (satrec && !satrec.error) {
              map[tle.norad_id] = { satrec, name: tle.name };
            }
          } catch (_) { /* skip bad TLEs */ }
        }
        setSatrecs(map);
      })
      .catch(console.error)
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [group]);

  return { satrecs, loading };
}

/**
 * propagateTLE
 * Given a satrec and a Date, returns {x,y,z} in Earth-radius units (1 = 6371km).
 * Coordinate system matches Three.js: Y-up.
 */
export function propagateTLE(satrec, date) {
  try {
    const pv = satellite.propagate(satrec, date);
    if (!pv || !pv.position) return null;

    const gmst = satellite.gstime(date);
    const geo = satellite.eciToGeodetic(pv.position, gmst);

    const lat = satellite.degreesLat(geo.latitude);
    const lon = satellite.degreesLong(geo.longitude);
    const altKm = geo.height; // km above surface

    // Radius in scene units: Earth radius = 1, altitude scales proportionally
    const R = 1 + altKm / 6371;

    const phi   = (90 - lat)  * (Math.PI / 180);
    const theta = (lon + 180) * (Math.PI / 180);

    return {
      x: -R * Math.sin(phi) * Math.cos(theta),
      y:  R * Math.cos(phi),
      z:  R * Math.sin(phi) * Math.sin(theta),
      lat,
      lon,
      alt: altKm,
    };
  } catch (_) {
    return null;
  }
}
