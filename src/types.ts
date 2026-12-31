export type BaseMapMode =
  | 'topography'
  | 'bedrock'
  | 'temperature'
  | 'velocity'
  | 'gravity'
  | 'infragreen';

export type LightingPreset = 'polar-day' | 'golden-rim' | 'polar-night' | 'live-sun';

export type AppViewMode =
  | 'atlas'
  | 'globe'
  | 'orbital'
  | 'sunrise'
  | 'glass-globe'
  | 'station-walk'
  | 'alpine-run'
  | 'bermuda'
  | 'deception-island'
  | 'mcmurdo-sound'
  | 'lake-vostok';

export type AlpineStartMode = 'ski' | 'wingsuit';
export type AlpineDifficultyMode = 'easy' | 'normal';
export type AlpineMotionState = 'skiing' | 'airborne' | 'wingsuit' | 'finished';
export type AlpineCamMode = 'chase' | 'visor' | 'cinematic';

export interface AlpineTelemetry {
  trackId: string;
  motionState: AlpineMotionState;
  camMode: AlpineCamMode;
  difficultyMode?: AlpineDifficultyMode;
  speedKmh: number;
  verticalSpeedMs: number;
  aglM: number;
  cliffProximityM: number;
  proximityActive: boolean;
  progressPct: number;
  elapsedSec: number;
  gatesHit: number;
  gatesTotal: number;
  ringsHit: number;
  ringsTotal: number;
  wingsuitSec: number;
  score: number;
  proximityScore: number;
  comboMult: number;
  calloutText: string | null;
  storyDispatch: string | null;
  wildlifeNearby: string | null;
  hazardWarning?: string | null;
  anomalyTargetLabel?: string | null;
  factCard: {
    title: string;
    detail: string;
    kind: 'crevasse' | 'penguin' | 'easter-egg' | 'rescue' | 'help' | 'gold' | 'penguin-air' | 'trap' | 'anomaly';
  } | null;
  crevasseHits: number;
  penguinHits: number;
  eggsFound: number;
  eggsTotal: number;
  tasksDone?: number;
  tasksTotal?: number;
  activeTaskLabel?: string | null;
  activeTaskKind?: 'rescue' | 'help' | 'gold' | null;
  activeTaskDistM?: number | null;
  activeTaskSide?: 'left' | 'right' | 'ahead' | null;
  rescuedDone?: number;
  rescuedTotal?: number;
  helpedDone?: number;
  helpedTotal?: number;
  goldDone?: number;
  goldTotal?: number;
  vortexFallActive?: boolean;
  vortexFallProgress?: number;
  vortexLayerLabel?: string | null;
  vortexDepthM?: number;
  stopped?: boolean;
  finished: boolean;
}

export interface AlpineResumeCheckpoint {
  trackId: string;
  elapsedSec: number;
  score: number;
  proximityScore: number;
  gatesHit: number;
  ringsHit: number;
  wingsuitSec: number;
  crevasseHits: number;
  penguinHits: number;
  eggsFound: number;
  difficultyMode: AlpineDifficultyMode;
}

export type WalkStationId = string;

export type WalkEyePreset = 'walk-2m' | 'chase-behind' | 'catwalk-6m' | 'aerial-45m' | 'overhead';

export interface WalkNearbyStation {
  id: string;
  name: string;
  shortName: string;
  country: string;
  lat: number;
  lon: number;
  elevationM: number;
  elevDiffM: number;
  type: 'Year-round' | 'Seasonal' | 'Camp';
  distanceKm: number;
  bearingDeg: number;
  alpineTrackId: string | null;
}

export interface WalkStructureSpec {
  id: string;
  name: string;
  category: string;
  xM: number;
  zM: number;
  widthM: number;
  lengthM: number;
  heightM: number;
  stiltsM: number;
  yawDeg: number;
  kind:
    | 'hall'
    | 'elevated-deck'
    | 'admin-tower'
    | 'annex'
    | 'radome'
    | 'met-mast'
    | 'garage-ramp'
    | 'snowcat'
    | 'wind-turbine'
    | 'pansy-array'
    | 'helipad';
  wallColor: string;
  accentColor: string;
  roofColor: string;
  summary: string;
}

