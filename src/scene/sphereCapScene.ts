import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ANTARCTICA_COAST_LATLON } from '../data/antarcticaData';
import {
  computeInstantSolarElevation,
  computeOrbitalState,
} from '../data/astronomy';
import {
  AUSTRALIA_SOUTH,
  FALKLANDS,
  MADAGASCAR_SOUTH,
  NPC_LOCATIONS,
  NZ_NORTH_ISLAND,
  NZ_SOUTH_ISLAND,
  SOUTH_AFRICA_REGION,
  SOUTH_AMERICA_SOUTH,
  SOUTHERN_CITIES,
  SPHERE_LABELS,
  SUB_ANTARCTIC_ISLANDS,
  TASMANIA,
  type LatLon,
} from '../data/southernContinents';
import type { GlobeConfig, GlobeViewLevel } from '../types';
import { createCoronaGlowTexture } from './earthTextures';

export interface SphereLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  visible: boolean;
  tier: 'continent' | 'country' | 'city' | 'island' | 'npc';
}

export interface NpcSkyTelemetry {
  locationName: string;
  lat: number;
  lon: number;
  localSolarTime: string;
  solarElevDeg: number;
  solarAzimuthLabel: string;
  skyState: 'Midnight Sun (24h)' | 'Daylight' | 'Civil Twilight' | 'Night' | 'Polar Night (24h)';
  distanceKm: number;
  deltaFromPerihelionThousandKm: number;
  seasonSouth: string;
  seasonNorth: string;
  dateLabel: string;
}

export interface SphereCapCallbacks {
  onTimeTick?: (dayOfYear: number, utcHour: number) => void;
  onTelemetry?: (tel: NpcSkyTelemetry) => void;
  onLabelsProject?: (labels: SphereLabel[]) => void;
  onPickLocation?: (lat: number, lon: number) => void;
}

const R_CAP = 10.0;
const MIN_LAT_DEG = -22.0; // Cap spans from -90°S (top apex) down to -22°S (skirt rim)
const MIN_LAT_RAD = (MIN_LAT_DEG * Math.PI) / 180;
const SUN_POS_FIXED = new THREE.Vector3(38, 0, 0);

const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _sunLocalDir = new THREE.Vector3();

/** Convert (lat, lon) in degrees to local spherical cap point (South Pole at +Y apex) */
function latLonToCapLocal(latDeg: number, lonDeg: number, radius = R_CAP): THREE.Vector3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return new THREE.Vector3(
    radius * cosLat * Math.sin(lon),
    radius * Math.sin(-lat),
    -radius * cosLat * Math.cos(lon)
  );
}

/** Inverse local spherical cap point -> (lat, lon) in degrees */
function capLocalToLatLon(p: THREE.Vector3): [number, number] {
  const r = p.length() || 1;
  const latDeg = -Math.asin(Math.max(-1, Math.min(1, p.y / r))) * (180 / Math.PI);
  const lonDeg = Math.atan2(p.x, -p.z) * (180 / Math.PI);
  return [latDeg, lonDeg];
}

/**
 * Create a curved spherical cap BufferGeometry from -90°S (top) to -22°S (rim)
 * with exact equirectangular UV mapping (u = (lon+180)/360, v = 1 - ((lat - (-22))/(-90 - (-22)))).
 */
