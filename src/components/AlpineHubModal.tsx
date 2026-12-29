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
  Plus,
  Radio,
  Route,
  Sparkles,
  Trash2,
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
import type { AlpineDifficultyMode, AlpineStartMode } from '../types';
import { CountryFlag } from './CountryFlag';

interface AlpineHubModalProps {
  open: boolean;
  onClose: () => void;
  difficultyMode?: AlpineDifficultyMode;
  onChangeDifficulty?: (mode: AlpineDifficultyMode) => void;
  onLaunchTrack: (track: AlpineTrackSpec, mode: AlpineStartMode) => void;
  onLaunchRoute?: (
    tracks: AlpineTrackSpec[],
    mode: AlpineStartMode,
    difficulty: AlpineDifficultyMode
  ) => void;
}

const ANOMALY_DESTINATIONS = [
  'Qinling Station (China · near McMurdo)',
  'Neumayer III (Live Cam · Germany)',
  'McMurdo Station (Live Cam · USA)',
];

function getAnomalyTargetForChapter(chapter: number): string {
  return ANOMALY_DESTINATIONS[(chapter - 1) % ANOMALY_DESTINATIONS.length];
}

function polyToSvgPoints(pts: Array<[number, number]>): string {
  return pts.map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`).join(' ');
}

function bearingCompassLabel(dx: number, dz: number): string {
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function AlpineHubModal({
  open,
  onClose,
  difficultyMode = 'easy',
  onChangeDifficulty,
  onLaunchTrack,
  onLaunchRoute,
}: AlpineHubModalProps) {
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
  const [startMode, setStartMode] = useState<AlpineStartMode>('ski');
  const [localDifficulty, setLocalDifficulty] = useState<AlpineDifficultyMode>(difficultyMode);
  const [chainMode, setChainMode] = useState(false);
  const [routeIds, setRouteIds] = useState<string[]>([nextChapter.id]);

  useEffect(() => {
    setLocalDifficulty(difficultyMode);
  }, [difficultyMode]);

  useEffect(() => {
    if (open) {
      setSelectedId(nextChapter.id);
      setRouteIds([nextChapter.id]);
      setChainMode(false);
    }
  }, [open, nextChapter.id]);

  const activeDifficulty = onChangeDifficulty ? difficultyMode : localDifficulty;
  const setActiveDifficulty = (mode: AlpineDifficultyMode) => {
    setLocalDifficulty(mode);
    onChangeDifficulty?.(mode);
  };

  const selectedTrack = useMemo(
    () => ALPINE_TRACKS.find((t) => t.id === selectedId) ?? nextChapter,
    [selectedId, nextChapter]
  );

  const routeQueue = useMemo(
    () =>
      routeIds
        .map((id) => ALPINE_TRACKS.find((t) => t.id === id))
        .filter((t): t is AlpineTrackSpec => Boolean(t)),
    [routeIds]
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

  const pointById = useMemo(() => {
    const map = new Map<string, (typeof trackPoints)[number]>();
    for (const p of trackPoints) map.set(p.track.id, p);
    return map;
  }, [trackPoints]);

  const activePoint = pointById.get(selectedTrack.id) ?? trackPoints[0];

  const routePolyPoints = useMemo(() => {
    if (routeIds.length < 2) return '';
    return routeIds
      .map((id) => pointById.get(id))
      .filter((p): p is (typeof trackPoints)[number] => Boolean(p))
      .map((p) => `${p.dx.toFixed(3)},${p.dz.toFixed(3)}`)
      .join(' ');
  }, [routeIds, pointById]);

  if (!open) return null;

  const selectedStation = RESEARCH_STATIONS.find((s) => s.id === selectedTrack.stationId);
  const selectedRec = progress[selectedTrack.id];
  const anomalyTarget = getAnomalyTargetForChapter(selectedTrack.chapter);

  const handleStationPick = (trackId: string) => {
    setSelectedId(trackId);
    if (chainMode) {
      setRouteIds((prev) => {
        if (prev.includes(trackId)) {
          return prev.length > 1 ? prev.filter((id) => id !== trackId) : prev;
        }
        return [...prev, trackId];
      });
    } else {
      setRouteIds([trackId]);
    }
  };

  const handleToggleQueue = (trackId: string) => {
    setSelectedId(trackId);
    setChainMode(true);
    setRouteIds((prev) => {
      if (prev.includes(trackId)) {
        return prev.length > 1 ? prev.filter((id) => id !== trackId) : prev;
      }
      return [...prev, trackId];
    });
  };

  const handlePlay = () => {
    const finalQueue = routeQueue.length > 0 ? routeQueue : [selectedTrack];
    onClose();
    if (onLaunchRoute) {
      onLaunchRoute(finalQueue, startMode, activeDifficulty);
    } else {
      onLaunchTrack(finalQueue[0], startMode);
    }
  };

  const handleClearRoute = () => {
    setRouteIds([selectedTrack.id]);
    setChainMode(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-2 sm:p-4">
      <div className="relative w-full max-w-6xl h-[94vh] bg-[#07101f] border border-sky-500/40 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Compact Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-sky-500/20 text-sky-400 border border-sky-400/30 shrink-0">
              <Mountain className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                  Ski &amp; Fly Antarctica — Pick Your Location
                </h2>
                <span className="font-[Oxanium] text-[10.5px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                  {completedCount} / {ALPINE_TRACKS.length} Cleared
                </span>
              </div>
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

        {/* Scrollable Body: HERO MAP FIRST -> DETAILS & GRID BELOW */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          {/* HERO: Full-Width Interactive Antarctica Map with Floating Controls */}
          <section className="relative bg-[#040a14] border-b border-sky-500/25 px-3 sm:px-5 pt-3 pb-3 flex flex-col gap-2.5 shrink-0">
            {/* Top Instruction Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-sky-200 font-medium">
                <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>
                  Click any station to select · Enable{' '}
                  <strong className="text-amber-300">Chain Route</strong> to play multiple stops continuously
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Selected
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> Cleared
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" /> Queued Stop
                </span>
              </div>
            </div>

            {/* Large Centered Stereographic Map */}
            <div className="relative w-full flex items-center justify-center rounded-xl bg-[#030811] border border-slate-800/80 py-2 px-2">
              <svg
                viewBox="-8.1 -7.8 16.2 15.6"
                className="w-full max-w-[680px] h-[300px] sm:h-[360px] lg:h-[395px] overflow-visible"
                role="img"
                aria-label="Interactive Antarctica ski and wingsuit route map"
              >
                <defs>
                  <radialGradient id="hubIceGrad" cx="50%" cy="50%" r="55%">
                    <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.96" />
                    <stop offset="70%" stopColor="#93c5fd" stopOpacity="0.88" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.72" />
                  </radialGradient>
                  <marker
                    id="hubRouteArrow"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="4.5"
                    markerHeight="4.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#f59e0b" />
                  </marker>
                  <marker
                    id="hubChainArrow"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="4"
                    markerHeight="4"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#22d3ee" />
                  </marker>
                </defs>

                {/* Polar Graticule */}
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
                <line x1={-7.7} y1={0} x2={7.7} y2={0} stroke="#13223b" strokeWidth={0.03} />
                <line x1={0} y1={-7.4} x2={0} y2={7.4} stroke="#13223b" strokeWidth={0.03} />

                <text x={0} y={-7.0} fill="#64748b" fontSize={0.4} textAnchor="middle" fontFamily="monospace">
                  0° AFR
                </text>
                <text x={7.5} y={0.14} fill="#64748b" fontSize={0.4} textAnchor="end" fontFamily="monospace">
                  90°E
                </text>
                <text x={0} y={7.35} fill="#64748b" fontSize={0.4} textAnchor="middle" fontFamily="monospace">
                  180° NZ
                </text>
                <text x={-7.5} y={0.14} fill="#64748b" fontSize={0.4} textAnchor="start" fontFamily="monospace">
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

                {/* Antarctica Continent */}
                <polygon
                  points={coastPath}
                  fill="url(#hubIceGrad)"
                  stroke="#bae6fd"
                  strokeWidth={0.07}
                  strokeLinejoin="round"
                />

                {/* South Pole Marker */}
                <circle cx={0} cy={0} r={0.12} fill="#f43f5e" />
                <text x={0.2} y={-0.14} fill="#0f172a" fontSize={0.34} fontWeight="bold" fontFamily="monospace">
                  90°S
                </text>

                {/* Multi-Stop Connected Route Polyline */}
                {routePolyPoints && (
                  <polyline
                    points={routePolyPoints}
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth={0.16}
                    strokeDasharray="0.28 0.16"
                    strokeLinejoin="round"
                    markerMid="url(#hubChainArrow)"
                    markerEnd="url(#hubChainArrow)"
                  />
                )}

                {/* Active Track Summit -> Station Arrow */}
                <circle
                  cx={activePoint.sx}
                  cy={activePoint.sz}
                  r={0.62}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={0.075}
                  strokeOpacity={0.8}
                />
                <line
                  x1={activePoint.sx}
                  y1={activePoint.sz}
                  x2={activePoint.ax}
                  y2={activePoint.az}
                  stroke="#f59e0b"
                  strokeWidth={0.13}
                  markerEnd="url(#hubRouteArrow)"
                />
                <circle
                  cx={activePoint.sx}
                  cy={activePoint.sz}
                  r={0.15}
                  fill="#ef4444"
                  stroke="#fff"
                  strokeWidth={0.04}
                />

                {/* Interactive Station Nodes */}
                {trackPoints.map(({ track, dx, dz }) => {
                  const isActive = track.id === selectedTrack.id;
                  const queueIdx = routeIds.indexOf(track.id);
                  const isQueued = queueIdx !== -1 && routeIds.length > 1;
                  const done = !!progress[track.id]?.completed;
                  const radius = isActive ? 0.42 : isQueued ? 0.36 : 0.28;
                  const fill = isActive
                    ? '#f59e0b'
                    : isQueued
                      ? '#06b6d4'
                      : done
                        ? '#10b981'
                        : '#0f172a';
                  return (
                    <g
                      key={track.id}
                      onClick={() => handleStationPick(track.id)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={dx}
                        cy={dz}
                        r={radius}
                        fill={fill}
                        stroke="#ffffff"
                        strokeWidth={isActive || isQueued ? 0.085 : 0.055}
                      />
                      <text
                        x={dx}
                        y={dz + 0.1}
                        fill={isActive || isQueued ? '#0f172a' : '#ffffff'}
                        fontSize={isActive ? 0.28 : 0.23}
                        fontWeight="bold"
                        textAnchor="middle"
                        fontFamily="monospace"
                      >
                        {isQueued ? queueIdx + 1 : track.chapter}
                      </text>
                      {/* Clean Station Name Label */}
                      <text
                        x={dx}
                        y={dz + radius + 0.34}
                        fill={isActive ? '#fde68a' : isQueued ? '#67e8f9' : '#cbd5e1'}
                        fontSize={isActive ? 0.33 : 0.25}
                        fontWeight={isActive ? 'bold' : 'normal'}
                        textAnchor="middle"
                        fontFamily="sans-serif"
                        style={{
                          paintOrder: 'stroke',
                          stroke: '#030811',
                          strokeWidth: 0.11,
                        }}
                      >
                        {track.stationName}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Active Map Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900/95 border border-sky-500/35 px-3 py-2.5 shadow-xl">
              <div className="flex flex-wrap items-center gap-2">
                {/* Easy / Normal Mode Toggle */}
                <div
                  className="flex items-center rounded-lg bg-slate-950 border border-slate-700 p-0.5 text-[11px] font-mono font-bold"
                  role="group"
                  aria-label="Difficulty mode"
                >
                  <button
                    type="button"
                    onClick={() => setActiveDifficulty('easy')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                      activeDifficulty === 'easy'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Easy Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDifficulty('normal')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                      activeDifficulty === 'normal'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Normal
                  </button>
                </div>

                {/* Ski / Wingsuit Toggle */}
                <div
                  className="flex items-center rounded-lg bg-slate-950 border border-slate-700 p-0.5 text-[11px] font-semibold"
                  role="group"
                  aria-label="Start mode"
                >
                  <button
                    type="button"
                    onClick={() => setStartMode('ski')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                      startMode === 'ski'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Footprints className="w-3.5 h-3.5" />
                    <span>Ski</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStartMode('wingsuit')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                      startMode === 'wingsuit'
                        ? 'bg-rose-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Wind className="w-3.5 h-3.5" />
                    <span>Fly</span>
                  </button>
                </div>

                {/* Chain Route Builder Toggle */}
                <button
                  type="button"
                  onClick={() => setChainMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    chainMode
                      ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                      : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>{chainMode ? 'Chaining Stops (Click Map)' : 'Chain Route'}</span>
                </button>

                {routeIds.length > 1 && (
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] text-slate-200 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {/* Primary PLAY Button */}
              <button
                type="button"
                onClick={handlePlay}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-sky-400 hover:from-emerald-300 hover:to-sky-300 text-slate-950 font-extrabold text-xs sm:text-sm shadow-lg cursor-pointer transition-all active:scale-95"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>
                  {routeQueue.length > 1
                    ? `Start ${routeQueue.length}-Stop Run →`
                    : `Play ${selectedTrack.stationName}`}
                </span>
              </button>
            </div>
          </section>

          {/* BELOW MAP: Queue Strip, Selected Station Briefing & All 12 Locations */}
          <div className="p-3.5 sm:p-5 space-y-4">
            {/* Multi-Stop Continuous Run Queue Strip */}
            {routeQueue.length > 1 && (
              <div className="rounded-xl bg-cyan-950/35 border border-cyan-500/40 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-cyan-300 font-bold">
                    <Route className="w-3.5 h-3.5" />
                    <span>Continuous Run Queue ({routeQueue.length} Stops)</span>
                  </div>
                  <span className="text-[10.5px] text-cyan-100/80">
                    Finishing each run automatically queues the next stop
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {routeQueue.map((stop, idx) => (
                    <div key={stop.id} className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-cyan-400/50 text-xs text-white font-semibold">
                        <span className="w-4 h-4 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-mono font-bold inline-flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span>{stop.stationName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setRouteIds((prev) =>
                              prev.length > 1 ? prev.filter((id) => id !== stop.id) : prev
                            )
                          }
                          aria-label={`Remove ${stop.stationName} from route`}
                          className="text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                      {idx < routeQueue.length - 1 && (
                        <span className="text-cyan-400 font-mono text-xs">→</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Selected Location Details Panel */}
            <div className="rounded-xl bg-slate-900/75 border border-sky-500/30 p-3.5 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Info */}
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {selectedStation && <CountryFlag country={selectedStation.country} size="xs" />}
                      <span className="text-[10.5px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                        {selectedTrack.codename} · {selectedTrack.sectorLabel}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">
                        Bear {activePoint.headingLabel}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                      {selectedTrack.name}
                    </h3>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${
                      selectedTrack.difficulty === 'Expert Wingsuit'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : selectedTrack.difficulty === 'Black Diamond'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                    }`}
                  >
                    {selectedTrack.difficulty}
                  </span>
                </div>

                {/* Start -> Finish */}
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

                {/* Story Dispatch */}
                <div className="flex items-start gap-2 text-xs text-slate-200 leading-snug bg-slate-950/65 rounded-lg p-2.5 border border-slate-800">
                  <Radio className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span>{selectedTrack.storyIntro}</span>
                </div>
              </div>

              {/* Right Elevation Profile + Quest Objectives + Ice Anomaly */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-2.5">
                <div className="rounded-lg bg-slate-950/80 border border-slate-800 px-3 py-2">
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                    <span>ELEVATION DROP (-{selectedTrack.verticalDropM}m)</span>
                    <span className="text-sky-300">
                      {(selectedTrack.lengthM / 1000).toFixed(2)} km · Par {selectedTrack.targetParSec}s
                    </span>
                  </div>
                  <svg viewBox="0 0 220 42" className="w-full h-10 overflow-visible">
                    <path
                      d={
                        selectedTrack.cliffDropCount === 2
                          ? 'M 2 6 L 54 14 L 64 26 L 122 29 L 132 38 L 195 40 L 218 40 L 218 42 L 2 42 Z'
                          : 'M 2 6 L 56 16 L 68 30 L 188 40 L 218 40 L 218 42 L 2 42 Z'
                      }
                      fill="#0284c7"
                      fillOpacity={0.28}
                      stroke="#38bdf8"
                      strokeWidth={1.6}
                    />
                    <circle cx={44} cy={13} r={2.2} fill="#f43f5e" />
                    <circle cx={90} cy={27} r={2.2} fill="#f43f5e" />
                    <circle cx={136} cy={28} r={2.8} fill="#a855f7" />
                    <circle cx={166} cy={39} r={2.2} fill="#f43f5e" />
                    <circle cx={198} cy={39} r={2.6} fill="#14b8a6" />
                  </svg>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-mono text-slate-300 mt-1">
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      {activeDifficulty === 'easy'
                        ? '● Glowing Green Safe Lane ON'
                        : '● Manual Carving Mode'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-rose-300">
                      <AlertTriangle className="w-3 h-3" /> Crevasses &amp; Traps
                    </span>
                  </div>
                </div>

                {/* Quests & Ice Anomaly Card */}
                <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                  <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2 space-y-0.5">
                    <div className="font-mono text-[9.5px] uppercase text-amber-300 font-bold">
                      Slope Quests
                    </div>
                    <div className="text-slate-200">• Rescue Stranded Alpinist</div>
                    <div className="text-slate-200">• Help Relay Team · Gold Caches</div>
                  </div>
                  <div className="rounded-lg bg-purple-950/40 border border-cyan-400/40 p-2 space-y-0.5">
                    <div className="font-mono text-[9.5px] uppercase text-cyan-300 font-bold flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Ice Anomaly Rift</span>
                    </div>
                    <div className="text-cyan-100 leading-tight font-medium">
                      Warps to: {anomalyTarget}
                    </div>
                  </div>
                </div>

                {selectedRec?.completed && (
                  <div className="text-[10.5px] font-mono text-emerald-300 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      Personal Best: {selectedRec.bestTimeSec.toFixed(1)}s ·{' '}
                      {selectedRec.topSpeedKmh} km/h · {selectedRec.bestScore.toLocaleString()} pts
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* All 12 Locations Compact Grid */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400 font-semibold">
                  All 12 Antarctic Ski &amp; Fly Locations
                </h4>
                <span className="text-[10.5px] text-slate-400">
                  Click to focus · Use + Queue to chain multiple stops
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {ALPINE_TRACKS.map((track) => {
                  const st = RESEARCH_STATIONS.find((s) => s.id === track.stationId);
                  const rec = progress[track.id];
                  const isSelected = track.id === selectedTrack.id;
                  const queueIdx = routeIds.indexOf(track.id);
                  const isQueued = queueIdx !== -1 && routeIds.length > 1;
                  return (
                    <div
                      key={track.id}
                      onClick={() => handleStationPick(track.id)}
                      className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-amber-400/85 bg-sky-950/35'
                          : isQueued
                            ? 'border-cyan-400/75 bg-cyan-950/25'
                            : rec?.completed
                              ? 'border-emerald-500/40 bg-emerald-950/15 hover:bg-slate-800/75'
                              : 'border-slate-800 bg-slate-900/55 hover:bg-slate-800/75 hover:border-sky-500/50'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isQueued && (
                              <span className="w-4 h-4 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0">
                                {queueIdx + 1}
                              </span>
                            )}
                            <span className="text-[10px] font-mono font-semibold uppercase text-sky-300 truncate">
                              {track.codename}
                            </span>
                          </div>
                          {rec?.completed ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-300 shrink-0">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{rec.bestTimeSec.toFixed(1)}s</span>
                            </span>
                          ) : (
                            <span className="text-[9.5px] font-mono text-slate-400 shrink-0">
                              {track.summitElevM}m→{track.dropElevM}m
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                          {st && <CountryFlag country={st.country} size="xs" />}
                          <span className="truncate">{track.stationName}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-400 truncate">{track.name}</div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleQueue(track.id);
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer transition-colors ${
                            isQueued
                              ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                              : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          <Plus className="w-3 h-3" />
                          <span>{isQueued ? `Stop #${queueIdx + 1}` : 'Add to Route'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClose();
                            if (onLaunchRoute) {
                              onLaunchRoute([track], startMode, activeDifficulty);
                            } else {
                              onLaunchTrack(track, startMode);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[10px] cursor-pointer transition-colors"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{startMode === 'wingsuit' ? 'Fly' : 'Ski'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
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
