import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Layers,
  Maximize2,
  Minimize2,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sun,
  Truck,
  Video,
  Wind,
} from 'lucide-react';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import type {
  BaseMapMode,
  CameraPreset,
  DockTab,
  LayerVisibility,
  LightingPreset,
  LiveCameraMode,
  SceneConfig,
} from '../types';
import { TransectProfileChart } from './ScientificCharts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const BASE_MODES: Array<{ id: BaseMapMode; label: string }> = [
  { id: 'topography', label: 'Topography' },
  { id: 'bedrock', label: 'Bedrock' },
  { id: 'infragreen', label: 'InfraGreen' },
  { id: 'temperature', label: 'Temperature' },
  { id: 'velocity', label: 'Ice Flow' },
  { id: 'gravity', label: 'Gravity' },
];

const LIGHTING_PRESETS: Array<{ id: LightingPreset; label: string }> = [
  { id: 'live-sun', label: 'Live UTC' },
  { id: 'polar-day', label: 'Day' },
  { id: 'golden-rim', label: 'Rim' },
  { id: 'polar-night', label: 'Night' },
];

const CAMERA_VIEWS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'oblique', label: 'Oblique Relief' },
  { id: 'africa-link', label: 'Africa → Pole' },
  { id: 'top-down', label: 'Flat Polar Map' },
  { id: 'peninsula', label: 'Peninsula' },
  { id: 'east-dome', label: 'East Dome' },
];

const LIVE_CAMERAS: Array<{ id: LiveCameraMode; label: string }> = [
  { id: 'orbit-recon', label: 'Orbit Recon' },
  { id: 'jetstream', label: 'Jetstream Chase' },
  { id: 'ridge-run', label: 'Ridge Run' },
  { id: 'station-cam', label: 'Station Ground Cam' },
];

type StationFilter = 'all' | 'Year-round' | 'Seasonal' | 'Camp';

const STATION_FILTERS: Array<{ id: StationFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'Year-round', label: 'Year-round' },
  { id: 'Seasonal', label: 'Seasonal' },
  { id: 'Camp', label: 'Camps' },
];

interface ControlDockProps {
  config: SceneConfig;
  activeTab: DockTab;
  collapsed: boolean;
  isFullscreen?: boolean;
  readySurfaceModes?: Record<string, boolean>;
  surfaceShowcaseActive?: boolean;
  onTabChange: (tab: DockTab) => void;
  onToggleCollapse: () => void;
  onToggleFullscreen?: () => void;
  onUpdateConfig: (patch: Partial<SceneConfig>) => void;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onLiveCamera: (mode: LiveCameraMode) => void;
  onSelectStation: (stationId: string) => void;
  onStartVehicle: () => void;
  onOpenOrbitalLab: () => void;
  onResetLive: () => void;
}

