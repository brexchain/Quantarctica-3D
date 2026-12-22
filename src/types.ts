export type BaseMapMode =
  | 'topography'
  | 'bedrock'
  | 'temperature'
  | 'velocity'
  | 'gravity';

export type LightingPreset = 'polar-day' | 'golden-rim' | 'polar-night' | 'live-sun';

export type AppViewMode = 'atlas' | 'globe' | 'orbital' | 'sunrise' | 'glass-globe';

export type GlobeViewLevel = 'overview' | 'alt-50km' | 'alt-10km' | 'npc-ground';

export interface GlassGlobeConfig {
  dayOfYear: number;
  utcHour: number;
  mode: 'terminator' | 'vortex';
  isPlaying: boolean;
  speedScale: number;
  axialTiltDeg: number;
  showConstellations: boolean;
  showSpeedLabels: boolean;
  showSunRays: boolean;
}

export type SunriseSpinCameraPreset =
  | 'parallel-rays'
  | 'spin-axis'
  | 'horizon-cam'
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
  | 'ecliptic-side';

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
