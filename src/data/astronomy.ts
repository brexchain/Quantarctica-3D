/**
 * Accurate Sun–Earth–Moon orbital mechanics for explaining axial tilt,
 * polar day/night, perihelion vs aphelion distance, and lunar phases.
 */

export const PERIHELION_KM = 147_098_074;
export const APHELION_KM = 152_097_701;
export const MEAN_AU_KM = 149_597_870.7;
export const ORBIT_ECCENTRICITY = 0.01671;
export const EARTH_OBLIQUITY_DEG = 23.44;
export const MOON_ORBIT_INCLINATION_DEG = 5.14;
export const SYNODIC_MONTH_DAYS = 29.530588;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface SolarOrbitalState {
  dayOfYear: number; // 1..365
  dateLabel: string;
  monthIndex: number; // 0..11
  /** Orbital angle where 0 = Dec Solstice (~day 355), PI/2 = Mar Equinox, PI = Jun Solstice, 3PI/2 = Sep Equinox */
  orbitAngleRad: number;
  /** Heliocentric distance in km */
  distanceKm: number;
  /** Distance above perihelion in km */
  deltaFromPerihelionKm: number;
  /** Distance in AU */
  distanceAu: number;
  /** Solar irradiance relative to perihelion (100% at perihelion, ~93.5% at aphelion) */
  relativeIrradiancePct: number;
  /** Percentage stronger/weaker compared to mean 1 AU */
  irradianceVsMeanPct: number;
  /** Solar declination (latitude where Sun is directly overhead at solar noon) */
  declinationDeg: number;
  /** Subsolar longitude at given UTC hour */
  subsolarLonDeg: number;
  /** Moon phase angle in [0, 2*PI): 0 = New, PI/2 = First Quarter, PI = Full, 3PI/2 = Last Quarter */
  moonPhaseRad: number;
  moonIlluminationPct: number;
  moonPhaseName: string;
  moonSubLatDeg: number;
  northSeason: string;
  southSeason: string;
  milestoneLabel: string | null;
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function dayOfYearToDateLabel(dayOfYear: number): { label: string; monthIndex: number } {
  let d = ((Math.round(dayOfYear) - 1) % 365 + 365) % 365 + 1;
  for (let m = 0; m < 12; m++) {
    if (d <= MONTH_DAYS[m]) {
      return { label: `${MONTH_NAMES[m]} ${d}`, monthIndex: m };
    }
    d -= MONTH_DAYS[m];
  }
  return { label: 'Dec 31', monthIndex: 11 };
}

export function getTodayDayOfYear(date = new Date()): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const now = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.max(1, Math.min(365, Math.floor((now - start) / 86400000) + 1));
}

export function computeOrbitalState(
  dayOfYearRaw: number,
  utcHour = 12,
  axialTiltDeg = EARTH_OBLIQUITY_DEG
): SolarOrbitalState {
  const dayOfYear = ((dayOfYearRaw - 1) % 365 + 365) % 365 + 1;
  const { label: dateLabel, monthIndex } = dayOfYearToDateLabel(dayOfYear);

  // Mean anomaly measured from Perihelion (~Jan 3, day 3)
  const M = ((dayOfYear - 3) / 365.2422) * Math.PI * 2;
  // First-order + second-order Kepler approximation for true anomaly ν
  const nu = M + 2 * ORBIT_ECCENTRICITY * Math.sin(M) + 1.25 * ORBIT_ECCENTRICITY ** 2 * Math.sin(2 * M);

  // Heliocentric distance in km using Kepler's ellipse equation
  const distanceKm =
    (MEAN_AU_KM * (1 - ORBIT_ECCENTRICITY ** 2)) / (1 + ORBIT_ECCENTRICITY * Math.cos(nu));
  const deltaFromPerihelionKm = Math.max(0, distanceKm - PERIHELION_KM);
  const distanceAu = distanceKm / MEAN_AU_KM;

  // Inverse square law for sunlight intensity
  const relativeIrradiancePct = (PERIHELION_KM / distanceKm) ** 2 * 100;
  const irradianceVsMeanPct = ((MEAN_AU_KM / distanceKm) ** 2 - 1) * 100;

  // Orbital angle anchored at Dec Solstice (day ~355 => orbitAngle = 0)
  // Using Dec 21 = 355 as reference so Dec Solstice sits on +X side pointing South Pole toward Sun
  const orbitAngleRad = (((dayOfYear - 355) / 365.2422) * Math.PI * 2 + Math.PI * 2) % (Math.PI * 2);

  // Solar declination driven by the interactive axial tilt
  const declinationDeg = -axialTiltDeg * Math.cos(orbitAngleRad);

  // Subsolar longitude moves westward 15°/hour from 12:00 UTC at 0°
  let subsolarLonDeg = (12 - utcHour) * 15;
  while (subsolarLonDeg > 180) subsolarLonDeg -= 360;
  while (subsolarLonDeg < -180) subsolarLonDeg += 360;

  // Approximate lunar phase anchored to a real known New Moon (Jan 18, 2026 ~ day 18)
  const lunarCycles = (dayOfYear - 18 + utcHour / 24) / SYNODIC_MONTH_DAYS;
  const moonPhaseRad = ((lunarCycles % 1) + 1) % 1 * Math.PI * 2;
  const moonIlluminationPct = ((1 - Math.cos(moonPhaseRad)) / 2) * 100;
  const phaseFrac = moonPhaseRad / (Math.PI * 2);
  let moonPhaseName = 'New Moon';
  if (phaseFrac >= 0.04 && phaseFrac < 0.21) moonPhaseName = 'Waxing Crescent';
  else if (phaseFrac >= 0.21 && phaseFrac < 0.29) moonPhaseName = 'First Quarter';
  else if (phaseFrac >= 0.29 && phaseFrac < 0.46) moonPhaseName = 'Waxing Gibbous';
  else if (phaseFrac >= 0.46 && phaseFrac < 0.54) moonPhaseName = 'Full Moon';
  else if (phaseFrac >= 0.54 && phaseFrac < 0.71) moonPhaseName = 'Waning Gibbous';
  else if (phaseFrac >= 0.71 && phaseFrac < 0.79) moonPhaseName = 'Last Quarter';
  else if (phaseFrac >= 0.79 && phaseFrac < 0.96) moonPhaseName = 'Waning Crescent';

  // Moon declination varies ~±(obliquity ± 5.14°) over its nodal/draconic cycle
  const moonSubLatDeg =
    Math.sin(moonPhaseRad + orbitAngleRad) * (MOON_ORBIT_INCLINATION_DEG + axialTiltDeg * 0.45);

  let northSeason = 'Winter';
  let southSeason = 'Summer';
  if (dayOfYear >= 79 && dayOfYear < 172) {
    northSeason = 'Spring';
    southSeason = 'Autumn';
  } else if (dayOfYear >= 172 && dayOfYear < 265) {
    northSeason = 'Summer';
    southSeason = 'Winter';
  } else if (dayOfYear >= 265 && dayOfYear < 355) {
    northSeason = 'Autumn';
    southSeason = 'Spring';
  }

  let milestoneLabel: string | null = null;
  if (Math.abs(dayOfYear - 3) <= 2) milestoneLabel = 'Perihelion (Closest to Sun)';
  else if (Math.abs(dayOfYear - 79) <= 2) milestoneLabel = 'March Equinox';
  else if (Math.abs(dayOfYear - 172) <= 2) milestoneLabel = 'June Solstice';
  else if (Math.abs(dayOfYear - 185) <= 2) milestoneLabel = 'Aphelion (Farthest from Sun)';
  else if (Math.abs(dayOfYear - 265) <= 2) milestoneLabel = 'September Equinox';
  else if (Math.abs(dayOfYear - 355) <= 2) milestoneLabel = 'December Solstice';

  return {
    dayOfYear,
    dateLabel,
    monthIndex,
    orbitAngleRad,
    distanceKm,
    deltaFromPerihelionKm,
    distanceAu,
    relativeIrradiancePct,
    irradianceVsMeanPct,
    declinationDeg,
    subsolarLonDeg,
    moonPhaseRad,
    moonIlluminationPct,
    moonPhaseName,
    moonSubLatDeg,
    northSeason,
    southSeason,
    milestoneLabel,
  };
}

