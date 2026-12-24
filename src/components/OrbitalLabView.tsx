import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import {
  APHELION_KM,
  EARTH_OBLIQUITY_DEG,
  MOON_ORBIT_INCLINATION_DEG,
  PERIHELION_KM,
  SEASON_MILESTONES,
  computeDaylightHours,
  computeNoonElevationDeg,
  computeOrbitalState,
  formatDaylight,
  getTodayDayOfYear,
} from '../data/astronomy';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import { OrbitalSceneController, type OrbitalLabel } from '../scene/orbitalScene';
import type { OrbitalCameraPreset, OrbitalConfig } from '../types';
import { isCompactViewport } from '../utils/fullscreen';

interface OrbitalLabViewProps {
  config: OrbitalConfig;
  onUpdateConfig: (patch: Partial<OrbitalConfig>) => void;
}

const CAMERA_BTNS: Array<{ id: OrbitalCameraPreset; label: string }> = [
  { id: 'overview', label: 'Orbit Overview' },
  { id: 'spacetime-well', label: 'Spacetime & Lensing' },
  { id: 'earth-closeup', label: 'Earth Close-Up' },
  { id: 'south-pole', label: 'South Pole' },
  { id: 'north-pole', label: 'North Pole' },
  { id: 'ecliptic-side', label: 'Side Tilt View' },
];

