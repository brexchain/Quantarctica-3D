/**
 * Grounded Antarctic educational content: live webcam stations, penguin species guide,
 * Scott vs Amundsen 1911-1912 South Pole expedition comparison, and cosmic speed math.
 */

export const LIVE_CAM_STATION_IDS = new Set([
  'south-pole',
  'mcmurdo',
  'scott-base',
  'neumayer',
  'rothera',
  'halley',
  'mawson',
  'casey',
  'davis',
  'syowa',
  'dumont',
  'palmer',
  'troll',
  'concordia',
  'marambio',
  'union-glacier',
]);

export interface PenguinSpeciesInfo {
  id: 'emperor' | 'adelie' | 'chinstrap';
  name: string;
  heightCm: string;
  weightKg: string;
  breeding: string;
  idMark: string;
  fact: string;
  accent: string;
}

export const PENGUIN_SPECIES: PenguinSpeciesInfo[] = [
  {
    id: 'emperor',
    name: 'Emperor',
    heightCm: '110–130 cm',
    weightKg: '23–45 kg',
    breeding: 'Antarctic Winter (on sea ice)',
    idMark: 'Golden orange ear & neck patch',
    fact: 'Largest penguin; dives to 560 m and holds breath 20+ min while males balance one egg in −40°C blizzards.',
    accent: '#f59e0b',
  },
  {
    id: 'adelie',
    name: 'Adélie',
    heightCm: '65–75 cm',
    weightKg: '4–6 kg',
    breeding: 'Antarctic Summer (pebble nests)',
    idMark: 'Crisp white ring around black eye',
    fact: 'Classic tuxedo swimmer; males gift smooth pebbles to mates and gather in mega-colonies like Danger Islands (~750k pairs).',
    accent: '#38bdf8',
  },
  {
    id: 'chinstrap',
    name: 'Chinstrap',
    heightCm: '68–76 cm',
    weightKg: '3.5–5.5 kg',
    breeding: 'Summer (volcanic rocky shores)',
    idMark: 'Thin black line under white chin',
    fact: 'Boldest climber of the Antarctic Peninsula, taking thousands of tiny 4-second micro-naps per day to guard chicks.',
    accent: '#a78bfa',
  },
];

export const SCOTT_AMUNDSEN_STORY = {
  title: 'Race to the South Pole (1911–1912)',
  subtitle: 'Two expeditions, opposite strategies, 34 days apart',
  teams: [
    {
      name: 'Roald Amundsen (Norway)',
      date: 'Reached Pole: Dec 14, 1911',
      base: 'Bay of Whales (Ross Ice Shelf)',
      route: 'Axel Heiberg Glacier (~2,980 km round trip)',
      transport: '52 Greenland sled dogs & skis',
      outcome: 'All 5 men returned safely in Jan 1912 (99 days).',
      keyTip: 'Relied on Inuit fur clothing, dogsled supply depots marked with black flags, and brisk ski pace.',
      accent: '#34d399',
    },
    {
      name: 'Robert Falcon Scott (UK)',
      date: 'Reached Pole: Jan 17, 1912',
      base: 'Cape Evans / McMurdo Sound',
      route: 'Beardmore Glacier (~2,840 km round trip)',
      transport: 'Man-hauling, Siberian ponies & early motor sledges',
      outcome: 'Found Norway’s tent already there; perished in a blizzard 18 km short of One Ton Depot.',
      keyTip: 'Carried 16 kg of fossil rock specimens to the end — proving Antarctic forests existed 250M yrs ago.',
      accent: '#fb923c',
    },
  ],
};

export interface RingSpeedInfo {
  label: string;
  latDeg: number;
  kmh: number;
  mph: number;
  kmPerMin: number;
  kmPerSec: number;
  miPerSec: number;
}

const EARTH_RADIUS_KM = 6378.137;
const SIDEREAL_HR = 23.9344696;
const KM_TO_MI = 0.621371;

export function getLatitudeRingSpeed(label: string, latDeg: number): RingSpeedInfo {
  const r = EARTH_RADIUS_KM * Math.cos((Math.abs(latDeg) * Math.PI) / 180);
  const circKm = 2 * Math.PI * r;
  const kmh = circKm / SIDEREAL_HR;
  const mph = kmh * KM_TO_MI;
  const kmPerMin = kmh / 60;
  const kmPerSec = kmh / 3600;
  return {
    label,
    latDeg,
    kmh,
    mph,
    kmPerMin,
    kmPerSec,
    miPerSec: kmPerSec * KM_TO_MI,
  };
}

