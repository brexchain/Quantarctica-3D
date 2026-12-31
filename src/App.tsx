/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Compass,
  Eye,
  Flag,
  Flame,
  Footprints,
  Globe2,
  Layers,
  LogOut,
  Map,
  Maximize2,
  Menu,
  Minimize2,
  Mountain,
  Orbit,
  Plane,
  Scale,
  Sparkles,
  Sunrise,
  Truck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AlpineHubModal } from './components/AlpineHubModal';
import { AlpineRunView } from './components/AlpineRunView';
import { BermudaTriangleView } from './components/BermudaTriangleView';
import { ContinentElevation3DModal } from './components/ContinentElevation3DModal';
import { ControlDock } from './components/ControlDock';
import { CountryFlag } from './components/CountryFlag';
import { DeceptionIslandView } from './components/DeceptionIslandView';
import type { DeceptionZoomOutHandoff } from './scene/deceptionIslandScene';
import {
  HotspotExplorerView,
  type HotspotExplorerConfig,
} from './components/HotspotExplorerView';
import {
  LakeVostokController,
  VOSTOK_LANDMARKS,
  VOSTOK_NEIGHBOR_STATIONS,
} from './scene/lakeVostokScene';
import {
  MCMURDO_LANDMARKS,
  MCMURDO_NEIGHBOR_STATIONS,
  McMurdoErebusController,
} from './scene/mcmurdoErebusScene';
import { FpvCockpitOverlay } from './components/FpvCockpitOverlay';
import { GlassGlobeView } from './components/GlassGlobeView';
import {
  InfragreenAtlasOverlay,
  type InfragreenAtlasHudHandle,
} from './components/InfragreenAtlasOverlay';
import { InspectorCard } from './components/InspectorCard';
import { LiveCamGallery } from './components/LiveCamGallery';
import { OrbitalLabView } from './components/OrbitalLabView';
import { PolarContextMenu } from './components/PolarContextMenu';
import { SphereCapView } from './components/SphereCapView';
import { StationWalkView } from './components/StationWalkView';
import { SteeringCircle } from './components/SteeringCircle';
import { SunriseSpinView } from './components/SunriseSpinView';
import { TourOverlay } from './components/TourOverlay';
import { TransitionCurtain } from './components/TransitionCurtain';
import { ALPINE_TRACKS, type AlpineTrackSpec } from './data/alpineTracks';
import { findAlpineTrackForStation } from './data/nearbyStations';
import {
  TOUR_STEPS,
  type TourQuickAction,
  type WalkTourCommand,
} from './data/tourSteps';
import { PLACE_LABELS, RESEARCH_STATIONS } from './data/antarcticaData';
import { EARTH_OBLIQUITY_DEG, getTodayDayOfYear } from './data/astronomy';
import {
  ANTARCTIC_WILDLIFE_LAWS,
  LIVE_CAM_STATION_IDS,
  SCOTT_AMUNDSEN_STORY,
} from './data/polarStories';
import { AFRICA_LABELS } from './scene/africaContext';
import {
  PolarSceneController,
  type AtlasContextMenuPayload,
  type ProjectedLabel,
} from './scene/polarScene';
import { fetchAntarcticWeather } from './services/weatherService';
import {
  exitAppFullscreen,
  isCompactLandscape,
  isNativeFullscreen,
  requestAppFullscreen,
} from './utils/fullscreen';
import type {
  AlpineDifficultyMode,
  AlpineResumeCheckpoint,
  AlpineStartMode,
  AppViewMode,
  CameraPreset,
  DockTab,
  GlassGlobeConfig,
  GlobeConfig,
  LayerVisibility,
  LiveCameraMode,
  OrbitalConfig,
  ProbeReading,
  SceneConfig,
  SelectedFeature,
  StationWeather,
  SunriseSpinConfig,
  VehicleCameraMode,
  VehicleKind,
  VehicleTelemetry,
  WalkStationId,
  WildlifeIncident,
} from './types';

const CURRENT_MONTH = new Date().getMonth();
const TODAY_DOY = getTodayDayOfYear();
const NOW_UTC_HOUR = new Date().getUTCHours() + new Date().getUTCMinutes() / 60;
const MONTH_MID_DOY = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];

const INITIAL_CONFIG: SceneConfig = {
  baseMode: 'topography',
  lighting: 'polar-day',
  layers: {
    winds: true,
    clouds: true,
    isobars: false,
    currents: true,
    seaIce: true,
    aurora: true,
    contours: true,
    graticule: true,
    labels: true,
    stationLabels: true,
    wireframe: false,
    traverses: true,
    tectonics: false,
    icebergs: true,
    transect: false,
    stations: true,
    subglacialLakes: true,
    wildlife: true,
    iceCores: false,
    africaContext: true,
    sunTerminator: false,
  },
  month: CURRENT_MONTH,
  isLiveMode: true,
  windSpeedScale: 1.0,
  cloudOpacity: 0.42,
  verticalExaggeration: 3.0,
  explodeAmount: 0,
  iceOpacity: 1.0,
  transectAngleDeg: 110,
  liveCamera: 'manual',
  isPlaying: true,
  dayOfYear: TODAY_DOY,
  utcHour: NOW_UTC_HOUR,
};

const INITIAL_ORBITAL_CONFIG: OrbitalConfig = {
  dayOfYear: TODAY_DOY,
  utcHour: NOW_UTC_HOUR,
  axialTiltDeg: EARTH_OBLIQUITY_DEG,
  exaggerateOrbit: true,
  showRays: true,
  showLabels: true,
  showMoonOrbit: true,
  showTerminatorGuides: true,
  showSpacetimeWell: true,
  showHelixMotion: false,
  isPlaying: true,
  speedMode: 'day',
  cameraPreset: 'overview',
  focusStationId: 'union-glacier',
};

const INITIAL_GLOBE_CONFIG: GlobeConfig = {
  dayOfYear: 355, // Start on Dec 21 Southern Summer so 24h Antarctic Midnight Sun pops immediately!
  utcHour: NOW_UTC_HOUR,
  axialTiltDeg: EARTH_OBLIQUITY_DEG,
  viewLevel: 'overview',
  npcId: 'union-glacier',
  isPlaying: true,
  spinSpeedHoursPerSec: 2.8,
  showRays: true,
  showSunPath: true,
  showRings: true,
  showLabels: true,
};

const INITIAL_SUNRISE_CONFIG: SunriseSpinConfig = {
  dayOfYear: 172, // Jun 21 Solstice preset
  utcHour: 4.32,  // ~04:19 UTC
  latDeg: 48.14,
  lonDeg: 11.58,
  locationId: 'munich',
  axialTiltDeg: EARTH_OBLIQUITY_DEG,
  isPlaying: true,
  animMode: 'day', // Day loop
  spinSpeedHoursPerSec: 1.6,
  yearLoopDaysPerSec: 28,
  showRays: true,
  showForces: true,
  showComparisonArcs: true,
  showBeamFootprint: true,
  showMoon: true,
  showPlanets: true,
  showPolarisNorth: true,
  showSouthStars: true,
  showSunHotspot: true,
  showAnalemma: true,
  showClimateOverlay: false,
  personWeightKg: 80,
  cameraPreset: 'gyro-horizon',
  horizonAzimuthDeg: 90,
  horizonFollowSun: true,
};

const INITIAL_GLASS_CONFIG: GlassGlobeConfig = {
  dayOfYear: 355,
  utcHour: NOW_UTC_HOUR,
  mode: 'vortex',
  cameraPreset: 'vortex-overview',
  vortexLookTarget: 'sun',
  isPlaying: true,
  speedScale: 1,
  axialTiltDeg: EARTH_OBLIQUITY_DEG,
  showConstellations: true,
  showSpeedLabels: true,
  showSunRays: true,
  showEquator: true,
  showTropics: true,
  showPolarCircles: true,
  showEquinoxPlane: true,
  showVortexFunnel: true,
  showVortexHelix: true,
};

const VEHICLE_CAM_MODES: { id: VehicleCameraMode; label: string; hint: string; relief: number }[] = [
  { id: 'chase', label: 'Chase', hint: 'Follow Cam', relief: 1.0 },
  { id: 'fpv', label: 'FPV', hint: 'Cockpit', relief: 0.85 },
  { id: 'orbit', label: 'Orbit', hint: 'Free Look', relief: 1.5 },
  { id: 'overview', label: 'Overview', hint: 'Aerial Map', relief: 2.35 },
];

const LIVE_CAM_TITLES: Record<Exclude<LiveCameraMode, 'manual'>, string> = {
  'orbit-recon': 'Orbit Recon',
  jetstream: 'Jetstream Chase',
  'ridge-run': 'Transantarctic Ridge Run',
  'station-cam': 'Station Ground Cam',
  'vehicle-chase': 'Expedition Vehicle',
};

const MCMURDO_HOTSPOT_CONFIG: HotspotExplorerConfig = {
  title: 'McMurdo Sound & Mount Erebus',
  coordLabel: '77.85°S / 166.67°E',
  sitesTabLabel: 'Ross Island',
  regionLabel: '1/3 Antarctica',
  twilightLabel: 'Volcanic Dusk',
  completionTitle: 'Ross Island & Dry Valleys Logged',
  completionBody:
    'You surveyed McMurdo Station, Mount Erebus’s glowing lava lake, Scott Base, Discovery Hut, and the crimson brine of Blood Falls across the ice-free Dry Valleys.',
  bgHex: '#132234',
  accent: 'orange',
  defaultLandmarkId: 'erebus',
  defaultNeighborId: 'qinling',
  defaultAtmosphere: 'day',
  defaultDroneDist: 148,
  landmarks: MCMURDO_LANDMARKS,
  neighbors: MCMURDO_NEIGHBOR_STATIONS,
  createController: (container, callbacks) => new McMurdoErebusController(container, callbacks),
};

