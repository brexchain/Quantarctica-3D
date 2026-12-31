import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ALPINE_TRACKS } from '../data/alpineTracks';
import {
  ICE_SHELVES,
  RESEARCH_STATIONS,
  sampleTerrain,
} from '../data/antarcticaData';
import { latLonToXZ } from '../data/polarMath';
import { getNearbyStations, formatDistanceKm, formatElevDiffM, cardinalFromDeg } from '../data/nearbyStations';
import { getWalkStationBlueprint } from '../data/stationWalkData';
import { isSoftwareWebGL } from '../utils/webglInfo';
import type {
  ProjectedAtlasStationHud,
  ProjectedContinentHud,
  ProjectedNearbyStationHud,
  StationWeather,
  WalkEyePreset,
  WalkFrameHudSnapshot,
  WalkNearbyStation,
  WalkStationBlueprint,
  WalkStationId,
  WalkStopSpec,
  WalkStructureSpec,
  WalkTelemetry,
} from '../types';
import {
  buildDistantContinentsGroup,
  type ContinentLandmarkMeta,
} from './distantContinents';
import { buildSculptedExplorerRig, type SculptedExplorerRig } from './explorerMesh';

export type AtmospherePreset =
  | 'live'
  | 'clear-day'
  | 'alpenglow'
  | 'blizzard'
  | 'polar-night';

export interface WalkContextMenuPayload {
  clientX: number;
  clientY: number;
  groundXM: number;
  groundZM: number;
  groundElevM: number;
  onGround: boolean;
  hitLandmark: {
    id: string;
    name: string;
    category: string;
    nearbyStationId?: string;
    alpineTrackId?: string;
  } | null;
}

export interface StationWalkCallbacks {
  onTelemetry: (telemetry: WalkTelemetry) => void;
  onHudFrame?: (snapshot: WalkFrameHudSnapshot) => void;
  onContextMenu?: (payload: WalkContextMenuPayload) => void;
  onSelectContinentStation?: (stationId: string) => void;
  onFootstep?: (intensity: number) => void;
  onAudioEnv?: (env: { windSpeedMs: number; shelterFactor: number; turbineProximity: number }) => void;
  onContextLost?: () => void;
}

interface LandmarkMeta {
  id: string;
  name: string;
  category: string;
  dimensionsLabel: string;
  xM: number;
  zM: number;
  summary: string;
  nearbyStationId?: string;
  alpineTrackId?: string;
  switchStationImmediate?: boolean;
}

interface NearbyBeaconMeta {
  station: WalkNearbyStation;
  anchorWorld: THREE.Vector3;
}

interface AtlasStationMeta {
  id: string;
  shortName: string;
  name: string;
  country: string;
  elevationM: number;
  hasTrack: boolean;
  trackChapter: number | null;
  isCurrent: boolean;
  anchorWorld: THREE.Vector3;
}

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface CircleCollider {
  xM: number;
  zM: number;
  radiusM: number;
}

const EYE_PRESET_HEIGHTS: Record<WalkEyePreset, number> = {
  'walk-2m': 2.0,
  'chase-behind': 1.65,
  'catwalk-6m': 6.0,
  'aerial-45m': 45.0,
  overhead: 14.0,
};

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number): number {
  return (
    valueNoise2D(x, z) * 0.56 +
    valueNoise2D(x * 2.13 + 7.1, z * 2.13 - 3.4) * 0.29 +
    valueNoise2D(x * 4.7 - 2.3, z * 4.7 + 9.2) * 0.15
  );
}

