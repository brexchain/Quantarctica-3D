import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Eye,
  Gauge,
  Moon,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react';
import { isCompactViewport } from '../utils/fullscreen';
import {
  APHELION_KM,
  EARTH_OBLIQUITY_DEG,
  PERIHELION_KM,
  computeOrbitalState,
  formatDaylight,
} from '../data/astronomy';
import {
  SUNRISE_LOCATIONS,
  computeDeclinationDeg,
  computeEquationOfTimeMin,
  computeSeasonalComparison,
  computeSpinPhysics,
  formatHourClock,
} from '../data/sunriseMath';
import { SunriseSpinController, type SunriseLiveTelemetry } from '../scene/sunriseSpinScene';
import type { SunriseSpinCameraPreset, SunriseSpinConfig } from '../types';

interface SunriseSpinViewProps {
  config: SunriseSpinConfig;
  onUpdateConfig: (patch: Partial<SunriseSpinConfig>) => void;
}

type InfoTab = 'horizon' | 'paradox' | 'spin' | 'sky';

const SEASON_PRESETS: Array<{ day: number; label: string; sub: string }> = [
  { day: 355, label: 'Dec 21', sub: 'S. Summer · N. Winter' },
  { day: 3, label: 'Jan 3', sub: 'Closest (Perihelion)' },
  { day: 79, label: 'Mar 20', sub: 'Equinox (Due E / W)' },
  { day: 172, label: 'Jun 21', sub: 'N. Summer · S. Winter' },
  { day: 185, label: 'Jul 4', sub: 'Farthest (Aphelion)' },
  { day: 265, label: 'Sep 22', sub: 'Equinox (Due E / W)' },
];

const CAMERA_PRESETS: Array<{ id: SunriseSpinCameraPreset; label: string }> = [
  { id: 'gyro-horizon', label: 'Sun-Plane Gyro' },
  { id: 'horizon-cam', label: 'Horizon Eye' },
  { id: 'parallel-rays', label: 'Parallel Rays' },
  { id: 'spin-axis', label: 'Spin Axis' },
  { id: 'north-polaris', label: 'Polaris' },
  { id: 'south-crux', label: 'Crux' },
  { id: 'analemma-view', label: 'Analemma' },
];

const DAY_SPEEDS = [
  { label: '0.5×', val: 0.7 },
  { label: '1×', val: 1.6 },
  { label: '3×', val: 4.5 },
  { label: '8×', val: 11.0 },
];

const YEAR_SPEEDS = [
  { label: 'Slow', val: 12 },
  { label: '1×', val: 28 },
  { label: '3×', val: 68 },
  { label: 'Fast', val: 140 },
];

function polarXY(cx: number, cy: number, r: number, azDeg: number): [number, number] {
  const rad = ((azDeg - 90) * Math.PI) / 180;
  return [cx + Math.cos(rad) * r, cy + Math.sin(rad) * r];
}

