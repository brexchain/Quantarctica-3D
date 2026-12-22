import { useMemo, useState } from 'react';
import { sampleTransectProfile } from '../data/antarcticaData';
import type { HourlyPoint } from '../types';

type MetricKey = 'temperatureC' | 'windSpeedMs' | 'pressureHpa';

const METRIC_META: Record<MetricKey, { label: string; unit: string; color: string }> = {
  temperatureC: { label: 'Temp', unit: '°C', color: '#38bdf8' },
  windSpeedMs: { label: 'Wind', unit: 'm/s', color: '#fbbf24' },
  pressureHpa: { label: 'Pres', unit: 'hPa', color: '#34d399' },
};

export function StationMeteorogram({ hourly }: { hourly: HourlyPoint[] }) {
  const [metric, setMetric] = useState<MetricKey>('temperatureC');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const meta = METRIC_META[metric];
  const width = 248;
  const height = 74;
  const padX = 6;
  const padY = 10;

  const { pathD, fillD, minV, maxV, pts } = useMemo(() => {
    if (!hourly || hourly.length < 2) {
      return { pathD: '', fillD: '', minV: 0, maxV: 0, pts: [] as Array<{ x: number; y: number; v: number; label: string }> };
    }
    const vals = hourly.map((h) => h[metric]);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const span = Math.max(1, hi - lo);
    const points = hourly.map((h, i) => {
      const x = padX + (i / (hourly.length - 1)) * (width - padX * 2);
      const y = height - padY - ((h[metric] - lo) / span) * (height - padY * 2);
      return { x, y, v: h[metric], label: h.hourLabel };
    });
    const d = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const fill = `${d} L${points[points.length - 1].x.toFixed(1)},${height - 2} L${points[0].x.toFixed(1)},${height - 2} Z`;
    return { pathD: d, fillD: fill, minV: lo, maxV: hi, pts: points };
  }, [hourly, metric]);

  if (!hourly || hourly.length < 2) return null;
  const activePt = hoverIdx !== null && pts[hoverIdx] ? pts[hoverIdx] : null;

  return (
    <div className="mt-2.5 pt-2.5 border-t border-slate-800/90">
      <div className="flex items-center justify-between gap-1 mb-1.5">
        <span className="text-[10px] font-mono text-slate-400">48h Forecast</span>
        <div className="flex items-center gap-0.5">
          {(Object.keys(METRIC_META) as MetricKey[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setMetric(k)}
              className={`px-1.5 py-0.5 rounded text-[9px] font-medium transition-colors cursor-pointer ${
                metric === k
                  ? 'bg-slate-700 text-slate-50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {METRIC_META[k].label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative bg-slate-950/60 border border-slate-800/80 rounded p-1">
        <svg
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="block overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverIdx(Math.round(frac * (pts.length - 1)));
          }}
        >
          <path d={fillD} fill={meta.color} opacity="0.14" />
          <path d={pathD} fill="none" stroke={meta.color} strokeWidth="1.6" strokeLinejoin="round" />
          {activePt && (
            <>
              <line
                x1={activePt.x}
                x2={activePt.x}
                y1={2}
                y2={height - 2}
                stroke="#94a3b8"
                strokeWidth="0.7"
                strokeDasharray="2,2"
              />
              <circle cx={activePt.x} cy={activePt.y} r="3" fill={meta.color} stroke="#070c15" strokeWidth="1.2" />
            </>
          )}
        </svg>
        <div className="flex items-center justify-between text-[9px] font-mono tabular-nums text-slate-400 mt-0.5 px-1">
          <span>
            {activePt
              ? `${activePt.label}: ${activePt.v.toFixed(1)} ${meta.unit}`
              : `${minV.toFixed(1)} – ${maxV.toFixed(1)} ${meta.unit}`}
          </span>
          <span>UTC</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive Bedmap cross-section SVG slicing directly through the South Pole
 * along `angleDeg`, displaying ocean floor, subglacial bedrock, and ice sheet.
 */
export function TransectProfileChart({ angleDeg }: { angleDeg: number }) {
  const samples = useMemo(() => sampleTransectProfile(angleDeg, 96), [angleDeg]);
  const w = 440;
  const h = 92;
  const padL = 32;
  const padR = 8;
  const padT = 8;
  const padB = 16;

  // Vertical range: -5500m to +4600m
  const yMin = -5500;
  const yMax = 4600;
  const toX = (i: number) => padL + (i / (samples.length - 1)) * (w - padL - padR);
  const toY = (m: number) => padT + ((yMax - m) / (yMax - yMin)) * (h - padT - padB);
  const seaY = toY(0);

  const icePath = useMemo(() => {
    const top = samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(Math.max(0, s.iceSurfaceM)).toFixed(1)}`)
      .join(' ');
    const bot = [...samples]
      .reverse()
      .map((s, ri) => {
        const i = samples.length - 1 - ri;
        const base = s.isLand ? s.bedrockM : s.isIceShelf ? -260 : 0;
        return `L${toX(i).toFixed(1)},${toY(base).toFixed(1)}`;
      })
      .join(' ');
    return `${top} ${bot} Z`;
  }, [samples]);

  const bedrockPath = useMemo(() => {
    const top = samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(s.isLand ? s.bedrockM : s.bathymetryM).toFixed(1)}`)
      .join(' ');
    return `${top} L${toX(samples.length - 1).toFixed(1)},${h - padB} L${toX(0).toFixed(1)},${h - padB} Z`;
  }, [samples]);

  const maxIceM = useMemo(() => Math.max(...samples.map((s) => s.iceSurfaceM)), [samples]);
  const minBedM = useMemo(() => Math.min(...samples.map((s) => (s.isLand ? s.bedrockM : s.bathymetryM))), [samples]);
  const oppLon = (angleDeg + 180) % 360;
  const fmtAz = (deg: number) => (deg === 0 ? '0°' : deg === 180 ? '180°' : deg < 180 ? `${deg}°E` : `${360 - deg}°W`);

  return (
    <div className="bg-slate-950/75 border border-slate-700/60 rounded px-2.5 py-1.5">
      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-300 mb-1">
        <span>Bedmap slice · {fmtAz(oppLon)} ↔ 90°S ↔ {fmtAz(angleDeg)}</span>
        <span className="text-sky-300">Peak {maxIceM.toLocaleString()} m · Low {minBedM.toLocaleString()} m</span>
      </div>
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} className="block">
        {/* Ocean fill */}
        <rect x={padL} y={seaY} width={w - padL - padR} height={h - padB - seaY} fill="#0b2847" opacity="0.65" />
        {/* Ice sheet cross-section */}
        <path d={icePath} fill="#93d5f5" opacity="0.78" stroke="#e0f2fe" strokeWidth="0.9" />
        {/* Bedrock cross-section */}
        <path d={bedrockPath} fill="#5c4738" stroke="#b08e6e" strokeWidth="0.9" />
        {/* Sea level datum */}
        <line x1={padL} x2={w - padR} y1={seaY} y2={seaY} stroke="#38bdf8" strokeWidth="0.7" strokeDasharray="3,2" opacity="0.7" />
        {/* South Pole centerline */}
        <line x1={(padL + w - padR) * 0.5} x2={(padL + w - padR) * 0.5} y1={padT} y2={h - padB} stroke="#f59e0b" strokeWidth="0.7" strokeDasharray="2,2" opacity="0.75" />
        {/* Y-axis ticks */}
        <text x={padL - 4} y={toY(4000) + 3} fontSize="8" fill="#94a3b8" textAnchor="end" fontFamily="IBM Plex Mono">+4k</text>
        <text x={padL - 4} y={seaY + 3} fontSize="8" fill="#38bdf8" textAnchor="end" fontFamily="IBM Plex Mono">0m</text>
        <text x={padL - 4} y={toY(-4000) + 3} fontSize="8" fill="#94a3b8" textAnchor="end" fontFamily="IBM Plex Mono">-4k</text>
        {/* X-axis ticks */}
        <text x={padL} y={h - 4} fontSize="8" fill="#94a3b8" fontFamily="IBM Plex Mono">-3,000 km</text>
        <text x={(padL + w - padR) * 0.5} y={h - 4} fontSize="8" fill="#fbbf24" textAnchor="middle" fontFamily="IBM Plex Mono">90°S</text>
        <text x={w - padR} y={h - 4} fontSize="8" fill="#94a3b8" textAnchor="end" fontFamily="IBM Plex Mono">+3,000 km</text>
      </svg>
    </div>
  );
}