const VOSTOK_HOTSPOT_CONFIG: HotspotExplorerConfig = {
  title: 'Subglacial Lake Vostok',
  coordLabel: '77.50°S / 106.85°E',
  sitesTabLabel: '4 km Cutaway',
  regionLabel: '1/3 Antarctica',
  twilightLabel: 'Aurora Night',
  completionTitle: '4 km Ice Core & Lake Survey Complete',
  completionBody:
    'You charted Vostok Station (-89.2°C), the 5G ice-core drill rig, 420,000 years of stratified glacial ice, the amber accretion boundary, and ancient liquid Lake Vostok beneath.',
  bgHex: '#061120',
  accent: 'cyan',
  defaultLandmarkId: 'aurora',
  defaultNeighborId: 'concordia',
  defaultAtmosphere: 'twilight',
  defaultDroneDist: 175,
  landmarks: VOSTOK_LANDMARKS,
  neighbors: VOSTOK_NEIGHBOR_STATIONS,
  createController: (container, callbacks) => new LakeVostokController(container, callbacks),
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<PolarSceneController | null>(null);
  const placeRefs = useRef<Record<string, HTMLElement | null>>({});
  const stationRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [viewMode, setViewMode] = useState<AppViewMode>('atlas');
  const [config, setConfig] = useState<SceneConfig>(INITIAL_CONFIG);
  const [globeConfig, setGlobeConfig] = useState<GlobeConfig>(INITIAL_GLOBE_CONFIG);
  const [orbitalConfig, setOrbitalConfig] = useState<OrbitalConfig>(INITIAL_ORBITAL_CONFIG);
  const [sunriseConfig, setSunriseConfig] = useState<SunriseSpinConfig>(INITIAL_SUNRISE_CONFIG);
  const [glassConfig, setGlassConfig] = useState<GlassGlobeConfig>(INITIAL_GLASS_CONFIG);
  const [walkStationId, setWalkStationId] = useState<WalkStationId>('troll');
  const [walkReturnToSki, setWalkReturnToSki] = useState<AlpineTrackSpec | null>(null);
  const [alpineResumeCheckpoint, setAlpineResumeCheckpoint] = useState<AlpineResumeCheckpoint | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [liveCamsOpen, setLiveCamsOpen] = useState(false);
  const [wildlifeCitation, setWildlifeCitation] = useState<WildlifeIncident | null>(null);
  const [activeTab, setActiveTab] = useState<DockTab>('layers');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' && (window.innerWidth < 768 || isCompactLandscape())
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLandscapePhone, setIsLandscapePhone] = useState<boolean>(() => isCompactLandscape());
  const [showNavInGame, setShowNavInGame] = useState(false);
  const userPinnedFullscreenRef = useRef(false);
  const prevLandscapeRef = useRef<boolean>(isCompactLandscape());
  const [probe, setProbe] = useState<ProbeReading | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<SelectedFeature | null>(null);
  const [weatherByStation, setWeatherByStation] = useState<Record<string, StationWeather>>({});
  const [weatherSource, setWeatherSource] = useState<'loading' | 'live' | 'climatology'>('loading');
  const [contextLost, setContextLost] = useState(false);
  const [readySurfaceModes, setReadySurfaceModes] = useState<Record<string, boolean>>({
    topography: true,
    bedrock: false,
    gravity: false,
    velocity: false,
    temperature: false,
    infragreen: false,
  });
  const [surfaceShowcaseActive, setSurfaceShowcaseActive] = useState(false);
  const showcaseCancelledRef = useRef(false);
  const latestConfigRef = useRef<SceneConfig>(INITIAL_CONFIG);
  const prevBaseModeRef = useRef<SceneConfig['baseMode']>('topography');
  const infraHudRef = useRef<InfragreenAtlasHudHandle | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [alpineHubOpen, setAlpineHubOpen] = useState(false);
  const [activeAlpineTrack, setActiveAlpineTrack] = useState<AlpineTrackSpec>(ALPINE_TRACKS[0]);
  const [activeAlpineStartMode, setActiveAlpineStartMode] = useState<AlpineStartMode>('ski');
  const [alpineDifficulty, setAlpineDifficulty] = useState<AlpineDifficultyMode>('easy');
  const [alpineRouteQueue, setAlpineRouteQueue] = useState<AlpineTrackSpec[]>([ALPINE_TRACKS[0]]);
  const [alpineRouteIndex, setAlpineRouteIndex] = useState<number>(0);
  const [contextMenu, setContextMenu] = useState<AtlasContextMenuPayload | null>(null);
  const [tourActive, setTourActive] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [tourAutoPlaying, setTourAutoPlaying] = useState(false);
  const [walkTourCommand, setWalkTourCommand] = useState<WalkTourCommand | null>(null);
  const tourNonceRef = useRef(0);
  const [transition, setTransition] = useState<{
    active: boolean;
    title: string;
    subtitle?: string;
    coordinates?: string;
    elevationMeters?: number;
    badge?: string;
    icon?: 'station' | 'atlas' | 'alpine' | 'general';
    pendingAction?: () => void;
  }>({
    active: false,
    title: '',
  });

  const startTransition = useCallback(
    (params: {
      title: string;
      subtitle?: string;
      coordinates?: string;
      elevationMeters?: number;
      badge?: string;
      icon?: 'station' | 'atlas' | 'alpine' | 'general';
      pendingAction: () => void;
    }) => {
      setTransition({
        active: true,
        ...params,
      });
    },
    []
  );

  const handleTransitionMidpoint = useCallback(() => {
    if (transition.pendingAction) {
      transition.pendingAction();
    }
  }, [transition]);

  const handleTransitionFinished = useCallback(() => {
    setTransition((prev) => ({ ...prev, active: false, pendingAction: undefined }));
  }, []);
  const viewModeRef = useRef<AppViewMode>('atlas');
  const pendingVehicleDeployRef = useRef<{
    kind: VehicleKind;
    lat: number;
    lon: number;
    camMode?: VehicleCameraMode;
  } | null>(null);
  const pendingAtlasCameraRef = useRef<CameraPreset | null>(null);
  const pendingDeceptionHandoffRef = useRef<DeceptionZoomOutHandoff | null>(null);
  useEffect(() => {
    latestConfigRef.current = config;
    if (config.baseMode !== 'infragreen') {
      prevBaseModeRef.current = config.baseMode;
    }
  }, [config]);
  useEffect(() => {
    viewModeRef.current = viewMode;
    setContextMenu(null);
  }, [viewMode]);
  const [vehicle, setVehicle] = useState<VehicleTelemetry>({
    active: false,
    kind: 'snowcat',
    cameraMode: 'chase',
    lat: -79.768,
    lon: -83.262,
    headingDeg: 45,
    speedDisplay: '0 km/h',
    speedValue: 0,
    speedUnit: 'km/h',
    altitudeM: 700,
    zone: 'Ice Sheet',
    distanceFromPoleKm: 1138,
    pitchDeg: 0,
    rollDeg: 0,
    ambientTempC: -22,
    windSpeedMs: 8.5,
    windDirDeg: 140,
    iceThicknessM: 1850,
    solarElevDeg: 14.2,
    nearestStationId: 'union-glacier',
    nearestStationName: 'Union Glacier',
    nearestStationDistKm: 0,
    nearestStationBearingDeg: 0,
    nearestPenguinDistM: null,
    wildlifeHits: 0,
  });
  const vehicleActiveRef = useRef(false);
  const vehicleKindRef = useRef<VehicleKind>('snowcat');
  const vehicleCamRef = useRef<VehicleCameraMode>('chase');
  const selectedStationRef = useRef<string | null>(null);
  useEffect(() => {
    vehicleActiveRef.current = vehicle.active;
    vehicleKindRef.current = vehicle.kind;
    vehicleCamRef.current = vehicle.cameraMode;
  }, [vehicle.active, vehicle.kind, vehicle.cameraMode]);
  useEffect(() => {
    selectedStationRef.current = selectedFeature?.kind === 'station' ? selectedFeature.id : null;
  }, [selectedFeature]);

  // At load: show Topography, then fade once to Bedrock (skip cycling extra heavy surfaces for fast load)
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (showcaseCancelledRef.current || viewModeRef.current !== 'atlas' || vehicleActiveRef.current) {
        return;
      }
      setConfig((prev) => ({
        ...prev,
        baseMode: 'bedrock',
      }));
      setSurfaceShowcaseActive(false);
    }, 3000);

    return () => {
      window.clearTimeout(t);
    };
  }, []);

  // Keep fullscreen state synced with native Fullscreen API and auto-enter wide mode on phone rotation
  useEffect(() => {
    const onFsChange = () => {
      const nativeActive = isNativeFullscreen();
      if (nativeActive) {
        setIsFullscreen(true);
      } else if (!userPinnedFullscreenRef.current && !isCompactLandscape()) {
        setIsFullscreen(false);
      }
    };

    const onOrientationOrResize = () => {
      const nowLandscape = isCompactLandscape();
      setIsLandscapePhone(nowLandscape);
      if (nowLandscape && !prevLandscapeRef.current) {
        // User turned phone sideways -> auto enter wide/fullscreen mode & collapse heavy dock
        setIsFullscreen(true);
        setDockCollapsed(true);
        void requestAppFullscreen(false);
      } else if (!nowLandscape && prevLandscapeRef.current && !userPinnedFullscreenRef.current) {
        // Returned to portrait -> leave automatic wide mode
        if (!isNativeFullscreen()) {
          setIsFullscreen(false);
        }
      }
      prevLandscapeRef.current = nowLandscape;
    };

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('resize', onOrientationOrResize);
    window.addEventListener('orientationchange', onOrientationOrResize);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('resize', onOrientationOrResize);
      window.removeEventListener('orientationchange', onOrientationOrResize);
    };
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      userPinnedFullscreenRef.current = next;
      if (next) {
        setDockCollapsed(true);
        const preferLandscape = window.innerWidth < 900;
        void requestAppFullscreen(preferLandscape);
      } else {
        void exitAppFullscreen();
      }
      return next;
    });
  }, []);

  const handleLabelsProject = useCallback(
    (places: ProjectedLabel[], stations: ProjectedLabel[]) => {
      for (let i = 0; i < places.length; i++) {
        const p = places[i];
        const el = placeRefs.current[p.id];
        if (!el) continue;
        if (p.visible) {
          el.style.opacity = '1';
          const isHotspotBtn =
            p.id === 'deception-island' ||
            p.id === 'mcmurdo-erebus' ||
            p.id === 'vostok-hotspot';
          if (isHotspotBtn) {
            el.style.pointerEvents = 'auto';
          }
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else {
          el.style.opacity = '0';
          const isHotspotBtn =
            p.id === 'deception-island' ||
            p.id === 'mcmurdo-erebus' ||
            p.id === 'vostok-hotspot';
          if (isHotspotBtn) {
            el.style.pointerEvents = 'none';
          }
        }
      }
      for (let i = 0; i < stations.length; i++) {
        const s = stations[i];
        const el = stationRefs.current[s.id];
        if (!el) continue;
        if (s.visible) {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${(s.y - 10).toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      }
    },
    []
  );

  // Mount Three.js Polar Atlas scene when in 'atlas' mode (cleanly disposed when switching to Orbital Lab)
  useEffect(() => {
    if (viewMode !== 'atlas') return;
    const container = mountRef.current;
    if (!container) return;

    const controller = new PolarSceneController(container, latestConfigRef.current, {
      onHoverProbe: (reading) => setProbe(reading),
      onSelectFeature: (feat) => setSelectedFeature(feat),
      onLabelsProject: handleLabelsProject,
      onLiveCameraCancelled: () =>
        setConfig((prev) => (prev.liveCamera === 'manual' ? prev : { ...prev, liveCamera: 'manual' })),
      onVehicleTelemetry: (tel) => setVehicle(tel),
      onVehicleCameraCancelled: () =>
        setConfig((prev) =>
          prev.liveCamera === 'vehicle-chase' ? { ...prev, liveCamera: 'manual' } : prev
        ),
      onWildlifeIncident: (incident) => setWildlifeCitation(incident),
      onInfragreenHud: (hud) => infraHudRef.current?.update(hud),
      onContextMenu: (payload) => setContextMenu(payload),
      onContextLost: () => setContextLost(true),
      onSurfacePreloaded: (mode) => {
        setReadySurfaceModes((prev) => (prev[mode] ? prev : { ...prev, [mode]: true }));
      },
    });
    controllerRef.current = controller;
    if (Object.keys(weatherByStation).length > 0) {
      controller.setLiveWeather(weatherByStation);
    }
    if (pendingAtlasCameraRef.current) {
      const preset = pendingAtlasCameraRef.current;
      pendingAtlasCameraRef.current = null;
      controller.setCameraPreset(preset);
    }
    if (pendingDeceptionHandoffRef.current) {
      const handoff = pendingDeceptionHandoffRef.current;
      pendingDeceptionHandoffRef.current = null;
      controller.setCameraFromLocalAngles(
        handoff.lat,
        handoff.lon,
        1.26,
        1.88,
        handoff.localYaw,
        handoff.localPitch
      );
      if (handoff.focusStationId) {
        const feat: SelectedFeature = { kind: 'station', id: handoff.focusStationId };
        controller.setSelectedFeature(feat);
        setSelectedFeature(feat);
      }
    }
    if (pendingVehicleDeployRef.current) {
      const { kind, lat, lon, camMode } = pendingVehicleDeployRef.current;
      pendingVehicleDeployRef.current = null;
      controller.setVehicleKind(kind);
      controller.setVehicleActive(true, lat, lon);
      if (camMode) {
        controller.setVehicleCameraMode(camMode);
      }
      setConfig((prev) => ({
        ...prev,
        liveCamera: camMode === 'orbit' ? 'manual' : 'vehicle-chase',
        verticalExaggeration: 1.0,
      }));
    }

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, handleLabelsProject]);

  useEffect(() => {
    controllerRef.current?.applyConfig(config);
  }, [config]);

  const loadWeather = useCallback(async (month: number, tryLive: boolean) => {
    if (!tryLive) {
      const { getClimatologyWeather } = await import('./data/antarcticaData');
      const map: Record<string, StationWeather> = {};
      for (const st of RESEARCH_STATIONS) {
        map[st.id] = getClimatologyWeather(st, month);
      }
      setWeatherByStation(map);
      setWeatherSource('climatology');
      controllerRef.current?.setLiveWeather(map);
      return;
    }

    const res = await fetchAntarcticWeather(month);
    setWeatherByStation(res.weatherByStation);
    setWeatherSource(res.source);
    controllerRef.current?.setLiveWeather(res.weatherByStation);
  }, []);

  useEffect(() => {
    void loadWeather(config.month, config.isLiveMode);
  }, [config.month, config.isLiveMode, loadWeather]);

  useEffect(() => {
    const mapAction = (
      key: string
    ): 'forward' | 'backward' | 'left' | 'right' | 'boost' | 'up' | 'down' | null => {
      const k = key.toLowerCase();
      if (k === 'w' || key === 'ArrowUp') return 'forward';
      if (k === 's' || key === 'ArrowDown') return 'backward';
      if (k === 'a' || key === 'ArrowLeft') return 'left';
      if (k === 'd' || key === 'ArrowRight') return 'right';
      if (key === 'Shift') return 'boost';
      if (k === 'e') return 'up';
      if (k === 'q') return 'down';
      return null;
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      if (viewModeRef.current !== 'atlas') return;

      const moveAct = mapAction(ev.key);
      if (moveAct) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) {
          ev.preventDefault();
        }
        // Pressing WASD automatically spawns the expedition vehicle in FPV if not yet active
        if (!vehicleActiveRef.current && (moveAct === 'forward' || moveAct === 'backward' || moveAct === 'left' || moveAct === 'right')) {
          const targetSt = selectedStationRef.current
            ? RESEARCH_STATIONS.find((s) => s.id === selectedStationRef.current)
            : RESEARCH_STATIONS.find((s) => s.id === 'union-glacier');
          controllerRef.current?.setVehicleActive(true, targetSt?.lat, targetSt?.lon);
          setConfig((prev) => ({ ...prev, liveCamera: 'vehicle-chase', verticalExaggeration: 0.85 }));
        }
        controllerRef.current?.setVehicleInput(moveAct, true);
        return;
      }

      if (ev.key === 'v' || ev.key === 'V') {
        if (!vehicleActiveRef.current) return;
        const nextKind: VehicleKind = vehicleKindRef.current === 'snowcat' ? 'twin-otter' : 'snowcat';
        controllerRef.current?.setVehicleKind(nextKind);
      } else if (ev.key === 'c' || ev.key === 'C') {
        if (!vehicleActiveRef.current) return;
        const order: VehicleCameraMode[] = ['fpv', 'chase', 'orbit', 'overview'];
        const idx = order.indexOf(vehicleCamRef.current);
        const nextCam = order[(idx + 1) % order.length];
        const preset = VEHICLE_CAM_MODES.find((m) => m.id === nextCam);
        controllerRef.current?.setVehicleCameraMode(nextCam);
        setConfig((prev) => ({
          ...prev,
          liveCamera: nextCam === 'orbit' ? 'manual' : 'vehicle-chase',
          verticalExaggeration: preset ? preset.relief : prev.verticalExaggeration,
        }));
      } else if (ev.key === 'h' || ev.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (ev.key === 'r' || ev.key === 'R') {
        controllerRef.current?.setLiveCameraMode('manual');
        setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
        controllerRef.current?.setCameraPreset('oblique');
      } else if (ev.key === ' ') {
        ev.preventDefault();
        setConfig((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
      } else if (ev.key === 'Escape') {
        setSelectedFeature(null);
        controllerRef.current?.setSelectedFeature(null);
        controllerRef.current?.setLiveCameraMode('manual');
        setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
      }
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      const moveAct = mapAction(ev.key);
      if (moveAct) {
        controllerRef.current?.setVehicleInput(moveAct, false);
      }
    };

    const onBlur = () => {
      (['forward', 'backward', 'left', 'right', 'boost', 'up', 'down'] as const).forEach((a) =>
        controllerRef.current?.setVehicleInput(a, false)
      );
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleUpdateConfig = useCallback((patch: Partial<SceneConfig>) => {
    if (patch.baseMode !== undefined) {
      showcaseCancelledRef.current = true;
      setSurfaceShowcaseActive(false);
    }
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      if (typeof patch.month === 'number' && typeof patch.dayOfYear !== 'number') {
        next.dayOfYear = MONTH_MID_DOY[patch.month] ?? prev.dayOfYear;
      }
      return next;
    });
  }, []);

  const handleUpdateOrbitalConfig = useCallback((patch: Partial<OrbitalConfig>) => {
    setOrbitalConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateGlobeConfig = useCallback((patch: Partial<GlobeConfig>) => {
    setGlobeConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateSunriseConfig = useCallback((patch: Partial<SunriseSpinConfig>) => {
    setSunriseConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateGlassConfig = useCallback((patch: Partial<GlassGlobeConfig>) => {
    setGlassConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleOpenGlassGlobe = useCallback(() => {
    setGlassConfig((prev) => ({
      ...prev,
      dayOfYear:
        viewMode === 'globe'
          ? globeConfig.dayOfYear
          : viewMode === 'orbital'
            ? orbitalConfig.dayOfYear
            : viewMode === 'sunrise'
              ? sunriseConfig.dayOfYear
              : config.dayOfYear,
    }));
    startTransition({
      title: 'Glass Globe Optics',
      subtitle: 'REFRACTIVE POLAR MODEL',
      badge: 'SIMULATION VIEW',
      icon: 'atlas',
      pendingAction: () => setViewMode('glass-globe'),
    });
  }, [viewMode, config.dayOfYear, globeConfig.dayOfYear, orbitalConfig.dayOfYear, sunriseConfig.dayOfYear, startTransition]);

  const handleOpenSunrise = useCallback(() => {
    startTransition({
      title: 'Sunrise & Earth Spin',
      subtitle: 'SOLAR ELEVATION LAB',
      badge: 'SIMULATION VIEW',
      icon: 'atlas',
      pendingAction: () => setViewMode('sunrise'),
    });
  }, [startTransition]);

  const handleOpenGlobe = useCallback(() => {
    startTransition({
      title: '3D Sphere & NPC',
      subtitle: 'PLANETARY PERSPECTIVE',
      badge: 'SIMULATION VIEW',
      icon: 'atlas',
      pendingAction: () => {
        setGlobeConfig((prev) => ({
          ...prev,
          dayOfYear:
            viewMode === 'orbital'
              ? orbitalConfig.dayOfYear
              : viewMode === 'sunrise'
                ? sunriseConfig.dayOfYear
                : config.dayOfYear,
          utcHour:
            viewMode === 'orbital'
              ? orbitalConfig.utcHour
              : viewMode === 'sunrise'
                ? sunriseConfig.utcHour
                : config.utcHour,
        }));
        setViewMode('globe');
      },
    });
  }, [viewMode, config.dayOfYear, config.utcHour, orbitalConfig.dayOfYear, orbitalConfig.utcHour, sunriseConfig.dayOfYear, sunriseConfig.utcHour, startTransition]);

  const handleOpenOrbitalLab = useCallback(() => {
    startTransition({
      title: 'Spacetime & Orbit',
      subtitle: 'HELIOCENTRIC MECHANICS',
      badge: 'SIMULATION VIEW',
      icon: 'atlas',
      pendingAction: () => {
        setOrbitalConfig((prev) => ({
          ...prev,
          dayOfYear:
            viewMode === 'globe'
              ? globeConfig.dayOfYear
              : viewMode === 'sunrise'
                ? sunriseConfig.dayOfYear
                : config.dayOfYear,
          utcHour:
            viewMode === 'globe'
              ? globeConfig.utcHour
              : viewMode === 'sunrise'
                ? sunriseConfig.utcHour
                : config.utcHour,
          focusStationId:
            selectedFeature?.kind === 'station' ? selectedFeature.id : prev.focusStationId,
        }));
        setViewMode('orbital');
      },
    });
  }, [viewMode, config.dayOfYear, config.utcHour, globeConfig.dayOfYear, globeConfig.utcHour, sunriseConfig.dayOfYear, sunriseConfig.utcHour, selectedFeature, startTransition]);

  const handleOpenAtlas = useCallback(() => {
    startTransition({
      title: 'Antarctic Polar Atlas',
      subtitle: 'CONTINENTAL SYNOPTIC VIEW',
      coordinates: 'South Polar Stereographic Grid',
      badge: 'ORBIT RECON',
      icon: 'atlas',
      pendingAction: () => {
        setConfig((prev) => ({
          ...prev,
          dayOfYear:
            viewMode === 'globe'
              ? globeConfig.dayOfYear
              : viewMode === 'sunrise'
                ? sunriseConfig.dayOfYear
                : orbitalConfig.dayOfYear,
          utcHour:
            viewMode === 'globe'
              ? globeConfig.utcHour
              : viewMode === 'sunrise'
                ? sunriseConfig.utcHour
                : orbitalConfig.utcHour,
          liveCamera: 'manual',
        }));
        setViewMode('atlas');
      },
    });
  }, [
    viewMode,
    globeConfig.dayOfYear,
    globeConfig.utcHour,
    orbitalConfig.dayOfYear,
    orbitalConfig.utcHour,
    sunriseConfig.dayOfYear,
    sunriseConfig.utcHour,
    startTransition,
  ]);

  const handleOpenStationWalk = useCallback(
    (stationId?: WalkStationId, fromSkiTrack?: AlpineTrackSpec | null) => {
      const targetId: WalkStationId =
        stationId ??
        (selectedFeature?.kind === 'station'
          ? (selectedFeature.id as WalkStationId)
          : walkStationId);
      const st = RESEARCH_STATIONS.find((s) => s.id === targetId);
      const stationName = st?.name ?? 'Antarctic Research';
      const coordsStr = st
        ? `${Math.abs(st.lat).toFixed(2)}° S, ${Math.abs(st.lon).toFixed(2)}° ${st.lon >= 0 ? 'E' : 'W'}`
        : undefined;

      startTransition({
        title: `${stationName} Station`,
        subtitle: fromSkiTrack ? 'STATION STOP · RETURN TO SKI ANYTIME' : '1:1 SURFACE EXPLORATION',
        coordinates: coordsStr,
        elevationMeters: st?.elevationM,
        badge: fromSkiTrack ? 'SKI EXPEDITION STOP' : 'STATION DEPLOYMENT',
        icon: 'station',
        pendingAction: () => {
          if (vehicleActiveRef.current) {
            setShowNavInGame(false);
            controllerRef.current?.setVehicleActive(false);
            setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
          }
          setWalkReturnToSki(fromSkiTrack ?? null);
          if (targetId) {
            setWalkStationId(targetId);
          }
          setViewMode('station-walk');
        },
      });
    },
    [selectedFeature, walkStationId, startTransition]
  );

  const handleOpenBermuda = useCallback(
    (checkpoint?: AlpineResumeCheckpoint) => {
      startTransition({
        title: 'Bermuda Triangle Beach',
        subtitle: 'WARP ARRIVAL · ATLANTIC',
        coordinates: '32.30° N, 64.75° W',
        badge: 'VORTEX EXIT',
        icon: 'atlas',
        pendingAction: () => {
          if (vehicleActiveRef.current) {
            setShowNavInGame(false);
            controllerRef.current?.setVehicleActive(false);
            setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
          }
          setAlpineResumeCheckpoint(checkpoint ?? null);
          setViewMode('bermuda');
        },
      });
    },
    [startTransition]
  );

  const handleOpenDeceptionIsland = useCallback(() => {
    startTransition({
      title: 'Deception Island Caldera',
      subtitle: 'VOLCANIC RING · SOUTH SHETLANDS',
      coordinates: '62.97° S, 60.65° W',
      badge: '3D CALDERA',
      icon: 'atlas',
      pendingAction: () => {
        if (vehicleActiveRef.current) {
          setShowNavInGame(false);
          controllerRef.current?.setVehicleActive(false);
          setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
        }
        setViewMode('deception-island');
      },
    });
  }, [startTransition]);

  const handleOpenMcMurdoSound = useCallback(() => {
    startTransition({
      title: 'McMurdo Sound & Mt. Erebus',
      subtitle: 'ACTIVE LAVA LAKE · DRY VALLEYS · ROSS SHELF',
      coordinates: '77.85° S, 166.67° E',
      badge: '3D HOTSPOT',
      icon: 'atlas',
      pendingAction: () => {
        if (vehicleActiveRef.current) {
          setShowNavInGame(false);
          controllerRef.current?.setVehicleActive(false);
          setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
        }
        setViewMode('mcmurdo-sound');
      },
    });
  }, [startTransition]);

  const handleOpenLakeVostok = useCallback(() => {
    startTransition({
      title: 'Subglacial Lake Vostok',
      subtitle: '4 KM ICE CUTAWAY · AURORA · ANCIENT SEA',
      coordinates: '77.50° S, 106.85° E',
      badge: '4 KM CUTAWAY',
      icon: 'atlas',
      pendingAction: () => {
        if (vehicleActiveRef.current) {
          setShowNavInGame(false);
          controllerRef.current?.setVehicleActive(false);
          setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
        }
        setViewMode('lake-vostok');
      },
    });
  }, [startTransition]);

  const handleSeamlessDeceptionToAtlas = useCallback((handoff: DeceptionZoomOutHandoff) => {
    pendingDeceptionHandoffRef.current = handoff;
    setConfig((prev) => ({
      ...prev,
      baseMode: 'topography',
      explodeAmount: 0,
      verticalExaggeration: 1.5,
      liveCamera: 'manual',
      layers: { ...prev.layers, stations: true, stationLabels: true, wildlife: true },
    }));
    setViewMode('atlas');
  }, []);

  const handleReturnFromBermuda = useCallback(() => {
    startTransition({
      title: activeAlpineTrack.name,
      subtitle: 'BURST BACK THROUGH VORTEX · FINISH RACE',
      coordinates: `${activeAlpineTrack.sectorLabel} • Final Stretch`,
      elevationMeters: activeAlpineTrack.summitElevM,
      badge: 'VORTEX RETURN',
      icon: 'alpine',
      pendingAction: () => {
        setViewMode('alpine-run');
      },
    });
  }, [activeAlpineTrack, startTransition]);

  const handleToggleLayer = useCallback((key: keyof LayerVisibility) => {
    setConfig((prev) => ({
      ...prev,
      layers: { ...prev.layers, [key]: !prev.layers[key] },
    }));
  }, []);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    controllerRef.current?.setLiveCameraMode('manual');
    setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
    controllerRef.current?.setCameraPreset(preset);
  }, []);

  const handleLiveCamera = useCallback((mode: LiveCameraMode) => {
    controllerRef.current?.setLiveCameraMode(mode);
    setConfig((prev) => ({ ...prev, liveCamera: mode }));
  }, []);

  const handleSelectStation = useCallback((stationId: string) => {
    const st = RESEARCH_STATIONS.find((s) => s.id === stationId);
    if (!st) return;
    const feat: SelectedFeature = { kind: 'station', id: stationId };
    setSelectedFeature(feat);
    controllerRef.current?.setLiveCameraMode('manual');
    setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
    controllerRef.current?.setSelectedFeature(feat);
    controllerRef.current?.flyToLatLon(st.lat, st.lon);
  }, []);

  const handleEnterStationCam = useCallback((stationId: string) => {
    const feat: SelectedFeature = { kind: 'station', id: stationId };
    setSelectedFeature(feat);
    controllerRef.current?.setSelectedFeature(feat);
    controllerRef.current?.setLiveCameraMode('station-cam');
    setConfig((prev) => ({ ...prev, liveCamera: 'station-cam' }));
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedFeature(null);
    controllerRef.current?.setSelectedFeature(null);
  }, []);

  const handleFocusCoords = useCallback((lat: number, lon: number) => {
    controllerRef.current?.setLiveCameraMode('manual');
    setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
    controllerRef.current?.flyToLatLon(lat, lon);
  }, []);

  const handleCloseupCoords = useCallback((lat: number, lon: number) => {
    controllerRef.current?.setLiveCameraMode('manual');
    setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
    controllerRef.current?.flyCloseToFeature(lat, lon, 1.35);
  }, []);

  const handleResetLive = useCallback(() => {
    const now = new Date();
    setConfig((prev) => ({
      ...prev,
      month: now.getMonth(),
      dayOfYear: getTodayDayOfYear(now),
      utcHour: now.getUTCHours() + now.getUTCMinutes() / 60,
      isLiveMode: true,
    }));
  }, []);

  const handleStartVehicle = useCallback(() => {
    const st = selectedStationRef.current
      ? RESEARCH_STATIONS.find((s) => s.id === selectedStationRef.current)
      : RESEARCH_STATIONS.find((s) => s.id === 'union-glacier');
    userPinnedFullscreenRef.current = true;
    setIsFullscreen(true);
    setDockCollapsed(true);
    setShowNavInGame(false);
    void requestAppFullscreen(window.innerWidth < 1024);
    controllerRef.current?.setVehicleActive(true, st?.lat, st?.lon);
    setConfig((prev) => ({ ...prev, liveCamera: 'vehicle-chase', verticalExaggeration: 1.0 }));
  }, []);

  const handleStartVehicleWithKind = useCallback((kind: VehicleKind) => {
    const st = selectedStationRef.current
      ? RESEARCH_STATIONS.find((s) => s.id === selectedStationRef.current)
      : RESEARCH_STATIONS.find((s) => s.id === 'union-glacier');
    userPinnedFullscreenRef.current = true;
    setIsFullscreen(true);
    setDockCollapsed(true);
    setShowNavInGame(false);
    void requestAppFullscreen(window.innerWidth < 1024);
    controllerRef.current?.setVehicleKind(kind);
    controllerRef.current?.setVehicleActive(true, st?.lat, st?.lon);
    setConfig((prev) => ({ ...prev, liveCamera: 'vehicle-chase', verticalExaggeration: 1.0 }));
  }, []);

  const handleExitVehicle = useCallback(() => {
    setShowNavInGame(false);
    controllerRef.current?.setVehicleActive(false);
    setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
  }, []);

  const handleSwitchVehicle = useCallback((kind: VehicleKind) => {
    controllerRef.current?.setVehicleKind(kind);
  }, []);

  const handleSetVehicleCam = useCallback((mode: VehicleCameraMode) => {
    const preset = VEHICLE_CAM_MODES.find((m) => m.id === mode);
    controllerRef.current?.setVehicleCameraMode(mode);
    setConfig((prev) => ({
      ...prev,
      liveCamera: mode === 'orbit' ? 'manual' : 'vehicle-chase',
      verticalExaggeration: preset ? preset.relief : prev.verticalExaggeration,
    }));
  }, []);

  const handleVehicleAnalog = useCallback((throttle: number, steer: number) => {
    controllerRef.current?.setVehicleAnalog(throttle, steer);
  }, []);

  const handleVehicleBoost = useCallback((active: boolean) => {
    controllerRef.current?.setVehicleInput('boost', active);
  }, []);

  const handleVehicleAltitude = useCallback((dir: 'up' | 'down', active: boolean) => {
    controllerRef.current?.setVehicleInput(dir, active);
  }, []);

  const handleSpawnPenguins = useCallback(() => {
    controllerRef.current?.spawnPenguinHuddleNearVehicle();
  }, []);

  const handleDeployVehicleAt = useCallback((kind: VehicleKind, lat: number, lon: number) => {
    const ctrl = controllerRef.current;
    if (!ctrl) {
      // Called from Station Walk (Atlas unmounted): queue deploy and return to Atlas immediately
      pendingVehicleDeployRef.current = { kind, lat, lon };
      userPinnedFullscreenRef.current = true;
      setIsFullscreen(true);
      setDockCollapsed(true);
      setShowNavInGame(false);
      setViewMode('atlas');
      return;
    }
    ctrl.setVehicleKind(kind);
    if (!vehicleActiveRef.current) {
      userPinnedFullscreenRef.current = true;
      setIsFullscreen(true);
      setDockCollapsed(true);
      setShowNavInGame(false);
      void requestAppFullscreen(window.innerWidth < 1024);
      ctrl.setVehicleActive(true, lat, lon);
      setConfig((prev) => ({
        ...prev,
        liveCamera: 'vehicle-chase',
        verticalExaggeration: 1.0,
      }));
    } else {
      ctrl.spawnVehicleAtLatLon(lat, lon);
      if (vehicleCamRef.current === 'orbit') {
        ctrl.setVehicleCameraMode('chase');
        setConfig((prev) => ({ ...prev, liveCamera: 'vehicle-chase' }));
      }
    }
  }, []);

  const handleSummonPenguinsAt = useCallback((lat: number, lon: number) => {
    controllerRef.current?.spawnPenguinHuddleAtLatLon(lat, lon);
  }, []);

  const handleCenterCameraAt = useCallback((lat: number, lon: number) => {
    controllerRef.current?.setLiveCameraMode('manual');
    setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
    controllerRef.current?.centerCameraAtLatLon(lat, lon);
  }, []);

  const handleSliceThroughPoint = useCallback((worldX: number, worldZ: number) => {
    const angleDeg = Math.round(
      ((Math.atan2(worldX, -worldZ) * 180) / Math.PI + 360) % 180
    );
    setConfig((prev) => ({
      ...prev,
      transectAngleDeg: angleDeg,
      layers: { ...prev.layers, transect: true },
    }));
  }, []);

  const handleSelectFeatureQuick = useCallback((feat: SelectedFeature) => {
    setSelectedFeature(feat);
    controllerRef.current?.setSelectedFeature(feat);
  }, []);

  const handleLaunchAlpineTrack = useCallback(
    (track: AlpineTrackSpec, mode: AlpineStartMode) => {
      startTransition({
        title: track.name,
        subtitle: mode === 'ski' ? 'ALPINE SKI DESCENT' : 'WINGSUIT FLIGHT CORRIDOR',
        coordinates: `${track.sectorLabel} • ${(track.lengthM / 1000).toFixed(1)} km • -${track.verticalDropM}m drop`,
        elevationMeters: track.summitElevM,
        badge: mode === 'ski' ? 'ALPINE SKI DEPLOY' : 'WINGSUIT LAUNCH',
        icon: 'alpine',
        pendingAction: () => {
          if (vehicleActiveRef.current) {
            setShowNavInGame(false);
            controllerRef.current?.setVehicleActive(false);
            setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
          }
          setAlpineResumeCheckpoint(null);
          setAlpineRouteQueue([track]);
          setAlpineRouteIndex(0);
          setActiveAlpineTrack(track);
          setActiveAlpineStartMode(mode);
          setAlpineHubOpen(false);
          setViewMode('alpine-run');
        },
      });
    },
    [startTransition]
  );

  const handleLaunchAlpineRoute = useCallback(
    (tracks: AlpineTrackSpec[], mode: AlpineStartMode, difficulty: AlpineDifficultyMode) => {
      const queue = tracks.length > 0 ? tracks : [ALPINE_TRACKS[0]];
      const first = queue[0];
      startTransition({
        title: queue.length > 1 ? `Stop 1/${queue.length}: ${first.stationName}` : first.name,
        subtitle:
          queue.length > 1
            ? `CONTINUOUS ${queue.length}-STOP EXPEDITION (${difficulty.toUpperCase()})`
            : mode === 'ski'
              ? `ALPINE SKI DESCENT (${difficulty.toUpperCase()})`
              : `WINGSUIT CORRIDOR (${difficulty.toUpperCase()})`,
        coordinates: `${first.sectorLabel} • ${(first.lengthM / 1000).toFixed(1)} km • -${first.verticalDropM}m drop`,
        elevationMeters: first.summitElevM,
        badge: queue.length > 1 ? 'MULTI-STOP RUN' : mode === 'ski' ? 'ALPINE SKI' : 'WINGSUIT',
        icon: 'alpine',
        pendingAction: () => {
          if (vehicleActiveRef.current) {
            setShowNavInGame(false);
            controllerRef.current?.setVehicleActive(false);
            setConfig((prev) => ({ ...prev, liveCamera: 'manual' }));
          }
          setAlpineResumeCheckpoint(null);
          setAlpineDifficulty(difficulty);
          setAlpineRouteQueue(queue);
          setAlpineRouteIndex(0);
          setActiveAlpineTrack(first);
          setActiveAlpineStartMode(mode);
          setAlpineHubOpen(false);
          setViewMode('alpine-run');
        },
      });
    },
    [startTransition]
  );

  const handleAdvanceAlpineRoute = useCallback(() => {
    const nextIdx = alpineRouteIndex + 1;
    const nextTrack = alpineRouteQueue[nextIdx];
    if (!nextTrack) return;
    startTransition({
      title: `Stop ${nextIdx + 1}/${alpineRouteQueue.length}: ${nextTrack.stationName}`,
      subtitle: nextTrack.name,
      coordinates: `${nextTrack.sectorLabel} • ${(nextTrack.lengthM / 1000).toFixed(1)} km • -${nextTrack.verticalDropM}m drop`,
      elevationMeters: nextTrack.summitElevM,
      badge: 'NEXT ROUTE STOP',
      icon: 'alpine',
      pendingAction: () => {
        setAlpineResumeCheckpoint(null);
        setAlpineRouteIndex(nextIdx);
        setActiveAlpineTrack(nextTrack);
        setViewMode('alpine-run');
      },
    });
  }, [alpineRouteIndex, alpineRouteQueue, startTransition]);

  const handleAnomalyWarp = useCallback(
    (stationId: WalkStationId, stationLabel: string) => {
      startTransition({
        title: stationLabel,
        subtitle: 'ICE ANOMALY WARP · RETURN TO SKI ANYTIME',
        badge: 'QUANTUM RIFT',
        icon: 'station',
        pendingAction: () => {
          setWalkReturnToSki(activeAlpineTrack);
          setWalkStationId(stationId);
          setAlpineHubOpen(false);
          setViewMode('station-walk');
        },
      });
    },
    [activeAlpineTrack, startTransition]
  );

  const handleReturnToSki = useCallback(() => {
    const target = walkReturnToSki ?? activeAlpineTrack;
    startTransition({
      title: target.name,
      subtitle: 'RETURNING TO ALPINE SKI',
      coordinates: `${target.sectorLabel} • ${(target.lengthM / 1000).toFixed(1)} km • -${target.verticalDropM}m drop`,
      elevationMeters: target.summitElevM,
      badge: 'ALPINE SKI',
      icon: 'alpine',
      pendingAction: () => {
        setActiveAlpineTrack(target);
        setViewMode('alpine-run');
      },
    });
  }, [activeAlpineTrack, startTransition, walkReturnToSki]);

  const issueWalkTourCommand = useCallback((cmd: Omit<WalkTourCommand, 'nonce'>) => {
    tourNonceRef.current += 1;
    setWalkTourCommand({ ...cmd, nonce: tourNonceRef.current });
  }, []);

  const applyTourStep = useCallback(
    (index: number) => {
      const step = TOUR_STEPS[index];
      if (!step) return;
      const unionSt = RESEARCH_STATIONS.find((s) => s.id === 'union-glacier');
      const uLat = unionSt?.lat ?? -79.768;
      const uLon = unionSt?.lon ?? -83.262;

      const exitVehicleIfActive = () => {
        if (vehicleActiveRef.current) {
          setShowNavInGame(false);
          controllerRef.current?.setVehicleActive(false);
        }
      };

      const ensureAtlasCamera = (preset: CameraPreset) => {
        if (controllerRef.current) {
          controllerRef.current.setLiveCameraMode('manual');
          controllerRef.current.setCameraPreset(preset);
        } else {
          pendingAtlasCameraRef.current = preset;
        }
      };

      // Reset transient popovers before applying the new stop
      setLiveCamsOpen(false);
      setStoryOpen(false);
      setAlpineHubOpen(false);

      switch (step.id) {
        case 'atlas-bedrock':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(true);
          setConfig((prev) => ({
            ...prev,
            baseMode: 'bedrock',
            explodeAmount: 0,
            verticalExaggeration: 2.2,
            liveCamera: 'manual',
            layers: { ...prev.layers, transect: false, africaContext: true },
          }));
          ensureAtlasCamera('oblique');
          break;
        case 'atlas-south-shetlands':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(true);
          setConfig((prev) => ({
            ...prev,
            baseMode: 'topography',
            explodeAmount: 0,
            verticalExaggeration: 1.5,
            liveCamera: 'manual',
            layers: { ...prev.layers, stations: true, stationLabels: true, wildlife: true },
          }));
          controllerRef.current?.setLiveCameraMode('manual');
          controllerRef.current?.flyCloseToFeature(-62.65, -59.75, 1.85);
          break;
        case 'atlas-reliefs':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(false);
          setActiveTab('layers');
          setConfig((prev) => ({
            ...prev,
            baseMode: 'topography',
            explodeAmount: 0,
            liveCamera: 'manual',
            layers: { ...prev.layers, winds: true, currents: true, aurora: true, transect: false },
          }));
          ensureAtlasCamera('oblique');
          break;
        case 'atlas-strata':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(false);
          setActiveTab('strata');
          setConfig((prev) => ({
            ...prev,
            baseMode: 'topography',
            explodeAmount: 0.65,
            liveCamera: 'manual',
            layers: { ...prev.layers, transect: true },
          }));
          ensureAtlasCamera('oblique');
          break;
        case 'atlas-infragreen':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(true);
          setConfig((prev) => ({
            ...prev,
            baseMode: 'infragreen',
            explodeAmount: 0,
            liveCamera: 'manual',
            layers: { ...prev.layers, transect: false, africaContext: true },
          }));
          ensureAtlasCamera('africa-link');
          break;
        case 'atlas-livecams':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(true);
          setConfig((prev) => ({
            ...prev,
            baseMode: 'topography',
            explodeAmount: 0,
            liveCamera: 'manual',
          }));
          setLiveCamsOpen(true);
          break;
        case 'atlas-story':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(true);
          setConfig((prev) => ({
            ...prev,
            baseMode: 'topography',
            explodeAmount: 0,
            liveCamera: 'manual',
            layers: { ...prev.layers, traverses: true, stations: true },
          }));
          setStoryOpen(true);
          ensureAtlasCamera('east-dome');
          break;
        case 'game-snowcat':
          setDockCollapsed(true);
          setShowNavInGame(false);
          setConfig((prev) => ({ ...prev, baseMode: 'topography', explodeAmount: 0 }));
          if (viewModeRef.current !== 'atlas' || !controllerRef.current) {
            pendingVehicleDeployRef.current = { kind: 'snowcat', lat: uLat, lon: uLon, camMode: 'chase' };
            setViewMode('atlas');
          } else {
            controllerRef.current.setVehicleKind('snowcat');
            controllerRef.current.setVehicleActive(true, uLat, uLon);
            controllerRef.current.setVehicleCameraMode('chase');
            setConfig((prev) => ({ ...prev, liveCamera: 'vehicle-chase', verticalExaggeration: 1.0 }));
          }
          break;
        case 'game-twin-otter':
          setDockCollapsed(true);
          setShowNavInGame(false);
          if (viewModeRef.current !== 'atlas' || !controllerRef.current) {
            pendingVehicleDeployRef.current = { kind: 'twin-otter', lat: uLat, lon: uLon, camMode: 'fpv' };
            setViewMode('atlas');
          } else {
            controllerRef.current.setVehicleKind('twin-otter');
            if (!vehicleActiveRef.current) {
              controllerRef.current.setVehicleActive(true, uLat, uLon);
            }
            controllerRef.current.setVehicleCameraMode('fpv');
            setConfig((prev) => ({ ...prev, liveCamera: 'vehicle-chase', verticalExaggeration: 0.85 }));
          }
          break;
        case 'alpine-hub':
          exitVehicleIfActive();
          setViewMode('atlas');
          setDockCollapsed(true);
          setAlpineHubOpen(true);
          break;
        case 'game-ski':
          exitVehicleIfActive();
          setActiveAlpineTrack(ALPINE_TRACKS[0]);
          setActiveAlpineStartMode('ski');
          setViewMode('alpine-run');
          break;
        case 'game-wingsuit':
          exitVehicleIfActive();
          setActiveAlpineTrack(ALPINE_TRACKS[1] ?? ALPINE_TRACKS[0]);
          setActiveAlpineStartMode('wingsuit');
          setViewMode('alpine-run');
          break;
        case 'walk-enter':
          exitVehicleIfActive();
          setWalkStationId('marambio');
          setViewMode('station-walk');
          issueWalkTourCommand({
            eyePreset: 'walk-2m',
            infragreenActive: false,
            reliefExaggeration: 7.0,
            triangleMeshActive: true,
            nearbyBeaconsActive: true,
            valleyRoutesActive: true,
            skiFlyPathsActive: true,
            liveCamOpen: true,
            dockOpen: true,
            telemetryOpen: false,
            stationMenuOpen: false,
          });
          break;
        case 'walk-views':
          exitVehicleIfActive();
          setWalkStationId('marambio');
          setViewMode('station-walk');
          issueWalkTourCommand({
            eyePreset: 'catwalk-6m',
            infragreenActive: false,
            liveCamOpen: false,
            dockOpen: true,
            telemetryOpen: false,
          });
          break;
        case 'walk-infragreen':
          exitVehicleIfActive();
          setWalkStationId('marambio');
          setViewMode('station-walk');
          issueWalkTourCommand({
            eyePreset: 'aerial-45m',
            infragreenActive: true,
            liveCamOpen: false,
            dockOpen: true,
            telemetryOpen: false,
          });
          break;
        case 'walk-zoomout':
          exitVehicleIfActive();
          setViewMode('station-walk');
          issueWalkTourCommand({
            infragreenActive: false,
            skiFlyPathsActive: true,
            liveCamOpen: false,
            dockOpen: true,
            telemetryOpen: false,
            zoomAction: 'antarctica',
          });
          break;
        case 'walk-switch':
          exitVehicleIfActive();
          setWalkStationId('syowa');
          setViewMode('station-walk');
          issueWalkTourCommand({
            eyePreset: 'catwalk-6m',
            infragreenActive: false,
            reliefExaggeration: 7.0,
            liveCamOpen: true,
            dockOpen: true,
            telemetryOpen: false,
          });
          break;
        case 'labs-finale':
          exitVehicleIfActive();
          setViewMode('globe');
          break;
      }
    },
    [issueWalkTourCommand]
  );

  const tourStepIndexRef = useRef(tourStepIndex);
  tourStepIndexRef.current = tourStepIndex;

  const handleStartTour = useCallback(() => {
    setTourActive(true);
    setTourStepIndex(0);
    setTourAutoPlaying(false);
    applyTourStep(0);
  }, [applyTourStep]);

  const handleTourJump = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, index));
      setTourStepIndex(clamped);
      applyTourStep(clamped);
    },
    [applyTourStep]
  );

  const handleTourNext = useCallback(() => {
    const next = Math.min(TOUR_STEPS.length - 1, tourStepIndexRef.current + 1);
    setTourStepIndex(next);
    applyTourStep(next);
  }, [applyTourStep]);

  const handleTourPrev = useCallback(() => {
    const next = Math.max(0, tourStepIndexRef.current - 1);
    setTourStepIndex(next);
    applyTourStep(next);
  }, [applyTourStep]);

  const handleTourClose = useCallback(() => {
    setTourAutoPlaying(false);
    setTourActive(false);
  }, []);

  const handleTourQuickAction = useCallback(
    (action: TourQuickAction) => {
      switch (action.kind) {
        case 'base-mode':
          setConfig((prev) => ({ ...prev, baseMode: action.mode }));
          break;
        case 'walk-preset':
          issueWalkTourCommand({ eyePreset: action.preset });
          break;
        case 'walk-zoom':
          issueWalkTourCommand({ zoomAction: action.action });
          break;
        case 'walk-station':
          setWalkStationId(action.stationId);
          setViewMode('station-walk');
          issueWalkTourCommand({ eyePreset: 'catwalk-6m', liveCamOpen: true, infragreenActive: false });
          break;
        case 'walk-livecam':
          issueWalkTourCommand({ liveCamOpen: action.open });
          break;
        case 'walk-infragreen':
          issueWalkTourCommand({ infragreenActive: action.active });
          break;
        case 'lab-view':
          if (action.view === 'deception-island') {
            handleOpenDeceptionIsland();
          } else {
            setViewMode(action.view);
          }
          break;
        case 'fly-coords': {
          setViewMode('atlas');
          if (action.baseMode) {
            setConfig((prev) => ({ ...prev, baseMode: action.baseMode! }));
          }
          controllerRef.current?.setLiveCameraMode('manual');
          controllerRef.current?.flyCloseToFeature(action.lat, action.lon, action.dist ?? 0.9);
          const feat: SelectedFeature | null = action.selectStationId
            ? { kind: 'station', id: action.selectStationId }
            : action.selectWildlifeId
              ? { kind: 'wildlife', id: action.selectWildlifeId }
              : null;
          if (feat) {
            setSelectedFeature(feat);
            controllerRef.current?.setSelectedFeature(feat);
          }
          break;
        }
      }
    },
    [issueWalkTourCommand, handleOpenDeceptionIsland]
  );

  const activeStation =
    selectedFeature?.kind === 'station'
      ? RESEARCH_STATIONS.find((s) => s.id === selectedFeature.id)
      : undefined;

  return (
    <main className="relative w-full h-[100dvh] overflow-hidden bg-[#070c15]">
      {viewMode === 'atlas' ? (
        <div ref={mountRef} className="w-full h-full" />
      ) : viewMode === 'globe' ? (
        <SphereCapView config={globeConfig} onUpdateConfig={handleUpdateGlobeConfig} />
      ) : viewMode === 'orbital' ? (
        <OrbitalLabView config={orbitalConfig} onUpdateConfig={handleUpdateOrbitalConfig} />
      ) : viewMode === 'sunrise' ? (
        <SunriseSpinView config={sunriseConfig} onUpdateConfig={handleUpdateSunriseConfig} />
      ) : viewMode === 'station-walk' ? (
        <StationWalkView
          stationId={walkStationId}
          onSelectStation={setWalkStationId}
          onDriveSnowcat={(lat, lon) => handleDeployVehicleAt('snowcat', lat, lon)}
          onFlyTwinOtter={(lat, lon) => handleDeployVehicleAt('twin-otter', lat, lon)}
          onLaunchAlpineTrack={handleLaunchAlpineTrack}
          returnToSkiTrack={walkReturnToSki}
          onReturnToSki={handleReturnToSki}
          onOpenSkiHub={() => setAlpineHubOpen(true)}
          weatherByStation={weatherByStation}
          tourCommand={walkTourCommand}
          onStartTour={handleStartTour}
          onContextLost={() => setContextLost(true)}
          onExit={handleOpenAtlas}
        />
      ) : viewMode === 'alpine-run' ? (
        <AlpineRunView
          track={activeAlpineTrack}
          startMode={activeAlpineStartMode}
          difficultyMode={alpineDifficulty}
          onChangeDifficulty={setAlpineDifficulty}
          routeQueue={alpineRouteQueue}
          routeIndex={alpineRouteIndex}
          onAdvanceRoute={handleAdvanceAlpineRoute}
          weatherByStation={weatherByStation}
          resumeCheckpoint={alpineResumeCheckpoint}
          onSelectTrack={handleLaunchAlpineTrack}
          onEnterStationWalk={(stId) => handleOpenStationWalk(stId, activeAlpineTrack)}
          onEnterBermuda={handleOpenBermuda}
          onAnomalyWarp={handleAnomalyWarp}
          onOpenHub={() => setAlpineHubOpen(true)}
          onExit={handleOpenAtlas}
          onContextLost={() => setContextLost(true)}
        />
      ) : viewMode === 'bermuda' ? (
        <BermudaTriangleView
          onBackToSki={handleReturnFromBermuda}
          onExitAtlas={handleOpenAtlas}
          onContextLost={() => setContextLost(true)}
          hasResumeCheckpoint={Boolean(alpineResumeCheckpoint)}
        />
      ) : viewMode === 'deception-island' ? (
        <DeceptionIslandView
          onExitAtlas={handleOpenAtlas}
          onZoomOutToAtlas={handleSeamlessDeceptionToAtlas}
          onOpenStationWalk={(stId) => handleOpenStationWalk(stId)}
          onLaunchStationSki={(stId) => {
            const direct = ALPINE_TRACKS.find((t) => t.stationId === stId);
            handleLaunchAlpineTrack(direct ?? ALPINE_TRACKS[0], 'ski');
          }}
          onOpenSki={() => setAlpineHubOpen(true)}
          onContextLost={() => setContextLost(true)}
        />
      ) : viewMode === 'mcmurdo-sound' ? (
        <HotspotExplorerView
          key="mcmurdo-sound"
          config={MCMURDO_HOTSPOT_CONFIG}
          onExitAtlas={handleOpenAtlas}
          onZoomOutToAtlas={handleSeamlessDeceptionToAtlas}
          onOpenStationWalk={(stId) => handleOpenStationWalk(stId)}
          onLaunchStationSki={(stId) => {
            const direct = ALPINE_TRACKS.find((t) => t.stationId === stId);
            handleLaunchAlpineTrack(direct ?? ALPINE_TRACKS[0], 'ski');
          }}
          onOpenSki={() => setAlpineHubOpen(true)}
          onContextLost={() => setContextLost(true)}
        />
      ) : viewMode === 'lake-vostok' ? (
        <HotspotExplorerView
          key="lake-vostok"
          config={VOSTOK_HOTSPOT_CONFIG}
          onExitAtlas={handleOpenAtlas}
          onZoomOutToAtlas={handleSeamlessDeceptionToAtlas}
          onOpenStationWalk={(stId) => handleOpenStationWalk(stId)}
          onLaunchStationSki={(stId) => {
            const direct = ALPINE_TRACKS.find((t) => t.stationId === stId);
            handleLaunchAlpineTrack(direct ?? ALPINE_TRACKS[0], 'ski');
          }}
          onOpenSki={() => setAlpineHubOpen(true)}
          onContextLost={() => setContextLost(true)}
        />
      ) : (
        <GlassGlobeView config={glassConfig} onUpdateConfig={handleUpdateGlassConfig} />
      )}

      {viewMode === 'atlas' && (
        <InfragreenAtlasOverlay
          ref={infraHudRef}
          active={config.baseMode === 'infragreen'}
          label="INFRAGREEN · PHOSPHOR RELIEF"
          showCompass
          onOpenCompare={() => setCompareOpen(true)}
        />
      )}
      <ContinentElevation3DModal open={compareOpen} onClose={() => setCompareOpen(false)} />

      {/* Crisp Projected Cartographic Place-Name & Station Labels (direct DOM transforms, 60fps zero re-render) */}
      {viewMode === 'atlas' && (
        <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
          {PLACE_LABELS.map((pl) => {
            if (pl.id === 'deception-island') {
              return (
                <button
                  key={pl.id}
                  type="button"
                  ref={(el) => {
                    placeRefs.current[pl.id] = el;
                  }}
                  onClick={handleOpenDeceptionIsland}
                  title="Enter Deception Island 3D volcanic caldera"
                  style={{ opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity' }}
                  className="absolute top-0 left-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#140f0a]/92 hover:bg-orange-400 hover:text-slate-950 border border-orange-400/75 text-orange-200 text-[10px] font-semibold tracking-wide whitespace-nowrap shadow-lg cursor-pointer transition-colors"
                >
                  <Flame className="w-3 h-3 shrink-0" />
                  <span>{pl.text}</span>
                </button>
              );
            }
            if (pl.id === 'mcmurdo-erebus') {
              return (
                <button
                  key={pl.id}
                  type="button"
                  ref={(el) => {
                    placeRefs.current[pl.id] = el;
                  }}
                  onClick={handleOpenMcMurdoSound}
                  title="Enter McMurdo Sound & Mount Erebus 3D hotspot"
                  style={{ opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity' }}
                  className="absolute top-0 left-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1a0f0a]/92 hover:bg-amber-400 hover:text-slate-950 border border-amber-400/75 text-amber-200 text-[10px] font-semibold tracking-wide whitespace-nowrap shadow-lg cursor-pointer transition-colors"
                >
                  <Mountain className="w-3 h-3 shrink-0" />
                  <span>{pl.text}</span>
                </button>
              );
            }
            if (pl.id === 'vostok-hotspot') {
              return (
                <button
                  key={pl.id}
                  type="button"
                  ref={(el) => {
                    placeRefs.current[pl.id] = el;
                  }}
                  onClick={handleOpenLakeVostok}
                  title="Enter Subglacial Lake Vostok 4 km cutaway"
                  style={{ opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity' }}
                  className="absolute top-0 left-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#071824]/92 hover:bg-cyan-400 hover:text-slate-950 border border-cyan-400/75 text-cyan-200 text-[10px] font-semibold tracking-wide whitespace-nowrap shadow-lg cursor-pointer transition-colors"
                >
                  <Layers className="w-3 h-3 shrink-0" />
                  <span>{pl.text}</span>
                </button>
              );
            }
            const styleClass =
              pl.tier === 'continent'
                ? 'text-[9.5px] font-semibold tracking-[0.18em] text-slate-200/70 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]'
                : pl.tier === 'region'
                  ? 'text-[8px] font-medium tracking-[0.12em] text-sky-100/62 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                  : pl.tier === 'sea'
                    ? 'text-[8px] italic font-medium tracking-[0.1em] text-sky-300/56 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                    : 'text-[8px] font-mono text-amber-200/74 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]';
            return (
              <div
                key={pl.id}
                ref={(el) => {
                  placeRefs.current[pl.id] = el;
                }}
                style={{ opacity: 0, willChange: 'transform, opacity' }}
                className={`absolute top-0 left-0 whitespace-nowrap transition-opacity duration-150 ${styleClass}`}
              >
                {pl.text}
              </div>
            );
          })}

          {AFRICA_LABELS.map((al) => {
            const styleClass =
              al.tier === 'africa-country'
                ? 'text-[10px] font-semibold tracking-[0.16em] text-amber-200/86 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]'
                : al.tier === 'africa-city'
                  ? 'text-[8.5px] font-mono font-medium text-amber-100 bg-[#1a1308]/88 border border-amber-400/50 px-1 py-[1px] rounded'
                  : al.tier === 'rim-cue'
                    ? 'text-[8px] font-mono text-slate-300/72 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                    : 'text-[8px] italic font-medium tracking-[0.08em] text-sky-200/70 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]';
            return (
              <div
                key={al.id}
                ref={(el) => {
                  placeRefs.current[al.id] = el;
                }}
                style={{ opacity: 0, willChange: 'transform, opacity' }}
                className={`absolute top-0 left-0 whitespace-nowrap transition-opacity duration-150 ${styleClass}`}
              >
                {al.text}
              </div>
            );
          })}

          {RESEARCH_STATIONS.map((st) => {
            const isSel = selectedFeature?.kind === 'station' && selectedFeature.id === st.id;
            const hasLiveCam = LIVE_CAM_STATION_IDS.has(st.id);
            const alpineTrack = findAlpineTrackForStation(st.id);
            const labelStyle = isSel
              ? 'bg-amber-400 text-slate-950 shadow-xl ring-2 ring-white/80 z-20'
              : hasLiveCam
                ? 'bg-[#07111e]/88 text-slate-50 border border-emerald-400/55 hover:border-amber-300 shadow-md'
                : st.type === 'Camp'
                  ? 'bg-[#1a1008]/78 text-orange-200 border border-orange-400/40 hover:border-orange-300'
                  : st.type === 'Seasonal'
                    ? 'bg-[#07111d]/72 text-sky-200/90 border border-sky-400/30 hover:border-sky-300'
                    : 'bg-[#070d19]/75 text-slate-200/90 border border-slate-600/45 hover:border-amber-400/70';
            return (
              <div
                key={st.id}
                ref={(el) => {
                  stationRefs.current[st.id] = el;
                }}
                style={{ opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity' }}
                className="absolute top-0 left-0 flex flex-col items-center whitespace-nowrap"
              >
                <button
                  type="button"
                  onClick={() => handleSelectStation(st.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const payload = controllerRef.current?.buildContextMenuForStation(
                      st.id,
                      e.clientX,
                      e.clientY
                    );
                    if (payload) setContextMenu(payload);
                  }}
                  title={
                    hasLiveCam
                      ? `${st.name} (${st.country}) — Live Cam orientation landmark`
                      : `${st.name} (${st.country})`
                  }
                  className={`inline-flex items-center gap-1 rounded font-mono font-medium cursor-pointer transition-colors ${
                    hasLiveCam
                      ? 'px-1.5 py-[1px] text-[8.5px]'
                      : 'px-1 py-[1px] text-[7.5px]'
                  } ${labelStyle}`}
                >
                  <CountryFlag country={st.country} size={hasLiveCam ? 'sm' : 'xs'} />
                  <span>{st.shortName}</span>
                  {hasLiveCam && (
                    <Video
                      className={`w-2.5 h-2.5 shrink-0 ${
                        isSel ? 'text-slate-950' : 'text-emerald-300'
                      }`}
                    />
                  )}
                </button>

                {isSel && (
                  <div className="pointer-events-auto flex items-center gap-1 mt-1 px-1.5 py-1 rounded-md bg-[#070c15]/95 border border-amber-400/65 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-150">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenStationWalk(st.id);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-bold shadow cursor-pointer transition-colors"
                      title={`Enter 1:1 Station Walk at ${st.name}`}
                    >
                      <Footprints className="w-3 h-3 shrink-0" />
                      <span>Walk</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLaunchAlpineTrack(alpineTrack || ALPINE_TRACKS[0], 'ski');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-semibold shadow cursor-pointer transition-colors"
                      title="Launch Alpine Ski Run"
                    >
                      <Mountain className="w-3 h-3 shrink-0" />
                      <span>Ski</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLaunchAlpineTrack(alpineTrack || ALPINE_TRACKS[0], 'wingsuit');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10px] font-semibold shadow cursor-pointer transition-colors"
                      title="Launch Wingsuit Proximity Flight"
                    >
                      <Compass className="w-3 h-3 shrink-0" />
                      <span>Fly</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Responsive Top Header (hidden during dedicated 1:1 alpine-run HUD) */}
      {viewMode !== 'alpine-run' && (
      <header className="fixed top-2 sm:top-3 inset-x-0 z-20 px-2 sm:px-4 pointer-events-none flex flex-col gap-1.5">
        {/* Top Navigation Row (auto-collapsed while driving/flying unless Menu is toggled) */}
        {(!vehicle.active || showNavInGame) && (
          <div className="flex flex-col lg:flex-row lg:items-center gap-1.5 lg:gap-2.5 pointer-events-auto max-w-full">
            {/* Title + Fullscreen / Widescreen button */}
            <div className="flex items-center justify-between lg:justify-start gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-sm sm:text-base lg:text-lg font-semibold tracking-tight text-slate-50 leading-tight whitespace-nowrap drop-shadow">
                  Quantarctica 3D
                </h1>
                {viewMode === 'atlas' && !isFullscreen && !isLandscapePhone && (
                  <span className="hidden xl:inline text-[10px] font-mono text-slate-400 whitespace-nowrap">
                    · {weatherSource === 'live' ? 'Live Open-Meteo' : weatherSource === 'loading' ? 'Syncing' : 'Climatology'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {vehicle.active && (
                  <button
                    type="button"
                    onClick={() => setShowNavInGame(false)}
                    className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-600/75 text-[10.5px] font-medium text-slate-200 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    Hide
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStartTour}
                  title="Take a guided interactive tour of reliefs, InfraGreen, games, Station Walk & Live Cams"
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[10.5px] font-bold border shadow transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                    tourActive
                      ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                      : 'bg-cyan-500/22 hover:bg-cyan-400 hover:text-slate-950 text-cyan-200 border-cyan-400/65'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>Tour</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  title={isFullscreen ? 'Exit fullscreen widescreen mode' : 'Enter fullscreen widescreen mode'}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-semibold border shadow transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                    isFullscreen
                      ? 'bg-sky-400 text-slate-950 border-sky-200'
                      : 'bg-[#09101e]/94 hover:bg-slate-800 text-sky-200 border-sky-400/50'
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  <span>{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
                </button>
              </div>
            </div>

            {/* All 6 Mode Tabs: 3x2 compact grid on vertical mobile so EVERY tab is visible, single row on sm+ */}
            <nav
              aria-label="Application views"
              className="grid grid-cols-3 sm:flex sm:flex-nowrap sm:items-center gap-0.5 p-0.5 rounded-md bg-[#09101e]/94 border border-slate-700/75 shadow-lg w-full sm:w-fit max-w-full sm:overflow-x-auto no-scrollbar"
            >
              <button
                type="button"
                onClick={handleOpenAtlas}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'atlas'
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Map className="w-3 h-3 shrink-0" />
                <span className="2xl:hidden">Atlas</span>
                <span className="hidden 2xl:inline">Polar Atlas</span>
              </button>
              <button
                type="button"
                onClick={handleOpenGlobe}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'globe'
                    ? 'bg-emerald-400 text-slate-950 font-semibold'
                    : 'text-emerald-200 hover:text-white'
                }`}
              >
                <Globe2 className="w-3 h-3 shrink-0" />
                <span className="2xl:hidden">Sphere</span>
                <span className="hidden 2xl:inline">3D Sphere & NPC</span>
              </button>
              <button
                type="button"
                onClick={handleOpenOrbitalLab}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'orbital'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-amber-200 hover:text-white'
                }`}
              >
                <Orbit className="w-3 h-3 shrink-0" />
                <span className="2xl:hidden">Orbit</span>
                <span className="hidden 2xl:inline">Spacetime & Orbit</span>
              </button>
              <button
                type="button"
                onClick={handleOpenSunrise}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'sunrise'
                    ? 'bg-rose-400 text-slate-950 font-semibold'
                    : 'text-rose-200 hover:text-white'
                }`}
              >
                <Sunrise className="w-3 h-3 shrink-0" />
                <span className="2xl:hidden">Sunrise</span>
                <span className="hidden 2xl:inline">Sunrise & Spin</span>
              </button>
              <button
                type="button"
                onClick={handleOpenGlassGlobe}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'glass-globe'
                    ? 'bg-cyan-400 text-slate-950 font-semibold'
                    : 'text-cyan-200 hover:text-white'
                }`}
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span className="2xl:hidden">Glass</span>
                <span className="hidden 2xl:inline">Glass Globe</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenStationWalk()}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'station-walk'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-amber-200 hover:text-white'
                }`}
              >
                <Footprints className="w-3 h-3 shrink-0" />
                <span className="2xl:hidden">Walk</span>
                <span className="hidden 2xl:inline">Station Walk</span>
              </button>
              <button
                type="button"
                onClick={handleOpenDeceptionIsland}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'deception-island'
                    ? 'bg-orange-400 text-slate-950 font-semibold'
                    : 'text-orange-200 hover:text-white'
                }`}
              >
                <Flame className="w-3 h-3 shrink-0" />
                <span>Deception</span>
              </button>
              <button
                type="button"
                onClick={handleOpenMcMurdoSound}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'mcmurdo-sound'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-amber-200 hover:text-white'
                }`}
              >
                <Mountain className="w-3 h-3 shrink-0" />
                <span>Erebus</span>
              </button>
              <button
                type="button"
                onClick={handleOpenLakeVostok}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'lake-vostok'
                    ? 'bg-cyan-400 text-slate-950 font-semibold'
                    : 'text-cyan-200 hover:text-white'
                }`}
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>Vostok</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenBermuda()}
                className={`flex items-center justify-center gap-1 px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10.5px] sm:text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'bermuda'
                    ? 'bg-teal-400 text-slate-950 font-semibold'
                    : 'text-teal-200 hover:text-white'
                }`}
              >
                <Compass className="w-3 h-3 shrink-0" />
                <span>Bermuda</span>
              </button>
            </nav>
          </div>
        )}

        {viewMode === 'atlas' && !vehicle.active && !isFullscreen && !isLandscapePhone && (
          <p className="hidden sm:block text-[10.5px] font-mono text-slate-400 -mt-0.5">
            South Polar Stereographic · 54°S–90°S + Southern Africa ·{' '}
            {weatherSource === 'live'
              ? 'Live Open-Meteo'
              : weatherSource === 'loading'
                ? 'Syncing weather'
                : 'Seasonal climatology'}
          </p>
        )}

        {viewMode === 'atlas' && !vehicle.active ? (
          /* Quick Launch Bar: horizontal compact row on mobile, vertical sidebar on desktop */
          <div className="flex flex-row flex-wrap lg:flex-col items-center lg:items-stretch gap-1 lg:gap-1.5 lg:w-[162px] pointer-events-auto">
            <button
              type="button"
              onClick={() => setLiveCamsOpen(true)}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded bg-emerald-600/88 hover:bg-emerald-500 text-white border border-emerald-400/60 text-[10.5px] sm:text-[11px] font-medium shadow-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Cams (16)</span>
              <span className="hidden sm:inline">Live Cams (16)</span>
            </button>
            <button
              type="button"
              onClick={() => handleStartVehicleWithKind('snowcat')}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded bg-red-600/90 hover:bg-red-500 text-white border border-red-400/70 text-[10.5px] sm:text-[11px] font-semibold shadow-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Snowcat</span>
              <span className="hidden sm:inline">Drive Snowcat</span>
            </button>
            <button
              type="button"
              onClick={() => handleStartVehicleWithKind('twin-otter')}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded bg-[#0c1a2e]/92 hover:bg-slate-800 text-sky-200 border border-sky-400/50 text-[10.5px] sm:text-[11px] font-semibold shadow-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plane className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Twin Otter</span>
              <span className="hidden sm:inline">Fly Twin Otter</span>
            </button>
            <button
              type="button"
              onClick={() => setStoryOpen((v) => !v)}
              className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded border text-[10.5px] sm:text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                storyOpen
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-[#09101e]/92 hover:bg-slate-800 text-amber-200 border-amber-400/40'
              }`}
            >
              <Flag className="w-3.5 h-3.5 shrink-0" />
              1911 Race
            </button>
            <button
              type="button"
              onClick={() => setAlpineHubOpen(true)}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded bg-sky-600/90 hover:bg-sky-500 text-white border border-sky-400/70 text-[10.5px] sm:text-[11px] font-semibold shadow-lg transition-colors cursor-pointer whitespace-nowrap"
              title="Launch Alpine Ski & Wingsuit Tracks from Mountain Summits"
            >
              <Mountain className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Ski & Fly</span>
              <span className="hidden sm:inline">Alpine Ski & Fly</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdateConfig({
                  baseMode:
                    config.baseMode === 'infragreen'
                      ? prevBaseModeRef.current
                      : 'infragreen',
                })
              }
              className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded border text-[10.5px] sm:text-[11px] font-semibold shadow-lg transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                config.baseMode === 'infragreen'
                  ? 'bg-emerald-400 text-[#021a0e] border-emerald-200 shadow-emerald-500/35'
                  : 'bg-[#031d11]/92 hover:bg-emerald-900/75 text-emerald-300 border-emerald-500/50'
              }`}
              title="Toggle InfraGreen phosphor relief map"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>InfraGreen</span>
            </button>
          </div>
        ) : viewMode === 'atlas' ? (
          /* ACTIVE VEHICLE HUD: Two ultra-compact horizontal rows stacked one below the other */
          <div className="pointer-events-auto flex flex-col gap-1 w-fit max-w-full bg-[#09101e]/88 backdrop-blur-sm border border-slate-700/80 rounded-lg p-1.5 shadow-2xl">
            {/* Horizontal Row 1: Menu toggle · Active Vehicle switch · Live Telemetry · Fullscreen · Red Exit */}
            <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowNavInGame((v) => !v)}
                  title="Show or hide top app navigation"
                  aria-label="Toggle navigation menu"
                  className={`flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                    showNavInGame
                      ? 'bg-slate-200 text-slate-950 border-white'
                      : 'bg-slate-800/90 text-slate-200 border-slate-600/70 hover:text-white'
                  }`}
                >
                  <Menu className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Menu</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchVehicle('snowcat')}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    vehicle.kind === 'snowcat'
                      ? 'bg-red-500 text-white shadow'
                      : 'bg-slate-800/85 text-slate-300 hover:text-white'
                  }`}
                >
                  <Truck className="w-3 h-3 shrink-0" />
                  Snowcat
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchVehicle('twin-otter')}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    vehicle.kind === 'twin-otter'
                      ? 'bg-red-500 text-white shadow'
                      : 'bg-slate-800/85 text-slate-300 hover:text-white'
                  }`}
                >
                  <Plane className="w-3 h-3 shrink-0" />
                  Twin Otter
                </button>
              </div>

              <div className="hidden md:flex items-center gap-2 font-mono tabular-nums text-[10px] text-slate-200 px-2 border-x border-slate-700/80 shrink-0">
                <span className="flex items-center gap-0.5 text-amber-300">
                  <Compass className="w-3 h-3" />
                  {String(vehicle.headingDeg).padStart(3, '0')}°
                </span>
                <span className="text-sky-300">{vehicle.speedDisplay}</span>
                <span className="text-slate-300">{vehicle.altitudeM.toLocaleString()} m</span>
                <span className="text-slate-400">{vehicle.zone}</span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  className={`p-1 rounded border transition-colors cursor-pointer ${
                    isFullscreen
                      ? 'bg-sky-400 text-slate-950 border-sky-200'
                      : 'bg-slate-800/90 text-sky-300 border-slate-600/70 hover:text-white'
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleExitVehicle}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-bold text-[10.5px] shadow-md border border-red-300 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                  title="Exit vehicle simulation and return to Polar Atlas"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Exit</span>
                </button>
              </div>
            </div>

            {/* Horizontal Row 2 directly below Row 1: Camera Views + Wireframe/Labels + Penguins */}
            <div className="flex items-center gap-1 pt-1 border-t border-slate-800/90 overflow-x-auto no-scrollbar">
              {VEHICLE_CAM_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSetVehicleCam(m.id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition-colors border whitespace-nowrap shrink-0 ${
                    vehicle.cameraMode === m.id
                      ? 'bg-sky-400 text-slate-950 border-sky-300 font-bold'
                      : 'bg-slate-900/90 text-slate-300 border-slate-700/70 hover:text-white hover:border-slate-500'
                  }`}
                  title={m.hint}
                >
                  {m.label}
                </button>
              ))}
              <span className="h-3.5 w-px bg-slate-700/80 mx-0.5 shrink-0" />
              <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/70 border border-slate-700/70 text-[9.5px] font-mono text-slate-200 cursor-pointer select-none whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={config.layers.wireframe}
                  onChange={() => handleToggleLayer('wireframe')}
                  className="accent-sky-400 w-3 h-3 rounded cursor-pointer"
                />
                Wire
              </label>
              <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/70 border border-slate-700/70 text-[9.5px] font-mono text-slate-200 cursor-pointer select-none whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={config.layers.stationLabels}
                  onChange={() => handleToggleLayer('stationLabels')}
                  className="accent-amber-400 w-3 h-3 rounded cursor-pointer"
                />
                Labels
              </label>
              <button
                type="button"
                onClick={handleSpawnPenguins}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/18 hover:bg-amber-500/30 border border-amber-400/45 text-[9.5px] font-mono text-amber-200 cursor-pointer whitespace-nowrap shrink-0"
                title="Summon 14 dancing penguins ahead of the vehicle"
              >
                <Users className="w-3 h-3" />
                Penguins
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateConfig({
                    baseMode:
                      config.baseMode === 'infragreen'
                        ? prevBaseModeRef.current
                        : 'infragreen',
                  })
                }
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-mono font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  config.baseMode === 'infragreen'
                    ? 'bg-emerald-400 border-emerald-200 text-[#021a0e]'
                    : 'bg-emerald-950/75 border-emerald-500/45 text-emerald-300 hover:bg-emerald-900/75'
                }`}
                title="Toggle InfraGreen phosphor relief map"
              >
                <Eye className="w-3 h-3" />
                InfraGreen
              </button>
            </div>
          </div>
        ) : null}

        {viewMode === 'atlas' && config.liveCamera !== 'manual' && config.liveCamera !== 'vehicle-chase' && (
          <div className="inline-flex items-center gap-2 pointer-events-auto w-fit bg-[#09101e]/94 border border-amber-400/50 rounded-lg px-2.5 py-1 text-[10.5px] font-mono text-amber-200 shadow-xl">
            <span>
              {LIVE_CAM_TITLES[config.liveCamera]}
              {config.liveCamera === 'station-cam' && activeStation
                ? ` · ${activeStation.shortName}`
                : ''}
            </span>
            <button
              type="button"
              onClick={() => handleLiveCamera('manual')}
              className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 hover:bg-red-500 text-white font-bold text-[10px] shadow border border-red-400 transition-all active:scale-95 cursor-pointer normal-case"
              title="Exit live camera and return to manual navigation"
            >
              <LogOut className="w-3 h-3" />
              <span>Exit Cam</span>
            </button>
          </div>
        )}
      </header>
      )}

      {viewMode === 'atlas' && vehicle.active && vehicle.cameraMode === 'fpv' && (
        <FpvCockpitOverlay
          vehicle={vehicle}
          onEnterStationWalk={(stId) => handleOpenStationWalk(stId)}
        />
      )}

      {/* Proximity "Enter Station Area & Inspect (1:1 Walk)" button (Chase / FPV / Orbit / Overview) */}
      {viewMode === 'atlas' && vehicle.active && vehicle.nearestStationDistKm <= 280 && (() => {
        const nearSt = RESEARCH_STATIONS.find((s) => s.id === vehicle.nearestStationId);
        return (
          <div
            className={`fixed left-1/2 -translate-x-1/2 z-25 pointer-events-auto transition-all ${
              vehicle.cameraMode === 'fpv'
                ? 'bottom-[18px]'
                : dockCollapsed
                  ? 'bottom-[52px]'
                  : 'bottom-[188px] sm:bottom-[168px]'
            }`}
          >
            <button
              type="button"
              onClick={() => handleOpenStationWalk(vehicle.nearestStationId)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-[11.5px] sm:text-xs shadow-2xl shadow-amber-500/35 border border-amber-100 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              title={`Enter ${vehicle.nearestStationName} 1:1 station grounds and inspect`}
            >
              {nearSt && <CountryFlag country={nearSt.country} size="sm" className="ring-slate-900/40" />}
              <Footprints className="w-3.5 h-3.5 shrink-0" />
              <span>Enter {vehicle.nearestStationName}</span>
              <span className="font-mono text-[10px] opacity-75">
                {vehicle.nearestStationDistKm} km
              </span>
            </button>
          </div>
        );
      })()}

      {viewMode === 'atlas' && vehicle.active && (
        <SteeringCircle
          kind={vehicle.kind}
          onAnalog={handleVehicleAnalog}
          onBoost={handleVehicleBoost}
          onAltitude={handleVehicleAltitude}
        />
      )}

      {viewMode === 'atlas' && liveCamsOpen && (
        <LiveCamGallery
          weatherByStation={weatherByStation}
          onClose={() => setLiveCamsOpen(false)}
          onSelectStation={handleSelectStation}
        />
      )}

      {viewMode === 'atlas' && wildlifeCitation && (() => {
        const law = ANTARCTIC_WILDLIFE_LAWS[wildlifeCitation.lawIndex % ANTARCTIC_WILDLIFE_LAWS.length];
        return (
          <div className="fixed top-[82px] right-3 z-40 w-[290px] sm:w-[320px] max-w-[90vw] rounded-lg border border-red-500/80 bg-[#1a080c]/95 p-3 shadow-2xl pointer-events-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-red-300">
                <Scale className="w-3.5 h-3.5 text-amber-400" />
                Antarctic Treaty Violation #{wildlifeCitation.count}
              </div>
              <button
                type="button"
                onClick={() => setWildlifeCitation(null)}
                aria-label="Dismiss wildlife citation"
                className="text-slate-400 hover:text-white p-0.5 rounded hover:bg-red-950 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-sm font-semibold text-white mt-1">
              Struck {wildlifeCitation.targetName} — Harmful Interference!
            </div>
            <div className="mt-1.5 rounded bg-red-950/75 border border-red-500/40 px-2 py-1.5 text-[10px] font-mono text-amber-200 flex items-center justify-between">
              <span>Est. Civil/Criminal Fine: ${wildlifeCitation.estimatedFineUsd.toLocaleString()}+</span>
              <span className="text-red-300">Up to 1 Yr Jail</span>
            </div>
            <div className="mt-2 space-y-1 text-[10.5px] leading-snug text-slate-200">
              <div className="font-semibold text-amber-300">
                {law.statute} · <span className="font-mono text-[9.5px]">{law.article}</span>
              </div>
              <p>{law.summary}</p>
              <div className="text-[9.5px] font-mono text-emerald-300">
                Rule: {law.minDistance}
              </div>
              <div className="text-[9.5px] text-red-200/90">
                Penalty: {law.penalty}
              </div>
            </div>
          </div>
        );
      })()}

      {viewMode === 'atlas' && storyOpen && (
        <div className="fixed top-[88px] left-[192px] z-30 w-[356px] max-h-[72vh] overflow-y-auto bg-[#09101e]/96 border border-amber-400/45 rounded-lg p-3.5 shadow-2xl pointer-events-auto">
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
            <div>
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <Flag className="w-3 h-3" />
                Polar History
              </div>
              <h2 className="text-sm font-semibold text-slate-50 mt-0.5">
                {SCOTT_AMUNDSEN_STORY.title}
              </h2>
              <p className="text-[10.5px] text-slate-400">{SCOTT_AMUNDSEN_STORY.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setStoryOpen(false)}
              aria-label="Close expedition story"
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[10.5px] font-bold shadow border border-red-400 transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Close</span>
            </button>
          </div>
          <div className="mt-2.5 space-y-2.5">
            {SCOTT_AMUNDSEN_STORY.teams.map((t) => (
              <div
                key={t.name}
                className="rounded border border-slate-700/75 bg-slate-900/65 p-2.5 text-[10.5px]"
                style={{ borderLeftColor: t.accent, borderLeftWidth: 3 }}
              >
                <div className="font-semibold text-slate-100">{t.name}</div>
                <div className="font-mono text-[9.5px] mt-0.5" style={{ color: t.accent }}>
                  {t.date}
                </div>
                <div className="text-slate-300 mt-1 space-y-0.5 leading-snug">
                  <div>
                    <span className="text-slate-400">Base:</span> {t.base}
                  </div>
                  <div>
                    <span className="text-slate-400">Route:</span> {t.route}
                  </div>
                  <div>
                    <span className="text-slate-400">Gear:</span> {t.transport}
                  </div>
                  <div>
                    <span className="text-slate-400">Outcome:</span> {t.outcome}
                  </div>
                  <div className="pt-0.5 text-slate-200 italic">{t.keyTip}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {viewMode === 'atlas' && (
        <>
          <InspectorCard
            baseMode={config.baseMode}
            selectedFeature={selectedFeature}
            probe={probe}
            weatherByStation={weatherByStation}
            hideLegend={(vehicle.active && vehicle.cameraMode === 'fpv') || isLandscapePhone}
            onClearSelection={handleClearSelection}
            onFocusCoords={handleFocusCoords}
            onCloseupCoords={handleCloseupCoords}
            onEnterStationCam={handleEnterStationCam}
            onEnterStationWalk={handleOpenStationWalk}
            onEnterDeceptionIsland={handleOpenDeceptionIsland}
            onDeploySnowcat={(lat, lon) => handleDeployVehicleAt('snowcat', lat, lon)}
            onLaunchStationSki={(stId) => {
              const direct = ALPINE_TRACKS.find((t) => t.stationId === stId);
              handleLaunchAlpineTrack(direct ?? ALPINE_TRACKS[0], 'ski');
            }}
          />

          {!(vehicle.active && vehicle.cameraMode === 'fpv') && (
            <ControlDock
              config={config}
              activeTab={activeTab}
              collapsed={dockCollapsed}
              isFullscreen={isFullscreen}
              readySurfaceModes={readySurfaceModes}
              surfaceShowcaseActive={surfaceShowcaseActive}
              onTabChange={setActiveTab}
              onToggleCollapse={() => setDockCollapsed((p) => !p)}
              onToggleFullscreen={handleToggleFullscreen}
              onUpdateConfig={handleUpdateConfig}
              onToggleLayer={handleToggleLayer}
              onCameraPreset={handleCameraPreset}
              onLiveCamera={handleLiveCamera}
              onSelectStation={handleSelectStation}
              onStartVehicle={handleStartVehicle}
              onOpenOrbitalLab={handleOpenOrbitalLab}
              onResetLive={handleResetLive}
            />
          )}

          <PolarContextMenu
            payload={contextMenu}
            config={config}
            vehicleActive={vehicle.active}
            onClose={() => setContextMenu(null)}
            onFlyTo={handleFocusCoords}
            onCloseupTo={handleCloseupCoords}
            onCenterCamera={handleCenterCameraAt}
            onSpawnVehicleAt={handleDeployVehicleAt}
            onSummonPenguinsAt={handleSummonPenguinsAt}
            onSliceThroughPoint={handleSliceThroughPoint}
            onSelectFeature={handleSelectFeatureQuick}
            onEnterStationCam={handleEnterStationCam}
            onEnterStationWalk={(stId) => handleOpenStationWalk(stId)}
            onLaunchAlpineTrack={handleLaunchAlpineTrack}
            onUpdateConfig={handleUpdateConfig}
            onToggleLayer={handleToggleLayer}
            onCameraPreset={handleCameraPreset}
            onOpenCompare={() => setCompareOpen(true)}
          />
        </>
      )}

      <AlpineHubModal
        open={alpineHubOpen}
        onClose={() => setAlpineHubOpen(false)}
        difficultyMode={alpineDifficulty}
        onChangeDifficulty={setAlpineDifficulty}
        onLaunchTrack={handleLaunchAlpineTrack}
        onLaunchRoute={handleLaunchAlpineRoute}
      />

      <TourOverlay
        active={tourActive}
        stepIndex={tourStepIndex}
        autoPlaying={tourAutoPlaying}
        onPrev={handleTourPrev}
        onNext={handleTourNext}
        onJump={handleTourJump}
        onToggleAuto={() => setTourAutoPlaying((v) => !v)}
        onRestart={() => {
          setTourAutoPlaying(false);
          handleTourJump(0);
        }}
        onClose={handleTourClose}
        onQuickAction={handleTourQuickAction}
      />

      <TransitionCurtain
        active={transition.active}
        title={transition.title}
        subtitle={transition.subtitle}
        coordinates={transition.coordinates}
        elevationMeters={transition.elevationMeters}
        badge={transition.badge}
        icon={transition.icon}
        onMidpoint={handleTransitionMidpoint}
        onFinished={handleTransitionFinished}
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070c15]/95 text-center p-6">
          <div className="max-w-sm border border-slate-700 rounded-lg bg-[#0d1626] p-6">
            <h2 className="text-base font-semibold text-slate-100">WebGL context interrupted</h2>
            <p className="text-xs text-slate-400 mt-2">
              The graphics driver paused the 3D viewport. Reload to restore the polar atlas.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-1.5 rounded bg-sky-500 text-slate-950 text-xs font-medium cursor-pointer"
            >
              Reload Atlas
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