export const ANGULAR_SPEED_INFO = {
  degPerHour: '15.04° / hr',
  degPerMin: '0.251° / min',
  degPerSec: '0.00418° / sec',
};

export const COSMIC_SPEEDS = {
  earthOrbitKmh: 107_200,
  earthOrbitMph: 66_600,
  earthOrbitKms: 29.78,
  earthOrbitMis: 18.5,
  sunMilkyWayKmh: 828_000,
  sunMilkyWayMph: 514_000,
  sunMilkyWayKms: 230,
  sunMilkyWayMis: 143,
  galacticYearMyr: 230,
  cmbKmh: 2_160_000,
  cmbMph: 1_340_000,
  cmbKms: 600,
};

export const GLASS_RING_SPEEDS: RingSpeedInfo[] = [
  getLatitudeRingSpeed('Equator (0°)', 0),
  getLatitudeRingSpeed('Tropics (±23.44°)', 23.44),
  getLatitudeRingSpeed('Antarctic Circle (66.56°S)', -66.56),
  getLatitudeRingSpeed('South Pole (90°S)', -90),
];

export type CamSceneKind =
  | 'volcano'
  | 'plateau'
  | 'peninsula'
  | 'ice-shelf'
  | 'coastal'
  | 'runway';

export interface StationWebcamInfo {
  stationId: string;
  camName: string;
  operator: string;
  officialUrl: string;
  liveImageUrl?: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
  updateNote: string;
  bearingLabel: string;
  sceneKind: CamSceneKind;
}

