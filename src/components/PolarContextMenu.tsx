import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Compass,
  Copy,
  Crosshair,
  Eye,
  Footprints,
  Globe2,
  MapPin,
  Mountain,
  Navigation,
  Plane,
  RotateCcw,
  Scissors,
  Search,
  Truck,
  Video,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import { ALPINE_TRACKS, type AlpineTrackSpec } from '../data/alpineTracks';
import {
  ICEBERGS,
  ICE_CORE_SITES,
  RESEARCH_STATIONS,
  SUBGLACIAL_LAKES,
  WILDLIFE_SITES,
} from '../data/antarcticaData';
import { formatLatLon } from '../data/polarMath';
import { LIVE_CAM_STATION_IDS } from '../data/polarStories';
import type { AtlasContextMenuPayload } from '../scene/polarScene';
import type {
  AlpineStartMode,
  BaseMapMode,
  CameraPreset,
  LayerVisibility,
  SceneConfig,
  SelectedFeature,
  VehicleKind,
} from '../types';
import { CountryFlag } from './CountryFlag';

export interface PolarContextMenuProps {
  payload: AtlasContextMenuPayload | null;
  config: SceneConfig;
  vehicleActive: boolean;
  onClose: () => void;
  onFlyTo: (lat: number, lon: number) => void;
  onCloseupTo: (lat: number, lon: number) => void;
  onCenterCamera: (lat: number, lon: number) => void;
  onSpawnVehicleAt: (kind: VehicleKind, lat: number, lon: number) => void;
  onSummonPenguinsAt: (lat: number, lon: number) => void;
  onSliceThroughPoint: (worldX: number, worldZ: number) => void;
  onSelectFeature: (feat: SelectedFeature) => void;
  onEnterStationCam: (stationId: string) => void;
  onEnterStationWalk: (stationId: string) => void;
  onLaunchAlpineTrack?: (track: AlpineTrackSpec, mode: AlpineStartMode) => void;
  onUpdateConfig: (patch: Partial<SceneConfig>) => void;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onOpenCompare: () => void;
}

type PlaceCategory = 'landmarks' | 'stations' | 'science' | 'wildlife';
type TravelMode = 'fly' | 'snowcat' | 'twin-otter';

interface QuickDestination {
  id: string;
  title: string;
  subtitle: string;
  lat: number;
  lon: number;
  category: PlaceCategory;
  country?: string;
  hasWebcam?: boolean;
  feature?: SelectedFeature;
}

const LANDMARK_DESTINATIONS: QuickDestination[] = [
  {
    id: 'lm-south-pole',
    title: 'Geographic South Pole',
    subtitle: '90°S · 2,835 m Polar Plateau',
    lat: -90.0,
    lon: 0.0,
    category: 'landmarks',
    feature: { kind: 'station', id: 'south-pole' },
  },
  {
    id: 'lm-vinson',
    title: 'Vinson Massif',
    subtitle: '4,892 m · Highest peak in Antarctica',
    lat: -78.525,
    lon: -85.617,
    category: 'landmarks',
  },
  {
    id: 'lm-dome-a',
    title: 'Dome Argus (Dome A)',
    subtitle: '4,093 m · Coldest surface crest',
    lat: -80.37,
    lon: 77.35,
    category: 'landmarks',
    feature: { kind: 'station', id: 'kunlun' },
  },
  {
    id: 'lm-erebus',
    title: 'Mount Erebus',
    subtitle: '3,794 m · Active polar lava lake',
    lat: -77.53,
    lon: 167.15,
    category: 'landmarks',
  },
  {
    id: 'lm-dry-valleys',
    title: 'McMurdo Dry Valleys',
    subtitle: 'Ice-free hyper-arid rocky valleys',
    lat: -77.47,
    lon: 162.5,
    category: 'landmarks',
  },
  {
    id: 'lm-ross-front',
    title: 'Ross Ice Shelf Edge',
    subtitle: 'Giant floating ice cliff barrier',
    lat: -77.8,
    lon: 178.0,
    category: 'landmarks',
  },
  {
    id: 'lm-filchner-ronne',
    title: 'Filchner-Ronne Ice Shelf',
    subtitle: 'Weddell Sea embayment ice shelf',
    lat: -78.8,
    lon: -56.0,
    category: 'landmarks',
  },
  {
    id: 'lm-peninsula',
    title: 'Antarctic Peninsula Tip',
    subtitle: 'Trinity Peninsula & wildlife coast',
    lat: -63.4,
    lon: -57.0,
    category: 'landmarks',
    feature: { kind: 'station', id: 'esperanza' },
  },
  {
    id: 'lm-transantarctic',
    title: 'Transantarctic Mountains',
    subtitle: '3,500 km continental divide',
    lat: -81.2,
    lon: 158.0,
    category: 'landmarks',
  },
  {
    id: 'lm-amery',
    title: 'Amery Ice Shelf',
    subtitle: 'Lambert Glacier marine outfall',
    lat: -70.5,
    lon: 72.0,
    category: 'landmarks',
  },
];

