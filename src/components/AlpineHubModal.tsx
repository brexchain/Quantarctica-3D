import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Compass,
  Footprints,
  MapPin,
  Mountain,
  Play,
  Radio,
  Sparkles,
  Wind,
  X,
} from 'lucide-react';
import {
  ALPINE_TRACKS,
  loadAlpineProgress,
  type AlpineTrackSpec,
} from '../data/alpineTracks';
import {
  ANTARCTICA_COAST_XZ,
  ICE_SHELVES,
  RESEARCH_STATIONS,
} from '../data/antarcticaData';
import { formatLatLon, latLonToXZ } from '../data/polarMath';
import type { AlpineStartMode } from '../types';
import { CountryFlag } from './CountryFlag';

interface AlpineHubModalProps {
  open: boolean;
  onClose: () => void;
  onLaunchTrack: (track: AlpineTrackSpec, mode: AlpineStartMode) => void;
}

function polyToSvgPoints(pts: Array<[number, number]>): string {
  return pts.map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`).join(' ');
}

function bearingCompassLabel(dx: number, dz: number): string {
  // In EPSG:3031 stereographic map, azimuth relative to grid north (-Z) or local tangent
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function AlpineHubModal({ open, onClose, onLaunchTrack }: AlpineHubModalProps) {
  const progress = useMemo(() => (open ? loadAlpineProgress() : {}), [open]);

  const completedCount = useMemo(
    () => ALPINE_TRACKS.filter((t) => progress[t.id]?.completed).length,
    [progress]
  );

  const nextChapter = useMemo(
    () => ALPINE_TRACKS.find((t) => !progress[t.id]?.completed) ?? ALPINE_TRACKS[0],
    [progress]
  );

  const [selectedId, setSelectedId] = useState<string>(nextChapter.id);

  useEffect(() => {
    if (open) {
      setSelectedId(nextChapter.id);
    }
  }, [open, nextChapter.id]);

  const selectedTrack = useMemo(
    () => ALPINE_TRACKS.find((t) => t.id === selectedId) ?? nextChapter,
    [selectedId, nextChapter]
  );

  const coastPath = useMemo(() => polyToSvgPoints(ANTARCTICA_COAST_XZ), []);

  const shelfPolys = useMemo(
    () =>
      ICE_SHELVES.filter((s) =>
        ['ross', 'ronne-filchner', 'amery', 'larsen-c'].includes(s.id)
      ).map((s) => ({
        id: s.id,
        name: s.name,
        points: polyToSvgPoints(s.poly),
      })),
    []
  );

  const trackPoints = useMemo(() => {
    return ALPINE_TRACKS.map((t) => {
      const [sx, sz] = latLonToXZ(t.summitLat, t.summitLon);
      const [dx, dz] = latLonToXZ(t.dropLat, t.dropLon);
      const vx = dx - sx;
      const vz = dz - sz;
      const dist = Math.hypot(vx, vz) || 0.001;
      // Ensure directional arrow is clearly legible on continental overview scale
      const arrowLen = Math.max(dist, 0.72);
      const ax = sx + (vx / dist) * arrowLen;
      const az = sz + (vz / dist) * arrowLen;
      return {
        track: t,
        sx,
        sz,
        dx,
        dz,
        ax,
        az,
        headingLabel: bearingCompassLabel(vx, vz),
      };
    });
  }, []);

  const expeditionPoly = useMemo(
    () => trackPoints.map((p) => `${p.dx.toFixed(3)},${p.dz.toFixed(3)}`).join(' '),
    [trackPoints]
  );

  const activePoint = useMemo(
    () => trackPoints.find((p) => p.track.id === selectedTrack.id) ?? trackPoints[0],
    [trackPoints, selectedTrack.id]
  );

  if (!open) return null;

  const selectedStation = RESEARCH_STATIONS.find((s) => s.id === selectedTrack.stationId);
  const selectedRec = progress[selectedTrack.id];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/84 backdrop-blur-md p-2.5 sm:p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-6xl max-h-[94vh] bg-[#08101e] border border-sky-500/40 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-start sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-900/80 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-400/30 shrink-0">
              <Mountain className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Operation Deep Ice · Antarctica Ski & Wingsuit Atlas
                </h2>
                <span className="font-[Oxanium] text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                  {completedCount} / {ALPINE_TRACKS.length} Stations
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect where each run begins & ends across Antarctica—dodge glacial crevasses, charging penguins & collect hidden relics.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Alpine Hub"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main 2-Column Content: Continental Map Overview (Left) + Track Selector Cards (Right) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT: Antarctica Continental Map Overview + Active Track Route Inspector */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#060d19] p-3.5 sm:p-4 flex flex-col gap-3 overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-sky-300">
                <Compass className="w-3.5 h-3.5" />
                <span>Continental Route Overview</span>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                South Polar EPSG:3031
              </span>
            </div>

            {/* Stereographic SVG Map of Antarctica */}
            <div className="relative rounded-xl bg-[#040a14] border border-sky-500/25 p-2 flex items-center justify-center">
              <svg
                viewBox="-7.9 -7.9 15.8 15.8"
                className="w-full max-h-[245px] sm:max-h-[275px] overflow-visible"
                role="img"
                aria-label="Antarctica expedition tracks map overview"
              >
                <defs>
                  <radialGradient id="antarcticaIceGrad" cx="50%" cy="50%" r="55%">
                    <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.96" />
                    <stop offset="70%" stopColor="#93c5fd" stopOpacity="0.88" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.72" />
                  </radialGradient>
                  <marker
                    id="routeArrow"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="4.5"
                    markerHeight="4.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#f59e0b" />
                  </marker>
                </defs>

                {/* Polar Graticule Rings & Meridians */}
                <circle
                  cx={0}
                  cy={0}
                  r={6.42}
                  fill="none"
                  stroke="#1e3a5f"
                  strokeWidth={0.04}
                  strokeDasharray="0.22 0.22"
                />
                <circle
                  cx={0}
                  cy={0}
                  r={3.9}
                  fill="none"
                  stroke="#172554"
                  strokeWidth={0.03}
                  strokeDasharray="0.16 0.22"
                />
                <line x1={-7.5} y1={0} x2={7.5} y2={0} stroke="#13223b" strokeWidth={0.03} />
                <line x1={0} y1={-7.5} x2={0} y2={7.5} stroke="#13223b" strokeWidth={0.03} />

                {/* Cardinal Meridian Labels */}
                <text x={0} y={-7.15} fill="#64748b" fontSize={0.44} textAnchor="middle" fontFamily="monospace">
                  0° AFR
                </text>
                <text x={7.0} y={0.15} fill="#64748b" fontSize={0.44} textAnchor="end" fontFamily="monospace">
                  90°E
                </text>
                <text x={0} y={7.45} fill="#64748b" fontSize={0.44} textAnchor="middle" fontFamily="monospace">
                  180° NZ
                </text>
                <text x={-7.0} y={0.15} fill="#64748b" fontSize={0.44} textAnchor="start" fontFamily="monospace">
                  90°W
                </text>

                {/* Ice Shelves */}
                {shelfPolys.map((s) => (
                  <polygon
                    key={s.id}
                    points={s.points}
                    fill="#38bdf8"
                    fillOpacity={0.25}
                    stroke="#38bdf8"
                    strokeOpacity={0.45}
                    strokeWidth={0.04}
                  />
                ))}

                {/* Antarctica Continent Silhouette */}
                <polygon
                  points={coastPath}
                  fill="url(#antarcticaIceGrad)"
                  stroke="#bae6fd"
                  strokeWidth={0.07}
                  strokeLinejoin="round"
                />

                {/* South Pole Marker */}
                <circle cx={0} cy={0} r={0.12} fill="#f43f5e" />
                <text x={0.22} y={-0.15} fill="#0f172a" fontSize={0.36} fontWeight="bold" fontFamily="monospace">
                  90°S
                </text>

                {/* Full 12-Chapter Tour Path */}
                <polyline
                  points={expeditionPoly}
                  fill="none"
                  stroke="#0284c7"
                  strokeOpacity={0.55}
                  strokeWidth={0.07}
                  strokeDasharray="0.18 0.16"
                />

                {/* All 12 Track Markers */}
                {trackPoints.map(({ track, dx, dz }) => {
                  const isActive = track.id === selectedTrack.id;
                  const done = !!progress[track.id]?.completed;
                  return (
                    <g
                      key={track.id}
                      onClick={() => setSelectedId(track.id)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={dx}
                        cy={dz}
                        r={isActive ? 0.34 : 0.21}
                        fill={isActive ? '#f59e0b' : done ? '#10b981' : '#0f172a'}
                        stroke="#ffffff"
                        strokeWidth={isActive ? 0.08 : 0.05}
                      />
                      <text
                        x={dx}
                        y={dz + 0.09}
                        fill={isActive ? '#0f172a' : '#ffffff'}
                        fontSize={0.22}
                        fontWeight="bold"
                        textAnchor="middle"
                        fontFamily="monospace"
                      >
                        {track.chapter}
                      </text>
                    </g>
                  );
                })}

                {/* Active Track Highlight: Amplified Summit -> Station Vector */}
                <circle
                  cx={activePoint.sx}
                  cy={activePoint.sz}
                  r={0.62}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={0.08}
                  strokeOpacity={0.75}
                />
                <line
                  x1={activePoint.sx}
                  y1={activePoint.sz}
                  x2={activePoint.ax}
                  y2={activePoint.az}
                  stroke="#f59e0b"
                  strokeWidth={0.14}
                  markerEnd="url(#routeArrow)"
                />
                <circle cx={activePoint.sx} cy={activePoint.sz} r={0.17} fill="#ef4444" stroke="#fff" strokeWidth={0.04} />
              </svg>

              {/* Legend pills inside map corner */}
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[9.5px] font-mono text-slate-300 pointer-events-none">
                <span className="bg-slate-950/80 px-1.5 py-0.5 rounded border border-white/10">
                  ● Summit Drop → Station
                </span>
                <span className="bg-slate-950/80 px-1.5 py-0.5 rounded border border-white/10 text-emerald-300">
                  ● Cleared
                </span>
              </div>
            </div>

            {/* Active Track "From -> To" & Vertical Drop Card */}
            <div className="rounded-xl bg-slate-900/75 border border-sky-500/35 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {selectedStation && <CountryFlag country={selectedStation.country} size="xs" />}
                    <span className="text-[10px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                      {selectedTrack.codename} · {selectedTrack.sectorLabel}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white mt-0.5 truncate">
                    {selectedTrack.name}
                  </h3>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 shrink-0">
                  Bear {activePoint.headingLabel}
                </span>
              </div>

              {/* From Summit -> To Station Explicit Endpoints */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-slate-950/80 border border-rose-500/30 p-2">
                  <div className="flex items-center gap-1 text-[9.5px] font-mono uppercase text-rose-300">
                    <MapPin className="w-3 h-3" />
                    <span>Start Summit ({selectedTrack.summitElevM}m)</span>
                  </div>
                  <div className="text-slate-100 font-semibold truncate mt-0.5">
                    {selectedTrack.name.split(' ')[0]} Peak
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                    {formatLatLon(selectedTrack.summitLat, selectedTrack.summitLon)}
                  </div>
                </div>

                <div className="rounded-lg bg-slate-950/80 border border-emerald-500/30 p-2">
                  <div className="flex items-center gap-1 text-[9.5px] font-mono uppercase text-emerald-300">
                    <FlagIcon />
                    <span>Finish Base ({selectedTrack.dropElevM}m)</span>
                  </div>
                  <div className="text-slate-100 font-semibold truncate mt-0.5">
                    {selectedTrack.stationName}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                    {formatLatLon(selectedTrack.dropLat, selectedTrack.dropLon)}
                  </div>
                </div>
              </div>

              {/* Mini Elevation Descent Profile + Hazards/Eggs Pill */}
              <div className="rounded-lg bg-slate-950/80 border border-slate-800 px-2.5 py-2">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                  <span>ELEVATION DROP (-{selectedTrack.verticalDropM}m)</span>
                  <span className="text-sky-300">
                    {(selectedTrack.lengthM / 1000).toFixed(2)} km · Par {selectedTrack.targetParSec}s
                  </span>
                </div>
                <svg viewBox="0 0 220 44" className="w-full h-11 overflow-visible">
                  <path
                    d={
                      selectedTrack.cliffDropCount === 2
                        ? 'M 2 6 L 54 14 L 64 26 L 122 29 L 132 38 L 195 40 L 218 40 L 218 44 L 2 44 Z'
                        : 'M 2 6 L 56 16 L 68 30 L 188 40 L 218 40 L 218 44 L 2 44 Z'
                    }
                    fill="#0284c7"
                    fillOpacity={0.28}
                    stroke="#38bdf8"
                    strokeWidth={1.6}
                  />
                  {/* Crevasse hazard pips */}
                  <circle cx={44} cy={13} r={2.2} fill="#f43f5e" />
                  <circle cx={90} cy={27} r={2.2} fill="#f43f5e" />
                  <circle cx={166} cy={39} r={2.2} fill="#f43f5e" />
                  {/* Easter egg relic marker */}
                  <circle cx={112} cy={24} r={2.4} fill="#fbbf24" />
                </svg>
                <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-300 mt-1">
                  <span className="inline-flex items-center gap-1 text-rose-300">
                    <AlertTriangle className="w-3 h-3" />4 Crevasses · 5 Attacking Penguins
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Sparkles className="w-3 h-3" />4 Hidden Facts
                  </span>
                </div>
              </div>

              {/* Story Snippet + Direct Launch */}
              <div className="flex items-start gap-2 text-[11px] text-slate-300 leading-snug bg-slate-950/60 rounded-lg p-2 border border-slate-800">
                <Radio className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                <span className="line-clamp-2">{selectedTrack.storyIntro}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLaunchTrack(selectedTrack, 'ski');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs shadow-lg cursor-pointer transition-all active:scale-95"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Ski Ch {selectedTrack.chapter}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLaunchTrack(selectedTrack, 'wingsuit');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg cursor-pointer transition-all active:scale-95"
                >
                  <Wind className="w-3.5 h-3.5" />
                  <span>Wingsuit Drop</span>
                </button>
              </div>
              {selectedRec?.completed && (
                <div className="text-[10px] font-mono text-emerald-300 text-center">
                  Best: {selectedRec.bestTimeSec.toFixed(1)}s · {selectedRec.topSpeedKmh} km/h ·{' '}
                  {selectedRec.bestScore.toLocaleString()} pts
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: All 12 Expedition Tracks Grid */}
          <div className="lg:col-span-7 p-3.5 sm:p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start">
            {ALPINE_TRACKS.map((track) => {
              const st = RESEARCH_STATIONS.find((s) => s.id === track.stationId);
              const rec = progress[track.id];
              const isSelected = track.id === selectedTrack.id;
              return (
                <div
                  key={track.id}
                  onMouseEnter={() => setSelectedId(track.id)}
                  onClick={() => setSelectedId(track.id)}
                  className={`group relative rounded-xl border p-3 transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
                    isSelected
                      ? 'border-amber-400/80 bg-sky-950/35 ring-1 ring-amber-400/40'
                      : rec?.completed
                        ? 'border-emerald-500/40 bg-emerald-950/15 hover:bg-slate-800/75'
                        : 'border-slate-800 bg-slate-900/55 hover:bg-slate-800/75 hover:border-sky-500/50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-sky-300">
                        {track.codename}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {rec?.completed && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{rec.bestTimeSec.toFixed(1)}s</span>
                          </span>
                        )}
                        <span
                          className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded border ${
                            track.difficulty === 'Expert Wingsuit'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : track.difficulty === 'Black Diamond'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                          }`}
                        >
                          {track.difficulty}
                        </span>
                      </div>
                    </div>

                    <div className="text-[13px] font-bold text-white leading-snug">
                      {track.name}
                    </div>

                    <div className="flex items-center gap-1.5 text-[10.5px] text-slate-300 flex-wrap">
                      {st && <CountryFlag country={st.country} size="xs" />}
                      <span className="font-medium text-slate-200">{track.stationName}</span>
                      <span className="text-slate-500">·</span>
                      <span className="font-mono text-sky-300">
                        {track.summitElevM}m → {track.dropElevM}m
                      </span>
                    </div>

                    <p className="text-[10.5px] text-slate-400 leading-snug line-clamp-2">
                      {track.summary}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    {rec?.completed ? (
                      <div className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-300">
                        <Award className="w-3 h-3 text-amber-300" />
                        <span>{rec.topSpeedKmh} km/h</span>
                      </div>
                    ) : (
                      <span className="text-[10px] font-mono text-slate-500">
                        {(track.lengthM / 1000).toFixed(1)}km · Par {track.targetParSec}s
                      </span>
                    )}

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                          onLaunchTrack(track, 'ski');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[10.5px] cursor-pointer transition-all active:scale-95"
                      >
                        <Footprints className="w-3 h-3" />
                        <span>Ski</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                          onLaunchTrack(track, 'wingsuit');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[10.5px] cursor-pointer transition-all active:scale-95"
                      >
                        <Wind className="w-3 h-3" />
                        <span>Suit</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-slate-900/95 border-t border-slate-800 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span>
            Controls: <strong className="text-slate-200">A / D</strong> Carve ·{' '}
            <strong className="text-slate-200">W / S</strong> Dive / Flare ·{' '}
            <strong className="text-slate-200">Space / F</strong> Jump & Wingsuit (Leap over crevasses & penguins!) ·{' '}
            <strong className="text-slate-200">C</strong> Visor Cam
          </span>
          <span className="font-mono text-sky-400">Hover or click any track to inspect route</span>
        </div>
      </div>
    </div>
  );
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 16 16" className="w-3 h-3 fill-current" aria-hidden="true">
      <path d="M3 2v12h1.5V9.5h7.2L10.3 6l1.4-3.5H3z" />
    </svg>
  );
}
