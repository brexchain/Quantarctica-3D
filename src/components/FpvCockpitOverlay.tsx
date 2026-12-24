import {
  AlertTriangle,
  BatteryCharging,
  Compass,
  LogOut,
  Navigation,
  Scale,
  Snowflake,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import { formatLatLon } from '../data/polarMath';
import type { VehicleTelemetry } from '../types';

interface FpvCockpitOverlayProps {
  vehicle: VehicleTelemetry;
  onExit?: () => void;
  onEnterStationWalk?: (stationId: string) => void;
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

function computeWindChillC(tempC: number, windMs: number): number {
  const windKmh = Math.max(4.8, windMs * 3.6);
  if (tempC > 10) return tempC;
  return 13.12 + 0.6215 * tempC - 11.37 * Math.pow(windKmh, 0.16) + 0.3965 * tempC * Math.pow(windKmh, 0.16);
}

/**
 * Artificial Horizon / Gyroscope instrument showing live Pitch & Bank/Roll.
 */
function GyroAttitudeGauge({
  pitchDeg,
  rollDeg,
  accent,
}: {
  pitchDeg: number;
  rollDeg: number;
  accent: string;
}) {
  const pitchOffset = Math.max(-18, Math.min(18, pitchDeg)) * 1.1;
  return (
    <div className="flex flex-col items-center shrink-0">
      <div className="relative w-[76px] h-[76px] rounded-full border-2 border-slate-600/80 bg-[#050b16] overflow-hidden shadow-inner">
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <defs>
            <clipPath id="gyro-clip">
              <circle cx="50" cy="50" r="46" />
            </clipPath>
          </defs>
          <g clipPath="url(#gyro-clip)">
            <g transform={`translate(50 50) rotate(${rollDeg}) translate(0 ${pitchOffset})`}>
              {/* Polar sky upper half */}
              <rect x="-80" y="-90" width="160" height="90" fill="#133a63" />
              {/* Antarctic ice horizon lower half */}
              <rect x="-80" y="0" width="160" height="90" fill="#5c3d28" />
              {/* Horizon crisp line */}
              <line x1="-80" y1="0" x2="80" y2="0" stroke="#f8fafc" strokeWidth="1.8" />
              {/* Pitch ladder rungs */}
              {[-20, -10, 10, 20].map((p) => (
                <g key={p} transform={`translate(0 ${-p * 1.1})`}>
                  <line x1="-14" y1="0" x2="14" y2="0" stroke="#cbd5e1" strokeWidth="1" strokeOpacity="0.75" />
                </g>
              ))}
            </g>
          </g>
          {/* Outer bank angle arc */}
          <path d="M 18,32 A 38,38 0 0,1 82,32" fill="none" stroke="#64748b" strokeWidth="1" strokeDasharray="3 4" />
          <polygon points="50,12 47,18 53,18" fill={accent} />
          {/* Fixed vehicle reticle */}
          <path
            d="M 24,50 L 40,50 L 44,54 M 76,50 L 60,50 L 56,54"
            fill="none"
            stroke={accent}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="50" cy="50" r="2.2" fill={accent} />
        </svg>
      </div>
      <div className="text-[8.5px] font-mono tabular-nums text-slate-400 mt-0.5 leading-none">
        GYRO {pitchDeg >= 0 ? `+${pitchDeg}` : pitchDeg}° / {rollDeg >= 0 ? `+${rollDeg}` : rollDeg}°
      </div>
    </div>
  );
}

/**
 * Circular rotating Compass Rose with Nearest Station bearing bug.
 */
function CompassRoseGauge({
  headingDeg,
  stationBearingDeg,
  accent,
}: {
  headingDeg: number;
  stationBearingDeg: number;
  accent: string;
}) {
  return (
    <div className="flex flex-col items-center shrink-0">
      <div className="relative w-[76px] h-[76px] rounded-full border-2 border-slate-600/80 bg-[#050b16] shadow-inner">
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <g transform={`rotate(${-headingDeg} 50 50)`}>
            <circle cx="50" cy="50" r="42" fill="none" stroke="#1e293b" strokeWidth="1.2" />
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => {
              const rad = ((a - 90) * Math.PI) / 180;
              const r1 = a % 90 === 0 ? 35 : 38;
              return (
                <line
                  key={a}
                  x1={50 + Math.cos(rad) * r1}
                  y1={50 + Math.sin(rad) * r1}
                  x2={50 + Math.cos(rad) * 43}
                  y2={50 + Math.sin(rad) * 43}
                  stroke={a === 0 ? '#f87171' : '#64748b'}
                  strokeWidth={a % 90 === 0 ? 1.8 : 1}
                />
              );
            })}
            <text x="50" y="21" textAnchor="middle" fill="#f87171" fontSize="10" fontWeight="bold" fontFamily="monospace">
              N
            </text>
            <text x="80" y="53" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">
              E
            </text>
            <text x="50" y="85" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">
              S
            </text>
            <text x="20" y="53" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">
              W
            </text>
            {/* Nearest station gold homing bug */}
            <g transform={`rotate(${stationBearingDeg} 50 50)`}>
              <polygon points="50,9 46.5,15.5 53.5,15.5" fill="#34d399" />
            </g>
          </g>
          {/* Fixed top lubber triangle & center vehicle silhouette */}
          <polygon points="50,3 46.5,9 53.5,9" fill={accent} />
          <path d="M 50,41 L 54,55 L 50,52 L 46,55 Z" fill="#e2e8f0" />
        </svg>
      </div>
      <div className="text-[8.5px] font-mono tabular-nums text-slate-300 mt-0.5 leading-none">
        HDG {String(headingDeg).padStart(3, '0')}° {getCardinal(headingDeg)}
      </div>
    </div>
  );
}

