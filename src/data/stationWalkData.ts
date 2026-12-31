import { RESEARCH_STATIONS } from './antarcticaData';
import type {
  StationInfo,
  WalkHorizonRidge,
  WalkStationBlueprint,
  WalkStationId,
  WalkStructureSpec,
} from '../types';

export const WALK_STATION_IDS: WalkStationId[] = [
  'troll',
  'neumayer',
  'syowa',
  'south-pole',
  'mcmurdo',
  'halley',
  'concordia',
  'rothera',
];

export const ALL_WALK_STATION_IDS: WalkStationId[] = RESEARCH_STATIONS.map((s) => s.id);

export function isWalkStationId(id: string | undefined | null): id is WalkStationId {
  return Boolean(id && RESEARCH_STATIONS.some((s) => s.id === id));
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function stationThemeColors(station: StationInfo): {
  wall: string;
  accent: string;
  roof: string;
} {
  const c = station.country.toLowerCase();
  if (c.includes('usa')) return { wall: '#b91c1c', accent: '#f8fafc', roof: '#475569' };
  if (c.includes('uk')) return { wall: '#1d4ed8', accent: '#ef4444', roof: '#cbd5e1' };
  if (c.includes('australia')) return { wall: '#047857', accent: '#fbbf24', roof: '#334155' };
  if (c.includes('japan')) return { wall: '#e04f2a', accent: '#f8fafc', roof: '#94a3b8' };
  if (c.includes('germany')) return { wall: '#e2e8f0', accent: '#dc2626', roof: '#cbd5e1' };
  if (c.includes('norway')) return { wall: '#2d5a47', accent: '#cbd5e1', roof: '#475569' };
  if (c.includes('china')) return { wall: '#b91c1c', accent: '#fbbf24', roof: '#e2e8f0' };
  if (c.includes('argentina')) return { wall: '#ea580c', accent: '#38bdf8', roof: '#475569' };
  if (c.includes('chile')) return { wall: '#c2410c', accent: '#e2e8f0', roof: '#334155' };
  if (c.includes('russia')) return { wall: '#334155', accent: '#38bdf8', roof: '#cbd5e1' };
  if (c.includes('france') || c.includes('italy'))
    return { wall: '#e2e8f0', accent: '#0284c7', roof: '#475569' };
  if (c.includes('south africa')) return { wall: '#d97706', accent: '#f8fafc', roof: '#334155' };
  if (c.includes('india')) return { wall: '#0369a1', accent: '#f97316', roof: '#cbd5e1' };
  if (c.includes('korea')) return { wall: '#0f766e', accent: '#38bdf8', roof: '#cbd5e1' };
  if (c.includes('new zealand')) return { wall: '#84cc16', accent: '#0f172a', roof: '#334155' };
  return { wall: '#c2410c', accent: '#f8fafc', roof: '#475569' };
}

function deriveRegionLabel(st: StationInfo): string {
  if (st.lat <= -88) return 'Geographic South Pole · Polar Plateau';
  if (st.lon >= -75 && st.lon <= -52 && st.lat > -69)
    return 'Antarctic Peninsula · Scotia Sector';
  if (st.lon >= 158 || st.lon <= -150) return 'Ross Sea · Transantarctic Sector';
  if (st.lon >= 65 && st.lon <= 82 && st.lat > -73) return 'Prydz Bay · East Antarctica';
  if (st.lon > 82 && st.lon < 158) {
    return st.iceThicknessM >= 1000
      ? 'East Antarctic Plateau Dome'
      : 'Wilkes & Adélie Coast · East Antarctica';
  }
  if (st.lon >= -52 && st.lon <= 48) {
    return st.iceThicknessM >= 1000
      ? 'Dronning Maud Plateau'
      : 'Queen Maud & Weddell Sector';
  }
  if (st.lon > -150 && st.lon < -75) return 'West Antarctic Ice Sheet · Marie Byrd Land';
  return 'Antarctica Research Sector';
}

function deriveBiome(st: StationInfo): WalkStationBlueprint['biome'] {
  const n = st.notes.toLowerCase();
  if (st.iceThicknessM >= 700 || st.elevationM >= 1700) return 'ice-plateau';
  if (st.iceThicknessM >= 120 && st.elevationM < 300) return 'ice-shelf';
  if (
    n.includes('nunatak') ||
    n.includes('cliff') ||
    n.includes('rock') ||
    n.includes('dry valleys') ||
    st.elevationM >= 250
  ) {
    return 'nunatak-rock';
  }
  return 'coastal-island';
}

interface HorizonPreset {
  ridges: WalkHorizonRidge[];
  rockCount: number;
}

function buildRegionalHorizon(st: StationInfo, biome: WalkStationBlueprint['biome']): HorizonPreset {
  const h1 = hashStr(st.id + '-a');
  const h2 = hashStr(st.id + '-b');
  const az1 = Math.round(h1 * 360);
  const az2 = (az1 + 125 + Math.round(h2 * 70)) % 360;

  if (st.id === 'mcmurdo' || st.id === 'scott-base') {
    return {
      rockCount: 95,
      ridges: [
        {
          id: 'mt-erebus',
          name: 'Mount Erebus Volcanic Cone (3,794 m)',
          azimuthDeg: 18,
          distM: 19500,
          peakRelM: 3450,
          widthM: 12000,
          summary:
            'Earth’s southernmost active volcano with a persistent summit lava lake rising sharply north of Hut Point & Pram Point.',
        },
        {
          id: 'obs-hill',
          name: 'Observation Hill (230 m)',
          azimuthDeg: 145,
          distM: 1250,
          peakRelM: 215,
          widthM: 900,
          summary:
            'Steep volcanic basalt knoll overlooking McMurdo Sound topped by the memorial cross for Captain Robert Falcon Scott’s party.',
        },
        {
          id: 'royal-society',
          name: 'Royal Society Range (4,025 m)',
          azimuthDeg: 256,
          distM: 22500,
          peakRelM: 2200,
          widthM: 14000,
          summary:
            'Towering Transantarctic Mountain wall across the frozen McMurdo Sound sea ice.',
        },
      ],
    };
  }

  if (st.id === 'south-pole' || st.id === 'vostok' || st.id === 'concordia' || biome === 'ice-plateau') {
    return {
      rockCount: 0,
      ridges: [
        {
          id: `${st.id}-sastrugi-n`,
          name: 'High Polar Plateau Sastrugi Swell',
          azimuthDeg: 35,
          distM: 16500,
          peakRelM: 75,
          widthM: 12000,
          summary:
            'Subtle wind-sculpted polar ice dome undulation along the endless 3 km-thick Antarctic interior ice sheet.',
        },
        {
          id: `${st.id}-plateau-rim`,
          name: 'East Antarctic Ice Divide Crest',
          azimuthDeg: 215,
          distM: 21000,
          peakRelM: 110,
          widthM: 15000,
          summary:
            'Gentle continental ice-sheet horizon where snow accumulation flows outward toward distant coastal outlet glaciers.',
        },
      ],
    };
  }

  if (st.id === 'union-glacier' || st.id === 'belgrano-ii') {
    return {
      rockCount: 65,
      ridges: [
        {
          id: `${st.id}-ellsworth`,
          name: 'Heritage & Ellsworth Alpine Escarpment',
          azimuthDeg: 292,
          distM: 8800,
          peakRelM: 1180,
          widthM: 7200,
          summary:
            'Jagged Sentinel and Heritage Range limestone and quartzite peaks towering over blue-ice glacier troughs.',
        },
        {
          id: `${st.id}-glacier-spur`,
          name: 'Nunatak Nunavut Spur',
          azimuthDeg: 78,
          distM: 16500,
          peakRelM: 720,
          widthM: 6400,
          summary:
            'Wind-scoured mountain ridge funneling polar katabatic airflow down onto the glacier apron.',
        },
      ],
    };
  }

  if (biome === 'ice-shelf') {
    return {
      rockCount: 0,
      ridges: [
        {
          id: `${st.id}-shelf-front`,
          name: 'Floating Ice-Shelf Barrier Edge',
          azimuthDeg: az1,
          distM: 13500,
          peakRelM: 42,
          widthM: 11000,
          summary:
            'Flat tabular ice-shelf margin dropping 30–40 m cleanly into Southern Ocean pack ice.',
        },
        {
          id: `${st.id}-ice-rise`,
          name: 'Grounded Continental Ice Rise',
          azimuthDeg: az2,
          distM: 19500,
          peakRelM: 290,
          widthM: 12000,
          summary:
            'Broad grounded ice rise anchoring the floating shelf along the inland horizon.',
        },
      ],
    };
  }

  if (biome === 'nunatak-rock') {
    return {
      rockCount: 72,
      ridges: [
        {
          id: `${st.id}-nunatak-wall`,
          name: `${st.shortName} Gneiss Ridge Crest`,
          azimuthDeg: az1,
          distM: 2800,
          peakRelM: 460,
          widthM: 2900,
          summary:
            'Ice-free Precambrian bedrock ridge projecting above surrounding continental glacier streams.',
        },
        {
          id: `${st.id}-distant-massif`,
          name: 'Inland Polar Escarpment Massif',
          azimuthDeg: az2,
          distM: 16500,
          peakRelM: 890,
          widthM: 8500,
          summary:
            'High alpine nunatak chain framing the 16 km horizon around the research base.',
        },
      ],
    };
  }

  // Coastal island / Peninsula
  return {
    rockCount: 82,
    ridges: [
      {
        id: `${st.id}-glacier-headland`,
        name: `${st.shortName} Coastal Glacier Wall`,
        azimuthDeg: az1,
        distM: 5400,
        peakRelM: 490,
        widthM: 6800,
        summary:
          'Heavily crevassed tidewater glacier dome descending from the coastal mountains toward sea ice.',
      },
      {
        id: `${st.id}-fjord-peaks`,
        name: 'Coastal Fjord & Island Peaks',
        azimuthDeg: az2,
        distM: 15500,
        peakRelM: 760,
        widthM: 9400,
        summary:
          'Glaciated maritime peaks rising across the frozen sound along the Southern Ocean margin.',
      },
    ],
  };
}

function buildGenericBlueprint(st: StationInfo): WalkStationBlueprint {
  const biome = deriveBiome(st);
  const colors = stationThemeColors(st);
  const horizon = buildRegionalHorizon(st, biome);
  const seed = hashStr(st.id);

  const isElevated =
    st.id === 'south-pole' ||
    st.id === 'halley' ||
    st.id === 'concordia' ||
    st.id === 'sanae-iv' ||
    st.id === 'princess-elisabeth' ||
    biome === 'ice-shelf';
  const isCamp = st.type === 'Camp';

  const structures: WalkStructureSpec[] = [];

  if (st.id === 'south-pole') {
    structures.push(
      {
        id: 'sp-elevated-station',
        name: 'Amundsen-Scott Elevated Station',
        category: 'Station Core',
        xM: 0,
        zM: 0,
        widthM: 66,
        lengthM: 18,
        heightM: 9.2,
        stiltsM: 4.5,
        yawDeg: 0,
        kind: 'elevated-deck',
        wallColor: '#cbd5e1',
        accentColor: '#dc2626',
        roofColor: '#94a3b8',
        summary:
          'Two-storey elevated aerodynamic wing jacked above drifting snow at 2,835 m, linked to the sub-ice power & utility tunnels.',
      },
      {
        id: 'sp-aro',
        name: 'Atmospheric Research Observatory (ARO)',
        category: 'Clean-Air Lab',
        xM: -46,
        zM: -26,
        widthM: 14,
        lengthM: 10,
        heightM: 5.5,
        stiltsM: 2.2,
        yawDeg: 18,
        kind: 'annex',
        wallColor: '#e2e8f0',
        accentColor: '#0284c7',
        roofColor: '#64748b',
        summary:
          'NOAA clean-air CO2, ozone, and baseline solar observatory sited upwind in the pristine Clean Air Sector.',
      },
      {
        id: 'sp-dark-sector',
        name: 'Dark Sector / BICEP / SPT Dome Complex',
        category: 'Astrophysics',
        xM: 42,
        zM: -30,
        widthM: 11,
        lengthM: 11,
        heightM: 10.5,
        stiltsM: 3.4,
        yawDeg: 0,
        kind: 'radome',
        wallColor: '#f8fafc',
        accentColor: '#1d4ed8',
        roofColor: '#f8fafc',
        summary:
          'Millimeter-wave CMB telescope & polar satellite radome taking advantage of ultra-dry −50°C stratospheric air.',
      },
      {
        id: 'sp-met-mast',
        name: 'South Pole Clean-Air Met Tower',
        category: 'Meteorology',
        xM: -30,
        zM: 26,
        widthM: 2.4,
        lengthM: 2.4,
        heightM: 24,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'met-mast',
        wallColor: '#ef4444',
        accentColor: '#f8fafc',
        roofColor: '#f8fafc',
        summary:
          '24 m surface inversion & katabatic radiation tower logging 90°S boundary-layer temperatures.',
      },
      {
        id: 'sp-skiway',
        name: 'LC-130 Skiway & Ceremonial Apron',
        category: 'Aviation',
        xM: 48,
        zM: 36,
        widthM: 24,
        lengthM: 24,
        heightM: 0.25,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'helipad',
        wallColor: '#475569',
        accentColor: '#f59e0b',
        roofColor: '#334155',
        summary:
          'Compacted snow skiway servicing LC-130 Hercules ski-equipped resupply flights from McMurdo Sound.',
      }
    );
  } else if (st.id === 'halley') {
    structures.push(
      {
        id: 'halley-blue-main',
        name: 'Halley VI Central Module A (Blue)',
        category: 'Elevated Ski Module',
        xM: 0,
        zM: 0,
        widthM: 26,
        lengthM: 14,
        heightM: 6.4,
        stiltsM: 4.0,
        yawDeg: 0,
        kind: 'hall',
        wallColor: '#0284c7',
        accentColor: '#f8fafc',
        roofColor: '#334155',
        summary:
          'Hydraulic-legged blue living and command module mounted on giant steel skis so tractors can tow Halley VI inland across Brunt Ice Shelf.',
      },
      {
        id: 'halley-red-social',
        name: 'Halley VI Social Hub Module E (Red)',
        category: 'Relocatable Module',
        xM: 29,
        zM: 0,
        widthM: 20,
        lengthM: 15,
        heightM: 7.4,
        stiltsM: 4.0,
        yawDeg: 0,
        kind: 'admin-tower',
        wallColor: '#dc2626',
        accentColor: '#f8fafc',
        roofColor: '#475569',
        summary:
          'Double-height crimson social, dining, and observation hub connected via flexible corrugated walkways.',
      },
      {
        id: 'halley-blue-lab',
        name: 'Halley VI Science & Ozone Module',
        category: 'Atmospheric Science',
        xM: -28,
        zM: 0,
        widthM: 20,
        lengthM: 13,
        heightM: 5.8,
        stiltsM: 4.0,
        yawDeg: 0,
        kind: 'annex',
        wallColor: '#0369a1',
        accentColor: '#38bdf8',
        roofColor: '#334155',
        summary:
          'Continuing the iconic Dobson spectrophotometer ozone record started here in 1956.',
      },
      {
        id: 'halley-mast',
        name: 'Brunt Shelf Clean-Air Mast',
        category: 'Meteorology',
        xM: -22,
        zM: 32,
        widthM: 2.2,
        lengthM: 2.2,
        heightM: 22,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'met-mast',
        wallColor: '#ef4444',
        accentColor: '#f8fafc',
        roofColor: '#f8fafc',
        summary: '22 m boundary-layer flux tower tracking Brunt Ice Shelf storms.',
      },
      {
        id: 'halley-apron',
        name: 'Brunt Skiway Apron',
        category: 'Aviation',
        xM: 36,
        zM: 34,
        widthM: 20,
        lengthM: 20,
        heightM: 0.25,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'helipad',
        wallColor: '#475569',
        accentColor: '#f59e0b',
        roofColor: '#334155',
        summary: 'Snow skiway pad for Twin Otter and Basler aircraft.',
      }
    );
  } else {
    // Rich 1:1 adaptive complex for all remaining stations & field camps
    structures.push({
      id: `${st.id}-main`,
      name: `${st.shortName} Main Complex`,
      category: isCamp ? 'Expedition Hub' : 'Station Core',
      xM: 0,
      zM: 0,
      widthM: isCamp ? 22 : isElevated ? 42 : 34,
      lengthM: isCamp ? 10 : isElevated ? 16 : 13,
      heightM: isCamp ? 4.4 : isElevated ? 8.4 : 6.6,
      stiltsM: isElevated ? 4.2 : biome === 'nunatak-rock' ? 1.1 : 1.4,
      yawDeg: Math.round((seed - 0.5) * 18),
      kind: isElevated ? 'elevated-deck' : isCamp ? 'hall' : 'admin-tower',
      wallColor: colors.wall,
      accentColor: colors.accent,
      roofColor: colors.roof,
      summary: `${st.notes} Ground elevation ${st.elevationM.toLocaleString()} m ASL (${st.country}).`,
    });

    structures.push({
      id: `${st.id}-lab`,
      name: `${st.shortName} Science & Power Block`,
      category: isCamp ? 'Generators & Stores' : 'Laboratories & Power',
      xM: -32,
      zM: 6,
      widthM: isCamp ? 14 : 20,
      lengthM: isCamp ? 8 : 11,
      heightM: isCamp ? 3.8 : 5.6,
      stiltsM: isElevated ? 2.4 : 0.8,
      yawDeg: -8,
      kind: 'annex',
      wallColor: colors.roof,
      accentColor: colors.accent,
      roofColor: '#334155',
      summary: `Houses diesel cogeneration, snow-melt water systems, communications, and field laboratories for ${st.shortName}.`,
    });

    if (!isCamp) {
      structures.push({
        id: `${st.id}-radome`,
        name: `${st.shortName} Satellite & Telemetry Dome`,
        category: 'Communications',
        xM: 28,
        zM: -20,
        widthM: 8.2,
        lengthM: 8.2,
        heightM: 8.0,
        stiltsM: 3.6,
        yawDeg: 0,
        kind: 'radome',
        wallColor: '#f8fafc',
        accentColor: colors.wall,
        roofColor: '#f8fafc',
        summary:
          'Geodesic composite radome sheltering high-latitude satellite telemetry and atmospheric monitoring antennas.',
      });
    }

    structures.push({
      id: `${st.id}-mast`,
      name: `${st.shortName} Meteorological Tower`,
      category: 'Weather Observation',
      xM: -18,
      zM: 28,
      widthM: 2.2,
      lengthM: 2.2,
      heightM: isCamp ? 14 : 21,
      stiltsM: 0,
      yawDeg: 0,
      kind: 'met-mast',
      wallColor: '#ef4444',
      accentColor: '#f8fafc',
      roofColor: '#f8fafc',
      summary: `Surface wind, barometric pressure, and radiation mast supporting ${st.shortName} meteorological forecasts.`,
    });

    if (
      st.id === 'princess-elisabeth' ||
      st.id === 'mawson' ||
      st.id === 'casey' ||
      st.id === 'davis' ||
      st.id === 'mcmurdo'
    ) {
      structures.push({
        id: `${st.id}-turbine`,
        name: `${st.shortName} Polar Wind Turbine`,
        category: 'Clean Energy',
        xM: -26,
        zM: -40,
        widthM: 3.2,
        lengthM: 3.2,
        heightM: 20,
        stiltsM: 0,
        yawDeg: 25,
        kind: 'wind-turbine',
        wallColor: '#f8fafc',
        accentColor: colors.wall,
        roofColor: '#f8fafc',
        summary: 'Cold-climate wind turbine harvesting persistent katabatic winds for station power.',
      });
    }

    structures.push({
      id: `${st.id}-apron`,
      name: isCamp ? 'Blue-Ice / Skiway Runway Apron' : `${st.shortName} Helipad & Cargo Apron`,
      category: 'Aviation',
      xM: 32,
      zM: 32,
      widthM: 18,
      lengthM: 18,
      heightM: 0.25,
      stiltsM: 0,
      yawDeg: 0,
      kind: 'helipad',
      wallColor: '#334155',
      accentColor: '#f59e0b',
      roofColor: '#1e293b',
      summary: 'Cleared logistics pad supporting Twin Otter, Basler, or helicopter resupply operations.',
    });
  }

  return {
    id: st.id,
    name: st.name,
    shortName: st.shortName,
    country: st.country,
    region: deriveRegionLabel(st),
    lat: st.lat,
    lon: st.lon,
    baseElevationM: st.elevationM,
    biome,
    sunAzimuthDeg: Math.round(28 + seed * 35),
    sunElevationDeg: Math.round(Math.max(18, 90 - Math.abs(st.lat) + 14)),
    startPos: { xM: -10, zM: 52, yawDeg: 10 },
    structures,
    horizonRidges: horizon.ridges,
    stops: [
      { id: 'front', label: 'Main Entrance', xM: -10, zM: 52, lookYawDeg: 10, lookPitchDeg: 5 },
      {
        id: 'lab',
        label: isElevated ? 'Under Stilts' : 'Science Block',
        xM: isElevated ? -8 : -22,
        zM: isElevated ? 2 : 22,
        lookYawDeg: isElevated ? 75 : -25,
        lookPitchDeg: isElevated ? 16 : 6,
      },
      { id: 'apron', label: 'Aviation Apron', xM: 28, zM: 46, lookYawDeg: -24, lookPitchDeg: 5 },
      {
        id: 'horizon',
        label: 'Horizon Lookout',
        xM: 14,
        zM: -36,
        lookYawDeg: horizon.ridges[0]?.azimuthDeg ?? 45,
        lookPitchDeg: 6,
      },
    ],
    snowcatCoords: [
      { xM: -18, zM: 18, yawDeg: 36 },
      { xM: 20, zM: 24, yawDeg: -50 },
    ],
    propClusters: {
      fuelDrumsXZ: [-46, -20],
      flagLineFrom: [18, 44],
      flagLineTo: [58, 128],
      rockCount: horizon.rockCount,
    },
  };
}

export const WALK_STATION_BLUEPRINTS: Record<string, WalkStationBlueprint> = {
  troll: {
    id: 'troll',
    name: 'Troll Research Station',
    shortName: 'Troll',
    country: 'Norway',
    region: 'Jutulsessen Nunatak · Queen Maud Land',
    lat: -72.011,
    lon: 2.535,
    baseElevationM: 1275,
    biome: 'nunatak-rock',
    sunAzimuthDeg: 38,
    sunElevationDeg: 31,
    startPos: { xM: -10, zM: 44, yawDeg: 14 },
    structures: [
      {
        id: 'troll-main-hall',
        name: 'Troll Main Service Building',
        category: 'Station Core',
        xM: 0,
        zM: 0,
        widthM: 34,
        lengthM: 14,
        heightM: 6.8,
        stiltsM: 0.9,
        yawDeg: 8,
        kind: 'hall',
        wallColor: '#2d5a47',
        accentColor: '#cbd5e1',
        roofColor: '#475569',
        summary:
          'Anchored into solid biotite-gneiss bedrock at 1,275 m, housing living quarters, kitchen, science labs, hospital, and gym.',
      },
      {
        id: 'troll-power-annex',
        name: 'Power & Workshop Hall',
        category: 'Engineering',
        xM: -36,
        zM: -8,
        widthM: 21,
        lengthM: 11,
        heightM: 5.4,
        stiltsM: 0.5,
        yawDeg: -6,
        kind: 'annex',
        wallColor: '#475569',
        accentColor: '#f59e0b',
        roofColor: '#334155',
        summary:
          'Houses twin diesel cogeneration engines, snowcat maintenance bays, meltwater plant, and spare parts stores.',
      },
      {
        id: 'troll-ksat-west',
        name: 'KSAT TrollSat Radome 1',
        category: 'Satellite Downlink',
        xM: 34,
        zM: -22,
        widthM: 8.6,
        lengthM: 8.6,
        heightM: 8.4,
        stiltsM: 4.4,
        yawDeg: 0,
        kind: 'radome',
        wallColor: '#f8fafc',
        accentColor: '#0284c7',
        roofColor: '#f8fafc',
        summary:
          'Protective 8.6 m composite radome sheltering a polar-orbiting Earth observation dish built for hurricane-force katabatic gusts.',
      },
      {
        id: 'troll-ksat-east',
        name: 'KSAT TrollSat Radome 2',
        category: 'Satellite Downlink',
        xM: 52,
        zM: -14,
        widthM: 7.2,
        lengthM: 7.2,
        heightM: 7.2,
        stiltsM: 3.8,
        yawDeg: 0,
        kind: 'radome',
        wallColor: '#f1f5f9',
        accentColor: '#0284c7',
        roofColor: '#f1f5f9',
        summary:
          'Secondary S/X/Ka-band polar downlink radome paired with Svalbard on every polar satellite pass.',
      },
      {
        id: 'troll-met-mast',
        name: 'Jutulsessen Weather Mast',
        category: 'Atmospheric Tower',
        xM: -20,
        zM: 28,
        widthM: 2.2,
        lengthM: 2.2,
        heightM: 21,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'met-mast',
        wallColor: '#ef4444',
        accentColor: '#f8fafc',
        roofColor: '#f8fafc',
        summary:
          '21 m lattice meteorological & wind-profiler mast logging katabatic drainage off the East Antarctic plateau.',
      },
      {
        id: 'troll-helipad',
        name: 'Jutulsessen Apron & Helipad',
        category: 'Aviation',
        xM: 28,
        zM: 34,
        widthM: 18,
        lengthM: 18,
        heightM: 0.25,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'helipad',
        wallColor: '#334155',
        accentColor: '#f59e0b',
        roofColor: '#1e293b',
        summary:
          'Cleared gravel pad linking helicopter shuttles to the 3,300 m blue-ice DROMLAN runway 7 km north.',
      },
    ],
    horizonRidges: [
      {
        id: 'troll-ridge-south',
        name: 'Jutulsessen Nunatak Wall',
        azimuthDeg: 175,
        distM: 1950,
        peakRelM: 520,
        widthM: 3200,
        summary:
          'Sheer Precambrian gneiss cliff rising +520 m behind the station, sheltering Troll from direct interior plateau blizzards.',
      },
      {
        id: 'troll-trollhaugen',
        name: 'Trollhaugen Atmospheric Ridge',
        azimuthDeg: 86,
        distM: 1850,
        peakRelM: 278,
        widthM: 1900,
        summary:
          'Location of NILU’s Trollhaugen clean-air observatory at 1,553 m ASL (~1.8 km east), upwind of station exhaust.',
      },
      {
        id: 'troll-sofietoppen',
        name: 'Sofietoppen Peak (1,408 m)',
        azimuthDeg: 332,
        distM: 4600,
        peakRelM: 410,
        widthM: 2200,
        summary:
          'Landmark pyramidal rock nunatak across the frozen blue-ice basin in the Gjelsvikfjella range.',
      },
      {
        id: 'troll-jutulhogget',
        name: 'Jutulhogget Massif (2,020 m+)',
        azimuthDeg: 228,
        distM: 14500,
        peakRelM: 940,
        widthM: 7600,
        summary:
          'Towering Queen Maud Land alpine massif rising nearly a kilometer above the ice surface 14.5 km southwest.',
      },
      {
        id: 'troll-east-peaks',
        name: 'Mühlig-Hofmann Foothills',
        azimuthDeg: 118,
        distM: 19500,
        peakRelM: 880,
        widthM: 9200,
        summary:
          'Distant glaciated mountain chain along the 20 km eastern horizon of Queen Maud Land.',
      },
    ],
    stops: [
      { id: 'front', label: 'Entrance Yard', xM: -10, zM: 44, lookYawDeg: 14, lookPitchDeg: 3 },
      { id: 'radomes', label: 'KSAT Radomes', xM: 22, zM: -2, lookYawDeg: 38, lookPitchDeg: 10 },
      { id: 'cliff', label: 'Rock Cliff Base', xM: 4, zM: -52, lookYawDeg: 185, lookPitchDeg: 16 },
      { id: 'helipad', label: 'Apron Lookout', xM: 24, zM: 44, lookYawDeg: -22, lookPitchDeg: 4 },
    ],
    snowcatCoords: [
      { xM: -20, zM: 14, yawDeg: 42 },
      { xM: -46, zM: 10, yawDeg: -15 },
    ],
    propClusters: {
      fuelDrumsXZ: [-50, -24],
      flagLineFrom: [16, 46],
      flagLineTo: [42, 130],
      rockCount: 75,
    },
  },

  neumayer: {
    id: 'neumayer',
    name: 'Neumayer Station III',
    shortName: 'Neumayer III',
    country: 'Germany',
    region: 'Ekström Ice Shelf · Weddell Sector',
    lat: -70.674,
    lon: -8.274,
    baseElevationM: 42,
    biome: 'ice-shelf',
    sunAzimuthDeg: 315,
    sunElevationDeg: 29,
    startPos: { xM: 18, zM: 64, yawDeg: -16 },
    structures: [
      {
        id: 'nm-main-platform',
        name: 'Neumayer III Hydraulic Platform',
        category: 'Elevated Hull',
        xM: 0,
        zM: 0,
        widthM: 68,
        lengthM: 24.5,
        heightM: 23.2,
        stiltsM: 6.0,
        yawDeg: 0,
        kind: 'elevated-deck',
        wallColor: '#e2e8f0',
        accentColor: '#dc2626',
        roofColor: '#cbd5e1',
        summary:
          '2,300-tonne aerodynamic hull (68 × 24.5 m, 29.2 m overall height from garage floor) jacked on 16 hydraulic stilts to stay 6 m above drifting Ekström shelf snow.',
      },
      {
        id: 'nm-garage-ramp',
        name: 'Subsurface Snow-Cavern Ramp',
        category: 'Vehicle Trench',
        xM: 0,
        zM: 22,
        widthM: 10,
        lengthM: 22,
        heightM: 3.4,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'garage-ramp',
        wallColor: '#334155',
        accentColor: '#f59e0b',
        roofColor: '#64748b',
        summary:
          '8.2 m deep buried snow cavern ramp beneath the platform storing PistenBully Snowcats, diesel generators, and snow-melting boilers.',
      },
      {
        id: 'nm-met-mast',
        name: 'Ekström Meteorological Mast',
        category: 'Observatory Tower',
        xM: -44,
        zM: 24,
        widthM: 2.4,
        lengthM: 2.4,
        heightM: 25,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'met-mast',
        wallColor: '#ef4444',
        accentColor: '#f8fafc',
        roofColor: '#f8fafc',
        summary:
          '25 m profile tower measuring vertical boundary-layer temperature inversions and surface radiation across the flat floating shelf.',
      },
      {
        id: 'nm-helipad',
        name: 'Ekström Skiway Apron',
        category: 'Aviation',
        xM: 58,
        zM: 18,
        widthM: 22,
        lengthM: 22,
        heightM: 0.2,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'helipad',
        wallColor: '#475569',
        accentColor: '#f59e0b',
        roofColor: '#334155',
        summary:
          'Compacted snow apron servicing Polarstern helicopters and Basler BT-67 supply aircraft.',
      },
    ],
    horizonRidges: [
      {
        id: 'nm-ice-rise-south',
        name: 'Halfvarryggen Ice Rise',
        azimuthDeg: 162,
        distM: 18500,
        peakRelM: 265,
        widthM: 11500,
        summary:
          'Grounded Antarctic inland ice rise curving gently across the southern horizon 18 km behind Neumayer III.',
      },
      {
        id: 'nm-atka-cliff',
        name: 'Atka Bay Ice-Shelf Edge',
        azimuthDeg: 28,
        distM: 11200,
        peakRelM: 32,
        widthM: 9000,
        summary:
          '30 m high floating shelf front ~11 km north-northeast where Emperor penguins breed on winter sea ice.',
      },
    ],
    stops: [
      { id: 'front', label: 'South Approach', xM: 18, zM: 64, lookYawDeg: -16, lookPitchDeg: 6 },
      { id: 'under-stilts', label: 'Under 16 Stilts', xM: -12, zM: 1, lookYawDeg: 82, lookPitchDeg: 18 },
      { id: 'garage-mouth', label: 'Garage Trench', xM: 14, zM: 32, lookYawDeg: -48, lookPitchDeg: 2 },
      { id: 'north-side', label: 'Balloon Roof View', xM: -46, zM: -42, lookYawDeg: 132, lookPitchDeg: 12 },
    ],
    snowcatCoords: [
      { xM: -22, zM: 42, yawDeg: 28 },
      { xM: 32, zM: 34, yawDeg: -65 },
    ],
    propClusters: {
      fuelDrumsXZ: [48, -18],
      flagLineFrom: [62, 32],
      flagLineTo: [135, 118],
      rockCount: 0,
    },
  },

  syowa: {
    id: 'syowa',
    name: 'Syowa Station',
    shortName: 'Syowa',
    country: 'Japan',
    region: 'East Ongul Island · Lützow-Holm Bay',
    lat: -69.004,
    lon: 39.582,
    baseElevationM: 29,
    biome: 'coastal-island',
    sunAzimuthDeg: 45,
    sunElevationDeg: 33,
    startPos: { xM: -14, zM: 54, yawDeg: 16 },
    structures: [
      {
        id: 'syowa-admin',
        name: 'Main Administration Building (3F)',
        category: 'Station Core',
        xM: 0,
        zM: 0,
        widthM: 36,
        lengthM: 14,
        heightM: 11.4,
        stiltsM: 1.8,
        yawDeg: 0,
        kind: 'admin-tower',
        wallColor: '#e04f2a',
        accentColor: '#f8fafc',
        roofColor: '#94a3b8',
        summary:
          'Iconic 3-storey elevated crimson-orange steel complex housing JARE command, mess hall, comms, and medical facilities.',
      },
      {
        id: 'syowa-quarters',
        name: 'Summer & Residence Wing',
        category: 'Living Quarters',
        xM: -34,
        zM: 8,
        widthM: 24,
        lengthM: 11,
        heightM: 6.2,
        stiltsM: 1.2,
        yawDeg: 12,
        kind: 'hall',
        wallColor: '#ea580c',
        accentColor: '#e2e8f0',
        roofColor: '#64748b',
        summary:
          'Modular bright-orange berthing wing connected via storm-proof steel catwalks above drifting snow.',
      },
      {
        id: 'syowa-power-lab',
        name: 'Observation & Power Block',
        category: 'Earth Science',
        xM: 32,
        zM: 12,
        widthM: 20,
        lengthM: 10,
        heightM: 5.8,
        stiltsM: 0.8,
        yawDeg: -10,
        kind: 'annex',
        wallColor: '#dc2626',
        accentColor: '#cbd5e1',
        roofColor: '#475569',
        summary:
          'Houses upper-atmosphere lidar, auroral all-sky optics, and insulated fuel-heated power generators.',
      },
      {
        id: 'syowa-radome-main',
        name: '11 m Satellite Tracking Radome',
        category: 'Telemetry',
        xM: 26,
        zM: -26,
        widthM: 11.0,
        lengthM: 11.0,
        heightM: 11.0,
        stiltsM: 3.6,
        yawDeg: 0,
        kind: 'radome',
        wallColor: '#f8fafc',
        accentColor: '#dc2626',
        roofColor: '#f8fafc',
        summary:
          '11 m spherical geodesic radome perched on coastal gneiss rock for polar satellite telemetry and aurora monitoring.',
      },
      {
        id: 'syowa-radome-aux',
        name: 'Meteorological Radar Dome',
        category: 'Weather Radar',
        xM: 44,
        zM: -18,
        widthM: 6.4,
        lengthM: 6.4,
        heightM: 6.4,
        stiltsM: 3.2,
        yawDeg: 0,
        kind: 'radome',
        wallColor: '#f1f5f9',
        accentColor: '#ea580c',
        roofColor: '#f1f5f9',
        summary:
          'Secondary weather-tracking radome overlooking the Ongul Strait sea ice toward the Antarctic continent.',
      },
      {
        id: 'syowa-pansy',
        name: 'PANSY Atmospheric Radar Field',
        category: 'Upper Atmosphere',
        xM: -46,
        zM: -34,
        widthM: 28,
        lengthM: 24,
        heightM: 4.5,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'pansy-array',
        wallColor: '#94a3b8',
        accentColor: '#f97316',
        roofColor: '#cbd5e1',
        summary:
          'Large VHF phased-array dipole field probing Antarctic mesosphere, stratosphere, and troposphere winds.',
      },
      {
        id: 'syowa-turbine',
        name: 'Ongul Wind Turbine',
        category: 'Clean Energy',
        xM: -24,
        zM: -48,
        widthM: 3.2,
        lengthM: 3.2,
        heightM: 18.5,
        stiltsM: 0,
        yawDeg: 35,
        kind: 'wind-turbine',
        wallColor: '#f8fafc',
        accentColor: '#dc2626',
        roofColor: '#f8fafc',
        summary:
          '18.5 m polar-grade wind turbine feeding auxiliary power into Syowa’s station microgrid.',
      },
    ],
    horizonRidges: [
      {
        id: 'syowa-continent-sheet',
        name: 'East Antarctic Ice Sheet Escarpment',
        azimuthDeg: 92,
        distM: 6200,
        peakRelM: 480,
        widthM: 14000,
        summary:
          'Rising glacier wall of the Antarctic mainland 4–6 km east across the Ongul Strait sea ice.',
      },
      {
        id: 'syowa-west-ongul',
        name: 'West Ongul Island Hills',
        azimuthDeg: 268,
        distM: 2800,
        peakRelM: 48,
        widthM: 2400,
        summary:
          'Dark glacially scoured gneiss ridges of neighboring West Ongul Island across Naka-no-Seto strait.',
      },
      {
        id: 'syowa-langhovde',
        name: 'Langhovde Nunatak Coast',
        azimuthDeg: 168,
        distM: 21000,
        peakRelM: 540,
        widthM: 10500,
        summary:
          'Ice-free coastal mountains rising along the southern shore of Lützow-Holm Bay.',
      },
    ],
    stops: [
      { id: 'front', label: 'Main Admin Front', xM: -14, zM: 54, lookYawDeg: 16, lookPitchDeg: 6 },
      { id: 'radome-hill', label: '11m Radome Knoll', xM: 12, zM: -10, lookYawDeg: 45, lookPitchDeg: 10 },
      { id: 'pansy', label: 'PANSY Radar Array', xM: -26, zM: -18, lookYawDeg: -52, lookPitchDeg: 4 },
      { id: 'strait-view', label: 'Ice Strait Horizon', xM: 48, zM: 30, lookYawDeg: 95, lookPitchDeg: 5 },
    ],
    snowcatCoords: [
      { xM: -12, zM: 26, yawDeg: -38 },
      { xM: 20, zM: 28, yawDeg: 55 },
    ],
    propClusters: {
      fuelDrumsXZ: [46, 26],
      flagLineFrom: [38, 42],
      flagLineTo: [128, 72],
      rockCount: 90,
    },
  },

  qinling: {
    id: 'qinling',
    name: 'Qinling Station',
    shortName: 'Qinling',
    country: 'China',
    region: 'Inexpressible Island · Terra Nova Bay, Ross Sea',
    lat: -74.93,
    lon: 163.7,
    baseElevationM: 20,
    biome: 'coastal-island',
    sunAzimuthDeg: 34,
    sunElevationDeg: 27,
    startPos: { xM: -12, zM: 52, yawDeg: 14 },
    structures: [
      {
        id: 'qinling-main-wing',
        name: 'Qinling Main Aerodynamic Wing',
        category: 'Southern Cross Core',
        xM: 0,
        zM: 0,
        widthM: 54,
        lengthM: 18,
        heightM: 8.6,
        stiltsM: 3.4,
        yawDeg: -10,
        kind: 'elevated-deck',
        wallColor: '#e2e8f0',
        accentColor: '#b91c1c',
        roofColor: '#94a3b8',
        summary:
          'China’s 5th Antarctic station (est. 2024), elevated on aerodynamic steel stilts above Inexpressible Island’s windswept 20 m coastal granite terrace to withstand katabatic gusts.',
      },
      {
        id: 'qinling-science-block',
        name: 'Ross Sea Science & Energy Wing',
        category: 'Marine & Climate Lab',
        xM: -38,
        zM: 10,
        widthM: 22,
        lengthM: 11,
        heightM: 6.0,
        stiltsM: 1.6,
        yawDeg: 12,
        kind: 'annex',
        wallColor: '#b91c1c',
        accentColor: '#fbbf24',
        roofColor: '#475569',
        summary:
          'Houses coastal oceanography, atmospheric chemistry, sea-ice monitoring, and hybrid wind-solar power systems.',
      },
      {
        id: 'qinling-radome',
        name: 'Terra Nova Satellite Radome',
        category: 'Communications',
        xM: 34,
        zM: -18,
        widthM: 9.0,
        lengthM: 9.0,
        heightM: 8.8,
        stiltsM: 3.2,
        yawDeg: 0,
        kind: 'radome',
        wallColor: '#f8fafc',
        accentColor: '#b91c1c',
        roofColor: '#f8fafc',
        summary:
          'Geodesic telemetry dome linking Terra Nova Bay marine moorings and polar-orbiting Earth observation satellites.',
      },
      {
        id: 'qinling-met-mast',
        name: 'Inexpressible Katabatic Wind Mast',
        category: 'Meteorology',
        xM: -18,
        zM: 28,
        widthM: 2.2,
        lengthM: 2.2,
        heightM: 22,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'met-mast',
        wallColor: '#ef4444',
        accentColor: '#f8fafc',
        roofColor: '#f8fafc',
        summary:
          'Measures the ferocious down-slope katabatic winds pouring off the Nansen Ice Shelf across Inexpressible Island.',
      },
      {
        id: 'qinling-helipad',
        name: 'Terra Nova Bay Cargo & Helipad',
        category: 'Logistics',
        xM: 34,
        zM: 30,
        widthM: 20,
        lengthM: 20,
        heightM: 0.25,
        stiltsM: 0,
        yawDeg: 0,
        kind: 'helipad',
        wallColor: '#334155',
        accentColor: '#fbbf24',
        roofColor: '#1e293b',
        summary:
          'Coastal granite apron serving Xue Long icebreaker helicopter shuttles overlooking the Ross Sea.',
      },
    ],
    horizonRidges: [
      {
        id: 'qinling-inexpressible-ridge',
        name: 'Inexpressible Island Granite Ridge',
        azimuthDeg: 338,
        distM: 2400,
        peakRelM: 185,
        widthM: 2600,
        summary:
          'Low wind-scoured granite moraine ridge (~200–390 m high) sheltering the northern end of Inexpressible Island.',
      },
      {
        id: 'qinling-mt-melbourne',
        name: 'Mount Melbourne Volcano (2,732 m)',
        azimuthDeg: 14,
        distM: 19500,
        peakRelM: 1180,
        widthM: 9200,
        summary:
          'Dormant stratovolcano standing ~42 km north-northeast across Terra Nova Bay (distinct from Qinling’s low 20 m coastal rock site!).',
      },
      {
        id: 'qinling-nansen-shelf',
        name: 'Nansen Ice Shelf Front',
        azimuthDeg: 236,
        distM: 11800,
        peakRelM: 48,
        widthM: 8800,
        summary:
          'Floating tabular glacier shelf across the bay feeding drifting sea ice into the Ross Sea polynya.',
      },
      {
        id: 'qinling-northern-foothills',
        name: 'Northern Foothills / Transantarctic Wall',
        azimuthDeg: 288,
        distM: 15200,
        peakRelM: 860,
        widthM: 11500,
        summary:
          'Coastal foothills and distant Transantarctic mountain wall rising steadily inland west of Terra Nova Bay.',
      },
    ],
    stops: [
      { id: 'front', label: 'Main Entrance', xM: -12, zM: 52, lookYawDeg: 14, lookPitchDeg: 5 },
      { id: 'melbourne', label: 'Mt. Melbourne View', xM: 24, zM: 32, lookYawDeg: 14, lookPitchDeg: 8 },
      { id: 'bay', label: 'Terra Nova Bay', xM: 42, zM: 22, lookYawDeg: 118, lookPitchDeg: 4 },
      { id: 'nansen', label: 'Nansen Shelf Horizon', xM: -28, zM: 26, lookYawDeg: -124, lookPitchDeg: 6 },
    ],
    snowcatCoords: [
      { xM: -18, zM: 22, yawDeg: 32 },
      { xM: 22, zM: 24, yawDeg: -48 },
    ],
    propClusters: {
      fuelDrumsXZ: [-48, -16],
      flagLineFrom: [20, 42],
      flagLineTo: [64, 118],
      rockCount: 92,
    },
  },
};

const blueprintCache = new Map<string, WalkStationBlueprint>();

export function getWalkStationBlueprint(stationId: WalkStationId): WalkStationBlueprint {
  if (WALK_STATION_BLUEPRINTS[stationId]) {
    return WALK_STATION_BLUEPRINTS[stationId];
  }
  const cached = blueprintCache.get(stationId);
  if (cached) return cached;

  const st = RESEARCH_STATIONS.find((s) => s.id === stationId) ?? RESEARCH_STATIONS[0];
  const generated = buildGenericBlueprint(st);
  blueprintCache.set(stationId, generated);
  return generated;
}
