import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AlpineBiome, AlpineTrackSpec } from '../data/alpineTracks';
import type {
  AlpineCamMode,
  AlpineDifficultyMode,
  AlpineMotionState,
  AlpineResumeCheckpoint,
  AlpineStartMode,
  AlpineTelemetry,
  StationWeather,
  WalkStationId,
} from '../types';
import { AlpineAudioEngine } from '../utils/alpineAudio';
import { isSoftwareWebGL } from '../utils/webglInfo';
import {
  buildSculptedExplorerRig,
  type SculptedExplorerRig,
} from './explorerMesh';
import { buildSnowcatModel, buildTwinOtterModel, type SnowcatRig, type TwinOtterRig } from './polarVehicle';

export interface AlpineRunCallbacks {
  onTelemetry: (telemetry: AlpineTelemetry) => void;
  onContextLost?: () => void;
  onEnterBermuda?: (checkpoint: AlpineResumeCheckpoint) => void;
  onAnomalyWarp?: (stationId: WalkStationId, stationLabel: string) => void;
  resumeCheckpoint?: AlpineResumeCheckpoint | null;
}

export interface AlpineInputState {
  left: boolean;
  right: boolean;
  tuck: boolean; // W / ArrowUp / Shift: tuck or dive nose down in wingsuit
  brake: boolean; // S / ArrowDown: snowplow brake or flare nose up in wingsuit
  steerAnalog: number; // -1..1 for touch steering
  pitchAnalog: number; // -1..1
}

interface GateEntry {
  z: number;
  x: number;
  width: number;
  hit: boolean;
  group: THREE.Group;
  bannerMat: THREE.MeshStandardMaterial;
}

interface RingEntry {
  x: number;
  y: number;
  z: number;
  radius: number;
  hit: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
}

interface WildlifeGroupEntry {
  x: number;
  z: number;
  label: string;
  announced: boolean;
  penguins: Array<{
    root: THREE.Group;
    leftFlipper: THREE.Object3D;
    rightFlipper: THREE.Object3D;
    phase: number;
    baseY: number;
  }>;
}

interface PetrelEntry {
  group: THREE.Group;
  leftWing: THREE.Object3D;
  rightWing: THREE.Object3D;
  centerZ: number;
  centerX: number;
  baseY: number;
  radius: number;
  speed: number;
  phase: number;
}

interface CrevasseTrapSpec {
  z: number;
  offsetX: number;
  halfWidthX: number;
  halfLenZ: number;
  triggered: boolean;
}

interface RoguePenguinEntry {
  root: THREE.Group;
  leftFlipper: THREE.Object3D;
  rightFlipper: THREE.Object3D;
  x: number;
  z: number;
  vx: number;
  vz: number;
  baseY: number;
  charging: boolean;
  hitPlayer: boolean;
  dodged: boolean;
  phase: number;
}

interface EasterEggEntry {
  id: string;
  x: number;
  y: number;
  z: number;
  title: string;
  fact: string;
  collected: boolean;
  group: THREE.Group;
  beacon: THREE.Mesh;
}

interface ExpeditionTaskEntry {
  id: string;
  kind: 'rescue' | 'help' | 'gold';
  label: string;
  storyText: string;
  x: number;
  y: number;
  z: number;
  completed: boolean;
  group: THREE.Group;
  beacon: THREE.Mesh;
  beaconMat: THREE.MeshBasicMaterial;
  heroObj: THREE.Object3D;
}

interface FlyingPenguinEntry {
  root: THREE.Group;
  leftFlipper: THREE.Object3D;
  rightFlipper: THREE.Object3D;
  flame: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  startX: number;
  startZ: number;
  side: number;
  vx: number;
  vz: number;
  active: boolean;
  hitPlayer: boolean;
  phase: number;
  triggerDistZ: number;
}

interface SurpriseTrapEntry {
  kind: 'banana-ice' | 'geyser';
  x: number;
  y: number;
  z: number;
  radius: number;
  triggered: boolean;
  group: THREE.Group;
  accentObj: THREE.Object3D;
}

const FUNNY_CREVASSE_CALLOUTS = [
  'OOPS! BELUGAS BOUNCED YOU RIGHT BACK!',
  'PENGUIN TRAMPOLINE ACTIVATED! BOING!',
  'YETI SAID "NOPE, NOT TODAY!" & TOSSED YOU OUT',
  'SEAL TEAM 6 WINCHED YOU TO SAFETY!',
  'SECRET ICE SLIDE — 0/10 DO NOT RECOMMEND!',
];

const FLYING_PENGUIN_FACTS: Array<{ title: string; detail: string }> = [
  {
    title: 'Mid-Air Jet-Penguin Strike!',
    detail:
      'Turns out the South Pole Space Program gave an Adélie a leaf blower and zero traffic rules. NOOT NOOT — you just got shoulder-checked in mid-air!',
  },
  {
    title: 'Unlicensed Polar Air Traffic!',
    detail:
      'Scientists insist penguins cannot fly. This penguin clearly did not read the peer-reviewed paper before dive-bombing your goggles.',
  },
  {
    title: 'Feather Turbulence Warning!',
    detail:
      'Airspace at 12 m AGL is officially shared with flying penguins carrying questionable propulsion rigs. Watch your helmet!',
  },
];

const TRAP_FACTS: Record<'banana-ice' | 'geyser', { title: string; detail: string }> = {
  'banana-ice': {
    title: 'Banana-Ice Mega Spin!',
    detail:
      'Who dropped a bright yellow peel on a sub-zero glacier?! Enjoy your complimentary 360-degree freestyle disco twirl!',
  },
  geyser: {
    title: 'Sneeze Snow Geyser!',
    detail:
      'ACHOO! A pocket of super-compressed drift air just launched you straight toward the stratosphere. Nice hang time!',
  },
};

const CREVASSE_FACTS: Array<{ title: string; detail: string }> = [
  {
    title: 'Deadly Snow-Bridge Trap!',
    detail:
      'Antarctic crevasses fracture 30–60 meters deep under razor-thin wind-packed snow bridges. Polar teams rope together every 10 m so one fall never vanishes silently.',
  },
  {
    title: 'Glacial Shear Mechanics',
    detail:
      'Crevasses open perpendicular to flowing ice velocity near ridges and icefalls—some abysses beneath Byrd & Pine Island glaciers plunge straight down over 45 m.',
  },
  {
    title: 'Zero-Traction Blue Ice Walls',
    detail:
      'Once below the snow lip, compressed crevasse walls turn glass-slick and narrow downward like a wedge, making unassisted climbing nearly impossible.',
  },
];

const PENGUIN_AMBUSH_FACTS: Array<{ title: string; detail: string }> = [
  {
    title: 'Fierce Adélie Territory Defense!',
    detail:
      'Though barely 70 cm tall, Adélie penguins fearlessly charge predators—and skua gulls or passing expedition skiers—with rapid 30+ mph flipper slaps!',
  },
  {
    title: 'Antarctic Conservation Rule',
    detail:
      'Under the Antarctic Treaty, humans must yield right-of-way and stay 5–50 m clear of wildlife—penguins, however, regularly ignore personal space rules.',
  },
  {
    title: 'Emperor Toboggan Sprint',
    detail:
      'When startled or defending chicks, penguins drop onto their bellies and rocket across packed snow using clawed feet and flippers like toboggans.',
  },
];

interface BiomePalette {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  rockPrimary: THREE.Color;
  rockSecondary: THREE.Color;
  snowTint: THREE.Color;
  iceTint: THREE.Color;
  auroraIntensity: number;
}