function createCapGeometry(latSegs = 64, lonSegs = 128): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let iy = 0; iy <= latSegs; iy++) {
    const tLat = iy / latSegs; // 0 = -90°S apex, 1 = -22°S skirt
    const latDeg = -90.0 + tLat * (MIN_LAT_DEG - -90.0);
    const lat = (latDeg * Math.PI) / 180;
    const cosLat = Math.cos(lat);
    const y = Math.sin(-lat);
    for (let ix = 0; ix <= lonSegs; ix++) {
      const tLon = ix / lonSegs;
      const lonDeg = -180.0 + tLon * 360.0;
      const lon = (lonDeg * Math.PI) / 180;
      const x = cosLat * Math.sin(lon);
      const z = -cosLat * Math.cos(lon);
      pos.push(x * R_CAP, y * R_CAP, z * R_CAP);
      norm.push(x, y, z);
      // Direct equirectangular canvas mapping covering -22°S (top of canvas) to -90°S (bottom of canvas)
      uv.push(tLon, tLat);
    }
  }

  const stride = lonSegs + 1;
  for (let iy = 0; iy < latSegs; iy++) {
    for (let ix = 0; ix < lonSegs; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Right-handed outward-facing winding
      idx.push(a, c, b);
      idx.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

function drawPoly(
  ctx: CanvasRenderingContext2D,
  pts: LatLon[],
  w: number,
  h: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.6
) {
  const latToY = (lat: number) => {
    // v = 0 => South Pole (-90°S), v = 1 => -22°S
    // CanvasTexture default flipY = true => v=1 maps to y=0 (top of canvas), v=0 maps to y=h (bottom)
    const tLat = (lat - -90.0) / (MIN_LAT_DEG - -90.0);
    return (1.0 - tLat) * h;
  };
  ctx.beginPath();
  pts.forEach(([lat, lon], i) => {
    const x = ((lon + 180) / 360) * w;
    const y = latToY(lat);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function createSouthernCapTextures(maxAnisotropy: number): {
  dayMap: THREE.CanvasTexture;
  nightMap: THREE.CanvasTexture;
} {
  const w = 2048;
  const h = 1024;
  const latToY = (lat: number) => (1.0 - (lat - -90.0) / (MIN_LAT_DEG - -90.0)) * h;
  const lonToX = (lon: number) => ((lon + 180) / 360) * w;

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Rich Southern Ocean bathymetric gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#0a335e'); // -22°S subtropical ocean
  grad.addColorStop(0.42, '#092b4f'); // -50°S Roaring Forties / Screaming Fifties
  grad.addColorStop(0.75, '#0b2f52'); // Antarctic coastal waters
  grad.addColorStop(1.0, '#103b63');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Faint ocean current streamlines (ACC)
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.14)';
  ctx.lineWidth = 2;
  for (const accLat of [-52, -56, -60]) {
    ctx.beginPath();
    for (let lon = -180; lon <= 180; lon += 4) {
      const wobble = Math.sin((lon * Math.PI) / 45) * 1.4;
      const x = lonToX(lon);
      const y = latToY(accLat + wobble);
      if (lon === -180) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Painted graticule
  ctx.strokeStyle = 'rgba(148, 197, 240, 0.16)';
  ctx.lineWidth = 1.2;
  for (let lon = -180; lon <= 180; lon += 30) {
    ctx.beginPath();
    ctx.moveTo(lonToX(lon), 0);
    ctx.lineTo(lonToX(lon), h);
    ctx.stroke();
  }
  for (const lat of [-30, -40, -50, -60, -70, -80]) {
    ctx.beginPath();
    ctx.moveTo(0, latToY(lat));
    ctx.lineTo(w, latToY(lat));
    ctx.stroke();
  }

  // Continents in true spherical projection
  drawPoly(ctx, SOUTH_AMERICA_SOUTH, w, h, '#4d7349', '#b8cbb1', 2.2);
  drawPoly(ctx, FALKLANDS, w, h, '#5b7a52', '#cbd5e1', 1.6);
  drawPoly(ctx, SOUTH_AFRICA_REGION, w, h, '#a4834e', '#fbbf24', 2.8);
  drawPoly(ctx, MADAGASCAR_SOUTH, w, h, '#7c8252', '#d6c8ad', 1.8);
  drawPoly(ctx, AUSTRALIA_SOUTH, w, h, '#aa7a4c', '#e7c9a1', 2.4);
  drawPoly(ctx, TASMANIA, w, h, '#58784e', '#d6e3cd', 2.2);
  drawPoly(ctx, NZ_SOUTH_ISLAND, w, h, '#4b7a54', '#d8ead7', 2.2);
  drawPoly(ctx, NZ_NORTH_ISLAND, w, h, '#4b7a54', '#d8ead7', 2.2);

  // Sub-Antarctic islands
  for (const isl of SUB_ANTARCTIC_ISLANDS) {
    ctx.fillStyle = '#687a6a';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(lonToX(isl.lon), latToY(isl.lat), (isl.rx / 360) * w * 1.4, (isl.ry / 68) * h * 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Antarctica ice sheet — fill from coastline southward to South Pole edge (y = h)
  // Build wrapped path across ±180° carefully
  const antPts = ANTARCTICA_COAST_LATLON.slice().sort((a, b) => a[1] - b[1]);
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, latToY(antPts[0][0]));
  for (const [lat, lon] of antPts) {
    ctx.lineTo(lonToX(lon), latToY(lat));
  }
  ctx.lineTo(w, latToY(antPts[antPts.length - 1][0]));
  ctx.lineTo(w, h);
  ctx.closePath();

  const iceGrad = ctx.createLinearGradient(0, latToY(-62), 0, h);
  iceGrad.addColorStop(0.0, '#cfe3f5');
  iceGrad.addColorStop(0.55, '#eaf2fa');
  iceGrad.addColorStop(1.0, '#f8fbff');
  ctx.fillStyle = iceGrad;
  ctx.fill();
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Subtle Antarctic elevation contour lines
  ctx.strokeStyle = 'rgba(100, 145, 185, 0.25)';
  ctx.lineWidth = 1.4;
  for (const latC of [-74, -79, -84]) {
    ctx.beginPath();
    for (let lon = -180; lon <= 180; lon += 5) {
      const wobble = Math.sin((lon * Math.PI) / 60) * 1.2;
      if (lon === -180) ctx.moveTo(lonToX(lon), latToY(latC + wobble));
      else ctx.lineTo(lonToX(lon), latToY(latC + wobble));
    }
    ctx.stroke();
  }

  // Night city-lights map
  const nc = document.createElement('canvas');
  nc.width = w;
  nc.height = h;
  const nctx = nc.getContext('2d')!;
  nctx.fillStyle = '#03060c';
  nctx.fillRect(0, 0, w, h);

  for (const city of SOUTHERN_CITIES) {
    const cx = lonToX(city.lon);
    const cy = latToY(city.lat);
    const r = city.r * 520;
    const g = nctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0.0, 'rgba(255, 224, 150, 0.96)');
    g.addColorStop(0.35, 'rgba(255, 180, 90, 0.48)');
    g.addColorStop(1.0, 'rgba(255, 150, 60, 0)');
    nctx.fillStyle = g;
    nctx.beginPath();
    nctx.arc(cx, cy, r, 0, Math.PI * 2);
    nctx.fill();
  }

  // Subtle Aurora oval glow on night side around 70°S
  const aurY = latToY(-70);
  const aurG = nctx.createLinearGradient(0, aurY - 40, 0, aurY + 40);
  aurG.addColorStop(0, 'rgba(52, 211, 153, 0)');
  aurG.addColorStop(0.5, 'rgba(52, 211, 153, 0.34)');
  aurG.addColorStop(1, 'rgba(52, 211, 153, 0)');
  nctx.fillStyle = aurG;
  nctx.fillRect(0, aurY - 40, w, 80);

  const dayMap = new THREE.CanvasTexture(c);
  dayMap.colorSpace = THREE.SRGBColorSpace;
  dayMap.anisotropy = Math.min(8, maxAnisotropy);
  const nightMap = new THREE.CanvasTexture(nc);
  nightMap.colorSpace = THREE.SRGBColorSpace;
  nightMap.anisotropy = Math.min(8, maxAnisotropy);
  return { dayMap, nightMap };
}

/** Build composite procedural polar explorer NPC standing flush along +Y */
function buildNpcExplorer(): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.12 });
  const parkaMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.52, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.4, metalness: 0.15 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.85 });

  // Ground contact ring
  const pad = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.22, 32),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.008;
  g.add(pad);

  // Boots + legs
  for (const sx of [-0.045, 0.045]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.14, 10), darkMat);
    leg.position.set(sx, 0.07, 0);
    g.add(leg);
  }
  // Insulated parka torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.18, 12), parkaMat);
  torso.position.y = 0.22;
  g.add(torso);
  // Expedition backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.06), trimMat);
  pack.position.set(0, 0.23, -0.07);
  g.add(pack);
  // Head & ski goggles
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), parkaMat);
  head.position.y = 0.35;
  g.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.026, 0.035), visorMat);
  visor.position.set(0, 0.355, 0.045);
  g.add(visor);
  // Beacon antenna pole so NPC pops clearly at altitude
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 8), trimMat);
  pole.position.set(0.09, 0.28, -0.04);
  g.add(pole);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.038, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  beacon.position.set(0.09, 0.5, -0.04);
  g.add(beacon);

  return g;
}