export const STATION_WEBCAMS: Record<string, StationWebcamInfo> = {
  mcmurdo: {
    stationId: 'mcmurdo',
    camName: 'Arrival Heights / Hut Point Cam',
    operator: 'US Antarctic Program (NSF)',
    officialUrl: 'https://www.usap.gov/videoclipsandmaps/mcmurdoStationWebcams.cfm',
    secondaryUrl: 'https://en.wikipedia.org/wiki/McMurdo_Station',
    secondaryLabel: 'McMurdo Site Profile',
    updateNote: 'Updated intervals · Mt. Erebus & Ross Ice Shelf',
    bearingLabel: 'North across McMurdo Sound toward Mt. Erebus',
    sceneKind: 'volcano',
  },
  'south-pole': {
    stationId: 'south-pole',
    camName: 'NOAA ARO Live Camera',
    operator: 'NOAA Global Monitoring Lab',
    officialUrl: 'https://gml.noaa.gov/obop/spo/livecamera.html',
    secondaryUrl: 'https://www.usap.gov/videoclipsandmaps/southPoleStationWebcams.cfm',
    secondaryLabel: 'USAP South Pole Cam',
    updateNote: '~15 min snapshots · Dark Mar–Sep (polar night)',
    bearingLabel: 'Looking across the South Pole plateau (2,835 m)',
    sceneKind: 'plateau',
  },
  palmer: {
    stationId: 'palmer',
    camName: 'Palmer & Torgersen Island Cam',
    operator: 'US Antarctic Program (NSF)',
    officialUrl: 'https://www.usap.gov/videoclipsandmaps/palmerStationWebcams.cfm',
    secondaryUrl: 'https://en.wikipedia.org/wiki/Palmer_Station',
    secondaryLabel: 'Palmer Site Profile',
    updateNote: 'Station & Adélie penguin colony viewpoint',
    bearingLabel: 'Across Arthur Harbor toward Torgersen Island',
    sceneKind: 'peninsula',
  },
  neumayer: {
    stationId: 'neumayer',
    camName: 'Neumayer III Tower Panorama',
    operator: 'Alfred Wegener Institute (AWI)',
    officialUrl:
      'https://www.awi.de/en/science/long-term-observations/atmosphere/neumayer-station/webcam.html',
    liveImageUrl: 'https://www.awi.de/NM_WebCam/neumayerW.last.jpg',
    secondaryUrl: 'https://www.awi.de/NM_WebCam/neumayerW.last.jpg',
    secondaryLabel: 'Direct Live Image',
    updateNote: 'Elevated hydraulic station · B&W in polar night',
    bearingLabel: 'West across the Ekström Ice Shelf',
    sceneKind: 'ice-shelf',
  },
  rothera: {
    stationId: 'rothera',
    camName: 'Rothera Research Station Cam',
    operator: 'British Antarctic Survey (BAS)',
    officialUrl: 'https://www.bas.ac.uk/data/our-data/webcams/rothera/',
    secondaryUrl: 'https://www.bas.ac.uk/polar-operations/sites-and-facilities/facility/rothera/',
    secondaryLabel: 'BAS Rothera Facility',
    updateNote: 'Gravel runway & Adelaide Island mountains',
    bearingLabel: 'Across Ryder Bay & Antarctic Peninsula peaks',
    sceneKind: 'peninsula',
  },
  halley: {
    stationId: 'halley',
    camName: 'Halley VI Brunt Ice Shelf Cam',
    operator: 'British Antarctic Survey (BAS)',
    officialUrl: 'https://www.bas.ac.uk/data/our-data/webcams/halley/',
    secondaryUrl: 'https://www.bas.ac.uk/polar-operations/sites-and-facilities/facility/halley/',
    secondaryLabel: 'BAS Halley Facility',
    updateNote: 'Relocatable blue/red ski-mounted modules',
    bearingLabel: 'Across the floating Brunt Ice Shelf',
    sceneKind: 'ice-shelf',
  },
  mawson: {
    stationId: 'mawson',
    camName: 'Mawson Horseshoe Harbour Cam',
    operator: 'Australian Antarctic Program (AAD)',
    officialUrl: 'https://www.antarctica.gov.au/antarctic-operations/webcams/mawson/',
    updateNote: 'Oldest continuous station south of 66.5°S',
    bearingLabel: 'Over Horseshoe Harbour toward the ice plateau',
    sceneKind: 'coastal',
  },
  davis: {
    stationId: 'davis',
    camName: 'Davis Vestfold Hills Cam',
    operator: 'Australian Antarctic Program (AAD)',
    officialUrl: 'https://www.antarctica.gov.au/antarctic-operations/webcams/davis/',
    updateNote: 'Ice-free oasis & coastal sea-ice channel',
    bearingLabel: 'Out across Prydz Bay sea ice',
    sceneKind: 'coastal',
  },
  casey: {
    stationId: 'casey',
    camName: 'Casey Windmill Islands Cam',
    operator: 'Australian Antarctic Program (AAD)',
    officialUrl: 'https://www.antarctica.gov.au/antarctic-operations/webcams/casey/',
    updateNote: 'Known for extreme katabatic winds & snowdrifts',
    bearingLabel: 'Over Newcomb Bay & Windmill Islands',
    sceneKind: 'coastal',
  },
  'scott-base': {
    stationId: 'scott-base',
    camName: 'Scott Base & Ross Island Cam',
    operator: 'Antarctica New Zealand',
    officialUrl: 'https://www.antarcticanz.govt.nz/environment/weather/',
    secondaryUrl: 'https://en.wikipedia.org/wiki/Scott_Base',
    secondaryLabel: 'Scott Base Site Profile',
    updateNote: 'Classic green base buildings & Observation Hill',
    bearingLabel: 'Over Pram Point toward the Ross Ice Shelf',
    sceneKind: 'volcano',
  },
  syowa: {
    stationId: 'syowa',
    camName: 'Syowa East Ongul Island Cam',
    operator: 'NIPR Japan (VISHOP / ADS)',
    officialUrl: 'https://www.nipr.ac.jp/syowa-cam1.jpg',
    liveImageUrl: 'https://www.nipr.ac.jp/syowa-cam1.jpg',
    secondaryUrl: 'https://ads.nipr.ac.jp/',
    secondaryLabel: 'NIPR ADS Observatory Portal',
    updateNote: 'Automated roof & east-facing cameras',
    bearingLabel: 'Across Lützow-Holm Bay & sea ice',
    sceneKind: 'coastal',
  },
  troll: {
    stationId: 'troll',
    camName: 'Troll & Trollhaugen Observatory',
    operator: 'Norwegian Polar Institute',
    officialUrl: 'https://www.npolar.no/en/services/troll-webcam/',
    liveImageUrl: 'https://trollcam.npolar.no/TrollWebCam1HD.jpg',
    secondaryUrl: 'https://trollcam.npolar.no/TrollWebCam1HD.jpg',
    secondaryLabel: 'Direct HD Cam Snapshot',
    updateNote: 'Queen Maud Land nunataks & blue-ice airfield',
    bearingLabel: 'Across Jutulsessen ice-free rock valley',
    sceneKind: 'runway',
  },
  concordia: {
    stationId: 'concordia',
    camName: 'Concordia / Dome C Observatory',
    operator: 'IPEV / PNRA (Climantartide)',
    officialUrl: 'https://institut-polaire.fr/fr/antarctique/la-station-concordia/',
    secondaryUrl: 'https://www.climantartide.it/dataaccess/AWS_CONCORDIA/',
    secondaryLabel: 'IAMCO Dome C AWS Telemetry',
    updateNote: 'High-plateau observatory telemetry & seasonal updates',
    bearingLabel: 'Flat 3,233 m East Antarctic Dome C plateau',
    sceneKind: 'plateau',
  },
  dumont: {
    stationId: 'dumont',
    camName: "Dumont d'Urville Station",
    operator: 'French Polar Institute (IPEV)',
    officialUrl: 'https://institut-polaire.fr/fr/antarctique/la-station-dumont-durville/',
    updateNote: 'Petrels Island · Famous Emperor penguin rookery',
    bearingLabel: 'Across Adélie Coast sea ice & rocky islets',
    sceneKind: 'coastal',
  },
  marambio: {
    stationId: 'marambio',
    camName: 'Base Marambio Portal',
    operator: 'Fundación Marambio / SMN Argentina',
    officialUrl: 'https://www.marambio.aq/bases/marambio.html',
    secondaryUrl: 'https://en.wikipedia.org/wiki/Marambio_Base',
    secondaryLabel: 'Marambio Site Profile',
    updateNote: 'Seymour Island permafrost plateau & airstrip',
    bearingLabel: 'Over Weddell Sea coast & volcanic ridges',
    sceneKind: 'peninsula',
  },
  'union-glacier': {
    stationId: 'union-glacier',
    camName: 'Union Glacier Blue-Ice Runway',
    operator: 'Antarctic Logistics & Expeditions (ALE)',
    officialUrl: 'https://antarctic-logistics.com/destination/union-glacier-camp/',
    secondaryUrl: 'https://www.webcamgalore.com/en/webcam/Antarctica/Union-Glacier/31347.html',
    secondaryLabel: 'Union Glacier Cam Archive',
    updateNote: 'Regional weather cameras · Heritage Range peaks',
    bearingLabel: 'Blue-ice runway facing the Ellsworth Mountains',
    sceneKind: 'runway',
  },
};

