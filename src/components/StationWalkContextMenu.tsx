import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Crosshair,
  Eye,
  Footprints,
  Glasses,
  Globe2,
  Grid,
  LogOut,
  MapPin,
  Mountain,
  Plane,
  Radio,
  RotateCcw,
  Route,
  Triangle,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ALPINE_TRACKS } from '../data/alpineTracks';
import { cardinalFromDeg, formatDistanceKm, formatElevDiffM } from '../data/nearbyStations';
import { MAX_RELIEF_EXAGGERATION, type WalkContextMenuPayload } from '../scene/stationWalkScene';
import type { AlpineStartMode, WalkEyePreset, WalkNearbyStation } from '../types';
import { CountryFlag } from './CountryFlag';

interface StationWalkContextMenuProps {
  payload: WalkContextMenuPayload | null;
  stationId: string;
  stationName: string;
  stationShortName: string;
  stationLat: number;
  stationLon: number;
  hasStationTrack: boolean;
  eyePreset: WalkEyePreset;
  triangleMeshActive: boolean;
  nearbyBeaconsActive: boolean;
  valleyRoutesActive: boolean;
  skiFlyPathsActive: boolean;
  reliefExaggeration: number;
  infragreenActive: boolean;
  showMetricGrid: boolean;
  nearbyStations: WalkNearbyStation[];
  onClose: () => void;
  onWalkHere: (xM: number, zM: number) => void;
  onResetStart: () => void;
  onSetEyePreset: (preset: WalkEyePreset) => void;
  onZoomStep: (dir: 1 | -1) => void;
  onWholeSite: () => void;
  onAntarcticaOverview: () => void;
  onTurnBearing: (deg: number) => void;
  onCenterStation: () => void;
  onToggleTriangleMesh: () => void;
  onToggleNearbyBeacons: () => void;
  onToggleValleyRoutes: () => void;
  onToggleSkiFlyPaths: () => void;
  onSetReliefExaggeration: (mult: number) => void;
  onToggleInfragreen: () => void;
  onToggleGrid: () => void;
  onOpenCompare: () => void;
  onSelectStation: (stationId: string) => void;
  onDriveSnowcat: (lat: number, lon: number) => void;
  onFlyTwinOtter: (lat: number, lon: number) => void;
  onLaunchTrack: (stationId: string, mode: AlpineStartMode) => void;
  onExitAtlas: () => void;
}

const VIEW_MODES: Array<{ id: WalkEyePreset; label: string }> = [
  { id: 'walk-2m', label: '1st' },
  { id: 'chase-behind', label: 'Behind' },
  { id: 'catwalk-6m', label: '6m' },
  { id: 'aerial-45m', label: '45m' },
  { id: 'overhead', label: 'Above' },
];