function ridged2D(x: number, z: number): number {
  const n1 = 1 - Math.abs(valueNoise2D(x, z) * 2 - 1);
  const n2 = 1 - Math.abs(valueNoise2D(x * 2.25 + 4.7, z * 2.25 - 3.1) * 2 - 1);
  return n1 * n1 * 0.65 + n2 * n2 * 0.35;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export const DEFAULT_RELIEF_EXAGGERATION = 1.0;
export const MAX_RELIEF_EXAGGERATION = 10.0;
export const CONTINENT_VIEW_ZOOM_M = 640;
export const FULL_ANTARCTICA_ZOOM_M = 12800;
const CONTINENT_SCALE_M = 1480; // 1 Polar Atlas unit (~399 km) -> 1,480 m in continent-zoom mode (29.6 km disc)

interface ContinentMountainChain {
  pts: Array<[number, number]>;
  width: number;
  heightM: number;
  sharpness: number;
}

const CONTINENT_MOUNTAIN_CHAINS: ContinentMountainChain[] = (() => {
  const toXZ = (coords: Array<[number, number]>) => coords.map(([lat, lon]) => latLonToXZ(lat, lon));
  return [
    {
      // Transantarctic Mountains: dramatic backbone pulled gently inland from Terra Nova Bay coast
      pts: toXZ([
        [-71.8, 168.4],
        [-74.0, 162.6],
        [-76.1, 159.4],
        [-78.1, 160.2],
        [-80.3, 157.4],
        [-82.8, 160.5],
        [-84.7, 171.0],
        [-85.9, -162.0],
        [-85.2, -135.0],
        [-83.8, -60.0],
      ]),
      width: 0.56,
      heightM: 640,
      sharpness: 1.5,
    },
    {
      // Ellsworth Mountains & Vinson Massif
      pts: toXZ([
        [-77.3, -86.4],
        [-78.5, -85.6],
        [-79.9, -83.2],
      ]),
      width: 0.42,
      heightM: 760,
      sharpness: 1.65,
    },
    {
      // Gamburtsev Highland Divide (central East Antarctica crest)
      pts: toXZ([
        [-78.6, 82.0],
        [-80.5, 76.0],
        [-82.3, 69.5],
        [-84.0, 62.0],
      ]),
      width: 0.72,
      heightM: 540,
      sharpness: 1.35,
    },
    {
      // Queen Maud / Muhlig-Hofmann / Sor Rondane escarpment
      pts: toXZ([
        [-72.0, -4.0],
        [-71.9, 5.5],
        [-72.0, 16.5],
        [-72.3, 25.0],
      ]),
      width: 0.48,
      heightM: 580,
      sharpness: 1.5,
    },
    {
      // Antarctic Peninsula spine
      pts: toXZ([
        [-63.8, -58.5],
        [-66.4, -63.6],
        [-69.0, -66.5],
        [-72.0, -70.0],
      ]),
      width: 0.42,
      heightM: 620,
      sharpness: 1.55,
    },
    {
      // Prince Charles Mountains flanking Amery Ice Shelf
      pts: toXZ([
        [-70.3, 64.2],
        [-72.0, 64.8],
        [-73.6, 65.8],
      ]),
      width: 0.44,
      heightM: 480,
      sharpness: 1.4,
    },
    {
      // Ross Island / Mt. Erebus volcanic massif near McMurdo
      pts: toXZ([
        [-77.48, 166.95],
        [-77.62, 167.45],
      ]),
      width: 0.28,
      heightM: 620,
      sharpness: 1.75,
    },
  ];
})();

function distToPolyline(px: number, pz: number, pts: Array<[number, number]>): number {
  let minD2 = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const d2 = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

function sampleContinentMountainLift(px: number, pz: number): { liftM: number; ridgeMask: number } {
  let best = 0;
  let mask = 0;
  const ridgeDetail = 0.62 + 0.56 * ridged2D(px * 2.1 + 1.8, pz * 2.1 - 2.3);
  const subDetail = 0.8 + 0.32 * ridged2D(px * 4.3 - 3.1, pz * 4.3 + 1.7);
  for (let i = 0; i < CONTINENT_MOUNTAIN_CHAINS.length; i++) {
    const ch = CONTINENT_MOUNTAIN_CHAINS[i];
    const d = distToPolyline(px, pz, ch.pts);
    if (d > ch.width * 2.4) continue;
    const falloff = Math.exp(-Math.pow(d / ch.width, ch.sharpness));
    const h = ch.heightM * falloff * ridgeDetail * subDetail;
    if (h > best) best = h;
    const m = smoothstep(0.08, 0.55, falloff * ridgeDetail);
    if (m > mask) mask = m;
  }
  return { liftM: best, ridgeMask: mask };
}

function computeContinentHeightRaw(px: number, pz: number): {
  rawM: number;
  isLand: boolean;
  isIceShelf: boolean;
  isRockOutcrop: boolean;
  rockExposure: number;
  coastSignedDist: number;
  bathymetryM: number;
  iceSurfaceM: number;
} {
  const s = sampleTerrain(px, pz);
  let rawM = 0;
  let rockExposure = 0;
  if (!s.isLand && !s.isIceShelf) {
    rawM = (s.bathymetryM / 6800) * 1120;
  } else if (s.isIceShelf) {
    // Clean floating tabular Ice Shelf standing modestly above sea level
    rawM = 48 + Math.max(0, s.iceSurfaceM - 40) * 0.65;
  } else {
    const inlandFade = smoothstep(0.0, 0.28, s.coastSignedDist);
    const coastWallLift = s.isIsland ? 34 : 58 * smoothstep(0.0, 0.16, s.coastSignedDist);
    // Remove hard binary outcrop jump by blending against smooth ice plateau
    const baseIceM = s.isRockOutcrop
      ? Math.min(s.iceSurfaceM, Math.max(320, s.iceSurfaceM - 200))
      : s.iceSurfaceM;
    const { liftM, ridgeMask } = sampleContinentMountainLift(px, pz);
    const broadRelief =
      (fbm2D(px * 1.35 + 2.4, pz * 1.35 - 1.9) - 0.5) * 82 +
      (ridged2D(px * 2.4 - 0.8, pz * 2.4 + 3.2) - 0.35) * 64 * smoothstep(0.06, 0.42, s.coastSignedDist);
    const poleSoft = smoothstep(0.05, 0.45, Math.hypot(px, pz));
    rawM =
      (Math.min(4350, baseIceM) / 4200) * 980 * (0.28 + 0.72 * inlandFade) +
      coastWallLift +
      liftM * (0.22 + 0.78 * inlandFade) * (0.68 + 0.32 * poleSoft) +
      broadRelief * poleSoft * (0.3 + 0.7 * inlandFade);
    const bedrockExpose = smoothstep(-320, 120, s.bedrockM - s.iceSurfaceM);
    rockExposure = Math.max(ridgeMask * 0.92, bedrockExpose * 0.72, s.isIsland ? 0.38 : 0);
  }
  return {
    rawM,
    isLand: s.isLand,
    isIceShelf: s.isIceShelf,
    isRockOutcrop: s.isRockOutcrop || rockExposure > 0.42,
    rockExposure,
    coastSignedDist: s.coastSignedDist,
    bathymetryM: s.bathymetryM,
    iceSurfaceM: s.iceSurfaceM,
  };
}

interface ContinentAtlasBaseGrid {
  radialSteps: number;
  angularSteps: number;
  maxPolarR: number;
  polarX: Float32Array;
  polarZ: Float32Array;
  rawM: Float32Array;
  bathymetryM: Float32Array;
  iceSurfaceM: Float32Array;
  rockExposure: Float32Array;
  flags: Uint8Array;
}

let cachedAtlasBaseGrid: ContinentAtlasBaseGrid | null = null;

function getContinentAtlasBaseGrid(): ContinentAtlasBaseGrid {
  if (cachedAtlasBaseGrid) return cachedAtlasBaseGrid;
  const radialSteps = 144;
  const angularSteps = 256; // 73,728 crisp mountain/valley/cliff triangles
  const maxPolarR = 10.0;
  const rowStride = angularSteps + 1;
  const vertCount = (radialSteps + 1) * rowStride;
  const polarX = new Float32Array(vertCount);
  const polarZ = new Float32Array(vertCount);
  const rawM = new Float32Array(vertCount);
  const bathymetryM = new Float32Array(vertCount);
  const iceSurfaceM = new Float32Array(vertCount);
  const rockExposure = new Float32Array(vertCount);
  const flags = new Uint8Array(vertCount);

  let idx = 0;
  for (let ir = 0; ir <= radialSteps; ir++) {
    const rNorm = ir / radialSteps;
    // Concentrate extra triangle density across the Antarctic coastline & mountain ranges (r <= 6.5)
    const rPolar = maxPolarR * (rNorm * 0.72 + Math.pow(rNorm, 1.85) * 0.28);
    for (let ia = 0; ia <= angularSteps; ia++) {
      const theta = (ia / angularSteps) * Math.PI * 2;
      const px = Math.sin(theta) * rPolar;
      const pz = -Math.cos(theta) * rPolar;
      const hInfo = computeContinentHeightRaw(px, pz);
      polarX[idx] = px;
      polarZ[idx] = pz;
      rawM[idx] = hInfo.rawM;
      bathymetryM[idx] = hInfo.bathymetryM;
      iceSurfaceM[idx] = hInfo.iceSurfaceM;
      rockExposure[idx] = hInfo.rockExposure;
      flags[idx] =
        (hInfo.isLand ? 1 : 0) |
        (hInfo.isIceShelf ? 2 : 0) |
        (hInfo.isRockOutcrop ? 4 : 0);
      idx++;
    }
  }

  // Stabilize South Pole center ring (ir = 0) so all 256 pie-slice triangles share one clean apex height
  const poleHeight = rawM[0];
  for (let ia = 0; ia <= angularSteps; ia++) {
    rawM[ia] = poleHeight;
  }

  // 3-pass smoothing across interior AND gentle coastal slope transition (prevents giant razor-cliff triangles at bays!)
  const tmpRaw = new Float32Array(vertCount);
  for (let pass = 0; pass < 3; pass++) {
    tmpRaw.set(rawM);
    for (let ir = 1; ir < radialSteps; ir++) {
      const isCenterNear = ir <= 4;
      for (let ia = 0; ia < angularSteps; ia++) {
        const i = ir * rowStride + ia;
        const fCenter = flags[i] & 3;
        const iaPrev = ia === 0 ? angularSteps - 1 : ia - 1;
        const iaNext = ia === angularSteps - 1 ? 0 : ia + 1;
        const neighbors = [
          (ir - 1) * rowStride + ia,
          (ir + 1) * rowStride + ia,
          ir * rowStride + iaPrev,
          ir * rowStride + iaNext,
        ];
        let sum = rawM[i] * (isCenterNear ? 1.5 : 2.1);
        let wSum = isCenterNear ? 1.5 : 2.1;
        for (let k = 0; k < 4; k++) {
          const ni = neighbors[k];
          const sameDomain = (flags[ni] & 3) === fCenter;
          const w = sameDomain ? 1.0 : 0.24;
          sum += rawM[ni] * w;
          wSum += w;
        }
        tmpRaw[i] = sum / wSum;
      }
      // Seam column wraps cleanly around 2π
      tmpRaw[ir * rowStride + angularSteps] = tmpRaw[ir * rowStride];
    }
    rawM.set(tmpRaw);
  }

  cachedAtlasBaseGrid = {
    radialSteps,
    angularSteps,
    maxPolarR,
    polarX,
    polarZ,
    rawM,
    bathymetryM,
    iceSurfaceM,
    rockExposure,
    flags,
  };
  return cachedAtlasBaseGrid;
}

function sampleAtlasGridRawM(grid: ContinentAtlasBaseGrid, px: number, pz: number): number {
  const r = Math.hypot(px, pz);
  if (r < 1e-4) return grid.rawM[0];
  // Invert rPolar = maxPolarR * (rNorm * 0.72 + rNorm^1.85 * 0.28) via quick binary search
  let lo = 0;
  let hi = 1;
  for (let it = 0; it < 12; it++) {
    const mid = (lo + hi) * 0.5;
    const rp = grid.maxPolarR * (mid * 0.72 + Math.pow(mid, 1.85) * 0.28);
    if (rp < r) lo = mid;
    else hi = mid;
  }
  const rNorm = (lo + hi) * 0.5;
  const irF = Math.max(0, Math.min(grid.radialSteps - 0.001, rNorm * grid.radialSteps));
  const ir0 = Math.floor(irF);
  const tr = irF - ir0;

  let theta = Math.atan2(px, -pz);
  if (theta < 0) theta += Math.PI * 2;
  const iaF = (theta / (Math.PI * 2)) * grid.angularSteps;
  const ia0 = Math.floor(iaF) % grid.angularSteps;
  const ta = iaF - Math.floor(iaF);
  const rowStride = grid.angularSteps + 1;
  const a = grid.rawM[ir0 * rowStride + ia0];
  const b = grid.rawM[ir0 * rowStride + (ia0 + 1)];
  const c = grid.rawM[(ir0 + 1) * rowStride + ia0];
  const d = grid.rawM[(ir0 + 1) * rowStride + (ia0 + 1)];
  return (a + (b - a) * ta) * (1 - tr) + (c + (d - c) * ta) * tr;
}

const REGIONAL_GRID_N = 53;
const REGIONAL_GRID_SPAN_M = 28000;
const REGIONAL_MAP_MULTIPLIER = 6.8; // Maps 28 km local horizon to ~190 km Polar Atlas coastal & mountain sector

interface RegionalTopoData {
  deltaM: Float32Array;
  landMask: Float32Array; // 0 = open ocean / seabed, 0.35 = ice shelf, 1.0 = grounded continent/island
  seaSurfaceDeltaM: number;
}

const regionalTopoCache = new Map<string, RegionalTopoData>();

function getRegionalTopoGrid(bp: WalkStationBlueprint): RegionalTopoData {
  const cached = regionalTopoCache.get(bp.id);
  if (cached) return cached;

  const size = REGIONAL_GRID_N * REGIONAL_GRID_N;
  const deltaM = new Float32Array(size);
  const landMask = new Float32Array(size);
  const [cx, cz] = latLonToXZ(bp.lat, bp.lon);
  const centerSample = sampleTerrain(cx, cz);
  const centerElev = centerSample.iceSurfaceM;
  const cosLat = Math.max(0.18, Math.cos(bp.lat * DEG2RAD));
  const isLowCoastal = bp.baseElevationM < 180 && !centerSample.isIceShelf;

  const seaSurfaceDeltaM = isLowCoastal
    ? -Math.max(14, Math.min(28, bp.baseElevationM * 0.85))
    : -Math.max(bp.baseElevationM, Math.max(140, centerElev));

  for (let iz = 0; iz < REGIONAL_GRID_N; iz++) {
    const vz = ((iz / (REGIONAL_GRID_N - 1)) * 2 - 1) * REGIONAL_GRID_SPAN_M;
    for (let ix = 0; ix < REGIONAL_GRID_N; ix++) {
      const vx = ((ix / (REGIONAL_GRID_N - 1)) * 2 - 1) * REGIONAL_GRID_SPAN_M;
      // Map local meters faithfully onto the Polar Atlas regional geography around the station
      const dLat = (-vz / 111132) * REGIONAL_MAP_MULTIPLIER;
      const dLon = (vx / (111320 * cosLat)) * REGIONAL_MAP_MULTIPLIER;
      const [sx, sz] = latLonToXZ(bp.lat + dLat, bp.lon + dLon);
      const s = sampleTerrain(sx, sz);

      let delta = 0;
      let mask = 1.0;

      if (!s.isLand && !s.isIceShelf) {
        // Real Polar Atlas bathymetry: continental shelf (-320 m) dropping into deep Southern Ocean seabed (-4,470..-6,800 m)
        mask = 0.0;
        const seabedDropM = Math.max(-5200, Math.min(-24, s.bathymetryM)) * 0.44;
        delta = seaSurfaceDeltaM + seabedDropM;
      } else if (s.isIceShelf) {
        mask = 0.35;
        delta = isLowCoastal
          ? Math.max(-8, (s.iceSurfaceM - bp.baseElevationM) * 0.45)
          : s.iceSurfaceM - Math.max(centerElev, bp.baseElevationM);
      } else {
        mask = 1.0;
        if (isLowCoastal) {
          // Smooth inland mountain/ice escarpment rise starting directly from Polar Atlas coastline
          const coastRise = smoothstep(0.0, 0.22, s.coastSignedDist);
          delta = Math.max(0, (s.iceSurfaceM - 160) * coastRise);
        } else {
          delta = s.iceSurfaceM - centerElev;
        }
      }

      const idx = iz * REGIONAL_GRID_N + ix;
      deltaM[idx] = Math.max(-5400, Math.min(3800, delta));
      landMask[idx] = mask;
    }
  }

  const data: RegionalTopoData = { deltaM, landMask, seaSurfaceDeltaM };
  regionalTopoCache.set(bp.id, data);
  return data;
}

function sampleRegionalTopo(
  bp: WalkStationBlueprint,
  xM: number,
  zM: number
): { deltaM: number; landMask: number; seaSurfaceDeltaM: number } {
  const { deltaM, landMask, seaSurfaceDeltaM } = getRegionalTopoGrid(bp);
  const u = Math.max(0, Math.min(1, (xM / REGIONAL_GRID_SPAN_M + 1) * 0.5)) * (REGIONAL_GRID_N - 1);
  const v = Math.max(0, Math.min(1, (zM / REGIONAL_GRID_SPAN_M + 1) * 0.5)) * (REGIONAL_GRID_N - 1);
  const i0 = Math.min(REGIONAL_GRID_N - 2, Math.floor(u));
  const j0 = Math.min(REGIONAL_GRID_N - 2, Math.floor(v));
  const fu = u - i0;
  const fv = v - j0;

  const idx00 = j0 * REGIONAL_GRID_N + i0;
  const idx10 = idx00 + 1;
  const idx01 = idx00 + REGIONAL_GRID_N;
  const idx11 = idx01 + 1;

  const d =
    (deltaM[idx00] + (deltaM[idx10] - deltaM[idx00]) * fu) * (1 - fv) +
    (deltaM[idx01] + (deltaM[idx11] - deltaM[idx01]) * fu) * fv;
  const m =
    (landMask[idx00] + (landMask[idx10] - landMask[idx00]) * fu) * (1 - fv) +
    (landMask[idx01] + (landMask[idx11] - landMask[idx01]) * fu) * fv;

  return { deltaM: d, landMask: m, seaSurfaceDeltaM };
}

function getLocalSeaLevelY(bp: WalkStationBlueprint, reliefExaggeration: number): number {
  const exag = Math.max(1.0, Math.min(MAX_RELIEF_EXAGGERATION, reliefExaggeration));
  const macroScale = exag * 0.72;
  const regionalWeight = bp.biome === 'ice-shelf' ? 0.55 : bp.biome === 'ice-plateau' ? 0.72 : 1.0;
  const { seaSurfaceDeltaM } = getRegionalTopoGrid(bp);
  return seaSurfaceDeltaM * macroScale * regionalWeight;
}

export function terrainHeightAt(
  bp: WalkStationBlueprint,
  xM: number,
  zM: number,
  reliefExaggeration = DEFAULT_RELIEF_EXAGGERATION
): number {
  const exag = Math.max(1.0, Math.min(MAX_RELIEF_EXAGGERATION, reliefExaggeration));
  const localScale = 0.52 + exag * 0.48; // 1x -> 1.0, 2.5x -> 1.72, 10x -> 5.32
  const macroScale = (bp.biome === 'coastal-island' ? 0.34 : 0.52) * exag; // Natural coastal slopes at 1×, no artificial crater cliffs

  const dist = Math.hypot(xM, zM);
  const apronFlat = smoothstep(46, 124, dist);
  const macroBlend = smoothstep(95, 580, dist);
  const { deltaM: rawRegionalDelta, landMask } = sampleRegionalTopo(bp, xM, zM);
  const regionalDelta = rawRegionalDelta * macroScale * macroBlend;

  // Multi-scale local hills, moraine saddles, and carved glacial valleys starting cleanly beyond the 46 m pad
  const hillPrimary = ridged2D(xM * 0.0042 + 1.8, zM * 0.0042 - 2.3) - 0.36;
  const hillBroad = fbm2D(xM * 0.0018 - 3.7, zM * 0.0018 + 4.1) - 0.48;
  const valleyCut =
    Math.pow(
      Math.abs(Math.sin(xM * 0.0036 + zM * 0.0024 + fbm2D(xM * 0.002, zM * 0.002) * 2.6)),
      0.72
    ) - 0.62;

  let h = 0;

  if (bp.id === 'troll') {
    const localGentle = (fbm2D(xM * 0.028, zM * 0.028) - 0.5) * 1.1;
    const northDrop = zM < -30 ? 0 : -smoothstep(55, 2200, Math.max(0, zM)) * 62 * localScale;
    const rockHills = (hillPrimary * 64 + hillBroad * 42 + valleyCut * 48) * apronFlat * localScale;
    h = localGentle * (0.2 + 0.8 * apronFlat) + rockHills + northDrop + regionalDelta;
  } else if (bp.biome === 'ice-shelf') {
    const sastrugi =
      (Math.sin(xM * 0.16 + zM * 0.08 + fbm2D(xM * 0.04, zM * 0.04) * 2.5) * 0.25 +
        (fbm2D(xM * 0.012, zM * 0.012) - 0.5) * 2.4) *
      apronFlat;
    const shelfSwells = (hillBroad * 14 + valleyCut * 8.5) * smoothstep(75, 360, dist) * localScale;
    h = sastrugi + shelfSwells + regionalDelta * 0.55;

    // Carved subsurface snow cavern ramp mouth in front of nm-garage-ramp (x in [-5.5, 5.5], z in [11, 44])
    if (Math.abs(xM) < 7.2 && zM > 9 && zM < 44) {
      const rampSlope = zM < 16 ? 1 : 1 - smoothstep(16, 42, zM);
      const sideWall = 1 - smoothstep(4.2, 6.8, Math.abs(xM));
      h -= rampSlope * sideWall * 4.8;
    }

    // Atka Bay shelf drop ~11.2 km NNE (az 28 deg) for Neumayer
    if (bp.id === 'neumayer') {
      const dirNNE = xM * Math.sin(28 * DEG2RAD) - zM * Math.cos(28 * DEG2RAD);
      if (dirNNE > 10600) {
        h -= smoothstep(10600, 11400, dirNNE) * 34 * localScale;
      }
    }
  } else if (bp.biome === 'ice-plateau') {
    // High interior polar ice sheet: rolling snow dunes, glacial troughs & sastrugi ridges
    const sastrugi =
      (Math.sin(xM * 0.13 + zM * 0.07 + fbm2D(xM * 0.035, zM * 0.035) * 2.4) * 0.32 +
        (fbm2D(xM * 0.008, zM * 0.008) - 0.5) * 8.5) *
      apronFlat;
    const iceValleys = (hillBroad * 30 + valleyCut * 22) * smoothstep(68, 380, dist) * localScale;
    h = sastrugi + iceValleys + regionalDelta * 0.72;
  } else if (bp.biome === 'nunatak-rock') {
    const localGentle = (fbm2D(xM * 0.028, zM * 0.028) - 0.5) * 1.1;
    const nunatakRelief = (hillPrimary * 68 + hillBroad * 45 + valleyCut * 44) * apronFlat * localScale;
    h = localGentle * (0.2 + 0.8 * apronFlat) + nunatakRelief + regionalDelta;
  } else {
    // Coastal island / Peninsula: true directional Polar Atlas coastline stepping down to visible seabed bathymetry
    const seaFactor = smoothstep(140, 520, dist) * (1 - landMask);
    const localShoreMask = 0.22 + 0.78 * landMask;
    const islandRelief =
      (hillPrimary * 34 + hillBroad * 24 + valleyCut * 24) * apronFlat * localScale * localShoreMask;
    h = islandRelief * (1 - seaFactor * 0.92) + regionalDelta;
  }

  // Add real horizon mountain massifs, nunataks, and continental ice escarpments (kept clear of 75 m pad)
  const ridgePadFade = smoothstep(75, 260, dist);
  for (let i = 0; i < bp.horizonRidges.length; i++) {
    const ridge = bp.horizonRidges[i];
    const az = ridge.azimuthDeg * DEG2RAD;
    const cx = Math.sin(az) * ridge.distM;
    const cz = -Math.cos(az) * ridge.distM;

    const dx = xM - cx;
    const dz = zM - cz;
    const rx = Math.cos(az);
    const rz = Math.sin(az);
    const along = dx * rx + dz * rz;
    const perp = -dx * rz + dz * rx;

    const sigmaAlong = ridge.widthM * 0.48;
    const sigmaPerp = Math.max(ridge.widthM * 0.28, ridge.distM * 0.14);
    const q = (along * along) / (sigmaAlong * sigmaAlong) + (perp * perp) / (sigmaPerp * sigmaPerp);
    if (q < 8.5) {
      const env = Math.exp(-q);
      const isIce =
        ridge.name.toLowerCase().includes('ice') || ridge.name.toLowerCase().includes('shelf');
      const crag = isIce
        ? 0.88 + 0.18 * fbm2D(xM * 0.00055, zM * 0.00055)
        : 0.72 + 0.56 * fbm2D(xM * 0.0014 + i * 3.1, zM * 0.0014 - i * 1.7);
      h += ridge.peakRelM * env * crag * localScale * ridgePadFade;
    }
  }

  return h;
}

function makeRibbedWallTexture(baseHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Vertical insulated steel cladding seams
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 2, 0, 1, 256);
  }

  // Horizontal accent trim stripe
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 24, 256, 10);
  ctx.fillRect(0, 232, 256, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSnowRockDetailTexture(biome: WalkStationBlueprint['biome']): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = biome === 'ice-shelf' ? '#eef5fc' : '#d8e3ee';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1800; i++) {
    const x = hash2D(i * 1.3, 4.7) * 256;
    const y = hash2D(9.2, i * 2.1) * 256;
    const bright = hash2D(x, y) > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.22)' : 'rgba(90,115,145,0.13)';
    ctx.fillRect(x, y, 2 + (i % 3), 1 + (i % 2));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHelipadTexture(padHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = padHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.beginPath();
  ctx.arc(128, 128, 82, 0, Math.PI * 2);
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(92, 76, 16, 104);
  ctx.fillRect(148, 76, 16, 104);
  ctx.fillRect(92, 120, 72, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGeodesicRadomeTexture(stripeHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(100,116,139,0.28)';
  ctx.lineWidth = 1.5;
  for (let y = 0; y <= 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 256);
    ctx.stroke();
  }
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 118, 256, 14);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class StationWalkSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly isSoftwareGl: boolean;
  private readonly callbacks: StationWalkCallbacks;

  private readonly worldGroup = new THREE.Group();
  private readonly continentsGroup = new THREE.Group();
  private readonly continentAtlasGroup = new THREE.Group();
  private readonly skiFlyPathsGroup = new THREE.Group();
  private readonly nearbyBeaconsGroup = new THREE.Group();
  private readonly valleyRoutesGroup = new THREE.Group();
  private readonly metricGridGroup = new THREE.Group();
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skyMesh: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly waypointMesh: THREE.Group;
  private readonly explorerRig: SculptedExplorerRig;
  private readonly explorerDisposables: Array<{ dispose: () => void }> = [];

  private readonly snowPoints: THREE.Points;
  private readonly snowGeo: THREE.BufferGeometry;
  private readonly snowMat: THREE.PointsMaterial;
  private readonly snowSpriteTex: THREE.CanvasTexture;
  private readonly snowBaseOffsets: Float32Array;
  private readonly snowSpeeds: Float32Array;
  private readonly snowCount: number;
  private liveWeather: StationWeather | null = null;
  private currentWindMs = 7.5;
  private currentWindDirRad = 2.1;
  private currentOvercast = 0.25;
  private currentVisibilityFar = 29500;
  private currentVisibilityNear = 4200;
  private readonly sunDirVec = new THREE.Vector3(0.5, 0.28, -0.82).normalize();
  private readonly terrainShaderUniforms = {
    uPolarEnhance: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.28, -0.82).normalize() },
    uGlintStrength: { value: 1.0 },
  };

  private blueprint: WalkStationBlueprint;
  private eyePreset: WalkEyePreset = 'chase-behind';
  private showMetricGrid = true;
  private showTriangleMesh = false;
  private showNearbyBeacons = true;
  private showValleyRoutes = true;
  private showSkiFlyPaths = true;
  private reliefExaggeration = DEFAULT_RELIEF_EXAGGERATION;
  private exagRebuildTimer: number | null = null;
  private lastExagBuildAt = 0;
  private infragreenMode = false;
  private atmospherePreset: AtmospherePreset = 'live';
  private continentMetas: ContinentLandmarkMeta[] = [];
  private nearbyBeaconMetas: NearbyBeaconMeta[] = [];
  private atlasStationMetas: AtlasStationMeta[] = [];
  private readonly projVec = new THREE.Vector3();

  private playerX = 0;
  private playerZ = 44;
  private playerFacingYaw = 0;
  private walkPhase = 0;
  private lastStepHalfCycle = 0;
  private lastAudioEnvAt = 0;
  private targetPlayerX: number | null = null;
  private targetPlayerZ: number | null = null;
  private eyeHeightM = 1.65;
  private targetEyeHeightM = 1.65;
  private zoomPullbackM = 9.5;
  private targetZoomPullbackM = 9.5;
  private yawRad = 0;
  private pitchRad = -14 * DEG2RAD;
  private targetYawRad = 0;
  private targetPitchRad = -14 * DEG2RAD;

  private walkTarget: { xM: number; zM: number } | null = null;
  private selectedLandmark: LandmarkMeta | null = null;

  private interactables: THREE.Object3D[] = [];
  private terrainMeshes: THREE.Object3D[] = [];
  private terrainSurfaceMats: THREE.MeshStandardMaterial[] = [];
  private terrainWireMats: THREE.MeshBasicMaterial[] = [];
  private terrainWireMeshes: THREE.Mesh[] = [];
  private oceanShaderMats: THREE.ShaderMaterial[] = [];
  private oceanUniformState = {
    deep: new THREE.Color('#062038'),
    mid: new THREE.Color('#0b3b5e'),
    shallow: new THREE.Color('#19829c'),
    fog: new THREE.Color('#c9e0f5'),
    sunColor: new THREE.Color('#fff1d6'),
    opacity: 0.94,
  };
  private boxColliders: BoxCollider[] = [];
  private circleColliders: CircleCollider[] = [];
  private animatedTurbineRotors: THREE.Object3D[] = [];
  private animatedFlagMeshes: THREE.Object3D[] = [];
  private disposableTextures: THREE.Texture[] = [];
  private disposableGeometries: THREE.BufferGeometry[] = [];
  private disposableMaterials: THREE.Material[] = [];

  private keys = new Set<string>();
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist: number | null = null;
  private isDragging = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private totalDragDist = 0;

  private rafId: number | null = null;
  private lastTime = performance.now();
  private lastTelemetryAt = 0;
  private disposed = false;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  constructor(
    container: HTMLElement,
    initialStationId: WalkStationId,
    callbacks: StationWalkCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.blueprint = getWalkStationBlueprint(initialStationId);

    const sw = isSoftwareWebGL();
    this.isSoftwareGl = sw;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !sw,
      powerPreference: sw ? 'low-power' : 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, sw ? 1 : 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !sw;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xc9e0f5, 4200, 29500);

    // 0.18 m near plane (dynamically adjusted when zoomed out) to 180 km far plane for full Antarctica & sky dome
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.18, 180000);
    this.camera.rotation.order = 'YXZ';

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Bright polar daylight sky dome with Mie horizon haze, crisp sun disc, 22° ice-crystal halo & faint parhelia
    const skyGeo = new THREE.SphereGeometry(140000, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#1f5699') },
        midColor: { value: new THREE.Color('#74addc') },
        horizonColor: { value: new THREE.Color('#dbeaf7') },
        sunDir: { value: this.sunDirVec.clone() },
        sunColor: { value: new THREE.Color('#fff4db') },
        overcast: { value: 0.22 },
        showSunHalo: { value: 1.0 },
        uAurora: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float overcast;
        uniform float showSunHalo;
        uniform float uAurora;
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, h));
          col = mix(col, topColor, smoothstep(0.26, 0.88, h));

          // Soft low-sun Antarctic alpenglow / cloud overcast blend
          vec3 overcastTint = mix(vec3(0.76, 0.82, 0.89), vec3(0.05, 0.08, 0.14), clamp(uAurora, 0.0, 1.0));
          col = mix(col, overcastTint, clamp(overcast * 0.68, 0.0, 0.76));

          // Sun disc + Mie scattering glow + 22° ice-crystal halo + faint sundogs (parhelia)
          float cosTheta = max(dot(dir, normalize(sunDir)), -1.0);
          float clearBoost = 1.0 - clamp(overcast * 0.75, 0.0, 0.75);
          float mie = pow(max(cosTheta, 0.0), 10.0) * 0.28 + pow(max(cosTheta, 0.0), 96.0) * 0.55;
          float disc = smoothstep(0.9991, 0.9997, cosTheta) * 1.45;
          float angle = acos(clamp(cosTheta, -1.0, 1.0));
          float halo22 = exp(-pow((angle - 0.384) / 0.022, 2.0)) * 0.16;
          vec3 sideSun = normalize(vec3(sunDir.x, dir.y, sunDir.z));
          float parheliaBand = exp(-pow((dir.y - sunDir.y) / 0.032, 2.0));
          float parhelia = exp(-pow((angle - 0.384) / 0.032, 2.0)) * parheliaBand * max(0.0, dot(dir, sideSun)) * 0.22;

          col += sunColor * (mie + disc + halo22 + parhelia) * clearBoost * showSunHalo;
          // Crisp low horizon band
          float band = exp(-pow(h / 0.065, 2.0)) * 0.14 * (1.0 - overcast * 0.4);
          col += mix(vec3(0.95, 0.88, 0.82), sunColor, 0.45) * band * showSunHalo * max(0.0, cosTheta * 0.5 + 0.5);

          // Polar Night starfield & animated Aurora Australis curtains
          if (uAurora > 0.01) {
            vec2 starUv = floor(dir.xz / max(0.18, dir.y + 0.12) * 140.0);
            float sh = fract(sin(dot(starUv, vec2(127.1, 311.7))) * 43758.5453);
            float star = step(0.9945, sh) * smoothstep(0.06, 0.28, dir.y) * (0.65 + 0.35 * sin(uTime * 1.8 + sh * 62.0));
            col += vec3(0.88, 0.94, 1.0) * star * uAurora * 0.85;

            float waveA = sin(dir.x * 7.5 + uTime * 0.38 + sin(dir.z * 5.2 + uTime * 0.18) * 1.6);
            float waveB = sin(dir.z * 9.0 - uTime * 0.29 + cos(dir.x * 4.4) * 1.3);
            float curtain = smoothstep(0.09, 0.42, dir.y) * (1.0 - smoothstep(0.52, 0.88, dir.y));
            float ribbon = smoothstep(0.28, 0.96, (waveA * 0.6 + waveB * 0.4) * 0.5 + 0.5);
            vec3 aurCol = mix(vec3(0.08, 0.96, 0.58), vec3(0.45, 0.36, 0.98), smoothstep(0.28, 0.68, dir.y));
            col += aurCol * curtain * ribbon * 0.82 * uAurora;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // Camera-relative katabatic spindrift & snowfall particle system (zero per-frame allocations)
    this.snowCount = this.isSoftwareGl ? 320 : 1200;
    const snowPositions = new Float32Array(this.snowCount * 3);
    this.snowBaseOffsets = new Float32Array(this.snowCount * 3);
    this.snowSpeeds = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      const rx = (hash2D(i * 1.7, 3.1) - 0.5) * 116;
      const ry = hash2D(5.3, i * 2.3) * 32;
      const rz = (hash2D(i * 4.1, 8.7) - 0.5) * 116;
      this.snowBaseOffsets[i * 3] = rx;
      this.snowBaseOffsets[i * 3 + 1] = ry;
      this.snowBaseOffsets[i * 3 + 2] = rz;
      snowPositions[i * 3] = rx;
      snowPositions[i * 3 + 1] = ry;
      snowPositions[i * 3 + 2] = rz;
      this.snowSpeeds[i] = 0.65 + hash2D(i * 2.9, 1.4) * 0.9;
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));

    const snowCanvas = document.createElement('canvas');
    snowCanvas.width = 32;
    snowCanvas.height = 32;
    const sCtx = snowCanvas.getContext('2d')!;
    const grad = sCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(225,242,255,0.75)');
    grad.addColorStop(1, 'rgba(225,242,255,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 32, 32);
    this.snowSpriteTex = new THREE.CanvasTexture(snowCanvas);

    this.snowMat = new THREE.PointsMaterial({
      map: this.snowSpriteTex,
      color: 0xeef6ff,
      size: 0.42,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.NormalBlending,
      sizeAttenuation: true,
    });
    this.snowPoints = new THREE.Points(this.snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.scene.add(this.snowPoints);

    this.hemiLight = new THREE.HemisphereLight(0xd2e8ff, 0x1e3a5f, 0.64);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.65);
    this.sunLight.castShadow = !sw;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 520;
    const d = 125;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cool arctic rim light + subtle cool sky-bounce fill to sculpt every triangle facet
    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 1.05);
    this.rimLight.position.set(-180, 95, 160);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(0x3b6ea5, 0.45);
    this.fillLight.position.set(120, 65, -140);
    this.scene.add(this.fillLight);

    // Waypoint ring marker for tap-to-walk on snow/rock
    this.waypointMesh = this.buildWaypointMarker();
    this.waypointMesh.visible = false;
    this.scene.add(this.waypointMesh);

    this.scene.add(this.metricGridGroup);
    this.scene.add(this.worldGroup);
    this.scene.add(this.valleyRoutesGroup);
    this.scene.add(this.nearbyBeaconsGroup);
    this.continentAtlasGroup.visible = false;
    this.continentAtlasGroup.add(this.skiFlyPathsGroup);
    this.scene.add(this.continentAtlasGroup);
    this.continentsGroup.visible = false;
    this.scene.add(this.continentsGroup);

    // Sculpted 3D triangle-mesh polar explorer for Behind / Zoomed-Out views
    this.explorerRig = buildSculptedExplorerRig(this.explorerDisposables);
    this.explorerRig.leftPole.visible = false;
    this.explorerRig.rightPole.visible = false;
    this.explorerRig.root.visible = false;
    this.scene.add(this.explorerRig.root);

    this.buildStationWorld();
    this.buildMetricRings();
    this.resetStart();

    this.bindEvents();
    this.loop();
  }

  private buildWaypointMarker(): THREE.Group {
    const g = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.65, 0.95, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.08;
    g.add(ring);

    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8);
    const poleMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
    });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 0.78;
    g.add(pole);
    return g;
  }

  private heightAt(xM: number, zM: number): number {
    return terrainHeightAt(this.blueprint, xM, zM, this.reliefExaggeration);
  }

  private buildMetricRings(): void {
    this.metricGridGroup.clear();
    const radii = [10, 25, 50, 100];
    for (const r of radii) {
      const pts: THREE.Vector3[] = [];
      const segs = 96;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = this.heightAt(x, z) + 0.14;
        pts.push(new THREE.Vector3(x, y, z));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: r === 10 ? 0xf59e0b : 0x38bdf8,
        transparent: true,
        opacity: r === 10 ? 0.52 : 0.3,
      });
      const line = new THREE.Line(geo, mat);
      this.metricGridGroup.add(line);
      this.disposableGeometries.push(geo);
      this.disposableMaterials.push(mat);
    }
    this.metricGridGroup.visible = this.showMetricGrid;
  }

  private clearWorldResources(): void {
    this.worldGroup.clear();
    this.valleyRoutesGroup.clear();
    this.nearbyBeaconsGroup.clear();
    this.skiFlyPathsGroup.clear();
    this.continentAtlasGroup.clear();
    this.continentAtlasGroup.add(this.skiFlyPathsGroup);
    this.continentsGroup.clear();
    this.continentMetas = [];
    this.nearbyBeaconMetas = [];
    this.atlasStationMetas = [];
    this.interactables = [];
    this.terrainMeshes = [];
    this.terrainSurfaceMats = [];
    this.terrainWireMats = [];
    this.terrainWireMeshes = [];
    this.oceanShaderMats = [];
    this.boxColliders = [];
    this.circleColliders = [];
    this.animatedTurbineRotors = [];
    this.animatedFlagMeshes = [];

    for (const t of this.disposableTextures) t.dispose();
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    this.disposableTextures = [];
    this.disposableGeometries = [];
    this.disposableMaterials = [];
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposableMaterials.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.disposableTextures.push(t);
    return t;
  }

  private positionSun(): void {
    const az = this.blueprint.sunAzimuthDeg * DEG2RAD;
    const el = this.blueprint.sunElevationDeg * DEG2RAD;
    const dist = 260;
    const sx = Math.sin(az) * Math.cos(el) * dist;
    const sy = Math.sin(el) * dist;
    const sz = -Math.cos(az) * Math.cos(el) * dist;
    this.sunLight.position.set(sx, sy, sz);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunDirVec.set(sx, sy, sz).normalize();
    this.terrainShaderUniforms.uSunDir.value.copy(this.sunDirVec);
    if (this.skyMat.uniforms.sunDir) {
      this.skyMat.uniforms.sunDir.value.copy(this.sunDirVec);
    }

    // Opposite cool arctic rim light to carve sharp light/shadow contrast across terrain triangles
    this.rimLight.position.set(-sx * 0.9, Math.max(80, sy * 0.7), -sz * 0.9);
    this.fillLight.position.set(-sz * 0.7, 90, sx * 0.7);
  }

  public setLiveWeather(weather?: StationWeather | null): void {
    this.liveWeather = weather ?? null;
    if (this.atmospherePreset !== 'live') return;
    this.applyWeatherValues(weather ?? null);
  }

  private applyWeatherValues(weather: StationWeather | null): void {
    if (!weather) {
      this.currentWindMs = 7.5;
      this.currentWindDirRad = 2.1;
      this.currentOvercast = 0.22;
      this.currentVisibilityNear = 4200;
      this.currentVisibilityFar = 29500;
    } else {
      this.currentWindMs = Math.max(0.5, Math.min(35, weather.windSpeedMs));
      this.currentWindDirRad = weather.windDirectionDeg * DEG2RAD;
      this.currentOvercast = Math.max(0, Math.min(1, weather.cloudCoverPct / 100));
      const stormT = Math.max(0, Math.min(1, (this.currentWindMs - 10) / 16));
      const fogPull = stormT * 0.72 + this.currentOvercast * 0.2;
      this.currentVisibilityNear = Math.max(65, 4200 * (1 - fogPull * 0.88));
      this.currentVisibilityFar = Math.max(620, 29500 * (1 - fogPull * 0.85));
    }

    if (this.skyMat.uniforms.overcast) {
      this.skyMat.uniforms.overcast.value = this.currentOvercast;
    }
    this.snowMat.opacity = this.infragreenMode
      ? 0.26
      : Math.max(0.14, Math.min(0.82, 0.14 + (this.currentWindMs / 24) * 0.52 + this.currentOvercast * 0.18));
    this.snowMat.size = 0.34 + Math.min(0.32, this.currentWindMs * 0.012);
    this.snowMat.color.setHex(this.infragreenMode ? 0x6ee7b7 : 0xeef6ff);

    if (!this.infragreenMode && this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = this.currentVisibilityNear;
      this.scene.fog.far = this.currentVisibilityFar;
    }
  }

  public setAtmospherePreset(preset: AtmospherePreset): void {
    this.atmospherePreset = preset;
    if (!this.infragreenMode) {
      this.applyAtmospherePresetVisuals(preset);
    }
  }

  private applyAtmospherePresetVisuals(preset: AtmospherePreset): void {
    if (preset === 'live') {
      this.skyMat.uniforms.topColor.value.set('#1f5699');
      this.skyMat.uniforms.midColor.value.set('#74addc');
      this.skyMat.uniforms.horizonColor.value.set('#dbeaf7');
      this.skyMat.uniforms.sunColor.value.set('#fff4db');
      this.skyMat.uniforms.showSunHalo.value = 1.0;
      this.skyMat.uniforms.uAurora.value = 0.0;
      this.hemiLight.color.set('#d2e8ff');
      this.hemiLight.groundColor.set('#1e3a5f');
      this.hemiLight.intensity = 0.64;
      this.sunLight.color.set('#fff1d6');
      this.sunLight.intensity = 2.65;
      this.rimLight.color.set('#60a5fa');
      this.rimLight.intensity = 1.05;
      this.fillLight.color.set('#3b6ea5');
      this.fillLight.intensity = 0.45;
      this.renderer.toneMappingExposure = 1.05;
      this.applyWeatherValues(this.liveWeather);
      this.scene.fog = new THREE.Fog(0xc9e0f5, this.currentVisibilityNear, this.currentVisibilityFar);
    } else if (preset === 'clear-day') {
      this.currentWindMs = 4.5;
      this.currentOvercast = 0.04;
      this.currentVisibilityNear = 6500;
      this.currentVisibilityFar = 38000;
      this.skyMat.uniforms.topColor.value.set('#124285');
      this.skyMat.uniforms.midColor.value.set('#5a9fd6');
      this.skyMat.uniforms.horizonColor.value.set('#e2f0fc');
      this.skyMat.uniforms.sunColor.value.set('#fff8e6');
      this.skyMat.uniforms.overcast.value = 0.04;
      this.skyMat.uniforms.showSunHalo.value = 1.0;
      this.skyMat.uniforms.uAurora.value = 0.0;
      this.scene.fog = new THREE.Fog(0xd4e8fa, this.currentVisibilityNear, this.currentVisibilityFar);
      this.hemiLight.color.set('#d8ecff');
      this.hemiLight.groundColor.set('#1d416e');
      this.hemiLight.intensity = 0.68;
      this.sunLight.color.set('#fff4dc');
      this.sunLight.intensity = 2.95;
      this.rimLight.color.set('#60a5fa');
      this.rimLight.intensity = 1.15;
      this.fillLight.color.set('#3b6ea5');
      this.fillLight.intensity = 0.42;
      this.snowMat.color.setHex(0xffffff);
      this.snowMat.opacity = 0.14;
      this.snowMat.size = 0.34;
      this.renderer.toneMappingExposure = 1.06;
    } else if (preset === 'alpenglow') {
      this.currentWindMs = 6.0;
      this.currentOvercast = 0.14;
      this.currentVisibilityNear = 3600;
      this.currentVisibilityFar = 28000;
      this.skyMat.uniforms.topColor.value.set('#222a68');
      this.skyMat.uniforms.midColor.value.set('#a8688c');
      this.skyMat.uniforms.horizonColor.value.set('#f7b58a');
      this.skyMat.uniforms.sunColor.value.set('#ffd0a3');
      this.skyMat.uniforms.overcast.value = 0.12;
      this.skyMat.uniforms.showSunHalo.value = 1.0;
      this.skyMat.uniforms.uAurora.value = 0.0;
      this.scene.fog = new THREE.Fog(0xe8b5a0, this.currentVisibilityNear, this.currentVisibilityFar);
      this.hemiLight.color.set('#f7bfa8');
      this.hemiLight.groundColor.set('#282e5c');
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.set('#ffb884');
      this.sunLight.intensity = 2.55;
      this.rimLight.color.set('#a78bfa');
      this.rimLight.intensity = 0.95;
      this.fillLight.color.set('#6366f1');
      this.fillLight.intensity = 0.42;
      this.snowMat.color.setHex(0xffe4d6);
      this.snowMat.opacity = 0.24;
      this.snowMat.size = 0.38;
      this.renderer.toneMappingExposure = 1.09;
    } else if (preset === 'blizzard') {
      this.currentWindMs = 26.0;
      this.currentOvercast = 0.92;
      this.currentVisibilityNear = 45;
      this.currentVisibilityFar = 420;
      this.skyMat.uniforms.topColor.value.set('#687b91');
      this.skyMat.uniforms.midColor.value.set('#96a8ba');
      this.skyMat.uniforms.horizonColor.value.set('#c4d0db');
      this.skyMat.uniforms.sunColor.value.set('#dbe6f0');
      this.skyMat.uniforms.overcast.value = 0.94;
      this.skyMat.uniforms.showSunHalo.value = 0.15;
      this.skyMat.uniforms.uAurora.value = 0.0;
      this.scene.fog = new THREE.Fog(0xbac8d6, this.currentVisibilityNear, this.currentVisibilityFar);
      this.hemiLight.color.set('#cbd8e6');
      this.hemiLight.groundColor.set('#475569');
      this.hemiLight.intensity = 1.05;
      this.sunLight.color.set('#dbeafe');
      this.sunLight.intensity = 1.1;
      this.rimLight.color.set('#94a3b8');
      this.rimLight.intensity = 0.65;
      this.fillLight.color.set('#64748b');
      this.fillLight.intensity = 0.5;
      this.snowMat.color.setHex(0xeaf2fa);
      this.snowMat.opacity = 0.85;
      this.snowMat.size = 0.66;
      this.renderer.toneMappingExposure = 1.02;
    } else {
      // polar-night with animated Aurora Australis & starfield
      this.currentWindMs = 9.0;
      this.currentOvercast = 0.08;
      this.currentVisibilityNear = 2800;
      this.currentVisibilityFar = 26000;
      this.skyMat.uniforms.topColor.value.set('#020714');
      this.skyMat.uniforms.midColor.value.set('#081a33');
      this.skyMat.uniforms.horizonColor.value.set('#143552');
      this.skyMat.uniforms.sunColor.value.set('#a5f3fc');
      this.skyMat.uniforms.overcast.value = 0.06;
      this.skyMat.uniforms.showSunHalo.value = 0.0;
      this.skyMat.uniforms.uAurora.value = 1.0;
      this.scene.fog = new THREE.Fog(0x0b1f38, this.currentVisibilityNear, this.currentVisibilityFar);
      this.hemiLight.color.set('#38bdf8');
      this.hemiLight.groundColor.set('#0b162c');
      this.hemiLight.intensity = 0.52;
      this.sunLight.color.set('#93c5fd');
      this.sunLight.intensity = 1.15;
      this.rimLight.color.set('#34d399');
      this.rimLight.intensity = 0.95;
      this.fillLight.color.set('#818cf8');
      this.fillLight.intensity = 0.5;
      this.snowMat.color.setHex(0xbef2f7);
      this.snowMat.opacity = 0.3;
      this.snowMat.size = 0.36;
      this.renderer.toneMappingExposure = 1.15;
    }
    this.terrainShaderUniforms.uGlintStrength.value =
      preset === 'blizzard' ? 0.15 : preset === 'polar-night' ? 0.35 : preset === 'alpenglow' ? 1.15 : 1.0;

    if (preset === 'alpenglow') {
      this.oceanUniformState.deep.set('#0a1b36');
      this.oceanUniformState.mid.set('#1b3c5c');
      this.oceanUniformState.shallow.set('#3f788f');
      this.oceanUniformState.fog.set('#e8b5a0');
      this.oceanUniformState.sunColor.set('#ffb884');
    } else if (preset === 'blizzard') {
      this.oceanUniformState.deep.set('#182a3b');
      this.oceanUniformState.mid.set('#2c4559');
      this.oceanUniformState.shallow.set('#5c8294');
      this.oceanUniformState.fog.set('#bac8d6');
      this.oceanUniformState.sunColor.set('#dbeafe');
    } else if (preset === 'polar-night') {
      this.oceanUniformState.deep.set('#020a18');
      this.oceanUniformState.mid.set('#061a30');
      this.oceanUniformState.shallow.set('#0c435c');
      this.oceanUniformState.fog.set('#0b1f38');
      this.oceanUniformState.sunColor.set('#a5f3fc');
    } else {
      this.oceanUniformState.deep.set('#062038');
      this.oceanUniformState.mid.set('#0b3b5e');
      this.oceanUniformState.shallow.set('#19829c');
      this.oceanUniformState.fog.set(preset === 'clear-day' ? '#d4e8fa' : '#c9e0f5');
      this.oceanUniformState.sunColor.set('#fff4dc');
    }
    this.syncOceanMaterials();
  }

  private syncOceanMaterials(): void {
    const uState = this.oceanUniformState;
    for (const mat of this.oceanShaderMats) {
      mat.uniforms.uDeepColor.value.copy(uState.deep);
      mat.uniforms.uMidColor.value.copy(uState.mid);
      mat.uniforms.uShallowColor.value.copy(uState.shallow);
      mat.uniforms.uFogColor.value.copy(uState.fog);
      mat.uniforms.uSunColor.value.copy(uState.sunColor);
      mat.uniforms.uSunDir.value.copy(this.sunDirVec);
      mat.uniforms.uOpacity.value = uState.opacity;
    }
  }

  private createWalkOceanShaderMaterial(waveScale: number, fogNear: number, fogFar: number): THREE.ShaderMaterial {
    const mat = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        uniforms: {
          uTime: { value: 0 },
          uWaveScale: { value: waveScale },
          uDeepColor: { value: this.oceanUniformState.deep.clone() },
          uMidColor: { value: this.oceanUniformState.mid.clone() },
          uShallowColor: { value: this.oceanUniformState.shallow.clone() },
          uFoamColor: { value: new THREE.Color('#e6f4fa') },
          uFogColor: { value: this.oceanUniformState.fog.clone() },
          uFogNear: { value: fogNear },
          uFogFar: { value: fogFar },
          uSunDir: { value: this.sunDirVec.clone() },
          uSunColor: { value: this.oceanUniformState.sunColor.clone() },
          uOpacity: { value: this.oceanUniformState.opacity },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uWaveScale;
          attribute float aShore;
          varying vec3 vWorldPos;
          varying float vShore;
          void main() {
            vShore = aShore;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            float f = uWaveScale;
            wp.y += sin(wp.x * f + uTime * 1.1) * (1.2 / max(f * 35.0, 0.25))
                  + cos(wp.z * f * 1.15 - uTime * 0.85) * (0.9 / max(f * 35.0, 0.25));
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uWaveScale;
          uniform vec3 uDeepColor;
          uniform vec3 uMidColor;
          uniform vec3 uShallowColor;
          uniform vec3 uFoamColor;
          uniform vec3 uFogColor;
          uniform float uFogNear;
          uniform float uFogFar;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uOpacity;
          varying vec3 vWorldPos;
          varying float vShore;

          float waveNoise(vec2 p) {
            return sin(p.x * 1.7 + sin(p.y * 1.3 + uTime * 0.68)) * 0.5
                 + cos(p.y * 2.1 - sin(p.x * 1.5 - uTime * 0.55)) * 0.5;
          }

          void main() {
            vec2 wp = vWorldPos.xz;
            float dist = length(cameraPosition - vWorldPos);
            float f = uWaveScale * 1.6;

            vec2 uv1 = wp * f + vec2(uTime * 0.14, -uTime * 0.10);
            vec2 uv2 = wp * (f * 2.7) + vec2(-uTime * 0.22, uTime * 0.17);
            vec2 uv3 = wp * (f * 6.4) + vec2(uTime * 0.31, uTime * 0.25);
            float nx = waveNoise(uv1) * 0.45 + waveNoise(uv2) * 0.35 + waveNoise(uv3) * 0.20;
            float nz = waveNoise(uv1 + vec2(3.7, 1.9)) * 0.45 + waveNoise(uv2 + vec2(7.1, 4.3)) * 0.35 + waveNoise(uv3 + vec2(2.3, 8.1)) * 0.20;

            float detailFade = smoothstep(uFogFar * 0.55, uFogNear * 0.12 + 200.0, dist);
            vec3 N = normalize(vec3(nx * (0.09 + 0.12 * detailFade), 1.0, nz * (0.09 + 0.12 * detailFade)));
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(uSunDir);
            vec3 H = normalize(L + V);

            float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.3);
            vec3 baseCol = mix(uDeepColor, uMidColor, 0.3 + 0.65 * clamp(nx * 0.5 + 0.5, 0.0, 1.0));

            // Broad ocean swell bands so water reads unmistakably as open polar sea
            float swellBand = 0.5 + 0.5 * sin(wp.x * f * 0.28 + wp.y * f * 0.19 + sin(wp.y * f * 0.12) * 2.2 + uTime * 0.22);
            baseCol = mix(baseCol, uMidColor * 1.24, swellBand * 0.32);

            // Shallow glacial turquoise water halo + subtle surf shimmer near continental coast
            float shallowAmt = smoothstep(0.15, 0.92, vShore);
            baseCol = mix(baseCol, uShallowColor, shallowAmt * 0.72);
            float foamWave = 0.5 + 0.5 * sin(vShore * 22.0 - uTime * 2.4 + nx * 2.6);
            float foam = smoothstep(0.76, 0.98, vShore) * foamWave * 0.68;
            float crest = smoothstep(0.78, 0.98, nx * 0.5 + nz * 0.5 + 0.1) * detailFade * 0.15;
            foam = max(foam, crest);

            float specTight = pow(max(dot(N, H), 0.0), 185.0) * 1.65;
            float specBroad = pow(max(dot(N, H), 0.0), 22.0) * 0.24;
            vec3 skyRefl = mix(uMidColor * 1.32, uFogColor, 0.58);
            vec3 col = mix(baseCol, skyRefl, fresnel * 0.62);
            col += uSunColor * (specTight + specBroad);
            col = mix(col, uFoamColor, clamp(foam, 0.0, 0.85));

            float fogFactor = smoothstep(uFogNear, uFogFar, dist);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(col, uOpacity);
          }
        `,
      })
    );
    this.oceanShaderMats.push(mat);
    return mat;
  }

  private applyPolarTerrainShader(mat: THREE.MeshStandardMaterial, isInner: boolean): void {
    const uniforms = this.terrainShaderUniforms;
    const cellScale = isInner ? 2.6 : 0.095;
    mat.customProgramCacheKey = () => (isInner ? 'polar-terrain-inner-v1' : 'polar-terrain-outer-v1');
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPolarEnhance = uniforms.uPolarEnhance;
      shader.uniforms.uSunDir = uniforms.uSunDir;
      shader.uniforms.uGlintStrength = uniforms.uGlintStrength;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vPolarWPos;
          varying vec3 vPolarWNorm;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 polarWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            polarWp = instanceMatrix * polarWp;
          #endif
          polarWp = modelMatrix * polarWp;
          vPolarWPos = polarWp.xyz;
          vPolarWNorm = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uPolarEnhance;
          uniform vec3 uSunDir;
          uniform float uGlintStrength;
          varying vec3 vPolarWPos;
          varying vec3 vPolarWNorm;
          float polarHash31(vec3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.yzx + 33.33);
            return fract((p.x + p.y) * p.z);
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          if (uPolarEnhance > 0.01) {
            vec3 pN = normalize(vPolarWNorm);
            float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float steep = clamp(1.0 - pN.y, 0.0, 1.0);

            // Triplanar-style horizontal sedimentary / gneiss rock strata on steep exposed faces
            float isRock = smoothstep(0.46, 0.24, lum) * smoothstep(0.14, 0.42, steep);
            if (isRock > 0.005) {
              float strataA = sin(vPolarWPos.y * ${isInner ? '0.95' : '0.022'} + sin(vPolarWPos.x * ${isInner ? '0.08' : '0.002'}) * 1.4);
              float strataB = sin(vPolarWPos.y * ${isInner ? '2.4' : '0.055'} + cos(vPolarWPos.z * ${isInner ? '0.11' : '0.0025'}) * 1.2);
              float band = 0.84 + 0.16 * (strataA * 0.65 + strataB * 0.35);
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * band * vec3(1.04, 1.0, 0.96), isRock * 0.78 * uPolarEnhance);
            }

            // Subtle subsurface cyan ice tint on steep glacial/snow ridges
            float isIceFace = smoothstep(0.55, 0.88, lum) * smoothstep(0.16, 0.48, steep);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.82, 0.98), isIceFace * 0.28 * uPolarEnhance);
          }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (uPolarEnhance > 0.01) {
            vec3 pN = normalize(vPolarWNorm);
            vec3 vDir = normalize(cameraPosition - vPolarWPos);
            vec3 lDir = normalize(uSunDir);
            vec3 hVec = normalize(vDir + lDir);
            float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float steep = clamp(1.0 - pN.y, 0.0, 1.0);

            // Subsurface cyan scattering glow through backlit ice walls & steep glacial ridges
            float iceWallMask = smoothstep(0.45, 0.85, lum) * smoothstep(0.18, 0.56, steep);
            float backLight = pow(clamp(dot(vDir, -lDir) * 0.5 + 0.5, 0.0, 1.0), 2.2);
            float iceFresnel = pow(1.0 - clamp(dot(pN, vDir), 0.0, 1.0), 2.4);
            totalEmissiveRadiance += vec3(0.14, 0.68, 0.98) * iceWallMask * (0.14 + 0.34 * backLight * iceFresnel) * uPolarEnhance;

            if (uGlintStrength > 0.01) {
              float snowMask = smoothstep(0.52, 0.84, lum) * smoothstep(0.25, 0.85, pN.y);
              if (snowMask > 0.01) {
                vec3 cell = floor(vPolarWPos * ${cellScale.toFixed(3)});
                float rnd = polarHash31(cell);
                vec3 sparkN = normalize(pN + vec3(rnd - 0.5, 0.0, fract(rnd * 17.3) - 0.5) * 0.55);
                float spec = pow(max(dot(sparkN, hVec), 0.0), 44.0);
                float sparkle = smoothstep(0.91, 0.992, rnd) * spec;
                totalEmissiveRadiance += vec3(0.92, 0.97, 1.0) * sparkle * snowMask * 0.58 * uGlintStrength * uPolarEnhance;
              }
            }
          }`
        );
    };
  }

  private buildStationWorld(): void {
    this.clearWorldResources();
    this.positionSun();

    const bp = this.blueprint;
    const detailTex = this.trackTex(makeSnowRockDetailTexture(bp.biome));

    // 1. Continuous Two-Tier Metric Terrain
    this.buildInnerTerrain(bp, detailTex);
    this.buildOuterHorizonTerrain(bp);

    // 2. Real 1:1 Station Architectural Structures
    for (const spec of bp.structures) {
      this.buildStructure(bp, spec);
    }

    // 3. Real 1:1 PistenBully Snowcats (5.4m x 4.2m x 2.9m)
    bp.snowcatCoords.forEach((sc, idx) => {
      this.buildSnowcat(bp, sc.xM, sc.zM, sc.yawDeg, idx);
    });

    // 4. Instanced Ground Props (fuel drums, route flags, gneiss boulders)
    this.buildProps(bp);

    // 5. Clickable Horizon Peak Markers so mountains 2-21 km out can be clicked
    for (const ridge of bp.horizonRidges) {
      const az = ridge.azimuthDeg * DEG2RAD;
      const rx = Math.sin(az) * ridge.distM;
      const rz = -Math.cos(az) * ridge.distM;
      const ry = this.heightAt(rx, rz);

      const hitGeo = this.trackGeo(new THREE.SphereGeometry(Math.max(ridge.widthM * 0.25, 320), 10, 8));
      const hitMat = this.trackMat(
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(rx, ry, rz);
      const meta: LandmarkMeta = {
        id: ridge.id,
        name: ridge.name,
        category: 'Horizon Feature',
        dimensionsLabel: `${(ridge.distM / 1000).toFixed(1)} km away · +${ridge.peakRelM} m rel`,
        xM: rx,
        zM: rz,
        summary: ridge.summary,
      };
      hitMesh.userData.landmark = meta;
      this.worldGroup.add(hitMesh);
      this.interactables.push(hitMesh);
    }

    // 6. Exaggerated 3D Distant Continents (South America, Africa, Australia, NZ) for 45m Infragreen Vision
    const builtContinents = buildDistantContinentsGroup(bp.lat, bp.lon);
    this.continentsGroup.add(builtContinents.group);
    this.continentMetas = builtContinents.metas;
    for (const g of builtContinents.disposables.geometries) this.disposableGeometries.push(g);
    for (const m of builtContinents.disposables.materials) this.disposableMaterials.push(m);
    for (const cm of this.continentMetas) {
      this.interactables.push(cm.hitMesh);
    }
    this.continentsGroup.visible = this.infragreenMode;

    // 7. True-Bearing Nearby Antarctic Station Beacons (filter out very far stations that clutter visibility)
    const allNearby = getNearbyStations(bp.lat, bp.lon, bp.id, 8, bp.baseElevationM);
    const localNearby = allNearby.filter((st) => st.distanceKm <= 155);
    const nearbyForBeacons =
      localNearby.length > 0
        ? localNearby.slice(0, 4)
        : allNearby[0] && allNearby[0].distanceKm <= 255
          ? [allNearby[0]]
          : [];
    this.buildNearbyStationBeacons(bp, nearbyForBeacons);
    this.buildValleyRoutes(bp, allNearby.slice(0, 4));

    // 8. Complete Zoomed-Out Polar Atlas Antarctica Relief + Visible Seabed + 63 Stations + Connected Ski-Fly Paths
    this.buildFullAntarcticaAtlas(bp);
  }

  private beaconHorizonDistM(distanceKm: number): number {
    return Math.max(880, Math.min(6200, 620 + Math.log10(Math.max(1, distanceKm) + 1) * 1650));
  }

  private buildNearbyStationBeacons(bp: WalkStationBlueprint, nearby: WalkNearbyStation[]): void {
    this.nearbyBeaconMetas = [];

    for (let i = 0; i < nearby.length; i++) {
      const st = nearby[i];
      const az = st.bearingDeg * DEG2RAD;
      const distM = this.beaconHorizonDistM(st.distanceKm);
      const bx = Math.sin(az) * distM;
      const bz = -Math.cos(az) * distM;
      const by = this.heightAt(bx, bz);

      const hasTrack = st.alpineTrackId !== null;
      const isDownhill = st.elevDiffM < -15;
      const isUphill = st.elevDiffM > 15;
      const pillarColor = isDownhill
        ? 0x10b981
        : hasTrack
          ? 0x38bdf8
          : isUphill
            ? 0xf59e0b
            : 0x22d3ee;

      // Height clearly reflects uphill vs downhill destination relief relative to current station
      const elevNorm = Math.max(-1, Math.min(1, st.elevDiffM / 1500));
      const pillarH = isUphill
        ? Math.round(240 + elevNorm * 360 * (0.65 + this.reliefExaggeration * 0.14))
        : isDownhill
          ? Math.max(46, Math.round(115 + elevNorm * 65))
          : 155;

      // Ground destination pad ring sitting right on valley/coastal terrain
      const ringGeo = this.trackGeo(new THREE.RingGeometry(48, 86, 24));
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: pillarColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(bx, by + 3.5, bz);
      this.nearbyBeaconsGroup.add(ring);

      // Vertical sightline column
      const colGeo = this.trackGeo(
        new THREE.CylinderGeometry(isDownhill ? 2.4 : 4.2, isDownhill ? 8 : 13, pillarH, 8, 1, true)
      );
      const colMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: pillarColor,
          transparent: true,
          opacity: isDownhill ? 0.34 : 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(bx, by + pillarH * 0.5, bz);
      this.nearbyBeaconsGroup.add(col);

      // Marker crest (inverted cone chevron for downhill, octahedron diamond for uphill/level)
      const diaSize = Math.max(24, Math.min(64, distM * 0.013));
      const diaGeo = isDownhill
        ? this.trackGeo(new THREE.ConeGeometry(diaSize * 0.95, diaSize * 1.9, 6))
        : this.trackGeo(new THREE.OctahedronGeometry(diaSize, 0));
      if (isDownhill) {
        diaGeo.rotateX(Math.PI); // Point downward into valley/basin!
      }
      const diaMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: pillarColor })
      );
      const dia = new THREE.Mesh(diaGeo, diaMat);
      dia.position.set(bx, by + pillarH + diaSize * 0.75, bz);
      this.nearbyBeaconsGroup.add(dia);

      // Clickable proxy sphere
      const hitGeo = this.trackGeo(new THREE.SphereGeometry(Math.max(diaSize * 3.0, 110), 8, 8));
      const hitMat = this.trackMat(
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.position.copy(dia.position);
      const slopeTag = isDownhill ? 'Downhill' : isUphill ? 'Uphill' : 'Level';
      hit.userData.landmark = {
        id: `nearby-${st.id}`,
        name: st.name,
        category: hasTrack
          ? `Nearby Station (${slopeTag}) · Ski/Wingsuit`
          : `Nearby Station (${slopeTag})`,
        dimensionsLabel: `${formatDistanceKm(st.distanceKm)} away · ${String(Math.round(st.bearingDeg)).padStart(3, '0')}° ${cardinalFromDeg(st.bearingDeg)} · ${st.elevationM.toLocaleString()} m ASL (${formatElevDiffM(st.elevDiffM)})`,
        xM: bx,
        zM: bz,
        summary: `${st.country} (${st.type}). Valley route avoids mountain crests toward ${st.shortName}. Switch directly, drive Snowcat, or launch ski/wingsuit track.`,
        nearbyStationId: st.id,
      } satisfies LandmarkMeta;
      this.nearbyBeaconsGroup.add(hit);
      this.interactables.push(hit);

      this.nearbyBeaconMetas.push({
        station: st,
        anchorWorld: new THREE.Vector3(bx, Math.max(by, 40) + pillarH + diaSize * 2.1 + 45, bz),
      });
    }

    this.nearbyBeaconsGroup.visible = this.showNearbyBeacons;
  }

  private buildValleyRoutes(bp: WalkStationBlueprint, targets: WalkNearbyStation[]): void {
    if (targets.length === 0) return;

    const N = 65;
    const halfSpan = 6800;
    const cellM = (halfSpan * 2) / (N - 1);
    const total = N * N;
    const gridH = new Float32Array(total);
    let minH = Infinity;

    for (let iz = 0; iz < N; iz++) {
      const z = -halfSpan + iz * cellM;
      for (let ix = 0; ix < N; ix++) {
        const x = -halfSpan + ix * cellM;
        const h = this.heightAt(x, z);
        gridH[iz * N + ix] = h;
        if (h < minH) minH = h;
      }
    }

    const startIx = Math.floor(N / 2);
    const startIz = Math.floor(N / 2);
    const startIdx = startIz * N + startIx;
    const distArr = new Float32Array(total);
    distArr.fill(Infinity);
    distArr[startIdx] = 0;
    const parent = new Int32Array(total);
    parent.fill(-1);
    const visited = new Uint8Array(total);

    // Compact binary min-heap for <2ms single-source shortest valley-pass tree
    const heapNode = new Int32Array(total * 4);
    const heapCost = new Float32Array(total * 4);
    let heapLen = 0;
    const pushHeap = (node: number, cost: number) => {
      let i = heapLen++;
      heapNode[i] = node;
      heapCost[i] = cost;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapCost[p] <= heapCost[i]) break;
        const tn = heapNode[p];
        const tc = heapCost[p];
        heapNode[p] = heapNode[i];
        heapCost[p] = heapCost[i];
        heapNode[i] = tn;
        heapCost[i] = tc;
        i = p;
      }
    };
    const popHeap = (): number => {
      const top = heapNode[0];
      heapLen--;
      if (heapLen > 0) {
        heapNode[0] = heapNode[heapLen];
        heapCost[0] = heapCost[heapLen];
        let i = 0;
        while (true) {
          let best = i;
          const l = i * 2 + 1;
          const r = l + 1;
          if (l < heapLen && heapCost[l] < heapCost[best]) best = l;
          if (r < heapLen && heapCost[r] < heapCost[best]) best = r;
          if (best === i) break;
          const tn = heapNode[i];
          const tc = heapCost[i];
          heapNode[i] = heapNode[best];
          heapCost[i] = heapCost[best];
          heapNode[best] = tn;
          heapCost[best] = tc;
          i = best;
        }
      }
      return top;
    };

    pushHeap(startIdx, 0);
    const dirs = [
      [-1, 0, 1],
      [1, 0, 1],
      [0, -1, 1],
      [0, 1, 1],
      [-1, -1, 1.4142],
      [1, -1, 1.4142],
      [-1, 1, 1.4142],
      [1, 1, 1.4142],
    ];

    while (heapLen > 0) {
      const u = popHeap();
      if (visited[u]) continue;
      visited[u] = 1;
      const ux = u % N;
      const uz = Math.floor(u / N);
      const hu = gridH[u];
      const du = distArr[u];

      for (let d = 0; d < 8; d++) {
        const vx = ux + dirs[d][0];
        const vz = uz + dirs[d][1];
        if (vx < 0 || vx >= N || vz < 0 || vz >= N) continue;
        const v = vz * N + vx;
        if (visited[v]) continue;

        const hv = gridH[v];
        // Heavily penalize mountain tops and steep uphill climbs so routes follow low saddles & valleys
        const aboveBasin = Math.max(0, hv - minH);
        const climb = Math.max(0, hv - hu);
        const peakPenalty = Math.pow(aboveBasin * 0.032, 1.55);
        const climbPenalty = climb * 3.4;
        const stepCost = dirs[d][2] * (14 + peakPenalty + climbPenalty);
        const cand = du + stepCost;
        if (cand < distArr[v]) {
          distArr[v] = cand;
          parent[v] = u;
          pushHeap(v, cand);
        }
      }
    }

    for (let ti = 0; ti < targets.length; ti++) {
      const st = targets[ti];
      const az = st.bearingDeg * DEG2RAD;
      const distM = this.beaconHorizonDistM(st.distanceKm);
      const bx = Math.sin(az) * distM;
      const bz = -Math.cos(az) * distM;

      const tix = Math.max(0, Math.min(N - 1, Math.round((bx + halfSpan) / cellM)));
      const tiz = Math.max(0, Math.min(N - 1, Math.round((bz + halfSpan) / cellM)));
      let cur = tiz * N + tix;

      const rawPts: Array<[number, number]> = [[bx, bz]];
      let guard = 0;
      while (cur !== -1 && cur !== startIdx && guard < 240) {
        const cx = -halfSpan + (cur % N) * cellM;
        const cz = -halfSpan + Math.floor(cur / N) * cellM;
        if (Math.hypot(cx, cz) > 54) {
          rawPts.push([cx, cz]);
        }
        cur = parent[cur];
        guard++;
      }
      if (rawPts.length < 2) continue;
      rawPts.reverse();

      // Anchor start neatly at 55 m perimeter along first step direction
      const firstDx = rawPts[0][0];
      const firstDz = rawPts[0][1];
      const firstLen = Math.max(1, Math.hypot(firstDx, firstDz));
      rawPts.unshift([(firstDx / firstLen) * 55, (firstDz / firstLen) * 55]);

      // Two Chaikin corner-smoothing passes so the path glides cleanly around ridges
      let pts = rawPts;
      for (let pass = 0; pass < 2; pass++) {
        const next: Array<[number, number]> = [pts[0]];
        for (let k = 0; k < pts.length - 1; k++) {
          const [ax, azP] = pts[k];
          const [bxP, bzP] = pts[k + 1];
          next.push([ax * 0.75 + bxP * 0.25, azP * 0.75 + bzP * 0.25]);
          next.push([ax * 0.25 + bxP * 0.75, azP * 0.25 + bzP * 0.75]);
        }
        next.push(pts[pts.length - 1]);
        pts = next;
      }

      const isDownhill = st.elevDiffM < -15;
      const isUphill = st.elevDiffM > 15;
      const routeHex = isDownhill ? 0x10b981 : st.alpineTrackId ? 0x38bdf8 : isUphill ? 0xf59e0b : 0x22d3ee;

      // Build terrain-hugging 3D glowing ribbon mesh (visible across zoom levels & 6m/45m/Above)
      const ribbonVerts: number[] = [];
      const ribbonIdx: number[] = [];
      for (let k = 0; k < pts.length; k++) {
        const [px, pz] = pts[k];
        const prev = pts[Math.max(0, k - 1)];
        const nxt = pts[Math.min(pts.length - 1, k + 1)];
        let tx = nxt[0] - prev[0];
        let tz = nxt[1] - prev[1];
        const tLen = Math.max(0.001, Math.hypot(tx, tz));
        tx /= tLen;
        tz /= tLen;
        const nx = -tz;
        const nz = tx;
        const rDist = Math.hypot(px, pz);
        const halfW = Math.min(24, 3.2 + rDist * 0.0038);
        const lx = px + nx * halfW;
        const lz = pz + nz * halfW;
        const rx = px - nx * halfW;
        const rz = pz - nz * halfW;
        const ly = this.heightAt(lx, lz) + 2.6;
        const ry = this.heightAt(rx, rz) + 2.6;
        ribbonVerts.push(lx, ly, lz, rx, ry, rz);

        if (k < pts.length - 1) {
          const base = k * 2;
          ribbonIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }

      const ribbonGeo = this.trackGeo(new THREE.BufferGeometry());
      ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribbonVerts, 3));
      ribbonGeo.setIndex(ribbonIdx);
      const ribbonMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: routeHex,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
      ribbonMesh.renderOrder = 3;
      this.valleyRoutesGroup.add(ribbonMesh);

      // Add clickable mid-pass markers along the saddle corridor
      const midIdx = Math.floor(pts.length * 0.45);
      const [mx, mz] = pts[midIdx];
      const my = this.heightAt(mx, mz);
      const pylonGeo = this.trackGeo(new THREE.ConeGeometry(16, 46, 5));
      const pylonMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: routeHex, transparent: true, opacity: 0.9 })
      );
      const pylon = new THREE.Mesh(pylonGeo, pylonMat);
      pylon.position.set(mx, my + 24, mz);
      const straightMidY = this.heightAt(bx * 0.45, bz * 0.45);
      const savedM = Math.max(0, Math.round(straightMidY - my));
      pylon.userData.landmark = {
        id: `route-pass-${st.id}`,
        name: `Valley Pass → ${st.shortName}`,
        category: isDownhill ? 'Downhill Valley Corridor' : 'Mountain-Avoidance Corridor',
        dimensionsLabel: `${formatDistanceKm(st.distanceKm)} to station · ${formatElevDiffM(st.elevDiffM)} · ${savedM > 15 ? `Avoids +${savedM} m crest` : 'Low-grade glacier pass'}`,
        xM: mx,
        zM: mz,
        summary: `Peak-avoiding traverse corridor following lowest valley saddles from ${bp.shortName} toward ${st.name}. Switch to ${st.shortName} or launch Snowcat/Ski.`,
        nearbyStationId: st.id,
      } satisfies LandmarkMeta;
      this.valleyRoutesGroup.add(pylon);
      this.interactables.push(pylon);
    }

    this.valleyRoutesGroup.visible = this.showValleyRoutes;
  }

  private buildInnerTerrain(bp: WalkStationBlueprint, detailTex: THREE.Texture): void {
    const size = 840;
    const segs = 180; // ~64,800 crisp terrain triangles for rock ridges & valleys
    const geo = this.trackGeo(new THREE.PlaneGeometry(size, size, segs, segs));
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.heightAt(x, z));
    }

    geo.computeVertexNormals();
    const normAttr = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const seaY = getLocalSeaLevelY(bp, this.reliefExaggeration);
    const bathyScale = 220 + this.reliefExaggeration * 240;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = normAttr.getY(i); // 1 = flat, < 0.85 = steep slope
      const slopeSteep = Math.max(0, Math.min(1, (0.94 - ny) * 3.8));
      const dist = Math.hypot(x, z);
      const { landMask } = sampleRegionalTopo(bp, x, z);

      if (landMask < 0.25 && y < seaY + 2) {
        const depthNorm = Math.max(0, Math.min(1, (seaY - y) / bathyScale));
        const band = Math.sin(depthNorm * 16) * 0.035;
        c.setRGB(
          Math.max(0.03, 0.20 - depthNorm * 0.16 + band),
          Math.max(0.09, 0.56 - depthNorm * 0.42 + band),
          Math.max(0.24, 0.86 - depthNorm * 0.54 + band)
        );
      } else if (bp.biome === 'ice-shelf' || bp.biome === 'ice-plateau') {
        if (bp.id === 'neumayer' && Math.abs(x) < 5.5 && zMInRange(z, 10, 40) && y < -0.5) {
          c.set('#64748b');
        } else {
          // Glacial blue tint in low valleys & crisp white wind-packed crests
          const valleyBlue = Math.max(0, Math.min(1, (-y + 4) / 22));
          c.setRGB(
            0.94 - valleyBlue * 0.24 - slopeSteep * 0.12,
            0.97 - valleyBlue * 0.10 - slopeSteep * 0.06,
            1.0
          );
        }
      } else if (bp.biome === 'nunatak-rock') {
        const padFactor = 1 - smoothstep(42, 90, dist);
        const rockExposed = padFactor > 0.35 || slopeSteep > 0.32 || fbm2D(x * 0.032 + 2.1, z * 0.032 - 5.4) > 0.48;
        if (rockExposed) {
          const shade = 0.78 + 0.34 * hash2D(Math.round(x), Math.round(z));
          c.setRGB(0.25 * shade, 0.26 * shade, 0.30 * shade);
        } else {
          const valleyBlue = Math.max(0, Math.min(1, (-y + 2) / 36));
          c.setRGB(0.90 - valleyBlue * 0.18, 0.94 - valleyBlue * 0.08, 0.99);
        }
      } else {
        if (slopeSteep > 0.28 || (dist < 46 && fbm2D(x * 0.06, z * 0.06) < 0.65)) {
          const shade = 0.78 + 0.32 * fbm2D(x * 0.08, z * 0.08);
          c.setRGB(0.32 * shade, 0.29 * shade, 0.28 * shade);
        } else {
          const valleyBlue = Math.max(0, Math.min(1, (-y + 4) / 30));
          c.setRGB(0.91 - valleyBlue * 0.16, 0.95 - valleyBlue * 0.07, 0.99);
        }
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: detailTex,
        roughness: bp.biome === 'ice-shelf' ? 0.72 : 0.86,
        metalness: 0.03,
        flatShading: this.showTriangleMesh,
      })
    );
    this.applyPolarTerrainShader(mat, true);
    this.terrainSurfaceMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.worldGroup.add(mesh);
    this.terrainMeshes.push(mesh);

    // Crisp topographic triangle wireframe overlay for inspecting hills & valleys
    const wireMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: this.infragreenMode ? 0x34d399 : 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: this.infragreenMode ? 0.38 : 0.24,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    this.terrainWireMats.push(wireMat);

    const wireMesh = new THREE.Mesh(geo, wireMat);
    wireMesh.visible = this.showTriangleMesh;
    this.worldGroup.add(wireMesh);
    this.terrainWireMeshes.push(wireMesh);
  }

  private buildOuterHorizonTerrain(bp: WalkStationBlueprint): void {
    const radialSteps = 120;
    const angularSteps = 216; // ~51,840 faceted horizon triangles
    const rMin = 415;
    const rMax = 26500;

    const vertices: number[] = [];
    const indices: number[] = [];

    for (let ir = 0; ir <= radialSteps; ir++) {
      const t = ir / radialSteps;
      const r = rMin * Math.pow(rMax / rMin, t);
      for (let ia = 0; ia <= angularSteps; ia++) {
        const theta = (ia / angularSteps) * Math.PI * 2;
        const x = Math.sin(theta) * r;
        const z = -Math.cos(theta) * r;
        const y = this.heightAt(x, z);
        vertices.push(x, y, z);
      }
    }

    const rowStride = angularSteps + 1;
    for (let ir = 0; ir < radialSteps; ir++) {
      for (let ia = 0; ia < angularSteps; ia++) {
        const a = ir * rowStride + ia;
        const b = a + 1;
        const d = (ir + 1) * rowStride + ia;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const seaY = getLocalSeaLevelY(bp, this.reliefExaggeration);
    const bathyScale = 450 + this.reliefExaggeration * 520;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const slopeSteep = Math.max(0, Math.min(1, (0.94 - norm.getY(i)) * 4.0));
      const { landMask } = sampleRegionalTopo(bp, x, z);

      if (landMask < 0.24 && y < seaY + 8) {
        // Hypsometric submarine seafloor: radiant cyan shelf plunging to deep cobalt trench
        const depthNorm = Math.max(0, Math.min(1, (seaY - y) / bathyScale));
        const bathyContour = Math.sin(depthNorm * 24) * 0.04;
        c.setRGB(
          Math.max(0.03, 0.18 - depthNorm * 0.14 + bathyContour + slopeSteep * 0.07),
          Math.max(0.10, 0.56 - depthNorm * 0.42 + bathyContour + slopeSteep * 0.06),
          Math.max(0.24, 0.88 - depthNorm * 0.54 + bathyContour + slopeSteep * 0.08)
        );
      } else if (landMask >= 0.22 && landMask < 0.72 && slopeSteep > 0.18 && y >= seaY - 12) {
        // Crisp sunlit Ice Wall coastal cliff bands stepping out of the sea!
        c.setRGB(0.56 + slopeSteep * 0.26, 0.84 + slopeSteep * 0.12, 0.99);
      } else if (bp.biome === 'ice-shelf' || bp.biome === 'ice-plateau') {
        if (y < seaY + 6 && landMask < 0.5) {
          c.set('#38bdf8');
        } else {
          const elevGlow = Math.max(0, Math.min(1, y / (280 + this.reliefExaggeration * 180)));
          c.setRGB(0.84 - slopeSteep * 0.16 + elevGlow * 0.14, 0.91 - slopeSteep * 0.09, 0.99);
        }
      } else {
        const rockExposed =
          slopeSteep > 0.34 ||
          (bp.biome === 'nunatak-rock'
            ? y > 70 && fbm2D(x * 0.0018, z * 0.0018) > 0.44
            : landMask > 0.55 && y > 18 && slopeSteep > 0.22);
        if (rockExposed) {
          c.set('#334155');
        } else if (y < seaY + 4) {
          const depthNorm = Math.max(0, Math.min(1, (seaY - y) / bathyScale));
          c.setRGB(0.18 - depthNorm * 0.12, 0.54 - depthNorm * 0.36, 0.85 - depthNorm * 0.45);
        } else {
          const valleyBlue = Math.max(0, Math.min(1, (-y + 20) / 140));
          const crestWhite = Math.max(0, Math.min(0.12, y / 2200));
          c.setRGB(
            0.88 - valleyBlue * 0.20 + crestWhite - slopeSteep * 0.09,
            0.93 - valleyBlue * 0.08 + crestWhite - slopeSteep * 0.04,
            0.99
          );
        }
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.03,
        flatShading: this.showTriangleMesh,
      })
    );
    this.applyPolarTerrainShader(mat, false);
    this.terrainSurfaceMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = false;
    this.worldGroup.add(mesh);
    this.terrainMeshes.push(mesh);

    // Outer mountain, coastline & submarine seabed triangle wireframe overlay
    const wireMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: this.infragreenMode ? 0x10b981 : 0x0284c7,
        wireframe: true,
        transparent: true,
        opacity: this.infragreenMode ? 0.28 : 0.18,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    this.terrainWireMats.push(wireMat);

    const wireMesh = new THREE.Mesh(geo, wireMat);
    wireMesh.visible = this.showTriangleMesh;
    this.worldGroup.add(wireMesh);
    this.terrainWireMeshes.push(wireMesh);

    // Animated deep-navy Southern Ocean shader sheet so coastal water is unmistakably ocean (never matte blue ice!)
    const seaGeo = this.trackGeo(new THREE.RingGeometry(180, 26500, 144, 36));
    seaGeo.rotateX(-Math.PI / 2);
    const sPos = seaGeo.attributes.position as THREE.BufferAttribute;
    const sShore = new Float32Array(sPos.count);
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const z = sPos.getZ(i);
      const { landMask } = sampleRegionalTopo(bp, x, z);
      sShore[i] = smoothstep(0.02, 0.72, landMask);
    }
    seaGeo.setAttribute('aShore', new THREE.BufferAttribute(sShore, 1));
    const seaMat = this.createWalkOceanShaderMaterial(0.0022, this.currentVisibilityNear, this.currentVisibilityFar);
    const seaMesh = new THREE.Mesh(seaGeo, seaMat);
    seaMesh.position.y = seaY;
    seaMesh.renderOrder = 1;
    this.worldGroup.add(seaMesh);

    const seaWireMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    this.terrainWireMats.push(seaWireMat);
    const seaWireMesh = new THREE.Mesh(seaGeo, seaWireMat);
    seaWireMesh.position.y = seaY + 0.6;
    seaWireMesh.visible = this.showTriangleMesh;
    seaWireMesh.renderOrder = 2;
    this.worldGroup.add(seaWireMesh);
    this.terrainWireMeshes.push(seaWireMesh);
  }

  private polarToContinentXZ(
    bp: WalkStationBlueprint,
    px: number,
    pz: number,
    stationPolarX: number,
    stationPolarZ: number
  ): [number, number] {
    const lonRad = bp.lon * DEG2RAD;
    const cosLon = Math.cos(lonRad);
    const sinLon = Math.sin(lonRad);
    const dx = px - stationPolarX;
    const dz = pz - stationPolarZ;
    const eastProj = dx * cosLon + dz * sinLon;
    const northProj = dx * sinLon - dz * cosLon;
    return [eastProj * CONTINENT_SCALE_M, -northProj * CONTINENT_SCALE_M];
  }

  private buildAntarcticIceWalls(
    bp: WalkStationBlueprint,
    stPolarX: number,
    stPolarZ: number,
    refRawM: number,
    exagScale: number,
    seaLevelY: number
  ): void {
    const wallPos: number[] = [];
    const wallCol: number[] = [];
    const wallIdx: number[] = [];
    const crestPts: THREE.Vector3[] = [];
    const cTop = new THREE.Color('#f0f9ff');
    const cMid = new THREE.Color('#5eead4').lerp(new THREE.Color('#38bdf8'), 0.65);
    const cBot = new THREE.Color('#0c4a6e');

    const appendWallRibbon = (
      poly: Array<[number, number]>,
      isShelf: boolean,
      shelfElevM = 55
    ) => {
      const subPts: Array<[number, number]> = [];
      const stepTarget = isShelf ? 0.14 : 0.16;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(segLen / stepTarget));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          subPts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      if (subPts.length < 3) return;

      for (let i = 0; i < subPts.length; i++) {
        const p0 = subPts[i];
        const p1 = subPts[(i + 1) % subPts.length];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1e-4) continue;
        let nx = -dz / segLen;
        let nz = dx / segLen;
        const midX = (p0[0] + p1[0]) * 0.5;
        const midZ = (p0[1] + p1[1]) * 0.5;

        // Ensure normal points strictly seaward
        const dPlus = sampleTerrain(midX + nx * 0.08, midZ + nz * 0.08);
        const dMinus = sampleTerrain(midX - nx * 0.08, midZ - nz * 0.08);
        if (isShelf) {
          const plusOcean = !dPlus.isLand && !dPlus.isIceShelf;
          const minusOcean = !dMinus.isLand && !dMinus.isIceShelf;
          if (!plusOcean && !minusOcean) continue; // Inland grounded margin, not seaward Ice Barrier
          if (minusOcean && !plusOcean) {
            nx = -nx;
            nz = -nz;
          }
        } else {
          // If coastline edge borders an ice shelf directly, let the shelf's outer Barrier represent the icewall
          if (dPlus.coastSignedDist > dMinus.coastSignedDist) {
            nx = -nx;
            nz = -nz;
          }
          const seaSide = sampleTerrain(midX + nx * 0.14, midZ + nz * 0.14);
          if (seaSide.isIceShelf) continue;
        }

        const [x0, z0] = this.polarToContinentXZ(bp, p0[0], p0[1], stPolarX, stPolarZ);
        const [x1, z1] = this.polarToContinentXZ(bp, p1[0], p1[1], stPolarX, stPolarZ);

        // Crisp vertical floating ice-shelf front anchored directly at true shelf polygon edge (no seaward normal twist!)
        const topRaw = 48 + Math.max(0, shelfElevM - 40) * 0.65;
        const yTop = seaLevelY + Math.max(10, Math.min(34, (topRaw - 0) * exagScale * 1.15));
        const yBot = seaLevelY - 12 * exagScale;

        const base = wallPos.length / 3;
        wallPos.push(
          x0, yBot, z0,
          x1, yBot, z1,
          x0, yTop, z0,
          x1, yTop, z1
        );

        wallCol.push(
          cBot.r, cBot.g, cBot.b,
          cBot.r, cBot.g, cBot.b,
          cTop.r, cTop.g, cTop.b,
          cMid.r * 0.45 + cTop.r * 0.55, cMid.g * 0.45 + cTop.g * 0.55, cTop.b
        );

        wallIdx.push(
          base, base + 1, base + 2,
          base + 1, base + 3, base + 2
        );

        crestPts.push(new THREE.Vector3(x0, yTop + 1.5, z0), new THREE.Vector3(x1, yTop + 1.5, z1));
      }
    };

    // Only build calving fronts for real floating ice shelves (prevents twisted ribbon walls on concave rocky bays like Terra Nova Bay!)
    for (let s = 0; s < ICE_SHELVES.length; s++) {
      appendWallRibbon(ICE_SHELVES[s].poly, true, ICE_SHELVES[s].elevationM);
    }

    if (wallPos.length === 0) return;

    const wallGeo = this.trackGeo(new THREE.BufferGeometry());
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3));
    wallGeo.setIndex(wallIdx);
    wallGeo.computeVertexNormals();

    const wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.06,
        envMapIntensity: 0.36,
        emissive: '#0e7490',
        emissiveIntensity: 0.14,
        flatShading: true,
        side: THREE.DoubleSide,
      })
    );
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.renderOrder = 0;
    this.continentAtlasGroup.add(wallMesh);

    if (crestPts.length >= 2) {
      const crestGeo = this.trackGeo(new THREE.BufferGeometry().setFromPoints(crestPts));
      const crestMat = this.trackMat(
        new THREE.LineBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.92,
        })
      );
      const crestLines = new THREE.LineSegments(crestGeo, crestMat);
      crestLines.renderOrder = 1;
      this.continentAtlasGroup.add(crestLines);
    }
  }

  private buildFullAntarcticaAtlas(bp: WalkStationBlueprint): void {
    const [stPolarX, stPolarZ] = latLonToXZ(bp.lat, bp.lon);
    const baseGrid = getContinentAtlasBaseGrid();
    const {
      radialSteps,
      angularSteps,
      maxPolarR,
      polarX,
      polarZ,
      rawM,
      bathymetryM,
      iceSurfaceM,
      rockExposure,
      flags,
    } = baseGrid;
    const refRawM = Math.max(0, sampleAtlasGridRawM(baseGrid, stPolarX, stPolarZ));
    // Natural aspect ratio at 1× (no giant coastal cliffs!) scaling smoothly up to 10×
    const exagScale = 0.15 + this.reliefExaggeration * 0.11;
    const seaLevelY = (0 - refRawM) * exagScale;

    // 1. Cached High-Resolution Polar Atlas Antarctica & Southern Ocean Bathymetry (73,728 triangles!)
    const vertCount = polarX.length;
    const positions = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    for (let i = 0; i < vertCount; i++) {
      const [lx, lz] = this.polarToContinentXZ(bp, polarX[i], polarZ[i], stPolarX, stPolarZ);
      const y = (rawM[i] - refRawM) * exagScale;
      positions[i * 3] = lx;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = lz;
    }

    const rowStride = angularSteps + 1;
    for (let ir = 0; ir < radialSteps; ir++) {
      for (let ia = 0; ia < angularSteps; ia++) {
        const a = ir * rowStride + ia;
        const b = a + 1;
        const d = (ir + 1) * rowStride + ia;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    const continentGeo = this.trackGeo(new THREE.BufferGeometry());
    continentGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    continentGeo.setIndex(indices);
    continentGeo.computeVertexNormals();

    const normAttr = continentGeo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(vertCount * 3);
    const c = new THREE.Color();

    for (let i = 0; i < vertCount; i++) {
      const f = flags[i];
      const ny = normAttr.getY(i);
      const slopeSteep = Math.max(0, Math.min(1, (0.95 - ny) * 4.8));
      const isLand = (f & 1) !== 0;
      const isShelf = (f & 2) !== 0;
      const rockMix = Math.max(0, Math.min(1, rockExposure[i] * 0.92 + slopeSteep * 0.35 - 0.16));

      if (!isLand && !isShelf) {
        // Illuminated ocean seabed: bright turquoise continental shelf -> cobalt slope -> deep navy trench
        const depthNorm = Math.max(0, Math.min(1, -bathymetryM[i] / 6400));
        const contour = Math.sin(depthNorm * 26) * 0.04;
        const ridgeHighlight = slopeSteep * 0.14;
        c.setRGB(
          Math.max(0.03, 0.22 - depthNorm * 0.17 + contour + ridgeHighlight * 0.7),
          Math.max(0.12, 0.68 - depthNorm * 0.48 + contour + ridgeHighlight),
          Math.max(0.28, 0.94 - depthNorm * 0.52 + contour + ridgeHighlight)
        );
      } else if (isShelf) {
        // Crisp tabular glacier shelf surface with subtle cyan flow tint
        c.setRGB(0.76 - slopeSteep * 0.14, 0.92 - slopeSteep * 0.06, 1.0);
      } else {
        // Continental ice domes blended smoothly into slate-granite alpine mountain chains
        const elevNorm = Math.max(0, Math.min(1, iceSurfaceM[i] / 4000));
        const iceR = Math.min(1, 0.74 + elevNorm * 0.24 - slopeSteep * 0.22);
        const iceG = Math.min(1, 0.87 + elevNorm * 0.11 - slopeSteep * 0.11);
        const iceB = Math.min(1, 0.98 - slopeSteep * 0.04);
        const rockShade = 0.24 + (1 - slopeSteep) * 0.16 + elevNorm * 0.08;
        const rockR = rockShade * 1.04;
        const rockG = rockShade * 0.97;
        const rockB = rockShade * 1.02;
        c.setRGB(
          iceR + (rockR - iceR) * rockMix * 0.78,
          iceG + (rockG - iceG) * rockMix * 0.78,
          iceB + (rockB - iceB) * rockMix * 0.74
        );
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    continentGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const continentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.04,
        envMapIntensity: 0.28,
        flatShading: true,
      })
    );
    this.terrainSurfaceMats.push(continentMat);
    const continentMesh = new THREE.Mesh(continentGeo, continentMat);
    this.continentAtlasGroup.add(continentMesh);

    const continentWireMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: this.infragreenMode ? 0x34d399 : 0x7dd3fc,
        wireframe: true,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    this.terrainWireMats.push(continentWireMat);
    const continentWireMesh = new THREE.Mesh(continentGeo, continentWireMat);
    continentWireMesh.visible = this.showTriangleMesh;
    this.continentAtlasGroup.add(continentWireMesh);
    this.terrainWireMeshes.push(continentWireMesh);

    // 2. Vertical Extruded Antarctic Ice Wall & Great Ice Shelf Barrier Cliffs (clearly visible 3D cliff facets!)
    this.buildAntarcticIceWalls(bp, stPolarX, stPolarZ, refRawM, exagScale, seaLevelY);

    // 3. Animated Deep-Navy Southern Ocean Shader (unmistakable polar sea contrasting crisply with white ice & dark rock)
    const [poleLocalX, poleLocalZ] = this.polarToContinentXZ(bp, 0, 0, stPolarX, stPolarZ);
    const oceanRadSteps = 84;
    const oceanAngSteps = 168;
    const oPos: number[] = [];
    const oShore: number[] = [];
    const oIdx: number[] = [];
    for (let ir = 0; ir <= oceanRadSteps; ir++) {
      const rn = ir / oceanRadSteps;
      const rp = maxPolarR * Math.pow(rn, 1.05);
      for (let ia = 0; ia <= oceanAngSteps; ia++) {
        const th = (ia / oceanAngSteps) * Math.PI * 2;
        const px = Math.sin(th) * rp;
        const pz = -Math.cos(th) * rp;
        const [lx, lz] = this.polarToContinentXZ(bp, px, pz, stPolarX, stPolarZ);
        oPos.push(lx, seaLevelY, lz);
        const s = sampleTerrain(px, pz);
        oShore.push(s.isLand || s.isIceShelf ? 1.0 : smoothstep(-1800, -80, s.bathymetryM) * 0.78);
      }
    }
    const oStride = oceanAngSteps + 1;
    for (let ir = 0; ir < oceanRadSteps; ir++) {
      for (let ia = 0; ia < oceanAngSteps; ia++) {
        const a = ir * oStride + ia;
        const b = a + 1;
        const d = (ir + 1) * oStride + ia;
        const e = d + 1;
        oIdx.push(a, d, b, b, d, e);
      }
    }
    const oceanGeo = this.trackGeo(new THREE.BufferGeometry());
    oceanGeo.setAttribute('position', new THREE.Float32BufferAttribute(oPos, 3));
    oceanGeo.setAttribute('aShore', new THREE.Float32BufferAttribute(oShore, 1));
    oceanGeo.setIndex(oIdx);
    const oceanMat = this.createWalkOceanShaderMaterial(0.0014, 48000, 155000);
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.renderOrder = 1;
    this.continentAtlasGroup.add(oceanMesh);

    const oceanWireMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    this.terrainWireMats.push(oceanWireMat);
    const oceanWireMesh = new THREE.Mesh(oceanGeo, oceanWireMat);
    oceanWireMesh.visible = this.showTriangleMesh;
    oceanWireMesh.renderOrder = 2;
    this.continentAtlasGroup.add(oceanWireMesh);
    this.terrainWireMeshes.push(oceanWireMesh);

    // Subtle polar latitude ring at 60°S ocean boundary
    const ring60Pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      ring60Pts.push(
        new THREE.Vector3(
          poleLocalX + Math.sin(a) * 6.8 * CONTINENT_SCALE_M,
          seaLevelY + 18,
          poleLocalZ - Math.cos(a) * 6.8 * CONTINENT_SCALE_M
        )
      );
    }
    this.continentAtlasGroup.add(
      new THREE.Line(
        this.trackGeo(new THREE.BufferGeometry().setFromPoints(ring60Pts)),
        this.trackMat(new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24 }))
      )
    );

    // 4. All 63 Antarctic Stations rendered as sleek, nicely spaced 3D cones on the complete Antarctica map
    this.atlasStationMetas = [];
    const trackByStation = new Map(ALPINE_TRACKS.map((t) => [t.stationId, t]));
    const pinHitGeo = this.trackGeo(new THREE.SphereGeometry(65, 8, 8));
    const pinHitMat = this.trackMat(
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );

    const stationWorldMap = new Map<string, THREE.Vector3>();

    // Step A: Pre-calculate raw projected positions and styling
    interface StationPlacement {
      st: (typeof RESEARCH_STATIONS)[number];
      track: (typeof ALPINE_TRACKS)[number] | null;
      isCurrent: boolean;
      origX: number;
      origZ: number;
      x: number;
      z: number;
      sy: number;
      colorHex: number;
      pinH: number;
      coneR: number;
      coneH: number;
    }

    const placements: StationPlacement[] = [];

    for (let i = 0; i < RESEARCH_STATIONS.length; i++) {
      const st = RESEARCH_STATIONS[i];
      const [spx, spz] = latLonToXZ(st.lat, st.lon);
      const [slx, slz] = this.polarToContinentXZ(bp, spx, spz, stPolarX, stPolarZ);
      const rawStY = (sampleAtlasGridRawM(baseGrid, spx, spz) - refRawM) * exagScale;
      const sy = Math.max(seaLevelY + 2.0, rawStY);

      const track = trackByStation.get(st.id) ?? null;
      const isCurrent = st.id === bp.id;
      const colorHex = isCurrent
        ? 0xffffff
        : track
          ? 0x38bdf8
          : st.type === 'Year-round'
            ? 0xf59e0b
            : st.type === 'Seasonal'
              ? 0x10b981
              : 0xfb923c;

      // Staggered heights: active hero station stands tallest, followed by Ski/Fly hubs, then year-round & seasonal bases
      const pinH = isCurrent ? 250 : track ? 175 : st.type === 'Year-round' ? 125 : 95;
      const coneR = isCurrent ? 14 : track ? 11 : 8.5;
      const coneH = isCurrent ? 32 : track ? 24 : 18;

      placements.push({
        st,
        track,
        isCurrent,
        origX: slx,
        origZ: slz,
        x: slx,
        z: slz,
        sy,
        colorHex,
        pinH,
        coneR,
        coneH,
      });
    }

    // Step B: Multi-pass relaxed spring decluttering so clustered stations (Terra Nova Bay, King George Island, Larsemann Hills)
    // have clear, distinctive spacing without colliding or overlapping!
    const MIN_STATION_SPACING = 38; // meters in continent coordinate space
    for (let iter = 0; iter < 14; iter++) {
      for (let i = 0; i < placements.length; i++) {
        for (let j = i + 1; j < placements.length; j++) {
          const p1 = placements[i];
          const p2 = placements[j];
          const dx = p2.x - p1.x;
          const dz = p2.z - p1.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.001) {
            // Exactly coincident (co-located bases), nudge in deterministic angle
            const ang = (j * 1.618) % (Math.PI * 2);
            p2.x += Math.cos(ang) * MIN_STATION_SPACING * 0.55;
            p2.z += Math.sin(ang) * MIN_STATION_SPACING * 0.55;
            continue;
          }
          if (dist < MIN_STATION_SPACING) {
            const overlap = MIN_STATION_SPACING - dist;
            const nx = dx / dist;
            const nz = dz / dist;
            if (p1.isCurrent) {
              // Current station stays anchored firmly at its true coordinates
              p2.x += nx * overlap;
              p2.z += nz * overlap;
            } else if (p2.isCurrent) {
              p1.x -= nx * overlap;
              p1.z -= nz * overlap;
            } else {
              p1.x -= nx * overlap * 0.5;
              p1.z -= nz * overlap * 0.5;
              p2.x += nx * overlap * 0.5;
              p2.z += nz * overlap * 0.5;
            }
          }
        }
      }
    }

    // Step C: Render sleek 3D cones and clean ground pads for each station
    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      const { st, track, isCurrent, x, z, origX, origZ, sy, colorHex, pinH, coneR, coneH } = pl;
      stationWorldMap.set(st.id, new THREE.Vector3(x, sy, z));

      // If station was spaced outward from its original ground point, draw a subtle thin tether line
      const offsetDist = Math.hypot(x - origX, z - origZ);
      if (offsetDist > 5) {
        const tetherGeo = this.trackGeo(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(origX, sy + 1.2, origZ),
            new THREE.Vector3(x, sy + 1.2, z),
          ])
        );
        const tetherMat = this.trackMat(
          new THREE.LineBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.35,
          })
        );
        this.continentAtlasGroup.add(new THREE.Line(tetherGeo, tetherMat));

        // Subtle anchor dot at exact true ground origin
        const origDotGeo = this.trackGeo(new THREE.RingGeometry(1.5, 4, 12));
        origDotGeo.rotateX(-Math.PI / 2);
        const origDotMat = this.trackMat(
          new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
        );
        const origDot = new THREE.Mesh(origDotGeo, origDotMat);
        origDot.position.set(origX, sy + 1.2, origZ);
        this.continentAtlasGroup.add(origDot);
      }

      // 1. Sleek, refined ground neon pad ring (compact footprint)
      const padR = isCurrent ? 20 : track ? 15 : 10;
      const ringGeo = this.trackGeo(new THREE.RingGeometry(padR * 0.65, padR, 20));
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: colorHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isCurrent ? 0.95 : 0.68,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(x, sy + 2.5, z);
      this.continentAtlasGroup.add(ring);

      // 2. Slender tapered needle sightline column
      const stemGeo = this.trackGeo(new THREE.CylinderGeometry(0.8, 2.2, pinH, 8));
      const stemMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: isCurrent ? 0.92 : 0.75,
        })
      );
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(x, sy + pinH * 0.5, z);
      this.continentAtlasGroup.add(stem);

      // 3. Nicer 3D Cone marker: inverted sleek cone pointing down into the sightline tip
      const coneGeo = this.trackGeo(new THREE.ConeGeometry(coneR, coneH, 8));
      coneGeo.rotateX(Math.PI); // Inverted 3D cone pin pointing down!
      const coneMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: colorHex,
        })
      );
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(x, sy + pinH + coneH * 0.5, z);
      this.continentAtlasGroup.add(cone);

      // 4. Faceted crystal apex gem / halo on top of the cone
      const gemGeo = track
        ? this.trackGeo(new THREE.OctahedronGeometry(coneR * 0.75, 0))
        : this.trackGeo(new THREE.CylinderGeometry(coneR * 0.85, coneR * 0.7, 3.5, 8));
      const gemMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: colorHex,
        })
      );
      const gem = new THREE.Mesh(gemGeo, gemMat);
      gem.position.set(x, sy + pinH + coneH + 2.0, z);
      this.continentAtlasGroup.add(gem);

      // Extra illuminated beacon ring for the current active hero station
      if (isCurrent) {
        const heroHaloGeo = this.trackGeo(new THREE.RingGeometry(coneR * 1.35, coneR * 1.7, 24));
        heroHaloGeo.rotateX(-Math.PI / 2);
        const heroHaloMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          })
        );
        const heroHalo = new THREE.Mesh(heroHaloGeo, heroHaloMat);
        heroHalo.position.set(x, sy + pinH + coneH * 0.5, z);
        this.continentAtlasGroup.add(heroHalo);
      }

      // Clickable proxy hit sphere
      const hit = new THREE.Mesh(pinHitGeo, pinHitMat);
      hit.position.copy(cone.position);
      hit.userData.landmark = {
        id: `atlas-station-${st.id}`,
        name: st.name,
        category: track
          ? `Antarctic Station · Ch ${String(track.chapter).padStart(2, '0')} Ski/Fly Hub`
          : `Antarctic Station · ${st.type}`,
        dimensionsLabel: `${st.country} · ${st.elevationM.toLocaleString()} m ASL`,
        xM: x,
        zM: z,
        summary: track
          ? `${track.name}: ${track.summary} Click to enter ${st.shortName} in Station Walk.`
          : `${st.notes} Click to enter ${st.shortName} in Station Walk.`,
        nearbyStationId: st.id,
        alpineTrackId: track?.id,
        switchStationImmediate: true,
      } satisfies LandmarkMeta;
      this.continentAtlasGroup.add(hit);
      this.interactables.push(hit);

      this.atlasStationMetas.push({
        id: st.id,
        shortName: st.shortName,
        name: st.name,
        country: st.country,
        elevationM: st.elevationM,
        hasTrack: track !== null,
        trackChapter: track?.chapter ?? null,
        isCurrent,
        anchorWorld: new THREE.Vector3(x, sy + pinH + coneH + 18, z),
      });
    }

    // 5. Connected Ski & Fly Paths linking Alpine Track stations (Ch 01 -> Ch 12) + local mountain summit drops
    const sortedTracks = [...ALPINE_TRACKS].sort((a, b) => a.chapter - b.chapter);
    const arrowConeGeo = this.trackGeo(new THREE.ConeGeometry(42, 115, 8));
    arrowConeGeo.rotateX(Math.PI / 2);

    // 5a. Inter-station Ski-Fly Expedition Arcs (From -> To stations with connected paths)
    for (let i = 0; i < sortedTracks.length - 1; i++) {
      const fromT = sortedTracks[i];
      const toT = sortedTracks[i + 1];
      const pStart = stationWorldMap.get(fromT.stationId);
      const pEnd = stationWorldMap.get(toT.stationId);
      if (!pStart || !pEnd) continue;

      const chordDist = pStart.distanceTo(pEnd);
      const arcLift = Math.max(420, Math.min(1850, chordDist * 0.24));
      const mid1 = pStart.clone().lerp(pEnd, 0.33);
      mid1.y = Math.max(pStart.y, pEnd.y) + arcLift * 0.85;
      const mid2 = pStart.clone().lerp(pEnd, 0.67);
      mid2.y = Math.max(pStart.y, pEnd.y) + arcLift * 0.85;

      const curve = new THREE.CatmullRomCurve3([
        pStart.clone().setY(pStart.y + 90),
        mid1,
        mid2,
        pEnd.clone().setY(pEnd.y + 90),
      ]);

      const tubeGeo = this.trackGeo(new THREE.TubeGeometry(curve, 36, 36, 7, false));
      const isActiveLeg = fromT.stationId === bp.id || toT.stationId === bp.id;
      const legColor = isActiveLeg ? 0xfbbf24 : 0x38bdf8;
      const tubeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: legColor,
          transparent: true,
          opacity: isActiveLeg ? 0.95 : 0.78,
        })
      );
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      this.skiFlyPathsGroup.add(tubeMesh);

      // Directional Fly/Ski chevrons along arc
      const arrowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: isActiveLeg ? 0xfef08a : 0x7dd3fc }));
      for (const u of [0.35, 0.68]) {
        const pt = curve.getPointAt(u);
        const tan = curve.getTangentAt(u);
        const arrow = new THREE.Mesh(arrowConeGeo, arrowMat);
        arrow.position.copy(pt);
        arrow.lookAt(pt.clone().add(tan));
        this.skiFlyPathsGroup.add(arrow);
      }

      // Clickable invisible tube to inspect or launch the Ski-Fly corridor
      const hitTubeGeo = this.trackGeo(new THREE.TubeGeometry(curve, 22, 135, 6, false));
      const hitTube = new THREE.Mesh(hitTubeGeo, pinHitMat);
      const midPt = curve.getPointAt(0.5);
      hitTube.userData.landmark = {
        id: `skifly-${fromT.id}-to-${toT.id}`,
        name: `Ski-Fly Path: ${fromT.stationName} → ${toT.stationName}`,
        category: `Connected Ski/Fly Corridor · CH ${String(fromT.chapter).padStart(2, '0')} → ${String(toT.chapter).padStart(2, '0')}`,
        dimensionsLabel: `${fromT.name} (${fromT.verticalDropM}m drop) → ${toT.name}`,
        xM: midPt.x,
        zM: midPt.z,
        summary: `Connected expedition route from ${fromT.stationName} (${fromT.summitElevM}m summit) to ${toT.stationName}. Click Ski/Wingsuit or Walk to explore either station.`,
        nearbyStationId: toT.stationId,
        alpineTrackId: fromT.id,
      } satisfies LandmarkMeta;
      this.skiFlyPathsGroup.add(hitTube);
      this.interactables.push(hitTube);
    }

    // 5b. Local Summit-to-Station Ski & Wingsuit Drop Vectors on Antarctica terrain
    for (let i = 0; i < sortedTracks.length; i++) {
      const tr = sortedTracks[i];
      const [sumPx, sumPz] = latLonToXZ(tr.summitLat, tr.summitLon);
      const [drpPx, drpPz] = latLonToXZ(tr.dropLat, tr.dropLon);
      let [sx, sz] = this.polarToContinentXZ(bp, sumPx, sumPz, stPolarX, stPolarZ);
      const [dx, dz] = this.polarToContinentXZ(bp, drpPx, drpPz, stPolarX, stPolarZ);
      const vecX = sx - dx;
      const vecZ = sz - dz;
      const len = Math.hypot(vecX, vecZ);
      if (len < 320) {
        const ang = len > 1 ? Math.atan2(vecZ, vecX) : i * 0.9;
        sx = dx + Math.cos(ang) * 320;
        sz = dz + Math.sin(ang) * 320;
      }
      const sumY = (sampleAtlasGridRawM(baseGrid, sumPx, sumPz) - refRawM) * exagScale + 220;
      const drpY = (sampleAtlasGridRawM(baseGrid, drpPx, drpPz) - refRawM) * exagScale + 65;

      const dropCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, sumY, sz),
        new THREE.Vector3((sx + dx) * 0.5, (sumY + drpY) * 0.5 + 110, (sz + dz) * 0.5),
        new THREE.Vector3(dx, drpY, dz),
      ]);
      const dropGeo = this.trackGeo(new THREE.TubeGeometry(dropCurve, 16, 22, 6, false));
      const dropMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x34d399 }));
      this.skiFlyPathsGroup.add(new THREE.Mesh(dropGeo, dropMat));
    }

    this.skiFlyPathsGroup.visible = this.showSkiFlyPaths;
  }

  private buildStructure(bp: WalkStationBlueprint, spec: WalkStructureSpec): void {
    const groundY = this.heightAt(spec.xM, spec.zM);
    const g = new THREE.Group();
    g.position.set(spec.xM, groundY, spec.zM);
    g.rotation.y = -spec.yawDeg * DEG2RAD;

    const wallTex = this.trackTex(makeRibbedWallTexture(spec.wallColor, spec.accentColor));
    const wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: wallTex,
        roughness: 0.55,
        metalness: 0.25,
      })
    );
    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.roofColor,
        roughness: 0.65,
        metalness: 0.35,
      })
    );
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#475569',
        roughness: 0.48,
        metalness: 0.72,
      })
    );
    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: '#fbbf24',
        emissiveIntensity: 0.35,
        roughness: 0.15,
        metalness: 0.8,
      })
    );
    const accentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.accentColor,
        roughness: 0.5,
        metalness: 0.3,
      })
    );

    if (spec.kind === 'hall' || spec.kind === 'annex' || spec.kind === 'admin-tower') {
      const hullGeo = this.trackGeo(new THREE.BoxGeometry(spec.widthM, spec.heightM, spec.lengthM));
      const hull = new THREE.Mesh(hullGeo, wallMat);
      hull.position.y = spec.stiltsM + spec.heightM / 2;
      hull.castShadow = true;
      hull.receiveShadow = true;
      g.add(hull);

      // Sloped or parapet roof cap
      const roofGeo = this.trackGeo(
        new THREE.BoxGeometry(spec.widthM + 0.5, 0.45, spec.lengthM + 0.5)
      );
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = spec.stiltsM + spec.heightM + 0.22;
      roof.castShadow = true;
      g.add(roof);

      // Recessed window strips along long sides
      const rows = spec.kind === 'admin-tower' ? 3 : 1;
      for (let r = 0; r < rows; r++) {
        const wy = spec.stiltsM + spec.heightM * ((r + 0.55) / (rows + 0.1));
        const winGeo = this.trackGeo(new THREE.BoxGeometry(spec.widthM * 0.78, 1.05, spec.lengthM + 0.08));
        const win = new THREE.Mesh(winGeo, glassMat);
        win.position.y = wy;
        g.add(win);
      }

      // Steel foundation piers underneath
      const colsX = Math.max(2, Math.round(spec.widthM / 7));
      const pierGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.28, spec.stiltsM + 0.6, 8));
      for (let ix = 0; ix < colsX; ix++) {
        const px = -spec.widthM * 0.42 + (ix / (colsX - 1)) * spec.widthM * 0.84;
        for (const pz of [-spec.lengthM * 0.36, spec.lengthM * 0.36]) {
          const pier = new THREE.Mesh(pierGeo, steelMat);
          pier.position.set(px, spec.stiltsM / 2 - 0.1, pz);
          pier.castShadow = true;
          g.add(pier);
        }
      }

      // Entrance stair & landing porch on front face (+Z)
      const porchGeo = this.trackGeo(new THREE.BoxGeometry(3.2, 0.35, 2.2));
      const porch = new THREE.Mesh(porchGeo, steelMat);
      porch.position.set(0, spec.stiltsM + 0.15, spec.lengthM / 2 + 1.0);
      g.add(porch);

      this.registerBoxCollider(spec);
    } else if (spec.kind === 'elevated-deck') {
      // Neumayer III: 68 m x 24.5 m aerodynamic steel hull jacked 6 m on 16 hydraulic bipod piers!
      const deckH = 9.4; // two-level laboratory & accommodation hull
      const hullGeo = this.trackGeo(new THREE.BoxGeometry(spec.widthM, deckH, spec.lengthM));
      const hull = new THREE.Mesh(hullGeo, wallMat);
      hull.position.y = spec.stiltsM + deckH / 2;
      hull.castShadow = true;
      hull.receiveShadow = true;
      g.add(hull);

      // Tapered wind-deflector snow skirts along bottom edge
      const apronGeo = this.trackGeo(new THREE.BoxGeometry(spec.widthM + 0.8, 0.8, spec.lengthM + 0.8));
      const apron = new THREE.Mesh(apronGeo, accentMat);
      apron.position.y = spec.stiltsM + 0.4;
      g.add(apron);

      // Continuous observation deck windows
      for (const wy of [spec.stiltsM + 3.2, spec.stiltsM + 6.8]) {
        const winGeo = this.trackGeo(new THREE.BoxGeometry(spec.widthM * 0.84, 1.15, spec.lengthM + 0.1));
        const win = new THREE.Mesh(winGeo, glassMat);
        win.position.y = wy;
        g.add(win);
      }

      // Iconic upper balloon launch & weather observatory penthouse reaching 29.2 m total!
      const shedH = spec.heightM - deckH;
      const shedW = 14;
      const shedL = 13;
      const shedGeo = this.trackGeo(new THREE.BoxGeometry(shedW, shedH, shedL));
      const shed = new THREE.Mesh(shedGeo, roofMat);
      shed.position.set(12, spec.stiltsM + deckH + shedH / 2, 0);
      shed.castShadow = true;
      g.add(shed);

      // Roof communication mast
      const rMastGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 0.25, 6.5, 8));
      const rMast = new THREE.Mesh(rMastGeo, accentMat);
      rMast.position.set(-16, spec.stiltsM + deckH + 3.2, 0);
      g.add(rMast);

      // 16 Hydraulic Bipod Stilt Legs (8 pairs along the 68 m hull) — walkable underneath!
      const legGeo = this.trackGeo(new THREE.CylinderGeometry(0.36, 0.48, spec.stiltsM + 1.2, 10));
      const padGeo = this.trackGeo(new THREE.BoxGeometry(2.1, 0.5, 2.1));
      for (let i = 0; i < 8; i++) {
        const px = -spec.widthM * 0.43 + (i / 7) * spec.widthM * 0.86;
        for (const pz of [-spec.lengthM * 0.36, spec.lengthM * 0.36]) {
          const leg = new THREE.Mesh(legGeo, steelMat);
          leg.position.set(px, spec.stiltsM / 2, pz);
          leg.castShadow = true;
          g.add(leg);

          const pad = new THREE.Mesh(padGeo, accentMat);
          pad.position.set(px, 0.25, pz);
          g.add(pad);

          this.circleColliders.push({
            xM: spec.xM + px,
            zM: spec.zM + pz,
            radiusM: 1.05,
          });
        }
      }
    } else if (spec.kind === 'garage-ramp') {
      // Dark cavern retaining walls + snow threshold portal
      const wallH = spec.heightM;
      const sideGeo = this.trackGeo(new THREE.BoxGeometry(0.7, wallH, spec.lengthM));
      const leftWall = new THREE.Mesh(sideGeo, steelMat);
      leftWall.position.set(-spec.widthM / 2, -1.6, 0);
      g.add(leftWall);
      const rightWall = new THREE.Mesh(sideGeo, steelMat);
      rightWall.position.set(spec.widthM / 2, -1.6, 0);
      g.add(rightWall);

      const portalGeo = this.trackGeo(new THREE.BoxGeometry(spec.widthM + 1, 2.4, 3.2));
      const portal = new THREE.Mesh(portalGeo, accentMat);
      portal.position.set(0, -1.2, -spec.lengthM / 2 + 1.5);
      g.add(portal);
    } else if (spec.kind === 'radome') {
      const r = spec.widthM * 0.5;
      // Octagonal reinforced pedestal
      const pedGeo = this.trackGeo(
        new THREE.CylinderGeometry(r * 0.62, r * 0.78, spec.stiltsM + 0.8, 8)
      );
      const ped = new THREE.Mesh(pedGeo, steelMat);
      ped.position.y = spec.stiltsM / 2;
      ped.castShadow = true;
      g.add(ped);

      const domeTex = this.trackTex(makeGeodesicRadomeTexture(spec.accentColor));
      const domeMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: domeTex,
          roughness: 0.35,
          metalness: 0.08,
        })
      );
      const domeGeo = this.trackGeo(new THREE.SphereGeometry(r, 24, 18));
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.y = spec.stiltsM + r * 0.82;
      dome.castShadow = true;
      g.add(dome);

      this.circleColliders.push({
        xM: spec.xM,
        zM: spec.zM,
        radiusM: r * 0.85,
      });
    } else if (spec.kind === 'met-mast') {
      // Tall red/white segmented lattice tower + guy wires
      const segs = 6;
      const segH = spec.heightM / segs;
      for (let i = 0; i < segs; i++) {
        const sGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.38, segH, 6));
        const sMat = i % 2 === 0 ? accentMat : wallMat;
        const seg = new THREE.Mesh(sGeo, i % 2 === 0 ? wallMat : roofMat);
        seg.position.y = i * segH + segH / 2;
        seg.castShadow = true;
        g.add(seg);
        void sMat;
      }
      // Sensor crossarms
      for (const armY of [spec.heightM * 0.35, spec.heightM * 0.68, spec.heightM * 0.96]) {
        const armGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 0.1, 0.12));
        const arm = new THREE.Mesh(armGeo, steelMat);
        arm.position.y = armY;
        g.add(arm);
      }
      // 3 guy wires anchored outward at 6 m radius
      const wireMat = this.trackMat(
        new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 })
      );
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const wGeo = this.trackGeo(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, spec.heightM * 0.85, 0),
            new THREE.Vector3(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5),
          ])
        );
        g.add(new THREE.Line(wGeo, wireMat));
      }
      this.circleColliders.push({ xM: spec.xM, zM: spec.zM, radiusM: 1.4 });
    } else if (spec.kind === 'wind-turbine') {
      const mastGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.68, spec.heightM, 12));
      const mast = new THREE.Mesh(mastGeo, wallMat);
      mast.position.y = spec.heightM / 2;
      mast.castShadow = true;
      g.add(mast);

      const nacelleGeo = this.trackGeo(new THREE.BoxGeometry(1.4, 1.3, 3.0));
      const nacelle = new THREE.Mesh(nacelleGeo, roofMat);
      nacelle.position.set(0, spec.heightM + 0.3, 0);
      g.add(nacelle);

      const rotor = new THREE.Group();
      rotor.position.set(0, spec.heightM + 0.3, 1.7);
      const bladeGeo = this.trackGeo(new THREE.BoxGeometry(0.45, 7.2, 0.14));
      bladeGeo.translate(0, 3.6, 0);
      for (let b = 0; b < 3; b++) {
        const pivot = new THREE.Group();
        pivot.rotation.z = (b / 3) * Math.PI * 2;
        const blade = new THREE.Mesh(bladeGeo, wallMat);
        pivot.add(blade);
        rotor.add(pivot);
      }
      g.add(rotor);
      this.animatedTurbineRotors.push(rotor);
      this.circleColliders.push({ xM: spec.xM, zM: spec.zM, radiusM: 1.5 });
    } else if (spec.kind === 'pansy-array') {
      // Grid of cross-dipole atmospheric radar antennas using InstancedMesh
      const cols = 7;
      const rows = 6;
      const count = cols * rows;
      const mastGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.08, spec.heightM, 6));
      const barGeo = this.trackGeo(new THREE.BoxGeometry(2.8, 0.08, 0.08));
      const instMasts = new THREE.InstancedMesh(mastGeo, steelMat, count);
      const instBars = new THREE.InstancedMesh(barGeo, accentMat, count);
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (let ix = 0; ix < cols; ix++) {
        for (let iz = 0; iz < rows; iz++) {
          const px = -spec.widthM * 0.45 + (ix / (cols - 1)) * spec.widthM * 0.9;
          const pz = -spec.lengthM * 0.45 + (iz / (rows - 1)) * spec.lengthM * 0.9;
          dummy.position.set(px, spec.heightM / 2, pz);
          dummy.rotation.y = 0;
          dummy.updateMatrix();
          instMasts.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(px, spec.heightM - 0.1, pz);
          dummy.rotation.y = Math.PI / 4;
          dummy.updateMatrix();
          instBars.setMatrixAt(idx, dummy.matrix);
          idx++;
        }
      }
      g.add(instMasts);
      g.add(instBars);
    } else if (spec.kind === 'helipad') {
      const padTex = this.trackTex(makeHelipadTexture(spec.wallColor, spec.accentColor));
      const padMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: padTex,
          roughness: 0.85,
          metalness: 0.05,
        })
      );
      const padGeo = this.trackGeo(
        new THREE.BoxGeometry(spec.widthM, Math.max(0.25, spec.heightM), spec.lengthM)
      );
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.y = 0.12;
      pad.receiveShadow = true;
      g.add(pad);
    }

    // Invisible clickable hit volume for accurate landmark inspection
    const hitGeo = this.trackGeo(
      new THREE.BoxGeometry(
        Math.max(spec.widthM, 4),
        Math.max(spec.heightM + spec.stiltsM, 4),
        Math.max(spec.lengthM, 4)
      )
    );
    const hitMat = this.trackMat(
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.y = (spec.stiltsM + spec.heightM) * 0.5;
    const totalH = spec.stiltsM + spec.heightM;
    const meta: LandmarkMeta = {
      id: spec.id,
      name: spec.name,
      category: spec.category,
      dimensionsLabel:
        spec.stiltsM >= 3.5
          ? `${spec.widthM} m × ${spec.lengthM} m · ${totalH.toFixed(1)} m (${spec.stiltsM} m stilts)`
          : `${spec.widthM} m × ${spec.lengthM} m × ${totalH.toFixed(1)} m H`,
      xM: spec.xM,
      zM: spec.zM,
      summary: spec.summary,
    };
    hitMesh.userData.landmark = meta;
    g.add(hitMesh);
    this.interactables.push(hitMesh);

    this.worldGroup.add(g);
  }

  private registerBoxCollider(spec: WalkStructureSpec): void {
    const rad = Math.abs(spec.yawDeg) * DEG2RAD;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const halfW = (spec.widthM * c + spec.lengthM * s) * 0.5 + 0.8;
    const halfL = (spec.widthM * s + spec.lengthM * c) * 0.5 + 0.8;
    this.boxColliders.push({
      minX: spec.xM - halfW,
      maxX: spec.xM + halfW,
      minZ: spec.zM - halfL,
      maxZ: spec.zM + halfL,
    });
  }

  private buildSnowcat(
    bp: WalkStationBlueprint,
    xM: number,
    zM: number,
    yawDeg: number,
    index: number
  ): void {
    // True 1:1 PistenBully 300 Polar: 5.4 m long × 4.2 m wide × 2.9 m tall
    const y = this.heightAt(xM, zM);
    const g = new THREE.Group();
    g.position.set(xM, y, zM);
    g.rotation.y = -yawDeg * DEG2RAD;

    const redMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.3 })
    );
    const darkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.75, metalness: 0.45 })
    );
    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: '#38bdf8',
        emissiveIntensity: 0.25,
        roughness: 0.12,
        metalness: 0.85,
      })
    );
    const amberMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f59e0b',
        emissiveIntensity: 0.8,
      })
    );

    // Dual wide rubber tracks (1.15 m wide each, 4.9 m long, 0.85 m high)
    const trackGeo = this.trackGeo(new THREE.BoxGeometry(1.15, 0.85, 4.9));
    for (const tx of [-1.42, 1.42]) {
      const tr = new THREE.Mesh(trackGeo, darkMat);
      tr.position.set(tx, 0.43, 0);
      tr.castShadow = true;
      g.add(tr);
    }

    // Chassis deck
    const deckGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 0.75, 4.6));
    const deck = new THREE.Mesh(deckGeo, redMat);
    deck.position.set(0, 1.1, 0);
    deck.castShadow = true;
    g.add(deck);

    // Forward glass cab (top at ~2.85 m)
    const cabGeo = this.trackGeo(new THREE.BoxGeometry(2.35, 1.35, 2.05));
    const cab = new THREE.Mesh(cabGeo, redMat);
    cab.position.set(0, 2.15, -0.95);
    cab.castShadow = true;
    g.add(cab);

    const winGeo = this.trackGeo(new THREE.BoxGeometry(2.4, 0.78, 1.8));
    const win = new THREE.Mesh(winGeo, glassMat);
    win.position.set(0, 2.28, -1.05);
    g.add(win);

    // Rear heated passenger/cargo box
    const cargoGeo = this.trackGeo(new THREE.BoxGeometry(2.3, 1.15, 2.1));
    const cargo = new THREE.Mesh(cargoGeo, redMat);
    cargo.position.set(0, 2.05, 1.25);
    cargo.castShadow = true;
    g.add(cargo);

    // Front snow-plow blade (4.2 m wide)
    const bladeGeo = this.trackGeo(new THREE.BoxGeometry(4.2, 0.95, 0.35));
    const blade = new THREE.Mesh(bladeGeo, darkMat);
    blade.position.set(0, 0.65, -2.85);
    blade.castShadow = true;
    g.add(blade);

    // Roof amber beacon
    const beaconGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10));
    const beacon = new THREE.Mesh(beaconGeo, amberMat);
    beacon.position.set(0, 2.94, -1.1);
    g.add(beacon);

    // Clickable hit proxy
    const hitGeo = this.trackGeo(new THREE.BoxGeometry(4.4, 3.2, 5.8));
    const hitMat = this.trackMat(
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.y = 1.6;
    hit.userData.landmark = {
      id: `snowcat-${index}`,
      name: `PistenBully 300 Polar #${index + 1}`,
      category: 'Tracked Expedition Vehicle',
      dimensionsLabel: '5.4 m L × 4.2 m blade × 2.9 m H',
      xM,
      zM,
      summary:
        'Heavy polar tracked tractor pulling sled trains, carving snow aprons, and grooming blue-ice & skiway runways.',
    } satisfies LandmarkMeta;
    g.add(hit);
    this.interactables.push(hit);

    this.circleColliders.push({ xM, zM, radiusM: 3.1 });
    this.worldGroup.add(g);
  }

  private buildProps(bp: WalkStationBlueprint): void {
    // 1. Cluster of 200L Jet-A1 Polar Fuel Drums (0.58 m dia × 0.89 m tall)
    const [fx, fz] = bp.propClusters.fuelDrumsXZ;
    const drumGeo = this.trackGeo(new THREE.CylinderGeometry(0.29, 0.29, 0.89, 10));
    const drumMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.5, metalness: 0.4 })
    );
    const drumCount = 18;
    const drumInst = new THREE.InstancedMesh(drumGeo, drumMat, drumCount);
    drumInst.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < drumCount; i++) {
      const col = i % 6;
      const row = Math.floor(i / 6);
      const dx = fx + col * 0.78;
      const dz = fz + row * 0.78;
      const dy = this.heightAt(dx, dz);
      dummy.position.set(dx, dy + 0.445, dz);
      dummy.rotation.set(0, hash2D(i, 2) * Math.PI, 0);
      dummy.updateMatrix();
      drumInst.setMatrixAt(i, dummy.matrix);
    }
    this.worldGroup.add(drumInst);

    // 2. Bamboo & Black/Red Trail Route Flags (2.2 m poles)
    const [sx, sz] = bp.propClusters.flagLineFrom;
    const [ex, ez] = bp.propClusters.flagLineTo;
    const flagCount = 9;
    const poleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.85 }));
    const clothMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        side: THREE.DoubleSide,
        roughness: 0.75,
      })
    );
    const poleGeo = this.trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 2.2, 6));
    const clothGeo = this.trackGeo(new THREE.PlaneGeometry(0.45, 0.3));
    for (let i = 0; i < flagCount; i++) {
      const t = i / (flagCount - 1);
      const px = sx + (ex - sx) * t;
      const pz = sz + (ez - sz) * t;
      const py = this.heightAt(px, pz);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(px, py + 1.1, pz);
      this.worldGroup.add(pole);

      const cloth = new THREE.Mesh(clothGeo, clothMat);
      cloth.position.set(px + 0.22, py + 2.0, pz);
      this.worldGroup.add(cloth);
      this.animatedFlagMeshes.push(cloth);
    }

    // 3. Exposed Gneiss Boulders for Nunatak / Island sites
    if (bp.propClusters.rockCount > 0) {
      const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
      const rockMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.92, metalness: 0.05 })
      );
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, bp.propClusters.rockCount);
      rocks.castShadow = true;
      for (let i = 0; i < bp.propClusters.rockCount; i++) {
        const angle = hash2D(i * 1.7, 9.1) * Math.PI * 2;
        const r = 34 + hash2D(3.2, i * 2.9) * 115;
        const rx = Math.cos(angle) * r;
        const rz = Math.sin(angle) * r;
        const ry = this.heightAt(rx, rz);
        const s = 0.45 + hash2D(rx, rz) * 1.4;
        dummy.position.set(rx, ry + s * 0.28, rz);
        dummy.scale.set(s * 1.3, s * 0.65, s);
        dummy.rotation.set(hash2D(i, 1), hash2D(i, 4), hash2D(i, 7));
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
      }
      this.worldGroup.add(rocks);
    }
  }

  public setStation(stationId: WalkStationId): void {
    if (this.blueprint.id === stationId) return;
    this.blueprint = getWalkStationBlueprint(stationId);
    this.selectedLandmark = null;
    this.walkTarget = null;
    this.waypointMesh.visible = false;
    this.buildStationWorld();
    this.buildMetricRings();
    this.resetStart();
  }

  private applyInfragreenAtmosphere(enabled: boolean): void {
    this.infragreenMode = enabled;
    this.terrainShaderUniforms.uPolarEnhance.value = enabled ? 0.0 : 1.0;
    this.continentsGroup.visible = enabled;

    if (this.terrainWireMats[0]) {
      this.terrainWireMats[0].color.setHex(enabled ? 0x34d399 : 0x38bdf8);
      this.terrainWireMats[0].opacity = enabled ? 0.42 : 0.32;
    }
    if (this.terrainWireMats[1]) {
      this.terrainWireMats[1].color.setHex(enabled ? 0x10b981 : 0x0284c7);
      this.terrainWireMats[1].opacity = enabled ? 0.32 : 0.24;
    }

    if (enabled) {
      this.skyMat.uniforms.topColor.value.set('#020c06');
      this.skyMat.uniforms.midColor.value.set('#072915');
      this.skyMat.uniforms.horizonColor.value.set('#114d28');
      this.skyMat.uniforms.showSunHalo.value = 0.0;
      this.skyMat.uniforms.uAurora.value = 0.0;
      this.snowMat.color.setHex(0x6ee7b7);
      this.snowMat.opacity = 0.26;
      this.scene.fog = new THREE.Fog(0x092e18, 16000, 62000);
      this.hemiLight.color.set('#86efac');
      this.hemiLight.groundColor.set('#064e3b');
      this.hemiLight.intensity = 0.85;
      this.sunLight.color.set('#bbf7d0');
      this.sunLight.intensity = 2.05;
      this.rimLight.color.set('#34d399');
      this.rimLight.intensity = 0.95;
      this.fillLight.color.set('#059669');
      this.fillLight.intensity = 0.4;
      this.renderer.toneMappingExposure = 1.12;
      this.oceanUniformState.deep.set('#021c12');
      this.oceanUniformState.mid.set('#064e3b');
      this.oceanUniformState.shallow.set('#10b981');
      this.oceanUniformState.fog.set('#092e18');
      this.oceanUniformState.sunColor.set('#bbf7d0');
      this.syncOceanMaterials();
    } else {
      this.applyAtmospherePresetVisuals(this.atmospherePreset);
    }
  }

  public setInfragreenMode(enabled: boolean): void {
    this.applyInfragreenAtmosphere(enabled);
    this.emitTelemetry(true);
  }

  public setShowTriangleMesh(show: boolean): void {
    this.showTriangleMesh = show;
    for (const wm of this.terrainWireMeshes) {
      wm.visible = show;
    }
    for (const mat of this.terrainSurfaceMats) {
      mat.flatShading = show;
      mat.needsUpdate = true;
    }
    this.emitTelemetry(true);
  }

  public setShowNearbyBeacons(show: boolean): void {
    this.showNearbyBeacons = show;
    this.nearbyBeaconsGroup.visible = show;
    this.emitTelemetry(true);
  }

  public setShowValleyRoutes(show: boolean): void {
    this.showValleyRoutes = show;
    this.valleyRoutesGroup.visible = show && this.zoomPullbackM < CONTINENT_VIEW_ZOOM_M;
    this.emitTelemetry(true);
  }

  public setShowSkiFlyPaths(show: boolean): void {
    this.showSkiFlyPaths = show;
    this.skiFlyPathsGroup.visible = show;
    this.emitTelemetry(true);
  }

  private rebuildReliefWorld(): void {
    this.lastExagBuildAt = performance.now();
    this.buildStationWorld();
    this.buildMetricRings();
    if (this.walkTarget) {
      const gy = this.heightAt(this.walkTarget.xM, this.walkTarget.zM);
      this.waypointMesh.position.y = gy + 0.05;
    }
    this.emitTelemetry(true);
  }

  public setReliefExaggeration(mult: number): void {
    const next = Math.max(1.0, Math.min(MAX_RELIEF_EXAGGERATION, Number(mult.toFixed(1))));
    if (Math.abs(next - this.reliefExaggeration) < 0.05) return;
    this.reliefExaggeration = next;

    // Throttle heavy terrain mesh rebuilds during live range-slider scrubbing while keeping 100% responsive UI state
    const elapsed = performance.now() - this.lastExagBuildAt;
    if (this.exagRebuildTimer !== null) {
      window.clearTimeout(this.exagRebuildTimer);
      this.exagRebuildTimer = null;
    }
    if (elapsed >= 75) {
      this.rebuildReliefWorld();
    } else {
      this.emitTelemetry(true);
      this.exagRebuildTimer = window.setTimeout(() => {
        this.exagRebuildTimer = null;
        if (!this.disposed) this.rebuildReliefWorld();
      }, 75);
    }
  }

  public zoomBy(deltaM: number): void {
    const minPull = this.eyePreset === 'walk-2m' ? 0 : 2.4;
    const next = Math.max(minPull, Math.min(17500, this.targetZoomPullbackM + deltaM));
    if (this.targetZoomPullbackM < 8 && next >= 8 && this.targetPitchRad > -12 * DEG2RAD) {
      this.targetPitchRad = -24 * DEG2RAD;
    } else if (next >= CONTINENT_VIEW_ZOOM_M && this.targetPitchRad > -38 * DEG2RAD) {
      this.targetPitchRad = -52 * DEG2RAD;
    }
    this.targetZoomPullbackM = next;
    this.emitTelemetry(true);
  }

  public zoomStep(dir: 1 | -1): void {
    const base = Math.max(14, this.targetZoomPullbackM);
    const step = dir > 0 ? Math.max(10, base * 0.52) : -Math.max(10, base * 0.36);
    this.zoomBy(step);
  }

  public setAntarcticaOverview(): void {
    this.eyePreset = 'overhead';
    this.walkTarget = null;
    this.waypointMesh.visible = false;
    this.targetPlayerX = 0;
    this.targetPlayerZ = 0;
    this.targetEyeHeightM = 14;
    this.targetYawRad = 0.15;
    this.targetPitchRad = -58 * DEG2RAD;
    this.targetZoomPullbackM = FULL_ANTARCTICA_ZOOM_M;
    this.applyInfragreenAtmosphere(false);
    this.emitTelemetry(true);
  }

  public setWholeSiteOverview(): void {
    this.eyePreset = 'overhead';
    this.walkTarget = null;
    this.waypointMesh.visible = false;
    this.targetPlayerX = null;
    this.targetPlayerZ = null;
    this.targetEyeHeightM = 1.65;
    this.targetPitchRad = -34 * DEG2RAD;
    this.targetZoomPullbackM = 460;
    this.emitTelemetry(true);
  }

  public turnToBearing(bearingDeg: number): void {
    this.targetYawRad = -bearingDeg * DEG2RAD;
    this.emitTelemetry(true);
  }

  public lookAtStationCenter(): void {
    const dx = -this.playerX;
    const dz = -this.playerZ;
    if (Math.hypot(dx, dz) < 1) return;
    this.targetYawRad = Math.atan2(-dx, -dz);
    this.targetPitchRad = this.eyeHeightM > 10 || this.zoomPullbackM > 15 ? -22 * DEG2RAD : -4 * DEG2RAD;
    this.emitTelemetry(true);
  }

  public walkToPoint(xM: number, zM: number): void {
    this.targetPlayerX = null;
    this.targetPlayerZ = null;
    this.walkTarget = { xM, zM };
    const gy = this.heightAt(xM, zM);
    this.waypointMesh.position.set(xM, gy + 0.05, zM);
    this.waypointMesh.visible = true;
    this.emitTelemetry(true);
  }

  public buildContextMenuSnapshot(clientX: number, clientY: number): WalkContextMenuPayload {
    const gy = this.heightAt(this.playerX, this.playerZ);
    return {
      clientX,
      clientY,
      groundXM: this.playerX,
      groundZM: this.playerZ,
      groundElevM: this.blueprint.baseElevationM + gy,
      onGround: false,
      hitLandmark: null,
    };
  }

  public setEyePreset(preset: WalkEyePreset): void {
    this.eyePreset = preset;
    this.targetEyeHeightM = EYE_PRESET_HEIGHTS[preset];
    this.walkTarget = null;
    this.waypointMesh.visible = false;

    if (preset === 'walk-2m') {
      this.targetPlayerX = null;
      this.targetPlayerZ = null;
      this.targetZoomPullbackM = 0;
      if (this.targetPitchRad < -14 * DEG2RAD) {
        this.targetPitchRad = 4 * DEG2RAD;
      }
      this.applyInfragreenAtmosphere(false);
    } else if (preset === 'chase-behind') {
      // Default 3rd-person view right behind the sculpted explorer
      this.targetPlayerX = null;
      this.targetPlayerZ = null;
      this.targetZoomPullbackM = 9.5;
      this.targetPitchRad = -14 * DEG2RAD;
      this.applyInfragreenAtmosphere(false);
    } else if (preset === 'catwalk-6m') {
      // Elevated 6 m behind-the-character view keeping explorer clearly in front of the camera
      this.targetPlayerX = null;
      this.targetPlayerZ = null;
      this.targetEyeHeightM = 1.65;
      this.targetZoomPullbackM = 20;
      this.targetPitchRad = -18 * DEG2RAD;
      this.applyInfragreenAtmosphere(false);
    } else if (preset === 'overhead') {
      // High zoomed-out overhead view centered above the explorer & surrounding station
      this.targetPlayerX = null;
      this.targetPlayerZ = null;
      this.targetEyeHeightM = 1.65;
      this.targetPitchRad = -62 * DEG2RAD;
      this.targetZoomPullbackM = 340;
      this.applyInfragreenAtmosphere(false);
    } else {
      // 45m aerial view behind the character overlooking the explorer, complex & surrounding relief
      this.targetPlayerX = null;
      this.targetPlayerZ = null;
      this.targetEyeHeightM = 1.65;
      this.targetZoomPullbackM = 98;
      this.targetPitchRad = -28 * DEG2RAD;
      this.applyInfragreenAtmosphere(true);
    }
    this.emitTelemetry(true);
  }

  public setShowMetricGrid(show: boolean): void {
    this.showMetricGrid = show;
    this.metricGridGroup.visible = show;
  }

  public jumpToStop(stop: WalkStopSpec): void {
    this.walkTarget = null;
    this.waypointMesh.visible = false;
    this.targetPlayerX = null;
    this.targetPlayerZ = null;
    this.playerX = stop.xM;
    this.playerZ = stop.zM;
    this.targetYawRad = -stop.lookYawDeg * DEG2RAD;
    this.yawRad = this.targetYawRad;
    this.playerFacingYaw = this.targetYawRad;
    if (this.eyePreset === 'walk-2m') {
      this.targetPitchRad = stop.lookPitchDeg * DEG2RAD;
      this.pitchRad = this.targetPitchRad;
      this.targetZoomPullbackM = 0;
      this.zoomPullbackM = 0;
    } else {
      const pull = this.targetZoomPullbackM > 2.2 ? this.targetZoomPullbackM : 9.5;
      this.targetZoomPullbackM = pull;
      this.zoomPullbackM = pull;
      const pitch = this.eyePreset === 'overhead' ? -62 * DEG2RAD : -14 * DEG2RAD;
      this.targetPitchRad = pitch;
      this.pitchRad = pitch;
    }
    this.emitTelemetry(true);
  }

  public resetStart(): void {
    const { xM, zM, yawDeg } = this.blueprint.startPos;
    this.walkTarget = null;
    this.waypointMesh.visible = false;
    this.targetPlayerX = null;
    this.targetPlayerZ = null;
    this.playerX = xM;
    this.playerZ = zM;
    this.targetYawRad = -yawDeg * DEG2RAD;
    this.yawRad = this.targetYawRad;
    this.playerFacingYaw = this.targetYawRad;
    this.targetPitchRad = -14 * DEG2RAD;
    this.pitchRad = this.targetPitchRad;
    this.eyePreset = 'chase-behind';
    this.eyeHeightM = 1.65;
    this.targetEyeHeightM = 1.65;
    this.zoomPullbackM = 9.5;
    this.targetZoomPullbackM = 9.5;
    this.applyInfragreenAtmosphere(false);
    this.emitTelemetry(true);
  }

  public clearSelectedLandmark(): void {
    this.selectedLandmark = null;
    this.emitTelemetry(true);
  }

  private resolveCollisions(nx: number, nz: number): [number, number] {
    const maxR =
      this.zoomPullbackM >= CONTINENT_VIEW_ZOOM_M
        ? 14200
        : this.eyeHeightM > 12 || this.zoomPullbackM > 12
          ? 520
          : 340;
    let x = Math.max(-maxR, Math.min(maxR, nx));
    let z = Math.max(-maxR, Math.min(maxR, nz));

    // Only collide at ground/human elevation (< 10 m) so 45m Aerial flies freely above roofs
    if (this.eyeHeightM > 12 || this.zoomPullbackM > 10) return [x, z];

    const playerRadius = 0.65;
    for (let i = 0; i < this.boxColliders.length; i++) {
      const b = this.boxColliders[i];
      if (x > b.minX - playerRadius && x < b.maxX + playerRadius && z > b.minZ - playerRadius && z < b.maxZ + playerRadius) {
        const dLeft = Math.abs(x - (b.minX - playerRadius));
        const dRight = Math.abs(b.maxX + playerRadius - x);
        const dTop = Math.abs(z - (b.minZ - playerRadius));
        const dBot = Math.abs(b.maxZ + playerRadius - z);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) x = b.minX - playerRadius;
        else if (m === dRight) x = b.maxX + playerRadius;
        else if (m === dTop) z = b.minZ - playerRadius;
        else z = b.maxZ + playerRadius;
      }
    }

    for (let i = 0; i < this.circleColliders.length; i++) {
      const c = this.circleColliders[i];
      const dx = x - c.xM;
      const dz = z - c.zM;
      const minD = c.radiusM + playerRadius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        x = c.xM + (dx / d) * minD;
        z = c.zM + (dz / d) * minD;
      }
    }
    return [x, z];
  }

  private isUnderNeumayerDeck(): boolean {
    if (this.blueprint.id !== 'neumayer' || this.eyeHeightM >= 5.5) return false;
    return Math.abs(this.playerX) <= 34.5 && Math.abs(this.playerZ) <= 12.6;
  }

  private handleCanvasClick(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Check clickable buildings / Snowcats / station pins / Ski-Fly paths / horizon peaks
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    if (hits.length > 0 && hits[0].object.userData.landmark) {
      const lm = hits[0].object.userData.landmark as LandmarkMeta;
      // Clicking a rendered station in zoomed-out complete Antarctica view enters that station immediately!
      if (
        this.zoomPullbackM >= CONTINENT_VIEW_ZOOM_M &&
        lm.switchStationImmediate &&
        lm.nearbyStationId &&
        this.callbacks.onSelectContinentStation
      ) {
        this.callbacks.onSelectContinentStation(lm.nearbyStationId);
        return;
      }
      this.selectedLandmark = lm;
      this.emitTelemetry(true);
      return;
    }

    // 2. Tap-to-walk on ground within 360 m local hill/valley area (disabled in continent zoom mode)
    if (this.zoomPullbackM < CONTINENT_VIEW_ZOOM_M) {
      const groundHits = this.raycaster.intersectObjects(this.terrainMeshes, false);
      if (groundHits.length > 0) {
        const pt = groundHits[0].point;
        if (Math.hypot(pt.x, pt.z) <= 360) {
          this.targetPlayerX = null;
          this.targetPlayerZ = null;
          this.walkTarget = { xM: pt.x, zM: pt.z };
          this.waypointMesh.position.set(pt.x, pt.y + 0.05, pt.z);
          this.waypointMesh.visible = true;
          this.emitTelemetry(true);
        }
      }
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button === 2) return; // let contextmenu handle right-click
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.isDragging = false;
      return;
    }
    this.isDragging = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.totalDragDist = 0;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.lastPinchDist !== null && this.lastPinchDist > 8) {
        const pinchDelta = this.lastPinchDist - dist;
        const step = pinchDelta * Math.max(0.45, (this.targetZoomPullbackM + 14) * 0.018);
        this.zoomBy(step);
      }
      this.lastPinchDist = dist;
      return;
    }
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.totalDragDist += Math.hypot(dx, dy);

    const sensitivity = 0.0032;
    this.targetYawRad += dx * sensitivity;
    const maxPitch = this.targetZoomPullbackM > 25 ? -4 * DEG2RAD : 78 * DEG2RAD;
    this.targetPitchRad = Math.max(
      -76 * DEG2RAD,
      Math.min(maxPitch, this.targetPitchRad + dy * sensitivity)
    );
  };

  private onPointerUp = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = null;
    }
    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.totalDragDist < 6 && e.button !== 2) {
      this.handleCanvasClick(e.clientX, e.clientY);
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (!this.callbacks.onContextMenu) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    let hitLandmark: WalkContextMenuPayload['hitLandmark'] = null;
    const objHits = this.raycaster.intersectObjects(this.interactables, false);
    if (objHits.length > 0 && objHits[0].object.userData.landmark) {
      const lm = objHits[0].object.userData.landmark as LandmarkMeta;
      hitLandmark = {
        id: lm.id,
        name: lm.name,
        category: lm.category,
        nearbyStationId: lm.nearbyStationId,
        alpineTrackId: lm.alpineTrackId,
      };
    }

    let groundXM = this.playerX;
    let groundZM = this.playerZ;
    let onGround = false;
    const gHits = this.raycaster.intersectObjects(this.terrainMeshes, false);
    if (gHits.length > 0) {
      const pt = gHits[0].point;
      if (Math.hypot(pt.x, pt.z) <= 360) {
        groundXM = pt.x;
        groundZM = pt.z;
        onGround = true;
      }
    }
    const gy = this.heightAt(groundXM, groundZM);

    this.callbacks.onContextMenu({
      clientX: e.clientX,
      clientY: e.clientY,
      groundXM,
      groundZM,
      groundElevM: this.blueprint.baseElevationM + gy,
      onGround,
      hitLandmark,
    });
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const dir = Math.sign(e.deltaY);
    if (dir === 0) return;
    const scaleBase = Math.max(10, this.targetZoomPullbackM);
    // Smooth, calibrated zoom steps so scrolling is never too fast
    const step = dir > 0
      ? Math.min(120, Math.max(4, scaleBase * 0.18))
      : -Math.min(120, Math.max(4, scaleBase * 0.16));
    this.zoomBy(step);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      if (k.startsWith('arrow')) e.preventDefault();
      this.keys.add(k);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = () => {
    this.keys.clear();
    this.activePointers.clear();
    this.lastPinchDist = null;
    this.isDragging = false;
  };

  private onResize = () => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onWebGlContextLost = (ev: Event) => {
    ev.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    dom.addEventListener('webglcontextlost', this.onWebGlContextLost);
  }

  private emitTelemetry(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastTelemetryAt < 90) return;
    this.lastTelemetryAt = now;

    const groundLocal = this.heightAt(this.playerX, this.playerZ);
    const compassDeg = (((-this.yawRad * RAD2DEG) % 360) + 360) % 360;
    const continentViewActive = this.zoomPullbackM >= CONTINENT_VIEW_ZOOM_M;

    let selected: WalkTelemetry['selectedLandmark'] = null;
    if (this.selectedLandmark) {
      const lm = this.selectedLandmark;
      const dx = lm.xM - this.playerX;
      const dz = lm.zM - this.playerZ;
      const dist = Math.hypot(dx, dz);
      const bearing = (((Math.atan2(dx, -dz) * RAD2DEG) % 360) + 360) % 360;
      selected = {
        id: lm.id,
        name: lm.name,
        category: lm.category,
        dimensionsLabel: lm.dimensionsLabel,
        distanceM: dist,
        bearingDeg: bearing,
        summary: lm.summary,
        nearbyStationId: lm.nearbyStationId,
        alpineTrackId: lm.alpineTrackId,
      };
    }

    this.callbacks.onTelemetry({
      stationId: this.blueprint.id,
      eyePreset: this.eyePreset,
      xM: this.playerX,
      zM: this.playerZ,
      groundElevM: this.blueprint.baseElevationM + groundLocal,
      eyeHeightM: this.camera.position.y - groundLocal,
      compassDeg,
      pitchDeg: this.pitchRad * RAD2DEG,
      autoWalkActive: this.walkTarget !== null,
      underDeck: this.isUnderNeumayerDeck(),
      infragreenActive: this.infragreenMode,
      triangleMeshActive: this.showTriangleMesh,
      nearbyBeaconsActive: this.showNearbyBeacons,
      valleyRoutesActive: this.showValleyRoutes,
      skiFlyPathsActive: this.showSkiFlyPaths,
      continentViewActive,
      reliefExaggeration: this.reliefExaggeration,
      zoomPullbackM: Math.round(this.zoomPullbackM),
      selectedLandmark: selected,
    });
  }

  private emitHudFrame(): void {
    if (!this.callbacks.onHudFrame) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const groundLocal = this.heightAt(this.playerX, this.playerZ);
    const compassDeg = (((-this.yawRad * RAD2DEG) % 360) + 360) % 360;
    const continentViewActive = this.zoomPullbackM >= CONTINENT_VIEW_ZOOM_M;

    const continents: ProjectedContinentHud[] = [];
    if (this.infragreenMode && width > 0 && height > 0) {
      this.camera.updateMatrixWorld();
      for (let i = 0; i < this.continentMetas.length; i++) {
        const cm = this.continentMetas[i];
        this.projVec.copy(cm.anchorWorld).project(this.camera);
        const visible =
          this.projVec.z < 1 &&
          this.projVec.z > -1 &&
          this.projVec.x > -1.05 &&
          this.projVec.x < 1.05 &&
          this.projVec.y > -0.95 &&
          this.projVec.y < 0.95;
        continents.push({
          id: cm.id,
          name: cm.name,
          shortCode: cm.shortCode,
          distanceKm: cm.distanceKm,
          bearingDeg: cm.bearingDeg,
          peakLabel: cm.peakLabel,
          maxElevM: cm.maxElevM,
          x: (this.projVec.x * 0.5 + 0.5) * width,
          y: (-this.projVec.y * 0.5 + 0.5) * height,
          visible,
        });
      }
    }

    const nearbyStations: ProjectedNearbyStationHud[] = [];
    if (this.showNearbyBeacons && !continentViewActive && width > 0 && height > 0) {
      this.camera.updateMatrixWorld();
      for (let i = 0; i < this.nearbyBeaconMetas.length; i++) {
        const bm = this.nearbyBeaconMetas[i];
        this.projVec.copy(bm.anchorWorld).project(this.camera);
        const visible =
          this.projVec.z < 1 &&
          this.projVec.z > -1 &&
          this.projVec.x > -0.96 &&
          this.projVec.x < 0.96 &&
          this.projVec.y > -0.82 &&
          this.projVec.y < 0.88;
        nearbyStations.push({
          id: bm.station.id,
          shortName: bm.station.shortName,
          distanceKm: bm.station.distanceKm,
          bearingDeg: bm.station.bearingDeg,
          elevDiffM: bm.station.elevDiffM,
          hasTrack: bm.station.alpineTrackId !== null,
          x: (this.projVec.x * 0.5 + 0.5) * width,
          y: (-this.projVec.y * 0.5 + 0.5) * height,
          visible,
        });
      }
    }

    const atlasStations: ProjectedAtlasStationHud[] = [];
    if (continentViewActive && width > 0 && height > 0) {
      this.camera.updateMatrixWorld();
      for (let i = 0; i < this.atlasStationMetas.length; i++) {
        const am = this.atlasStationMetas[i];
        this.projVec.copy(am.anchorWorld).project(this.camera);
        const visible =
          this.projVec.z < 1 &&
          this.projVec.z > -1 &&
          this.projVec.x > -0.94 &&
          this.projVec.x < 0.94 &&
          this.projVec.y > -0.82 &&
          this.projVec.y < 0.86;
        atlasStations.push({
          id: am.id,
          shortName: am.shortName,
          name: am.name,
          country: am.country,
          elevationM: am.elevationM,
          hasTrack: am.hasTrack,
          trackChapter: am.trackChapter,
          isCurrent: am.isCurrent,
          x: (this.projVec.x * 0.5 + 0.5) * width,
          y: (-this.projVec.y * 0.5 + 0.5) * height,
          visible,
        });
      }
    }

    this.callbacks.onHudFrame({
      compassDeg,
      pitchDeg: this.pitchRad * RAD2DEG,
      fovDeg: this.camera.fov,
      eyeHeightM: this.camera.position.y - groundLocal,
      groundElevM: this.blueprint.baseElevationM + groundLocal,
      zoomPullbackM: this.zoomPullbackM,
      infragreenActive: this.infragreenMode,
      nearbyBeaconsActive: this.showNearbyBeacons,
      continentViewActive,
      continents,
      nearbyStations,
      atlasStations,
    });
  }

  private step(dt: number, elapsedSec: number): void {
    // Smooth eye height & zoom transitions (2m <-> 6m <-> 45m <-> Zoom Out 17,500 m Antarctica)
    const eyeLerp = Math.min(1, dt * 6);
    this.eyeHeightM += (this.targetEyeHeightM - this.eyeHeightM) * eyeLerp;
    this.zoomPullbackM += (this.targetZoomPullbackM - this.zoomPullbackM) * Math.min(1, dt * 8);

    const continentViewActive = this.zoomPullbackM >= CONTINENT_VIEW_ZOOM_M;
    this.continentAtlasGroup.visible = continentViewActive;
    this.skiFlyPathsGroup.visible = continentViewActive && this.showSkiFlyPaths;
    this.worldGroup.visible = !continentViewActive;
    this.nearbyBeaconsGroup.visible = !continentViewActive && this.showNearbyBeacons;
    this.valleyRoutesGroup.visible = !continentViewActive && this.showValleyRoutes;
    this.metricGridGroup.visible = !continentViewActive && this.showMetricGrid;

    // Dynamically scale camera near clipping plane & fog distances so full Antarctica renders crystal-clear
    const desiredNear = continentViewActive ? 14 : this.zoomPullbackM > 80 ? 1.5 : 0.18;
    if (Math.abs(this.camera.near - desiredNear) > 0.2) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }
    if (!this.infragreenMode && this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = continentViewActive ? 48000 : this.currentVisibilityNear + this.zoomPullbackM * 8;
      this.scene.fog.far = continentViewActive ? 155000 : this.currentVisibilityFar + this.zoomPullbackM * 24;
    }

    // Grazing polar sun + cool shadow bounce in zoomed-out Antarctica view for sharp mountain/cliff triangle shading
    if (!this.infragreenMode) {
      if (continentViewActive) {
        this.sunLight.position.set(165, 82, -135);
        this.sunLight.intensity = 2.85;
        this.rimLight.position.set(-160, 75, 145);
        this.rimLight.intensity = 1.25;
        this.hemiLight.intensity = 0.56;
      } else {
        this.positionSun();
        this.sunLight.intensity = 2.65;
        this.rimLight.intensity = 1.05;
        this.hemiLight.intensity = 0.64;
      }
    }

    // Smooth look damping
    const lookLerp = Math.min(1, dt * 14);
    this.yawRad += (this.targetYawRad - this.yawRad) * lookLerp;
    this.pitchRad += (this.targetPitchRad - this.pitchRad) * lookLerp;

    // WASD + Arrow manual walking / panning
    let fwd = 0;
    let strafe = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) fwd += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) fwd -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) strafe += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) strafe -= 1;

    const isJog = this.keys.has('shift');
    const baseSpeed = this.zoomPullbackM > 30 ? Math.max(22, this.zoomPullbackM * 0.28) : this.eyeHeightM > 15 ? 18 : isJog ? 6.2 : 2.6;

    const prevPX = this.playerX;
    const prevPZ = this.playerZ;
    if (fwd !== 0 || strafe !== 0) {
      this.walkTarget = null;
      this.targetPlayerX = null;
      this.targetPlayerZ = null;
      this.waypointMesh.visible = false;
      const len = Math.hypot(fwd, strafe);
      const nf = fwd / len;
      const ns = strafe / len;
      const sinY = Math.sin(this.yawRad);
      const cosY = Math.cos(this.yawRad);
      const vx = (-sinY * nf + cosY * ns) * baseSpeed * dt;
      const vz = (-cosY * nf - sinY * ns) * baseSpeed * dt;
      const [rx, rz] = this.resolveCollisions(this.playerX + vx, this.playerZ + vz);
      this.playerX = rx;
      this.playerZ = rz;
    } else if (this.walkTarget) {
      this.targetPlayerX = null;
      this.targetPlayerZ = null;
      const dx = this.walkTarget.xM - this.playerX;
      const dz = this.walkTarget.zM - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.45) {
        this.walkTarget = null;
        this.waypointMesh.visible = false;
      } else {
        const stepDist = Math.min(dist, (this.eyeHeightM > 15 ? 16 : 3.2) * dt);
        const [rx, rz] = this.resolveCollisions(
          this.playerX + (dx / dist) * stepDist,
          this.playerZ + (dz / dist) * stepDist
        );
        if (Math.hypot(rx - this.playerX, rz - this.playerZ) < stepDist * 0.15) {
          this.walkTarget = null;
          this.waypointMesh.visible = false;
        } else {
          this.playerX = rx;
          this.playerZ = rz;
        }
      }
    } else if (this.targetPlayerX !== null && this.targetPlayerZ !== null) {
      const k = Math.min(1, dt * 6);
      this.playerX += (this.targetPlayerX - this.playerX) * k;
      this.playerZ += (this.targetPlayerZ - this.playerZ) * k;
      if (Math.hypot(this.targetPlayerX - this.playerX, this.targetPlayerZ - this.playerZ) < 0.1) {
        this.playerX = this.targetPlayerX;
        this.playerZ = this.targetPlayerZ;
        this.targetPlayerX = null;
        this.targetPlayerZ = null;
      }
    }

    // Update camera at true ground height + eyeHeightM + optional zoomed aerial / chase orbit pullback
    const groundY = continentViewActive ? 0 : this.heightAt(this.playerX, this.playerZ);
    const focusY = groundY + this.eyeHeightM;
    const moveDx = this.playerX - prevPX;
    const moveDz = this.playerZ - prevPZ;
    const moveSpeed = Math.hypot(moveDx, moveDz) / Math.max(0.001, dt);

    if (moveSpeed > 0.25 && this.targetPlayerX === null) {
      const targetFacing = Math.atan2(moveDx, moveDz);
      let diff = targetFacing - this.playerFacingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerFacingYaw += diff * Math.min(1, dt * 10);
      this.walkPhase += Math.min(14, moveSpeed * 1.4) * dt;

      // Sync crunching snow footsteps to stride phase when walking near ground level
      if (!continentViewActive && this.zoomPullbackM < 45 && this.eyeHeightM < 12) {
        const halfCycle = Math.floor(this.walkPhase / Math.PI);
        if (halfCycle !== this.lastStepHalfCycle) {
          this.lastStepHalfCycle = halfCycle;
          const intensity = Math.max(0.45, Math.min(1.25, moveSpeed / 3.2));
          this.callbacks.onFootstep?.(intensity);
        }
      }
    } else {
      this.walkPhase *= Math.max(0, 1 - dt * 5);
      this.lastStepHalfCycle = Math.floor(this.walkPhase / Math.PI);
    }

    // Throttled spatial audio environment update (wind speed, building shelter attenuation, turbine hum)
    if (this.callbacks.onAudioEnv && elapsedSec - this.lastAudioEnvAt > 0.16) {
      this.lastAudioEnvAt = elapsedSec;
      let shelterFactor = this.isUnderNeumayerDeck() ? 0.58 : 0;
      if (continentViewActive) {
        shelterFactor = 0.42;
      } else if (this.zoomPullbackM < 180) {
        for (let i = 0; i < this.boxColliders.length; i++) {
          const bc = this.boxColliders[i];
          const cx = Math.max(bc.minX, Math.min(bc.maxX, this.playerX));
          const cz = Math.max(bc.minZ, Math.min(bc.maxZ, this.playerZ));
          const d = Math.hypot(this.playerX - cx, this.playerZ - cz);
          if (d < 9.5) {
            shelterFactor = Math.max(shelterFactor, (1 - d / 9.5) * 0.62);
          }
        }
      }
      const distFromCore = Math.hypot(this.playerX, this.playerZ);
      const turbineProximity = Math.max(0, Math.min(1, 1 - distFromCore / 160));
      this.callbacks.onAudioEnv({
        windSpeedMs: continentViewActive ? Math.max(6, this.currentWindMs * 0.8) : this.currentWindMs,
        shelterFactor,
        turbineProximity: continentViewActive ? 0.08 : turbineProximity,
      });
    }

    // Show sculpted triangle-mesh explorer in Behind, 6m, 45m, Above & whenever zoomed out
    const showExplorer =
      !continentViewActive &&
      (this.eyePreset !== 'walk-2m' || this.zoomPullbackM >= 2.2);
    this.explorerRig.root.visible = showExplorer;
    if (showExplorer) {
      this.explorerRig.root.position.set(this.playerX, groundY, this.playerZ);
      this.explorerRig.root.rotation.y = this.playerFacingYaw;
      // Gently scale up at 45m / Above so your explorer always reads clearly in front of you
      const visScale =
        this.zoomPullbackM > 50 ? 1 + (this.zoomPullbackM - 50) * 0.015 : 1;
      this.explorerRig.root.scale.setScalar(Math.min(5.5, visScale));

      const swing = moveSpeed > 0.25 ? Math.sin(this.walkPhase) * 0.42 : 0;
      this.explorerRig.leftLeg.rotation.x = swing;
      this.explorerRig.rightLeg.rotation.x = -swing;
      this.explorerRig.leftKnee.rotation.x = Math.max(0, -swing * 0.6);
      this.explorerRig.rightKnee.rotation.x = Math.max(0, swing * 0.6);
      this.explorerRig.leftArm.rotation.x = -swing * 0.75;
      this.explorerRig.rightArm.rotation.x = swing * 0.75;
    }

    if (this.zoomPullbackM > 0.08) {
      const cosP = Math.cos(this.pitchRad);
      const fwdX = -Math.sin(this.yawRad) * cosP;
      const fwdY = Math.sin(this.pitchRad);
      const fwdZ = -Math.cos(this.yawRad) * cosP;
      const camX = this.playerX - fwdX * this.zoomPullbackM;
      const camZ = this.playerZ - fwdZ * this.zoomPullbackM;
      const camGround = continentViewActive ? -800 : this.heightAt(camX, camZ);
      const minClear = continentViewActive ? 140 : this.zoomPullbackM < 18 ? 1.5 : 4.0;
      const camY = Math.max(focusY - fwdY * this.zoomPullbackM, camGround + minClear);
      this.camera.position.set(camX, camY, camZ);
    } else {
      this.camera.position.set(this.playerX, focusY, this.playerZ);
    }
    this.camera.rotation.y = this.yawRad;
    this.camera.rotation.x = this.pitchRad;
    this.camera.rotation.z = 0;

    // Advance sky & ocean shader time (waves, aurora curtains & twinkling stars)
    if (this.skyMat.uniforms.uTime) {
      this.skyMat.uniforms.uTime.value = elapsedSec;
    }
    const oNear = continentViewActive ? 48000 : this.currentVisibilityNear + this.zoomPullbackM * 8;
    const oFar = continentViewActive ? 155000 : this.currentVisibilityFar + this.zoomPullbackM * 24;
    for (const oMat of this.oceanShaderMats) {
      oMat.uniforms.uTime.value = elapsedSec;
      oMat.uniforms.uFogNear.value = oNear;
      oMat.uniforms.uFogFar.value = oFar;
    }

    // Live wind-driven katabatic spindrift wrapping around camera (hidden in zoomed-out full Antarctica mode)
    const showSnow = !continentViewActive && this.zoomPullbackM < 420;
    this.snowPoints.visible = showSnow;
    if (showSnow) {
      const sAttr = this.snowGeo.attributes.position as THREE.BufferAttribute;
      const arr = sAttr.array as Float32Array;
      const windX = Math.sin(this.currentWindDirRad) * this.currentWindMs * 0.95;
      const windZ = -Math.cos(this.currentWindDirRad) * this.currentWindMs * 0.95;
      const fallSpeed = 1.15 + this.currentWindMs * 0.08;
      const span = 116;
      const half = span * 0.5;
      const baseX = this.camera.position.x;
      const baseY = this.camera.position.y - 8;
      const baseZ = this.camera.position.z;
      for (let i = 0; i < this.snowCount; i++) {
        const sp = this.snowSpeeds[i];
        const i3 = i * 3;
        const ox = this.snowBaseOffsets[i3] + windX * elapsedSec * sp;
        const oy = this.snowBaseOffsets[i3 + 1] - fallSpeed * elapsedSec * sp;
        const oz = this.snowBaseOffsets[i3 + 2] + windZ * elapsedSec * sp;
        arr[i3] = baseX + ((((ox % span) + span) % span) - half);
        arr[i3 + 1] = baseY + ((((oy % 32) + 32) % 32));
        arr[i3 + 2] = baseZ + ((((oz % span) + span) % span) - half);
      }
      sAttr.needsUpdate = true;
    }

    // Gentle environmental animation (wind turbine + katabatic flags scaled by live wind + pulsing waypoint)
    const windFactor = 0.6 + Math.min(2.6, this.currentWindMs * 0.12);
    for (let i = 0; i < this.animatedTurbineRotors.length; i++) {
      this.animatedTurbineRotors[i].rotation.z -= dt * 1.65 * windFactor;
    }
    for (let i = 0; i < this.animatedFlagMeshes.length; i++) {
      this.animatedFlagMeshes[i].rotation.y = Math.sin(elapsedSec * (5.2 + windFactor * 2.2) + i * 0.9) * (0.18 + Math.min(0.28, windFactor * 0.08));
    }
    if (this.waypointMesh.visible) {
      const s = 1 + Math.sin(elapsedSec * 5) * 0.12;
      this.waypointMesh.scale.set(s, 1, s);
    }

    this.emitTelemetry(false);
    this.emitHudFrame();
  }

  private loop = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.step(dt, now / 1000);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      setTimeout(() => {
        if (!this.disposed) this.rafId = requestAnimationFrame(this.loop);
      }, 45);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.exagRebuildTimer !== null) {
      window.clearTimeout(this.exagRebuildTimer);
      this.exagRebuildTimer = null;
    }
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    dom.removeEventListener('webglcontextlost', this.onWebGlContextLost);

    this.clearWorldResources();
    for (const d of this.explorerDisposables) d.dispose();
    this.snowGeo.dispose();
    this.snowMat.dispose();
    this.snowSpriteTex.dispose();
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.waypointMesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
    this.envRT.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}

function zMInRange(z: number, minZ: number, maxZ: number): boolean {
  return z >= minZ && z <= maxZ;
}
