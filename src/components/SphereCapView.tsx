import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import { isCompactViewport } from '../utils/fullscreen';
import { ContinentElevation3DModal } from './ContinentElevation3DModal';
import { InfragreenAtlasOverlay } from './InfragreenAtlasOverlay';
import { EARTH_OBLIQUITY_DEG, getTodayDayOfYear } from '../data/astronomy';
import { NPC_LOCATIONS } from '../data/southernContinents';
import {
  SphereCapSceneController,
  type NpcSkyTelemetry,
  type SphereLabel,
} from '../scene/sphereCapScene';
import type { GlobeConfig, GlobeViewLevel } from '../types';

interface SphereCapViewProps {
  config: GlobeConfig;
  onUpdateConfig: (patch: Partial<GlobeConfig>) => void;
}

const ALT_LEVELS: Array<{ id: GlobeViewLevel; label: string; hint: string }> = [
  { id: 'overview', label: 'Space Overview', hint: 'Whole cap' },
  { id: 'alt-50km', label: '50 km', hint: 'Stratosphere' },
  { id: 'alt-10km', label: '10 km', hint: 'Airliner' },
  { id: 'npc-ground', label: 'NPC Ground', hint: '2 m horizon' },
];

export function SphereCapView({ config, onUpdateConfig }: SphereCapViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SphereCapSceneController | null>(null);
  const [labels, setLabels] = useState<SphereLabel[]>([]);
  const [tel, setTel] = useState<NpcSkyTelemetry | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(() => isCompactViewport());
  const [telemetryOpen, setTelemetryOpen] = useState(() => !isCompactViewport());
  const [compareOpen, setCompareOpen] = useState(false);

  const handleTimeTick = useCallback(
    (dayOfYear: number, utcHour: number) => {
      onUpdateConfig({ dayOfYear, utcHour });
    },
    [onUpdateConfig]
  );

  const handlePickLocation = useCallback(
    (lat: number, lon: number) => {
      onUpdateConfig({ customLat: lat, customLon: lon });
    },
    [onUpdateConfig]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const controller = new SphereCapSceneController(container, config, {
      onTimeTick: handleTimeTick,
      onTelemetry: (t) => setTel(t),
      onLabelsProject: (ls) => setLabels(ls),
      onPickLocation: handlePickLocation,
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // Mount once; updates flow through applyConfig
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.applyConfig(config);
  }, [config]);

  const skyBadgeColor =
    tel?.skyState === 'Midnight Sun (24h)'
      ? 'text-amber-300'
      : tel?.skyState === 'Polar Night (24h)'
        ? 'text-sky-400'
        : tel?.skyState === 'Daylight'
          ? 'text-amber-200'
          : tel?.skyState === 'Civil Twilight'
            ? 'text-orange-300'
            : 'text-slate-400';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#050914]">
      <div ref={mountRef} className="w-full h-full" />
      <InfragreenAtlasOverlay
        active={Boolean(config.infragreenMode)}
        label="INFRAGREEN · SOUTHERN CAP PHOSPHOR"
        onOpenCompare={() => setCompareOpen(true)}
      />
      <ContinentElevation3DModal open={compareOpen} onClose={() => setCompareOpen(false)} />

      {/* Crisp Projected True-Sphere Labels */}
      <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
        {labels.map((lb) => {
          if (!lb.visible) return null;
          const cls =
            lb.tier === 'continent'
              ? 'text-[11px] font-semibold tracking-[0.2em] text-slate-100/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]'
              : lb.tier === 'country'
                ? 'text-[10px] font-semibold tracking-[0.14em] text-amber-200/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]'
                : lb.tier === 'npc'
                  ? 'text-[10px] font-mono font-semibold text-slate-950 bg-amber-400 px-1.5 py-0.5 rounded shadow'
                  : lb.tier === 'city'
                    ? 'text-[9.5px] font-mono text-amber-100 bg-[#0b1322]/85 border border-amber-400/40 px-1.5 py-0.5 rounded'
                    : 'text-[9px] italic font-mono text-sky-200/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]';
          return (
            <div
              key={lb.id}
              style={{
                transform: `translate3d(${lb.x.toFixed(1)}px, ${lb.y.toFixed(1)}px, 0) translate(-50%, -100%)`,
              }}
              className={`absolute top-0 left-0 whitespace-nowrap ${cls}`}
            >
              {lb.text}
            </div>
          );
        })}
      </div>

      {/* Top-Left Live NPC Local Sky & Fixed-Sun Telemetry (Optional toggle on mobile) */}
      {tel && !telemetryOpen && (
        <button
          type="button"
          onClick={() => setTelemetryOpen(true)}
          className="fixed top-[108px] sm:top-16 right-2 sm:right-5 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#080f1d]/92 border border-slate-700/80 text-[11px] font-medium text-amber-200 hover:text-white hover:border-amber-400/60 shadow-lg cursor-pointer"
        >
          <Sun className="w-3.5 h-3.5 text-amber-400" />
          <span>Sky Info</span>
        </button>
      )}
      {tel && telemetryOpen && (
        <div className="fixed top-[108px] sm:top-16 left-2 sm:left-5 z-20 w-[min(308px,calc(100vw-1rem))] max-h-[62vh] overflow-y-auto bg-[#080f1d]/94 border border-slate-700/75 rounded-lg p-3 shadow-2xl">
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{tel.locationName}</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                {Math.abs(tel.lat).toFixed(1)}°S · {Math.abs(tel.lon).toFixed(1)}°
                {tel.lon >= 0 ? 'E' : 'W'} · {tel.dateLabel}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Sun className="w-4 h-4 text-amber-300 shrink-0" />
              <button
                type="button"
                onClick={() => setTelemetryOpen(false)}
                aria-label="Hide sky info"
                className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 text-[10.5px]">
            <div>
              <div className="text-slate-400">Local solar time</div>
              <div className="font-mono tabular-nums text-slate-100 font-semibold text-xs">
                {tel.localSolarTime}
              </div>
              <div className={`text-[10px] font-medium ${skyBadgeColor}`}>{tel.skyState}</div>
            </div>
            <div>
              <div className="text-slate-400 flex items-center gap-1">
                <Compass className="w-3 h-3 text-sky-400" />
                Sun in sky
              </div>
              <div className="font-mono tabular-nums text-amber-300 font-semibold text-xs">
                {tel.solarElevDeg >= 0 ? '+' : ''}
                {tel.solarElevDeg.toFixed(1)}° elev
              </div>
              <div className="font-mono text-[10px] text-slate-300">Azimuth {tel.solarAzimuthLabel}</div>
            </div>
            <div>
              <div className="text-slate-400">Sun distance</div>
              <div className="font-mono tabular-nums text-slate-100">
                {(tel.distanceKm / 1_000_000).toFixed(2)}M km
              </div>
              <div className="font-mono text-[9.5px] text-amber-300/90">
                +{tel.deltaFromPerihelionThousandKm.toLocaleString()} thousand km vs Jan 3
              </div>
            </div>
            <div>
              <div className="text-slate-400">Hemisphere season</div>
              <div className="font-mono text-amber-200 text-[10.5px]">South: {tel.seasonSouth}</div>
              <div className="font-mono text-sky-300 text-[10px]">North: {tel.seasonNorth}</div>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-slate-800 text-[10px] text-slate-400 flex items-center gap-1.5">
            <Eye className="w-3 h-3 text-sky-300 shrink-0" />
            <span>
              {config.viewLevel === 'overview'
                ? 'Click anywhere on the curved ball to move the NPC.'
                : 'Drag to look around your spinning sky horizon.'}
            </span>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div
        className={`fixed bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 ease-out w-[min(980px,96vw)] pointer-events-none ${
          dockCollapsed ? 'translate-y-[calc(100%-28px)]' : 'translate-y-0'
        }`}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((p) => !p)}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#080f1d]/95 border border-b-0 border-slate-700/75 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap shadow-lg"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show sphere controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide sphere controls
            </>
          )}
        </button>

        <div className="pointer-events-auto w-full max-h-[44vh] overflow-y-auto bg-[#080f1d]/96 border border-slate-700/75 rounded-lg shadow-2xl px-3.5 py-2.5 space-y-2.5">
          {/* Row 1: Altitude View Level + Play/Pause Spin */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[11px] text-slate-400 mr-1">Altitude</span>
              {ALT_LEVELS.map((lv) => (
                <button
                  key={lv.id}
                  type="button"
                  onClick={() => onUpdateConfig({ viewLevel: lv.id })}
                  title={lv.hint}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    config.viewLevel === lv.id
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-800/80 text-slate-300 hover:text-white'
                  }`}
                >
                  {lv.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateConfig({ infragreenMode: !config.infragreenMode })}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer whitespace-nowrap transition-all active:scale-95 ${
                  config.infragreenMode
                    ? 'bg-emerald-400 text-[#021a0e] border-emerald-200 shadow-md shadow-emerald-500/35'
                    : 'bg-emerald-950/75 hover:bg-emerald-900/75 text-emerald-300 border-emerald-500/45'
                }`}
                title="Toggle InfraGreen phosphor globe view"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>InfraGreen</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ isPlaying: !config.isPlaying })}
                className={`flex items-center gap-1.5 px-3.5 py-1 rounded-md text-[11px] font-bold shadow-md border cursor-pointer whitespace-nowrap transition-all active:scale-95 ${
                  config.isPlaying
                    ? 'bg-rose-500 hover:bg-rose-400 text-white border-rose-300 shadow-rose-500/30'
                    : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-emerald-200 shadow-emerald-500/30'
                }`}
              >
                {config.isPlaying ? (
                  <>
                    <Pause className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Row 2: Place NPC, Day/Season, Axial Tilt */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div className="flex flex-col gap-1">
              <span className="text-[10.5px] text-slate-400">Place NPC observer</span>
              <select
                value={typeof config.customLat === 'number' ? 'custom' : config.npcId}
                onChange={(e) => {
                  if (e.target.value === 'custom') return;
                  onUpdateConfig({ npcId: e.target.value, customLat: undefined, customLon: undefined });
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
              >
                {typeof config.customLat === 'number' && (
                  <option value="custom">
                    Custom ({Math.abs(config.customLat).toFixed(1)}°S, {Math.abs(config.customLon ?? 0).toFixed(1)}°{(config.customLon ?? 0) >= 0 ? 'E' : 'W'})
                  </option>
                )}
                {NPC_LOCATIONS.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.shortName} · {loc.region} ({Math.abs(loc.lat).toFixed(0)}°S)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-slate-400">Season (day {Math.round(config.dayOfYear)})</span>
                <span className="font-mono text-amber-300">{tel?.dateLabel || '—'}</span>
              </div>
              <input
                type="range"
                min={1}
                max={365}
                step={1}
                value={Math.round(config.dayOfYear)}
                onChange={(e) => onUpdateConfig({ dayOfYear: Number(e.target.value) })}
                className="polar-slider w-full"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-slate-400">Axis tilt (Earth ≈ 23.44°)</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono tabular-nums text-sky-300">
                    {config.axialTiltDeg.toFixed(2)}°
                  </span>
                  {Math.abs(config.axialTiltDeg - EARTH_OBLIQUITY_DEG) > 0.1 && (
                    <button
                      type="button"
                      onClick={() => onUpdateConfig({ axialTiltDeg: EARTH_OBLIQUITY_DEG })}
                      title="Reset to 23.44°"
                      className="text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                step={0.2}
                value={config.axialTiltDeg}
                onChange={(e) => onUpdateConfig({ axialTiltDeg: Number(e.target.value) })}
                className="polar-slider w-full"
              />
            </div>
          </div>

          {/* Row 3: Quick Season Jumps & Visual Toggles */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-800/80">
            <div className="flex items-center gap-1 flex-wrap">
              {[
                { day: 355, label: 'Dec 21 · South Summer (24h Sun)' },
                { day: 79, label: 'Mar 20 · Equinox' },
                { day: 172, label: 'Jun 21 · South Winter (Polar Night)' },
                { day: 3, label: 'Jan 3 · Perihelion' },
                { day: 185, label: 'Jul 4 · Aphelion' },
              ].map((b) => (
                <button
                  key={b.day}
                  type="button"
                  onClick={() => onUpdateConfig({ dayOfYear: b.day })}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer whitespace-nowrap ${
                    Math.abs(config.dayOfYear - b.day) <= 3
                      ? 'bg-slate-200 text-slate-950 border-white'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {b.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onUpdateConfig({ dayOfYear: getTodayDayOfYear() })}
                className="px-2 py-0.5 rounded text-[10px] font-mono text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Today
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateConfig({ showSunPath: !config.showSunPath })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.showSunPath
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-transparent border-slate-800 text-slate-500'
                }`}
              >
                24h Sun Path
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ showRings: !config.showRings })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.showRings
                    ? 'bg-slate-800 border-slate-500 text-slate-100'
                    : 'bg-transparent border-slate-800 text-slate-500'
                }`}
              >
                50°S & Polar Rings
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ showRays: !config.showRays })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.showRays
                    ? 'bg-slate-800 border-slate-500 text-slate-100'
                    : 'bg-transparent border-slate-800 text-slate-500'
                }`}
              >
                Sun Rays
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
