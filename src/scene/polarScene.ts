import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PolarAudioEngine } from '../utils/polarAudio';
import { isSoftwareWebGL } from '../utils/webglInfo';
import {
  ICEBERGS,
  ICE_CORE_SITES,
  PLACE_LABELS,
  RESEARCH_STATIONS,
  SUBGLACIAL_LAKES,
  WILDLIFE_SITES,
  buildProbeReading,
} from '../data/antarcticaData';
import { R_DISC, clamp, latLonToXZ, latLonToXZUnclamped, lerp, xzToLatLon } from '../data/polarMath';
import { computeOrbitalState } from '../data/astronomy';
import { COMPASS_CONTINENTS } from '../data/continentElevationData';
import { LIVE_CAM_STATION_IDS } from '../data/polarStories';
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
  BaseMapMode,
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
  getCachedTerrainGrid,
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

export interface ProjectedLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface AtlasContextMenuPayload {
  clientX: number;
  clientY: number;
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  onDisc: boolean;
  probe: ProbeReading | null;
  hitFeature: SelectedFeature | null;
  nearestStation: {
    id: string;
    shortName: string;
    name: string;
    country: string;
    lat: number;
    lon: number;
    distKm: number;
    hasWebcam: boolean;
  };
}

export interface PolarSceneCallbacks {
  onHoverProbe: (reading: ProbeReading | null) => void;
  onSelectFeature: (feature: SelectedFeature | null) => void;
  onLabelsProject?: (places: ProjectedLabel[], stations: ProjectedLabel[]) => void;
  onLiveCameraCancelled?: () => void;
  onVehicleTelemetry?: (tel: VehicleTelemetry) => void;
  onVehicleCameraCancelled?: () => void;
  onWildlifeIncident?: (incident: WildlifeIncident) => void;
  onInfragreenHud?: (hud: { headingDeg: number; refLat: number; refLon: number }) => void;
  onContextMenu?: (payload: AtlasContextMenuPayload) => void;
  onContextLost?: () => void;
  onSurfacePreloaded?: (mode: BaseMapMode) => void;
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
const _colWhite = new THREE.Color(0xffffff);
const _colCyanIce = new THREE.Color(0xb2f5ea);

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
  private readonly oceanWireMat: THREE.MeshBasicMaterial;
  private readonly cloudMat: THREE.MeshBasicMaterial;
  private readonly auroraMat: THREE.ShaderMaterial;

  private readonly bedrockGroup: THREE.Group;
  private readonly bedrockMesh: THREE.Mesh;
  private readonly bedrockWireMesh: THREE.Mesh;
  private readonly iceGroup: THREE.Group;
  private readonly iceMesh: THREE.Mesh;
  private readonly iceWireMesh: THREE.Mesh;
  private readonly oceanMesh: THREE.Mesh;
  private readonly oceanWireMesh: THREE.Mesh;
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
  private readonly infragreenContinentsGroup: THREE.Group;
  private readonly terminatorRig: PolarTerminatorRig;
  private lastInfraHudTs = 0;

  // Expedition Vehicle Fleet (Snowcat + Twin Otter)
  private readonly vehicleGroup: THREE.Group;
  private readonly snowcatRig: SnowcatRig;
  private readonly twinOtterRig: TwinOtterRig;
  private readonly vehicleWake: VehicleWakeSystem;
  private readonly vehicleAudio = new PolarAudioEngine({ ambientEnabled: false });
  private lastVehicleAudioTs = 0;
  private vehicleActive = false;
  private vehicleKind: VehicleKind = 'snowcat';
  private vehicleCamMode: VehicleCameraMode = 'chase';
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
  private longPressTimer: number | null = null;
  private activeTouchPointers = 0;
  private lastContextEmitTs = 0;

  private lastTexKey = '';
  private lastContours: boolean | null = null;
  private lastSeaIceMonth = -1;
  private lastExagg = -1;
  private lastMarkerBedrockMode: boolean | null = null;
  private activeIceTex: THREE.DataTexture | null = null;
  private activeBedrockTex: THREE.DataTexture | null = null;
  private activeSeaIceTex: THREE.DataTexture | null = null;
  private readonly iceTexCache = new Map<string, THREE.DataTexture>();
  private preloadTimer: number | null = null;
  private readonly _rayOrigin = new THREE.Vector3();
  private readonly _rayDown = new THREE.Vector3(0, -1, 0);
  private targetIceOpacity = 1.0;
  private currentIceOpacity = 1.0;
  private targetWireOpacity = 0.0;
  private currentWireOpacity = 0.0;

  private readonly placeProjCache: Array<{ id: string; tier: string; x: number; z: number; isAfrica?: boolean; elevY?: number }> = [];
  private readonly stationProjCache: Array<{
    id: string;
    x: number;
    z: number;
    priority: number;
    maxDist: number;
    isCam: boolean;
  }> = [];
  private readonly projectedPlaces: ProjectedLabel[] = [];
  private readonly projectedStations: ProjectedLabel[] = [];
  private readonly placedLabelXY: Array<{ x: number; y: number }> = [];

  constructor(container: HTMLElement, initialConfig: SceneConfig, callbacks: PolarSceneCallbacks) {
    this.container = container;
    this.config = { ...initialConfig, layers: { ...initialConfig.layers } };
    this.callbacks = callbacks;
    const isBedrock = this.config.baseMode === 'bedrock';
    this.currentIceOpacity = isBedrock ? 0.04 : 1.0;
    this.targetIceOpacity = this.currentIceOpacity;
    this.currentWireOpacity = isBedrock ? 0.14 : 0.0;
    this.targetWireOpacity = this.currentWireOpacity;

    this.isSoftwareGl = isSoftwareWebGL();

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
    this.controls.minDistance = 1.18;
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

    // High-resolution cached terrain grid (360x360, built once per session)
    this.grid = getCachedTerrainGrid();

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
    this.bedrockMesh = bedrockMesh;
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

    // Layer 2: Translucent Sea-Level Mesh so bedrock peaks & deep bathymetry stay clearly visible beneath water
    const oceanGeo = new THREE.RingGeometry(0.001, R_DISC - 0.01, 96, 16);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e4f7a,
      roughness: 0.2,
      metalness: 0.14,
      clearcoat: 0.72,
      clearcoatRoughness: 0.15,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.position.y = 0.035;
    this.oceanMesh.renderOrder = 3;
    this.scene.add(this.oceanMesh);

    this.oceanWireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.oceanWireMesh = new THREE.Mesh(oceanGeo, this.oceanWireMat);
    this.oceanWireMesh.position.y = 0.037;
    this.oceanWireMesh.renderOrder = 4;
    this.scene.add(this.oceanWireMesh);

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
    this.iceMesh = iceMesh;
    this.iceGroup.add(iceMesh);

    this.iceWireMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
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

    this.scene.add(this.stationsGroup);
    this.scene.add(this.wildlifeGroup);
    this.scene.add(this.coresGroup);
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

    // 3D InfraGreen Horizon Continent Relief Ring (visible in InfraGreen mode)
    this.infragreenContinentsGroup = new THREE.Group();
    this.infragreenContinentsGroup.name = 'infragreen-horizon-continents';
    const ringR = R_DISC + 4.1;
    const horizonList = COMPASS_CONTINENTS.filter((c) =>
      ['south-america', 'africa', 'australia', 'new-zealand', 'greenland'].includes(c.id)
    );
    for (const c of horizonList) {
      const az = (c.centerLon * Math.PI) / 180;
      const cx = Math.sin(az) * ringR;
      const cz = -Math.cos(az) * ringR;
      const cg = new THREE.Group();
      cg.position.set(cx, 0.3, cz);
      cg.rotation.y = -az;

      const shape = new THREE.Shape();
      const scaleXZ = c.id === 'new-zealand' ? 0.92 : c.id === 'greenland' ? 1.15 : 1.45;
      c.shapeXZ.forEach(([sx, sz], i) => {
        const px = sx * scaleXZ;
        const py = -sz * scaleXZ;
        if (i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      });
      shape.closePath();

      // True proportional height relative to Antarctica (2,500 m avg = 2.6 world units)
      const hAvg = Math.max(0.28, (c.avgElevM / 2500) * 2.6);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: hAvg,
        bevelEnabled: true,
        bevelThickness: c.isIceSheetDome ? 0.16 : 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({
        color: c.id === 'greenland' ? 0x86efac : 0x22c55e,
        emissive: c.id === 'greenland' ? 0x22c55e : 0x0f5132,
        emissiveIntensity: 0.45,
        roughness: 0.42,
        metalness: 0.14,
        transparent: true,
        opacity: 0.85,
      });
      cg.add(new THREE.Mesh(geo, mat));

      const edgeMat = new THREE.LineBasicMaterial({
        color: c.id === 'greenland' ? 0xdcfce7 : 0x4ade80,
        transparent: true,
        opacity: 0.72,
      });
      cg.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 22), edgeMat));