/**
 * Daylight duration in hours (0..24) at a given latitude & solar declination.
 */
export function computeDaylightHours(latDeg: number, declinationDeg: number): number {
  const latR = latDeg * DEG2RAD;
  const decR = declinationDeg * DEG2RAD;
  const cosH0 = -Math.tan(latR) * Math.tan(decR);
  if (cosH0 <= -1) return 24;
  if (cosH0 >= 1) return 0;
  return (2 * Math.acos(cosH0) * RAD2DEG) / 15;
}

/**
 * Peak solar noon elevation angle (degrees above horizon, 0..90) at latitude.
 */
export function computeNoonElevationDeg(latDeg: number, declinationDeg: number): number {
  return Math.max(0, 90 - Math.abs(latDeg - declinationDeg));
}

/**
 * Solar elevation at a specific lat/lon given solar declination and subsolar longitude.
 */
export function computeInstantSolarElevation(
  latDeg: number,
  lonDeg: number,
  declinationDeg: number,
  subsolarLonDeg: number
): number {
  const latR = latDeg * DEG2RAD;
  const decR = declinationDeg * DEG2RAD;
  const haR = (lonDeg - subsolarLonDeg) * DEG2RAD;
  const sinAlt = Math.sin(latR) * Math.sin(decR) + Math.cos(latR) * Math.cos(decR) * Math.cos(haR);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD2DEG;
}

export function formatDaylight(hours: number): string {
  if (hours >= 23.95) return '24h (Midnight Sun)';
  if (hours <= 0.05) return '0h (Polar Night)';
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export const SEASON_MILESTONES: Array<{
  day: number;
  short: string;
  title: string;
  subtitle: string;
  color: string;
}> = [
  { day: 3, short: 'Jan 3 · Perihelion', title: 'Perihelion', subtitle: '147.10M km (Closest)', color: '#fb923c' },
  { day: 79, short: 'Mar 20 · Equinox', title: 'March Equinox', subtitle: '12h day worldwide', color: '#94a3b8' },
  { day: 172, short: 'Jun 21 · Solstice', title: 'June Solstice', subtitle: 'N. Summer / S. Polar Night', color: '#38bdf8' },
  { day: 185, short: 'Jul 4 · Aphelion', title: 'Aphelion', subtitle: '152.10M km (+5.0M km)', color: '#60a5fa' },
  { day: 265, short: 'Sep 22 · Equinox', title: 'Sept Equinox', subtitle: '12h day worldwide', color: '#94a3b8' },
  { day: 355, short: 'Dec 21 · Solstice', title: 'Dec Solstice', subtitle: 'S. Midnight Sun / N. Winter', color: '#fbbf24' },
];
