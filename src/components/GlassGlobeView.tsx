import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Gauge,
  Globe,
  Layers,
  Orbit,
  Play,
  Sparkles,
  Square,
  Sun,
  Tag,
} from 'lucide-react';
import {
  ANGULAR_SPEED_INFO,
  COSMIC_SPEEDS,
  GLASS_RING_SPEEDS,
  getLatitudeRingSpeed,
} from '../data/polarStories';
import { GlassGlobeController, type GlassSpeedLabelPos } from '../scene/glassGlobeScene';
import { ContinentElevation3DModal } from './ContinentElevation3DModal';
import { InfragreenAtlasOverlay } from './InfragreenAtlasOverlay';
import type { GlassGlobeCameraPreset, GlassGlobeConfig } from '../types';

interface GlassGlobeViewProps {
  config: GlassGlobeConfig;
  onUpdateConfig: (patch: Partial<GlassGlobeConfig>) => void;
}

const SEASON_PRESETS = [
  { label: 'Dec 21 · Solstice', doy: 355 },
  { label: 'Mar 20 · Equinox', doy: 79 },
  { label: 'Jun 21 · Solstice', doy: 172 },
  { label: 'Sep 22 · Equinox', doy: 265 },
];

const SPEED_OPTIONS = [
  { label: '0.5×', val: 0.5 },
  { label: '1×', val: 1 },
  { label: '3×', val: 3 },
];

const CAMERA_PRESETS: Array<{
  id: GlassGlobeCameraPreset;
  label: string;
  vortexLabel?: string;
  terminatorLabel?: string;
}> = [
  {
    id: 'vortex-overview',
    label: 'Overview',
    vortexLabel: 'Vortex Overview',
    terminatorLabel: 'Globe Overview',
  },
  { id: 'npc-antarctica', label: 'NPC · Antarctica' },
  { id: 'npc-equator', label: 'NPC · Equator' },
  { id: 'npc-cancer', label: 'NPC · Cancer 23.4°N' },
  { id: 'npc-capricorn', label: 'NPC · Capricorn 23.4°S' },
];

