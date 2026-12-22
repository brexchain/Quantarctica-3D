import * as THREE from 'three';

/**
 * Procedural equirectangular Earth albedo + night-lights textures (1024x512)
 * with zero external network dependencies.
 * UV convention matches Three.js SphereGeometry:
 *   lon in [-180, 180] -> x = ((lon + 180) / 360) * width
 *   lat in [90, -90]   -> y = ((90 - lat) / 180) * height
 */

function polyToCanvas(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  w: number,
  h: number
) {
  ctx.beginPath();
  pts.forEach(([lat, lon], idx) => {
    const x = ((lon + 180) / 360) * w;
    const y = ((90 - lat) / 180) * h;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

const NORTH_AMERICA: Array<[number, number]> = [
  [70, -162], [72, -135], [69, -110], [64, -92], [62, -78], [58, -63], [52, -56],
  [44, -64], [41, -72], [35, -75], [25, -80], [29, -85], [29, -96], [22, -97],
  [18, -90], [21, -87], [15, -84], [9, -79], [8, -83], [16, -95], [22, -106],
  [30, -114], [34, -120], [42, -124], [49, -125], [58, -137], [60, -150], [56, -164],
];

const GREENLAND: Array<[number, number]> = [
  [60, -45], [66, -34], [76, -18], [82, -26], [81, -55], [75, -66], [68, -54], [61, -50],
];

const SOUTH_AMERICA: Array<[number, number]> = [
  [11, -75], [10, -63], [5, -52], [-1, -48], [-6, -35], [-15, -39], [-23, -43],
  [-34, -53], [-42, -64], [-52, -68], [-55, -67], [-50, -75], [-38, -73],
  [-24, -71], [-12, -77], [-4, -81], [5, -77],
];

const AFRICA: Array<[number, number]> = [
  [35, -6], [37, 10], [31, 32], [20, 38], [12, 43], [11, 51], [2, 45], [-10, 40],
  [-22, 35], [-29.8, 31], [-34.8, 20], [-33.9, 18.4], [-28, 16], [-18, 12],
  [-6, 12], [4, 9], [6, -2], [5, -10], [15, -17], [24, -15],
];

const MADAGASCAR: Array<[number, number]> = [
  [-12, 49], [-16, 50], [-25, 47], [-25.5, 44.5], [-20, 44], [-14, 47.5],
];

const EUROPE: Array<[number, number]> = [
  [36, -9], [43, -9], [44, -1], [48, -4], [52, 2], [55, 8], [58, 5], [64, 10],
  [70, 20], [70, 31], [66, 36], [60, 30], [56, 38], [50, 38], [46, 30], [42, 28],
  [37, 24], [40, 18], [38, 15], [44, 12], [43, 5], [38, 0],
];

const UK: Array<[number, number]> = [
  [50, -5], [51, 1], [54, 0], [58, -3], [57, -6], [53, -4],
];

const ASIA: Array<[number, number]> = [
  [70, 32], [73, 60], [74, 105], [72, 145], [67, 175], [60, 165], [52, 142],
  [42, 132], [35, 128], [38, 121], [31, 122], [22, 114], [12, 109], [8, 103],
  [1, 104], [14, 98], [22, 91], [16, 82], [8, 77], [22, 69], [25, 62], [26, 56],
  [21, 59], [13, 45], [20, 39], [31, 33], [36, 36], [41, 29], [46, 31], [50, 38],
  [56, 38], [60, 30], [66, 36],
];

const JAPAN: Array<[number, number]> = [
  [31, 130], [35, 140], [43, 145], [45, 141], [39, 139], [34, 133],
];

const AUSTRALIA: Array<[number, number]> = [
  [-12, 131], [-12, 142], [-22, 150], [-30, 153], [-37.5, 149.5], [-38, 141],
  [-34, 135], [-32, 126], [-34.5, 116], [-26, 113], [-19, 121], [-14, 126],
];

const NZ: Array<[number, number]> = [
  [-35, 173], [-41, 175], [-46.5, 167], [-43, 170], [-38, 174],
];

export function createEarthTextures(maxAnisotropy: number): {
  dayMap: THREE.CanvasTexture;
  nightMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;

  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = w;
  dayCanvas.height = h;
  const ctx = dayCanvas.getContext('2d')!;

  // Deep bathymetric ocean base
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
  oceanGrad.addColorStop(0, '#0f304f');
  oceanGrad.addColorStop(0.22, '#0c2f59');
  oceanGrad.addColorStop(0.5, '#0b3a6c');
  oceanGrad.addColorStop(0.78, '#0c2f59');
  oceanGrad.addColorStop(1, '#102b46');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle graticule lines every 30°
  ctx.strokeStyle = 'rgba(148, 197, 240, 0.14)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Draw landmasses with natural biome shading
  const drawLand = (poly: Array<[number, number]>, fill: string, stroke = 'rgba(218,228,238,0.22)') => {
    polyToCanvas(ctx, poly, w, h);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };

  drawLand(NORTH_AMERICA, '#47684e');
  drawLand(GREENLAND, '#d8e4ee');
  drawLand(SOUTH_AMERICA, '#3f6d49');
  drawLand(EUROPE, '#4c6d4e');
  drawLand(UK, '#4c6d4e');
  drawLand(ASIA, '#5f6f4c');
  drawLand(JAPAN, '#4f6d4c');
  drawLand(AFRICA, '#8f7b50');
  drawLand(MADAGASCAR, '#6f7c4f');
  drawLand(AUSTRALIA, '#997149');
  drawLand(NZ, '#476b4c');

  // Subtle Sahara / Arabia desert band highlight
  ctx.fillStyle = 'rgba(196, 162, 108, 0.42)';
  ctx.beginPath();
  ctx.ellipse(((15 + 180) / 360) * w, ((90 - 23) / 180) * h, 72, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Highlight South Africa cleanly in warm gold outline so users orient instantly
  const saBox: Array<[number, number]> = [
    [-22, 17], [-22, 31], [-26, 33], [-30, 31], [-34.8, 20], [-33.9, 18.4], [-28.6, 16.5],
  ];
  polyToCanvas(ctx, saBox, w, h);
  ctx.fillStyle = '#b48a4f';
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Antarctica — full crisp polar ice sheet wrapping the bottom of the globe (-64°S to -90°S)
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let lon = -180; lon <= 180; lon += 4) {
    const x = ((lon + 180) / 360) * w;
    // Slight Antarctic Peninsula indentation near -60°W
    let edgeLat = -69.5 + Math.sin((lon * Math.PI) / 45) * 2.2;
    if (lon > -72 && lon < -54) edgeLat = -63.0;
    else if (lon > -54 && lon < -30) edgeLat = -77.5;
    else if (lon > 158 || lon < -150) edgeLat = -77.5;
    const y = ((90 - edgeLat) / 180) * h;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  const iceGrad = ctx.createLinearGradient(0, ((90 + 62) / 180) * h, 0, h);
  iceGrad.addColorStop(0, '#c8dff2');
  iceGrad.addColorStop(0.5, '#e8f1f8');
  iceGrad.addColorStop(1, '#f8fbff');
  ctx.fillStyle = iceGrad;
  ctx.fill();
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Night map: dimly visible landmasses and shorelines in earthshine/starlight + city lights
  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = w;
  nightCanvas.height = h;
  const nctx = nightCanvas.getContext('2d')!;
  // Deep nocturnal ocean base
  nctx.fillStyle = '#040a16';
  nctx.fillRect(0, 0, w, h);

  // Subtle nocturnal graticule
  nctx.strokeStyle = 'rgba(70, 110, 155, 0.08)';
  nctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * w;
    nctx.beginPath();
    nctx.moveTo(x, 0);
    nctx.lineTo(x, h);
    nctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * h;
    nctx.beginPath();
    nctx.moveTo(0, y);
    nctx.lineTo(w, y);
    nctx.stroke();
  }

  // Draw nocturnal continents with delicate earthshine fill and crisp shorelines
  const drawNightLand = (poly: Array<[number, number]>, fill = '#162334', stroke = 'rgba(125, 211, 252, 0.42)') => {
    polyToCanvas(nctx, poly, w, h);
    nctx.fillStyle = fill;
    nctx.fill();
    nctx.strokeStyle = stroke;
    nctx.lineWidth = 1.3;
    nctx.stroke();
  };

  drawNightLand(NORTH_AMERICA, '#142232', 'rgba(125, 211, 252, 0.45)');
  drawNightLand(GREENLAND, '#1e3248', 'rgba(186, 230, 253, 0.55)');
  drawNightLand(SOUTH_AMERICA, '#132130', 'rgba(125, 211, 252, 0.45)');
  drawNightLand(EUROPE, '#152434', 'rgba(125, 211, 252, 0.45)');
  drawNightLand(UK, '#152434', 'rgba(125, 211, 252, 0.45)');
  drawNightLand(ASIA, '#162536', 'rgba(125, 211, 252, 0.45)');
  drawNightLand(JAPAN, '#142232', 'rgba(125, 211, 252, 0.45)');
  drawNightLand(AFRICA, '#1c2838', 'rgba(147, 197, 253, 0.45)');
  drawNightLand(MADAGASCAR, '#172535', 'rgba(125, 211, 252, 0.45)');
  drawNightLand(AUSTRALIA, '#1b2636', 'rgba(147, 197, 253, 0.45)');
  drawNightLand(NZ, '#142232', 'rgba(125, 211, 252, 0.45)');

  // Nocturnal desert tone hint (Sahara & Arabian peninsula)
  nctx.fillStyle = 'rgba(48, 44, 34, 0.65)';
  nctx.beginPath();
  nctx.ellipse(((15 + 180) / 360) * w, ((90 - 23) / 180) * h, 72, 24, 0, 0, Math.PI * 2);
  nctx.fill();

  // Highlight South Africa at night with soft golden border
  polyToCanvas(nctx, saBox, w, h);
  nctx.fillStyle = 'rgba(42, 36, 26, 0.85)';
  nctx.fill();
  nctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
  nctx.lineWidth = 1.6;
  nctx.stroke();

  // Antarctica at night: distinctive pale blue-ice sheet
  nctx.beginPath();
  nctx.moveTo(0, h);
  for (let lon = -180; lon <= 180; lon += 4) {
    const x = ((lon + 180) / 360) * w;
    let edgeLat = -69.5 + Math.sin((lon * Math.PI) / 45) * 2.2;
    if (lon > -72 && lon < -54) edgeLat = -63.0;
    else if (lon > -54 && lon < -30) edgeLat = -77.5;
    else if (lon > 158 || lon < -150) edgeLat = -77.5;
    const y = ((90 - edgeLat) / 180) * h;
    nctx.lineTo(x, y);
  }
  nctx.lineTo(w, h);
  nctx.closePath();
  const nIceGrad = nctx.createLinearGradient(0, ((90 + 62) / 180) * h, 0, h);
  nIceGrad.addColorStop(0, '#1c3048');
  nIceGrad.addColorStop(0.5, '#264262');
  nIceGrad.addColorStop(1, '#33557a');
  nctx.fillStyle = nIceGrad;
  nctx.fill();
  nctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
  nctx.lineWidth = 1.5;
  nctx.stroke();

  const cities: Array<[number, number, number]> = [
    [51.5, -0.1, 3.8], [48.8, 2.3, 3.4], [40.7, -74, 4.4], [34.0, -118.2, 3.8],
    [41.9, -87.6, 3.2], [29.8, -95.3, 2.8], [35.7, 139.7, 4.4], [31.2, 121.5, 4.2],
    [39.9, 116.4, 3.8], [28.6, 77.2, 4.2], [19.1, 72.9, 3.6], [1.3, 103.8, 2.8],
    [55.8, 37.6, 3.6], [41.0, 28.9, 3.2], [30.0, 31.2, 3.4], [-33.9, 18.4, 3.6], // Cape Town!
    [-26.2, 28.0, 3.5], // Johannesburg
    [-29.9, 31.0, 2.6], // Durban
    [-23.5, -46.6, 3.6], [-34.6, -58.4, 3.2], [-33.9, 151.2, 3.2], [-37.8, 145.0, 2.8],
    [-6.2, 106.8, 3.2], [25.2, 55.3, 3.0], [52.5, 13.4, 3.4], [41.9, 12.5, 3.2],
  ];
  for (const [lat, lon, rad] of cities) {
    const cx = ((lon + 180) / 360) * w;
    const cy = ((90 - lat) / 180) * h;
    const g = nctx.createRadialGradient(cx, cy, 0, cx, cy, rad * 3.4);
    g.addColorStop(0, 'rgba(255, 224, 150, 0.95)');
    g.addColorStop(0.35, 'rgba(255, 180, 90, 0.45)');
    g.addColorStop(1, 'rgba(255, 150, 60, 0)');
    nctx.fillStyle = g;
    nctx.beginPath();
    nctx.arc(cx, cy, rad * 3.4, 0, Math.PI * 2);
    nctx.fill();
  }

  // Subtle polar aurora glow ring on night texture around Antarctica
  const aurY = ((90 + 70) / 180) * h;
  const aurG = nctx.createLinearGradient(0, aurY - 14, 0, aurY + 14);
  aurG.addColorStop(0, 'rgba(52, 211, 153, 0)');
  aurG.addColorStop(0.5, 'rgba(52, 211, 153, 0.24)');
  aurG.addColorStop(1, 'rgba(52, 211, 153, 0)');
  nctx.fillStyle = aurG;
  nctx.fillRect(0, aurY - 14, w, 28);

  const dayMap = new THREE.CanvasTexture(dayCanvas);
  dayMap.colorSpace = THREE.SRGBColorSpace;
  dayMap.anisotropy = Math.min(8, maxAnisotropy);

  const nightMap = new THREE.CanvasTexture(nightCanvas);
  nightMap.colorSpace = THREE.SRGBColorSpace;
  nightMap.anisotropy = Math.min(8, maxAnisotropy);

  return { dayMap, nightMap };
}

function drawCrater(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D | null,
  x: number,
  y: number,
  r: number,
  rimBright = 0.65,
  floorDark = 0.45,
  hasCentralPeak = false
): void {
  // Outer ejecta blanket
  const ejecta = ctx.createRadialGradient(x, y, r * 0.75, x, y, r * 1.45);
  ejecta.addColorStop(0, `rgba(218, 224, 232, ${rimBright * 0.35})`);
  ejecta.addColorStop(1, 'rgba(218, 224, 232, 0)');
  ctx.fillStyle = ejecta;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Depressed crater bowl
  const bowl = ctx.createRadialGradient(x - r * 0.18, y - r * 0.18, r * 0.1, x, y, r);
  bowl.addColorStop(0, `rgba(92, 98, 110, ${floorDark})`);
  bowl.addColorStop(0.76, `rgba(74, 80, 92, ${floorDark * 1.15})`);
  bowl.addColorStop(1, `rgba(220, 226, 235, ${rimBright})`);
  ctx.fillStyle = bowl;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp raised rim highlight
  ctx.strokeStyle = `rgba(235, 240, 246, ${rimBright})`;
  ctx.lineWidth = Math.max(0.8, r * 0.11);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.96, 0, Math.PI * 2);
  ctx.stroke();

  if (hasCentralPeak) {
    ctx.fillStyle = 'rgba(242, 246, 250, 0.9)';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.5, r * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }

  if (bumpCtx) {
    const bGrad = bumpCtx.createRadialGradient(x, y, r * 0.08, x, y, r * 1.15);
    bGrad.addColorStop(0, hasCentralPeak ? 'rgba(210, 210, 210, 0.85)' : 'rgba(40, 40, 40, 0.8)');
    bGrad.addColorStop(0.68, 'rgba(35, 35, 35, 0.78)');
    bGrad.addColorStop(0.92, 'rgba(235, 235, 235, 0.9)');
    bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
    bumpCtx.fillStyle = bGrad;
    bumpCtx.beginPath();
    bumpCtx.arc(x, y, r * 1.15, 0, Math.PI * 2);
    bumpCtx.fill();
  }
}

function drawRayedCrater(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D | null,
  x: number,
  y: number,
  r: number,
  rayCount: number,
  rayReach: number,
  seedInit: number
): void {
  let s = seedInit;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Bright ejecta rays fanning out over hundreds of kilometers
  ctx.save();
  for (let i = 0; i < rayCount; i++) {
    const ang = (i / rayCount) * Math.PI * 2 + (rand() - 0.5) * 0.24;
    const len = r + rayReach * (0.42 + rand() * 0.58);
    const spread = (0.015 + rand() * 0.032) * (r / 12);
    const g = ctx.createLinearGradient(
      x,
      y,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len
    );
    g.addColorStop(0, 'rgba(244, 248, 255, 0.82)');
    g.addColorStop(0.35, 'rgba(232, 238, 248, 0.42)');
    g.addColorStop(1, 'rgba(220, 228, 240, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(
      x + Math.cos(ang - spread) * len,
      y + Math.sin(ang - spread) * len
    );
    ctx.lineTo(
      x + Math.cos(ang + spread) * len,
      y + Math.sin(ang + spread) * len
    );
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  drawCrater(ctx, bumpCtx, x, y, r, 0.95, 0.48, true);
}

function buildMoonMaps(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bumpCtx = bumpCanvas.getContext('2d')!;

  // Base silvery lunar regolith highlands
  ctx.fillStyle = '#bcc3cd';
  ctx.fillRect(0, 0, w, h);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, w, h);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle regolith brightness mottling
  for (let i = 0; i < 650; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 8 + rand() * 34;
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(225, 232, 240, 0.08)' : 'rgba(95, 102, 114, 0.09)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Named Lunar Maria (dark basalt plains on the near & limb regions)
  const maria: Array<[number, number, number, number, number]> = [
    [0.44 * w, 0.31 * h, 96, 76, 0.56], // Mare Imbrium
    [0.57 * w, 0.33 * h, 62, 54, 0.52], // Mare Serenitatis
    [0.64 * w, 0.44 * h, 66, 50, 0.54], // Mare Tranquillitatis
    [0.73 * w, 0.39 * h, 34, 28, 0.58], // Mare Crisium
    [0.34 * w, 0.42 * h, 105, 88, 0.46], // Oceanus Procellarum
    [0.47 * w, 0.59 * h, 52, 42, 0.45], // Mare Nubium
    [0.62 * w, 0.56 * h, 42, 34, 0.48], // Mare Fecunditatis
    [0.18 * w, 0.37 * h, 55, 42, 0.32], // Mare Orientale / limb
  ];
  for (const [mx, my, rx, ry, op] of maria) {
    const g = ctx.createRadialGradient(mx, my, rx * 0.15, mx, my, Math.max(rx, ry));
    g.addColorStop(0, `rgba(66, 72, 86, ${op})`);
    g.addColorStop(0.68, `rgba(78, 84, 98, ${op * 0.78})`);
    g.addColorStop(1, 'rgba(92, 98, 112, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(mx, my, rx, ry, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Maria basins sit slightly lower in elevation
    const bg = bumpCtx.createRadialGradient(mx, my, 10, mx, my, Math.max(rx, ry));
    bg.addColorStop(0, 'rgba(72, 72, 72, 0.55)');
    bg.addColorStop(1, 'rgba(128, 128, 128, 0)');
    bumpCtx.fillStyle = bg;
    bumpCtx.beginPath();
    bumpCtx.ellipse(mx, my, rx, ry, 0.25, 0, Math.PI * 2);
    bumpCtx.fill();
  }

  // Medium & small highland craters
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = 24 + rand() * (h - 48);
    const r = 1.6 + Math.pow(rand(), 2.2) * 18;
    drawCrater(ctx, bumpCtx, x, y, r, 0.52, 0.4, r > 12);
  }

  // Iconic Tycho Crater (43.3°S, 11.2°W) with dramatic long bright ejecta rays!
  drawRayedCrater(ctx, bumpCtx, 0.47 * w, 0.74 * h, 14, 18, 195, 7771);
  // Copernicus Crater (9.7°N, 20.1°W)
  drawRayedCrater(ctx, bumpCtx, 0.44 * w, 0.44 * h, 12, 14, 115, 3319);
  // Kepler & Aristarchus bright rayed craters
  drawRayedCrater(ctx, bumpCtx, 0.38 * w, 0.46 * h, 7, 10, 68, 5123);
  drawRayedCrater(ctx, bumpCtx, 0.34 * w, 0.36 * h, 6, 9, 54, 8817);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);
  return { map, bumpMap };
}

export function createMoonTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return buildMoonMaps(maxAnisotropy).map;
}

export function createMoonTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  return buildMoonMaps(maxAnisotropy);
}

