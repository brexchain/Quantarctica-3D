import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { sampleTerrain } from '../data/antarcticaData';
import { latLonToXZ } from '../data/polarMath';
import { isSoftwareWebGL } from '../utils/webglInfo';
import {
  buildRegionalStations,
  createConcentricRangeRings,
  createExplorerAvatar,
  createHotspotSkyDome,
  createRegionalStationMarker,
  createSurveyBeacon,
  createWavingFlagMesh,
  fbm2D,
  HotspotAudio,
  type ExplorerAvatarRig,
  type HotspotAtmosphere,
  type HotspotCallbacks,
  type HotspotCamMode,
  type HotspotController,
  type HotspotInputState,
  type HotspotLandmarkDef,
  type HotspotNeighborStation,
  type ProjectedHotspotNeighborPin,
  type ProjectedHotspotPin,
  type SurveyBeaconObj,
} from './hotspotShared';
import { createRegionalProjection } from './polarOceanAndRegion';

export const VOSTOK_ORIGIN_LAT = -77.5;
export const VOSTOK_ORIGIN_LON = 106.85;
export const VOSTOK_SCALE_M_PER_UNIT = 120;

export type VostokLandmarkId =
  | 'station'
  | 'drill'
  | 'strata'
  | 'accretion'
  | 'lake'
  | 'aurora';

// Top surface sits around y = +26 (3,488 m), accretion ice at y = -4, Lake Vostok surface at y = -12, bedrock at y = -22
export const VOSTOK_SURFACE_Y = 26;

export const VOSTOK_LANDMARKS: HotspotLandmarkDef<VostokLandmarkId>[] = [
  {
    id: 'station',
    shortLabel: 'Vostok Base',
    title: 'Vostok Station (-89.2°C)',
    subtitle: '3,488 m elevation · Coldest temperature ever recorded on Earth',
    story:
      'Perched atop nearly 4 km of solid Antarctic ice, Russia’s Vostok Station endures polar night temperatures plunging to -89.2°C. Elevated modules ride above drifting wind-carved sastrugi.',
    x: -18,
    y: VOSTOK_SURFACE_Y,
    z: -4,
    surveyTask: true,
    spawnYaw: -0.4,
    realElevationM: 3488,
    country: 'Russia',
    yearBuilt: '1957',
    droneDist: 52,
    dronePitch: 0.42,
    droneYaw: -0.35,
  },
  {
    id: 'drill',
    shortLabel: '5G Drill Rig',
    title: '5G Ice-Core Borehole Rig',
    subtitle: '3,769 m deep · 420,000 years of atmospheric climate history',
    story:
      'Drilling directly through the East Antarctic Ice Sheet revealed four complete glacial cycles of CO₂ and methane bubbles trapped in ancient snow before breaking through to the lake ceiling.',
    x: 0,
    y: VOSTOK_SURFACE_Y,
    z: 2,
    surveyTask: true,
    spawnYaw: 0.35,
    realElevationM: 3488,
    country: 'Russia',
    yearBuilt: '1990',
    droneDist: 44,
    dronePitch: 0.38,
    droneYaw: 0.25,
  },
  {
    id: 'strata',
    shortLabel: 'Ice Strata',
    title: '4 km Stratified Ice Wall',
    subtitle: 'Compressed firn → sky blue 120 kyr → indigo 420 kyr glacier',
    story:
      'This cutaway slices straight through 3.7 km of compressed snowfall. Watch white surface firn darken into cobalt-blue crystal ice bearing volcanic ash horizons from ancient eruptions.',
    x: 0,
    y: 10,
    z: 48,
    surveyTask: true,
    spawnYaw: 0,
    realElevationM: 1800,
    droneDist: 62,
    dronePitch: 0.18,
    droneYaw: 0.16,
  },
  {
    id: 'accretion',
    shortLabel: 'Accretion Ice',
    title: 'Accretion Ice Boundary',
    subtitle: 'Refrozen lake roof · Pale-amber mineral crystal ceiling',
    story:
      'At the underside of the glacier, pressurized liquid water slowly refreezes upward onto the ice base, forming glowing amber-tinted accretion ice stalactites sealing the lake for 15 million years.',
    x: 10,
    y: -3.8,
    z: 42,
    surveyTask: true,
    spawnYaw: 0,
    realElevationM: -260,
    droneDist: 56,
    dronePitch: 0.16,
    droneYaw: 0.3,
  },
  {
    id: 'lake',
    shortLabel: 'Subglacial Lake',
    title: 'Subglacial Lake Vostok',
    subtitle: '15,690 km² ancient hidden sea · 4 km beneath the surface',
    story:
      'Kept liquid by geothermal heat and crushing ice pressure, Lake Vostok is one of Earth’s largest freshwater lakes. Isolated from sunlight since the Miocene, it serves as an analog for Europa’s ocean.',
    x: -6,
    y: -12.5,
    z: 24,
    surveyTask: true,
    spawnYaw: 0.15,
    realElevationM: -700,
    droneDist: 64,
    dronePitch: 0.2,
    droneYaw: -0.22,
  },
  {
    id: 'aurora',
    shortLabel: 'Full Cutaway',
    title: 'Aurora & 4 km Cutaway',
    subtitle: 'Wide museum view · Polar plateau down to Precambrian bedrock',
    story:
      'Step back to see the entire geological sandwich: shimmering Aurora Australis curtains above Vostok’s drill rig, 4 km of stratified glacial ice, and the glowing subglacial lake below.',
    x: 0,
    y: 4,
    z: 8,
    surveyTask: false,
    spawnYaw: 0,
    realElevationM: 0,
    droneDist: 175,
    dronePitch: 0.26,
    droneYaw: 0.42,
  },
];

const VOSTOK_REGION_PROJ = createRegionalProjection(VOSTOK_ORIGIN_LAT, VOSTOK_ORIGIN_LON, 86);
// Vostok's real terrain height in Polar Atlas coordinates (used to anchor the plateau seamlessly at VOSTOK_SURFACE_Y)
const VOSTOK_REF_SAMPLE = (() => {
  const [rx, rz] = latLonToXZ(VOSTOK_ORIGIN_LAT, VOSTOK_ORIGIN_LON);
  return sampleTerrain(rx, rz);
})();
const VOSTOK_REF_ELEV_M = Math.max(2600, VOSTOK_REF_SAMPLE.iceSurfaceM);