export interface WalkHorizonRidge {
  id: string;
  name: string;
  azimuthDeg: number;
  distM: number;
  peakRelM: number;
  widthM: number;
  summary: string;
}

export interface WalkStopSpec {
  id: string;
  label: string;
  xM: number;
  zM: number;
  lookYawDeg: number;
  lookPitchDeg: number;
}

export interface WalkStationBlueprint {
  id: WalkStationId;
  name: string;
  shortName: string;
  country: string;
  region: string;
  lat: number;
  lon: number;
  baseElevationM: number;
  biome: 'nunatak-rock' | 'ice-shelf' | 'coastal-island' | 'ice-plateau';
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  startPos: { xM: number; zM: number; yawDeg: number };
  structures: WalkStructureSpec[];
  horizonRidges: WalkHorizonRidge[];
  stops: WalkStopSpec[];
  snowcatCoords: Array<{ xM: number; zM: number; yawDeg: number }>;
  propClusters: {
    fuelDrumsXZ: [number, number];
    flagLineFrom: [number, number];
    flagLineTo: [number, number];
    rockCount: number;
  };
}

export interface ProjectedContinentHud {
  id: string;
  name: string;
  shortCode: string;
  distanceKm: number;
  bearingDeg: number;
  peakLabel: string;
  maxElevM: number;
  x: number;
  y: number;
  visible: boolean;
}

export interface ProjectedNearbyStationHud {
  id: string;
  shortName: string;
  distanceKm: number;
  bearingDeg: number;
  elevDiffM: number;
  hasTrack: boolean;
  x: number;
  y: number;
  visible: boolean;
}

export interface ProjectedAtlasStationHud {
  id: string;
  shortName: string;
  name: string;
  country: string;
  elevationM: number;
  hasTrack: boolean;
  trackChapter: number | null;
  isCurrent: boolean;
  x: number;
  y: number;
  visible: boolean;
}

export interface WalkFrameHudSnapshot {
  compassDeg: number;
  pitchDeg: number;
  fovDeg: number;
  eyeHeightM: number;
  groundElevM: number;
  zoomPullbackM: number;
  infragreenActive: boolean;
  nearbyBeaconsActive: boolean;
  continentViewActive: boolean;
  continents: ProjectedContinentHud[];
  nearbyStations: ProjectedNearbyStationHud[];
  atlasStations: ProjectedAtlasStationHud[];
}

export interface WalkTelemetry {
  stationId: WalkStationId;
  eyePreset: WalkEyePreset;
  xM: number;
  zM: number;
  groundElevM: number;
  eyeHeightM: number;
  compassDeg: number;
  pitchDeg: number;
  autoWalkActive: boolean;
  underDeck: boolean;
  infragreenActive: boolean;
  triangleMeshActive: boolean;
  nearbyBeaconsActive: boolean;
  valleyRoutesActive: boolean;
  skiFlyPathsActive: boolean;
  continentViewActive: boolean;
  reliefExaggeration: number;
  zoomPullbackM: number;
  selectedLandmark: {
    id: string;
    name: string;
    category: string;
    dimensionsLabel: string;
    distanceM: number;
    bearingDeg: number;
    summary: string;
    nearbyStationId?: string;
    alpineTrackId?: string;
  } | null;
}

export type GlobeViewLevel = 'overview' | 'alt-50km' | 'alt-10km' | 'npc-ground';

export type GlassGlobeCameraPreset =
  | 'vortex-overview'
  | 'npc-antarctica'
  | 'npc-equator'
  | 'npc-cancer'
  | 'npc-capricorn'
  | 'globe-overview';

export interface GlassGlobeConfig {
  dayOfYear: number;
  utcHour: number;
  mode: 'terminator' | 'vortex';
  cameraPreset: GlassGlobeCameraPreset;
  vortexLookTarget: 'sun' | 'vortex';
  isPlaying: boolean;
  speedScale: number;
  axialTiltDeg: number;
  showConstellations: boolean;
  showSpeedLabels: boolean;
  showSunRays: boolean;
  showEquator: boolean;
  showTropics: boolean;
  showPolarCircles: boolean;
  showEquinoxPlane: boolean;
  showVortexFunnel: boolean;
  showVortexHelix: boolean;
}

