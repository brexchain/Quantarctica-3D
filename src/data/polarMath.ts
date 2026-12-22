/**
 * South Polar Stereographic projection helpers (Quantarctica / EPSG:3031 orientation).
 *
 * Coordinate convention in Three.js XZ plane:
 * - South Pole (90°S) is at (0, 0)
 * - Outer disc radius R_DISC = 10.0 corresponds to MIN_LAT = -54° (54°S)
 * - Prime Meridian (0° lon) points toward -Z (top of screen when looking down)
 * - 90°E points toward +X (right)
 * - 90°W points toward -X (left)
 * - 180° (Ross Sea / Date Line) points toward +Z (bottom)
 */

export const R_DISC = 10.0;
export const MIN_LAT = -54.0; // Outer circle boundary (54°S)
const TAN_MAX = Math.tan(((90.0 + MIN_LAT) * Math.PI) / 360.0); // tan(18°)
const SCALE = R_DISC / TAN_MAX;

export const DEG2RAD = Math.PI / 180.0;
export const RAD2DEG = 180.0 / Math.PI;

export function latLonToXZ(lat: number, lon: number): [number, number] {
  const clampedLat = Math.max(-90, Math.min(-40, lat));
  const r = SCALE * Math.tan(((90.0 + clampedLat) * Math.PI) / 360.0);
  const rad = lon * DEG2RAD;
  const x = r * Math.sin(rad);
  const z = -r * Math.cos(rad);
  return [x, z];
}

/**
 * Unclamped South Polar Stereographic projection used for surrounding continents
 * (e.g. Southern Africa, Madagascar, latitude context arcs up to ~10°S).
 */
export function latLonToXZUnclamped(lat: number, lon: number): [number, number] {
  const safeLat = Math.max(-90, Math.min(20, lat));
  const r = SCALE * Math.tan(((90.0 + safeLat) * Math.PI) / 360.0);
  const rad = lon * DEG2RAD;
  return [r * Math.sin(rad), -r * Math.cos(rad)];
}

export function xzToLatLon(x: number, z: number): [number, number] {
  const r = Math.hypot(x, z);
  const colatDeg = 2.0 * Math.atan(r / SCALE) * RAD2DEG;
  const lat = -90.0 + colatDeg;
  const lon = Math.atan2(x, -z) * RAD2DEG;
  return [lat, lon];
}

export function formatLatLon(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(2)}°${lat <= 0 ? 'S' : 'N'}`;
  const lonAbs = Math.abs(lon);
  const lonDir = lon === 0 || lonAbs === 180 ? '' : lon > 0 ? 'E' : 'W';
  return `${latStr} · ${lonAbs.toFixed(2)}°${lonDir}`;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function hash2(ix: number, iy: number): number {
  const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uy = fy * fy * (3.0 - 2.0 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise2D(x * freq, y * freq) * 2.0 - 1.0);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return value / norm;
}

export function ridgedNoise2D(x: number, y: number, octaves = 3): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(valueNoise2D(x * freq, y * freq) * 2.0 - 1.0);
    value += amp * n * n;
    norm += amp;
    freq *= 2.1;
    amp *= 0.5;
  }
  return value / norm;
}

/**
 * Ray-casting point-in-polygon check in 2D XZ space.
 */
export function pointInPolygon(x: number, z: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Minimum squared distance from point (x, z) to polygon boundary segments.
 */
export function distToPolygonEdge(x: number, z: number, poly: Array<[number, number]>): number {
  let minDistSq = Infinity;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = poly[j][0];
    const az = poly[j][1];
    const bx = poly[i][0];
    const bz = poly[i][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 1e-12 ? ((x - ax) * dx + (z - az) * dz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + t * dx;
    const pz = az + t * dz;
    const ex = x - px;
    const ez = z - pz;
    const dSq = ex * ex + ez * ez;
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}

/**
 * Signed distance to closed polygon (positive inside, negative outside).
 */
export function signedDistToPolygon(x: number, z: number, poly: Array<[number, number]>): number {
  const d = distToPolygonEdge(x, z, poly);
  return pointInPolygon(x, z, poly) ? d : -d;
}
