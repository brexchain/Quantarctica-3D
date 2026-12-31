import type { AppViewMode, BaseMapMode, WalkEyePreset, WalkStationId } from '../types';

export type TourPlacement = 'top-right' | 'bottom-right' | 'bottom-left' | 'bottom-center';

export type TourQuickAction =
  | { kind: 'base-mode'; label: string; mode: BaseMapMode }
  | { kind: 'walk-preset'; label: string; preset: WalkEyePreset }
  | { kind: 'walk-zoom'; label: string; action: 'in' | 'out' | 'site' | 'antarctica' }
  | { kind: 'walk-station'; label: string; stationId: WalkStationId }
  | { kind: 'walk-livecam'; label: string; open: boolean }
  | { kind: 'walk-infragreen'; label: string; active: boolean }
  | { kind: 'lab-view'; label: string; view: AppViewMode }
  | {
      kind: 'fly-coords';
      label: string;
      lat: number;
      lon: number;
      dist?: number;
      baseMode?: BaseMapMode;
      selectStationId?: string;
      selectWildlifeId?: string;
    };

export interface TourStep {
  id: string;
  section: string;
  title: string;
  summary: string;
  tip: string;
  durationSec: number;
  placement: TourPlacement;
  quickActions?: TourQuickAction[];
}

