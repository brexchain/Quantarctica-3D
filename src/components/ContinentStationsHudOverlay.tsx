import { forwardRef, useImperativeHandle, useRef } from 'react';
import { Mountain } from 'lucide-react';
import { ALPINE_TRACKS } from '../data/alpineTracks';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import type { WalkFrameHudSnapshot } from '../types';

export interface ContinentStationsHudHandle {
  update: (snap: WalkFrameHudSnapshot) => void;
}

interface ContinentStationsHudOverlayProps {
  active: boolean;
  onEnterStation: (stationId: string) => void;
}

const TRACK_BY_STATION = new Map(ALPINE_TRACKS.map((t) => [t.stationId, t]));

export const ContinentStationsHudOverlay = forwardRef<
  ContinentStationsHudHandle,
  ContinentStationsHudOverlayProps
>(function ContinentStationsHudOverlay({ active, onEnterStation }, ref) {
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useImperativeHandle(ref, () => ({
    update(snap: WalkFrameHudSnapshot) {
      if (!snap.continentViewActive) return;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const isMobile = vw < 640;

      // Progressive zoom-in proximity reveal: zoomed out wide -> key hubs only; zoomed in -> reveal nearby stations
      const zoomInT = Math.max(0, Math.min(1, (9000 - snap.zoomPullbackM) / 7800));
      const baseMax = isMobile ? 10 : 16;
      const zoomedMax = isMobile ? 22 : 38;
      const maxShown = Math.round(baseMax + (zoomedMax - baseMax) * zoomInT);
      const minDistX = (isMobile ? 90 : 84) - zoomInT * 18;
      const minDistY = (isMobile ? 30 : 28) - zoomInT * 6;
      const cxMid = vw * 0.5;
      const cyMid = vh * 0.5;

      // Prioritize: active station -> closest to viewport center (zoom target) -> Alpine Ski-Fly track hubs -> Year-round bases
      const ordered = [...snap.atlasStations].sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
        if (zoomInT > 0.25) {
          const da = Math.hypot(a.x - cxMid, a.y - cyMid);
          const db = Math.hypot(b.x - cxMid, b.y - cyMid);
          if (Math.abs(da - db) > 48) return da - db;
        }
        if (a.hasTrack !== b.hasTrack) return a.hasTrack ? -1 : 1;
        const idxA = RESEARCH_STATIONS.find((s) => s.id === a.id)?.type === 'Year-round' ? 0 : 1;
        const idxB = RESEARCH_STATIONS.find((s) => s.id === b.id)?.type === 'Year-round' ? 0 : 1;
        return idxA - idxB;
      });

      const placed: Array<{ x: number; y: number }> = [];
      let shownCount = 0;

      for (let i = 0; i < ordered.length; i++) {
        const st = ordered[i];
        const el = pillRefs.current[st.id];
        if (!el) continue;

        if (!st.visible || shownCount >= maxShown) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const cx = Math.max(54, Math.min(vw - 54, st.x));
        const cy = Math.max(72, Math.min(vh - 135, st.y));

        // Screen-space collision check so labels never pile on top of each other
        let overlaps = false;
        for (let j = 0; j < placed.length; j++) {
          const p = placed[j];
          const dx = Math.abs(cx - p.x);
          const dy = Math.abs(cy - p.y);
          const reqX = st.isCurrent ? minDistX * 0.85 : st.hasTrack ? minDistX * 0.78 : minDistX;
          const reqY = st.isCurrent ? minDistY * 0.85 : st.hasTrack ? minDistY * 0.82 : minDistY;
          if (dx < reqX && dy < reqY) {
            overlaps = true;
            break;
          }
        }

        if (overlaps) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        placed.push({ x: cx, y: cy });
        shownCount++;
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy)}px, 0) translate(-50%, -100%)`;
      }
    },
  }));

  if (!active) return null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden select-none">
      {RESEARCH_STATIONS.map((st) => {
        const track = TRACK_BY_STATION.get(st.id);
        const pillClass = track
          ? 'bg-[#06182c]/92 border-sky-400/85 text-sky-100 hover:bg-sky-400 hover:text-slate-950'
          : st.type === 'Year-round'
            ? 'bg-[#081220]/90 border-amber-400/75 text-amber-100 hover:bg-amber-400 hover:text-slate-950'
            : st.type === 'Seasonal'
              ? 'bg-[#06161c]/88 border-emerald-400/70 text-emerald-100 hover:bg-emerald-400 hover:text-slate-950'
              : 'bg-[#171108]/88 border-orange-400/65 text-orange-100 hover:bg-orange-400 hover:text-slate-950';

        return (
          <button
            key={st.id}
            type="button"
            ref={(el) => {
              pillRefs.current[st.id] = el;
            }}
            onClick={() => onEnterStation(st.id)}
            style={{ opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity' }}
            className="absolute top-0 left-0 inline-flex flex-col items-center cursor-pointer transition-opacity duration-75"
            title={`Enter ${st.name} (${st.country} · ${st.elevationM.toLocaleString()} m ASL)`}
          >
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded border shadow-lg text-[9.5px] sm:text-[10px] font-medium whitespace-nowrap transition-colors ${pillClass}`}
            >
              {track && <Mountain className="w-2.5 h-2.5 shrink-0" />}
              <span>{st.shortName}</span>
              {track && (
                <span className="text-[8.5px] font-mono tabular-nums opacity-85">
                  · CH{String(track.chapter).padStart(2, '0')}
                </span>
              )}
            </span>
            <span className="w-px h-2 bg-current opacity-60" />
          </button>
        );
      })}
    </div>
  );
});