const STATION_EXACT_URLS: Record<string, string> = {
  vostok: 'https://en.wikipedia.org/wiki/Vostok_Station',
  zhongshan: 'https://en.wikipedia.org/wiki/Zhongshan_Station_(Antarctica)',
  qinling: 'https://en.wikipedia.org/wiki/Qinling_Station',
  'jang-bogo': 'https://en.wikipedia.org/wiki/Jang_Bogo_Station',
  esperanza: 'https://en.wikipedia.org/wiki/Esperanza_Base',
  'belgrano-ii': 'https://en.wikipedia.org/wiki/Belgrano_II_Base',
  'san-martin': 'https://en.wikipedia.org/wiki/San_Mart%C3%ADn_Base',
  orcadas: 'https://en.wikipedia.org/wiki/Orcadas_Base',
  'sanae-iv': 'https://www.sanap.ac.za/stations/sanae-iv/',
  novolazarevskaya: 'https://en.wikipedia.org/wiki/Novolazarevskaya_Station',
  maitri: 'https://en.wikipedia.org/wiki/Maitri_Station',
  bharati: 'https://en.wikipedia.org/wiki/Bharati_(research_station)',
  progress: 'https://en.wikipedia.org/wiki/Progress_Station',
  mirny: 'https://en.wikipedia.org/wiki/Mirny_Station',
  vernadsky: 'https://uac.gov.ua/en/vernadsky-station/',
  ohiggins: 'https://en.wikipedia.org/wiki/Bernardo_O%27Higgins_Base',
  bellingshausen: 'https://en.wikipedia.org/wiki/Bellingshausen_Station',
  'great-wall': 'https://en.wikipedia.org/wiki/Great_Wall_Station_(Antarctica)',
  frei: 'https://en.wikipedia.org/wiki/Base_Presidente_Eduardo_Frei_Montalva',
  carlini: 'https://en.wikipedia.org/wiki/Carlini_Base',
  'king-sejong': 'https://en.wikipedia.org/wiki/King_Sejong_Station',
  arctowski: 'https://en.wikipedia.org/wiki/Henryk_Arctowski_Polish_Antarctic_Station',
  ferraz: 'https://en.wikipedia.org/wiki/Comandante_Ferraz_Antarctic_Station',
  artigas: 'https://en.wikipedia.org/wiki/Artigas_Base',
  escudero: 'https://en.wikipedia.org/wiki/Professor_Julio_Escudero_Base',
  kunlun: 'https://en.wikipedia.org/wiki/Kunlun_Station',
  taishan: 'https://en.wikipedia.org/wiki/Taishan_Station_(Antarctica)',
  'dome-fuji': 'https://en.wikipedia.org/wiki/Dome_Fuji_Station',
  'mario-zucchelli': 'https://en.wikipedia.org/wiki/Mario_Zucchelli_Station',
  'princess-elisabeth': 'https://www.antarcticstation.org/station',
  kohnen: 'https://www.awi.de/en/expedition/stations/kohnen-station.html',
  aboa: 'https://en.wikipedia.org/wiki/Aboa_(research_station)',
  wasa: 'https://en.wikipedia.org/wiki/Wasa_Research_Station',
  'juan-carlos-i': 'https://en.wikipedia.org/wiki/Juan_Carlos_I_Antarctic_Base',
  'gabriel-de-castilla': 'https://en.wikipedia.org/wiki/Gabriel_de_Castilla_Base',
  mendel: 'https://en.wikipedia.org/wiki/Mendel_Polar_Station',
  ohridski: 'https://en.wikipedia.org/wiki/St._Kliment_Ohridski_Base',
  'machu-picchu': 'https://en.wikipedia.org/wiki/Machu_Picchu_Base',
  'law-racovita': 'https://en.wikipedia.org/wiki/Law-Racovi%C8%9B%C4%83-Negoi%C8%9B%C4%83_Station',
  signy: 'https://www.bas.ac.uk/polar-operations/sites-and-facilities/facility/signy/',
  'wais-divide': 'https://en.wikipedia.org/wiki/WAIS_Divide',
  'byrd-camp': 'https://en.wikipedia.org/wiki/Byrd_Station',
};

