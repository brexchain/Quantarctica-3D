export type AlpineBiome =
  | 'nunatak'
  | 'volcanic'
  | 'alpine-granite'
  | 'coastal-shelf'
  | 'polar-aurora';

export interface AlpineTrackSpec {
  id: string;
  chapter: number;
  codename: string;
  name: string;
  stationId: string;
  stationName: string;
  country: string;
  sectorLabel: string;
  summitLat: number;
  summitLon: number;
  summitElevM: number;
  dropLat: number;
  dropLon: number;
  dropElevM: number;
  lengthM: number;
  verticalDropM: number;
  targetParSec: number;
  difficulty: 'Blue' | 'Black Diamond' | 'Expert Wingsuit';
  biome: AlpineBiome;
  curviness: number;
  canyonWidthM: number;
  cliffDropCount: 1 | 2;
  summary: string;
  storyIntro: string;
  storyMidpoint: string;
  storyFinish: string;
}

export interface AlpineTrackRecord {
  completed: boolean;
  bestTimeSec: number;
  topSpeedKmh: number;
  bestScore: number;
}

export const ALPINE_TRACKS: AlpineTrackSpec[] = [
  {
    id: 'jutulsessen-troll',
    chapter: 1,
    codename: 'CH 01 · FIRST LIGHT',
    name: 'Jutulsessen Summit Chute',
    stationId: 'troll',
    stationName: 'Troll Station',
    country: 'Norway',
    sectorLabel: 'Dronning Maud Land',
    summitLat: -71.88,
    summitLon: 2.58,
    summitElevM: 2370,
    dropLat: -72.01,
    dropLon: 2.53,
    dropElevM: 1270,
    lengthM: 2250,
    verticalDropM: 760,
    targetParSec: 56,
    difficulty: 'Black Diamond',
    biome: 'nunatak',
    curviness: 1.0,
    canyonWidthM: 34,
    cliffDropCount: 2,
    summary:
      'Straight-down granite nunatak couloir plunging past gneiss spires to Troll Station & blue-ice runway.',
    storyIntro:
      'Operation Deep Ice begins above Jutulsessen: an anomalous magnetic ping was logged along the old 1957 Dronning Maud traverse.',
    storyMidpoint:
      'Troll Tower reports clear katabatic flow in the lower couloir—deploy wingsuit off the granite lip to clear the rock narrows.',
    storyFinish:
      'Touchdown at Troll apron! Relay telemetry locked; Twin Otter awaits to ferry us west toward Princess Elisabeth.',
  },
  {
    id: 'sor-rondane-elisabeth',
    chapter: 2,
    codename: 'CH 02 · ZERO CARBON',
    name: 'Sør Rondane Granite Spine',
    stationId: 'princess-elisabeth',
    stationName: 'Princess Elisabeth',
    country: 'Belgium',
    sectorLabel: 'Utsteinen Nunatak',
    summitLat: -71.91,
    summitLon: 23.42,
    summitElevM: 2180,
    dropLat: -71.95,
    dropLon: 23.35,
    dropElevM: 1382,
    lengthM: 2100,
    verticalDropM: 640,
    targetParSec: 52,
    difficulty: 'Blue',
    biome: 'alpine-granite',
    curviness: 1.15,
    canyonWidthM: 38,
    cliffDropCount: 1,
    summary:
      'Carve sweeping high-speed S-bends off Utsteinen Ridge straight to Belgium’s aerodynamic zero-emission base.',
    storyIntro:
      'Utsteinen’s wind turbines are spinning hard. Ski the upper ridge slalom to align the western repeater mast.',
    storyMidpoint:
      'Granite spires closing in—hug the windward snow berm for maximum proximity line.',
    storyFinish:
      'Wind grid stabilized at Princess Elisabeth. Heading coastward toward the Brunt Ice Shelf colonies.',
  },
  {
    id: 'brunt-halley',
    chapter: 3,
    codename: 'CH 03 · EMPEROR LINE',
    name: 'Brunt Shelf & Creek Plunge',
    stationId: 'halley',
    stationName: 'Halley VI',
    country: 'UK',
    sectorLabel: 'Weddell Sea Margin',
    summitLat: -75.54,
    summitLon: -26.4,
    summitElevM: 610,
    dropLat: -75.58,
    dropLon: -26.66,
    dropElevM: 32,
    lengthM: 2150,
    verticalDropM: 520,
    targetParSec: 54,
    difficulty: 'Blue',
    biome: 'coastal-shelf',
    curviness: 0.9,
    canyonWidthM: 42,
    cliffDropCount: 1,
    summary:
      'Fast glacial pressure-ridge drop overlooking Halley VI’s ski-mounted blue pods and Emperor penguin sidelines.',
    storyIntro:
      'Calving fractures along Brunt Ice Shelf cut off the coastal weather buoy—ride the shelf slope straight down to Halley VI.',
    storyMidpoint:
      'Emperor penguin colony sighted along the starboard snow berm—keep your carve clean and respect their corridor.',
    storyFinish:
      'Arrived beside Halley VI hydraulic legs with full sea-ice crack logs intact.',
  },
  {
    id: 'ekstrom-neumayer',
    chapter: 4,
    codename: 'CH 04 · ATKA FLATS',
    name: 'Ekström Icefall Approach',
    stationId: 'neumayer',
    stationName: 'Neumayer III',
    country: 'Germany',
    sectorLabel: 'Atka Bay · Queen Maud',
    summitLat: -70.61,
    summitLon: -8.12,
    summitElevM: 580,
    dropLat: -70.67,
    dropLon: -8.27,
    dropElevM: 43,
    lengthM: 2050,
    verticalDropM: 490,
    targetParSec: 50,
    difficulty: 'Blue',
    biome: 'coastal-shelf',
    curviness: 1.05,
    canyonWidthM: 40,
    cliffDropCount: 1,
    summary:
      'Drop down wind-rippled sastrugi terraces and jump over pressure troughs toward Neumayer’s subsurface garage ramp.',
    storyIntro:
      'Subsurface radar beneath Atka Bay spotted an unexpected melt channel. Run the fast-ice edge down to Neumayer III.',
    storyMidpoint:
      'Snowcat convoy sighted moving up the lower service lane—skim past the penguin rookery on your right.',
    storyFinish:
      'Neumayer’s elevated deck overhead! Next leg crosses the Transantarctic arc to Ross Island.',
  },
  {
    id: 'erebus-mcmurdo',
    chapter: 5,
    codename: 'CH 05 · VOLCANIC RIM',
    name: 'Mount Erebus Caldera Drop',
    stationId: 'mcmurdo',
    stationName: 'McMurdo Station',
    country: 'USA',
    sectorLabel: 'Ross Island',
    summitLat: -77.53,
    summitLon: 167.15,
    summitElevM: 3794,
    dropLat: -77.85,
    dropLon: 166.67,
    dropElevM: 28,
    lengthM: 2450,
    verticalDropM: 910,
    targetParSec: 60,
    difficulty: 'Expert Wingsuit',
    biome: 'volcanic',
    curviness: 1.08,
    canyonWidthM: 32,
    cliffDropCount: 2,
    summary:
      'Plunge off Earth’s southernmost active volcano across dark basalt lava ridges straight into McMurdo Sound.',
    storyIntro:
      'Geothermal sensors on Erebus crater rim spiked overnight—ski the black scoria ridge and wingsuit over Fang Glacier.',
    storyMidpoint:
      'Volcanic basalt cliffs narrowing fast—drop nose in wingsuit to thread the steam-vent rings.',
    storyFinish:
      'Cleared Observation Hill into McMurdo harbor! Scott’s old Hut Point beacons glow along the cove.',
  },
  {
    id: 'obhill-scott',
    chapter: 6,
    codename: 'CH 06 · PRAM POINT',
    name: 'Observation Hill Express',
    stationId: 'scott-base',
    stationName: 'Scott Base',
    country: 'New Zealand',
    sectorLabel: 'Ross Island · Kiwi Ridge',
    summitLat: -77.82,
    summitLon: 166.72,
    summitElevM: 760,
    dropLat: -77.85,
    dropLon: 166.76,
    dropElevM: 15,
    lengthM: 2050,
    verticalDropM: 540,
    targetParSec: 51,
    difficulty: 'Black Diamond',
    biome: 'volcanic',
    curviness: 1.22,
    canyonWidthM: 33,
    cliffDropCount: 1,
    summary:
      'Whip through sharp basalt turns beside McMurdo Sound’s seal haul-outs to Scott Base’s Kiwi-green buildings.',
    storyIntro:
      'High-speed courier dash from Castle Rock down Observation Hill to deliver Ross Sea tide cores to Scott Base.',
    storyMidpoint:
      'Weddell seals sunning near the Erebus Bay ice crack—air-gap over the pressure lip!',
    storyFinish:
      'Samples delivered to Scott Base labs. Next flight climbs straight up Beardmore Glacier toward 90°S.',
  },
  {
    id: 'beardmore-southpole',
    chapter: 7,
    codename: 'CH 07 · POLAR TWILIGHT',
    name: 'Beardmore Polar Icefall',
    stationId: 'south-pole',
    stationName: 'Amundsen-Scott',
    country: 'USA',
    sectorLabel: 'Geographic South Pole · 90°S',
    summitLat: -85.1,
    summitLon: 170.0,
    summitElevM: 3420,
    dropLat: -89.99,
    dropLon: 0.0,
    dropElevM: 2835,
    lengthM: 2300,
    verticalDropM: 680,
    targetParSec: 57,
    difficulty: 'Black Diamond',
    biome: 'polar-aurora',
    curviness: 0.85,
    canyonWidthM: 36,
    cliffDropCount: 2,
    summary:
      'Surreal aurora-lit twilight descent down blue glacial steps straight toward the ceremonial 90°S South Pole marker.',
    storyIntro:
      'Every meridian converges ahead. Drop into the Beardmore twilight under rippling green Aurora Australis curtains.',
    storyMidpoint:
      'You are crossing Scott’s 1912 fossil-rock cairn—flare your wingsuit low over the wind-scoured blue ice.',
    storyFinish:
      'Touchdown at 90°S! Dark Sector telescope array confirms the anomalous deep-ice pulse stems from Dome C & Vinson.',
  },
  {
    id: 'domec-concordia',
    chapter: 8,
    codename: 'CH 08 · 800 KYR BOWL',
    name: 'Dome Charlie Sastrugi Run',
    stationId: 'concordia',
    stationName: 'Concordia Station',
    country: 'France / Italy',
    sectorLabel: 'East Antarctic Plateau',
    summitLat: -74.98,
    summitLon: 123.5,
    summitElevM: 3780,
    dropLat: -75.1,
    dropLon: 123.35,
    dropElevM: 3233,
    lengthM: 2150,
    verticalDropM: 580,
    targetParSec: 53,
    difficulty: 'Blue',
    biome: 'nunatak',
    curviness: 0.95,
    canyonWidthM: 40,
    cliffDropCount: 1,
    summary:
      'High-plateau crisp powder run sweeping over buried subglacial Lake Concordia straight to Concordia’s twin towers.',
    storyIntro:
      'At −48°C on the plateau roof, ice crystals sing like glass. Follow the EPICA core flags straight into Concordia.',
    storyMidpoint:
      'Subglacial lake radar array directly below your skis—3,900 meters beneath solid ancient ice.',
    storyFinish:
      'Twin towers reached! French-Italian glaciologists upload Dome C atmospheric logs to your wrist beacon.',
  },
  {
    id: 'lambert-mawson',
    chapter: 9,
    codename: 'CH 09 · KATABATIC CANYON',
    name: 'Framnes Peaks to Mawson',
    stationId: 'mawson',
    stationName: 'Mawson Station',
    country: 'Australia',
    sectorLabel: 'Mac. Robertson Land',
    summitLat: -67.74,
    summitLon: 62.9,
    summitElevM: 1420,
    dropLat: -67.6,
    dropLon: 62.87,
    dropElevM: 15,
    lengthM: 2280,
    verticalDropM: 790,
    targetParSec: 56,
    difficulty: 'Expert Wingsuit',
    biome: 'alpine-granite',
    curviness: 1.18,
    canyonWidthM: 30,
    cliffDropCount: 2,
    summary:
      'Razor-sharp Framnes granite pinnacles funnel katabatic gales straight down into Horseshoe Harbour & Mawson.',
    storyIntro:
      'Katabatic gusts screaming down the Framnes Range! Thread the needle between twin dark rock needles.',
    storyMidpoint:
      'Extreme cliff proximity ahead—stay within 12 meters of the east wall for maximum wingsuit lift.',
    storyFinish:
      'Horseshoe Harbour cleared! Australian meteorologists redirect our Twin Otter across West Antarctica to Vinson.',
  },
  {
    id: 'vinson-union',
    chapter: 10,
    codename: 'CH 10 · ROOF OF ANTARCTICA',
    name: 'Vinson Massif Mega-Chute',
    stationId: 'union-glacier',
    stationName: 'Union Glacier',
    country: 'Chile / Expedition',
    sectorLabel: 'Sentinel Range · Ellsworth Mts',
    summitLat: -78.52,
    summitLon: -85.62,
    summitElevM: 4892,
    dropLat: -79.77,
    dropLon: -83.26,
    dropElevM: 700,
    lengthM: 2480,
    verticalDropM: 940,
    targetParSec: 62,
    difficulty: 'Expert Wingsuit',
    biome: 'alpine-granite',
    curviness: 1.1,
    canyonWidthM: 31,
    cliffDropCount: 2,
    summary:
      'Antarctica’s tallest mountain! Massive dual cliff drops engineered for 200+ km/h close-wall wingsuit dives.',
    storyIntro:
      'Drop-in from 4,892 m on the roof of Antarctica. The Sentinel Range shears vertically into Nimitz Glacier below.',
    storyMidpoint:
      'Massive vertical drop—snap the wingsuit open and dive down the icefall couloir inches off the cliff ribs.',
    storyFinish:
      'Touchdown on Union Glacier’s blue-ice runway! Recovering the final black-box relay capsule before hitting the Peninsula.',
  },
  {
    id: 'seymour-marambio',
    chapter: 11,
    codename: 'CH 11 · MESETA EDGE',
    name: 'Meseta Plateau Plunge',
    stationId: 'marambio',
    stationName: 'Marambio',
    country: 'Argentina',
    sectorLabel: 'Seymour Island · Peninsula',
    summitLat: -64.22,
    summitLon: -56.6,
    summitElevM: 680,
    dropLat: -64.24,
    dropLon: -56.63,
    dropElevM: 198,
    lengthM: 2100,
    verticalDropM: 540,
    targetParSec: 52,
    difficulty: 'Black Diamond',
    biome: 'nunatak',
    curviness: 1.14,
    canyonWidthM: 35,
    cliffDropCount: 1,
    summary:
      'Fossil-rich coastal cliff plateau dropping fast past Adélie mega-colonies toward Marambio’s tabletop runway.',
    storyIntro:
      'Sea-fog rolling off the Weddell Sea—beat the visibility drop down Seymour Island’s sandstone ridge.',
    storyMidpoint:
      'Huge Adélie penguin groups cheering along the coastal flats below—time your kicker jump cleanly.',
    storyFinish:
      'Touchdown at Marambio tabletop! One final spine stands between us and the Peninsula finish.',
  },
  {
    id: 'francais-palmer',
    chapter: 12,
    codename: 'CH 12 · FINAL COVE',
    name: 'Mount Français Ocean Spine',
    stationId: 'palmer',
    stationName: 'Palmer Station',
    country: 'USA',
    sectorLabel: 'Anvers Island · Peninsula Finale',
    summitLat: -64.63,
    summitLon: -63.45,
    summitElevM: 2760,
    dropLat: -64.77,
    dropLon: -64.05,
    dropElevM: 15,
    lengthM: 2420,
    verticalDropM: 880,
    targetParSec: 60,
    difficulty: 'Expert Wingsuit',
    biome: 'alpine-granite',
    curviness: 1.12,
    canyonWidthM: 32,
    cliffDropCount: 2,
    summary:
      'Grand finale ridge plunging from glaciated Anvers Island peaks straight over Arthur Harbor to Palmer Station.',
    storyIntro:
      'Final chapter of Operation Deep Ice: ski Mount Français’ knife-edge spine and bring the continent’s climate key to Palmer.',
    storyMidpoint:
      'Open Gerlache Strait glinting ahead—thread the final granite arch in full wingsuit dive!',
    storyFinish:
      'Continent traversed from Troll to Palmer! Operation Deep Ice archive synchronized across all Antarctic sectors.',
  },
];

const STORAGE_KEY = 'quantarctica_alpine_campaign_v1';

export function loadAlpineProgress(): Record<string, AlpineTrackRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, AlpineTrackRecord>;
  } catch {
    return {};
  }
}

export function saveAlpineRunResult(
  trackId: string,
  timeSec: number,
  topSpeedKmh: number,
  score: number
): Record<string, AlpineTrackRecord> {
  const prev = loadAlpineProgress();
  const existing = prev[trackId];
  const next: Record<string, AlpineTrackRecord> = {
    ...prev,
    [trackId]: {
      completed: true,
      bestTimeSec: existing ? Math.min(existing.bestTimeSec, timeSec) : timeSec,
      topSpeedKmh: existing ? Math.max(existing.topSpeedKmh, topSpeedKmh) : topSpeedKmh,
      bestScore: existing ? Math.max(existing.bestScore, score) : score,
    },
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota failures
  }
  return next;
}
