import {
  APHELION_KM,
  EARTH_OBLIQUITY_DEG,
  PERIHELION_KM,
  computeDaylightHours,
  computeNoonElevationDeg,
  computeOrbitalState,
} from './astronomy';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export const EARTH_EQUATOR_RADIUS_KM = 6378.137;
export const SIDEREAL_DAY_SEC = 86164.0905;
export const EARTH_OMEGA_RAD_S = (2 * Math.PI) / SIDEREAL_DAY_SEC;
export const GRAVITY_MEAN_M_S2 = 9.80665;
export const SPEED_OF_SOUND_KMH = 1234.8;

export interface SunrisePresetLocation {
  id: string;
  name: string;
  shortName: string;
  region: string;
  lat: number;
  lon: number;
}

export const SUNRISE_LOCATIONS: SunrisePresetLocation[] = [
  { id: 'south-pole', name: 'South Pole', shortName: '90°S Pole', region: 'Antarctica', lat: -89.8, lon: 0 },
  { id: 'union-glacier', name: 'Union Glacier Camp', shortName: 'Union Glacier', region: 'Antarctica', lat: -79.77, lon: -83.26 },
  { id: 'cape-town', name: 'Cape Town', shortName: 'Cape Town', region: 'South Africa', lat: -33.92, lon: 18.42 },
  { id: 'sydney', name: 'Sydney', shortName: 'Sydney', region: 'Australia', lat: -33.87, lon: 151.21 },
  { id: 'equator', name: 'Quito / Equator (0°)', shortName: 'Equator 0°', region: '0° Latitude', lat: 0.0, lon: -78.47 },
  { id: 'new-york', name: 'New York', shortName: 'New York', region: 'North America', lat: 40.71, lon: -74.01 },
  { id: 'munich', name: 'Munich', shortName: 'Munich', region: 'Central Europe', lat: 48.14, lon: 11.58 },
  { id: 'tromso', name: 'Tromsø', shortName: 'Tromsø', region: 'Arctic Norway', lat: 69.65, lon: 18.96 },
  { id: 'north-pole', name: 'North Pole', shortName: '90°N Pole', region: 'Arctic Ocean', lat: 89.8, lon: 0 },
];

export interface SunEventStats {
  status: 'normal' | 'midnight-sun' | 'polar-night';
  sunriseAzimuthDeg: number | null; // 0=N, 90=E, 180=S, 270=W
  sunsetAzimuthDeg: number | null;
  sunriseCompass: string;
  sunsetCompass: string;
  daylightHours: number;
  noonElevationDeg: number;
  /** Fraction of overhead sunlight received per m² of horizontal ground (sin(noonElev)) */
  beamIntensityPct: number;
  /** Ground area illuminated by a 1 m² perpendicular beam (1 / sin(noonElev)) */
  footprintAreaM2: number | null;
  /** Relative distance irradiance vs perihelion (93.5%–100%) */
  distanceIrradiancePct: number;
  /** Combined noon energy proxy vs overhead at perihelion */
  combinedNoonPct: number;
  distanceKm: number;
  declinationDeg: number;
}

export interface SeasonalComparison {
  selected: SunEventStats;
  decSolstice: SunEventStats;
  junSolstice: SunEventStats;
  equinox: SunEventStats;
  summerLocal: SunEventStats;
  winterLocal: SunEventStats;
  localHemisphere: 'north' | 'south' | 'equator';
  azimuthSwingDeg: number | null;
  daylightDiffHours: number;
  noonElevDiffDeg: number;
  /** Ratio of summer noon energy/m² to winter noon energy/m² */
  tiltEnergyRatio: number | null;
  /** Ratio of perihelion to aphelion distance irradiance (always ~1.069) */
  distanceEnergyRatio: number;
}

export interface SpinPhysicsStats {
  latDeg: number;
  radiusFromAxisKm: number;
  speedMs: number;
  speedKmh: number;
  mach: number;
  speedAnalogy: string;
  centrifugalAccelMs2: number;
  gravityN: number;
  centrifugalN: number;
  apparentWeightKg: number;
  liftGrams: number;
  pctOfGravity: number;
  gravityToCentrifugalRatio: number | null;
  /** Angle between outward centrifugal vector and local vertical up (equals |lat|) */
  offVerticalDeg: number;
  /** Horizontal equatorward pull component (m/s²) */
  equatorwardAccelMs2: number;
  rpm: number;
}

