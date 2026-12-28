import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  Eye,
  Footprints,
  Glasses,
  Grid,
  LogOut,
  MapPin,
  Maximize2,
  Mountain,
  RotateCcw,
  Search,
  Triangle,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import {
  getExactPlaceSiteUrl,
  LIVE_CAM_STATION_IDS,
  STATION_WEBCAMS,
} from '../data/polarStories';
import { getWalkStationBlueprint } from '../data/stationWalkData';
import { formatLatLon } from '../data/polarMath';
import { StationWalkSceneController } from '../scene/stationWalkScene';
import type {
  StationWeather,
  WalkEyePreset,
  WalkStationId,
  WalkStopSpec,
  WalkTelemetry,
} from '../types';
import { InfragreenHudOverlay, type InfragreenHudHandle } from './InfragreenHudOverlay';
import { ContinentElevation3DModal } from './ContinentElevation3DModal';
import { LiveCamPreview } from './LiveCamPreview';
import { isCompactViewport } from '../utils/fullscreen';

interface StationWalkViewProps {
  stationId: WalkStationId;
  onSelectStation: (stationId: WalkStationId) => void;
  weatherByStation?: Record<string, StationWeather>;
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

const EYE_PRESETS: Array<{ id: WalkEyePreset; label: string }> = [
  { id: 'walk-2m', label: '2m Walk' },
  { id: 'catwalk-6m', label: '6m Deck' },
  { id: 'aerial-45m', label: '45m Site' },
];

type StationFilter = 'all' | 'Year-round' | 'Seasonal' | 'Camp';

function cardinalFromDeg(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function formatDistanceM(distM: number): string {
  if (distM >= 1000) return `${(distM / 1000).toFixed(1)} km`;
  return `${Math.round(distM)} m`;
}

export function StationWalkView({
  stationId,
  onSelectStation,
  weatherByStation,
  onContextLost,
  onExit,
}: StationWalkViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<StationWalkSceneController | null>(null);
  const hudRef = useRef<InfragreenHudHandle | null>(null);
  const initialStationRef = useRef<WalkStationId>(stationId);

  const [eyePreset, setEyePreset] = useState<WalkEyePreset>('walk-2m');
  const [showGrid, setShowGrid] = useState(true);
  const [dockOpen, setDockOpen] = useState(() => !isCompactViewport());
  const [liveCamOpen, setLiveCamOpen] = useState(() => !isCompactViewport());
  const [telemetryOpen, setTelemetryOpen] = useState(() => !isCompactViewport());
  const [stationMenuOpen, setStationMenuOpen] = useState(false);
  const [stationQuery, setStationQuery] = useState('');
  const [stationFilter, setStationFilter] = useState<StationFilter>('all');
  const [activeStopId, setActiveStopId] = useState<string>('front');
  const [compareOpen, setCompareOpen] = useState(false);

  const bp = getWalkStationBlueprint(stationId);
  const stationInfo = RESEARCH_STATIONS.find((s) => s.id === stationId);
  const stationCam = STATION_WEBCAMS[stationId];
  const stationWeather = weatherByStation?.[stationId];

  const [telemetry, setTelemetry] = useState<WalkTelemetry>({
    stationId,
    xM: bp.startPos.xM,
    zM: bp.startPos.zM,
    groundElevM: bp.baseElevationM,
    eyeHeightM: 2.0,
    compassDeg: bp.startPos.yawDeg,
    pitchDeg: 4,
    autoWalkActive: false,
    underDeck: false,
    infragreenActive: false,
    triangleMeshActive: true,
    zoomPullbackM: 0,
    selectedLandmark: null,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const ctrl = new StationWalkSceneController(container, initialStationRef.current, {
      onTelemetry: (tel) => setTelemetry(tel),
      onHudFrame: (snap) => hudRef.current?.update(snap),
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
    setEyePreset('walk-2m');
    setActiveStopId('front');
  }, [stationId]);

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

  const handleWholeSite = () => {
    setEyePreset('aerial-45m');
    controllerRef.current?.setWholeSiteOverview();
  };

  const handleJumpStop = (stop: WalkStopSpec) => {
    setActiveStopId(stop.id);
    controllerRef.current?.jumpToStop(stop);
  };

  const handleReset = () => {
    setEyePreset('walk-2m');
    setActiveStopId('front');
    controllerRef.current?.resetStart();
  };

  const compassInt = Math.round(telemetry.compassDeg) % 360;
  const bearingLabel = `${String(compassInt).padStart(3, '0')}° ${cardinalFromDeg(compassInt)}`;
  const isQuickStation = QUICK_STATION_IDS.includes(stationId);

  return (
    <div className="relative w-full h-full bg-[#070c15] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* 45m Flight-Glasses Infragreen HUD + NEWS Compass Tape + Horizon Pitch Ladder + Projected Continents */}
      <InfragreenHudOverlay
        ref={hudRef}
        active={telemetry.infragreenActive}
        stationName={bp.shortName}
        stationLat={bp.lat}
        stationLon={bp.lon}
      />

      {/* Top-Right Telemetry & Compass Strip (Optional toggle pills when collapsed on mobile) */}
      <div className="fixed top-[108px] sm:top-14 lg:top-4 right-2 sm:right-5 z-20 pointer-events-none flex flex-col items-end gap-2 max-w-[calc(100vw-1rem)]">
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
              Eye{' '}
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

        {/* Clickable Landmark / Horizon Mountain / Distant Continent Detail Card */}
        {telemetry.selectedLandmark && (
          <div className="pointer-events-auto w-[min(308px,calc(100vw-1rem))] bg-[#09101e]/96 border border-sky-400/45 rounded-lg p-3 shadow-2xl">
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
          </div>
        )}
      </div>

      {/* Embedded Live Station Cam Preview / Official Station Card */}
      {liveCamOpen && stationInfo && (
        <div className="fixed top-[108px] sm:top-[64px] left-2 sm:left-5 z-20 w-[min(276px,calc(100vw-1rem))] max-h-[55vh] overflow-y-auto pointer-events-auto bg-[#09101e]/94 border border-emerald-400/45 rounded-lg p-2.5 shadow-2xl">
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
      {!telemetry.infragreenActive && (
        <div className="fixed bottom-4 left-5 z-20 pointer-events-none hidden sm:block">
          <p className="text-[10.5px] font-mono text-slate-300/90 bg-[#09101e]/85 border border-slate-800 rounded px-2.5 py-1">
            Drag orbit/look · Scroll zoom out · WASD walk · Click snow/rock to walk · 6m/45m look down on site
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
      <div className="fixed bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto max-w-[96vw]">
        {!dockOpen ? (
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
            <span>Show walk controls</span>
          </button>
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
              <span>1:1 Metric Station Walk</span>
              <span className="text-slate-500 font-mono text-[10px] hidden sm:inline">·</span>
              <span className="text-[10px] font-mono text-slate-400 truncate max-w-[230px] hidden sm:inline">
                {bp.region}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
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
                  3D Height Compare
                </button>
              )}
              <button
                type="button"
                onClick={() => setLiveCamOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  liveCamOpen
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55'
                    : 'bg-slate-800/70 text-slate-300 border-slate-700 hover:text-white'
                }`}
              >
                <Video className="w-3 h-3" />
                Live Cam
              </button>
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
                10m Rings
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
                onClick={() => setDockOpen((v) => !v)}
                aria-label={dockOpen ? 'Collapse walkaround dock' : 'Expand walkaround dock'}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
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

              {/* Eye Height Presets + Zoom Out Overview (45m Site & Whole Site inspect entire terrain relief) */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 mr-1 whitespace-nowrap">
                  <Eye className="w-3 h-3 text-emerald-400" />
                  Eye
                </span>
                {EYE_PRESETS.map((p) => {
                  const active = eyePreset === p.id && telemetry.zoomPullbackM < 250;
                  return (
                    <button
                      key={p.id}
                      type="button"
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
                  onClick={() => controllerRef.current?.zoomBy(-90)}
                  aria-label="Zoom in"
                  title="Zoom in toward station"
                  className="p-1 rounded bg-slate-800/75 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/70 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.zoomBy(90)}
                  aria-label="Zoom out"
                  title="Zoom out to inspect hills & valleys"
                  className="p-1 rounded bg-slate-800/75 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/70 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleWholeSite}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-mono cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    telemetry.zoomPullbackM >= 250
                      ? 'bg-cyan-400 text-slate-950 font-semibold'
                      : 'bg-slate-800/65 text-cyan-200 hover:bg-slate-700 border border-cyan-500/40'
                  }`}
                  title="Pull camera far back looking down on entire station valley and ridges"
                >
                  <Maximize2 className="w-3 h-3" />
                  Whole Site
                </button>
                {telemetry.zoomPullbackM > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9.5px] font-mono tabular-nums text-cyan-300 whitespace-nowrap">
                    +{telemetry.zoomPullbackM}m
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <ContinentElevation3DModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}
