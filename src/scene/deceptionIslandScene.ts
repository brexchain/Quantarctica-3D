import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import type { StationInfo } from '../types';
import { isSoftwareWebGL } from '../utils/webglInfo';
import {
  buildCoastMaskTexture,
  buildRealRegionalTerrain,
  createPolarOceanShader,
  createRegionalProjection,
  type PolarOceanHandle,
  type RealRegionalTerrainHandle,
} from './polarOceanAndRegion';
import { buildTwinOtterModel, type TwinOtterRig } from './polarVehicle';

export type DeceptionCamMode = 'behind' | 'fpv' | 'drone' | 'plane';
export type DeceptionAtmosphere = 'day' | 'golden' | 'twilight';
export type DeceptionTopographyMode = 'natural' | 'relief' | 'bathymetry';

export type DeceptionLandmarkId =
  | 'bellows'
  | 'whalers'
  | 'gabriel'
  | 'decepcion'
  | 'pendulum'
  | 'telefon'
  | 'baily';

export interface DeceptionLandmarkDef {
  id: DeceptionLandmarkId;
  shortLabel: string;
  title: string;
  subtitle: string;
  eraLabel: string;
  country: string;
  yearBuilt: string;
  story: string;
  nameOrigin: string;
  whoBuiltIt: string;
  whatIsThere: string;
  keyFacts: string[];
  x: number;
  z: number;
  surveyTask: boolean;
  spawnYaw: number;
  realElevationM: number;
}

export const DECEPTION_SCALE_M_PER_UNIT = 80; // ~12 km caldera across ~150 scene units
export const DECEPTION_ORIGIN_LAT = -62.976;
export const DECEPTION_ORIGIN_LON = -60.675;

const NEIGHBOR_STATION_IDS = [
  'ohridski',
  'juan-carlos-i',
  'bellingshausen',
  'great-wall',
  'frei',
  'escudero',
  'king-sejong',
  'carlini',
  'arctowski',
  'ferraz',
  'machu-picchu',
  'ohiggins',
  'esperanza',
  'mendel',
  'marambio',
  'palmer',
  'vernadsky',
  'rothera',
  'san-martin',
  'fossil-bluff',
  'sky-blu',
  'signy',
  'orcadas',
  'union-glacier',
  'belgrano-ii',
  'halley',
  'neumayer',
] as const;

export type DeceptionIslandGroup =
  | 'Livingston Island'
  | 'King George Island'
  | 'South Orkney Islands'
  | 'Antarctic Peninsula'
  | 'Anvers Island'
  | 'Weddell & Ronne'
  | 'West Antarctica';

export interface DeceptionNeighborStation {
  id: string;
  station: StationInfo;
  islandGroup: DeceptionIslandGroup;
  distanceKm: number;
  bearingDeg: number;
  x: number;
  z: number;
  elevY: number;
  accentHex: string;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function compassBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLam = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function stationAccentHex(country: string): string {
  switch (country) {
    case 'Spain':
      return '#f59e0b';
    case 'Bulgaria':
      return '#22c55e';
    case 'Argentina':
      return '#38bdf8';
    case 'Chile':
      return '#ef4444';
    case 'Russia':
      return '#60a5fa';
    case 'China':
      return '#f87171';
    case 'South Korea':
      return '#a78bfa';
    case 'Poland':
      return '#fb7185';
    case 'Brazil':
      return '#34d399';
    case 'Peru':
      return '#fca5a5';
    case 'Czechia':
      return '#93c5fd';
    case 'USA':
      return '#38bdf8';
    default:
      return '#e2e8f0';
  }
}

const DECEPTION_REGION_PROJ = createRegionalProjection(DECEPTION_ORIGIN_LAT, DECEPTION_ORIGIN_LON, 104);

export const DECEPTION_NEIGHBOR_STATIONS: DeceptionNeighborStation[] = (() => {
  // Tiny fan offsets only for the ultra-dense 9-base cluster on King George Island so flags stay clickable
  const kgiFanOffsets: Record<string, { dx: number; dz: number }> = {
    bellingshausen: { dx: -10, dz: -6 },
    frei: { dx: -4, dz: -10 },
    'great-wall': { dx: -14, dz: -1 },
    escudero: { dx: 2, dz: -5 },
    'king-sejong': { dx: 8, dz: -2 },
    carlini: { dx: 4, dz: 5 },
    arctowski: { dx: 12, dz: 3 },
    ferraz: { dx: 14, dz: -4 },
    'machu-picchu': { dx: 18, dz: 1 },
  };
  const livFanOffsets: Record<string, { dx: number; dz: number }> = {
    ohridski: { dx: -6, dz: -2 },
    'juan-carlos-i': { dx: 6, dz: 2 },
  };

  const out: DeceptionNeighborStation[] = [];
  for (const id of NEIGHBOR_STATION_IDS) {
    const st = RESEARCH_STATIONS.find((s) => s.id === id);
    if (!st) continue;
    const p = DECEPTION_REGION_PROJ.project(st.lat, st.lon);
    let x = p.x;
    let z = p.z;
    let islandGroup: DeceptionIslandGroup = 'Antarctic Peninsula';
    if (id === 'ohridski' || id === 'juan-carlos-i') {
      islandGroup = 'Livingston Island';
      x += livFanOffsets[id]?.dx ?? 0;
      z += livFanOffsets[id]?.dz ?? 0;
    } else if (id in kgiFanOffsets) {
      islandGroup = 'King George Island';
      x += kgiFanOffsets[id].dx;
      z += kgiFanOffsets[id].dz;
    } else if (id === 'signy' || id === 'orcadas') {
      islandGroup = 'South Orkney Islands';
    } else if (id === 'palmer') {
      islandGroup = 'Anvers Island';
    } else if (id === 'union-glacier') {
      islandGroup = 'West Antarctica';
    } else if (id === 'belgrano-ii' || id === 'halley' || id === 'neumayer') {
      islandGroup = 'Weddell & Ronne';
    }

    out.push({
      id,
      station: st,
      islandGroup,
      distanceKm: p.distKm,
      bearingDeg: p.bearingDeg,
      x,
      z,
      elevY: Math.max(2.0, st.elevationM / 180 + 2.0),
      accentHex: stationAccentHex(st.country),
    });
  }
  return out;
})();

export const DECEPTION_LANDMARKS: DeceptionLandmarkDef[] = [
  {
    id: 'whalers',
    shortLabel: 'Whalers Bay',
    title: 'Whalers Bay',
    subtitle: 'Historic 1912 whaling station & rusted oil tanks',
    eraLabel: '1906–1969 · HSM-71',
    country: 'Norway',
    yearBuilt: '1912',
    story:
      'Steaming black volcanic sand meets the skeletal remains of Norway’s Hektor whaling factory, iron oil storage tanks, and an old hangar partially buried by the 1969 eruption lahar.',
    nameOrigin:
      'Named by Norwegian whaling fleets in 1906–1912 because factory ships anchored in this calm, ice-free volcanic cove to flense and boil baleen whales towed through Neptune’s Bellows.',
    whoBuiltIt:
      'Built shore-side by Norway’s Hektor Whaling Company (1911–1912) under British license from the Falkland Islands Dependencies, then repurposed in 1944 as Britain’s Operation Tabarin / Base B research station.',
    whatIsThere:
      'Giant rusted iron whale-oil tanks, boiler furnaces, timber boat slipways, the 1961 aircraft hangar (de Havilland Beaver & Otter), historic timber huts, and the ash-buried whalers’ cemetery — preserved because the 1969 eruption forced permanent evacuation.',
    keyFacts: [
      'Peak whaling fleet: ~13 factory ships moored inside Port Foster',
      'Abandoned by whalers in 1931 when whale oil prices collapsed',
      'Protected Antarctic Historic Site & Monument No. 71 (HSM-71)',
      '1969 lahar mudflow sliced straight through Base B buildings',
    ],
    x: 34.5,
    z: 36.5,
    surveyTask: true,
    spawnYaw: -2.25,
    realElevationM: 4,
  },
  {
    id: 'bellows',
    shortLabel: 'Neptune’s Bellows',
    title: 'Neptune’s Bellows',
    subtitle: 'Narrow flooded strait into the active caldera',
    eraLabel: '1820–1829 · Sea Gate',
    country: 'UK',
    yearBuilt: '1829',
    story:
      'Tall volcanic basalt cliffs pinch the only sea entrance to Port Foster to barely 230 meters wide, hiding Bellows Rock just beneath the tide line.',
    nameOrigin:
      'Named by 19th-century sealers after Neptune, Roman god of the sea — because freezing katabatic gusts blast through the tight volcanic gorge like wind rushing from a blacksmith’s bellows.',
    whoBuiltIt:
      'Carved naturally when the volcano’s southeast rim breached into the Bransfield Strait. First sailed by American sealer Nathaniel Palmer (November 1820) and accurately sounded by Capt. Henry Foster of HMS Chanticleer (1829).',
    whatIsThere:
      'A dramatic 230–500 m wide cliff-lined gate guarding the only safe ship entrance into Deception Island’s sunken harbor. Submerged Ravn (Bellows) Rock lurks only ~2.5 m below low tide in mid-channel, forcing vessels to hug the steep northern cliff.',
    keyFacts: [
      'Only navigable opening into the ~12 km flooded caldera',
      'Outer sea stacks called Sewing-Machine Needles rise nearby',
      'Ravn Rock sits ~2.5 m beneath surface waves at low tide',
      'Red-and-white daymark beacon guides entering expedition ships',
    ],
    x: 42.0,
    z: 59.5,
    surveyTask: true,
    spawnYaw: -2.55,
    realElevationM: 8,
  },
  {
    id: 'gabriel',
    shortLabel: 'G. de Castilla',
    title: 'Gabriel de Castilla Base',
    subtitle: 'Spanish Antarctic volcanology observatory',
    eraLabel: 'Est. 1989 · Active Base',
    country: 'Spain',
    yearBuilt: '1989',
    story:
      'Operating each austral summer since 1989 on the western rim of Port Foster, scientists monitor seismic tremors, fumarole gases, and geothermal ground heat across the caldera.',
    nameOrigin:
      'Honors Admiral Gabriel de Castilla (c. 1577–1620), a Spanish navigator who sailed south from Valparaíso in 1603 past 64°S and logged snow-covered mountains — one of history’s earliest recorded Antarctic-latitude sightings.',
    whoBuiltIt:
      'Built and operated by the Spanish Army (Ejército de Tierra) together with the Spanish Polar Committee (CSIC). Started as a small summer refuge in 1988–1989 and upgraded into a modern modular scientific station in the 1990s.',
    whatIsThere:
      'Bright red-and-white insulated living and lab cabins, satellite comms domes, a gravel helipad, fuel depot, seismic vault, and real-time ground-temperature sensors wired directly into the caldera rim because Deception Island can erupt again.',
    keyFacts: [
      'Summer-only station (Nov–Mar) hosting ~30–40 scientists & crew',
      'Tracks earthquake swarms, CO₂/SO₂ gas flux & GPS ground inflation',
      'Located across Port Foster on safe raised ground away from lahars',
      'One of only two active stations inside the volcanic caldera (with Argentina’s Decepción Base)',
    ],
    x: -44.0,
    z: 24.0,
    surveyTask: true,
    spawnYaw: 1.05,
    realElevationM: 12,
  },
  {
    id: 'decepcion',
    shortLabel: 'Decepción Base',
    title: 'Decepción Base',
    subtitle: 'Argentine summer scientific base on Fumarole Bay',
    eraLabel: 'Est. 1948 · Active Base',
    country: 'Argentina',
    yearBuilt: '1948',
    story:
      'Founded in 1948 as a year-round Antarctic observatory, Argentina’s Decepción Base sits beside steaming vents along Fumarole Bay and remains active each summer studying caldera seismicity.',
    nameOrigin:
      'Shares the island’s name — given by 19th-century explorers deceived by its outer ring of dark cliffs, which concealed a vast flooded volcanic harbor behind a tiny hidden entrance.',
    whoBuiltIt:
      'Built by the Argentine Navy in January 1948 on the western inner shore of Port Foster. It operated continuously year-round until the December 1967 eruption forced emergency evacuation by helicopter and ship.',
    whatIsThere:
      'Orange-and-white modular living and lab huts, fuel storage barrels, radio mast, a gravel shore landing, and seismic stations watching the active magma chamber beneath Fumarole Bay.',
    keyFacts: [
      'Opened Jan 25, 1948 — oldest active base inside the caldera',
      'Evacuated during the Dec 1967 volcanic ash eruption',
      'Reopened as a seasonal summer station (typically Dec–Mar)',
      'Monitors volcanic tremor, fumarole gas & Antarctic wildlife',
    ],
    x: -44.0,
    z: -12.0,
    surveyTask: false,
    spawnYaw: 1.48,
    realElevationM: 10,
  },
  {
    id: 'pendulum',
    shortLabel: 'Pendulum Cove',
    title: 'Pendulum Cove',
    subtitle: '1829 gravity survey, hot springs & buried 1967 base',
    eraLabel: '1829 & 1955–1969 · HSM-76',
    country: 'Chile',
    yearBuilt: '1955',
    story:
      'Subsurface magma warms seawater seeping through porous scoria sand, sending white steam curling across cold Antarctic air — explorers sometimes dig shallow pools to bathe beside the ice.',
    nameOrigin:
      'Named in 1829 during the British Royal Navy voyage of HMS Chanticleer by Capt. Henry Foster, who built a precision gravity-pendulum observatory ashore here to measure Earth’s exact shape and gravitational pull near the Antarctic Circle.',
    whoBuiltIt:
      'Foster’s naval crew erected the 1829 pendulum and magnetic survey station. Later, Chile built Presidente Pedro Aguirre Cerda Base (1955–1967) on this warm cove for meteorology and volcanology before violent eruptions destroyed and buried it.',
    whatIsThere:
      'Steaming black volcanic beach where magma heats percolating seawater to 30–70°C right next to freezing brash ice (marked by amber sulfur pools), the 1829 expedition cairn marker, and the twisted, ash-buried corrugated ruins of Chile’s destroyed base (HSM-76).',
    keyFacts: [
      '1829 HMS Chanticleer gravity & magnetic survey gave the cove its name',
      'Chile’s Pedro Aguirre Cerda Base operated here from 1955 until Dec 1967',
      'Protected Historic Site HSM-76 marks the eruption-shattered ruins',
      'Geothermal beach water reaches 30–70°C; explorers dig shallow thermal baths',
    ],
    x: 32.0,
    z: -33.0,
    surveyTask: true,
    spawnYaw: -0.95,
    realElevationM: 2,
  },
  {
    id: 'telefon',
    shortLabel: 'Telefon Bay',
    title: 'Telefon Bay Crater',
    subtitle: '1908 shipwreck bay & 1967–1970 eruption cones',
    eraLabel: '1908 & 1967–1970',
    country: 'Norway',
    yearBuilt: '1908',
    story:
      'Fresh red-ochre scoria cones and glassy basalt ridges reshaped the northern shoreline in the late 1960s, forming a stark volcanic amphitheater draped in drifted snow.',
    nameOrigin:
      'Named after the SS Telefon, a Norwegian cargo steamer belonging to the Christensen whaling fleet that struck a submerged reef inside Deception Island in 1908 and was intentionally run aground in this northern bay while awaiting salvage.',
    whoBuiltIt:
      'Shaped by Deception Island’s most recent explosive eruptions — December 1967, February 1969, and August 1970 — not human construction. The 1967 blast briefly raised a new islet (Yelcho Island) right inside the bay before later eruptions fused it to shore.',
    whatIsThere:
      'Overlapping young maar craters, vivid red-and-black scoria cinder cones, glassy lava bombs, warm steaming fumaroles, and raw snow-draped ash ridges studied by volcanologists to map future blast zones. The bay’s old Chilean refuge (Yelcho) was lost in the eruptions.',
    keyFacts: [
      'SS Telefon (1908) shipwreck gave the northern bay its unusual name',
      'Dec 1967 eruption blasted a 1 km wide ash column & created a new island',
      'Feb 1969 & Aug 1970 blasts buried bases & added five fresh craters',
      'One of Antarctica’s youngest, most accessible volcanic landscapes',
    ],
    x: -28.0,
    z: -48.0,
    surveyTask: true,
    spawnYaw: 0.45,
    realElevationM: 38,
  },
  {
    id: 'baily',
    shortLabel: 'Baily Head',
    title: 'Baily Head',
    subtitle: 'Outer coast chinstrap penguin amphitheater',
    eraLabel: '1829 · Wildlife Refuge',
    country: 'UK',
    yearBuilt: '1829',
    story:
      'Outside the sheltered caldera, dramatic eroded tuff cliffs above the Bransfield Strait host one of Antarctica’s largest chinstrap penguin colonies.',
    nameOrigin:
      'Named in 1829 by Capt. Henry Foster (HMS Chanticleer) after Francis Baily (1774–1844), the renowned British astronomer and founding leader of the Royal Astronomical Society who championed Foster’s Antarctic gravity expedition.',
    whoBuiltIt:
      'No human station exists here — only thousands of years of pounding Southern Ocean swells sculpting golden-brown volcanic palagonite tuff into a giant coastal amphitheater facing the Bransfield Strait.',
    whatIsThere:
      'A surf-battered black-sand landing beach opening into steep canyon ridges packed with tens of thousands of breeding chinstrap penguins (often 50,000–100,000 pairs), nesting up the volcanic ash terraces because snow melts earlier here than on nearby ice-covered islands.',
    keyFacts: [
      'Named for Francis Baily, discoverer of “Baily’s Beads” in solar eclipses',
      'Historically one of the world’s largest chinstrap penguin colonies',
      'Geothermal warmth & dark ash speed spring snowmelt for nesting',
      'Zero permanent buildings — strict Antarctic Treaty wildlife zone',
    ],
    x: 84.0,
    z: 18.0,
    surveyTask: false,
    spawnYaw: -1.55,
    realElevationM: 14,
  },
];

export interface ProjectedDeceptionPin {
  id: DeceptionLandmarkId;
  shortLabel: string;
  country: string;
  realElevationM: number;
  yearBuilt: string;
  x: number;
  y: number;
  distKm: number;
  completed: boolean;
  isActive: boolean;
  surveyTask: boolean;
  visible: boolean;
}

export interface ProjectedNeighborPin {
  id: string;
  shortName: string;
  distanceKm: number;
  islandGroup: DeceptionIslandGroup;
  x: number;
  y: number;
  visible: boolean;
}

export interface DeceptionZoomOutHandoff {
  lat: number;
  lon: number;
  localYaw: number;
  localPitch: number;
  focusStationId?: string;
}

export interface DeceptionTelemetry {
  camMode: DeceptionCamMode;
  atmosphere: DeceptionAtmosphere;
  topographyMode: DeceptionTopographyMode;
  reliefScale: number;
  playerX: number;
  playerZ: number;
  groundElevM: number;
  compassDeg: number;
  droneDist: number;
  zoomOutProgress: number;
  nearestLandmark: DeceptionLandmarkId;
  activeObjectiveId: DeceptionLandmarkId | null;
  activeObjectiveDistKm: number;
  activeObjectiveBearingDeg: number;
  completedIds: DeceptionLandmarkId[];
  surveysDone: number;
  surveysTotal: number;
  justCompletedTitle: string | null;
  allComplete: boolean;
  soundEnabled: boolean;
  planeAltM: number;
  planeSpeedKt: number;
  planeHeadingDeg: number;
  planeAutoCruise: boolean;
  planeCamTight: boolean;
}

export interface DeceptionCallbacks {
  onContextLost?: () => void;
  onTelemetry?: (t: DeceptionTelemetry) => void;
  onPins?: (pins: ProjectedDeceptionPin[]) => void;
  onNeighborPins?: (pins: ProjectedNeighborPin[]) => void;
  onZoomOutToAtlas?: (handoff: DeceptionZoomOutHandoff) => void;
}

export interface DeceptionInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  up: boolean;
  down: boolean;
}