const COMPASS_16 = [
  'N', 'NNE', 'NE', 'ENE',
  'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW',
  'W', 'WNW', 'NW', 'NNW',
];

export function azimuthToCompass(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  return COMPASS_16[Math.round(norm / 22.5) % 16];
}

export function computeSunEventsForDate(
  latDeg: number,
  dayOfYear: number,
  axialTiltDeg = EARTH_OBLIQUITY_DEG
): SunEventStats {
  const orb = computeOrbitalState(dayOfYear, 12, axialTiltDeg);
  const clampedLat = Math.max(-89.9, Math.min(89.9, latDeg));
  const latR = clampedLat * DEG2RAD;
  const decR = orb.declinationDeg * DEG2RAD;

  const daylightHours = computeDaylightHours(clampedLat, orb.declinationDeg);
  const noonElevationDeg = computeNoonElevationDeg(clampedLat, orb.declinationDeg);
  const sinNoon = Math.sin(Math.max(0, noonElevationDeg) * DEG2RAD);
  const beamIntensityPct = Math.max(0, sinNoon * 100);
  const footprintAreaM2 = sinNoon > 0.03 ? 1 / sinNoon : null;
  const distanceIrradiancePct = orb.relativeIrradiancePct;
  const combinedNoonPct = (beamIntensityPct * distanceIrradiancePct) / 100;

  // Spherical sunrise azimuth formula: cos(A) = sin(δ) / cos(φ)
  const cosPhi = Math.max(1e-5, Math.cos(latR));
  const cosA = Math.sin(decR) / cosPhi;

  if (cosA >= 1) {
    // Sun never sets if dec & lat share same hemisphere; never rises if opposite
    if (clampedLat * orb.declinationDeg >= 0) {
      return {
        status: 'midnight-sun',
        sunriseAzimuthDeg: null,
        sunsetAzimuthDeg: null,
        sunriseCompass: 'Never sets',
        sunsetCompass: 'Never sets',
        daylightHours: 24,
        noonElevationDeg,
        beamIntensityPct,
        footprintAreaM2,
        distanceIrradiancePct,
        combinedNoonPct,
        distanceKm: orb.distanceKm,
        declinationDeg: orb.declinationDeg,
      };
    }
    return {
      status: 'polar-night',
      sunriseAzimuthDeg: null,
      sunsetAzimuthDeg: null,
      sunriseCompass: 'Never rises',
      sunsetCompass: 'Never rises',
      daylightHours: 0,
      noonElevationDeg: 0,
      beamIntensityPct: 0,
      footprintAreaM2: null,
      distanceIrradiancePct,
      combinedNoonPct: 0,
      distanceKm: orb.distanceKm,
      declinationDeg: orb.declinationDeg,
    };
  }
  if (cosA <= -1) {
    if (clampedLat * orb.declinationDeg >= 0) {
      return {
        status: 'midnight-sun',
        sunriseAzimuthDeg: null,
        sunsetAzimuthDeg: null,
        sunriseCompass: 'Never sets',
        sunsetCompass: 'Never sets',
        daylightHours: 24,
        noonElevationDeg,
        beamIntensityPct,
        footprintAreaM2,
        distanceIrradiancePct,
        combinedNoonPct,
        distanceKm: orb.distanceKm,
        declinationDeg: orb.declinationDeg,
      };
    }
    return {
      status: 'polar-night',
      sunriseAzimuthDeg: null,
      sunsetAzimuthDeg: null,
      sunriseCompass: 'Never rises',
      sunsetCompass: 'Never rises',
      daylightHours: 0,
      noonElevationDeg: 0,
      beamIntensityPct: 0,
      footprintAreaM2: null,
      distanceIrradiancePct,
      combinedNoonPct: 0,
      distanceKm: orb.distanceKm,
      declinationDeg: orb.declinationDeg,
    };
  }

  const riseAz = Math.acos(cosA) * RAD2DEG;
  const setAz = 360 - riseAz;

  return {
    status: 'normal',
    sunriseAzimuthDeg: riseAz,
    sunsetAzimuthDeg: setAz,
    sunriseCompass: azimuthToCompass(riseAz),
    sunsetCompass: azimuthToCompass(setAz),
    daylightHours,
    noonElevationDeg,
    beamIntensityPct,
    footprintAreaM2,
    distanceIrradiancePct,
    combinedNoonPct,
    distanceKm: orb.distanceKm,
    declinationDeg: orb.declinationDeg,
  };
}