export interface WalkTourCommand {
  nonce: number;
  eyePreset?: WalkEyePreset;
  zoomAction?: 'in' | 'out' | 'site' | 'antarctica';
  infragreenActive?: boolean;
  reliefExaggeration?: number;
  liveCamOpen?: boolean;
  dockOpen?: boolean;
  telemetryOpen?: boolean;
  stationMenuOpen?: boolean;
  nearbyBeaconsActive?: boolean;
  triangleMeshActive?: boolean;
  valleyRoutesActive?: boolean;
  skiFlyPathsActive?: boolean;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'atlas-bedrock',
    section: 'Polar Atlas',
    title: 'Bedrock Relief & Transparent Sea Level',
    summary:
      'Start on the bedrock cutaway: Antarctica’s hidden rock topography and submarine trenches sit beneath a translucent cyan sea-level mesh.',
    tip: 'Drag to orbit, scroll to zoom, hover anywhere to probe depth, or right-click for quick actions.',
    durationSec: 7,
    placement: 'bottom-right',
  },
  {
    id: 'atlas-south-shetlands',
    section: 'Peninsula & Islands',
    title: 'Deception Island & South Shetlands Cluster',
    summary:
      'Those packed flags span King George Island (8 bases only 0.5–30 km apart), Livingston Island (~60 km SW: Ohridski & Juan Carlos I), and Deception Island’s flooded volcanic caldera (~105 km SW: Gabriel de Castilla). Click Enter Deception I. for a dedicated 3D volcanic caldera exploration game.',
    tip: 'Use Enter Deception I. to fly a drone or walk Neptune’s Bellows, Whalers Bay, and steaming Pendulum Cove.',
    durationSec: 9,
    placement: 'bottom-right',
    quickActions: [
      { kind: 'lab-view', label: 'Enter Deception I.', view: 'deception-island' },
      { kind: 'fly-coords', label: 'Deception I.', lat: -62.977, lon: -60.675, dist: 1.5, baseMode: 'topography', selectStationId: 'gabriel-de-castilla' },
      { kind: 'fly-coords', label: 'King George (8)', lat: -62.21, lon: -58.85, dist: 1.4, baseMode: 'topography', selectStationId: 'carlini' },
      { kind: 'fly-coords', label: 'Gerlache Whale', lat: -64.18, lon: -62.88, dist: 1.65, baseMode: 'topography', selectWildlifeId: 'gerlache-whales' },
    ],
  },
  {
    id: 'atlas-reliefs',
    section: 'Relief Modes',
    title: 'Switch Scientific Relief Layers',
    summary:
      'Flip instantly between Surface Topography, Bedrock, Temperature, Ice Flow Velocity, Gravity, and InfraGreen phosphor relief.',
    tip: 'Tap any relief button below to compare the exact same continent under different datasets.',
    durationSec: 8,
    placement: 'bottom-right',
    quickActions: [
      { kind: 'base-mode', label: 'Topography', mode: 'topography' },
      { kind: 'base-mode', label: 'Bedrock', mode: 'bedrock' },
      { kind: 'base-mode', label: 'Temp', mode: 'temperature' },
      { kind: 'base-mode', label: 'Ice Flow', mode: 'velocity' },
      { kind: 'base-mode', label: 'Gravity', mode: 'gravity' },
    ],
  },
  {
    id: 'atlas-strata',
    section: 'Polar Atlas',
    title: 'Exploded Strata & Cross-Section Slice',
    summary:
      'Separate the ice sheet, ocean surface, winds, and bedrock vertically to inspect Antarctica’s structure alongside a live azimuth profile chart.',
    tip: 'Use the Strata dock sliders below to adjust Exploded Strata, Relief Scale, and Slice Azimuth.',
    durationSec: 8,
    placement: 'top-right',
  },
  {
    id: 'atlas-infragreen',
    section: 'InfraGreen',
    title: 'InfraGreen Phosphor Relief & Horizon',
    summary:
      'High-contrast phosphor green terrain reveals subtle glacial basins, ice shelves, and the surrounding continents rising along the horizon.',
    tip: 'Look north from Antarctica toward Southern Africa, South America, Australia, and New Zealand.',
    durationSec: 7,
    placement: 'bottom-right',
  },
  {
    id: 'atlas-livecams',
    section: 'Live Cams',
    title: '16 Real Antarctic Station Live Cams',
    summary:
      'Browse real research bases synced with live weather data, operator info, and direct links to official webcam portals.',
    tip: 'Filter by USAP, UK/EU, or AU/NZ, or click a station to jump directly to its coordinates.',
    durationSec: 7,
    placement: 'bottom-right',
  },
  {
    id: 'atlas-story',
    section: 'Polar History',
    title: '1911 Race to the South Pole',
    summary:
      'Compare Amundsen’s and Scott’s expedition routes, bases, gear, and outcomes right beside the 3D traverse lines to 90°S.',
    tip: 'Follow the glowing traverse paths leading inland from the Ross Ice Shelf to the South Pole.',
    durationSec: 7,
    placement: 'top-right',
  },
  {
    id: 'game-snowcat',
    section: 'Games',
    title: 'Drive the PistenBully Snowcat',
    summary:
      'Drop onto Union Glacier and drive across Antarctica with live steering, boost, terrain elevation, and dancing penguin encounters.',
    tip: 'Use WASD / Arrows or the on-screen wheel. Stay clear of wildlife or trigger a Treaty citation!',
    durationSec: 8,
    placement: 'top-right',
  },
  {
    id: 'game-twin-otter',
    section: 'Games',
    title: 'Fly the Twin Otter (FPV Cockpit)',
    summary:
      'Switch straight into the ski-equipped Twin Otter in cockpit view with live heading, speed, altitude, and station approach prompts.',
    tip: 'Climb over mountain ridges and click “Enter Station” when you fly near any base.',
    durationSec: 8,
    placement: 'top-right',
  },
  {
    id: 'alpine-hub',
    section: 'Alpine Tracks',
    title: 'Track Overview Map on Antarctica',
    summary:
      'See where every high-detail alpine ski and wingsuit track sits across Antarctica — from summit start to base drop zone.',
    tip: 'Select any chapter to preview its story dispatch, elevation drop, and launch mode.',
    durationSec: 8,
    placement: 'bottom-right',
  },
  {
    id: 'game-ski',
    section: 'Games',
    title: 'Alpine Ski Descent (~1 Min Runs)',
    summary:
      'Carve steep 1:1 glacial lines through slalom gates, watch out for hidden crevasse traps, dodge penguins, and spot polar Easter eggs.',
    tip: 'Steer with A/D or Left/Right, press Space / Jump to launch into your wingsuit.',
    durationSec: 8,
    placement: 'top-right',
  },
  {
    id: 'game-wingsuit',
    section: 'Games',
    title: 'Wingsuit Close-Proximity Flight',
    summary:
      'Hug jagged ridges and cliff walls in close-up wingsuit mode to stack proximity multipliers and thread glowing aerial rings.',
    tip: 'Dive closer to rock walls for bonus proximity points — pull up cleanly before impact!',
    durationSec: 8,
    placement: 'top-right',
  },
  {
    id: 'walk-enter',
    section: 'Station Walk',
    title: '1:1 Station Grounds & Live Cam Preview',
    summary:
      'Step inside Marambio at 7.0× relief exaggeration with crisp triangle-mesh hills, uncluttered nearby station beacons, and the Live Cam preview open.',
    tip: 'Click any building or ridge for specs, or toggle the Live Cam preview card anytime.',
    durationSec: 8,
    placement: 'bottom-right',
    quickActions: [
      { kind: 'walk-livecam', label: 'Show Cam', open: true },
      { kind: 'walk-livecam', label: 'Hide Cam', open: false },
    ],
  },
  {
    id: 'walk-views',
    section: 'Station Walk',
    title: 'Camera Presets: 1st, Behind, 6m, 45m & Above',
    summary:
      'Inspect the sculpted triangle-mesh explorer from behind, look down across roofs from 6m or 45m, or pull straight overhead.',
    tip: 'Test every camera preset right now — they work on desktop, mobile, and right-click menus.',
    durationSec: 8,
    placement: 'top-right',
    quickActions: [
      { kind: 'walk-preset', label: '1st', preset: 'walk-2m' },
      { kind: 'walk-preset', label: 'Behind', preset: 'chase-behind' },
      { kind: 'walk-preset', label: '6m', preset: 'catwalk-6m' },
      { kind: 'walk-preset', label: '45m', preset: 'aerial-45m' },
      { kind: 'walk-preset', label: 'Above', preset: 'overhead' },
    ],
  },
  {
    id: 'walk-infragreen',
    section: 'Station Walk',
    title: '45m Aerial + InfraGreen Horizon Vision',
    summary:
      'Combine elevated 45m station view with InfraGreen mode to highlight terrain triangle contours and see distant continents past the horizon.',
    tip: 'Toggle InfraGreen on or off below to compare crisp daylight facets against phosphor night vision.',
    durationSec: 7,
    placement: 'bottom-right',
    quickActions: [
      { kind: 'walk-infragreen', label: 'InfraGreen ON', active: true },
      { kind: 'walk-infragreen', label: 'Daylight', active: false },
    ],
  },
  {
    id: 'walk-zoomout',
    section: 'Station Walk',
    title: 'Zoom Out to Full Antarctica & Paths',
    summary:
      'Scroll or press Zoom Out past the station ridge to reveal the full 3D continent, ice walls, transparent ocean mesh, 63 stations, and Ski-Fly paths.',
    tip: 'Zoom back in to reveal nearby proximity labels, or click any station pin to walk straight into it.',
    durationSec: 8,
    placement: 'bottom-right',
    quickActions: [
      { kind: 'walk-zoom', label: 'Full Map', action: 'antarctica' },
      { kind: 'walk-zoom', label: 'Zoom In', action: 'in' },
      { kind: 'walk-zoom', label: 'Site View', action: 'site' },
    ],
  },
  {
    id: 'walk-switch',
    section: 'Station Walk',
    title: 'Switch Stations & Inspect Relief',
    summary:
      'Jump directly from Marambio to Syowa (or Troll, McMurdo, South Pole) with its own 1:1 buildings, surrounding topography, downhill neighbors, and live cam.',
    tip: 'Try switching stations below or open “All (63)” in the bottom dock to visit any Antarctic base.',
    durationSec: 8,
    placement: 'bottom-right',
    quickActions: [
      { kind: 'walk-station', label: 'Syowa', stationId: 'syowa' },
      { kind: 'walk-station', label: 'Troll', stationId: 'troll' },
      { kind: 'walk-station', label: 'Marambio', stationId: 'marambio' },
      { kind: 'walk-station', label: 'McMurdo', stationId: 'mcmurdo' },
      { kind: 'walk-station', label: 'South Pole', stationId: 'south-pole' },
    ],
  },
  {
    id: 'labs-finale',
    section: 'Explore Labs',
    title: '3D Sphere, Spacetime, Sunrise & Glass Labs',
    summary:
      'Go beyond Antarctica with our 4 interactive astronomy & globe labs: Midnight Sun NPC, solar orbit well, sunrise azimuth spinner, and vortex glass globe.',
    tip: 'Jump into any lab below or click Finish to keep exploring freely.',
    durationSec: 8,
    placement: 'bottom-right',
    quickActions: [
      { kind: 'lab-view', label: '3D Sphere', view: 'globe' },
      { kind: 'lab-view', label: 'Spacetime', view: 'orbital' },
      { kind: 'lab-view', label: 'Sunrise', view: 'sunrise' },
      { kind: 'lab-view', label: 'Glass Globe', view: 'glass-globe' },
    ],
  },
];
