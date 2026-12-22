/**
 * Geographic coastline definitions & preset NPC observer locations for the
 * true-shape Southern Hemisphere Spherical Cap (90°S to ~20°S).
 * Includes Antarctica, Southern South America, Southern Africa & Madagascar,
 * Australia & Tasmania, New Zealand, and key Sub-Antarctic islands.
 */

export type LatLon = [number, number];

export interface NpcLocationPreset {
  id: string;
  name: string;
  shortName: string;
  region: string;
  lat: number;
  lon: number;
  elevM: number;
}

export const NPC_LOCATIONS: NpcLocationPreset[] = [
  { id: 'south-pole', name: 'Amundsen–Scott South Pole', shortName: 'South Pole', region: 'Antarctica', lat: -90.0, lon: 0.0, elevM: 2835 },
  { id: 'union-glacier', name: 'Union Glacier Camp', shortName: 'Union Glacier', region: 'West Antarctica', lat: -79.768, lon: -83.262, elevM: 700 },
  { id: 'mcmurdo', name: 'McMurdo Station', shortName: 'McMurdo', region: 'Ross Sea', lat: -77.846, lon: 166.668, elevM: 10 },
  { id: 'rothera', name: 'Rothera Research Station', shortName: 'Rothera', region: 'Antarctic Peninsula', lat: -67.568, lon: -68.125, elevM: 4 },
  { id: 'sanae-iv', name: 'SANAE IV', shortName: 'SANAE IV', region: 'Queen Maud Land', lat: -71.673, lon: -2.84, elevM: 856 },
  { id: 'ushuaia', name: 'Ushuaia (Tierra del Fuego)', shortName: 'Ushuaia', region: 'South America', lat: -54.801, lon: -68.303, elevM: 30 },
  { id: 'cape-town', name: 'Cape Town (Table Bay)', shortName: 'Cape Town', region: 'South Africa', lat: -33.925, lon: 18.424, elevM: 25 },
  { id: 'hobart', name: 'Hobart', shortName: 'Hobart', region: 'Tasmania, Australia', lat: -42.882, lon: 147.327, elevM: 40 },
  { id: 'christchurch', name: 'Christchurch', shortName: 'Christchurch', region: 'New Zealand', lat: -43.532, lon: 172.636, elevM: 20 },
];

export const SOUTH_AMERICA_SOUTH: LatLon[] = [
  [-22, -70.3], [-24, -70.6], [-27, -71.0], [-30, -71.4], [-33, -71.7], [-36, -73.0],
  [-39.8, -73.4], [-42.5, -74.2], [-46.0, -75.0], [-49.5, -75.6], [-52.3, -74.5],
  [-54.8, -70.2], [-55.9, -67.3], [-54.8, -65.2], [-52.4, -68.5], [-50.0, -68.3],
  [-47.5, -65.9], [-44.5, -65.3], [-42.0, -63.8], [-39.0, -62.0], [-36.5, -56.8],
  [-34.6, -58.3], [-34.9, -54.8], [-33.0, -52.5], [-29.5, -49.6], [-25.5, -48.3],
  [-22.9, -43.2], [-22.0, -41.0], [-22.0, -55.0],
];

export const FALKLANDS: LatLon[] = [
  [-51.3, -61.2], [-51.1, -59.5], [-51.4, -57.8], [-52.3, -58.4], [-52.4, -60.6],
];

export const SOUTH_AFRICA_REGION: LatLon[] = [
  [-22.0, 14.2], [-23.0, 14.5], [-25.5, 14.8], [-28.6, 16.4], [-30.6, 17.5],
  [-32.5, 18.2], [-33.92, 18.37], [-34.36, 18.47], [-34.83, 20.0], [-34.2, 22.1],
  [-33.96, 25.6], [-33.0, 27.9], [-31.6, 29.5], [-29.85, 31.02], [-28.6, 32.3],
  [-26.9, 32.9], [-25.9, 32.6], [-24.5, 35.1], [-22.0, 35.5], [-22.0, 25.0],
];

export const MADAGASCAR_SOUTH: LatLon[] = [
  [-22.0, 43.8], [-23.5, 43.65], [-25.0, 44.0], [-25.6, 45.15], [-25.02, 47.0],
  [-23.6, 47.55], [-22.0, 48.05],
];

export const AUSTRALIA_SOUTH: LatLon[] = [
  [-22.0, 114.0], [-24.5, 113.4], [-26.5, 113.5], [-29.0, 114.6], [-32.0, 115.7],
  [-34.4, 115.1], [-35.1, 117.8], [-33.8, 121.9], [-32.2, 126.0], [-31.7, 130.5],
  [-32.8, 134.2], [-34.8, 135.8], [-35.6, 138.6], [-37.6, 140.4], [-38.4, 143.5],
  [-38.2, 146.5], [-39.1, 146.4], [-37.6, 149.9], [-35.2, 150.7], [-33.86, 151.25],
  [-32.0, 152.6], [-28.8, 153.6], [-26.0, 153.1], [-22.0, 150.0], [-22.0, 135.0],
];