function buildArcPath(cx: number, cy: number, r: number, startAz: number, endAz: number): string {
  const [sx, sy] = polarXY(cx, cy, r, startAz);
  const [ex, ey] = polarXY(cx, cy, r, endAz);
  const span = ((endAz - startAz) % 360 + 360) % 360;
  const largeArc = span > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${ex.toFixed(1)} ${ey.toFixed(1)} Z`;
}

function HorizonCompassSvg({
  summerRise,
  summerSet,
  winterRise,
  winterSet,
  curRise,
  curSet,
}: {
  summerRise: number | null;
  summerSet: number | null;
  winterRise: number | null;
  winterSet: number | null;
  curRise: number | null;
  curSet: number | null;
}) {
  const cx = 110;
  const cy = 110;
  const rOuter = 82;
  const rInner = 62;

  return (
    <svg viewBox="0 0 220 220" className="w-full max-w-[218px] mx-auto">
      <circle cx={cx} cy={cy} r={rOuter + 6} fill="#060c18" stroke="#334155" strokeWidth={1.2} />
      <circle cx={cx} cy={cy} r={rOuter} fill="none" stroke="#1e293b" strokeWidth={1} />
      <circle cx={cx} cy={cy} r={rInner} fill="none" stroke="#1e293b" strokeWidth={1} strokeDasharray="3 3" />

      {summerRise !== null && summerSet !== null && (
        <path
          d={buildArcPath(cx, cy, rOuter, summerRise, summerSet)}
          fill="rgba(245, 158, 11, 0.22)"
          stroke="rgba(251, 191, 36, 0.72)"
          strokeWidth={1.4}
        />
      )}

      {winterRise !== null && winterSet !== null && (
        <path
          d={buildArcPath(cx, cy, rInner, winterRise, winterSet)}
          fill="rgba(56, 189, 248, 0.24)"
          stroke="rgba(56, 189, 248, 0.8)"
          strokeWidth={1.4}
        />
      )}

      <line x1={cx} y1={cy - rOuter - 4} x2={cx} y2={cy + rOuter + 4} stroke="#334155" strokeWidth={0.9} />
      <line x1={cx - rOuter - 4} y1={cy} x2={cx + rOuter + 4} y2={cy} stroke="#334155" strokeWidth={0.9} />

      {[
        { az: 0, lbl: 'N', col: '#f87171', r: 99 },
        { az: 45, lbl: 'NE', col: '#64748b', r: 98 },
        { az: 90, lbl: 'E', col: '#fde68a', r: 99 },
        { az: 135, lbl: 'SE', col: '#64748b', r: 98 },
        { az: 180, lbl: 'S', col: '#94a3b8', r: 99 },
        { az: 225, lbl: 'SW', col: '#64748b', r: 98 },
        { az: 270, lbl: 'W', col: '#bae6fd', r: 99 },
        { az: 315, lbl: 'NW', col: '#64748b', r: 98 },
      ].map((t) => {
        const [x, y] = polarXY(cx, cy, t.r, t.az);
        return (
          <text
            key={t.lbl}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="central"
            fill={t.col}
            fontSize={t.lbl.length === 1 ? 10.5 : 8}
            fontFamily="ui-monospace, SFMono-Regular, monospace"
            fontWeight={t.lbl.length === 1 ? 700 : 500}
          >
            {t.lbl}
          </text>
        );
      })}

      {curRise !== null && (() => {
        const [x, y] = polarXY(cx, cy, rOuter, curRise);
        return (
          <g>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="#ffffff" strokeWidth={2} />
            <circle cx={x} cy={y} r={4.2} fill="#fde047" stroke="#0f172a" strokeWidth={1.2} />
          </g>
        );
      })()}
      {curSet !== null && (() => {
        const [x, y] = polarXY(cx, cy, rOuter, curSet);
        return (
          <g>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="#fda4af" strokeWidth={2} strokeDasharray="3 2" />
            <circle cx={x} cy={y} r={4.2} fill="#fb7185" stroke="#0f172a" strokeWidth={1.2} />
          </g>
        );
      })()}

      <circle cx={cx} cy={cy} r={3.5} fill="#e2e8f0" />
    </svg>
  );
}

function AnalemmaChartSvg({
  dayOfYear,
  axialTiltDeg,
}: {
  dayOfYear: number;
  axialTiltDeg: number;
}) {
  const pathD = useMemo(() => {
    const pts: string[] = [];
    for (let d = 1; d <= 366; d += 3) {
      const eot = computeEquationOfTimeMin(d);
      const dec = computeDeclinationDeg(d, axialTiltDeg);
      const x = 130 + eot * 4.4;
      const y = 62 - dec * 1.8;
      pts.push(`${d === 1 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(' ') + ' Z';
  }, [axialTiltDeg]);

  const curEot = computeEquationOfTimeMin(dayOfYear);
  const curDec = computeDeclinationDeg(dayOfYear, axialTiltDeg);
  const dx = 130 + curEot * 4.4;
  const dy = 62 - curDec * 1.8;

  return (
    <svg viewBox="0 0 260 124" className="w-full bg-[#060c18] rounded border border-slate-800">
      <line x1={130} y1={10} x2={130} y2={114} stroke="#1e293b" strokeDasharray="3 3" />
      <line x1={26} y1={62} x2={234} y2={62} stroke="#1e293b" strokeDasharray="3 3" />
      <path d={pathD} fill="none" stroke="#fde047" strokeWidth={1.8} />
      <circle cx={dx} cy={dy} r={4.5} fill="#ff5a1f" stroke="#fff7ed" strokeWidth={1.2} />
      <text x={130} y={12} textAnchor="middle" fill="#94a3b8" fontSize={7.8} fontFamily="ui-monospace, monospace">
        +23.4°N (Jun)
      </text>
      <text x={130} y={118} textAnchor="middle" fill="#94a3b8" fontSize={7.8} fontFamily="ui-monospace, monospace">
        −23.4°S (Dec)
      </text>
      <text x={10} y={64} fill="#64748b" fontSize={7.4} fontFamily="ui-monospace, monospace">
        −16m
      </text>
      <text x={226} y={64} fill="#64748b" fontSize={7.4} fontFamily="ui-monospace, monospace">
        +16m
      </text>
    </svg>
  );
}

function BeamComparisonSvg({
  summerElevDeg,
  winterElevDeg,
}: {
  summerElevDeg: number;
  winterElevDeg: number;
}) {
  const renderBeam = (elevDeg: number, color: string, label: string, xOffset: number) => {
    const safeElev = Math.max(8, Math.min(90, elevDeg));
    const rad = (safeElev * Math.PI) / 180;
    const beamHalfW = 14;
    const groundY = 76;
    const centerX = xOffset + 62;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const fpHalf = Math.min(44, beamHalfW / Math.max(0.24, Math.sin(rad)));
    const topDist = 54;
    const topCx = centerX + dx * topDist;
    const topCy = groundY - dy * topDist;
    const p1x = topCx - dy * beamHalfW;
    const p1y = topCy - dx * beamHalfW;
    const p2x = topCx + dy * beamHalfW;
    const p2y = topCy + dx * beamHalfW;
    const gLeft = centerX - fpHalf;
    const gRight = centerX + fpHalf;
    const area = (1 / Math.sin(rad)).toFixed(2);
    const intensity = Math.round(Math.sin(rad) * 100);

    return (
      <g key={label}>
        <polygon
          points={`${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)} ${gRight.toFixed(1)},${groundY} ${gLeft.toFixed(1)},${groundY}`}
          fill={color}
          fillOpacity={0.25}
          stroke={color}
          strokeWidth={1.1}
        />
        <line x1={xOffset + 10} y1={groundY} x2={xOffset + 114} y2={groundY} stroke="#475569" strokeWidth={1.5} />
        <line x1={gLeft} y1={groundY} x2={gRight} y2={groundY} stroke={color} strokeWidth={4} strokeLinecap="round" />
        <text x={xOffset + 62} y={14} textAnchor="middle" fill={color} fontSize={9.5} fontFamily="ui-monospace, monospace" fontWeight={700}>
          {label} · {Math.round(elevDeg)}° noon
        </text>
        <text x={xOffset + 62} y={92} textAnchor="middle" fill="#e2e8f0" fontSize={8.5} fontFamily="ui-monospace, monospace">
          {elevDeg < 1 ? 'Polar night (0%)' : `${intensity}% / m² · ${area} m² area`}
        </text>
      </g>
    );
  };

  return (
    <svg viewBox="0 0 264 102" className="w-full bg-[#060c18] rounded border border-slate-800">
      {renderBeam(summerElevDeg, '#fbbf24', 'SUMMER', 4)}
      <line x1={132} y1={10} x2={132} y2={92} stroke="#1e293b" strokeWidth={1} strokeDasharray="3 3" />
      {renderBeam(winterElevDeg, '#38bdf8', 'WINTER', 136)}
    </svg>
  );
}