/** Build local N/E/S/W horizon compass ring tangent to the curved sphere at NPC feet */
function buildHorizonCompassRing(): THREE.Group {
  const g = new THREE.Group();
  const r = 1.65;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0.02, Math.sin(a) * r));
  }
  g.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    )
  );
  // North arrow indicator (-Z in tangent frame points toward Equator/North)
  const northTick = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.16, 8),
    new THREE.MeshBasicMaterial({ color: 0xf87171 })
  );
  northTick.rotation.x = -Math.PI / 2;
  northTick.position.set(0, 0.025, -r);
  g.add(northTick);
  return g;
}

export class SphereCapSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly isSoftwareGl: boolean;
  private readonly callbacks: SphereCapCallbacks;

  private readonly tiltGroup: THREE.Group;
  private readonly spinGroup: THREE.Group;
  private readonly capMesh: THREE.Mesh;
  private readonly capMat: THREE.ShaderMaterial;
  private readonly atmosMat: THREE.ShaderMaterial;
  private readonly ringsGroup: THREE.Group;
  private readonly raysGroup: THREE.Group;
  private readonly sunGroup: THREE.Group;
  private readonly npcFrame: THREE.Group;
  private readonly sunSkyPathLine: THREE.Line;
  private readonly sunSkyMarker: THREE.Mesh;

  private readonly texDisposables: THREE.Texture[] = [];

  private config: GlobeConfig;
  private simDay: number;
  private simHour: number;
  private npcLat = -79.768;
  private npcLon = -83.262;
  private lastPathKey = '';
  private lastLevel: GlobeViewLevel;
  private lastEmitTs = 0;
  private lastTickEmitTs = 0;
  private lastTs = 0;
  private frameId = 0;
  private disposed = false;

  // NPC local look yaw/pitch (radians)
  private npcLookYaw = 0;
  private npcLookPitch = 0.08;
  private draggingLook = false;
  private pointerDownXY = { x: 0, y: 0 };
  private lastPointerXY = { x: 0, y: 0 };
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();

  constructor(container: HTMLElement, initialConfig: GlobeConfig, callbacks: SphereCapCallbacks) {
    this.container = container;
    this.config = { ...initialConfig };
    this.simDay = initialConfig.dayOfYear;
    this.simHour = initialConfig.utcHour;
    this.lastLevel = initialConfig.viewLevel;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const p = document.createElement('canvas');
        const gl = p.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050914);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect =
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.04, 240);
    this.camera.position.set(14.5, 19.8, 18.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 12.2;
    this.controls.maxDistance = 54;
    this.controls.target.set(0, 5.2, 0);

    // Starfield
    const starCount = 680;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const r = 80 + Math.random() * 50;
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph);
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(
      new THREE.Points(
        sg,
        new THREE.PointsMaterial({ color: 0xdbeafe, size: 0.25, transparent: true, opacity: 0.72, depthWrite: false })
      )
    );

    // Soft ambient fill + key light matching fixed Sun direction
    this.scene.add(new THREE.HemisphereLight(0xaad2ff, 0x162236, 0.75));
    const sunDirLight = new THREE.DirectionalLight(0xfff4d6, 2.2);
    sunDirLight.position.copy(SUN_POS_FIXED);
    this.scene.add(sunDirLight);

    // FIXED distant Sun beacon on +X axis
    this.sunGroup = new THREE.Group();
    this.sunGroup.position.copy(SUN_POS_FIXED);
    this.sunGroup.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 32, 24),
        new THREE.MeshBasicMaterial({ color: 0xffe48a })
      )
    );
    const coronaTex = createCoronaGlowTexture();
    this.texDisposables.push(coronaTex);
    const corona = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: coronaTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    corona.scale.set(13, 13, 1);
    this.sunGroup.add(corona);
    this.scene.add(this.sunGroup);

    // Parallel incoming sunlight rays arriving from FIXED +X Sun
    this.raysGroup = new THREE.Group();
    const rayMat = new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.34 });
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    for (const [oy, oz] of [
      [10.2, 0], [7.8, 4.2], [7.8, -4.2], [5.8, 7.2], [5.8, -7.2], [6.4, 0], [4.2, 2.6],
    ]) {
      this.raysGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(24, oy, oz),
            new THREE.Vector3(12.2, oy, oz),
          ]),
          rayMat
        )
      );
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 8), arrowMat);
      cone.rotation.z = Math.PI / 2;
      cone.position.set(12.1, oy, oz);
      this.raysGroup.add(cone);
    }
    this.scene.add(this.raysGroup);

    // Tilted axial frame + spinning spherical cap
    this.tiltGroup = new THREE.Group();
    this.scene.add(this.tiltGroup);

    // Spin Axis Rod poking cleanly out of the South Pole apex
    this.tiltGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, R_CAP * Math.sin(-MIN_LAT_RAD) - 1.2, 0),
          new THREE.Vector3(0, R_CAP + 2.8, 0),
        ]),
        new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
      )
    );
    const poleTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.62, 16),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    poleTip.position.y = R_CAP + 2.8;
    this.tiltGroup.add(poleTip);

    this.spinGroup = new THREE.Group();
    this.tiltGroup.add(this.spinGroup);

    // Spherical Cap surface mesh with dynamic GLSL day/night terminator shader
    const { dayMap, nightMap } = createSouthernCapTextures(maxAniso);
    this.texDisposables.push(dayMap, nightMap);

    this.capMat = new THREE.ShaderMaterial({
      uniforms: {
        uDayMap: { value: dayMap },
        uNightMap: { value: nightMap },
        uSunDirWorld: { value: new THREE.Vector3(1, 0, 0) },
        uInfragreen: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDayMap;
        uniform sampler2D uNightMap;
        uniform vec3 uSunDirWorld;
        uniform float uInfragreen;
        varying vec2 vUv;
        varying vec3 vWorldNormal;

        void main() {
          vec3 N = normalize(vWorldNormal);
          float ndl = dot(N, normalize(uSunDirWorld));
          float dayFactor = smoothstep(-0.12, 0.14, ndl);
          vec3 dayCol = texture2D(uDayMap, vUv).rgb;
          vec3 nightCol = texture2D(uNightMap, vUv).rgb;
          float lit = 0.28 + 0.92 * max(0.0, ndl);
          vec3 litDay = dayCol * lit;
          vec3 darkNight = dayCol * 0.11 + nightCol * 1.4;
          float sunset = exp(-pow(ndl / 0.11, 2.0));
          vec3 col = mix(darkNight, litDay, dayFactor) + vec3(0.95, 0.48, 0.2) * sunset * 0.3;

          if (uInfragreen > 0.01) {
            float luma = dot(dayCol, vec3(0.299, 0.587, 0.114));
            float city = dot(nightCol, vec3(0.4, 0.5, 0.2));
            vec3 igLow = vec3(0.01, 0.08, 0.04);
            vec3 igMid = vec3(0.08, 0.52, 0.24);
            vec3 igHi = vec3(0.76, 0.99, 0.84);
            vec3 igBase = mix(igLow, igMid, smoothstep(0.04, 0.52, luma));
            igBase = mix(igBase, igHi, smoothstep(0.52, 0.96, luma));
            float igLit = 0.52 + 0.65 * max(0.0, ndl);
            vec3 igNight = igBase * 0.42 + vec3(0.48, 1.0, 0.64) * city * 1.9;
            vec3 igCol = mix(igNight, igBase * igLit, dayFactor) + vec3(0.22, 0.95, 0.48) * sunset * 0.22;
            col = mix(col, igCol, uInfragreen);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const capGeo = createCapGeometry(64, 128);
    this.capMesh = new THREE.Mesh(capGeo, this.capMat);
    this.spinGroup.add(this.capMesh);

    // Cutaway cross-section base plate + machined titanium rim so cap reads like a solid slice of Earth
    const rimY = R_CAP * Math.sin(-MIN_LAT_RAD);
    const rimR = R_CAP * Math.cos(-MIN_LAT_RAD);
    const basePlate = new THREE.Mesh(
      new THREE.CircleGeometry(rimR, 128),
      new THREE.MeshStandardMaterial({ color: 0x162235, roughness: 0.72, metalness: 0.3, side: THREE.DoubleSide })
    );
    basePlate.rotation.x = Math.PI / 2;
    basePlate.position.y = rimY;
    this.spinGroup.add(basePlate);

    const mantleRing = new THREE.Mesh(
      new THREE.TorusGeometry(rimR, 0.14, 12, 128),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.85 })
    );
    mantleRing.rotation.x = Math.PI / 2;
    mantleRing.position.y = rimY;
    this.spinGroup.add(mantleRing);

    // Thin curved blue atmosphere limb hugging the dome
    this.atmosMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDirWorld: { value: new THREE.Vector3(1, 0, 0) },
        uInfragreen: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDirWorld;
        uniform float uInfragreen;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float rim = pow(1.0 - max(dot(vN, vV), 0.0), 2.8);
          float lit = smoothstep(-0.3, 0.5, dot(vN, normalize(uSunDirWorld)));
          vec3 blueLimb = mix(vec3(0.15, 0.3, 0.68), vec3(0.42, 0.76, 1.0), lit);
          vec3 greenLimb = mix(vec3(0.06, 0.42, 0.2), vec3(0.32, 0.98, 0.56), lit);
          gl_FragColor = vec4(mix(blueLimb, greenLimb, uInfragreen), rim * (0.24 + 0.45 * lit));
        }
      `,
    });
    const atmosCap = new THREE.Mesh(createCapGeometry(40, 80), this.atmosMat);
    atmosCap.scale.setScalar(1.032);
    this.spinGroup.add(atmosCap);

    // Highlighted latitude rings (50°S golden, 66.56°S Antarctic Circle cyan)
    this.ringsGroup = new THREE.Group();
    const ringDefs: Array<{ lat: number; color: number; opacity: number }> = [
      { lat: -30, color: 0x64748b, opacity: 0.35 },
      { lat: -40, color: 0x64748b, opacity: 0.4 },
      { lat: -50, color: 0xfbbf24, opacity: 0.85 }, // Requested 50°S boundary ring!
      { lat: -66.56, color: 0x38bdf8, opacity: 0.88 }, // Antarctic Circle!
      { lat: -80, color: 0x94a3b8, opacity: 0.45 },
    ];
    for (const def of ringDefs) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 128; i++) {
        const lon = (i / 128) * 360 - 180;
        pts.push(latLonToCapLocal(def.lat, lon, R_CAP + 0.04));
      }
      this.ringsGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: def.color, transparent: true, opacity: def.opacity })
        )
      );
    }
    this.spinGroup.add(this.ringsGroup);

    // NPC tangent frame (stands normal to curved sphere!)
    this.npcFrame = new THREE.Group();
    this.npcFrame.add(buildNpcExplorer());
    this.npcFrame.add(buildHorizonCompassRing());

    // 24-hour Solar Sky Path Arc drawn above NPC's horizon
    this.sunSkyPathLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.88 })
    );
    this.npcFrame.add(this.sunSkyPathLine);

    this.sunSkyMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff3a1 })
    );
    this.npcFrame.add(this.sunSkyMarker);

    this.spinGroup.add(this.npcFrame);

    this.resolveNpcLatLon(initialConfig);
    this.placeNpcOnCap();
    this.updateTransforms();
    this.bindEvents();
    this.lastTs = performance.now();
    this.tick();
  }

  private resolveNpcLatLon(cfg: GlobeConfig): void {
    if (typeof cfg.customLat === 'number' && typeof cfg.customLon === 'number') {
      this.npcLat = Math.max(-89.9, Math.min(MIN_LAT_DEG - 0.5, cfg.customLat));
      this.npcLon = cfg.customLon;
      return;
    }
    const found = NPC_LOCATIONS.find((l) => l.id === cfg.npcId) || NPC_LOCATIONS[1];
    this.npcLat = Math.max(-89.9, Math.min(MIN_LAT_DEG - 0.5, found.lat));
    this.npcLon = found.lon;
  }

  /** Build local ENU tangent basis at (npcLat, npcLon): +Y = zenith up, -Z = true North (toward Equator), +X = East */
  private placeNpcOnCap(): void {
    const pos = latLonToCapLocal(this.npcLat, this.npcLon, R_CAP);
    const up = pos.clone().normalize();
    // Point slightly north (smaller |lat|) along sphere surface for local North
    const nPos = latLonToCapLocal(Math.min(-1, this.npcLat + 0.5), this.npcLon, R_CAP);
    let north = nPos.sub(pos);
    north.sub(up.clone().multiplyScalar(north.dot(up)));
    if (north.lengthSq() < 1e-6) north.set(0, 0, -1);
    north.normalize();
    const east = new THREE.Vector3().crossVectors(north, up).normalize();
    const south = north.clone().negate();

    const m = new THREE.Matrix4().makeBasis(east, up, south);
    this.npcFrame.position.copy(pos);
    this.npcFrame.quaternion.setFromRotationMatrix(m);
    this.lastPathKey = '';
  }

  /** Recompute the 24-hour glowing golden arc showing where the Sun travels in the NPC's local sky today */
  private rebuildSunSkyPath(declinationDeg: number, currentUtcHour: number): void {
    const key = `${this.npcLat.toFixed(2)}|${this.npcLon.toFixed(2)}|${declinationDeg.toFixed(2)}`;
    const skyR = 1.9;
    if (key !== this.lastPathKey) {
      this.lastPathKey = key;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i++) {
        const hr = (i / 96) * 24;
        const subLon = (12 - hr) * 15;
        const elev = computeInstantSolarElevation(this.npcLat, this.npcLon, declinationDeg, subLon);
        const haRad = ((this.npcLon - subLon) * Math.PI) / 180;
        const latR = (this.npcLat * Math.PI) / 180;
        const decR = (declinationDeg * Math.PI) / 180;
        // Azimuth in local ENU frame (+X=East, -Z=North, +Y=Up)
        const sinAz = -Math.cos(decR) * Math.sin(haRad);
        const cosAz = Math.sin(decR) * Math.cos(latR) - Math.cos(decR) * Math.sin(latR) * Math.cos(haRad);
        const elevR = (elev * Math.PI) / 180;
        const horiz = Math.cos(elevR) * skyR;
        const az = Math.atan2(sinAz, cosAz);
        pts.push(new THREE.Vector3(Math.sin(az) * horiz, Math.sin(elevR) * skyR, -Math.cos(az) * horiz));
      }
      this.sunSkyPathLine.geometry.dispose();
      this.sunSkyPathLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    }

    // Position live glowing Sun marker along NPC's local sky arc
    const subLonNow = (12 - currentUtcHour) * 15;
    const elevNow = computeInstantSolarElevation(this.npcLat, this.npcLon, declinationDeg, subLonNow);
    const haRad = ((this.npcLon - subLonNow) * Math.PI) / 180;
    const latR = (this.npcLat * Math.PI) / 180;
    const decR = (declinationDeg * Math.PI) / 180;
    const sinAz = -Math.cos(decR) * Math.sin(haRad);
    const cosAz = Math.sin(decR) * Math.cos(latR) - Math.cos(decR) * Math.sin(latR) * Math.cos(haRad);
    const elevR = (elevNow * Math.PI) / 180;
    const horiz = Math.cos(elevR) * skyR;
    const az = Math.atan2(sinAz, cosAz);
    this.sunSkyMarker.position.set(Math.sin(az) * horiz, Math.sin(elevR) * skyR, -Math.cos(az) * horiz);
  }

  public applyConfig(next: GlobeConfig): void {
    const prevNpcKey = `${this.config.npcId}|${this.config.customLat}|${this.config.customLon}`;
    const nextNpcKey = `${next.npcId}|${next.customLat}|${next.customLon}`;
    const prevPlaying = this.config.isPlaying;
    this.config = { ...next };

    if (!next.isPlaying || Math.abs(next.dayOfYear - this.simDay) > 0.7 || prevPlaying !== next.isPlaying) {
      this.simDay = next.dayOfYear;
    }
    if (!next.isPlaying || Math.abs(next.utcHour - this.simHour) > 0.5) {
      this.simHour = next.utcHour;
    }
    if (prevNpcKey !== nextNpcKey) {
      this.resolveNpcLatLon(next);
      this.placeNpcOnCap();
    }

    this.raysGroup.visible = next.showRays && next.viewLevel === 'overview';
    this.ringsGroup.visible = next.showRings;
    this.sunSkyPathLine.visible = next.showSunPath;
    this.sunSkyMarker.visible = next.showSunPath;
    const isInfra = Boolean(next.infragreenMode);
    this.capMat.uniforms.uInfragreen.value = isInfra ? 1.0 : 0.0;
    this.atmosMat.uniforms.uInfragreen.value = isInfra ? 1.0 : 0.0;
    this.scene.background = new THREE.Color(isInfra ? 0x02120a : 0x050914);

    if (next.viewLevel !== this.lastLevel) {
      this.lastLevel = next.viewLevel;
      this.controls.enabled = next.viewLevel === 'overview';
      if (next.viewLevel === 'overview') {
        this.camera.position.set(14.5, 19.8, 18.5);
        this.controls.target.set(0, 5.2, 0);
      } else {
        this.npcLookYaw = 0;
        this.npcLookPitch = next.viewLevel === 'npc-ground' ? 0.14 : next.viewLevel === 'alt-10km' ? -0.18 : -0.45;
      }
    }
  }

  private updateTransforms(): void {
    const orb = computeOrbitalState(this.simDay, this.simHour, this.config.axialTiltDeg);

    // Sun stays FIXED at +X; Earth's tilted axis leans relative to +X!
    const tiltRad = (this.config.axialTiltDeg * Math.PI) / 180;
    const decRad = (orb.declinationDeg * Math.PI) / 180;
    const axisX = -Math.sin(decRad); // Dec (-23.4°) => +sin(23.4°) leaning TOWARD Sun (+X)!
    const axisY = Math.cos(tiltRad);
    const axisZ =
      Math.sqrt(Math.max(0, Math.sin(tiltRad) ** 2 - Math.sin(decRad) ** 2)) *
      (orb.orbitAngleRad <= Math.PI ? 1 : -1);
    _v3.set(axisX, axisY, axisZ).normalize();
    this.tiltGroup.quaternion.setFromUnitVectors(_up, _v3);

    // Spin Earth west-to-east (clockwise viewed from above South Pole!)
    // At subsolarLon, that meridian must face world Sun (+X)!
    // In local cap: lon=0 is -Z, lon=90E is +X => angle from +X is (lon - 90°)
    const subLonRad = (orb.subsolarLonDeg * Math.PI) / 180;
    this.spinGroup.rotation.y = Math.PI * 0.5 - subLonRad;

    _sunLocalDir.set(1, 0, 0);
    this.capMat.uniforms.uSunDirWorld.value.copy(_sunLocalDir);
    this.atmosMat.uniforms.uSunDirWorld.value.copy(_sunLocalDir);

    this.rebuildSunSkyPath(orb.declinationDeg, this.simHour);

    // Emit local NPC sky telemetry (~8 Hz)
    const now = performance.now();
    if (this.callbacks.onTelemetry && now - this.lastEmitTs > 120) {
      this.lastEmitTs = now;
      const elev = computeInstantSolarElevation(this.npcLat, this.npcLon, orb.declinationDeg, orb.subsolarLonDeg);
      const localHr = ((this.simHour + this.npcLon / 15) % 24 + 24) % 24;
      const subLon = orb.subsolarLonDeg;
      const haRad = ((this.npcLon - subLon) * Math.PI) / 180;
      const latR = (this.npcLat * Math.PI) / 180;
      const sinAz = -Math.cos(decRad) * Math.sin(haRad);
      const cosAz = Math.sin(decRad) * Math.cos(latR) - Math.cos(decRad) * Math.sin(latR) * Math.cos(haRad);
      const azDeg = ((Math.atan2(sinAz, cosAz) * 180) / Math.PI + 360) % 360;
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const solarAzimuthLabel = `${dirs[Math.round(azDeg / 45) % 8]} ${Math.round(azDeg)}°`;

      let skyState: NpcSkyTelemetry['skyState'] = 'Night';
      if (Math.abs(this.npcLat) > 90 - this.config.axialTiltDeg && orb.declinationDeg < -Math.abs(90 - Math.abs(this.npcLat))) {
        skyState = 'Midnight Sun (24h)';
      } else if (Math.abs(this.npcLat) > 90 - this.config.axialTiltDeg && orb.declinationDeg > 90 - Math.abs(this.npcLat)) {
        skyState = 'Polar Night (24h)';
      } else if (elev > 0) skyState = 'Daylight';
      else if (elev > -6) skyState = 'Civil Twilight';

      const found = NPC_LOCATIONS.find((l) => l.id === this.config.npcId);
      const locationName =
        typeof this.config.customLat === 'number'
          ? 'Custom Location'
          : found?.name || 'Union Glacier Camp';

      this.callbacks.onTelemetry({
        locationName,
        lat: this.npcLat,
        lon: this.npcLon,
        localSolarTime: `${String(Math.floor(localHr)).padStart(2, '0')}:${String(Math.floor((localHr % 1) * 60)).padStart(2, '0')}`,
        solarElevDeg: elev,
        solarAzimuthLabel,
        skyState,
        distanceKm: orb.distanceKm,
        deltaFromPerihelionThousandKm: Math.round(orb.deltaFromPerihelionKm / 1000),
        seasonSouth: orb.southSeason,
        seasonNorth: orb.northSeason,
        dateLabel: orb.dateLabel,
      });
    }
  }

  private updateCameraInNpcFrame(): void {
    if (this.config.viewLevel === 'overview') return;

    // Height above curved ball matching requested altitudes (scaled clearly for 3D visual perception)
    const camHeight =
      this.config.viewLevel === 'npc-ground'
        ? 0.44
        : this.config.viewLevel === 'alt-10km'
          ? 2.15
          : 5.25;
    const backDist =
      this.config.viewLevel === 'npc-ground'
        ? 1.05
        : this.config.viewLevel === 'alt-10km'
          ? 3.1
          : 6.2;

    this.npcFrame.updateWorldMatrix(true, false);
    const localCam = new THREE.Vector3(
      Math.sin(this.npcLookYaw) * backDist,
      camHeight,
      Math.cos(this.npcLookYaw) * backDist
    );
    const localLook = new THREE.Vector3(
      -Math.sin(this.npcLookYaw) * 6.0,
      camHeight + Math.tan(this.npcLookPitch) * 6.0,
      -Math.cos(this.npcLookYaw) * 6.0
    );

    const worldCam = localCam.applyMatrix4(this.npcFrame.matrixWorld);
    const worldLook = localLook.applyMatrix4(this.npcFrame.matrixWorld);
    const worldUp = _v3b.set(0, 1, 0).transformDirection(this.npcFrame.matrixWorld).normalize();

    this.camera.position.copy(worldCam);
    this.camera.up.copy(worldUp);
    this.camera.lookAt(worldLook);
  }

  private projectLabels(): void {
    if (!this.callbacks.onLabelsProject) return;
    if (!this.config.showLabels || this.config.viewLevel === 'npc-ground') {
      this.callbacks.onLabelsProject([]);
      return;
    }
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const out: SphereLabel[] = [];

    for (const lb of SPHERE_LABELS) {
      _v3.copy(latLonToCapLocal(lb.lat, lb.lon, R_CAP + 0.16)).applyMatrix4(this.spinGroup.matrixWorld);
      _proj.copy(_v3).project(this.camera);
      // Simple back-face fade relative to cap center
      const vis = _proj.z >= -1 && _proj.z <= 1 && Math.abs(_proj.x) <= 1.02 && Math.abs(_proj.y) <= 1.02;
      out.push({
        id: lb.id,
        text: lb.text,
        x: (_proj.x * 0.5 + 0.5) * w,
        y: (-_proj.y * 0.5 + 0.5) * h,
        visible: vis,
        tier: lb.tier,
      });
    }

    // NPC pin label
    _v3.set(0, 0.72, 0).applyMatrix4(this.npcFrame.matrixWorld);
    _proj.copy(_v3).project(this.camera);
    out.push({
      id: 'npc-pin',
      text: 'NPC Observer',
      x: (_proj.x * 0.5 + 0.5) * w,
      y: (-_proj.y * 0.5 + 0.5) * h,
      visible: _proj.z >= -1 && _proj.z <= 1 && Math.abs(_proj.x) <= 1.02 && Math.abs(_proj.y) <= 1.02,
      tier: 'npc',
    });

    this.callbacks.onLabelsProject(out);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerDown = (ev: PointerEvent): void => {
    this.pointerDownXY = { x: ev.clientX, y: ev.clientY };
    this.lastPointerXY = { x: ev.clientX, y: ev.clientY };
    if (this.config.viewLevel !== 'overview') {
      this.draggingLook = true;
    }
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    if (!this.draggingLook || this.config.viewLevel === 'overview') return;
    const dx = ev.clientX - this.lastPointerXY.x;
    const dy = ev.clientY - this.lastPointerXY.y;
    this.lastPointerXY = { x: ev.clientX, y: ev.clientY };
    this.npcLookYaw += dx * 0.006;
    this.npcLookPitch = Math.max(-0.85, Math.min(0.85, this.npcLookPitch - dy * 0.005));
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    this.draggingLook = false;
    const dx = ev.clientX - this.pointerDownXY.x;
    const dy = ev.clientY - this.pointerDownXY.y;
    if (this.config.viewLevel !== 'overview' || dx * dx + dy * dy > 36) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObject(this.capMesh, false);
    if (hits.length > 0) {
      const localPt = hits[0].point.clone().applyMatrix4(this.spinGroup.matrixWorld.clone().invert());
      const [lat, lon] = capLocalToLatLon(localPt);
      if (lat <= MIN_LAT_DEG - 0.5) {
        this.callbacks.onPickLocation?.(lat, lon);
      }
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;

    if (this.config.isPlaying) {
      this.simHour = (this.simHour + dt * this.config.spinSpeedHoursPerSec) % 24;
      if (now - this.lastTickEmitTs > 120) {
        this.lastTickEmitTs = now;
        this.callbacks.onTimeTick?.(this.simDay, this.simHour);
      }
    }

    this.updateTransforms();

    if (this.config.viewLevel === 'overview') {
      this.camera.up.lerp(_up, 1 - Math.exp(-5 * dt));
      this.controls.update();
    } else {
      this.updateCameraInNpcFrame();
    }

    this.renderer.render(this.scene, this.camera);
    this.projectLabels();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    for (const tex of this.texDisposables) tex.dispose();
    this.capMat.dispose();
    this.atmosMat.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}

// Keep unused helper reference clean
void _quat;
