import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Eye, Flame, Footprints, Mountain, Truck, Video, X } from 'lucide-react';
import {
  ICEBERGS,
  ICE_CORE_SITES,
  RESEARCH_STATIONS,
  SUBGLACIAL_LAKES,
  WILDLIFE_SITES,
} from '../data/antarcticaData';
import { findAlpineTrackForStation } from '../data/nearbyStations';
import { formatLatLon } from '../data/polarMath';
import {
  getExactPlaceSiteUrl,
  LIVE_CAM_STATION_IDS,
  PENGUIN_SPECIES,
  STATION_WEBCAMS,
} from '../data/polarStories';
import { isWalkStationId } from '../data/stationWalkData';
import { describeWeatherCode, getSolarElevationDeg } from '../services/weatherService';
import type {
  BaseMapMode,
  ProbeReading,
  SelectedFeature,
  StationWeather,
  WalkStationId,
} from '../types';
import { LiveCamPreview } from './LiveCamPreview';
import { CountryFlag } from './CountryFlag';
import { StationMeteorogram } from './ScientificCharts';
import { isCompactViewport } from '../utils/fullscreen';

interface InspectorCardProps {
  baseMode: BaseMapMode;
  selectedFeature: SelectedFeature | null;
  probe: ProbeReading | null;
  weatherByStation: Record<string, StationWeather>;
  hideLegend?: boolean;
  onClearSelection: () => void;
  onFocusCoords: (lat: number, lon: number) => void;
  onCloseupCoords?: (lat: number, lon: number) => void;
  onEnterStationCam: (stationId: string) => void;
  onEnterStationWalk?: (stationId: WalkStationId) => void;
  onEnterDeceptionIsland?: () => void;
  onDeploySnowcat?: (lat: number, lon: number) => void;
  onLaunchStationSki?: (stationId: string) => void;
}

const SCALE_LEGEND: Record<
  BaseMapMode,
  { title: string; min: string; mid: string; max: string; gradient: string }
> = {
  topography: {
    title: 'Ice elevation & bathymetry',
    min: '-6,200 m',
    mid: '0 m',
    max: '+4,100 m',
    gradient:
      'linear-gradient(90deg, #060f22 0%, #13345c 28%, #5ea6cc 48%, #a0c8e4 52%, #e0ebf5 78%, #fcfeff 100%)',
  },
  bedrock: {
    title: 'Subglacial bedrock (Bedmap)',
    min: '-2,550 m',
    mid: '0 m',
    max: '+4,890 m',
    gradient:
      'linear-gradient(90deg, #062444 0%, #10527a 24%, #2c92a8 38%, #768880 42%, #8e7256 56%, #584238 82%, #dad6d2 100%)',
  },
  temperature: {
    title: '2 m air temperature',
    min: '-68 °C',
    mid: '-30 °C',
    max: '+8 °C',
    gradient:
      'linear-gradient(90deg, #301262 0%, #1e3aa8 20%, #0e86d4 40%, #22c5b2 60%, #f5c042 78%, #ee6c34 92%, #c4262a 100%)',
  },
  velocity: {
    title: 'Ice flow velocity (log)',
    min: '2 m/yr',
    mid: '140 m/yr',
    max: '4,200 m/yr',
    gradient:
      'linear-gradient(90deg, #102036 0%, #14568a 25%, #12b2c6 50%, #f5c642 72%, #f2623a 88%, #e844a2 100%)',
  },
  gravity: {
    title: 'Gravity anomaly',
    min: '-160 mGal',
    mid: '0 mGal',
    max: '+120 mGal',
    gradient:
      'linear-gradient(90deg, #18308e 0%, #3884cc 28%, #e0e8ee 50%, #f29844 74%, #c42c34 100%)',
  },
  infragreen: {
    title: 'InfraGreen phosphor relief',
    min: '-6,200 m',
    mid: '0 m',
    max: '+4,100 m',
    gradient:
      'linear-gradient(90deg, #020e09 0%, #08341e 32%, #1a8e4a 52%, #30c662 72%, #7eea80 88%, #dcfce7 100%)',
  },
};

