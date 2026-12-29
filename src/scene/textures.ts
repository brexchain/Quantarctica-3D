import * as THREE from 'three';
import {
  sampleSeaIcePresence,
  sampleTemperatureC,
  sampleTerrain,
  type TerrainSample,
} from '../data/antarcticaData';
import { R_DISC, clamp, fbm2D, lerp, ridgedNoise2D, smoothstep } from '../data/polarMath';
import type { BaseMapMode, StationWeather } from '../types';

export const GRID_RES = 360;

export interface CachedTerrainGrid {
  res: number;
  isLand: Uint8Array;
  isIceShelf: Uint8Array;
  isIsland: Uint8Array;
  isRockOutcrop: Uint8Array;
  coastDist: Float32Array;
  iceSurfaceM: Float32Array;
  bedrockM: Float32Array;
  bathymetryM: Float32Array;
  iceThicknessM: Float32Array;
  iceVelocityMPerYr: Float32Array;
  gravityAnomalyMGal: Float32Array;
}

let cachedTerrainGrid: CachedTerrainGrid | null = null;

export function getCachedTerrainGrid(res = GRID_RES): CachedTerrainGrid {
  if (cachedTerrainGrid && cachedTerrainGrid.res === res) {
    return cachedTerrainGrid;
  }
  cachedTerrainGrid = buildTerrainGrid(res);
  return cachedTerrainGrid;
}

export function buildTerrainGrid(res = GRID_RES): CachedTerrainGrid {
  const count = res * res;
  const grid: CachedTerrainGrid = {
    res,
    isLand: new Uint8Array(count),
    isIceShelf: new Uint8Array(count),
    isIsland: new Uint8Array(count),
    isRockOutcrop: new Uint8Array(count),
    coastDist: new Float32Array(count),
    iceSurfaceM: new Float32Array(count),
    bedrockM: new Float32Array(count),
    bathymetryM: new Float32Array(count),
    iceThicknessM: new Float32Array(count),
    iceVelocityMPerYr: new Float32Array(count),
    gravityAnomalyMGal: new Float32Array(count),
  };

  for (let iy = 0; iy < res; iy++) {
    const z = ((iy / (res - 1)) * 2 - 1) * R_DISC;
    for (let ix = 0; ix < res; ix++) {
      const x = ((ix / (res - 1)) * 2 - 1) * R_DISC;
      const idx = iy * res + ix;
      const r = Math.hypot(x, z);
      if (r > R_DISC * 1.05) {
        grid.coastDist[idx] = -5;
        grid.bedrockM[idx] = -4600;
        grid.bathymetryM[idx] = -4600;
        continue;
      }
      const s: TerrainSample = sampleTerrain(x, z);
      grid.isLand[idx] = s.isLand ? 1 : 0;
      grid.isIceShelf[idx] = s.isIceShelf ? 1 : 0;
      grid.isIsland[idx] = s.isIsland ? 1 : 0;
      grid.isRockOutcrop[idx] = s.isRockOutcrop ? 1 : 0;
      grid.coastDist[idx] = s.coastSignedDist;
      grid.iceSurfaceM[idx] = s.iceSurfaceM;
      grid.bedrockM[idx] = s.bedrockM;
      grid.bathymetryM[idx] = s.bathymetryM;
      grid.iceThicknessM[idx] = s.iceThicknessM;
      grid.iceVelocityMPerYr[idx] = s.iceVelocityMPerYr;
      grid.gravityAnomalyMGal[idx] = s.gravityAnomalyMGal;
    }
  }

  return grid;
}

export function sampleGridBilinear(
  arr: Float32Array,
  res: number,
  x: number,
  z: number
): number {
  const fx = clamp(((x / R_DISC + 1) * 0.5) * (res - 1), 0, res - 1.001);
  const fz = clamp(((z / R_DISC + 1) * 0.5) * (res - 1), 0, res - 1.001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const i00 = iz * res + ix;
  const v00 = arr[i00];
  const v10 = arr[i00 + 1];
  const v01 = arr[i00 + res];
  const v11 = arr[i00 + res + 1];
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), tz);
}