export type SunriseSpinCameraPreset =
  | 'parallel-rays'
  | 'spin-axis'
  | 'horizon-cam'
  | 'gyro-horizon'
  | 'side-compare'
  | 'north-polaris'
  | 'south-crux'
  | 'analemma-view';

export interface SunriseSpinConfig {
  dayOfYear: number;
  utcHour: number;
  latDeg: number;
  lonDeg: number;
  locationId: string;
  axialTiltDeg: number;
  isPlaying: boolean;
  animMode: 'day' | 'year-loop';
  spinSpeedHoursPerSec: number;
  yearLoopDaysPerSec: number;
  showRays: boolean;
  showForces: boolean;
  showComparisonArcs: boolean;
  showBeamFootprint: boolean;
  showMoon: boolean;
  showPlanets: boolean;
  showPolarisNorth: boolean;
  showSouthStars: boolean;
  showSunHotspot: boolean;
  showAnalemma: boolean;
  showClimateOverlay: boolean;
  personWeightKg: number;
  cameraPreset: SunriseSpinCameraPreset;
  horizonAzimuthDeg: number;
  horizonFollowSun: boolean;
}

export interface GlobeConfig {
  dayOfYear: number;
  utcHour: number;
  axialTiltDeg: number;
  viewLevel: GlobeViewLevel;
  npcId: string;
  customLat?: number;
  customLon?: number;
  isPlaying: boolean;
  spinSpeedHoursPerSec: number;
  showRays: boolean;
  showSunPath: boolean;
  showRings: boolean;
  showLabels: boolean;
  infragreenMode?: boolean;
}

export type CameraPreset =
  | 'oblique'
  | 'top-down'
  | 'peninsula'
  | 'east-dome'
  | 'africa-link';

export type OrbitalCameraPreset =
  | 'overview'
  | 'earth-closeup'
  | 'south-pole'
  | 'north-pole'
  | 'ecliptic-side'
  | 'spacetime-well';

export interface OrbitalConfig {
  dayOfYear: number; // 1..365
  utcHour: number; // 0..24
  axialTiltDeg: number; // 0..45 (default 23.44)
  exaggerateOrbit: boolean;
  showRays: boolean;
  showLabels: boolean;
  showMoonOrbit: boolean;
  showTerminatorGuides: boolean;
  showSpacetimeWell: boolean;
  showHelixMotion: boolean;
  isPlaying: boolean;
  speedMode: 'day' | 'year';
  cameraPreset: OrbitalCameraPreset;
  focusStationId: string;
}

export type LiveCameraMode =
  | 'manual'
  | 'orbit-recon'
  | 'jetstream'
  | 'ridge-run'
  | 'station-cam'
  | 'vehicle-chase';

export type VehicleKind = 'snowcat' | 'twin-otter';
export type VehicleCameraMode = 'fpv' | 'chase' | 'orbit' | 'overview';

export interface VehicleTelemetry {
  active: boolean;
  kind: VehicleKind;
  cameraMode: VehicleCameraMode;
  lat: number;
  lon: number;
  headingDeg: number;
  speedDisplay: string;
  speedValue: number;
  speedUnit: 'km/h' | 'kt';
  altitudeM: number;
  zone: string;
  distanceFromPoleKm: number;
  pitchDeg: number;
  rollDeg: number;
  ambientTempC: number;
  windSpeedMs: number;
  windDirDeg: number;
  iceThicknessM: number;
  solarElevDeg: number;
  nearestStationId: string;
  nearestStationName: string;
  nearestStationDistKm: number;
  nearestStationBearingDeg: number;
  nearestPenguinDistM: number | null;
  wildlifeHits: number;
}

export interface WildlifeIncident {
  id: number;
  count: number;
  targetName: string;
  lat: number;
  lon: number;
  lawIndex: number;
  estimatedFineUsd: number;
}