function formatDayOfYear(doy: number): string {
  const date = new Date(Date.UTC(2025, 0, Math.round(doy)));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

const GLOBE_BADGE_SPECS: Array<{
  id: GlassSpeedLabelPos['id'];
  title: string;
  detail: string;
  borderClass: string;
  titleClass: string;
}> = (() => {
  const eq = getLatitudeRingSpeed('Equator', 0);
  const tr = getLatitudeRingSpeed('Tropics', 23.44);
  const ac = getLatitudeRingSpeed('Antarctic Circle', -66.56);
  return [
    {
      id: 'equator',
      title: `EQUATOR (0°) · ${ANGULAR_SPEED_INFO.degPerHour}`,
      detail: `${Math.round(eq.kmh).toLocaleString()} km/h (${Math.round(eq.mph).toLocaleString()} mph) · ${eq.kmPerSec.toFixed(3)} km/s (${eq.miPerSec.toFixed(3)} mi/s)`,
      borderClass: 'border-amber-400/80',
      titleClass: 'text-amber-300',
    },
    {
      id: 'tropic',
      title: `TROPIC OF CAPRICORN (23.4°S) · ${ANGULAR_SPEED_INFO.degPerMin}`,
      detail: `${Math.round(tr.kmh).toLocaleString()} km/h (${Math.round(tr.mph).toLocaleString()} mph) · ${tr.kmPerMin.toFixed(1)} km/min`,
      borderClass: 'border-orange-400/80',
      titleClass: 'text-orange-300',
    },
    {
      id: 'antarctic',
      title: 'ANTARCTIC CIRCLE (66.6°S)',
      detail: `${Math.round(ac.kmh).toLocaleString()} km/h (${Math.round(ac.mph).toLocaleString()} mph) · ${ac.kmPerSec.toFixed(3)} km/s`,
      borderClass: 'border-sky-300/80',
      titleClass: 'text-sky-300',
    },
    {
      id: 'south-pole',
      title: 'SOUTH POLE (90°S) · 0 km/h (0 mph)',
      detail: `Spins in place: ${ANGULAR_SPEED_INFO.degPerHour} · ${ANGULAR_SPEED_INFO.degPerSec}`,
      borderClass: 'border-pink-400/80',
      titleClass: 'text-pink-300',
    },
  ];
})();

export function GlassGlobeView({ config, onUpdateConfig }: GlassGlobeViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GlassGlobeController | null>(null);
  const speedBadgeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [infragreenOn, setInfragreenOn] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [liveDay, setLiveDay] = useState(config.dayOfYear);
  const [liveHour, setLiveHour] = useState(config.utcHour);

  const handleSpeedLabelsProject = useCallback((labels: GlassSpeedLabelPos[]) => {
    for (let i = 0; i < labels.length; i++) {
      const l = labels[i];
      const el = speedBadgeRefs.current[l.id];
      if (!el) continue;
      if (l.visible) {
        el.style.opacity = '1';
        el.style.transform = `translate3d(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      } else {
        el.style.opacity = '0';
      }
    }
  }, []);

  const initialConfigRef = useRef(config);
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const ctrl = new GlassGlobeController(
      container,
      initialConfigRef.current,
      (doy, hour) => {
        setLiveDay(doy);
        setLiveHour(hour);
      },
      handleSpeedLabelsProject
    );
    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, [handleSpeedLabelsProject]);

  useEffect(() => {
    setLiveDay(config.dayOfYear);
    setLiveHour(config.utcHour);
    controllerRef.current?.applyConfig(config);
  }, [config]);

  const utcH = Math.floor(((liveHour % 24) + 24) % 24);
  const utcM = Math.floor((((liveHour % 1) + 1) % 1) * 60);
  const isNpcVortexView =
    config.mode === 'vortex' &&
    (config.cameraPreset === 'npc-antarctica' ||
      config.cameraPreset === 'npc-equator' ||
      config.cameraPreset === 'npc-cancer' ||
      config.cameraPreset === 'npc-capricorn');

  const npcTitleLabel =
    config.cameraPreset === 'npc-antarctica'
      ? 'Antarctica Ground (78°S)'
      : config.cameraPreset === 'npc-equator'
        ? 'Equator Ground (0°)'
        : config.cameraPreset === 'npc-cancer'
          ? 'Tropic of Cancer (23.4°N)'
          : config.cameraPreset === 'npc-capricorn'
            ? 'Tropic of Capricorn (23.4°S)'
            : null;

  const handleFaceTarget = (target: 'sun' | 'vortex') => {
    onUpdateConfig({ vortexLookTarget: target });
    controllerRef.current?.alignNpcLook(target);
  };

  return (
    <div className="relative w-full h-full bg-[#03060f] overflow-hidden">
      <div
        ref={mountRef}
        className="w-full h-full transition-[filter] duration-300"
        style={
          infragreenOn
            ? { filter: 'grayscale(1) sepia(1) hue-rotate(84deg) saturate(3.1) brightness(0.95) contrast(1.18)' }
            : undefined
        }
      />
      <InfragreenAtlasOverlay
        active={infragreenOn}
        label="INFRAGREEN · GLASS GLOBE PHOSPHOR"
        onOpenCompare={() => setCompareOpen(true)}
      />
      <ContinentElevation3DModal open={compareOpen} onClose={() => setCompareOpen(false)} />

      {/* Crisp Vector-Sharp Projected Speed Callouts over the Glass Globe */}
      <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
        {GLOBE_BADGE_SPECS.map((badge) => (
          <div
            key={badge.id}
            ref={(el) => {
              speedBadgeRefs.current[badge.id] = el;
            }}
            style={{ opacity: 0, willChange: 'transform, opacity' }}
            className={`absolute top-0 left-0 bg-[#060c18]/92 border ${badge.borderClass} rounded-md px-2.5 py-1.5 shadow-xl text-center whitespace-nowrap font-mono tabular-nums`}
          >
            <div className={`text-[10.5px] font-semibold tracking-wide leading-tight ${badge.titleClass}`}>
              {badge.title}
            </div>
            <div className="text-[10px] text-slate-100 leading-tight mt-0.5">
              {badge.detail}
            </div>
          </div>
        ))}
      </div>

      {/* Top-Left Compact Cosmic Speed Summary */}
      <div className="fixed top-[72px] left-5 z-20 pointer-events-none flex flex-col gap-1.5">
        <div className="bg-[#09101e]/92 border border-slate-700/70 rounded-lg px-3 py-2 text-[10.5px] font-mono tabular-nums text-slate-200 max-w-[330px]">
          <div className="text-[9.5px] uppercase tracking-wider text-sky-300 font-semibold mb-1">
            {config.mode === 'vortex'
              ? npcTitleLabel
                ? `Vortex Chase · ${npcTitleLabel}`
                : 'Helical Spacetime Vortex'
              : 'Transparent Earth · Antarctica Focus'}
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Equator spin</span>
            <span className="text-amber-300">1,674 km/h (1,040 mph)</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Earth orbit</span>
            <span className="text-sky-300">107,200 km/h (66,600 mph)</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Sun in Milky Way</span>
            <span className="text-orange-300">828,000 km/h (514,000 mph)</span>
          </div>
        </div>
        <div className="text-[10px] font-mono text-slate-400">
          {isNpcVortexView
            ? `${formatDayOfYear(liveDay)} · Earth spinning continuously beneath you · Drag 360° to look · Scroll to zoom`
            : `${formatDayOfYear(liveDay)} · ${String(utcH).padStart(2, '0')}:${String(utcM).padStart(2, '0')} UTC · Sun axis 7.25° · Earth tilt 23.4° · Prograde CCW`}
        </div>
      </div>

      {/* Right Collapsible Speeds & Cosmic Motion Panel */}
      <div
        className={`fixed top-4 right-4 z-20 ${
          panelOpen ? 'w-[295px]' : 'w-auto'
        } bg-[#09101e]/94 border border-slate-700/75 rounded-lg shadow-2xl overflow-hidden pointer-events-auto`}
      >
        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-[11px] font-medium text-slate-100 hover:bg-slate-800/60 cursor-pointer whitespace-nowrap"
        >
          <span className="flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-amber-400" />
            Rotation & Spacetime Speeds
          </span>
          {panelOpen ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>

        {panelOpen && (
          <div className="px-3 pb-3 pt-1 border-t border-slate-800 space-y-2.5 text-[10px] font-mono tabular-nums">
            <div className="bg-slate-900/70 border border-slate-800 rounded p-2">
              <div className="text-[9.5px] text-sky-300 font-semibold mb-0.5">
                Same Angular Speed Everywhere
              </div>
              <div className="text-slate-200 flex items-center justify-between">
                <span>{ANGULAR_SPEED_INFO.degPerHour}</span>
                <span>{ANGULAR_SPEED_INFO.degPerMin}</span>
                <span>{ANGULAR_SPEED_INFO.degPerSec}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              {GLASS_RING_SPEEDS.map((r) => {
                const color =
                  r.latDeg === 0
                    ? 'text-amber-300 border-amber-400/35'
                    : Math.abs(r.latDeg) < 30
                      ? 'text-orange-300 border-orange-400/30'
                      : Math.abs(r.latDeg) < 80
                        ? 'text-sky-300 border-sky-400/30'
                        : 'text-pink-300 border-pink-400/30';
                return (
                  <div key={r.label} className={`rounded border bg-slate-900/50 px-2 py-1.5 ${color}`}>
                    <div className="flex items-center justify-between font-semibold">
                      <span>{r.label}</span>
                      <span>{Math.round(r.kmh).toLocaleString()} km/h</span>
                    </div>
                    <div className="flex items-center justify-between text-[9.5px] text-slate-300 mt-0.5">
                      <span>{Math.round(r.mph).toLocaleString()} mph</span>
                      <span>{r.kmPerMin.toFixed(1)} km/min</span>
                      <span>
                        {r.kmPerSec.toFixed(3)} km/s ({r.miPerSec.toFixed(3)} mi/s)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-1.5 border-t border-slate-800 space-y-1">
              <div className="text-[9.5px] uppercase tracking-wider text-slate-400 font-semibold">
                Cosmic Motion (Through Spacetime)
              </div>
              <div className="flex items-center justify-between text-slate-200">
                <span className="text-slate-400">Earth around Sun</span>
                <span>
                  {COSMIC_SPEEDS.earthOrbitKms} km/s ({COSMIC_SPEEDS.earthOrbitMis} mi/s)
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-200">
                <span className="text-slate-400">Sun around galaxy</span>
                <span>
                  {COSMIC_SPEEDS.sunMilkyWayKms} km/s ({COSMIC_SPEEDS.sunMilkyWayMis} mi/s)
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-200">
                <span className="text-slate-400">vs. Cosmic Microwave</span>
                <span>{COSMIC_SPEEDS.cmbKmh.toLocaleString()} km/h</span>
              </div>
              <div className="text-[9.5px] text-slate-400 leading-snug pt-0.5 font-sans">
                Solid gold ring = Equator · Dotted orange = Tropics (±23.4°) · Dashed cyan = Polar Circles (±66.6°) · Dashed teal = Equinox Plane.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Focused Bottom Control Dock (div:nth-of-type(5)) */}
      <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-col items-center max-w-[97vw]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-0.5 flex items-center gap-1 px-2.5 py-0.5 rounded-t bg-[#09101e]/94 border border-b-0 border-slate-700/75 text-[9.5px] font-mono text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
        </button>

        {!dockCollapsed && (
          <div className="bg-[#09101e]/94 border border-slate-700/75 rounded-lg px-2.5 py-1.5 shadow-2xl flex flex-col gap-1.5">
            {/* Row 1: Prominent Stop/Play + Speed + Mode + Camera View Presets */}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateConfig({ isPlaying: !config.isPlaying })}
                className={`flex items-center gap-1.5 px-3.5 py-1 rounded-md text-xs font-semibold cursor-pointer shadow-lg border transition-colors whitespace-nowrap shrink-0 ${
                  config.isPlaying
                    ? 'bg-rose-500 hover:bg-rose-400 text-white border-rose-300/70'
                    : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-emerald-200/80'
                }`}
              >
                {config.isPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                {config.isPlaying ? 'Stop' : 'Play'}
              </button>

              <div className="flex items-center gap-0.5">
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp.val}
                    type="button"
                    onClick={() => onUpdateConfig({ speedScale: sp.val })}
                    className={`px-1.5 py-1 rounded text-[10px] font-mono cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                      config.speedScale === sp.val
                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-200 font-semibold'
                        : 'bg-slate-900 border-slate-700/60 text-slate-400 hover:text-white'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-0.5 p-0.5 rounded bg-slate-900/90 border border-slate-700/60">
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ mode: 'terminator' })}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    config.mode === 'terminator'
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  Terminator
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ mode: 'vortex' })}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    config.mode === 'vortex'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-amber-200 hover:text-white'
                  }`}
                >
                  <Orbit className="w-3 h-3" />
                  Vortex Chase
                </button>
              </div>

              <span className="flex items-center gap-1 text-[10px] font-mono text-slate-400 ml-0.5 whitespace-nowrap">
                <Compass className="w-3 h-3 text-cyan-400" />
              </span>
              {CAMERA_PRESETS.map((preset) => {
                const label =
                  preset.id === 'vortex-overview'
                    ? config.mode === 'vortex'
                      ? 'Overview'
                      : 'Globe'
                    : preset.label.replace('NPC · ', '');
                const active =
                  config.cameraPreset === preset.id ||
                  (preset.id === 'vortex-overview' && config.cameraPreset === 'globe-overview');
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateConfig({ cameraPreset: preset.id })}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-cyan-400 text-slate-950 border-cyan-300 font-semibold'
                        : 'bg-slate-900/90 border-slate-700/70 text-slate-300 hover:text-white hover:border-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}

              {isNpcVortexView && (
                <div className="flex items-center gap-0.5 p-0.5 rounded bg-slate-900 border border-amber-400/40">
                  <button
                    type="button"
                    onClick={() => handleFaceTarget('sun')}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      config.vortexLookTarget === 'sun'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-amber-200 hover:text-white'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    Face Sun
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFaceTarget('vortex')}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      config.vortexLookTarget === 'vortex'
                        ? 'bg-sky-400 text-slate-950 font-semibold'
                        : 'text-sky-200 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    Passed Vortex
                  </button>
                </div>
              )}
            </div>

            {/* Row 2: Seasons / Equinoxes + Globe & Vortex Layers */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 border-t border-slate-800/90">
              <div className="flex items-center gap-1">
                {SEASON_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => onUpdateConfig({ dayOfYear: p.doy })}
                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 transition-colors ${
                      Math.abs(config.dayOfYear - p.doy) < 8
                        ? 'bg-amber-400/20 border-amber-400/60 text-amber-200 font-semibold'
                        : 'bg-slate-900 border-slate-700/60 text-slate-300 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1">
                <span className="flex items-center gap-0.5 text-[9.5px] font-mono text-slate-400 ml-1 whitespace-nowrap">
                  <Layers className="w-3 h-3 text-amber-400" />
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ showEquinoxPlane: !config.showEquinoxPlane })}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                    config.showEquinoxPlane
                      ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                      : 'bg-slate-900 border-slate-700/60 text-slate-400'
                  }`}
                >
                  Equinox Plane
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ showEquator: !config.showEquator })}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                    config.showEquator
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'bg-slate-900 border-slate-700/60 text-slate-400'
                  }`}
                >
                  Equator
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ showTropics: !config.showTropics })}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                    config.showTropics
                      ? 'bg-orange-500/20 border-orange-400/60 text-orange-200'
                      : 'bg-slate-900 border-slate-700/60 text-slate-400'
                  }`}
                >
                  Tropics
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ showPolarCircles: !config.showPolarCircles })}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                    config.showPolarCircles
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-slate-900 border-slate-700/60 text-slate-400'
                  }`}
                >
                  Polar
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ showConstellations: !config.showConstellations })}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                    config.showConstellations
                      ? 'bg-indigo-500/25 border-indigo-400/60 text-indigo-200'
                      : 'bg-slate-900 border-slate-700/60 text-slate-400'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  Stars
                </button>
                <button
                  type="button"
                  onClick={() => setInfragreenOn((v) => !v)}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold cursor-pointer border whitespace-nowrap shrink-0 transition-colors ${
                    infragreenOn
                      ? 'bg-emerald-400 border-emerald-200 text-[#021a0e]'
                      : 'bg-emerald-950/75 border-emerald-500/45 text-emerald-300 hover:bg-emerald-900/75'
                  }`}
                  title="Toggle InfraGreen phosphor overlay"
                >
                  <Eye className="w-2.5 h-2.5" />
                  InfraGreen
                </button>

                {config.mode === 'vortex' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onUpdateConfig({ showVortexFunnel: !config.showVortexFunnel })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                        config.showVortexFunnel
                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                          : 'bg-slate-900 border-slate-700/60 text-slate-400'
                      }`}
                    >
                      Funnel
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateConfig({ showVortexHelix: !config.showVortexHelix })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                        config.showVortexHelix
                          ? 'bg-yellow-500/20 border-yellow-400/60 text-yellow-200'
                          : 'bg-slate-900 border-slate-700/60 text-slate-400'
                      }`}
                    >
                      Helix
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onUpdateConfig({ showSpeedLabels: !config.showSpeedLabels })}
                      className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                        config.showSpeedLabels
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                          : 'bg-slate-900 border-slate-700/60 text-slate-400'
                      }`}
                    >
                      <Tag className="w-2.5 h-2.5" />
                      Tags
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateConfig({ showSunRays: !config.showSunRays })}
                      className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono cursor-pointer border whitespace-nowrap shrink-0 ${
                        config.showSunRays
                          ? 'bg-yellow-500/20 border-yellow-400/60 text-yellow-200'
                          : 'bg-slate-900 border-slate-700/60 text-slate-400'
                      }`}
                    >
                      <Sun className="w-2.5 h-2.5" />
                      Rays
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
