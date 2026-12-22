import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { WalkFrameHudSnapshot } from '../types';

export interface InfragreenHudHandle {
  update: (snap: WalkFrameHudSnapshot) => void;
}

interface InfragreenHudOverlayProps {
  active: boolean;
  stationName: string;
  stationLat: number;
  stationLon: number;
}

function cardinalFromDeg(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function signedAngleDiff(targetDeg: number, currentDeg: number): number {
  let d = ((targetDeg - currentDeg + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

const TAPE_PX_PER_DEG = 4.2;
const CONTINENT_META_KEYS = [
  { id: 'continent-south-america', code: 'SAM', label: 'South America' },
  { id: 'continent-africa', code: 'AFR', label: 'Africa' },
  { id: 'continent-australia', code: 'AUS', label: 'Australia' },
  { id: 'continent-new-zealand', code: 'NZL', label: 'New Zealand' },
];

// Build 3 cycles (-360..720) of compass ticks so sliding tape never hits an edge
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
  COMPASS_TICKS.push({
    deg,
    label,
    major: norm % 15 === 0 || news,
    news,
  });
}

const PITCH_RUNGS = [40, 30, 20, 10, -10, -20, -30];

export const InfragreenHudOverlay = forwardRef<InfragreenHudHandle, InfragreenHudOverlayProps>(
  function InfragreenHudOverlay({ active, stationName, stationLat, stationLon }, ref) {
    const hdgValRef = useRef<HTMLSpanElement | null>(null);
    const tapeTrackRef = useRef<HTMLDivElement | null>(null);
    const pitchLadderRef = useRef<HTMLDivElement | null>(null);
    const pitchValRef = useRef<HTMLSpanElement | null>(null);
    const aglValRef = useRef<HTMLSpanElement | null>(null);
    const aslValRef = useRef<HTMLSpanElement | null>(null);
    const bracketRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const bracketSubRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const tapeMarkerRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const sideRowRefs = useRef<Record<string, HTMLSpanElement | null>>({});

    useImperativeHandle(ref, () => ({
      update(snap: WalkFrameHudSnapshot) {
        if (!snap.infragreenActive) return;

        const hdgInt = Math.round(snap.compassDeg) % 360;
        if (hdgValRef.current) {
          hdgValRef.current.textContent = `${String(hdgInt).padStart(3, '0')}° ${cardinalFromDeg(hdgInt)}`;
        }
        if (tapeTrackRef.current) {
          tapeTrackRef.current.style.transform = `translate3d(${-snap.compassDeg * TAPE_PX_PER_DEG}px, 0, 0)`;
        }
        if (pitchValRef.current) {
          const p = snap.pitchDeg;
          pitchValRef.current.textContent = `${p >= 0 ? '+' : ''}${p.toFixed(1)}°`;
        }
        if (aglValRef.current) {
          aglValRef.current.textContent = `${snap.eyeHeightM.toFixed(1)} m`;
        }
        if (aslValRef.current) {
          aslValRef.current.textContent = `${Math.round(snap.groundElevM + snap.eyeHeightM).toLocaleString()} m`;
        }
        if (pitchLadderRef.current) {
          const halfH = Math.max(window.innerHeight, 360) * 0.5;
          const tanHalfFov = Math.tan(((snap.fovDeg * Math.PI) / 180) * 0.5);
          const pxPerDeg = ((halfH / tanHalfFov) * Math.PI) / 180;
          // Looking up (+pitch) pushes horizon line DOWN (+Y)
          const shiftY = snap.pitchDeg * pxPerDeg;
          pitchLadderRef.current.style.transform = `translate3d(-50%, calc(-50% + ${shiftY.toFixed(1)}px), 0)`;
        }

        // Update continent brackets, tape bearing pips, and side bearing guide
        for (let i = 0; i < snap.continents.length; i++) {
          const c = snap.continents[i];
          const el = bracketRefs.current[c.id];
          if (el) {
            if (c.visible) {
              el.style.opacity = '1';
              el.style.transform = `translate3d(${Math.round(c.x)}px, ${Math.round(c.y)}px, 0) translate(-50%, -50%)`;
            } else {
              el.style.opacity = '0';
            }
          }
          const sub = bracketSubRefs.current[c.id];
          if (sub) {
            sub.textContent = `${c.distanceKm.toLocaleString()} km · ${String(Math.round(c.bearingDeg)).padStart(3, '0')}° ${cardinalFromDeg(c.bearingDeg)} · ${c.peakLabel}`;
          }

          // Place continent marker on sliding compass tape at nearest wrapped cycle
          const diff = signedAngleDiff(c.bearingDeg, snap.compassDeg);
          const wrappedDeg = snap.compassDeg + diff;
          const tm = tapeMarkerRefs.current[c.id];
          if (tm) {
            tm.style.transform = `translate3d(${wrappedDeg * TAPE_PX_PER_DEG}px, 0, 0) translateX(-50%)`;
          }

          const sr = sideRowRefs.current[c.id];
          if (sr) {
            const turnTxt =
              Math.abs(diff) <= 18
                ? 'IN SIGHT'
                : diff > 0
                  ? `▶ ${Math.round(diff)}°`
                  : `◀ ${Math.round(-diff)}°`;
            sr.textContent = `${String(Math.round(c.bearingDeg)).padStart(3, '0')}° ${cardinalFromDeg(c.bearingDeg)} · ${c.distanceKm.toLocaleString()} km · ${turnTxt}`;
            sr.style.color = Math.abs(diff) <= 18 ? '#bbf7d0' : '#4ade80';
          }
        }
      },
    }));

    if (!active) return null;

    return (
      <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden select-none">
        {/* Phosphor Infragreen Night-Vision Glasses Optical Tint & Edge Vignette */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(34, 197, 94, 0.04) 42%, rgba(6, 78, 59, 0.22) 78%, rgba(2, 26, 14, 0.56) 100%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(74,222,128,0.5) 0px, rgba(74,222,128,0.5) 1px, transparent 1px, transparent 3px)',
          }}
        />

        {/* Flight-Glasses Optical Corner Frame Marks */}
        <div className="absolute top-16 left-5 w-7 h-7 border-t-2 border-l-2 border-emerald-400/55" />
        <div className="absolute top-16 right-5 w-7 h-7 border-t-2 border-r-2 border-emerald-400/55" />
        <div className="absolute bottom-16 left-5 w-7 h-7 border-b-2 border-l-2 border-emerald-400/55" />
        <div className="absolute bottom-16 right-5 w-7 h-7 border-b-2 border-r-2 border-emerald-400/55" />

        {/* Top-Center Aviation Heading / N·E·W·S Compass Tape */}
        <div className="absolute top-[62px] left-1/2 -translate-x-1/2 flex flex-col items-center">
          <div className="px-2.5 py-0.5 rounded bg-[#03170c]/85 border border-emerald-400/70 font-mono tabular-nums text-xs font-bold text-emerald-300 tracking-wider">
            HDG <span ref={hdgValRef}>000° N</span>
          </div>
          <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-emerald-300 my-0.5" />

          <div className="relative w-[360px] max-w-[82vw] h-10 overflow-hidden border-y border-emerald-400/45 bg-[#03170c]/55">
            {/* Sliding zero-origin track centered at 50% */}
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
                        ? 'w-[2px] h-3 bg-emerald-300'
                        : t.major
                          ? 'w-px h-2.5 bg-emerald-400/80'
                          : 'w-px h-1.5 bg-emerald-500/45'
                    }
                  />
                  {t.label && (
                    <span
                      className={`font-mono tabular-nums leading-none mt-0.5 ${
                        t.news
                          ? 'text-[11px] font-bold text-emerald-200'
                          : 'text-[9px] text-emerald-400/80'
                      }`}
                    >
                      {t.label}
                    </span>
                  )}
                </div>
              ))}

              {/* Continent bearing pips on upper edge of tape */}
              {CONTINENT_META_KEYS.map((cm) => (
                <div
                  key={cm.id}
                  ref={(el) => {
                    tapeMarkerRefs.current[cm.id] = el;
                  }}
                  className="absolute bottom-0.5 text-[8px] font-mono font-bold text-lime-300 bg-[#052e16]/90 px-1 rounded border border-lime-400/60 leading-tight"
                  style={{ willChange: 'transform' }}
                >
                  {cm.code}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Center Horizon Line & Pitch Ladder (shifts dynamically with camera pitch) */}
        <div
          ref={pitchLadderRef}
          className="absolute top-1/2 left-1/2 w-[340px] max-w-[78vw]"
          style={{ willChange: 'transform' }}
        >
          {/* True 0° Horizon Line */}
          <div className="relative flex items-center justify-between">
            <div className="flex items-center gap-1.5 w-[38%]">
              <span className="text-[9.5px] font-mono font-bold text-emerald-300">0° HOR</span>
              <div className="h-[1.5px] flex-1 bg-emerald-400/85" />
            </div>
            <div className="flex items-center gap-1.5 w-[38%]">
              <div className="h-[1.5px] flex-1 bg-emerald-400/85" />
              <span className="text-[9.5px] font-mono font-bold text-emerald-300">HOR 0°</span>
            </div>
          </div>

          {/* Pitch Ladder Rungs (+40..+10 above horizon, -10..-30 below horizon) */}
          {PITCH_RUNGS.map((deg) => {
            const topOffsetPx = -deg * 13.5; // matches ~62 deg vertical FOV on standard desktop viewport
            const dashed = deg < 0;
            const txt = `${deg > 0 ? '+' : ''}${deg}°`;
            return (
              <div
                key={deg}
                className="absolute left-1/2 -translate-x-1/2 w-[170px] flex items-center justify-between"
                style={{ top: `${topOffsetPx}px` }}
              >
                <div className="flex items-center gap-1 w-[36%]">
                  <span className="text-[8.5px] font-mono tabular-nums text-emerald-300/85">
                    {txt}
                  </span>
                  <div
                    className={`flex-1 h-px ${
                      dashed
                        ? 'border-t border-dashed border-emerald-400/70'
                        : 'bg-emerald-400/75'
                    }`}
                  />
                  <div className="w-px h-1.5 bg-emerald-400/75" />
                </div>
                <div className="flex items-center gap-1 w-[36%]">
                  <div className="w-px h-1.5 bg-emerald-400/75" />
                  <div
                    className={`flex-1 h-px ${
                      dashed
                        ? 'border-t border-dashed border-emerald-400/70'
                        : 'bg-emerald-400/75'
                    }`}
                  />
                  <span className="text-[8.5px] font-mono tabular-nums text-emerald-300/85">
                    {txt}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Fixed Aircraft Waterline Boresight Reticle & Side Pitch/Alt Readouts */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-24">
          <div className="hidden sm:flex flex-col items-end font-mono tabular-nums text-[10px] text-emerald-300 bg-[#03170c]/75 border border-emerald-400/45 px-2 py-0.5 rounded">
            <span className="text-[8px] text-emerald-400/80">AGL / ASL</span>
            <span>
              <strong ref={aglValRef}>45.0 m</strong> · <span ref={aslValRef}>0 m</span>
            </span>
          </div>

          <svg
            width="42"
            height="18"
            viewBox="0 0 42 18"
            className="text-emerald-300 shrink-0"
            fill="none"
          >
            <path
              d="M2 9 H14 L18 14 L21 9 L24 14 L28 9 H40"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="21" cy="5" r="1.4" fill="currentColor" />
          </svg>

          <div className="hidden sm:flex flex-col items-start font-mono tabular-nums text-[10px] text-emerald-300 bg-[#03170c]/75 border border-emerald-400/45 px-2 py-0.5 rounded">
            <span className="text-[8px] text-emerald-400/80">PITCH / OPTIC</span>
            <span>
              <strong ref={pitchValRef}>+4.0°</strong> · IR-GRN
            </span>
          </div>
        </div>

        {/* Mid-Left Flight-Glasses Mode & Coordinates Status */}
        <div className="hidden md:block absolute bottom-24 left-5 bg-[#03170c]/80 border border-emerald-400/45 rounded px-2.5 py-2 font-mono tabular-nums text-[10px] text-emerald-300 space-y-0.5">
          <div className="text-[9.5px] font-bold text-lime-300 tracking-wide">
            INFRAGREEN 45m HORIZON OPTICS
          </div>
          <div className="text-emerald-200/90">
            {stationName} ({stationLat.toFixed(2)}°, {stationLon.toFixed(2)}°)
          </div>
          <div className="text-emerald-400/85">
            RANGE: EXAGGERATED GLOBAL RELIEF · 3D TOPOGRAPHY
          </div>
        </div>

        {/* Mid-Right Continent Direction & Distance Compass Matrix */}
        <div className="hidden lg:block absolute bottom-24 right-5 bg-[#03170c]/82 border border-emerald-400/45 rounded px-3 py-2 font-mono tabular-nums text-[10px] text-emerald-300 space-y-1">
          <div className="text-[9px] font-bold text-lime-300 tracking-wider border-b border-emerald-500/30 pb-0.5">
            CONTINENT BEARING &amp; DISTANCE
          </div>
          {CONTINENT_META_KEYS.map((cm) => (
            <div key={cm.id} className="flex items-center justify-between gap-4">
              <span className="font-semibold text-emerald-200">{cm.code}</span>
              <span
                ref={(el) => {
                  sideRowRefs.current[cm.id] = el;
                }}
                className="text-emerald-400 text-[9.5px]"
              >
                ---
              </span>
            </div>
          ))}
        </div>

        {/* 60fps Projected Target Brackets over Distant 3D Continents */}
        {CONTINENT_META_KEYS.map((cm) => (
          <div
            key={cm.id}
            ref={(el) => {
              bracketRefs.current[cm.id] = el;
            }}
            className="absolute top-0 left-0 opacity-0 transition-opacity duration-75"
            style={{ willChange: 'transform, opacity' }}
          >
            <div className="flex flex-col items-center">
              <div className="bg-[#03170c]/85 border border-emerald-400/80 rounded px-2 py-1 text-center shadow-lg">
                <div className="text-[11px] font-mono font-bold text-lime-300 tracking-wider whitespace-nowrap">
                  [ {cm.label.toUpperCase()} ]
                </div>
                <div
                  ref={(el) => {
                    bracketSubRefs.current[cm.id] = el;
                  }}
                  className="text-[9px] font-mono tabular-nums text-emerald-200 whitespace-nowrap"
                >
                  TOPOGRAPHIC RELIEF
                </div>
              </div>
              <div className="w-px h-5 bg-emerald-400/75" />
              <div className="w-2.5 h-2.5 border border-lime-300 rotate-45 bg-emerald-400/20" />
            </div>
          </div>
        ))}
      </div>
    );
  }
);