export type DockTab = 'layers' | 'weather' | 'strata' | 'cameras';

export interface LayerVisibility {
  winds: boolean;
  clouds: boolean;
  isobars: boolean;
  currents: boolean;
  seaIce: boolean;
  aurora: boolean;
  contours: boolean;
  graticule: boolean;
  labels: boolean;
  stationLabels: boolean;
  wireframe: boolean;
  traverses: boolean;
  tectonics: boolean;
  icebergs: boolean;
  stations: boolean;
  subglacialLakes: boolean;
  wildlife: boolean;
  iceCores: boolean;
  transect: boolean;
  africaContext: boolean;
  sunTerminator: boolean;
}

export interface StationInfo {
  id: string;
  name: string;
  shortName: string;
  country: string;
  lat: number;
  lon: number;
  elevationM: number;
  iceThicknessM: number;
  type: 'Year-round' | 'Seasonal' | 'Camp';
  established: number;
  notes: string;
  webcamLabel?: string;
}

export interface HourlyPoint {
  timeIso: string;
  hourLabel: string;
  temperatureC: number;
  windSpeedMs: number;
  pressureHpa: number;
  cloudCoverPct: number;
  snowfallCm: number;
}

export interface StationWeather {
  stationId: string;
  temperatureC: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  pressureHpa: number;
  humidityPct: number;
  cloudCoverPct: number;
  weatherCode: number;
  source: 'live' | 'climatology';
  hourly: HourlyPoint[];
}

export interface SubglacialLakeInfo {
  id: string;
  name: string;
  lat: number;
  lon: number;
  depthBelowIceM: number;
  areaKm2: number;
  waterDepthM: number;
  notes: string;
}

export type WildlifeAnimalKind = 'penguin' | 'seal' | 'whale' | 'albatross';

export interface WildlifeSiteInfo {
  id: string;
  name: string;
  animal: WildlifeAnimalKind;
  animalLabel: string;
  species: string;
  lat: number;
  lon: number;
  populationNote: string;
}

export interface IceCoreSiteInfo {
  id: string;
  name: string;
  lat: number;
  lon: number;
  depthM: number;
  ageKyr: number;
  notes: string;
}

export interface PlaceLabel {
  id: string;
  text: string;
  lat: number;
  lon: number;
  tier: 'continent' | 'region' | 'sea' | 'feature';
}

export interface TraverseRoute {
  id: string;
  name: string;
  kind: 'overland' | 'maritime' | 'air';
  points: Array<[number, number]>;
}

export interface IcebergInfo {
  id: string;
  name: string;
  lat: number;
  lon: number;
  areaKm2: number;
  scale: number;
  notes: string;
}

export interface TransectSample {
  distKm: number;
  lat: number;
  lon: number;
  iceSurfaceM: number;
  bedrockM: number;
  bathymetryM: number;
  isLand: boolean;
  isIceShelf: boolean;
}

export interface ProbeReading {
  lat: number;
  lon: number;
  iceSurfaceM: number;
  bedrockM: number;
  iceThicknessM: number;
  bathymetryM: number;
  temperatureC: number;
  windSpeedMs: number;
  windDirDeg: number;
  pressureHpa: number;
  iceVelocityMPerYr: number;
  gravityAnomalyMGal: number;
  solarElevDeg: number;
  zone: 'Ice Sheet' | 'Ice Shelf' | 'Rock Outcrop' | 'Sea Ice' | 'Southern Ocean' | 'Island';
}

export interface SelectedFeature {
  kind: 'station' | 'lake' | 'wildlife' | 'core' | 'iceberg';
  id: string;
}

export interface SceneConfig {
  baseMode: BaseMapMode;
  lighting: LightingPreset;
  layers: LayerVisibility;
  month: number; // 0..11
  isLiveMode: boolean;
  windSpeedScale: number;
  cloudOpacity: number;
  verticalExaggeration: number;
  explodeAmount: number;
  iceOpacity: number;
  transectAngleDeg: number; // 0..180
  liveCamera: LiveCameraMode;
  isPlaying: boolean;
  dayOfYear: number;
  utcHour: number;
}