export function OrbitalLabView({ config, onUpdateConfig }: OrbitalLabViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<OrbitalSceneController | null>(null);
  const [labels, setLabels] = useState<OrbitalLabel[]>([]);
  const [dockCollapsed, setDockCollapsed] = useState(() => isCompactViewport());
  const [guideOpen, setGuideOpen] = useState(() => !isCompactViewport());
  const [telemetryOpen, setTelemetryOpen] = useState(() => !isCompactViewport());
  const [guideTab, setGuideTab] = useState<'daylight' | 'why'>('why');

  const handleLabelsProject = useCallback((next: OrbitalLabel[]) => {
    setLabels(next);
  }, []);

  const handleTimeTick = useCallback(
    (dayOfYear: number, utcHour: number) => {
      onUpdateConfig({ dayOfYear, utcHour });
    },
    [onUpdateConfig]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const controller = new OrbitalSceneController(container, config, {
      onTimeTick: handleTimeTick,
      onLabelsProject: handleLabelsProject,
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // Mount once; config updates propagate via applyConfig below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.applyConfig(config);
  }, [config]);

  const orb = useMemo(
    () => computeOrbitalState(config.dayOfYear, config.utcHour, config.axialTiltDeg),
    [config.dayOfYear, config.utcHour, config.axialTiltDeg]
  );

  const focusStation = useMemo(
    () =>
      RESEARCH_STATIONS.find((s) => s.id === config.focusStationId) ||
      RESEARCH_STATIONS.find((s) => s.id === 'union-glacier') ||
      RESEARCH_STATIONS[0],
    [config.focusStationId]
  );

  const daylightRows = useMemo(() => {
    const rows = [
      { label: 'South Pole', lat: -90 },
      { label: focusStation.shortName, lat: focusStation.lat },
      { label: 'Cape Town', lat: -33.92 },
      { label: 'Equator', lat: 0 },
      { label: 'London', lat: 51.5 },
      { label: 'North Pole', lat: 90 },
    ];
    return rows.map((r) => ({
      ...r,
      hours: computeDaylightHours(r.lat, orb.declinationDeg),
      noonElev: computeNoonElevationDeg(r.lat, orb.declinationDeg),
    }));
  }, [focusStation, orb.declinationDeg]);

  const northElev = computeNoonElevationDeg(48, orb.declinationDeg);
  const southElev = computeNoonElevationDeg(-70, orb.declinationDeg);
  const northIrr = Math.sin((northElev * Math.PI) / 180) * 100;
  const southIrr = Math.sin((southElev * Math.PI) / 180) * 100;
  const diffThousandKm = Math.round((APHELION_KM - PERIHELION_KM) / 1000);
  const currentDeltaThousandKm = Math.round(orb.deltaFromPerihelionKm / 1000);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#04070e]">
      <div ref={mountRef} className="w-full h-full" />

      {/* Projected 3D Labels */}
      <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
        {labels.map((lb) => {
          if (!lb.visible) return null;
          const cls =
            lb.tone === 'sun'
              ? 'text-[10.5px] font-mono font-semibold text-amber-200 bg-[#1a1205]/85 border border-amber-400/50 px-1.5 py-0.5 rounded'
              : lb.tone === 'earth'
                ? 'text-[10.5px] font-mono font-semibold text-sky-200 bg-[#07111e]/85 border border-sky-400/40 px-1.5 py-0.5 rounded'
                : lb.tone === 'pole'
                  ? 'text-[9.5px] font-mono text-amber-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                  : lb.tone === 'city'
                    ? 'text-[9.5px] font-mono font-medium text-emerald-200 bg-[#051512]/88 border border-emerald-400/45 px-1.5 py-0.5 rounded'
                    : 'text-[9.5px] font-mono text-slate-300 bg-[#070d19]/80 px-1.5 py-0.5 rounded border border-slate-700/60';
          return (
            <div
              key={lb.id}
              style={{ transform: `translate3d(${lb.x.toFixed(1)}px, ${lb.y.toFixed(1)}px, 0) translate(-50%, -100%)` }}
              className={`absolute top-0 left-0 whitespace-nowrap ${cls}`}
            >
              {lb.text}
            </div>
          );
        })}
      </div>

      {/* Optional Side Toggle Pills (shown whenever Telemetry or Guide is closed) */}
      {(!telemetryOpen || !guideOpen) && (
        <div className="fixed top-[108px] sm:top-16 right-2 sm:right-5 z-20 flex flex-col items-end gap-1.5">
          {!telemetryOpen && (
            <button
              type="button"
              onClick={() => setTelemetryOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#080f1d]/92 border border-slate-700/80 text-[11px] font-medium text-amber-200 hover:text-white hover:border-amber-400/60 shadow-lg cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>Orbit Info</span>
            </button>
          )}
          {!guideOpen && (
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#080f1d]/92 border border-slate-700/80 text-[11px] font-medium text-sky-200 hover:text-white hover:border-sky-400/60 shadow-lg cursor-pointer"
            >
              <Info className="w-3.5 h-3.5 text-sky-400" />
              <span>Why Seasons</span>
            </button>
          )}
        </div>
      )}

      {/* Top-Left Live Astronomical Telemetry Readout */}
      {telemetryOpen && (
        <div className="fixed top-[108px] sm:top-16 left-2 sm:left-5 z-20 w-[min(305px,calc(100vw-1rem))] max-h-[60vh] overflow-y-auto bg-[#080f1d]/94 border border-slate-700/75 rounded-lg p-3 shadow-2xl pointer-events-auto">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-50 font-mono tabular-nums truncate">
                {orb.dateLabel} · {String(Math.floor(config.utcHour)).padStart(2, '0')}:
                {String(Math.floor((config.utcHour % 1) * 60)).padStart(2, '0')} UTC
              </div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                North: <span className="text-sky-300 font-medium">{orb.northSeason}</span> · South:{' '}
                <span className="text-amber-300 font-medium">{orb.southSeason}</span>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Sun className="w-4 h-4 text-amber-300 shrink-0" />
              <button
                type="button"
                onClick={() => setTelemetryOpen(false)}
                aria-label="Hide orbit telemetry"
                className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 text-[10.5px]">
          <div>
            <div className="text-slate-400">Sun distance</div>
            <div className="font-mono tabular-nums text-slate-100 font-medium">
              {(orb.distanceKm / 1_000_000).toFixed(2)}M km
            </div>
            <div className="font-mono tabular-nums text-[9.5px] text-amber-300/90">
              +{currentDeltaThousandKm.toLocaleString()} thousand km vs Jan 3
            </div>
          </div>
          <div>
            <div className="text-slate-400">Solar energy (distance)</div>
            <div className="font-mono tabular-nums text-slate-100 font-medium">
              {orb.relativeIrradiancePct.toFixed(1)}% of max
            </div>
            <div className="font-mono tabular-nums text-[9.5px] text-slate-400">
              {orb.irradianceVsMeanPct >= 0 ? '+' : ''}
              {orb.irradianceVsMeanPct.toFixed(1)}% vs mean
            </div>
          </div>
          <div>
            <div className="text-slate-400">Subsolar latitude</div>
            <div className="font-mono tabular-nums text-slate-100 font-medium">
              {Math.abs(orb.declinationDeg).toFixed(1)}°
              {orb.declinationDeg >= 0 ? 'N' : 'S'}
            </div>
            <div className="text-[9.5px] text-slate-400">Tilt: {config.axialTiltDeg.toFixed(2)}°</div>
          </div>
          <div>
            <div className="text-slate-400 flex items-center gap-1">
              <Moon className="w-3 h-3 text-blue-300" />
              Moon phase
            </div>
            <div className="font-mono tabular-nums text-slate-100 font-medium truncate">
              {orb.moonPhaseName}
            </div>
            <div className="font-mono tabular-nums text-[9.5px] text-slate-400">
              {Math.round(orb.moonIlluminationPct)}% lit · {MOON_ORBIT_INCLINATION_DEG}° orbit
            </div>
          </div>
        </div>
        {orb.milestoneLabel && (
          <div className="mt-2 pt-1.5 border-t border-slate-800 text-[10px] font-mono text-amber-200">
            Milestone: {orb.milestoneLabel}
          </div>
        )}
        </div>
      )}

      {/* Right Collapsible Explainer & Daylight Drawer */}
      {guideOpen && (
        <aside className="fixed top-[108px] sm:top-16 right-2 sm:right-5 z-20 w-[min(338px,calc(100vw-1rem))] max-h-[calc(100dvh-160px)] sm:max-h-[calc(100vh-195px)] flex flex-col bg-[#080f1d]/95 border border-slate-700/75 rounded-lg shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setGuideTab('why')}
                className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  guideTab === 'why'
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                Why Winter Is Closer
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('daylight')}
                className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  guideTab === 'daylight'
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                Daylight & Angles
              </button>
            </div>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              aria-label="Close guide"
              className="text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3 overflow-y-auto space-y-3 text-[11.5px] leading-relaxed text-slate-300">
            {guideTab === 'why' ? (
              <>
                <div>
                  <h3 className="text-xs font-semibold text-slate-100 mb-1">
                    1. How much farther is the Sun in summer?
                  </h3>
                  <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[10.5px] bg-slate-900/80 border border-slate-800 rounded p-2">
                    <div>
                      <div className="text-amber-300">Jan 3 · Perihelion</div>
                      <div className="text-slate-100 font-semibold">147,098,074 km</div>
                      <div className="text-[9.5px] text-slate-400">N. Winter · S. Summer</div>
                    </div>
                    <div>
                      <div className="text-sky-300">Jul 4 · Aphelion</div>
                      <div className="text-slate-100 font-semibold">152,097,701 km</div>
                      <div className="text-[9.5px] text-slate-400">N. Summer · S. Winter</div>
                    </div>
                  </div>
                  <p className="mt-1.5 text-slate-300">
                    The Sun is{' '}
                    <span className="font-mono text-amber-200 font-semibold">
                      {diffThousandKm.toLocaleString()} thousand km
                    </span>{' '}
                    (~5.0 million km, or 3.3%) <strong className="text-slate-100">farther away</strong> in
                    July than in January. Because sunlight fades with distance squared, that only cuts
                    solar energy by <span className="font-mono text-sky-200">~6.9%</span>.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-100 mb-1">
                    2. Why is Northern winter freezing when closer?
                  </h3>
                  <p>
                    Earth’s <span className="font-mono text-sky-200">23.44°</span> axial tilt stays fixed
                    pointing toward Polaris. In January, the <strong className="text-slate-100">South Pole</strong>{' '}
                    leans toward the Sun (giving Antarctica 24-hour daylight), while the{' '}
                    <strong className="text-slate-100">North</strong> leans away so rays hit at a low
                    angle with short days. Tilt swings energy per m² by{' '}
                    <span className="font-mono text-amber-200">300–400%</span>—overwhelming the tiny{' '}
                    <span className="font-mono">6.9%</span> distance change!
                  </p>
                  <p className="mt-1 text-[10.5px] text-sky-300/90">
                    Try dragging the Axial Tilt slider below to 0° and watch polar day & night vanish.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-100 mb-1.5">
                    3. Why is Northern summer hotter than Southern summer?
                  </h3>
                  <div className="space-y-1.5 text-[10.5px]">
                    <div>
                      <div className="flex justify-between font-mono mb-0.5">
                        <span className="text-slate-200">North Hemisphere</span>
                        <span className="text-amber-300">39% Land · 61% Ocean</span>
                      </div>
                      <div className="w-full h-2 rounded overflow-hidden flex bg-slate-800">
                        <div className="bg-amber-400/90 h-full" style={{ width: '39%' }} />
                        <div className="bg-sky-500/75 h-full" style={{ width: '61%' }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between font-mono mb-0.5">
                        <span className="text-slate-200">South Hemisphere</span>
                        <span className="text-sky-300">19% Land · 81% Ocean</span>
                      </div>
                      <div className="w-full h-2 rounded overflow-hidden flex bg-slate-800">
                        <div className="bg-amber-400/90 h-full" style={{ width: '19%' }} />
                        <div className="bg-sky-500/75 h-full" style={{ width: '81%' }} />
                      </div>
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1 text-[11px] text-slate-300 list-disc pl-4">
                    <li>
                      <strong className="text-slate-100">Land heats faster than ocean:</strong> Massive
                      Eurasia & North America reach extreme summer heat, while the South’s 81% ocean
                      absorbs and buffers heat.
                    </li>
                    <li>
                      <strong className="text-slate-100">Ice albedo & altitude:</strong> Antarctica
                      reflects ~85% of sunlight and averages ~2,300 m high (~15°C colder).
                    </li>
                    <li>
                      <strong className="text-slate-100">Longer Northern summer:</strong> Earth orbits
                      slightly slower at aphelion, making Northern summer ~4.6 days longer (93.6 vs 89.0 days).
                    </li>
                  </ul>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-100 mb-1">
                    4. How does the Moon behave?
                  </h3>
                  <p className="text-[11px]">
                    The Moon orbits Earth every <span className="font-mono">29.53 days</span> tilted{' '}
                    <span className="font-mono">5.14°</span> to Earth’s orbit plane (which is why
                    eclipses don’t happen monthly). During Antarctic polar night it stays above the
                    horizon for ~2 continuous weeks at a time.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-100 mb-1">
                    5. True Scale, Spacetime Web & Gravity Ripping
                  </h3>
                  <p className="text-[11px]">
                    Earth is <span className="font-mono text-amber-200">109×</span> narrower across,
                    <span className="font-mono text-amber-200"> ~1.3 million×</span> smaller in volume,
                    and <span className="font-mono text-amber-200">333,000×</span> lighter than the Sun
                    (which holds 99.86% of Solar System mass). The 5-layer 3D spacetime web stays dark
                    slate in calm space and flares molten gold inside the Sun’s corkscrew vortex and
                    electric cyan where Earth’s gravity rips a local wake—drag freely upside-down too.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <h3 className="text-xs font-semibold text-slate-100 mb-1.5">
                    Daylight duration on {orb.dateLabel}
                  </h3>
                  <table className="w-full text-[10.5px] font-mono tabular-nums border-collapse">
                    <thead>
                      <tr className="text-slate-400 border-b border-slate-800 text-left">
                        <th className="py-1 font-normal">Place</th>
                        <th className="py-1 font-normal text-right">Noon</th>
                        <th className="py-1 font-normal text-right">Daylight</th>
                      </tr>
                    </thead>
                    <tbody>
                      {daylightRows.map((r) => (
                        <tr key={r.label} className="border-b border-slate-800/60">
                          <td className="py-1.5 text-slate-200 truncate max-w-[110px]">
                            {r.label} <span className="text-slate-500">{Math.abs(r.lat).toFixed(0)}°{r.lat < 0 ? 'S' : r.lat > 0 ? 'N' : ''}</span>
                          </td>
                          <td className="py-1.5 text-right text-amber-300">{r.noonElev.toFixed(0)}°</td>
                          <td
                            className={`py-1.5 text-right ${
                              r.hours >= 23.9
                                ? 'text-amber-200'
                                : r.hours <= 0.1
                                  ? 'text-sky-400'
                                  : 'text-slate-100'
                            }`}
                          >
                            {formatDaylight(r.hours)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Live Solar Beam Spread SVG Diagram */}
                <div className="pt-2 border-t border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-100 mb-1">
                    Why steep rays heat more than grazing rays
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-slate-900/80 border border-slate-800 rounded p-2 text-center">
                      <div className="text-[10px] font-mono text-sky-300 mb-1">48°N · Mid-North</div>
                      <svg viewBox="0 0 120 70" className="w-full h-16">
                        <line x1="8" y1="60" x2="112" y2="60" stroke="#64748b" strokeWidth="2" />
                        {(() => {
                          const rad = Math.max(0.08, (northElev * Math.PI) / 180);
                          const dx = Math.cos(rad) * 48;
                          const dy = Math.sin(rad) * 48;
                          const halfBeam = 12 / Math.max(0.25, Math.sin(rad));
                          return (
                            <>
                              <polygon
                                points={`${60 - halfBeam},60 ${60 + halfBeam},60 ${60 + halfBeam + dx},${60 - dy} ${60 - halfBeam + dx},${60 - dy}`}
                                fill="rgba(251,191,36,0.28)"
                                stroke="#fbbf24"
                                strokeWidth="1"
                              />
                              <line x1={60 - halfBeam} y1="60" x2={60 + halfBeam} y2="60" stroke="#fbbf24" strokeWidth="3" />
                            </>
                          );
                        })()}
                      </svg>
                      <div className="font-mono tabular-nums text-[10px] text-slate-200 mt-1">
                        {northElev.toFixed(0)}° · {northIrr.toFixed(0)}% / m²
                      </div>
                    </div>

                    <div className="bg-slate-900/80 border border-slate-800 rounded p-2 text-center">
                      <div className="text-[10px] font-mono text-amber-300 mb-1">70°S · Antarctica</div>
                      <svg viewBox="0 0 120 70" className="w-full h-16">
                        <line x1="8" y1="60" x2="112" y2="60" stroke="#64748b" strokeWidth="2" />
                        {southElev > 0.5 ? (
                          (() => {
                            const rad = Math.max(0.08, (southElev * Math.PI) / 180);
                            const dx = Math.cos(rad) * 48;
                            const dy = Math.sin(rad) * 48;
                            const halfBeam = Math.min(48, 12 / Math.max(0.2, Math.sin(rad)));
                            return (
                              <>
                                <polygon
                                  points={`${60 - halfBeam},60 ${60 + halfBeam},60 ${60 + halfBeam + dx},${60 - dy} ${60 - halfBeam + dx},${60 - dy}`}
                                  fill="rgba(56,189,248,0.25)"
                                  stroke="#38bdf8"
                                  strokeWidth="1"
                                />
                                <line x1={60 - halfBeam} y1="60" x2={60 + halfBeam} y2="60" stroke="#38bdf8" strokeWidth="3" />
                              </>
                            );
                          })()
                        ) : (
                          <text x="60" y="38" textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="monospace">
                            Sun below horizon
                          </text>
                        )}
                      </svg>
                      <div className="font-mono tabular-nums text-[10px] text-slate-200 mt-1">
                        {southElev.toFixed(0)}° · {southIrr.toFixed(0)}% / m²
                      </div>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[10.5px] text-slate-400">
                    The exact same beam of sunlight spreads over a much wider area at low elevation,
                    delivering less heat per square meter.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <label className="block text-[10.5px] text-slate-400 mb-1">
                    Station pin rotating on Earth
                  </label>
                  <select
                    value={config.focusStationId}
                    onChange={(e) => onUpdateConfig({ focusStationId: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
                  >
                    {RESEARCH_STATIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({Math.abs(s.lat).toFixed(1)}°S)
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
        </aside>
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
              Show orbit controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide orbit controls
            </>
          )}
        </button>

        <div className="pointer-events-auto w-full max-h-[44vh] overflow-y-auto bg-[#080f1d]/96 border border-slate-700/75 rounded-lg shadow-2xl px-3.5 py-2.5 space-y-2.5">
          {/* Row 1: Camera Presets + Play/Pause + Speed */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              {CAMERA_BTNS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() =>
                    onUpdateConfig(
                      b.id === 'spacetime-well'
                        ? { cameraPreset: b.id, showSpacetimeWell: true }
                        : { cameraPreset: b.id }
                    )
                  }
                  className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    config.cameraPreset === b.id
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-800/80 text-slate-300 hover:text-white'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => controllerRef.current?.flipUpsideDown()}
                title="Invert view upside-down (or drag freely 360°)"
                className="px-2 py-1 rounded text-[11px] font-mono bg-slate-800/80 text-sky-200 hover:text-white cursor-pointer whitespace-nowrap"
              >
                Flip 180°
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ speedMode: config.speedMode === 'day' ? 'year' : 'day' })}
                className="px-2 py-1 rounded text-[11px] font-mono bg-slate-800/80 text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
              >
                {config.speedMode === 'day' ? 'Spin 24h' : 'Orbit Year'}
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

          {/* Row 2: Day of Year, UTC Hour, Axial Tilt */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Day of year</span>
                <span className="font-mono tabular-nums text-amber-300">{orb.dateLabel}</span>
              </div>
              <input
                type="range"
                min={1}
                max={365}
                step={1}
                value={Math.round(config.dayOfYear)}
                onChange={(e) => onUpdateConfig({ dayOfYear: Number(e.target.value), isPlaying: false })}
                className="polar-slider w-full"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Earth rotation (UTC)</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {String(Math.floor(config.utcHour)).padStart(2, '0')}:00
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={23.9}
                step={0.25}
                value={config.utcHour}
                onChange={(e) => onUpdateConfig({ utcHour: Number(e.target.value), isPlaying: false })}
                className="polar-slider w-full"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Axial tilt (obliquity)</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono tabular-nums text-sky-300">
                    {config.axialTiltDeg.toFixed(2)}°
                  </span>
                  {Math.abs(config.axialTiltDeg - EARTH_OBLIQUITY_DEG) > 0.1 && (
                    <button
                      type="button"
                      onClick={() => onUpdateConfig({ axialTiltDeg: EARTH_OBLIQUITY_DEG })}
                      title="Reset to Earth's 23.44° tilt"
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

          {/* Row 3: Quick Season Jumps + Toggles */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-800/80">
            <div className="flex items-center gap-1 flex-wrap">
              {SEASON_MILESTONES.map((m) => (
                <button
                  key={m.day}
                  type="button"
                  onClick={() => onUpdateConfig({ dayOfYear: m.day, isPlaying: false })}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors whitespace-nowrap ${
                    Math.abs(config.dayOfYear - m.day) <= 3
                      ? 'bg-slate-200 text-slate-950 border-white'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {m.short}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onUpdateConfig({ dayOfYear: getTodayDayOfYear(), isPlaying: false })}
                className="px-2 py-0.5 rounded text-[10px] font-mono text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Today
              </button>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onUpdateConfig({ exaggerateOrbit: !config.exaggerateOrbit })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.exaggerateOrbit
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {config.exaggerateOrbit ? 'Exaggerated Ellipse' : 'True 1.67% Ellipse'}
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
              <button
                type="button"
                onClick={() => onUpdateConfig({ showMoonOrbit: !config.showMoonOrbit })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.showMoonOrbit
                    ? 'bg-slate-800 border-slate-500 text-slate-100'
                    : 'bg-transparent border-slate-800 text-slate-500'
                }`}
              >
                Moon
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ showSpacetimeWell: !config.showSpacetimeWell })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.showSpacetimeWell
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-transparent border-slate-800 text-slate-500'
                }`}
              >
                3D Spacetime &amp; Lensing
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ showHelixMotion: !config.showHelixMotion })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.showHelixMotion
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-transparent border-slate-800 text-slate-500'
                }`}
              >
                Helix Motion
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ showLabels: !config.showLabels })}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                  config.showLabels
                    ? 'bg-slate-800 border-slate-500 text-slate-100'
                    : 'bg-transparent border-slate-800 text-slate-500'
                }`}
              >
                Labels
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
