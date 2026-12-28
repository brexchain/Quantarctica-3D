import { ALPINE_TRACKS, type AlpineTrackSpec } from './alpineTracks';
import { RESEARCH_STATIONS } from './antarcticaData';
import type { WalkNearbyStation } from '../types';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dPhi = (lat2 - lat1) * DEG2RAD;
  const dLam = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dPhi * 0.5) * Math.sin(dPhi * 0.5) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLam * 0.5) * Math.sin(dLam * 0.5);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Forward true compass bearing (0° = N, 90° = E, 180° = S, 270° = W) from point 1 to point 2.
 */
export function initialBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dLam = (lon2 - lon1) * DEG2RAD;
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  return ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
}

export function getNearbyStations(
  originLat: number,
  originLon: number,
  excludeStationId: string,
  count = 8,
  originElevationM?: number
): WalkNearbyStation[] {
  const originElev =
    originElevationM ??
    RESEARCH_STATIONS.find((s) => s.id === excludeStationId)?.elevationM ??
    0;
  const items: WalkNearbyStation[] = [];
  for (const st of RESEARCH_STATIONS) {
    if (st.id === excludeStationId) continue;
    const distanceKm = haversineDistanceKm(originLat, originLon, st.lat, st.lon);
    const bearingDeg = initialBearingDeg(originLat, originLon, st.lat, st.lon);
    const track = ALPINE_TRACKS.find((t) => t.stationId === st.id);
    items.push({
      id: st.id,
      name: st.name,
      shortName: st.shortName,
      country: st.country,
      lat: st.lat,
      lon: st.lon,
      elevationM: st.elevationM,
      elevDiffM: st.elevationM - originElev,
      type: st.type,
      distanceKm,
      bearingDeg,
      alpineTrackId: track ? track.id : null,
    });
  }
  items.sort((a, b) => a.distanceKm - b.distanceKm);
  return items.slice(0, count);
}

export function findAlpineTrackForStation(stationId: string): AlpineTrackSpec | null {
  return ALPINE_TRACKS.find((t) => t.stationId === stationId) ?? null;
}

export function findNearestAlpineTrack(lat: number, lon: number): {
  track: AlpineTrackSpec;
  distanceKm: number;
} {
  let best = ALPINE_TRACKS[0];
  let bestDist = Infinity;
  for (const t of ALPINE_TRACKS) {
    const d = haversineDistanceKm(lat, lon, t.dropLat, t.dropLon);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return { track: best, distanceKm: bestDist };
}

export function cardinalFromDeg(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function formatDistanceKm(distKm: number): string {
  if (distKm < 1) return `${Math.max(100, Math.round(distKm * 1000))} m`;
  if (distKm < 10) return `${distKm.toFixed(1)} km`;
  return `${Math.round(distKm).toLocaleString()} km`;
}

export function formatElevDiffM(elevDiffM: number): string {
  const rounded = Math.round(elevDiffM);
  if (Math.abs(rounded) < 5) return 'Level';
  if (rounded < 0) return `▼${Math.abs(rounded).toLocaleString()}m`;
  return `▲+${rounded.toLocaleString()}m`;
}
