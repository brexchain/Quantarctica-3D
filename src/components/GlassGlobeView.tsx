import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Gauge, Globe, Orbit, Pause, Play, Sparkles, Sun, Tag } from 'lucide-react';
import {
  ANGULAR_SPEED_INFO,
  COSMIC_SPEEDS,
  GLASS_RING_SPEEDS,
  getLatitudeRingSpeed,
} from '../data/polarStories';
import { GlassGlobeController, type GlassSpeedLabelPos } from '../scene/glassGlobeScene';
import type { GlassGlobeConfig } from '../types';

interface GlassGlobeViewProps {
  config: GlassGlobeConfig;
  onUpdateConfig: (patch: Partial<GlassGlobeConfig>) => void;
}

const SEASON_PRESETS = [
  { label: 'Dec 21 · S. Summer', doy: 355 },
  { label: 'Mar 20 · Equinox', doy: 79 },
  { label: 'Jun 21 · S. Winter', doy: 172 },
  { label: 'Sep 22 · Equinox', doy: 265 },
];

const SPEED_OPTIONS = [
  { label: '0.5×', val: 0.5 },
  { label: '1×', val: 1 },
  { label: '3×', val: 3 },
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
  const [panelOpen, setPanelOpen] = useState(true);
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

  return (
    <div className="relative w-full h-full bg-[#03060f] overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />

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

      {/* Top-Left Compact Cosmic Speed Summary Pill */}
      <div className="fixed top-[72px] left-5 z-20 pointer-events-none flex flex-col gap-1.5">
        <div className="bg-[#09101e]/92 border border-slate-700/70 rounded-lg px-3 py-2 text-[10.5px] font-mono tabular-nums text-slate-200 max-w-[330px]">
          <div className="text-[9.5px] uppercase tracking-wider text-sky-300 font-semibold mb-1">
            {config.mode === 'vortex' ? 'Helical Spacetime Vortex' : 'Transparent Earth · Antarctica Focus'}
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
          {formatDayOfYear(liveDay)} · {String(utcH).padStart(2, '0')}:{String(utcM).padStart(2, '0')} UTC · Drag to inspect constellations through glass Earth
        </div>
      </div>

      {/* Right Collapsible Speeds & Cosmic Motion Panel */}
      <div className="fixed top-4 right-4 z-20 w-[300px] bg-[#09101e]/94 border border-slate-700/75 rounded-lg shadow-2xl overflow-hidden pointer-events-auto">
        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 text-[11px] font-medium text-slate-100 hover:bg-slate-800/60 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-amber-400" />
            Rotation & Spacetime Speeds
          </span>
          {panelOpen ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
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
                Solid gold ring = Equator · Dotted orange = Tropics (±23.4°) · Dashed cyan = Polar Circles (±66.6°) · Bright blue ring = Day/Night Terminator.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Compact Control Dock */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto bg-[#09101e]/94 border border-slate-700/75 rounded-lg px-3 py-2 shadow-2xl flex flex-wrap items-center gap-2.5 max-w-[94vw]">
        {/* Mode Switcher: Orbit Terminator vs Vortex Chase */}
        <div className="flex items-center gap-0.5 p-0.5 rounded bg-slate-900/90 border border-slate-700/60">
          <button
            type="button"
            onClick={() => onUpdateConfig({ mode: 'terminator' })}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
              config.mode === 'terminator'
                ? 'bg-sky-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Orbit Terminator
          </button>
          <button
            type="button"
            onClick={() => onUpdateConfig({ mode: 'vortex' })}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
              config.mode === 'vortex'
                ? 'bg-amber-400 text-slate-950'
                : 'text-amber-200 hover:text-white'
            }`}
          >
            <Orbit className="w-3.5 h-3.5" />
            Vortex Chase
          </button>
        </div>

        {/* Play / Pause & Speed */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdateConfig({ isPlaying: !config.isPlaying })}
            className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-[11px] cursor-pointer"
          >
            {config.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {config.isPlaying ? 'Pause' : 'Play'}
          </button>
          {SPEED_OPTIONS.map((sp) => (
            <button
              key={sp.val}
              type="button"
              onClick={() => onUpdateConfig({ speedScale: sp.val })}
              className={`px-1.5 py-1 rounded text-[10px] font-mono cursor-pointer border transition-colors ${
                config.speedScale === sp.val
                  ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                  : 'bg-slate-900 border-slate-700/60 text-slate-400 hover:text-white'
              }`}
            >
              {sp.label}
            </button>
          ))}
        </div>

        {config.mode === 'terminator' && (
          <>
            {/* Season Presets */}
            <div className="flex items-center gap-1">
              {SEASON_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onUpdateConfig({ dayOfYear: p.doy })}
                  className={`px-2 py-1 rounded text-[10px] font-mono cursor-pointer border whitespace-nowrap transition-colors ${
                    Math.abs(config.dayOfYear - p.doy) < 8
                      ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                      : 'bg-slate-900 border-slate-700/60 text-slate-300 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Day of year slider */}
            <label className="flex items-center gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="text-slate-400">Day</span>
              <input
                type="range"
                min={1}
                max={365}
                value={Math.round(config.dayOfYear)}
                onChange={(e) => onUpdateConfig({ dayOfYear: Number(e.target.value) })}
                className="w-24 accent-sky-400 cursor-pointer"
              />
            </label>
          </>
        )}

        {/* Overlay toggles */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdateConfig({ showConstellations: !config.showConstellations })}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono cursor-pointer border ${
              config.showConstellations
                ? 'bg-indigo-500/25 border-indigo-400/60 text-indigo-200'
                : 'bg-slate-900 border-slate-700/60 text-slate-400'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            Stars
          </button>
          {config.mode === 'terminator' && (
            <>
              <button
                type="button"
                onClick={() => onUpdateConfig({ showSpeedLabels: !config.showSpeedLabels })}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono cursor-pointer border ${
                  config.showSpeedLabels
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                    : 'bg-slate-900 border-slate-700/60 text-slate-400'
                }`}
              >
                <Tag className="w-3 h-3" />
                Speed Tags
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ showSunRays: !config.showSunRays })}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono cursor-pointer border ${
                  config.showSunRays
                    ? 'bg-yellow-500/20 border-yellow-400/60 text-yellow-200'
                    : 'bg-slate-900 border-slate-700/60 text-slate-400'
                }`}
              >
                <Sun className="w-3 h-3" />
                Rays
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