export function FpvCockpitOverlay({ vehicle, onExit, onEnterStationWalk }: FpvCockpitOverlayProps) {
  const isAir = vehicle.kind === 'twin-otter';
  const accent = isAir ? '#34d399' : '#fbbf24';
  const maxGauge = isAir ? 220 : 75;
  const pct = Math.max(0, Math.min(1, vehicle.speedValue / maxGauge));
  const arcLen = 138;
  const dashOffset = arcLen * (1 - pct);
  const wildlifeAlert = vehicle.nearestPenguinDistM !== null && vehicle.nearestPenguinDistM <= 26;
  const windChillC = computeWindChillC(vehicle.ambientTempC, vehicle.windSpeedMs);
  const powerPct = Math.round(pct * 100);
  const solarStatus =
    vehicle.solarElevDeg > 6
      ? 'High Sun'
      : vehicle.solarElevDeg > 0
        ? 'Low Sun / Midnight'
        : vehicle.solarElevDeg > -6
          ? 'Polar Twilight'
          : 'Polar Night';
  const magWarn = vehicle.lat < -64 && vehicle.lon > 120 && vehicle.lon < 165;

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none overflow-hidden">
      {/* Subtle windshield tint & corner frost vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, transparent 56%, rgba(4, 10, 20, 0.44) 100%)',
        }}
      />

      {/* Top Windshield Visor Frame & Rear-View Mirror (hidden on compact mobile landscape) */}
      <div className="hidden md:block absolute top-0 left-0 right-0 h-[34px] bg-gradient-to-b from-[#0b1018] via-[#0e1520]/90 to-transparent border-b border-slate-700/35" />
      <div className="hidden md:flex absolute top-3 left-1/2 -translate-x-1/2 flex-col items-center">
        <div className="w-1 h-4 bg-[#171f2b]" />
        <div className="w-[116px] h-[22px] rounded-md bg-[#0a0f17] border border-slate-600/50 shadow-lg flex items-center justify-center">
          <span className="text-[8.5px] font-mono tracking-widest text-slate-400">
            {isAir ? 'DHC-6 COCKPIT' : 'PISTENBULLY CAB'}
          </span>
        </div>
      </div>

      {/* Prominent Red Exit Button in Cockpit (optional, hidden when top vehicle bar already shows Exit) */}
      {onExit && (
        <div className="absolute top-3 right-4 z-20 pointer-events-auto">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-xs shadow-xl shadow-red-600/40 border border-red-300 transition-all active:scale-95 cursor-pointer"
            title="Exit Cockpit and return to Polar Atlas"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit {isAir ? 'Flight' : 'Snowcat'}</span>
          </button>
        </div>
      )}

      {/* Angled Left & Right Cab A-Pillars + Dashboard Hood Sill (desktop only so mobile stays wide open) */}
      <svg
        className="hidden md:block absolute inset-0 w-full h-full"
        viewBox="0 0 1000 600"
        preserveAspectRatio="none"
      >
        <polygon points="0,0 52,0 14,600 0,600" fill="#090e16" />
        <line x1="52" y1="0" x2="14" y2="600" stroke="#334155" strokeWidth="1.5" strokeOpacity="0.65" />
        <polygon points="1000,0 948,0 986,600 1000,600" fill="#090e16" />
        <line x1="948" y1="0" x2="986" y2="600" stroke="#334155" strokeWidth="1.5" strokeOpacity="0.65" />

        {isAir ? (
          <path
            d="M 8,486 Q 500,466 992,486 L 1000,600 L 0,600 Z"
            fill="#070c14"
            stroke="#334155"
            strokeWidth="2"
            strokeOpacity="0.7"
          />
        ) : (
          <>
            {/* Amber snowplow blade glimpsed over the front hood */}
            <path
              d="M 285,478 Q 500,462 715,478 L 732,494 L 268,494 Z"
              fill="#b45309"
              fillOpacity="0.74"
              stroke="#fbbf24"
              strokeWidth="1.2"
              strokeOpacity="0.58"
            />
            {/* Resting windshield wipers */}
            <line x1="165" y1="490" x2="355" y2="462" stroke="#1e293b" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="650" y1="490" x2="835" y2="464" stroke="#1e293b" strokeWidth="3.5" strokeLinecap="round" />
            {/* Dark cab dashboard cowl */}
            <path
              d="M 0,492 Q 500,474 1000,492 L 1000,600 L 0,600 Z"
              fill="#070c14"
              stroke="#334155"
              strokeWidth="2"
              strokeOpacity="0.75"
            />
          </>
        )}
      </svg>

      {/* Center Artificial Horizon Crosshair HUD for Twin Otter */}
      {isAir && (
        <div
          className="absolute top-[46%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[130px] h-[80px] flex items-center justify-center opacity-55"
          style={{
            transform: `translate(-50%, -50%) rotate(${vehicle.rollDeg}deg) translateY(${vehicle.pitchDeg * 1.5}px)`,
          }}
        >
          <div className="w-8 sm:w-10 h-[1.5px] bg-emerald-400" />
          <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border border-emerald-400 mx-2" />
          <div className="w-8 sm:w-10 h-[1.5px] bg-emerald-400" />
        </div>
      )}

      {/* ULTRA-COMPACT MOBILE / LANDSCAPE HUD STRIP */}
      <div className="flex md:hidden absolute bottom-1.5 left-2 right-2 px-2.5 py-1.5 rounded-lg bg-[#050a13]/90 border border-slate-700/80 shadow-xl items-center justify-between gap-2 font-mono tabular-nums text-[10px] overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-sm font-bold leading-none" style={{ color: accent }}>
            {vehicle.speedValue}
          </span>
          <span className="text-[8.5px] text-slate-400 uppercase">{vehicle.speedUnit}</span>
        </div>
        <span className="text-slate-600">·</span>
        <span className="flex items-center gap-0.5 text-slate-100 shrink-0">
          <Compass className="w-3 h-3 text-amber-400" />
          {String(vehicle.headingDeg).padStart(3, '0')}°
        </span>
        <span className="text-slate-600">·</span>
        <span className="text-sky-300 shrink-0">{vehicle.altitudeM.toLocaleString()}m</span>
        <span className="text-slate-600">·</span>
        <span className="text-cyan-200 shrink-0">{vehicle.ambientTempC.toFixed(0)}°C</span>
        <span className="hidden min-[460px]:inline text-slate-600">·</span>
        <span className="hidden min-[460px]:inline text-emerald-300 truncate max-w-[140px]">
          {vehicle.nearestStationName} ({vehicle.nearestStationDistKm}km)
        </span>
        {wildlifeAlert && (
          <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-bold text-[9px] shrink-0">
            PENGUINS ~{vehicle.nearestPenguinDistM}m!
          </span>
        )}
      </div>

      {/* FULL-BOTTOM COCKPIT / VEHICLE INSTRUMENT CONSOLE (desktop) */}
      <div className="hidden md:flex absolute bottom-2 left-3 right-3 max-w-[1140px] mx-auto px-3.5 py-2 rounded-xl bg-[#050a13]/96 border border-slate-700/85 shadow-2xl items-center justify-between gap-3 overflow-x-auto">
        {/* 1. Speedometer & Throttle / Power */}
        <div className="flex items-center gap-2.5 pr-3 border-r border-slate-800 shrink-0">
          <div className="relative w-[88px] h-[64px] flex items-end justify-center">
            <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 66">
              <path
                d="M 10,56 A 42,42 0 0,1 90,56"
                fill="none"
                stroke="#1e293b"
                strokeWidth="7.5"
                strokeLinecap="round"
              />
              <path
                d="M 10,56 A 42,42 0 0,1 90,56"
                fill="none"
                stroke={accent}
                strokeWidth="7.5"
                strokeLinecap="round"
                strokeDasharray={arcLen}
                strokeDashoffset={dashOffset}
                style={{ transition: 'stroke-dashoffset 120ms linear' }}
              />
            </svg>
            <div className="text-center leading-none mb-0.5">
              <div className="text-xl font-mono font-bold tabular-nums" style={{ color: accent }}>
                {vehicle.speedValue}
              </div>
              <div className="text-[8.5px] font-mono text-slate-400 uppercase">{vehicle.speedUnit}</div>
            </div>
          </div>
          <div className="space-y-1 font-mono tabular-nums text-[9.5px] w-[76px]">
            <div className="flex justify-between text-slate-400">
              <span>{isAir ? 'THR' : 'PWR'}</span>
              <span className="text-slate-100">{powerPct}%</span>
            </div>
            <div className="h-1.5 rounded bg-slate-800 overflow-hidden">
              <div className="h-full" style={{ width: `${powerPct}%`, backgroundColor: accent }} />
            </div>
            <div className="flex justify-between text-slate-400">
              <span>{isAir ? 'FUEL' : 'DSL'}</span>
              <span className="text-emerald-300">86%</span>
            </div>
          </div>
        </div>

        {/* 2. Gyroscope / Artificial Horizon Dial */}
        <div className="pr-3 border-r border-slate-800 shrink-0">
          <GyroAttitudeGauge pitchDeg={vehicle.pitchDeg} rollDeg={vehicle.rollDeg} accent={accent} />
        </div>

        {/* 3. Rotating Compass Rose + Nearest Station Bug */}
        <div className="pr-3 border-r border-slate-800 shrink-0">
          <CompassRoseGauge
            headingDeg={vehicle.headingDeg}
            stationBearingDeg={vehicle.nearestStationBearingDeg}
            accent={accent}
          />
        </div>

        {/* 4. Navigation, Altitude & Subglacial Ice Radar */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 pr-3 border-r border-slate-800 font-mono tabular-nums text-[10px] min-w-[248px] shrink-0">
          <div>
            <div className="text-[8.5px] text-slate-400">ALTITUDE / SURF</div>
            <div className="text-sky-300 font-semibold">{vehicle.altitudeM.toLocaleString()} m</div>
          </div>
          <div>
            <div className="text-[8.5px] text-slate-400">ICE BELOW</div>
            <div className="text-cyan-200 font-semibold">
              {vehicle.iceThicknessM > 0 ? `${vehicle.iceThicknessM.toLocaleString()} m` : 'Sea / Shelf'}
            </div>
          </div>
          <div>
            <div className="text-[8.5px] text-slate-400 flex items-center gap-1">
              <Navigation className="w-2.5 h-2.5 text-emerald-400" /> NEAREST BASE
            </div>
            {onEnterStationWalk && vehicle.nearestStationDistKm <= 280 ? (
              <button
                type="button"
                onClick={() => onEnterStationWalk(vehicle.nearestStationId)}
                className="text-amber-300 hover:text-amber-200 underline decoration-amber-400/60 font-semibold truncate max-w-[126px] cursor-pointer text-left"
                title={`Enter ${vehicle.nearestStationName} 1:1 station area`}
              >
                {vehicle.nearestStationName} ({vehicle.nearestStationDistKm} km)
              </button>
            ) : (
              <div className="text-emerald-300 font-semibold truncate max-w-[116px]">
                {vehicle.nearestStationName} ({vehicle.nearestStationDistKm} km)
              </div>
            )}
          </div>
          <div>
            <div className="text-[8.5px] text-slate-400 flex items-center gap-1">
              <Compass className="w-2.5 h-2.5 text-amber-400" /> SOUTH POLE
            </div>
            <div className="text-amber-200 font-semibold">
              {vehicle.distanceFromPoleKm.toLocaleString()} km
            </div>
          </div>
          <div className="col-span-2 text-[9px] text-slate-400 pt-0.5 border-t border-slate-800/80 flex justify-between">
            <span>{formatLatLon(vehicle.lat, vehicle.lon)}</span>
            <span className="text-slate-300">{vehicle.zone}</span>
          </div>
        </div>

        {/* 5. Outside Environment, Cabin Temp, Sun & Fun Polar Alerts */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono tabular-nums text-[10px] min-w-[260px] flex-1">
          <div className="flex items-center justify-between gap-1 bg-slate-900/75 border border-slate-800 rounded px-2 py-0.5">
            <span className="text-slate-400 flex items-center gap-1">
              <Thermometer className="w-3 h-3 text-sky-400" /> EXT
            </span>
            <span className="text-sky-200 font-semibold">{vehicle.ambientTempC.toFixed(1)} °C</span>
          </div>
          <div className="flex items-center justify-between gap-1 bg-slate-900/75 border border-slate-800 rounded px-2 py-0.5">
            <span className="text-slate-400 flex items-center gap-1">
              <Snowflake className="w-3 h-3 text-cyan-300" /> CHILL
            </span>
            <span className="text-cyan-200 font-semibold">{windChillC.toFixed(0)} °C</span>
          </div>

          <div className="flex items-center justify-between gap-1 bg-slate-900/75 border border-slate-800 rounded px-2 py-0.5">
            <span className="text-slate-400 flex items-center gap-1">
              <Wind className="w-3 h-3 text-slate-300" /> WIND
            </span>
            <span className="text-slate-100">
              {vehicle.windSpeedMs.toFixed(1)} m/s
            </span>
          </div>
          <div className="flex items-center justify-between gap-1 bg-slate-900/75 border border-slate-800 rounded px-2 py-0.5">
            <span className="text-slate-400 flex items-center gap-1">
              <Sun className="w-3 h-3 text-amber-300" /> SUN
            </span>
            <span className="text-amber-200 truncate">
              {vehicle.solarElevDeg >= 0 ? `+${vehicle.solarElevDeg.toFixed(0)}°` : `${vehicle.solarElevDeg.toFixed(0)}°`} · {solarStatus}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1 bg-slate-900/75 border border-slate-800 rounded px-2 py-0.5">
            <span className="text-slate-400 flex items-center gap-1">
              <BatteryCharging className="w-3 h-3 text-emerald-400" /> CABIN
            </span>
            <span className="text-emerald-300">+21.4 °C · {magWarn ? 'MAG DRIFT!' : 'GRID OK'}</span>
          </div>

          <div
            className={`flex items-center justify-between gap-1 rounded px-2 py-0.5 border text-[9.5px] ${
              wildlifeAlert
                ? 'bg-red-500/25 border-red-400/75 text-red-200 font-semibold'
                : vehicle.wildlifeHits > 0
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-slate-900/75 border-slate-800 text-slate-400'
            }`}
          >
            {vehicle.wildlifeHits > 0 ? (
              <Scale className="w-3 h-3 text-amber-300 shrink-0" />
            ) : (
              <AlertTriangle className={`w-3 h-3 shrink-0 ${wildlifeAlert ? 'text-red-300' : 'text-slate-500'}`} />
            )}
            <span className="truncate">
              {wildlifeAlert
                ? `PENGUINS ~${vehicle.nearestPenguinDistM}m!`
                : vehicle.wildlifeHits > 0
                  ? `${vehicle.wildlifeHits} TREATY FINES`
                  : 'WILDLIFE CLEAR'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
