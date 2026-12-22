import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  PLACE_LABELS,
  RESEARCH_STATIONS,
  WILDLIFE_SITES,
  buildProbeReading,
} from '../data/antarcticaData';
import { R_DISC, latLonToXZ, latLonToXZUnclamped, lerp } from '../data/polarMath';
import { computeOrbitalState } from '../data/astronomy';
import { getSolarPosition } from '../services/weatherService';
import {
  AFRICA_LABELS,
  buildAfricaContextGroup,
  buildPolarTerminatorRig,
  type PolarTerminatorRig,
} from './africaContext';
import type {
  CameraPreset,
  LightingPreset,
  LiveCameraMode,
  ProbeReading,
  SceneConfig,
  SelectedFeature,
  StationWeather,
  VehicleCameraMode,
  VehicleKind,
  VehicleTelemetry,
  WildlifeIncident,
} from '../types';
import {
  CurrentFlowSystem,
  LAND_ELEV_SCALE,
  BATHY_ELEV_SCALE,
  SnowWeatherSystem,
  WindStreamSystem,
  buildAuroraCurtain,
  buildFeatureMarkers,
  buildGraticuleGroup,
  buildInstrumentBezel,
  buildIsobarRingGroup,
  buildTectonicsGroup,
  buildTransectPlane,
  buildTraverseRoutesGroup,
  createPolarDiscGeometry,
  updatePolarDiscHeights,
  type ClickableEntry,
  type WildlifeAnimEntry,
} from './polarLayers';
import {
  buildTerrainGrid,
  createBezelDialTexture,
  createCloudDeckTexture,
  createContactShadowTexture,
  createSeaIceTexture,
  createSurfaceTexture,
  createTerrainDetailMaps,
  sampleGridBilinear,
  type CachedTerrainGrid,
} from './textures';
import {
  VehicleWakeSystem,
  buildDancingPenguinHuddle,
  buildSnowcatModel,
  buildTwinOtterModel,
  type DancingPenguinEntry,
  type SnowcatRig,
  type TwinOtterRig,
} from './polarVehicle';
import { xzToLatLon, clamp } from '../data/polarMath';

export interface ProjectedLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface PolarSceneCallbacks {
  onHoverProbe: (reading: ProbeReading | null) => void;
  onSelectFeature: (feature: SelectedFeature | null) => void;
  onLabelsProject?: (places: ProjectedLabel[], stations: ProjectedLabel[]) => void;
  onLiveCameraCancelled?: () => void;
  onVehicleTelemetry?: (tel: VehicleTelemetry) => void;
  onVehicleCameraCancelled?: () => void;
  onWildlifeIncident?: (incident: WildlifeIncident) => void;
  onContextLost?: () => void;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  oblique: { pos: [-9.8, 3.85, -3.5], target: [0.3, 0.55, 0.1] },
  'top-down': { pos: [0, 31.5, 0.8], target: [0, 0, -1.8] },
  peninsula: { pos: [-10.5, 6.2, 3.8], target: [-3.9, 0.35, -1.7] },
  'east-dome': { pos: [10.4, 7.2, 7.8], target: [2.2, 0.65, -0.2] },
  'africa-link': { pos: [14.5, 19.2, 11.2], target: [2.6, 0.2, -9.5] },
};

const _vec2 = new THREE.Vector2();
const _vec3 = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _tgtGoal = new THREE.Vector3();
const _vehWorldPos = new THREE.Vector3();