function smoothstep(e0: number, e1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Samples the real East Antarctic Ice Sheet elevation around Vostok so the local 4 km cutaway
 * sits flush inside a vast sloping continental snow plateau (Dome A higher inland, Dome C / coast lower).
 */
function sampleVostokRegionalData(x: number, z: number): { y: number; isLand: boolean; isIceShelf: boolean; elevM: number } {
  const geo = VOSTOK_REGION_PROJ.unproject(x, z);
  const [ax, az] = latLonToXZ(geo.lat, geo.lon);
  const sample = sampleTerrain(ax, az);

  // Keep coastal/shelf regions below the interior dome, ocean well below y = 0
  if (!sample.isLand && !sample.isIceShelf) {
    return {
      y: THREE.MathUtils.clamp(-26 + sample.bathymetryM * 0.002, -34, -22),
      isLand: false,
      isIceShelf: false,
      elevM: sample.bathymetryM,
    };
  }
  if (sample.isIceShelf) {
    return { y: -14, isLand: false, isIceShelf: true, elevM: sample.iceSurfaceM };
  }
  // Anchor Vostok (~3,488 m) right at VOSTOK_SURFACE_Y (26), scaling Dome A (~4,050 m) higher & coast lower
  const deltaM = sample.iceSurfaceM - VOSTOK_REF_ELEV_M;
  const micro = (fbm2D(x * 0.008 + 1.4, z * 0.008 - 2.2, 3) - 0.5) * 2.2;
  const mappedY = THREE.MathUtils.clamp(VOSTOK_SURFACE_Y + deltaM * 0.015 + micro, -6, 48);
  return { y: mappedY, isLand: true, isIceShelf: false, elevM: sample.iceSurfaceM };
}

export const VOSTOK_NEIGHBOR_STATIONS: HotspotNeighborStation[] = buildRegionalStations(
  VOSTOK_ORIGIN_LAT,
  VOSTOK_ORIGIN_LON,
  [
    { id: 'concordia', regionGroup: 'Dome C Interior', elevY: 24, sceneR: 176 },
    { id: 'kunlun', regionGroup: 'Dome A Ridge', elevY: 36, sceneR: 214 },
    { id: 'casey', regionGroup: 'Wilkes Land', elevY: 2, sceneR: 295 },
    { id: 'taishan', regionGroup: 'Princess Elizabeth', elevY: 22, sceneR: 268 },
    { id: 'mirny', regionGroup: 'East Antarctica', elevY: 1, sceneR: 318 },
    { id: 'south-pole', regionGroup: 'South Pole', elevY: 19, sceneR: 298 },
    { id: 'dumont', regionGroup: 'Adélie Coast', elevY: 1 },
    { id: 'davis', regionGroup: 'Prydz Bay', elevY: 1, dBearing: -8 },
    { id: 'zhongshan', regionGroup: 'Prydz Bay', elevY: 1, dBearing: 4 },
    { id: 'progress', regionGroup: 'Prydz Bay', elevY: 1, dBearing: 12 },
    { id: 'bharati', regionGroup: 'Prydz Bay', elevY: 1, dBearing: -15 },
    { id: 'law-racovita', regionGroup: 'Prydz Bay', elevY: 1, dBearing: 20 },
    { id: 'dome-fuji', regionGroup: 'Queen Maud Land', elevY: 32 },
    { id: 'mawson', regionGroup: 'Mac. Robertson Land', elevY: 1 },
    { id: 'syowa', regionGroup: 'Enderby Land', elevY: 1 },
    { id: 'qinling', regionGroup: 'Ross Sea Coast', elevY: 1 },
    { id: 'mcmurdo', regionGroup: 'Ross Island', elevY: 1 },
    { id: 'princess-elisabeth', regionGroup: 'Queen Maud Land', elevY: 14 },
    { id: 'kohnen', regionGroup: 'Queen Maud Land', elevY: 22 },
    { id: 'siple-dome', regionGroup: 'West Antarctica', elevY: 10 },
  ],
  182,
  615
).map((ns) => {
  // Snap every regional station directly onto the real East Antarctic snow-sheet height
  const sampled = sampleVostokRegionalData(ns.x, ns.z);
  return {
    ...ns,
    elevY: Math.max(-12, sampled.y),
  };
});

/** Sastrugi wind-carved snow height on the top surface of the Vostok cutaway block, matching the Atlas Dome A -> Dome C slope. */
export function vostokSurfaceYAt(x: number, z: number): number {
  const sastrugi = Math.sin(x * 0.14 + z * 0.08) * 0.52 + (fbm2D(x * 0.06, z * 0.06, 3) - 0.5) * 1.25;
  // Subtle true continental slope rising toward Dome A (WSW) and falling gently toward the Wilkes/coast flank (NE)
  const slope = -x * 0.018 + z * 0.006;
  // Gently flatten under Vostok Station & 5G drill rig
  const dSt = Math.hypot(x + 18, z + 4);
  const dDr = Math.hypot(x, z - 2);
  const flatW = Math.max(smoothstep(14, 6, dSt), smoothstep(10, 4, dDr));
  return VOSTOK_SURFACE_Y + THREE.MathUtils.lerp(sastrugi + slope, slope * 0.25, flatW);
}

function createIceStrataTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grd = ctx.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0.0, '#f4f9fd'); // Surface snow / firn
    grd.addColorStop(0.12, '#cce6f7'); // 20 kyr ice
    grd.addColorStop(0.32, '#6cb4e8'); // 120 kyr blue ice
    grd.addColorStop(0.58, '#2b6cb0'); // 250 kyr sapphire
    grd.addColorStop(0.84, '#1e3a8a'); // 420 kyr ancient cobalt-indigo
    grd.addColorStop(0.93, '#3b5998'); // Deep compressed zone
    grd.addColorStop(1.0, '#d9b46d'); // Accretion ice boundary
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle undulating pale volcanic ash & climate-cycle horizons
    for (let i = 0; i < 28; i++) {
      const yBase = 16 + i * 8.2;
      ctx.strokeStyle =
        i % 5 === 0
          ? 'rgba(226, 244, 255, 0.38)'
          : i === 26
            ? 'rgba(255, 224, 130, 0.45)'
            : 'rgba(14, 30, 62, 0.22)';
      ctx.lineWidth = i % 5 === 0 ? 2 : 1.1;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 16) {
        const yy = yBase + Math.sin(x * 0.02 + i * 1.1) * 3.2;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export class LakeVostokController implements HotspotController {
  private container: HTMLElement;
  private callbacks: HotspotCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sky: ReturnType<typeof createHotspotSkyDome>;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private lakeLight: THREE.PointLight;
  private fog: THREE.FogExp2;
  private avatar: ExplorerAvatarRig;
  private audio = new HotspotAudio();
  private surveyBeacons: SurveyBeaconObj[] = [];
  private flags: THREE.Mesh[] = [];
  private auroraMat!: THREE.ShaderMaterial;
  private auroraGroup!: THREE.Group;
  private lakeMesh!: THREE.Mesh;
  private drillProbe!: THREE.Mesh;
  private subProbe!: THREE.Group;
  private plumes: Array<{ mesh: THREE.Mesh; basePos: THREE.Vector3; speed: number; phase: number }> = [];
  private plateauMat!: THREE.MeshStandardMaterial;
  private disposables: Array<{ dispose: () => void }> = [];

  private camMode: HotspotCamMode = 'drone';
  private atmosphere: HotspotAtmosphere = 'twilight';
  private input: HotspotInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
  };

  private playerPos = new THREE.Vector3(-18, VOSTOK_SURFACE_Y, -4);
  private yaw = -0.4;
  private pitch = -0.14;
  private droneTarget = new THREE.Vector3(0, 4, 8);
  private droneDist = 175;
  private droneYaw = 0.42;
  private dronePitch = 0.24;
  private droneGoalTarget: THREE.Vector3 | null = null;
  private droneGoalDist: number | null = null;
  private droneGoalYaw: number | null = null;
  private droneGoalPitch: number | null = null;

  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private completedSet = new Set<string>();
  private justCompletedTitle: string | null = null;
  private justCompletedTimer = 0;
  private zoomOutDispatched = false;
  private disposed = false;
  private rafId = 0;
  private lastTime = performance.now();
  private simTime = 0;
  private lastTelemetryTime = 0;
  private projVec = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: HotspotCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const sw = isSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !sw,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, sw ? 1 : 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !sw;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#0c1b33', 0.0018);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = env.texture;
    this.disposables.push(env, pmrem);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.3, 3200);
    this.sky = createHotspotSkyDome(1580);
    this.scene.add(this.sky.mesh);

    this.hemiLight = new THREE.HemisphereLight('#b6d4ff', '#164e63', 1.0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#d6e8ff', 1.75);
    this.sunLight.position.set(110, 130, 95);
    this.sunLight.castShadow = !sw;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.camera.left = -100;
    this.sunLight.shadow.camera.right = 100;
    this.sunLight.shadow.camera.top = 100;
    this.sunLight.shadow.camera.bottom = -100;
    this.scene.add(this.sunLight);

    // Bioluminescent subglacial lake under-glow
    this.lakeLight = new THREE.PointLight('#22d3ee', 46, 130, 1.3);
    this.lakeLight.position.set(0, -10.5, 22);
    this.scene.add(this.lakeLight);

    this.buildCutawayIceBlock();
    this.buildSubglacialLakeAndBedrock();
    this.buildVostokStationAndDrillRig();
    this.buildAuroraCurtains();
    this.buildSurveyBeacons();
    this.buildRegionalContext();

    this.avatar = createExplorerAvatar('#dc2626');
    this.avatar.root.position.copy(this.playerPos);
    this.scene.add(this.avatar.root);

    // Open in dramatic Twilight/Aurora mode to showcase both the Aurora and glowing 4 km cutaway!
    this.setAtmosphere('twilight');
    this.attachEvents();
    this.updateCamera(1);
    this.emitTelemetry(true);
    this.scheduleNext();
  }

  private buildCutawayIceBlock(): void {
    const w = 132;
    const d = 104;
    const iceTop = VOSTOK_SURFACE_Y;
    const iceBottom = -4.0;
    const iceH = iceTop - iceBottom; // 30 units representing ~3.75 km solid glacier

    // Top sculpted wind-carved sastrugi plateau surface
    const topGeom = new THREE.PlaneGeometry(w, d, 56, 44);
    topGeom.rotateX(-Math.PI / 2);
    const tPos = topGeom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      tPos.setY(i, vostokSurfaceYAt(tPos.getX(i), tPos.getZ(i)));
    }
    topGeom.computeVertexNormals();
    const topMat = new THREE.MeshStandardMaterial({
      color: '#eaf3fb',
      roughness: 0.72,
      metalness: 0.05,
    });
    const topMesh = new THREE.Mesh(topGeom, topMat);
    topMesh.receiveShadow = true;
    topMesh.castShadow = true;
    this.scene.add(topMesh);
    this.disposables.push(topGeom, topMat);

    // Stratified translucent 4 km ice wall box (open bottom glow above lake)
    const strataTex = createIceStrataTexture();
    const sideMat = new THREE.MeshStandardMaterial({
      map: strataTex,
      roughness: 0.32,
      metalness: 0.14,
      transparent: true,
      opacity: 0.9,
      emissive: new THREE.Color('#0ea5e9'),
      emissiveIntensity: 0.16,
    });
    const bottomCapMat = new THREE.MeshStandardMaterial({
      color: '#d9b46d',
      emissive: '#0891b2',
      emissiveIntensity: 0.25,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });

    const iceWalls = new THREE.Mesh(
      new THREE.BoxGeometry(w, iceH, d),
      [sideMat, sideMat, sideMat, bottomCapMat, sideMat, sideMat]
    );
    iceWalls.position.set(0, iceBottom + iceH / 2 - 0.15, 0);
    // Keep front-lower cutaway lip open slightly so you can peer right inside the cavern
    iceWalls.receiveShadow = true;
    this.scene.add(iceWalls);
    this.disposables.push(strataTex, sideMat, bottomCapMat);

    // Glowing accretion-ice crystal rim lining the underside of the ice sheet
    const stalGeom = new THREE.ConeGeometry(1.15, 4.4, 6);
    const stalMat = new THREE.MeshStandardMaterial({
      color: '#fde68a',
      emissive: '#38bdf8',
      emissiveIntensity: 0.48,
      transparent: true,
      opacity: 0.78,
      roughness: 0.18,
    });
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(stalGeom, stalMat);
      m.rotation.x = Math.PI;
      const sx = -56 + (i / 23) * 112 + (Math.random() - 0.5) * 3;
      const sz = i % 2 === 0 ? 50.5 : 46 - Math.random() * 8;
      m.position.set(sx, iceBottom - 1.8 - Math.random() * 1.4, sz);
      const s = 0.65 + Math.random() * 0.9;
      m.scale.set(s, 0.8 + Math.random() * 0.9, s);
      this.scene.add(m);
    }
    this.disposables.push(stalGeom, stalMat);

    // Glowing 5G borehole laser shaft descending straight down on the front cutaway plane!
    const shaftGeom = new THREE.CylinderGeometry(0.45, 0.45, iceH + 7, 12);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.62,
    });
    const shaft = new THREE.Mesh(shaftGeom, shaftMat);
    shaft.position.set(0, iceBottom + iceH / 2 - 2.5, 49.5);
    this.scene.add(shaft);

    // Descending melt probe capsule moving softly up/down inside the borehole
    this.drillProbe = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.95, 2.2, 6, 12),
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#f59e0b',
        emissiveIntensity: 1.4,
        metalness: 0.5,
        roughness: 0.25,
      })
    );
    this.drillProbe.position.set(0, 8, 49.8);
    this.scene.add(this.drillProbe);
    this.disposables.push(shaftGeom, shaftMat);
  }

  private buildSubglacialLakeAndBedrock(): void {
    const w = 132;
    const d = 104;

    // Luminous ancient liquid Lake Vostok slab floating between y = -13 and y = -11
    const lakeGeom = new THREE.PlaneGeometry(w - 2, d - 2, 32, 24);
    lakeGeom.rotateX(-Math.PI / 2);
    const lakeMat = new THREE.MeshStandardMaterial({
      color: '#06b6d4',
      emissive: '#0891b2',
      emissiveIntensity: 1.15,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    this.lakeMesh = new THREE.Mesh(lakeGeom, lakeMat);
    this.lakeMesh.position.set(0, -12.2, 0);
    this.scene.add(this.lakeMesh);

    // Deep water volume band visible on cutaway sides
    const volMat = new THREE.MeshStandardMaterial({
      color: '#0369a1',
      emissive: '#0e7490',
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0.78,
      roughness: 0.2,
    });
    const volBox = new THREE.Mesh(new THREE.BoxGeometry(w - 2, 6.2, d - 2), volMat);
    volBox.position.set(0, -15.4, 0);
    this.scene.add(volBox);

    // Dark Precambrian bedrock basin base
    const bedMat = new THREE.MeshStandardMaterial({
      color: '#292524',
      roughness: 0.94,
      metalness: 0.06,
    });
    const bedrock = new THREE.Mesh(new THREE.BoxGeometry(w + 4, 8, d + 4), bedMat);
    bedrock.position.set(0, -22.2, 0);
    bedrock.receiveShadow = true;
    this.scene.add(bedrock);

    // Side bedrock columns framing the underground cavern left/right/back
    for (const [px, pz, pw, pd] of [
      [-64.5, 0, 7, d],
      [64.5, 0, 7, d],
      [0, -50.5, w, 7],
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(pw, 16, pd), bedMat);
      col.position.set(px, -11.8, pz);
      this.scene.add(col);
    }

    // Hydrothermal mineral plumes rising gently through the liquid lake
    const pGeom = new THREE.SphereGeometry(1.1, 8, 8);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#a5f3fc',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(pGeom, pMat);
      const basePos = new THREE.Vector3(-42 + i * 7.6, -18.2, 46 - (i % 3) * 14);
      m.position.copy(basePos);
      this.scene.add(m);
      this.plumes.push({
        mesh: m,
        basePos,
        speed: 0.16 + Math.random() * 0.12,
        phase: Math.random(),
      });
    }

    // Glowing autonomous subglacial explorer probe drifting beneath the ice ceiling
    this.subProbe = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.9, 2.4, 6, 10),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#fbbf24',
        emissiveIntensity: 0.7,
        metalness: 0.45,
        roughness: 0.25,
      })
    );
    hull.rotation.z = Math.PI / 2;
    this.subProbe.add(hull);
    const headlight = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
    );
    headlight.position.set(2.1, 0, 0);
    this.subProbe.add(headlight);
    this.subProbe.position.set(-14, -10.5, 42);
    this.scene.add(this.subProbe);

    this.disposables.push(lakeGeom, lakeMat, volMat, bedMat, pGeom, pMat);
  }

  private buildVostokStationAndDrillRig(): void {
    // Vostok Station elevated bright red/white/blue modules on stilts
    const st = new THREE.Group();
    st.position.set(-18, VOSTOK_SURFACE_Y, -4);

    const addModule = (x: number, z: number, w: number, h: number, d: number, color: string) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.48 })
      );
      m.position.set(x, 1.3 + h / 2, z);
      m.castShadow = true;
      st.add(m);
      // Stilts
      const stiltMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6 });
      for (const sx of [-w * 0.36, w * 0.36]) {
        for (const sz of [-d * 0.34, d * 0.34]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.4, 6), stiltMat);
          leg.position.set(x + sx, 0.7, z + sz);
          st.add(leg);
        }
      }
    };

    addModule(0, 0, 12.6, 2.8, 4.2, '#e2e8f0'); // Main modern Vostok block
    addModule(-7.2, 4.6, 6.4, 2.4, 3.2, '#dc2626'); // Classic red module
    addModule(7.6, -4.4, 6.0, 2.4, 3.2, '#2563eb'); // Blue lab module
    addModule(-1.4, 6.4, 4.8, 2.0, 2.8, '#f59e0b'); // Powerhouse

    // Warm lit window band
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(10.8, 0.42, 0.15),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    win.position.set(0, 2.9, 2.15);
    st.add(win);

    // Russian waving flag
    const flag = createWavingFlagMesh(['#f8fafc', '#2563eb', '#dc2626']);
    flag.position.set(-4.5, 0, -5.8);
    const cloth = flag.getObjectByName('flag-cloth') as THREE.Mesh | undefined;
    if (cloth) this.flags.push(cloth);
    st.add(flag);

    // Historic -89.2°C weather mast beacon
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.24, 12, 6),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7 })
    );
    mast.position.set(10.5, 6, 4.5);
    st.add(mast);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    beacon.position.set(10.5, 12.3, 4.5);
    st.add(beacon);

    this.scene.add(st);

    // 5G Ice-Core Drill Rig Tower directly over borehole axis
    const rig = new THREE.Group();
    rig.position.set(0, VOSTOK_SURFACE_Y, 2);
    const rigBase = new THREE.Mesh(
      new THREE.BoxGeometry(9.2, 3.2, 6.4),
      new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.45 })
    );
    rigBase.position.y = 1.6;
    rigBase.castShadow = true;
    rig.add(rigBase);

    const derrick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 2.4, 14.5, 4),
      new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.45, roughness: 0.35 })
    );
    derrick.rotation.y = Math.PI / 4;
    derrick.position.y = 10.2;
    derrick.castShadow = true;
    rig.add(derrick);

    const topGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    topGlow.position.y = 17.8;
    rig.add(topGlow);

    // Tracked polar snowcat parked beside rig
    const cat = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.8, 4.4),
      new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.55 })
    );
    cat.position.set(9.4, 1.1, 3.2);
    cat.castShadow = true;
    rig.add(cat);

    this.scene.add(rig);
  }

  private buildAuroraCurtains(): void {
    this.auroraGroup = new THREE.Group();
    this.auroraMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.58 },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.z += sin(uv.x * 9.0 + uTime * 0.55) * 18.0 + cos(uv.x * 4.5 - uTime * 0.35) * 9.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float vert = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.2, vUv.y);
          float shimmer = 0.55 + 0.45 * sin(vUv.x * 26.0 + uTime * 1.1) * sin(vUv.x * 11.0 - uTime * 0.7);
          vec3 col = mix(vec3(0.08, 0.96, 0.62), vec3(0.56, 0.24, 0.95), smoothstep(0.35, 0.92, vUv.y));
          float alpha = vert * shimmer * uOpacity * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    for (const [yOff, zOff, w, rotY] of [
      [84, -105, 340, 0.12],
      [96, -155, 380, -0.18],
    ]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 56, 48, 4), this.auroraMat);
      m.position.set(0, yOff, zOff);
      m.rotation.y = rotY;
      this.auroraGroup.add(m);
    }
    this.scene.add(this.auroraGroup);
    this.disposables.push(this.auroraMat);
  }

  private buildSurveyBeacons(): void {
    for (const lm of VOSTOK_LANDMARKS) {
      if (!lm.surveyTask) continue;
      const y = lm.y ?? VOSTOK_SURFACE_Y;
      const b = createSurveyBeacon(lm.id, lm.x, y, lm.z, '#22d3ee', '#06b6d4');
      this.scene.add(b.group);
      this.surveyBeacons.push(b);
    }
  }

  private buildRegionalContext(): void {
    // Continuous real-data East Antarctic Ice Sheet surrounding Vostok (no fake water under the station!).
    // Left, back, and right stay high and flush at VOSTOK_SURFACE_Y (~3,488 m) matching the Polar Atlas snow slope;
    // ONLY the front (+Z) cutaway viewing trench slopes down so you can look straight into the 4 km ice wall & subglacial lake.
    const span = 1800;
    const segs = 128;
    const pGeom = new THREE.PlaneGeometry(span, span, segs, segs);
    pGeom.rotateX(-Math.PI / 2);
    const pos = pGeom.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);

      // Inside the central 132 × 104 cutaway block footprint: push down under the bedrock basin so the block sits cleanly
      const inBlockX = Math.max(0, 66.5 - Math.abs(x));
      const inBlockZ = Math.max(0, 52.5 - Math.abs(z));
      const insideBlock = inBlockX > 0 && inBlockZ > 0;

      // Front viewing trench (+Z side of cutaway): gently ramp down into an excavated geological amphitheater
      const trenchX = 1 - smoothstep(56, 118, Math.abs(x));
      const trenchZ = smoothstep(46, 72, z) * (1 - smoothstep(126, 225, z));
      const trenchWeight = trenchX * trenchZ;

      const reg = sampleVostokRegionalData(x, z);
      // Seamlessly blend the inner snow edge (r < 175) straight to vostokSurfaceYAt so there is zero cliff or gap
      const nearBlend = 1 - smoothstep(78, 195, r);
      const baseSnowY = THREE.MathUtils.lerp(reg.y, vostokSurfaceYAt(x, z), nearBlend);

      let y = baseSnowY;
      if (insideBlock) {
        y = -27.0;
      } else if (trenchWeight > 0.001) {
        // Carve down in front of the +Z cross-section wall so the camera always sees the 4 km ice strata & lake
        y = THREE.MathUtils.lerp(y, -26.5, trenchWeight);
      }
      pos.setY(i, y);

      if (insideBlock || (trenchWeight > 0.55 && reg.isLand)) {
        // Excavated bedrock viewing trench floor beneath the ice sheet
        c.set('#2c323b');
      } else if (!reg.isLand && !reg.isIceShelf) {
        // Distant Southern Ocean seabed far past the real Antarctic coastline (~1,250+ km away)
        c.set('#0c223c');
      } else if (reg.isIceShelf) {
        c.set('#b8d7ee');
      } else {
        // Pure continuous East Antarctic snow & ice plateau (higher ridges brighter crisp white-blue)
        const hT = THREE.MathUtils.clamp((y + 6) / 48, 0, 1);
        c.set('#b7d0e6').lerp(new THREE.Color('#f4f9ff'), 0.35 + hT * 0.65);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    pGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    pGeom.computeVertexNormals();

    this.plateauMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.04,
      transparent: false,
    });
    const plateau = new THREE.Mesh(pGeom, this.plateauMat);
    plateau.receiveShadow = true;
    this.scene.add(plateau);
    this.disposables.push(pGeom, this.plateauMat);

    // Distant polar ocean surface ONLY sits way down at sea level (y = -20.5) beyond the far coast (~1,250+ km out)
    const oceanMat = new THREE.MeshStandardMaterial({
      color: '#0e355c',
      roughness: 0.25,
      metalness: 0.35,
    });
    const oceanRingGeom = new THREE.RingGeometry(240, span * 0.52, 64);
    oceanRingGeom.rotateX(-Math.PI / 2);
    const oceanRing = new THREE.Mesh(oceanRingGeom, oceanMat);
    oceanRing.position.y = -20.5;
    this.scene.add(oceanRing);
    this.disposables.push(oceanRingGeom, oceanMat);

    this.scene.add(createConcentricRangeRings([205, 365, 530], '#22d3ee'));

    // 20 real neighboring stations from RESEARCH_STATIONS grounded directly on the East Antarctic plateau/coast
    for (const ns of VOSTOK_NEIGHBOR_STATIONS) {
      this.scene.add(createRegionalStationMarker(ns));
    }
  }

  public setCamMode(mode: HotspotCamMode): void {
    this.camMode = mode;
    this.avatar.setFpvVisibility(mode === 'fpv');
    this.updateCamera(1);
    this.emitTelemetry(true);
  }

  public setAtmosphere(mode: HotspotAtmosphere): void {
    this.atmosphere = mode;
    if (mode === 'day') {
      this.sky.setColors('#1e4f87', '#b6d8f0', '#0f2338', new THREE.Vector3(0.45, 0.4, 0.78), '#fff5e0', 0.42);
      this.fog.color.set('#a8cde6');
      this.sunLight.color.set('#fff5e0');
      this.sunLight.intensity = 2.25;
      this.hemiLight.intensity = 1.15;
      this.auroraMat.uniforms.uOpacity.value = 0.0;
      this.plateauMat.color.set('#ffffff');
      this.renderer.toneMappingExposure = 1.08;
    } else if (mode === 'golden') {
      this.sky.setColors('#212f5c', '#e69b6c', '#0e1729', new THREE.Vector3(-0.82, 0.14, 0.55), '#ffcb8c', 0.75);
      this.fog.color.set('#b4846d');
      this.sunLight.color.set('#ffb470');
      this.sunLight.intensity = 1.95;
      this.hemiLight.intensity = 0.78;
      this.auroraMat.uniforms.uOpacity.value = 0.22;
      this.plateauMat.color.set('#f5ddd0');
      this.renderer.toneMappingExposure = 1.02;
    } else {
      this.sky.setColors('#030816', '#0e223d', '#020612', new THREE.Vector3(0.2, -0.05, -0.9), '#38bdf8', 0.26);
      this.fog.color.set('#0b1a30');
      this.sunLight.color.set('#8ec5fc');
      this.sunLight.intensity = 1.05;
      this.hemiLight.intensity = 0.65;
      this.auroraMat.uniforms.uOpacity.value = 0.62;
      // Keep the East Antarctic snow plateau unmistakably bright moonlit snow, never dark navy water
      this.plateauMat.color.set('#9ab8d9');
      this.renderer.toneMappingExposure = 1.12;
    }
    this.emitTelemetry(true);
  }

  public setInput(key: keyof HotspotInputState, value: boolean): void {
    this.input[key] = value;
  }

  public toggleAudio(): boolean {
    const enabled = this.audio.toggle(44);
    this.emitTelemetry(true);
    return enabled;
  }

  public jumpToLandmark(id: string, keepDrone = false): void {
    const lm = VOSTOK_LANDMARKS.find((l) => l.id === id);
    if (!lm) return;
    const ly = lm.y ?? VOSTOK_SURFACE_Y;
    // Keep walker on top snow plateau if user clicks an underground cutaway marker while walking
    if (!keepDrone && this.camMode !== 'drone') {
      const wx = THREE.MathUtils.clamp(lm.x, -58, 58);
      const wz = THREE.MathUtils.clamp(lm.z, -44, 44);
      this.playerPos.set(wx, vostokSurfaceYAt(wx, wz), wz);
      this.yaw = lm.spawnYaw;
      this.avatar.root.position.copy(this.playerPos);
      this.avatar.root.rotation.y = this.yaw;
      this.updateCamera(1);
    } else {
      this.camMode = 'drone';
      this.droneGoalTarget = new THREE.Vector3(lm.x, ly, lm.z);
      this.droneGoalDist = lm.droneDist ?? 60;
      this.droneGoalPitch = lm.dronePitch ?? 0.28;
      this.droneGoalYaw = lm.droneYaw ?? 0.24;
    }
    this.emitTelemetry(true);
  }

  public focusSiteOverview(): void {
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(0, 4, 8);
    this.droneGoalDist = 175;
    this.droneGoalPitch = 0.24;
    this.droneGoalYaw = 0.42;
    this.emitTelemetry(true);
  }

  public focusRegionOverview(): void {
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(0, 6, 0);
    this.droneGoalDist = 615;
    this.droneGoalPitch = 0.78;
    this.droneGoalYaw = 0.14;
    this.emitTelemetry(true);
  }

  public adjustZoom(factor: number): void {
    if (this.camMode !== 'drone') this.camMode = 'drone';
    this.droneGoalDist = null;
    this.droneDist = THREE.MathUtils.clamp(this.droneDist * factor, 16, 780);
    this.emitTelemetry(true);
  }

  public inspectNeighborStation(stationId: string): void {
    const ns = VOSTOK_NEIGHBOR_STATIONS.find((s) => s.id === stationId);
    if (!ns) return;
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(ns.x, ns.elevY + 2, ns.z);
    this.droneGoalDist = 48;
    this.droneGoalPitch = 0.42;
    this.droneGoalYaw = Math.atan2(-ns.x, -ns.z);
    this.emitTelemetry(true);
  }

  public triggerZoomOutToAtlas(focusStationId?: string): void {
    if (this.zoomOutDispatched) return;
    this.zoomOutDispatched = true;
    const focusSt = focusStationId
      ? VOSTOK_NEIGHBOR_STATIONS.find((s) => s.id === focusStationId)?.station
      : undefined;
    this.callbacks.onZoomOutToAtlas?.({
      lat: focusSt?.lat ?? VOSTOK_ORIGIN_LAT,
      lon: focusSt?.lon ?? VOSTOK_ORIGIN_LON,
      localYaw: this.droneYaw,
      localPitch: this.dronePitch,
      focusStationId: focusStationId ?? 'vostok',
    });
  }

  public resetSurveys(): void {
    this.completedSet.clear();
    this.justCompletedTitle = null;
    this.justCompletedTimer = 0;
    for (const b of this.surveyBeacons) {
      b.completed = false;
      (b.orb.material as THREE.MeshStandardMaterial).color.set('#22d3ee');
      (b.orb.material as THREE.MeshStandardMaterial).emissive.set('#06b6d4');
      (b.ring.material as THREE.MeshBasicMaterial).color.set('#06b6d4');
      (b.beam.material as THREE.MeshBasicMaterial).color.set('#22d3ee');
    }
    this.emitTelemetry(true);
  }

  public completeActiveNearestSurvey(): void {
    let target: SurveyBeaconObj | null = null;
    let bestD = Infinity;
    const ref = this.camMode === 'drone' ? this.droneTarget : this.playerPos;
    for (const b of this.surveyBeacons) {
      if (b.completed) continue;
      const d = Math.hypot(b.x - ref.x, b.y - ref.y, b.z - ref.z);
      if (d < bestD) {
        bestD = d;
        target = b;
      }
    }
    if (target) this.completeBeacon(target);
  }

  private completeBeacon(b: SurveyBeaconObj): void {
    if (b.completed) return;
    b.completed = true;
    this.completedSet.add(b.id);
    (b.orb.material as THREE.MeshStandardMaterial).color.set('#2dd4bf');
    (b.orb.material as THREE.MeshStandardMaterial).emissive.set('#14b8a6');
    (b.ring.material as THREE.MeshBasicMaterial).color.set('#2dd4bf');
    (b.beam.material as THREE.MeshBasicMaterial).color.set('#2dd4bf');
    const lm = VOSTOK_LANDMARKS.find((l) => l.id === b.id);
    this.justCompletedTitle = lm?.title ?? 'Survey Site';
    this.justCompletedTimer = 3.6;
    this.audio.playSurveyChime(this.completedSet.size >= this.surveyBeacons.length);
    this.emitTelemetry(true);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.droneGoalTarget = null;
    this.droneGoalDist = null;
    this.droneGoalYaw = null;
    this.droneGoalPitch = null;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.camMode === 'drone') {
      this.droneYaw -= dx * 0.0052;
      // Allow dipping slightly down so the user can gaze up underneath the accretion ice!
      this.dronePitch = THREE.MathUtils.clamp(this.dronePitch + dy * 0.0044, -0.18, 1.38);
    } else {
      this.yaw -= dx * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0042, this.camMode === 'fpv' ? -1.18 : -0.68, 0.72);
    }
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.camMode !== 'drone') return;
    e.preventDefault();
    this.droneGoalDist = null;
    const zoomFactor = Math.exp(THREE.MathUtils.clamp(e.deltaY, -240, 240) * 0.00115);
    this.droneDist = THREE.MathUtils.clamp(this.droneDist * zoomFactor, 16, 780);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.forward = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.backward = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.input.sprint = true;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.forward = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.backward = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.input.sprint = false;
  };

  private attachEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.simTime += dt;

    this.updateMovement(dt);
    this.updateAnimations(dt);
    this.updateCamera(dt);
    this.projectPins();

    if (this.justCompletedTimer > 0) {
      this.justCompletedTimer -= dt;
      if (this.justCompletedTimer <= 0) {
        this.justCompletedTitle = null;
        this.emitTelemetry(true);
      }
    }

    if (now - this.lastTelemetryTime > 120) {
      this.emitTelemetry(false);
      this.lastTelemetryTime = now;
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNext();
  };

  private updateMovement(dt: number): void {
    const f = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0);
    const s = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    const mag = Math.hypot(f, s);

    if (this.camMode === 'drone') {
      if (mag > 0.01) {
        this.droneGoalTarget = null;
        const panSpeed = 34 * (1 + this.droneDist / 260) * (this.input.sprint ? 1.8 : 1) * dt;
        const forwardX = -Math.sin(this.droneYaw);
        const forwardZ = -Math.cos(this.droneYaw);
        const rightX = Math.cos(this.droneYaw);
        const rightZ = -Math.sin(this.droneYaw);
        this.droneTarget.x = THREE.MathUtils.clamp(
          this.droneTarget.x + ((forwardX * f + rightX * s) / mag) * panSpeed,
          -520,
          520
        );
        this.droneTarget.z = THREE.MathUtils.clamp(
          this.droneTarget.z + ((forwardZ * f + rightZ * s) / mag) * panSpeed,
          -520,
          520
        );
      }
      this.avatar.animate(dt, 0, this.simTime);
      return;
    }

    let speed = 0;
    if (mag > 0.01) {
      speed = this.input.sprint ? 14 : 7.5;
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      this.playerPos.x = THREE.MathUtils.clamp(
        this.playerPos.x + ((forwardX * f + rightX * s) / mag) * speed * dt,
        -60,
        60
      );
      this.playerPos.z = THREE.MathUtils.clamp(
        this.playerPos.z + ((forwardZ * f + rightZ * s) / mag) * speed * dt,
        -46,
        46
      );
    }
    this.playerPos.y = vostokSurfaceYAt(this.playerPos.x, this.playerPos.z);
    this.avatar.root.position.copy(this.playerPos);
    this.avatar.root.rotation.y = this.yaw;
    this.avatar.animate(dt, speed, this.simTime);

    for (const b of this.surveyBeacons) {
      if (
        !b.completed &&
        b.y > 18 &&
        Math.hypot(b.x - this.playerPos.x, b.z - this.playerPos.z) < 6.2
      ) {
        this.completeBeacon(b);
      }
    }
  }

  private updateAnimations(dt: number): void {
    this.auroraMat.uniforms.uTime.value = this.simTime;

    // Gentle glowing Lake Vostok breathing
    if (this.lakeMesh) {
      (this.lakeMesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
        1.05 + Math.sin(this.simTime * 1.9) * 0.22;
      this.lakeLight.intensity = 42 + Math.sin(this.simTime * 1.6) * 8;
    }

    // 5G melt probe smoothly descending & rising along borehole shaft
    if (this.drillProbe) {
      this.drillProbe.position.y = 7.5 + Math.sin(this.simTime * 0.65) * 14.2;
    }

    // Autonomous subglacial explorer gliding beneath accretion ice
    if (this.subProbe) {
      this.subProbe.position.x = Math.sin(this.simTime * 0.34) * 32;
      this.subProbe.position.z = 38 + Math.cos(this.simTime * 0.34) * 10;
      this.subProbe.rotation.y = Math.cos(this.simTime * 0.34) >= 0 ? 0 : Math.PI;
    }

    // Rising hydrothermal mineral plumes
    for (const p of this.plumes) {
      p.phase = (p.phase + dt * p.speed) % 1;
      const t = p.phase;
      p.mesh.position.set(
        p.basePos.x + Math.sin(this.simTime * 1.2 + t * 5) * 1.4,
        p.basePos.y + t * 12.2,
        p.basePos.z
      );
      const s = 0.55 + t * 1.35;
      p.mesh.scale.set(s, s, s);
    }

    for (const flag of this.flags) {
      flag.rotation.y = Math.sin(this.simTime * 3.1) * 0.14;
    }

    for (const b of this.surveyBeacons) {
      b.orb.rotation.y += dt * 1.25;
      b.orb.position.y = 2.6 + Math.sin(this.simTime * 2.4 + b.x) * 0.35;
    }
  }

  private updateCamera(dt: number): void {
    const k = Math.min(1, dt * 6.5);
    if (this.camMode === 'drone') {
      if (this.droneGoalTarget) {
        this.droneTarget.lerp(this.droneGoalTarget, k);
        if (this.droneTarget.distanceTo(this.droneGoalTarget) < 0.25) this.droneGoalTarget = null;
      }
      if (this.droneGoalDist !== null) {
        this.droneDist = THREE.MathUtils.lerp(this.droneDist, this.droneGoalDist, k);
        if (Math.abs(this.droneDist - this.droneGoalDist) < 0.25) this.droneGoalDist = null;
      }
      if (this.droneGoalYaw !== null) {
        let diff = this.droneGoalYaw - this.droneYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.droneYaw += diff * k;
        if (Math.abs(diff) < 0.01) this.droneGoalYaw = null;
      }
      if (this.droneGoalPitch !== null) {
        this.dronePitch = THREE.MathUtils.lerp(this.dronePitch, this.droneGoalPitch, k);
        if (Math.abs(this.dronePitch - this.droneGoalPitch) < 0.005) this.droneGoalPitch = null;
      }

      const cosP = Math.cos(this.dronePitch);
      const cx = this.droneTarget.x + Math.sin(this.droneYaw) * cosP * this.droneDist;
      const cy = this.droneTarget.y + Math.sin(this.dronePitch) * this.droneDist;
      const cz = this.droneTarget.z + Math.cos(this.droneYaw) * cosP * this.droneDist;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.droneTarget);

      // Keep the continuous East Antarctic snow plateau fully solid & clear across all zoom distances
      this.plateauMat.opacity = 1.0;
      const baseFog = this.atmosphere === 'day' ? 0.0014 : 0.00135;
      this.fog.density = THREE.MathUtils.lerp(baseFog, 0.00028, smoothstep(140, 620, this.droneDist));
    } else if (this.camMode === 'behind') {
      const dist = 6.8;
      const cx = this.playerPos.x + Math.sin(this.yaw) * Math.cos(this.pitch) * dist;
      const cy = this.playerPos.y + 2.8 - Math.sin(this.pitch) * dist * 0.45;
      const cz = this.playerPos.z + Math.cos(this.yaw) * Math.cos(this.pitch) * dist;
      this.camera.position.set(cx, Math.max(this.playerPos.y + 1.2, cy), cz);
      this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.65, this.playerPos.z);
      this.fog.density = 0.0022;
    } else {
      this.camera.position.set(this.playerPos.x, this.playerPos.y + 1.72, this.playerPos.z);
      const lookX = this.playerPos.x - Math.sin(this.yaw) * Math.cos(this.pitch) * 10;
      const lookY = this.playerPos.y + 1.72 + Math.sin(this.pitch) * 10;
      const lookZ = this.playerPos.z - Math.cos(this.yaw) * Math.cos(this.pitch) * 10;
      this.camera.lookAt(lookX, lookY, lookZ);
      this.fog.density = 0.0022;
    }
  }

  private projectPins(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;

    const pins: ProjectedHotspotPin[] = [];
    for (const lm of VOSTOK_LANDMARKS) {
      const ly = (lm.y ?? VOSTOK_SURFACE_Y) + 4.2;
      this.projVec.set(lm.x, ly, lm.z).project(this.camera);
      const vis =
        this.droneDist < 420 &&
        this.projVec.z >= -1 &&
        this.projVec.z <= 1 &&
        Math.abs(this.projVec.x) <= 1.05 &&
        Math.abs(this.projVec.y) <= 1.05;
      pins.push({
        id: lm.id,
        x: (this.projVec.x * 0.5 + 0.5) * w,
        y: (-this.projVec.y * 0.5 + 0.5) * h,
        visible: vis,
        completed: this.completedSet.has(lm.id),
        distM: Math.hypot(lm.x - this.playerPos.x, lm.z - this.playerPos.z) * VOSTOK_SCALE_M_PER_UNIT,
      });
    }
    this.callbacks.onPins(pins);

    const nPins: ProjectedHotspotNeighborPin[] = [];
    for (const ns of VOSTOK_NEIGHBOR_STATIONS) {
      this.projVec.set(ns.x, ns.elevY + 12.2, ns.z).project(this.camera);
      const showByDist = this.camMode === 'drone' && this.droneDist > 135;
      const vis =
        showByDist &&
        this.projVec.z >= -1 &&
        this.projVec.z <= 1 &&
        Math.abs(this.projVec.x) <= 1.02 &&
        Math.abs(this.projVec.y) <= 1.02;
      nPins.push({
        id: ns.id,
        x: (this.projVec.x * 0.5 + 0.5) * w,
        y: (-this.projVec.y * 0.5 + 0.5) * h,
        visible: vis,
        distanceKm: ns.distanceKm,
      });
    }
    this.callbacks.onNeighborPins(nPins);
  }

  private emitTelemetry(force: boolean): void {
    if (!force && this.disposed) return;
    let nearest = VOSTOK_LANDMARKS[0];
    let bestD = Infinity;
    for (const lm of VOSTOK_LANDMARKS) {
      const d = Math.hypot(lm.x - this.playerPos.x, lm.z - this.playerPos.z);
      if (d < bestD) {
        bestD = d;
        nearest = lm;
      }
    }
    const rawYaw = this.camMode === 'drone' ? this.droneYaw : this.yaw;
    const compassDeg = (((-rawYaw * 180) / Math.PI) % 360 + 360) % 360;
    this.callbacks.onTelemetry({
      camMode: this.camMode,
      atmosphere: this.atmosphere,
      groundElevM: 3488,
      compassDeg: Math.round(compassDeg),
      droneDist: Math.round(this.droneDist),
      nearestLandmark: nearest.id,
      completedIds: Array.from(this.completedSet),
      surveysDone: this.completedSet.size,
      surveysTotal: this.surveyBeacons.length,
      justCompletedTitle: this.justCompletedTitle,
      allComplete: this.completedSet.size >= this.surveyBeacons.length,
      soundEnabled: this.audio.isEnabled(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    this.audio.dispose();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
