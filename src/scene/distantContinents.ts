import * as THREE from 'three';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;

export interface ContinentLandmarkMeta {
  id: string;
  name: string;
  shortCode: string;
  distanceKm: number;
  bearingDeg: number;
  peakLabel: string;
  maxElevM: number;
  summary: string;
  anchorWorld: THREE.Vector3;
  hitMesh: THREE.Mesh;
}

interface PeakFeature {
  lat: number;
  lon: number;
  sigmaDeg: number;
  elevM: number;
}

interface ContinentDef {
  id: string;
  name: string;
  shortCode: string;
  centerLat: number;
  centerLon: number;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  spanWidthM: number;
  spanHeightM: number;
  peakLabel: string;
  maxElevM: number;
  summary: string;
  coastline: Array<[number, number]>; // [lat, lon]
  extraPolygons?: Array<Array<[number, number]>>;
  peaks: PeakFeature[];
  baseElevM: number;
}

const CONTINENT_DEFS: ContinentDef[] = [
  {
    id: 'continent-south-america',
    name: 'South America',
    shortCode: 'SAM',
    centerLat: -22,
    centerLon: -60,
    minLat: -56,
    maxLat: 13,
    minLon: -82,
    maxLon: -34,
    spanWidthM: 4300,
    spanHeightM: 5000,
    peakLabel: 'Andes Cordillera · Aconcagua 6,961 m',
    maxElevM: 6961,
    baseElevM: 320,
    summary:
      'Nearest continental landmass across the Drake Passage: Patagonian Icefield and the 7,000 km Andes spine rising steeply along the Pacific west coast, stepping down across the Altiplano, Pampas, and Amazon Basin.',
    coastline: [
      [-55.2, -67.5],
      [-53.5, -72.5],
      [-48.0, -75.4],
      [-41.5, -73.9],
      [-33.0, -71.7],
      [-23.5, -70.6],
      [-18.2, -70.4],
      [-12.0, -77.2],
      [-5.2, -81.3],
      [-1.0, -80.8],
      [4.5, -77.5],
      [10.8, -75.4],
      [11.8, -71.5],
      [10.5, -62.5],
      [7.5, -58.5],
      [4.5, -52.0],
      [0.8, -49.5],
      [-2.5, -42.5],
      [-5.8, -35.2],
      [-10.5, -36.5],
      [-16.0, -38.9],
      [-22.9, -42.0],
      [-28.0, -48.5],
      [-34.5, -53.8],
      [-38.5, -57.8],
      [-42.5, -64.2],
      [-48.0, -66.0],
      [-52.5, -68.4],
      [-54.8, -65.4],
    ],
    peaks: [
      { lat: -48.0, lon: -73.4, sigmaDeg: 4.5, elevM: 3600 }, // Patagonian Andes
      { lat: -38.0, lon: -71.2, sigmaDeg: 4.2, elevM: 4600 }, // Southern Andes
      { lat: -32.6, lon: -70.0, sigmaDeg: 4.0, elevM: 6961 }, // Aconcagua
      { lat: -22.5, lon: -67.8, sigmaDeg: 5.5, elevM: 5800 }, // Altiplano / Atacama
      { lat: -15.5, lon: -70.5, sigmaDeg: 5.5, elevM: 5600 }, // Peruvian Andes
      { lat: -6.0, lon: -77.5, sigmaDeg: 4.8, elevM: 4900 }, // Cordillera Blanca
      { lat: 4.5, lon: -75.2, sigmaDeg: 4.5, elevM: 4200 }, // Colombian Andes
      { lat: -18.5, lon: -45.5, sigmaDeg: 7.5, elevM: 1850 }, // Brazilian Highlands
      { lat: 5.2, lon: -61.0, sigmaDeg: 5.0, elevM: 2100 }, // Guiana Highlands
    ],
  },
  {
    id: 'continent-africa',
    name: 'Africa',
    shortCode: 'AFR',
    centerLat: 2,
    centerLon: 20,
    minLat: -35.5,
    maxLat: 37.5,
    minLon: -18.0,
    maxLon: 52.0,
    spanWidthM: 5000,
    spanHeightM: 5200,
    peakLabel: 'East African Rift · Kilimanjaro 5,895 m · Drakensberg',
    maxElevM: 5895,
    baseElevM: 520,
    summary:
      'Facing Queen Maud Land across the Southern Ocean: steep Cape Fold & Drakensberg escarpments in the south climbing into the East African Rift domes (Kilimanjaro & Ethiopian Highlands) and the Atlas chain in the northwest.',
    coastline: [
      [-34.8, 20.0],
      [-32.8, 17.9],
      [-26.5, 15.0],
      [-17.5, 11.7],
      [-8.8, 13.2],
      [-1.0, 9.4],
      [4.0, 9.2],
      [6.2, 2.5],
      [5.0, -4.0],
      [4.5, -7.8],
      [8.5, -13.3],
      [14.7, -17.5],
      [21.0, -17.0],
      [28.0, -12.8],
      [35.8, -5.6],
      [36.8, 3.0],
      [37.2, 10.2],
      [32.5, 13.0],
      [31.2, 29.8],
      [27.5, 34.0],
      [19.5, 37.3],
      [13.0, 42.8],
      [11.8, 51.2],
      [4.5, 48.0],
      [-1.5, 41.5],
      [-7.0, 39.5],
      [-14.5, 40.7],
      [-20.0, 34.9],
      [-26.0, 32.8],
      [-30.0, 31.0],
      [-34.0, 25.5],
    ],
    extraPolygons: [
      // Madagascar
      [
        [-25.5, 45.2],
        [-23.5, 43.7],
        [-17.5, 44.0],
        [-12.0, 49.3],
        [-15.5, 50.2],
        [-21.5, 48.4],
        [-25.0, 47.0],
      ],
    ],
    peaks: [
      { lat: -29.2, lon: 29.2, sigmaDeg: 5.0, elevM: 3482 }, // Drakensberg
      { lat: -33.2, lon: 21.5, sigmaDeg: 3.8, elevM: 2150 }, // Cape Fold Mts
      { lat: -19.5, lon: 16.5, sigmaDeg: 5.5, elevM: 2200 }, // Namibian Highlands
      { lat: -3.1, lon: 37.4, sigmaDeg: 6.0, elevM: 5895 }, // Kilimanjaro / Rift Valley
      { lat: 0.5, lon: 31.0, sigmaDeg: 5.5, elevM: 3900 }, // Rwenzori / Rift
      { lat: 9.8, lon: 38.8, sigmaDeg: 6.2, elevM: 4550 }, // Ethiopian Highlands
      { lat: 31.2, lon: -7.5, sigmaDeg: 5.0, elevM: 4167 }, // High Atlas
      { lat: 23.0, lon: 5.5, sigmaDeg: 5.5, elevM: 2600 }, // Hoggar / Tibesti
    ],
  },
  {
    id: 'continent-australia',
    name: 'Australia',
    shortCode: 'AUS',
    centerLat: -25.5,
    centerLon: 134,
    minLat: -44.2,
    maxLat: -10.5,
    minLon: 112.5,
    maxLon: 154.5,
    spanWidthM: 4800,
    spanHeightM: 3800,
    peakLabel: 'Great Dividing Range · Mt Kosciuszko 2,228 m',
    maxElevM: 2228,
    baseElevM: 290,
    summary:
      'North across the Southeast Indian Ocean from Casey, Davis, and Dumont d’Urville: Tasmania and the eastern Great Dividing Range / Snowy Mountains framing the arid Nullarbor and central MacDonnell Ranges.',
    coastline: [
      [-38.6, 143.5],
      [-37.5, 139.8],
      [-34.9, 138.4],
      [-33.5, 134.8],
      [-31.6, 129.0],
      [-33.8, 121.8],
      [-34.9, 117.8],
      [-34.2, 115.0],
      [-31.8, 115.7],
      [-26.0, 113.4],
      [-21.8, 114.1],
      [-18.0, 122.2],
      [-14.5, 125.5],
      [-12.4, 130.8],
      [-11.8, 136.5],
      [-14.8, 135.8],
      [-17.4, 139.8],
      [-15.5, 141.5],
      [-10.8, 142.5],
      [-14.5, 144.8],
      [-19.2, 146.9],
      [-23.5, 150.8],
      [-27.5, 153.5],
      [-33.8, 151.3],
      [-37.5, 150.0],
      [-38.8, 146.4],
    ],
    extraPolygons: [
      // Tasmania
      [
        [-43.6, 146.8],
        [-42.2, 145.2],
        [-40.7, 144.8],
        [-41.0, 148.3],
        [-43.0, 147.9],
      ],
    ],
    peaks: [
      { lat: -36.4, lon: 148.3, sigmaDeg: 4.5, elevM: 2228 }, // Snowy Mountains / Kosciuszko
      { lat: -28.0, lon: 151.8, sigmaDeg: 5.5, elevM: 1550 }, // Great Dividing Range North
      { lat: -42.0, lon: 146.5, sigmaDeg: 2.5, elevM: 1617 }, // Tasmanian Highlands
      { lat: -23.7, lon: 133.2, sigmaDeg: 5.0, elevM: 1531 }, // MacDonnell Ranges
      { lat: -22.5, lon: 118.0, sigmaDeg: 4.5, elevM: 1250 }, // Hamersley Range
    ],
  },
  {
    id: 'continent-new-zealand',
    name: 'New Zealand (Aotearoa)',
    shortCode: 'NZL',
    centerLat: -41.8,
    centerLon: 172.5,
    minLat: -47.6,
    maxLat: -34.2,
    minLon: 166.0,
    maxLon: 179.0,
    spanWidthM: 2400,
    spanHeightM: 2900,
    peakLabel: 'Southern Alps · Aoraki / Mt Cook 3,724 m',
    maxElevM: 3724,
    baseElevM: 220,
    summary:
      'Ross Sea maritime gateway directly north of McMurdo and Scott Base: the jagged Southern Alps cresting at 3,724 m along the South Island plus the North Island volcanic plateau.',
    coastline: [
      [-46.6, 168.4],
      [-45.8, 166.5],
      [-43.8, 168.9],
      [-41.8, 171.5],
      [-40.6, 172.7],
      [-41.3, 174.1],
      [-43.5, 172.9],
      [-45.8, 170.7],
    ],
    extraPolygons: [
      // North Island
      [
        [-41.4, 175.2],
        [-39.2, 173.8],
        [-36.8, 174.6],
        [-34.5, 172.7],
        [-37.5, 178.4],
        [-39.6, 177.0],
        [-41.3, 175.7],
      ],
    ],
    peaks: [
      { lat: -43.6, lon: 170.1, sigmaDeg: 2.2, elevM: 3724 }, // Aoraki / Mt Cook
      { lat: -45.0, lon: 168.0, sigmaDeg: 2.0, elevM: 2400 }, // Fiordland Alps
      { lat: -39.2, lon: 175.5, sigmaDeg: 2.0, elevM: 2797 }, // Mt Ruapehu volcanic plateau
    ],
  },
];

