import { RESEARCH_STATIONS, getClimatologyWeather } from '../data/antarcticaData';
import type { HourlyPoint, StationWeather } from '../types';

export interface LiveWeatherResult {
  weatherByStation: Record<string, StationWeather>;
  source: 'live' | 'climatology';
  fetchedAt: Date;
}

/**
 * Compute approximate real-time subsolar point & solar elevation angle (deg)
 * for any Antarctic latitude/longitude at the given UTC Date.
 */
export function getSolarPosition(date: Date): { subsolarLat: number; subsolarLon: number } {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOfYear = (date.getTime() - startOfYear.getTime()) / 86400000 + 1;
  // Solar declination approximation (deg)
  const subsolarLat = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  // Subsolar longitude moves westward 15°/hour from 12:00 UTC at 0°
  let subsolarLon = (12 - utcHours) * 15;
  if (subsolarLon > 180) subsolarLon -= 360;
  if (subsolarLon < -180) subsolarLon += 360;
  return { subsolarLat, subsolarLon };
}

export function getSolarElevationDeg(lat: number, lon: number, date = new Date()): number {
  const { subsolarLat, subsolarLon } = getSolarPosition(date);
  const rad = Math.PI / 180;
  const latR = lat * rad;
  const decR = subsolarLat * rad;
  const haR = (lon - subsolarLon) * rad;
  const sinAlt =
    Math.sin(latR) * Math.sin(decR) + Math.cos(latR) * Math.cos(decR) * Math.cos(haR);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * (180 / Math.PI);
}

const BATCH_SIZE = 18;

/**
 * Fetch real-time current conditions AND 48-hour hourly forecast meteorogram data
 * across all Antarctic stations and field camps in parallel Open-Meteo chunks.
 */
export async function fetchAntarcticWeather(month: number): Promise<LiveWeatherResult> {
  const result: Record<string, StationWeather> = {};
  for (const st of RESEARCH_STATIONS) {
    result[st.id] = getClimatologyWeather(st, month);
  }

  const chunks: Array<typeof RESEARCH_STATIONS> = [];
  for (let i = 0; i < RESEARCH_STATIONS.length; i += BATCH_SIZE) {
    chunks.push(RESEARCH_STATIONS.slice(i, i + BATCH_SIZE));
  }

  let liveCount = 0;

  await Promise.allSettled(
    chunks.map(async (chunk) => {
      const lats = chunk.map((s) => s.lat.toFixed(3)).join(',');
      const lons = chunk.map((s) => s.lon.toFixed(3)).join(',');
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
        `&current=temperature_2m,relative_humidity_2m,surface_pressure,cloud_cover,wind_speed_10m,wind_direction_10m,weather_code` +
        `&hourly=temperature_2m,wind_speed_10m,surface_pressure,cloud_cover,snowfall` +
        `&forecast_days=2&wind_speed_unit=ms&timezone=UTC`;

      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 7000);
      try {
        const resp = await fetch(url, { signal: controller.signal });
        if (!resp.ok) return;

        const payload = await resp.json();
        const items = Array.isArray(payload) ? payload : [payload];
        if (items.length !== chunk.length) return;

        for (let i = 0; i < chunk.length; i++) {
          const st = chunk[i];
          const cur = items[i]?.current;
          const hr = items[i]?.hourly;

          const hourly: HourlyPoint[] = [];
          if (hr && Array.isArray(hr.time)) {
            const len = Math.min(48, hr.time.length);
            for (let h = 0; h < len; h += 2) {
              const tIso = String(hr.time[h]);
              const hh = tIso.slice(11, 13);
              const dd = tIso.slice(8, 10);
              hourly.push({
                timeIso: tIso,
                hourLabel: `${dd}/${hh}z`,
                temperatureC:
                  typeof hr.temperature_2m?.[h] === 'number' ? hr.temperature_2m[h] : 0,
                windSpeedMs:
                  typeof hr.wind_speed_10m?.[h] === 'number' ? hr.wind_speed_10m[h] : 0,
                pressureHpa:
                  typeof hr.surface_pressure?.[h] === 'number' ? hr.surface_pressure[h] : 982,
                cloudCoverPct:
                  typeof hr.cloud_cover?.[h] === 'number' ? hr.cloud_cover[h] : 50,
                snowfallCm:
                  typeof hr.snowfall?.[h] === 'number' ? hr.snowfall[h] : 0,
              });
            }
          }

          if (
            cur &&
            typeof cur.temperature_2m === 'number' &&
            typeof cur.wind_speed_10m === 'number'
          ) {
            result[st.id] = {
              stationId: st.id,
              temperatureC: cur.temperature_2m,
              windSpeedMs: cur.wind_speed_10m,
              windDirectionDeg:
                typeof cur.wind_direction_10m === 'number' ? cur.wind_direction_10m : 110,
              pressureHpa:
                typeof cur.surface_pressure === 'number' ? cur.surface_pressure : 982,
              humidityPct:
                typeof cur.relative_humidity_2m === 'number' ? cur.relative_humidity_2m : 68,
              cloudCoverPct:
                typeof cur.cloud_cover === 'number' ? cur.cloud_cover : 45,
              weatherCode: typeof cur.weather_code === 'number' ? cur.weather_code : 0,
              source: 'live',
              hourly: hourly.length > 0 ? hourly : result[st.id].hourly,
            };
            liveCount++;
          }
        }
      } finally {
        window.clearTimeout(timer);
      }
    })
  );

  return {
    weatherByStation: result,
    source: liveCount > 0 ? 'live' : 'climatology',
    fetchedAt: new Date(),
  };
}

export function describeWeatherCode(code: number): string {
  if (code === 0) return 'Clear polar sky';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Ice fog / mist';
  if (code >= 51 && code <= 67) return 'Freezing drizzle';
  if (code >= 71 && code <= 77) return 'Snowfall';
  if (code >= 80 && code <= 86) return 'Blowing snow';
  if (code >= 95) return 'Polar storm';
  return 'Overcast';
}
