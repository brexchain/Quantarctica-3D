import { AlertTriangle, Compass, Scale, Thermometer } from 'lucide-react';
import { formatLatLon } from '../data/polarMath';
import type { VehicleTelemetry } from '../types';

interface FpvCockpitOverlayProps {
  vehicle: VehicleTelemetry;
}

const COMPASS_LABELS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

function getCardinal(deg: number): string {
  const idx = (Math.round(deg / 45) * 45) % 360;
  return COMPASS_LABELS[idx] || 'N';
}

export function FpvCockpitOverlay({ vehicle }: FpvCockpitOverlayProps) {
  const isAir = vehicle.kind === 'twin-otter';
  const accent = isAir ? '#34d399' : '#fbbf24';
  const maxGauge = isAir ? 220 : 75;
  const pct = Math.max(0, Math.min(1, vehicle.speedValue / maxGauge));
  const arcLen = 138;
  const dashOffset = arcLen * (1 - pct);
  const wildlifeAlert = vehicle.nearestPenguinDistM !== null && vehicle.nearestPenguinDistM <= 26;

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none overflow-hidden">
      {/* Subtle windshield tint & corner frost vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, transparent 56%, rgba(4, 10, 20, 0.42) 100%)',
        }}
      />

      {/* Top Windshield Visor Frame & Rear-View Mirror */}
      <div className="absolute top-0 left-0 right-0 h-[34px] bg-gradient-to-b from-[#0b1018] via-[#0e1520]/90 to-transparent border-b border-slate-700/35" />
      <div className="absolute top-3 left-1/2 -translate-x-1/2 flex flex-col items-center">
        <div className="w-1 h-4 bg-[#171f2b]" />
        <div className="w-[104px] h-[22px] rounded-md bg-[#0a0f17] border border-slate-600/50 shadow-lg flex items-center justify-center">
          <span className="text-[8.5px] font-mono tracking-widest text-slate-500">
            {isAir ? 'DHC-6 COCKPIT' : 'PISTENBULLY CAB'}
          </span>
        </div>
      </div>

      {/* Angled Left & Right Cab A-Pillars */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1000 600"
        preserveAspectRatio="none"
      >
        {/* Left A-pillar */}
        <polygon points="0,0 56,0 16,600 0,600" fill="#090e16" />
        <line x1="56" y1="0" x2="16" y2="600" stroke="#334155" strokeWidth="1.5" strokeOpacity="0.65" />
        {/* Right A-pillar */}
        <polygon points="1000,0 944,0 984,600 1000,600" fill="#090e16" />
        <line x1="944" y1="0" x2="984" y2="600" stroke="#334155" strokeWidth="1.5" strokeOpacity="0.65" />
        {/* Subtle Snowcat plow top bar / Twin Otter nose glareshield */}
        {isAir ? (
          <path
            d="M 10,515 Q 500,492 990,515 L 1000,600 L 0,600 Z"
            fill="#0a1019"
            stroke="#334155"
            strokeWidth="2"
            strokeOpacity="0.6"
          />
        ) : (
          <>
            {/* Amber plow blade glimpsed over the front hood */}
            <path
              d="M 270,504 Q 500,484 730,504 L 748,522 L 252,522 Z"
              fill="#b45309"
              fillOpacity="0.72"
              stroke="#fbbf24"
              strokeWidth="1.2"
              strokeOpacity="0.55"
            />
            {/* Resting windshield wipers */}
            <line x1="170" y1="518" x2="360" y2="486" stroke="#1e293b" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="650" y1="518" x2="835" y2="488" stroke="#1e293b" strokeWidth="3.5" strokeLinecap="round" />
            {/* Dark cab dashboard cowl */}
            <path
              d="M 0,522 Q 500,502 1000,522 L 1000,600 L 0,600 Z"
              fill="#080d14"
              stroke="#334155"
              strokeWidth="2"
              strokeOpacity="0.7"
            />
          </>
        )}
      </svg>

      {/* Center Artificial Horizon Crosshair (aviation subtle pitch/roll for Twin Otter) */}
      {isAir && (
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[150px] h-[90px] flex items-center justify-center opacity-55"
          style={{
            transform: `translate(-50%, -50%) rotate(${vehicle.rollDeg}deg) translateY(${vehicle.pitchDeg * 1.6}px)`,
          }}
        >
          <div className="w-10 h-[1.5px] bg-emerald-400" />
          <div className="w-3 h-3 rounded-full border border-emerald-400 mx-2" />
          <div className="w-10 h-[1.5px] bg-emerald-400" />
        </div>
      )}

      {/* Integrated Dashboard Instrument Cluster inside lower dashboard cowl */}
      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-3.5 px-4 py-2 rounded-xl bg-[#050a12]/94 border border-slate-700/80 shadow-2xl">
        {/* Speedometer Arc Gauge */}
        <div className="relative w-[84px] h-[56px] flex items-end justify-center">
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 62">
            <path
              d="M 10,54 A 42,42 0 0,1 90,54"
              fill="none"
              stroke="#1e293b"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <path
              d="M 10,54 A 42,42 0 0,1 90,54"
              fill="none"
              stroke={accent}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={arcLen}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 120ms linear' }}
            />
          </svg>
          <div className="text-center leading-none mb-0.5">
            <div
              className="text-lg font-mono font-bold tabular-nums"
              style={{ color: accent }}
            >
              {vehicle.speedValue}
            </div>
            <div className="text-[8.5px] font-mono text-slate-400 uppercase">{vehicle.speedUnit}</div>
          </div>
        </div>

        {/* Center Compass Heading + Polar Telemetry */}
        <div className="border-x border-slate-800 px-3.5 flex flex-col items-center gap-1 min-w-[205px]">
          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-100">
            <Compass className="w-3.5 h-3.5" style={{ color: accent }} />
            <span className="font-bold tracking-wide">
              {String(vehicle.headingDeg).padStart(3, '0')}° {getCardinal(vehicle.headingDeg)}
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-sky-300">{vehicle.altitudeM.toLocaleString()} m</span>
          </div>
          <div className="flex items-center gap-2.5 text-[9.5px] font-mono tabular-nums text-slate-400">
            <span>{formatLatLon(vehicle.lat, vehicle.lon)}</span>
            <span className="text-slate-600">|</span>
            <span>{vehicle.distanceFromPoleKm.toLocaleString()} km to Pole</span>
          </div>
          <div className="text-[9px] font-mono text-slate-300 uppercase tracking-wider">
            {vehicle.zone} · {isAir ? 'Twin Otter Cockpit' : 'Snowcat Driver View'}
          </div>
        </div>

        {/* Right Environmental & Wildlife Alert LED Cluster */}
        <div className="flex flex-col gap-1 min-w-[138px] font-mono tabular-nums text-[10px]">
          <div className="flex items-center justify-between text-sky-200">
            <span className="flex items-center gap-1 text-slate-400">
              <Thermometer className="w-3 h-3 text-sky-400" />
              EXT
            </span>
            <span className="font-semibold">{vehicle.ambientTempC.toFixed(1)} °C</span>
          </div>

          <div
            className={`flex items-center justify-between gap-1 px-1.5 py-0.5 rounded border text-[9px] ${
              wildlifeAlert
                ? 'bg-red-500/25 border-red-400/70 text-red-200'
                : 'bg-slate-900/70 border-slate-700/60 text-slate-400'
            }`}
          >
            <AlertTriangle
              className={`w-2.5 h-2.5 ${wildlifeAlert ? 'text-red-300' : 'text-slate-500'}`}
            />
            {vehicle.nearestPenguinDistM !== null
              ? `PENGUINS ~${vehicle.nearestPenguinDistM}m`
              : 'WILDLIFE CLEAR'}
          </div>

          {vehicle.wildlifeHits > 0 && (
            <div className="flex items-center justify-between px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-[9px] text-amber-200">
              <Scale className="w-2.5 h-2.5" />
              <span>
                {vehicle.wildlifeHits} {vehicle.wildlifeHits === 1 ? 'LAW VIOLATION' : 'VIOLATIONS'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