function CentrifugalDiagramSvg({ latDeg }: { latDeg: number }) {
  const cx = 110;
  const cy = 62;
  const r = 44;
  const latR = (latDeg * Math.PI) / 180;
  const px = cx + Math.cos(latR) * r;
  const py = cy - Math.sin(latR) * r;
  const cLen = 14 + Math.cos(Math.abs(latR)) * 32;
  const gx = cx + Math.cos(latR) * (r - 22);
  const gy = cy - Math.sin(latR) * (r - 22);

  return (
    <svg viewBox="0 0 220 124" className="w-full bg-[#060c18] rounded border border-slate-800">
      <line x1={cx} y1={8} x2={cx} y2={116} stroke="#f472b6" strokeWidth={1.3} strokeDasharray="3 2" />
      <circle cx={cx} cy={cy} r={r} fill="#0d233a" stroke="#38bdf8" strokeWidth={1.2} />
      <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="#475569" strokeWidth={0.9} />
      <line x1={cx} y1={py} x2={px} y2={py} stroke="#94a3b8" strokeWidth={0.9} strokeDasharray="2 2" />
      <line x1={px} y1={py} x2={gx} y2={gy} stroke="#38bdf8" strokeWidth={2.5} />
      <circle cx={gx} cy={gy} r={2.8} fill="#38bdf8" />
      <line x1={px} y1={py} x2={px + cLen} y2={py} stroke="#fb923c" strokeWidth={2.4} />
      <polygon points={`${px + cLen + 5},${py} ${px + cLen - 2},${py - 3.5} ${px + cLen - 2},${py + 3.5}`} fill="#fb923c" />
      <circle cx={px} cy={py} r={4} fill="#fde047" stroke="#0f172a" strokeWidth={1.2} />
      <text x={cx + 6} y={14} fill="#f9a8d4" fontSize={7.8} fontFamily="ui-monospace, monospace">
        Spin Axis
      </text>
      <text x={8} y={114} fill="#38bdf8" fontSize={7.8} fontFamily="ui-monospace, monospace">
        ■ Gravity (inward)
      </text>
      <text x={106} y={114} fill="#fb923c" fontSize={7.8} fontFamily="ui-monospace, monospace">
        ■ Centrifugal (exagg.)
      </text>
    </svg>
  );
}