function pointInPoly(lat: number, lon: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const yi = poly[i][0];
    const xi = poly[i][1];
    const yj = poly[j][0];
    const xj = poly[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isInsideContinent(def: ContinentDef, lat: number, lon: number): boolean {
  if (pointInPoly(lat, lon, def.coastline)) return true;
  if (def.extraPolygons) {
    for (const poly of def.extraPolygons) {
      if (pointInPoly(lat, lon, poly)) return true;
    }
  }
  return false;
}

function continentElevationM(def: ContinentDef, lat: number, lon: number): number {
  let elev = def.baseElevM;
  for (let i = 0; i < def.peaks.length; i++) {
    const pk = def.peaks[i];
    const dLat = lat - pk.lat;
    const dLon = lon - pk.lon;
    const d2 = (dLat * dLat + dLon * dLon) / (pk.sigmaDeg * pk.sigmaDeg);
    if (d2 < 6.5) {
      elev += pk.elevM * Math.exp(-d2);
    }
  }
  // Subtle micro-ridge fractal ripple so topographic relief reads like sculpted mountain terrain
  const ripple = Math.sin(lat * 0.72 + lon * 0.43) * Math.cos(lon * 0.61 - lat * 0.31);
  return Math.max(80, elev + ripple * 240);
}

export function greatCircleBearingAndDistKm(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number
): { bearingDeg: number; distanceKm: number } {
  const phi1 = lat1Deg * DEG2RAD;
  const phi2 = lat2Deg * DEG2RAD;
  const dPhi = (lat2Deg - lat1Deg) * DEG2RAD;
  const dLon = (lon2Deg - lon1Deg) * DEG2RAD;

  // Handle geographic South Pole cleanly
  let bearingDeg: number;
  if (lat1Deg <= -89.95) {
    bearingDeg = ((lon2Deg % 360) + 360) % 360;
  } else {
    const y = Math.sin(dLon) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
    bearingDeg = ((Math.atan2(y, x) * RAD2DEG) % 360 + 360) % 360;
  }

  const a =
    Math.sin(dPhi * 0.5) * Math.sin(dPhi * 0.5) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLon * 0.5) * Math.sin(dLon * 0.5);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return { bearingDeg, distanceKm: Math.round(EARTH_RADIUS_KM * c) };
}

export interface BuiltDistantContinents {
  group: THREE.Group;
  metas: ContinentLandmarkMeta[];
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
  };
}