const QUICK_SURFACE_MODES: Array<{ id: BaseMapMode; label: string }> = [
  { id: 'topography', label: 'Topo' },
  { id: 'bedrock', label: 'Bedrock' },
  { id: 'infragreen', label: 'InfraGreen' },
  { id: 'temperature', label: 'Temp' },
  { id: 'velocity', label: 'Flow' },
];

function describeHitFeature(feat: SelectedFeature | null): {
  title: string;
  subtitle: string;
  country?: string;
} | null {
  if (!feat) return null;
  if (feat.kind === 'station') {
    const st = RESEARCH_STATIONS.find((s) => s.id === feat.id);
    if (!st) return null;
    return {
      title: st.name,
      subtitle: `${st.country} · ${st.type} · ${st.elevationM.toLocaleString()} m`,
      country: st.country,
    };
  }
  if (feat.kind === 'lake') {
    const lk = SUBGLACIAL_LAKES.find((l) => l.id === feat.id);
    if (!lk) return null;
    return {
      title: lk.name,
      subtitle: `Subglacial Lake · ${lk.depthBelowIceM.toLocaleString()} m under ice`,
    };
  }
  if (feat.kind === 'wildlife') {
    const w = WILDLIFE_SITES.find((s) => s.id === feat.id);
    if (!w) return null;
    return {
      title: w.name,
      subtitle: w.species,
    };
  }
  if (feat.kind === 'core') {
    const c = ICE_CORE_SITES.find((x) => x.id === feat.id);
    if (!c) return null;
    return {
      title: c.name,
      subtitle: `Ice Core · ${c.ageKyr.toLocaleString()} kyr archive`,
    };
  }
  const b = ICEBERGS.find((x) => x.id === feat.id);
  if (!b) return null;
  return {
    title: `Iceberg ${b.name}`,
    subtitle: `${b.areaKm2.toLocaleString()} km² · Tabular Iceberg`,
  };
}