export function getExactPlaceSiteUrl(kind: 'station' | 'lake' | 'iceberg' | 'wildlife' | 'core', id: string, name: string): {
  label: string;
  url: string;
} {
  if (kind === 'station') {
    const cam = STATION_WEBCAMS[id];
    if (cam) return { label: 'Station Site', url: cam.officialUrl };
    if (STATION_EXACT_URLS[id]) {
      return { label: 'Station Site', url: STATION_EXACT_URLS[id] };
    }
  }
  const slug = encodeURIComponent(name.trim().replace(/\s+/g, '_'));
  return {
    label: 'Site Reference',
    url: `https://en.wikipedia.org/wiki/${slug}`,
  };
}


export interface AntarcticLawInfo {
  statute: string;
  article: string;
  summary: string;
  penalty: string;
  minDistance: string;
}

export const ANTARCTIC_WILDLIFE_LAWS: AntarcticLawInfo[] = [
  {
    statute: 'Antarctic Treaty — Madrid Protocol',
    article: 'Annex II (Conservation of Fauna & Flora)',
    summary:
      'Strictly bans "taking" (killing, injuring, handling, molesting) or "harmful interference" — including driving vehicles or flying aircraft in a way that disturbs penguin colonies.',
    penalty: 'Mandatory permit revocation & home-nation criminal prosecution',
    minDistance: '5 m (16 ft) from penguins · 15 m from penguin highways',
  },
  {
    statute: 'U.S. Antarctic Conservation Act (ACA)',
    article: 'Public Law 95-541',
    summary:
      'Illegal for citizens or expeditions to harass, injure, or strike native Antarctic birds/mammals without a federal scientific permit.',
    penalty: 'Civil & criminal fines of $10,000+ per violation and up to 1 YEAR in prison',
    minDistance: '5 m general · up to 50 m for Emperor penguin groups',
  },
  {
    statute: 'Antarctic Treaty Environmental Liability',
    article: 'Vehicle, Aircraft & Vessel Rules',
    summary:
      'Operators whose Snowcat, aircraft, or boat breaches wildlife protection zones face severe enforcement under national statutes (US, Australia, NZ, UK, Norway, etc.).',
    penalty: 'Heavy fines, crew imprisonment, license loss & vessel/asset seizure',
    minDistance: 'Stop immediately if any penguin alters its behavior',
  },
  {
    statute: 'IAATO & Treaty Behavior Rule',
    article: 'Right-of-Way Mandate',
    summary:
      'Penguins always have right of way. Even outside 5 meters, if a bird stands up, calls out, or flees from your vehicle, you are legally required to halt and back away.',
    penalty: 'Permanent expedition ban & incident report to Treaty Parties',
    minDistance: 'Give wildlife a wide berth · 100 m from nesting albatrosses',
  },
];