      // Peak spire proportional to peak elevation
      const spireH = Math.max(0.22, (c.peakElevM / 8849) * 2.2);
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, spireH, 8),
        new THREE.MeshStandardMaterial({
          color: 0xdcfce7,
          emissive: 0x4ade80,
          emissiveIntensity: 0.65,
        })
      );
      spire.position.set(
        c.peakOffsetXZ[0] * scaleXZ * 0.65,
        hAvg + spireH * 0.5,
        c.peakOffsetXZ[1] * scaleXZ * 0.65
      );
      cg.add(spire);

      // Subtle vertical sightline link down to horizon datum
      const beam = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, -0.3, 0),
          new THREE.Vector3(0, 0, 0),
        ]),
        new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.45 })
      );
      cg.add(beam);

      this.infragreenContinentsGroup.add(cg);
    }
    this.infragreenContinentsGroup.visible = false;
    this.scene.add(this.infragreenContinentsGroup);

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
      this.placeProjCache.push({ id: pl.id, tier: pl.tier, x, z });
      this.projectedPlaces.push({ id: pl.id, x: 0, y: 0, visible: false });
    }
    for (const al of AFRICA_LABELS) {
      const [x, z] = latLonToXZUnclamped(al.lat, al.lon);
      this.placeProjCache.push({ id: al.id, tier: al.tier, x, z, isAfrica: true, elevY: al.elevY ?? 0.3 });
      this.projectedPlaces.push({ id: al.id, x: 0, y: 0, visible: false });
    }
    for (const st of RESEARCH_STATIONS) {
      const [x, z] = latLonToXZ(st.lat, st.lon);
      const isCam = LIVE_CAM_STATION_IDS.has(st.id);
      let priority = 3;
      let maxDist = 3.2;
      if (isCam) {
        priority = 1;
        maxDist = 17.5;
      } else if (st.type === 'Year-round' || st.type === 'Camp') {
        priority = 2;
        maxDist = 5.4;
      }
      this.stationProjCache.push({ id: st.id, x, z, priority, maxDist, isCam });
      this.projectedStations.push({ id: st.id, x: 0, y: 0, visible: false });
    }

    this.applyConfig(this.config);
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTs = performance.now();
    this.tick();
    this.scheduleBackgroundSurfacePreload();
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
    // Invalidate cached temperature textures so live Open-Meteo temperatures refresh cleanly
    for (const [k, tex] of this.iceTexCache.entries()) {
      if (k.startsWith('temperature|')) {
        if (tex !== this.activeIceTex) tex.dispose();
        this.iceTexCache.delete(k);
      }
    }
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
    const bedrockCutaway = this.isBedrockCutaway();
    this.seaIceMesh.visible = next.layers.seaIce && !bedrockCutaway;
    this.auroraMesh.visible = next.layers.aurora;
    this.graticuleGroup.visible = next.layers.graticule;
    this.traversesGroup.visible = next.layers.traverses && !bedrockCutaway;
    this.tectonicsGroup.visible = next.layers.tectonics;
    this.transectGroup.visible = next.layers.transect;
    this.transectGroup.rotation.y = (-(next.transectAngleDeg - 90) * Math.PI) / 180;
    this.stationsGroup.visible = next.layers.stations;
    this.lakesGroup.visible = next.layers.subglacialLakes;
    this.wildlifeGroup.visible = next.layers.wildlife;
    this.coresGroup.visible = next.layers.iceCores;
    this.icebergsGroup.visible = next.layers.icebergs;
    this.africaGroup.visible = next.layers.africaContext && next.baseMode !== 'infragreen';
    this.infragreenContinentsGroup.visible = next.baseMode === 'infragreen';
    this.terminatorRig.group.visible = next.layers.sunTerminator;
    if (next.layers.sunTerminator) {
      const orb = computeOrbitalState(next.dayOfYear, next.utcHour);
      this.terminatorRig.update(orb.declinationDeg, orb.subsolarLonDeg, orb.moonPhaseRad, orb.moonSubLatDeg);
    }

    // In Bedrock mode, display the ice sheet as a near-zero opacity volume with subtle thin wireframe lines
    if (bedrockCutaway) {
      this.targetIceOpacity = 0.04;
      this.targetWireOpacity = 0.14;
      this.iceMesh.visible = true;
      this.iceWireMesh.visible = true;
      this.iceMat.transparent = true;
      this.iceMat.depthWrite = false;
    } else {
      this.targetIceOpacity = Math.max(0.01, next.iceOpacity);
      this.targetWireOpacity = next.layers.wireframe ? 0.42 : 0.0;
      this.iceMesh.visible = true;
      this.iceWireMesh.visible = next.layers.wireframe || this.currentWireOpacity > 0.005;
      this.iceMat.transparent = this.currentIceOpacity < 0.98;
      this.iceMat.depthWrite = this.currentIceOpacity >= 0.98;
    }

    const exaggChanged = Math.abs(next.verticalExaggeration - this.lastExagg) > 0.001;
    const modeChanged = bedrockCutaway !== this.lastMarkerBedrockMode;

    if (exaggChanged) {
      this.lastExagg = next.verticalExaggeration;
      updatePolarDiscHeights(this.iceGeo, this.grid, 'ice-surface', next.verticalExaggeration);
      updatePolarDiscHeights(this.bedrockGeo, this.grid, 'bedrock-bathy', next.verticalExaggeration);
    }

    if (exaggChanged || modeChanged) {
      this.lastMarkerBedrockMode = bedrockCutaway;
      this.repositionMarkers();
      if (this.penguinHuddleGroup.visible) {
        this.repositionPenguinHuddle();
      }
      this.refreshCoastlineAndGraticule();
      if (this.vehicleActive) {
        const snapSurf = this.getSurfaceWorldY(this.vehicleX, this.vehicleZ, true);
        const targetY = this.vehicleKind === 'twin-otter' ? snapSurf.y + this.aircraftAlt : snapSurf.y + 0.0005;
        this.vehicleGroup.position.set(this.vehicleX, targetY, this.vehicleZ);
        this.emitVehicleTelemetry(true);
      }
    }

    this.refreshSurfaceTextures();
    this.refreshSeaIceTexture();
    this.syncTerrainVisualStyle();
  }

  private isBedrockCutaway(): boolean {
    return this.config.baseMode === 'bedrock' && this.config.explodeAmount < 0.08;
  }

  private getTerrainSurfaceLocalY(x: number, z: number, useBedrock: boolean): number {
    const ex = this.config.verticalExaggeration;
    const landScale = LAND_ELEV_SCALE * ex;
    const bathyScale = BATHY_ELEV_SCALE * ex;
    if (useBedrock) {
      const bedM = sampleGridBilinear(this.grid.bedrockM, this.grid.res, x, z);
      return bedM >= 0 ? bedM * landScale : Math.max(-0.92, bedM * bathyScale * 0.88);
    }
    const iceM = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, x, z);
    return iceM > 1 ? 0.05 + iceM * landScale : 0.065;
  }

  private refreshCoastlineAndGraticule(): void {
    const bedrockCutaway = this.isBedrockCutaway();
    const coastLine = this.graticuleGroup.getObjectByName('coastline-outline');
    if (coastLine instanceof THREE.Line) {
      const pos = coastLine.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const cx = pos.getX(i);
        const cz = pos.getZ(i);
        pos.setY(i, this.getTerrainSurfaceLocalY(cx, cz, bedrockCutaway) + 0.015);
      }
      pos.needsUpdate = true;
    }
    // Hide floating lat/lon ice-plane rings during bedrock cutaway so they don't slice through basins
    for (const child of this.graticuleGroup.children) {
      if (child !== coastLine) {
        child.visible = !bedrockCutaway;
      }
    }
  }

  private applyLighting(preset: LightingPreset): void {
    if (this.config.baseMode === 'infragreen') {
      this.scene.background = new THREE.Color(0x02120a);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x02120a);
      this.hemiLight.color.setHex(0x7ef0a6);
      this.hemiLight.groundColor.setHex(0x042313);
      this.hemiLight.intensity = 1.05;
      this.keyLight.color.setHex(0xbbf7d0);
      this.keyLight.intensity = 2.05;
      this.keyLight.position.set(-14, 20, 12);
      this.rimLight.color.setHex(0x34d399);
      this.rimLight.intensity = 1.4;
      this.fillLight.intensity = 0.45;
      this.auroraMat.uniforms.uOpacity.value = 0.92;
      this.renderer.toneMappingExposure = 1.12;
      return;
    }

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

  private scheduleBackgroundSurfacePreload(): void {
    // Only preload bedrock so startup stays crisp and fast; other surfaces load on demand when selected
    const order: BaseMapMode[] = ['bedrock'];
    let idx = 0;

    const loadNext = () => {
      if (this.disposed || idx >= order.length) return;
      const mode = order[idx++];
      const contoursOn = this.config.layers.contours;
      const key = `${mode}|${this.config.month}|${contoursOn ? 1 : 0}`;
      if (!this.iceTexCache.has(key)) {
        const tex = createSurfaceTexture(
          this.grid,
          mode,
          false,
          this.config.month,
          contoursOn,
          this.maxAnisotropy,
          this.liveWeather
        );
        this.iceTexCache.set(key, tex);
      }
      this.callbacks.onSurfacePreloaded?.(mode);
      // Stagger each heavy canvas synthesis so the frame loop stays smooth
      this.preloadTimer = window.setTimeout(loadNext, mode === 'temperature' ? 360 : 220);
    };

    this.preloadTimer = window.setTimeout(loadNext, 420);
  }

  private refreshSurfaceTextures(): void {
    const contoursOn = this.config.layers.contours;
    const key = `${this.config.baseMode}|${this.config.month}|${contoursOn ? 1 : 0}`;
    if (key === this.lastTexKey) return;
    this.lastTexKey = key;

    let nextIceTex = this.iceTexCache.get(key);
    if (!nextIceTex) {
      nextIceTex = createSurfaceTexture(
        this.grid,
        this.config.baseMode,
        false,
        this.config.month,
        contoursOn,
        this.maxAnisotropy,
        this.liveWeather
      );
      this.iceTexCache.set(key, nextIceTex);
      this.callbacks.onSurfacePreloaded?.(this.config.baseMode);
    }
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
    const bedrockCutaway = this.isBedrockCutaway();
    const targetGroupY = bedrockCutaway ? this.bedrockGroup.position.y : this.iceGroup.position.y;

    // Fast analytical height-grid lookup replaces millions of synchronous triangle raycasts on mount/relief change
    const exactLocalY = (x: number, z: number): number =>
      this.getTerrainSurfaceLocalY(x, z, bedrockCutaway);

    for (const entry of this.markerEntries) {
      if (entry.kind === 'lake') {
        const bedY = this.getTerrainSurfaceLocalY(entry.x, entry.z, true);
        entry.mesh.position.y = bedY + 0.02;
      } else if (entry.kind === 'iceberg') {
        entry.mesh.position.y = 0.08;
      } else if (entry.kind === 'wildlife' && entry.subKind === 'whale') {
        // Keep whales breathing cleanly at the open ocean / ice-lead surface (never buried inside bedrock floor or under winter sea-ice)
        const waterSurfaceLocalY = !bedrockCutaway && this.seaIceMesh.visible ? 0.082 : 0.046;
        entry.mesh.position.y = Math.max(exactLocalY(entry.x, entry.z) + 0.016, waterSurfaceLocalY);
      } else if (entry.kind === 'wildlife' && entry.subKind === 'albatross') {
        entry.mesh.position.y = exactLocalY(entry.x, entry.z) + 0.65;
      } else if (entry.kind === 'station') {
        const groundY = exactLocalY(entry.x, entry.z);
        const minSurfaceY = !bedrockCutaway && this.seaIceMesh.visible ? 0.072 : -99;
        entry.mesh.position.y = Math.max(groundY, minSurfaceY) + 0.002;
      } else {
        // Penguins, seals, and ice cores sit flush on active terrain (bedrock or ice)
        const seaIceFloor = entry.kind === 'wildlife' && entry.subKind === 'seal' && !bedrockCutaway && this.seaIceMesh.visible ? 0.074 : -99;
        entry.mesh.position.y = Math.max(exactLocalY(entry.x, entry.z), seaIceFloor) + (bedrockCutaway ? 0.008 : 0.004);
      }
    }

    this.stationsGroup.position.y = targetGroupY;
    this.wildlifeGroup.position.y = targetGroupY;
    this.coresGroup.position.y = targetGroupY;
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

    this.iceWireMesh.visible = (showWire && iceVisible) || this.currentWireOpacity > 0.005;
    this.bedrockWireMesh.visible = showWire && (!iceVisible || this.config.baseMode === 'bedrock');
    this.oceanWireMesh.visible = showWire || this.config.baseMode === 'bedrock';

    const isInfra = this.config.baseMode === 'infragreen';
    this.iceWireMat.color.setHex(isInfra ? 0x4ade80 : 0x7dd3fc);
    this.oceanWireMat.color.setHex(isInfra ? 0x34d399 : 0x38bdf8);
    this.oceanWireMat.opacity = this.config.baseMode === 'bedrock' ? 0.24 : showWire ? 0.2 : 0.0;

    if (isInfra) {
      this.iceMat.color.setHex(showWire ? 0x166534 : 0xdcfce7);
      this.iceMat.emissive.setHex(0x0b3d20);
      this.iceMat.emissiveIntensity = showWire ? 0.25 : 0.42;
      this.iceMat.roughness = 0.92;
      this.seaIceMat.color.setHex(0x34d399);
      this.seaIceMat.opacity = showWire ? 0.42 : 0.62;
      this.bedrockMat.color.setHex(0x22c55e);
      this.cloudMat.opacity = this.config.cloudOpacity * (isFpv ? 0.22 : 0.36);
    } else if (showWire) {
      this.iceMat.color.setHex(0x112238);
      this.iceMat.emissive.setHex(0x000000);
      this.iceMat.emissiveIntensity = 0;
      this.iceMat.roughness = 0.96;
      this.seaIceMat.color.setHex(0x152c46);
      this.seaIceMat.opacity = 0.56;
      this.bedrockMat.color.setHex(0x4a5d75);
      this.cloudMat.opacity = this.config.cloudOpacity * (isFpv ? 0.36 : 0.65);
    } else if (isFpv) {
      // Soften bright snow glare in FPV even when wireframe is unchecked
      this.iceMat.color.setHex(0x7895b5);
      this.iceMat.emissive.setHex(0x000000);
      this.iceMat.emissiveIntensity = 0;
      this.iceMat.roughness = 0.95;
      this.seaIceMat.color.setHex(0x80a2c4);
      this.seaIceMat.opacity = 0.72;
      this.bedrockMat.color.setHex(0xcbd5e1);
      this.cloudMat.opacity = this.config.cloudOpacity * 0.45;
    } else {
      this.iceMat.color.setHex(0xffffff);
      this.iceMat.emissive.setHex(0x000000);
      this.iceMat.emissiveIntensity = 0;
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
      this.vehicleCamMode = 'chase';
    }
    this.syncTerrainVisualStyle();
  }

  public setVehicleActive(active: boolean, lat?: number, lon?: number): void {
    this.vehicleActive = active;
    if (active) {
      if (typeof lat === 'number' && typeof lon === 'number') {
        this.spawnVehicleAtLatLon(lat, lon);
      }
      this.vehicleCamMode = 'chase';
      this.vehicleGroup.visible = true;
      this.config.liveCamera = 'vehicle-chase';
      this.camGoalPos = null;
      this.camGoalTarget = null;
      this.vehicleAudio.ensureStarted();
      if (this.vehicleKind === 'snowcat') {
        this.spawnPenguinHuddleNearVehicle();
      } else {
        this.penguinHuddleGroup.visible = false;
      }
      this.syncTerrainVisualStyle();
      this.emitVehicleTelemetry(true);
    } else {
      this.vehicleAudio.updateVehicleAudio({
        active: false,
        kind: this.vehicleKind,
        speedNorm: 0,
      });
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

  public spawnPenguinHuddleAtLatLon(lat: number, lon: number): void {
    const [x, z] = latLonToXZ(lat, lon);
    const lift = this.explodeCurrent * 2.15;
    this.penguinHuddleGroup.position.set(x, lift, z);
    const camDx = this.camera.position.x - x;
    const camDz = this.camera.position.z - z;
    this.penguinHuddleGroup.rotation.y = Math.atan2(camDx, camDz);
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
    } else {
      this.aircraftAlt = 0;
    }
    const surf = this.getSurfaceWorldY(x, z, true);
    const targetY =
      this.vehicleKind === 'twin-otter' ? surf.y + this.aircraftAlt : surf.y + 0.0005;
    this.vehicleGroup.position.set(x, targetY, z);
    this.vehicleGroup.rotation.set(0, this.vehicleYaw, 0, 'YXZ');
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

  private getSurfaceWorldY(
    x: number,
    z: number,
    exactRaycast = false
  ): { y: number; zone: string; elevM: number } {
    const ex = this.config.verticalExaggeration;
    const landScale = LAND_ELEV_SCALE * ex;
    const bathyScale = BATHY_ELEV_SCALE * ex;
    const bedrockCutaway = this.isBedrockCutaway();

    if (bedrockCutaway) {
      const bedM = sampleGridBilinear(this.grid.bedrockM, this.grid.res, x, z);
      let y = (bedM >= 0 ? bedM * landScale : Math.max(-0.92, bedM * bathyScale * 0.88)) - 0.35 * this.explodeCurrent;
      if (exactRaycast) {
        this._rayOrigin.set(x, 12, z);
        this.raycaster.layers.set(0);
        this.raycaster.set(this._rayOrigin, this._rayDown);
        const hits = this.raycaster.intersectObject(this.bedrockMesh, false);
        if (hits.length > 0) {
          y = hits[0].point.y;
        }
      }
      return { y, zone: bedM >= 0 ? 'Bedrock' : 'Basin', elevM: bedM };
    }

    const iceM = sampleGridBilinear(this.grid.iceSurfaceM, this.grid.res, x, z);
    const lift = 2.15 * this.explodeCurrent;
    const seaIceY = 0.072 + lift;
    const oceanY = this.oceanMesh.position.y;
    const waterY = this.seaIceMesh.visible ? seaIceY : oceanY;

    if (iceM > 1) {
      let y = 0.05 + iceM * landScale + lift;
      if (exactRaycast) {
        this._rayOrigin.set(x, 12, z);
        this.raycaster.layers.set(0);
        this.raycaster.set(this._rayOrigin, this._rayDown);
        const hits = this.raycaster.intersectObject(this.iceMesh, false);
        if (hits.length > 0) {
          y = hits[0].point.y;
        }
      }
      if (this.seaIceMesh.visible && y < seaIceY) {
        y = seaIceY;
      }
      return {
        y,
        zone: iceM < 120 ? 'Ice Shelf' : 'Ice Sheet',
        elevM: iceM,
      };
    }

    if (exactRaycast) {
      this._rayOrigin.set(x, 12, z);
      this.raycaster.layers.set(0);
      this.raycaster.set(this._rayOrigin, this._rayDown);
      const hits = this.raycaster.intersectObject(this.iceMesh, false);
      if (hits.length > 0 && hits[0].point.y > waterY) {
        return { y: hits[0].point.y, zone: 'Coastline', elevM: 0 };
      }
    }
    return { y: waterY, zone: this.seaIceMesh.visible ? 'Sea Ice' : 'Ocean', elevM: 0 };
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
    let nearestStationId = 'union-glacier';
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
        nearestStationId = st.id;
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
      nearestStationId,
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

    const surf = this.getSurfaceWorldY(this.vehicleX, this.vehicleZ, true);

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
      // Snowcat hugs exact terrain mesh slope cleanly via finite-difference probes
      const probeDist = 0.16;
      const fx = Math.sin(this.vehicleYaw) * probeDist;
      const fz = Math.cos(this.vehicleYaw) * probeDist;
      const rx = Math.cos(this.vehicleYaw) * probeDist;
      const rz = -Math.sin(this.vehicleYaw) * probeDist;

      const hF = this.getSurfaceWorldY(this.vehicleX + fx, this.vehicleZ + fz, false).y;
      const hB = this.getSurfaceWorldY(this.vehicleX - fx, this.vehicleZ - fz, false).y;
      const hR = this.getSurfaceWorldY(this.vehicleX + rx, this.vehicleZ + rz, false).y;
      const hL = this.getSurfaceWorldY(this.vehicleX - rx, this.vehicleZ - rz, false).y;

      const targetPitch = clamp(-Math.atan2(hF - hB, probeDist * 2), -0.45, 0.45);
      const targetRoll = clamp(Math.atan2(hL - hR, probeDist * 2), -0.35, 0.35);
      this.vehiclePitch = THREE.MathUtils.damp(this.vehiclePitch, targetPitch, 10.0, dt);
      this.vehicleRoll = THREE.MathUtils.damp(this.vehicleRoll, targetRoll, 10.0, dt);

      this.vehicleGroup.position.set(this.vehicleX, surf.y + 0.0005, this.vehicleZ);

      // Rotate bogie wheels proportional to track travel
      const wheelDelta = this.vehicleSpeed * dt * 18.0;
      for (let i = 0; i < this.snowcatRig.wheels.length; i++) {
        this.snowcatRig.wheels[i].rotation.x += wheelDelta;
      }
      // Subtle strobe beacon intensity pulse
      this.snowcatRig.beaconMat.emissiveIntensity = Math.sin(this.simTime * 8.0) > 0.25 ? 2.4 : 0.35;
      const glowMat = this.snowcatRig.headlightGlow.material as THREE.MeshBasicMaterial;
      glowMat.opacity =
        this.config.lighting === 'polar-night'
          ? 0.2
          : this.config.lighting === 'golden-rim'
            ? 0.1
            : 0.03;
    }

    this.vehicleGroup.rotation.order = 'YXZ';
    this.vehicleGroup.rotation.y = this.vehicleYaw;
    this.vehicleGroup.rotation.x = this.vehiclePitch;
    this.vehicleGroup.rotation.z = this.vehicleRoll;

    // Keep vehicle hidden in FPV so camera sits cleanly behind our crisp windshield frame with zero cab clipping
    this.vehicleGroup.visible = this.vehicleActive && this.vehicleCamMode !== 'fpv';

    // Update Snowcat diesel/tread or Twin Otter turboprop audio with muffled FPV cockpit filter
    if (this.simTime - this.lastVehicleAudioTs > 0.08) {
      this.lastVehicleAudioTs = this.simTime;
      const maxRef = isAir ? 0.68 : 0.36;
      this.vehicleAudio.updateVehicleAudio({
        active: this.vehicleActive,
        kind: this.vehicleKind,
        speedNorm: Math.min(1.4, Math.abs(this.vehicleSpeed) / maxRef),
        boost: k.boost,
        inCockpit: this.vehicleCamMode === 'fpv',
      });
    }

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
    const y = this.getSurfaceWorldY(x, z, true).y;
    this.camGoalTarget = new THREE.Vector3(x, y, z);

    const dirX = x === 0 && z === 0 ? 0 : x / Math.hypot(x, z);
    const dirZ = x === 0 && z === 0 ? 1 : z / Math.hypot(x, z);
    this.camGoalPos = new THREE.Vector3(x + dirX * 4.4, y + 4.2, z + dirZ * 4.4);
  }

  public flyCloseToFeature(lat: number, lon: number, dist = 1.35): void {
    const [x, z] = latLonToXZ(lat, lon);
    const y = this.getSurfaceWorldY(x, z, true).y;
    this.camGoalTarget = new THREE.Vector3(x, y + 0.08, z);

    const dirX = x === 0 && z === 0 ? 0 : x / Math.hypot(x, z);
    const dirZ = x === 0 && z === 0 ? 1 : z / Math.hypot(x, z);
    this.camGoalPos = new THREE.Vector3(x + dirX * dist, y + Math.max(0.45, dist * 0.42), z + dirZ * dist);
  }

  /**
   * Matches the exact compass azimuth and pitch from a local tangent-plane 3D scene
   * (e.g. Deception Island where +X = East, -Z = North) into the South Polar Stereographic atlas.
   */
  public setCameraFromLocalAngles(
    lat: number,
    lon: number,
    startDist: number,
    glideEndDist: number,
    localYaw: number,
    localPitch: number
  ): void {
    const [x, z] = latLonToXZ(lat, lon);
    const y = this.getSurfaceWorldY(x, z, true).y;
    const target = new THREE.Vector3(x, y + 0.06, z);

    const lonRad = (lon * Math.PI) / 180;
    // In South Polar Stereographic (x = r*sin(lon), z = -r*cos(lon)):
    // Local North (toward equator) = (sin(lon), -cos(lon))
    // Local East (increasing lon)  = (cos(lon), sin(lon))
    const northX = Math.sin(lonRad);
    const northZ = -Math.cos(lonRad);
    const eastX = Math.cos(lonRad);
    const eastZ = Math.sin(lonRad);

    // Deception drone offset is (+sin(yaw)*cos(pitch), +sin(pitch), +cos(yaw)*cos(pitch))
    // where +X = East and -Z = North, so localEast = sin(yaw), localNorth = -cos(yaw)
    const localEast = Math.sin(localYaw);
    const localNorth = -Math.cos(localYaw);

    let dirX = localEast * eastX + localNorth * northX;
    let dirZ = localEast * eastZ + localNorth * northZ;
    const len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len;
    dirZ /= len;

    const pitchClamped = Math.max(0.18, Math.min(1.36, localPitch));
    const cosP = Math.cos(pitchClamped);
    const sinP = Math.sin(pitchClamped);

    this.controls.target.copy(target);
    this.camera.position.set(
      target.x + dirX * cosP * startDist,
      target.y + sinP * startDist,
      target.z + dirZ * cosP * startDist
    );
    this.camera.lookAt(target);
    this.controls.update();

    // Gently continue outward zoom momentum so the handoff feels continuous and alive
    this.camGoalTarget = target.clone();
    this.camGoalPos = new THREE.Vector3(
      target.x + dirX * cosP * glideEndDist,
      target.y + sinP * glideEndDist,
      target.z + dirZ * cosP * glideEndDist
    );
  }

  public centerCameraAtLatLon(lat: number, lon: number): void {
    const [x, z] = latLonToXZ(lat, lon);
    const y = this.getSurfaceWorldY(x, z, true).y;
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (offset.length() > 24) {
      offset.setLength(11.5);
    }
    this.camGoalTarget = new THREE.Vector3(x, y, z);
    this.camGoalPos = new THREE.Vector3(x + offset.x, Math.max(y + 1.2, y + offset.y), z + offset.z);
  }

  private resolveFeatureLatLon(feat: SelectedFeature): [number, number] | null {
    if (feat.kind === 'station') {
      const s = RESEARCH_STATIONS.find((x) => x.id === feat.id);
      return s ? [s.lat, s.lon] : null;
    }
    if (feat.kind === 'lake') {
      const l = SUBGLACIAL_LAKES.find((x) => x.id === feat.id);
      return l ? [l.lat, l.lon] : null;
    }
    if (feat.kind === 'wildlife') {
      const w = WILDLIFE_SITES.find((x) => x.id === feat.id);
      return w ? [w.lat, w.lon] : null;
    }
    if (feat.kind === 'core') {
      const c = ICE_CORE_SITES.find((x) => x.id === feat.id);
      return c ? [c.lat, c.lon] : null;
    }
    const b = ICEBERGS.find((x) => x.id === feat.id);
    return b ? [b.lat, b.lon] : null;
  }

  private findNearestStationSummary(lat: number, lon: number) {
    const lat1 = (lat * Math.PI) / 180;
    const lon1 = (lon * Math.PI) / 180;
    let best = RESEARCH_STATIONS[0];
    let bestKm = Infinity;
    for (let i = 0; i < RESEARCH_STATIONS.length; i++) {
      const st = RESEARCH_STATIONS[i];
      const lat2 = (st.lat * Math.PI) / 180;
      const dLat = lat2 - lat1;
      const dLon = (st.lon * Math.PI) / 180 - lon1;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
      if (km < bestKm) {
        bestKm = km;
        best = st;
      }
    }
    return {
      id: best.id,
      shortName: best.shortName,
      name: best.name,
      country: best.country,
      lat: best.lat,
      lon: best.lon,
      distKm: Math.round(bestKm),
      hasWebcam: LIVE_CAM_STATION_IDS.has(best.id),
    };
  }

  public buildContextMenuForStation(
    stationId: string,
    clientX: number,
    clientY: number
  ): AtlasContextMenuPayload | null {
    const st = RESEARCH_STATIONS.find((s) => s.id === stationId);
    if (!st) return null;
    const [wx, wz] = latLonToXZ(st.lat, st.lon);
    return {
      clientX,
      clientY,
      lat: st.lat,
      lon: st.lon,
      worldX: wx,
      worldZ: wz,
      onDisc: Math.hypot(wx, wz) <= R_DISC,
      probe: buildProbeReading(wx, wz, this.config.month, this.simTime, this.liveWeather),
      hitFeature: { kind: 'station', id: st.id },
      nearestStation: {
        id: st.id,
        shortName: st.shortName,
        name: st.name,
        country: st.country,
        lat: st.lat,
        lon: st.lon,
        distKm: 0,
        hasWebcam: LIVE_CAM_STATION_IDS.has(st.id),
      },
    };
  }

  private emitContextMenuAt(clientX: number, clientY: number): void {
    if (!this.callbacks.onContextMenu) return;
    const now = performance.now();
    if (now - this.lastContextEmitTs < 350) return;
    this.lastContextEmitTs = now;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _vec2.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _vec2.y = -((clientY - rect.top) / rect.height) * 2 + 1;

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
    const featureHits = this.raycaster.intersectObjects(activeProxies, false);
    const hitFeature =
      featureHits.length > 0 ? (featureHits[0].object.userData as SelectedFeature) : null;

    this.raycaster.layers.set(0);
    this.raycaster.setFromCamera(_vec2, this.camera);

    const pickTarget =
      this.config.baseMode === 'bedrock' && this.config.explodeAmount < 0.08
        ? this.bedrockMesh
        : this.iceMesh;
    const terrainHits = this.raycaster.intersectObjects(
      [pickTarget, this.seaIceMesh, this.oceanMesh],
      false
    );

    let worldX = this.controls.target.x;
    let worldZ = this.controls.target.z;
    let onDisc = false;

    if (hitFeature) {
      const coords = this.resolveFeatureLatLon(hitFeature);
      if (coords) {
        const [fx, fz] = latLonToXZ(coords[0], coords[1]);
        worldX = fx;
        worldZ = fz;
        onDisc = Math.hypot(fx, fz) <= R_DISC;
      }
    } else if (terrainHits.length > 0) {
      const pt = terrainHits[0].point;
      worldX = pt.x;
      worldZ = pt.z;
      onDisc = Math.hypot(pt.x, pt.z) <= R_DISC;
    } else {
      const dir = this.raycaster.ray.direction;
      const org = this.raycaster.ray.origin;
      if (Math.abs(dir.y) > 0.001) {
        const tPlane = -org.y / dir.y;
        if (tPlane > 0) {
          worldX = org.x + dir.x * tPlane;
          worldZ = org.z + dir.z * tPlane;
          onDisc = Math.hypot(worldX, worldZ) <= R_DISC;
        }
      }
    }

    const r = Math.hypot(worldX, worldZ);
    if (r > R_DISC - 0.15) {
      const scale = (R_DISC - 0.15) / r;
      worldX *= scale;
      worldZ *= scale;
    }
    const [lat, lon] = xzToLatLon(worldX, worldZ);
    const probe = buildProbeReading(worldX, worldZ, this.config.month, this.simTime, this.liveWeather);
    const nearestStation = this.findNearestStationSummary(lat, lon);

    this.callbacks.onContextMenu({
      clientX,
      clientY,
      lat,
      lon,
      worldX,
      worldZ,
      onDisc,
      probe,
      hitFeature,
      nearestStation,
    });
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerCancel);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private clearLongPress = (): void => {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  };

  private handleContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 49) return;
    this.emitContextMenuAt(ev.clientX, ev.clientY);
  };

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
    this.clearLongPress();
    if (ev.pointerType === 'touch') {
      this.activeTouchPointers += 1;
      if (this.activeTouchPointers === 1 && ev.isPrimary && this.callbacks.onContextMenu) {
        const cx = ev.clientX;
        const cy = ev.clientY;
        this.longPressTimer = window.setTimeout(() => {
          this.longPressTimer = null;
          this.emitContextMenuAt(cx, cy);
        }, 560);
      }
    }
  };

  private handlePointerCancel = (ev: PointerEvent): void => {
    if (ev.pointerType === 'touch') {
      this.activeTouchPointers = Math.max(0, this.activeTouchPointers - 1);
    }
    this.clearLongPress();
  };

  private handlePointerLeave = (): void => {
    this.clearLongPress();
    this.probeReticle.visible = false;
    this.callbacks.onHoverProbe(null);
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    if (this.longPressTimer !== null) {
      const dx = ev.clientX - this.pointerDownPos.x;
      const dy = ev.clientY - this.pointerDownPos.y;
      if (dx * dx + dy * dy > 64) {
        this.clearLongPress();
      }
    }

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
    if (ev.pointerType === 'touch') {
      this.activeTouchPointers = Math.max(0, this.activeTouchPointers - 1);
    }
    this.clearLongPress();
    if (ev.button === 2) return;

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
      const groundY = this.getSurfaceWorldY(sx, sz, false).y + 0.03;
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
        // Zoomed-in cockpit eye framing the dancing penguins right in front of the Snowcat blade and nearby stations
        const fwdOffset = isAir ? 0.1 : 0.055;
        const eyeHeight = isAir ? 0.15 : 0.096;
        const lookDist = isAir ? 1.45 : 0.68;
        const lookY = isAir
          ? vy + 0.038 - this.vehiclePitch * 0.85
          : vy + 0.024 - this.vehiclePitch * 0.65;
        _camGoal.set(this.vehicleX + sinY * fwdOffset, vy + eyeHeight, this.vehicleZ + cosY * fwdOffset);
        _tgtGoal.set(this.vehicleX + sinY * lookDist, lookY, this.vehicleZ + cosY * lookDist);
        targetFov = isAir ? 50 : 45;
        speedAlpha = 14.0;
      } else if (this.vehicleCamMode === 'overview') {
        const dist = isAir ? 3.2 : 2.6;
        const height = isAir ? 2.8 : 2.4;
        _camGoal.set(this.vehicleX - sinY * dist, vy + height, this.vehicleZ - cosY * dist);
        _tgtGoal.set(this.vehicleX + sinY * 0.18, vy + 0.06, this.vehicleZ + cosY * 0.18);
        targetFov = 45;
        speedAlpha = 5.5;
      } else {
        const dist = isAir ? 0.86 : 0.44;
        const height = isAir ? 0.30 : 0.19;
        const lookAhead = isAir ? 0.55 : 0.28;
        _camGoal.set(this.vehicleX - sinY * dist, vy + height, this.vehicleZ - cosY * dist);
        _tgtGoal.set(this.vehicleX + sinY * lookAhead, vy + 0.055, this.vehicleZ + cosY * lookAhead);
        targetFov = 44;
        speedAlpha = 7.5;
      }

      const targetNear = this.vehicleCamMode === 'fpv' ? 0.015 : 0.12;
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
    const bedrockCutaway = this.isBedrockCutaway();
    const isFpv = this.vehicleActive && this.vehicleCamMode !== 'overview';
    const isCompact = w < 768;
    const camTargetDist = this.camera.position.distanceTo(this.controls.target);
    const zoomCompact = camTargetDist < 4.5;
    const minColX = zoomCompact ? 34 : isCompact ? 68 : 76;
    const minColY = zoomCompact ? 11 : isCompact ? 17 : 19;

    for (let i = 0; i < this.placeProjCache.length; i++) {
      const item = this.placeProjCache[i];
      const out = this.projectedPlaces[i];
      const isHotspot =
        item.id === 'deception-island' ||
        item.id === 'mcmurdo-erebus' ||
        item.id === 'vostok-hotspot';
      if ((!showPlaces && !isHotspot) || (item.isAfrica && !this.config.layers.africaContext)) {
        out.visible = false;
        continue;
      }
      // Keep FPV windshield unobstructed: hide minor place labels during close ground/air driving
      if (isFpv && item.tier !== 'continent' && item.tier !== 'africa-country') {
        out.visible = false;
        continue;
      }
      if (item.isAfrica) {
        _proj.set(item.x, item.elevY ?? 0.3, item.z);
      } else {
        const y = this.getTerrainSurfaceLocalY(item.x, item.z, bedrockCutaway) + (bedrockCutaway ? this.bedrockGroup.position.y : this.iceGroup.position.y) + 0.14;
        _proj.set(item.x, y, item.z);
      }
      _proj.project(this.camera);
      out.visible = _proj.z >= -1 && _proj.z <= 1 && Math.abs(_proj.x) <= 1.05 && Math.abs(_proj.y) <= 1.05;
      out.x = (_proj.x * 0.5 + 0.5) * w;
      const offsetY =
        item.id === 'deception-island'
          ? 22
          : item.id === 'mcmurdo-erebus'
            ? 26
            : item.id === 'vostok-hotspot'
              ? 24
              : 0;
      out.y = (-_proj.y * 0.5 + 0.5) * h + offsetY;
    }

    // Reset placed screen-space collision buffer (zero allocation)
    this.placedLabelXY.length = 0;

    // Pass 1: Selected station always wins and reserves space first
    let selectedIdx = -1;
    if (this.selectedFeature?.kind === 'station') {
      selectedIdx = this.stationProjCache.findIndex((s) => s.id === this.selectedFeature?.id);
    }

    const groupOffsetY = bedrockCutaway ? this.bedrockGroup.position.y : this.iceGroup.position.y;
    const placeStation = (i: number, force: boolean) => {
      const item = this.stationProjCache[i];
      const out = this.projectedStations[i];
      if (!force && !showStations) {
        out.visible = false;
        return;
      }
      const baseY = this.getTerrainSurfaceLocalY(item.x, item.z, bedrockCutaway) + groupOffsetY;
      // Match station flag labels cleanly above scaled architectural flagpoles when zoomed close
      const rawDist = this.camera.position.distanceTo(_vec3.set(item.x, baseY, item.z));
      const stScale = rawDist < 5.5 ? clamp(rawDist / 5.5, 0.22, 1.0) : 1.0;
      const proxT = clamp((rawDist - 0.55) / 3.0, 0, 1);
      const nearLift = item.isCam ? 0.24 : 0.18;
      const farLift = item.isCam ? 0.36 : 0.26;
      const anchorY = baseY + lerp(nearLift, farLift, proxT) * stScale;
      _proj.set(item.x, anchorY, item.z);
      _proj.project(this.camera);
      const dist = this.camera.position.distanceTo(_vec3.set(item.x, anchorY, item.z));
      const allowedDist = isFpv
        ? item.isCam
          ? 16.0
          : item.priority === 2
            ? 4.6
            : 2.8
        : item.maxDist;

      if (
        _proj.z < -1 ||
        _proj.z > 1 ||
        Math.abs(_proj.x) > 1.04 ||
        Math.abs(_proj.y) > 1.04 ||
        (!force && dist > allowedDist)
      ) {
        out.visible = false;
        return;
      }
      const sx = (_proj.x * 0.5 + 0.5) * w;
      const sy = (-_proj.y * 0.5 + 0.5) * h;

      if (!force) {
        for (let k = 0; k < this.placedLabelXY.length; k++) {
          const prev = this.placedLabelXY[k];
          if (Math.abs(sx - prev.x) < minColX && Math.abs(sy - prev.y) < minColY) {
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
    const bedrockCutaway = this.isBedrockCutaway();
    this.bedrockGroup.position.y = -0.35 * ex;
    this.oceanMesh.position.y = 0.035 + 0.42 * ex;
    this.oceanWireMesh.position.y = this.oceanMesh.position.y + 0.002;
    this.currentSystem.group.position.y = 0.05 + 0.65 * ex;
    this.iceGroup.position.y = 2.15 * ex;
    const markerGroupY = bedrockCutaway ? this.bedrockGroup.position.y : this.iceGroup.position.y;
    this.stationsGroup.position.y = markerGroupY;
    this.wildlifeGroup.position.y = markerGroupY;
    this.coresGroup.position.y = markerGroupY;
    this.windSystem.object.position.y = 3.15 * ex;
    this.isobarsGroup.position.y = 0.28 + 3.45 * ex;
    this.cloudMesh.position.y = 1.65 + 3.25 * ex;
    this.auroraMesh.position.y = 3.95 * ex;

    this.oceanMat.opacity =
      this.config.baseMode === 'bedrock' ? lerp(0.24, 0.2, ex) : lerp(0.32, 0.22, ex);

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

    // Expressive dancing penguin troupe summoned ahead of the Snowcat (always grounded to exact active terrain mesh)
    if (this.penguinHuddleGroup.visible) {
      const lift = ex * 2.15;
      this.penguinHuddleGroup.position.y = lift;
      const cosH = Math.cos(this.penguinHuddleGroup.rotation.y);
      const sinH = Math.sin(this.penguinHuddleGroup.rotation.y);
      const t = this.simTime;
      const exactCenterDelta =
        this.getSurfaceWorldY(this.vehicleX, this.vehicleZ, true).y -
        this.getSurfaceWorldY(this.vehicleX, this.vehicleZ, false).y;
      for (let i = 0; i < this.penguinHuddleEntries.length; i++) {
        const p = this.penguinHuddleEntries[i];
        const wx = this.penguinHuddleGroup.position.x + p.baseX * cosH + p.baseZ * sinH;
        const wz = this.penguinHuddleGroup.position.z - p.baseX * sinH + p.baseZ * cosH;
        const by = this.getSurfaceWorldY(wx, wz, false).y + exactCenterDelta - lift;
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

    // Smoothly fade ice sheet & wireframe between topography and bedrock views
    if (Math.abs(this.currentIceOpacity - this.targetIceOpacity) > 0.002) {
      this.currentIceOpacity = THREE.MathUtils.damp(this.currentIceOpacity, this.targetIceOpacity, 2.2, dt);
      this.iceMat.opacity = this.currentIceOpacity;
      this.iceMat.transparent = this.currentIceOpacity < 0.98;
      this.iceMat.depthWrite = this.currentIceOpacity >= 0.98;
      if (this.isBedrockCutaway()) {
        const t = Math.max(0, Math.min(1, (1.0 - this.currentIceOpacity) / 0.96));
        this.iceMat.color.lerpColors(_colWhite, _colCyanIce, t);
      } else {
        const t = Math.max(0, Math.min(1, (1.0 - this.currentIceOpacity) / 0.96));
        this.iceMat.color.lerpColors(_colCyanIce, _colWhite, 1 - t);
      }
    }
    if (Math.abs(this.currentWireOpacity - this.targetWireOpacity) > 0.002) {
      this.currentWireOpacity = THREE.MathUtils.damp(this.currentWireOpacity, this.targetWireOpacity, 2.6, dt);
      this.iceWireMat.opacity = this.currentWireOpacity;
      this.iceWireMesh.visible = this.currentWireOpacity > 0.005;
    }

    this.controls.update();

    // Scale station meshes smoothly when zoomed in closely so packed South Shetland bases separate cleanly
    if (this.config.layers.stations) {
      const groupY = this.stationsGroup.position.y;
      for (let i = 0; i < this.markerEntries.length; i++) {
        const e = this.markerEntries[i];
        if (e.kind !== 'station') continue;
        const d = this.camera.position.distanceTo(_vec3.set(e.x, e.mesh.position.y + groupY, e.z));
        const stScale = d < 5.5 ? clamp(d / 5.5, 0.22, 1.0) : 1.0;
        e.mesh.scale.setScalar(stScale);
      }
    }

    // Dynamic near plane when manually zooming inside 2.2 units so close-up buildings don't near-clip
    if (this.config.liveCamera === 'manual') {
      const camDist = this.camera.position.distanceTo(this.controls.target);
      const wantNear = camDist < 2.2 ? 0.025 : 0.15;
      if (Math.abs(this.camera.near - wantNear) > 0.004) {
        this.camera.near = wantNear;
        this.camera.updateProjectionMatrix();
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.projectLabels();

    if (this.config.baseMode === 'infragreen' && this.callbacks.onInfragreenHud && now - this.lastInfraHudTs > 60) {
      this.lastInfraHudTs = now;
      let headingDeg = 0;
      let refLat = -82;
      let refLon = 0;
      if (this.vehicleActive) {
        headingDeg = ((Math.atan2(Math.sin(this.vehicleYaw), -Math.cos(this.vehicleYaw)) * 180) / Math.PI + 360) % 360;
        const [vLat, vLon] = xzToLatLon(this.vehicleX, this.vehicleZ);
        refLat = vLat;
        refLon = vLon;
      } else {
        this.camera.getWorldDirection(_vec3);
        headingDeg = ((Math.atan2(_vec3.x, -_vec3.z) * 180) / Math.PI + 360) % 360;
        const [tLat, tLon] = xzToLatLon(this.controls.target.x, this.controls.target.z);
        refLat = Math.max(-89.9, Math.min(-55, tLat));
        refLon = tLon;
      }
      this.callbacks.onInfragreenHud({ headingDeg, refLat, refLon });
    }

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

    this.clearLongPress();
    window.removeEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointercancel', this.handlePointerCancel);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.windSystem.dispose();
    this.snowSystem.dispose();
    this.vehicleWake.dispose();
    this.vehicleAudio.dispose();
    this.terminatorRig.dispose();
    if (this.preloadTimer !== null) {
      window.clearTimeout(this.preloadTimer);
      this.preloadTimer = null;
    }
    this.currentSystem.dispose();
    for (const tex of this.iceTexCache.values()) {
      tex.dispose();
    }
    this.iceTexCache.clear();
    this.activeIceTex = null;
    this.activeBedrockTex?.dispose();
    this.activeSeaIceTex?.dispose();
    this.iceWireMat.dispose();
    this.bedrockWireMat.dispose();
    this.oceanWireMat.dispose();
    this.oceanMesh.geometry.dispose();
    this.oceanMat.dispose();
    this.controls.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
