import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Mountain } from 'lucide-react';
import { COMPASS_CONTINENTS } from '../data/continentElevationData';
import { greatCircleBearingAndDistKm } from '../scene/distantContinents';

export interface InfragreenAtlasHudSnapshot {
  headingDeg: number;
  refLat: number;
  refLon: number;
}

export interface InfragreenAtlasHudHandle {
  update: (snap: InfragreenAtlasHudSnapshot) => void;
}

interface InfragreenAtlasOverlayProps {
  active: boolean;
  label?: string;
  showCompass?: boolean;
  onOpenCompare?: () => void;
}

const TAPE_PX_PER_DEG = 3.8;

function cardinalFromDeg(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function signedAngleDiff(targetDeg: number, currentDeg: number): number {
  let d = ((targetDeg - currentDeg + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

const COMPASS_TICKS: Array<{ deg: number; label: string | null; major: boolean; news: boolean }> = [];
for (let deg = -180; deg <= 540; deg += 5) {
  const norm = ((deg % 360) + 360) % 360;
  let label: string | null = null;
  let news = false;
  if (norm === 0) {
    label = 'N';
    news = true;
  } else if (norm === 45) {
    label = 'NE';
    news = true;
  } else if (norm === 90) {
    label = 'E';
    news = true;
  } else if (norm === 135) {
    label = 'SE';
    news = true;
  } else if (norm === 180) {
    label = 'S';
    news = true;
  } else if (norm === 225) {
    label = 'SW';
    news = true;
  } else if (norm === 270) {
    label = 'W';
    news = true;
  } else if (norm === 315) {
    label = 'NW';
    news = true;
  } else if (norm % 15 === 0) {
    label = String(norm).padStart(3, '0');
  }
  COMPASS_TICKS.push({ deg, label, major: norm % 15 === 0 || news, news });
}

/**
 * InfraGreen phosphor optical frame overlay featuring live 360° continent compass,
 * geodesic bearings & distances, average-height comparison bars vs Antarctica (2,500 m),
 * and a one-click launcher for the interactive 3D Continent Elevation Comparison modal.
 */
export const InfragreenAtlasOverlay = forwardRef<
  InfragreenAtlasHudHandle,
  InfragreenAtlasOverlayProps
>(function InfragreenAtlasOverlay(
  { active, label = 'INFRAGREEN · PHOSPHOR RELIEF', showCompass = false, onOpenCompare },
  ref
) {
  const [panelOpen, setPanelOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 900
  );
  const hdgValRef = useRef<HTMLSpanElement | null>(null);
  const tapeTrackRef = useRef<HTMLDivElement | null>(null);
  const tapeMarkerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const rowRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  useImperativeHandle(ref, () => ({
    update(snap: InfragreenAtlasHudSnapshot) {
      if (!active || !showCompass) return;

      const hdg = ((snap.headingDeg % 360) + 360) % 360;
      const hdgInt = Math.round(hdg) % 360;
      if (hdgValRef.current) {
        hdgValRef.current.textContent = `${String(hdgInt).padStart(3, '0')}° ${cardinalFromDeg(hdgInt)}`;
      }
      if (tapeTrackRef.current) {
        tapeTrackRef.current.style.transform = `translate3d(${-hdg * TAPE_PX_PER_DEG}px, 0, 0)`;
      }

      for (let i = 0; i < COMPASS_CONTINENTS.length; i++) {
        const c = COMPASS_CONTINENTS[i];
        const { bearingDeg, distanceKm } = greatCircleBearingAndDistKm(
          snap.refLat,
          snap.refLon,
          c.centerLat,
          c.centerLon
        );
        const diff = signedAngleDiff(bearingDeg, hdg);
        const wrappedDeg = hdg + diff;

        const tm = tapeMarkerRefs.current[c.id];
        if (tm) {
          tm.style.transform = `translate3d(${wrappedDeg * TAPE_PX_PER_DEG}px, 0, 0) translateX(-50%)`;
        }

        const row = rowRefs.current[c.id];
        if (row) {
          const arrow =
            Math.abs(diff) <= 18 ? '● IN SIGHT' : diff > 0 ? `▶ ${Math.round(diff)}°` : `◀ ${Math.round(-diff)}°`;
          row.textContent = `${String(Math.round(bearingDeg)).padStart(3, '0')}° ${cardinalFromDeg(bearingDeg)} · ${distanceKm.toLocaleString()} km · ${arrow}`;
          row.style.color = Math.abs(diff) <= 18 ? '#bbf7d0' : '#4ade80';
        }
      }
    },
  }));

  if (!active) return null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden select-none">
      {/* Subtle emerald optical vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(34, 197, 94, 0.025) 48%, rgba(6, 78, 59, 0.16) 80%, rgba(2, 24, 12, 0.5) 100%)',
        }}
      />
      {/* Ultra-faint horizontal phosphor scanlines */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(74,222,128,0.6) 0px, rgba(74,222,128,0.6) 1px, transparent 1px, transparent 3px)',
        }}
      />

      {/* Minimal optical corner marks */}
      <div className="absolute top-[56px] left-3 w-5 h-5 border-t border-l border-emerald-400/50" />
      <div className="absolute top-[56px] right-3 w-5 h-5 border-t border-r border-emerald-400/50" />
      <div className="absolute bottom-3 left-3 w-5 h-5 border-b border-l border-emerald-400/50" />
      <div className="absolute bottom-3 right-3 w-5 h-5 border-b border-r border-emerald-400/50" />

      {/* Top-Center Live Sliding 360° Continent Compass Tape (Polar Atlas) */}
      {showCompass ? (
        <div className="hidden md:flex flex-col items-center absolute top-[54px] left-1/2 -translate-x-1/2">
          <div className="flex items-center gap-1.5">
            <div className="px-2 py-0.5 rounded bg-[#02190d]/88 border border-emerald-400/65 font-mono tabular-nums text-[10.5px] font-bold text-emerald-300 tracking-wider">
              HDG <span ref={hdgValRef}>000° N</span>
            </div>
            {onOpenCompare && (
              <button
                type="button"
                onClick={onOpenCompare}
                className="pointer-events-auto flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-400 hover:bg-emerald-300 text-[#021a0e] border border-white font-mono text-[10px] font-bold shadow-lg shadow-emerald-500/35 cursor-pointer transition-all active:scale-95"
                title="Open 3D Antarctica vs Greenland vs Continents elevation comparison"
              >
                <Mountain className="w-3 h-3" />
                3D Height Compare
              </button>
            )}
          </div>
          <div className="w-0 h-0 border-l-[4px] border-r-[4px] border-t-[5px] border-l-transparent border-r-transparent border-t-emerald-300 my-0.5" />

          <div className="relative w-[340px] h-9 overflow-hidden border-y border-emerald-400/45 bg-[#02180c]/62 rounded-sm">
            <div
              ref={tapeTrackRef}
              className="absolute top-0 left-1/2 h-full"
              style={{ willChange: 'transform' }}
            >
              {COMPASS_TICKS.map((t) => (
                <div
                  key={t.deg}
                  className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
                  style={{ left: `${t.deg * TAPE_PX_PER_DEG}px` }}
                >
                  <div
                    className={
                      t.news
                        ? 'w-[2px] h-2.5 bg-emerald-300'
                        : t.major
                          ? 'w-px h-2 bg-emerald-400/75'
                          : 'w-px h-1 bg-emerald-500/45'
                    }
                  />
                  {t.label && (
                    <span
                      className={`font-mono tabular-nums leading-none mt-0.5 ${
                        t.news ? 'text-[10px] font-bold text-emerald-200' : 'text-[8px] text-emerald-400/80'
                      }`}
                    >
                      {t.label}
                    </span>
                  )}
                </div>
              ))}

              {COMPASS_CONTINENTS.map((c) => (
                <div
                  key={c.id}
                  ref={(el) => {
                    tapeMarkerRefs.current[c.id] = el;
                  }}
                  className={`absolute bottom-0.5 text-[7.5px] font-mono font-bold px-1 rounded border leading-tight ${
                    c.id === 'greenland'
                      ? 'text-emerald-950 bg-lime-300 border-white'
                      : 'text-lime-200 bg-[#042b16]/92 border-lime-400/60'
                  }`}
                  style={{ willChange: 'transform' }}
                >
                  {c.code}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 absolute top-[58px] left-1/2 -translate-x-1/2">
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#021a0e]/85 border border-emerald-400/55 text-[9.5px] font-mono font-semibold tracking-wider text-emerald-300 shadow-lg">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{label}</span>
          </div>
          {onOpenCompare && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="pointer-events-auto flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-[#021a0e] border border-white font-mono text-[10px] font-bold shadow-lg shadow-emerald-500/35 cursor-pointer transition-all active:scale-95 whitespace-nowrap"
            >
              <Mountain className="w-3 h-3" />
              3D Height Compare
            </button>
          )}
        </div>
      )}

      {/* Right-Edge Collapsible Continent Bearing, Distance & Elevation Height Bars */}
      {showCompass && (
        <div className="fixed top-[118px] right-3 z-20 flex flex-col items-end gap-1.5">
          {!panelOpen ? (
            <div className="pointer-events-auto flex flex-col items-end gap-1.5">
              <button
                type="button"
                onClick={() => setPanelOpen(true)}
                className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#021a0e]/90 border border-emerald-400/55 text-[10px] font-mono font-semibold text-emerald-200 hover:bg-emerald-900/70 shadow-lg cursor-pointer"
              >
                <ChevronLeft className="w-3 h-3" />
                <Compass className="w-3 h-3 text-emerald-400" />
                <span>Continents</span>
              </button>
              {onOpenCompare && (
                <button
                  type="button"
                  onClick={onOpenCompare}
                  className="md:hidden flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-400 text-[#021a0e] border border-white text-[10px] font-mono font-bold shadow-lg cursor-pointer"
                >
                  <Mountain className="w-3 h-3" />
                  <span>3D Heights</span>
                </button>
              )}
            </div>
          ) : (
            <div className="pointer-events-auto w-[258px] rounded-lg border border-emerald-400/50 bg-[#02180c]/92 backdrop-blur-sm p-2.5 shadow-2xl text-emerald-100">
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-emerald-500/30">
                <div className="flex items-center gap-1.5 text-[9.5px] font-mono font-bold tracking-wider text-emerald-300 uppercase">
                  <Compass className="w-3 h-3 text-emerald-400" />
                  <span>Continents &amp; Heights</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="text-emerald-400 hover:text-white p-0.5 rounded hover:bg-emerald-900/60 cursor-pointer"
                  aria-label="Collapse continent compass panel"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Reference Baseline: Antarctica */}
              <div className="mb-1.5 pb-1.5 border-b border-emerald-500/20">
                <div className="flex items-center justify-between text-[9.5px] font-mono">
                  <span className="font-bold text-lime-200">ANT · Antarctica (You)</span>
                  <span className="tabular-nums text-lime-300 font-bold">2,500 m avg</span>
                </div>
                <div className="h-1.5 w-full bg-emerald-950 rounded-full overflow-hidden mt-0.5">
                  <div className="h-full bg-lime-300 rounded-full" style={{ width: '100%' }} />
                </div>
              </div>

              <div className="space-y-1.5 max-h-[38vh] overflow-y-auto pr-0.5">
                {COMPASS_CONTINENTS.map((c) => {
                  const pct = Math.max(8, Math.round((c.avgElevM / 2500) * 100));
                  return (
                    <div key={c.id} className="text-[9px] font-mono leading-tight">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-emerald-100">
                          {c.code} · {c.shortName}
                        </span>
                        <span className="tabular-nums text-emerald-300">
                          {c.avgElevM.toLocaleString()} m
                        </span>
                      </div>
                      <div className="h-1 w-full bg-emerald-950 rounded-full overflow-hidden my-0.5">
                        <div
                          className={`h-full rounded-full ${c.id === 'greenland' ? 'bg-lime-400' : 'bg-emerald-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span
                        ref={(el) => {
                          rowRefs.current[c.id] = el;
                        }}
                        className="text-[8.5px] tabular-nums text-emerald-400 block"
                      >
                        —
                      </span>
                    </div>
                  );
                })}
              </div>

              {onOpenCompare && (
                <button
                  type="button"
                  onClick={onOpenCompare}
                  className="mt-2 w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-400 hover:bg-emerald-300 text-[#021a0e] font-mono text-[10px] font-bold shadow cursor-pointer transition-colors"
                >
                  <Mountain className="w-3.5 h-3.5" />
                  <span>Open 3D Elevation Compare</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