export function InspectorCard({
  baseMode,
  selectedFeature,
  probe,
  weatherByStation,
  hideLegend = false,
  onClearSelection,
  onFocusCoords,
  onCloseupCoords,
  onEnterStationCam,
  onEnterStationWalk,
  onEnterDeceptionIsland,
  onDeploySnowcat,
  onLaunchStationSki,
}: InspectorCardProps) {
  const legend = SCALE_LEGEND[baseMode];
  const [expandedMobile, setExpandedMobile] = useState(false);
  const autoCloseRef = useRef<number | null>(null);
  const isMobile = typeof window !== 'undefined' && isCompactViewport();

  // Reset mobile expand state & auto-dismiss compact toast after 7 seconds unless expanded
  useEffect(() => {
    setExpandedMobile(false);
    if (autoCloseRef.current !== null) {
      window.clearTimeout(autoCloseRef.current);
      autoCloseRef.current = null;
    }
    if (!selectedFeature || !isMobile) return;
    autoCloseRef.current = window.setTimeout(() => {
      onClearSelection();
    }, 7500);
    return () => {
      if (autoCloseRef.current !== null) {
        window.clearTimeout(autoCloseRef.current);
        autoCloseRef.current = null;
      }
    };
  }, [selectedFeature, isMobile, onClearSelection]);

  useEffect(() => {
    if (expandedMobile && autoCloseRef.current !== null) {
      window.clearTimeout(autoCloseRef.current);
      autoCloseRef.current = null;
    }
  }, [expandedMobile]);

  const renderSelected = () => {
    if (!selectedFeature) return null;

    if (selectedFeature.kind === 'station') {
      const st = RESEARCH_STATIONS.find((s) => s.id === selectedFeature.id);
      if (!st) return null;
      const wx = weatherByStation[st.id];
      const hasTrack = Boolean(findAlpineTrackForStation(st.id));

      // Compact non-intrusive toast card on mobile so tapping e.g. Union Glacier never covers the whole screen
      if (isMobile && !expandedMobile) {
        return (
          <div className="bg-[#09101e]/95 border border-amber-400/55 rounded-lg p-2.5 w-[min(286px,calc(100vw-16px))] shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <CountryFlag country={st.country} size="sm" />
                  <h3 className="text-xs font-semibold text-slate-50 truncate">{st.name}</h3>
                </div>
                <p className="text-[10px] font-mono tabular-nums text-slate-300 mt-0.5 truncate">
                  {st.elevationM.toLocaleString()} m ASL
                  {wx ? ` · ${wx.temperatureC.toFixed(1)}°C` : ''} · {formatLatLon(st.lat, st.lon)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClearSelection}
                aria-label="Close station card"
                className="p-1 rounded bg-red-600 hover:bg-red-500 text-white cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1 mt-2">
              {isWalkStationId(st.id) && onEnterStationWalk && (
                <button
                  type="button"
                  onClick={() => onEnterStationWalk(st.id as WalkStationId)}
                  className="flex items-center justify-center gap-0.5 py-1 rounded bg-amber-400 text-slate-950 text-[10px] font-bold cursor-pointer"
                >
                  <Footprints className="w-2.5 h-2.5" />
                  Walk
                </button>
              )}
              {onDeploySnowcat && (
                <button
                  type="button"
                  onClick={() => {
                    onDeploySnowcat(st.lat, st.lon);
                    onClearSelection();
                  }}
                  className="flex items-center justify-center gap-0.5 py-1 rounded bg-red-600/90 text-white text-[10px] font-semibold cursor-pointer"
                >
                  <Truck className="w-2.5 h-2.5" />
                  Cat
                </button>
              )}
              {onLaunchStationSki && (
                <button
                  type="button"
                  onClick={() => {
                    onLaunchStationSki(st.id);
                    onClearSelection();
                  }}
                  className="flex items-center justify-center gap-0.5 py-1 rounded bg-sky-600/90 text-white text-[10px] font-semibold cursor-pointer"
                >
                  <Mountain className="w-2.5 h-2.5" />
                  {hasTrack ? 'Ski' : 'Track'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpandedMobile(true)}
                className="flex items-center justify-center py-1 rounded bg-slate-800 text-slate-200 border border-slate-700 text-[10px] font-medium cursor-pointer"
              >
                Info
              </button>
            </div>
          </div>
        );
      }
      const solarDeg = getSolarElevationDeg(st.lat, st.lon);
      const kindLabel =
        st.type === 'Camp'
          ? 'Field Camp'
          : st.type === 'Seasonal'
            ? 'Seasonal'
            : 'Year-round';
      const kickerColor =
        st.type === 'Camp'
          ? 'text-orange-400'
          : st.type === 'Seasonal'
            ? 'text-sky-300'
            : 'text-amber-400';
      const hasLiveCam = LIVE_CAM_STATION_IDS.has(st.id);
      const cam = STATION_WEBCAMS[st.id];
      return (
        <div className="bg-[#09101e]/94 border border-slate-700/70 rounded-lg p-3.5 w-[296px] max-h-[82vh] overflow-y-auto shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className={`inline-flex items-center gap-1.5 text-[10px] font-mono ${kickerColor} whitespace-nowrap truncate`}>
                  <CountryFlag country={st.country} size="sm" />
                  <span>{kindLabel} · {st.country} · Est. {st.established}</span>
                </p>
                {hasLiveCam && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[8.5px] font-mono font-semibold text-emerald-300 uppercase tracking-wider shrink-0">
                    <Video className="w-2.5 h-2.5" />
                    Live Cam
                  </span>
                )}
              </div>
              <h3 className="text-sm font-semibold text-slate-50 leading-tight mt-0.5 truncate">
                {st.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Close station details"
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold shadow-sm border border-red-400 transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Close</span>
            </button>
          </div>
          <p className="text-[10px] font-mono tabular-nums text-slate-400 mt-1">
            {formatLatLon(st.lat, st.lon)} · Sun {solarDeg >= 0 ? `+${solarDeg.toFixed(1)}°` : `${solarDeg.toFixed(1)}°`}
          </p>

          {cam ? (
            <div className="mt-2.5">
              <LiveCamPreview station={st} cam={cam} weather={wx} />
            </div>
          ) : (() => {
            const site = getExactPlaceSiteUrl('station', st.id, st.name);
            return (
              <a
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-start justify-between gap-1.5 w-full px-2 py-1.5 rounded bg-sky-500/12 hover:bg-sky-500/22 border border-sky-400/35 text-sky-200 text-[9px] font-mono transition-colors"
              >
                <span className="break-all leading-tight">{site.url}</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
              </a>
            );
          })()}

          {wx && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-2.5 pt-2.5 border-t border-slate-800 font-mono tabular-nums">
              <div>
                <div className="text-[10px] text-slate-400">Temp</div>
                <div className="text-sm font-semibold text-sky-300">
                  {wx.temperatureC.toFixed(1)} °C
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Wind</div>
                <div className="text-sm font-semibold text-slate-100">
                  {wx.windSpeedMs.toFixed(1)} m/s
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Pressure</div>
                <div className="text-xs text-slate-200">{wx.pressureHpa} hPa</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Elevation</div>
                <div className="text-xs text-slate-200">{st.elevationM.toLocaleString()} m</div>
              </div>
              <div className="col-span-2 flex items-center justify-between text-[10px] text-slate-300 pt-0.5">
                <span>{describeWeatherCode(wx.weatherCode)}</span>
                <span className="text-slate-400">
                  {wx.source === 'live' ? 'Open-Meteo' : 'Climatology'}
                </span>
              </div>
            </div>
          )}

          {wx?.hourly && <StationMeteorogram hourly={wx.hourly} />}

          <p className="text-[10px] text-slate-300 leading-relaxed mt-2 pt-2 border-t border-slate-800/80">
            {st.notes}
          </p>
          <div className="grid grid-cols-2 gap-1.5 mt-2.5">
            <button
              type="button"
              onClick={() => onFocusCoords(st.lat, st.lon)}
              className="py-1.5 text-[11px] font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              Zoom in
            </button>
            <button
              type="button"
              onClick={() => onEnterStationCam(st.id)}
              className="flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/40 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3 h-3" />
              Ground view
            </button>
            {st.id === 'gabriel-de-castilla' && onEnterDeceptionIsland && (
              <button
                type="button"
                onClick={onEnterDeceptionIsland}
                className="col-span-2 flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold bg-amber-500/25 hover:bg-amber-400 hover:text-slate-950 text-amber-100 border border-amber-400/65 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5" />
                Enter Deception Island (3D Caldera)
              </button>
            )}
            {isWalkStationId(st.id) && onEnterStationWalk && (
              <button
                type="button"
                onClick={() => onEnterStationWalk(st.id as WalkStationId)}
                className="col-span-2 flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/50 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <Footprints className="w-3.5 h-3.5" />
                Walk 2m Station Grounds (1:1)
              </button>
            )}
          </div>
        </div>
      );
    }

    if (selectedFeature.kind === 'lake') {
      const lk = SUBGLACIAL_LAKES.find((l) => l.id === selectedFeature.id);
      if (!lk) return null;
      return (
        <div className="bg-[#09101e]/94 border border-slate-700/70 rounded-lg p-3.5 w-[272px] shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-mono text-sky-400">Subglacial Lake</p>
              <h3 className="text-sm font-semibold text-slate-50 mt-0.5">{lk.name}</h3>
            </div>
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Close lake details"
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold shadow-sm border border-red-400 transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Close</span>
            </button>
          </div>
          <p className="text-[10px] font-mono tabular-nums text-slate-400 mt-1">
            {formatLatLon(lk.lat, lk.lon)}
          </p>
          <div className="grid grid-cols-3 gap-2 mt-2.5 pt-2.5 border-t border-slate-800 font-mono tabular-nums text-[11px]">
            <div>
              <div className="text-[10px] text-slate-400">Ice cover</div>
              <div className="text-slate-100">{lk.depthBelowIceM.toLocaleString()} m</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Area</div>
              <div className="text-slate-100">{lk.areaKm2.toLocaleString()} km²</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Depth</div>
              <div className="text-slate-100">{lk.waterDepthM} m</div>
            </div>
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed mt-2.5 pt-2 border-t border-slate-800/80">
            {lk.notes}
          </p>
          <a
            href={getExactPlaceSiteUrl('lake', lk.id, lk.name).url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-start justify-between gap-1.5 w-full px-2 py-1 rounded bg-sky-500/12 hover:bg-sky-500/22 border border-sky-400/35 text-sky-200 text-[9px] font-mono transition-colors"
          >
            <span className="break-all leading-tight">
              {getExactPlaceSiteUrl('lake', lk.id, lk.name).url}
            </span>
            <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
          </a>
        </div>
      );
    }

    if (selectedFeature.kind === 'iceberg') {
      const b = ICEBERGS.find((i) => i.id === selectedFeature.id);
      if (!b) return null;
      return (
        <div className="bg-[#09101e]/94 border border-slate-700/70 rounded-lg p-3.5 w-[272px] shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-mono text-cyan-300">Tracked Iceberg</p>
              <h3 className="text-sm font-semibold text-slate-50 mt-0.5">{b.name}</h3>
            </div>
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Close iceberg details"
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold shadow-sm border border-red-400 transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Close</span>
            </button>
          </div>
          <p className="text-[10px] font-mono tabular-nums text-slate-400 mt-1">
            {formatLatLon(b.lat, b.lon)} · {b.areaKm2.toLocaleString()} km²
          </p>
          <p className="text-[11px] text-slate-300 leading-relaxed mt-2.5 pt-2 border-t border-slate-800/80">
            {b.notes}
          </p>
          <a
            href={getExactPlaceSiteUrl('iceberg', b.id, b.name).url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-start justify-between gap-1.5 w-full px-2 py-1 rounded bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-400/35 text-cyan-200 text-[9px] font-mono transition-colors"
          >
            <span className="break-all leading-tight">
              {getExactPlaceSiteUrl('iceberg', b.id, b.name).url}
            </span>
            <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
          </a>
        </div>
      );
    }

    if (selectedFeature.kind === 'wildlife') {
      const w = WILDLIFE_SITES.find((s) => s.id === selectedFeature.id);
      if (!w) return null;
      const isPenguin = w.animal === 'penguin';
      return (
        <div
          className={`bg-[#09101e]/94 border border-slate-700/70 rounded-lg p-3.5 shadow-2xl ${
            isPenguin ? 'w-[308px] max-h-[78vh] overflow-y-auto' : 'w-[264px]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-mono text-emerald-400">
                Wildlife · {w.animalLabel}
              </p>
              <h3 className="text-sm font-semibold text-slate-50 mt-0.5">{w.name}</h3>
            </div>
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Close wildlife details"
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold shadow-sm border border-red-400 transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Close</span>
            </button>
          </div>
          <p className="text-[10px] font-mono tabular-nums text-slate-400 mt-1">
            {formatLatLon(w.lat, w.lon)}
          </p>
          <p className="text-xs font-medium text-slate-100 mt-2">{w.species}</p>
          <p className="text-[11px] text-slate-400 mt-1">{w.populationNote}</p>
          <a
            href={getExactPlaceSiteUrl('wildlife', w.id, w.name).url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-start justify-between gap-1.5 w-full px-2 py-1 rounded bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/35 text-emerald-200 text-[9px] font-mono transition-colors"
          >
            <span className="break-all leading-tight">
              {getExactPlaceSiteUrl('wildlife', w.id, w.name).url}
            </span>
            <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
          </a>

          {onCloseupCoords && (
            <button
              type="button"
              onClick={() => onCloseupCoords(w.lat, w.lon)}
              className="mt-2.5 w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/45 rounded transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              {isPenguin ? 'Close-up Penguins' : 'Close-up View'}
            </button>
          )}

          {isPenguin && (
            <div className="mt-3 pt-2.5 border-t border-slate-800 space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                How to Tell Antarctic Penguins Apart
              </div>
              {PENGUIN_SPECIES.map((sp) => (
                <div
                  key={sp.id}
                  className="rounded border border-slate-700/70 bg-slate-900/65 p-2 text-[10px]"
                  style={{ borderLeftColor: sp.accent, borderLeftWidth: 3 }}
                >
                  <div className="flex items-center justify-between font-semibold text-slate-100">
                    <span>{sp.name}</span>
                    <span className="font-mono text-[9px] text-slate-400">
                      {sp.heightCm} · {sp.weightKg}
                    </span>
                  </div>
                  <div className="text-[9.5px] font-mono mt-0.5" style={{ color: sp.accent }}>
                    ID: {sp.idMark}
                  </div>
                  <div className="text-[9.5px] text-slate-400 mt-0.5">Breeds: {sp.breeding}</div>
                  <p className="text-[10px] text-slate-300 leading-snug mt-0.5">{sp.fact}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    const core = ICE_CORE_SITES.find((c) => c.id === selectedFeature.id);
    if (!core) return null;
    return (
      <div className="bg-[#09101e]/94 border border-slate-700/70 rounded-lg p-3.5 w-[272px] shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] font-mono text-purple-300">Deep Ice Core</p>
            <h3 className="text-sm font-semibold text-slate-50 mt-0.5">{core.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClearSelection}
            aria-label="Close ice core details"
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold shadow-sm border border-red-400 transition-all active:scale-95 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
            <span>Close</span>
          </button>
        </div>
        <p className="text-[10px] font-mono tabular-nums text-slate-400 mt-1">
          {formatLatLon(core.lat, core.lon)}
        </p>
        <div className="grid grid-cols-2 gap-3 mt-2.5 pt-2.5 border-t border-slate-800 font-mono tabular-nums text-xs">
          <div>
            <div className="text-[10px] text-slate-400">Core depth</div>
            <div className="text-slate-100">{core.depthM.toLocaleString()} m</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Climate record</div>
            <div className="text-slate-100">~{core.ageKyr} kyr</div>
          </div>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed mt-2.5 pt-2 border-t border-slate-800/80">
          {core.notes}
        </p>
        <a
          href={getExactPlaceSiteUrl('core', core.id, core.name).url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-start justify-between gap-1.5 w-full px-2 py-1 rounded bg-purple-500/12 hover:bg-purple-500/22 border border-purple-400/35 text-purple-200 text-[9px] font-mono transition-colors"
        >
          <span className="break-all leading-tight">
            {getExactPlaceSiteUrl('core', core.id, core.name).url}
          </span>
          <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
        </a>
      </div>
    );
  };

  return (
    <>
      {!hideLegend && (
        <div className="hidden md:block fixed bottom-3 right-4 z-20 pointer-events-auto bg-[#09101e]/92 border border-slate-700/60 rounded px-2 py-1.5 w-[152px]">
          <div className="text-[9px] font-medium text-slate-300 leading-none mb-1 truncate">
            {legend.title}
          </div>
          <div
            className="h-1.5 w-full rounded-sm border border-white/10"
            style={{ background: legend.gradient }}
          />
          <div className="flex items-center justify-between text-[8px] font-mono tabular-nums text-slate-400 mt-0.5 leading-none">
            <span>{legend.min}</span>
            <span>{legend.mid}</span>
            <span>{legend.max}</span>
          </div>
        </div>
      )}

      <div className="fixed top-[108px] sm:top-14 lg:top-14 right-2 sm:right-4 z-20 flex flex-col items-end gap-2 pointer-events-auto max-w-[calc(100vw-16px)]">
        {selectedFeature && renderSelected()}

      {probe && !selectedFeature && (
        <div className="hidden lg:block bg-[#09101e]/92 border border-slate-700/60 rounded-lg px-3 py-2.5 w-[240px] font-mono tabular-nums text-[11px]">
          <div className="flex items-center justify-between text-slate-200 pb-1.5 mb-1.5 border-b border-slate-800">
            <span className="font-sans font-medium text-[11px]">{probe.zone}</span>
            <span className="text-sky-300">{probe.temperatureC.toFixed(1)} °C</span>
          </div>
          <div className="text-[10px] text-slate-400 mb-1.5">
            {formatLatLon(probe.lat, probe.lon)}
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
            <span className="text-slate-400">
              {probe.zone === 'Southern Ocean' || probe.zone === 'Sea Ice' ? 'Depth' : 'Surface'}
            </span>
            <span className="text-right text-slate-100">
              {probe.zone === 'Southern Ocean' || probe.zone === 'Sea Ice'
                ? `${probe.bathymetryM.toLocaleString()} m`
                : `${probe.iceSurfaceM.toLocaleString()} m`}
            </span>
            {probe.iceThicknessM > 0 && (
              <>
                <span className="text-slate-400">Ice thick.</span>
                <span className="text-right text-slate-100">
                  {probe.iceThicknessM.toLocaleString()} m
                </span>
              </>
            )}
            <span className="text-slate-400">Wind</span>
            <span className="text-right text-slate-100">
              {probe.windSpeedMs.toFixed(1)} m/s · {probe.windDirDeg}°
            </span>
            <span className="text-slate-400">Pressure</span>
            <span className="text-right text-slate-100">{probe.pressureHpa} hPa</span>
            <span className="text-slate-400">Solar elev.</span>
            <span className="text-right text-slate-100">
              {probe.solarElevDeg >= 0 ? `+${probe.solarElevDeg.toFixed(1)}°` : `${probe.solarElevDeg.toFixed(1)}°`}
            </span>
          </div>
        </div>
      )}
      </div>
    </>
  );
}