export function createSunTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm glowing solar photosphere gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#f59e0b');
  grad.addColorStop(0.25, '#fbbf24');
  grad.addColorStop(0.5, '#fff3b0');
  grad.addColorStop(0.75, '#fbbf24');
  grad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Solar convective granulation cells
  for (let i = 0; i < 1400; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 2.5 + rand() * 11;
    ctx.fillStyle =
      rand() > 0.45 ? 'rgba(255, 251, 220, 0.24)' : 'rgba(217, 119, 6, 0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distinct Active Sunspot Groups (dark umbra core + fibrous penumbra + bright faculae halo)
  const sunspotGroups: Array<{ x: number; y: number; size: number }> = [
    { x: 0.22 * w, y: 0.39 * h, size: 15 },
    { x: 0.26 * w, y: 0.41 * h, size: 9 },
    { x: 0.48 * w, y: 0.58 * h, size: 18 },
    { x: 0.52 * w, y: 0.56 * h, size: 11 },
    { x: 0.72 * w, y: 0.43 * h, size: 14 },
    { x: 0.84 * w, y: 0.61 * h, size: 12 },
  ];

  for (const sp of sunspotGroups) {
    // Bright faculae rim
    const fac = ctx.createRadialGradient(sp.x, sp.y, sp.size * 0.8, sp.x, sp.y, sp.size * 2.5);
    fac.addColorStop(0, 'rgba(255, 255, 235, 0.55)');
    fac.addColorStop(1, 'rgba(255, 255, 235, 0)');
    ctx.fillStyle = fac;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.size * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Warm-brown penumbra
    const pen = ctx.createRadialGradient(sp.x, sp.y, sp.size * 0.3, sp.x, sp.y, sp.size);
    pen.addColorStop(0, 'rgba(42, 14, 4, 0.96)');
    pen.addColorStop(0.45, 'rgba(124, 45, 18, 0.88)');
    pen.addColorStop(0.85, 'rgba(180, 83, 9, 0.62)');
    pen.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = pen;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dark umbra core
    ctx.fillStyle = '#1c0902';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, sp.size * 0.38, sp.size * 0.31, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createCoronaGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 244, 196, 0.95)');
  grad.addColorStop(0.28, 'rgba(251, 191, 36, 0.55)');
  grad.addColorStop(0.62, 'rgba(245, 158, 11, 0.15)');
  grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