export function StationWalkContextMenu({
  payload,
  stationId,
  stationName,
  stationShortName,
  stationLat,
  stationLon,
  hasStationTrack,
  eyePreset,
  triangleMeshActive,
  nearbyBeaconsActive,
  valleyRoutesActive,
  skiFlyPathsActive,
  reliefExaggeration,
  infragreenActive,
  showMetricGrid,
  nearbyStations,
  onClose,
  onWalkHere,
  onResetStart,
  onSetEyePreset,
  onZoomStep,
  onWholeSite,
  onAntarcticaOverview,
  onTurnBearing,
  onCenterStation,
  onToggleTriangleMesh,
  onToggleNearbyBeacons,
  onToggleValleyRoutes,
  onToggleSkiFlyPaths,
  onSetReliefExaggeration,
  onToggleInfragreen,
  onToggleGrid,
  onOpenCompare,
  onSelectStation,
  onDriveSnowcat,
  onFlyTwinOtter,
  onLaunchTrack,
  onExitAtlas,
}: StationWalkContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!payload) return;
    setCopied(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    const onDown = (ev: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [payload, onClose]);

  if (!payload) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const width = Math.min(286, vw - 16);
  const maxH = Math.min(540, vh - 20);
  const left = Math.max(8, Math.min(payload.clientX, vw - width - 8));
  const top = Math.max(8, Math.min(payload.clientY, vh - Math.min(470, maxH) - 8));

  const targetNearby = payload.hitLandmark?.nearbyStationId
    ? nearbyStations.find((s) => s.id === payload.hitLandmark?.nearbyStationId) ?? null
    : null;
  const hitTrack = payload.hitLandmark?.alpineTrackId
    ? ALPINE_TRACKS.find((t) => t.id === payload.hitLandmark?.alpineTrackId) ?? null
    : null;
  const launchStationId = hitTrack?.stationId ?? targetNearby?.id ?? stationId;

  const handleCopy = () => {
    void navigator.clipboard
      ?.writeText(`${stationLat.toFixed(4)}, ${stationLon.toFixed(4)}`)
      .catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div
      ref={menuRef}
      style={{ left, top, width, maxHeight: maxH }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 bg-[#08111f]/96 border border-slate-700/90 rounded-lg shadow-2xl text-slate-100 overflow-y-auto select-none"
    >
      {/* Header */}
      <div className="px-2.5 py-2 border-b border-slate-800 bg-slate-900/75 sticky top-0 z-10">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11.5px] font-semibold text-amber-300 truncate">
              {payload.hitLandmark ? payload.hitLandmark.name : stationName}
            </div>
            <div className="text-[9.5px] font-mono tabular-nums text-slate-400 truncate mt-0.5">
              {payload.groundElevM.toFixed(0)} m ASL ·{' '}
              {`${payload.groundXM >= 0 ? '+' : ''}${Math.round(payload.groundXM)}E, ${payload.groundZM <= 0 ? '+' : ''}${Math.round(-payload.groundZM)}N`}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              title="Copy station coordinates"
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close context menu"
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Section 1: Quick Move & Vehicle / Ski Launch */}
      <div className="p-1.5 border-b border-slate-800/85 space-y-0.5">
        <div className="px-2 py-0.5 text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
          Move &amp; Travel
        </div>

        {targetNearby && (
          <button
            type="button"
            onClick={() => {
              onSelectStation(targetNearby.id);
              onClose();
            }}
            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-amber-500/18 hover:bg-amber-400/30 text-amber-200 text-[11px] font-semibold cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Footprints className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Switch to {targetNearby.shortName}</span>
            </span>
            <span className="text-[9.5px] font-mono shrink-0">
              {formatDistanceKm(targetNearby.distanceKm)} · {formatElevDiffM(targetNearby.elevDiffM)}
            </span>
          </button>
        )}

        {payload.onGround && (
          <button
            type="button"
            onClick={() => {
              onWalkHere(payload.groundXM, payload.groundZM);
              onClose();
            }}
            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-sky-500/20 text-[11px] font-medium text-slate-100 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Walk Here</span>
            </span>
            <span className="text-[9.5px] font-mono text-slate-400">Point</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-1 px-0.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              const tLat = targetNearby ? targetNearby.lat : stationLat;
              const tLon = targetNearby ? targetNearby.lon : stationLon;
              onDriveSnowcat(tLat, tLon);
              onClose();
            }}
            className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded bg-red-600/85 hover:bg-red-500 text-white text-[10.5px] font-semibold cursor-pointer"
          >
            <Truck className="w-3 h-3 shrink-0" />
            <span>Snowcat</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const tLat = targetNearby ? targetNearby.lat : stationLat;
              const tLon = targetNearby ? targetNearby.lon : stationLon;
              onFlyTwinOtter(tLat, tLon);
              onClose();
            }}
            className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded bg-sky-600/85 hover:bg-sky-500 text-white text-[10.5px] font-semibold cursor-pointer"
          >
            <Plane className="w-3 h-3 shrink-0" />
            <span>Twin Otter</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 px-0.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onLaunchTrack(launchStationId, 'ski');
              onClose();
            }}
            className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white text-[10.5px] font-semibold cursor-pointer"
          >
            <Mountain className="w-3 h-3 shrink-0" />
            <span>{hitTrack || hasStationTrack || targetNearby?.alpineTrackId ? 'Ski Track' : 'Nearest Ski'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onLaunchTrack(launchStationId, 'wingsuit');
              onClose();
            }}
            className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded bg-cyan-600/85 hover:bg-cyan-500 text-white text-[10.5px] font-semibold cursor-pointer"
          >
            <Compass className="w-3 h-3 shrink-0" />
            <span>Wingsuit</span>
          </button>
        </div>
      </div>

      {/* Section 2: Camera Views & Zoom */}
      <div className="p-1.5 border-b border-slate-800/85 space-y-1.5">
        <div className="px-2 pt-0.5 text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
          Camera View &amp; Zoom
        </div>
        <div className="grid grid-cols-5 gap-1 px-0.5">
          {VIEW_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onSetEyePreset(m.id);
                onClose();
              }}
              className={`py-1 rounded text-[10px] font-mono cursor-pointer transition-colors ${
                eyePreset === m.id
                  ? 'bg-emerald-400 text-slate-950 font-bold'
                  : 'bg-slate-800/85 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-1 px-0.5">
          <button
            type="button"
            onClick={() => onZoomStep(-1)}
            className="flex items-center justify-center gap-1 py-1 rounded bg-slate-800/85 hover:bg-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
          >
            <ZoomIn className="w-3 h-3 text-cyan-300" />
            <span>In</span>
          </button>
          <button
            type="button"
            onClick={() => onZoomStep(1)}
            className="flex items-center justify-center gap-1 py-1 rounded bg-slate-800/85 hover:bg-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
          >
            <ZoomOut className="w-3 h-3 text-cyan-300" />
            <span>Out</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onWholeSite();
              onClose();
            }}
            className="flex items-center justify-center gap-1 py-1 rounded bg-slate-800/85 hover:bg-slate-700 border border-slate-700 text-[10px] font-mono text-cyan-200 cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            <span>Site</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onAntarcticaOverview();
              onClose();
            }}
            className="flex items-center justify-center gap-1 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 text-[10px] font-mono text-cyan-200 cursor-pointer"
          >
            <Globe2 className="w-3 h-3" />
            <span>Full</span>
          </button>
        </div>
      </div>

      {/* Section 3: Compass Orientation */}
      <div className="p-1.5 border-b border-slate-800/85 space-y-1">
        <div className="px-2 pt-0.5 text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
          Turn To Face
        </div>
        <div className="grid grid-cols-6 gap-1 px-0.5">
          {[
            { label: 'N', deg: 0 },
            { label: 'E', deg: 90 },
            { label: 'S', deg: 180 },
            { label: 'W', deg: 270 },
          ].map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => {
                onTurnBearing(c.deg);
                onClose();
              }}
              className="py-1 rounded bg-slate-800/85 hover:bg-slate-700 text-[10px] font-mono font-semibold text-amber-200 cursor-pointer"
            >
              {c.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onCenterStation();
              onClose();
            }}
            className="col-span-2 inline-flex items-center justify-center gap-1 py-1 rounded bg-slate-800/85 hover:bg-slate-700 text-[10px] font-mono text-sky-200 cursor-pointer"
          >
            <Crosshair className="w-3 h-3" />
            <span>{stationShortName}</span>
          </button>
        </div>
      </div>

      {/* Section 4: Nearby Stations Quick Switch */}
      <div className="p-1.5 border-b border-slate-800/85 space-y-0.5">
        <div className="px-2 pt-0.5 text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
          Nearby Stations (Switch)
        </div>
        {nearbyStations.slice(0, 5).map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => {
              onSelectStation(st.id);
              onClose();
            }}
            className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-slate-800/90 text-left cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <CountryFlag country={st.country} size="xs" />
              <span className="text-[11px] font-medium text-slate-100 truncate">
                {st.shortName}
              </span>
              {st.alpineTrackId && (
                <Mountain className="w-2.5 h-2.5 text-sky-400 shrink-0" />
              )}
            </span>
            <span
              className={`text-[9.5px] font-mono tabular-nums shrink-0 ${
                st.elevDiffM < -15
                  ? 'text-emerald-300'
                  : st.elevDiffM > 15
                    ? 'text-amber-300'
                    : 'text-slate-400'
              }`}
            >
              {formatDistanceKm(st.distanceKm)} · {cardinalFromDeg(st.bearingDeg)} ·{' '}
              {formatElevDiffM(st.elevDiffM)}
            </span>
          </button>
        ))}
      </div>

      {/* Section 5: Relief Exaggeration & Overlays */}
      <div className="p-1.5 border-b border-slate-800/85 space-y-1.5">
        <div className="px-2 pt-0.5 flex items-center justify-between text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
          <span>Relief (Peaks–Seabed)</span>
          <span className="text-cyan-300 font-semibold tabular-nums">{reliefExaggeration.toFixed(1)}×</span>
        </div>
        <div className="px-1.5">
          <input
            type="range"
            min={1}
            max={MAX_RELIEF_EXAGGERATION}
            step={0.2}
            value={reliefExaggeration}
            onChange={(e) => onSetReliefExaggeration(Number(e.target.value))}
            aria-label="Terrain relief exaggeration"
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>
        <div className="grid grid-cols-4 gap-1 px-0.5">
          {[1, 3, 7, 10].map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => onSetReliefExaggeration(ex)}
              className={`py-1 rounded text-[10px] font-mono cursor-pointer transition-colors ${
                Math.abs(reliefExaggeration - ex) < 0.25
                  ? 'bg-cyan-400 text-slate-950 font-bold'
                  : 'bg-slate-800/85 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {ex}×
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1 px-0.5">
          <button
            type="button"
            onClick={onToggleValleyRoutes}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
              valleyRoutesActive
                ? 'bg-emerald-500/22 text-emerald-200 border-emerald-400/55'
                : 'bg-slate-900 text-slate-400 border-slate-700'
            }`}
          >
            <Route className="w-3 h-3" />
            <span>Valley Ways</span>
          </button>
          <button
            type="button"
            onClick={onToggleSkiFlyPaths}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
              skiFlyPathsActive
                ? 'bg-cyan-500/22 text-cyan-200 border-cyan-400/55'
                : 'bg-slate-900 text-slate-400 border-slate-700'
            }`}
          >
            <Mountain className="w-3 h-3" />
            <span>Ski-Fly Paths</span>
          </button>
          <button
            type="button"
            onClick={onToggleTriangleMesh}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
              triangleMeshActive
                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/55'
                : 'bg-slate-900 text-slate-400 border-slate-700'
            }`}
          >
            <Triangle className="w-3 h-3" />
            <span>Tri Mesh</span>
          </button>
          <button
            type="button"
            onClick={onToggleNearbyBeacons}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
              nearbyBeaconsActive
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                : 'bg-slate-900 text-slate-400 border-slate-700'
            }`}
          >
            <Radio className="w-3 h-3" />
            <span>Beacons</span>
          </button>
          <button
            type="button"
            onClick={onToggleInfragreen}
            className={`col-span-2 inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
              infragreenActive
                ? 'bg-emerald-400 text-slate-950 border-emerald-300 font-bold'
                : 'bg-slate-900 text-emerald-300 border-emerald-600/45'
            }`}
          >
            <Glasses className="w-3 h-3" />
            <span>Infragreen</span>
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1 px-0.5">
          <button
            type="button"
            onClick={onToggleGrid}
            className={`inline-flex items-center justify-center gap-1 py-1 rounded text-[10px] font-mono border cursor-pointer ${
              showMetricGrid
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                : 'bg-slate-900 text-slate-400 border-slate-700'
            }`}
          >
            <Grid className="w-3 h-3" />
            <span>Rings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenCompare();
              onClose();
            }}
            className="inline-flex items-center justify-center gap-1 py-1 rounded bg-emerald-950/90 hover:bg-emerald-900 border border-emerald-500/45 text-[10px] font-mono text-emerald-200 cursor-pointer"
          >
            <Mountain className="w-3 h-3" />
            <span>3D Map</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onResetStart();
              onClose();
            }}
            className="inline-flex items-center justify-center gap-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Footer Exit */}
      <div className="p-1.5">
        <button
          type="button"
          onClick={() => {
            onExitAtlas();
            onClose();
          }}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-red-600/90 hover:bg-red-500 text-white text-[10.5px] font-bold cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Exit to Polar Atlas</span>
        </button>
      </div>
    </div>
  );
}