export function ControlDock({
  config,
  activeTab,
  collapsed,
  isFullscreen = false,
  readySurfaceModes,
  surfaceShowcaseActive = false,
  onTabChange,
  onToggleCollapse,
  onToggleFullscreen,
  onUpdateConfig,
  onToggleLayer,
  onCameraPreset,
  onLiveCamera,
  onSelectStation,
  onStartVehicle,
  onOpenOrbitalLab,
  onResetLive,
}: ControlDockProps) {
  const [stationFilter, setStationFilter] = useState<StationFilter>('all');
  const [stationQuery, setStationQuery] = useState('');

  const filteredStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    return RESEARCH_STATIONS.filter((st) => {
      if (stationFilter !== 'all' && st.type !== stationFilter) return false;
      if (!q) return true;
      return (
        st.name.toLowerCase().includes(q) ||
        st.shortName.toLowerCase().includes(q) ||
        st.country.toLowerCase().includes(q)
      );
    });
  }, [stationFilter, stationQuery]);

  const toggleItems: Array<{ key: keyof LayerVisibility; label: string; dotColor: string }> = [
    { key: 'labels', label: 'Labels', dotColor: '#f8fafc' },
    { key: 'winds', label: 'Winds', dotColor: '#38bdf8' },
    { key: 'clouds', label: 'Cyclones', dotColor: '#cbd5e1' },
    { key: 'isobars', label: 'Isobars', dotColor: '#94a3b8' },
    { key: 'currents', label: 'Currents', dotColor: '#2dd4bf' },
    { key: 'seaIce', label: 'Sea ice', dotColor: '#bae6fd' },
    { key: 'aurora', label: 'Aurora', dotColor: '#34d399' },
    { key: 'contours', label: 'Contours', dotColor: '#e2e8f0' },
    { key: 'graticule', label: 'Graticule', dotColor: '#e6c894' },
    { key: 'traverses', label: 'Traverses', dotColor: '#fbbf24' },
    { key: 'tectonics', label: 'Tectonics', dotColor: '#f97316' },
    { key: 'icebergs', label: 'Icebergs', dotColor: '#67e8f9' },
    { key: 'transect', label: 'Slice plane', dotColor: '#7dd3fc' },
    { key: 'stations', label: 'Stations', dotColor: '#f59e0b' },
    { key: 'subglacialLakes', label: 'Lakes', dotColor: '#0ea5e9' },
    { key: 'wildlife', label: 'Wildlife', dotColor: '#10b981' },
    { key: 'iceCores', label: 'Ice cores', dotColor: '#c084fc' },
    { key: 'africaContext', label: 'South Africa', dotColor: '#d4a359' },
    { key: 'sunTerminator', label: 'Sun terminator', dotColor: '#fbbf24' },
  ];

  const tabs: Array<{ id: DockTab; label: string; icon: typeof Layers }> = [
    { id: 'layers', label: 'Layers', icon: Layers },
    { id: 'weather', label: 'Weather', icon: Wind },
    { id: 'strata', label: 'Strata & Slice', icon: Mountain },
    { id: 'cameras', label: 'Live Cameras', icon: Video },
  ];

  return (
    <div
      className={`fixed bottom-1.5 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 ease-out w-[min(960px,98vw)] sm:w-[min(960px,95vw)] pointer-events-none ${
        collapsed ? 'translate-y-[calc(100%-24px)]' : 'translate-y-0'
      }`}
    >
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={collapsed ? 'Show controls' : 'Hide controls'}
        className="pointer-events-auto flex items-center gap-1.5 px-3 py-0.5 rounded-t-md bg-[#09101e]/94 border border-b-0 border-slate-700/70 text-[10.5px] font-medium text-slate-300 hover:text-slate-50 transition-colors cursor-pointer whitespace-nowrap"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" />
            Controls
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" />
            Hide controls
          </>
        )}
      </button>

      <div className="pointer-events-auto w-full bg-[#09101e]/95 border border-slate-700/70 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 border-b border-slate-800/90">
          <div className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                      : 'text-slate-400 hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateConfig({ isPlaying: !config.isPlaying })}
              title={config.isPlaying ? 'Pause simulation (Space)' : 'Resume simulation (Space)'}
              className={`flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-md text-[10.5px] sm:text-[11px] font-bold shadow-md border transition-all whitespace-nowrap cursor-pointer active:scale-95 ${
                config.isPlaying
                  ? 'bg-rose-500 hover:bg-rose-400 text-white border-rose-300 shadow-rose-500/30'
                  : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-emerald-200 shadow-emerald-500/30'
              }`}
            >
              {config.isPlaying ? (
                <>
                  <Pause className="w-3 h-3 fill-current" />
                  <span className="hidden sm:inline">Stop Live</span>
                  <span className="sm:hidden">Stop</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  <span className="hidden sm:inline">Play Live</span>
                  <span className="sm:hidden">Play</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleFullscreen ?? (() => onCameraPreset('oblique'))}
              title={isFullscreen ? 'Exit widescreen / fullscreen' : 'Enter widescreen / fullscreen'}
              aria-label={isFullscreen ? 'Exit widescreen fullscreen' : 'Toggle widescreen fullscreen'}
              className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[10.5px] sm:text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                isFullscreen
                  ? 'bg-sky-400 text-slate-950 border-sky-200'
                  : 'text-slate-100 hover:text-white bg-slate-800/90 hover:bg-slate-700 border-slate-600/80'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Exit Wide</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="hidden sm:inline">Widescreen</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="px-2.5 sm:px-3.5 py-2 max-h-[38vh] overflow-y-auto">
          {activeTab === 'layers' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-slate-400 mr-0.5 whitespace-nowrap">Surface</span>
                  {BASE_MODES.map((m) => {
                    const isActive = config.baseMode === m.id;
                    const isReady = readySurfaceModes ? readySurfaceModes[m.id] !== false : true;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateConfig({ baseMode: m.id })}
                        title={
                          isReady
                            ? `Switch to ${m.label} surface`
                            : `${m.label} preparing in background…`
                        }
                        className={`relative px-2.5 py-1 rounded text-[11px] font-medium transition-all duration-200 whitespace-nowrap cursor-pointer ${
                          isActive
                            ? m.id === 'infragreen'
                              ? 'bg-emerald-400 text-[#021a0e] font-bold ring-2 ring-emerald-200/90 shadow-md shadow-emerald-500/40 scale-[1.03]'
                              : m.id === 'bedrock'
                                ? 'bg-amber-400 text-slate-950 font-bold ring-2 ring-amber-200/90 shadow-md shadow-amber-500/40 scale-[1.03]'
                                : 'bg-sky-400 text-slate-950 font-bold ring-2 ring-sky-200/90 shadow-md shadow-sky-500/35 scale-[1.03]'
                            : m.id === 'infragreen'
                              ? `bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-900/70 hover:text-emerald-100 ${!isReady ? 'opacity-60' : ''}`
                              : `bg-slate-800/70 text-slate-300 hover:bg-slate-700/80 hover:text-white ${!isReady ? 'opacity-60' : ''}`
                        }`}
                      >
                        {m.label}
                        {!isReady && !isActive && (
                          <span className="ml-1 text-[9px] text-slate-400">·</span>
                        )}
                      </button>
                    );
                  })}
                  {surfaceShowcaseActive && (
                    <span className="text-[10px] font-mono text-sky-300/90 px-1.5 py-0.5 rounded bg-sky-950/75 border border-sky-400/30 whitespace-nowrap">
                      Previewing surfaces
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={config.layers.wireframe}
                      onChange={() => onToggleLayer('wireframe')}
                      className="accent-sky-400 w-3.5 h-3.5 rounded cursor-pointer"
                    />
                    Wireframe
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={config.layers.stationLabels}
                      onChange={() => onToggleLayer('stationLabels')}
                      className="accent-amber-400 w-3.5 h-3.5 rounded cursor-pointer"
                    />
                    Station labels
                  </label>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {toggleItems.map((item) => {
                  const on = config.layers[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onToggleLayer(item.key)}
                      className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] border transition-colors whitespace-nowrap cursor-pointer ${
                        on
                          ? 'bg-slate-800/95 border-slate-500/70 text-slate-100'
                          : 'bg-transparent border-slate-800 text-slate-500 hover:text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: on ? item.dotColor : '#475569' }}
                      />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'weather' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-center">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Season</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono tabular-nums text-sky-300">
                      {MONTHS[config.month]}
                    </span>
                    {!config.isLiveMode && (
                      <button
                        type="button"
                        onClick={onResetLive}
                        className="text-[10px] text-amber-300 hover:text-amber-200 underline cursor-pointer"
                      >
                        Today
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={11}
                  step={1}
                  value={config.month}
                  onChange={(e) =>
                    onUpdateConfig({ month: Number(e.target.value), isLiveMode: false })
                  }
                  className="polar-slider w-full"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Wind flow speed</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {config.windSpeedScale.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.2}
                  step={0.1}
                  value={config.windSpeedScale}
                  onChange={(e) => onUpdateConfig({ windSpeedScale: Number(e.target.value) })}
                  className="polar-slider w-full"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Cyclone clouds</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {Math.round(config.cloudOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.cloudOpacity}
                  onChange={(e) => onUpdateConfig({ cloudOpacity: Number(e.target.value) })}
                  className="polar-slider w-full"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">Solar lighting</span>
                <div className="flex items-center gap-1">
                  {LIGHTING_PRESETS.map((lp) => (
                    <button
                      key={lp.id}
                      type="button"
                      onClick={() => onUpdateConfig({ lighting: lp.id })}
                      className={`flex-1 px-1.5 py-1 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        config.lighting === lp.id
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-slate-800/70 text-slate-300 hover:text-white'
                      }`}
                    >
                      {lp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-slate-800/80">
                <div className="flex items-center gap-3 flex-1 min-w-[240px]">
                  <button
                    type="button"
                    onClick={() => onToggleLayer('sunTerminator')}
                    className={`px-2 py-1 rounded text-[10.5px] font-medium border cursor-pointer whitespace-nowrap ${
                      config.layers.sunTerminator
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                  >
                    Day/Night Terminator
                  </button>
                  <div className="flex items-center gap-2 flex-1 max-w-[220px]">
                    <span className="text-[10.5px] text-slate-400 whitespace-nowrap">UTC</span>
                    <input
                      type="range"
                      min={0}
                      max={23.5}
                      step={0.5}
                      value={config.utcHour}
                      onChange={(e) =>
                        onUpdateConfig({
                          utcHour: Number(e.target.value),
                          layers: { ...config.layers, sunTerminator: true },
                        })
                      }
                      className="polar-slider flex-1"
                    />
                    <span className="text-[10.5px] font-mono tabular-nums text-amber-300 w-10 text-right">
                      {String(Math.floor(config.utcHour)).padStart(2, '0')}:
                      {config.utcHour % 1 >= 0.5 ? '30' : '00'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenOrbitalLab}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium bg-amber-500/18 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 cursor-pointer whitespace-nowrap"
                >
                  <Sun className="w-3.5 h-3.5" />
                  Open Sun, Earth & Moon Lab
                </button>
              </div>
            </div>
          )}

          {activeTab === 'strata' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.35fr] gap-4 items-center">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Exploded strata</span>
                    <span className="font-mono tabular-nums text-sky-300">
                      {Math.round(config.explodeAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={config.explodeAmount}
                    onChange={(e) => onUpdateConfig({ explodeAmount: Number(e.target.value) })}
                    className="polar-slider w-full"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Relief scale</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {config.verticalExaggeration.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.6}
                    step={0.1}
                    value={config.verticalExaggeration}
                    onChange={(e) =>
                      onUpdateConfig({ verticalExaggeration: Number(e.target.value) })
                    }
                    className="polar-slider w-full"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Ice opacity</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {Math.round(config.iceOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={config.iceOpacity}
                    onChange={(e) => onUpdateConfig({ iceOpacity: Number(e.target.value) })}
                    className="polar-slider w-full"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={() => onToggleLayer('transect')}
                      className={`font-medium cursor-pointer ${
                        config.layers.transect ? 'text-sky-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Slice azimuth {config.layers.transect ? '(on)' : '(off)'}
                    </button>
                    <span className="font-mono tabular-nums text-slate-200">
                      {config.transectAngleDeg}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={175}
                    step={5}
                    value={config.transectAngleDeg}
                    onChange={(e) => {
                      const deg = Number(e.target.value);
                      onUpdateConfig({
                        transectAngleDeg: deg,
                        layers: { ...config.layers, transect: true },
                      });
                    }}
                    className="polar-slider w-full"
                  />
                </div>
              </div>

              <TransectProfileChart angleDeg={config.transectAngleDeg} />
            </div>
          )}

          {activeTab === 'cameras' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-slate-400 mr-1 whitespace-nowrap">Live cams</span>
                {LIVE_CAMERAS.map((lc) => (
                  <button
                    key={lc.id}
                    type="button"
                    onClick={() => onLiveCamera(config.liveCamera === lc.id ? 'manual' : lc.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      config.liveCamera === lc.id
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-amber-500/12 hover:bg-amber-500/20 border-amber-400/30 text-amber-200'
                    }`}
                  >
                    {lc.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onStartVehicle}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    config.liveCamera === 'vehicle-chase'
                      ? 'bg-red-500 text-white border-red-400'
                      : 'bg-red-500/18 hover:bg-red-500/30 border-red-400/45 text-red-200'
                  }`}
                >
                  <Truck className="w-3 h-3" />
                  Drive (WASD)
                </button>
                <span className="text-slate-700 mx-1 hidden sm:inline">|</span>
                {CAMERA_VIEWS.map((cv) => (
                  <button
                    key={cv.id}
                    type="button"
                    onClick={() => onCameraPreset(cv.id)}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-sky-500/12 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {cv.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onCameraPreset('oblique')}
                  title="Reset camera view (R)"
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-slate-800 hover:bg-slate-700 border border-slate-600/70 text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-800/80">
                <div className="flex items-center gap-1">
                  {STATION_FILTERS.map((f) => {
                    const count =
                      f.id === 'all'
                        ? RESEARCH_STATIONS.length
                        : RESEARCH_STATIONS.filter((s) => s.type === f.id).length;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStationFilter(f.id)}
                        className={`px-2 py-0.5 rounded text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          stationFilter === f.id
                            ? 'bg-slate-200 text-slate-950'
                            : 'bg-slate-800/70 text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {f.label} ({count})
                      </button>
                    );
                  })}
                </div>
                <div className="relative flex-1 min-w-[160px] max-w-[240px]">
                  <Search className="w-3 h-3 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={stationQuery}
                    onChange={(e) => setStationQuery(e.target.value)}
                    placeholder="Find station or camp..."
                    className="w-full pl-6 pr-2 py-0.5 rounded bg-slate-900/90 border border-slate-700/70 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap max-h-[62px] overflow-y-auto pr-1">
                {filteredStations.length === 0 ? (
                  <span className="text-[11px] text-slate-500 italic">No matching stations or camps</span>
                ) : (
                  filteredStations.map((st) => {
                    const style =
                      st.type === 'Camp'
                        ? 'bg-orange-500/12 hover:bg-orange-500/24 border border-orange-400/35 text-orange-200'
                        : st.type === 'Seasonal'
                          ? 'bg-sky-500/10 hover:bg-sky-500/22 border border-sky-400/25 text-sky-200'
                          : 'bg-slate-800/80 hover:bg-slate-700 border border-transparent text-slate-200';
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onSelectStation(st.id)}
                        title={`${st.name} (${st.country} · ${st.type})`}
                        className={`px-2 py-0.5 rounded text-[10.5px] transition-colors whitespace-nowrap cursor-pointer ${style}`}
                      >
                        {st.shortName}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