export const TASMANIA: LatLon[] = [
  [-40.75, 144.8], [-40.9, 146.6], [-40.8, 148.2], [-42.2, 148.4], [-43.3, 147.9],
  [-43.6, 146.8], [-42.9, 145.4], [-41.8, 144.9],
];

export const NZ_SOUTH_ISLAND: LatLon[] = [
  [-40.6, 172.7], [-41.4, 174.1], [-42.3, 173.9], [-43.6, 173.1], [-44.9, 171.2],
  [-45.9, 170.6], [-46.6, 168.4], [-46.2, 166.7], [-44.6, 167.8], [-42.8, 170.8],
  [-41.2, 172.1],
];

export const NZ_NORTH_ISLAND: LatLon[] = [
  [-34.5, 172.7], [-35.2, 174.2], [-36.9, 174.9], [-37.7, 176.2], [-37.6, 178.4],
  [-39.2, 177.9], [-41.3, 175.4], [-41.3, 174.7], [-39.9, 175.0], [-39.2, 173.8],
  [-37.8, 174.7], [-36.4, 174.1],
];

export const SUB_ANTARCTIC_ISLANDS: Array<{ name: string; lat: number; lon: number; rx: number; ry: number }> = [
  { name: 'South Georgia', lat: -54.25, lon: -36.75, rx: 1.4, ry: 0.5 },
  { name: 'Kerguelen', lat: -49.25, lon: 69.2, rx: 1.2, ry: 0.8 },
  { name: 'Macquarie', lat: -54.6, lon: 158.9, rx: 0.4, ry: 0.6 },
  { name: 'Heard', lat: -53.1, lon: 73.5, rx: 0.4, ry: 0.35 },
  { name: 'Bouvet', lat: -54.4, lon: 3.4, rx: 0.3, ry: 0.25 },
  { name: 'Auckland Is.', lat: -50.7, lon: 166.1, rx: 0.45, ry: 0.4 },
];

export const SOUTHERN_CITIES: Array<{ name: string; lat: number; lon: number; r: number }> = [
  { name: 'Cape Town', lat: -33.92, lon: 18.42, r: 0.045 },
  { name: 'Durban', lat: -29.85, lon: 31.02, r: 0.036 },
  { name: 'Johannesburg', lat: -26.2, lon: 28.04, r: 0.04 },
  { name: 'Buenos Aires', lat: -34.6, lon: -58.38, r: 0.045 },
  { name: 'Ushuaia', lat: -54.8, lon: -68.3, r: 0.036 },
  { name: 'Punta Arenas', lat: -53.16, lon: -70.91, r: 0.036 },
  { name: 'Sydney', lat: -33.86, lon: 151.2, r: 0.044 },
  { name: 'Melbourne', lat: -37.81, lon: 144.96, r: 0.042 },
  { name: 'Adelaide', lat: -34.93, lon: 138.6, r: 0.036 },
  { name: 'Perth', lat: -31.95, lon: 115.86, r: 0.038 },
  { name: 'Hobart', lat: -42.88, lon: 147.33, r: 0.036 },
  { name: 'Auckland', lat: -36.85, lon: 174.76, r: 0.038 },
  { name: 'Christchurch', lat: -43.53, lon: 172.63, r: 0.036 },
];

export const SPHERE_LABELS: Array<{ id: string; text: string; lat: number; lon: number; tier: 'continent' | 'country' | 'city' | 'island' }> = [
  { id: 'sp-ant', text: 'ANTARCTICA', lat: -82.0, lon: 80.0, tier: 'continent' },
  { id: 'sp-sa', text: 'SOUTH AFRICA', lat: -29.5, lon: 24.5, tier: 'country' },
  { id: 'sp-ct', text: 'Cape Town', lat: -33.92, lon: 18.42, tier: 'city' },
  { id: 'sp-sam', text: 'SOUTH AMERICA', lat: -40.5, lon: -67.5, tier: 'country' },
  { id: 'sp-ush', text: 'Ushuaia · 54.8°S', lat: -54.8, lon: -68.3, tier: 'city' },
  { id: 'sp-aus', text: 'AUSTRALIA', lat: -28.0, lon: 134.0, tier: 'country' },
  { id: 'sp-tas', text: 'TASMANIA · Hobart', lat: -42.9, lon: 147.3, tier: 'city' },
  { id: 'sp-nz', text: 'NEW ZEALAND', lat: -42.5, lon: 172.2, tier: 'country' },
  { id: 'sp-sg', text: 'South Georgia', lat: -54.2, lon: -36.7, tier: 'island' },
  { id: 'sp-kg', text: 'Kerguelen', lat: -49.2, lon: 69.2, tier: 'island' },
  { id: 'sp-fk', text: 'Falklands', lat: -51.7, lon: -59.5, tier: 'island' },
];
