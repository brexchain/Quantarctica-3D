import { forwardRef, useImperativeHandle, useRef } from 'react';
import { Mountain } from 'lucide-react';
import { cardinalFromDeg, formatDistanceKm, formatElevDiffM } from '../data/nearbyStations';
import type { WalkFrameHudSnapshot, WalkNearbyStation } from '../types';

export interface NearbyStationsHudHandle {
  update: (snap: WalkFrameHudSnapshot) => void;
}

interface NearbyStationsHudOverlayProps {
  nearbyStations: WalkNearbyStation[];
  active: boolean;
  onSelectNearby: (station: WalkNearbyStation) => void;
}

export const NearbyStationsHudOverlay = forwardRef<
  NearbyStationsHudHandle,
  NearbyStationsHudOverlayProps
>(function NearbyStationsHudOverlay({ nearbyStations, active, onSelectNearby }, ref) {
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const subRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  useImperativeHandle(ref, () => ({
    update(snap: WalkFrameHudSnapshot) {
      if (!snap.nearbyBeaconsActive) return;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const isMobile = vw < 640;
      const maxShown = isMobile ? 2 : 3;
      const minDistX = isMobile ? 116 : 138;
      const minDistY = isMobile ? 24 : 28;

      const sorted = [...snap.nearbyStations].sort((a, b) => a.distanceKm - b.distanceKm);
      const placed: Array<{ x: number; y: number }> = [];
      let shown = 0;

      for (let i = 0; i < sorted.length; i++) {
        const st = sorted[i];
        const el = pillRefs.current[st.id];
        if (!el) continue;

        if (!st.visible || st.distanceKm > 255 || shown >= maxShown) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const clampedX = Math.max(58, Math.min(vw - 58, st.x));
        const clampedY = Math.max(66, Math.min(vh - 135, st.y));

        let overlaps = false;
        for (let j = 0; j < placed.length; j++) {
          const p = placed[j];
          if (Math.abs(clampedX - p.x) < minDistX && Math.abs(clampedY - p.y) < minDistY) {
            overlaps = true;
            break;
          }
        }

        if (overlaps) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        placed.push({ x: clampedX, y: clampedY });
        shown++;
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${Math.round(clampedX)}px, ${Math.round(clampedY)}px, 0) translate(-50%, -100%)`;

        const sub = subRefs.current[st.id];
        if (sub) {
          sub.textContent = `${formatDistanceKm(st.distanceKm)} · ${cardinalFromDeg(st.bearingDeg)} · ${formatElevDiffM(st.elevDiffM)}`;
        }
      }
    },
  }));

  if (!active) return null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden select-none">
      {nearbyStations.map((st) => {
        const hasTrack = st.alpineTrackId !== null;
        const isDownhill = st.elevDiffM < -15;
        const isUphill = st.elevDiffM > 15;
        const borderClass = isDownhill
          ? 'border-emerald-400/80 text-emerald-100 hover:bg-emerald-500/25'
          : hasTrack
            ? 'border-sky-400/80 text-sky-100 hover:bg-sky-500/30'
            : isUphill
              ? 'border-amber-400/75 text-amber-100 hover:bg-amber-500/25'
              : 'border-cyan-400/65 text-cyan-100 hover:bg-cyan-500/25';

        return (
          <button
            key={st.id}
            type="button"
            ref={(el) => {
              pillRefs.current[st.id] = el;
            }}
            onClick={() => onSelectNearby(st)}
            style={{ opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity' }}
            className="absolute top-0 left-0 inline-flex flex-col items-center cursor-pointer transition-opacity duration-75"
            title={`Inspect ${st.name} (${formatDistanceKm(st.distanceKm)} away · ${formatElevDiffM(st.elevDiffM)})`}
          >
            <span
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded bg-[#07111f]/90 border shadow-lg text-[10px] sm:text-[10.5px] font-medium whitespace-nowrap ${borderClass}`}
            >
              {hasTrack && <Mountain className="w-2.5 h-2.5 text-sky-300 shrink-0" />}
              <span>{st.shortName}</span>
              <span
                ref={(el) => {
                  subRefs.current[st.id] = el;
                }}
                className={`text-[9px] font-mono tabular-nums ${
                  isDownhill ? 'text-emerald-300' : isUphill ? 'text-amber-300' : 'text-slate-300'
                }`}
              >
                {formatDistanceKm(st.distanceKm)} · {formatElevDiffM(st.elevDiffM)}
              </span>
            </span>
            <span className="w-px h-2.5 sm:h-3.5 bg-current opacity-65" />
          </button>
        );
      })}
    </div>
  );
});