export function computeSeasonalComparison(
  latDeg: number,
  dayOfYear: number,
  axialTiltDeg = EARTH_OBLIQUITY_DEG
): SeasonalComparison {
  const selected = computeSunEventsForDate(latDeg, dayOfYear, axialTiltDeg);
  const decSolstice = computeSunEventsForDate(latDeg, 355, axialTiltDeg);
  const junSolstice = computeSunEventsForDate(latDeg, 172, axialTiltDeg);
  const equinox = computeSunEventsForDate(latDeg, 79, axialTiltDeg);

  const localHemisphere: 'north' | 'south' | 'equator' =
    Math.abs(latDeg) < 2 ? 'equator' : latDeg > 0 ? 'north' : 'south';
  const summerLocal = localHemisphere === 'north' ? junSolstice : decSolstice;
  const winterLocal = localHemisphere === 'north' ? decSolstice : junSolstice;

  let azimuthSwingDeg: number | null = null;
  if (
    summerLocal.sunriseAzimuthDeg !== null &&
    winterLocal.sunriseAzimuthDeg !== null
  ) {
    azimuthSwingDeg = Math.abs(
      winterLocal.sunriseAzimuthDeg - summerLocal.sunriseAzimuthDeg
    );
  }

  const daylightDiffHours = Math.abs(summerLocal.daylightHours - winterLocal.daylightHours);
  const noonElevDiffDeg = Math.abs(summerLocal.noonElevationDeg - winterLocal.noonElevationDeg);
  const tiltEnergyRatio =
    winterLocal.beamIntensityPct > 0.5
      ? summerLocal.beamIntensityPct / winterLocal.beamIntensityPct
      : null;
  const distanceEnergyRatio = (APHELION_KM / PERIHELION_KM) ** 2;

  return {
    selected,
    decSolstice,
    junSolstice,
    equinox,
    summerLocal,
    winterLocal,
    localHemisphere,
    azimuthSwingDeg,
    daylightDiffHours,
    noonElevDiffDeg,
    tiltEnergyRatio,
    distanceEnergyRatio,
  };
}

export function computeSpinPhysics(latDeg: number, personWeightKg = 80): SpinPhysicsStats {
  const absLatR = Math.abs(latDeg) * DEG2RAD;
  const cosLat = Math.max(0, Math.cos(absLatR));
  const sinLat = Math.sin(absLatR);

  const radiusFromAxisKm = EARTH_EQUATOR_RADIUS_KM * cosLat;
  const radiusM = radiusFromAxisKm * 1000;
  const speedMs = EARTH_OMEGA_RAD_S * radiusM;
  const speedKmh = speedMs * 3.6;
  const mach = speedKmh / SPEED_OF_SOUND_KMH;

  let speedAnalogy = 'Standing near the pivot — rotating once every 24h';
  if (speedKmh >= 1500) {
    speedAnalogy = `Mach ${mach.toFixed(2)} — faster than a fighter jet or Concorde on cruise!`;
  } else if (speedKmh >= 1235) {
    speedAnalogy = `Supersonic (Mach ${mach.toFixed(2)}) — faster than the speed of sound!`;
  } else if (speedKmh >= 850) {
    speedAnalogy = `${(speedKmh / 900).toFixed(2)}× a Boeing 787 airliner at full cruise`;
  } else if (speedKmh >= 450) {
    speedAnalogy = `${(speedKmh / 320).toFixed(1)}× faster than a Shinkansen bullet train`;
  } else if (speedKmh >= 200) {
    speedAnalogy = `${(speedKmh / 300).toFixed(2)}× a Formula 1 car on a long straight`;
  } else if (speedKmh >= 60) {
    speedAnalogy = 'Like cruising nonstop down an Autobahn highway';
  } else if (speedKmh >= 5) {
    speedAnalogy = 'Like a relaxed jog around a circular track';
  }

  const centrifugalAccelMs2 = EARTH_OMEGA_RAD_S ** 2 * radiusM;
  const gravityN = personWeightKg * GRAVITY_MEAN_M_S2;
  const centrifugalN = personWeightKg * centrifugalAccelMs2;
  // Vertical upward component reduces apparent scale reading slightly
  const verticalLiftN = centrifugalN * cosLat;
  const liftGrams = (verticalLiftN / GRAVITY_MEAN_M_S2) * 1000;
  const apparentWeightKg = Math.max(0, personWeightKg - liftGrams / 1000);
  const pctOfGravity = (centrifugalAccelMs2 / GRAVITY_MEAN_M_S2) * 100;
  const gravityToCentrifugalRatio =
    centrifugalAccelMs2 > 1e-6 ? GRAVITY_MEAN_M_S2 / centrifugalAccelMs2 : null;

  return {
    latDeg,
    radiusFromAxisKm,
    speedMs,
    speedKmh,
    mach,
    speedAnalogy,
    centrifugalAccelMs2,
    gravityN,
    centrifugalN,
    apparentWeightKg,
    liftGrams,
    pctOfGravity,
    gravityToCentrifugalRatio,
    offVerticalDeg: Math.abs(latDeg),
    equatorwardAccelMs2: centrifugalAccelMs2 * sinLat,
    rpm: 60 / SIDEREAL_DAY_SEC,
  };
}