export function SunriseSpinView({ config, onUpdateConfig }: SunriseSpinViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SunriseSpinController | null>(null);
  const [infoTab, setInfoTab] = useState<InfoTab>('sky');
  const [panelOpen, setPanelOpen] = useState(() => !isCompactViewport());
  const [telemetryOpen, setTelemetryOpen] = useState(() => !isCompactViewport());
  const [horizonCardOpen, setHorizonCardOpen] = useState(() => !isCompactViewport());
  const [dockOpen, setDockOpen] = useState(() => !isCompactViewport());
  const [telemetry, setTelemetry] = useState<SunriseLiveTelemetry>({
    isDaylight: true,
    sunElevDeg: 28,
    localSolarHour: 12,
    subsolarLatDeg: -23.44,
    subsolarLonDeg: 0,
    eqOfTimeMin: 0,
    moonPhaseName: 'Waxing Gibbous',
    moonIllumPct: 68,
  });

  const handleClockAdvance = useCallback(
    (nextDay: number, nextHour: number) => {
      onUpdateConfig({ dayOfYear: nextDay, utcHour: nextHour });
    },
    [onUpdateConfig]
  );

  const handleObserverPick = useCallback(
    (latDeg: number, lonDeg: number) => {
      onUpdateConfig({
        latDeg: Number(latDeg.toFixed(1)),
        lonDeg: Number(lonDeg.toFixed(1)),
        locationId: 'custom',
      });
    },
    [onUpdateConfig]
  );

  const handleHorizonLook = useCallback(
    (azDeg: number) => {
      onUpdateConfig({
        horizonFollowSun: false,
        horizonAzimuthDeg: Math.round(azDeg),
      });
    },
    [onUpdateConfig]
  );

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const ctrl = new SunriseSpinController(el, config, {
      onClockAdvance: handleClockAdvance,
      onTelemetry: setTelemetry,
      onObserverPick: handleObserverPick,
      onHorizonLook: handleHorizonLook,
    });
    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleClockAdvance, handleObserverPick, handleHorizonLook]);

  useEffect(() => {
    controllerRef.current?.applyConfig(config);
  }, [config]);

  const orb = useMemo(
    () => computeOrbitalState(config.dayOfYear, config.utcHour, config.axialTiltDeg),
    [config.dayOfYear, config.utcHour, config.axialTiltDeg]
  );

  const cmp = useMemo(
    () => computeSeasonalComparison(config.latDeg, config.dayOfYear, config.axialTiltDeg),
    [config.latDeg, config.dayOfYear, config.axialTiltDeg]
  );

  const spin = useMemo(
    () => computeSpinPhysics(config.latDeg, config.personWeightKg),
    [config.latDeg, config.personWeightKg]
  );

  const activeLoc = SUNRISE_LOCATIONS.find((l) => l.id === config.locationId);
  const distDiffM = ((orb.distanceKm - PERIHELION_KM) / 1_000_000).toFixed(2);
  const distPctBar = Math.min(
    100,
    Math.max(0, ((orb.distanceKm - PERIHELION_KM) / (APHELION_KM - PERIHELION_KM)) * 100)
  );

  const layerChecklist: Array<{
    key: keyof Pick<
      SunriseSpinConfig,
      | 'showMoon'
      | 'showPlanets'
      | 'showPolarisNorth'
      | 'showSouthStars'
      | 'showSunHotspot'
      | 'showAnalemma'
      | 'showClimateOverlay'
      | 'showRays'
      | 'showForces'
    >;
    label: string;
    detail: string;
    color: string;
  }> = [
    { key: 'showMoon', label: 'Moon & Phases', detail: `${telemetry.moonPhaseName} · ${Math.round(telemetry.moonIllumPct)}% lit`, color: '#cbd5e1' },
    { key: 'showPlanets', label: 'Planets (Wandering Stars)', detail: 'Mercury, Venus, Mars, Jupiter & Saturn drift', color: '#fdba74' },
    { key: 'showPolarisNorth', label: 'Polaris & North Stars', detail: 'Big Dipper & Cassiopeia above N pole axis', color: '#f9a8d4' },
    { key: 'showSouthStars', label: 'South Stars (Crux)', detail: 'Southern Cross, α/β Cen & σ Octantis', color: '#7dd3fc' },
    { key: 'showSunHotspot', label: 'Sun Hotspot (90°)', detail: `Overhead at ${Math.abs(telemetry.subsolarLatDeg).toFixed(1)}°${telemetry.subsolarLatDeg >= 0 ? 'N' : 'S'}`, color: '#fb923c' },
    { key: 'showAnalemma', label: 'Analemma Figure-8', detail: `Eq. of Time ${telemetry.eqOfTimeMin >= 0 ? '+' : ''}${telemetry.eqOfTimeMin.toFixed(1)} min`, color: '#fde047' },
    { key: 'showClimateOverlay', label: 'Winter/Summer Ice & Temp', detail: 'Advancing snowline, sea-ice & heat bands', color: '#34d399' },
    { key: 'showRays', label: 'Parallel Sunrays', detail: 'Distant Sun rays hitting tilted globe', color: '#fbbf24' },
    { key: 'showForces', label: 'Gravity vs Centrifugal', detail: 'Inward pull vs spin-axis outward force', color: '#38bdf8' },
  ];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#050912]">
      <div ref={mountRef} className="w-full h-full" />

      {/* Optional Right-Edge Toggle Pills (compact on mobile so canvas stays clear) */}
      {(!panelOpen || !telemetryOpen || (!horizonCardOpen && (config.cameraPreset === 'horizon-cam' || config.cameraPreset === 'gyro-horizon'))) && (
        <div className="fixed top-[108px] sm:top-16 right-2 sm:right-5 z-20 flex flex-col items-end gap-1.5">
          {!panelOpen && (
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#09101e]/92 border border-slate-700/80 text-[11px] font-medium text-slate-100 hover:border-amber-400/70 shadow-lg cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>Lab</span>
            </button>
          )}
          {!telemetryOpen && (
            <button
              type="button"
              onClick={() => setTelemetryOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#09101e]/92 border border-slate-700/80 text-[11px] font-medium text-amber-200 hover:border-amber-400/70 shadow-lg cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>Sky Bar</span>
            </button>
          )}
          {!horizonCardOpen && (config.cameraPreset === 'horizon-cam' || config.cameraPreset === 'gyro-horizon') && (
            <button
              type="button"
              onClick={() => setHorizonCardOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#09101e]/92 border border-slate-700/80 text-[11px] font-medium text-sky-200 hover:border-sky-400/70 shadow-lg cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>Horizon</span>
            </button>
          )}
        </div>
      )}

      {/* Minimal live telemetry & celestial inspect bar top-left */}
      {telemetryOpen && (
        <div className="fixed top-[108px] sm:top-[68px] left-2 sm:left-5 z-20 max-w-[calc(100vw-4.5rem)] sm:max-w-[calc(100vw-24rem)] pointer-events-none flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="pointer-events-auto bg-[#09101e]/94 border border-slate-700/75 rounded px-2.5 py-1 text-[10.5px] font-mono text-slate-200 flex items-center gap-2">
            <Sun className={`w-3.5 h-3.5 ${telemetry.isDaylight ? 'text-amber-400' : 'text-sky-400'}`} />
            <span>{orb.dateLabel}</span>
            <span className="text-slate-500">·</span>
            <span>Local {formatHourClock(telemetry.localSolarHour)}</span>
            <span className="text-slate-500">·</span>
            <span className={telemetry.isDaylight ? 'text-amber-300' : 'text-sky-300'}>
              {telemetry.sunElevDeg >= 0 ? `+${telemetry.sunElevDeg.toFixed(1)}°` : `${telemetry.sunElevDeg.toFixed(1)}°`}
            </span>
            <button
              type="button"
              onClick={() => setTelemetryOpen(false)}
              aria-label="Hide telemetry bar"
              className="ml-0.5 p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="bg-[#09101e]/94 border border-slate-700/75 rounded px-2 py-1 text-[10px] font-mono text-slate-300 flex items-center gap-1.5">
            <Moon className="w-3 h-3 text-slate-300" />
            <span>{telemetry.moonPhaseName}</span>
          </div>
          {config.cameraPreset !== 'horizon-cam' && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-[#09101e]/94 border border-slate-700/75 rounded p-0.5 text-[10px] font-mono">
              <button
                type="button"
                onClick={() => controllerRef.current?.focusCelestialBody('earth')}
                className="px-2 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-sky-200 cursor-pointer whitespace-nowrap"
              >
                Earth (23.4° Spin)
              </button>
              <button
                type="button"
                onClick={() => controllerRef.current?.focusCelestialBody('sun')}
                className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 cursor-pointer whitespace-nowrap"
              >
                Sun (Spots)
              </button>
              {config.showMoon && (
                <button
                  type="button"
                  onClick={() => controllerRef.current?.focusCelestialBody('moon')}
                  className="px-2 py-0.5 rounded bg-slate-700/50 hover:bg-slate-600/70 text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Moon (Far Side / Tycho)
                </button>
              )}
              <span className="px-1.5 text-[9.5px] text-emerald-300 whitespace-nowrap">
                Click globe to stand ({Math.abs(config.latDeg).toFixed(1)}°{config.latDeg >= 0 ? 'N' : 'S'}, {Math.abs(config.lonDeg).toFixed(0)}°{config.lonDeg >= 0 ? 'E' : 'W'})
              </span>
            </div>
          )}
        </div>
      )}

      {/* Standing-on-Ground Horizon Eye & Sun-Fixed 23.44° Ball Spin Bar */}
      {horizonCardOpen && (config.cameraPreset === 'horizon-cam' || config.cameraPreset === 'gyro-horizon') && (
        <div className="fixed top-[108px] sm:top-[108px] left-2 sm:left-5 z-20 pointer-events-auto bg-[#09101e]/94 border border-sky-400/50 rounded-lg px-3 py-2 w-[min(490px,calc(100vw-1rem))] max-h-[52vh] overflow-y-auto shadow-2xl space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
            <span className="text-sky-300 font-semibold uppercase tracking-wider">
              {config.cameraPreset === 'gyro-horizon'
                ? 'Sun Stays Fixed · Tilted 23.4° Ball Spin'
                : `FPV Standing @ ${Math.abs(config.latDeg).toFixed(1)}°${config.latDeg >= 0 ? 'N' : 'S'} · ${telemetry.isDaylight ? 'Daytime Sky' : telemetry.sunElevDeg > -8 ? 'Twilight' : 'Night Stars'}`}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    cameraPreset:
                      config.cameraPreset === 'gyro-horizon' ? 'horizon-cam' : 'gyro-horizon',
                  })
                }
                className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/55 text-amber-200 hover:bg-amber-400/30 cursor-pointer whitespace-nowrap"
              >
                {config.cameraPreset === 'gyro-horizon' ? 'Ground Eye' : '23.4° Ball Spin'}
              </button>
              <button
                type="button"
                onClick={() => setHorizonCardOpen(false)}
                aria-label="Hide horizon card"
                className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <p className="text-[10px] text-slate-300 leading-snug">
            {config.cameraPreset === 'gyro-horizon'
              ? `The Sun stays anchored on the right while Earth and the tilted spin-ellipse rotate on the ${config.axialTiltDeg.toFixed(1)}° axis. Click anywhere on the Earth ball to place your observer.`
              : Math.abs(config.latDeg) < 3
                ? 'Equator Check (0°): Polaris sits on the North horizon, σ Octantis sits on the South horizon, and the Sun, Orion & planets rise/set vertically E→W! Drag to look around, scroll to zoom.'
                : config.latDeg > 0
                  ? 'Northern Sky: Stars wheel counter-clockwise around Polaris in the North, while the Sun arcs across the South. Drag sky to look 360° or switch to Day mode.'
                  : 'Southern Sky: Stars wheel clockwise around σ Octantis & Crux in the South, while the Sun arcs across the North. Drag sky to look 360°.'}
          </p>
          {config.cameraPreset === 'horizon-cam' && (
            <>
              {/* Quick Hemisphere & Equator Placement */}
              <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[9.5px] font-mono">
                <span className="text-slate-400 mr-0.5">Place:</span>
                {[
                  { id: 'equator', lbl: 'Equator 0°', lat: 0, lon: -78.47 },
                  { id: 'north-mid', lbl: '45°N', lat: 45, lon: 11.5 },
                  { id: 'north-pole', lbl: '90°N Pole', lat: 89.8, lon: 0 },
                  { id: 'south-mid', lbl: '45°S', lat: -45, lon: 18.4 },
                  { id: 'south-pole', lbl: '90°S Pole', lat: -89.8, lon: 0 },
                ].map((pt) => {
                  const active = Math.abs(config.latDeg - pt.lat) < 1.2;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          locationId: pt.id === 'equator' || pt.id === 'north-pole' || pt.id === 'south-pole' ? pt.id : 'custom',
                          latDeg: pt.lat,
                          lonDeg: pt.lon,
                        })
                      }
                      className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-emerald-400 text-slate-950 border-emerald-300 font-semibold'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {pt.lbl}
                    </button>
                  );
                })}
              </div>

              {/* Look Direction + Zenith / Polaris / Crux / Track Sun */}
              <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[9.5px] font-mono">
                <button
                  type="button"
                  onClick={() => {
                    controllerRef.current?.setHorizonPitch(14);
                    onUpdateConfig({ horizonFollowSun: true });
                  }}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                    config.horizonFollowSun
                      ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                  }`}
                >
                  Track Sun
                </button>
                {[
                  { lbl: 'E Rise', az: 90, pitch: 12 },
                  { lbl: 'S Crux', az: 180, pitch: 20 },
                  { lbl: 'W Set', az: 270, pitch: 12 },
                  { lbl: 'N Polaris', az: 0, pitch: 20 },
                  { lbl: 'Up Zenith', az: config.horizonAzimuthDeg, pitch: 78 },
                ].map((dir) => {
                  const active =
                    !config.horizonFollowSun &&
                    dir.lbl !== 'Up Zenith' &&
                    Math.abs(config.horizonAzimuthDeg - dir.az) < 8;
                  return (
                    <button
                      key={dir.lbl}
                      type="button"
                      onClick={() => {
                        controllerRef.current?.setHorizonPitch(dir.pitch);
                        onUpdateConfig({ horizonFollowSun: false, horizonAzimuthDeg: dir.az });
                      }}
                      className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-sky-400 text-slate-950 border-sky-300 font-semibold'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {dir.lbl}
                    </button>
                  );
                })}
                <input
                  type="range"
                  min={0}
                  max={359}
                  value={Math.round(config.horizonAzimuthDeg)}
                  onChange={(e) =>
                    onUpdateConfig({
                      horizonFollowSun: false,
                      horizonAzimuthDeg: Number(e.target.value),
                    })
                  }
                  title="Rotate head 360° along horizon"
                  className="w-16 accent-sky-400 cursor-pointer ml-1"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* Right-side Educational Drawer */}
      {panelOpen && (
        <aside className="fixed top-[108px] sm:top-16 right-2 sm:right-5 bottom-[54px] sm:bottom-[124px] z-20 w-[min(352px,calc(100vw-1rem))] bg-[#09101e]/95 border border-slate-700/75 rounded-lg shadow-2xl flex flex-col overflow-hidden">
          <div className="px-3 pt-2.5 pb-2 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-xs font-semibold text-slate-100 tracking-wide">
                Sunrise, Tilt, Sky & Spin
              </h2>
              <p className="text-[10px] font-mono text-slate-400">
                {config.animMode === 'year-loop' ? '1-Year Loop Active' : 'Daily Spin'} · {activeLoc?.shortName ?? 'Custom Lat'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Collapse panel"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 border-b border-slate-800 text-[10px] font-medium">
            {[
              { id: 'sky' as const, label: 'Layers', icon: Sparkles, cls: 'text-emerald-300 border-emerald-400 bg-emerald-400/15' },
              { id: 'horizon' as const, label: 'Rise/Set', icon: Sunrise, cls: 'text-amber-300 border-amber-400 bg-amber-400/15' },
              { id: 'paradox' as const, label: 'Paradox', icon: Sun, cls: 'text-sky-300 border-sky-400 bg-sky-400/15' },
              { id: 'spin' as const, label: 'Spin', icon: Gauge, cls: 'text-pink-300 border-pink-400 bg-pink-400/15' },
            ].map((t) => {
              const Icon = t.icon;
              const active = infoTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInfoTab(t.id)}
                  className={`py-2 flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    active ? `${t.cls} border-b-2` : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-3 text-[11px] text-slate-300">
            {infoTab === 'sky' && (
              <>
                <div className="space-y-1">
                  {layerChecklist.map((item) => {
                    const checked = config[item.key];
                    return (
                      <label
                        key={item.key}
                        className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-slate-800/80 border-slate-600/80'
                            : 'bg-[#060c18] border-slate-800/70 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onUpdateConfig({ [item.key]: !checked })}
                            className="accent-amber-400 cursor-pointer"
                          />
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <div className="min-w-0">
                            <div className="text-[10.5px] font-medium text-slate-100 truncate">
                              {item.label}
                            </div>
                            <div className="text-[9.5px] font-mono text-slate-400 truncate">
                              {item.detail}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div>
                  <div className="flex items-center justify-between text-[9.5px] font-mono uppercase text-slate-400 mb-1">
                    <span>Solar Analemma (Figure-8)</span>
                    <span className="text-yellow-300">{orb.dateLabel}</span>
                  </div>
                  <AnalemmaChartSvg dayOfYear={config.dayOfYear} axialTiltDeg={config.axialTiltDeg} />
                  <p className="text-[10px] text-slate-400 leading-relaxed mt-1">
                    Height comes from Earth&apos;s <strong className="text-slate-200">{config.axialTiltDeg.toFixed(1)}° tilt</strong>; the uneven figure-8 width comes from Earth&apos;s elliptical speed (faster near Jan 3 Perihelion!).
                  </p>
                </div>
              </>
            )}

            {infoTab !== 'sky' && (
              <div>
                <div className="flex items-center justify-between text-[9.5px] font-mono uppercase text-slate-400 mb-1">
                  <span>Observer Location</span>
                  <span className="text-amber-300 tabular-nums">
                    {Math.abs(config.latDeg).toFixed(1)}°{config.latDeg >= 0 ? 'N' : 'S'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {SUNRISE_LOCATIONS.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => onUpdateConfig({ locationId: loc.id, latDeg: loc.lat, lonDeg: loc.lon })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono border cursor-pointer transition-colors ${
                        config.locationId === loc.id
                          ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
                          : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {loc.shortName}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={-89}
                  max={89}
                  step={0.5}
                  value={config.latDeg}
                  onChange={(e) => onUpdateConfig({ latDeg: Number(e.target.value), locationId: 'custom' })}
                  className="w-full mt-1.5 accent-amber-400 cursor-pointer"
                />
              </div>
            )}

            {infoTab === 'horizon' && (
              <>
                <HorizonCompassSvg
                  summerRise={cmp.summerLocal.sunriseAzimuthDeg}
                  summerSet={cmp.summerLocal.sunsetAzimuthDeg}
                  winterRise={cmp.winterLocal.sunriseAzimuthDeg}
                  winterSet={cmp.winterLocal.sunsetAzimuthDeg}
                  curRise={cmp.selected.sunriseAzimuthDeg}
                  curSet={cmp.selected.sunsetAzimuthDeg}
                />

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="bg-[#060c18] border border-slate-800 rounded p-2">
                    <div className="flex items-center gap-1 text-[9.5px] text-amber-300 font-mono">
                      <Sunrise className="w-3 h-3" /> SUNRISE
                    </div>
                    <div className="text-sm font-mono font-semibold text-slate-50 tabular-nums mt-0.5">
                      {cmp.selected.sunriseAzimuthDeg !== null
                        ? `${cmp.selected.sunriseAzimuthDeg.toFixed(1)}° ${cmp.selected.sunriseCompass}`
                        : cmp.selected.sunriseCompass}
                    </div>
                  </div>
                  <div className="bg-[#060c18] border border-slate-800 rounded p-2">
                    <div className="flex items-center gap-1 text-[9.5px] text-rose-300 font-mono">
                      <Sunset className="w-3 h-3" /> SUNSET
                    </div>
                    <div className="text-sm font-mono font-semibold text-slate-50 tabular-nums mt-0.5">
                      {cmp.selected.sunsetAzimuthDeg !== null
                        ? `${cmp.selected.sunsetAzimuthDeg.toFixed(1)}° ${cmp.selected.sunsetCompass}`
                        : cmp.selected.sunsetCompass}
                    </div>
                  </div>
                </div>

                <div className="bg-[#060c18] border border-slate-800 rounded overflow-hidden">
                  <table className="w-full text-[10px] font-mono tabular-nums">
                    <thead className="bg-slate-900/90 text-slate-400">
                      <tr>
                        <th className="text-left px-2 py-1 font-medium">Metric</th>
                        <th className="text-right px-1.5 py-1 text-amber-300 font-medium">Summer</th>
                        <th className="text-right px-1.5 py-1 text-sky-300 font-medium">Winter</th>
                        <th className="text-right px-2 py-1 text-slate-200 font-medium">Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      <tr>
                        <td className="px-2 py-1 text-slate-400">Rise</td>
                        <td className="text-right px-1.5 py-1">
                          {cmp.summerLocal.sunriseAzimuthDeg !== null ? `${Math.round(cmp.summerLocal.sunriseAzimuthDeg)}° ${cmp.summerLocal.sunriseCompass}` : '24h'}
                        </td>
                        <td className="text-right px-1.5 py-1">
                          {cmp.winterLocal.sunriseAzimuthDeg !== null ? `${Math.round(cmp.winterLocal.sunriseAzimuthDeg)}° ${cmp.winterLocal.sunriseCompass}` : '0h'}
                        </td>
                        <td className="text-right px-2 py-1 text-emerald-300">
                          {cmp.azimuthSwingDeg !== null ? `${cmp.azimuthSwingDeg.toFixed(1)}°` : 'Polar'}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 text-slate-400">Set</td>
                        <td className="text-right px-1.5 py-1">
                          {cmp.summerLocal.sunsetAzimuthDeg !== null ? `${Math.round(cmp.summerLocal.sunsetAzimuthDeg)}° ${cmp.summerLocal.sunsetCompass}` : '—'}
                        </td>
                        <td className="text-right px-1.5 py-1">
                          {cmp.winterLocal.sunsetAzimuthDeg !== null ? `${Math.round(cmp.winterLocal.sunsetAzimuthDeg)}° ${cmp.winterLocal.sunsetCompass}` : '—'}
                        </td>
                        <td className="text-right px-2 py-1 text-emerald-300">
                          {cmp.azimuthSwingDeg !== null ? `${cmp.azimuthSwingDeg.toFixed(1)}°` : 'Polar'}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 text-slate-400">Daylight</td>
                        <td className="text-right px-1.5 py-1">{formatDaylight(cmp.summerLocal.daylightHours).replace(' (Midnight Sun)', '')}</td>
                        <td className="text-right px-1.5 py-1">{formatDaylight(cmp.winterLocal.daylightHours).replace(' (Polar Night)', '')}</td>
                        <td className="text-right px-2 py-1 text-amber-300">{cmp.daylightDiffHours.toFixed(1)}h</td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 text-slate-400">Noon Peak</td>
                        <td className="text-right px-1.5 py-1">{cmp.summerLocal.noonElevationDeg.toFixed(1)}°</td>
                        <td className="text-right px-1.5 py-1">{cmp.winterLocal.noonElevationDeg.toFixed(1)}°</td>
                        <td className="text-right px-2 py-1 text-amber-300">{cmp.noonElevDiffDeg.toFixed(1)}°</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {infoTab === 'paradox' && (
              <>
                <div className="bg-amber-500/10 border border-amber-400/35 rounded p-2.5">
                  <div className="text-[10px] font-mono uppercase text-amber-300 font-semibold">
                    Why Closer = Colder!
                  </div>
                  <p className="text-[10.5px] text-slate-200 mt-1 leading-relaxed">
                    On <strong className="text-orange-300">Jan 3</strong> Earth is <strong>5.0M km CLOSER</strong> to the Sun — yet the North freezes in winter! On <strong className="text-sky-300">Jul 4</strong> we are farthest away, yet the North bakes in summer.
                  </p>
                </div>

                <div className="bg-[#060c18] border border-slate-800 rounded p-2.5">
                  <div className="flex justify-between text-[9.5px] font-mono text-slate-400">
                    <span>Jan 3 · 147.1M km</span>
                    <span>Jul 4 · 152.1M km</span>
                  </div>
                  <div className="relative h-2 bg-slate-800 rounded-full mt-1.5">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-400 to-sky-400"
                      style={{ width: `${Math.max(4, distPctBar)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono tabular-nums mt-1.5">
                    <span className="text-slate-300">+{distDiffM}M km</span>
                    <span className="text-amber-300">Only {((cmp.distanceEnergyRatio - 1) * 100).toFixed(1)}% dimmer</span>
                  </div>
                </div>

                <BeamComparisonSvg
                  summerElevDeg={cmp.summerLocal.noonElevationDeg}
                  winterElevDeg={cmp.winterLocal.noonElevationDeg}
                />

                <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                  <div className="bg-[#060c18] border border-slate-800 rounded p-2">
                    <div className="text-slate-400 text-[9px]">DISTANCE</div>
                    <div className="text-base font-bold text-orange-300 tabular-nums mt-0.5">
                      ×{cmp.distanceEnergyRatio.toFixed(2)}
                    </div>
                  </div>
                  <div className="bg-[#060c18] border border-slate-800 rounded p-2">
                    <div className="text-slate-400 text-[9px]">TILT ANGLE</div>
                    <div className="text-base font-bold text-amber-300 tabular-nums mt-0.5">
                      {cmp.tiltEnergyRatio !== null ? `×${cmp.tiltEnergyRatio.toFixed(2)}` : '∞ Polar'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[9.5px] font-mono text-slate-400 mb-1">
                    <span>Earth&apos;s Axial Tilt</span>
                    <span className="text-pink-300">{config.axialTiltDeg.toFixed(1)}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    step={0.5}
                    value={config.axialTiltDeg}
                    onChange={(e) => onUpdateConfig({ axialTiltDeg: Number(e.target.value) })}
                    className="w-full accent-pink-400 cursor-pointer"
                  />
                </div>
              </>
            )}

            {infoTab === 'spin' && (
              <>
                <div className="bg-[#060c18] border border-slate-800 rounded p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-mono uppercase text-slate-400">Surface Spin Speed</span>
                    <span className="text-[9.5px] font-mono text-pink-300">0.0007 rpm</span>
                  </div>
                  <div className="text-xl font-mono font-bold text-slate-50 tabular-nums mt-0.5">
                    {Math.round(spin.speedKmh).toLocaleString()} km/h
                  </div>
                  <div className="mt-1.5 text-[10.5px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded px-2 py-1">
                    {spin.speedAnalogy}
                  </div>
                </div>

                <CentrifugalDiagramSvg latDeg={config.latDeg} />

                <div>
                  <div className="flex justify-between text-[9.5px] font-mono text-slate-400 mb-1">
                    <span>Body weight</span>
                    <span className="text-sky-300 tabular-nums">{config.personWeightKg} kg</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={150}
                    step={1}
                    value={config.personWeightKg}
                    onChange={(e) => onUpdateConfig({ personWeightKg: Number(e.target.value) })}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums">
                  <div className="bg-[#060c18] border border-slate-800 rounded p-2">
                    <div className="text-[9px] text-sky-300">GRAVITY</div>
                    <div className="text-sm font-bold text-slate-50 mt-0.5">{spin.gravityN.toFixed(1)} N</div>
                  </div>
                  <div className="bg-[#060c18] border border-slate-800 rounded p-2">
                    <div className="text-[9px] text-orange-300">CENTRIFUGAL</div>
                    <div className="text-sm font-bold text-slate-50 mt-0.5">
                      {spin.centrifugalN.toFixed(2)} N (−{spin.liftGrams.toFixed(0)} g)
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      )}

      {/* Collapsible Bottom Interactive 1-Year Loop, Speed Presets & Camera Bar */}
      <div
        className={`fixed bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(980px,96vw)] flex flex-col items-center transition-transform duration-200 ease-out pointer-events-none ${
          dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-28px)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#09101e]/95 border border-b-0 border-slate-700/75 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap shadow-lg"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide sunrise controls
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show sunrise controls
            </>
          )}
        </button>

        <div className="pointer-events-auto w-full max-h-[44vh] overflow-y-auto bg-[#09101e]/95 border border-slate-700/75 rounded-lg px-3 py-2 shadow-2xl space-y-1.5">
        {/* Row 1: Season presets + Camera angles */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {SEASON_PRESETS.map((p) => {
              const active = Math.abs(config.dayOfYear - p.day) <= 3;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onUpdateConfig({ dayOfYear: p.day })}
                  title={p.sub}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono border cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
                      : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {CAMERA_PRESETS.map((cp) => (
              <button
                key={cp.id}
                type="button"
                onClick={() => onUpdateConfig({ cameraPreset: cp.id })}
                className={`px-2 py-0.5 rounded text-[9.5px] font-medium cursor-pointer transition-colors ${
                  config.cameraPreset === cp.id
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-slate-800/80 text-slate-300 hover:text-white'
                }`}
              >
                {cp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Play/Pause + Daily vs 1-Year Loop + Speed presets + Date/Clock scrubbers */}
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-300">
          <button
            type="button"
            onClick={() => onUpdateConfig({ isPlaying: !config.isPlaying })}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold shadow-md border cursor-pointer whitespace-nowrap transition-all active:scale-95 ${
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

          {/* Daily Spin vs 1-Year Loop toggle */}
          <div className="flex items-center bg-slate-900 border border-slate-700 rounded p-0.5">
            <button
              type="button"
              onClick={() => onUpdateConfig({ animMode: 'day', isPlaying: true })}
              className={`px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                config.animMode === 'day' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Day
            </button>
            <button
              type="button"
              onClick={() => onUpdateConfig({ animMode: 'year-loop', isPlaying: true })}
              className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                config.animMode === 'year-loop' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Repeat className="w-2.5 h-2.5" />
              1-Yr Loop
            </button>
          </div>

          {/* Multi-speed selector */}
          <div className="flex items-center gap-0.5">
            {(config.animMode === 'year-loop' ? YEAR_SPEEDS : DAY_SPEEDS).map((sp) => {
              const active =
                config.animMode === 'year-loop'
                  ? Math.abs(config.yearLoopDaysPerSec - sp.val) < 1
                  : Math.abs(config.spinSpeedHoursPerSec - sp.val) < 0.2;
              return (
                <button
                  key={sp.label}
                  type="button"
                  onClick={() =>
                    config.animMode === 'year-loop'
                      ? onUpdateConfig({ yearLoopDaysPerSec: sp.val, isPlaying: true })
                      : onUpdateConfig({ spinSpeedHoursPerSec: sp.val, isPlaying: true })
                  }
                  className={`px-1.5 py-0.5 rounded text-[9.5px] border cursor-pointer ${
                    active
                      ? 'bg-slate-200 text-slate-950 border-white font-semibold'
                      : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateConfig({
                dayOfYear: 172,
                axialTiltDeg: EARTH_OBLIQUITY_DEG,
                cameraPreset: 'parallel-rays',
                animMode: 'day',
                isPlaying: true,
              })
            }
            className="p-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Reset animation to Jun 21 Day Loop"
          >
            <RotateCcw className="w-3 h-3" />
          </button>

          <label className="flex items-center gap-1.5 flex-1 min-w-[130px]">
            <span className="text-slate-400 whitespace-nowrap tabular-nums">
              D{Math.round(config.dayOfYear)}
            </span>
            <input
              type="range"
              min={1}
              max={365}
              value={Math.round(config.dayOfYear)}
              onChange={(e) => onUpdateConfig({ dayOfYear: Number(e.target.value) })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </label>

          <label className="flex items-center gap-1.5 w-[112px]">
            <span className="text-slate-400 whitespace-nowrap tabular-nums">{formatHourClock(config.utcHour)}</span>
            <input
              type="range"
              min={0}
              max={23.9}
              step={0.1}
              value={config.utcHour}
              onChange={(e) => onUpdateConfig({ utcHour: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>
        </div>
        </div>
      </div>
    </div>
  );
}
