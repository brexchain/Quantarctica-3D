import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Footprints,
  Globe2,
  Mountain,
  Plane,
  RotateCcw,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { findAlpineTrackForStation } from '../data/nearbyStations';
import { isWalkStationId } from '../data/stationWalkData';
import type { WalkStationId } from '../types';
import { CountryFlag } from './CountryFlag';
import { HotspotStationCard } from './HotspotStationCard';
import type {
  HotspotAtmosphere,
  HotspotCallbacks,
  HotspotCamMode,
  HotspotController,
  HotspotLandmarkDef,
  HotspotNeighborStation,
  HotspotTelemetry,
  HotspotZoomOutHandoff,
  ProjectedHotspotNeighborPin,
  ProjectedHotspotPin,
} from '../scene/hotspotShared';

export interface HotspotExplorerConfig {
  title: string;
  coordLabel: string;
  sitesTabLabel: string;
  regionLabel: string;
  twilightLabel: string;
  completionTitle: string;
  completionBody: string;
  bgHex: string;
  accent: 'orange' | 'cyan';
  defaultLandmarkId: string;
  defaultNeighborId: string;
  defaultAtmosphere: HotspotAtmosphere;
  defaultDroneDist: number;
  landmarks: HotspotLandmarkDef[];
  neighbors: HotspotNeighborStation[];
  createController: (container: HTMLElement, callbacks: HotspotCallbacks) => HotspotController;
}

interface HotspotExplorerViewProps {
  config: HotspotExplorerConfig;
  onExitAtlas: () => void;
  onZoomOutToAtlas?: (handoff: HotspotZoomOutHandoff) => void;
  onOpenStationWalk?: (stationId: WalkStationId) => void;
  onLaunchStationSki?: (stationId: string) => void;
  onOpenSki?: () => void;
  onContextLost?: () => void;
}

