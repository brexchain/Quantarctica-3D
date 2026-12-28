import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { sampleTerrain } from '../data/antarcticaData';
import { latLonToXZ } from '../data/polarMath';
import { getWalkStationBlueprint } from '../data/stationWalkData';
import type {
  ProjectedContinentHud,
  WalkEyePreset,
  WalkFrameHudSnapshot,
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

export interface StationWalkCallbacks {
  onTelemetry: (telemetry: WalkTelemetry) => void;
  onHudFrame?: (snapshot: WalkFrameHudSnapshot) => void;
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
  'catwalk-6m': 6.0,
  'aerial-45m': 45.0,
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

const REGIONAL_GRID_N = 25;
const REGIONAL_GRID_SPAN_M = 28000;
const regionalTopoCache = new Map<string, Float32Array>();

function getRegionalTopoGrid(bp: WalkStationBlueprint): Float32Array {
  const cached = regionalTopoCache.get(bp.id);
  if (cached) return cached;

  const grid = new Float32Array(REGIONAL_GRID_N * REGIONAL_GRID_N);
  const [cx, cz] = latLonToXZ(bp.lat, bp.lon);
  const centerElev = sampleTerrain(cx, cz).iceSurfaceM;
  const cosLat = Math.max(0.18, Math.cos(bp.lat * DEG2RAD));

  for (let iz = 0; iz < REGIONAL_GRID_N; iz++) {
    const vz = ((iz / (REGIONAL_GRID_N - 1)) * 2 - 1) * REGIONAL_GRID_SPAN_M;
    for (let ix = 0; ix < REGIONAL_GRID_N; ix++) {
      const vx = ((ix / (REGIONAL_GRID_N - 1)) * 2 - 1) * REGIONAL_GRID_SPAN_M;
      // Map local meters to real ~90 km Antarctic regional geography around the station
      const dLat = (-vz / 111132) * 3.1;
      const dLon = (vx / (111320 * cosLat)) * 3.1;
      const [sx, sz] = latLonToXZ(bp.lat + dLat, bp.lon + dLon);
      const s = sampleTerrain(sx, sz);
      let delta = s.iceSurfaceM - centerElev;
      if (!s.isLand && !s.isIceShelf) {
        // Sea ice / open ocean sits cleanly below coastal rock ledges
        delta = Math.min(delta, -Math.min(48, Math.max(16, bp.baseElevationM * 0.25)));
      }
      grid[iz * REGIONAL_GRID_N + ix] = Math.max(-260, Math.min(1400, delta * 0.44));
    }
  }

  regionalTopoCache.set(bp.id, grid);
  return grid;
}

function sampleRegionalDeltaM(bp: WalkStationBlueprint, xM: number, zM: number): number {
  const grid = getRegionalTopoGrid(bp);
  const u = Math.max(0, Math.min(1, (xM / REGIONAL_GRID_SPAN_M + 1) * 0.5)) * (REGIONAL_GRID_N - 1);
  const v = Math.max(0, Math.min(1, (zM / REGIONAL_GRID_SPAN_M + 1) * 0.5)) * (REGIONAL_GRID_N - 1);
  const i0 = Math.min(REGIONAL_GRID_N - 2, Math.floor(u));
  const j0 = Math.min(REGIONAL_GRID_N - 2, Math.floor(v));
  const fu = u - i0;
  const fv = v - j0;
  const a = grid[j0 * REGIONAL_GRID_N + i0];
  const b = grid[j0 * REGIONAL_GRID_N + i0 + 1];
  const c = grid[(j0 + 1) * REGIONAL_GRID_N + i0];
  const d = grid[(j0 + 1) * REGIONAL_GRID_N + i0 + 1];
  return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
}

export function terrainHeightAt(bp: WalkStationBlueprint, xM: number, zM: number): number {
  const dist = Math.hypot(xM, zM);
  const apronFlat = smoothstep(46, 118, dist);
  const macroBlend = smoothstep(85, 650, dist);
  const regionalDelta = sampleRegionalDeltaM(bp, xM, zM) * macroBlend;

  // Multi-scale local hills, moraine saddles, and carved glacial valleys starting cleanly beyond the 50 m pad
  const hillPrimary = (ridged2D(xM * 0.0042 + 1.8, zM * 0.0042 - 2.3) - 0.36);
  const hillBroad = (fbm2D(xM * 0.0018 - 3.7, zM * 0.0018 + 4.1) - 0.48);
  const valleyCut =
    Math.pow(Math.abs(Math.sin(xM * 0.0036 + zM * 0.0024 + fbm2D(xM * 0.002, zM * 0.002) * 2.6)), 0.72) - 0.62;

  let h = 0;

  if (bp.id === 'troll') {
    const localGentle = (fbm2D(xM * 0.028, zM * 0.028) - 0.5) * 1.1;
    const northDrop = zM < -30 ? 0 : -smoothstep(55, 2200, Math.max(0, zM)) * 62;
    const rockHills = (hillPrimary * 64 + hillBroad * 42 + valleyCut * 48) * apronFlat;
    h = localGentle * (0.2 + 0.8 * apronFlat) + rockHills + northDrop + regionalDelta;
  } else if (bp.biome === 'ice-shelf') {
    const sastrugi =
      (Math.sin(xM * 0.16 + zM * 0.08 + fbm2D(xM * 0.04, zM * 0.04) * 2.5) * 0.25 +
        (fbm2D(xM * 0.012, zM * 0.012) - 0.5) * 2.4) *
      apronFlat;
    const shelfSwells = (hillBroad * 14 + valleyCut * 8.5) * smoothstep(75, 360, dist);
    h = sastrugi + shelfSwells + regionalDelta * 0.35;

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
        h -= smoothstep(10600, 11400, dirNNE) * 34;
      }
    }
  } else if (bp.biome === 'ice-plateau') {
    // High interior polar ice sheet: rolling snow dunes, glacial troughs & sastrugi ridges
    const sastrugi =
      (Math.sin(xM * 0.13 + zM * 0.07 + fbm2D(xM * 0.035, zM * 0.035) * 2.4) * 0.32 +
        (fbm2D(xM * 0.008, zM * 0.008) - 0.5) * 8.5) *
      apronFlat;
    const iceValleys = (hillBroad * 28 + valleyCut * 18) * smoothstep(68, 380, dist);
    h = sastrugi + iceValleys + regionalDelta * 0.55;
  } else if (bp.biome === 'nunatak-rock') {
    const localGentle = (fbm2D(xM * 0.028, zM * 0.028) - 0.5) * 1.1;
    const nunatakRelief = (hillPrimary * 68 + hillBroad * 45 + valleyCut * 44) * apronFlat;
    h = localGentle * (0.2 + 0.8 * apronFlat) + nunatakRelief + regionalDelta;
  } else {
    // Coastal island / Peninsula: sculpted rock hills & glacial coves dropping into surrounding sea ice
    const islandRelief = (hillPrimary * 58 + hillBroad * 38 + valleyCut * 36) * apronFlat;
    const coastFactor = smoothstep(310, 620, dist);
    const drop = Math.min(44, Math.max(14, bp.baseElevationM * 0.45));
    h = islandRelief * (1 - coastFactor * 0.72) - coastFactor * drop + regionalDelta;
  }

  // Add all real horizon mountain massifs, nunataks, and continental ice escarpments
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
      h += ridge.peakRelM * env * crag;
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
  private readonly metricGridGroup = new THREE.Group();
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skyMesh: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly waypointMesh: THREE.Group;

  private blueprint: WalkStationBlueprint;
  private eyePreset: WalkEyePreset = 'walk-2m';
  private showMetricGrid = true;
  private showTriangleMesh = true;
  private infragreenMode = false;
  private continentMetas: ContinentLandmarkMeta[] = [];
  private readonly projVec = new THREE.Vector3();

  private playerX = 0;
  private playerZ = 44;
  private targetPlayerX: number | null = null;
  private targetPlayerZ: number | null = null;
  private eyeHeightM = 2.0;
  private targetEyeHeightM = 2.0;
  private zoomPullbackM = 0;
  private targetZoomPullbackM = 0;
  private yawRad = 0;
  private pitchRad = 0;
  private targetYawRad = 0;
  private targetPitchRad = 0;

  private walkTarget: { xM: number; zM: number } | null = null;
  private selectedLandmark: LandmarkMeta | null = null;

  private interactables: THREE.Object3D[] = [];
  private terrainMeshes: THREE.Object3D[] = [];
  private terrainSurfaceMats: THREE.MeshStandardMaterial[] = [];
  private terrainWireMats: THREE.MeshBasicMaterial[] = [];
  private terrainWireMeshes: THREE.Mesh[] = [];
  private boxColliders: BoxCollider[] = [];
  private circleColliders: CircleCollider[] = [];
  private animatedTurbineRotors: THREE.Object3D[] = [];
  private animatedFlagMeshes: THREE.Object3D[] = [];
  private disposableTextures: THREE.Texture[] = [];
  private disposableGeometries: THREE.BufferGeometry[] = [];
  private disposableMaterials: THREE.Material[] = [];

  private keys = new Set<string>();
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

    // Software-GL detection
    let sw = false;
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (probe) {
        const dbg = probe.getExtension('WEBGL_debug_renderer_info');
        const str = dbg ? String(probe.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
        sw = /swiftshader|llvmpipe|softpipe/i.test(str);
      }
    } catch {
      sw = false;
    }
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
    this.scene.fog = new THREE.Fog(0xc9e0f5, 3400, 27500);

    // 0.18 m near plane to 50 km far plane so exaggerated 23.4 km continent relief renders cleanly
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.18, 50000);
    this.camera.rotation.order = 'YXZ';

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Bright polar daylight sky dome (shifts smoothly to NVG infragreen in 45m glasses mode)
    const skyGeo = new THREE.SphereGeometry(44000, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#2563a6') },
        midColor: { value: new THREE.Color('#7db4e0') },
        horizonColor: { value: new THREE.Color('#d8e9f8') },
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
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.24, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    this.hemiLight = new THREE.HemisphereLight(0xd9ecff, 0x7e94ab, 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4df, 2.35);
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
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Waypoint ring marker for tap-to-walk on snow/rock
    this.waypointMesh = this.buildWaypointMarker();
    this.waypointMesh.visible = false;
    this.scene.add(this.waypointMesh);

    this.scene.add(this.metricGridGroup);
    this.scene.add(this.worldGroup);
    this.continentsGroup.visible = false;
    this.scene.add(this.continentsGroup);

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
        const y = terrainHeightAt(this.blueprint, x, z) + 0.14;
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
    this.continentsGroup.clear();
    this.continentMetas = [];
    this.interactables = [];
    this.terrainMeshes = [];
    this.terrainSurfaceMats = [];
    this.terrainWireMats = [];
    this.terrainWireMeshes = [];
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
      const ry = terrainHeightAt(bp, rx, rz);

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
  }

  private buildInnerTerrain(bp: WalkStationBlueprint, detailTex: THREE.Texture): void {
    const size = 840;
    const segs = 148;
    const geo = this.trackGeo(new THREE.PlaneGeometry(size, size, segs, segs));
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, terrainHeightAt(bp, x, z));
    }

    geo.computeVertexNormals();
    const normAttr = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = normAttr.getY(i); // 1 = flat, < 0.85 = steep slope
      const slopeSteep = Math.max(0, Math.min(1, (0.94 - ny) * 3.8));
      const dist = Math.hypot(x, z);

      if (bp.biome === 'ice-shelf' || bp.biome === 'ice-plateau') {
        if (bp.id === 'neumayer' && Math.abs(x) < 5.5 && zMInRange(z, 10, 40) && y < -0.5) {
          c.set('#64748b');
        } else {
          // Glacial blue tint in low valleys & crisp white wind-packed crests
          const valleyBlue = Math.max(0, Math.min(1, (-y + 4) / 22));
          c.setRGB(
            0.94 - valleyBlue * 0.22 - slopeSteep * 0.08,
            0.97 - valleyBlue * 0.09 - slopeSteep * 0.05,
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
        if (y < -18) {
          c.set('#cbe3f7'); // frozen sea ice
        } else if (slopeSteep > 0.28 || (dist < 46 && fbm2D(x * 0.06, z * 0.06) < 0.65)) {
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
        roughness: bp.biome === 'ice-shelf' ? 0.74 : 0.88,
        metalness: 0.03,
        flatShading: this.showTriangleMesh,
      })
    );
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
        opacity: this.infragreenMode ? 0.42 : 0.32,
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
    const radialSteps = 84;
    const angularSteps = 144;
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
        const y = terrainHeightAt(bp, x, z);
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

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const slopeSteep = Math.max(0, Math.min(1, (0.93 - norm.getY(i)) * 3.6));

      if (bp.biome === 'ice-shelf' || bp.biome === 'ice-plateau') {
        if (y < -15) {
          c.set('#bfd8ee');
        } else {
          const elevGlow = Math.max(0, Math.min(1, y / 220));
          c.setRGB(0.86 - slopeSteep * 0.1 + elevGlow * 0.08, 0.92 - slopeSteep * 0.06, 0.98);
        }
      } else {
        const rockExposed =
          slopeSteep > 0.34 ||
          (bp.biome === 'nunatak-rock'
            ? y > 70 && fbm2D(x * 0.0018, z * 0.0018) > 0.44
            : y > -14 && y < 140 && fbm2D(x * 0.0024, z * 0.0024) > 0.46);
        if (rockExposed) {
          c.set('#374151');
        } else if (y < -18) {
          c.set('#cde2f4');
        } else {
          const valleyBlue = Math.max(0, Math.min(1, (-y + 10) / 80));
          c.setRGB(0.90 - valleyBlue * 0.16, 0.94 - valleyBlue * 0.07, 0.99);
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
        roughness: 0.88,
        metalness: 0.02,
        flatShading: this.showTriangleMesh,
      })
    );
    this.terrainSurfaceMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = false;
    this.worldGroup.add(mesh);
    this.terrainMeshes.push(mesh);

    // Outer mountain & valley triangle wireframe overlay
    const wireMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: this.infragreenMode ? 0x10b981 : 0x0284c7,
        wireframe: true,
        transparent: true,
        opacity: this.infragreenMode ? 0.32 : 0.24,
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

  private buildStructure(bp: WalkStationBlueprint, spec: WalkStructureSpec): void {
    const groundY = terrainHeightAt(bp, spec.xM, spec.zM);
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
    const y = terrainHeightAt(bp, xM, zM);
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
      const dy = terrainHeightAt(bp, dx, dz);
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
      const py = terrainHeightAt(bp, px, pz);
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
        const ry = terrainHeightAt(bp, rx, rz);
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
      this.scene.fog = new THREE.Fog(0x092e18, 16000, 62000);
      this.hemiLight.color.set('#86efac');
      this.hemiLight.groundColor.set('#064e3b');
      this.hemiLight.intensity = 1.05;
      this.sunLight.color.set('#bbf7d0');
      this.sunLight.intensity = 1.85;
      this.renderer.toneMappingExposure = 1.12;
    } else {
      this.skyMat.uniforms.topColor.value.set('#2563a6');
      this.skyMat.uniforms.midColor.value.set('#7db4e0');
      this.skyMat.uniforms.horizonColor.value.set('#d8e9f8');
      this.scene.fog = new THREE.Fog(0xc9e0f5, 4200, 29500);
      this.hemiLight.color.set('#d9ecff');
      this.hemiLight.groundColor.set('#7e94ab');
      this.hemiLight.intensity = 0.88;
      this.sunLight.color.set('#fff4df');
      this.sunLight.intensity = 2.35;
      this.renderer.toneMappingExposure = 1.05;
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

  public zoomBy(deltaM: number): void {
    const next = Math.max(0, Math.min(2200, this.targetZoomPullbackM + deltaM));
    if (this.targetZoomPullbackM < 8 && next >= 8 && this.targetPitchRad > -12 * DEG2RAD) {
      this.targetPitchRad = -22 * DEG2RAD;
    }
    this.targetZoomPullbackM = next;
    this.emitTelemetry(true);
  }

  public setWholeSiteOverview(): void {
    this.walkTarget = null;
    this.waypointMesh.visible = false;
    this.targetPlayerX = 0;
    this.targetPlayerZ = 0;
    this.targetEyeHeightM = 18;
    this.targetYawRad = 0.52;
    this.targetPitchRad = -28 * DEG2RAD;
    this.targetZoomPullbackM = 460;
    this.emitTelemetry(true);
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
    } else if (preset === 'catwalk-6m') {
      // Position at a nearby elevated vantage and look down directly onto the station!
      const r = Math.hypot(this.playerX, this.playerZ);
      let vx = this.playerX;
      let vz = this.playerZ;
      if (r < 42) {
        const ang = r > 2 ? Math.atan2(this.playerX, this.playerZ) : -0.35;
        vx = Math.sin(ang) * 56;
        vz = Math.cos(ang) * 56;
      }
      this.targetPlayerX = vx;
      this.targetPlayerZ = vz;
      this.targetYawRad = Math.atan2(vx, vz);
      this.targetPitchRad = -12 * DEG2RAD;
      this.targetZoomPullbackM = 0;
      this.applyInfragreenAtmosphere(false);
    } else {
      // 45m Site: step out to 98 m overlooking the whole station, aiming straight down onto complex & surrounding relief!
      const r = Math.hypot(this.playerX, this.playerZ);
      let vx = this.playerX;
      let vz = this.playerZ;
      if (r < 68 || r > 150) {
        const ang = r > 2 ? Math.atan2(this.playerX, this.playerZ) : -0.42;
        vx = Math.sin(ang) * 98;
        vz = Math.cos(ang) * 98;
      }
      this.targetPlayerX = vx;
      this.targetPlayerZ = vz;
      this.targetYawRad = Math.atan2(vx, vz);
      this.targetPitchRad = -24 * DEG2RAD;
      this.targetZoomPullbackM = 0;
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
    this.targetPitchRad = stop.lookPitchDeg * DEG2RAD;
    this.pitchRad = this.targetPitchRad;
    this.targetZoomPullbackM = 0;
    this.zoomPullbackM = 0;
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
    this.targetPitchRad = 4 * DEG2RAD;
    this.pitchRad = this.targetPitchRad;
    this.eyePreset = 'walk-2m';
    this.eyeHeightM = 2.0;
    this.targetEyeHeightM = 2.0;
    this.zoomPullbackM = 0;
    this.targetZoomPullbackM = 0;
    this.applyInfragreenAtmosphere(false);
    this.emitTelemetry(true);
  }

  public clearSelectedLandmark(): void {
    this.selectedLandmark = null;
    this.emitTelemetry(true);
  }

  private resolveCollisions(nx: number, nz: number): [number, number] {
    const maxR = this.eyeHeightM > 12 || this.zoomPullbackM > 12 ? 380 : 340;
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

    // 1. Check clickable buildings / Snowcats / masts / distant mountain peaks
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    if (hits.length > 0 && hits[0].object.userData.landmark) {
      this.selectedLandmark = hits[0].object.userData.landmark as LandmarkMeta;
      this.emitTelemetry(true);
      return;
    }

    // 2. Tap-to-walk on ground within 360 m local hill/valley area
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

  private onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.totalDragDist = 0;
  };

  private onPointerMove = (e: PointerEvent) => {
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
    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.totalDragDist < 6) {
      this.handleCanvasClick(e.clientX, e.clientY);
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const dir = Math.sign(e.deltaY);
    if (dir === 0) return;
    const step = dir > 0
      ? Math.max(16, this.targetZoomPullbackM * 0.24)
      : -Math.max(16, this.targetZoomPullbackM * 0.22);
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
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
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

    const groundLocal = terrainHeightAt(this.blueprint, this.playerX, this.playerZ);
    const compassDeg = (((-this.yawRad * RAD2DEG) % 360) + 360) % 360;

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
      };
    }

    this.callbacks.onTelemetry({
      stationId: this.blueprint.id,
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
      zoomPullbackM: Math.round(this.zoomPullbackM),
      selectedLandmark: selected,
    });
  }

  private emitHudFrame(): void {
    if (!this.callbacks.onHudFrame) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const groundLocal = terrainHeightAt(this.blueprint, this.playerX, this.playerZ);
    const compassDeg = (((-this.yawRad * RAD2DEG) % 360) + 360) % 360;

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

    this.callbacks.onHudFrame({
      compassDeg,
      pitchDeg: this.pitchRad * RAD2DEG,
      fovDeg: this.camera.fov,
      eyeHeightM: this.camera.position.y - groundLocal,
      groundElevM: this.blueprint.baseElevationM + groundLocal,
      infragreenActive: this.infragreenMode,
      continents,
    });
  }

  private step(dt: number, elapsedSec: number): void {
    // Smooth eye height & zoom transitions (2m <-> 6m <-> 45m <-> Zoom Out 2,200 m)
    const eyeLerp = Math.min(1, dt * 6);
    this.eyeHeightM += (this.targetEyeHeightM - this.eyeHeightM) * eyeLerp;
    this.zoomPullbackM += (this.targetZoomPullbackM - this.zoomPullbackM) * Math.min(1, dt * 8);

    // Smooth look damping
    const lookLerp = Math.min(1, dt * 14);
    this.yawRad += (this.targetYawRad - this.yawRad) * lookLerp;
    this.pitchRad += (this.targetPitchRad - this.pitchRad) * lookLerp;

    // WASD + Arrow manual walking
    let fwd = 0;
    let strafe = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) fwd += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) fwd -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) strafe += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) strafe -= 1;

    const isJog = this.keys.has('shift');
    const baseSpeed = this.zoomPullbackM > 30 ? Math.max(22, this.zoomPullbackM * 0.25) : this.eyeHeightM > 15 ? 18 : isJog ? 6.2 : 2.6;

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

    // Update camera at true ground height + eyeHeightM + optional zoomed aerial orbit pullback
    const groundY = terrainHeightAt(this.blueprint, this.playerX, this.playerZ);
    const focusY = groundY + this.eyeHeightM;
    if (this.zoomPullbackM > 0.08) {
      const cosP = Math.cos(this.pitchRad);
      const fwdX = -Math.sin(this.yawRad) * cosP;
      const fwdY = Math.sin(this.pitchRad);
      const fwdZ = -Math.cos(this.yawRad) * cosP;
      const camX = this.playerX - fwdX * this.zoomPullbackM;
      const camZ = this.playerZ - fwdZ * this.zoomPullbackM;
      const camGround = terrainHeightAt(this.blueprint, camX, camZ);
      const camY = Math.max(focusY - fwdY * this.zoomPullbackM, camGround + 4.0);
      this.camera.position.set(camX, camY, camZ);
    } else {
      this.camera.position.set(this.playerX, focusY, this.playerZ);
    }
    this.camera.rotation.y = this.yawRad;
    this.camera.rotation.x = this.pitchRad;
    this.camera.rotation.z = 0;

    // Gentle environmental animation (wind turbine + katabatic flags + pulsing waypoint)
    for (let i = 0; i < this.animatedTurbineRotors.length; i++) {
      this.animatedTurbineRotors[i].rotation.z -= dt * 2.1;
    }
    for (let i = 0; i < this.animatedFlagMeshes.length; i++) {
      this.animatedFlagMeshes[i].rotation.y = Math.sin(elapsedSec * 7.2 + i * 0.9) * 0.28;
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
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    dom.removeEventListener('webglcontextlost', this.onWebGlContextLost);

    this.clearWorldResources();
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