const BIOME_PALETTES: Record<AlpineBiome, BiomePalette> = {
  nunatak: {
    skyTop: new THREE.Color('#0c294f'),
    skyHorizon: new THREE.Color('#a7d5f2'),
    fogColor: new THREE.Color('#95c3e3'),
    sunColor: new THREE.Color('#fff5e0'),
    sunIntensity: 3.1,
    hemiSky: new THREE.Color('#bfe3ff'),
    hemiGround: new THREE.Color('#475569'),
    rockPrimary: new THREE.Color('#4c5563'),
    rockSecondary: new THREE.Color('#786858'),
    snowTint: new THREE.Color('#f4f9ff'),
    iceTint: new THREE.Color('#459fd6'),
    auroraIntensity: 0.0,
  },
  'alpine-granite': {
    skyTop: new THREE.Color('#082042'),
    skyHorizon: new THREE.Color('#8dc5eb'),
    fogColor: new THREE.Color('#7cb3d9'),
    sunColor: new THREE.Color('#fff1d4'),
    sunIntensity: 3.25,
    hemiSky: new THREE.Color('#a8d8ff'),
    hemiGround: new THREE.Color('#3d4859'),
    rockPrimary: new THREE.Color('#3b4252'),
    rockSecondary: new THREE.Color('#6b7280'),
    snowTint: new THREE.Color('#f2f8ff'),
    iceTint: new THREE.Color('#3b94cf'),
    auroraIntensity: 0.0,
  },
  volcanic: {
    skyTop: new THREE.Color('#13192b'),
    skyHorizon: new THREE.Color('#e08f5a'),
    fogColor: new THREE.Color('#9d6f62'),
    sunColor: new THREE.Color('#ffd3a1'),
    sunIntensity: 2.95,
    hemiSky: new THREE.Color('#e6b398'),
    hemiGround: new THREE.Color('#272226'),
    rockPrimary: new THREE.Color('#1f1d22'),
    rockSecondary: new THREE.Color('#4a2d27'),
    snowTint: new THREE.Color('#eef3fa'),
    iceTint: new THREE.Color('#4e87b3'),
    auroraIntensity: 0.0,
  },
  'coastal-shelf': {
    skyTop: new THREE.Color('#0a3254'),
    skyHorizon: new THREE.Color('#bde3f7'),
    fogColor: new THREE.Color('#a6d2eb'),
    sunColor: new THREE.Color('#ffffff'),
    sunIntensity: 2.9,
    hemiSky: new THREE.Color('#cde9fa'),
    hemiGround: new THREE.Color('#4b6c88'),
    rockPrimary: new THREE.Color('#38526e'),
    rockSecondary: new THREE.Color('#5a7a99'),
    snowTint: new THREE.Color('#f6fbff'),
    iceTint: new THREE.Color('#3aaad9'),
    auroraIntensity: 0.0,
  },
  'polar-aurora': {
    skyTop: new THREE.Color('#030917'),
    skyHorizon: new THREE.Color('#133a47'),
    fogColor: new THREE.Color('#0d2b3b'),
    sunColor: new THREE.Color('#7ee8c4'),
    sunIntensity: 1.95,
    hemiSky: new THREE.Color('#328f78'),
    hemiGround: new THREE.Color('#13243b'),
    rockPrimary: new THREE.Color('#29384d'),
    rockSecondary: new THREE.Color('#3e5a75'),
    snowTint: new THREE.Color('#d2f0f5'),
    iceTint: new THREE.Color('#2884b5'),
    auroraIntensity: 1.0,
  },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2(x: number, z: number): number {
  return (
    noise2(x, z) * 0.54 +
    noise2(x * 2.17 + 5.2, z * 2.17 - 3.1) * 0.3 +
    noise2(x * 4.43 - 8.7, z * 4.43 + 4.9) * 0.16
  );
}

function ridged2(x: number, z: number): number {
  const n1 = 1 - Math.abs(noise2(x, z) * 2 - 1);
  const n2 = 1 - Math.abs(noise2(x * 2.3 + 4.1, z * 2.3 - 2.9) * 2 - 1);
  return n1 * n1 * 0.65 + n2 * n2 * 0.35;
}

function stationThemeHex(country: string): { wall: string; accent: string; roof: string } {
  const c = country.toLowerCase();
  if (c.includes('usa')) return { wall: '#b91c1c', accent: '#f8fafc', roof: '#475569' };
  if (c.includes('uk')) return { wall: '#1d4ed8', accent: '#ef4444', roof: '#cbd5e1' };
  if (c.includes('australia')) return { wall: '#047857', accent: '#fbbf24', roof: '#334155' };
  if (c.includes('germany')) return { wall: '#e2e8f0', accent: '#dc2626', roof: '#cbd5e1' };
  if (c.includes('norway')) return { wall: '#2d5a47', accent: '#cbd5e1', roof: '#475569' };
  if (c.includes('belgium')) return { wall: '#cbd5e1', accent: '#0284c7', roof: '#1e293b' };
  if (c.includes('argentina')) return { wall: '#ea580c', accent: '#38bdf8', roof: '#475569' };
  if (c.includes('chile')) return { wall: '#c2410c', accent: '#e2e8f0', roof: '#334155' };
  if (c.includes('france') || c.includes('italy'))
    return { wall: '#e2e8f0', accent: '#0284c7', roof: '#475569' };
  if (c.includes('new zealand')) return { wall: '#84cc16', accent: '#0f172a', roof: '#334155' };
  return { wall: '#c2410c', accent: '#f8fafc', roof: '#475569' };
}

// SculptedExplorerRig imported from ./explorerMesh

export class AlpineRunSceneController {
  private readonly container: HTMLElement;
  private readonly track: AlpineTrackSpec;
  private readonly startMode: AlpineStartMode;
  private readonly callbacks: AlpineRunCallbacks;
  private readonly audio: AlpineAudioEngine;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmremTarget: THREE.WebGLRenderTarget;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly basePalette: BiomePalette;
  private readonly baseFogDensity: number;
  private skyMat!: THREE.ShaderMaterial;
  private readonly spindriftPoints: THREE.Points;
  private readonly spindriftGeo: THREE.BufferGeometry;
  private readonly spindriftMat: THREE.PointsMaterial;
  private readonly spindriftBaseOffsets: Float32Array;
  private readonly spindriftSpeeds: Float32Array;
  private readonly spindriftCount: number;
  private currentWindMs = 7.5;
  private currentWindDirRad = 2.1;
  private currentOvercast = 0.2;
  private stormIntensity = 0;
  private readonly auroraUniforms = { uTime: { value: 0 } };
  private readonly isSoftwareGl: boolean;
  private gl2: WebGL2RenderingContext | null = null;
  private pendingFence: WebGLSync | null = null;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly phaseOffset: number;
  private readonly chapterSeed: number;
  private readonly asymLeftAmp: number;
  private readonly asymRightAmp: number;
  private readonly sunAzimuthRad: number;

  // Player & physics state
  private readonly explorer: SculptedExplorerRig;
  private motionState: AlpineMotionState = 'skiing';
  private camMode: AlpineCamMode = 'chase';
  private readonly pos = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private speedMs = 24;
  private yaw = 0; // 0 = looking +Z downhill
  private roll = 0;
  private pitch = 0;
  private wingsuitOpen = 0;
  private tuckAmount = 0;
  private jumpCooldown = 0;
  private stopped = false;
  private crevasseRescueTimer = 0;
  private crevasseRescueTarget = new THREE.Vector3();
  private crevasseRescueStart = new THREE.Vector3();

  // Camera spring & look-around state
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camFov = 58;
  private camInitialized = false;
  private lookYawOffset = 0;
  private lookPitchOffset = 0;
  private isLookDragging = false;
  private lastLookX = 0;
  private lastLookY = 0;

  // Run telemetry & gameplay state
  private elapsedSec = 0;
  private score = 0;
  private proximityScore = 0;
  private comboMult = 1;
  private gatesHit = 0;
  private ringsHit = 0;
  private wingsuitSec = 0;
  private crevasseHits = 0;
  private penguinHits = 0;
  private eggsFound = 0;
  private aglM = 0;
  private cliffProximityM = 40;
  private proximityActive = false;
  private midpointTriggered = false;
  private calloutText: string | null = null;
  private calloutTimer = 0;
  private storyDispatch: string | null = null;
  private storyTimer = 0;
  private wildlifeNearby: string | null = null;
  private wildlifeTimer = 0;
  private factCard: AlpineTelemetry['factCard'] = null;
  private factTimer = 0;

  // World entities
  private readonly gates: GateEntry[] = [];
  private readonly rings: RingEntry[] = [];
  private readonly crevasses: CrevasseTrapSpec[] = [];
  private readonly roguePenguins: RoguePenguinEntry[] = [];
  private readonly flyingPenguins: FlyingPenguinEntry[] = [];
  private readonly surpriseTraps: SurpriseTrapEntry[] = [];
  private readonly easterEggs: EasterEggEntry[] = [];
  private readonly missionTasks: ExpeditionTaskEntry[] = [];
  private readonly wildlifeGroups: WildlifeGroupEntry[] = [];
  private readonly petrels: PetrelEntry[] = [];
  private spinChaosTimer = 0;
  private penguinStrikeSpinTimer = 0;
  private vortexCenter = new THREE.Vector3();
  private readonly vortexRadius = 11.5;
  private vortexGroup: THREE.Group | null = null;
  private vortexRings: THREE.Mesh[] = [];
  private vortexTunnelGroup: THREE.Group | null = null;
  private vortexSpeedLines: THREE.LineSegments | null = null;
  private vortexFallTimer = 0;
  private readonly vortexFallDuration = 3.0;
  private bermudaDispatched = false;
  private difficultyMode: AlpineDifficultyMode = 'easy';
  private guideRibbonGroup: THREE.Group | null = null;
  private anomalyGroup: THREE.Group | null = null;
  private anomalyRing: THREE.Mesh | null = null;
  private anomalyCenter = new THREE.Vector3();
  private anomalyTarget: { stationId: WalkStationId; label: string } = {
    stationId: 'qinling',
    label: 'Qinling Station (China · Ross Sea)',
  };
  private anomalyTriggered = false;
  private hazardWarning: string | null = null;
  private snowcat: SnowcatRig | null = null;
  private snowcatZ = 0;
  private twinOtter: TwinOtterRig | null = null;
  private stationRadome: THREE.Object3D | null = null;
  private stationTurbine: THREE.Object3D | null = null;
  private stationFlag: THREE.Mesh | null = null;

  // VFX: Ski track ribbon, snow particles, speed streaks, wingtip vapor trails
  private readonly skiMarkCount = 340;
  private skiMarkCursor = 0;
  private skiMarkTimer = 0;
  private readonly skiMarkGeo: THREE.BufferGeometry;
  private readonly skiMarkPositions: Float32Array;

  private readonly particleCount = 260;
  private readonly particlePositions: Float32Array;
  private readonly particleVel: Float32Array;
  private readonly particleAge: Float32Array;
  private readonly particleMaxAge: Float32Array;
  private particleCursor = 0;
  private readonly particleGeo: THREE.BufferGeometry;

  private readonly streakCount = 70;
  private readonly streakPositions: Float32Array;
  private readonly streakGeo: THREE.BufferGeometry;
  private readonly streakMat: THREE.LineBasicMaterial;

  private readonly trailLen = 46;
  private readonly leftTrailPts: Float32Array;
  private readonly rightTrailPts: Float32Array;
  private readonly leftTrailGeo: THREE.BufferGeometry;
  private readonly rightTrailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.LineBasicMaterial;

  private readonly input: AlpineInputState = {
    left: false,
    right: false,
    tuck: false,
    brake: false,
    steerAnalog: 0,
    pitchAnalog: 0,
  };

  private rafId = 0;
  private lastTime = performance.now();
  private hudEmitAccum = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    track: AlpineTrackSpec,
    startMode: AlpineStartMode,
    audio: AlpineAudioEngine,
    callbacks: AlpineRunCallbacks
  ) {
    this.container = container;
    this.track = track;
    this.startMode = startMode;
    this.audio = audio;
    this.callbacks = callbacks;
    this.phaseOffset = (track.chapter * 1.37) % (Math.PI * 2);
    this.chapterSeed = track.chapter * 1.918;
    // Uneven left vs right canyon heights & ridge shapes per chapter
    this.asymLeftAmp = 0.72 + (((track.chapter * 37) % 100) / 100) * 0.76;
    this.asymRightAmp = 0.72 + (((track.chapter * 73 + 29) % 100) / 100) * 0.76;
    this.sunAzimuthRad = ((track.chapter * 53) % 360) * (Math.PI / 180);

    const isSoft = isSoftwareWebGL();
    this.isSoftwareGl = isSoft;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer = new THREE.WebGLRenderer({
      antialias: !isSoft,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoft ? 1 : 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !isSoft;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const rawCtx = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && rawCtx instanceof WebGL2RenderingContext) {
      this.gl2 = rawCtx;
    }

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.scene = new THREE.Scene();
    const rawPal = BIOME_PALETTES[track.biome];
    // Distinct per-chapter atmosphere & rock tinting so all 12 maps feel genuinely unique
    const hueDelta = ((track.chapter - 1) % 6 - 2.5) * 0.022;
    const pal: BiomePalette = {
      ...rawPal,
      skyTop: rawPal.skyTop.clone().offsetHSL(hueDelta, 0.04, ((track.chapter % 3) - 1) * 0.022),
      skyHorizon: rawPal.skyHorizon.clone().offsetHSL(hueDelta * 0.8, 0.03, ((track.chapter % 4) - 1.5) * 0.015),
      fogColor: rawPal.fogColor.clone().offsetHSL(hueDelta * 0.7, 0.02, 0),
      sunColor: rawPal.sunColor.clone().offsetHSL(-hueDelta * 0.5, 0.03, 0),
      rockPrimary: rawPal.rockPrimary.clone().offsetHSL(hueDelta * 0.5, 0.04, ((track.chapter % 3) - 1) * 0.025),
      rockSecondary: rawPal.rockSecondary.clone().offsetHSL(-hueDelta * 0.5, 0.04, ((track.chapter % 2) - 0.5) * 0.03),
    };
    this.basePalette = pal;
    this.baseFogDensity = track.biome === 'polar-aurora' ? 0.00145 : 0.00095;
    this.scene.fog = new THREE.FogExp2(pal.fogColor.getHex(), this.baseFogDensity);

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.25, 3200);

    // PMREM Environment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.pmremTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.pmremTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(pal.sunColor, pal.sunIntensity);
    if (!isSoft) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 360;
      const d = 80;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0006;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Pre-generate Crevasse Abyss Traps BEFORE sculpting terrain so holes carve directly into mesh
    this.initCrevasseSpecs();

    // Build Sky + Aurora + Canyon Terrain + Finish Station + Gates + Rings + Crevasse Props + Rogue Penguins + Easter Eggs + Wildlife + Snowcat + Explorer
    this.buildSkyDome(pal);
    this.buildMountainCanyonTerrain(pal);
    this.buildCrevasseVisuals();
    this.buildFinishStationComplex();
    this.buildSlalomGates();
    this.buildWingsuitRings();
    this.buildSidelineWildlife();
    this.buildRogueAttackingPenguins();
    this.buildFlyingJetPenguins();
    this.buildSurpriseTraps();
    this.buildGuideRibbon();
    this.buildIceAnomalyPortal();
    this.buildVortexPortal();
    this.buildAntarcticEasterEggs();
    this.buildExpeditionTasks();
    this.buildPatrolSnowcat();
    this.buildLaunchRampIfWingsuit();

    this.explorer = buildSculptedExplorerRig(this.disposables);
    this.scene.add(this.explorer.root);

    // Dual Ski Track Ribbon
    this.skiMarkPositions = new Float32Array(this.skiMarkCount * 12);
    this.skiMarkPositions.fill(-9999);
    this.skiMarkGeo = new THREE.BufferGeometry();
    this.skiMarkGeo.setAttribute('position', new THREE.BufferAttribute(this.skiMarkPositions, 3));
    const skiMarkMat = new THREE.MeshBasicMaterial({
      color: 0x9ac8e8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const skiMarkMesh = new THREE.Mesh(this.skiMarkGeo, skiMarkMat);
    skiMarkMesh.frustumCulled = false;
    this.scene.add(skiMarkMesh);
    this.disposables.push(this.skiMarkGeo, skiMarkMat);

    // Snow Spray Particles
    this.particlePositions = new Float32Array(this.particleCount * 3);
    this.particlePositions.fill(-9999);
    this.particleVel = new Float32Array(this.particleCount * 3);
    this.particleAge = new Float32Array(this.particleCount);
    this.particleAge.fill(99);
    this.particleMaxAge = new Float32Array(this.particleCount);
    this.particleMaxAge.fill(1);
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xf4fbff,
      size: 0.55,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const particlePts = new THREE.Points(this.particleGeo, particleMat);
    particlePts.frustumCulled = false;
    this.scene.add(particlePts);
    this.disposables.push(this.particleGeo, particleMat);

    // Live weather-driven katabatic spindrift & blowing snow around camera (zero per-frame allocs)
    this.spindriftCount = isSoft ? 260 : 880;
    const sdPositions = new Float32Array(this.spindriftCount * 3);
    this.spindriftBaseOffsets = new Float32Array(this.spindriftCount * 3);
    this.spindriftSpeeds = new Float32Array(this.spindriftCount);
    for (let i = 0; i < this.spindriftCount; i++) {
      const h1 = Math.sin(i * 12.9898 + 1.2) * 43758.5453;
      const h2 = Math.sin(i * 78.233 + 3.4) * 43758.5453;
      const h3 = Math.sin(i * 39.425 + 5.6) * 43758.5453;
      const h4 = Math.sin(i * 93.112 + 7.8) * 43758.5453;
      const rx = ((h1 - Math.floor(h1)) - 0.5) * 96;
      const ry = (h2 - Math.floor(h2)) * 34;
      const rz = ((h3 - Math.floor(h3)) - 0.5) * 96;
      this.spindriftBaseOffsets[i * 3] = rx;
      this.spindriftBaseOffsets[i * 3 + 1] = ry;
      this.spindriftBaseOffsets[i * 3 + 2] = rz;
      sdPositions[i * 3] = rx;
      sdPositions[i * 3 + 1] = ry;
      sdPositions[i * 3 + 2] = rz;
      this.spindriftSpeeds[i] = 0.65 + (h4 - Math.floor(h4)) * 0.9;
    }
    this.spindriftGeo = new THREE.BufferGeometry();
    this.spindriftGeo.setAttribute('position', new THREE.BufferAttribute(sdPositions, 3));

    const sdCanvas = document.createElement('canvas');
    sdCanvas.width = 32;
    sdCanvas.height = 32;
    const sdCtx = sdCanvas.getContext('2d')!;
    const sdGrad = sdCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
    sdGrad.addColorStop(0, 'rgba(255,255,255,1)');
    sdGrad.addColorStop(0.45, 'rgba(225,242,255,0.75)');
    sdGrad.addColorStop(1, 'rgba(225,242,255,0)');
    sdCtx.fillStyle = sdGrad;
    sdCtx.fillRect(0, 0, 32, 32);
    const sdTex = new THREE.CanvasTexture(sdCanvas);

    this.spindriftMat = new THREE.PointsMaterial({
      map: sdTex,
      color: 0xeef6ff,
      size: 0.44,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.NormalBlending,
      sizeAttenuation: true,
    });
    this.spindriftPoints = new THREE.Points(this.spindriftGeo, this.spindriftMat);
    this.spindriftPoints.frustumCulled = false;
    this.scene.add(this.spindriftPoints);
    this.disposables.push(this.spindriftGeo, this.spindriftMat, sdTex);

    // High-speed Air Streaks around player
    this.streakPositions = new Float32Array(this.streakCount * 6);
    this.streakGeo = new THREE.BufferGeometry();
    this.streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPositions, 3));
    this.streakMat = new THREE.LineBasicMaterial({
      color: 0xdff4ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const streakLines = new THREE.LineSegments(this.streakGeo, this.streakMat);
    streakLines.frustumCulled = false;
    this.scene.add(streakLines);
    this.disposables.push(this.streakGeo, this.streakMat);

    // Wingtip Condensation Trails
    this.leftTrailPts = new Float32Array(this.trailLen * 3);
    this.rightTrailPts = new Float32Array(this.trailLen * 3);
    this.leftTrailGeo = new THREE.BufferGeometry();
    this.rightTrailGeo = new THREE.BufferGeometry();
    this.leftTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.leftTrailPts, 3));
    this.rightTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.rightTrailPts, 3));
    this.trailMat = new THREE.LineBasicMaterial({
      color: 0xe6f8ff,
      transparent: true,
      opacity: 0,
    });
    const leftLine = new THREE.Line(this.leftTrailGeo, this.trailMat);
    const rightLine = new THREE.Line(this.rightTrailGeo, this.trailMat);
    leftLine.frustumCulled = false;
    rightLine.frustumCulled = false;
    this.scene.add(leftLine, rightLine);
    this.disposables.push(this.leftTrailGeo, this.rightTrailGeo, this.trailMat);

    this.resetRun(startMode);
    if (callbacks.resumeCheckpoint && callbacks.resumeCheckpoint.trackId === track.id) {
      this.applyResumeCheckpoint(callbacks.resumeCheckpoint);
    }
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handleLookPointerDown);
    window.addEventListener('pointermove', this.handleLookPointerMove);
    window.addEventListener('pointerup', this.handleLookPointerUp);
    window.addEventListener('pointercancel', this.handleLookPointerUp);
    this.loop();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleLookPointerDown = (e: PointerEvent): void => {
    this.isLookDragging = true;
    this.lastLookX = e.clientX;
    this.lastLookY = e.clientY;
  };

  private handleLookPointerMove = (e: PointerEvent): void => {
    if (!this.isLookDragging) return;
    const dx = e.clientX - this.lastLookX;
    const dy = e.clientY - this.lastLookY;
    this.lastLookX = e.clientX;
    this.lastLookY = e.clientY;
    this.lookYawOffset = clamp(this.lookYawOffset - dx * 0.0065, -2.9, 2.9);
    this.lookPitchOffset = clamp(this.lookPitchOffset - dy * 0.005, -0.75, 0.9);
  };

  private handleLookPointerUp = (): void => {
    this.isLookDragging = false;
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public setInput<K extends keyof AlpineInputState>(key: K, val: AlpineInputState[K]): void {
    this.input[key] = val;
  }

  public setDifficultyMode(mode: AlpineDifficultyMode): void {
    this.difficultyMode = mode;
    if (this.guideRibbonGroup) {
      this.guideRibbonGroup.visible = mode === 'easy';
    }
    this.triggerCallout(
      mode === 'easy'
        ? 'EASY MODE: GUIDE LANE & QUEST RADAR ON'
        : 'NORMAL MODE: FULL MANUAL SPEED!',
      1.8
    );
  }

  public cycleCameraMode(): AlpineCamMode {
    const order: AlpineCamMode[] = ['chase', 'visor', 'cinematic'];
    const idx = order.indexOf(this.camMode);
    this.camMode = order[(idx + 1) % order.length];
    this.triggerCallout(
      this.camMode === 'visor'
        ? 'VISOR FPV CAM'
        : this.camMode === 'cinematic'
          ? 'CINEMATIC LOW CAM'
          : 'PROXIMITY CHASE CAM',
      1.6
    );
    return this.camMode;
  }

  public sideJump(dir: -1 | 1): void {
    if (this.motionState === 'finished') return;
    this.audio.ensureStarted();
    if (this.jumpCooldown > 0) return;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    // Screen-left relative to heading (since camera looks along +Z, left = +X)
    const leftX = Math.cos(this.yaw);
    const leftZ = -Math.sin(this.yaw);
    const steerSign = -dir; // dir=-1 (left) -> +1; dir=1 (right) -> -1
    const hopSpeed = 12.2;
    const baseFwdSpd = Math.max(this.speedMs, 18);

    this.vel.set(
      fwdX * baseFwdSpd + leftX * steerSign * hopSpeed,
      this.motionState === 'wingsuit' ? Math.max(this.vel.y, -2.5) : 9.8,
      fwdZ * baseFwdSpd + leftZ * steerSign * hopSpeed
    );
    this.pos.y += 0.38;
    this.roll = steerSign * 0.65;
    if (this.motionState === 'skiing') {
      this.motionState = 'airborne';
    }
    this.jumpCooldown = 0.38;
    this.spawnSnowBurst(this.pos, 18, 6.2);
    this.triggerCallout(dir < 0 ? 'SIDE HOP LEFT!' : 'SIDE HOP RIGHT!', 0.85);
  }

  public toggleWingsuitOrJump(): void {
    if (this.motionState === 'finished') return;
    this.audio.ensureStarted();

    if (this.motionState === 'skiing') {
      if (this.jumpCooldown <= 0) {
        const steerInput = clamp(
          (this.input.right ? -1 : 0) + (this.input.left ? 1 : 0) + -this.input.steerAnalog,
          -1,
          1
        );
        const fwdX = Math.sin(this.yaw);
        const fwdZ = Math.cos(this.yaw);
        // Perpendicular left/right relative to ski heading
        const leftX = Math.cos(this.yaw);
        const leftZ = -Math.sin(this.yaw);
        const latHop = steerInput * 11.8;
        const baseSpd = Math.max(this.speedMs, 20);
        this.vel.set(
          fwdX * baseSpd + leftX * latHop,
          11.2,
          fwdZ * baseSpd + leftZ * latHop
        );
        this.pos.y += 0.42;
        this.motionState = 'airborne';
        this.jumpCooldown = 0.4;
        this.spawnSnowBurst(this.pos, 20, 6.0);
        this.triggerCallout(
          Math.abs(steerInput) > 0.25
            ? steerInput > 0
              ? 'SIDE JUMP LEFT! SPACE: WINGSUIT'
              : 'SIDE JUMP RIGHT! SPACE: WINGSUIT'
            : 'AIRBORNE! PRESS SPACE/F FOR WINGSUIT',
          1.25
        );
      }
      return;
    }

    if (this.motionState === 'airborne') {
      this.motionState = 'wingsuit';
      this.audio.playWingsuitOpen();
      this.speedMs = Math.max(this.speedMs, 36);
      this.vel.y = Math.max(this.vel.y, -4.5);
      this.triggerCallout('WINGSUIT DEPLOYED — SKIM CLOSE TO WALLS!', 2.0);
      return;
    }

    if (this.motionState === 'wingsuit') {
      this.motionState = 'airborne';
      this.triggerCallout('WINGSUIT FOLDED — PREPARE SKI LANDING', 1.4);
    }
  }

  public resetRun(mode: AlpineStartMode = this.startMode): void {
    this.motionState = mode === 'wingsuit' ? 'wingsuit' : 'skiing';
    const startZ = 16;
    const sx = this.centerX(startZ);
    const groundY = this.terrainHeightAt(sx, startZ);

    if (mode === 'wingsuit') {
      // Launch right off an elevated summit cliff cornice above the couloir!
      this.pos.set(sx, groundY + 38, startZ);
      this.speedMs = 43;
      this.yaw = Math.atan2(this.centerX(startZ + 35) - sx, 35);
      this.vel.set(Math.sin(this.yaw) * this.speedMs, -3.5, Math.cos(this.yaw) * this.speedMs);
      this.wingsuitOpen = 1;
      this.pitch = -0.35;
      this.audio.playWingsuitOpen();
    } else {
      this.pos.set(sx, groundY, startZ);
      this.speedMs = 20;
      this.yaw = Math.atan2(this.centerX(startZ + 25) - sx, 25);
      this.vel.set(Math.sin(this.yaw) * this.speedMs, -2.0, Math.cos(this.yaw) * this.speedMs);
      this.wingsuitOpen = 0;
      this.pitch = 0;
    }

    this.roll = 0;
    this.tuckAmount = 0;
    this.stopped = false;
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.elapsedSec = 0;
    this.score = 0;
    this.proximityScore = 0;
    this.comboMult = 1;
    this.gatesHit = 0;
    this.ringsHit = 0;
    this.wingsuitSec = 0;
    this.crevasseHits = 0;
    this.penguinHits = 0;
    this.eggsFound = 0;
    this.crevasseRescueTimer = 0;
    this.factCard = null;
    this.factTimer = 0;
    this.midpointTriggered = false;
    this.camInitialized = false;

    for (const g of this.gates) {
      g.hit = false;
      g.bannerMat.emissiveIntensity = 0.25;
    }
    for (const r of this.rings) {
      r.hit = false;
      r.mat.color.set('#38bdf8');
      r.mat.emissive.set('#0ea5e9');
      r.mat.emissiveIntensity = 1.1;
      r.mesh.visible = true;
    }
    for (const c of this.crevasses) {
      c.triggered = false;
    }
    for (const rp of this.roguePenguins) {
      const py = this.terrainHeightAt(rp.x, rp.z);
      rp.root.position.set(rp.x, py, rp.z);
      rp.baseY = py;
      rp.charging = false;
      rp.hitPlayer = false;
      rp.dodged = false;
    }
    for (const fp of this.flyingPenguins) {
      fp.x = fp.startX;
      fp.z = fp.startZ;
      fp.y = this.terrainHeightAt(fp.startX, fp.startZ) + 6.5;
      fp.active = false;
      fp.hitPlayer = false;
      fp.root.visible = true;
      fp.root.position.set(fp.x, fp.y, fp.z);
    }
    for (const tr of this.surpriseTraps) {
      tr.triggered = false;
    }
    this.spinChaosTimer = 0;
    this.penguinStrikeSpinTimer = 0;
    this.vortexFallTimer = 0;
    this.bermudaDispatched = false;
    this.anomalyTriggered = false;
    this.hazardWarning = null;
    if (this.vortexTunnelGroup) {
      this.vortexTunnelGroup.visible = false;
    }
    if (this.guideRibbonGroup) {
      this.guideRibbonGroup.visible = this.difficultyMode === 'easy';
    }
    for (const egg of this.easterEggs) {
      egg.collected = false;
      egg.beacon.visible = true;
    }
    for (const t of this.missionTasks) {
      t.completed = false;
      t.beacon.visible = true;
      t.beaconMat.color.setHex(
        t.kind === 'rescue' ? 0xf43f5e : t.kind === 'help' ? 0x38bdf8 : 0xfacc15
      );
      t.beaconMat.opacity = 0.36;
      t.heroObj.visible = true;
    }
    for (const w of this.wildlifeGroups) {
      w.announced = false;
    }

    this.skiMarkPositions.fill(-9999);
    (this.skiMarkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.resetTrailBuffers();

    this.storyDispatch = this.track.storyIntro;
    this.storyTimer = 8.5;
    this.calloutText =
      mode === 'wingsuit'
        ? 'SUMMIT CLIFF DROP — DODGE CREVASSES & SKIM WALLS!'
        : 'CARVE DOWNHILL · WATCH FOR CREVASSES & WILD PENGUINS!';
    this.calloutTimer = 3.4;
  }

  private resetTrailBuffers(): void {
    for (let i = 0; i < this.trailLen; i++) {
      this.leftTrailPts[i * 3] = this.pos.x;
      this.leftTrailPts[i * 3 + 1] = this.pos.y;
      this.leftTrailPts[i * 3 + 2] = this.pos.z;
      this.rightTrailPts[i * 3] = this.pos.x;
      this.rightTrailPts[i * 3 + 1] = this.pos.y;
      this.rightTrailPts[i * 3 + 2] = this.pos.z;
    }
    (this.leftTrailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.rightTrailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private triggerCallout(msg: string, dur = 1.8): void {
    this.calloutText = msg;
    this.calloutTimer = dur;
  }

  public getResumeCheckpoint(): AlpineResumeCheckpoint {
    return {
      trackId: this.track.id,
      elapsedSec: this.elapsedSec,
      score: this.score,
      proximityScore: this.proximityScore,
      gatesHit: this.gatesHit,
      ringsHit: this.ringsHit,
      wingsuitSec: this.wingsuitSec,
      crevasseHits: this.crevasseHits,
      penguinHits: this.penguinHits,
      eggsFound: this.eggsFound,
      difficultyMode: this.difficultyMode,
    };
  }

  public applyResumeCheckpoint(cp: AlpineResumeCheckpoint): void {
    this.difficultyMode = cp.difficultyMode;
    this.elapsedSec = cp.elapsedSec;
    this.score = cp.score;
    this.proximityScore = cp.proximityScore;
    this.gatesHit = cp.gatesHit;
    this.ringsHit = cp.ringsHit;
    this.wingsuitSec = cp.wingsuitSec;
    this.crevasseHits = cp.crevasseHits;
    this.penguinHits = cp.penguinHits;
    this.eggsFound = cp.eggsFound;
    this.vortexFallTimer = 0;
    this.bermudaDispatched = true;
    this.stopped = false;

    const resumeZ = this.track.lengthM * 0.922;
    const rx = this.centerX(resumeZ);
    const groundY = this.terrainHeightAt(rx, resumeZ);
    this.pos.set(rx, groundY + 11.5, resumeZ);
    this.speedMs = 24;
    this.yaw = Math.atan2(this.centerX(resumeZ + 25) - rx, 25);
    this.vel.set(Math.sin(this.yaw) * this.speedMs, 11.5, Math.cos(this.yaw) * this.speedMs);
    this.motionState = 'airborne';
    this.wingsuitOpen = 0;
    this.camInitialized = false;

    for (const g of this.gates) {
      if (g.z <= resumeZ) g.hit = true;
    }
    for (const r of this.rings) {
      if (r.z <= resumeZ) r.hit = true;
    }
    for (const egg of this.easterEggs) {
      if (egg.z <= resumeZ) {
        egg.collected = true;
        egg.beacon.visible = false;
      }
    }
    for (const t of this.missionTasks) {
      if (t.z <= resumeZ) {
        t.completed = true;
        t.beacon.visible = false;
      }
    }

    this.spawnSnowBurst(this.pos, 32, 8.5);
    this.triggerCallout('BURST BACK OUT OF THE VORTEX! FINISH THE RACE!', 3.2);
  }

  // ==================== DETERMINISTIC ALPINE CANYON GEOMETRY ====================

  public centerX(z: number): number {
    const L = this.track.lengthM;
    const t = clamp(z / L, 0, 1);
    const fadeEnds = Math.sin(t * Math.PI); // 0 at summit start & station apron
    const c = this.track.curviness;
    return (
      Math.sin(t * Math.PI * 3.1 + this.phaseOffset) * 72 * c * fadeEnds +
      Math.sin(t * Math.PI * 6.4 + this.phaseOffset * 1.7) * 28 * c * fadeEnds
    );
  }

  private spineY(z: number): number {
    const L = this.track.lengthM;
    const drop = this.track.verticalDropM;
    if (z <= 0) return drop + (-z) * 0.22;
    if (z >= L) return 0;

    const u = z / L;
    // Smooth downhill curve tapering naturally onto the flat finish station runway
    const finishEase = 1 - smoothstep(0.91, 1.0, u);
    const slopeNorm = Math.pow(1 - u, 1.04) * finishEase;

    // Cliff Drop 1 (~28% downhill): sheer 92 m glacial cornice plunge!
    const drop1 = (1 - smoothstep(0.27, 0.34, u)) * 92;
    // Cliff Drop 2 (~64% downhill, if 2 cliff drops): sheer 84 m canyon headwall!
    const drop2 =
      this.track.cliffDropCount === 2 ? (1 - smoothstep(0.62, 0.69, u)) * 84 : 0;

    const dropSum = 92 + (this.track.cliffDropCount === 2 ? 84 : 0);
    const baseSlopeDrop = Math.max(240, drop - dropSum);

    // Kicker lip bump right before each cliff drop so player launches off clean air!
    const kicker1 = Math.exp(-Math.pow((u - 0.265) / 0.011, 2)) * 4.5;
    const kicker2 =
      this.track.cliffDropCount === 2 ? Math.exp(-Math.pow((u - 0.615) / 0.011, 2)) * 4.2 : 0;

    return baseSlopeDrop * slopeNorm + drop1 + drop2 + kicker1 + kicker2;
  }

  private initCrevasseSpecs(): void {
    const L = this.track.lengthM;
    const uCrevasses = [0.20, 0.41, 0.56, 0.77];
    const halfChute = this.track.canyonWidthM * 0.5;
    uCrevasses.forEach((baseU, idx) => {
      const uJitter = ((((this.track.chapter * 17 + idx * 13) % 7) - 3) * 0.011);
      const u = clamp(baseU + uJitter, 0.14, 0.83);
      const z = u * L;
      const slot = (idx + this.track.chapter) % 3;
      const sidePattern = slot === 0 ? -0.32 : slot === 1 ? 0.34 : 0.06 * (this.track.chapter % 2 === 0 ? 1 : -1);
      const offsetX = sidePattern * halfChute;
      this.crevasses.push({
        z,
        offsetX,
        halfWidthX: 6.2,
        halfLenZ: 4.8,
        triggered: false,
      });
    });
  }

  private crevasseMaskAt(x: number, z: number): number {
    let maxMask = 0;
    for (let i = 0; i < this.crevasses.length; i++) {
      const c = this.crevasses[i];
      const dz = Math.abs(z - c.z);
      if (dz > c.halfLenZ * 1.45) continue;
      const cx = this.centerX(c.z) + c.offsetX;
      const dx = Math.abs(x - cx);
      if (dx > c.halfWidthX * 1.35) continue;
      const mx = 1 - smoothstep(c.halfWidthX * 0.65, c.halfWidthX * 1.25, dx);
      const mz = 1 - smoothstep(c.halfLenZ * 0.52, c.halfLenZ * 1.35, dz);
      const mask = mx * mz;
      if (mask > maxMask) maxMask = mask;
    }
    return maxMask;
  }

  public terrainHeightAt(x: number, z: number): number {
    const cx = this.centerX(z);
    const sy = this.spineY(z);
    const dx = x - cx;
    const isLeft = dx < 0;
    const ad = Math.abs(dx);
    const halfChute = this.track.canyonWidthM * 0.5;
    const apronFlat = 1 - smoothstep(this.track.lengthM - 130, this.track.lengthM - 25, z);
    const crevDepth = this.crevasseMaskAt(x, z) * 26.0;

    // Smoothly graded chute bed with mild banked edges (plus deep crevasse chasms!)
    if (ad <= halfChute) {
      const bank = Math.pow(ad / halfChute, 2.2) * (2.6 * apronFlat + 0.3);
      const sastrugi =
        Math.sin(z * 0.14 + x * 0.22 + fbm2(x * 0.04, z * 0.04) * 3) * 0.22 * apronFlat;
      return sy + bank + sastrugi - crevDepth;
    }

    // Explorative wide snow terrace bench (asymmetric left/right undulation)
    const bermEnd = halfChute + 16;
    if (ad <= bermEnd) {
      const t = (ad - halfChute) / 16;
      const sideBias = isLeft ? 1.05 : 0.94;
      const bermRise = (2.6 * apronFlat + 0.3) + smoothstep(0, 1, t) * (12.2 * apronFlat + 1.6) * sideBias;
      return sy + bermRise + (fbm2(x * 0.05 + (isLeft ? 1.4 : -2.1), z * 0.05) - 0.5) * 1.4;
    }

    // Uneven Asymmetric Towering Mountain Canyon Walls rising uniquely per side & chapter
    const wallDist = ad - bermEnd;
    const wallAmp = isLeft ? this.asymLeftAmp : this.asymRightAmp;
    const wallRamp = Math.pow(smoothstep(0, isLeft ? 115 : 138, wallDist), isLeft ? 0.8 : 0.92);
    const ridge = ridged2(
      x * (isLeft ? 0.012 : 0.016) + (isLeft ? this.phaseOffset : -this.chapterSeed),
      z * (isLeft ? 0.010 : 0.014) + (isLeft ? 0 : this.phaseOffset * 1.4)
    );
    const detail = fbm2(
      x * 0.038 + (isLeft ? this.chapterSeed : -this.chapterSeed),
      z * 0.034 + (isLeft ? 3.1 : -4.7)
    );

    const u = clamp(z / this.track.lengthM, 0, 1);
    const pinchFreq = isLeft ? 4.3 + (this.track.chapter % 3) * 0.7 : 5.8 + (this.track.chapter % 2) * 0.9;
    const pinch =
      0.82 +
      0.44 * Math.pow(Math.sin(u * Math.PI * pinchFreq + (isLeft ? this.phaseOffset : this.chapterSeed * 1.3)), 2) * apronFlat;

    const wallHeight =
      (12.2 * apronFlat + 1.6) +
      (wallDist * (isLeft ? 0.88 : 1.02) + wallRamp * (105 + ridge * 195 + detail * 48)) *
        wallAmp *
        pinch *
        (0.28 + 0.72 * apronFlat);

    return sy + wallHeight;
  }

  private estimateTerrainNormal(x: number, z: number): THREE.Vector3 {
    const e = 1.6;
    const hL = this.terrainHeightAt(x - e, z);
    const hR = this.terrainHeightAt(x + e, z);
    const hD = this.terrainHeightAt(x, z - e);
    const hU = this.terrainHeightAt(x, z + e);
    return new THREE.Vector3(hL - hR, 2 * e, hD - hU).normalize();
  }

  // ==================== 3D WORLD CONSTRUCTION ====================

  public setLiveWeather(weather?: StationWeather | null): void {
    const pal = this.basePalette;
    const isNight = this.track.biome === 'polar-aurora';

    if (!weather) {
      this.currentWindMs = 7.5;
      this.currentWindDirRad = 2.1;
      this.currentOvercast = 0.2;
      this.stormIntensity = 0;
    } else {
      this.currentWindMs = Math.max(0.5, Math.min(35, weather.windSpeedMs));
      this.currentWindDirRad = (weather.windDirectionDeg * Math.PI) / 180;
      this.currentOvercast = Math.max(0, Math.min(1, weather.cloudCoverPct / 100));
      this.stormIntensity = Math.max(
        0,
        Math.min(1, (this.currentWindMs - 9) / 17)
      );
    }

    const hazeBlend = Math.min(0.75, this.stormIntensity * 0.55 + this.currentOvercast * 0.28);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = this.baseFogDensity * (1 + hazeBlend * 1.45);
      const stormFog = new THREE.Color(isNight ? '#1b2b3d' : '#c7d5e4');
      this.scene.fog.color.copy(pal.fogColor).lerp(stormFog, hazeBlend * 0.65);
    }

    this.sunLight.intensity = pal.sunIntensity * (1 - this.currentOvercast * 0.34 - this.stormIntensity * 0.14);
    this.hemiLight.intensity = 1.05 + this.currentOvercast * 0.12 - this.stormIntensity * 0.08;

    if (this.skyMat.uniforms.uOvercast) {
      this.skyMat.uniforms.uOvercast.value = isNight ? this.currentOvercast * 0.35 : hazeBlend;
    }
    this.spindriftMat.opacity = Math.max(
      0.16,
      Math.min(0.84, 0.16 + (this.currentWindMs / 24) * 0.5 + this.currentOvercast * 0.16)
    );
    this.spindriftMat.size = 0.34 + Math.min(0.38, this.currentWindMs * 0.015);
  }

  private buildSkyDome(pal: BiomePalette): void {
    const skyGeo = new THREE.SphereGeometry(2600, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: pal.skyTop.clone() },
        uHorizon: { value: pal.skyHorizon.clone() },
        uAurora: { value: pal.auroraIntensity },
        uOvercast: { value: 0.18 },
        uTime: this.auroraUniforms.uTime,
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform float uAurora;
        uniform float uOvercast;
        uniform float uTime;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.95 + 0.1, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.65));
          vec3 stormTint = mix(vec3(0.68, 0.75, 0.84), vec3(0.14, 0.21, 0.29), clamp(uAurora, 0.0, 1.0));
          col = mix(col, stormTint, clamp(uOvercast * 0.68, 0.0, 0.72));
          if (uAurora > 0.01) {
            float wave = sin(vDir.x * 9.0 + uTime * 0.45 + sin(vDir.z * 6.0) * 1.4);
            float curtain = smoothstep(0.12, 0.55, vDir.y) * (1.0 - smoothstep(0.55, 0.88, vDir.y));
            float ribbon = smoothstep(0.25, 0.95, wave * 0.5 + 0.5);
            vec3 aurCol = mix(vec3(0.08, 0.92, 0.55), vec3(0.35, 0.45, 0.98), smoothstep(0.3, 0.65, vDir.y));
            col += aurCol * curtain * ribbon * 0.62 * uAurora * (1.0 - uOvercast * 0.55);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(skyMesh);
    this.disposables.push(skyGeo, this.skyMat);
  }

  private buildMountainCanyonTerrain(pal: BiomePalette): void {
    const zMin = -70;
    const zMax = this.track.lengthM + 260;
    const segZ = 340;
    const segX = 110;
    const widthX = 520;

    const geo = new THREE.BufferGeometry();
    const vertCount = (segX + 1) * (segZ + 1);
    const positions = new Float32Array(vertCount * 3);
    const crevAttr = new Float32Array(vertCount);
    const uvs = new Float32Array(vertCount * 2);
    const indices = new Uint32Array(segX * segZ * 6);

    for (let iz = 0; iz <= segZ; iz++) {
      const tz = iz / segZ;
      const z = zMin + tz * (zMax - zMin);
      const cx = this.centerX(z);
      for (let ix = 0; ix <= segX; ix++) {
        // Non-uniform X sampling: pack crisp resolution right across the canyon chute & cliffs!
        const tx = (ix / segX) * 2 - 1;
        const shapedX = Math.sign(tx) * Math.pow(Math.abs(tx), 1.45) * (widthX * 0.5);
        const x = cx + shapedX;
        const y = this.terrainHeightAt(x, z);

        const idx = iz * (segX + 1) + ix;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;
        crevAttr[idx] = this.crevasseMaskAt(x, z);

        uvs[idx * 2] = tx * 0.5 + 0.5;
        uvs[idx * 2 + 1] = tz;
      }
    }

    let p = 0;
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        indices[p++] = a;
        indices[p++] = c;
        indices[p++] = b;
        indices[p++] = b;
        indices[p++] = c;
        indices[p++] = d;
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aCrevasse', new THREE.BufferAttribute(crevAttr, 1));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
    });

    const finishZ = this.track.lengthM;
    const finishCX = this.centerX(finishZ);
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowTint = { value: pal.snowTint };
      shader.uniforms.uIceTint = { value: pal.iceTint };
      shader.uniforms.uRockPrimary = { value: pal.rockPrimary };
      shader.uniforms.uRockSecondary = { value: pal.rockSecondary };
      shader.uniforms.uFinishZ = { value: finishZ };
      shader.uniforms.uFinishCX = { value: finishCX };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aCrevasse;
           varying vec3 vWorldPos;
           varying vec3 vWorldNorm;
           varying float vCrevasse;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vWorldNorm = normalize(mat3(modelMatrix) * normal);
           vCrevasse = aCrevasse;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uSnowTint;
           uniform vec3 uIceTint;
           uniform vec3 uRockPrimary;
           uniform vec3 uRockSecondary;
           uniform float uFinishZ;
           uniform float uFinishCX;
           varying vec3 vWorldPos;
           varying vec3 vWorldNorm;
           varying float vCrevasse;

           float alpineHash(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
           }
           float alpineNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(alpineHash(i), alpineHash(i + vec2(1.0, 0.0)), f.x),
               mix(alpineHash(i + vec2(0.0, 1.0)), alpineHash(i + vec2(1.0, 1.0)), f.x),
               f.y
             );
           }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float slopeUp = clamp(vWorldNorm.y, 0.0, 1.0);
           float rockNoise = alpineNoise(vWorldPos.xz * 0.045) * 0.65 + alpineNoise(vWorldPos.xy * 0.12) * 0.35;
           float rockMask = (1.0 - smoothstep(0.62, 0.80, slopeUp - rockNoise * 0.08)) * (1.0 - smoothstep(0.05, 0.25, vCrevasse));
           float iceNoise = alpineNoise(vWorldPos.xz * 0.08 + vec2(12.4, 3.1));
           float sastrugi = sin(vWorldPos.z * 0.45 + vWorldPos.x * 0.25 + iceNoise * 3.0) * 0.5 + 0.5;
           float chuteIce = smoothstep(0.55, 0.85, iceNoise) * smoothstep(0.75, 0.92, slopeUp) * 0.42;

           vec3 snowCol = mix(uSnowTint * 0.89, uSnowTint, sastrugi * 0.6 + 0.4);
           snowCol = mix(snowCol, uIceTint, chuteIce);
           vec3 rockCol = mix(uRockPrimary, uRockSecondary, smoothstep(0.32, 0.72, rockNoise));

           // Deep icy blue-black abyss shading inside glacial crevasses
           float crevRim = smoothstep(0.04, 0.35, vCrevasse);
           float crevAbyss = smoothstep(0.32, 0.85, vCrevasse);
           snowCol = mix(snowCol, vec3(0.06, 0.42, 0.78), crevRim);
           snowCol = mix(snowCol, vec3(0.01, 0.05, 0.16), crevAbyss);

           // Blue-ice groomed landing runway leading into the Finish Station
           float runwayBand = smoothstep(uFinishZ - 140.0, uFinishZ - 75.0, vWorldPos.z) *
                              (1.0 - smoothstep(uFinishZ + 55.0, uFinishZ + 95.0, vWorldPos.z));
           float runwayWidth = 1.0 - smoothstep(11.0, 14.5, abs(vWorldPos.x - uFinishCX));
           float dashLine = step(0.45, fract(vWorldPos.z * 0.14)) * (1.0 - smoothstep(0.45, 0.8, abs(vWorldPos.x - uFinishCX)));
           snowCol = mix(snowCol, mix(uIceTint * 1.15, vec3(0.95), dashLine * 0.7), runwayBand * runwayWidth * 0.72);

           // Crisp frost glint speckles
           float glint = smoothstep(0.92, 0.995, alpineHash(floor(vWorldPos.xz * 2.5))) * (1.0 - rockMask) * (1.0 - crevRim) * 0.22;
           diffuseColor.rgb = mix(snowCol, rockCol, rockMask) + vec3(glint);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           vec3 iceV = normalize(cameraPosition - vWorldPos);
           vec3 iceN = normalize(vWorldNorm);
           float fresnelIce = pow(1.0 - clamp(dot(iceN, iceV), 0.0, 1.0), 2.8);
           float crevRimGlow = smoothstep(0.05, 0.34, vCrevasse) * (1.0 - smoothstep(0.38, 0.78, vCrevasse));
           float chuteEdge = smoothstep(0.50, 0.85, alpineNoise(vWorldPos.xz * 0.08 + vec2(12.4, 3.1))) * smoothstep(0.15, 0.55, 1.0 - clamp(iceN.y, 0.0, 1.0));
           totalEmissiveRadiance += vec3(0.09, 0.62, 0.94) * (crevRimGlow * 0.42 + chuteEdge * fresnelIce * 0.26);`
        );
    };

    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);
    this.disposables.push(geo, terrainMat);
  }

  private buildCrevasseVisuals(): void {
    const icicleMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      transmission: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0xdc2626,
      emissiveIntensity: 0.4,
      side: THREE.DoubleSide,
    });
    const abyssGlowMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    });

    const spikeGeo = new THREE.ConeGeometry(0.55, 2.8, 6);
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.8, 6);
    const flagGeo = new THREE.PlaneGeometry(0.8, 0.55);
    const glowPlaneGeo = new THREE.PlaneGeometry(11.0, 7.6);
    glowPlaneGeo.rotateX(-Math.PI * 0.5);

    this.disposables.push(
      icicleMat,
      bambooMat,
      flagMat,
      abyssGlowMat,
      spikeGeo,
      poleGeo,
      flagGeo,
      glowPlaneGeo
    );

    for (const c of this.crevasses) {
      const cx = this.centerX(c.z) + c.offsetX;
      const rimY = this.spineY(c.z);

      // Glowing deep-ice sheet inside the chasm
      const abyss = new THREE.Mesh(glowPlaneGeo, abyssGlowMat);
      abyss.position.set(cx, rimY - 12, c.z);
      this.scene.add(abyss);

      // Jagged icicle spikes lining front & back rims of the hole
      for (let i = -2; i <= 2; i++) {
        const ix = cx + i * 2.1;
        const sFront = new THREE.Mesh(spikeGeo, icicleMat);
        sFront.position.set(ix, rimY - 1.1, c.z - c.halfLenZ * 0.85);
        sFront.rotation.x = Math.PI * 0.68;
        this.scene.add(sFront);

        const sBack = new THREE.Mesh(spikeGeo, icicleMat);
        sBack.position.set(ix, rimY - 1.1, c.z + c.halfLenZ * 0.85);
        sBack.rotation.x = -Math.PI * 0.68;
        this.scene.add(sBack);
      }

      // Crossed Expedition Red/Black Bamboo Crevasse Warning Wands 20 m upslope!
      const wz = c.z - 20;
      for (const side of [-1, 1]) {
        const wx = this.centerX(wz) + c.offsetX + side * (c.halfWidthX * 0.82);
        const wy = this.terrainHeightAt(wx, wz);

        const pole = new THREE.Mesh(poleGeo, bambooMat);
        pole.position.set(wx, wy + 1.8, wz);
        pole.rotation.z = side * 0.25;
        this.scene.add(pole);

        const flag = new THREE.Mesh(flagGeo, flagMat);
        flag.position.set(wx - side * 0.35, wy + 3.2, wz);
        this.scene.add(flag);
      }
    }
  }

  private buildLaunchRampIfWingsuit(): void {
    if (this.startMode !== 'wingsuit') return;
    const z = 16;
    const x = this.centerX(z);
    const groundY = this.terrainHeightAt(x, z);

    const group = new THREE.Group();
    group.position.set(x, groundY, z);

    const steel = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
    const deck = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
    const pylonGeo = new THREE.CylinderGeometry(0.45, 0.65, 39, 8);
    for (const sx of [-3.2, 3.2]) {
      const p = new THREE.Mesh(pylonGeo, steel);
      p.position.set(sx, 18.5, -2);
      group.add(p);
    }
    const platform = new THREE.Mesh(new THREE.BoxGeometry(9, 0.8, 12), deck);
    platform.position.set(0, 36.8, -1);
    platform.rotation.x = 0.14;
    group.add(platform);

    this.scene.add(group);
    this.disposables.push(steel, deck, pylonGeo);
  }

  private buildFinishStationComplex(): void {
    const fz = this.track.lengthM;
    const fx = this.centerX(fz);
    const fy = this.terrainHeightAt(fx, fz);
    const theme = stationThemeHex(this.track.country);

    const root = new THREE.Group();
    root.position.set(fx, fy, fz);

    const wallMat = new THREE.MeshStandardMaterial({ color: theme.wall, roughness: 0.42, metalness: 0.2 });
    const accentMat = new THREE.MeshStandardMaterial({ color: theme.accent, roughness: 0.35, metalness: 0.25 });
    const roofMat = new THREE.MeshStandardMaterial({ color: theme.roof, roughness: 0.5, metalness: 0.35 });
    const glassGlow = new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.6,
      roughness: 0.1,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.35 });
    const radomeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
    const finishGlow = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.8,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.9,
    });

    // 1. Checkered Polar Finish Arch spanning runway at z = 0 relative to fz
    for (const sx of [-11.5, 11.5]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 10.5, 1.4), accentMat);
      pillar.position.set(sx, 5.2, 0);
      pillar.castShadow = true;
      root.add(pillar);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), finishGlow);
      beacon.position.set(sx, 10.8, 0);
      root.add(beacon);
    }
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(24.5, 1.7, 1.5), wallMat);
    crossBeam.position.set(0, 10.0, 0);
    root.add(crossBeam);

    const finishStrip = new THREE.Mesh(new THREE.BoxGeometry(22, 0.55, 1.65), bannerMat);
    finishStrip.position.set(0, 10.0, 0);
    root.add(finishStrip);

    // 2. Elevated Research Station Main Hall (offset to starboard +28 m X, +26 m Z)
    const hall = new THREE.Group();
    hall.position.set(28, 0, 26);
    hall.rotation.y = -0.35;

    const stiltGeo = new THREE.CylinderGeometry(0.35, 0.42, 4.0, 8);
    for (const sx of [-9, -3, 3, 9]) {
      for (const sz of [-5, 5]) {
        const stilt = new THREE.Mesh(stiltGeo, steelMat);
        stilt.position.set(sx, 2.0, sz);
        hall.add(stilt);
      }
    }
    const mainBox = new THREE.Mesh(new THREE.BoxGeometry(22, 5.6, 13), wallMat);
    mainBox.position.set(0, 6.2, 0);
    mainBox.castShadow = true;
    hall.add(mainBox);

    const roofBox = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.8, 13.6), roofMat);
    roofBox.position.set(0, 9.4, 0);
    hall.add(roofBox);

    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(22.3, 0.7, 13.2), accentMat);
    trimBand.position.set(0, 4.2, 0);
    hall.add(trimBand);

    for (const wx of [-7, -3.5, 0, 3.5, 7]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 0.2), glassGlow);
      win.position.set(wx, 6.6, -6.55);
      hall.add(win);
    }

    // Radome atop hall
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 2.6, 12), steelMat);
    ped.position.set(-5.5, 11.0, 0);
    hall.add(ped);
    const radome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), radomeMat);
    radome.position.set(-5.5, 13.5, 0);
    hall.add(radome);
    this.stationRadome = radome;

    // Wind Turbine beside hall
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 16, 10), radomeMat);
    mast.position.set(16, 8, -4);
    hall.add(mast);
    const rotor = new THREE.Group();
    rotor.position.set(16, 15.8, -4.6);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.8, 0.14), radomeMat);
      b.rotation.z = (i * Math.PI * 2) / 3;
      b.position.set(
        Math.sin((i * Math.PI * 2) / 3) * 2.7,
        Math.cos((i * Math.PI * 2) / 3) * 2.7,
        0
      );
      rotor.add(b);
    }
    hall.add(rotor);
    this.stationTurbine = rotor;

    // Fluttering Expedition Flag Pole
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 12, 8), steelMat);
    pole.position.set(-14, 6, -7);
    hall.add(pole);
    const flagMat = new THREE.MeshStandardMaterial({ color: theme.wall, side: THREE.DoubleSide, roughness: 0.5 });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.4, 8, 2), flagMat);
    flag.position.set(-11.8, 10.7, -7);
    hall.add(flag);
    this.stationFlag = flag;

    root.add(hall);

    // 3. Parked 1:1 Twin Otter ski plane waiting on the port apron for next chapter ferry!
    const otter = buildTwinOtterModel();
    otter.root.scale.setScalar(14.5);
    otter.root.position.set(-22, 0.2, 34);
    otter.root.rotation.y = 2.4;
    root.add(otter.root);
    this.twinOtter = otter;

    this.scene.add(root);
    this.disposables.push(
      wallMat,
      accentMat,
      roofMat,
      glassGlow,
      steelMat,
      radomeMat,
      finishGlow,
      bannerMat,
      flagMat
    );
  }

  private buildSlalomGates(): void {
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.14, 5.2, 8);
    const bannerGeo = new THREE.PlaneGeometry(1.1, 2.1);
    const poleMatRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });
    const poleMatBlue = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35 });
    this.disposables.push(poleGeo, bannerGeo, poleMatRed, poleMatBlue);

    const count = 16;
    const L = this.track.lengthM;
    for (let i = 0; i < count; i++) {
      const u = 0.06 + (i / (count - 1)) * 0.87;
      // Skip right over steep drop cliff faces
      if ((u > 0.27 && u < 0.345) || (this.track.cliffDropCount === 2 && u > 0.62 && u < 0.695)) {
        continue;
      }
      const z = u * L;
      const offset = Math.sin(i * 1.45 + this.phaseOffset) * (this.track.canyonWidthM * 0.22);
      const x = this.centerX(z) + offset;
      const y = this.terrainHeightAt(x, z);
      const width = 9.5;

      const isRed = i % 2 === 0;
      const poleMat = isRed ? poleMatRed : poleMatBlue;
      const bannerMat = new THREE.MeshStandardMaterial({
        color: isRed ? 0xf87171 : 0x38bdf8,
        emissive: isRed ? 0xdc2626 : 0x0284c7,
        emissiveIntensity: 0.25,
        side: THREE.DoubleSide,
      });
      this.disposables.push(bannerMat);

      const g = new THREE.Group();
      g.position.set(x, y, z);

      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(poleGeo, poleMat);
        p.position.set(side * width * 0.5, 2.5, 0);
        g.add(p);

        const b = new THREE.Mesh(bannerGeo, bannerMat);
        b.position.set(side * width * 0.5 - side * 0.55, 3.6, 0);
        g.add(b);
      }

      this.scene.add(g);
      this.gates.push({ z, x, width, hit: false, group: g, bannerMat });
    }
  }

  private buildWingsuitRings(): void {
    const torusGeo = new THREE.TorusGeometry(4.8, 0.34, 12, 32);
    this.disposables.push(torusGeo);

    const L = this.track.lengthM;
    // Place aerial rings soaring off the cliff drops & narrow canyon skims!
    const uPositions =
      this.track.cliffDropCount === 2
        ? [0.16, 0.295, 0.33, 0.48, 0.645, 0.68, 0.81, 0.91]
        : [0.15, 0.295, 0.335, 0.47, 0.60, 0.72, 0.83, 0.92];

    uPositions.forEach((u, idx) => {
      const z = u * L;
      const lateral = idx % 2 === 0 ? 4.5 : -4.5;
      const x = this.centerX(z) + lateral;
      const gy = this.terrainHeightAt(x, z);
      // Higher over cliff plunges, thrillingly low over straight canyon narrows!
      const isDrop = (u > 0.275 && u < 0.35) || (this.track.cliffDropCount === 2 && u > 0.625 && u < 0.70);
      const y = gy + (isDrop ? 26 : 11.5);

      const mat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.1,
        roughness: 0.2,
      });
      this.disposables.push(mat);

      const mesh = new THREE.Mesh(torusGeo, mat);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.rings.push({ x, y, z, radius: 6.5, hit: false, mesh, mat });
    });
  }

  private createSculptedPenguinMeshes(): {
    bodyGeo: THREE.LatheGeometry;
    bellyGeo: THREE.LatheGeometry;
    beakGeo: THREE.ConeGeometry;
    flipperGeo: THREE.BufferGeometry;
    crestGeo: THREE.BoxGeometry;
  } {
    // Organic Lathe teardrop penguin silhouette (body + tapered neck + head)
    const bodyPts: THREE.Vector2[] = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.18, 0.08),
      new THREE.Vector2(0.22, 0.28),
      new THREE.Vector2(0.19, 0.48),
      new THREE.Vector2(0.13, 0.61),
      new THREE.Vector2(0.145, 0.72),
      new THREE.Vector2(0.11, 0.82),
      new THREE.Vector2(0.01, 0.86),
    ];
    const bodyGeo = new THREE.LatheGeometry(bodyPts, 14);
    bodyGeo.computeVertexNormals();

    const bellyPts: THREE.Vector2[] = [
      new THREE.Vector2(0.01, 0.05),
      new THREE.Vector2(0.16, 0.12),
      new THREE.Vector2(0.19, 0.30),
      new THREE.Vector2(0.15, 0.50),
      new THREE.Vector2(0.08, 0.58),
    ];
    const bellyGeo = new THREE.LatheGeometry(bellyPts, 12);
    bellyGeo.computeVertexNormals();

    const beakGeo = new THREE.ConeGeometry(0.04, 0.16, 6);
    const crestGeo = new THREE.BoxGeometry(0.22, 0.06, 0.09);

    // Swept sculpted triangle-mesh wing flipper
    const flipperGeo = new THREE.BufferGeometry();
    flipperGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0, 0, 0.05,
          0, 0, -0.06,
          0.07, -0.32, -0.02,
          -0.02, -0.28, 0.04,
        ]),
        3
      )
    );
    flipperGeo.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 3]);
    flipperGeo.computeVertexNormals();

    this.disposables.push(bodyGeo, bellyGeo, beakGeo, flipperGeo, crestGeo);
    return { bodyGeo, bellyGeo, beakGeo, flipperGeo, crestGeo };
  }

  private buildSidelineWildlife(): void {
    // High-craft Lathe triangle-mesh sideline Emperor & Adélie penguins + circling Snow Petrels
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32 });
    const { bodyGeo, bellyGeo, beakGeo, flipperGeo, crestGeo } = this.createSculptedPenguinMeshes();
    this.disposables.push(blackMat, whiteMat, beakMat);

    const groupCount = 16;
    const L = this.track.lengthM;
    const speciesLabel =
      this.track.biome === 'coastal-shelf'
        ? 'Emperor Penguin Colony'
        : this.track.sectorLabel.includes('Peninsula')
          ? 'Adélie Penguin Rookery'
          : 'Emperor & Adélie Spectators';

    for (let g = 0; g < groupCount; g++) {
      const u = 0.08 + (g / (groupCount - 1)) * 0.86;
      const z = u * L;
      const side = g % 2 === 0 ? 1 : -1;
      const bermOffset = side * (this.track.canyonWidthM * 0.5 + 4.5 + (g % 3) * 1.4);
      const gx = this.centerX(z) + bermOffset;

      const huddle: WildlifeGroupEntry = {
        x: gx,
        z,
        label: speciesLabel,
        announced: false,
        penguins: [],
      };

      const countInGroup = 5;
      for (let p = 0; p < countInGroup; p++) {
        const px = gx + Math.sin(p * 2.1 + g) * 2.2;
        const pz = z + Math.cos(p * 1.7 + g) * 2.8;
        const py = this.terrainHeightAt(px, pz);

        const root = new THREE.Group();
        root.position.set(px, py, pz);
        root.rotation.y = side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        root.scale.setScalar(1.22);

        root.add(new THREE.Mesh(bodyGeo, blackMat));

        const belly = new THREE.Mesh(bellyGeo, whiteMat);
        belly.position.set(0, 0.02, 0.055);
        root.add(belly);

        const crest = new THREE.Mesh(crestGeo, beakMat);
        crest.position.set(0, 0.64, 0.04);
        root.add(crest);

        const beak = new THREE.Mesh(beakGeo, beakMat);
        beak.rotation.x = Math.PI * 0.5;
        beak.position.set(0, 0.72, 0.17);
        root.add(beak);

        const leftFlipper = new THREE.Mesh(flipperGeo, blackMat);
        leftFlipper.position.set(-0.20, 0.48, 0);
        root.add(leftFlipper);

        const rightFlipper = new THREE.Mesh(flipperGeo, blackMat);
        rightFlipper.position.set(0.20, 0.48, 0);
        rightFlipper.scale.x = -1;
        root.add(rightFlipper);

        this.scene.add(root);
        huddle.penguins.push({
          root,
          leftFlipper,
          rightFlipper,
          phase: p * 1.3 + g * 0.7,
          baseY: py,
        });
      }
      this.wildlifeGroups.push(huddle);
    }

    // Circling Snow Petrels soaring through canyon thermal updrafts
    const wingGeo = new THREE.BoxGeometry(1.15, 0.05, 0.34);
    const petrelBodyGeo = new THREE.ConeGeometry(0.16, 0.95, 6);
    petrelBodyGeo.rotateX(Math.PI * 0.5);
    this.disposables.push(wingGeo, petrelBodyGeo);

    for (let i = 0; i < 10; i++) {
      const z = ((i + 0.5) / 10) * L;
      const cx = this.centerX(z);
      const gy = this.terrainHeightAt(cx, z);
      const grp = new THREE.Group();
      const body = new THREE.Mesh(petrelBodyGeo, whiteMat);
      grp.add(body);

      const lw = new THREE.Group();
      const lwMesh = new THREE.Mesh(wingGeo, whiteMat);
      lwMesh.position.x = -0.58;
      lw.add(lwMesh);
      grp.add(lw);

      const rw = new THREE.Group();
      const rwMesh = new THREE.Mesh(wingGeo, whiteMat);
      rwMesh.position.x = 0.58;
      rw.add(rwMesh);
      grp.add(rw);

      this.scene.add(grp);
      this.petrels.push({
        group: grp,
        leftWing: lw,
        rightWing: rw,
        centerZ: z,
        centerX: cx,
        baseY: gy + 28 + (i % 3) * 12,
        radius: 18 + (i % 4) * 7,
        speed: 0.45 + (i % 3) * 0.14,
        phase: i * 1.2,
      });
    }
  }

  private buildRogueAttackingPenguins(): void {
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.4 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const angryMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    const ringWarnGeo = new THREE.RingGeometry(0.45, 0.72, 20);
    ringWarnGeo.rotateX(-Math.PI * 0.5);
    const ringWarnMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });

    const { bodyGeo, bellyGeo, beakGeo, flipperGeo, crestGeo } = this.createSculptedPenguinMeshes();
    this.disposables.push(blackMat, whiteMat, angryMat, ringWarnGeo, ringWarnMat);

    const uSpots = [0.14, 0.38, 0.52, 0.74, 0.86];
    const L = this.track.lengthM;
    const halfW = this.track.canyonWidthM * 0.5;

    uSpots.forEach((u, idx) => {
      const z = u * L;
      const side = idx % 2 === 0 ? -1 : 1;
      const x = this.centerX(z) + side * (halfW * 0.75);
      const y = this.terrainHeightAt(x, z);

      const root = new THREE.Group();
      root.position.set(x, y, z);
      root.scale.setScalar(1.45);

      root.add(new THREE.Mesh(bodyGeo, blackMat));
      const belly = new THREE.Mesh(bellyGeo, whiteMat);
      belly.position.set(0, 0.02, 0.055);
      root.add(belly);

      const crest = new THREE.Mesh(crestGeo, angryMat);
      crest.position.set(0, 0.64, 0.04);
      root.add(crest);

      const beak = new THREE.Mesh(beakGeo, angryMat);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, 0.72, 0.17);
      root.add(beak);

      const leftFlipper = new THREE.Mesh(flipperGeo, blackMat);
      leftFlipper.position.set(-0.20, 0.48, 0);
      root.add(leftFlipper);

      const rightFlipper = new THREE.Mesh(flipperGeo, blackMat);
      rightFlipper.position.set(0.20, 0.48, 0);
      rightFlipper.scale.x = -1;
      root.add(rightFlipper);

      const ring = new THREE.Mesh(ringWarnGeo, ringWarnMat);
      ring.position.y = 0.06;
      root.add(ring);

      this.scene.add(root);
      this.roguePenguins.push({
        root,
        leftFlipper,
        rightFlipper,
        x,
        z,
        vx: -side * 10.5,
        vz: 3.5,
        baseY: y,
        charging: false,
        hitPlayer: false,
        dodged: false,
        phase: idx * 1.4,
      });
    });
  }

  private buildAntarcticEasterEggs(): void {
    const L = this.track.lengthM;
    const halfW = this.track.canyonWidthM * 0.5;

    const specs = [
      {
        id: 'blood-falls',
        u: 0.18,
        side: 1,
        color: 0xdc2626,
        title: 'Easter Egg: Blood Falls Brine Cascade',
        fact: 'Found in the McMurdo Dry Valleys: iron-rich hypersaline water trapped for 2 million years oxidizes blood-red the instant it touches Antarctic air!',
      },
      {
        id: 'scott-theodolite',
        u: 0.44,
        side: -1,
        color: 0xfacc15,
        title: 'Easter Egg: 1912 Scott Expedition Transit Cache',
        fact: 'Captain Scott and Roald Amundsen navigated across featureless white plateaus using brass sextants, bamboo marker flags, and freezing chronometers.',
      },
      {
        id: 'antarctic-meteorite',
        u: 0.59,
        side: 1,
        color: 0xf97316,
        title: 'Easter Egg: Blue-Ice Space Meteorite',
        fact: 'Over 60% of all meteorites ever recovered on Earth were found in Antarctica—black space rocks concentrate naturally on wind-scoured blue icefields!',
      },
      {
        id: 'epica-ice-core',
        u: 0.80,
        side: -1,
        color: 0x38bdf8,
        title: 'Easter Egg: 800,000-Year Ancient Air Bubble Core',
        fact: 'Deep Antarctic ice cores trap microscopic ancient atmospheric bubbles, letting glaciologists breathe and sample Earth’s climate back 800,000+ years.',
      },
    ];

    const beamGeo = new THREE.CylinderGeometry(0.35, 1.35, 18, 12, 1, true);
    const crystalGeo = new THREE.OctahedronGeometry(1.35, 0);
    const pedGeo = new THREE.CylinderGeometry(1.1, 1.5, 0.7, 8);
    this.disposables.push(beamGeo, crystalGeo, pedGeo);

    specs.forEach((sp, idx) => {
      const uJitter = ((((this.track.chapter * 19 + idx * 11) % 9) - 4) * 0.012);
      const variedU = clamp(sp.u + uJitter, 0.12, 0.85);
      const sideFlip = (this.track.chapter + idx) % 2 === 0 ? 1 : -1;
      const z = variedU * L;
      // Vary side snow terrace per chapter so each of the 12 runs hides Easter eggs differently!
      const x = this.centerX(z) + sideFlip * (halfW + 4.8);
      const y = this.terrainHeightAt(x, z);

      const group = new THREE.Group();
      group.position.set(x, y, z);

      const pedMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.3 });
      const relicMat = new THREE.MeshStandardMaterial({
        color: sp.color,
        emissive: sp.color,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.45,
      });
      const beamMat = new THREE.MeshBasicMaterial({
        color: sp.color,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.disposables.push(pedMat, relicMat, beamMat);

      const ped = new THREE.Mesh(pedGeo, pedMat);
      ped.position.y = 0.35;
      group.add(ped);

      const relic = new THREE.Mesh(crystalGeo, relicMat);
      relic.position.y = 2.4;
      group.add(relic);

      const beacon = new THREE.Mesh(beamGeo, beamMat);
      beacon.position.y = 9.0;
      group.add(beacon);

      this.scene.add(group);
      this.easterEggs.push({
        id: sp.id,
        x,
        y,
        z,
        title: sp.title,
        fact: sp.fact,
        collected: false,
        group,
        beacon,
      });
    });
  }

  private buildExpeditionTasks(): void {
    const L = this.track.lengthM;
    const halfW = this.track.canyonWidthM * 0.42;

    const beaconGeo = new THREE.CylinderGeometry(0.45, 2.1, 28, 12, 1, true);
    const bodyGeo = new THREE.CylinderGeometry(0.42, 0.55, 1.5, 8);
    const headGeo = new THREE.SphereGeometry(0.32, 10, 8);
    const armGeo = new THREE.BoxGeometry(0.22, 0.9, 0.22);
    const crateGeo = new THREE.BoxGeometry(1.7, 1.15, 1.3);
    const dishGeo = new THREE.CylinderGeometry(0.1, 0.75, 0.65, 10);
    const goldGeo = new THREE.OctahedronGeometry(1.15, 0);
    const goldPedGeo = new THREE.CylinderGeometry(1.1, 1.45, 0.55, 8);
    this.disposables.push(beaconGeo, bodyGeo, headGeo, armGeo, crateGeo, dishGeo, goldGeo, goldPedGeo);

    const taskSpecs: Array<{
      id: string;
      kind: 'rescue' | 'help' | 'gold';
      u: number;
      sideFrac: number;
      label: string;
      storyText: string;
    }> = [
      {
        id: 'gold-1',
        kind: 'gold',
        u: 0.14,
        sideFrac: -0.62,
        label: 'Grab Gold Cache #1',
        storyText: 'You recovered rare Antarctic gold-veined quartz left by a 1920s geological survey party!',
      },
      {
        id: 'rescue-1',
        kind: 'rescue',
        u: 0.34,
        sideFrac: 0.46,
        label: 'Rescue Stranded Climber',
        storyText: 'Climber safe! You threw down an emergency flare and guided Dr. Lind back onto the evac route to base.',
      },
      {
        id: 'gold-2',
        kind: 'gold',
        u: 0.50,
        sideFrac: 0.66,
        label: 'Grab Gold Cache #2',
        storyText: 'Glittering alluvial ore recovered from a wind-scoured blue ice ridge!',
      },
      {
        id: 'help-1',
        kind: 'help',
        u: 0.67,
        sideFrac: -0.48,
        label: 'Fix Storm Weather Relay',
        storyText: 'Relay restored! Scientists at the station can now track the incoming katabatic storm front.',
      },
      {
        id: 'gold-3',
        kind: 'gold',
        u: 0.84,
        sideFrac: -0.6,
        label: 'Grab Gold Cache #3',
        storyText: 'Final gold specimen secured! Bring the expedition haul across the base finish line.',
      },
    ];

    taskSpecs.forEach((sp, idx) => {
      const uJitter = ((((this.track.chapter * 13 + idx * 7) % 7) - 3) * 0.01);
      const z = clamp(sp.u + uJitter, 0.10, 0.86) * L;
      const sideFlip = this.track.chapter % 2 === 0 ? -1 : 1;
      const x = this.centerX(z) + sp.sideFrac * sideFlip * halfW;
      const y = this.terrainHeightAt(x, z);

      const group = new THREE.Group();
      group.position.set(x, y, z);

      const colorHex = sp.kind === 'rescue' ? 0xf43f5e : sp.kind === 'help' ? 0x38bdf8 : 0xfacc15;
      const beaconMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.disposables.push(beaconMat);

      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.y = 14;
      group.add(beacon);

      let heroObj: THREE.Object3D;

      if (sp.kind === 'rescue') {
        // Composite stranded climber waving for help in bright rescue parka
        const climber = new THREE.Group();
        const parkaMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.72 });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xfed7aa, roughness: 0.65 });
        const flareMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
        this.disposables.push(parkaMat, skinMat, flareMat);

        const body = new THREE.Mesh(bodyGeo, parkaMat);
        body.position.y = 0.78;
        climber.add(body);

        const head = new THREE.Mesh(headGeo, skinMat);
        head.position.y = 1.78;
        climber.add(head);

        const leftArm = new THREE.Mesh(armGeo, parkaMat);
        leftArm.position.set(-0.58, 1.55, 0);
        leftArm.rotation.z = 0.65;
        climber.add(leftArm);

        const rightArm = new THREE.Mesh(armGeo, parkaMat);
        rightArm.position.set(0.58, 1.55, 0);
        rightArm.rotation.z = -0.65;
        climber.add(rightArm);

        const flareTip = new THREE.Mesh(headGeo, flareMat);
        flareTip.scale.setScalar(0.5);
        flareTip.position.set(0.75, 2.1, 0);
        climber.add(flareTip);

        group.add(climber);
        heroObj = climber;
      } else if (sp.kind === 'help') {
        // Composite researcher's damaged weather station relay crate + dish
        const relay = new THREE.Group();
        const crateMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.35 });
        const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.78 });
        this.disposables.push(crateMat, metalMat);

        const crate = new THREE.Mesh(crateGeo, crateMat);
        crate.position.y = 0.6;
        relay.add(crate);

        const dish = new THREE.Mesh(dishGeo, metalMat);
        dish.position.set(0, 1.75, 0);
        dish.rotation.x = 0.45;
        relay.add(dish);

        group.add(relay);
        heroObj = relay;
      } else {
        // Composite Antarctic gold crystal cluster on dark rock plinth
        const goldGrp = new THREE.Group();
        const pedMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.25 });
        const goldMat = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xca8a04,
          emissiveIntensity: 0.75,
          roughness: 0.2,
          metalness: 0.92,
        });
        this.disposables.push(pedMat, goldMat);

        const ped = new THREE.Mesh(goldPedGeo, pedMat);
        ped.position.y = 0.28;
        goldGrp.add(ped);

        const gem = new THREE.Mesh(goldGeo, goldMat);
        gem.position.y = 1.95;
        goldGrp.add(gem);

        group.add(goldGrp);
        heroObj = goldGrp;
      }

      this.scene.add(group);
      this.missionTasks.push({
        id: sp.id,
        kind: sp.kind,
        label: sp.label,
        storyText: sp.storyText,
        x,
        y,
        z,
        completed: false,
        group,
        beacon,
        beaconMat,
        heroObj,
      });
    });
  }

  private buildPatrolSnowcat(): void {
    const rig = buildSnowcatModel();
    rig.root.scale.setScalar(14.5);
    this.snowcatZ = this.track.lengthM - 240;
    const x = this.centerX(this.snowcatZ) - 9;
    const y = this.terrainHeightAt(x, this.snowcatZ);
    rig.root.position.set(x, y, this.snowcatZ);
    this.scene.add(rig.root);
    this.snowcat = rig;
  }

  private buildFlyingJetPenguins(): void {
    const { bodyGeo, bellyGeo, beakGeo, flipperGeo, crestGeo } = this.createSculptedPenguinMeshes();
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const angryMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.4 });
    const packMat = new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.4, roughness: 0.35 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 });
    const packGeo = new THREE.CylinderGeometry(0.16, 0.19, 0.48, 8);
    const flameGeo = new THREE.ConeGeometry(0.15, 0.75, 8);
    this.disposables.push(blackMat, whiteMat, angryMat, packMat, flameMat, packGeo, flameGeo);

    const L = this.track.lengthM;
    const halfW = this.track.canyonWidthM * 0.5;
    const uList = [0.24, 0.49, 0.72];

    uList.forEach((baseU, idx) => {
      const u = clamp(baseU + ((((this.track.chapter * 11 + idx * 5) % 7) - 3) * 0.012), 0.16, 0.82);
      const z = u * L;
      const side = (idx + this.track.chapter) % 2 === 0 ? 1 : -1;
      const x = this.centerX(z) + side * (halfW * 0.92);
      const y = this.terrainHeightAt(x, z) + 6.5;

      const root = new THREE.Group();
      root.position.set(x, y, z);
      root.scale.setScalar(2.1);

      root.add(new THREE.Mesh(bodyGeo, blackMat));
      const belly = new THREE.Mesh(bellyGeo, whiteMat);
      belly.position.set(0, 0.02, 0.055);
      root.add(belly);

      const crest = new THREE.Mesh(crestGeo, angryMat);
      crest.position.set(0, 0.64, 0.04);
      root.add(crest);

      const beak = new THREE.Mesh(beakGeo, angryMat);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, 0.72, 0.17);
      root.add(beak);

      const leftFlipper = new THREE.Mesh(flipperGeo, blackMat);
      leftFlipper.position.set(-0.22, 0.48, 0);
      root.add(leftFlipper);

      const rightFlipper = new THREE.Mesh(flipperGeo, blackMat);
      rightFlipper.position.set(0.22, 0.48, 0);
      rightFlipper.scale.x = -1;
      root.add(rightFlipper);

      // Comedic mini jetpack strapped on its back
      const jetpack = new THREE.Mesh(packGeo, packMat);
      jetpack.position.set(0, 0.36, -0.22);
      root.add(jetpack);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.rotation.x = Math.PI;
      flame.position.set(0, -0.18, -0.22);
      root.add(flame);

      this.scene.add(root);
      this.flyingPenguins.push({
        root,
        leftFlipper,
        rightFlipper,
        flame,
        x,
        y,
        z,
        startX: x,
        startZ: z,
        side,
        vx: -side * 16.5,
        vz: -2.0,
        active: false,
        hitPlayer: false,
        phase: idx * 2.1,
        triggerDistZ: 72,
      });
    });
  }

  private buildSurpriseTraps(): void {
    const L = this.track.lengthM;
    const halfW = this.track.canyonWidthM * 0.5;

    const specs: Array<{ u: number; offsetFrac: number; kind: 'banana-ice' | 'geyser' }> = [
      { u: 0.19, offsetFrac: 0.34, kind: 'banana-ice' },
      { u: 0.34, offsetFrac: -0.38, kind: 'geyser' },
      { u: 0.58, offsetFrac: -0.32, kind: 'banana-ice' },
      { u: 0.79, offsetFrac: 0.35, kind: 'geyser' },
    ];

    const iceDiscGeo = new THREE.CylinderGeometry(4.6, 5.1, 0.22, 20);
    const bananaGeo = new THREE.TorusGeometry(0.95, 0.24, 8, 16, Math.PI * 1.1);
    const geyserBaseGeo = new THREE.CylinderGeometry(3.4, 4.4, 0.45, 18);
    const geyserColGeo = new THREE.CylinderGeometry(0.65, 2.2, 6.5, 12, 1, true);

    const bananaIceMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.55,
      roughness: 0.12,
      metalness: 0.25,
    });
    const bananaMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xeab308,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const geyserRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const geyserColMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposables.push(
      iceDiscGeo,
      bananaGeo,
      geyserBaseGeo,
      geyserColGeo,
      bananaIceMat,
      bananaMat,
      geyserRingMat,
      geyserColMat
    );

    specs.forEach((sp, idx) => {
      const u = clamp(sp.u + ((((this.track.chapter * 23 + idx * 7) % 7) - 3) * 0.011), 0.14, 0.84);
      const z = u * L;
      const sideFlip = this.track.chapter % 2 === 0 ? -1 : 1;
      const x = this.centerX(z) + sp.offsetFrac * sideFlip * halfW;
      const y = this.terrainHeightAt(x, z);
      const group = new THREE.Group();
      group.position.set(x, y + 0.08, z);

      let accentObj: THREE.Object3D;
      if (sp.kind === 'banana-ice') {
        const disc = new THREE.Mesh(iceDiscGeo, bananaIceMat);
        group.add(disc);
        const peel = new THREE.Mesh(bananaGeo, bananaMat);
        peel.position.set(0, 1.35, 0);
        peel.rotation.set(0.4, 0, Math.PI * 0.45);
        group.add(peel);
        accentObj = peel;
      } else {
        const ring = new THREE.Mesh(geyserBaseGeo, geyserRingMat);
        group.add(ring);
        const col = new THREE.Mesh(geyserColGeo, geyserColMat);
        col.position.y = 3.25;
        group.add(col);
        accentObj = col;
      }

      this.scene.add(group);
      this.surpriseTraps.push({
        kind: sp.kind,
        x,
        y,
        z,
        radius: 5.0,
        triggered: false,
        group,
        accentObj,
      });
    });
  }

  private idealLaneXAt(z: number): number {
    let x = this.centerX(z);
    for (let i = 0; i < this.crevasses.length; i++) {
      const c = this.crevasses[i];
      const dz = Math.abs(z - c.z);
      if (dz < 36) {
        // Gently curve the optimal Easy-mode trajectory ribbon around the crevasse mouth
        const avoidWeight = Math.cos((dz / 36) * Math.PI * 0.5);
        const dodgeDir = c.offsetX >= 0 ? -1 : 1;
        x += dodgeDir * 10.5 * avoidWeight * avoidWeight;
      }
    }
    return x;
  }

  private buildGuideRibbon(): void {
    const grp = new THREE.Group();
    const zStart = 20;
    const zEnd = this.track.lengthM - 28;
    const segs = 120;
    const halfW = 1.65;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const z = zStart + (i / segs) * (zEnd - zStart);
      const lx = this.idealLaneXAt(z);
      const ly = this.terrainHeightAt(lx, z) + 0.16;
      const v0 = i * 2;
      positions[v0 * 3 + 0] = lx - halfW;
      positions[v0 * 3 + 1] = ly;
      positions[v0 * 3 + 2] = z;
      positions[(v0 + 1) * 3 + 0] = lx + halfW;
      positions[(v0 + 1) * 3 + 1] = ly;
      positions[(v0 + 1) * 3 + 2] = z;
      if (i < segs) {
        const a = v0;
        const b = v0 + 1;
        const c = v0 + 2;
        const d = v0 + 3;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ribbon = new THREE.Mesh(geo, mat);
    grp.add(ribbon);
    this.disposables.push(geo, mat);

    // Bright guiding chevron diamonds every 85 m along the ideal lane
    const markerGeo = new THREE.OctahedronGeometry(0.65, 0);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.72,
    });
    this.disposables.push(markerGeo, markerMat);
    for (let z = zStart + 40; z < zEnd; z += 85) {
      const mx = this.idealLaneXAt(z);
      const my = this.terrainHeightAt(mx, z) + 1.3;
      const m = new THREE.Mesh(markerGeo, markerMat);
      m.position.set(mx, my, z);
      grp.add(m);
    }

    grp.visible = this.difficultyMode === 'easy';
    this.scene.add(grp);
    this.guideRibbonGroup = grp;
  }

  private buildIceAnomalyPortal(): void {
    const dests: Array<{ stationId: WalkStationId; label: string }> = [
      { stationId: 'qinling', label: 'Qinling Station (China · near McMurdo)' },
      { stationId: 'neumayer', label: 'Neumayer III (Live Cam · Germany)' },
      { stationId: 'mcmurdo', label: 'McMurdo Station (Live Cam · USA)' },
    ];
    this.anomalyTarget = dests[(this.track.chapter - 1) % dests.length];

    const z = this.track.lengthM * 0.62;
    const halfW = this.track.canyonWidthM * 0.5;
    const x = this.centerX(z) + (this.track.chapter % 2 === 0 ? 1 : -1) * (halfW * 0.42);
    const y = this.terrainHeightAt(x, z);
    this.anomalyCenter.set(x, y, z);

    const grp = new THREE.Group();
    grp.position.set(x, y + 0.1, z);

    const ringGeo = new THREE.TorusGeometry(4.2, 0.34, 10, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 4.4;
    grp.add(ring);
    this.anomalyRing = ring;

    const coreGeo = new THREE.CircleGeometry(3.85, 28);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 4.4;
    grp.add(core);

    const spireGeo = new THREE.CylinderGeometry(0.18, 0.9, 26, 12, 1, true);
    const spireMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.y = 13;
    grp.add(spire);

    this.scene.add(grp);
    this.anomalyGroup = grp;
    this.disposables.push(ringGeo, ringMat, coreGeo, coreMat, spireGeo, spireMat);
  }

  private buildVortexPortal(): void {
    const z = this.track.lengthM * 0.90;
    const x = this.centerX(z);
    const y = this.terrainHeightAt(x, z);
    this.vortexCenter.set(x, y, z);

    const group = new THREE.Group();
    group.position.set(x, y + 0.14, z);

    // Dark abyss pit core
    const pitGeo = new THREE.CircleGeometry(this.vortexRadius * 0.88, 36);
    const pitMat = new THREE.MeshBasicMaterial({ color: 0x020617 });
    const pit = new THREE.Mesh(pitGeo, pitMat);
    pit.rotation.x = -Math.PI * 0.5;
    group.add(pit);
    this.disposables.push(pitGeo, pitMat);

    // Concentric glowing portal rings swirling above the giant final hole
    this.vortexRings = [];
    const ringColors = [0x38bdf8, 0x2dd4bf, 0xfacc15, 0x06b6d4];
    for (let i = 0; i < 4; i++) {
      const r = this.vortexRadius * (0.42 + i * 0.18);
      const rGeo = new THREE.TorusGeometry(r, 0.38 - i * 0.04, 10, 40);
      const rMat = new THREE.MeshBasicMaterial({
        color: ringColors[i],
        transparent: true,
        opacity: 0.88 - i * 0.14,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.rotation.x = Math.PI * 0.5;
      rMesh.position.y = 0.25 + i * 0.85;
      group.add(rMesh);
      this.vortexRings.push(rMesh);
      this.disposables.push(rGeo, rMat);
    }

    // Tall translucent turquoise beacon funnel visible far up the slope
    const funnelGeo = new THREE.CylinderGeometry(this.vortexRadius * 1.18, this.vortexRadius * 0.85, 36, 28, 1, true);
    const funnelMat = new THREE.MeshBasicMaterial({
      color: 0x14b8a6,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const funnel = new THREE.Mesh(funnelGeo, funnelMat);
    funnel.position.y = 18;
    group.add(funnel);
    this.disposables.push(funnelGeo, funnelMat);

    this.scene.add(group);
    this.vortexGroup = group;

    // 3-Second Freefall Cylinder Tunnel: top half blue glacial ICE, bottom half layered DIRT/ROCK → Bermuda portal glow
    const texCanvas = document.createElement('canvas');
    texCanvas.width = 512;
    texCanvas.height = 1024;
    const ctx = texCanvas.getContext('2d')!;

    // Base vertical gradient: sky-ice -> deep glacial blue -> rich clay/dirt -> basalt rock -> glowing turquoise portal
    const grad = ctx.createLinearGradient(0, 0, 0, 1024);
    grad.addColorStop(0.0, '#bae6fd');
    grad.addColorStop(0.18, '#38bdf8');
    grad.addColorStop(0.42, '#0284c7');
    grad.addColorStop(0.48, '#78350f');
    grad.addColorStop(0.68, '#451a03');
    grad.addColorStop(0.84, '#292524');
    grad.addColorStop(0.95, '#0f766e');
    grad.addColorStop(1.0, '#5eead4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 1024);

    // Top half: crisp vertical glacial ice cracks & specular crystalline streaks
    for (let i = 0; i < 64; i++) {
      const ix = (i * 37) % 512;
      const w = 2 + (i % 5);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(224,242,254,0.34)' : 'rgba(12,74,110,0.28)';
      ctx.fillRect(ix, (i * 19) % 140, w, 240 + (i % 190));
    }
    ctx.strokeStyle = 'rgba(240,249,255,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      const yBase = 40 + i * 26;
      ctx.moveTo(0, yBase);
      for (let xPos = 32; xPos <= 512; xPos += 32) {
        ctx.lineTo(xPos, yBase + Math.sin(xPos * 0.05 + i) * 7);
      }
      ctx.stroke();
    }

    // Bottom half: layered sedimentary dirt, pebbles, roots & glowing Bermuda warp fissures
    for (let i = 0; i < 38; i++) {
      const sy = 485 + i * 13;
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(120,53,15,0.45)'
          : i % 3 === 1
            ? 'rgba(41,37,36,0.52)'
            : 'rgba(180,83,9,0.28)';
      ctx.fillRect(0, sy, 512, 6 + (i % 6));
    }
    for (let i = 0; i < 140; i++) {
      const rx = (i * 73) % 512;
      const ry = 490 + ((i * 59) % 450);
      const rad = 3 + (i % 7);
      ctx.fillStyle = ry > 860 ? 'rgba(94,234,212,0.5)' : i % 2 === 0 ? '#57534e' : '#713f12';
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const tunnelTex = new THREE.CanvasTexture(texCanvas);
    tunnelTex.colorSpace = THREE.SRGBColorSpace;
    tunnelTex.wrapS = THREE.RepeatWrapping;
    tunnelTex.wrapT = THREE.ClampToEdgeWrapping;
    tunnelTex.repeat.set(2, 1);

    const tunnelGeo = new THREE.CylinderGeometry(8.8, 8.8, 96, 36, 1, true);
    const tunnelMat = new THREE.MeshBasicMaterial({
      map: tunnelTex,
      side: THREE.BackSide,
      fog: false,
    });
    const tunnelMesh = new THREE.Mesh(tunnelGeo, tunnelMat);

    // Bright turquoise exit portal glow disc at bottom end of cylinder
    const exitGeo = new THREE.CircleGeometry(9.2, 32);
    const exitMat = new THREE.MeshBasicMaterial({ color: 0x99f6e4, fog: false, side: THREE.DoubleSide });
    const exitDisc = new THREE.Mesh(exitGeo, exitMat);
    exitDisc.rotation.x = -Math.PI * 0.5;
    exitDisc.position.y = -47.5;

    // Speed lines streaking upward inside the tunnel shaft
    const lineCount = 80;
    const linePositions = new Float32Array(lineCount * 6);
    for (let i = 0; i < lineCount; i++) {
      const angle = (i / lineCount) * Math.PI * 2 * 3;
      const r = 4.2 + (i % 5) * 0.72;
      const yTop = -44 + ((i * 11) % 88);
      linePositions[i * 6 + 0] = Math.cos(angle) * r;
      linePositions[i * 6 + 1] = yTop;
      linePositions[i * 6 + 2] = Math.sin(angle) * r;
      linePositions[i * 6 + 3] = Math.cos(angle) * r;
      linePositions[i * 6 + 4] = yTop - 6.5;
      linePositions[i * 6 + 5] = Math.sin(angle) * r;
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.7,
      fog: false,
    });
    const speedLines = new THREE.LineSegments(lineGeo, lineMat);
    this.vortexSpeedLines = speedLines;

    const tunnelGroup = new THREE.Group();
    tunnelGroup.add(tunnelMesh, exitDisc, speedLines);
    tunnelGroup.visible = false;
    this.scene.add(tunnelGroup);
    this.vortexTunnelGroup = tunnelGroup;

    this.disposables.push(tunnelTex, tunnelGeo, tunnelMat, exitGeo, exitMat, lineGeo, lineMat);
  }

  // ==================== VFX SPAWNERS ====================

  private spawnSnowBurst(origin: THREE.Vector3, count: number, spread = 4.2): void {
    for (let i = 0; i < count; i++) {
      const idx = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % this.particleCount;
      this.particlePositions[idx * 3] = origin.x + (Math.random() - 0.5) * 0.8;
      this.particlePositions[idx * 3 + 1] = origin.y + 0.15 + Math.random() * 0.4;
      this.particlePositions[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.8;

      this.particleVel[idx * 3] = (Math.random() - 0.5) * spread;
      this.particleVel[idx * 3 + 1] = 1.6 + Math.random() * spread * 0.7;
      this.particleVel[idx * 3 + 2] = (Math.random() - 0.5) * spread;

      this.particleAge[idx] = 0;
      this.particleMaxAge[idx] = 0.45 + Math.random() * 0.45;
    }
  }

  private stampSkiTracks(x: number, y: number, z: number, yaw: number): void {
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const rx = cy;
    const rz = -sy;

    for (const side of [-0.18, 0.18]) {
      const idx = this.skiMarkCursor;
      this.skiMarkCursor = (this.skiMarkCursor + 1) % this.skiMarkCount;
      const base = idx * 12;
      const cx = x + rx * side;
      const cz = z + rz * side;
      const w = 0.08;
      const len = 0.95;

      // Quad strip segment aligned with yaw
      this.skiMarkPositions[base + 0] = cx - rx * w;
      this.skiMarkPositions[base + 1] = y + 0.05;
      this.skiMarkPositions[base + 2] = cz - rz * w;

      this.skiMarkPositions[base + 3] = cx + rx * w;
      this.skiMarkPositions[base + 4] = y + 0.05;
      this.skiMarkPositions[base + 5] = cz + rz * w;

      this.skiMarkPositions[base + 6] = cx - sy * len - rx * w;
      this.skiMarkPositions[base + 7] = y + 0.06;
      this.skiMarkPositions[base + 8] = cz - cy * len - rz * w;

      this.skiMarkPositions[base + 9] = cx + rx * w;
      this.skiMarkPositions[base + 10] = y + 0.05;
      this.skiMarkPositions[base + 11] = cz + rz * w;
    }
    (this.skiMarkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  // ==================== MAIN SIMULATION & RENDER LOOP ====================

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.stepSimulation(dt, now * 0.001);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    // Software GL pacing sync
    if (this.isSoftwareGl && this.gl2) {
      if (this.pendingFence) {
        this.gl2.deleteSync(this.pendingFence);
      }
      this.pendingFence = this.gl2.fenceSync(this.gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      this.gl2.flush();
    }
  };

  private stepSimulation(dt: number, elapsedTime: number): void {
    this.auroraUniforms.uTime.value = elapsedTime;
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) this.calloutText = null;
    }
    if (this.storyTimer > 0) {
      this.storyTimer -= dt;
      if (this.storyTimer <= 0) this.storyDispatch = null;
    }
    if (this.wildlifeTimer > 0) {
      this.wildlifeTimer -= dt;
      if (this.wildlifeTimer <= 0) this.wildlifeNearby = null;
    }
    if (this.factTimer > 0) {
      this.factTimer -= dt;
      if (this.factTimer <= 0) this.factCard = null;
    }

    const steerInput = clamp(
      (this.input.right ? -1 : 0) + (this.input.left ? 1 : 0) + -this.input.steerAnalog,
      -1,
      1
    );
    const pitchInput = clamp(
      (this.input.tuck ? 1 : 0) + (this.input.brake ? -1 : 0) + this.input.pitchAnalog,
      -1,
      1
    );

    const halfW = this.track.canyonWidthM * 0.5;
    const isFinished = this.motionState === 'finished';

    if (this.vortexFallTimer > 0) {
      this.vortexFallTimer = Math.max(0, this.vortexFallTimer - dt);
      const progress = clamp(1 - this.vortexFallTimer / this.vortexFallDuration, 0, 1);
      if (this.vortexTunnelGroup) {
        this.vortexTunnelGroup.visible = true;
        this.vortexTunnelGroup.position.set(this.vortexCenter.x, this.vortexCenter.y - 120, this.vortexCenter.z);
        this.vortexTunnelGroup.rotation.y += dt * 1.45;
      }
      if (this.vortexSpeedLines) {
        this.vortexSpeedLines.position.y = ((elapsedTime * 58) % 24) - 12;
      }
      const tunnelY = THREE.MathUtils.lerp(42, -38, progress);
      this.pos.set(this.vortexCenter.x, this.vortexCenter.y - 120 + tunnelY, this.vortexCenter.z);
      this.pitch = -1.42;
      this.roll += dt * 2.6;
      this.speedMs = 46;

      const vortexLayerLabel =
        progress < 0.44
          ? 'GLACIAL ICE SHAFT'
          : progress < 0.80
            ? 'DEEP DIRT & BEDROCK CORE'
            : 'WARP PORTAL: BERMUDA!';

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.05 || this.vortexFallTimer <= 0.001) {
        this.hudEmitAccum = 0;
        this.callbacks.onTelemetry({
          trackId: this.track.id,
          motionState: 'airborne',
          camMode: this.camMode,
          speedKmh: Math.round(92 + progress * 118),
          verticalSpeedMs: -58,
          aglM: Math.round((1 - progress) * 420),
          cliffProximityM: 2,
          proximityActive: true,
          progressPct: 90 + progress * 10,
          elapsedSec: this.elapsedSec,
          gatesHit: this.gatesHit,
          gatesTotal: this.gates.length,
          ringsHit: this.ringsHit,
          ringsTotal: this.rings.length,
          wingsuitSec: this.wingsuitSec,
          score: this.score,
          proximityScore: this.proximityScore,
          comboMult: this.comboMult,
          calloutText: vortexLayerLabel,
          storyDispatch: null,
          wildlifeNearby: null,
          factCard: null,
          crevasseHits: this.crevasseHits,
          penguinHits: this.penguinHits,
          eggsFound: this.eggsFound,
          eggsTotal: this.easterEggs.length,
          vortexFallActive: true,
          vortexFallProgress: progress,
          vortexLayerLabel,
          vortexDepthM: Math.round(progress * 1240),
          finished: false,
        });
      }

      if (this.vortexFallTimer <= 0.001 && !this.bermudaDispatched) {
        this.bermudaDispatched = true;
        this.callbacks.onEnterBermuda?.(this.getResumeCheckpoint());
      }
      return;
    }

    if (!isFinished) {
      this.elapsedSec += dt;

      if (this.spinChaosTimer > 0) this.spinChaosTimer = Math.max(0, this.spinChaosTimer - dt);
      if (this.penguinStrikeSpinTimer > 0) this.penguinStrikeSpinTimer = Math.max(0, this.penguinStrikeSpinTimer - dt);

      if (this.crevasseRescueTimer > 0) {
        this.crevasseRescueTimer = Math.max(0, this.crevasseRescueTimer - dt);
        this.wingsuitOpen = 0;
        this.speedMs = 0;
        if (this.crevasseRescueTimer > 1.1) {
          // Drop into glacial crevasse abyss
          const fallT = clamp((1.65 - this.crevasseRescueTimer) / 0.55, 0, 1);
          this.pos.x = this.crevasseRescueStart.x;
          this.pos.z = this.crevasseRescueStart.z + fallT * 1.2;
          this.pos.y = this.crevasseRescueStart.y - fallT * 10.5;
          this.pitch = -0.75 * fallT;
          this.roll = Math.sin(elapsedTime * 14) * 0.35;
        } else {
          // Rope-team winch lift back onto the downhill slope
          const liftT = smoothstep(0, 1, 1 - this.crevasseRescueTimer / 1.1);
          const pitX = this.crevasseRescueStart.x;
          const pitZ = this.crevasseRescueStart.z + 1.2;
          const pitY = this.crevasseRescueStart.y - 10.5;
          this.pos.set(
            THREE.MathUtils.lerp(pitX, this.crevasseRescueTarget.x, liftT),
            THREE.MathUtils.lerp(pitY, this.crevasseRescueTarget.y, liftT) + Math.sin(liftT * Math.PI) * 2.2,
            THREE.MathUtils.lerp(pitZ, this.crevasseRescueTarget.z, liftT)
          );
          this.roll = THREE.MathUtils.lerp(this.roll, 0, dt * 6);
          this.pitch = THREE.MathUtils.lerp(this.pitch, 0, dt * 6);
          if (this.crevasseRescueTimer <= 0.001) {
            this.pos.copy(this.crevasseRescueTarget);
            this.motionState = 'skiing';
            this.speedMs = 17;
            this.yaw = Math.atan2(
              this.centerX(this.pos.z + 25) - this.pos.x,
              25
            );
            this.spawnSnowBurst(this.pos, 16, 4.5);
          }
        }
      } else if (this.motionState === 'skiing') {
        this.tuckAmount = THREE.MathUtils.lerp(this.tuckAmount, pitchInput > 0.2 ? 1 : 0, dt * 6);
        this.wingsuitOpen = THREE.MathUtils.lerp(this.wingsuitOpen, 0, dt * 10);

        const norm = this.estimateTerrainNormal(this.pos.x, this.pos.z);
        const isEasy = this.difficultyMode === 'easy';
        const isBraking = pitchInput < -0.2;

        if (this.stopped && (pitchInput > 0.2 || Math.abs(steerInput) > 0.25)) {
          this.stopped = false;
          this.speedMs = isEasy ? 10 : 12;
        }

        // Responsive carving + gentle auto-centering when moving (skipped while stopped so user can look around cleanly!)
        if (Math.abs(steerInput) > 0.05) {
          this.yaw = clamp(this.yaw + steerInput * dt * (isEasy ? 1.95 : 2.45), -1.08, 1.08);
        } else if (!this.stopped && !isBraking) {
          const targetX = isEasy ? this.idealLaneXAt(this.pos.z + 28) : this.centerX(this.pos.z + 32);
          const desiredDownhill = Math.atan2(
            clamp(targetX - this.pos.x, -26, 26),
            isEasy ? 28 : 32
          );
          this.yaw = THREE.MathUtils.lerp(
            this.yaw,
            clamp(desiredDownhill, -0.58, 0.58),
            dt * (isEasy ? 2.15 : 1.05)
          );
        }
        this.roll = THREE.MathUtils.lerp(
          this.roll,
          this.stopped ? 0 : steerInput * (isEasy ? 0.42 : 0.55),
          dt * 10
        );

        // Easy mode: calmer forgiving pace; hold Brake (S) to snowplow all the way to 0 km/h and inspect scenery!
        const fwdX = Math.sin(this.yaw);
        const fwdZ = Math.cos(this.yaw);
        const slopePull = Math.max(0.11, -(fwdX * norm.x + fwdZ * norm.z) * 1.0 + 0.28);

        if (this.stopped && !isBraking && pitchInput <= 0.2) {
          this.speedMs = 0;
        } else {
          let targetAccel = 9.81 * slopePull * (isEasy ? 1.02 : 1.42);
          if (pitchInput > 0.2) targetAccel += isEasy ? 5.8 : 9.2; // Tuck boost
          if (isBraking) targetAccel = -26.0; // Firm snowplow stop to 0 km/h

          const carveDrag = Math.abs(steerInput) * (isEasy ? 0.045 : 0.036);
          this.speedMs += (targetAccel - this.speedMs * (isEasy ? 0.115 + carveDrag : 0.092 + carveDrag)) * dt;
          if (isBraking) {
            this.speedMs = Math.max(0, this.speedMs);
            if (this.speedMs < 0.75) {
              this.speedMs = 0;
              this.stopped = true;
            }
          } else {
            this.speedMs = isEasy ? clamp(this.speedMs, 10, 24) : clamp(this.speedMs, 13, 36);
          }
        }

        if (this.speedMs > 1.5 && !this.isLookDragging) {
          this.lookYawOffset = THREE.MathUtils.lerp(this.lookYawOffset, 0, Math.min(1, dt * 5.5));
          this.lookPitchOffset = THREE.MathUtils.lerp(this.lookPitchOffset, 0, Math.min(1, dt * 5.5));
        }

        const prevGround = this.terrainHeightAt(this.pos.x, this.pos.z);
        this.pos.x += fwdX * this.speedMs * dt;
        this.pos.z += fwdZ * this.speedMs * dt;

        // Check crevasse snow-bridge trap before cliff-drop check!
        const crevMask = this.crevasseMaskAt(this.pos.x, this.pos.z);
        if (crevMask > 0.34) {
          const hitCrev = this.crevasses.find(
            (c) => !c.triggered && Math.abs(c.z - this.pos.z) < c.halfLenZ * 2.2
          );
          if (hitCrev) {
            hitCrev.triggered = true;
            this.crevasseHits++;
            this.comboMult = 1;
            this.score = Math.max(0, this.score - 250);
            this.crevasseRescueTimer = 1.65;
            this.crevasseRescueStart.set(this.pos.x, prevGround, this.pos.z);
            const safeZ = Math.min(this.track.lengthM - 16, hitCrev.z + hitCrev.halfLenZ + 11);
            const safeX = this.centerX(safeZ);
            this.crevasseRescueTarget.set(safeX, this.terrainHeightAt(safeX, safeZ), safeZ);
            this.audio.playLandImpact(1.0);
            this.spawnSnowBurst(this.pos, 26, 7.0);
            this.triggerCallout(
              FUNNY_CREVASSE_CALLOUTS[(this.crevasseHits - 1) % FUNNY_CREVASSE_CALLOUTS.length],
              2.5
            );
            const fact = CREVASSE_FACTS[(this.crevasseHits - 1) % CREVASSE_FACTS.length];
            this.factCard = { title: fact.title, detail: fact.detail, kind: 'crevasse' };
            this.factTimer = 8.0;
          }
        }

        if (this.crevasseRescueTimer <= 0) {
          const nextGround = this.terrainHeightAt(this.pos.x, this.pos.z);
          const terrainStep = nextGround - prevGround;

          // Detect cliff cornice launch if terrain drops sharply beneath skis!
          if (nextGround < this.pos.y - 1.35) {
            this.motionState = 'airborne';
            const slopeVy = (terrainStep / Math.max(0.05, this.speedMs * dt)) * this.speedMs;
            this.vel.set(fwdX * this.speedMs, clamp(slopeVy, -8, 6.5), fwdZ * this.speedMs);
            this.triggerCallout('CLIFF DROP! PRESS SPACE / F FOR WINGSUIT', 2.0);
          } else {
            this.pos.y = nextGround;
            this.pitch = THREE.MathUtils.lerp(
              this.pitch,
              Math.atan2(nextGround - prevGround, Math.max(0.5, this.speedMs * dt)),
              dt * 12
            );
            if (Math.abs(steerInput) > 0.35 && this.speedMs > 20) {
              this.spawnSnowBurst(this.pos, 2, 3.0);
            }
            this.skiMarkTimer += dt;
            if (this.skiMarkTimer > 0.028) {
              this.skiMarkTimer = 0;
              this.stampSkiTracks(this.pos.x, nextGround, this.pos.z, this.yaw);
            }
          }
        }
      } else if (this.motionState === 'airborne') {
        this.wingsuitOpen = THREE.MathUtils.lerp(this.wingsuitOpen, 0, dt * 8);
        this.yaw = clamp(this.yaw + steerInput * dt * 1.5, -1.1, 1.1);
        this.roll = THREE.MathUtils.lerp(this.roll, steerInput * 0.45, dt * 8);
        // Responsive mid-air lateral shift so side-jumping can dodge crevasses & grab gold/rescue beacons
        if (Math.abs(steerInput) > 0.05) {
          const leftX = Math.cos(this.yaw);
          const leftZ = -Math.sin(this.yaw);
          this.vel.x += leftX * steerInput * 16.5 * dt;
          this.vel.z += leftZ * steerInput * 16.5 * dt;
        }
        this.vel.y -= 17.5 * dt;
        this.pos.addScaledVector(this.vel, dt);
        this.speedMs = Math.hypot(this.vel.x, this.vel.z);

        const groundY = this.terrainHeightAt(this.pos.x, this.pos.z);
        if (this.pos.y <= groundY) {
          this.pos.y = groundY;
          this.motionState = 'skiing';
          this.audio.playLandImpact(Math.min(1, Math.abs(this.vel.y) / 18));
          this.spawnSnowBurst(this.pos, 16, 5.5);
        }
      } else if (this.motionState === 'wingsuit') {
        this.wingsuitSec += dt;
        this.wingsuitOpen = THREE.MathUtils.lerp(this.wingsuitOpen, 1, dt * 9);

        // Agile proximity wingsuit steering & diving pitch
        this.yaw = clamp(this.yaw + steerInput * dt * 1.55, -1.18, 1.18);
        this.roll = THREE.MathUtils.lerp(this.roll, steerInput * 0.78, dt * 7);

        // Dive (W/Up) accelerates fiercely; Flare (S/Down) slows sink rate and lifts nose
        const targetPitch = pitchInput > 0.15 ? -0.58 : pitchInput < -0.15 ? -0.06 : -0.29;
        this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, dt * 4.5);

        const diveFactor = Math.max(0, -this.pitch);
        const proxBoost = this.proximityActive ? 6.5 : 0;
        const targetAirSpd = clamp(32 + diveFactor * 48 + proxBoost, 30, 62); // up to ~223 km/h!
        this.speedMs = THREE.MathUtils.lerp(this.speedMs, targetAirSpd, dt * 2.2);

        const sinkRate =
          pitchInput < -0.15
            ? 4.2 // flare for gentle skim or landing
            : pitchInput > 0.15
              ? 18.5 // aggressive cliff dive
              : 8.6; // optimal glide

        const fwdX = Math.sin(this.yaw);
        const fwdZ = Math.cos(this.yaw);
        this.vel.set(fwdX * this.speedMs, -sinkRate, fwdZ * this.speedMs);
        this.pos.addScaledVector(this.vel, dt);

        const groundY = this.terrainHeightAt(this.pos.x, this.pos.z);
        if (this.pos.y <= groundY + 0.55) {
          this.pos.y = groundY;
          this.motionState = 'skiing';
          this.audio.playLandImpact(0.85);
          this.spawnSnowBurst(this.pos, 20, 6.0);
          this.triggerCallout('SMOOTH TOUCHDOWN — CARVING!', 1.5);
        }
      }

      // Soft canyon wall boundary deflection & cliff-wall proximity sensor
      const cx = this.centerX(this.pos.z);
      const offsetFromSpine = this.pos.x - cx;
      const groundUnder = this.terrainHeightAt(this.pos.x, this.pos.z);
      this.aglM = this.crevasseRescueTimer > 0 ? 0 : Math.max(0, this.pos.y - groundUnder);

      // Sample side rock walls at ±12 m to detect exhilarating canyon-wall wingsuit proximity
      const hLeftWall = this.terrainHeightAt(this.pos.x - 12, this.pos.z);
      const hRightWall = this.terrainHeightAt(this.pos.x + 12, this.pos.z);
      const leftClearance = this.pos.y < hLeftWall + 3 ? Math.max(1.5, 12 - (hLeftWall - this.pos.y) * 0.4) : 35;
      const rightClearance = this.pos.y < hRightWall + 3 ? Math.max(1.5, 12 - (hRightWall - this.pos.y) * 0.4) : 35;
      this.cliffProximityM = Math.min(this.aglM, leftClearance, rightClearance);

      const wasProx = this.proximityActive;
      this.proximityActive =
        this.motionState === 'wingsuit' && this.cliffProximityM < 16.5 && this.speedMs > 22;

      if (this.proximityActive) {
        const mult = Math.max(1, Math.round((17 - this.cliffProximityM) * 0.45));
        const pts = Math.round(dt * 260 * mult);
        this.proximityScore += pts;
        this.score += pts;
        if (!wasProx) {
          this.triggerCallout('PROXIMITY SKIM ACTIVE! +PTS', 1.2);
        }
      }

      // Deflect cleanly if player carves too far up jagged rock walls (allow wide terrace exploration!)
      const maxCorridor = halfW + (this.motionState === 'wingsuit' ? 16 : 12);
      if (Math.abs(offsetFromSpine) > maxCorridor && this.crevasseRescueTimer <= 0) {
        const sign = Math.sign(offsetFromSpine);
        this.pos.x = cx + sign * maxCorridor;
        this.yaw = THREE.MathUtils.lerp(this.yaw, -sign * 0.35, 0.45);
        this.speedMs = Math.max(20, this.speedMs * 0.9);
        this.spawnSnowBurst(this.pos, 10, 4.5);
      }

      // Gates collision check
      for (const gate of this.gates) {
        if (!gate.hit && Math.abs(this.pos.z - gate.z) < 3.4) {
          if (Math.abs(this.pos.x - gate.x) <= gate.width * 0.65 && this.aglM < 16) {
            gate.hit = true;
            this.gatesHit++;
            this.comboMult = Math.min(8, this.comboMult + 1);
            this.score += 200 * this.comboMult;
            this.speedMs = Math.min(54, this.speedMs + 2.8);
            gate.bannerMat.emissiveIntensity = 1.8;
            this.audio.playGateChime(this.comboMult, false);
            this.triggerCallout(`SLALOM GATE +${200 * this.comboMult}`, 0.9);
          }
        }
      }

      // Wingsuit rings collision check
      for (const ring of this.rings) {
        if (!ring.hit && Math.abs(this.pos.z - ring.z) < 4.8) {
          const d = Math.hypot(this.pos.x - ring.x, this.pos.y + 1.0 - ring.y);
          if (d <= ring.radius) {
            ring.hit = true;
            this.ringsHit++;
            this.comboMult = Math.min(8, this.comboMult + 1);
            this.score += 500 * this.comboMult;
            this.speedMs = Math.min(62, this.speedMs + 5.5);
            ring.mat.color.set('#34d399');
            ring.mat.emissive.set('#10b981');
            ring.mat.emissiveIntensity = 2.4;
            this.audio.playGateChime(this.comboMult, true);
            this.triggerCallout(`AERIAL RING THREADED! +${500 * this.comboMult}`, 1.2);
          }
        }
      }

      // Rogue Territorial Attacking Penguins AI & Ambush Collision
      for (const rp of this.roguePenguins) {
        const distZ = rp.z - this.pos.z;
        if (!rp.charging && distZ > -4 && distZ < 54) {
          rp.charging = true;
          const dx = this.pos.x - rp.x;
          const dz = Math.max(8, this.pos.z + 18 - rp.z);
          const mag = Math.hypot(dx, dz) || 1;
          rp.vx = (dx / mag) * 14.5;
          rp.vz = (dz / mag) * 14.5;
        }
        if (rp.charging) {
          rp.x += rp.vx * dt;
          rp.z += rp.vz * dt;
          rp.baseY = this.terrainHeightAt(rp.x, rp.z);
          const hop = Math.abs(Math.sin(elapsedTime * 14 + rp.phase)) * 0.25;
          rp.root.position.set(rp.x, rp.baseY + hop, rp.z);
          rp.root.rotation.y = Math.atan2(rp.vx, rp.vz);
          const flap = Math.sin(elapsedTime * 19 + rp.phase) * 0.72;
          rp.leftFlipper.rotation.z = -0.35 - flap;
          rp.rightFlipper.rotation.z = 0.35 + flap;

          if (!rp.hitPlayer && !rp.dodged && this.crevasseRescueTimer <= 0) {
            const dXZ = Math.hypot(rp.x - this.pos.x, rp.z - this.pos.z);
            if (dXZ < 2.25) {
              if (this.aglM >= 1.55) {
                rp.dodged = true;
                this.score += 350;
                this.triggerCallout('VAULTED OVER CHARGING PENGUIN! +350', 1.4);
              } else {
                rp.hitPlayer = true;
                this.penguinHits++;
                this.comboMult = 1;
                this.speedMs = Math.max(16, this.speedMs * 0.54);
                this.audio.playLandImpact(0.95);
                this.spawnSnowBurst(this.pos, 22, 6.2);
                this.triggerCallout('PENGUIN AMBUSH! SPEED LOST', 2.0);
                const fact =
                  PENGUIN_AMBUSH_FACTS[(this.penguinHits - 1) % PENGUIN_AMBUSH_FACTS.length];
                this.factCard = { title: fact.title, detail: fact.detail, kind: 'penguin' };
                this.factTimer = 7.5;
              }
            }
          }
        }
      }

      // Flying Jet-Penguins swooping mid-air across the track!
      for (const fp of this.flyingPenguins) {
        const dz = fp.z - this.pos.z;
        if (!fp.active && dz > -8 && dz < fp.triggerDistZ) {
          fp.active = true;
        }
        if (fp.active) {
          fp.x += fp.vx * dt;
          fp.z += fp.vz * dt;
          const groundHere = this.terrainHeightAt(fp.x, fp.z);
          fp.y = groundHere + 5.2 + Math.sin(elapsedTime * 5.2 + fp.phase) * 2.1;
          fp.root.position.set(fp.x, fp.y, fp.z);
          fp.root.rotation.set(0.38, Math.atan2(fp.vx, fp.vz), Math.sin(elapsedTime * 11 + fp.phase) * 0.25);
          const flap = Math.sin(elapsedTime * 22 + fp.phase) * 0.85;
          fp.leftFlipper.rotation.z = -0.3 - flap;
          fp.rightFlipper.rotation.z = 0.3 + flap;
          fp.flame.scale.y = 0.8 + Math.sin(elapsedTime * 35 + fp.phase) * 0.35;

          if (!fp.hitPlayer) {
            const dist3 = Math.hypot(fp.x - this.pos.x, fp.y - (this.pos.y + 1.2), fp.z - this.pos.z);
            if (dist3 < 5.6) {
              fp.hitPlayer = true;
              this.penguinHits++;
              this.penguinStrikeSpinTimer = 0.9;
              this.audio.playLandImpact(1.0);
              this.spawnSnowBurst(this.pos, 32, 8.5);
              this.vel.x += Math.sign(fp.vx || 1) * 10.5;
              this.triggerCallout("MID-AIR PENGUIN STRIKE! 'NOOT NOOT!'", 2.4);
              const pFact = FLYING_PENGUIN_FACTS[(this.penguinHits - 1) % FLYING_PENGUIN_FACTS.length];
              this.factCard = { title: pFact.title, detail: pFact.detail, kind: 'penguin-air' };
              this.factTimer = 6.5;
            }
          }
        }
      }

      // Funny Side-Terrace Traps: Banana-Ice Spin Patches & Sneeze Snow Geysers
      for (const tr of this.surpriseTraps) {
        if (tr.kind === 'banana-ice') {
          tr.accentObj.rotation.y += dt * 2.2;
          tr.accentObj.position.y = 1.35 + Math.sin(elapsedTime * 3.4) * 0.2;
        } else {
          tr.accentObj.scale.y = 0.85 + Math.sin(elapsedTime * 5.0) * 0.22;
        }
        if (!tr.triggered && this.crevasseRescueTimer <= 0) {
          const dXZ = Math.hypot(tr.x - this.pos.x, tr.z - this.pos.z);
          if (dXZ < tr.radius && this.aglM < 5.5) {
            tr.triggered = true;
            const tFact = TRAP_FACTS[tr.kind];
            this.factCard = { title: tFact.title, detail: tFact.detail, kind: 'trap' };
            this.factTimer = 5.5;
            if (tr.kind === 'banana-ice') {
              this.spinChaosTimer = 0.95;
              this.speedMs = Math.min(34, this.speedMs + 5.5);
              this.score += 300;
              this.audio.playGateChime(5, false);
              this.spawnSnowBurst(this.pos, 22, 6.5);
              this.triggerCallout('BANANA ICE! WHEEEE! +300', 1.8);
            } else {
              this.vel.set(Math.sin(this.yaw) * Math.max(this.speedMs, 18), 19.5, Math.cos(this.yaw) * Math.max(this.speedMs, 18));
              this.pos.y += 0.6;
              this.motionState = 'airborne';
              this.score += 450;
              this.audio.playWingsuitOpen();
              this.spawnSnowBurst(this.pos, 34, 9.0);
              this.triggerCallout('ACHOO! GEYSER LAUNCH! +450', 2.0);
            }
          }
        }
      }

      // Giant Final Vortex Portal Hole -> 3-second freefall down Ice/Dirt tunnel -> Bermuda Triangle!
      if (this.vortexGroup) {
        this.vortexRings.forEach((rm, i) => {
          rm.rotation.z += dt * (1.8 + i * 0.45) * (i % 2 === 0 ? 1 : -1);
        });
        const dvXZ = Math.hypot(this.pos.x - this.vortexCenter.x, this.pos.z - this.vortexCenter.z);
        if (dvXZ < this.vortexRadius * 0.92 && this.vortexFallTimer <= 0 && !this.bermudaDispatched) {
          this.vortexFallTimer = this.vortexFallDuration;
          this.audio.playLandImpact(1.0);
          this.audio.playWingsuitOpen();
          this.spawnSnowBurst(this.vortexCenter, 42, 10.0);
          this.triggerCallout('SWALLOWED BY THE VORTEX! HANG ON...', 3.0);
        }
      }

      // Explorative Antarctic Easter Eggs
      for (const egg of this.easterEggs) {
        if (!egg.collected) {
          const relic = egg.group.children[1];
          if (relic) {
            relic.rotation.y += dt * 1.8;
            relic.position.y = 2.4 + Math.sin(elapsedTime * 3.1) * 0.32;
          }
          const dXZ = Math.hypot(egg.x - this.pos.x, egg.z - this.pos.z);
          if (dXZ < 13.5 && Math.abs(egg.y - this.pos.y) < 30) {
            egg.collected = true;
            egg.beacon.visible = false;
            this.eggsFound++;
            this.score += 750;
            this.audio.playGateChime(8, true);
            this.triggerCallout(
              `DISCOVERY ${this.eggsFound}/${this.easterEggs.length}! +750 PTS`,
              2.1
            );
            this.factCard = {
              title: egg.title,
              detail: egg.fact,
              kind: 'easter-egg',
            };
            this.factTimer = 8.5;
            this.audio.playRadioCrackle();
          }
        }
      }

      // Structured Expedition Tasks: Rescue Stranded Climbers, Fix Weather Relay, Collect Gold Caches
      for (const task of this.missionTasks) {
        if (!task.completed) {
          if (task.kind === 'gold') {
            const gem = task.heroObj.children[1];
            if (gem) {
              gem.rotation.y += dt * 2.4;
              gem.position.y = 1.95 + Math.sin(elapsedTime * 3.8) * 0.25;
            }
          } else if (task.kind === 'rescue') {
            // Wave arms enthusiastically for help
            const leftArm = task.heroObj.children[2];
            const rightArm = task.heroObj.children[3];
            if (leftArm && rightArm) {
              const wave = Math.sin(elapsedTime * 8.0) * 0.45;
              leftArm.rotation.z = 0.85 + wave;
              rightArm.rotation.z = -0.85 - wave;
            }
          } else if (task.kind === 'help') {
            const dish = task.heroObj.children[1];
            if (dish) dish.rotation.y += dt * 1.1;
          }

          const dXZ = Math.hypot(task.x - this.pos.x, task.z - this.pos.z);
          const triggerRadius = task.kind === 'gold' ? 9.5 : 12.5;
          if (dXZ < triggerRadius && Math.abs(task.y - this.pos.y) < 32) {
            task.completed = true;
            task.beaconMat.color.setHex(0x10b981);
            task.beaconMat.opacity = 0.16;
            if (task.kind === 'gold') {
              task.heroObj.visible = false;
              task.beacon.visible = false;
              this.score += 600;
              this.audio.playGateChime(7, true);
              this.triggerCallout('GOLD FOUND! +600 PTS', 1.6);
            } else if (task.kind === 'rescue') {
              this.score += 1200;
              this.audio.playGateChime(8, true);
              this.audio.playRadioCrackle();
              this.triggerCallout('RESCUE COMPLETE! +1,200 PTS', 2.2);
            } else {
              this.score += 1000;
              this.audio.playGateChime(6, true);
              this.audio.playRadioCrackle();
              this.triggerCallout('WEATHER RELAY FIXED! +1,000 PTS', 2.1);
            }
            this.spawnSnowBurst(new THREE.Vector3(task.x, task.y + 1.5, task.z), 20, 6.0);
            this.factCard = {
              title: task.kind === 'rescue' ? 'Rescue Complete!' : task.kind === 'help' ? 'Researcher Helped!' : 'Antarctic Gold Found!',
              detail: task.storyText,
              kind: task.kind,
            };
            this.factTimer = 7.0;
          }
        }
      }

      // Midpoint radio story trigger
      if (!this.midpointTriggered && this.pos.z >= this.track.lengthM * 0.48) {
        this.midpointTriggered = true;
        this.storyDispatch = this.track.storyMidpoint;
        this.storyTimer = 7.5;
        this.audio.playRadioCrackle();
      }

      // Finish line check
      if (this.pos.z >= this.track.lengthM) {
        this.motionState = 'finished';
        this.wingsuitOpen = 0;
        const speedBonus = Math.round(this.speedMs * 25);
        const timeBonus = Math.max(0, Math.round((this.track.targetParSec - this.elapsedSec) * 140));
        this.score += 1000 + speedBonus + timeBonus;
        this.storyDispatch = this.track.storyFinish;
        this.storyTimer = 12;
        this.audio.playRadioCrackle();
        this.audio.playFinishChime();
      }
    } else {
      // Smooth glide-to-stop rollout past station finish arch
      this.speedMs = Math.max(0, this.speedMs - dt * 20);
      this.pos.z += Math.cos(this.yaw) * this.speedMs * dt;
      this.pos.x += Math.sin(this.yaw) * this.speedMs * dt;
      this.pos.y = this.terrainHeightAt(this.pos.x, this.pos.z);
      this.aglM = 0;
    }

    // Update audio engine
    const speedKmh = this.speedMs * 3.6;
    this.audio.updateMotion(
      speedKmh,
      steerInput,
      this.motionState === 'skiing' && this.speedMs > 2 && this.crevasseRescueTimer <= 0,
      this.motionState === 'wingsuit',
      this.proximityActive,
      this.aglM
    );

    // Pose Sculpted Explorer Rig (add goofy spin on banana-ice / mid-air penguin hit!)
    this.explorer.root.position.copy(this.pos);
    const chaosYaw =
      this.spinChaosTimer > 0
        ? this.spinChaosTimer * Math.PI * 4.5
        : this.penguinStrikeSpinTimer > 0
          ? this.penguinStrikeSpinTimer * Math.PI * 3.2
          : 0;
    this.explorer.root.rotation.set(0, this.yaw + chaosYaw, 0);

    const isFlying = this.wingsuitOpen > 0.35;
    this.explorer.leftWing.visible = this.wingsuitOpen > 0.1;
    this.explorer.rightWing.visible = this.wingsuitOpen > 0.1;
    this.explorer.legWing.visible = this.wingsuitOpen > 0.1;
    this.explorer.leftPole.visible = !isFlying;
    this.explorer.rightPole.visible = !isFlying;

    // Head-first wingsuit body pitch (-72° horizontal) vs athletic downhill ski stance
    const targetBodyPitch = this.wingsuitOpen * 1.24 + (1 - this.wingsuitOpen) * (this.tuckAmount * 0.36 - this.pitch * 0.45);
    this.explorer.bodyPivot.rotation.set(targetBodyPitch, 0, -this.roll * 0.65);
    this.explorer.bodyPivot.position.y = this.wingsuitOpen * 0.55;

    const armSpread = this.wingsuitOpen * 1.15 + (1 - this.wingsuitOpen) * 0.25;
    this.explorer.leftArm.rotation.set(-this.tuckAmount * 0.7, 0, -armSpread);
    this.explorer.rightArm.rotation.set(-this.tuckAmount * 0.7, 0, armSpread);
    this.explorer.head.rotation.x = -this.wingsuitOpen * 0.85;
    const kneeFlex = (1 - this.wingsuitOpen) * (0.38 + this.tuckAmount * 0.32) + this.wingsuitOpen * 0.06;
    this.explorer.leftKnee.rotation.x = kneeFlex;
    this.explorer.rightKnee.rotation.x = kneeFlex;

    // Update Wingtip Vapor Trails & Speed Air Streaks
    this.updateVfx(dt, elapsedTime);

    // Animate Sideline Wildlife, Snowcat Patrol, Petrels & Finish Station
    for (const grp of this.wildlifeGroups) {
      const dist = Math.hypot(grp.x - this.pos.x, grp.z - this.pos.z);
      if (dist < 42 && !grp.announced) {
        grp.announced = true;
        this.wildlifeNearby = `${grp.label} cheering along berm`;
        this.wildlifeTimer = 3.2;
      }
      if (dist < 160) {
        const excited = dist < 48 ? 2.2 : 1.0;
        for (const p of grp.penguins) {
          const hop = Math.abs(Math.sin(elapsedTime * 4.5 * excited + p.phase)) * (dist < 48 ? 0.28 : 0.08);
          p.root.position.y = p.baseY + hop;
          const flap = Math.sin(elapsedTime * 11 * excited + p.phase) * 0.55;
          p.leftFlipper.rotation.z = -0.35 - flap;
          p.rightFlipper.rotation.z = 0.35 + flap;
        }
      }
    }

    for (const pt of this.petrels) {
      const ang = elapsedTime * pt.speed + pt.phase;
      pt.group.position.set(
        pt.centerX + Math.cos(ang) * pt.radius,
        pt.baseY + Math.sin(ang * 2) * 3.5,
        pt.centerZ + Math.sin(ang) * pt.radius
      );
      pt.group.rotation.y = -ang;
      const flap = Math.sin(elapsedTime * 6.5 + pt.phase) * 0.42;
      pt.leftWing.rotation.z = flap;
      pt.rightWing.rotation.z = -flap;
    }

    if (this.snowcat) {
      this.snowcatZ += dt * 7.5;
      if (this.snowcatZ > this.track.lengthM - 24) {
        this.snowcatZ = this.track.lengthM - 260;
      }
      const sx = this.centerX(this.snowcatZ) - 9.5;
      const sy = this.terrainHeightAt(sx, this.snowcatZ);
      this.snowcat.root.position.set(sx, sy, this.snowcatZ);
      this.snowcat.beaconMat.emissiveIntensity = 1.1 + Math.sin(elapsedTime * 7) * 0.8;
    }

    const windFactor = 0.65 + Math.min(2.6, this.currentWindMs * 0.12);
    if (this.stationRadome) this.stationRadome.rotation.y += dt * 0.35;
    if (this.stationTurbine) this.stationTurbine.rotation.z += dt * 2.8 * windFactor;
    if (this.stationFlag) {
      this.stationFlag.rotation.y =
        Math.sin(elapsedTime * (4.6 + windFactor * 2.1)) * (0.18 + Math.min(0.26, windFactor * 0.08));
    }

    // Wrap katabatic spindrift & snowfall smoothly around active camera
    const sAttr = this.spindriftGeo.attributes.position as THREE.BufferAttribute;
    const sArr = sAttr.array as Float32Array;
    const windX = Math.sin(this.currentWindDirRad) * this.currentWindMs * 0.95;
    const windZ = -Math.cos(this.currentWindDirRad) * this.currentWindMs * 0.95;
    const fallSpd = 1.6 + this.currentWindMs * 0.12;
    const span = 96;
    const half = span * 0.5;
    const bx = this.camera.position.x;
    const by = this.camera.position.y - 10;
    const bz = this.camera.position.z;
    for (let i = 0; i < this.spindriftCount; i++) {
      const sp = this.spindriftSpeeds[i];
      const i3 = i * 3;
      const ox = this.spindriftBaseOffsets[i3] + windX * elapsedTime * sp;
      const oy = this.spindriftBaseOffsets[i3 + 1] - fallSpd * elapsedTime * sp;
      const oz = this.spindriftBaseOffsets[i3 + 2] + windZ * elapsedTime * sp;
      sArr[i3] = bx + ((((ox % span) + span) % span) - half);
      sArr[i3 + 1] = by + ((((oy % 34) + 34) % 34));
      sArr[i3 + 2] = bz + ((((oz % span) + span) % span) - half);
    }
    sAttr.needsUpdate = true;
    if (this.twinOtter) {
      this.twinOtter.leftProp.rotation.z += dt * 16;
      this.twinOtter.rightProp.rotation.z -= dt * 16;
    }

    // Track directional sun shadow box around player (unique sun azimuth per chapter)
    const sunR = 102;
    this.sunLight.position.set(
      this.pos.x + Math.cos(this.sunAzimuthRad) * sunR,
      this.pos.y + 112,
      this.pos.z + Math.sin(this.sunAzimuthRad) * sunR
    );
    this.sunLight.target.position.copy(this.pos);

    // Compute next upcoming uncompleted mission task for live HUD guidance
    let rescuedDone = 0;
    let rescuedTotal = 0;
    let helpedDone = 0;
    let helpedTotal = 0;
    let goldDone = 0;
    let goldTotal = 0;
    let nextTask: ExpeditionTaskEntry | null = null;
    for (const t of this.missionTasks) {
      if (t.kind === 'rescue') {
        rescuedTotal++;
        if (t.completed) rescuedDone++;
      } else if (t.kind === 'help') {
        helpedTotal++;
        if (t.completed) helpedDone++;
      } else {
        goldTotal++;
        if (t.completed) goldDone++;
      }
      if (!t.completed && t.z >= this.pos.z - 12 && (!nextTask || t.z < nextTask.z)) {
        nextTask = t;
      }
    }
    const tasksDone = rescuedDone + helpedDone + goldDone;
    const tasksTotal = rescuedTotal + helpedTotal + goldTotal;
    const activeTaskDistM = nextTask
      ? Math.round(Math.hypot(nextTask.x - this.pos.x, nextTask.z - this.pos.z))
      : null;
    let activeTaskSide: 'left' | 'right' | 'ahead' | null = null;
    if (nextTask) {
      const dx = nextTask.x - this.pos.x;
      if (Math.abs(dx) < 8) activeTaskSide = 'ahead';
      else activeTaskSide = dx > 0 ? 'left' : 'right'; // Looking along +Z, +X is camera-left
    }

    // Mid-slope Ice Anomaly Portal animation & warp trigger
    if (this.anomalyGroup && this.anomalyRing) {
      this.anomalyRing.rotation.z += dt * 1.5;
      this.anomalyRing.rotation.y += dt * 0.55;
      const daXZ = Math.hypot(this.pos.x - this.anomalyCenter.x, this.pos.z - this.anomalyCenter.z);
      if (daXZ < 6.4 && !this.anomalyTriggered && this.vortexFallTimer <= 0) {
        this.anomalyTriggered = true;
        this.audio.playGateChime(8, true);
        this.audio.playRadioCrackle();
        this.triggerCallout(`ICE ANOMALY! WARPING TO ${this.anomalyTarget.label}`, 2.5);
        this.callbacks.onAnomalyWarp?.(this.anomalyTarget.stationId, this.anomalyTarget.label);
      }
    }

    // Easy-mode live hazard & quest preview ahead so players learn the track and stories
    let warning: string | null = null;
    if (this.difficultyMode === 'easy') {
      const nextCrev = this.crevasses.find((c) => !c.triggered && c.z > this.pos.z && c.z - this.pos.z < 92);
      const anomDistZ = this.anomalyCenter.z - this.pos.z;
      if (anomDistZ > 6 && anomDistZ < 95 && !this.anomalyTriggered) {
        warning = `Ice Anomaly (${Math.round(anomDistZ)}m) → Warp to ${this.anomalyTarget.label}`;
      } else if (nextCrev) {
        const sideHint = nextCrev.offsetX >= 0 ? 'Stay RIGHT on green lane or Jump' : 'Stay LEFT on green lane or Jump';
        warning = `Crevasse (${Math.round(nextCrev.z - this.pos.z)}m) · ${sideHint}`;
      } else if (nextTask && activeTaskDistM !== null && activeTaskDistM < 110) {
        const verb =
          nextTask.kind === 'rescue'
            ? 'Rescue Alpinist'
            : nextTask.kind === 'help'
              ? 'Help Relay Team'
              : 'Collect Gold Cache';
        warning = `${verb} (${activeTaskDistM}m ${activeTaskSide ?? 'ahead'}) · Follow glowing beacon!`;
      }
    }
    this.hazardWarning = warning;

    // Emit HUD telemetry at ~20 Hz
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05 || this.motionState === 'finished') {
      this.hudEmitAccum = 0;
      this.callbacks.onTelemetry({
        trackId: this.track.id,
        motionState: this.motionState,
        camMode: this.camMode,
        difficultyMode: this.difficultyMode,
        speedKmh: Math.round(speedKmh),
        verticalSpeedMs: Math.round(this.vel.y),
        aglM: Math.round(this.aglM * 10) / 10,
        cliffProximityM: Math.round(this.cliffProximityM * 10) / 10,
        proximityActive: this.proximityActive,
        progressPct: clamp((this.pos.z / this.track.lengthM) * 100, 0, 100),
        elapsedSec: this.elapsedSec,
        gatesHit: this.gatesHit,
        gatesTotal: this.gates.length,
        ringsHit: this.ringsHit,
        ringsTotal: this.rings.length,
        wingsuitSec: this.wingsuitSec,
        score: this.score,
        proximityScore: this.proximityScore,
        comboMult: this.comboMult,
        calloutText: this.calloutText,
        storyDispatch: this.storyDispatch,
        wildlifeNearby: this.wildlifeNearby,
        hazardWarning: this.hazardWarning,
        anomalyTargetLabel: this.anomalyTarget.label,
        factCard: this.factCard,
        crevasseHits: this.crevasseHits,
        penguinHits: this.penguinHits,
        eggsFound: this.eggsFound,
        eggsTotal: this.easterEggs.length,
        tasksDone,
        tasksTotal,
        activeTaskLabel: nextTask ? nextTask.label : tasksTotal > 0 ? 'Reach Station Finish!' : null,
        activeTaskKind: nextTask ? nextTask.kind : null,
        activeTaskDistM,
        activeTaskSide,
        rescuedDone,
        rescuedTotal,
        helpedDone,
        helpedTotal,
        goldDone,
        goldTotal,
        stopped: this.stopped || (this.speedMs < 0.8 && this.motionState === 'skiing'),
        finished: this.motionState === 'finished',
      });
    }
  }

  private updateVfx(dt: number, elapsedTime: number): void {
    // 1. Update Snow Particles
    for (let i = 0; i < this.particleCount; i++) {
      if (this.particleAge[i] < this.particleMaxAge[i]) {
        this.particleAge[i] += dt;
        this.particleVel[i * 3 + 1] -= 9.5 * dt;
        this.particlePositions[i * 3] += this.particleVel[i * 3] * dt;
        this.particlePositions[i * 3 + 1] += this.particleVel[i * 3 + 1] * dt;
        this.particlePositions[i * 3 + 2] += this.particleVel[i * 3 + 2] * dt;
      } else {
        this.particlePositions[i * 3 + 1] = -9999;
      }
    }
    (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 2. Wingtip Condensation Trails
    const showTrails = this.wingsuitOpen > 0.35;
    this.trailMat.opacity = showTrails ? (this.proximityActive ? 0.72 : 0.42) : 0;
    if (showTrails) {
      for (let i = this.trailLen - 1; i > 0; i--) {
        this.leftTrailPts[i * 3] = this.leftTrailPts[(i - 1) * 3];
        this.leftTrailPts[i * 3 + 1] = this.leftTrailPts[(i - 1) * 3 + 1];
        this.leftTrailPts[i * 3 + 2] = this.leftTrailPts[(i - 1) * 3 + 2];
        this.rightTrailPts[i * 3] = this.rightTrailPts[(i - 1) * 3];
        this.rightTrailPts[i * 3 + 1] = this.rightTrailPts[(i - 1) * 3 + 1];
        this.rightTrailPts[i * 3 + 2] = this.rightTrailPts[(i - 1) * 3 + 2];
      }
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      this.leftTrailPts[0] = this.pos.x - rx * 0.92;
      this.leftTrailPts[1] = this.pos.y + 0.7;
      this.leftTrailPts[2] = this.pos.z - rz * 0.92;
      this.rightTrailPts[0] = this.pos.x + rx * 0.92;
      this.rightTrailPts[1] = this.pos.y + 0.7;
      this.rightTrailPts[2] = this.pos.z + rz * 0.92;
      (this.leftTrailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.rightTrailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Velocity Wind Streaks rushing past the camera/explorer above 100 km/h
    const streakAlpha = clamp((this.speedMs - 26) / 26, 0, 1) * (this.motionState === 'wingsuit' ? 0.58 : 0.25);
    this.streakMat.opacity = streakAlpha;
    if (streakAlpha > 0.02) {
      const fx = Math.sin(this.yaw);
      const fz = Math.cos(this.yaw);
      for (let i = 0; i < this.streakCount; i++) {
        const seed = (i * 1.71 + elapsedTime * 2.4) % 1;
        const angle = i * 2.39996;
        const rad = 2.6 + (i % 5) * 1.4;
        const ahead = (1 - seed) * 28 - 4;
        const ox = this.pos.x + fx * ahead + Math.cos(angle) * rad;
        const oy = this.pos.y + 1.8 + Math.sin(angle) * (rad * 0.75);
        const oz = this.pos.z + fz * ahead + Math.sin(angle) * 1.4;

        this.streakPositions[i * 6 + 0] = ox;
        this.streakPositions[i * 6 + 1] = oy;
        this.streakPositions[i * 6 + 2] = oz;
        this.streakPositions[i * 6 + 3] = ox - fx * 3.8;
        this.streakPositions[i * 6 + 4] = oy;
        this.streakPositions[i * 6 + 5] = oz - fz * 3.8;
      }
      (this.streakGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    // Dramatic vertical freefall camera inside the Ice → Dirt → Bermuda Vortex Tunnel!
    if (this.vortexFallTimer > 0) {
      const progress = clamp(1 - this.vortexFallTimer / this.vortexFallDuration, 0, 1);
      const tunnelBaseY = this.vortexCenter.y - 120;
      const camY = tunnelBaseY + THREE.MathUtils.lerp(45, -34, progress);
      const wobbleX = Math.sin(this.elapsedSec * 7.5) * 1.35;
      const wobbleZ = Math.cos(this.elapsedSec * 6.2) * 1.35;
      this.camera.position.set(
        this.vortexCenter.x + wobbleX,
        camY,
        this.vortexCenter.z + wobbleZ
      );
      this.camera.lookAt(this.vortexCenter.x, tunnelBaseY - 62, this.vortexCenter.z);
      this.camera.rotateZ(progress * Math.PI * 3.0);
      const targetTunnelFov = 78 + progress * 28;
      this.camFov = THREE.MathUtils.lerp(this.camFov, targetTunnelFov, dt * 6);
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
      return;
    }

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);

    // Dynamic velocity-reactive FOV widening (intense close-wall proximity speed sensation!)
    const speedRatio = clamp((this.speedMs - 20) / 40, 0, 1);
    const targetFov =
      this.camMode === 'visor'
        ? 68 + speedRatio * 18
        : this.motionState === 'wingsuit'
          ? 60 + speedRatio * 18 + (this.proximityActive ? 4 : 0)
          : 55 + speedRatio * 14;
    this.camFov = THREE.MathUtils.lerp(this.camFov, targetFov, dt * 5);
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.camMode === 'visor') {
      // First-person helmet visor cam
      desiredPos.set(
        this.pos.x + fwdX * 0.35,
        this.pos.y + (this.wingsuitOpen > 0.4 ? 1.05 : 1.72),
        this.pos.z + fwdZ * 0.35
      );
      desiredLook.set(
        this.pos.x + fwdX * 26,
        this.pos.y + (this.motionState === 'wingsuit' ? -4.5 : -2.2),
        this.pos.z + fwdZ * 26
      );
    } else if (this.camMode === 'cinematic') {
      // Sweeping low-angle action chase
      const side = Math.sin(this.elapsedSec * 0.45) * 4.5;
      desiredPos.set(
        this.pos.x - fwdX * 8.5 + side,
        this.pos.y + 3.2,
        this.pos.z - fwdZ * 8.5
      );
      desiredLook.set(this.pos.x + fwdX * 14, this.pos.y + 0.6, this.pos.z + fwdZ * 14);
    } else {
      // Tight Proximity Chase Camera: low behind shoulders so terrain & canyon walls rush past!
      const dist = this.motionState === 'wingsuit' ? 5.6 : 6.4;
      const height = this.motionState === 'wingsuit' ? 2.15 : 2.75;
      desiredPos.set(this.pos.x - fwdX * dist, this.pos.y + height, this.pos.z - fwdZ * dist);
      desiredLook.set(
        this.pos.x + fwdX * 18,
        this.pos.y + (this.motionState === 'wingsuit' ? -2.2 : 0.6),
        this.pos.z + fwdZ * 18
      );
    }

    // Clamp chase camera smoothly above snow/canyon bed
    const camGround = this.terrainHeightAt(desiredPos.x, desiredPos.z);
    if (desiredPos.y < camGround + 1.1 && this.camMode !== 'visor') {
      desiredPos.y = camGround + 1.1;
    }

    // Apply manual drag look-around offset when stopped or dragging
    if (Math.abs(this.lookYawOffset) > 0.002 || Math.abs(this.lookPitchOffset) > 0.002) {
      const lookYaw = this.yaw + this.lookYawOffset;
      const lx = Math.sin(lookYaw);
      const lz = Math.cos(lookYaw);
      if (this.camMode === 'visor') {
        desiredPos.set(
          this.pos.x + lx * 0.35,
          this.pos.y + (this.wingsuitOpen > 0.4 ? 1.05 : 1.72),
          this.pos.z + lz * 0.35
        );
        desiredLook.set(
          this.pos.x + lx * 26,
          this.pos.y + 1.5 + Math.sin(this.lookPitchOffset) * 22,
          this.pos.z + lz * 26
        );
      } else {
        const orbitDist = 6.2;
        desiredPos.set(
          this.pos.x - lx * orbitDist,
          this.pos.y + 2.65 - Math.sin(this.lookPitchOffset) * 2.4,
          this.pos.z - lz * orbitDist
        );
        const cg = this.terrainHeightAt(desiredPos.x, desiredPos.z);
        if (desiredPos.y < cg + 1.0) desiredPos.y = cg + 1.0;
        desiredLook.set(
          this.pos.x + lx * 14,
          this.pos.y + 1.15 + Math.sin(this.lookPitchOffset) * 9.5,
          this.pos.z + lz * 14
        );
      }
    }

    if (!this.camInitialized) {
      this.camPos.copy(desiredPos);
      this.camLook.copy(desiredLook);
      this.camInitialized = true;
    } else {
      const alpha = this.camMode === 'visor' || this.isLookDragging ? 1 : 1 - Math.exp(-14 * dt);
      this.camPos.lerp(desiredPos, alpha);
      this.camLook.lerp(desiredLook, alpha);
    }

    // Subtle proximity airframe vibration when skimming inches off terrain/rock!
    if (this.proximityActive && this.motionState === 'wingsuit') {
      const jitter = 0.055;
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * jitter,
        this.camPos.y + (Math.random() - 0.5) * jitter,
        this.camPos.z
      );
    } else {
      this.camera.position.copy(this.camPos);
    }

    this.camera.lookAt(this.camLook);

    // Subtle horizon roll banking during carves & wingsuit turns!
    this.camera.rotateZ(-this.roll * (this.camMode === 'visor' ? 0.42 : 0.24));
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleLookPointerDown);
    window.removeEventListener('pointermove', this.handleLookPointerMove);
    window.removeEventListener('pointerup', this.handleLookPointerUp);
    window.removeEventListener('pointercancel', this.handleLookPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    if (this.pendingFence && this.gl2) {
      this.gl2.deleteSync(this.pendingFence);
      this.pendingFence = null;
    }

    for (const d of this.disposables) {
      d.dispose();
    }
    this.pmremTarget.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