export function buildDistantContinentsGroup(
  stationLat: number,
  stationLon: number
): BuiltDistantContinents {
  const root = new THREE.Group();
  const metas: ContinentLandmarkMeta[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const HORIZON_RADIUS_M = 23400;
  const BASE_ALT_M = 1280; // Lifts continents clearly above 20 km Antarctic horizon peaks

  for (const def of CONTINENT_DEFS) {
    const { bearingDeg, distanceKm } = greatCircleBearingAndDistKm(
      stationLat,
      stationLon,
      def.centerLat,
      def.centerLon
    );
    const az = bearingDeg * DEG2RAD;
    const cx = Math.sin(az) * HORIZON_RADIUS_M;
    const cz = -Math.cos(az) * HORIZON_RADIUS_M;

    const cGroup = new THREE.Group();
    cGroup.position.set(cx, BASE_ALT_M, cz);
    // Rotate toward origin so North is Up and East is Right from station viewer's perspective
    cGroup.rotation.y = -az;

    // Sculpted continent topographic relief mesh reclined 34 deg from vertical toward the viewer
    const reliefHolder = new THREE.Group();
    reliefHolder.rotation.x = 34 * DEG2RAD; // tilts top back slightly so both map shape AND protruding peaks are clear!

    const cols = 48;
    const rows = 44;
    const mask: boolean[][] = [];
    const elevGrid: number[][] = [];

    for (let r = 0; r <= rows; r++) {
      const mRow: boolean[] = [];
      const eRow: number[] = [];
      const lat = def.minLat + (r / rows) * (def.maxLat - def.minLat);
      for (let c = 0; c <= cols; c++) {
        const lon = def.minLon + (c / cols) * (def.maxLon - def.minLon);
        const inside = isInsideContinent(def, lat, lon);
        mRow.push(inside);
        eRow.push(inside ? continentElevationM(def, lat, lon) : 0);
      }
      mask.push(mRow);
      elevGrid.push(eRow);
    }

    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    // 2 vertices per land cell edge isn't needed if we index masked quads, so index grid directly
    const vertIndex = new Int32Array((rows + 1) * (cols + 1)).fill(-1);
    let nextVert = 0;
    const color = new THREE.Color();

    // Determine which vertices participate in at least one land cell
    const used = new Uint8Array((rows + 1) * (cols + 1));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (mask[r][c] || mask[r + 1][c] || mask[r][c + 1] || mask[r + 1][c + 1]) {
          used[r * (cols + 1) + c] = 1;
          used[r * (cols + 1) + (c + 1)] = 1;
          used[(r + 1) * (cols + 1) + c] = 1;
          used[(r + 1) * (cols + 1) + (c + 1)] = 1;
        }
      }
    }

    for (let r = 0; r <= rows; r++) {
      const vNorm = r / rows; // 0 = South (bottom), 1 = North (top)
      for (let c = 0; c <= cols; c++) {
        const idx = r * (cols + 1) + c;
        if (!used[idx]) continue;

        const uNorm = c / cols; // 0 = West (left), 1 = East (right)
        const lx = (uNorm - 0.5) * def.spanWidthM;
        const ly = vNorm * def.spanHeightM;
        const elevM = elevGrid[r][c];
        // Exaggerated relief protruding toward the camera (+Z in local group)
        const lz = mask[r][c] ? 180 + (elevM / 7000) * 1450 : 0;

        positions.push(lx, ly, lz);

        // Hypsometric infragreen phosphor shading: dark emerald coast -> vivid lime -> mint summit
        const hRatio = Math.min(1, elevM / 5500);
        if (!mask[r][c]) {
          color.setRGB(0.03, 0.24, 0.13);
        } else {
          color.setRGB(
            0.08 + hRatio * 0.62,
            0.46 + hRatio * 0.52,
            0.22 + hRatio * 0.48
          );
        }
        colors.push(color.r, color.g, color.b);
        vertIndex[idx] = nextVert++;
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Require at least 2 corners inside land for clean coastline silhouette
        const count =
          (mask[r][c] ? 1 : 0) +
          (mask[r + 1][c] ? 1 : 0) +
          (mask[r][c + 1] ? 1 : 0) +
          (mask[r + 1][c + 1] ? 1 : 0);
        if (count < 2) continue;

        const i0 = vertIndex[r * (cols + 1) + c];
        const i1 = vertIndex[r * (cols + 1) + (c + 1)];
        const i2 = vertIndex[(r + 1) * (cols + 1) + c];
        const i3 = vertIndex[(r + 1) * (cols + 1) + (c + 1)];
        if (i0 < 0 || i1 < 0 || i2 < 0 || i3 < 0) continue;

        indices.push(i0, i1, i2, i1, i3, i2);
      }
    }

    const landGeo = new THREE.BufferGeometry();
    landGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    landGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    landGeo.setIndex(indices);
    landGeo.computeVertexNormals();
    geometries.push(landGeo);

    const landMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      fog: false,
    });
    materials.push(landMat);
    const landMesh = new THREE.Mesh(landGeo, landMat);
    reliefHolder.add(landMesh);

    // Crisp glowing infragreen wireframe topographic contour overlay
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      wireframe: true,
      transparent: true,
      opacity: 0.36,
      fog: false,
    });
    materials.push(wireMat);
    const wireMesh = new THREE.Mesh(landGeo, wireMat);
    wireMesh.position.z = 12;
    reliefHolder.add(wireMesh);

    // Luminous emerald coastline outline polygons
    const addCoastOutline = (poly: Array<[number, number]>) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= poly.length; i++) {
        const [plat, plon] = poly[i % poly.length];
        const uNorm = (plon - def.minLon) / (def.maxLon - def.minLon);
        const vNorm = (plat - def.minLat) / (def.maxLat - def.minLat);
        pts.push(
          new THREE.Vector3(
            (uNorm - 0.5) * def.spanWidthM,
            vNorm * def.spanHeightM,
            210
          )
        );
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x86efac,
        transparent: true,
        opacity: 0.95,
        fog: false,
      });
      geometries.push(lineGeo);
      materials.push(lineMat);
      reliefHolder.add(new THREE.Line(lineGeo, lineMat));
    };

    addCoastOutline(def.coastline);
    if (def.extraPolygons) {
      for (const ep of def.extraPolygons) addCoastOutline(ep);
    }

    cGroup.add(reliefHolder);

    // Vertical true-bearing sightline beam linking continent center down to Antarctic horizon
    const beamGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -BASE_ALT_M + 100, 0),
      new THREE.Vector3(0, 60, 0),
    ]);
    const beamMat = new THREE.LineBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.48,
      fog: false,
    });
    geometries.push(beamGeo);
    materials.push(beamMat);
    cGroup.add(new THREE.Line(beamGeo, beamMat));

    // Invisible click target covering the continent relief
    const hitGeo = new THREE.BoxGeometry(def.spanWidthM, def.spanHeightM, 1800);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    geometries.push(hitGeo);
    materials.push(hitMat);
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.set(0, def.spanHeightM * 0.45, 300);
    reliefHolder.add(hitMesh);

    root.add(cGroup);

    // Compute world-space anchor just above the center of the relief for HUD target bracket
    const localAnchor = new THREE.Vector3(0, def.spanHeightM * 0.72, 260);
    localAnchor.applyAxisAngle(new THREE.Vector3(1, 0, 0), 34 * DEG2RAD);
    localAnchor.applyAxisAngle(new THREE.Vector3(0, 1, 0), -az);
    localAnchor.add(cGroup.position);

    const meta: ContinentLandmarkMeta = {
      id: def.id,
      name: def.name,
      shortCode: def.shortCode,
      distanceKm,
      bearingDeg,
      peakLabel: def.peakLabel,
      maxElevM: def.maxElevM,
      summary: def.summary,
      anchorWorld: localAnchor,
      hitMesh,
    };

    hitMesh.userData.landmark = {
      id: def.id,
      name: `${def.name} (Long-Range Relief)`,
      category: 'Distant Continent · Infragreen',
      dimensionsLabel: `${distanceKm.toLocaleString()} km · BRG ${String(Math.round(bearingDeg)).padStart(3, '0')}° · Max ${def.maxElevM.toLocaleString()} m`,
      xM: cx,
      zM: cz,
      summary: `${def.peakLabel}. ${def.summary}`,
    };

    metas.push(meta);
  }

  return {
    group: root,
    metas,
    disposables: { geometries, materials },
  };
}
