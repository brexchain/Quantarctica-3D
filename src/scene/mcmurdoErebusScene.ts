import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { isSoftwareWebGL } from '../utils/webglInfo';
import {
  buildRegionalStations,
  createConcentricRangeRings,
  createExplorerAvatar,
  createHotspotSkyDome,
  createRegionalLandmass,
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

export const MCMURDO_ORIGIN_LAT = -77.849;
export const MCMURDO_ORIGIN_LON = 166.669;
export const MCMURDO_SCALE_M_PER_UNIT = 180;

export type McMurdoLandmarkId =
  | 'mcmurdo'
  | 'erebus'
  | 'scott'
  | 'hut'
  | 'bloodfalls'
  | 'shelf';

export const MCMURDO_LANDMARKS: HotspotLandmarkDef<McMurdoLandmarkId>[] = [
  {
    id: 'mcmurdo',
    shortLabel: 'McMurdo Base',
    title: 'McMurdo Station (USA)',
    subtitle: 'Largest Antarctic science hub · Hut Point Peninsula',
    story:
      'Built on bare volcanic cinders beside McMurdo Sound, this year-round logistics town hosts up to 1,200 scientists and crew in summer with Crary Lab, radar domes, and heavy ice-pier staging.',
    x: -18,
    z: 27,
    surveyTask: true,
    spawnYaw: -0.45,
    realElevationM: 10,
    country: 'USA',
    yearBuilt: '1955',
    droneDist: 44,
    dronePitch: 0.48,
    droneYaw: -0.58,
  },
  {
    id: 'erebus',
    shortLabel: 'Mt. Erebus',
    title: 'Mount Erebus Lava Lake',
    subtitle: '3,794 m · Southernmost active volcano on Earth',
    story:
      'Towering directly above Ross Island, Mount Erebus holds one of the world’s few persistent molten phonolite lava lakes. Billowing fumaroles carve hollow ice chimneys across the summit rim.',
    x: 22,
    z: -24,
    surveyTask: true,
    spawnYaw: 2.3,
    realElevationM: 3794,
    country: 'New Zealand',
    yearBuilt: '1841',
    droneDist: 48,
    dronePitch: 0.56,
    droneYaw: 0.42,
  },
  {
    id: 'scott',
    shortLabel: 'Scott Base',
    title: 'Scott Base (New Zealand)',
    subtitle: 'Pram Point · Linked green modules over Ross Sea ice',
    story:
      'Only 3 km east of McMurdo across a volcanic ridge, New Zealand’s distinctive green base is powered in part by Ross Island wind turbines and serves as a hub for climate and marine research.',
    x: 11,
    z: 36,
    surveyTask: true,
    spawnYaw: 0.6,
    realElevationM: 10,
    country: 'New Zealand',
    yearBuilt: '1957',
    droneDist: 38,
    dronePitch: 0.44,
    droneYaw: 0.55,
  },
  {
    id: 'hut',
    shortLabel: 'Discovery Hut',
    title: 'Discovery Hut (1902)',
    subtitle: 'Historic timber shelter · Robert Falcon Scott expedition',
    story:
      'Constructed during the 1901–1904 Discovery Expedition and preserved in the dry polar air, this dark timber hut still shelters supply crates, blubber stoves, and relics from the Heroic Age.',
    x: -31,
    z: 33,
    surveyTask: true,
    spawnYaw: -1.1,
    realElevationM: 5,
    country: 'UK',
    yearBuilt: '1902',
    droneDist: 34,
    dronePitch: 0.42,
    droneYaw: -0.95,
  },
  {
    id: 'bloodfalls',
    shortLabel: 'Blood Falls',
    title: 'Dry Valleys & Blood Falls',
    subtitle: 'Ice-free Mars-like valleys · Taylor Glacier iron brine',
    story:
      'Across McMurdo Sound, katabatic winds strip the McMurdo Dry Valleys completely bare of snow. Iron-rich hypersaline water trapped beneath Taylor Glacier bursts out crimson across the white snout.',
    x: -76,
    z: -6,
    surveyTask: true,
    spawnYaw: -1.5,
    realElevationM: 73,
    country: 'USA',
    yearBuilt: '1911',
    droneDist: 56,
    dronePitch: 0.46,
    droneYaw: -1.25,
  },
  {
    id: 'shelf',
    shortLabel: 'Ice Shelf',
    title: 'Ross Ice Shelf & Penguins',
    subtitle: 'Calving turquoise ice wall · Adélie & Weddell wildlife',
    story:
      'The vast floating edge of the Ross Ice Shelf towers 30–50 m above the sea ice. Along nearby fast-ice cracks, Weddell seals bask while Adélie penguin colonies patrol the volcanic shore.',
    x: 68,
    z: 24,
    surveyTask: false,
    spawnYaw: 1.4,
    realElevationM: 35,
    droneDist: 62,
    dronePitch: 0.4,
    droneYaw: 1.12,
  },
];

export const MCMURDO_NEIGHBOR_STATIONS: HotspotNeighborStation[] = buildRegionalStations(
  MCMURDO_ORIGIN_LAT,
  MCMURDO_ORIGIN_LON,
  [
    { id: 'scott-base', regionGroup: 'Ross Island', elevY: 5.5, sceneR: 152, dBearing: 18 },
    { id: 'lake-hoare', regionGroup: 'Dry Valleys', elevY: 7.5, sceneR: 162, dBearing: -10 },
    { id: 'allan-hills', regionGroup: 'Victoria Land', elevY: 11, sceneR: 196, dBearing: -6 },
    { id: 'qinling', regionGroup: 'Ross Sea Coast', elevY: 6.5, sceneR: 222, dBearing: -8 },
    { id: 'mario-zucchelli', regionGroup: 'Ross Sea Coast', elevY: 6.5, sceneR: 242, dBearing: 2 },
    { id: 'jang-bogo', regionGroup: 'Ross Sea Coast', elevY: 6.8, sceneR: 264, dBearing: 10 },
    { id: 'siple-dome', regionGroup: 'West Antarctica', elevY: 10.5 },
    { id: 'byrd-camp', regionGroup: 'West Antarctica', elevY: 12 },
    { id: 'south-pole', regionGroup: 'Polar Plateau', elevY: 17 },
    { id: 'dumont', regionGroup: 'Adélie Coast', elevY: 7.2 },
    { id: 'wais-divide', regionGroup: 'West Antarctica', elevY: 13.5 },
    { id: 'concordia', regionGroup: 'East Antarctic Plateau', elevY: 16 },
    { id: 'casey', regionGroup: 'Wilkes Land', elevY: 7.5 },
    { id: 'vostok', regionGroup: 'East Antarctic Plateau', elevY: 17.5 },
    { id: 'mirny', regionGroup: 'East Antarctica', elevY: 7.8 },
    { id: 'kunlun', regionGroup: 'Dome A Interior', elevY: 19 },
    { id: 'taishan', regionGroup: 'Princess Elizabeth', elevY: 14 },
    { id: 'davis', regionGroup: 'Prydz Bay', elevY: 7.8 },
    { id: 'zhongshan', regionGroup: 'Prydz Bay', elevY: 7.5 },
    { id: 'union-glacier', regionGroup: 'West Antarctica', elevY: 11.5 },
  ],
  165,
  610
);

function smoothstep(e0: number, e1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministic terrain height in world units for McMurdo Sound & Ross Island. */
export function mcmurdoHeightAt(x: number, z: number): number {
  // Base sea-ice plane is at y = 0
  let h = -0.35;

  // 1) Mount Erebus dramatic volcanic cone centered at (22, -24)
  const dxE = x - 22;
  const dzE = z + 24;
  const dE = Math.hypot(dxE, dzE);
  const erebusNoise = fbm2D(x * 0.045 + 3.2, z * 0.045 - 1.7, 4);
  if (dE < 68) {
    const cone = Math.pow(Math.max(0, 1 - dE / 62), 1.45) * 44;
    // Carve summit crater for molten lava lake!
    const crater = dE < 11.5 ? smoothstep(11.5, 4.2, dE) * 10.5 : 0;
    const ribs = Math.pow(Math.abs(Math.sin(Math.atan2(dzE, dxE) * 7 + erebusNoise * 1.4)), 2) * 3.1 * (1 - dE / 68);
    h = Math.max(h, cone - crater + (erebusNoise - 0.5) * 6.5 * (1 - dE / 72) + ribs);
  }

  // 2) Secondary peak (Mt. Terror ridge east-northeast)
  const dT = Math.hypot(x - 62, z + 38);
  if (dT < 42) {
    const tCone = Math.pow(Math.max(0, 1 - dT / 40), 1.5) * 24;
    h = Math.max(h, tCone + (erebusNoise - 0.5) * 4);
  }

  // 3) Hut Point Peninsula (McMurdo + Scott Base + Discovery Hut ridge)
  const penDist = Math.hypot((x + 8) * 0.72, (z - 28) * 1.15);
  if (penDist < 34) {
    const pad = Math.pow(Math.max(0, 1 - penDist / 34), 0.9) * 5.2;
    const micro = (fbm2D(x * 0.09, z * 0.09, 3) - 0.5) * 1.6;
    h = Math.max(h, pad + micro);
  }

  // Flatten pads gently under McMurdo, Scott Base, and Discovery Hut
  const flatten = (px: number, pz: number, r: number, targetY: number) => {
    const d = Math.hypot(x - px, z - pz);
    if (d < r) {
      const w = smoothstep(r, r * 0.42, d);
      h = THREE.MathUtils.lerp(h, targetY, w);
    }
  };
  flatten(-18, 27, 13, 2.8); // McMurdo
  flatten(11, 36, 11, 2.4); // Scott Base
  flatten(-31, 33, 8, 1.3); // Discovery Hut

  // 4) McMurdo Dry Valleys & Taylor Glacier wall on west side (x < -46)
  if (x < -42 && z > -68 && z < 60) {
    const wall = smoothstep(-42, -62, x);
    const dvNoise = fbm2D(x * 0.04 - 5, z * 0.04 + 2, 4);
    // Carve an ochre valley floor right around Lake Hoare / Blood Falls (-76, -6)
    const valleyCarve = Math.exp(-Math.pow((z + 6) / 18, 2)) * smoothstep(-46, -68, x);
    const ridgeH = (12 + dvNoise * 16) * wall;
    const floorH = 2.6 + (dvNoise - 0.45) * 2.2;
    const dvH = THREE.MathUtils.lerp(ridgeH, floorH, valleyCarve * 0.88);
    // Add Taylor Glacier white tongue pushing in from (-95, -18) to (-78, -10)
    const dGlac = Math.hypot((x + 88) * 0.9, (z + 10) * 1.25);
    const glacH = dGlac < 16 ? smoothstep(16, 4, dGlac) * 11.5 : 0;
    h = Math.max(h, Math.max(dvH, glacH));
  }

  // 5) Ross Ice Shelf sheer plateau (x > 56, z > -4)
  if (x > 50 && z > -10) {
    const cliffX = smoothstep(54, 62, x);
    const cliffZ = smoothstep(-10, 4, z);
    const shelfMask = cliffX * cliffZ;
    const shelfTop = 10.6 + (fbm2D(x * 0.05, z * 0.05, 3) - 0.5) * 1.3;
    h = Math.max(h, shelfTop * shelfMask);
  }

  return h;
}

function createLavaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grd = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
    grd.addColorStop(0, '#fff7cc');
    grd.addColorStop(0.28, '#ffb703');
    grd.addColorStop(0.55, '#ea580c');
    grd.addColorStop(0.82, '#9a3412');
    grd.addColorStop(1, '#290f08');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 256, 256);

    // Dark cooling basalt plates & bright cracks
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 18 + Math.random() * 90;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      ctx.fillStyle = `rgba(32, 12, 8, ${0.35 + Math.random() * 0.45})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 8 + Math.random() * 20, 4 + Math.random() * 10, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.8)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * 14, 128 + Math.sin(a) * 14);
      ctx.quadraticCurveTo(
        128 + Math.cos(a + 0.25) * 62,
        128 + Math.sin(a + 0.25) * 62,
        128 + Math.cos(a - 0.1) * 112,
        128 + Math.sin(a - 0.1) * 112
      );
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class McMurdoErebusController implements HotspotController {
  private container: HTMLElement;
  private callbacks: HotspotCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sky: ReturnType<typeof createHotspotSkyDome>;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private lavaLight: THREE.PointLight;
  private lavaMesh!: THREE.Mesh;
  private fog: THREE.FogExp2;
  private avatar: ExplorerAvatarRig;
  private audio = new HotspotAudio();
  private surveyBeacons: SurveyBeaconObj[] = [];
  private fumaroles: Array<{ mesh: THREE.Mesh; basePos: THREE.Vector3; speed: number; phase: number }> = [];
  private turbines: THREE.Group[] = [];
  private penguinInst!: THREE.InstancedMesh;
  private penguinMeta: Array<{ x: number; z: number; yaw: number; phase: number }> = [];
  private flags: THREE.Mesh[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  private camMode: HotspotCamMode = 'drone';
  private atmosphere: HotspotAtmosphere = 'day';
  private input: HotspotInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
  };

  private playerPos = new THREE.Vector3(-18, 2.8, 27);
  private yaw = -0.45;
  private pitch = -0.14;
  private droneTarget = new THREE.Vector3(-8, 12, 6);
  private droneDist = 148;
  private droneYaw = -0.35;
  private dronePitch = 0.56;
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
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !sw;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#b6d4ec', 0.0022);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = env.texture;
    this.disposables.push(env, pmrem);

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.3, 3200);
    this.sky = createHotspotSkyDome(1580);
    this.scene.add(this.sky.mesh);

    this.hemiLight = new THREE.HemisphereLight('#d9ecff', '#4b6584', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4dc', 2.4);
    this.sunLight.position.set(120, 145, 95);
    this.sunLight.castShadow = !sw;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 380;
    this.sunLight.shadow.camera.left = -125;
    this.sunLight.shadow.camera.right = 125;
    this.sunLight.shadow.camera.top = 125;
    this.sunLight.shadow.camera.bottom = -125;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);

    this.lavaLight = new THREE.PointLight('#ff6b1a', 32, 95, 1.5);
    this.lavaLight.position.set(22, 37.5, -24);
    this.scene.add(this.lavaLight);

    this.buildTerrain();
    this.buildSeaIcePlane();
    this.buildLavaLakeAndFumaroles();
    this.buildMcMurdoStation();
    this.buildScottBase();
    this.buildDiscoveryHut();
    this.buildBloodFallsAndDryValleys();
    this.buildWildlifeAndIcebergs();
    this.buildSurveyBeacons();
    this.buildRegionalContext();

    this.avatar = createExplorerAvatar('#ea580c');
    this.avatar.root.position.copy(this.playerPos);
    this.scene.add(this.avatar.root);

    this.setAtmosphere('day');
    this.attachEvents();
    this.updateCamera(1);
    this.emitTelemetry(true);
    this.scheduleNext();
  }

  private buildTerrain(): void {
    const size = 240;
    const segs = 128;
    const geom = new THREE.PlaneGeometry(size, size, segs, segs);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cSnow = new THREE.Color('#ebf2f8');
    const cIce = new THREE.Color('#a8d8ea');
    const cBasalt = new THREE.Color('#3a3635');
    const cVolcRed = new THREE.Color('#6b3b2c');
    const cOchre = new THREE.Color('#a06c42');
    const cSlate = new THREE.Color('#5a544e');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = mcmurdoHeightAt(x, z);
      pos.setY(i, y);

      const dErebus = Math.hypot(x - 22, z + 24);
      const inDryValleys = x < -42 && z > -64 && z < 56;
      const inShelf = x > 52 && z > -8;
      const noise = fbm2D(x * 0.08, z * 0.08, 3);

      if (inShelf) {
        cTmp.lerpColors(cIce, cSnow, smoothstep(1.5, 9.5, y));
      } else if (inDryValleys && Math.hypot(x + 88, z + 10) > 15) {
        cTmp.lerpColors(cOchre, cSlate, THREE.MathUtils.clamp((y - 2) / 22 + (noise - 0.5) * 0.35, 0, 1));
      } else if (dErebus < 12.5 && y > 26) {
        // Hot crater inner rim glows reddish-charcoal
        cTmp.lerpColors(cVolcRed, cBasalt, smoothstep(26, 36, y) * 0.55);
      } else if (dErebus < 68 && y > 14) {
        const rockMix = smoothstep(0.32, 0.72, noise + (y > 28 ? 0.14 : -0.05));
        cTmp.lerpColors(cSnow, cBasalt, rockMix * 0.75);
      } else if (y < 4.8 && y > 0.2 && x > -38 && x < 24 && z > 16 && z < 44) {
        // Exposed dark volcanic cinders on Hut Point Peninsula
        cTmp.lerpColors(cBasalt, cSnow, smoothstep(0.45, 0.85, noise) * 0.4);
      } else if (y <= 0.1) {
        cTmp.copy(cIce);
      } else {
        cTmp.lerpColors(cIce, cSnow, smoothstep(0.5, 6.0, y));
      }

      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.04,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.disposables.push(geom, mat);
  }

  private buildSeaIcePlane(): void {
    const geom = new THREE.PlaneGeometry(2500, 2500, 1, 1);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: '#467ca0',
      roughness: 0.28,
      metalness: 0.18,
    });
    const water = new THREE.Mesh(geom, mat);
    water.position.y = -0.18;
    water.receiveShadow = true;
    this.scene.add(water);
    this.disposables.push(geom, mat);

    // Fast-ice sheen inside McMurdo Sound
    const fastIceGeom = new THREE.CircleGeometry(132, 48);
    fastIceGeom.rotateX(-Math.PI / 2);
    const fastIceMat = new THREE.MeshStandardMaterial({
      color: '#b8dcf0',
      roughness: 0.36,
      metalness: 0.08,
      transparent: true,
      opacity: 0.72,
    });
    const fastIce = new THREE.Mesh(fastIceGeom, fastIceMat);
    fastIce.position.set(4, 0.05, 8);
    fastIce.receiveShadow = true;
    this.scene.add(fastIce);
    this.disposables.push(fastIceGeom, fastIceMat);
  }

  private buildLavaLakeAndFumaroles(): void {
    const lavaTex = createLavaTexture();
    const lavaGeom = new THREE.CircleGeometry(6.8, 32);
    lavaGeom.rotateX(-Math.PI / 2);
    const lavaMat = new THREE.MeshStandardMaterial({
      map: lavaTex,
      emissive: new THREE.Color('#ff5500'),
      emissiveMap: lavaTex,
      emissiveIntensity: 2.3,
      roughness: 0.32,
    });
    this.lavaMesh = new THREE.Mesh(lavaGeom, lavaMat);
    this.lavaMesh.position.set(22, 34.4, -24);
    this.scene.add(this.lavaMesh);
    this.disposables.push(lavaTex, lavaGeom, lavaMat);

    // Billowing steam fumarole puffs rising from summit crater
    const puffGeom = new THREE.SphereGeometry(2.6, 10, 8);
    const puffMat = new THREE.MeshBasicMaterial({
      color: '#ffe8d6',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(puffGeom, puffMat);
      const basePos = new THREE.Vector3(
        22 + (Math.random() - 0.5) * 6,
        35.5,
        -24 + (Math.random() - 0.5) * 6
      );
      mesh.position.copy(basePos);
      this.scene.add(mesh);
      this.fumaroles.push({
        mesh,
        basePos,
        speed: 0.14 + Math.random() * 0.12,
        phase: i / 10,
      });
    }
    this.disposables.push(puffGeom, puffMat);
  }

  private buildMcMurdoStation(): void {
    const g = new THREE.Group();
    const baseY = 2.8;
    g.position.set(-18, baseY, 27);

    const addBox = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: string,
      emissive = '#000000'
    ) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color,
          emissive,
          emissiveIntensity: emissive === '#000000' ? 0 : 0.35,
          roughness: 0.55,
        })
      );
      m.position.set(x, y + h / 2, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    };

    // Crary Science Lab (sky blue) + main dorm (cream/slate)
    addBox(-2.2, 0, -1.8, 7.6, 2.5, 4.2, '#0284c7');
    addBox(4.4, 0, 0.8, 6.2, 3.1, 3.4, '#cbd5e1');
    addBox(-4.2, 0, 3.4, 4.8, 2.1, 3.0, '#f59e0b'); // Powerhouse / orange garage
    addBox(1.5, 0, -5.2, 5.4, 1.9, 2.5, '#64748b');

    // Warm glowing window strips
    addBox(-2.2, 1.1, 0.35, 6.2, 0.45, 0.12, '#fef08a', '#facc15');
    addBox(4.4, 1.6, 2.55, 5.1, 0.45, 0.12, '#fef08a', '#facc15');

    // Fuel tank farm (white cylinders)
    const tankGeom = new THREE.CylinderGeometry(1.35, 1.35, 2.4, 14);
    const tankMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.42, metalness: 0.25 });
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(tankGeom, tankMat);
      t.position.set(-8.6, 1.2, -3.5 + i * 3.4);
      t.castShadow = true;
      g.add(t);
    }

    // Twin white geodesic radomes
    const domeGeom = new THREE.IcosahedronGeometry(1.45, 1);
    const domeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
    for (const [dx, dz] of [
      [7.4, -4.6],
      [10.2, -2.1],
    ]) {
      const d = new THREE.Mesh(domeGeom, domeMat);
      d.position.set(dx, 1.7, dz);
      d.castShadow = true;
      g.add(d);
    }

    // Helipad ring
    const heli = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.4, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 })
    );
    heli.position.set(6.2, 0.08, 6.4);
    g.add(heli);
    const hRing = new THREE.Mesh(
      new THREE.RingGeometry(2.3, 2.75, 24),
      new THREE.MeshBasicMaterial({ color: '#fbbf24', side: THREE.DoubleSide })
    );
    hRing.rotation.x = -Math.PI / 2;
    hRing.position.set(6.2, 0.17, 6.4);
    g.add(hRing);

    // US flag waving
    const usFlag = createWavingFlagMesh(['#b91c1c', '#f8fafc', '#1d4ed8', '#f8fafc', '#b91c1c']);
    usFlag.position.set(0.4, 0, 4.2);
    const cloth = usFlag.getObjectByName('flag-cloth') as THREE.Mesh | undefined;
    if (cloth) this.flags.push(cloth);
    g.add(usFlag);

    this.scene.add(g);
  }

  private buildScottBase(): void {
    const g = new THREE.Group();
    g.position.set(11, 2.4, 36);

    const kiwiMat = new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.48 });
    const darkGreen = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.52 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4 });

    for (const [bx, bz, w, d, h] of [
      [0, 0, 6.4, 2.8, 2.2],
      [4.2, 2.5, 4.2, 2.6, 2.0],
      [-3.8, -1.9, 4.0, 2.4, 1.9],
      [-1.0, 3.0, 3.6, 2.2, 1.8],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bx > 0 ? darkGreen : kiwiMat);
      m.position.set(bx, h / 2, bz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }

    // Wind turbines up the ridge behind Scott Base
    for (const [tx, tz] of [
      [7.8, -6.4],
      [11.4, -4.8],
    ]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 9.2, 8), trimMat);
      mast.position.set(tx, 4.6, tz);
      mast.castShadow = true;
      g.add(mast);
      const rotor = new THREE.Group();
      rotor.position.set(tx, 9.2, tz + 0.25);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 0.08), trimMat);
        blade.position.y = 1.7;
        const holder = new THREE.Group();
        holder.rotation.z = (b * Math.PI * 2) / 3;
        holder.add(blade);
        rotor.add(holder);
      }
      g.add(rotor);
      this.turbines.push(rotor);
    }

    const nzFlag = createWavingFlagMesh(['#1e3a8a', '#1e40af', '#dc2626']);
    nzFlag.position.set(-1.5, 0, -4.2);
    const cloth = nzFlag.getObjectByName('flag-cloth') as THREE.Mesh | undefined;
    if (cloth) this.flags.push(cloth);
    g.add(nzFlag);

    this.scene.add(g);
  }

  private buildDiscoveryHut(): void {
    const g = new THREE.Group();
    g.position.set(-31, 1.3, 33);
    const wood = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
    const roof = new THREE.MeshStandardMaterial({ color: '#3b2f2f', roughness: 0.92 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.2, 3.6), wood);
    body.position.y = 1.1;
    body.castShadow = true;
    g.add(body);
    const gable = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.5, 4), roof);
    gable.rotation.y = Math.PI / 4;
    gable.position.y = 2.95;
    gable.castShadow = true;
    g.add(gable);

    // Warm lantern beacon outside doorway
    const lantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#fde68a' })
    );
    lantern.position.set(2.55, 1.5, 0);
    g.add(lantern);

    // Vince's memorial cross silhouette on the ridge
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 0.22), wood);
    post.position.set(-4.2, 1.3, -2.5);
    g.add(post);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 0.22), wood);
    bar.position.set(-4.2, 2.1, -2.5);
    g.add(bar);

    this.scene.add(g);
  }

  private buildBloodFallsAndDryValleys(): void {
    // Frozen emerald Lake Hoare surface
    const lakeGeom = new THREE.CircleGeometry(9.5, 28);
    lakeGeom.rotateX(-Math.PI / 2);
    const lakeMat = new THREE.MeshStandardMaterial({
      color: '#1b6b6c',
      roughness: 0.22,
      metalness: 0.28,
      transparent: true,
      opacity: 0.9,
    });
    const lake = new THREE.Mesh(lakeGeom, lakeMat);
    lake.scale.set(1.35, 1, 0.72);
    lake.position.set(-70, 2.9, -4);
    this.scene.add(lake);

    // Dramatic crimson Blood Falls cascade pouring off Taylor Glacier snout
    const fallMat = new THREE.MeshStandardMaterial({
      color: '#991b1b',
      emissive: '#7f1d1d',
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.12,
    });
    const cascade = new THREE.Mesh(new THREE.BoxGeometry(2.6, 7.6, 3.8), fallMat);
    cascade.position.set(-80.5, 6.2, -9.2);
    cascade.rotation.z = -0.35;
    this.scene.add(cascade);

    const stain = new THREE.Mesh(new THREE.CircleGeometry(5.2, 20), fallMat);
    stain.rotation.x = -Math.PI / 2;
    stain.scale.set(1.2, 0.75, 1);
    stain.position.set(-76.5, 2.98, -7.8);
    this.scene.add(stain);

    this.disposables.push(lakeGeom, lakeMat, fallMat);
  }

  private buildWildlifeAndIcebergs(): void {
    // Instanced Adélie penguin colony near Ross Ice Shelf / Cape Crozier side
    const bodyGeom = new THREE.CylinderGeometry(0.16, 0.24, 0.78, 8);
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.55 });
    const count = 36;
    this.penguinInst = new THREE.InstancedMesh(bodyGeom, bodyMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const r = 2 + Math.random() * 14;
      const px = 46 + Math.cos(a) * r;
      const pz = 24 + Math.sin(a) * r;
      const yaw = Math.random() * Math.PI * 2;
      this.penguinMeta.push({ x: px, z: pz, yaw, phase: Math.random() * Math.PI * 2 });
      dummy.position.set(px, 0.45, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      this.penguinInst.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(this.penguinInst);

    // Tabular icebergs floating off Ross Ice Shelf
    const bergMat = new THREE.MeshStandardMaterial({ color: '#d7ecf8', roughness: 0.45 });
    for (const [bx, bz, w, h, d] of [
      [34, 62, 16, 5.2, 11],
      [78, -28, 22, 6.8, 13],
      [-48, 72, 14, 4.4, 9],
    ]) {
      const berg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bergMat);
      berg.position.set(bx, h * 0.42, bz);
      berg.rotation.y = Math.random() * Math.PI;
      berg.castShadow = true;
      berg.receiveShadow = true;
      this.scene.add(berg);
    }
    this.disposables.push(bodyGeom, bodyMat, bergMat);
  }

  private buildSurveyBeacons(): void {
    for (const lm of MCMURDO_LANDMARKS) {
      if (!lm.surveyTask) continue;
      const y = lm.id === 'erebus' ? 35.1 : mcmurdoHeightAt(lm.x, lm.z);
      const b = createSurveyBeacon(lm.id, lm.x, y, lm.z, '#fb923c', '#ea580c');
      this.scene.add(b.group);
      this.surveyBeacons.push(b);
    }
  }

  private buildRegionalContext(): void {
    // 3 concentric range rings showing distance across ~1/3 Antarctica
    this.scene.add(createConcentricRangeRings([200, 360, 520], '#38bdf8'));

    // Sweeping regional landmasses framing Ross Sea & East/West Antarctica
    const regions = [
      createRegionalLandmass(-260, -140, 175, 115, 28, '#55657a', '#e8f1f8', 0.35), // Victoria Land / Transantarctic Mts
      createRegionalLandmass(80, 260, 220, 130, 16, '#8fb8cf', '#eef5fb', 0.12), // Ross Ice Shelf plain
      createRegionalLandmass(-40, -390, 240, 140, 34, '#6b7d93', '#f1f5f9', -0.2), // East Antarctic Plateau
      createRegionalLandmass(310, 120, 175, 145, 24, '#5a6b80', '#e5eef6', 0.45), // Marie Byrd Land / West Antarctica
      createRegionalLandmass(-380, -320, 165, 110, 22, '#627386', '#ebf3fa', 0.6), // Wilkes Land
      createRegionalLandmass(260, -340, 195, 125, 32, '#738297', '#eef4fa', -0.45), // Dome A / Interior ridge
    ];
    for (const r of regions) this.scene.add(r);

    // 20 real neighboring stations from RESEARCH_STATIONS
    for (const ns of MCMURDO_NEIGHBOR_STATIONS) {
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
      this.sky.setColors('#1f538c', '#b7d7ee', '#13263a', new THREE.Vector3(0.42, 0.45, 0.78), '#fff2d8', 0.42);
      this.fog.color.set('#b7d7ee');
      this.sunLight.color.set('#fff4dc');
      this.sunLight.intensity = 2.45;
      this.hemiLight.intensity = 1.18;
      this.renderer.toneMappingExposure = 1.08;
    } else if (mode === 'golden') {
      this.sky.setColors('#2c3c6b', '#f2a46b', '#1b2033', new THREE.Vector3(-0.78, 0.16, 0.6), '#ffd194', 0.78);
      this.fog.color.set('#c9957a');
      this.sunLight.color.set('#ffb978');
      this.sunLight.intensity = 2.1;
      this.hemiLight.intensity = 0.82;
      this.renderer.toneMappingExposure = 1.02;
    } else {
      this.sky.setColors('#070d1f', '#1c3252', '#050814', new THREE.Vector3(-0.6, 0.08, -0.75), '#ff7b47', 0.32);
      this.fog.color.set('#14253e');
      this.sunLight.color.set('#9ec5fe');
      this.sunLight.intensity = 0.85;
      this.hemiLight.intensity = 0.56;
      this.renderer.toneMappingExposure = 0.98;
    }
    this.emitTelemetry(true);
  }

  public setInput(key: keyof HotspotInputState, value: boolean): void {
    this.input[key] = value;
  }

  public toggleAudio(): boolean {
    const enabled = this.audio.toggle(58);
    this.emitTelemetry(true);
    return enabled;
  }

  public jumpToLandmark(id: string, keepDrone = false): void {
    const lm = MCMURDO_LANDMARKS.find((l) => l.id === id);
    if (!lm) return;
    const y = mcmurdoHeightAt(lm.x, lm.z);
    this.playerPos.set(lm.x, y, lm.z);
    this.yaw = lm.spawnYaw;

    if (keepDrone || this.camMode === 'drone') {
      this.camMode = 'drone';
      this.droneGoalTarget = new THREE.Vector3(lm.x, y + (lm.id === 'erebus' ? 2 : 1.5), lm.z);
      this.droneGoalDist = lm.droneDist ?? 48;
      this.droneGoalPitch = lm.dronePitch ?? 0.48;
      this.droneGoalYaw = lm.droneYaw ?? 0.35;
    } else {
      this.avatar.root.position.copy(this.playerPos);
      this.avatar.root.rotation.y = this.yaw;
      this.updateCamera(1);
    }
    this.emitTelemetry(true);
  }

  public focusSiteOverview(): void {
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(-8, 12, 6);
    this.droneGoalDist = 148;
    this.droneGoalPitch = 0.56;
    this.droneGoalYaw = -0.35;
    this.emitTelemetry(true);
  }

  public focusRegionOverview(): void {
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(0, 8, -10);
    this.droneGoalDist = 615;
    this.droneGoalPitch = 0.78;
    this.droneGoalYaw = -0.22;
    this.emitTelemetry(true);
  }

  public adjustZoom(factor: number): void {
    if (this.camMode !== 'drone') this.camMode = 'drone';
    this.droneGoalDist = null;
    this.droneDist = THREE.MathUtils.clamp(this.droneDist * factor, 16, 780);
    this.emitTelemetry(true);
  }

  public inspectNeighborStation(stationId: string): void {
    const ns = MCMURDO_NEIGHBOR_STATIONS.find((s) => s.id === stationId);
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
      ? MCMURDO_NEIGHBOR_STATIONS.find((s) => s.id === focusStationId)?.station
      : undefined;
    this.callbacks.onZoomOutToAtlas?.({
      lat: focusSt?.lat ?? MCMURDO_ORIGIN_LAT,
      lon: focusSt?.lon ?? MCMURDO_ORIGIN_LON,
      localYaw: this.droneYaw,
      localPitch: this.dronePitch,
      focusStationId: focusStationId ?? 'mcmurdo',
    });
  }

  public resetSurveys(): void {
    this.completedSet.clear();
    this.justCompletedTitle = null;
    this.justCompletedTimer = 0;
    for (const b of this.surveyBeacons) {
      b.completed = false;
      (b.orb.material as THREE.MeshStandardMaterial).color.set('#fb923c');
      (b.orb.material as THREE.MeshStandardMaterial).emissive.set('#ea580c');
      (b.ring.material as THREE.MeshBasicMaterial).color.set('#ea580c');
      (b.beam.material as THREE.MeshBasicMaterial).color.set('#fb923c');
    }
    this.emitTelemetry(true);
  }

  public completeActiveNearestSurvey(): void {
    let target: SurveyBeaconObj | null = null;
    let bestD = Infinity;
    for (const b of this.surveyBeacons) {
      if (b.completed) continue;
      const d = Math.hypot(b.x - this.playerPos.x, b.z - this.playerPos.z);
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
    const lm = MCMURDO_LANDMARKS.find((l) => l.id === b.id);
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
      this.dronePitch = THREE.MathUtils.clamp(this.dronePitch + dy * 0.0044, 0.14, 1.38);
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
        const panSpeed = (34 * (1 + this.droneDist / 260) * (this.input.sprint ? 1.8 : 1)) * dt;
        const forwardX = -Math.sin(this.droneYaw);
        const forwardZ = -Math.cos(this.droneYaw);
        const rightX = Math.cos(this.droneYaw);
        const rightZ = -Math.sin(this.droneYaw);
        this.droneTarget.x = THREE.MathUtils.clamp(
          this.droneTarget.x + (forwardX * f + rightX * s) / mag * panSpeed,
          -520,
          520
        );
        this.droneTarget.z = THREE.MathUtils.clamp(
          this.droneTarget.z + (forwardZ * f + rightZ * s) / mag * panSpeed,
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
        -108,
        108
      );
      this.playerPos.z = THREE.MathUtils.clamp(
        this.playerPos.z + ((forwardZ * f + rightZ * s) / mag) * speed * dt,
        -108,
        108
      );
    }
    const groundY = Math.max(0.05, mcmurdoHeightAt(this.playerPos.x, this.playerPos.z));
    this.playerPos.y = groundY;
    this.avatar.root.position.copy(this.playerPos);
    this.avatar.root.rotation.y = this.yaw;
    this.avatar.animate(dt, speed, this.simTime);

    for (const b of this.surveyBeacons) {
      if (!b.completed && Math.hypot(b.x - this.playerPos.x, b.z - this.playerPos.z) < 6.2) {
        this.completeBeacon(b);
      }
    }
  }

  private updateAnimations(dt: number): void {
    // Pulsing lava lake glow & light
    if (this.lavaMesh) {
      const pulse = 0.85 + Math.sin(this.simTime * 2.2) * 0.25 + Math.sin(this.simTime * 5.1) * 0.1;
      (this.lavaMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.0 * pulse;
      this.lavaMesh.rotation.z += dt * 0.04;
      this.lavaLight.intensity = 28 + Math.sin(this.simTime * 3.1) * 9;
    }

    // Fumarole steam puffs rising & expanding
    for (const f of this.fumaroles) {
      f.phase = (f.phase + dt * f.speed) % 1;
      const t = f.phase;
      f.mesh.position.set(
        f.basePos.x + Math.sin(this.simTime * 0.7 + t * 6) * 2.6 + t * 14,
        f.basePos.y + t * 28,
        f.basePos.z + t * 4
      );
      const s = 0.7 + t * 2.8;
      f.mesh.scale.set(s, s * 0.85, s);
    }

    // Scott Base wind turbines
    for (const rot of this.turbines) {
      rot.rotation.z -= dt * 1.4;
    }

    // Waving flags
    for (const flag of this.flags) {
      flag.rotation.y = Math.sin(this.simTime * 3.2) * 0.14;
    }

    // Survey beacons bobbing
    for (const b of this.surveyBeacons) {
      b.orb.rotation.y += dt * 1.25;
      b.orb.position.y = 2.6 + Math.sin(this.simTime * 2.5 + b.x) * 0.35;
    }

    // Gentle penguin waddle
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.penguinMeta.length; i++) {
      const p = this.penguinMeta[i];
      const bob = Math.abs(Math.sin(this.simTime * 3.2 + p.phase)) * 0.06;
      const sway = Math.sin(this.simTime * 3.2 + p.phase) * 0.08;
      dummy.position.set(p.x, 0.45 + bob, p.z);
      dummy.rotation.set(0, p.yaw, sway);
      dummy.updateMatrix();
      this.penguinInst.setMatrixAt(i, dummy.matrix);
    }
    this.penguinInst.instanceMatrix.needsUpdate = true;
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
      const cy = Math.max(2.2, this.droneTarget.y + Math.sin(this.dronePitch) * this.droneDist);
      const cz = this.droneTarget.z + Math.cos(this.droneYaw) * cosP * this.droneDist;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.droneTarget);

      // Altitude-responsive fog: clear regional visibility across 1/3 Antarctica!
      const baseFog = this.atmosphere === 'day' ? 0.0022 : this.atmosphere === 'golden' ? 0.0026 : 0.0029;
      this.fog.density = THREE.MathUtils.lerp(baseFog, 0.00028, smoothstep(120, 620, this.droneDist));
    } else if (this.camMode === 'behind') {
      const dist = 6.8;
      const cx = this.playerPos.x + Math.sin(this.yaw) * Math.cos(this.pitch) * dist;
      const cy = this.playerPos.y + 2.8 - Math.sin(this.pitch) * dist * 0.45;
      const cz = this.playerPos.z + Math.cos(this.yaw) * Math.cos(this.pitch) * dist;
      this.camera.position.set(cx, Math.max(this.playerPos.y + 1.2, cy), cz);
      this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.65, this.playerPos.z);
      this.fog.density = 0.0026;
    } else {
      // FPV "See Legs"
      this.camera.position.set(this.playerPos.x, this.playerPos.y + 1.72, this.playerPos.z);
      const lookX = this.playerPos.x - Math.sin(this.yaw) * Math.cos(this.pitch) * 10;
      const lookY = this.playerPos.y + 1.72 + Math.sin(this.pitch) * 10;
      const lookZ = this.playerPos.z - Math.cos(this.yaw) * Math.cos(this.pitch) * 10;
      this.camera.lookAt(lookX, lookY, lookZ);
      this.fog.density = 0.0026;
    }
  }

  private projectPins(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;

    const pins: ProjectedHotspotPin[] = [];
    for (const lm of MCMURDO_LANDMARKS) {
      const ly = (lm.id === 'erebus' ? 35.1 : mcmurdoHeightAt(lm.x, lm.z)) + 4.4;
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
        distM: Math.hypot(lm.x - this.playerPos.x, lm.z - this.playerPos.z) * MCMURDO_SCALE_M_PER_UNIT,
      });
    }
    this.callbacks.onPins(pins);

    const nPins: ProjectedHotspotNeighborPin[] = [];
    for (const ns of MCMURDO_NEIGHBOR_STATIONS) {
      this.projVec.set(ns.x, ns.elevY + 12.2, ns.z).project(this.camera);
      const showByDist =
        this.camMode === 'drone' &&
        ((ns.distanceKm <= 650 && this.droneDist > 85) || this.droneDist > 250);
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
    let nearest = MCMURDO_LANDMARKS[0];
    let bestD = Infinity;
    for (const lm of MCMURDO_LANDMARKS) {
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
      groundElevM: Math.round(Math.max(0, mcmurdoHeightAt(this.playerPos.x, this.playerPos.z) * 18)),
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
