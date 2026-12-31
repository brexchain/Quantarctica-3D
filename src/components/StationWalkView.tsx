import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  Eye,
  Footprints,
  Glasses,
  Globe2,
  Grid,
  LogOut,
  MapPin,
  MoreVertical,
  Mountain,
  Plane,
  Radio,
  RotateCcw,
  Route,
  Search,
  Sparkles,
  Sun,
  Triangle,
  Truck,
  Video,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ALPINE_TRACKS, type AlpineTrackSpec } from '../data/alpineTracks';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import {
  cardinalFromDeg,
  findAlpineTrackForStation,
  findNearestAlpineTrack,
  formatDistanceKm,
  formatElevDiffM,
  getNearbyStations,
} from '../data/nearbyStations';
import {
  getExactPlaceSiteUrl,
  LIVE_CAM_STATION_IDS,
  STATION_WEBCAMS,
} from '../data/polarStories';
import { getWalkStationBlueprint } from '../data/stationWalkData';
import { formatLatLon } from '../data/polarMath';
import {
  DEFAULT_RELIEF_EXAGGERATION,
  MAX_RELIEF_EXAGGERATION,
  StationWalkSceneController,
  type AtmospherePreset,
  type WalkContextMenuPayload,
} from '../scene/stationWalkScene';
import type {
  AlpineStartMode,
  StationWeather,
  WalkEyePreset,
  WalkNearbyStation,
  WalkStationId,
  WalkStopSpec,
  WalkTelemetry,
} from '../types';
import { InfragreenHudOverlay, type InfragreenHudHandle } from './InfragreenHudOverlay';
import {
  NearbyStationsHudOverlay,
  type NearbyStationsHudHandle,
} from './NearbyStationsHudOverlay';
import {
  ContinentStationsHudOverlay,
  type ContinentStationsHudHandle,
} from './ContinentStationsHudOverlay';
import { StationWalkContextMenu } from './StationWalkContextMenu';
import { ContinentElevation3DModal } from './ContinentElevation3DModal';
import { LiveCamPreview } from './LiveCamPreview';
import { CountryFlag } from './CountryFlag';
import { isCompactViewport } from '../utils/fullscreen';
import { PolarAudioEngine } from '../utils/polarAudio';
import type { WalkTourCommand } from '../data/tourSteps';

const ATMOSPHERE_PRESETS: Array<{ id: AtmospherePreset; label: string; shortLabel: string }> = [
  { id: 'live', label: 'Live Weather', shortLabel: 'Live' },
  { id: 'clear-day', label: 'Clear Day', shortLabel: 'Clear' },
  { id: 'alpenglow', label: 'Alpenglow', shortLabel: 'Glow' },
  { id: 'blizzard', label: 'Blizzard', shortLabel: 'Storm' },
  { id: 'polar-night', label: 'Polar Night + Aurora', shortLabel: 'Aurora' },
];

interface StationWalkViewProps {
  stationId: WalkStationId;
  onSelectStation: (stationId: WalkStationId) => void;
  onDriveSnowcat?: (lat: number, lon: number) => void;
  onFlyTwinOtter?: (lat: number, lon: number) => void;
  onLaunchAlpineTrack?: (track: AlpineTrackSpec, mode: AlpineStartMode) => void;
  returnToSkiTrack?: AlpineTrackSpec | null;
  onReturnToSki?: () => void;
  onOpenSkiHub?: () => void;
  weatherByStation?: Record<string, StationWeather>;
  tourCommand?: WalkTourCommand | null;
  onStartTour?: () => void;
  onContextLost?: () => void;
  onExit?: () => void;
}

const QUICK_STATION_IDS: WalkStationId[] = [
  'troll',
  'neumayer',
  'syowa',
  'south-pole',
  'mcmurdo',
];

const EYE_PRESETS: Array<{ id: WalkEyePreset; label: string; title: string }> = [
  { id: 'chase-behind', label: 'Behind', title: '3rd-person view behind explorer (default)' },
  { id: 'walk-2m', label: '1st', title: '2 m first-person walk' },
  { id: 'catwalk-6m', label: '6m', title: '6 m behind-explorer deck view' },
  { id: 'aerial-45m', label: '45m', title: '45 m behind-explorer aerial view + Infragreen' },
  { id: 'overhead', label: 'Above', title: 'Overhead view with explorer in front' },
];

type StationFilter = 'all' | 'Year-round' | 'Seasonal' | 'Camp';

function formatDistanceM(distM: number): string {
  if (distM >= 1000) return `${(distM / 1000).toFixed(1)} km`;
  return `${Math.round(distM)} m`;
}