type RGB = [number, number, number];
function sampleRamp(t: number, stops: Array<[number, RGB]>): RGB {
  const x = clamp(t, 0, 1);
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    if (x >= p0 && x <= p1) {
      const k = (x - p0) / (p1 - p0 + 1e-6);
      return [
        Math.round(lerp(c0[0], c1[0], k)),
        Math.round(lerp(c0[1], c1[1], k)),
        Math.round(lerp(c0[2], c1[2], k)),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

const BATHY_RAMP: Array<[number, RGB]> = [
  [0.0, [6, 15, 34]],
  [0.24, [11, 28, 58]],
  [0.5, [19, 52, 92]],
  [0.74, [30, 84, 130]],
  [0.9, [58, 128, 170]],
  [1.0, [94, 166, 204]],
];

const ICE_TOPO_RAMP: Array<[number, RGB]> = [
  [0.0, [160, 200, 228]],
  [0.16, [198, 220, 236]],
  [0.38, [224, 235, 245]],
  [0.68, [242, 247, 252]],
  [1.0, [252, 254, 255]],
];

const BEDROCK_RAMP: Array<[number, RGB]> = [
  [0.0, [6, 36, 68]], // deep Bentley trench
  [0.22, [16, 82, 122]], // marine basins
  [0.36, [44, 146, 168]], // coastal shelf
  [0.41, [118, 136, 128]], // paleolake / shoreline
  [0.49, [142, 114, 86]], // lower gneiss craton
  [0.64, [116, 84, 62]], // metamorphic uplands
  [0.79, [88, 66, 56]], // alpine dark dolerite
  [0.91, [138, 128, 122]], // windswept grey ridges
  [1.0, [218, 214, 210]], // frost-capped peaks
];

const TEMP_RAMP: Array<[number, RGB]> = [
  [0.0, [48, 18, 98]],
  [0.2, [30, 58, 168]],
  [0.4, [14, 134, 212]],
  [0.6, [34, 197, 178]],
  [0.78, [245, 192, 66]],
  [0.92, [238, 108, 52]],
  [1.0, [196, 38, 42]],
];

const VELOCITY_RAMP: Array<[number, RGB]> = [
  [0.0, [16, 32, 54]],
  [0.22, [20, 86, 138]],
  [0.48, [18, 178, 198]],
  [0.7, [245, 198, 66]],
  [0.88, [242, 98, 58]],
  [1.0, [232, 68, 162]],
];

const GRAVITY_RAMP: Array<[number, RGB]> = [
  [0.0, [24, 48, 142]],
  [0.28, [56, 132, 204]],
  [0.5, [224, 232, 238]],
  [0.72, [242, 152, 68]],
  [1.0, [196, 44, 52]],
];

const INFRAGREEN_BATHY_RAMP: Array<[number, RGB]> = [
  [0.0, [2, 14, 9]],
  [0.28, [4, 28, 16]],
  [0.55, [8, 52, 30]],
  [0.8, [14, 92, 52]],
  [1.0, [26, 140, 78]],
];

const INFRAGREEN_ICE_RAMP: Array<[number, RGB]> = [
  [0.0, [16, 88, 50]],
  [0.2, [26, 142, 74]],
  [0.45, [48, 198, 98]],
  [0.72, [126, 234, 128]],
  [1.0, [220, 252, 231]],
];

/**
 * Generate razor-sharp tangent-space normal map & calibrated roughness map
 * adding geological strata, alpine ridge micro-detail, sastrugi snow ripples,
 * and ocean floor fracture texture so terrain never looks like smooth clay!
 */
const cachedDetailArrays = new Map<
  string,
  { normData: Uint8Array; roughData: Uint8Array; res: number }
>();

export function createTerrainDetailMaps(
  grid: CachedTerrainGrid,
  isBedrockLayer: boolean,
  maxAnisotropy: number
): { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } {
  const res = grid.res;
  const cacheKey = `${res}|${isBedrockLayer ? 'bed' : 'ice'}`;
  const cached = cachedDetailArrays.get(cacheKey);
  if (cached) {
    const normalMap = new THREE.DataTexture(cached.normData, res, res, THREE.RGBAFormat);
    normalMap.flipY = false;
    normalMap.minFilter = THREE.LinearMipmapLinearFilter;
    normalMap.magFilter = THREE.LinearFilter;
    normalMap.generateMipmaps = true;
    normalMap.anisotropy = Math.min(8, maxAnisotropy);
    normalMap.needsUpdate = true;

    const roughnessMap = new THREE.DataTexture(cached.roughData, res, res, THREE.RGBAFormat);
    roughnessMap.flipY = false;
    roughnessMap.minFilter = THREE.LinearFilter;
    roughnessMap.magFilter = THREE.LinearFilter;
    roughnessMap.needsUpdate = true;
    return { normalMap, roughnessMap };
  }

  const normData = new Uint8Array(res * res * 4);
  const roughData = new Uint8Array(res * res * 4);
  const elevArr = isBedrockLayer ? grid.bedrockM : grid.iceSurfaceM;

  // Build crisp composite height scalar for gradient derivation
  const microH = new Float32Array(res * res);
  for (let iy = 0; iy < res; iy++) {
    const z = ((iy / (res - 1)) * 2 - 1) * R_DISC;
    for (let ix = 0; ix < res; ix++) {
      const x = ((ix / (res - 1)) * 2 - 1) * R_DISC;
      const idx = iy * res + ix;
      const isLand = grid.isLand[idx] === 1;
      const isRock = grid.isRockOutcrop[idx] === 1;
      const e = elevArr[idx];

      if (isBedrockLayer || (isLand && isRock)) {
        // Sharp fractured rock ridges & horizontal geological strata bands
        const ridge = ridgedNoise2D(x * 7.5 + 1.2, z * 7.5 - 2.3, 3) * 185;
        const strata = Math.sin(e * 0.022) * 32;
        microH[idx] = e + ridge + strata;
      } else if (isLand) {
        // Subtle wind-carved sastrugi snow ripples + glacial flow ridges
        const sastrugi =
          Math.sin(x * 16 + z * 11 + fbm2D(x * 3.5, z * 3.5, 2) * 3.0) * 18 +
          ridgedNoise2D(x * 6.5, z * 6.5, 2) * 42;
        microH[idx] = e + sastrugi;
      } else {
        // Abyssal fracture zones & bathymetric ridges
        microH[idx] = e * 0.4 + ridgedNoise2D(x * 4.5, z * 4.5, 2) * 95;
      }
    }
  }

  for (let iy = 0; iy < res; iy++) {
    const iyU = Math.max(0, iy - 1);
    const iyD = Math.min(res - 1, iy + 1);
    for (let ix = 0; ix < res; ix++) {
      const ixL = Math.max(0, ix - 1);
      const ixR = Math.min(res - 1, ix + 1);
      const idx = iy * res + ix;
      const p = idx * 4;

      const dX = (microH[iy * res + ixR] - microH[iy * res + ixL]) * 0.0046;
      const dZ = (microH[iyD * res + ix] - microH[iyU * res + ix]) * 0.0046;
      const nx = -dX;
      const ny = -dZ;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);

      normData[p] = clamp(Math.round(((nx / len) * 0.5 + 0.5) * 255), 0, 255);
      normData[p + 1] = clamp(Math.round(((ny / len) * 0.5 + 0.5) * 255), 0, 255);
      normData[p + 2] = clamp(Math.round(((nz / len) * 0.5 + 0.5) * 255), 0, 255);
      normData[p + 3] = 255;

      // Calibrated PBR roughness (0=mirror, 255=matte chalk)
      const isLand = grid.isLand[idx] === 1;
      const isShelf = grid.isIceShelf[idx] === 1;
      const isRock = grid.isRockOutcrop[idx] === 1;
      let rVal = 84; // deep ocean glossy-satin
      if (isBedrockLayer) {
        rVal = isLand ? 232 : 168;
      } else if (isLand) {
        rVal = isRock ? 238 : 196;
      } else if (isShelf) {
        rVal = 178;
      }
      roughData[p] = rVal;
      roughData[p + 1] = rVal;
      roughData[p + 2] = rVal;
      roughData[p + 3] = 255;
    }
  }

  cachedDetailArrays.set(cacheKey, { normData, roughData, res });

  const normalMap = new THREE.DataTexture(normData, res, res, THREE.RGBAFormat);
  normalMap.flipY = false;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.anisotropy = Math.min(8, maxAnisotropy);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, res, res, THREE.RGBAFormat);
  roughnessMap.flipY = false;
  roughnessMap.minFilter = THREE.LinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

export function createSurfaceTexture(
  grid: CachedTerrainGrid,
  mode: BaseMapMode,
  isBedrockLayer: boolean,
  month: number,
  showContours: boolean,
  maxAnisotropy: number,
  liveWeather?: Record<string, StationWeather>
): THREE.DataTexture {
  const res = grid.res;
  const data = new Uint8Array(res * res * 4);

  for (let iy = 0; iy < res; iy++) {
    const z = ((iy / (res - 1)) * 2 - 1) * R_DISC;
    for (let ix = 0; ix < res; ix++) {
      const x = ((ix / (res - 1)) * 2 - 1) * R_DISC;
      const idx = iy * res + ix;
      const pIdx = idx * 4;

      const isLand = grid.isLand[idx] === 1;
      const isShelf = grid.isIceShelf[idx] === 1;
      const isIsland = grid.isIsland[idx] === 1;
      const isRock = grid.isRockOutcrop[idx] === 1;
      const cDist = grid.coastDist[idx];
      const iceM = grid.iceSurfaceM[idx];
      const bedM = grid.bedrockM[idx];
      const bathyM = grid.bathymetryM[idx];
      const vel = grid.iceVelocityMPerYr[idx];
      const grav = grid.gravityAnomalyMGal[idx];

      // Crisp micro-detail grain & geological rock strata banding
      const ixL = Math.max(0, ix - 1);
      const ixR = Math.min(res - 1, ix + 1);
      const iyU = Math.max(0, iy - 1);
      const iyD = Math.min(res - 1, iy + 1);
      const elevArr = isBedrockLayer || mode === 'bedrock' ? grid.bedrockM : grid.iceSurfaceM;
      const dX = (elevArr[iy * res + ixR] - elevArr[iy * res + ixL]) * 0.0036;
      const dZ = (elevArr[iyD * res + ix] - elevArr[iyU * res + ix]) * 0.0036;
      const slope = Math.hypot(dX, dZ);
      const shade = clamp(0.95 - dX * 0.62 + dZ * 0.42, 0.5, 1.24);
      const grain = fbm2D(x * 8.5, z * 8.5, 2) * 0.055;

      let rgb: RGB = [10, 22, 48];

      if (isBedrockLayer || mode === 'bedrock') {
        if (isLand || isIsland) {
          rgb = sampleRamp((bedM + 2600) / 7200, BEDROCK_RAMP);
          // Subtle sedimentary/metamorphic strata bands on steep mountain faces
          const strataBand = Math.sin(bedM * 0.018) * 14 * smoothstep(0.08, 0.45, slope);
          const crevice = clamp(1 - slope * 0.48 + grain, 0.68, 1.12);
          rgb = [
            clamp(Math.round((rgb[0] + strataBand) * crevice), 0, 255),
            clamp(Math.round((rgb[1] + strataBand * 0.85) * crevice), 0, 255),
            clamp(Math.round((rgb[2] + strataBand * 0.72) * crevice), 0, 255),
          ];
        } else {
          rgb = sampleRamp((bathyM + 6200) / 6000, BATHY_RAMP);
        }
      } else if (mode === 'topography') {
        if (isLand) {
          if (isRock) {
            const rockT = smoothstep(400, 4200, bedM);
            rgb = [
              Math.round(lerp(56, 118, rockT) + grain * 180),
              Math.round(lerp(62, 124, rockT) + grain * 170),
              Math.round(lerp(72, 134, rockT) + grain * 165),
            ];
          } else {
            rgb = sampleRamp(iceM / 4100, ICE_TOPO_RAMP);
            // Subtle blue-ice shear flow lines on fast outlet glaciers
            const flowShade = smoothstep(260, 2400, vel) * 0.28;
            const sastrugi = (fbm2D(x * 11, z * 11, 2) * 0.5 + 0.5) * 0.06;
            rgb = [
              Math.round(lerp(rgb[0], 112, flowShade) * (0.97 + sastrugi)),
              Math.round(lerp(rgb[1], 186, flowShade) * (0.97 + sastrugi)),
              Math.round(lerp(rgb[2], 224, flowShade) * (0.98 + sastrugi)),
            ];
          }
        } else if (isShelf) {
          // Subtle tabular crevasse ripple tint on floating ice shelves
          const shelfRipple = Math.sin(x * 18 + z * 14) * 6;
          rgb = [
            clamp(Math.round(170 + shelfRipple), 0, 255),
            clamp(Math.round(212 + shelfRipple), 0, 255),
            clamp(Math.round(238 + shelfRipple * 0.7), 0, 255),
          ];
        } else if (isIsland) {
          rgb = isRock ? [76, 80, 74] : [218, 232, 244];
        } else {
          rgb = sampleRamp((bathyM + 6200) / 6000, BATHY_RAMP);
          if (cDist > -0.14) {
            const rim = smoothstep(-0.14, 0, cDist);
            rgb = [
              Math.round(lerp(rgb[0], 106, rim * 0.55)),
              Math.round(lerp(rgb[1], 198, rim * 0.55)),
              Math.round(lerp(rgb[2], 234, rim * 0.55)),
            ];
          }
        }
      } else if (mode === 'temperature') {
        const tempC = sampleTemperatureC(x, z, iceM, isLand || isIsland, month, liveWeather);
        rgb = sampleRamp((tempC + 68) / 76, TEMP_RAMP);
        if (!isLand && !isShelf && !isIsland) {
          rgb = [Math.round(rgb[0] * 0.72), Math.round(rgb[1] * 0.76), Math.round(rgb[2] * 0.85)];
        }
      } else if (mode === 'velocity') {
        if (isLand || isShelf) {
          const logV = Math.log10(Math.max(1, vel)) / Math.log10(4500);
          rgb = sampleRamp(logV, VELOCITY_RAMP);
        } else if (isIsland) {
          rgb = [68, 76, 90];
        } else {
          rgb = sampleRamp((bathyM + 6200) / 6000, BATHY_RAMP);
          rgb = [Math.round(rgb[0] * 0.58), Math.round(rgb[1] * 0.6), Math.round(rgb[2] * 0.65)];
        }
      } else if (mode === 'gravity') {
        rgb = sampleRamp((grav + 165) / 290, GRAVITY_RAMP);
        if (!isLand && !isShelf && !isIsland) {
          rgb = [Math.round(rgb[0] * 0.76), Math.round(rgb[1] * 0.78), Math.round(rgb[2] * 0.82)];
        }
      } else if (mode === 'infragreen') {
        if (isLand) {
          if (isRock) {
            // Crisp dark-obsidian outcrops contrasting sharply against phosphor snow
            const rockT = smoothstep(400, 4200, bedM);
            rgb = [
              Math.round(lerp(8, 28, rockT) + grain * 45),
              Math.round(lerp(24, 62, rockT) + grain * 75),
              Math.round(lerp(15, 36, rockT) + grain * 48),
            ];
          } else {
            rgb = sampleRamp(iceM / 4100, INFRAGREEN_ICE_RAMP);
            // Subtle luminous phosphor highlight along fast ice streams
            const flowGlow = smoothstep(220, 2200, vel) * 0.34;
            const sastrugi = (fbm2D(x * 11, z * 11, 2) * 0.5 + 0.5) * 0.08;
            rgb = [
              clamp(Math.round(lerp(rgb[0], 110, flowGlow) * (0.94 + sastrugi)), 0, 255),
              clamp(Math.round(lerp(rgb[1], 255, flowGlow) * (0.95 + sastrugi)), 0, 255),
              clamp(Math.round(lerp(rgb[2], 188, flowGlow) * (0.95 + sastrugi)), 0, 255),
            ];
          }
        } else if (isShelf) {
          const shelfRipple = Math.sin(x * 18 + z * 14) * 9;
          rgb = [
            clamp(Math.round(28 + shelfRipple * 0.4), 0, 255),
            clamp(Math.round(138 + shelfRipple), 0, 255),
            clamp(Math.round(86 + shelfRipple * 0.6), 0, 255),
          ];
        } else if (isIsland) {
          rgb = isRock ? [10, 34, 22] : [92, 222, 134];
        } else {
          rgb = sampleRamp((bathyM + 6200) / 6000, INFRAGREEN_BATHY_RAMP);
          if (cDist > -0.18) {
            const rim = smoothstep(-0.18, 0, cDist);
            rgb = [
              Math.round(lerp(rgb[0], 54, rim * 0.6)),
              Math.round(lerp(rgb[1], 220, rim * 0.6)),
              Math.round(lerp(rgb[2], 128, rim * 0.6)),
            ];
          }
        }
      }

      // Crisp Quantarctica hypsometric contour rings (500 m land / 1000 m ocean)
      if (showContours) {
        if (isLand && !isIsland) {
          const refE = isBedrockLayer || mode === 'bedrock' ? bedM : iceM;
          const step = 500;
          const frac = Math.abs(((refE % step) + step) % step);
          if (frac < 22 || frac > step - 22) {
            const k = mode === 'infragreen' ? 0.5 : mode === 'topography' && !isBedrockLayer ? 0.34 : 0.28;
            rgb = [
              Math.round(lerp(rgb[0], mode === 'infragreen' ? 187 : isBedrockLayer || mode === 'bedrock' ? 245 : 52, k)),
              Math.round(lerp(rgb[1], mode === 'infragreen' ? 255 : isBedrockLayer || mode === 'bedrock' ? 240 : 98, k)),
              Math.round(lerp(rgb[2], mode === 'infragreen' ? 208 : isBedrockLayer || mode === 'bedrock' ? 228 : 138, k)),
            ];
          }
        } else if (!isLand && !isShelf && !isIsland) {
          const step = 1000;
          const frac = Math.abs(((bathyM % step) + step) % step);
          if (frac < 28 || frac > step - 28) {
            rgb = [
              Math.round(lerp(rgb[0], mode === 'infragreen' ? 42 : 116, mode === 'infragreen' ? 0.38 : 0.22)),
              Math.round(lerp(rgb[1], mode === 'infragreen' ? 196 : 180, mode === 'infragreen' ? 0.38 : 0.22)),
              Math.round(lerp(rgb[2], mode === 'infragreen' ? 108 : 220, mode === 'infragreen' ? 0.38 : 0.22)),
            ];
          }
        }
      }

      // Razor hairline grounding line ink
      if (!isBedrockLayer && Math.abs(cDist) < 0.036 && !isIsland) {
        rgb = [
          Math.round(lerp(rgb[0], mode === 'infragreen' ? 134 : mode === 'topography' ? 32 : 240, mode === 'infragreen' ? 0.85 : 0.65)),
          Math.round(lerp(rgb[1], mode === 'infragreen' ? 255 : mode === 'topography' ? 76 : 248, mode === 'infragreen' ? 0.85 : 0.65)),
          Math.round(lerp(rgb[2], mode === 'infragreen' ? 172 : mode === 'topography' ? 118 : 255, mode === 'infragreen' ? 0.85 : 0.65)),
        ];
      }

      data[pIdx] = clamp(Math.round(rgb[0] * shade), 0, 255);
      data[pIdx + 1] = clamp(Math.round(rgb[1] * shade), 0, 255);
      data[pIdx + 2] = clamp(Math.round(rgb[2] * shade), 0, 255);
      data[pIdx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createSeaIceTexture(
  grid: CachedTerrainGrid,
  month: number,
  maxAnisotropy: number
): THREE.DataTexture {
  const res = grid.res;
  const data = new Uint8Array(res * res * 4);

  for (let iy = 0; iy < res; iy++) {
    const z = ((iy / (res - 1)) * 2 - 1) * R_DISC;
    for (let ix = 0; ix < res; ix++) {
      const x = ((ix / (res - 1)) * 2 - 1) * R_DISC;
      const idx = iy * res + ix;
      const pIdx = idx * 4;
      const r = Math.hypot(x, z);

      if (r > R_DISC * 0.99 || grid.isLand[idx] === 1 || grid.isIceShelf[idx] === 1 || grid.isIsland[idx] === 1) {
        data[pIdx + 3] = 0;
        continue;
      }

      const presence = sampleSeaIcePresence(x, z, grid.coastDist[idx], month);
      if (presence <= 0.02) {
        data[pIdx + 3] = 0;
        continue;
      }

      const floe = 0.8 + 0.2 * ridgedNoise2D(x * 4.5, z * 4.5, 2);
      const bright = clamp(presence * floe, 0, 1);
      data[pIdx] = Math.round(lerp(132, 226, bright));
      data[pIdx + 1] = Math.round(lerp(182, 240, bright));
      data[pIdx + 2] = Math.round(lerp(216, 250, bright));
      data[pIdx + 3] = Math.round(presence * 185);
    }
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createBezelDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 2048;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.495, 0, Math.PI * 2);
  ctx.arc(cx, cy, size * 0.415, 0, Math.PI * 2, true);
  const grad = ctx.createRadialGradient(cx, cy, size * 0.41, cx, cy, size * 0.495);
  grad.addColorStop(0, '#0f1726');
  grad.addColorStop(0.2, '#182336');
  grad.addColorStop(0.82, '#101827');
  grad.addColorStop(1, '#090f19');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(148, 197, 232, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.418, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(196, 164, 114, 0.42)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.456, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.491, 0, Math.PI * 2);
  ctx.stroke();

  for (let deg = 0; deg < 360; deg += 2) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const isMid = deg % 10 === 0;
    const rIn = size * 0.418;
    const rOut = isMajor ? size * 0.442 : isMid ? size * 0.432 : size * 0.425;

    ctx.strokeStyle = isMajor
      ? 'rgba(226, 238, 248, 0.92)'
      : isMid
        ? 'rgba(148, 197, 232, 0.52)'
        : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = isMajor ? 3.5 : isMid ? 2 : 1.2;

    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * rIn, cy + Math.sin(rad) * rIn);
    ctx.lineTo(cx + Math.cos(rad) * rOut, cy + Math.sin(rad) * rOut);
    ctx.stroke();

    if (isMajor) {
      let label = '';
      if (deg === 0) label = '0°';
      else if (deg === 180) label = '180°';
      else if (deg < 180) label = `${deg}°E`;
      else label = `${360 - deg}°W`;

      ctx.save();
      const lr = size * 0.468;
      ctx.translate(cx + Math.cos(rad) * lr, cy + Math.sin(rad) * lr);
      ctx.rotate(rad + Math.PI / 2);
      ctx.font = '600 28px "IBM Plex Mono", monospace';
      ctx.fillStyle = deg === 0 || deg === 180 ? '#f0d5a4' : '#cbd5e1';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }

  const annotations: Array<{ deg: number; text: string }> = [
    { deg: 18, text: 'AFRICA ↑' },
    { deg: 75, text: 'INDIAN OCEAN' },
    { deg: 138, text: 'AUSTRALIA ↑' },
    { deg: 173, text: 'NEW ZEALAND ↑' },
    { deg: 235, text: 'SOUTH PACIFIC' },
    { deg: 294, text: 'SOUTH AMERICA ↑' },
    { deg: 340, text: 'SOUTH ATLANTIC' },
  ];

  for (const a of annotations) {
    const rad = ((a.deg - 90) * Math.PI) / 180;
    ctx.save();
    const lr = size * 0.486;
    ctx.translate(cx + Math.cos(rad) * lr, cy + Math.sin(rad) * lr);
    ctx.rotate(rad + Math.PI / 2);
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(148, 184, 212, 0.72)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(a.text, 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createCloudDeckTexture(): THREE.CanvasTexture {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const band = ctx.createRadialGradient(cx, cy, size * 0.22, cx, cy, size * 0.48);
  band.addColorStop(0, 'rgba(255,255,255,0)');
  band.addColorStop(0.28, 'rgba(218,234,250,0.16)');
  band.addColorStop(0.55, 'rgba(226,238,252,0.34)');
  band.addColorStop(0.84, 'rgba(215,232,250,0.22)');
  band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, size, size);

  const storms = [
    { angle: 0.3, radius: size * 0.335, scale: 1.0 },
    { angle: 2.35, radius: size * 0.37, scale: 0.88 },
    { angle: 4.5, radius: size * 0.345, scale: 0.94 },
  ];

  for (const s of storms) {
    const sx = cx + Math.sin(s.angle) * s.radius;
    const sy = cy - Math.cos(s.angle) * s.radius;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(s.angle);
    for (let arm = 0; arm < 2; arm++) {
      ctx.save();
      ctx.rotate(arm * Math.PI);
      for (let t = 0; t < 38; t++) {
        const frac = t / 38;
        const a = frac * 2.9;
        const rr = (8 + frac * 54) * s.scale;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr * 0.86;
        const rad = (10 + frac * 20) * s.scale;
        const alpha = (1 - frac * 0.65) * 0.16;
        const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
        g.addColorStop(0, `rgba(244, 249, 255, ${alpha})`);
        g.addColorStop(1, 'rgba(244, 249, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  for (let i = 0; i < 65; i++) {
    const a = (i / 65) * Math.PI * 2 + Math.sin(i * 4.1) * 0.25;
    const rr = size * (0.24 + ((i * 37) % 100) / 480);
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a + Math.PI / 2);
    ctx.scale(2.4, 0.72);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 22);
    g.addColorStop(0, 'rgba(232, 242, 252, 0.14)');
    g.addColorStop(1, 'rgba(232, 242, 252, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const cx = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(cx, cx, size * 0.22, cx, cx, size * 0.5);
  grad.addColorStop(0, 'rgba(0, 2, 8, 0.72)');
  grad.addColorStop(0.65, 'rgba(2, 6, 16, 0.36)');
  grad.addColorStop(1, 'rgba(2, 6, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