export function HotspotExplorerView({
  config,
  onExitAtlas,
  onZoomOutToAtlas,
  onOpenStationWalk,
  onLaunchStationSki,
  onOpenSki,
  onContextLost,
}: HotspotExplorerViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<HotspotController | null>(null);
  const pinRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const neighborPinRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onZoomOutRef = useRef(onZoomOutToAtlas);
  onZoomOutRef.current = onZoomOutToAtlas;
  const createRef = useRef(config.createController);
  createRef.current = config.createController;

  const [telemetry, setTelemetry] = useState<HotspotTelemetry>({
    camMode: 'drone',
    atmosphere: config.defaultAtmosphere,
    groundElevM: 0,
    compassDeg: 0,
    droneDist: config.defaultDroneDist,
    nearestLandmark: config.defaultLandmarkId,
    completedIds: [],
    surveysDone: 0,
    surveysTotal: config.landmarks.filter((l) => l.surveyTask).length,
    justCompletedTitle: null,
    allComplete: false,
    soundEnabled: false,
  });

  const [dockMode, setDockMode] = useState<'sites' | 'stations'>('sites');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState(config.defaultLandmarkId);
  const [selectedNeighborId, setSelectedNeighborId] = useState(config.defaultNeighborId);
  const [stationCardOpen, setStationCardOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [completionDismissed, setCompletionDismissed] = useState(false);

  const isOrange = config.accent === 'orange';
  const activeChipCls = isOrange
    ? 'bg-orange-400 text-slate-950 border-orange-300 font-semibold'
    : 'bg-cyan-400 text-slate-950 border-cyan-300 font-semibold';
  const activeTabCls = isOrange
    ? 'bg-orange-400 text-slate-950 font-semibold'
    : 'bg-cyan-400 text-slate-950 font-semibold';
  const primaryBtnCls = isOrange
    ? 'bg-orange-400 hover:bg-orange-300 text-slate-950'
    : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950';
  const pinSelectedBorder = isOrange ? 'border-orange-300' : 'border-cyan-300';

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const ctrl = createRef.current(container, {
      onContextLost,
      onTelemetry: (t) => setTelemetry(t),
      onPins: (pins: ProjectedHotspotPin[]) => {
        for (const p of pins) {
          const el = pinRefs.current[p.id];
          if (!el) continue;
          if (!p.visible) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            continue;
          }
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        }
      },
      onNeighborPins: (pins: ProjectedHotspotNeighborPin[]) => {
        for (const p of pins) {
          const el = neighborPinRefs.current[p.id];
          if (!el) continue;
          if (!p.visible) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            continue;
          }
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        }
      },
      onZoomOutToAtlas: (handoff) => {
        if (onZoomOutRef.current) onZoomOutRef.current(handoff);
        else onExitAtlas();
      },
    });
    ctrlRef.current = ctrl;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, [onContextLost, onExitAtlas]);

  const activeLandmark =
    config.landmarks.find((l) => l.id === selectedLandmarkId) ?? config.landmarks[0];
  const activeNeighbor =
    config.neighbors.find((s) => s.id === selectedNeighborId) ?? config.neighbors[0];
  const selectedCompleted = telemetry.completedIds.includes(activeLandmark.id);

  const handleSetCam = (mode: HotspotCamMode) => ctrlRef.current?.setCamMode(mode);
  const handleJump = (id: string) => {
    setDockMode('sites');
    setSelectedLandmarkId(id);
    ctrlRef.current?.jumpToLandmark(id, telemetry.camMode === 'drone');
  };
  const handleInspectNeighbor = (id: string) => {
    setDockMode('stations');
    setSelectedNeighborId(id);
    setStationCardOpen(true);
    setDockOpen(true);
    ctrlRef.current?.inspectNeighborStation(id);
  };
  const handleOverview = () => {
    setDockMode('sites');
    ctrlRef.current?.focusSiteOverview();
  };
  const handleRegion = () => {
    setDockMode('stations');
    ctrlRef.current?.focusRegionOverview();
  };
  const handleAtmosphere = (atmo: HotspotAtmosphere) => ctrlRef.current?.setAtmosphere(atmo);
  const handleToggleSound = () => ctrlRef.current?.toggleAudio();
  const handleReplay = () => {
    setCompletionDismissed(false);
    ctrlRef.current?.resetSurveys();
  };

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden select-none text-slate-100"
      style={{ backgroundColor: config.bgHex }}
    >
      {/* Isolated Full-Viewport WebGL Mount */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Direct-DOM Projected Landmark & Regional Station Pins */}
      <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
        {config.landmarks.map((lm) => {
          const done = telemetry.completedIds.includes(lm.id);
          const isSelected = dockMode === 'sites' && selectedLandmarkId === lm.id;
          return (
            <button
              key={lm.id}
              type="button"
              ref={(el) => {
                pinRefs.current[lm.id] = el;
              }}
              style={{ opacity: 0, willChange: 'transform, opacity' }}
              onClick={() => handleJump(lm.id)}
              className={`absolute top-0 left-0 px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                done
                  ? 'bg-[#0b1f22]/92 border-teal-400/75 text-teal-200'
                  : isSelected
                    ? `bg-[#101826]/95 ${pinSelectedBorder} text-white`
                    : 'bg-[#09111d]/88 border-slate-400/45 text-slate-100 hover:border-white'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                {done && <Check className="w-3 h-3 text-teal-300 shrink-0" />}
                {lm.country && <CountryFlag country={lm.country} size="sm" />}
                <span>{lm.shortLabel}</span>
                <span className="text-amber-200/95 tabular-nums">
                  {lm.realElevationM.toLocaleString()} m
                </span>
                {lm.yearBuilt && (
                  <span className="text-slate-400 tabular-nums">· {lm.yearBuilt}</span>
                )}
              </span>
            </button>
          );
        })}

        {config.neighbors.map((ns) => {
          const isSelected = dockMode === 'stations' && selectedNeighborId === ns.id;
          return (
            <button
              key={ns.id}
              type="button"
              ref={(el) => {
                neighborPinRefs.current[ns.id] = el;
              }}
              style={{ opacity: 0, willChange: 'transform, opacity' }}
              onClick={() => handleInspectNeighbor(ns.id)}
              className={`absolute top-0 left-0 px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                isSelected
                  ? 'bg-[#0f1f33]/96 border-sky-300 text-white'
                  : 'bg-[#091321]/86 border-slate-500/55 text-slate-200 hover:border-sky-300 hover:text-white'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <CountryFlag country={ns.station.country} size="sm" />
                <span>{ns.station.shortName}</span>
                <span className="text-amber-200/95 tabular-nums">
                  {ns.station.elevationM.toLocaleString()} m
                </span>
                <span className="text-slate-400 tabular-nums">· {ns.station.established}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Clickable Station Details Card */}
      {stationCardOpen && (
        <HotspotStationCard
          station={activeNeighbor.station}
          regionLabel={activeNeighbor.regionGroup}
          distanceKm={activeNeighbor.distanceKm}
          bearingDeg={activeNeighbor.bearingDeg}
          onClose={() => setStationCardOpen(false)}
          onOpenInAtlas={() => ctrlRef.current?.triggerZoomOutToAtlas(activeNeighbor.id)}
          onOpenStationWalk={onOpenStationWalk}
          onLaunchStationSki={onLaunchStationSki}
        />
      )}

      {/* Minimal Unboxed Top Spec Header */}
      <div className="fixed top-[58px] sm:top-[52px] left-4 z-20 pointer-events-none max-w-[min(640px,calc(100vw-32px))]">
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
          {config.title}
        </h1>
        <p className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-100/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span>{config.coordLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{config.neighbors.length} regional stations</span>
          <span aria-hidden="true">·</span>
          <span>
            {telemetry.surveysDone}/{telemetry.surveysTotal} surveys
          </span>
          {telemetry.camMode === 'drone' && (
            <>
              <span aria-hidden="true">·</span>
              <span>Zoom {Math.round(telemetry.droneDist)} / 780</span>
            </>
          )}
        </p>
      </div>

      {/* Brief Survey Completion Toast */}
      {telemetry.justCompletedTitle && !telemetry.allComplete && (
        <div className="fixed top-[106px] left-1/2 -translate-x-1/2 z-20 pointer-events-none rounded-lg bg-[#0a2326]/94 border border-teal-400/70 px-4 py-2 shadow-xl">
          <p className="text-xs sm:text-sm font-medium text-teal-100">
            Logged field survey: {telemetry.justCompletedTitle} ({telemetry.surveysDone}/
            {telemetry.surveysTotal})
          </p>
        </div>
      )}

      {/* Expedition Complete Modal */}
      {telemetry.allComplete && !completionDismissed && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/45">
          <div className="w-full max-w-md rounded-xl bg-[#0c1624] border border-teal-400/65 p-5 shadow-2xl text-slate-100">
            <p className="text-xs font-mono text-teal-300">
              Field expedition complete · {telemetry.surveysTotal}/{telemetry.surveysTotal} sites
            </p>
            <h2 className="text-xl font-semibold text-white mt-1">{config.completionTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-2">
              {config.completionBody}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-4">
              <button
                type="button"
                onClick={() => setCompletionDismissed(true)}
                className="px-3.5 py-2 rounded-lg bg-teal-400 hover:bg-teal-300 text-slate-950 font-semibold text-xs cursor-pointer transition-colors"
              >
                Keep Exploring
              </button>
              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-medium cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Surveys
              </button>
              {onOpenSki && (
                <button
                  type="button"
                  onClick={onOpenSki}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 text-xs font-medium cursor-pointer transition-colors"
                >
                  <Mountain className="w-3.5 h-3.5" />
                  Alpine Ski
                </button>
              )}
              <button
                type="button"
                onClick={() => ctrlRef.current?.triggerZoomOutToAtlas()}
                className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium cursor-pointer transition-colors"
              >
                Polar Atlas
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Mobile Touch Pad */}
      {telemetry.camMode !== 'drone' && (
        <div className="fixed bottom-4 left-3 z-20 grid grid-cols-3 gap-1 w-[112px] sm:hidden">
          <div />
          <button
            type="button"
            aria-label="Walk forward"
            onPointerDown={() => ctrlRef.current?.setInput('forward', true)}
            onPointerUp={() => ctrlRef.current?.setInput('forward', false)}
            onPointerCancel={() => ctrlRef.current?.setInput('forward', false)}
            className="h-10 rounded-lg bg-[#0b1320]/90 border border-slate-600/70 text-white flex items-center justify-center active:bg-teal-500"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <div />
          <button
            type="button"
            aria-label="Walk left"
            onPointerDown={() => ctrlRef.current?.setInput('left', true)}
            onPointerUp={() => ctrlRef.current?.setInput('left', false)}
            onPointerCancel={() => ctrlRef.current?.setInput('left', false)}
            className="h-10 rounded-lg bg-[#0b1320]/90 border border-slate-600/70 text-white flex items-center justify-center active:bg-teal-500"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Walk backward"
            onPointerDown={() => ctrlRef.current?.setInput('backward', true)}
            onPointerUp={() => ctrlRef.current?.setInput('backward', false)}
            onPointerCancel={() => ctrlRef.current?.setInput('backward', false)}
            className="h-10 rounded-lg bg-[#0b1320]/90 border border-slate-600/70 text-white flex items-center justify-center active:bg-teal-500"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Walk right"
            onPointerDown={() => ctrlRef.current?.setInput('right', true)}
            onPointerUp={() => ctrlRef.current?.setInput('right', false)}
            onPointerCancel={() => ctrlRef.current?.setInput('right', false)}
            className="h-10 rounded-lg bg-[#0b1320]/90 border border-slate-600/70 text-white flex items-center justify-center active:bg-teal-500"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(980px,96vw)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#0b1320]/92 hover:bg-[#132033] border border-b-0 border-slate-600/65 text-[11px] font-medium text-slate-200 cursor-pointer transition-colors"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls</span>
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Controls</span>
            </>
          )}
        </button>

        {dockOpen && (
          <div className="w-full rounded-xl bg-[#09111d]/94 border border-slate-600/65 px-3.5 py-2.5 shadow-2xl flex flex-col gap-2">
            {/* Row 1: Landmark Detail OR Regional Station Inspector */}
            {dockMode === 'sites' ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-700/65">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-semibold text-white">{activeLandmark.title}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{activeLandmark.subtitle}</span>
                  </div>
                  <p className="text-[11px] text-slate-300/90 leading-snug mt-0.5 line-clamp-2">
                    {activeLandmark.story}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {activeLandmark.surveyTask && !selectedCompleted && (
                    <button
                      type="button"
                      onClick={() => {
                        ctrlRef.current?.jumpToLandmark(activeLandmark.id, telemetry.camMode === 'drone');
                        ctrlRef.current?.completeActiveNearestSurvey();
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${primaryBtnCls}`}
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>Log Survey</span>
                    </button>
                  )}
                  {activeLandmark.surveyTask && selectedCompleted && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-300 whitespace-nowrap px-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>Surveyed</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    aria-label={telemetry.soundEnabled ? 'Mute sound' : 'Enable sound'}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/70 text-[11px] text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    {telemetry.soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-teal-300" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-700/65">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                      <CountryFlag country={activeNeighbor.station.country} size="sm" />
                      <span>{activeNeighbor.station.name}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeNeighbor.regionGroup}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-sky-300">
                      {Math.round(activeNeighbor.distanceKm)} km · {Math.round(activeNeighbor.bearingDeg)}°
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      Est. {activeNeighbor.station.established} · {activeNeighbor.station.elevationM} m
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300/90 leading-snug mt-0.5 line-clamp-2">
                    {activeNeighbor.station.notes}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => ctrlRef.current?.triggerZoomOutToAtlas(activeNeighbor.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Globe2 className="w-3.5 h-3.5" />
                    <span>Open in Atlas</span>
                  </button>
                  {isWalkStationId(activeNeighbor.id) && onOpenStationWalk && (
                    <button
                      type="button"
                      onClick={() => onOpenStationWalk(activeNeighbor.id as WalkStationId)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/55 text-amber-100 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Footprints className="w-3.5 h-3.5" />
                      <span>Walk 1:1</span>
                    </button>
                  )}
                  {Boolean(findAlpineTrackForStation(activeNeighbor.id)) && onLaunchStationSki && (
                    <button
                      type="button"
                      onClick={() => onLaunchStationSki(activeNeighbor.id)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-200 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Mountain className="w-3.5 h-3.5" />
                      <span>Ski</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Row 2: Switcher between Hotspot Sites & Regional Stations */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <div className="inline-flex items-center rounded-md bg-slate-900 border border-slate-700 p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={handleOverview}
                  className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    dockMode === 'sites' ? activeTabCls : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {config.sitesTabLabel} ({config.landmarks.length})
                </button>
                <button
                  type="button"
                  onClick={handleRegion}
                  title={`Zoom out to ${config.regionLabel}`}
                  className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    dockMode === 'stations'
                      ? 'bg-sky-400 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {config.regionLabel} ({config.neighbors.length})
                </button>
              </div>

              {dockMode === 'sites'
                ? config.landmarks.map((lm) => {
                    const active = selectedLandmarkId === lm.id;
                    const done = telemetry.completedIds.includes(lm.id);
                    return (
                      <button
                        key={lm.id}
                        type="button"
                        onClick={() => handleJump(lm.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer border transition-colors shrink-0 ${
                          active
                            ? activeChipCls
                            : done
                              ? 'bg-[#0e2629] text-teal-200 border-teal-500/50 hover:bg-[#133337]'
                              : 'bg-slate-800/70 text-slate-200 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        {done && <Check className="w-3 h-3 shrink-0" />}
                        {lm.country && <CountryFlag country={lm.country} size="sm" />}
                        <span>{lm.shortLabel}</span>
                        <span
                          className={`font-mono tabular-nums text-[10px] ${
                            active ? 'text-slate-900' : 'text-amber-200/90'
                          }`}
                        >
                          {lm.realElevationM.toLocaleString()}m{lm.yearBuilt ? ` · ${lm.yearBuilt}` : ''}
                        </span>
                      </button>
                    );
                  })
                : config.neighbors.map((ns) => {
                    const active = selectedNeighborId === ns.id;
                    return (
                      <button
                        key={ns.id}
                        type="button"
                        onClick={() => handleInspectNeighbor(ns.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer border transition-colors shrink-0 ${
                          active
                            ? 'bg-sky-400 text-slate-950 border-sky-300 font-semibold'
                            : 'bg-slate-800/70 text-slate-200 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        <CountryFlag country={ns.station.country} size="sm" />
                        <span>{ns.station.shortName}</span>
                        <span
                          className={`font-mono tabular-nums text-[10px] ${
                            active ? 'text-slate-900' : 'text-amber-200/90'
                          }`}
                        >
                          {ns.station.elevationM}m · {ns.station.established}
                        </span>
                      </button>
                    );
                  })}
            </div>

            {/* Row 3: Camera Modes, Lighting Atmosphere, Zoom +/-, Open in Atlas */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSetCam('drone')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      telemetry.camMode === 'drone'
                        ? 'bg-sky-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Plane className="w-3.5 h-3.5" />
                    <span>Drone</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetCam('behind')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      telemetry.camMode === 'behind'
                        ? 'bg-sky-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Behind View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetCam('fpv')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      telemetry.camMode === 'fpv'
                        ? 'bg-sky-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Footprints className="w-3.5 h-3.5" />
                    <span>See Legs</span>
                  </button>
                </div>

                <div className="inline-flex items-center rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                  {(['day', 'golden', 'twilight'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleAtmosphere(mode)}
                      className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                        telemetry.atmosphere === mode
                          ? 'bg-slate-200 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {mode === 'day'
                        ? 'Polar Day'
                        : mode === 'golden'
                          ? 'Golden Hour'
                          : config.twilightLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    title="Zoom out (max 1/3 Antarctica)"
                    onClick={() => ctrlRef.current?.adjustZoom(1.32)}
                    className="inline-flex items-center justify-center p-1 rounded text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    title="Zoom in"
                    onClick={() => ctrlRef.current?.adjustZoom(0.76)}
                    className="inline-flex items-center justify-center p-1 rounded text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => ctrlRef.current?.triggerZoomOutToAtlas()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-400 hover:text-slate-950 border border-sky-400/55 text-[11px] font-semibold text-sky-100 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Globe2 className="w-3.5 h-3.5" />
                  <span>Open in Atlas</span>
                </button>
                {onOpenSki && (
                  <button
                    type="button"
                    onClick={onOpenSki}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-[11px] font-medium text-sky-200 cursor-pointer whitespace-nowrap"
                  >
                    <Mountain className="w-3.5 h-3.5" />
                    <span>Ski Tracks</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