interface ExplorerAvatarParts {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
}

interface SteamPlume {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  maxRise: number;
  baseScale: number;
  driftX: number;
  driftZ: number;
}

interface SurveyBeacon {
  id: DeceptionLandmarkId;
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  orb: THREE.Mesh;
  completed: boolean;
  x: number;
  y: number;
  z: number;
}

interface PenguinActor {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  phase: number;
  speed: number;
  radius: number;
}

// Module-level reusable scratch math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function seededNoise(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = seededNoise(ix, iz);
  const b = seededNoise(ix + 1, iz);
  const c = seededNoise(ix, iz + 1);
  const d = seededNoise(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.49;
  }
  return val;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic volcanic horseshoe caldera heightmap for Deception Island.
 * Sea level is y = 0. Positive = land, negative = submerged Port Foster / Bransfield Strait.
 */
export function deceptionHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x); // +X = East, +Z = South

  // Slight natural oval horseshoe distortion
  const rStretch = r / (1 + 0.065 * Math.cos(theta * 2 - 0.5) - 0.04 * Math.sin(theta * 3));

  // Main caldera ring crest sits around r = 74, sloping steeply inside to Port Foster (r < 54)
  // and sloping outward to the Bransfield Strait cliffs (r > 96)
  const ridgeDist = (rStretch - 74) / 21.5;
  let ring = Math.exp(-ridgeDist * ridgeDist * 1.32) * 34.0 - 9.2;

  // Multi-octave volcanic erosion ridges
  const nBroad = fbm(x * 0.021 + 3.4, z * 0.021 - 2.1, 4);
  const nDetail = fbm(x * 0.065 - 1.7, z * 0.065 + 4.3, 3);
  ring += (nBroad - 0.46) * 14.5 * smoothstep(26, 62, r) * (1 - smoothstep(95, 130, r));
  ring += (nDetail - 0.5) * 4.2 * smoothstep(28, 52, r) * (1 - smoothstep(98, 128, r));

  // Sculpt dramatic horseshoe opening: Neptune's Bellows strait around theta = +0.96 rad (SE)
  const bellowsAngle = 0.96;
  const da = Math.abs(angleDiff(theta, bellowsAngle));
  const straitCut = Math.exp(-(da * da) / 0.017) * smoothstep(32, 58, r);
  ring -= straitCut * 41.0;

  // Steep towering twin cliff flanks bordering Neptune's Bellows
  const flankL = Math.exp(-Math.pow(da - 0.19, 2) / 0.008) * Math.exp(-Math.pow((r - 70) / 17, 2));
  const flankR = Math.exp(-Math.pow(da + 0.19, 2) / 0.008) * Math.exp(-Math.pow((r - 70) / 17, 2));
  ring += (flankL + flankR) * 12.0;

  // Deep Port Foster inner flooded floor
  if (r < 58) {
    const bowl = smoothstep(58, 22, r);
    ring = THREE.MathUtils.lerp(ring, -11.5 + (nBroad - 0.5) * 2.2, bowl * 0.92);
  }

  // Sheltered gentle black-sand beach shelves for key walkable landings:
  // 1) Whalers Bay (inside Neptune's Bellows, eastern inner beach)
  const dWhalers = Math.hypot(x - 34.5, z - 36.5);
  if (dWhalers < 22) {
    const w = 1 - smoothstep(6, 22, dWhalers);
    const targetBeach = 0.55 + Math.max(0, (x - 31) * 0.06 + (39 - z) * 0.04) * 0.9;
    ring = THREE.MathUtils.lerp(ring, targetBeach, w * 0.88);
  }

  // 2) Gabriel de Castilla landing cove (western inner rim)
  const dGabriel = Math.hypot(x + 44, z - 24);
  if (dGabriel < 21) {
    const w = 1 - smoothstep(7, 21, dGabriel);
    const targetShelf = 1.65 + (Math.hypot(x, z) - 46) * 0.14;
    ring = THREE.MathUtils.lerp(ring, Math.max(0.4, targetShelf), w * 0.88);
  }

  // 2b) Decepción Base landing shelf (Argentina, Fumarole Bay, western inner shore)
  const dDecepcion = Math.hypot(x + 44, z + 12);
  if (dDecepcion < 18) {
    const w = 1 - smoothstep(6, 18, dDecepcion);
    const targetShelf = 1.35 + (Math.hypot(x, z) - 45) * 0.12;
    ring = THREE.MathUtils.lerp(ring, Math.max(0.35, targetShelf), w * 0.86);
  }

  // 3) Pendulum Cove geothermal beach (northeastern inner shore)
  const dPend = Math.hypot(x - 32, z + 33);
  if (dPend < 20) {
    const w = 1 - smoothstep(6, 20, dPend);
    const targetCove = 0.32 + Math.max(0, (Math.hypot(x, z) - 45) * 0.16);
    ring = THREE.MathUtils.lerp(ring, targetCove, w * 0.85);
  }

  // 4) Telefon Bay young cinder cone crater (northwestern rim)
  const dTele = Math.hypot(x + 28, z + 48);
  if (dTele < 22) {
    const cone = Math.exp(-(dTele * dTele) / 145) * 14.5;
    const crater = Math.exp(-(dTele * dTele) / 26) * 7.8;
    ring += cone - crater;
  }

  // 5) Baily Head outer basalt promontory shelf for chinstrap penguins
  const dBaily = Math.hypot(x - 84, z - 18);
  if (dBaily < 18) {
    const w = 1 - smoothstep(6, 18, dBaily);
    ring = THREE.MathUtils.lerp(ring, 2.2 + (nDetail - 0.5) * 0.9, w * 0.86);
  }

  // Bellows Rock sentinel peeking from Neptune's Bellows mouth
  const dRock = Math.hypot(x - 45.2, z - 66.2);
  if (dRock < 4.5) {
    ring = Math.max(ring, 3.8 * Math.exp(-(dRock * dRock) / 5.5) - 0.6);
  }

  // Fade outer ocean smoothly beneath sea level
  if (r > 106) {
    ring = THREE.MathUtils.lerp(ring, -13.5, smoothstep(106, 145, r));
  }

  return ring;
}

class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = false;

  public toggle(): boolean {
    if (!this.enabled) {
      this.start();
      return true;
    }
    this.stop();
    return false;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private start(): void {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.0;
        this.master.connect(this.ctx.destination);

        // Filtered pink-ish Antarctic wind noise
        const bufLen = this.ctx.sampleRate * 3;
        const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < bufLen; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.015) * 0.65;
        }
        const noise = this.ctx.createBufferSource();
        noise.buffer = buf;
        noise.loop = true;

        const windFilter = this.ctx.createBiquadFilter();
        windFilter.type = 'bandpass';
        windFilter.frequency.value = 340;
        windFilter.Q.value = 1.6;

        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 0.09;
        lfoGain.gain.value = 120;
        lfo.connect(lfoGain);
        lfoGain.connect(windFilter.frequency);
        lfo.start();

        noise.connect(windFilter);
        windFilter.connect(this.master);
        noise.start();

        // Deep volcanic rumble bed
        const rumble = this.ctx.createOscillator();
        const rumbleGain = this.ctx.createGain();
        rumble.type = 'sine';
        rumble.frequency.value = 48;
        rumbleGain.gain.value = 0.14;
        rumble.connect(rumbleGain);
        rumbleGain.connect(this.master);
        rumble.start();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.master?.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.35);
      this.enabled = true;
    } catch {
      this.enabled = false;
    }
  }

  private stop(): void {
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.25);
    }
    this.enabled = false;
  }

  public playSurveyChime(allDone = false): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    try {
      const now = this.ctx.currentTime;
      const notes = allDone ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880.0];
      notes.forEach((freq, idx) => {
        if (!this.ctx || !this.master) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        g.gain.setValueAtTime(0.001, now + idx * 0.11);
        g.gain.linearRampToValueAtTime(0.24, now + idx * 0.11 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.62);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.68);
      });
    } catch {
      // Ignore transient Web Audio errors
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.master = null;
    }
  }
}

function makeVolcanicGrainTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4d6d8';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = Math.random() * 2.1 + 0.4;
    const v = 165 + Math.floor((Math.random() - 0.5) * 85);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 4},0.28)`;
    ctx.fillRect(x, y, r, r);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRustCorrugatedTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5c3c2e';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(35,20,16,0.34)' : 'rgba(130,82,58,0.22)';
    ctx.fillRect(x, 0, 4, 256);
  }
  // Rust streaks and rivets
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const h = 12 + Math.random() * 52;
    ctx.fillStyle =
      Math.random() > 0.4 ? 'rgba(146,74,36,0.28)' : 'rgba(42,36,34,0.32)';
    ctx.fillRect(x, y, 2 + Math.random() * 4, h);
  }
  for (let y = 32; y < 256; y += 64) {
    ctx.fillStyle = 'rgba(28,18,14,0.5)';
    ctx.fillRect(0, y, 256, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFlagTexture(country: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  if (country === 'Spain') {
    ctx.fillStyle = '#c60b1e';
    ctx.fillRect(0, 0, 256, 40);
    ctx.fillRect(0, 120, 256, 40);
    ctx.fillStyle = '#ffc400';
    ctx.fillRect(0, 40, 256, 80);
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.arc(82, 80, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(76, 70, 12, 20);
  } else if (country === 'Argentina') {
    ctx.fillStyle = '#74acdf';
    ctx.fillRect(0, 0, 256, 54);
    ctx.fillRect(0, 106, 256, 54);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 54, 256, 52);
    ctx.fillStyle = '#f6b40e';
    ctx.beginPath();
    ctx.arc(128, 80, 18, 0, Math.PI * 2);
    ctx.fill();
  } else if (country === 'Chile') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 80);
    ctx.fillStyle = '#0039a6';
    ctx.fillRect(0, 0, 86, 80);
    ctx.fillStyle = '#d52b1e';
    ctx.fillRect(0, 80, 256, 80);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(43, 40, 16, 0, Math.PI * 2);
    ctx.fill();
  } else if (country === 'Norway') {
    ctx.fillStyle = '#ba0c2f';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(70, 0, 48, 160);
    ctx.fillRect(0, 56, 256, 48);
    ctx.fillStyle = '#00205b';
    ctx.fillRect(82, 0, 24, 160);
    ctx.fillRect(0, 68, 256, 24);
  } else if (country === 'UK') {
    ctx.fillStyle = '#012169';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(256, 160);
    ctx.moveTo(256, 0);
    ctx.lineTo(0, 160);
    ctx.stroke();
    ctx.strokeStyle = '#c8102e';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(256, 160);
    ctx.moveTo(256, 0);
    ctx.lineTo(0, 160);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(104, 0, 48, 160);
    ctx.fillRect(0, 56, 256, 48);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(114, 0, 28, 160);
    ctx.fillRect(0, 66, 256, 28);
  } else {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, 256, 160);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHelipadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2c3138';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(86, 70, 18, 116);
  ctx.fillRect(152, 70, 18, 116);
  ctx.fillRect(102, 119, 52, 18);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSoftSteamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(241,245,249,0.72)');
  grad.addColorStop(0.5, 'rgba(226,232,240,0.34)');
  grad.addColorStop(1, 'rgba(226,232,240,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyGradientTexture(atmo: DeceptionAtmosphere): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (atmo === 'golden') {
    grad.addColorStop(0, '#1e3252');
    grad.addColorStop(0.38, '#5f6f89');
    grad.addColorStop(0.58, '#c28d6a');
    grad.addColorStop(0.76, '#f0b87d');
    grad.addColorStop(1, '#3d4554');
  } else if (atmo === 'twilight') {
    grad.addColorStop(0, '#081020');
    grad.addColorStop(0.45, '#192a46');
    grad.addColorStop(0.72, '#3a4a63');
    grad.addColorStop(0.86, '#6e4c3f');
    grad.addColorStop(1, '#121926');
  } else {
    grad.addColorStop(0, '#3a6ea5');
    grad.addColorStop(0.42, '#7ba4ca');
    grad.addColorStop(0.68, '#bfd3e3');
    grad.addColorStop(0.85, '#dbe6ee');
    grad.addColorStop(1, '#5d7387');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DeceptionIslandController {
  private readonly container: HTMLElement;
  private readonly callbacks: DeceptionCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmremTarget: THREE.WebGLRenderTarget;
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly audio = new ProceduralAudio();

  private readonly isSoftwareGl: boolean;
  private gl2: WebGL2RenderingContext | null = null;
  private pendingFence: WebGLSync | null = null;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private thermalGlowLight!: THREE.PointLight;
  private skyMat!: THREE.MeshBasicMaterial;
  private ocean!: PolarOceanHandle;
  private regionTerrain!: RealRegionalTerrainHandle;
  private calderaGeo!: THREE.PlaneGeometry;
  private calderaMat!: THREE.MeshStandardMaterial;
  private calderaGrainTex!: THREE.CanvasTexture;
  private calderaBaseY!: Float32Array;
  private calderaColorsNatural!: Float32Array;
  private calderaColorsRelief!: Float32Array;
  private calderaColorsBathy!: Float32Array;
  private readonly wavingFlags: Array<{
    mesh: THREE.Mesh;
    baseX: Float32Array;
    baseZ: Float32Array;
    width: number;
    phase: number;
  }> = [];

  private avatar!: ExplorerAvatarParts;
  private twinOtter!: TwinOtterRig;
  private readonly steamPlumes: SteamPlume[] = [];
  private readonly surveyBeacons: SurveyBeacon[] = [];
  private readonly penguins: PenguinActor[] = [];
  private iceFloes: Array<{ x: number; z: number; y: number; rot: number; scale: number; phase: number }> = [];
  private iceFloeMesh: THREE.InstancedMesh | null = null;

  private readonly input: DeceptionInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    up: false,
    down: false,
  };

  private camMode: DeceptionCamMode = 'drone';
  private atmosphere: DeceptionAtmosphere = 'day';
  private topographyMode: DeceptionTopographyMode = 'natural';
  private reliefScale = 1;
  private playerPos = new THREE.Vector3(34.5, 0.7, 36.5);
  private yaw = -2.25;
  private pitch = -0.14;
  private walkPhase = 0;

  // Low-altitude agile Twin Otter flight state (small plane zoomed-in close to the caldera & stations!)
  private planePos = new THREE.Vector3(18, 12.5, 42);
  private planeYaw = -2.4;
  private planeSpeed = 16.5;
  private planeBank = 0;
  private planePitch = 0;
  private planeAutoCruise = true;
  private planeOrbitAngle = 0.75;
  private planeCamDist = 6.2;
  private planeCamTight = true;
  private planeTargetLandmark: THREE.Vector3 | null = null;

  // Drone / aerial camera state
  private droneTarget = new THREE.Vector3(0, 2, 4);
  private droneYaw = 0.72;
  private dronePitch = 0.56;
  private droneDist = 112;
  private droneGoalTarget: THREE.Vector3 | null = null;
  private droneGoalYaw: number | null = null;
  private droneGoalPitch: number | null = null;
  private droneGoalDist: number | null = null;

  private camPosSmooth = new THREE.Vector3(85, 68, 92);
  private camLookSmooth = new THREE.Vector3(0, 2, 4);

  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private elapsed = 0;
  private lastTime = performance.now();
  private lastTelemetryAt = 0;
  private rafId = 0;
  private timeoutId = 0;
  private disposed = false;

  private readonly completedSet = new Set<DeceptionLandmarkId>();
  private justCompletedTitle: string | null = null;
  private justCompletedTimer = 0;
  private zoomOutDispatched = false;
  private zoomOutOverScroll = 0;
  private readonly neighborBeaconOrbs: Array<{ mesh: THREE.Mesh; phase: number }> = [];

  constructor(container: HTMLElement, callbacks: DeceptionCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    this.isSoftwareGl = isSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      this.gl2 = gl;
    }

    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8fb2d1');
    this.scene.fog = new THREE.FogExp2('#b6cadb', 0.0012);

    this.camera = new THREE.PerspectiveCamera(54, w / h, 0.3, 3200);
    this.camera.rotation.order = 'YXZ';

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.pmremTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.pmremTarget.texture;
    this.scene.environmentIntensity = 0.48;
    roomEnv.dispose();
    pmrem.dispose();

    // Initialize player standing flush on Whalers Bay black-sand shore facing Port Foster
    this.playerPos.set(34.5, Math.max(0.25, deceptionHeightAt(34.5, 36.5)), 36.5);

    this.buildLighting();
    this.buildSkyDome();
    this.buildCalderaTerrain();
    this.buildPortFosterWater();
    this.buildBasaltBouldersAndFloes();
    this.buildWhalersBay();
    this.buildGabrielDeCastillaBase();
    this.buildDecepcionBase();
    this.buildPendulumCove();
    this.buildTelefonBayCrater();
    this.buildNeptunesBellowsBeacon();
    this.buildBailyHeadPenguins();
    this.buildSurveyBeacons();
    this.buildNeighboringArchipelago();
    this.buildExplorerAvatar();
    this.buildIslandPlane();

    this.applyAtmosphere('day');
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.updateCamera(1);
    this.emitTelemetry(true);
    this.scheduleNext();
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private buildLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xd4e8fa, 0x3b3532, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.35);
    this.sunLight.position.set(110, 88, 72);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 360;
      const d = 115;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x9ec5e8, 0.72);
    this.rimLight.position.set(-95, 42, -85);
    this.scene.add(this.rimLight);

    // Subtle warm geothermal glow at Pendulum Cove hot springs
    this.thermalGlowLight = new THREE.PointLight(0xff8c42, 4.5, 42, 2);
    this.thermalGlowLight.position.set(32, 3.2, -33);
    this.scene.add(this.thermalGlowLight);
  }

  private buildSkyDome(): void {
    const tex = this.track(makeSkyGradientTexture(this.atmosphere));
    const geo = this.track(new THREE.SphereGeometry(1550, 28, 18));
    this.skyMat = this.track(
      new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    const dome = new THREE.Mesh(geo, this.skyMat);
    this.scene.add(dome);
  }

  private buildCalderaTerrain(): void {
    const segs = 160;
    const size = 280;
    const geo = this.track(new THREE.PlaneGeometry(size, size, segs, segs));
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    this.calderaBaseY = new Float32Array(pos.count);
    this.calderaColorsNatural = new Float32Array(pos.count * 3);
    this.calderaColorsRelief = new Float32Array(pos.count * 3);
    this.calderaColorsBathy = new Float32Array(pos.count * 3);

    const cDeepSea = new THREE.Color('#0c2233');
    const cWetSand = new THREE.Color('#19191b');
    const cBlackAsh = new THREE.Color('#2c2b2c');
    const cBasalt = new THREE.Color('#423f3c');
    const cOchre = new THREE.Color('#7a5538');
    const cRust = new THREE.Color('#6b3828');
    const cSnow = new THREE.Color('#e2e8ee');

    // Relief hypsometric stops
    const cRelSea = new THREE.Color('#123a5e');
    const cRelShore = new THREE.Color('#1f9d6f');
    const cRelMid = new THREE.Color('#d9a441');
    const cRelHigh = new THREE.Color('#c84f31');
    const cRelPeak = new THREE.Color('#f4f7fb');
    const cContour = new THREE.Color('#0b111b');

    // Bathymetry stops
    const cBatDeep = new THREE.Color('#08203e');
    const cBatMid = new THREE.Color('#0e6ba8');
    const cBatShallow = new THREE.Color('#22d3ee');
    const cBatLandLow = new THREE.Color('#475569');
    const cBatLandHigh = new THREE.Color('#e2e8f0');

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const rEdge = Math.hypot(x, z);
      // Smooth volcanic radial skirt diving deep below ocean before plane edge (eliminates square seam!)
      const skirtDrop = smoothstep(84, 134, rEdge);
      const rawY = deceptionHeightAt(x, z);
      // Subtle sharp radial erosion ridges across the volcanic walls
      const ridge = (1.0 - Math.abs(fbm(x * 0.14 - 2, z * 0.14 + 3, 3) * 2 - 1)) * smoothstep(2.0, 14.0, rawY) * 2.8;
      const y = THREE.MathUtils.lerp(rawY + ridge, -15.5, skirtDrop);
      this.calderaBaseY[i] = y;
      pos.setY(i, y);

      const n = fbm(x * 0.08 + 7, z * 0.08 - 5, 3);
      const dTele = Math.hypot(x + 28, z + 48);
      const dPend = Math.hypot(x - 32, z + 33);

      // 1) Natural volcanic colors — sharper contrast between dark wet basalt, ash gullies & snow tongues
      if (y < -0.5) {
        _color.copy(cDeepSea).lerp(cWetSand, smoothstep(-10, -0.5, y) * 0.55);
      } else if (y < 2.2) {
        _color.copy(cWetSand).lerp(cBlackAsh, smoothstep(0.0, 2.2, y));
      } else if (y < 14.5) {
        _color.copy(cBlackAsh).lerp(cBasalt, smoothstep(2.2, 12.0, y) * (0.65 + n * 0.35));
      } else {
        // Expose craggy black rock ribs cutting through bright glacier snow caps
        const snowMix = smoothstep(13.5, 22.5, y + (n - 0.5) * 11.0 - ridge * 2.1);
        _color.copy(cBasalt).lerp(cSnow, snowMix * 0.92);
      }
      if (dTele < 24 && y > 0.5) {
        const tm = (1 - smoothstep(4, 24, dTele)) * (0.55 + n * 0.3);
        _color.lerp(dTele < 10 ? cRust : cOchre, tm * 0.72);
      }
      if (dPend < 17 && y > -0.2 && y < 6.0) {
        const pm = (1 - smoothstep(2, 17, dPend)) * (0.5 + n * 0.25);
        _color.lerp(cOchre, pm * 0.52);
      }
      this.calderaColorsNatural[i * 3] = _color.r;
      this.calderaColorsNatural[i * 3 + 1] = _color.g;
      this.calderaColorsNatural[i * 3 + 2] = _color.b;

      // 2) Hypsometric relief + crisp contour lines
      if (y < 0) {
        _color.copy(cRelSea).lerp(new THREE.Color('#1d6f8a'), smoothstep(-10, 0, y));
      } else if (y < 6) {
        _color.copy(cRelShore).lerp(cRelMid, smoothstep(0, 6, y));
      } else if (y < 16) {
        _color.copy(cRelMid).lerp(cRelHigh, smoothstep(6, 16, y));
      } else {
        _color.copy(cRelHigh).lerp(cRelPeak, smoothstep(16, 28, y));
      }
      // Subtle contour bands every 2.2 units above & below sea level
      const band = Math.abs(((y / 2.2) % 1 + 1) % 1 - 0.5);
      if (band < 0.055) {
        _color.lerp(cContour, 0.55);
      }
      this.calderaColorsRelief[i * 3] = _color.r;
      this.calderaColorsRelief[i * 3 + 1] = _color.g;
      this.calderaColorsRelief[i * 3 + 2] = _color.b;

      // 3) Underwater bathymetry highlighting submerged volcanic caldera & sill
      if (y < 0) {
        if (y < -4.5) {
          _color.copy(cBatDeep).lerp(cBatMid, smoothstep(-10, -4.5, y));
        } else {
          _color.copy(cBatMid).lerp(cBatShallow, smoothstep(-4.5, 0, y));
        }
        const bBand = Math.abs(((y / 1.5) % 1 + 1) % 1 - 0.5);
        if (bBand < 0.07) _color.lerp(new THREE.Color('#e0f2fe'), 0.42);
      } else {
        _color.copy(cBatLandLow).lerp(cBatLandHigh, smoothstep(0, 24, y));
      }
      this.calderaColorsBathy[i * 3] = _color.r;
      this.calderaColorsBathy[i * 3 + 1] = _color.g;
      this.calderaColorsBathy[i * 3 + 2] = _color.b;
    }

    this.calderaGeo = geo;
    geo.setAttribute('color', new THREE.BufferAttribute(this.calderaColorsNatural.slice(), 3));
    geo.computeVertexNormals();

    this.calderaGrainTex = this.track(makeVolcanicGrainTexture());
    this.calderaGrainTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.calderaMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: this.calderaGrainTex,
        roughness: 0.94,
        metalness: 0.04,
      })
    );

    const mesh = new THREE.Mesh(geo, this.calderaMat);
    mesh.receiveShadow = !this.isSoftwareGl;
    mesh.castShadow = !this.isSoftwareGl;
    this.scene.add(mesh);
  }

  private buildPortFosterWater(): void {
    const coastTex = buildCoastMaskTexture(deceptionHeightAt, 280, 256);
    this.ocean = createPolarOceanShader(3200, coastTex, 280);
    this.scene.add(this.ocean.mesh);
    this.track(this.ocean);
  }

  private buildBasaltBouldersAndFloes(): void {
    // Instanced volcanic basalt boulders scattered naturally along shorelines & craters
    const boulderCount = 96;
    const bGeo = this.track(new THREE.DodecahedronGeometry(1, 0));
    const bMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.92,
        metalness: 0.05,
        flatShading: true,
      })
    );
    const boulders = new THREE.InstancedMesh(bGeo, bMat, boulderCount);
    boulders.castShadow = !this.isSoftwareGl;
    boulders.receiveShadow = !this.isSoftwareGl;

    let placed = 0;
    for (let attempt = 0; attempt < 500 && placed < boulderCount; attempt++) {
      const ang = seededNoise(attempt * 1.13, 0.7) * Math.PI * 2;
      const rad = 43 + seededNoise(attempt * 2.31, 3.1) * 58;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = deceptionHeightAt(x, z);
      if (y < 0.2 || y > 24) continue;
      // Avoid cluttering station helipad or right at Whalers Bay spawn
      if (Math.hypot(x - 34.5, z - 36.5) < 6) continue;
      if (Math.hypot(x + 44, z - 24) < 10) continue;

      const sx = 0.8 + seededNoise(attempt, 9.1) * 2.1;
      const sy = 0.55 + seededNoise(attempt, 4.7) * 1.3;
      const sz = 0.8 + seededNoise(attempt, 2.9) * 1.9;
      _v1.set(x, y + sy * 0.22 - 0.15, z);
      _euler.set(
        seededNoise(attempt, 5.2) * 0.6,
        seededNoise(attempt, 8.8) * Math.PI * 2,
        seededNoise(attempt, 1.4) * 0.6
      );
      _quat.setFromEuler(_euler);
      _scale.set(sx, sy, sz);
      _mat4.compose(_v1, _quat, _scale);
      boulders.setMatrixAt(placed, _mat4);

      const tone = 0.18 + seededNoise(attempt, 7.7) * 0.16;
      const isWarm = Math.hypot(x + 28, z + 48) < 22 || Math.hypot(x - 32, z + 33) < 16;
      _color.setRGB(tone + (isWarm ? 0.14 : 0), tone + (isWarm ? 0.05 : 0), tone * 0.96);
      boulders.setColorAt(placed, _color);
      placed++;
    }
    boulders.count = placed;
    boulders.instanceMatrix.needsUpdate = true;
    if (boulders.instanceColor) boulders.instanceColor.needsUpdate = true;
    boulders.computeBoundingSphere();
    this.scene.add(boulders);

    // Floating glacial brash ice floes drifting in Port Foster & outside Neptune's Bellows
    const floeCount = 34;
    const fGeo = this.track(new THREE.CylinderGeometry(1, 1.18, 0.36, 7));
    const fMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#e5f2fb',
        roughness: 0.45,
        metalness: 0.05,
        flatShading: true,
      })
    );
    const floeMesh = new THREE.InstancedMesh(fGeo, fMat, floeCount);
    floeMesh.frustumCulled = false;
    this.iceFloeMesh = floeMesh;

    for (let i = 0; i < floeCount; i++) {
      const outer = i >= 24;
      const ang = outer
        ? 0.96 + (seededNoise(i, 3.2) - 0.5) * 0.9
        : seededNoise(i, 1.1) * Math.PI * 2;
      const rad = outer
        ? 106 + seededNoise(i, 6.4) * 48
        : 6 + seededNoise(i, 4.9) * 34;
      this.iceFloes.push({
        x: Math.cos(ang) * rad,
        z: Math.sin(ang) * rad,
        y: 0.06,
        rot: seededNoise(i, 8.1) * Math.PI * 2,
        scale: (outer ? 2.4 : 0.9) + seededNoise(i, 2.7) * (outer ? 4.2 : 1.9),
        phase: seededNoise(i, 5.5) * Math.PI * 2,
      });
    }
    this.scene.add(floeMesh);
  }

  private addSteamPlume(x: number, y: number, z: number, count: number, maxRise = 9, baseScale = 2.5): void {
    const tex = this.track(makeSoftSteamTexture());
    const mat = this.track(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const geo = this.track(new THREE.PlaneGeometry(1, 1));
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      this.scene.add(mesh);
      this.steamPlumes.push({
        mesh,
        baseX: x + (Math.random() - 0.5) * 2.4,
        baseY: y,
        baseZ: z + (Math.random() - 0.5) * 2.4,
        phase: Math.random(),
        speed: 0.14 + Math.random() * 0.12,
        maxRise: maxRise + Math.random() * 2.8,
        baseScale: baseScale + Math.random() * 1.1,
        driftX: (Math.random() - 0.5) * 1.6,
        driftZ: -0.6 - Math.random() * 1.1,
      });
    }
  }

  private buildWhalersBay(): void {
    const rustTex = this.track(makeRustCorrugatedTexture());
    rustTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const rustMat = this.track(
      new THREE.MeshStandardMaterial({
        map: rustTex,
        roughness: 0.78,
        metalness: 0.62,
      })
    );
    const ironDarkMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#2c2422',
        roughness: 0.68,
        metalness: 0.78,
      })
    );
    const woodMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#5a4d41',
        roughness: 0.94,
        metalness: 0.04,
      })
    );

    const group = new THREE.Group();
    const baseY = (x: number, z: number) => deceptionHeightAt(x, z);

    // 3 Iconic rusted whale-oil storage tanks (composite multi-part cylindrical tanks + dome roofs + rings + manifold pipe)
    const tankPositions = [
      { x: 40.5, z: 33.5, r: 2.35, h: 4.8 },
      { x: 45.2, z: 31.2, r: 2.0, h: 4.1 },
      { x: 41.2, z: 27.6, r: 1.75, h: 3.7 },
    ];
    for (const tp of tankPositions) {
      const tank = new THREE.Group();
      const gy = baseY(tp.x, tp.z);
      tank.position.set(tp.x, gy - 0.15, tp.z);

      const body = new THREE.Mesh(this.track(new THREE.CylinderGeometry(tp.r, tp.r * 1.02, tp.h, 20)), rustMat);
      body.position.y = tp.h / 2;
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = !this.isSoftwareGl;
      tank.add(body);

      const roof = new THREE.Mesh(this.track(new THREE.ConeGeometry(tp.r * 1.05, 1.05, 20)), ironDarkMat);
      roof.position.y = tp.h + 0.52;
      roof.castShadow = !this.isSoftwareGl;
      tank.add(roof);

      const band = new THREE.Mesh(this.track(new THREE.TorusGeometry(tp.r * 1.01, 0.08, 6, 20)), ironDarkMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = tp.h * 0.52;
      tank.add(band);

      const vent = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.18, 0.2, 0.7, 8)), ironDarkMat);
      vent.position.set(0, tp.h + 1.05, 0);
      tank.add(vent);

      group.add(tank);
    }

    // Overhead connecting rusted pipeline
    const pipe = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.16, 0.16, 7.6, 8)), ironDarkMat);
    pipe.position.set(42.8, baseY(42.8, 32.3) + 2.8, 32.3);
    pipe.rotation.z = Math.PI / 2;
    pipe.rotation.y = 0.42;
    group.add(pipe);

    // Historic collapsed hangar / boiler shed timber ribs
    const hangar = new THREE.Group();
    const hx = 30.8;
    const hz = 31.8;
    hangar.position.set(hx, baseY(hx, hz) - 0.12, hz);
    hangar.rotation.y = 0.65;
    const wall = new THREE.Mesh(this.track(new THREE.BoxGeometry(6.8, 2.2, 0.28)), woodMat);
    wall.position.set(0, 1.1, -2.4);
    wall.castShadow = !this.isSoftwareGl;
    hangar.add(wall);
    for (let i = -3; i <= 3; i++) {
      const post = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.24, 2.9, 0.24)), woodMat);
      post.position.set(i * 1.05, 1.45, -2.2);
      hangar.add(post);

      const rib = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.2, 4.9, 0.2)), woodMat);
      rib.position.set(i * 1.05, 2.35, -0.3);
      rib.rotation.x = 1.24;
      hangar.add(rib);
    }
    group.add(hangar);

    // Whalers cemetery timber crosses on the gravel berm
    for (let i = 0; i < 4; i++) {
      const cx = 36.8 + i * 1.3;
      const cz = 41.2 - i * 0.55;
      const cross = new THREE.Group();
      cross.position.set(cx, baseY(cx, cz) - 0.05, cz);
      const vert = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.14, 1.35, 0.1)), woodMat);
      vert.position.y = 0.68;
      cross.add(vert);
      const bar = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.76, 0.12, 0.1)), woodMat);
      bar.position.y = 1.02;
      cross.add(bar);
      cross.rotation.z = (seededNoise(i, 2.1) - 0.5) * 0.18;
      group.add(cross);
    }

    // Waving Norwegian flag by the 1912 Hektor whaling tanks & UK flag by historic Base B hangar
    this.addWavingFlag(group, 41.2, baseY(41.2, 34.4), 34.4, 'Norway', 8.2, 1.0, 0.4);
    this.addWavingFlag(group, 28.4, baseY(28.4, 33.4), 33.4, 'UK', 7.4, 0.9, 1.8);

    this.scene.add(group);
    // Rising volcanic beach steam right along Whalers Bay black sand
    this.addSteamPlume(31.8, baseY(31.8, 39.2) + 0.3, 39.2, 5, 7.5, 2.4);
  }

  private addWavingFlag(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    country: string,
    mastHeight = 8.5,
    scale = 1.0,
    phase = 0
  ): void {
    const poleMat = this.track(new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.35 }));
    const mast = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.07 * scale, 0.12 * scale, mastHeight, 8)),
      poleMat
    );
    mast.position.set(x, y + mastHeight * 0.5, z);
    parent.add(mast);

    const w = 3.2 * scale;
    const h = 2.0 * scale;
    const flagGeo = this.track(new THREE.PlaneGeometry(w, h, 10, 4));
    const fPos = flagGeo.attributes.position as THREE.BufferAttribute;
    const baseX = new Float32Array(fPos.count);
    const baseZ = new Float32Array(fPos.count);
    for (let i = 0; i < fPos.count; i++) {
      baseX[i] = fPos.getX(i) + w * 0.5;
      fPos.setX(i, baseX[i]);
      baseZ[i] = fPos.getZ(i);
    }
    const tex = this.track(makeFlagTexture(country));
    const mesh = new THREE.Mesh(
      flagGeo,
      this.track(new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.68 }))
    );
    mesh.position.set(x, y + mastHeight - h * 0.58, z);
    parent.add(mesh);
    this.wavingFlags.push({ mesh, baseX, baseZ, width: w, phase });
  }

  private buildDecepcionBase(): void {
    const bx = -44.0;
    const bz = -12.0;
    const gy = deceptionHeightAt(bx, bz);
    const station = new THREE.Group();
    station.position.set(bx, Math.max(0.35, gy - 0.12), bz);
    station.rotation.y = 1.48;

    const orangeMat = this.track(new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.52, metalness: 0.18 }));
    const whiteMat = this.track(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45, metalness: 0.1 }));
    const roofMat = this.track(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.72, metalness: 0.35 }));
    const blueMat = this.track(new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.55, metalness: 0.2 }));

    const cabins = [
      { x: 0, z: 0, w: 6.2, h: 2.4, d: 3.4, mat: orangeMat },
      { x: -5.4, z: 1.4, w: 4.0, h: 2.1, d: 2.8, mat: whiteMat },
      { x: 5.2, z: -0.9, w: 3.6, h: 2.0, d: 2.6, mat: orangeMat },
    ];
    for (const c of cabins) {
      const box = new THREE.Mesh(this.track(new THREE.BoxGeometry(c.w, c.h, c.d)), c.mat);
      box.position.set(c.x, c.h * 0.5 + 0.35, c.z);
      box.castShadow = !this.isSoftwareGl;
      box.receiveShadow = true;
      station.add(box);

      const roof = new THREE.Mesh(this.track(new THREE.BoxGeometry(c.w + 0.25, 0.22, c.d + 0.25)), roofMat);
      roof.position.set(c.x, c.h + 0.42, c.z);
      station.add(roof);
    }

    // Blue fuel barrels & depot platform
    for (let i = 0; i < 4; i++) {
      const drum = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.45, 0.45, 1.15, 10)), blueMat);
      drum.position.set(-2.2 + i * 1.1, 0.58, -3.4);
      station.add(drum);
    }

    // Tall mast with waving Argentine flag
    this.addWavingFlag(station, 1.4, 0, -3.6, 'Argentina', 9.2, 1.0, 2.3);

    this.scene.add(station);
    // Gentle Fumarole Bay beach steam beside Decepción Base
    this.addSteamPlume(bx + 5.8, deceptionHeightAt(bx + 5.8, bz + 2.5) + 0.25, bz + 2.5, 4, 7.2, 2.1);
  }

  private buildGabrielDeCastillaBase(): void {
    const group = new THREE.Group();
    const bx = -44.0;
    const bz = 24.0;
    const gy = deceptionHeightAt(bx, bz);

    const redPanelMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#c8322b', roughness: 0.48, metalness: 0.25 })
    );
    const whiteMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 0.42, metalness: 0.2 })
    );
    const orangeMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.5, metalness: 0.3 })
    );
    const steelMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.38, metalness: 0.85 })
    );
    const winGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#fef08a',
        emissive: '#f59e0b',
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );

    const station = new THREE.Group();
    station.position.set(bx, gy - 0.15, bz);
    station.rotation.y = 0.52;

    // Main elevated red science module on steel stilts
    const mainHall = new THREE.Mesh(this.track(new THREE.BoxGeometry(9.6, 3.0, 4.4)), redPanelMat);
    mainHall.position.y = 2.6;
    mainHall.castShadow = !this.isSoftwareGl;
    mainHall.receiveShadow = !this.isSoftwareGl;
    station.add(mainHall);

    const roofCap = new THREE.Mesh(this.track(new THREE.BoxGeometry(10.0, 0.32, 4.8)), whiteMat);
    roofCap.position.y = 4.25;
    station.add(roofCap);

    // Steel stilts
    for (const sx of [-4.0, -1.4, 1.4, 4.0]) {
      for (const sz of [-1.7, 1.7]) {
        const leg = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.14, 0.18, 1.5, 8)), steelMat);
        leg.position.set(sx, 0.75, sz);
        station.add(leg);
      }
    }

    // Lit observation windows
    for (const wx of [-3.2, -1.1, 1.1, 3.2]) {
      const win = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.1, 0.8, 0.08)), winGlowMat);
      win.position.set(wx, 2.75, 2.23);
      station.add(win);
    }

    // Secondary white lab module
    const lab = new THREE.Mesh(this.track(new THREE.BoxGeometry(4.8, 2.4, 3.6)), whiteMat);
    lab.position.set(-7.6, 2.0, -1.8);
    lab.castShadow = !this.isSoftwareGl;
    station.add(lab);

    // Geodesic white volcanology radome
    const radomeBase = new THREE.Mesh(this.track(new THREE.CylinderGeometry(1.3, 1.6, 1.6, 10)), steelMat);
    radomeBase.position.set(6.8, 0.8, -2.5);
    station.add(radomeBase);
    const radome = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(1.75, 1)), whiteMat);
    radome.position.set(6.8, 2.85, -2.5);
    radome.castShadow = !this.isSoftwareGl;
    station.add(radome);

    // Twin orange fuel tanks
    for (const tz of [-0.6, 1.5]) {
      const ft = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.75, 0.75, 3.0, 14)), orangeMat);
      ft.rotation.z = Math.PI / 2;
      ft.position.set(-6.5, 1.1, tz + 3.2);
      station.add(ft);
    }

    // Painted helipad with H marking
    const padTex = this.track(makeHelipadTexture());
    const pad = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(3.8, 4.1, 0.35, 24)),
      this.track(new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.82 }))
    );
    pad.position.set(6.2, 0.25, 4.6);
    pad.receiveShadow = !this.isSoftwareGl;
    station.add(pad);

    // Comms mast + animated waving Spanish flag
    this.addWavingFlag(station, 0.5, 0, -3.5, 'Spain', 9.5, 1.0, 0.0);

    group.add(station);
    this.scene.add(group);
  }

  private buildPendulumCove(): void {
    const px = 32.0;
    const pz = -33.0;
    const gy = deceptionHeightAt(px, pz);

    // Glowing ochre-sulfur thermal spring pool ring near waterline
    const poolMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#b45309',
        emissive: '#d97706',
        emissiveIntensity: 0.45,
        roughness: 0.35,
      })
    );
    const ring = new THREE.Mesh(this.track(new THREE.TorusGeometry(3.6, 0.45, 8, 24)), poolMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(px - 1.5, Math.max(0.08, gy + 0.05), pz + 1.8);
    this.scene.add(ring);

    // Multiple dense geothermal steam vents rising into cold polar air
    this.addSteamPlume(px - 1.5, gy + 0.2, pz + 1.8, 9, 12.0, 3.0);
    this.addSteamPlume(px + 3.2, deceptionHeightAt(px + 3.2, pz - 2.1) + 0.25, pz - 2.1, 6, 9.5, 2.5);
    this.addSteamPlume(px - 5.4, deceptionHeightAt(px - 5.4, pz + 0.2) + 0.25, pz + 0.2, 5, 8.5, 2.2);

    // Ash-buried twisted remains of Chile's Presidente Pedro Aguirre Cerda Base (1955–1967, HSM-76)
    const ruinMat = this.track(new THREE.MeshStandardMaterial({ color: '#5c4b42', roughness: 0.88, metalness: 0.35 }));
    const rustMat = this.track(new THREE.MeshStandardMaterial({ color: '#7c3f2c', roughness: 0.82, metalness: 0.45 }));
    const ruinPositions = [
      { dx: 4.8, dz: -3.2, w: 3.4, h: 1.4, d: 2.2, rz: 0.16, ry: 0.35 },
      { dx: 7.4, dz: -2.0, w: 2.6, h: 1.1, d: 1.8, rz: -0.22, ry: -0.4 },
      { dx: 2.2, dz: -4.4, w: 2.0, h: 0.9, d: 1.6, rz: 0.08, ry: 0.9 },
    ];
    for (const r of ruinPositions) {
      const m = new THREE.Mesh(this.track(new THREE.BoxGeometry(r.w, r.h, r.d)), ruinMat);
      const ry = deceptionHeightAt(px + r.dx, pz + r.dz);
      m.position.set(px + r.dx, ry + r.h * 0.22, pz + r.dz);
      m.rotation.set(0.06, r.ry, r.rz);
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = true;
      this.scene.add(m);
    }
    // 1829 HMS Chanticleer gravity pendulum stone cairn & survey pole
    const cairnMat = this.track(new THREE.MeshStandardMaterial({ color: '#3b424c', roughness: 0.92 }));
    const cairn = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.45, 0.85, 1.3, 7)), cairnMat);
    const cy = deceptionHeightAt(px - 6.8, pz - 1.6);
    cairn.position.set(px - 6.8, cy + 0.55, pz - 1.6);
    this.scene.add(cairn);
    const pole = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.07, 0.09, 2.8, 6)), rustMat);
    pole.position.set(px - 6.8, cy + 1.9, pz - 1.6);
    this.scene.add(pole);
    // Waving Chilean flag honoring Pedro Aguirre Cerda Base (1955–1967, HSM-76)
    this.addWavingFlag(this.scene, px + 5.6, deceptionHeightAt(px + 5.6, pz - 2.4), pz - 2.4, 'Chile', 8.0, 0.95, 3.7);
  }

  private buildTelefonBayCrater(): void {
    // High-altitude crater fumarole steam vents rising from the 1967–1970 cinder cone
    const tx = -28.0;
    const tz = -48.0;
    const gy = deceptionHeightAt(tx, tz);
    this.addSteamPlume(tx, gy + 0.5, tz, 8, 16.0, 3.8);
    this.addSteamPlume(tx + 4.5, deceptionHeightAt(tx + 4.5, tz - 3.2) + 0.4, tz - 3.2, 4, 11.0, 2.6);

    // Fresh red-ochre scoria cinder boulders & lava bombs scattered across the 1967–1970 rim
    const scoriaMat = this.track(new THREE.MeshStandardMaterial({ color: '#6b3224', roughness: 0.95 }));
    const bGeo = this.track(new THREE.DodecahedronGeometry(0.95, 0));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.3;
      const r = 4.2 + ((i * 37) % 10) * 0.9;
      const bx = tx + Math.cos(a) * r;
      const bz = tz + Math.sin(a) * r * 0.85;
      const by = deceptionHeightAt(bx, bz);
      const b = new THREE.Mesh(bGeo, scoriaMat);
      const sc = 0.55 + ((i * 19) % 10) * 0.1;
      b.scale.set(sc * 1.25, sc * 0.85, sc);
      b.position.set(bx, by + sc * 0.25, bz);
      b.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      this.scene.add(b);
    }
    // Small Norwegian flag marker recalling the 1908 SS Telefon shipwreck
    this.addWavingFlag(this.scene, tx + 6.5, deceptionHeightAt(tx + 6.5, tz + 3.2), tz + 3.2, 'Norway', 7.2, 0.85, 5.1);
  }

  private buildIslandPlane(): void {
    // Compact Antarctic ski-equipped DHC-6 Twin Otter scaled smaller (0.36×) so caldera cliffs & stations feel massive!
    this.twinOtter = buildTwinOtterModel();
    this.twinOtter.root.scale.setScalar(0.36);
    this.twinOtter.root.visible = false;
    this.twinOtter.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = !this.isSoftwareGl;
      }
    });
    this.scene.add(this.twinOtter.root);
  }

  private buildNeptunesBellowsBeacon(): void {
    // Iconic red-and-white maritime daymark tower on the eastern cliff jaw overlooking Bellows Rock
    const x = 51.5;
    const z = 54.0;
    const gy = deceptionHeightAt(x, z);
    const tower = new THREE.Group();
    tower.position.set(x, Math.max(1.2, gy - 0.15), z);

    const redMat = this.track(new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55 }));
    const whiteMat = this.track(new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.55 }));
    const lampMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 1.4 })
    );

    const base = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.95, 1.3, 2.2, 8)), whiteMat);
    base.position.y = 1.1;
    tower.add(base);
    const mid = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.75, 0.95, 2.0, 8)), redMat);
    mid.position.y = 3.2;
    tower.add(mid);
    const top = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.6, 0.75, 1.4, 8)), whiteMat);
    top.position.y = 4.9;
    tower.add(top);
    const lamp = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.38, 12, 10)), lampMat);
    lamp.position.y = 5.95;
    tower.add(lamp);

    this.scene.add(tower);
    // UK flag near the Neptune's Bellows maritime daymark (1829 HMS Chanticleer survey)
    this.addWavingFlag(this.scene, x + 2.8, Math.max(1.2, deceptionHeightAt(x + 2.8, z - 1.8)), z - 1.8, 'UK', 7.4, 0.88, 1.2);
  }

  private buildBailyHeadPenguins(): void {
    const blackMat = this.track(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.72 }));
    const whiteMat = this.track(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 }));
    const beakMat = this.track(new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.55 }));

    const bodyGeo = this.track(new THREE.CapsuleGeometry(0.24, 0.44, 6, 10));
    const bellyGeo = this.track(new THREE.SphereGeometry(0.21, 10, 8));
    const headGeo = this.track(new THREE.SphereGeometry(0.17, 10, 8));
    const beakGeo = this.track(new THREE.ConeGeometry(0.055, 0.16, 6));

    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + seededNoise(i, 1.7) * 0.4;
      const rad = 2.0 + seededNoise(i, 4.4) * 7.8;
      const px = 84 + Math.cos(ang) * rad;
      const pz = 18 + Math.sin(ang) * rad;
      const py = deceptionHeightAt(px, pz);

      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, blackMat);
      body.position.y = 0.46;
      g.add(body);

      const belly = new THREE.Mesh(bellyGeo, whiteMat);
      belly.position.set(0, 0.44, 0.12);
      belly.scale.set(0.85, 1.35, 0.58);
      g.add(belly);

      const head = new THREE.Mesh(headGeo, blackMat);
      head.position.set(0, 0.86, 0.04);
      g.add(head);

      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.84, 0.24);
      g.add(beak);

      g.position.set(px, py, pz);
      g.scale.setScalar(0.95 + seededNoise(i, 6.2) * 0.25);
      this.scene.add(g);

      this.penguins.push({
        group: g,
        baseX: px,
        baseZ: pz,
        phase: seededNoise(i, 3.3) * Math.PI * 2,
        speed: 0.7 + seededNoise(i, 8.9) * 0.7,
        radius: 0.9 + seededNoise(i, 2.2) * 1.6,
      });
    }
  }

  private buildSurveyBeacons(): void {
    const poleMat = this.track(new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.28 }));
    for (const lm of DECEPTION_LANDMARKS) {
      if (!lm.surveyTask) continue;
      const gy = deceptionHeightAt(lm.x, lm.z);
      const group = new THREE.Group();
      group.position.set(lm.x, Math.max(0.25, gy), lm.z);

      // Surveyor tripod legs
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.05, 0.07, 1.9, 6)), poleMat);
        leg.position.set(Math.cos(a) * 0.45, 0.88, Math.sin(a) * 0.45);
        leg.rotation.z = Math.cos(a) * 0.28;
        leg.rotation.x = -Math.sin(a) * 0.28;
        group.add(leg);
      }

      const orbMat = this.track(
        new THREE.MeshStandardMaterial({
          color: '#fbbf24',
          emissive: '#f59e0b',
          emissiveIntensity: 1.5,
          roughness: 0.2,
        })
      );
      const orb = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.46, 0)), orbMat);
      orb.position.y = 2.4;
      group.add(orb);

      const ringMat = this.track(
        new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
        })
      );
      const ring = new THREE.Mesh(this.track(new THREE.RingGeometry(1.1, 1.45, 28)), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.2;
      group.add(ring);

      const beamMat = this.track(
        new THREE.MeshBasicMaterial({
          color: '#fbbf24',
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const beam = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.35, 1.05, 26, 14, 1, true)), beamMat);
      beam.position.y = 13;
      group.add(beam);

      this.scene.add(group);
      this.surveyBeacons.push({
        id: lm.id,
        group,
        ring,
        beam,
        orb,
        completed: false,
        x: lm.x,
        y: Math.max(0.25, gy),
        z: lm.z,
      });
    }
  }

  private buildExplorerAvatar(): void {
    const parkaMat = this.track(new THREE.MeshStandardMaterial({ color: '#e14424', roughness: 0.62 }));
    const pantsMat = this.track(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.76 }));
    const bootMat = this.track(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.42 }));
    const packMat = this.track(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.72 }));
    const visorMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', metalness: 0.85, roughness: 0.12 })
    );
    const helmMat = this.track(new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35 }));

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const torso = new THREE.Group();
    torso.position.y = 1.15;
    const jacket = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.24, 0.46, 6, 12)), parkaMat);
    jacket.castShadow = !this.isSoftwareGl;
    torso.add(jacket);

    // Expedition backpack + radio antenna
    const pack = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.38, 0.48, 0.22)), packMat);
    pack.position.set(0, 0.05, -0.25);
    torso.add(pack);
    const ant = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.015, 0.015, 0.52, 6)), helmMat);
    ant.position.set(0.14, 0.48, -0.28);
    torso.add(ant);
    bodyPivot.add(torso);

    const head = new THREE.Group();
    head.position.set(0, 1.66, 0);
    const helm = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.2, 14, 10)), helmMat);
    helm.castShadow = !this.isSoftwareGl;
    head.add(helm);
    const visor = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.26, 0.11, 0.14)), visorMat);
    visor.position.set(0, 0.01, 0.15);
    head.add(visor);
    bodyPivot.add(head);

    const mkArm = (side: number): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.31, 1.38, 0);
      const sleeve = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.08, 0.46, 4, 8)), parkaMat);
      sleeve.position.y = -0.26;
      arm.add(sleeve);
      const glove = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.085, 8, 8)), bootMat);
      glove.position.y = -0.52;
      arm.add(glove);
      return arm;
    };
    const leftArm = mkArm(-1);
    const rightArm = mkArm(1);
    bodyPivot.add(leftArm, rightArm);

    const mkLeg = (side: number): { hip: THREE.Group; knee: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.13, 0.86, 0);
      const thigh = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.095, 0.34, 4, 8)), pantsMat);
      thigh.position.y = -0.22;
      hip.add(thigh);
      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      const shin = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.082, 0.32, 4, 8)), pantsMat);
      shin.position.y = -0.18;
      knee.add(shin);
      const boot = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.15, 0.14, 0.28)), bootMat);
      boot.position.set(0, -0.38, 0.06);
      knee.add(boot);
      hip.add(knee);
      return { hip, knee };
    };
    const lLeg = mkLeg(-1);
    const rLeg = mkLeg(1);
    bodyPivot.add(lLeg.hip, rLeg.hip);

    this.avatar = {
      root,
      bodyPivot,
      torso,
      head,
      leftArm,
      rightArm,
      leftLeg: lLeg.hip,
      rightLeg: rLeg.hip,
      leftKnee: lLeg.knee,
      rightKnee: rLeg.knee,
    };
    root.position.copy(this.playerPos);
    this.scene.add(root);
  }

  public setAtmosphere(atmo: DeceptionAtmosphere): void {
    this.atmosphere = atmo;
    this.applyAtmosphere(atmo);
    this.emitTelemetry(true);
  }

  public setTopographyMode(mode: DeceptionTopographyMode): void {
    this.topographyMode = mode;
    const colAttr = this.calderaGeo.attributes.color as THREE.BufferAttribute;
    const src =
      mode === 'relief'
        ? this.calderaColorsRelief
        : mode === 'bathymetry'
          ? this.calderaColorsBathy
          : this.calderaColorsNatural;
    (colAttr.array as Float32Array).set(src);
    colAttr.needsUpdate = true;

    this.calderaMat.map = mode === 'natural' ? this.calderaGrainTex : null;
    this.calderaMat.roughness = mode === 'relief' ? 0.78 : mode === 'bathymetry' ? 0.65 : 0.94;
    this.calderaMat.needsUpdate = true;

    // Sync animated ocean transparency & regional Antarctica terrain topography
    if (this.ocean) {
      this.ocean.setTopographyMode(mode);
    }
    if (this.regionTerrain) {
      this.regionTerrain.setTopographyMode(mode, this.reliefScale);
    }
    this.emitTelemetry(true);
  }

  public setReliefScale(scale: number): void {
    this.reliefScale = scale;
    const pos = this.calderaGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const base = this.calderaBaseY[i];
      pos.setY(i, base >= 0 ? base * scale : base * Math.min(1.3, scale));
    }
    pos.needsUpdate = true;
    this.calderaGeo.computeVertexNormals();
    if (this.regionTerrain) {
      this.regionTerrain.setTopographyMode(this.topographyMode, scale);
    }
    this.emitTelemetry(true);
  }

  private applyAtmosphere(atmo: DeceptionAtmosphere): void {
    const newSky = this.track(makeSkyGradientTexture(atmo));
    this.skyMat.map?.dispose();
    this.skyMat.map = newSky;
    this.skyMat.needsUpdate = true;

    if (atmo === 'golden') {
      this.scene.fog = new THREE.FogExp2('#c99d7a', 0.00145);
      this.sunLight.color.set('#ffb86c');
      this.sunLight.intensity = 2.6;
      this.sunLight.position.set(-120, 32, 70);
      this.hemiLight.color.set('#a8c5e5');
      this.hemiLight.groundColor.set('#5a3d2e');
      this.hemiLight.intensity = 0.72;
      this.rimLight.color.set('#fde68a');
      this.rimLight.intensity = 0.85;
      this.ocean?.setAtmosphere('#0b243b', '#2b7388', '#c99d7a', this.sunLight.position, '#ffd199', 0.00145);
      this.thermalGlowLight.intensity = 7.5;
      this.renderer.toneMappingExposure = 1.08;
    } else if (atmo === 'twilight') {
      this.scene.fog = new THREE.FogExp2('#1b2a40', 0.00165);
      this.sunLight.color.set('#93c5fd');
      this.sunLight.intensity = 0.85;
      this.sunLight.position.set(-80, 28, -95);
      this.hemiLight.color.set('#475569');
      this.hemiLight.groundColor.set('#1e1b18');
      this.hemiLight.intensity = 0.62;
      this.rimLight.color.set('#60a5fa');
      this.rimLight.intensity = 0.65;
      this.ocean?.setAtmosphere('#041122', '#0d4a66', '#1b2a40', this.sunLight.position, '#9ec5fe', 0.00165);
      this.thermalGlowLight.intensity = 15.0;
      this.renderer.toneMappingExposure = 1.15;
    } else {
      this.scene.fog = new THREE.FogExp2('#b6cadb', 0.00125);
      this.sunLight.color.set('#fff5e4');
      this.sunLight.intensity = 2.35;
      this.sunLight.position.set(110, 88, 72);
      this.hemiLight.color.set('#d4e8fa');
      this.hemiLight.groundColor.set('#3b3532');
      this.hemiLight.intensity = 0.92;
      this.rimLight.color.set('#9ec5e8');
      this.rimLight.intensity = 0.72;
      this.ocean?.setAtmosphere('#06243e', '#1a7d94', '#b6cadb', this.sunLight.position, '#fff5e0', 0.00125);
      this.thermalGlowLight.intensity = 4.5;
      this.renderer.toneMappingExposure = 1.06;
    }
  }

  private buildNeighboringArchipelago(): void {
    const snowMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#e6eff8', roughness: 0.65, metalness: 0.04, flatShading: true })
    );
    const steelMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4, metalness: 0.75 })
    );
    const padMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.85, metalness: 0.15 })
    );

    // REAL-DATA continuous regional heightfield built from sampleTerrain() polygons:
    // South Shetlands, South Orkneys, Antarctic Peninsula, Anvers Island, Larsen & Filchner-Ronne Ice Shelves!
    this.regionTerrain = buildRealRegionalTerrain(DECEPTION_REGION_PROJ, 1520, 132);
    this.scene.add(this.regionTerrain.mesh);
    this.track(this.regionTerrain);

    // Subtle concentric distance rings around Deception Island
    const ringMat = this.track(
      new THREE.LineBasicMaterial({ color: '#93c5fd', transparent: true, opacity: 0.14 })
    );
    for (const rr of [205, 360, 520]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, 0.75, Math.sin(a) * rr));
      }
      this.scene.add(new THREE.Line(this.track(new THREE.BufferGeometry().setFromPoints(pts)), ringMat));
    }

    const lineMat = this.track(
      new THREE.LineDashedMaterial({
        color: '#7dd3fc',
        transparent: true,
        opacity: 0.24,
        dashSize: 6,
        gapSize: 6,
      })
    );

    // Ground every single real station cleanly ON the continuous real-data landmass/ice shelf!
    for (const ns of DECEPTION_NEIGHBOR_STATIONS) {
      const terrainY = this.regionTerrain.sampleHeightAt(ns.x, ns.z);
      ns.elevY = Math.max(1.2, terrainY);

      const g = new THREE.Group();
      g.position.set(ns.x, ns.elevY, ns.z);

      // Sleek compact foundation pad embedded directly into the real terrain slope (zero grey Monopoly coasters!)
      const padH = terrainY < 1.2 ? 3.2 : 1.8;
      const pad = new THREE.Mesh(this.track(new THREE.BoxGeometry(5.0, padH, 3.6)), padMat);
      pad.position.y = -padH * 0.4;
      g.add(pad);

      // Modular station building
      const accentMat = this.track(
        new THREE.MeshStandardMaterial({
          color: ns.accentHex,
          roughness: 0.42,
          metalness: 0.28,
        })
      );
      const hull = new THREE.Mesh(this.track(new THREE.BoxGeometry(4.2, 2.2, 2.6)), accentMat);
      hull.position.y = 1.1;
      g.add(hull);

      const roof = new THREE.Mesh(this.track(new THREE.BoxGeometry(4.5, 0.35, 2.9)), snowMat);
      roof.position.y = 2.35;
      g.add(roof);

      const mast = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.14, 0.22, 6.2, 6)), steelMat);
      mast.position.set(1.3, 3.1, 0);
      g.add(mast);

      const orbMat = this.track(
        new THREE.MeshStandardMaterial({
          color: ns.accentHex,
          emissive: ns.accentHex,
          emissiveIntensity: 1.4,
          roughness: 0.2,
        })
      );
      const orb = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.95, 10, 8)), orbMat);
      orb.position.set(1.3, 6.6, 0);
      g.add(orb);
      this.neighborBeaconOrbs.push({ mesh: orb, phase: ns.bearingDeg * 0.1 });

      // Subtle vertical locator beam visible when zoomed out
      const beam = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.18, 0.85, 28, 8, 1, true)),
        this.track(
          new THREE.MeshBasicMaterial({
            color: ns.accentHex,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        )
      );
      beam.position.y = 16;
      g.add(beam);

      this.scene.add(g);

      // Hairline distance arc along water from Deception Island toward each island base
      if (ns.id === 'ohridski' || ns.id === 'carlini' || ns.id === 'ohiggins' || ns.id === 'marambio' || ns.id === 'palmer') {
        const pts = [
          new THREE.Vector3(0, 0.45, 0),
          new THREE.Vector3(ns.x * 0.5, 0.45, ns.z * 0.5),
          new THREE.Vector3(ns.x, 0.45, ns.z),
        ];
        const lineGeo = this.track(new THREE.BufferGeometry().setFromPoints(pts));
        const line = new THREE.Line(lineGeo, lineMat);
        line.computeLineDistances();
        this.scene.add(line);
      }
    }
  }

  public setCamMode(mode: DeceptionCamMode): void {
    const prev = this.camMode;
    this.camMode = mode;
    if (mode === 'fpv') {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.15, 0.7);
    } else if (mode === 'behind') {
      this.pitch = -0.18;
    } else if (mode === 'plane' && prev !== 'plane') {
      // Launch low over Port Foster right inside the caldera so the plane & cliffs feel vivid right away
      this.planeAutoCruise = true;
      this.planeTargetLandmark = null;
      this.planeSpeed = 16.0;
      this.planeBank = -0.18;
      this.planePitch = 0;
      this.planeCamDist = this.planeCamTight ? 6.0 : 12.0;
      this.planePos.set(Math.cos(this.planeOrbitAngle) * 34, 11.5, Math.sin(this.planeOrbitAngle) * 34);
      this.planeYaw = Math.atan2(-Math.sin(this.planeOrbitAngle), Math.cos(this.planeOrbitAngle));
      this.twinOtter.root.visible = true;
      this.twinOtter.root.position.copy(this.planePos);
      this.twinOtter.root.rotation.set(0, this.planeYaw, this.planeBank, 'YXZ');
      this.updateCamera(1);
    }
    this.twinOtter.root.visible = mode === 'plane';
    this.emitTelemetry(true);
  }

  public togglePlaneAutoCruise(): void {
    this.planeAutoCruise = !this.planeAutoCruise;
    this.planeTargetLandmark = null;
    this.emitTelemetry(true);
  }

  public togglePlaneCamZoom(): void {
    this.planeCamTight = !this.planeCamTight;
    this.planeCamDist = this.planeCamTight ? 6.0 : 12.0;
    this.emitTelemetry(true);
  }

  public setInput<K extends keyof DeceptionInputState>(key: K, val: boolean): void {
    this.input[key] = val;
  }

  public toggleAudio(): boolean {
    const on = this.audio.toggle();
    this.emitTelemetry(true);
    return on;
  }

  public jumpToLandmark(id: DeceptionLandmarkId, keepDrone = false): void {
    const lm = DECEPTION_LANDMARKS.find((l) => l.id === id);
    if (!lm) return;

    const gy = Math.max(0.28, deceptionHeightAt(lm.x, lm.z));
    this.playerPos.set(lm.x, gy, lm.z);
    this.yaw = lm.spawnYaw;

    if (this.camMode === 'plane') {
      // Bank smoothly right over the selected landmark so you buzz it at low altitude!
      this.planeAutoCruise = false;
      this.planeTargetLandmark = new THREE.Vector3(lm.x, Math.max(9.5, gy + 7.5), lm.z);
    } else if (keepDrone || this.camMode === 'drone') {
      this.droneGoalTarget = new THREE.Vector3(lm.x, gy + 2.5, lm.z);
      this.droneGoalDist = id === 'bellows' ? 42 : 28;
      this.droneGoalPitch = 0.44;
      this.droneGoalYaw = lm.spawnYaw + Math.PI * 0.85;
    } else {
      this.avatar.root.position.copy(this.playerPos);
      this.avatar.root.rotation.y = this.yaw;
      this.updateCamera(1);
    }
    this.emitTelemetry(true);
  }

  public focusWholeCaldera(): void {
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(2, 2, 4);
    this.droneGoalDist = 122;
    this.droneGoalPitch = 0.62;
    this.droneGoalYaw = 0.68;
    this.emitTelemetry(true);
  }

  public focusArchipelagoOverview(): void {
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(38, 6, 85);
    this.droneGoalDist = 610;
    this.droneGoalPitch = 0.78;
    this.droneGoalYaw = 0.12;
    this.emitTelemetry(true);
  }

  public adjustZoom(factor: number): void {
    if (this.camMode !== 'drone') {
      this.camMode = 'drone';
    }
    this.droneGoalDist = null;
    this.droneDist = THREE.MathUtils.clamp(this.droneDist * factor, 14, 780);
    this.emitTelemetry(true);
  }

  public inspectNeighborStation(stationId: string): void {
    const ns = DECEPTION_NEIGHBOR_STATIONS.find((s) => s.id === stationId);
    if (!ns) return;
    this.camMode = 'drone';
    this.droneGoalTarget = new THREE.Vector3(ns.x, ns.elevY + 2, ns.z);
    this.droneGoalDist = 42;
    this.droneGoalPitch = 0.42;
    // Frame the station from the Deception Island side so Deception sits behind/across the water
    this.droneGoalYaw = Math.atan2(-ns.x, -ns.z);
    this.emitTelemetry(true);
  }

  public triggerZoomOutToAtlas(focusStationId?: string): void {
    if (this.zoomOutDispatched) return;
    this.zoomOutDispatched = true;
    const focusSt = focusStationId
      ? DECEPTION_NEIGHBOR_STATIONS.find((s) => s.id === focusStationId)?.station
      : undefined;
    this.callbacks.onZoomOutToAtlas?.({
      lat: focusSt?.lat ?? DECEPTION_ORIGIN_LAT,
      lon: focusSt?.lon ?? DECEPTION_ORIGIN_LON,
      localYaw: this.droneYaw,
      localPitch: this.dronePitch,
      focusStationId: focusStationId ?? 'gabriel-de-castilla',
    });
  }

  public resetSurveys(): void {
    this.completedSet.clear();
    this.justCompletedTitle = null;
    this.justCompletedTimer = 0;
    for (const b of this.surveyBeacons) {
      b.completed = false;
      (b.orb.material as THREE.MeshStandardMaterial).color.set('#fbbf24');
      (b.orb.material as THREE.MeshStandardMaterial).emissive.set('#f59e0b');
      (b.ring.material as THREE.MeshBasicMaterial).color.set('#f59e0b');
      (b.beam.material as THREE.MeshBasicMaterial).color.set('#fbbf24');
    }
    this.emitTelemetry(true);
  }

  public completeActiveNearestSurvey(): void {
    // Allow completing a survey beacon from Drone inspection or right beside it
    let target: SurveyBeacon | null = null;
    let bestD = Infinity;
    for (const b of this.surveyBeacons) {
      if (b.completed) continue;
      const d = Math.hypot(b.x - this.playerPos.x, b.z - this.playerPos.z);
      if (d < bestD) {
        bestD = d;
        target = b;
      }
    }
    if (target) {
      this.completeBeacon(target);
    }
  }

  private completeBeacon(b: SurveyBeacon): void {
    if (b.completed) return;
    b.completed = true;
    this.completedSet.add(b.id);
    (b.orb.material as THREE.MeshStandardMaterial).color.set('#2dd4bf');
    (b.orb.material as THREE.MeshStandardMaterial).emissive.set('#14b8a6');
    (b.ring.material as THREE.MeshBasicMaterial).color.set('#2dd4bf');
    (b.beam.material as THREE.MeshBasicMaterial).color.set('#2dd4bf');

    const lm = DECEPTION_LANDMARKS.find((l) => l.id === b.id);
    this.justCompletedTitle = lm?.title ?? 'Survey Site';
    this.justCompletedTimer = 3.6;

    const allDone = this.completedSet.size >= this.surveyBeacons.length;
    this.audio.playSurveyChime(allDone);
    this.emitTelemetry(true);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.droneGoalTarget = null;
    this.droneGoalDist = null;
    this.droneGoalPitch = null;
    this.droneGoalYaw = null;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.camMode === 'drone') {
      this.droneYaw -= dx * 0.0052;
      this.dronePitch = THREE.MathUtils.clamp(this.dronePitch + dy * 0.0044, 0.14, 1.38);
    } else if (this.camMode === 'plane') {
      // Gently steer yaw & climb/descend when dragging in flight mode
      this.planeAutoCruise = false;
      this.planeTargetLandmark = null;
      this.planeYaw -= dx * 0.0062;
      this.planePos.y = THREE.MathUtils.clamp(this.planePos.y - dy * 0.08, 3.6, 72);
      this.planeBank = THREE.MathUtils.clamp(-dx * 0.028, -0.62, 0.62);
    } else {
      this.yaw -= dx * 0.005;
      const minP = this.camMode === 'fpv' ? -1.18 : -0.68;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0042, minP, 0.72);
    }
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.camMode === 'plane') {
      e.preventDefault();
      this.planeCamDist = THREE.MathUtils.clamp(
        this.planeCamDist * Math.exp(THREE.MathUtils.clamp(e.deltaY, -240, 240) * 0.0014),
        3.6,
        22
      );
      this.planeCamTight = this.planeCamDist < 8.5;
      return;
    }
    if (this.camMode !== 'drone') return;
    e.preventDefault();
    this.droneGoalDist = null;
    // Smooth logarithmic zoom across the entire range: 14 (beach) → 780 (~1/3 of Antarctica)
    const zoomFactor = Math.exp(THREE.MathUtils.clamp(e.deltaY, -240, 240) * 0.00115);
    this.droneDist = THREE.MathUtils.clamp(this.droneDist * zoomFactor, 14, 780);
    this.zoomOutOverScroll = 0;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.forward = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.backward = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.input.sprint = true;
    if (e.code === 'KeyE' || e.code === 'Space') this.input.up = true;
    if (e.code === 'KeyQ' || e.code === 'KeyC') this.input.down = true;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.forward = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.backward = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.input.sprint = false;
    if (e.code === 'KeyE' || e.code === 'Space') this.input.up = false;
    if (e.code === 'KeyQ' || e.code === 'KeyC') this.input.down = false;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl && this.gl2) {
      const fence = this.gl2.fenceSync(this.gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      this.pendingFence = fence;
      this.gl2.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = fence && this.gl2 ? this.gl2.getSyncParameter(fence, this.gl2.SYNC_STATUS) : 1;
        if (st === this.gl2?.UNSIGNALED) {
          this.timeoutId = window.setTimeout(poll, 6);
        } else {
          if (fence && this.gl2) this.gl2.deleteSync(fence);
          this.pendingFence = null;
          this.timeoutId = window.setTimeout(this.tick, 75);
        }
      };
      this.timeoutId = window.setTimeout(poll, 6);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    if (this.justCompletedTimer > 0) {
      this.justCompletedTimer = Math.max(0, this.justCompletedTimer - dt);
      if (this.justCompletedTimer === 0) {
        this.justCompletedTitle = null;
      }
    }

    this.stepMovement(dt);
    this.animateWorld(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    if (now - this.lastTelemetryAt > 95) {
      this.lastTelemetryAt = now;
      this.emitTelemetry(false);
    }
    this.projectPins();
    this.scheduleNext();
  };

  private stepMovement(dt: number): void {
    const f = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0);
    const s = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    if (this.camMode === 'plane') {
      const manualSteer = s !== 0 || f !== 0 || this.input.up || this.input.down;
      if (manualSteer) {
        this.planeAutoCruise = false;
        this.planeTargetLandmark = null;
      }

      if (this.planeTargetLandmark) {
        const dx = this.planeTargetLandmark.x - this.planePos.x;
        const dz = this.planeTargetLandmark.z - this.planePos.z;
        const dist = Math.hypot(dx, dz);
        const goalYaw = Math.atan2(dx, dz);
        const diff = angleDiff(goalYaw, this.planeYaw);
        this.planeYaw += diff * Math.min(1, dt * 2.2);
        this.planeBank = THREE.MathUtils.damp(this.planeBank, THREE.MathUtils.clamp(-diff * 0.9, -0.52, 0.52), 5, dt);
        this.planeSpeed = THREE.MathUtils.damp(this.planeSpeed, 19.0, 2.5, dt);
        this.planePos.y = THREE.MathUtils.damp(this.planePos.y, this.planeTargetLandmark.y, 1.8, dt);
        this.planePos.x += Math.sin(this.planeYaw) * this.planeSpeed * dt;
        this.planePos.z += Math.cos(this.planeYaw) * this.planeSpeed * dt;
        if (dist < 14) {
          this.planeTargetLandmark = null;
          this.planeAutoCruise = true;
          this.planeOrbitAngle = Math.atan2(this.planePos.z, this.planePos.x);
        }
      } else if (this.planeAutoCruise) {
        // Scenic low-altitude figure-ellipse loop skimming over Whalers Bay, Pendulum Cove, Telefon Bay, G. de Castilla & Bellows
        this.planeOrbitAngle -= dt * 0.28;
        const targetX = Math.cos(this.planeOrbitAngle) * 44 + Math.sin(this.planeOrbitAngle * 2) * 8;
        const targetZ = Math.sin(this.planeOrbitAngle) * 44 + Math.cos(this.planeOrbitAngle * 2) * 6;
        const targetY = 12.5 + Math.sin(this.planeOrbitAngle * 3) * 3.8;
        const dx = targetX - this.planePos.x;
        const dz = targetZ - this.planePos.z;
        const goalYaw = Math.atan2(dx, dz);
        const diff = angleDiff(goalYaw, this.planeYaw);
        this.planeYaw += diff * Math.min(1, dt * 3.2);
        this.planeBank = THREE.MathUtils.damp(this.planeBank, THREE.MathUtils.clamp(-diff * 0.85 - 0.22, -0.55, 0.55), 5, dt);
        this.planePitch = THREE.MathUtils.damp(this.planePitch, (targetY - this.planePos.y) * 0.04, 4, dt);
        this.planeSpeed = THREE.MathUtils.damp(this.planeSpeed, 16.5, 2.5, dt);
        this.planePos.x += Math.sin(this.planeYaw) * this.planeSpeed * dt;
        this.planePos.z += Math.cos(this.planeYaw) * this.planeSpeed * dt;
        this.planePos.y = THREE.MathUtils.damp(this.planePos.y, targetY, 2.2, dt);
      } else {
        // Crisp responsive manual piloting
        const targetSpd = THREE.MathUtils.clamp(
          this.planeSpeed + f * 18 * dt,
          9.0,
          this.input.sprint ? 34.0 : 26.0
        );
        this.planeSpeed = THREE.MathUtils.damp(this.planeSpeed, targetSpd, 4, dt);
        this.planeYaw -= s * 1.45 * dt;
        const targetBank = s * 0.58;
        this.planeBank = THREE.MathUtils.damp(this.planeBank, targetBank, 6.5, dt);
        const altInput = (this.input.up ? 1 : 0) - (this.input.down ? 1 : 0);
        this.planePitch = THREE.MathUtils.damp(this.planePitch, -altInput * 0.24, 5, dt);
        this.planePos.x = THREE.MathUtils.clamp(this.planePos.x + Math.sin(this.planeYaw) * this.planeSpeed * dt, -145, 145);
        this.planePos.z = THREE.MathUtils.clamp(this.planePos.z + Math.cos(this.planeYaw) * this.planeSpeed * dt, -145, 145);
        this.planePos.y = THREE.MathUtils.clamp(this.planePos.y + altInput * 12 * dt, 3.6, 72);
      }

      // Live terrain clearance so the Twin Otter always skims dramatically above caldera walls & water
      const floorY = Math.max(0.2, deceptionHeightAt(this.planePos.x, this.planePos.z) * this.reliefScale);
      if (this.planePos.y < floorY + 2.8) {
        this.planePos.y = THREE.MathUtils.damp(this.planePos.y, floorY + 2.8, 12, dt);
      }

      // Spin propellers & animate anti-collision beacon
      this.twinOtter.root.visible = true;
      this.twinOtter.root.position.copy(this.planePos);
      this.twinOtter.root.rotation.set(this.planePitch, this.planeYaw, this.planeBank, 'YXZ');
      this.twinOtter.leftProp.rotation.z += dt * (28 + this.planeSpeed * 1.4);
      this.twinOtter.rightProp.rotation.z -= dt * (28 + this.planeSpeed * 1.4);
      this.twinOtter.beacon.visible = Math.sin(this.elapsed * 9.0) > 0.35;

      // Auto-complete any uncollected survey beacon when buzzing low right over it!
      for (const b of this.surveyBeacons) {
        if (b.completed) continue;
        const d = Math.hypot(b.x - this.planePos.x, b.z - this.planePos.z);
        if (d < 10.5) {
          this.completeBeacon(b);
        }
      }
      return;
    }

    if (this.camMode === 'drone') {
      if (f !== 0 || s !== 0) {
        this.droneGoalTarget = null;
        const speed = (this.input.sprint ? 56 : 30) * dt;
        const fwdX = -Math.sin(this.droneYaw);
        const fwdZ = -Math.cos(this.droneYaw);
        const rightX = Math.cos(this.droneYaw);
        const rightZ = -Math.sin(this.droneYaw);
        this.droneTarget.x = THREE.MathUtils.clamp(
          this.droneTarget.x + (fwdX * f + rightX * s) * speed * (1 + this.droneDist / 260),
          -520,
          520
        );
        this.droneTarget.z = THREE.MathUtils.clamp(
          this.droneTarget.z + (fwdZ * f + rightZ * s) * speed * (1 + this.droneDist / 260),
          -520,
          520
        );
      }
      if (this.droneGoalTarget) {
        this.droneTarget.x = THREE.MathUtils.damp(this.droneTarget.x, this.droneGoalTarget.x, 4.5, dt);
        this.droneTarget.y = THREE.MathUtils.damp(this.droneTarget.y, this.droneGoalTarget.y, 4.5, dt);
        this.droneTarget.z = THREE.MathUtils.damp(this.droneTarget.z, this.droneGoalTarget.z, 4.5, dt);
      }
      if (this.droneGoalDist !== null) {
        this.droneDist = THREE.MathUtils.damp(this.droneDist, this.droneGoalDist, 4.5, dt);
      }
      if (this.droneGoalPitch !== null) {
        this.dronePitch = THREE.MathUtils.damp(this.dronePitch, this.droneGoalPitch, 4.5, dt);
      }
      if (this.droneGoalYaw !== null) {
        const diff = angleDiff(this.droneGoalYaw, this.droneYaw);
        this.droneYaw += diff * (1 - Math.exp(-4.5 * dt));
      }
      return;
    }

    const moving = f !== 0 || s !== 0;
    if (moving) {
      const len = Math.hypot(f, s) || 1;
      const fn = f / len;
      const sn = s / len;
      const speed = this.input.sprint ? 12.0 : 6.4;
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const dx = (sinY * fn - cosY * sn) * speed * dt;
      const dz = (cosY * fn + sinY * sn) * speed * dt;

      const nx = THREE.MathUtils.clamp(this.playerPos.x + dx, -104, 104);
      const nz = THREE.MathUtils.clamp(this.playerPos.z + dz, -104, 104);
      const nh = deceptionHeightAt(nx, nz);

      // Allow wading gently into shallow thermal water up to waist depth (-0.85m), stop at deep bay
      if (nh >= -0.85) {
        this.playerPos.x = nx;
        this.playerPos.z = nz;
      }
      this.walkPhase += dt * (this.input.sprint ? 13 : 8.4);
    }

    const groundY = deceptionHeightAt(this.playerPos.x, this.playerPos.z);
    const targetY = Math.max(-0.35, groundY);
    this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetY, 10, dt);

    // Animate explorer avatar stride
    const stride = moving ? Math.sin(this.walkPhase) * 0.58 : 0;
    this.avatar.root.position.copy(this.playerPos);
    this.avatar.root.rotation.y = this.yaw;
    this.avatar.bodyPivot.position.y = moving ? Math.abs(Math.sin(this.walkPhase)) * 0.08 : 0;
    this.avatar.leftLeg.rotation.x = stride;
    this.avatar.rightLeg.rotation.x = -stride;
    this.avatar.leftKnee.rotation.x = Math.max(0, -stride * 0.7);
    this.avatar.rightKnee.rotation.x = Math.max(0, stride * 0.7);
    this.avatar.leftArm.rotation.x = -stride * 0.8;
    this.avatar.rightArm.rotation.x = stride * 0.8;

    // Auto-complete any uncollected survey beacon when walking inside its ring
    for (const b of this.surveyBeacons) {
      if (b.completed) continue;
      const d = Math.hypot(b.x - this.playerPos.x, b.z - this.playerPos.z);
      if (d < 4.5) {
        this.completeBeacon(b);
      }
    }
  }

  private animateWorld(dt: number): void {
    const t = this.elapsed;

    // Animated Polar Ocean shader (waves, sun glint, shoreline surf & fog sync)
    if (this.ocean) {
      const fd = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0.0012;
      this.ocean.update(t, fd);
    }

    // Floating brash ice floes bobbing gently
    if (this.iceFloeMesh) {
      for (let i = 0; i < this.iceFloes.length; i++) {
        const fl = this.iceFloes[i];
        _v1.set(fl.x, Math.sin(t * 0.9 + fl.phase) * 0.12 + 0.04, fl.z);
        _euler.set(Math.sin(t * 0.6 + fl.phase) * 0.04, fl.rot + t * 0.015, Math.cos(t * 0.5 + fl.phase) * 0.04);
        _quat.setFromEuler(_euler);
        _scale.set(fl.scale, 1, fl.scale * 0.85);
        _mat4.compose(_v1, _quat, _scale);
        this.iceFloeMesh.setMatrixAt(i, _mat4);
      }
      this.iceFloeMesh.instanceMatrix.needsUpdate = true;
    }

    // Waving station & landmark flags across Deception Island
    for (const fl of this.wavingFlags) {
      const fPos = fl.mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fPos.count; i++) {
        const u = fl.baseX[i] / fl.width;
        fPos.setZ(i, fl.baseZ[i] + Math.sin(u * 5.2 - t * 4.8 + fl.phase) * u * 0.32);
      }
      fPos.needsUpdate = true;
    }

    // Rising fumarole & hot-spring steam plumes billboarding smoothly toward camera
    for (const sp of this.steamPlumes) {
      sp.phase = (sp.phase + dt * sp.speed) % 1;
      const p = sp.phase;
      sp.mesh.position.set(
        sp.baseX + sp.driftX * p * 2.4,
        sp.baseY + p * sp.maxRise,
        sp.baseZ + sp.driftZ * p * 2.4
      );
      sp.mesh.quaternion.copy(this.camera.quaternion);
      const s = sp.baseScale * (0.65 + p * 1.9);
      sp.mesh.scale.set(s, s, 1);
    }

    // Rotating survey beacons
    for (const b of this.surveyBeacons) {
      b.orb.rotation.y += dt * 1.6;
      b.orb.position.y = 2.4 + Math.sin(t * 2.4 + b.x) * 0.25;
      const s = 1 + Math.sin(t * 3.0 + b.z) * 0.1;
      b.ring.scale.set(s, s, 1);
    }

    // Subtle vertical float on neighboring archipelago station beacons
    for (const nb of this.neighborBeaconOrbs) {
      nb.mesh.position.y = 6.6 + Math.sin(t * 2.1 + nb.phase) * 0.45;
    }

    // Chinstrap penguins waddling on Baily Head
    for (const p of this.penguins) {
      const a = t * p.speed * 0.45 + p.phase;
      const px = p.baseX + Math.cos(a) * p.radius;
      const pz = p.baseZ + Math.sin(a * 0.8) * p.radius;
      const py = deceptionHeightAt(px, pz);
      p.group.position.set(px, py, pz);
      p.group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a * 0.8));
      p.group.rotation.z = Math.sin(t * 6.5 + p.phase) * 0.11;
    }
  }

  private updateCamera(dt: number): void {
    const k = dt >= 1 ? 1000 : 8.5;

    if (this.camMode === 'plane') {
      // Tight, thrilling low-altitude zoomed-in chase view right behind our agile smaller Twin Otter!
      const dist = this.planeCamDist;
      const lift = this.planeCamTight ? 1.85 : 3.4;
      const camX = this.planePos.x - Math.sin(this.planeYaw) * dist;
      const camZ = this.planePos.z - Math.cos(this.planeYaw) * dist;
      const camGround = Math.max(0.2, deceptionHeightAt(camX, camZ) * this.reliefScale);
      _v2.set(camX, Math.max(camGround + 2.0, this.planePos.y + lift), camZ);
      _v3.set(
        this.planePos.x + Math.sin(this.planeYaw) * 9.5,
        this.planePos.y - 0.65 + this.planePitch * 3.0,
        this.planePos.z + Math.cos(this.planeYaw) * 9.5
      );
      this.avatar.root.visible = true;
    } else if (this.camMode === 'drone') {
      const horiz = Math.cos(this.dronePitch) * this.droneDist;
      _v2.set(
        this.droneTarget.x + Math.sin(this.droneYaw) * horiz,
        Math.max(4.5, this.droneTarget.y + Math.sin(this.dronePitch) * this.droneDist),
        this.droneTarget.z + Math.cos(this.droneYaw) * horiz
      );
      _v3.copy(this.droneTarget);
      this.avatar.root.visible = true;
    } else if (this.camMode === 'fpv') {
      this.avatar.root.visible = true;
      // Show lower body & legs when pitching down, hide head so it never clips camera
      this.avatar.head.visible = false;
      this.avatar.torso.position.set(0, 1.02, -0.14);
      _v2.set(this.playerPos.x, this.playerPos.y + 1.66, this.playerPos.z);
      const cp = Math.cos(this.pitch);
      _v3.set(
        this.playerPos.x + Math.sin(this.yaw) * cp * 8,
        this.playerPos.y + 1.66 + Math.sin(this.pitch) * 8,
        this.playerPos.z + Math.cos(this.yaw) * cp * 8
      );
    } else {
      this.avatar.root.visible = true;
      this.avatar.head.visible = true;
      this.avatar.torso.position.set(0, 1.15, 0);
      const dist = 6.2;
      _v2.set(
        this.playerPos.x - Math.sin(this.yaw) * dist,
        Math.max(deceptionHeightAt(this.playerPos.x, this.playerPos.z) + 1.4, this.playerPos.y + 2.8 - Math.sin(this.pitch) * 2.2),
        this.playerPos.z - Math.cos(this.yaw) * dist
      );
      _v3.set(
        this.playerPos.x + Math.sin(this.yaw) * 4.5,
        this.playerPos.y + 1.45 + Math.sin(this.pitch) * 3.0,
        this.playerPos.z + Math.cos(this.yaw) * 4.5
      );
    }

    if (dt >= 1) {
      this.camPosSmooth.copy(_v2);
      this.camLookSmooth.copy(_v3);
    } else {
      this.camPosSmooth.x = THREE.MathUtils.damp(this.camPosSmooth.x, _v2.x, k, dt);
      this.camPosSmooth.y = THREE.MathUtils.damp(this.camPosSmooth.y, _v2.y, k, dt);
      this.camPosSmooth.z = THREE.MathUtils.damp(this.camPosSmooth.z, _v2.z, k, dt);
      this.camLookSmooth.x = THREE.MathUtils.damp(this.camLookSmooth.x, _v3.x, k, dt);
      this.camLookSmooth.y = THREE.MathUtils.damp(this.camLookSmooth.y, _v3.y, k, dt);
      this.camLookSmooth.z = THREE.MathUtils.damp(this.camLookSmooth.z, _v3.z, k, dt);
    }

    this.camera.position.copy(this.camPosSmooth);
    this.camera.lookAt(this.camLookSmooth);

    // Dynamic altitude-responsive fog: atmospheric up close, crystal-clear across ~1/3 Antarctica when zoomed out
    if (this.scene.fog instanceof THREE.FogExp2) {
      const baseFog = this.atmosphere === 'twilight' ? 0.0017 : this.atmosphere === 'golden' ? 0.0015 : 0.00135;
      const altFade = this.camMode === 'drone' ? THREE.MathUtils.clamp((this.droneDist - 90) / 520, 0, 1) : 0;
      this.scene.fog.density = THREE.MathUtils.lerp(baseFog, 0.00028, altFade);
    }
  }

  private projectPins(): void {
    if (!this.callbacks.onPins) return;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const pins: ProjectedDeceptionPin[] = [];

    for (const lm of DECEPTION_LANDMARKS) {
      const gy = Math.max(0.5, deceptionHeightAt(lm.x, lm.z));
      _proj.set(lm.x, gy + (this.camMode === 'drone' ? 7.2 : 5.0), lm.z);
      _proj.project(this.camera);
      const visible = _proj.z > -1 && _proj.z < 1 && Math.abs(_proj.x) <= 0.98 && Math.abs(_proj.y) <= 0.94;
      const distKm = (Math.hypot(lm.x - this.playerPos.x, lm.z - this.playerPos.z) * DECEPTION_SCALE_M_PER_UNIT) / 1000;
      pins.push({
        id: lm.id,
        shortLabel: lm.shortLabel,
        country: lm.country,
        realElevationM: lm.realElevationM,
        yearBuilt: lm.yearBuilt,
        x: (_proj.x * 0.5 + 0.5) * w,
        y: (-_proj.y * 0.5 + 0.5) * h,
        distKm,
        completed: this.completedSet.has(lm.id),
        isActive: !this.completedSet.has(lm.id) && lm.surveyTask,
        surveyTask: lm.surveyTask,
        visible: this.camMode === 'drone' || this.camMode === 'plane' ? visible : visible && distKm < 5.5,
      });
    }
    this.callbacks.onPins(pins);

    if (this.callbacks.onNeighborPins) {
      const nPins: ProjectedNeighborPin[] = [];
      for (const ns of DECEPTION_NEIGHBOR_STATIONS) {
        _proj.set(ns.x, ns.elevY + 8.5, ns.z);
        _proj.project(this.camera);
        const showDist =
          this.camMode === 'plane'
            ? ns.distanceKm <= 280
            : ns.distanceKm > 280
              ? this.droneDist > 260
              : this.droneDist > 75;
        const visible =
          (this.camMode === 'drone' || this.camMode === 'plane') &&
          showDist &&
          _proj.z > -1 &&
          _proj.z < 1 &&
          Math.abs(_proj.x) <= 0.96 &&
          Math.abs(_proj.y) <= 0.92;
        nPins.push({
          id: ns.id,
          shortName: ns.station.shortName,
          distanceKm: Math.round(ns.distanceKm),
          islandGroup: ns.islandGroup,
          x: (_proj.x * 0.5 + 0.5) * w,
          y: (-_proj.y * 0.5 + 0.5) * h,
          visible,
        });
      }
      this.callbacks.onNeighborPins(nPins);
    }
  }

  private emitTelemetry(force: boolean): void {
    if (!this.callbacks.onTelemetry) return;
    let nearest: DeceptionLandmarkDef = DECEPTION_LANDMARKS[0];
    let nearestD = Infinity;
    let activeObj: DeceptionLandmarkDef | null = null;
    let activeD = Infinity;

    for (const lm of DECEPTION_LANDMARKS) {
      const d = Math.hypot(lm.x - this.playerPos.x, lm.z - this.playerPos.z);
      if (d < nearestD) {
        nearestD = d;
        nearest = lm;
      }
      if (lm.surveyTask && !this.completedSet.has(lm.id) && d < activeD) {
        activeD = d;
        activeObj = lm;
      }
    }

    const activeBearing = activeObj
      ? ((Math.atan2(activeObj.x - this.playerPos.x, -(activeObj.z - this.playerPos.z)) * 180) / Math.PI + 360) % 360
      : 0;
    const compassDeg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const surveysTotal = this.surveyBeacons.length;
    const surveysDone = this.completedSet.size;

    if (!force && this.disposed) return;

    const zoomOutProgress = THREE.MathUtils.clamp((this.droneDist - 14) / (780 - 14), 0, 1);

    this.callbacks.onTelemetry({
      camMode: this.camMode,
      atmosphere: this.atmosphere,
      topographyMode: this.topographyMode,
      reliefScale: this.reliefScale,
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      groundElevM: Math.round(Math.max(0, deceptionHeightAt(this.playerPos.x, this.playerPos.z) * 4.2)),
      compassDeg: Math.round(compassDeg),
      droneDist: Math.round(this.droneDist),
      zoomOutProgress,
      nearestLandmark: nearest.id,
      activeObjectiveId: activeObj?.id ?? null,
      activeObjectiveDistKm: activeObj ? (activeD * DECEPTION_SCALE_M_PER_UNIT) / 1000 : 0,
      activeObjectiveBearingDeg: Math.round(activeBearing),
      completedIds: Array.from(this.completedSet),
      surveysDone,
      surveysTotal,
      justCompletedTitle: this.justCompletedTitle,
      allComplete: surveysDone >= surveysTotal && surveysTotal > 0,
      soundEnabled: this.audio.isEnabled(),
      planeAltM: Math.round(Math.max(0, this.planePos.y * 12)),
      planeSpeedKt: Math.round(this.planeSpeed * 4.2),
      planeHeadingDeg: Math.round(((this.planeYaw * 180) / Math.PI + 360) % 360),
      planeAutoCruise: this.planeAutoCruise,
      planeCamTight: this.planeCamTight,
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    if (this.pendingFence && this.gl2) {
      this.gl2.deleteSync(this.pendingFence);
      this.pendingFence = null;
    }

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    if (this.twinOtter) {
      this.twinOtter.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.pmremTarget.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