export function formatHourClock(hourRaw: number): string {
  const h = ((hourRaw % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Standard solar Equation of Time (minutes) — produces the East-West figure-8 Analemma width.
 * Positive values mean the Sun runs ahead of clock time (sundial fast).
 */
export function computeEquationOfTimeMin(dayOfYear: number): number {
  const B = ((dayOfYear - 81) / 365) * 2 * Math.PI;
  return 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
}

/**
 * Solar declination approximation for a given dayOfYear and axial tilt.
 */
export function computeDeclinationDeg(dayOfYear: number, axialTiltDeg = EARTH_OBLIQUITY_DEG): number {
  const orbitAngleRad = (((dayOfYear - 355) / 365.2422) * Math.PI * 2 + Math.PI * 2) % (Math.PI * 2);
  return -axialTiltDeg * Math.cos(orbitAngleRad);
}

export interface WanderingPlanet {
  id: string;
  name: string;
  symbol: string;
  color: string;
  /** Visual orbital angle around the Earth/celestial sphere relative to Sun direction (radians) */
  angleRad: number;
  /** Slight inclination off the ecliptic */
  inclinationRad: number;
  orbitDist: number;
  size: number;
}

/**
 * Approximate relative sky positions of the 5 classical "wandering stars" (naked-eye planets)
 * across a 365-day year, drifting smoothly against the background constellations.
 */
export function computeWanderingPlanets(dayOfYear: number): WanderingPlanet[] {
  const d = dayOfYear / 365.2422;
  const specs = [
    { id: 'mercury', name: 'Mercury', symbol: '☿', color: '#cbd5e1', periodYr: 0.2408, phase0: 0.4, incl: 0.12, dist: 5.15, size: 0.085 },
    { id: 'venus', name: 'Venus', symbol: '♀', color: '#fde68a', periodYr: 0.6152, phase0: 1.9, incl: 0.06, dist: 5.65, size: 0.12 },
    { id: 'mars', name: 'Mars', symbol: '♂', color: '#fb7185', periodYr: 1.8808, phase0: 3.1, incl: -0.04, dist: 6.25, size: 0.105 },
    { id: 'jupiter', name: 'Jupiter', symbol: '♃', color: '#fdba74', periodYr: 11.862, phase0: 4.5, incl: 0.025, dist: 6.95, size: 0.185 },
    { id: 'saturn', name: 'Saturn', symbol: '♄', color: '#e9d5ff', periodYr: 29.457, phase0: 5.6, incl: -0.05, dist: 7.65, size: 0.155 },
  ];
  return specs.map((s) => ({
    id: s.id,
    name: s.name,
    symbol: s.symbol,
    color: s.color,
    // Relative drift rate against the Sun direction
    angleRad: s.phase0 + (d / s.periodYr) * Math.PI * 2 - d * Math.PI * 0.45,
    inclinationRad: s.incl,
    orbitDist: s.dist,
    size: s.size,
  }));
}
