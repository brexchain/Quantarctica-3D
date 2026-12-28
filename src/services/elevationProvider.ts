import { sampleTerrain } from '../data/antarcticaData';
import { R_DISC, clamp, lerp } from '../data/polarMath';

export type ElevationSourceKind = 'procedural' | 'grid' | 'rema' | 'bedmachine';

export interface ElevationSample {
  iceSurfaceM: number;
  bedrockM: number;
  bathymetryM: number;
  iceThicknessM: number;
  isLand: boolean;
  isIceShelf: boolean;
  source: ElevationSourceKind;
}

export interface ElevationGridManifest {
  id: string;
  source: Exclude<ElevationSourceKind, 'procedural'>;
  url: string;
  resX: number;
  resZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  encoding: 'float32' | 'int16';
  scale?: number;
  offset?: number;
  layer: 'iceSurfaceM' | 'bedrockM' | 'bathymetryM';
}

export interface LoadedElevationGrid {
  manifest: ElevationGridManifest;
  values: Float32Array;
}

const loadedGrids = new Map<string, LoadedElevationGrid>();

function decodeGridBuffer(
  buffer: ArrayBuffer,
  manifest: ElevationGridManifest
): Float32Array | null {
  const expectedCount = manifest.resX * manifest.resZ;
  if (expectedCount <= 0) return null;

  if (manifest.encoding === 'float32') {
    if (buffer.byteLength < expectedCount * 4) return null;
    return new Float32Array(buffer, 0, expectedCount).slice();
  }

  if (buffer.byteLength < expectedCount * 2) return null;
  const raw = new Int16Array(buffer, 0, expectedCount);
  const scale = manifest.scale ?? 1;
  const offset = manifest.offset ?? 0;
  const out = new Float32Array(expectedCount);
  for (let i = 0; i < expectedCount; i++) {
    out[i] = raw[i] * scale + offset;
  }
  return out;
}

function sampleLoadedGridBilinear(
  grid: LoadedElevationGrid,
  x: number,
  z: number
): number | null {
  const { minX, maxX, minZ, maxZ, resX, resZ } = grid.manifest;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return null;

  const fx = clamp(((x - minX) / Math.max(1e-6, maxX - minX)) * (resX - 1), 0, resX - 1.001);
  const fz = clamp(((z - minZ) / Math.max(1e-6, maxZ - minZ)) * (resZ - 1), 0, resZ - 1.001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const i00 = iz * resX + ix;
  const vals = grid.values;
  const v00 = vals[i00];
  const v10 = vals[i00 + 1];
  const v01 = vals[i00 + resX];
  const v11 = vals[i00 + resX + 1];
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), tz);
}

/**
 * Optional static DEM/relief loader so real REMA / BedMachine binary grids
 * can be dropped into /public/data/ without rewriting any 3D scene code.
 * Gracefully falls back to the procedural polar terrain model on any failure.
 */
export async function loadElevationGrid(
  manifest: ElevationGridManifest
): Promise<LoadedElevationGrid | null> {
  const cached = loadedGrids.get(manifest.id);
  if (cached) return cached;

  try {
    const res = await fetch(manifest.url);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const values = decodeGridBuffer(buffer, manifest);
    if (!values) return null;
    const entry: LoadedElevationGrid = { manifest, values };
    loadedGrids.set(manifest.id, entry);
    return entry;
  } catch {
    return null;
  }
}

export function registerElevationGrid(entry: LoadedElevationGrid): void {
  loadedGrids.set(entry.manifest.id, entry);
}

export function clearLoadedElevationGrids(): void {
  loadedGrids.clear();
}

export function getActiveElevationSource(): ElevationSourceKind {
  for (const grid of loadedGrids.values()) {
    return grid.manifest.source;
  }
  return 'procedural';
}

/**
 * Unified elevation lookup combining any loaded external DEM/BedMachine grids
 * with bilinear interpolation and automatic fallback to procedural polar terrain.
 */
export function sampleElevationAt(x: number, z: number): ElevationSample {
  const base = sampleTerrain(x, z);
  let iceSurfaceM = base.iceSurfaceM;
  let bedrockM = base.bedrockM;
  let bathymetryM = base.bathymetryM;
  let source: ElevationSourceKind = 'procedural';

  for (const grid of loadedGrids.values()) {
    const val = sampleLoadedGridBilinear(grid, x, z);
    if (val === null || !Number.isFinite(val)) continue;
    if (grid.manifest.layer === 'iceSurfaceM') iceSurfaceM = val;
    if (grid.manifest.layer === 'bedrockM') bedrockM = val;
    if (grid.manifest.layer === 'bathymetryM') bathymetryM = val;
    source = grid.manifest.source;
  }

  return {
    iceSurfaceM,
    bedrockM,
    bathymetryM,
    iceThicknessM: Math.max(0, iceSurfaceM - bedrockM),
    isLand: base.isLand,
    isIceShelf: base.isIceShelf,
    source,
  };
}

/**
 * Helper to bake the active terrain layer into a compact Float32Array grid
 * covering Antarctica's polar disc [-R_DISC..+R_DISC].
 */
export function bakeElevationLayerFloat32(
  res = 128,
  layer: ElevationGridManifest['layer'] = 'bedrockM'
): Float32Array {
  const out = new Float32Array(res * res);
  for (let iz = 0; iz < res; iz++) {
    const z = ((iz / (res - 1)) * 2 - 1) * R_DISC;
    for (let ix = 0; ix < res; ix++) {
      const x = ((ix / (res - 1)) * 2 - 1) * R_DISC;
      const s = sampleTerrain(x, z);
      out[iz * res + ix] = s[layer];
    }
  }
  return out;
}
