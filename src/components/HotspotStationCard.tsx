import { Footprints, Globe2, Mountain, X } from 'lucide-react';
import { findAlpineTrackForStation } from '../data/nearbyStations';
import { isWalkStationId } from '../data/stationWalkData';
import { classifyStationTerrain } from '../scene/hotspotShared';
import type { StationInfo, WalkStationId } from '../types';
import { CountryFlag } from './CountryFlag';

interface HotspotStationCardProps {
  station: StationInfo;
  regionLabel: string;
  distanceKm: number;
  bearingDeg: number;
  onClose: () => void;
  onOpenInAtlas: () => void;
  onOpenStationWalk?: (stationId: WalkStationId) => void;
  onLaunchStationSki?: (stationId: string) => void;
}

function formatCoord(lat: number, lon: number): string {
  const latS = `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'}`;
  const lonS = `${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`;
  return `${latS} · ${lonS}`;
}

export function HotspotStationCard({
  station,
  regionLabel,
  distanceKm,
  bearingDeg,
  onClose,
  onOpenInAtlas,
  onOpenStationWalk,
  onLaunchStationSki,
}: HotspotStationCardProps) {
  const terrain = classifyStationTerrain(station);
  const canWalk = isWalkStationId(station.id) && Boolean(onOpenStationWalk);
  const canSki = Boolean(findAlpineTrackForStation(station.id)) && Boolean(onLaunchStationSki);

  const badgeTone =
    terrain.kind === 'ice-shelf'
      ? 'bg-sky-500/20 border-sky-400/55 text-sky-200'
      : terrain.kind === 'ice-sheet'
        ? 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200'
        : terrain.kind === 'island'
          ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
          : 'bg-slate-700/65 border-slate-500/70 text-slate-200';

  return (
    <aside
      aria-label={`${station.name} details`}
      className="fixed top-[58px] sm:top-[52px] right-4 z-30 w-[min(320px,calc(100vw-32px))] rounded-xl bg-[#091321]/95 border border-slate-600/80 shadow-2xl p-3.5 text-slate-100"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <CountryFlag country={station.country} size="sm" />
            <h2 className="text-sm font-semibold text-white truncate">{station.name}</h2>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
            {station.country} · {regionLabel} · {station.type}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close station details"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Clear foundation badge answering: on rock, island, ice shelf, or deep inland ice? */}
      <div className={`mt-2.5 rounded-lg border px-2.5 py-2 ${badgeTone}`}>
        <div className="text-[11px] font-semibold leading-tight">{terrain.label}</div>
        <p className="text-[10.5px] opacity-90 leading-snug mt-0.5">{terrain.detail}</p>
      </div>

      {/* Key metrics grid */}
      <div className="grid grid-cols-2 gap-1.5 mt-2.5 text-[11px]">
        <div className="rounded-lg bg-slate-900/90 border border-slate-700/75 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">Height</div>
          <div className="font-mono tabular-nums font-semibold text-white">
            {station.elevationM.toLocaleString()} m
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/90 border border-slate-700/75 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">Established</div>
          <div className="font-mono tabular-nums font-semibold text-amber-200">
            {station.established}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/90 border border-slate-700/75 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">Ice Below</div>
          <div className="font-mono tabular-nums font-semibold text-cyan-200">
            {station.iceThicknessM > 0 ? `${station.iceThicknessM.toLocaleString()} m` : 'Rock (0 m)'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/90 border border-slate-700/75 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">From Hotspot</div>
          <div className="font-mono tabular-nums font-semibold text-slate-200">
            {Math.round(distanceKm).toLocaleString()} km · {Math.round(bearingDeg)}°
          </div>
        </div>
      </div>

      <p className="text-[11px] text-slate-300 leading-relaxed mt-2.5">{station.notes}</p>
      <p className="text-[10px] font-mono tabular-nums text-slate-400 mt-1.5">
        {formatCoord(station.lat, station.lon)}
      </p>

      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        <button
          type="button"
          onClick={onOpenInAtlas}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-[11px] font-semibold cursor-pointer transition-colors"
        >
          <Globe2 className="w-3.5 h-3.5" />
          <span>Open in Atlas</span>
        </button>
        {canWalk && (
          <button
            type="button"
            onClick={() => onOpenStationWalk?.(station.id as WalkStationId)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/55 text-amber-100 text-[11px] font-medium cursor-pointer transition-colors"
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>Walk 1:1</span>
          </button>
        )}
        {canSki && (
          <button
            type="button"
            onClick={() => onLaunchStationSki?.(station.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-200 text-[11px] font-medium cursor-pointer transition-colors"
          >
            <Mountain className="w-3.5 h-3.5" />
            <span>Ski</span>
          </button>
        )}
      </div>
    </aside>
  );
}