export class PolarSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly isSoftwareGl: boolean;
  private readonly maxAnisotropy: number;
  private readonly grid: CachedTerrainGrid;
  private readonly callbacks: PolarSceneCallbacks;

  private readonly bedrockGeo: THREE.BufferGeometry;
  private readonly iceGeo: THREE.BufferGeometry;
  private readonly bedrockMat: THREE.MeshStandardMaterial;
  private readonly bedrockWireMat: THREE.MeshBasicMaterial;
  private readonly iceMat: THREE.MeshStandardMaterial;
  private readonly iceWireMat: THREE.MeshBasicMaterial;
  private readonly seaIceMat: THREE.MeshStandardMaterial;
  private readonly oceanMat: THREE.MeshPhysicalMaterial;
  private readonly cloudMat: THREE.MeshBasicMaterial;
  private readonly auroraMat: THREE.ShaderMaterial;

  private readonly bedrockGroup: THREE.Group;
  private readonly bedrockWireMesh: THREE.Mesh;
  private readonly iceGroup: THREE.Group;
  private readonly iceWireMesh: THREE.Mesh;
  private readonly oceanMesh: THREE.Mesh;
  private readonly seaIceMesh: THREE.Mesh;
  private readonly graticuleGroup: THREE.Group;
  private readonly traversesGroup: THREE.Group;
  private readonly tectonicsGroup: THREE.Group;
  private readonly transectGroup: THREE.Group;
  private readonly cloudMesh: THREE.Mesh;
  private readonly isobarsGroup: THREE.Group;
  private readonly auroraMesh: THREE.Mesh;
  private readonly windSystem: WindStreamSystem;
  private readonly snowSystem: SnowWeatherSystem;
  private readonly currentSystem: CurrentFlowSystem;
  private readonly stationsGroup: THREE.Group;
  private readonly lakesGroup: THREE.Group;
  private readonly wildlifeGroup: THREE.Group;
  private readonly coresGroup: THREE.Group;
  private readonly icebergsGroup: THREE.Group;
  private readonly markerEntries: ClickableEntry[];
  private readonly wildlifeAnims: WildlifeAnimEntry[];
  private readonly probeReticle: THREE.Group;
  private readonly africaGroup: THREE.Group;
  private readonly terminatorRig: PolarTerminatorRig;

  // Expedition Vehicle Fleet (Snowcat + Twin Otter)
  private readonly vehicleGroup: THREE.Group;
  private readonly snowcatRig: SnowcatRig;
  private readonly twinOtterRig: TwinOtterRig;
  private readonly vehicleWake: VehicleWakeSystem;
  private vehicleActive = false;
  private vehicleKind: VehicleKind = 'snowcat';
  private vehicleCamMode: VehicleCameraMode = 'fpv';
  private vehicleX = 0;
  private vehicleZ = 0;
  private vehicleYaw = 0;
  private vehicleSpeed = 0;
  private vehiclePitch = 0;
  private vehicleRoll = 0;
  private aircraftAlt = 0.72;
  private lastTelemetryTs = 0;
  private readonly vehicleKeys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
    up: false,
    down: false,
  };
  private readonly vehicleAnalog = { throttle: 0, steer: 0 };
  private readonly penguinHuddleGroup: THREE.Group;
  private readonly penguinHuddleEntries: DancingPenguinEntry[];
  private readonly penguinHuddleBaseY: number[];
  private readonly penguinKnockTimers: number[];
  private readonly penguinCooldowns: number[];
  private readonly colonyPositions: Array<{ id: string; name: string; x: number; z: number; lat: number; lon: number; cooldown: number }>;
  private wildlifeHits = 0;
  private nearestPenguinDistM: number | null = null;
  private lastIncidentId = 0;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;

  private readonly raycaster = new THREE.Raycaster();
  private config: SceneConfig;
  private liveWeather: Record<string, StationWeather> = {};
  private selectedFeature: SelectedFeature | null = null;
  private activeStationId = 'south-pole';

  private frameId = 0;
  private disposed = false;
  private lastTs = 0;
  private simTime = 0;
  private lastProbeTs = 0;
  private explodeCurrent = 0;
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;
  private pointerDownPos = { x: 0, y: 0 };

  private lastTexKey = '';
  private lastContours: boolean | null = null;
  private lastSeaIceMonth = -1;
  private lastExagg = -1;
  private activeIceTex: THREE.DataTexture | null = null;
  private activeBedrockTex: THREE.DataTexture | null = null;
  private activeSeaIceTex: THREE.DataTexture | null = null;

  private readonly placeProjCache: Array<{ id: string; x: number; z: number; isAfrica?: boolean; elevY?: number }> = [];
  private readonly stationProjCache: Array<{
    id: string;
    x: number;
    z: number;
    priority: number;
    maxDist: number;
  }> = [];
  private readonly projectedPlaces: ProjectedLabel[] = [];
  private readonly projectedStations: ProjectedLabel[] = [];
  private readonly placedLabelXY: Array<{ x: number; y: number }> = [];

  constructor(container: HTMLElement, initialConfig: SceneConfig, callbacks: PolarSceneCallbacks) {
    this.container = container;
    this.config = { ...initialConfig, layers: { ...initialConfig.layers } };
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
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
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070d18);
    this.scene.fog = new THREE.FogExp2(0x070d18, 0.011);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.15, 160);
    this.camera.position.set(...CAMERA_PRESETS.oblique.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 62;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.target.set(...CAMERA_PRESETS.oblique.target);
    this.controls.addEventListener('start', () => {
      this.camGoalPos = null;
      this.camGoalTarget = null;
      if (this.config.liveCamera === 'vehicle-chase') {
        this.vehicleCamMode = 'orbit';
        this.config.liveCamera = 'manual';
        this.callbacks.onVehicleCameraCancelled?.();
      } else if (this.config.liveCamera !== 'manual') {
        this.config.liveCamera = 'manual';
        this.callbacks.onLiveCameraCancelled?.();
      }
    });

    // Balanced 3-point lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xbcd8ff, 0x16243b, 0.88);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
    this.keyLight.position.set(-14, 18, 12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -14;
    this.keyLight.shadow.camera.right = 14;
    this.keyLight.shadow.camera.top = 14;
    this.keyLight.shadow.camera.bottom = -14;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 52;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x7cc4ff, 1.05);
    this.rimLight.position.set(16, 10, -16);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(0x476b99, 0.55);
    this.fillLight.position.set(0, 6, 18);
    this.scene.add(this.fillLight);

    this.addStarfield();

    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(R_DISC * 2.95, R_DISC * 2.95),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.14;
    this.scene.add(shadowPlane);

    // High-resolution cached terrain grid (360x360)
    this.grid = buildTerrainGrid();

    // Generate sharp tangent-space normal & roughness maps for ice & bedrock
    const iceDetail = createTerrainDetailMaps(this.grid, false, this.maxAnisotropy);
    const bedDetail = createTerrainDetailMaps(this.grid, true, this.maxAnisotropy);

    // Machined titanium & brass azimuthal instrument bezel
    const dialTex = createBezelDialTexture(this.maxAnisotropy);
    this.scene.add(buildInstrumentBezel(dialTex));

    // Southern Africa & Madagascar outer orientation context
    this.africaGroup = buildAfricaContextGroup(this.maxAnisotropy);
    this.scene.add(this.africaGroup);

    // Polar Day / Night Solar Terminator & Sun/Moon Azimuth Ring
    this.terminatorRig = buildPolarTerminatorRig();
    this.scene.add(this.terminatorRig.group);

    // Layer 1: Bedrock & Bathymetry floor with geological strata normal map
    this.bedrockGroup = new THREE.Group();
    this.bedrockGroup.name = 'bedrock-bathymetry-layer';
    this.bedrockGeo = createPolarDiscGeometry(128, 200);
    this.bedrockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: bedDetail.normalMap,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: bedDetail.roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
      side: THREE.FrontSide,
    });
    const bedrockMesh = new THREE.Mesh(this.bedrockGeo, this.bedrockMat);
    bedrockMesh.receiveShadow = true;
    this.bedrockGroup.add(bedrockMesh);

    this.bedrockWireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.bedrockWireMesh = new THREE.Mesh(this.bedrockGeo, this.bedrockWireMat);
    this.bedrockWireMesh.visible = false;
    this.bedrockWireMesh.name = 'bedrock-wireframe';
    this.bedrockGroup.add(this.bedrockWireMesh);
    this.scene.add(this.bedrockGroup);

    // Layer 2: Translucent Ocean surface
    this.oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a2544,
      roughness: 0.24,
      metalness: 0.14,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.oceanMesh = new THREE.Mesh(new THREE.CircleGeometry(R_DISC - 0.01, 128), this.oceanMat);
    this.oceanMesh.rotation.x = -Math.PI / 2;
    this.oceanMesh.position.y = 0.035;
    this.scene.add(this.oceanMesh);

    // Layer 3: Grounded Ice Sheet & Topography with sastrugi / alpine normal map
    this.iceGroup = new THREE.Group();
    this.iceGroup.name = 'ice-sheet-layer';
    this.iceGeo = createPolarDiscGeometry(132, 208);
    this.iceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: iceDetail.normalMap,
      normalScale: new THREE.Vector2(1.18, 1.18),
      roughnessMap: iceDetail.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const iceMesh = new THREE.Mesh(this.iceGeo, this.iceMat);
    iceMesh.castShadow = !this.isSoftwareGl;
    iceMesh.receiveShadow = true;
    iceMesh.name = 'ice-sheet-mesh';
    this.iceGroup.add(iceMesh);

    this.iceWireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.iceWireMesh = new THREE.Mesh(this.iceGeo, this.iceWireMat);
    this.iceWireMesh.visible = false;
    this.iceWireMesh.name = 'ice-sheet-wireframe';
    this.iceGroup.add(this.iceWireMesh);
    this.scene.add(this.iceGroup);

    // Layer 4: Seasonal Sea Ice Extent
    const seaIceGeo = new THREE.CircleGeometry(R_DISC - 0.02, 128);
    const sPos = seaIceGeo.attributes.position as THREE.BufferAttribute;
    const sUv = seaIceGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const px = sPos.getX(i);
      const py = sPos.getY(i);
      sUv.setXY(i, (px / R_DISC + 1) * 0.5, (-py / R_DISC + 1) * 0.5);
    }
    this.seaIceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.02,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.seaIceMesh = new THREE.Mesh(seaIceGeo, this.seaIceMat);
    this.seaIceMesh.rotation.x = -Math.PI / 2;
    this.seaIceMesh.position.y = 0.072;
    this.iceGroup.add(this.seaIceMesh);

    // Graticule, Traverse Routes, Tectonic Faults, Transect Laser Plane
    this.graticuleGroup = buildGraticuleGroup(this.grid);
    this.iceGroup.add(this.graticuleGroup);

    this.traversesGroup = buildTraverseRoutesGroup(this.grid);
    this.iceGroup.add(this.traversesGroup);

    this.tectonicsGroup = buildTectonicsGroup();
    this.bedrockGroup.add(this.tectonicsGroup);

    this.transectGroup = buildTransectPlane();
    this.scene.add(this.transectGroup);

    // Composite Feature Markers
    const markers = buildFeatureMarkers();
    this.stationsGroup = markers.stationsGroup;
    this.lakesGroup = markers.lakesGroup;
    this.wildlifeGroup = markers.wildlifeGroup;
    this.coresGroup = markers.coresGroup;
    this.icebergsGroup = markers.icebergsGroup;
    this.markerEntries = markers.entries;
    this.wildlifeAnims = markers.wildlifeAnims;

    this.iceGroup.add(this.stationsGroup);
    this.iceGroup.add(this.wildlifeGroup);
    this.iceGroup.add(this.coresGroup);
    this.iceGroup.add(this.icebergsGroup);
    this.bedrockGroup.add(this.lakesGroup);

    // Atmospheric & Oceanic Flow Systems
    this.currentSystem = new CurrentFlowSystem();
    this.scene.add(this.currentSystem.group);

    this.windSystem = new WindStreamSystem();
    this.scene.add(this.windSystem.object);

    this.snowSystem = new SnowWeatherSystem();
    this.scene.add(this.snowSystem.object);

    this.isobarsGroup = buildIsobarRingGroup();
    this.scene.add(this.isobarsGroup);

    const cloudTex = createCloudDeckTexture();
    this.cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      opacity: this.config.cloudOpacity * 0.76,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.cloudMesh = new THREE.Mesh(new THREE.CircleGeometry(R_DISC - 0.05, 96), this.cloudMat);
    this.cloudMesh.rotation.x = -Math.PI / 2;
    this.cloudMesh.position.y = 1.65;
    this.cloudMesh.renderOrder = 8;
    this.scene.add(this.cloudMesh);

    const aurora = buildAuroraCurtain();
    this.auroraMesh = aurora.mesh;
    this.auroraMat = aurora.material;
    this.scene.add(this.auroraMesh);

    this.probeReticle = this.buildProbeReticle();
    this.probeReticle.visible = false;
    this.scene.add(this.probeReticle);

    // Expedition Vehicles (scaled down for expansive ~1-minute Antarctica exploration!)
    this.vehicleGroup = new THREE.Group();
    this.vehicleGroup.name = 'expedition-vehicle-root';
    this.snowcatRig = buildSnowcatModel();
    this.snowcatRig.root.scale.setScalar(0.36);
    this.twinOtterRig = buildTwinOtterModel();
    this.twinOtterRig.root.scale.setScalar(0.42);
    this.twinOtterRig.root.visible = false;
    this.vehicleGroup.add(this.snowcatRig.root);
    this.vehicleGroup.add(this.twinOtterRig.root);
    this.vehicleGroup.visible = false;
    this.scene.add(this.vehicleGroup);

    this.vehicleWake = new VehicleWakeSystem();
    this.scene.add(this.vehicleWake.object);

    // 14 articulated Emperor & Adélie dancing penguins scaled proportionally (~40% height of Snowcat)
    const huddle = buildDancingPenguinHuddle(14);
    this.penguinHuddleGroup = huddle.group;
    this.penguinHuddleEntries = huddle.penguins;
    for (let i = 0; i < huddle.penguins.length; i++) {
      const p = huddle.penguins[i];
      p.baseX *= 0.24;
      p.baseZ *= 0.24;
      p.group.scale.multiplyScalar(0.13);
    }
    this.penguinHuddleBaseY = huddle.penguins.map(() => 0);
    this.penguinKnockTimers = huddle.penguins.map(() => 0);
    this.penguinCooldowns = huddle.penguins.map(() => 0);
    this.colonyPositions = WILDLIFE_SITES.filter((s) => s.animal === 'penguin').map((s) => {
      const [cx, cz] = latLonToXZ(s.lat, s.lon);
      return { id: s.id, name: s.name, x: cx, z: cz, lat: s.lat, lon: s.lon, cooldown: 0 };
    });
    this.penguinHuddleGroup.visible = false;
    this.scene.add(this.penguinHuddleGroup);

    const [ux, uz] = latLonToXZ(-79.768, -83.262);
    this.vehicleX = ux;
    this.vehicleZ = uz;
    this.vehicleYaw = Math.PI * 0.25;

    // Pre-cache projected label coordinates (Antarctica + Southern Africa)
    for (const pl of PLACE_LABELS) {
      const [x, z] = latLonToXZ(pl.lat, pl.lon);
      this.placeProjCache.push({ id: pl.id, x, z });
      this.projectedPlaces.push({ id: pl.id, x: 0, y: 0, visible: false });
    }
    for (const al of AFRICA_LABELS) {
      const [x, z] = latLonToXZUnclamped(al.lat, al.lon);
      this.placeProjCache.push({ id: al.id, x, z, isAfrica: true, elevY: al.elevY ?? 0.3 });
      this.projectedPlaces.push({ id: al.id, x: 0, y: 0, visible: false });
    }
    const TIER1_IDS = new Set([
      'south-pole',
      'mcmurdo',
      'vostok',
      'concordia',
      'rothera',
      'union-glacier',
      'halley',
      'troll',
      'mawson',
      'casey',
      'davis',
      'syowa',
      'dumont',
      'zhongshan',
      'neumayer',
      'palmer',
      'marambio',
      'kunlun',
      'dome-fuji',
      'wais-divide',
      'belgrano-ii',
    ]);
    for (const st of RESEARCH_STATIONS) {
      const [x, z] = latLonToXZ(st.lat, st.lon);
      let priority = 3;
      let maxDist = 9.0;
      if (TIER1_IDS.has(st.id)) {
        priority = 1;
        maxDist = 24.5;
      } else if (st.type === 'Camp' || st.type === 'Year-round') {
        priority = 2;
        maxDist = 14.5;
      }
      this.stationProjCache.push({ id: st.id, x, z, priority, maxDist });
      this.projectedStations.push({ id: st.id, x: 0, y: 0, visible: false });
    }

    this.applyConfig(this.config);
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTs = performance.now();
    this.tick();
  }

  private addStarfield(): void {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 46 + Math.random() * 28;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcbe2ff,
      size: 0.14,
      transparent: true,
      opacity: 0.42,
      sizeAttenuation: true,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  private buildProbeReticle(): THREE.Group {
    const g = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.22, 32), ringMat);
    outer.rotation.x = -Math.PI / 2;
    g.add(outer);

    const inner = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), ringMat);
    inner.rotation.x = -Math.PI / 2;
    g.add(inner);
    g.renderOrder = 15;
    return g;
  }

  public setLiveWeather(weather: Record<string, StationWeather>): void {
    this.liveWeather = weather;
    if (this.config.baseMode === 'temperature') {
      this.lastTexKey = '';
      this.refreshSurfaceTextures();
    }
  }

  public setSelectedFeature(feature: SelectedFeature | null): void {
    this.selectedFeature = feature;
    if (feature?.kind === 'station') {
      this.activeStationId = feature.id;
    }
    for (const entry of this.markerEntries) {
      const isSel = feature && entry.kind === feature.kind && entry.id === feature.id;
      entry.mesh.scale.setScalar(isSel ? 1.55 : 1.0);
    }
  }

  public applyConfig(next: SceneConfig): void {
    this.config = { ...next, layers: { ...next.layers } };
    this.applyLighting(next.lighting);

    this.windSystem.object.visible = next.layers.winds;
    this.cloudMesh.visible = next.layers.clouds;
    const isFpv = this.vehicleActive && this.vehicleCamMode === 'fpv';
    this.cloudMat.opacity = next.cloudOpacity * (isFpv ? 0.36 : 0.76);
    this.isobarsGroup.visible = next.layers.isobars;
    this.currentSystem.group.visible = next.layers.currents;
    this.seaIceMesh.visible = next.layers.seaIce;
    this.auroraMesh.visible = next.layers.aurora;
    this.graticuleGroup.visible = next.layers.graticule;
    this.traversesGroup.visible = next.layers.traverses;
    this.tectonicsGroup.visible = next.layers.tectonics;
    this.transectGroup.visible = next.layers.transect;
    this.transectGroup.rotation.y = (-(next.transectAngleDeg - 90) * Math.PI) / 180;
    this.stationsGroup.visible = next.layers.stations;
    this.lakesGroup.visible = next.layers.subglacialLakes;
    this.wildlifeGroup.visible = next.layers.wildlife;
    this.coresGroup.visible = next.layers.iceCores;
    this.icebergsGroup.visible = next.layers.icebergs;
    this.africaGroup.visible = next.layers.africaContext;
    this.terminatorRig.group.visible = next.layers.sunTerminator;
    if (next.layers.sunTerminator) {
      const orb = computeOrbitalState(next.dayOfYear, next.utcHour);
      this.terminatorRig.update(orb.declinationDeg, orb.subsolarLonDeg, orb.moonPhaseRad, orb.moonSubLatDeg);
    }

    // Clean cutaway in Bedrock mode: hide ice sheet mesh cleanly unless Exploded Strata > 0.08
    const iceMesh = this.iceGroup.getObjectByName('ice-sheet-mesh') as THREE.Mesh | undefined;
    if (iceMesh) {
      if (next.baseMode === 'bedrock' && next.explodeAmount < 0.08) {
        iceMesh.visible = false;
      } else {
        iceMesh.visible = true;
        const effectiveOpacity = next.baseMode === 'bedrock' ? Math.min(next.iceOpacity, 0.32) : next.iceOpacity;
        const isTransparent = effectiveOpacity < 0.98;
        this.iceMat.transparent = isTransparent;
        this.iceMat.opacity = effectiveOpacity;
        this.iceMat.depthWrite = !isTransparent;
        this.iceMat.needsUpdate = true;
      }
    }

    if (Math.abs(next.verticalExaggeration - this.lastExagg) > 0.001) {
      this.lastExagg = next.verticalExaggeration;
      updatePolarDiscHeights(this.iceGeo, this.grid, 'ice-surface', next.verticalExaggeration);
      updatePolarDiscHeights(this.bedrockGeo, this.grid, 'bedrock-bathy', next.verticalExaggeration);
      this.repositionMarkers();
      if (this.penguinHuddleGroup.visible) {
        this.repositionPenguinHuddle();
      }

      const coastLine = this.graticuleGroup.getObjectByName('coastline-outline');
      if (coastLine instanceof THREE.Line) {
        const pos = coastLine.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const cx = pos.getX(i);
          const cz = pos.getZ(i);
          const h = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, cx, cz);
          pos.setY(i, 0.065 + h * LAND_ELEV_SCALE * next.verticalExaggeration);
        }
        pos.needsUpdate = true;
      }
    }

    this.refreshSurfaceTextures();
    this.refreshSeaIceTexture();
    this.syncTerrainVisualStyle();
  }

  private applyLighting(preset: LightingPreset): void {
    if (preset === 'live-sun') {
      const { subsolarLat, subsolarLon } = getSolarPosition(new Date());
      const rad = (subsolarLon * Math.PI) / 180;
      const sx = Math.sin(rad) * 24;
      const sz = -Math.cos(rad) * 24;
      const sy = Math.max(2.5, Math.sin(((-subsolarLat + 8) * Math.PI) / 180) * 22);
      const isNight = subsolarLat > 12;

      this.scene.background = new THREE.Color(isNight ? 0x050912 : 0x0b1524);
      (this.scene.fog as THREE.FogExp2).color.setHex(isNight ? 0x050912 : 0x0b1524);
      this.keyLight.position.set(sx, sy, sz);
      this.keyLight.color.setHex(sy < 8 ? 0xffcb96 : 0xfff4e2);
      this.keyLight.intensity = isNight ? 1.15 : 2.35;
      this.hemiLight.intensity = isNight ? 0.56 : 0.92;
      this.rimLight.intensity = 1.1;
      this.auroraMat.uniforms.uOpacity.value = isNight ? 0.95 : 0.48;
      return;
    }

    if (preset === 'polar-day') {
      this.scene.background = new THREE.Color(0x0b1424);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x0b1424);
      this.hemiLight.color.setHex(0xd6e8ff);
      this.hemiLight.groundColor.setHex(0x263856);
      this.hemiLight.intensity = 1.02;
      this.keyLight.color.setHex(0xfff5e4);
      this.keyLight.intensity = 2.25;
      this.keyLight.position.set(-14, 21, 12);
      this.rimLight.color.setHex(0x88ccff);
      this.rimLight.intensity = 0.98;
      this.fillLight.intensity = 0.62;
      this.auroraMat.uniforms.uOpacity.value = 0.48;
      this.renderer.toneMappingExposure = 1.14;
    } else if (preset === 'golden-rim') {
      this.scene.background = new THREE.Color(0x0a101c);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x0a101c);
      this.hemiLight.color.setHex(0x9fbce8);
      this.hemiLight.groundColor.setHex(0x1f2230);
      this.hemiLight.intensity = 0.72;
      this.keyLight.color.setHex(0xffc78a);
      this.keyLight.intensity = 2.65;
      this.keyLight.position.set(-22, 8.5, 9);
      this.rimLight.color.setHex(0x64b5f6);
      this.rimLight.intensity = 1.35;
      this.fillLight.intensity = 0.42;
      this.auroraMat.uniforms.uOpacity.value = 0.72;
      this.renderer.toneMappingExposure = 1.12;
    } else {
      this.scene.background = new THREE.Color(0x04070f);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x04070f);
      this.hemiLight.color.setHex(0x4b74ab);
      this.hemiLight.groundColor.setHex(0x0d1524);
      this.hemiLight.intensity = 0.5;
      this.keyLight.color.setHex(0x99c0ff);
      this.keyLight.intensity = 0.95;
      this.keyLight.position.set(10, 14, -12);
      this.rimLight.color.setHex(0x34d399);
      this.rimLight.intensity = 0.88;
      this.fillLight.intensity = 0.35;
      this.auroraMat.uniforms.uOpacity.value = 0.98;
      this.renderer.toneMappingExposure = 1.08;
    }
  }

  private refreshSurfaceTextures(): void {
    const contoursOn = this.config.layers.contours;
    const key = `${this.config.baseMode}|${this.config.month}|${contoursOn ? 1 : 0}`;
    if (key === this.lastTexKey) return;
    this.lastTexKey = key;

    const nextIceTex = createSurfaceTexture(
      this.grid,
      this.config.baseMode,
      false,
      this.config.month,
      contoursOn,
      this.maxAnisotropy,
      this.liveWeather
    );
    if (this.activeIceTex) this.activeIceTex.dispose();
    this.activeIceTex = nextIceTex;
    this.iceMat.map = nextIceTex;
    this.iceMat.needsUpdate = true;

    if (!this.activeBedrockTex || this.lastContours !== contoursOn) {
      this.lastContours = contoursOn;
      const nextBedTex = createSurfaceTexture(
        this.grid,
        'bedrock',
        true,
        this.config.month,
        contoursOn,
        this.maxAnisotropy
      );
      if (this.activeBedrockTex) this.activeBedrockTex.dispose();
      this.activeBedrockTex = nextBedTex;
      this.bedrockMat.map = nextBedTex;
      this.bedrockMat.needsUpdate = true;
    }
  }

  private refreshSeaIceTexture(): void {
    if (this.config.month === this.lastSeaIceMonth) return;
    this.lastSeaIceMonth = this.config.month;
    const nextTex = createSeaIceTexture(this.grid, this.config.month, this.maxAnisotropy);
    if (this.activeSeaIceTex) this.activeSeaIceTex.dispose();
    this.activeSeaIceTex = nextTex;
    this.seaIceMat.map = nextTex;
    this.seaIceMat.needsUpdate = true;
  }

  private repositionMarkers(): void {
    const ex = this.config.verticalExaggeration;
    const landScale = LAND_ELEV_SCALE * ex;
    const bathyScale = BATHY_ELEV_SCALE * ex;

    for (const entry of this.markerEntries) {
      if (entry.kind === 'lake') {
        const bedM = sampleGridBilinear(this.grid.bedrockM, this.grid.res, entry.x, entry.z);
        entry.mesh.position.y =
          (bedM >= 0 ? bedM * landScale : Math.max(-0.92, bedM * bathyScale * 0.88)) + 0.02;
      } else if (entry.kind === 'iceberg') {
        entry.mesh.position.y = 0.08;
      } else if (entry.kind === 'wildlife' && entry.subKind === 'whale') {
        entry.mesh.position.y = 0.04;
      } else if (entry.kind === 'wildlife' && entry.subKind === 'albatross') {
        const iceM = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, entry.x, entry.z);
        entry.mesh.position.y = (iceM > 1 ? 0.05 + iceM * landScale : 0.06) + 0.65;
      } else {
        const iceM = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, entry.x, entry.z);
        entry.mesh.position.y = iceM > 1 ? 0.05 + iceM * landScale : 0.065;
      }
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    const p = CAMERA_PRESETS[preset];
    this.camGoalPos = new THREE.Vector3(...p.pos);
    this.camGoalTarget = new THREE.Vector3(...p.target);
  }

  private syncTerrainVisualStyle(): void {
    const isFpv = this.vehicleActive && this.vehicleCamMode === 'fpv';
    const showWire = this.config.layers.wireframe;
    const iceMesh = this.iceGroup.getObjectByName('ice-sheet-mesh') as THREE.Mesh | undefined;
    const iceVisible = iceMesh ? iceMesh.visible : true;

    this.iceWireMesh.visible = showWire && iceVisible;
    this.bedrockWireMesh.visible = showWire && (!iceVisible || this.config.baseMode === 'bedrock');

    if (showWire) {
      this.iceMat.color.setHex(0x112238);
      this.iceMat.roughness = 0.96;
      this.seaIceMat.color.setHex(0x152c46);
      this.seaIceMat.opacity = 0.56;
      this.bedrockMat.color.setHex(0x4a5d75);
      this.cloudMat.opacity = this.config.cloudOpacity * (isFpv ? 0.36 : 0.65);
    } else if (isFpv) {
      // Soften bright snow glare in FPV even when wireframe is unchecked
      this.iceMat.color.setHex(0x7895b5);
      this.iceMat.roughness = 0.95;
      this.seaIceMat.color.setHex(0x80a2c4);
      this.seaIceMat.opacity = 0.72;
      this.bedrockMat.color.setHex(0xcbd5e1);
      this.cloudMat.opacity = this.config.cloudOpacity * 0.45;
    } else {
      this.iceMat.color.setHex(0xffffff);
      this.iceMat.roughness = 1.0;
      this.seaIceMat.color.setHex(0xffffff);
      this.seaIceMat.opacity = 0.88;
      this.bedrockMat.color.setHex(0xffffff);
      this.cloudMat.opacity = this.config.cloudOpacity * 0.76;
    }
  }

  public setLiveCameraMode(mode: LiveCameraMode): void {
    this.config.liveCamera = mode;
    if (mode !== 'manual') {
      this.camGoalPos = null;
      this.camGoalTarget = null;
    }
    if (mode === 'vehicle-chase' && !this.vehicleActive) {
      this.vehicleCamMode = 'fpv';
    }
    this.syncTerrainVisualStyle();
  }

  public setVehicleActive(active: boolean, lat?: number, lon?: number): void {
    this.vehicleActive = active;
    if (active) {
      if (typeof lat === 'number' && typeof lon === 'number') {
        this.spawnVehicleAtLatLon(lat, lon);
      }
      this.vehicleCamMode = 'fpv';
      this.vehicleGroup.visible = false;
      this.config.liveCamera = 'vehicle-chase';
      this.camGoalPos = null;
      this.camGoalTarget = null;
      if (this.vehicleKind === 'snowcat') {
        this.spawnPenguinHuddleNearVehicle();
      } else {
        this.penguinHuddleGroup.visible = false;
      }
      this.syncTerrainVisualStyle();
      this.emitVehicleTelemetry(true);
    } else {
      this.vehicleGroup.visible = false;
      this.vehicleSpeed = 0;
      this.vehicleAnalog.throttle = 0;
      this.vehicleAnalog.steer = 0;
      this.penguinHuddleGroup.visible = false;
      this.vehicleKeys.forward = false;
      this.vehicleKeys.backward = false;
      this.vehicleKeys.left = false;
      this.vehicleKeys.right = false;
      this.vehicleKeys.boost = false;
      this.vehicleKeys.up = false;
      this.vehicleKeys.down = false;
      if (this.config.liveCamera === 'vehicle-chase') {
        this.config.liveCamera = 'manual';
      }
      if (Math.abs(this.camera.fov - 45) > 0.1 || Math.abs(this.camera.near - 0.15) > 0.01) {
        this.camera.fov = 45;
        this.camera.near = 0.15;
        this.camera.updateProjectionMatrix();
      }
      this.syncTerrainVisualStyle();
      this.emitVehicleTelemetry(true);
    }
  }

  public setVehicleKind(kind: VehicleKind): void {
    this.vehicleKind = kind;
    this.snowcatRig.root.visible = kind === 'snowcat';
    this.twinOtterRig.root.visible = kind === 'twin-otter';
    if (kind === 'twin-otter' && this.aircraftAlt < 0.25) {
      this.aircraftAlt = 0.72;
    }
    if (kind === 'snowcat') {
      this.aircraftAlt = 0;
      if (this.vehicleActive) {
        this.spawnPenguinHuddleNearVehicle();
      }
    }
    this.vehicleSpeed = 0;
    this.syncTerrainVisualStyle();
    this.emitVehicleTelemetry(true);
  }

  private repositionPenguinHuddle(): void {
    const cosY = Math.cos(this.penguinHuddleGroup.rotation.y);
    const sinY = Math.sin(this.penguinHuddleGroup.rotation.y);
    const lift = this.explodeCurrent * 2.15;
    this.penguinHuddleGroup.position.y = lift;

    for (let i = 0; i < this.penguinHuddleEntries.length; i++) {
      const p = this.penguinHuddleEntries[i];
      const wx = this.penguinHuddleGroup.position.x + p.baseX * cosY + p.baseZ * sinY;
      const wz = this.penguinHuddleGroup.position.z - p.baseX * sinY + p.baseZ * cosY;
      const surf = this.getSurfaceWorldY(wx, wz);
      const localY = surf.y - lift;
      this.penguinHuddleBaseY[i] = localY;
      p.group.position.y = localY;
    }
  }

  public spawnPenguinHuddleNearVehicle(): void {
    const lift = this.explodeCurrent * 2.15;
    this.penguinHuddleGroup.position.set(this.vehicleX, lift, this.vehicleZ);
    this.penguinHuddleGroup.rotation.y = this.vehicleYaw;
    this.penguinHuddleGroup.visible = true;

    this.repositionPenguinHuddle();
    for (let i = 0; i < this.penguinHuddleEntries.length; i++) {
      const p = this.penguinHuddleEntries[i];
      this.penguinKnockTimers[i] = 0;
      this.penguinCooldowns[i] = 0;
      p.group.position.x = p.baseX;
      p.group.position.z = p.baseZ;
      p.group.rotation.set(0, p.baseYaw, 0);
    }
  }

  public setVehicleCameraMode(mode: VehicleCameraMode): void {
    this.vehicleCamMode = mode;
    this.vehicleGroup.visible = this.vehicleActive && mode !== 'fpv';
    this.syncTerrainVisualStyle();
    if (mode !== 'orbit' && this.vehicleActive) {
      this.config.liveCamera = 'vehicle-chase';
      this.camGoalPos = null;
      this.camGoalTarget = null;
    } else if (this.config.liveCamera === 'vehicle-chase') {
      this.config.liveCamera = 'manual';
      if (Math.abs(this.camera.fov - 45) > 0.1 || Math.abs(this.camera.near - 0.15) > 0.01) {
        this.camera.fov = 45;
        this.camera.near = 0.15;
        this.camera.updateProjectionMatrix();
      }
    }
    this.emitVehicleTelemetry(true);
  }

  public spawnVehicleAtLatLon(lat: number, lon: number): void {
    const [x, z] = latLonToXZ(lat, lon);
    this.vehicleX = x;
    this.vehicleZ = z;
    this.vehicleSpeed = 0;
    this.vehiclePitch = 0;
    this.vehicleRoll = 0;
    this.vehicleYaw = Math.atan2(-x, -z);
    if (this.vehicleKind === 'twin-otter') {
      this.aircraftAlt = Math.max(0.55, this.aircraftAlt);
    }
    this.emitVehicleTelemetry(true);
  }

  public setVehicleInput(
    action: 'forward' | 'backward' | 'left' | 'right' | 'boost' | 'up' | 'down',
    pressed: boolean
  ): void {
    this.vehicleKeys[action] = pressed;
  }

  public setVehicleAnalog(throttle: number, steer: number): void {
    this.vehicleAnalog.throttle = clamp(throttle, -1, 1);
    this.vehicleAnalog.steer = clamp(steer, -1, 1);
  }

  private getSurfaceWorldY(x: number, z: number): { y: number; zone: string; elevM: number } {
    const ex = this.config.verticalExaggeration;
    const landScale = LAND_ELEV_SCALE * ex;
    const bathyScale = BATHY_ELEV_SCALE * ex;
    if (this.config.baseMode === 'bedrock' && this.config.explodeAmount < 0.08) {
      const bedM = sampleGridBilinear(this.grid.bedrockM, this.grid.res, x, z);
      const y = bedM >= 0 ? bedM * landScale : Math.max(-0.92, bedM * bathyScale * 0.88);
      return { y: y - 0.35 * this.explodeCurrent, zone: bedM >= 0 ? 'Bedrock' : 'Basin', elevM: bedM };
    }
    const iceM = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, x, z);
    const lift = 2.15 * this.explodeCurrent;
    if (iceM > 1) {
      return {
        y: 0.05 + iceM * landScale + lift,
        zone: iceM < 120 ? 'Ice Shelf' : 'Ice Sheet',
        elevM: iceM,
      };
    }
    return { y: 0.072 + lift, zone: 'Sea Ice / Ocean', elevM: 0 };
  }

  private emitVehicleTelemetry(force = false): void {
    if (!this.callbacks.onVehicleTelemetry) return;
    const now = performance.now();
    if (!force && now - this.lastTelemetryTs < 120) return;
    this.lastTelemetryTs = now;

    const [lat, lon] = xzToLatLon(this.vehicleX, this.vehicleZ);
    const surf = this.getSurfaceWorldY(this.vehicleX, this.vehicleZ);
    const headingDeg = ((Math.atan2(Math.sin(this.vehicleYaw), -Math.cos(this.vehicleYaw)) * 180) / Math.PI + 360) % 360;
    const isAir = this.vehicleKind === 'twin-otter' && this.aircraftAlt > 0.08;
    const speedUnit: 'km/h' | 'kt' = this.vehicleKind === 'twin-otter' ? 'kt' : 'km/h';
    const speedValue =
      this.vehicleKind === 'twin-otter'
        ? Math.round(Math.abs(this.vehicleSpeed) * 188)
        : Math.round(Math.abs(this.vehicleSpeed) * 112);
    const speedDisplay = `${speedValue} ${speedUnit}`;
    const distanceFromPoleKm = Math.round(((90 + lat) * Math.PI * 6371) / 180);
    const probe = buildProbeReading(
      this.vehicleX,
      this.vehicleZ,
      this.config.month,
      this.simTime,
      this.liveWeather
    );

    // Find nearest research station & bearing in world XZ plane
    let nearestStationName = 'Union Glacier';
    let nearestStationDistKm = 0;
    let nearestStationBearingDeg = 0;
    let bestSq = Infinity;
    for (let i = 0; i < RESEARCH_STATIONS.length; i++) {
      const st = RESEARCH_STATIONS[i];
      const [sx, sz] = latLonToXZ(st.lat, st.lon);
      const dx = sx - this.vehicleX;
      const dz = sz - this.vehicleZ;
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) {
        bestSq = sq;
        nearestStationName = st.shortName;
        nearestStationDistKm = Math.round(Math.sqrt(sq) * 395);
        nearestStationBearingDeg = Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360);
      }
    }

    this.callbacks.onVehicleTelemetry({
      active: this.vehicleActive,
      kind: this.vehicleKind,
      cameraMode: this.vehicleCamMode,
      lat,
      lon,
      headingDeg: Math.round(headingDeg),
      speedDisplay,
      speedValue,
      speedUnit,
      altitudeM: Math.round(Math.max(0, surf.elevM) + (this.vehicleKind === 'twin-otter' ? this.aircraftAlt * 1800 : 0)),
      zone: isAir ? 'Airborne' : surf.zone,
      distanceFromPoleKm,
      pitchDeg: Math.round((-this.vehiclePitch * 180) / Math.PI),
      rollDeg: Math.round((-this.vehicleRoll * 180) / Math.PI),
      ambientTempC: probe.temperatureC,
      windSpeedMs: probe.windSpeedMs,
      windDirDeg: probe.windDirDeg,
      iceThicknessM: probe.iceThicknessM,
      solarElevDeg: probe.solarElevDeg,
      nearestStationName,
      nearestStationDistKm,
      nearestStationBearingDeg,
      nearestPenguinDistM: this.nearestPenguinDistM,
      wildlifeHits: this.wildlifeHits,
    });
  }

  private updateVehicle(dt: number): void {
    if (!this.vehicleActive) return;

    const isAir = this.vehicleKind === 'twin-otter';
    const k = this.vehicleKeys;

    const keySteer = (k.left ? 1 : 0) - (k.right ? 1 : 0);
    const keyThrottle = (k.forward ? 1 : 0) - (k.backward ? 1 : 0);
    const steerInput =
      Math.abs(this.vehicleAnalog.steer) > 0.04 ? this.vehicleAnalog.steer : keySteer;
    const throttleInput =
      Math.abs(this.vehicleAnalog.throttle) > 0.04 ? this.vehicleAnalog.throttle : keyThrottle;

    // Tuned so crossing the full 20-unit Antarctica disc takes ~60 seconds in Snowcat
    const maxSpeed = isAir ? (k.boost ? 1.15 : 0.66) : k.boost ? 0.62 : 0.34;
    const accel = isAir ? 1.35 : 0.95;
    const drag = isAir ? 1.4 : 3.6;

    if (throttleInput !== 0) {
      this.vehicleSpeed += throttleInput * accel * dt;
    } else {
      const decay = Math.exp(-drag * dt);
      this.vehicleSpeed *= decay;
      if (Math.abs(this.vehicleSpeed) < 0.008) this.vehicleSpeed = 0;
    }
    this.vehicleSpeed = clamp(this.vehicleSpeed, isAir ? -0.2 : -0.24, maxSpeed);

    // Steering angular velocity
    const turnRate = isAir ? 1.55 : 1.95;
    const turnScale = isAir ? 0.55 + clamp(Math.abs(this.vehicleSpeed) * 0.4, 0, 0.7) : 1.0;
    const reverseFlip = !isAir && this.vehicleSpeed < -0.05 ? -1 : 1;
    this.vehicleYaw += steerInput * turnRate * turnScale * reverseFlip * dt;

    // Move forward along yaw (+Z is forward in model space)
    const nextX = this.vehicleX + Math.sin(this.vehicleYaw) * this.vehicleSpeed * dt;
    const nextZ = this.vehicleZ + Math.cos(this.vehicleYaw) * this.vehicleSpeed * dt;
    const r = Math.hypot(nextX, nextZ);
    const maxR = R_DISC - 0.32;
    if (r > maxR) {
      const s = maxR / r;
      this.vehicleX = nextX * s;
      this.vehicleZ = nextZ * s;
      this.vehicleSpeed *= 0.65;
    } else {
      this.vehicleX = nextX;
      this.vehicleZ = nextZ;
    }

    const surf = this.getSurfaceWorldY(this.vehicleX, this.vehicleZ);

    if (isAir) {
      const altInput = (k.up ? 1 : 0) - (k.down ? 1 : 0);
      this.aircraftAlt = clamp(this.aircraftAlt + altInput * 1.15 * dt, 0.0, 3.0);

      const targetRoll = -steerInput * 0.42;
      const targetPitch = -altInput * 0.28 + (throttleInput < 0 ? 0.06 : 0);
      this.vehicleRoll = THREE.MathUtils.damp(this.vehicleRoll, targetRoll, 6.0, dt);
      this.vehiclePitch = THREE.MathUtils.damp(this.vehiclePitch, targetPitch, 6.0, dt);

      this.vehicleGroup.position.set(this.vehicleX, surf.y + this.aircraftAlt, this.vehicleZ);

      // Spin propellers proportional to speed + idle
      const propSpin = (8.0 + Math.abs(this.vehicleSpeed) * 28.0) * dt;
      this.twinOtterRig.leftProp.rotation.z += propSpin;
      this.twinOtterRig.rightProp.rotation.z -= propSpin;
      this.twinOtterRig.beacon.visible = Math.sin(this.simTime * 6.5) > 0;
    } else {
      // Snowcat hugs terrain slope cleanly via finite-difference normal
      const probeDist = 0.16;
      const fx = Math.sin(this.vehicleYaw) * probeDist;
      const fz = Math.cos(this.vehicleYaw) * probeDist;
      const rx = Math.cos(this.vehicleYaw) * probeDist;
      const rz = -Math.sin(this.vehicleYaw) * probeDist;

      const hF = this.getSurfaceWorldY(this.vehicleX + fx, this.vehicleZ + fz).y;
      const hB = this.getSurfaceWorldY(this.vehicleX - fx, this.vehicleZ - fz).y;
      const hR = this.getSurfaceWorldY(this.vehicleX + rx, this.vehicleZ + rz).y;
      const hL = this.getSurfaceWorldY(this.vehicleX - rx, this.vehicleZ - rz).y;

      const targetPitch = clamp(-Math.atan2(hF - hB, probeDist * 2), -0.45, 0.45);
      const targetRoll = clamp(Math.atan2(hL - hR, probeDist * 2), -0.35, 0.35);
      this.vehiclePitch = THREE.MathUtils.damp(this.vehiclePitch, targetPitch, 10.0, dt);
      this.vehicleRoll = THREE.MathUtils.damp(this.vehicleRoll, targetRoll, 10.0, dt);

      this.vehicleGroup.position.set(this.vehicleX, surf.y + 0.005, this.vehicleZ);

      // Rotate bogie wheels proportional to track travel
      const wheelDelta = this.vehicleSpeed * dt * 18.0;
      for (let i = 0; i < this.snowcatRig.wheels.length; i++) {
        this.snowcatRig.wheels[i].rotation.x += wheelDelta;
      }
      // Subtle strobe beacon intensity pulse
      this.snowcatRig.beaconMat.emissiveIntensity = Math.sin(this.simTime * 8.0) > 0.25 ? 2.4 : 0.35;
      const glowMat = this.snowcatRig.headlightGlow.material as THREE.MeshBasicMaterial;
      glowMat.opacity =
        this.config.lighting === 'polar-night' || this.config.lighting === 'golden-rim' ? 0.3 : 0.14;
    }

    this.vehicleGroup.rotation.order = 'YXZ';
    this.vehicleGroup.rotation.y = this.vehicleYaw;
    this.vehicleGroup.rotation.x = this.vehiclePitch;
    this.vehicleGroup.rotation.z = this.vehicleRoll;

    // Keep vehicle hidden in FPV so camera sits cleanly behind our crisp windshield frame with zero cab clipping
    this.vehicleGroup.visible = this.vehicleActive && this.vehicleCamMode !== 'fpv';

    // Check penguin proximity & collisions (dancing huddle + mapped penguin colonies!)
    let minPengWorldDist = Infinity;
    const canStrike = !isAir || this.aircraftAlt < 0.14;
    const movingFast = Math.abs(this.vehicleSpeed) > 0.03;

    if (this.penguinHuddleGroup.visible) {
      const cosH = Math.cos(this.penguinHuddleGroup.rotation.y);
      const sinH = Math.sin(this.penguinHuddleGroup.rotation.y);
      for (let i = 0; i < this.penguinHuddleEntries.length; i++) {
        if (this.penguinCooldowns[i] > 0) this.penguinCooldowns[i] = Math.max(0, this.penguinCooldowns[i] - dt);
        const p = this.penguinHuddleEntries[i];
        const wx = this.penguinHuddleGroup.position.x + p.baseX * cosH + p.baseZ * sinH;
        const wz = this.penguinHuddleGroup.position.z - p.baseX * sinH + p.baseZ * cosH;
        const d = Math.hypot(wx - this.vehicleX, wz - this.vehicleZ);
        if (d < minPengWorldDist) minPengWorldDist = d;

        if (canStrike && movingFast && d < 0.085 && this.penguinCooldowns[i] <= 0) {
          this.penguinCooldowns[i] = 4.2;
          this.penguinKnockTimers[i] = 3.8;
          this.wildlifeHits += 1;
          this.vehicleSpeed *= 0.45;
          const [ilat, ilon] = xzToLatLon(wx, wz);
          this.callbacks.onWildlifeIncident?.({
            id: ++this.lastIncidentId,
            count: this.wildlifeHits,
            targetName: i % 3 === 2 ? 'Adélie Penguin' : 'Emperor Penguin',
            lat: ilat,
            lon: ilon,
            lawIndex: (this.wildlifeHits - 1) % 4,
            estimatedFineUsd: this.wildlifeHits * 10000,
          });
        }
      }
    }

    for (let i = 0; i < this.colonyPositions.length; i++) {
      const c = this.colonyPositions[i];
      if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
      const d = Math.hypot(c.x - this.vehicleX, c.z - this.vehicleZ);
      if (d < minPengWorldDist) minPengWorldDist = d;

      if (canStrike && movingFast && d < 0.19 && c.cooldown <= 0) {
        c.cooldown = 6.0;
        this.wildlifeHits += 1;
        this.vehicleSpeed *= 0.4;
        this.callbacks.onWildlifeIncident?.({
          id: ++this.lastIncidentId,
          count: this.wildlifeHits,
          targetName: c.name,
          lat: c.lat,
          lon: c.lon,
          lawIndex: (this.wildlifeHits - 1) % 4,
          estimatedFineUsd: this.wildlifeHits * 10000,
        });
      }
    }

    this.nearestPenguinDistM =
      minPengWorldDist < 1.25 ? Math.max(1, Math.round(minPengWorldDist * 42)) : null;

    _vehWorldPos.copy(this.vehicleGroup.position);
    this.vehicleWake.update(dt, this.vehicleCamMode !== 'fpv', _vehWorldPos, this.vehicleYaw, this.vehicleSpeed, isAir);
    this.emitVehicleTelemetry(false);
  }

  public flyToLatLon(lat: number, lon: number): void {
    const [x, z] = latLonToXZ(lat, lon);
    const iceM = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, x, z);
    const y =
      (iceM > 1 ? 0.05 + iceM * LAND_ELEV_SCALE * this.config.verticalExaggeration : 0.06) +
      this.explodeCurrent * 2.15;
    this.camGoalTarget = new THREE.Vector3(x, y, z);

    const dirX = x === 0 && z === 0 ? 0 : x / Math.hypot(x, z);
    const dirZ = x === 0 && z === 0 ? 1 : z / Math.hypot(x, z);
    this.camGoalPos = new THREE.Vector3(x + dirX * 4.4, y + 4.2, z + dirZ * 4.4);
  }

  public flyCloseToFeature(lat: number, lon: number, dist = 1.35): void {
    const [x, z] = latLonToXZ(lat, lon);
    const iceM = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, x, z);
    const y =
      (iceM > 1 ? 0.05 + iceM * LAND_ELEV_SCALE * this.config.verticalExaggeration : 0.065) +
      this.explodeCurrent * 2.15;
    this.camGoalTarget = new THREE.Vector3(x, y + 0.08, z);

    const dirX = x === 0 && z === 0 ? 0 : x / Math.hypot(x, z);
    const dirZ = x === 0 && z === 0 ? 1 : z / Math.hypot(x, z);
    this.camGoalPos = new THREE.Vector3(x + dirX * dist, y + Math.max(0.45, dist * 0.42), z + dirZ * dist);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (ev: Event): void => {
    ev.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerDown = (ev: PointerEvent): void => {
    this.pointerDownPos.x = ev.clientX;
    this.pointerDownPos.y = ev.clientY;
  };

  private handlePointerLeave = (): void => {
    this.probeReticle.visible = false;
    this.callbacks.onHoverProbe(null);
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    const now = performance.now();
    if (now - this.lastProbeTs < 48) return;
    this.lastProbeTs = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _vec2.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    _vec2.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.layers.set(0);
    this.raycaster.setFromCamera(_vec2, this.camera);

    const pickTarget =
      this.config.baseMode === 'bedrock' && this.config.explodeAmount < 0.08
        ? this.bedrockGroup.children[0]
        : this.iceGroup.children[0];
    const hits = this.raycaster.intersectObject(pickTarget, false);
    if (hits.length > 0) {
      const pt = hits[0].point;
      if (Math.hypot(pt.x, pt.z) <= R_DISC - 0.04) {
        this.probeReticle.visible = true;
        this.probeReticle.position.set(pt.x, pt.y + 0.09, pt.z);
        this.callbacks.onHoverProbe(
          buildProbeReading(pt.x, pt.z, this.config.month, this.simTime, this.liveWeather)
        );
        this.renderer.domElement.style.cursor = 'crosshair';
        return;
      }
    }

    this.probeReticle.visible = false;
    this.renderer.domElement.style.cursor = 'grab';
    this.callbacks.onHoverProbe(null);
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _vec2.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    _vec2.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.layers.set(1);
    this.raycaster.setFromCamera(_vec2, this.camera);

    const activeProxies = this.markerEntries
      .filter((e) => {
        if (e.kind === 'station') return this.config.layers.stations;
        if (e.kind === 'lake') return this.config.layers.subglacialLakes;
        if (e.kind === 'wildlife') return this.config.layers.wildlife;
        if (e.kind === 'core') return this.config.layers.iceCores;
        if (e.kind === 'iceberg') return this.config.layers.icebergs;
        return false;
      })
      .map((e) => e.hitProxy);

    const hits = this.raycaster.intersectObjects(activeProxies, false);
    if (hits.length > 0) {
      const data = hits[0].object.userData as SelectedFeature;
      this.setSelectedFeature(data);
      this.callbacks.onSelectFeature(data);
    }
  };

  private updateLiveCamera(dt: number): void {
    const mode = this.config.liveCamera;
    if (mode === 'manual') return;

    const t = this.simTime;
    const exLift = this.explodeCurrent * 2.15;

    if (mode === 'orbit-recon') {
      const ang = t * 0.14;
      _camGoal.set(Math.sin(ang) * 18.5, 11.8 + Math.sin(t * 0.22) * 2.1, Math.cos(ang) * 18.5);
      _tgtGoal.set(0, 0.2 + exLift * 0.4, 0);
    } else if (mode === 'jetstream') {
      const ang = t * 0.22;
      _camGoal.set(Math.sin(ang) * 9.8, 3.3 + exLift * 0.7, -Math.cos(ang) * 9.8);
      const ahead = ang + 0.55;
      _tgtGoal.set(Math.sin(ahead) * 6.8, 0.45 + exLift * 0.5, -Math.cos(ahead) * 6.8);
    } else if (mode === 'ridge-run') {
      const u = Math.sin(t * 0.2) * 0.5 + 0.5;
      const [ax, az] = latLonToXZ(-74.0, 165.0);
      const [bx, bz] = latLonToXZ(-85.0, 175.0);
      const tx = lerp(ax, bx, u);
      const tz = lerp(az, bz, u);
      _camGoal.set(tx + 2.4, 2.35 + exLift, tz + 1.8);
      _tgtGoal.set(tx - 1.2, 0.35 + exLift, tz - 0.8);
    } else if (mode === 'station-cam') {
      const st = RESEARCH_STATIONS.find((s) => s.id === this.activeStationId) || RESEARCH_STATIONS[0];
      const [sx, sz] = latLonToXZ(st.lat, st.lon);
      const groundY =
        (sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, sx, sz) *
          LAND_ELEV_SCALE *
          this.config.verticalExaggeration +
          0.08) +
        exLift;
      const pan = Math.sin(t * 0.16) * 0.5;
      const lookAng = Math.atan2(-sx, -sz) + pan;
      _camGoal.set(sx - Math.sin(lookAng) * 0.45, groundY + 0.52, sz - Math.cos(lookAng) * 0.45);
      _tgtGoal.set(sx + Math.sin(lookAng) * 4.5, groundY + 0.35, sz + Math.cos(lookAng) * 4.5);
    } else if (mode === 'vehicle-chase' && this.vehicleActive) {
      const isAir = this.vehicleKind === 'twin-otter';
      const sinY = Math.sin(this.vehicleYaw);
      const cosY = Math.cos(this.vehicleYaw);
      const vy = this.vehicleGroup.position.y;
      let targetFov = 45;
      let speedAlpha = 6.5;

      if (this.vehicleCamMode === 'fpv') {
        // Unobstructed driver/pilot eye position aligned with cockpit height & zero near clipping
        const fwdOffset = isAir ? 0.08 : 0.036;
        const eyeHeight = isAir ? 0.135 : 0.072;
        const lookDist = isAir ? 1.9 : 1.35;
        const lookY = isAir ? vy + 0.075 - this.vehiclePitch * 0.8 : vy + 0.044 - this.vehiclePitch * 0.6;
        _camGoal.set(this.vehicleX + sinY * fwdOffset, vy + eyeHeight, this.vehicleZ + cosY * fwdOffset);
        _tgtGoal.set(this.vehicleX + sinY * lookDist, lookY, this.vehicleZ + cosY * lookDist);
        targetFov = isAir ? 66 : 68;
        speedAlpha = 14.0;
      } else if (this.vehicleCamMode === 'overview') {
        const dist = isAir ? 3.2 : 2.6;
        const height = isAir ? 2.8 : 2.4;
        _camGoal.set(this.vehicleX - sinY * dist, vy + height, this.vehicleZ - cosY * dist);
        _tgtGoal.set(this.vehicleX + sinY * 0.18, vy + 0.06, this.vehicleZ + cosY * 0.18);
        targetFov = 45;
        speedAlpha = 5.5;
      } else {
        const dist = isAir ? 0.92 : 0.48;
        const height = isAir ? 0.36 : 0.21;
        const lookAhead = isAir ? 0.55 : 0.26;
        _camGoal.set(this.vehicleX - sinY * dist, vy + height, this.vehicleZ - cosY * dist);
        _tgtGoal.set(this.vehicleX + sinY * lookAhead, vy + 0.06, this.vehicleZ + cosY * lookAhead);
        targetFov = 45;
        speedAlpha = 7.0;
      }

      const targetNear = this.vehicleCamMode === 'fpv' ? 0.02 : 0.15;
      if (Math.abs(this.camera.fov - targetFov) > 0.15 || Math.abs(this.camera.near - targetNear) > 0.005) {
        this.camera.fov = lerp(this.camera.fov, targetFov, 1 - Math.exp(-8 * dt));
        this.camera.near = targetNear;
        this.camera.updateProjectionMatrix();
      }

      const alpha = 1 - Math.exp(-speedAlpha * dt);
      this.camera.position.lerp(_camGoal, alpha);
      this.controls.target.lerp(_tgtGoal, alpha);
      return;
    }

    if (Math.abs(this.camera.fov - 45) > 0.15 || Math.abs(this.camera.near - 0.15) > 0.005) {
      this.camera.fov = lerp(this.camera.fov, 45, 1 - Math.exp(-6 * dt));
      this.camera.near = 0.15;
      this.camera.updateProjectionMatrix();
    }

    const alpha = 1 - Math.exp(-3.2 * dt);
    this.camera.position.lerp(_camGoal, alpha);
    this.controls.target.lerp(_tgtGoal, alpha);
  }

  private projectLabels(): void {
    if (!this.callbacks.onLabelsProject) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const showPlaces = this.config.layers.labels;
    const showStations = this.config.layers.stationLabels && this.config.layers.stations;
    const ex = this.config.verticalExaggeration;
    const lift = this.explodeCurrent * 2.15;

    for (let i = 0; i < this.placeProjCache.length; i++) {
      const item = this.placeProjCache[i];
      const out = this.projectedPlaces[i];
      if (!showPlaces || (item.isAfrica && !this.config.layers.africaContext)) {
        out.visible = false;
        continue;
      }
      if (item.isAfrica) {
        _proj.set(item.x, item.elevY ?? 0.3, item.z);
      } else {
        const elev =
          this.config.baseMode === 'bedrock'
            ? Math.max(0, sampleGridBilinear(this.grid.bedrockM, this.grid.res, item.x, item.z))
            : sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, item.x, item.z);
        _proj.set(item.x, 0.18 + elev * LAND_ELEV_SCALE * ex + lift, item.z);
      }
      _proj.project(this.camera);
      out.visible = _proj.z >= -1 && _proj.z <= 1 && Math.abs(_proj.x) <= 1.05 && Math.abs(_proj.y) <= 1.05;
      out.x = (_proj.x * 0.5 + 0.5) * w;
      out.y = (-_proj.y * 0.5 + 0.5) * h;
    }

    // Reset placed screen-space collision buffer (zero allocation)
    this.placedLabelXY.length = 0;

    // Pass 1: Selected station always wins and reserves space first
    let selectedIdx = -1;
    if (this.selectedFeature?.kind === 'station') {
      selectedIdx = this.stationProjCache.findIndex((s) => s.id === this.selectedFeature?.id);
    }

    const placeStation = (i: number, force: boolean) => {
      const item = this.stationProjCache[i];
      const out = this.projectedStations[i];
      if (!force && !showStations) {
        out.visible = false;
        return;
      }
      const elev = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, item.x, item.z);
      _proj.set(item.x, 0.4 + elev * LAND_ELEV_SCALE * ex + lift, item.z);
      _proj.project(this.camera);
      const dist = this.camera.position.distanceTo(
        _vec3.set(item.x, 0.4 + elev * LAND_ELEV_SCALE * ex + lift, item.z)
      );
      if (
        _proj.z < -1 ||
        _proj.z > 1 ||
        Math.abs(_proj.x) > 1.04 ||
        Math.abs(_proj.y) > 1.04 ||
        (!force && dist > item.maxDist)
      ) {
        out.visible = false;
        return;
      }
      const sx = (_proj.x * 0.5 + 0.5) * w;
      const sy = (-_proj.y * 0.5 + 0.5) * h;

      if (!force) {
        for (let k = 0; k < this.placedLabelXY.length; k++) {
          const prev = this.placedLabelXY[k];
          if (Math.abs(sx - prev.x) < 62 && Math.abs(sy - prev.y) < 18) {
            out.visible = false;
            return;
          }
        }
      }
      out.visible = true;
      out.x = sx;
      out.y = sy;
      this.placedLabelXY.push({ x: sx, y: sy });
    };

    if (selectedIdx >= 0) placeStation(selectedIdx, true);
    for (let pTier = 1; pTier <= 3; pTier++) {
      for (let i = 0; i < this.stationProjCache.length; i++) {
        if (i === selectedIdx || this.stationProjCache[i].priority !== pTier) continue;
        placeStation(i, false);
      }
    }

    this.callbacks.onLabelsProject(this.projectedPlaces, this.projectedStations);
  }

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
      this.simTime += dt;
    }

    this.explodeCurrent = THREE.MathUtils.damp(
      this.explodeCurrent,
      this.config.explodeAmount,
      6.0,
      dt
    );

    const ex = this.explodeCurrent;
    this.bedrockGroup.position.y = -0.35 * ex;
    this.oceanMesh.position.y = 0.035 + 0.42 * ex;
    this.currentSystem.group.position.y = 0.05 + 0.65 * ex;
    this.iceGroup.position.y = 2.15 * ex;
    this.windSystem.object.position.y = 3.15 * ex;
    this.isobarsGroup.position.y = 0.28 + 3.45 * ex;
    this.cloudMesh.position.y = 1.65 + 3.25 * ex;
    this.auroraMesh.position.y = 3.95 * ex;

    this.oceanMat.opacity =
      this.config.baseMode === 'bedrock' ? lerp(0.24, 0.28, ex) : lerp(0.32, 0.22, ex);

    if (this.config.layers.winds) {
      this.windSystem.update(
        this.config.isPlaying ? dt : 0,
        this.simTime,
        this.config.month,
        this.config.windSpeedScale,
        this.config.verticalExaggeration
      );
    }

    if (this.config.layers.currents) {
      this.currentSystem.update(this.simTime);
    }
    if (this.config.layers.clouds) {
      this.cloudMesh.rotation.z = -this.simTime * 0.042;
    }
    if (this.config.layers.isobars) {
      this.isobarsGroup.rotation.y = -this.simTime * 0.045;
    }
    if (this.config.layers.aurora) {
      this.auroraMat.uniforms.uTime.value = this.simTime;
    }
    if (this.config.layers.wildlife) {
      const t = this.simTime;
      for (let i = 0; i < this.wildlifeAnims.length; i++) {
        const w = this.wildlifeAnims[i];
        const ph = t + w.phase;
        if (w.kind === 'albatross') {
          const orbitAng = ph * 0.55;
          w.actor.position.set(Math.sin(orbitAng) * 0.36, w.baseY + Math.sin(ph * 1.4) * 0.055, Math.cos(orbitAng) * 0.36);
          w.actor.rotation.y = orbitAng + Math.PI * 0.5;
          w.actor.rotation.z = -0.22;
        } else if (w.kind === 'whale') {
          w.actor.position.y = w.baseY + Math.sin(ph * 0.72) * 0.045;
          w.actor.rotation.x = Math.cos(ph * 0.72) * 0.16;
        } else if (w.kind === 'penguin') {
          if (w.penguins && w.penguins.length > 0) {
            for (let pi = 0; pi < w.penguins.length; pi++) {
              const p = w.penguins[pi];
              const pt = t * p.waddleSpeed + w.phase + p.phase;
              const sway = Math.sin(pt);
              const hop = Math.max(0, Math.sin(pt * 2.0)) * p.hopAmp;
              p.group.position.set(p.baseX + sway * 0.012, 0.022 + hop, p.baseZ);
              p.group.rotation.z = sway * 0.2;
              p.group.rotation.y = p.baseYaw + Math.sin(pt * 0.5) * 0.24;
              const flap = 0.25 + Math.abs(Math.sin(pt * 1.6)) * 0.65;
              p.leftFlipper.rotation.z = -flap;
              p.rightFlipper.rotation.z = flap;
              p.head.rotation.y = Math.sin(pt * 0.85) * 0.28;
              p.head.rotation.x = Math.sin(pt * 1.7) * 0.12;
            }
          } else {
            w.actor.rotation.z = Math.sin(ph * 2.1) * 0.08;
          }
        } else {
          // subtle seal breathing rise
          w.actor.scale.y = 1 + Math.sin(ph * 1.1) * 0.04;
        }
      }
    }

    // Expressive dancing penguin troupe summoned ahead of the Snowcat (always grounded to live terrain Y)
    if (this.penguinHuddleGroup.visible) {
      const lift = ex * 2.15;
      this.penguinHuddleGroup.position.y = lift;
      const cosH = Math.cos(this.penguinHuddleGroup.rotation.y);
      const sinH = Math.sin(this.penguinHuddleGroup.rotation.y);
      const t = this.simTime;
      for (let i = 0; i < this.penguinHuddleEntries.length; i++) {
        const p = this.penguinHuddleEntries[i];
        const wx = this.penguinHuddleGroup.position.x + p.baseX * cosH + p.baseZ * sinH;
        const wz = this.penguinHuddleGroup.position.z - p.baseX * sinH + p.baseZ * cosH;
        const by = this.getSurfaceWorldY(wx, wz).y - lift;
        this.penguinHuddleBaseY[i] = by;

        const pt = t * p.waddleSpeed + p.phase;
        const sway = Math.sin(pt);
        const knock = this.penguinKnockTimers[i];
        const hopUnit = p.hopAmp * 0.14;

        if (knock > 0) {
          this.penguinKnockTimers[i] = Math.max(0, knock - dt);
          const recover = Math.min(1, knock / 1.2);
          p.group.position.set(p.baseX, by + 0.002 * recover, p.baseZ);
          p.group.rotation.z = Math.PI * 0.48 * recover;
          p.group.rotation.x = Math.sin(knock * 9) * 0.25 * recover;
          p.group.rotation.y = p.baseYaw + knock * 2.5;
          p.leftFlipper.rotation.z = -1.2;
          p.rightFlipper.rotation.z = 1.2;
          continue;
        }
        p.group.rotation.x = 0;

        if (p.danceStyle === 0) {
          // Classic joyful left-right waddle & flipper flap
          p.group.position.set(
            p.baseX + sway * 0.003,
            by + Math.abs(Math.sin(pt)) * hopUnit * 0.35,
            p.baseZ
          );
          p.group.rotation.z = sway * 0.26;
          p.group.rotation.y = p.baseYaw + sway * p.turnAmp;
          const flap = 0.22 + Math.abs(Math.sin(pt * 1.8)) * 0.82;
          p.leftFlipper.rotation.z = -flap;
          p.rightFlipper.rotation.z = flap;
          p.head.rotation.y = Math.sin(pt * 0.9) * 0.34;
          p.head.rotation.x = Math.sin(pt * 2.0) * 0.14;
        } else if (p.danceStyle === 1) {
          // Happy hop-bounce dance with alternating flipper cheer
          const bounce = Math.max(0, Math.sin(pt * 1.35));
          p.group.position.set(p.baseX, by + bounce * bounce * hopUnit * 0.85, p.baseZ);
          p.group.rotation.z = Math.sin(pt * 0.7) * 0.18;
          p.group.rotation.y = p.baseYaw + Math.sin(pt * 0.55) * 0.45;
          p.leftFlipper.rotation.z = -(0.35 + bounce * 0.95);
          p.rightFlipper.rotation.z = 0.35 + Math.abs(Math.cos(pt * 1.35)) * 0.95;
          p.head.rotation.x = -0.18 * bounce;
          p.head.rotation.z = sway * 0.2;
        } else {
          // Side-shimmy head-bop groove
          p.group.position.set(
            p.baseX + Math.sin(pt * 0.8) * 0.004,
            by + Math.max(0, Math.cos(pt * 2.0)) * hopUnit * 0.45,
            p.baseZ + Math.cos(pt * 0.8) * 0.003
          );
          p.group.rotation.z = Math.cos(pt * 1.2) * 0.24;
          p.group.rotation.y = p.baseYaw + Math.sin(pt * 0.65) * 0.52;
          const wave = Math.sin(pt * 2.2) * 0.5 + 0.5;
          p.leftFlipper.rotation.z = -(0.2 + wave * 0.75);
          p.rightFlipper.rotation.z = 0.2 + (1 - wave) * 0.75;
          p.head.rotation.y = Math.cos(pt * 1.2) * 0.42;
          p.head.rotation.x = Math.sin(pt * 2.4) * 0.16;
        }
      }
    }

    this.updateVehicle(dt);

    // Live blowing snow crystals when flying low, in station cam, or driving
    const showSnow =
      this.config.liveCamera === 'station-cam' ||
      this.config.liveCamera === 'ridge-run' ||
      this.config.liveCamera === 'jetstream' ||
      (this.vehicleActive && this.vehicleCamMode === 'chase');
    this.snowSystem.object.visible = showSnow;
    if (showSnow) {
      this.snowSystem.update(
        this.config.isPlaying ? dt : 0,
        this.config.windSpeedScale,
        this.controls.target
      );
    }

    if (this.config.liveCamera !== 'manual') {
      this.updateLiveCamera(dt);
    } else if (this.camGoalPos && this.camGoalTarget) {
      this.camera.position.lerp(this.camGoalPos, 1 - Math.exp(-5.5 * dt));
      this.controls.target.lerp(this.camGoalTarget, 1 - Math.exp(-5.5 * dt));
      _vec3.copy(this.camera.position).sub(this.camGoalPos);
      if (_vec3.length() < 0.05) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
    }

    this.controls.update();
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
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.windSystem.dispose();
    this.snowSystem.dispose();
    this.vehicleWake.dispose();
    this.terminatorRig.dispose();
    this.currentSystem.dispose();
    this.activeIceTex?.dispose();
    this.activeBedrockTex?.dispose();
    this.activeSeaIceTex?.dispose();
    this.iceWireMat.dispose();
    this.bedrockWireMat.dispose();
    this.controls.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
