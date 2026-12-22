import { useState } from 'react';
import { Navigation, Video, X } from 'lucide-react';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import { STATION_WEBCAMS } from '../data/polarStories';
import type { StationWeather } from '../types';
import { LiveCamPreview } from './LiveCamPreview';

interface LiveCamGalleryProps {
  weatherByStation: Record<string, StationWeather>;
  onClose: () => void;
  onSelectStation: (stationId: string) => void;
}

type GroupFilter = 'all' | 'usap' | 'eu' | 'aunz';

export function LiveCamGallery({ weatherByStation, onClose, onSelectStation }: LiveCamGalleryProps) {
  const [filter, setFilter] = useState<GroupFilter>('all');

  const camStations = RESEARCH_STATIONS.filter((st) => Boolean(STATION_WEBCAMS[st.id])).filter((st) => {
    if (filter === 'all') return true;
    if (filter === 'usap') return ['mcmurdo', 'south-pole', 'palmer'].includes(st.id);
    if (filter === 'eu') return ['neumayer', 'rothera', 'halley', 'troll', 'concordia', 'dumont'].includes(st.id);
    return ['mawson', 'davis', 'casey', 'scott-base'].includes(st.id);
  });

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 pointer-events-auto">
      <div className="w-full max-w-[1040px] max-h-[86vh] flex flex-col rounded-xl border border-slate-700/85 bg-[#080f1d] shadow-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-[#0b1528]">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5" />
              Antarctic Station Live Cams & Weather Previews
            </div>
            <h2 className="text-sm font-semibold text-slate-50 mt-0.5">
              Official feeds linked directly under each live weather-synced preview
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-900/90 border border-slate-700/60 rounded p-0.5 text-[10px] font-mono">
              {([
                ['all', 'All (16)'],
                ['usap', 'USAP'],
                ['eu', 'UK / EU'],
                ['aunz', 'AU / NZ'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                    filter === id ? 'bg-emerald-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close live cams gallery"
              className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow border border-red-400 transition-all active:scale-95 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit Gallery</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {camStations.map((st) => {
            const cam = STATION_WEBCAMS[st.id];
            return (
              <div
                key={st.id}
                className="flex flex-col gap-1.5 bg-[#0a1324] border border-slate-800 rounded-lg p-2"
              >
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">{st.name}</div>
                    <div className="text-[9.5px] font-mono text-slate-400 truncate">
                      {st.country} · {cam.operator}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectStation(st.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-[9.5px] font-mono text-sky-200 cursor-pointer shrink-0"
                  >
                    <Navigation className="w-2.5 h-2.5" />
                    Fly
                  </button>
                </div>
                <LiveCamPreview
                  station={st}
                  cam={cam}
                  weather={weatherByStation[st.id]}
                  compact
                />
                <p className="text-[9px] text-slate-400 px-0.5 leading-snug">{cam.updateNote}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