export function StationWalkView({
  stationId,
  onSelectStation,
  onDriveSnowcat,
  onFlyTwinOtter,
  onLaunchAlpineTrack,
  returnToSkiTrack,
  onReturnToSki,
  onOpenSkiHub,
  weatherByStation,
  tourCommand,
  onStartTour,
  onContextLost,
  onExit,
}: StationWalkViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<StationWalkSceneController | null>(null);
  const hudRef = useRef<InfragreenHudHandle | null>(null);
  const nearbyHudRef = useRef<NearbyStationsHudHandle | null>(null);
  const continentHudRef = useRef<ContinentStationsHudHandle | null>(null);
  const initialStationRef = useRef<WalkStationId>(stationId);
  const stationIdRef = useRef<WalkStationId>(stationId);
  stationIdRef.current = stationId;
  const onSelectStationRef = useRef(onSelectStation);
  onSelectStationRef.current = onSelectStation;

  const [eyePreset, setEyePreset] = useState<WalkEyePreset>('chase-behind');
  const [showGrid, setShowGrid] = useState(true);
  const [dockOpen, setDockOpen] = useState(() => !isCompactViewport());
  const [liveCamOpen, setLiveCamOpen] = useState(() => !isCompactViewport());
  const [telemetryOpen, setTelemetryOpen] = useState(() => !isCompactViewport());
  const [stationMenuOpen, setStationMenuOpen] = useState(false);
  const [stationQuery, setStationQuery] = useState('');
  const [stationFilter, setStationFilter] = useState<StationFilter>('all');
  const [activeStopId, setActiveStopId] = useState<string>('front');
  const [compareOpen, setCompareOpen] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [atmospherePreset, setAtmospherePreset] = useState<AtmospherePreset>('live');
  const [contextMenu, setContextMenu] = useState<WalkContextMenuPayload | null>(null);
  const [toastNearby, setToastNearby] = useState<WalkNearbyStation | null>(null);
  const [toastHovered, setToastHovered] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [arrivalBannerDismissed, setArrivalBannerDismissed] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const audioRef = useRef<PolarAudioEngine | null>(null);

  const bp = getWalkStationBlueprint(stationId);
  const stationInfo = RESEARCH_STATIONS.find((s) => s.id === stationId);
  const stationCam = STATION_WEBCAMS[stationId];
  const stationWeather = weatherByStation?.[stationId];
  const stationTrack = useMemo(() => findAlpineTrackForStation(stationId), [stationId]);

  const nearbyStations = useMemo(
    () => getNearbyStations(bp.lat, bp.lon, bp.id, 8, bp.baseElevationM),
    [bp.lat, bp.lon, bp.id, bp.baseElevationM]
  );

  const [telemetry, setTelemetry] = useState<WalkTelemetry>({
    stationId,
    eyePreset: 'chase-behind',
    xM: bp.startPos.xM,
    zM: bp.startPos.zM,
    groundElevM: bp.baseElevationM,
    eyeHeightM: 2.0,
    compassDeg: bp.startPos.yawDeg,
    pitchDeg: 4,
    autoWalkActive: false,
    underDeck: false,
    infragreenActive: false,
    triangleMeshActive: false,
    nearbyBeaconsActive: true,
    valleyRoutesActive: true,
    skiFlyPathsActive: true,
    continentViewActive: false,
    reliefExaggeration: DEFAULT_RELIEF_EXAGGERATION,
    zoomPullbackM: 0,
    selectedLandmark: null,
  });

  // Auto-dismiss compact nearby-station toast after 7s unless hovered
  useEffect(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!toastNearby || toastHovered) return;
    toastTimerRef.current = window.setTimeout(() => {
      setToastNearby(null);
    }, 7000);
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [toastNearby, toastHovered]);

  // Also auto-dismiss clicked 3D nearby-station landmark popup after 7s (unless it's a connected Ski-Fly path)
  useEffect(() => {
    const sel = telemetry.selectedLandmark;
    if (!sel?.nearbyStationId || sel.alpineTrackId) return;
    const matched = nearbyStations.find((s) => s.id === sel.nearbyStationId);
    if (matched) {
      setToastNearby(matched);
      controllerRef.current?.clearSelectedLandmark();
    }
  }, [telemetry.selectedLandmark, nearbyStations]);

  // Lazily unlock procedural polar wind & footsteps audio on first user gesture
  useEffect(() => {
    const engine = new PolarAudioEngine();
    audioRef.current = engine;
    const unlock = () => {
      engine.ensureStarted();
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const ctrl = new StationWalkSceneController(container, initialStationRef.current, {
      onTelemetry: (tel) => setTelemetry(tel),
      onHudFrame: (snap) => {
        hudRef.current?.update(snap);
        nearbyHudRef.current?.update(snap);
        continentHudRef.current?.update(snap);
      },
      onContextMenu: (payload) => setContextMenu(payload),
      onSelectContinentStation: (stId) => {
        if (stId === stationIdRef.current) {
          controllerRef.current?.setEyePreset('chase-behind');
          setEyePreset('chase-behind');
        } else {
          onSelectStationRef.current(stId);
        }
      },
      onFootstep: (intensity) => {
        audioRef.current?.playFootstepSnow(intensity);
      },
      onAudioEnv: (env) => {
        audioRef.current?.updateEnvironment(env);
      },
      onContextLost,
    });
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, [onContextLost]);

  useEffect(() => {
    controllerRef.current?.setStation(stationId);
    setEyePreset('chase-behind');
    setActiveStopId('front');
    setToastNearby(null);
    setContextMenu(null);
    setArrivalBannerDismissed(false);
  }, [stationId]);

  useEffect(() => {
    controllerRef.current?.setLiveWeather(stationWeather);
  }, [stationWeather, stationId]);

  useEffect(() => {
    controllerRef.current?.setAtmospherePreset(atmospherePreset);
  }, [atmospherePreset, stationId]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      if (ev.key.toLowerCase() === 'h') {
        setPhotoMode((p) => !p);
      } else if (ev.key === 'Escape' && photoMode) {
        setPhotoMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photoMode]);

  useEffect(() => {
    if (!tourCommand) return;
    const ctrl = controllerRef.current;
    if (tourCommand.dockOpen !== undefined) setDockOpen(tourCommand.dockOpen);
    if (tourCommand.telemetryOpen !== undefined) setTelemetryOpen(tourCommand.telemetryOpen);
    if (tourCommand.liveCamOpen !== undefined) setLiveCamOpen(tourCommand.liveCamOpen);
    if (tourCommand.stationMenuOpen !== undefined) setStationMenuOpen(tourCommand.stationMenuOpen);
    if (!ctrl) return;
    if (tourCommand.reliefExaggeration !== undefined) {
      ctrl.setReliefExaggeration(tourCommand.reliefExaggeration);
    }
    if (tourCommand.triangleMeshActive !== undefined) {
      ctrl.setShowTriangleMesh(tourCommand.triangleMeshActive);
    }
    if (tourCommand.nearbyBeaconsActive !== undefined) {
      ctrl.setShowNearbyBeacons(tourCommand.nearbyBeaconsActive);
    }
    if (tourCommand.valleyRoutesActive !== undefined) {
      ctrl.setShowValleyRoutes(tourCommand.valleyRoutesActive);
    }
    if (tourCommand.skiFlyPathsActive !== undefined) {
      ctrl.setShowSkiFlyPaths(tourCommand.skiFlyPathsActive);
    }
    if (tourCommand.eyePreset !== undefined) {
      setEyePreset(tourCommand.eyePreset);
      ctrl.setEyePreset(tourCommand.eyePreset);
    }
    if (tourCommand.infragreenActive !== undefined) {
      ctrl.setInfragreenMode(tourCommand.infragreenActive);
    }
    if (tourCommand.zoomAction === 'in') {
      ctrl.zoomStep(-1);
    } else if (tourCommand.zoomAction === 'out') {
      ctrl.zoomStep(1);
    } else if (tourCommand.zoomAction === 'site') {
      setEyePreset('overhead');
      ctrl.setWholeSiteOverview();
    } else if (tourCommand.zoomAction === 'antarctica') {
      setEyePreset('overhead');
      ctrl.setAntarcticaOverview();
    }
  }, [tourCommand]);

  const filteredStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    return RESEARCH_STATIONS.filter((st) => {
      if (stationFilter !== 'all' && st.type !== stationFilter) return false;
      if (!q) return true;
      return (
        st.name.toLowerCase().includes(q) ||
        st.shortName.toLowerCase().includes(q) ||
        st.country.toLowerCase().includes(q)
      );
    });
  }, [stationQuery, stationFilter]);

  const handleEyePreset = (preset: WalkEyePreset) => {
    setEyePreset(preset);
    controllerRef.current?.setEyePreset(preset);
  };

  const handleToggleInfragreen = () => {
    controllerRef.current?.setInfragreenMode(!telemetry.infragreenActive);
  };

  const handleToggleGrid = () => {
    setShowGrid((prev) => {
      const next = !prev;
      controllerRef.current?.setShowMetricGrid(next);
      return next;
    });
  };

  const handleToggleTriangleMesh = () => {
    controllerRef.current?.setShowTriangleMesh(!telemetry.triangleMeshActive);
  };

  const handleToggleNearbyBeacons = () => {
    controllerRef.current?.setShowNearbyBeacons(!telemetry.nearbyBeaconsActive);
  };

  const handleToggleValleyRoutes = () => {
    controllerRef.current?.setShowValleyRoutes(!telemetry.valleyRoutesActive);
  };

  const handleToggleSkiFlyPaths = () => {
    controllerRef.current?.setShowSkiFlyPaths(!telemetry.skiFlyPathsActive);
  };

  const handleSetReliefExaggeration = (mult: number) => {
    controllerRef.current?.setReliefExaggeration(mult);
  };

  const handleWholeSite = () => {
    setEyePreset('overhead');
    controllerRef.current?.setWholeSiteOverview();
  };

  const handleAntarcticaOverview = () => {
    setEyePreset('overhead');
    controllerRef.current?.setAntarcticaOverview();
  };

  const handleJumpStop = (stop: WalkStopSpec) => {
    setActiveStopId(stop.id);
    controllerRef.current?.jumpToStop(stop);
  };

  const handleReset = () => {
    setEyePreset('chase-behind');
    setActiveStopId('front');
    controllerRef.current?.resetStart();
  };

  const handleLaunchTrackForStation = useCallback(
    (targetStationId: string, mode: AlpineStartMode) => {
      if (!onLaunchAlpineTrack) return;
      const direct = ALPINE_TRACKS.find((t) => t.stationId === targetStationId);
      if (direct) {
        onLaunchAlpineTrack(direct, mode);
        return;
      }
      const targetSt = RESEARCH_STATIONS.find((s) => s.id === targetStationId);
      const nearest = findNearestAlpineTrack(targetSt?.lat ?? bp.lat, targetSt?.lon ?? bp.lon);
      onLaunchAlpineTrack(nearest.track, mode);
    },
    [onLaunchAlpineTrack, bp.lat, bp.lon]
  );

  const handleOpenQuickMenu = () => {
    const cx = Math.round(window.innerWidth * 0.5 - 140);
    const cy = Math.round(Math.max(70, window.innerHeight * 0.25));
    const snap = controllerRef.current?.buildContextMenuSnapshot(cx, cy);
    if (snap) setContextMenu(snap);
  };

  const compassInt = Math.round(telemetry.compassDeg) % 360;
  const bearingLabel = `${String(compassInt).padStart(3, '0')}° ${cardinalFromDeg(compassInt)}`;
  const isQuickStation = QUICK_STATION_IDS.includes(stationId);
  const effectiveEye = telemetry.eyePreset || eyePreset;

  return (
    <div className="relative w-full h-full bg-[#070c15] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* 45m Flight-Glasses Infragreen HUD + NEWS Compass Tape + Horizon Pitch Ladder + Projected Continents */}
      <InfragreenHudOverlay
        ref={hudRef}
        active={!photoMode && telemetry.infragreenActive}
        stationName={bp.shortName}
        stationLat={bp.lat}
        stationLon={bp.lon}
      />

      {/* 60fps True-Bearing Nearby Antarctic Station Pills (tap to inspect, switch, drive Snowcat, or Ski!) */}
      <NearbyStationsHudOverlay
        ref={nearbyHudRef}
        nearbyStations={nearbyStations}
        active={!photoMode && telemetry.nearbyBeaconsActive && !telemetry.continentViewActive}
        onSelectNearby={(st) => {
          setToastNearby(st);
          controllerRef.current?.turnToBearing(st.bearingDeg);
        }}
      />

      {/* Full Zoomed-Out Antarctica Station Pins (click any station pin to jump right into its 1:1 walk) */}
      <ContinentStationsHudOverlay
        ref={continentHudRef}
        active={!photoMode && telemetry.continentViewActive}
        onEnterStation={(stId) => {
          if (stId === stationId) {
            controllerRef.current?.setEyePreset('chase-behind');
            setEyePreset('chase-behind');
          } else {
            onSelectStation(stId);
          }
        }}
      />

      {photoMode && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-2 rounded-2xl bg-[#07111f]/82 backdrop-blur-md border border-slate-500/45 shadow-2xl max-w-[calc(100vw-1rem)]">
          <div className="inline-flex items-center gap-1 px-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-300">
            <Sparkles className="w-3 h-3" />
            <span className="hidden sm:inline">Sky</span>
          </div>
          {ATMOSPHERE_PRESETS.map((p) => {
            const active = atmospherePreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setAtmospherePreset(p.id)}
                title={p.label}
                className={`px-2 py-1 rounded-lg text-[10.5px] font-mono font-medium cursor-pointer transition-colors border ${
                  active
                    ? 'bg-cyan-400 text-slate-950 border-cyan-200 font-bold'
                    : 'bg-slate-900/75 text-slate-200 border-slate-700/80 hover:border-cyan-400/55'
                }`}
              >
                <span className="sm:hidden">{p.shortLabel}</span>
                <span className="hidden sm:inline">{p.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setPhotoMode(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/50 text-[10.5px] font-mono text-rose-100 cursor-pointer ml-0.5"
            title="Show UI (H or Esc)"
          >
            <Camera className="w-3 h-3" />
            <span>Exit (H)</span>
          </button>
        </div>
      )}

      {/* Prominent Return-to-Ski & Visible "What to Do Here" Action Strip */}
      {!photoMode && (
        <div className="fixed top-[58px] sm:top-[64px] left-1/2 -translate-x-1/2 lg:left-4 lg:translate-x-0 z-30 pointer-events-none flex flex-col items-center lg:items-start gap-1.5 w-[calc(100vw-1rem)] max-w-[680px] lg:w-auto">
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#071120]/94 border border-sky-400/55 shadow-2xl">
            {returnToSkiTrack && onReturnToSki ? (
              <button
                type="button"
                onClick={onReturnToSki}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-400 to-sky-400 hover:from-emerald-300 hover:to-sky-300 text-slate-950 font-extrabold text-xs shadow-lg cursor-pointer transition-all active:scale-95 whitespace-nowrap"
                title={`Return to skiing ${returnToSkiTrack.name}`}
              >
                <ArrowLeft className="w-3.5 h-3.5 stroke-[2.6]" />
                <span>Return to Ski ({returnToSkiTrack.stationName})</span>
              </button>
            ) : (
              onLaunchAlpineTrack && (
                <button
                  type="button"
                  onClick={() => handleLaunchTrackForStation(stationId, 'ski')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-400 to-sky-400 hover:from-emerald-300 hover:to-sky-300 text-slate-950 font-extrabold text-xs shadow-lg cursor-pointer transition-all active:scale-95 whitespace-nowrap"
                  title={stationTrack ? `Ski ${stationTrack.name}` : 'Launch nearest ski & wingsuit slope'}
                >
                  <Mountain className="w-3.5 h-3.5 stroke-[2.2]" />
                  <span>{stationTrack ? `Ski ${bp.shortName}` : 'Ski Nearest Slope'}</span>
                </button>
              )
            )}

            {onOpenSkiHub && (
              <button
                type="button"
                onClick={onOpenSkiHub}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/55 text-sky-100 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                title="Open Ski & Fly map to pick any track or build a multi-stop route"
              >
                <Mountain className="w-3.5 h-3.5 text-sky-300" />
                <span>Ski Tracks</span>
              </button>
            )}

            {onDriveSnowcat && (
              <button
                type="button"
                onClick={() => onDriveSnowcat(bp.lat, bp.lon)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600/85 hover:bg-red-500 border border-red-400/50 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                title={`Drive Snowcat from ${bp.shortName}`}
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Snowcat</span>
              </button>
            )}

            {onFlyTwinOtter && (
              <button
                type="button"
                onClick={() => onFlyTwinOtter(bp.lat, bp.lon)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/22 hover:bg-amber-500/38 border border-amber-400/55 text-amber-100 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                title={`Fly Twin Otter plane from ${bp.shortName}`}
              >
                <Plane className="w-3.5 h-3.5 text-amber-300" />
                <span>Fly Plane</span>
              </button>
            )}

            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-slate-100 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                title="Back to Antarctica Polar Atlas"
              >
                <Globe2 className="w-3.5 h-3.5 text-cyan-300" />
                <span className="hidden sm:inline">Atlas</span>
              </button>
            )}
          </div>

          {/* One-line contextual hint after warping in from Ski so player knows they can return anytime */}
          {returnToSkiTrack && !arrivalBannerDismissed && !toastNearby && (
            <div className="pointer-events-auto inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-950/92 border border-emerald-400/55 text-[10.5px] font-mono text-emerald-100 shadow-lg max-w-[92vw]">
              <span className="truncate">
                Visiting <strong className="text-white">{bp.shortName}</strong> · Drag to look around, or tap{' '}
                <strong className="text-emerald-300">Return to Ski</strong> anytime
              </span>
              <button
                type="button"
                onClick={() => setArrivalBannerDismissed(true)}
                aria-label="Dismiss station hint"
                className="p-0.5 rounded hover:bg-white/15 text-slate-300 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Compact Auto-Dismissing Nearby Station Toast (mobile-friendly, small footprint, Close button, 7s timer) */}
      {!photoMode && toastNearby && (
        <div
          onMouseEnter={() => setToastHovered(true)}
          onMouseLeave={() => setToastHovered(false)}
          className="fixed top-[118px] sm:top-[116px] left-1/2 -translate-x-1/2 z-30 w-[min(320px,calc(100vw-1rem))] pointer-events-auto bg-[#081220]/96 border border-amber-400/60 rounded-lg px-2.5 py-2 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <CountryFlag country={toastNearby.country} size="sm" />
                <span className="text-xs font-semibold text-amber-200 truncate">
                  {toastNearby.name}
                </span>
              </div>
              <div className="text-[10px] font-mono tabular-nums text-slate-300 mt-0.5 truncate">
                {formatDistanceKm(toastNearby.distanceKm)} · {String(Math.round(toastNearby.bearingDeg)).padStart(3, '0')}° {cardinalFromDeg(toastNearby.bearingDeg)} ·{' '}
                <span
                  className={
                    toastNearby.elevDiffM < -15
                      ? 'text-emerald-300 font-semibold'
                      : toastNearby.elevDiffM > 15
                        ? 'text-amber-300 font-semibold'
                        : 'text-slate-200'
                  }
                >
                  {formatElevDiffM(toastNearby.elevDiffM)}
                </span>{' '}
                ({toastNearby.elevationM.toLocaleString()} m ASL)
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToastNearby(null)}
              aria-label="Close nearby station card"
              className="p-1 rounded bg-red-600/90 hover:bg-red-500 text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1 mt-1.5">
            <button
              type="button"
              onClick={() => {
                onSelectStation(toastNearby.id);
                setToastNearby(null);
              }}
              className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-bold cursor-pointer"
            >
              <Footprints className="w-3 h-3 shrink-0" />
              <span>Walk</span>
            </button>
            {onDriveSnowcat && (
              <button
                type="button"
                onClick={() => {
                  onDriveSnowcat(toastNearby.lat, toastNearby.lon);
                  setToastNearby(null);
                }}
                className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-red-600/90 hover:bg-red-500 text-white text-[10px] font-semibold cursor-pointer"
              >
                <Truck className="w-3 h-3 shrink-0" />
                <span>Snowcat</span>
              </button>
            )}
            {onLaunchAlpineTrack && (
              <button
                type="button"
                onClick={() => {
                  handleLaunchTrackForStation(toastNearby.id, 'ski');
                  setToastNearby(null);
                }}
                className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-sky-600/90 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer"
              >
                <Mountain className="w-3 h-3 shrink-0" />
                <span>{toastNearby.alpineTrackId ? 'Ski Track' : 'Ski'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top-Right Telemetry & Compass Strip (pushed cleanly below main header bar!) */}
      {!photoMode && (
      <div className="fixed top-[108px] sm:top-[112px] lg:top-[64px] right-2 sm:right-4 z-20 pointer-events-none flex flex-col items-end gap-2 max-w-[calc(100vw-1rem)] lg:max-w-[540px]">
        {!telemetryOpen ? (
          <div className="pointer-events-auto flex flex-col items-end gap-1.5">
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold shadow-lg border border-red-400 transition-all active:scale-95 cursor-pointer"
                title="Exit Station Walk and return to Polar Atlas"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Exit Walk</span>
              </button>
            )}
            {onStartTour && (
              <button
                type="button"
                onClick={onStartTour}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-cyan-500/25 hover:bg-cyan-400 hover:text-slate-950 text-cyan-200 text-[11px] font-semibold shadow-lg border border-cyan-400/60 transition-colors cursor-pointer"
                title="Start interactive guided tour"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Tour</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const idx = ATMOSPHERE_PRESETS.findIndex((p) => p.id === atmospherePreset);
                const next = ATMOSPHERE_PRESETS[(idx + 1) % ATMOSPHERE_PRESETS.length];
                setAtmospherePreset(next.id);
              }}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] font-medium shadow-lg cursor-pointer transition-colors ${
                atmospherePreset === 'polar-night'
                  ? 'bg-indigo-950/92 border-emerald-400/60 text-emerald-200'
                  : atmospherePreset === 'alpenglow'
                    ? 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                    : atmospherePreset === 'blizzard'
                      ? 'bg-slate-800/94 border-sky-300/60 text-sky-100'
                      : 'bg-[#09101e]/94 border-slate-600/75 text-slate-200 hover:border-cyan-400/60'
              }`}
              title={`Cycle polar sky mood (current: ${
                ATMOSPHERE_PRESETS.find((p) => p.id === atmospherePreset)?.label ?? 'Live Weather'
              })`}
            >
              {atmospherePreset === 'polar-night' ? (
                <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              )}
              <span className="hidden sm:inline">
                {ATMOSPHERE_PRESETS.find((p) => p.id === atmospherePreset)?.shortLabel ?? 'Live'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioRef.current?.ensureStarted();
                setAudioMuted((m) => !m);
              }}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] font-medium shadow-lg cursor-pointer transition-colors ${
                audioMuted
                  ? 'bg-[#09101e]/94 border-slate-600/75 text-slate-400 hover:border-slate-400'
                  : 'bg-[#09101e]/94 border-emerald-400/55 text-emerald-200 hover:border-emerald-300'
              }`}
              title={audioMuted ? 'Unmute polar wind & snow footsteps' : 'Mute polar wind & snow footsteps'}
              aria-label={audioMuted ? 'Unmute polar audio' : 'Mute polar audio'}
            >
              {audioMuted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
              )}
              <span className="hidden sm:inline">{audioMuted ? 'Muted' : 'Sound'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPhotoMode(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#09101e]/94 border border-slate-600/75 text-[11px] font-medium text-slate-200 hover:border-cyan-400/60 shadow-lg cursor-pointer"
              title="Clean Photo Mode (shortcut: H)"
            >
              <Camera className="w-3.5 h-3.5 text-cyan-300" />
              <span>Photo</span>
            </button>
            <button
              type="button"
              onClick={handleOpenQuickMenu}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#09101e]/94 border border-cyan-400/55 text-[11px] font-medium text-cyan-200 hover:border-cyan-300 shadow-lg cursor-pointer"
              title="Open quick navigation, nearby stations, and view menu"
            >
              <MoreVertical className="w-3.5 h-3.5 text-cyan-300" />
              <span>Menu</span>
            </button>
            <button
              type="button"
              onClick={() => setTelemetryOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#09101e]/92 border border-slate-700/80 text-[11px] font-medium text-amber-200 hover:border-amber-400/60 shadow-lg cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>Site Info</span>
            </button>
            {!liveCamOpen && stationInfo && (
              <button
                type="button"
                onClick={() => setLiveCamOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#09101e]/92 border border-slate-700/80 text-[11px] font-medium text-emerald-300 hover:border-emerald-400/60 shadow-lg cursor-pointer"
              >
                <Video className="w-3.5 h-3.5 text-emerald-400" />
                <span>Live Cam</span>
              </button>
            )}
          </div>
        ) : (
          <div
            className={`pointer-events-auto rounded-lg px-3 py-2 shadow-2xl font-mono tabular-nums border max-w-full overflow-x-auto ${
              telemetry.infragreenActive
                ? 'bg-[#03170c]/92 border-emerald-400/65'
                : 'bg-[#09101e]/94 border-slate-700/75'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-[11px] text-slate-100">
              <span className="font-sans font-semibold text-amber-300 whitespace-nowrap">
                {bp.name}
              </span>
              <span className="text-slate-500 hidden sm:inline">·</span>
              <span className="text-slate-300 whitespace-nowrap hidden sm:inline">
                {formatLatLon(bp.lat, bp.lon)}
              </span>
              <span className="text-slate-500">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-300 whitespace-nowrap">
                <Compass className="w-3 h-3" />
                {bearingLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.ensureStarted();
                  setAudioMuted((m) => !m);
                }}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  audioMuted
                    ? 'bg-slate-800/80 border-slate-600/70 text-slate-400 hover:text-slate-200'
                    : 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200 hover:bg-emerald-400/30'
                }`}
                title={audioMuted ? 'Unmute polar wind & snow footsteps' : 'Mute polar wind & snow footsteps'}
                aria-label={audioMuted ? 'Unmute polar audio' : 'Mute polar audio'}
              >
                {audioMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                <span className="hidden sm:inline">{audioMuted ? 'Muted' : 'Sound'}</span>
              </button>
              {onStartTour && (
                <button
                  type="button"
                  onClick={onStartTour}
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/22 hover:bg-cyan-400 hover:text-slate-950 text-cyan-200 text-[10px] font-semibold border border-cyan-400/55 transition-colors cursor-pointer ml-0.5"
                  title="Start interactive guided tour"
                >
                  <Compass className="w-3 h-3" />
                  <span>Tour</span>
                </button>
              )}
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold shadow-md border border-red-400 transition-all active:scale-95 cursor-pointer ml-1"
                  title="Exit Station Walk and return to Polar Atlas"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Exit Walk</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setTelemetryOpen(false)}
                aria-label="Hide site telemetry"
                className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-[10px] text-slate-400 mt-1">
              <span>
                Cam{' '}
                <strong className="text-slate-100 font-semibold">
                  {telemetry.eyeHeightM.toFixed(1)} m
                </strong>
              </span>
              <span>·</span>
              <span>
                Terrain{' '}
                <strong className="text-slate-100 font-semibold">
                  {Math.round(telemetry.groundElevM).toLocaleString()} m ASL
                </strong>
              </span>
              <span>·</span>
              <span>
                Offset{' '}
                <strong className="text-slate-200">
                  {telemetry.xM >= 0 ? '+' : ''}
                  {Math.round(telemetry.xM)}m E, {telemetry.zM <= 0 ? '+' : ''}
                  {Math.round(-telemetry.zM)}m N
                </strong>
              </span>
              {telemetry.underDeck && (
                <>
                  <span>·</span>
                  <span className="text-emerald-300 font-semibold">Under 6m Hydraulic Hull</span>
                </>
              )}
              {telemetry.autoWalkActive && (
                <>
                  <span>·</span>
                  <span className="text-sky-300">Walking to waypoint</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Clickable Landmark / Horizon Mountain / Connected Ski-Fly Corridor Detail Card */}
        {telemetry.selectedLandmark &&
          (!telemetry.selectedLandmark.nearbyStationId ||
            Boolean(telemetry.selectedLandmark.alpineTrackId)) && (
          <div className="pointer-events-auto w-[min(316px,calc(100vw-1rem))] bg-[#09101e]/96 border border-sky-400/45 rounded-lg p-3 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[9.5px] font-mono uppercase tracking-wider text-sky-300">
                  {telemetry.selectedLandmark.category}
                </div>
                <h3 className="text-sm font-semibold text-slate-50 leading-tight mt-0.5">
                  {telemetry.selectedLandmark.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => controllerRef.current?.clearSelectedLandmark()}
                aria-label="Close structure details"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold shadow-sm border border-red-400 cursor-pointer shrink-0 transition-all active:scale-95"
              >
                <X className="w-3 h-3" />
                <span>Close</span>
              </button>
            </div>

            <div className="mt-1.5 text-[10px] font-mono tabular-nums text-amber-300">
              {telemetry.selectedLandmark.dimensionsLabel}
            </div>
            <div className="mt-1 text-[10px] font-mono tabular-nums text-slate-400">
              {formatDistanceM(telemetry.selectedLandmark.distanceM)} away · Bearing{' '}
              {String(Math.round(telemetry.selectedLandmark.bearingDeg)).padStart(3, '0')}°{' '}
              {cardinalFromDeg(telemetry.selectedLandmark.bearingDeg)}
            </div>

            <p className="mt-2 pt-2 border-t border-slate-800 text-[11px] text-slate-300 leading-relaxed">
              {telemetry.selectedLandmark.summary}
            </p>

            {(() => {
              const selTrackId = telemetry.selectedLandmark?.alpineTrackId;
              const matchedTrack = selTrackId
                ? ALPINE_TRACKS.find((t) => t.id === selTrackId) ?? null
                : null;
              const targetStId =
                telemetry.selectedLandmark?.nearbyStationId ?? matchedTrack?.stationId;
              if (!matchedTrack && !targetStId) return null;
              return (
                <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-slate-800">
                  {matchedTrack && onLaunchAlpineTrack && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onLaunchAlpineTrack(matchedTrack, 'ski');
                          controllerRef.current?.clearSelectedLandmark();
                        }}
                        className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        <Mountain className="w-3 h-3 shrink-0" />
                        <span>Ski</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onLaunchAlpineTrack(matchedTrack, 'wingsuit');
                          controllerRef.current?.clearSelectedLandmark();
                        }}
                        className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        <Compass className="w-3 h-3 shrink-0" />
                        <span>Wingsuit</span>
                      </button>
                    </>
                  )}
                  {targetStId && (
                    <button
                      type="button"
                      onClick={() => {
                        controllerRef.current?.clearSelectedLandmark();
                        if (targetStId === stationId) {
                          controllerRef.current?.setEyePreset('chase-behind');
                          setEyePreset('chase-behind');
                        } else {
                          onSelectStation(targetStId);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-bold cursor-pointer"
                    >
                      <Footprints className="w-3 h-3 shrink-0" />
                      <span>Walk Site</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
      )}

      {/* Embedded Live Station Cam Preview / Official Station Card */}
      {!photoMode && liveCamOpen && stationInfo && (
        <div className="fixed top-[148px] sm:top-[118px] lg:top-[116px] left-2 sm:left-4 z-20 w-[min(276px,calc(100vw-1rem))] max-h-[50vh] overflow-y-auto pointer-events-auto bg-[#09101e]/94 border border-emerald-400/45 rounded-lg p-2.5 shadow-2xl">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="min-w-0 flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-emerald-300 truncate">
                {stationCam ? `Live Cam · ${stationInfo.shortName}` : `Station Site · ${stationInfo.shortName}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {stationWeather && (
                <span className="text-[10px] font-mono tabular-nums text-sky-200 whitespace-nowrap">
                  {stationWeather.temperatureC.toFixed(1)}°C · {stationWeather.windSpeedMs.toFixed(0)} m/s
                </span>
              )}
              <button
                type="button"
                onClick={() => setLiveCamOpen(false)}
                aria-label="Hide live cam preview"
                className="text-slate-400 hover:text-white p-0.5 rounded hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {stationCam ? (
            <LiveCamPreview
              key={stationInfo.id}
              station={stationInfo}
              cam={stationCam}
              weather={stationWeather}
              compact
            />
          ) : (() => {
            const site = getExactPlaceSiteUrl('station', stationInfo.id, stationInfo.name);
            return (
              <div className="space-y-1.5 text-[10.5px] text-slate-300">
                <p className="text-[10px] font-mono text-slate-400">
                  {stationInfo.country} · Est. {stationInfo.established} · {stationInfo.elevationM.toLocaleString()} m ASL
                </p>
                <p className="leading-snug text-slate-300">{stationInfo.notes}</p>
                <a
                  href={site.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start justify-between gap-1.5 w-full px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[9.5px] font-mono transition-colors"
                >
                  <span className="break-all leading-tight">{site.url}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
                </a>
              </div>
            );
          })()}
        </div>
      )}

      {/* Bottom-Left Minimal Navigation Hint */}
      {!photoMode && !telemetry.infragreenActive && (
        <div className="fixed bottom-4 left-5 z-20 pointer-events-none hidden sm:block">
          <p className="text-[10px] font-mono text-slate-300/90 bg-[#09101e]/85 border border-slate-800 rounded px-2.5 py-1">
            {telemetry.continentViewActive
              ? 'Full Antarctica · Click any station pin to walk it · Click Ski-Fly paths to launch · Scroll/Pinch zoom'
              : 'Drag orbit · Scroll/Pinch zoom out to full Antarctica · Right-click menu · Relief slider'}
          </p>
        </div>
      )}

      {/* All-Stations (63) Searchable Popover Picker */}
      {stationMenuOpen && (
        <div className="fixed bottom-[112px] left-1/2 -translate-x-1/2 z-30 w-[356px] max-w-[94vw] pointer-events-auto bg-[#09101e]/98 border border-amber-400/45 rounded-lg p-3 shadow-2xl">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-amber-300">
              All Antarctic Stations ({RESEARCH_STATIONS.length})
            </span>
            <button
              type="button"
              onClick={() => setStationMenuOpen(false)}
              aria-label="Close station directory"
              className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={stationQuery}
              onChange={(e) => setStationQuery(e.target.value)}
              placeholder="Search station or country..."
              className="w-full pl-8 pr-3 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex items-center gap-1 mt-2">
            {(['all', 'Year-round', 'Seasonal', 'Camp'] as StationFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStationFilter(f)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer whitespace-nowrap shrink-0 ${
                  stationFilter === f
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {f === 'all' ? 'All' : f}
              </button>
            ))}
          </div>

          <div className="mt-2 max-h-[240px] overflow-y-auto divide-y divide-slate-800/80 pr-1">
            {filteredStations.map((st) => {
              const active = st.id === stationId;
              const hasCam = LIVE_CAM_STATION_IDS.has(st.id);
              const hasTrack = ALPINE_TRACKS.some((t) => t.stationId === st.id);
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    onSelectStation(st.id);
                    setStationMenuOpen(false);
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-400/20 text-amber-200'
                      : 'hover:bg-slate-800/75 text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-medium truncate flex items-center gap-1.5">
                      <span>{st.name}</span>
                      {hasTrack && (
                        <span className="text-[8.5px] font-mono px-1 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 shrink-0">
                          SKI
                        </span>
                      )}
                      {hasCam && (
                        <span className="text-[8.5px] font-mono px-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shrink-0">
                          CAM
                        </span>
                      )}
                    </div>
                    <div className="text-[9.5px] font-mono tabular-nums text-slate-400">
                      {st.country} · {st.type} · {st.elevationM.toLocaleString()} m ASL
                    </div>
                  </div>
                  {active && (
                    <span className="text-[9px] font-mono text-amber-300 shrink-0">ACTIVE</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom-Center Collapsible 1:1 Walkaround Control Dock */}
      {!photoMode && (
      <div className="fixed bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto max-w-[96vw]">
        {!dockOpen ? (
          <div className="flex items-center gap-1.5">
            {returnToSkiTrack && onReturnToSki && (
              <button
                type="button"
                onClick={onReturnToSki}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md shadow-lg border border-emerald-200 bg-gradient-to-r from-emerald-400 to-sky-400 text-slate-950 text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Ski</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDockOpen(true)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md shadow-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                telemetry.infragreenActive
                  ? 'bg-[#03170c]/94 border-emerald-400/60 text-emerald-200'
                  : 'bg-[#09101e]/95 border-slate-700/80 text-slate-200 hover:text-white'
              }`}
            >
              <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
              <span>Controls</span>
            </button>
            <button
              type="button"
              onClick={() => controllerRef.current?.zoomStep(-1)}
              aria-label="Zoom in"
              className="p-1.5 rounded-md bg-[#09101e]/95 border border-slate-700/80 text-cyan-200 shadow-lg cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => controllerRef.current?.zoomStep(1)}
              aria-label="Zoom out"
              className="p-1.5 rounded-md bg-[#09101e]/95 border border-slate-700/80 text-cyan-200 shadow-lg cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleAntarcticaOverview}
              aria-label="Full Antarctica overview"
              title="Zoom out to complete Antarctica continent with all stations & Ski-Fly paths"
              className={`p-1.5 rounded-md border shadow-lg cursor-pointer ${
                telemetry.continentViewActive
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-[#09101e]/95 border-cyan-400/55 text-cyan-200'
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleOpenQuickMenu}
              aria-label="Quick navigation menu"
              className="p-1.5 rounded-md bg-[#09101e]/95 border border-amber-400/55 text-amber-300 shadow-lg cursor-pointer"
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div
            className={`rounded-lg shadow-2xl overflow-hidden border max-h-[46vh] flex flex-col ${
              telemetry.infragreenActive
                ? 'bg-[#03170c]/94 border-emerald-400/60'
                : 'bg-[#09101e]/94 border-slate-700/75'
            }`}
          >
            <div className="flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3 py-1.5 border-b border-slate-800/90 overflow-x-auto">
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-100 whitespace-nowrap shrink-0">
                <Footprints className="w-3.5 h-3.5 text-amber-400" />
                <span>{bp.shortName}</span>
                {onLaunchAlpineTrack && (
                  <button
                    type="button"
                    onClick={() => handleLaunchTrackForStation(stationId, 'ski')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-600/85 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer"
                    title={stationTrack ? `Ski ${stationTrack.name}` : 'Launch nearest ski & wingsuit track'}
                  >
                    <Mountain className="w-3 h-3" />
                    <span>{stationTrack ? 'Ski Track' : 'Nearest Ski'}</span>
                  </button>
                )}
                {onDriveSnowcat && (
                  <button
                    type="button"
                    onClick={() => onDriveSnowcat(bp.lat, bp.lon)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600/85 hover:bg-red-500 text-white text-[10px] font-semibold cursor-pointer"
                    title="Spawn Snowcat at this station"
                  >
                    <Truck className="w-3 h-3" />
                    <span>Snowcat</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleNearbyBeacons}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    telemetry.nearbyBeaconsActive
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/55 font-semibold'
                      : 'bg-slate-800/70 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                  title="Show nearby Antarctic stations on horizon"
                >
                  <Radio className="w-3 h-3" />
                  Nearby
                </button>
                <button
                  type="button"
                  onClick={handleToggleValleyRoutes}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    telemetry.valleyRoutesActive
                      ? 'bg-emerald-500/22 text-emerald-200 border-emerald-400/55 font-semibold'
                      : 'bg-slate-800/70 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                  title="Show valley pass routes avoiding surrounding mountain tops"
                >
                  <Route className="w-3 h-3" />
                  Ways
                </button>
                <button
                  type="button"
                  onClick={handleToggleSkiFlyPaths}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    telemetry.skiFlyPathsActive
                      ? 'bg-cyan-500/22 text-cyan-200 border-cyan-400/55 font-semibold'
                      : 'bg-slate-800/70 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                  title="Show connected Ski & Wingsuit paths linking Antarctic stations"
                >
                  <Mountain className="w-3 h-3" />
                  Ski-Fly
                </button>
                <button
                  type="button"
                  onClick={handleToggleInfragreen}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    telemetry.infragreenActive
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300 font-bold'
                      : 'bg-slate-800/70 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/20'
                  }`}
                >
                  <Glasses className="w-3 h-3" />
                  Infragreen
                </button>
                {telemetry.infragreenActive && (
                  <button
                    type="button"
                    onClick={() => setCompareOpen(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer transition-colors whitespace-nowrap shrink-0 bg-emerald-500/25 text-emerald-200 border-emerald-400/70 hover:bg-emerald-400/35"
                  >
                    <Mountain className="w-3 h-3" />
                    Heights
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleTriangleMesh}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    telemetry.triangleMeshActive
                      ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60 font-semibold'
                      : 'bg-slate-800/70 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                  title="Toggle faceted triangle relief mesh over hills and valleys"
                >
                  <Triangle className="w-3 h-3" />
                  Tri Mesh
                </button>
                <button
                  type="button"
                  onClick={handleToggleGrid}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    showGrid
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                      : 'bg-slate-800/70 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <Grid className="w-3 h-3" />
                  Rings
                </button>
                <button
                  type="button"
                  onClick={handleOpenQuickMenu}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800/80 hover:bg-slate-700 text-cyan-200 border border-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                  title="Open full right-click quick menu"
                >
                  <MoreVertical className="w-3 h-3" />
                  Menu
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setDockOpen(false)}
                  aria-label="Collapse walkaround dock"
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="px-3 py-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 overflow-y-auto">
              {/* Station Selector + All 63 Stations Button */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[10px] font-mono text-slate-400 mr-1 whitespace-nowrap">
                  Station
                </span>
                {QUICK_STATION_IDS.map((id) => {
                  const s = getWalkStationBlueprint(id);
                  const active = stationId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        onSelectStation(id);
                        setStationMenuOpen(false);
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-400 text-slate-950 font-semibold'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/80'
                      }`}
                    >
                      {s.shortName}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setStationMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    !isQuickStation || stationMenuOpen
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'bg-slate-800/80 text-amber-300 hover:bg-slate-700 border border-amber-400/40'
                  }`}
                >
                  <span>
                    {!isQuickStation ? bp.shortName : `All (${RESEARCH_STATIONS.length})`}
                  </span>
                  <ChevronUp className="w-3 h-3" />
                </button>
              </div>

              {/* Viewpoint Stops */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 mr-1 whitespace-nowrap">
                  <MapPin className="w-3 h-3 text-sky-400" />
                  Stops
                </span>
                {bp.stops.map((stop) => {
                  const active = activeStopId === stop.id;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => handleJumpStop(stop)}
                      className={`px-2 py-1 rounded text-[10.5px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-sky-400/25 text-sky-200 border border-sky-400/60'
                          : 'bg-slate-800/65 text-slate-300 hover:bg-slate-700 border border-slate-700/70'
                      }`}
                    >
                      {stop.label}
                    </button>
                  );
                })}
              </div>

              {/* Camera Views (1st, Behind Explorer, 6m, 45m, Above) + Zoom In / Out */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 mr-1 whitespace-nowrap">
                  <Eye className="w-3 h-3 text-emerald-400" />
                  View
                </span>
                {EYE_PRESETS.map((p) => {
                  const active = effectiveEye === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      title={p.title}
                      onClick={() => handleEyePreset(p.id)}
                      className={`px-2 py-1 rounded text-[10.5px] font-mono cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-emerald-400 text-slate-950 font-semibold'
                          : 'bg-slate-800/65 text-slate-300 hover:bg-slate-700 border border-slate-700/70'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => controllerRef.current?.zoomStep(-1)}
                  aria-label="Zoom in"
                  title="Zoom in closer"
                  className="p-1 rounded bg-slate-800/75 text-cyan-200 hover:bg-slate-700 hover:text-white border border-slate-700/70 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.zoomStep(1)}
                  aria-label="Zoom out"
                  title="Zoom out to hills, valleys & full Antarctica"
                  className="p-1 rounded bg-slate-800/75 text-cyan-200 hover:bg-slate-700 hover:text-white border border-slate-700/70 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleAntarcticaOverview}
                  title="Zoom out to complete Antarctica continent with all stations & Ski-Fly paths"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    telemetry.continentViewActive
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300 font-bold'
                      : 'bg-cyan-500/18 text-cyan-200 border-cyan-400/50 hover:bg-cyan-500/30'
                  }`}
                >
                  <Globe2 className="w-3 h-3" />
                  <span>Antarctica</span>
                </button>
                {telemetry.zoomPullbackM > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9.5px] font-mono tabular-nums text-cyan-300 whitespace-nowrap">
                    {formatDistanceM(telemetry.zoomPullbackM)}
                  </span>
                )}
              </div>

              {/* Smooth Relief Exaggeration Slider (1.0× .. 10.0×, mountains to seabed) */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
                  Relief
                </span>
                <input
                  type="range"
                  min={1}
                  max={MAX_RELIEF_EXAGGERATION}
                  step={0.2}
                  value={telemetry.reliefExaggeration}
                  onChange={(e) => handleSetReliefExaggeration(Number(e.target.value))}
                  aria-label="Terrain relief exaggeration from seabed to mountain peaks"
                  title="Exaggerate Polar Atlas coastline, mountain peaks, and ocean seabed depth (1× – 10×)"
                  className="w-24 sm:w-28 accent-cyan-400 cursor-pointer"
                />
                <span className="min-w-[36px] text-center px-1.5 py-0.5 rounded bg-slate-900 border border-cyan-400/45 text-[10px] font-mono tabular-nums font-bold text-cyan-200 whitespace-nowrap">
                  {telemetry.reliefExaggeration.toFixed(1)}×
                </span>
                {[1, 2, 3, 7, 10].map((ex) => {
                  const active = Math.abs(telemetry.reliefExaggeration - ex) < 0.25;
                  return (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => handleSetReliefExaggeration(ex)}
                      title={`Snap terrain relief exaggeration to ${ex}×`}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-cyan-400 text-slate-950 font-bold'
                          : 'bg-slate-800/65 text-slate-300 hover:bg-slate-700 border border-slate-700/70'
                      }`}
                    >
                      {ex}×
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Right-Click / Mobile Quick Menu */}
      <StationWalkContextMenu
        payload={contextMenu}
        stationId={stationId}
        stationName={bp.name}
        stationShortName={bp.shortName}
        stationLat={bp.lat}
        stationLon={bp.lon}
        hasStationTrack={Boolean(stationTrack)}
        eyePreset={effectiveEye}
        triangleMeshActive={telemetry.triangleMeshActive}
        nearbyBeaconsActive={telemetry.nearbyBeaconsActive}
        valleyRoutesActive={telemetry.valleyRoutesActive}
        skiFlyPathsActive={telemetry.skiFlyPathsActive}
        reliefExaggeration={telemetry.reliefExaggeration}
        infragreenActive={telemetry.infragreenActive}
        showMetricGrid={showGrid}
        nearbyStations={nearbyStations}
        onClose={() => setContextMenu(null)}
        onWalkHere={(xM, zM) => controllerRef.current?.walkToPoint(xM, zM)}
        onResetStart={handleReset}
        onSetEyePreset={handleEyePreset}
        onZoomStep={(d) => controllerRef.current?.zoomStep(d)}
        onWholeSite={handleWholeSite}
        onAntarcticaOverview={handleAntarcticaOverview}
        onTurnBearing={(deg) => controllerRef.current?.turnToBearing(deg)}
        onCenterStation={() => controllerRef.current?.lookAtStationCenter()}
        onToggleTriangleMesh={handleToggleTriangleMesh}
        onToggleNearbyBeacons={handleToggleNearbyBeacons}
        onToggleValleyRoutes={handleToggleValleyRoutes}
        onToggleSkiFlyPaths={handleToggleSkiFlyPaths}
        onSetReliefExaggeration={handleSetReliefExaggeration}
        onToggleInfragreen={handleToggleInfragreen}
        onToggleGrid={handleToggleGrid}
        onOpenCompare={() => setCompareOpen(true)}
        onSelectStation={onSelectStation}
        onDriveSnowcat={(lat, lon) => onDriveSnowcat?.(lat, lon)}
        onFlyTwinOtter={(lat, lon) => onFlyTwinOtter?.(lat, lon)}
        onLaunchTrack={handleLaunchTrackForStation}
        onExitAtlas={() => onExit?.()}
      />

      <ContinentElevation3DModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}