export function PolarContextMenu({
  payload,
  config,
  vehicleActive,
  onClose,
  onFlyTo,
  onCloseupTo,
  onCenterCamera,
  onSpawnVehicleAt,
  onSummonPenguinsAt,
  onSliceThroughPoint,
  onSelectFeature,
  onEnterStationCam,
  onEnterStationWalk,
  onLaunchAlpineTrack,
  onUpdateConfig,
  onToggleLayer,
  onCameraPreset,
  onOpenCompare,
}: PolarContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [placeCat, setPlaceCat] = useState<PlaceCategory>('landmarks');
  const [travelMode, setTravelMode] = useState<TravelMode>('fly');
  const [query, setQuery] = useState('');
  const [copiedCoords, setCopiedCoords] = useState(false);

  // Reset transient sub-state cleanly when a new right-click opens
  useEffect(() => {
    if (!payload) return;
    setPlacesOpen(false);
    setQuery('');
    setCopiedCoords(false);
  }, [payload]);

  // Dismiss on Escape or outside pointerdown
  useEffect(() => {
    if (!payload) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onClose();
      }
    };
    const onPointerDown = (ev: PointerEvent) => {
      if (!menuRef.current) return;
      if (!menuRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [payload, onClose]);

  const allDestinations = useMemo<QuickDestination[]>(() => {
    const stations: QuickDestination[] = RESEARCH_STATIONS.map((s) => ({
      id: `st-${s.id}`,
      title: s.name,
      subtitle: `${s.country} · ${s.elevationM.toLocaleString()} m`,
      lat: s.lat,
      lon: s.lon,
      category: 'stations',
      country: s.country,
      hasWebcam: LIVE_CAM_STATION_IDS.has(s.id),
      feature: { kind: 'station', id: s.id },
    }));
    const lakesAndCores: QuickDestination[] = [
      ...SUBGLACIAL_LAKES.map((l) => ({
        id: `lk-${l.id}`,
        title: l.name,
        subtitle: `Subglacial Lake · ${l.areaKm2.toLocaleString()} km²`,
        lat: l.lat,
        lon: l.lon,
        category: 'science' as const,
        feature: { kind: 'lake' as const, id: l.id },
      })),
      ...ICE_CORE_SITES.map((c) => ({
        id: `cr-${c.id}`,
        title: c.name,
        subtitle: `Ice Core · ${c.ageKyr} kyr · ${c.depthM.toLocaleString()} m`,
        lat: c.lat,
        lon: c.lon,
        category: 'science' as const,
        feature: { kind: 'core' as const, id: c.id },
      })),
    ];
    const wildlifeAndBergs: QuickDestination[] = [
      ...WILDLIFE_SITES.map((w) => ({
        id: `wl-${w.id}`,
        title: w.name,
        subtitle: w.species,
        lat: w.lat,
        lon: w.lon,
        category: 'wildlife' as const,
        feature: { kind: 'wildlife' as const, id: w.id },
      })),
      ...ICEBERGS.map((b) => ({
        id: `bg-${b.id}`,
        title: `Iceberg ${b.name}`,
        subtitle: `${b.areaKm2.toLocaleString()} km² · Tabular Iceberg`,
        lat: b.lat,
        lon: b.lon,
        category: 'wildlife' as const,
        feature: { kind: 'iceberg' as const, id: b.id },
      })),
    ];
    return [...LANDMARK_DESTINATIONS, ...stations, ...lakesAndCores, ...wildlifeAndBergs];
  }, []);

  const filteredDestinations = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return allDestinations.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.subtitle.toLowerCase().includes(q) ||
          (d.country && d.country.toLowerCase().includes(q))
      );
    }
    return allDestinations.filter((d) => d.category === placeCat);
  }, [allDestinations, placeCat, query]);

  if (!payload) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const isNarrow = vw < 640;
  const primaryW = isNarrow ? Math.min(310, vw - 20) : 284;
  const drawerW = 286;
  const approxH = placesOpen ? Math.min(480, vh - 24) : Math.min(460, vh - 24);

  const left = Math.max(10, Math.min(payload.clientX, vw - primaryW - 10));
  const top = Math.max(10, Math.min(payload.clientY, vh - approxH - 10));
  const openDrawerLeft = !isNarrow && left + primaryW + drawerW + 14 > vw;

  const hitInfo = describeHitFeature(payload.hitFeature);
  const targetStation = payload.nearestStation;
  const showNearWalk =
    payload.hitFeature?.kind === 'station' || payload.nearestStation.distKm <= 520;
  const matchingAlpineTrack = ALPINE_TRACKS.find((t) => t.stationId === targetStation.id);

  const handleCopyCoords = () => {
    const text = `${payload.lat.toFixed(4)}, ${payload.lon.toFixed(4)}`;
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCoords(true);
    window.setTimeout(() => setCopiedCoords(false), 1400);
  };

  const handleGoDestination = (dest: QuickDestination) => {
    if (dest.feature) {
      onSelectFeature(dest.feature);
    }
    if (travelMode === 'snowcat') {
      onSpawnVehicleAt('snowcat', dest.lat, dest.lon);
    } else if (travelMode === 'twin-otter') {
      onSpawnVehicleAt('twin-otter', dest.lat, dest.lon);
    } else {
      onFlyTo(dest.lat, dest.lon);
    }
    onClose();
  };

  const renderPlacesPanel = (mobileFullReplace: boolean) => (
    <div
      className={`${
        mobileFullReplace
          ? 'w-full'
          : `absolute top-0 ${openDrawerLeft ? 'right-full mr-1.5' : 'left-full ml-1.5'} w-[286px]`
      } bg-[#08111f]/96 backdrop-blur-md border border-slate-700/85 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[min(476px,calc(100vh-20px))]`}
    >
      <div className="px-2.5 py-2 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/60">
        {mobileFullReplace ? (
          <button
            type="button"
            onClick={() => setPlacesOpen(false)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        ) : (
          <span className="text-[11px] font-semibold text-slate-100 flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-sky-400" />
            Take Me To…
          </span>
        )}

        {/* Arrival Mode Switch */}
        <div className="flex items-center gap-0.5 bg-slate-950/90 border border-slate-700/80 rounded p-0.5">
          {(
            [
              { id: 'fly', label: 'Cam', icon: Crosshair },
              { id: 'snowcat', label: 'Cat', icon: Truck },
              { id: 'twin-otter', label: 'Fly', icon: Plane },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = travelMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setTravelMode(m.id)}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                  active
                    ? m.id === 'fly'
                      ? 'bg-sky-400 text-slate-950 font-semibold'
                      : m.id === 'snowcat'
                        ? 'bg-red-500 text-white font-semibold'
                        : 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
                title={`Arrive by ${m.id === 'fly' ? 'camera fly-to' : m.id === 'snowcat' ? 'Snowcat drop' : 'Twin Otter flight'}`}
              >
                <Icon className="w-2.5 h-2.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 border-b border-slate-800/80">
        <div className="relative">
          <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search South Pole, McMurdo, Vostok…"
            className="w-full pl-6 pr-6 py-1 rounded bg-slate-950/90 border border-slate-700/80 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {!query.trim() && (
          <div className="grid grid-cols-4 gap-1 bg-slate-950/80 p-0.5 rounded border border-slate-800">
            {(
              [
                { id: 'landmarks', label: 'Places' },
                { id: 'stations', label: `Stations` },
                { id: 'science', label: 'Lakes' },
                { id: 'wildlife', label: 'Wildlife' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setPlaceCat(cat.id)}
                className={`py-1 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                  placeCat === cat.id
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/45'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Destinations */}
      <div className="overflow-y-auto flex-1 divide-y divide-slate-800/60">
        {filteredDestinations.length === 0 ? (
          <div className="px-3 py-6 text-center text-[11px] text-slate-500">
            No matching destinations.
          </div>
        ) : (
          filteredDestinations.map((dest) => {
            const stationId =
              dest.feature?.kind === 'station' ? dest.feature.id : null;
            return (
              <div
                key={dest.id}
                className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 hover:bg-slate-800/75 transition-colors group"
              >
                <button
                  type="button"
                  onClick={() => handleGoDestination(dest)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    {dest.country && <CountryFlag country={dest.country} size="xs" />}
                    <span className="text-[11.5px] font-medium text-slate-100 group-hover:text-sky-200 truncate">
                      {dest.title}
                    </span>
                    {dest.hasWebcam && (
                      <Video className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                    {dest.subtitle}
                  </div>
                </button>
                {stationId && (
                  <button
                    type="button"
                    onClick={() => {
                      onEnterStationWalk(stationId);
                      onClose();
                    }}
                    title={`Walk around ${dest.title} in 1:1 ground view`}
                    className="shrink-0 inline-flex items-center gap-1 px-1.5 py-1 rounded bg-amber-500/15 hover:bg-amber-400 text-amber-200 hover:text-slate-950 border border-amber-400/35 text-[9.5px] font-medium cursor-pointer transition-colors"
                  >
                    <Footprints className="w-2.5 h-2.5" />
                    <span>Walk</span>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div
      ref={menuRef}
      style={{ left, top, width: primaryW }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 text-slate-100 select-none"
    >
      {isNarrow && placesOpen ? (
        renderPlacesPanel(true)
      ) : (
        <div className="relative bg-[#08111f]/96 backdrop-blur-md border border-slate-700/85 rounded-lg shadow-2xl">
          {/* Context Header */}
          <div className="px-3 py-2 border-b border-slate-800/90 bg-slate-900/55 rounded-t-lg">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {hitInfo?.country && <CountryFlag country={hitInfo.country} size="sm" />}
                  <span className="text-xs font-semibold text-slate-50 truncate">
                    {hitInfo
                      ? hitInfo.title
                      : payload.probe
                        ? payload.probe.zone
                        : 'Southern Ocean Rim'}
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-400 truncate mt-0.5 font-mono tabular-nums">
                  {hitInfo
                    ? hitInfo.subtitle
                    : payload.probe
                      ? `${Math.round(config.baseMode === 'bedrock' ? payload.probe.bedrockM : payload.probe.iceSurfaceM).toLocaleString()} m · ${Math.round(payload.probe.temperatureC)}°C · Ice ${Math.round(payload.probe.iceThicknessM).toLocaleString()} m`
                      : 'Outer continental rim'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCoords}
                title={`Copy ${formatLatLon(payload.lat, payload.lon)}`}
                className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[9.5px] font-mono text-slate-300 cursor-pointer"
              >
                {copiedCoords ? (
                  <>
                    <Check className="w-2.5 h-2.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-2.5 h-2.5" />
                    <span>{`${Math.abs(payload.lat).toFixed(1)}°S`}</span>
                  </>
                )}
              </button>
            </div>
            <div className="text-[9.5px] text-slate-400 mt-1 flex items-center gap-1.5 font-mono tabular-nums truncate">
              <span>{formatLatLon(payload.lat, payload.lon)}</span>
              <span>·</span>
              <span className="truncate">
                {payload.nearestStation.distKm === 0
                  ? `At ${payload.nearestStation.shortName}`
                  : `${payload.nearestStation.distKm} km to ${payload.nearestStation.shortName}`}
              </span>
            </div>
          </div>

          {/* Section 1: Deploy & Explore Here */}
          <div className="p-1.5 border-b border-slate-800/85">
            <div className="px-2 py-0.5 text-[10px] font-medium text-slate-400">
              Deploy at Cursor
            </div>
            <button
              type="button"
              onClick={() => {
                onSpawnVehicleAt('snowcat', payload.lat, payload.lon);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-red-500/20 text-left transition-colors cursor-pointer group"
            >
              <span className="flex items-center gap-2 text-[11.5px] font-medium text-slate-100 group-hover:text-red-200">
                <Truck className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>Set Snowcat Here</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {vehicleActive ? 'Move' : 'Drive'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSpawnVehicleAt('twin-otter', payload.lat, payload.lon);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-sky-500/20 text-left transition-colors cursor-pointer group"
            >
              <span className="flex items-center gap-2 text-[11.5px] font-medium text-slate-100 group-hover:text-sky-200">
                <Plane className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Fly Twin Otter Here</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {vehicleActive ? 'Relocate' : 'Fly'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSummonPenguinsAt(payload.lat, payload.lon);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-amber-500/18 text-left transition-colors cursor-pointer group"
            >
              <span className="flex items-center gap-2 text-[11.5px] font-medium text-slate-100 group-hover:text-amber-200">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Summon Penguins Here</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">14 colony</span>
            </button>

            {showNearWalk && (
              <button
                type="button"
                onClick={() => {
                  onEnterStationWalk(targetStation.id);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-amber-400/20 text-left transition-colors cursor-pointer group"
              >
                <span className="flex items-center gap-2 text-[11.5px] font-medium text-amber-200 truncate">
                  <Footprints className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">Enter {targetStation.shortName} Walk</span>
                </span>
                <span className="text-[10px] font-mono text-amber-300/80 shrink-0">1:1</span>
              </button>
            )}

            {showNearWalk && matchingAlpineTrack && onLaunchAlpineTrack && (
              <button
                type="button"
                onClick={() => {
                  onLaunchAlpineTrack(matchingAlpineTrack, 'ski');
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-sky-500/22 text-left transition-colors cursor-pointer group"
              >
                <span className="flex items-center gap-2 text-[11.5px] font-medium text-sky-200 truncate">
                  <Mountain className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate">Ski Ch {matchingAlpineTrack.chapter} to {targetStation.shortName}</span>
                </span>
                <span className="text-[10px] font-mono text-sky-300/85 shrink-0">~55s</span>
              </button>
            )}
          </div>

          {/* Section 2: Camera & Inspection */}
          <div className="p-1.5 border-b border-slate-800/85">
            <div className="px-2 py-0.5 text-[10px] font-medium text-slate-400">
              Camera & Inspect
            </div>

            <div className="grid grid-cols-3 gap-1 px-1 py-1">
              <button
                type="button"
                onClick={() => {
                  onFlyTo(payload.lat, payload.lon);
                  onClose();
                }}
                className="flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-slate-800/85 hover:bg-sky-500/25 border border-slate-700/80 hover:border-sky-400/50 text-[10.5px] font-medium text-slate-200 cursor-pointer transition-colors"
              >
                <Compass className="w-3 h-3 text-sky-400 shrink-0" />
                <span>Fly Here</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseupTo(payload.lat, payload.lon);
                  onClose();
                }}
                className="flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-slate-800/85 hover:bg-sky-500/25 border border-slate-700/80 hover:border-sky-400/50 text-[10.5px] font-medium text-slate-200 cursor-pointer transition-colors"
              >
                <Crosshair className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>Close-Up</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCenterCamera(payload.lat, payload.lon);
                  onClose();
                }}
                className="flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-slate-800/85 hover:bg-sky-500/25 border border-slate-700/80 hover:border-sky-400/50 text-[10.5px] font-medium text-slate-200 cursor-pointer transition-colors"
              >
                <Globe2 className="w-3 h-3 text-slate-300 shrink-0" />
                <span>Center</span>
              </button>
            </div>

            {payload.onDisc && (
              <button
                type="button"
                onClick={() => {
                  onSliceThroughPoint(payload.worldX, payload.worldZ);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-slate-800/85 text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-[11.5px] font-medium text-slate-200">
                  <Scissors className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Slice Bedrock Through Here</span>
                </span>
                <span className="text-[10px] font-mono text-sky-300">
                  {config.layers.transect ? 'Move' : 'Show'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onSelectFeature(
                  payload.hitFeature ?? { kind: 'station', id: payload.nearestStation.id }
                );
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-slate-800/85 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-[11.5px] font-medium text-slate-200 truncate">
                <Eye className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">
                  {payload.hitFeature
                    ? `Inspect ${hitInfo?.title ?? 'Feature'}`
                    : `Inspect ${payload.nearestStation.shortName}`}
                </span>
              </span>
            </button>

            {targetStation.hasWebcam && (
              <button
                type="button"
                onClick={() => {
                  onEnterStationCam(targetStation.id);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-emerald-500/18 text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-[11.5px] font-medium text-emerald-200 truncate">
                  <Video className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">{targetStation.shortName} Ground Cam</span>
                </span>
                <span className="text-[10px] font-mono text-emerald-300">Live</span>
              </button>
            )}
          </div>

          {/* Section 3: Take Me To a Place Drawer Trigger */}
          <div className="p-1.5 border-b border-slate-800/85">
            <button
              type="button"
              onClick={() => setPlacesOpen((v) => !v)}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left transition-colors cursor-pointer ${
                placesOpen
                  ? 'bg-sky-500/22 text-sky-100 border border-sky-400/45'
                  : 'hover:bg-slate-800/85 text-slate-100 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2 text-[11.5px] font-semibold">
                <Navigation className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Take Me To a Place…</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-mono">
                <span>63+</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>

          {/* Section 4: Fast Map & Lab Controls */}
          <div className="p-2 space-y-1.5">
            <div className="grid grid-cols-5 gap-1">
              {QUICK_SURFACE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onUpdateConfig({ baseMode: m.id });
                    onClose();
                  }}
                  className={`py-1 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                    config.baseMode === m.id
                      ? m.id === 'infragreen'
                        ? 'bg-emerald-400 text-[#021a0e] font-semibold'
                        : 'bg-sky-400 text-slate-950 font-semibold'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => onToggleLayer('wireframe')}
                className={`py-1 px-1 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                  config.layers.wireframe
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-slate-900/75 border-slate-700/80 text-slate-300 hover:text-white'
                }`}
              >
                Wire
              </button>
              <button
                type="button"
                onClick={() => onToggleLayer('seaIce')}
                className={`inline-flex items-center justify-center gap-0.5 py-1 px-1 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                  config.layers.seaIce
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-slate-900/75 border-slate-700/80 text-slate-300 hover:text-white'
                }`}
              >
                <Waves className="w-2.5 h-2.5" />
                <span>Ice</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleLayer('winds')}
                className={`inline-flex items-center justify-center gap-0.5 py-1 px-1 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                  config.layers.winds
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-slate-900/75 border-slate-700/80 text-slate-300 hover:text-white'
                }`}
              >
                <Wind className="w-2.5 h-2.5" />
                <span>Winds</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenCompare();
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-0.5 py-1 px-1 rounded text-[10px] font-medium border bg-emerald-950/80 border-emerald-500/45 text-emerald-300 hover:bg-emerald-900/75 cursor-pointer transition-colors"
                title="Compare 3D Continent Elevations"
              >
                <Mountain className="w-2.5 h-2.5" />
                <span>Heights</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onCameraPreset('oblique');
                onClose();
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1 rounded bg-slate-900/85 hover:bg-slate-800 border border-slate-700/75 text-[10.5px] text-slate-300 hover:text-white cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Overview Camera</span>
            </button>
          </div>

          {!isNarrow && placesOpen && renderPlacesPanel(false)}
        </div>
      )}
    </div>
  );
}
