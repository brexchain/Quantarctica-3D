import * as THREE from 'three';
import {
  ANTARCTICA_COAST_XZ,
  ICEBERGS,
  ICE_CORE_SITES,
  ICE_SHELVES,
  RESEARCH_STATIONS,
  SOUTH_MAGNETIC_POLE,
  SUBGLACIAL_LAKES,
  TECTONIC_LINES,
  TRAVERSE_ROUTES,
  WILDLIFE_SITES,
  sampleWindEnvelopeM,
  sampleWindVector,
} from '../data/antarcticaData';
import { R_DISC, clamp, latLonToXZ, lerp } from '../data/polarMath';
import { getCountryFlagInfo } from '../data/countryFlags';
import { LIVE_CAM_STATION_IDS } from '../data/polarStories';
import { sampleGridBilinear, type CachedTerrainGrid } from './textures';

export const LAND_ELEV_SCALE = 0.00024;
export const BATHY_ELEV_SCALE = 0.00014;

/**
 * High-resolution circular polar disc BufferGeometry lying in XZ plane
 * with UVs mapped linearly into [-R_DISC, R_DISC] matching DataTexture (flipY = false).
 */
export function createPolarDiscGeometry(radialSegs = 128, angularSegs = 204): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  verts.push(0, 0, 0);
  uvs.push(0.5, 0.5);

  for (let ir = 1; ir <= radialSegs; ir++) {
    const frac = ir / radialSegs;
    const r = frac * R_DISC;
    for (let ia = 0; ia <= angularSegs; ia++) {
      const theta = (ia / angularSegs) * Math.PI * 2;
      const x = Math.sin(theta) * r;
      const z = -Math.cos(theta) * r;
      verts.push(x, 0, z);
      uvs.push((x / R_DISC + 1) * 0.5, (z / R_DISC + 1) * 0.5);
    }
  }

  const ringStride = angularSegs + 1;
  for (let ia = 0; ia < angularSegs; ia++) {
    indices.push(0, 1 + ia + 1, 1 + ia);
  }
  for (let ir = 1; ir < radialSegs; ir++) {
    const rowA = 1 + (ir - 1) * ringStride;
    const rowB = 1 + ir * ringStride;
    for (let ia = 0; ia < angularSegs; ia++) {
      const a0 = rowA + ia;
      const a1 = rowA + ia + 1;
      const b0 = rowB + ia;
      const b1 = rowB + ia + 1;
      indices.push(a0, a1, b1);
      indices.push(a0, b1, b0);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function updatePolarDiscHeights(
  geom: THREE.BufferGeometry,
  grid: CachedTerrainGrid,
  kind: 'ice-surface' | 'bedrock-bathy',
  verticalExaggeration: number
): void {
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const count = pos.count;

  const landScale = LAND_ELEV_SCALE * verticalExaggeration;
  const bathyScale = BATHY_ELEV_SCALE * verticalExaggeration;

  for (let i = 0; i < count; i++) {
    const x = arr[i * 3];
    const z = arr[i * 3 + 2];
    let y = 0;

    if (kind === 'ice-surface') {
      const iceM = sampleGridBilinear(grid.iceSurfaceM, grid.res, x, z);
      const cDist = sampleGridBilinear(grid.coastDist, grid.res, x, z);
      if (iceM > 1) {
        y = 0.05 + iceM * landScale;
      } else {
        const bathyM = sampleGridBilinear(grid.bathymetryM, grid.res, x, z);
        y = Math.max(-0.55, bathyM * bathyScale * 0.42) + (cDist > -0.22 ? 0.015 : 0);
      }
    } else {
      const bedM = sampleGridBilinear(grid.bedrockM, grid.res, x, z);
      if (bedM >= 0) {
        y = bedM * landScale;
      } else {
        y = Math.max(-0.92, bedM * bathyScale * 0.88);
      }
    }

    arr[i * 3 + 1] = y;
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
}

export function buildInstrumentBezel(dialTexture: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();
  group.name = 'polar-instrument-bezel';

  const titaniumDark = new THREE.MeshStandardMaterial({
    color: 0x161f2e,
    roughness: 0.34,
    metalness: 0.84,
  });
  const slateMatte = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.78,
    metalness: 0.24,
  });
  const brushedBrass = new THREE.MeshStandardMaterial({
    color: 0xc29e67,
    roughness: 0.26,
    metalness: 0.92,
  });

  const baseCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(R_DISC + 1.45, R_DISC + 1.72, 0.85, 128),
    slateMatte
  );
  baseCylinder.position.y = -1.68;
  baseCylinder.receiveShadow = true;
  group.add(baseCylinder);

  const collarPoints = [
    new THREE.Vector2(R_DISC - 0.06, -1.25),
    new THREE.Vector2(R_DISC + 1.56, -1.25),
    new THREE.Vector2(R_DISC + 1.88, -0.35),
    new THREE.Vector2(R_DISC + 1.92, 0.04),
    new THREE.Vector2(R_DISC + 1.78, 0.22),
    new THREE.Vector2(R_DISC + 0.02, 0.16),
    new THREE.Vector2(R_DISC - 0.04, 0.02),
    new THREE.Vector2(R_DISC - 0.06, -1.25),
  ];
  const outerCollar = new THREE.Mesh(new THREE.LatheGeometry(collarPoints, 128), titaniumDark);
  outerCollar.receiveShadow = true;
  group.add(outerCollar);

  const dialRingGeo = new THREE.RingGeometry(R_DISC - 0.02, R_DISC + 1.84, 128, 1);
  const uv = dialRingGeo.attributes.uv as THREE.BufferAttribute;
  const pos = dialRingGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const r = Math.hypot(px, py);
    const normR = lerp(0.416, 0.494, (r - (R_DISC - 0.02)) / 1.86);
    const ang = Math.atan2(py, px);
    uv.setXY(i, 0.5 + Math.cos(ang) * normR, 0.5 + Math.sin(ang) * normR);
  }
  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTexture,
    roughness: 0.42,
    metalness: 0.36,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dialMesh = new THREE.Mesh(dialRingGeo, dialMat);
  dialMesh.rotation.x = -Math.PI / 2;
  dialMesh.position.y = 0.225;
  dialMesh.receiveShadow = true;
  group.add(dialMesh);

  const brassInner = new THREE.Mesh(
    new THREE.TorusGeometry(R_DISC + 0.01, 0.045, 16, 128),
    brushedBrass
  );
  brassInner.rotation.x = Math.PI / 2;
  brassInner.position.y = 0.205;
  group.add(brassInner);

  const brassOuter = new THREE.Mesh(
    new THREE.TorusGeometry(R_DISC + 1.82, 0.055, 16, 128),
    brushedBrass
  );
  brassOuter.rotation.x = Math.PI / 2;
  brassOuter.position.y = 0.19;
  group.add(brassOuter);

  const tabGeo = new THREE.BoxGeometry(0.18, 0.14, 0.46);
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const tab = new THREE.Mesh(tabGeo, brushedBrass);
    tab.position.set(
      Math.sin(ang) * (R_DISC + 1.92),
      0.19,
      -Math.cos(ang) * (R_DISC + 1.92)
    );
    tab.rotation.y = -ang;
    group.add(tab);
  }

  return group;
}

export function buildGraticuleGroup(grid: CachedTerrainGrid): THREE.Group {
  const group = new THREE.Group();
  group.name = 'polar-graticule';

  const lineMat = new THREE.LineBasicMaterial({
    color: 0x7ec3e8,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const majorLineMat = new THREE.LineBasicMaterial({
    color: 0xe6c894,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const lats = [-80, -70, -60, -55];
  for (const lat of lats) {
    const pts: THREE.Vector3[] = [];
    const segs = 128;
    for (let i = 0; i <= segs; i++) {
      const lon = (i / segs) * 360 - 180;
      const [x, z] = latLonToXZ(lat, lon);
      pts.push(new THREE.Vector3(x, 0.09, z));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lat === -60 ? majorLineMat : lineMat));
  }

  for (let lon = 0; lon < 180; lon += 30) {
    const [ax, az] = latLonToXZ(-54, lon);
    const [bx, bz] = latLonToXZ(-54, lon - 180);
    group.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(ax, 0.09, az),
          new THREE.Vector3(bx, 0.09, bz),
        ]),
        lon === 0 ? majorLineMat : lineMat
      )
    );
  }

  const coastMat = new THREE.LineBasicMaterial({
    color: 0xdff2ff,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const shelfMat = new THREE.LineBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });

  const coastPts: THREE.Vector3[] = ANTARCTICA_COAST_XZ.map(([x, z]) => {
    const h = sampleGridBilinear(grid.iceSurfaceM, grid.res, x, z) * LAND_ELEV_SCALE + 0.07;
    return new THREE.Vector3(x, h, z);
  });
  if (coastPts.length > 0) coastPts.push(coastPts[0].clone());
  const coastLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(coastPts), coastMat);
  coastLine.name = 'coastline-outline';
  group.add(coastLine);

  for (const shelf of ICE_SHELVES) {
    const sPts = shelf.poly.map(([x, z]) => new THREE.Vector3(x, 0.095, z));
    sPts.push(sPts[0].clone());
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(sPts), shelfMat));
  }

  return group;
}

/**
 * Real Antarctic overland traverses, air supply corridors, and maritime lanes.
 */
export function buildTraverseRoutesGroup(grid: CachedTerrainGrid): THREE.Group {
  const group = new THREE.Group();
  group.name = 'traverse-routes';

  const mats = {
    overland: new THREE.LineDashedMaterial({
      color: 0xfbbf24,
      dashSize: 0.22,
      gapSize: 0.14,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
    air: new THREE.LineDashedMaterial({
      color: 0x38bdf8,
      dashSize: 0.34,
      gapSize: 0.2,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
    maritime: new THREE.LineDashedMaterial({
      color: 0x2dd4bf,
      dashSize: 0.28,
      gapSize: 0.16,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    }),
  };

  for (const route of TRAVERSE_ROUTES) {
    const ctrlPts = route.points.map(([lat, lon]) => {
      const [x, z] = latLonToXZ(lat, lon);
      const baseElev = sampleGridBilinear(grid.iceSurfaceM, grid.res, x, z) * LAND_ELEV_SCALE;
      const lift = route.kind === 'air' ? 0.42 : route.kind === 'overland' ? 0.14 : 0.1;
      return new THREE.Vector3(x, baseElev + lift, z);
    });
    const curve = new THREE.CatmullRomCurve3(ctrlPts);
    const sampled = curve.getPoints(48);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(sampled), mats[route.kind]);
    line.computeLineDistances();
    line.userData = { routeKind: route.kind };
    group.add(line);
  }

  return group;
}

/**
 * Tectonic rift faults & South Magnetic Pole dual-ring compass marker.
 */
export function buildTectonicsGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'tectonics-layer';

  const faultMat = new THREE.LineBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  for (const fault of TECTONIC_LINES) {
    const pts = fault.points.map(([lat, lon]) => {
      const [x, z] = latLonToXZ(lat, lon);
      return new THREE.Vector3(x, 0.12, z);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(48)), faultMat));
  }

  // South Magnetic Pole crosshair marker
  const [mx, mz] = latLonToXZ(SOUTH_MAGNETIC_POLE[0], SOUTH_MAGNETIC_POLE[1]);
  const magGroup = new THREE.Group();
  magGroup.position.set(mx, 0.18, mz);
  const magMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 32), magMat);
  ring.rotation.x = -Math.PI / 2;
  magGroup.add(ring);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), magMat);
  core.position.y = 0.08;
  magGroup.add(core);
  group.add(magGroup);

  return group;
}

/**
 * Interactive vertical cyan Bedmap cross-section slicing plane straight through 90°S.
 */
export function buildTransectPlane(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'transect-slice-plane';

  const width = 15.2; // matches sampleTransectProfile maxR = 7.6 * 2
  const height = 2.6;

  const sheetMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(width, height), sheetMat);
  sheet.position.y = height * 0.5 - 0.55;
  group.add(sheet);

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.85,
  });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(sheet.geometry), edgeMat);
  edges.position.copy(sheet.position);
  group.add(edges);

  return group;
}

/**
 * Silky laminar katabatic & circumpolar wind streamline system.
 * Uses smooth atmospheric dome envelope (`sampleWindEnvelopeM`) so trails
 * NEVER zig-zag or clip through mountain peaks!
 */
export class WindStreamSystem {
  public readonly object: THREE.LineSegments;
  private readonly count = 320;
  private readonly segsPerTrail = 12;
  private readonly headsX: Float32Array;
  private readonly headsZ: Float32Array;
  private readonly ages: Float32Array;
  private readonly life: Float32Array;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;

  constructor() {
    this.headsX = new Float32Array(this.count);
    this.headsZ = new Float32Array(this.count);
    this.ages = new Float32Array(this.count);
    this.life = new Float32Array(this.count);

    const totalVerts = this.count * this.segsPerTrail * 2;
    this.positions = new Float32Array(totalVerts * 3);
    this.colors = new Float32Array(totalVerts * 3);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.object.name = 'katabatic-wind-streams';

    for (let i = 0; i < this.count; i++) {
      this.respawn(i, true);
    }
  }

  private respawn(i: number, randomAge = false): void {
    const r = Math.sqrt(Math.random()) * (R_DISC - 0.35);
    const a = Math.random() * Math.PI * 2;
    this.headsX[i] = Math.sin(a) * r;
    this.headsZ[i] = -Math.cos(a) * r;
    this.life[i] = 2.8 + Math.random() * 2.8;
    this.ages[i] = randomAge ? Math.random() * this.life[i] : 0;
  }

  public update(
    dt: number,
    timeSec: number,
    month: number,
    speedScale: number,
    verticalExaggeration: number
  ): void {
    const pos = this.positions;
    const col = this.colors;
    const segs = this.segsPerTrail;

    for (let i = 0; i < this.count; i++) {
      this.ages[i] += dt;
      let hx = this.headsX[i];
      let hz = this.headsZ[i];

      const wHead = sampleWindVector(hx, hz, timeSec, month);
      const stepScale = dt * 0.72 * speedScale;
      hx += wHead.vx * stepScale;
      hz += wHead.vz * stepScale;

      if (this.ages[i] > this.life[i] || Math.hypot(hx, hz) > R_DISC - 0.15) {
        this.respawn(i, false);
        hx = this.headsX[i];
        hz = this.headsZ[i];
      } else {
        this.headsX[i] = hx;
        this.headsZ[i] = hz;
      }

      const ageFrac = this.ages[i] / this.life[i];
      const lifeFade = Math.sin(clamp(ageFrac, 0, 1) * Math.PI);

      let px = hx;
      let pz = hz;
      const baseV = i * segs * 2 * 3;
      const traceStep = 0.11 + 0.04 * speedScale;
      const laneOffset = ((i % 7) - 3) * 0.045;

      for (let s = 0; s < segs; s++) {
        const w = sampleWindVector(px, pz, timeSec, month);
        const nx = px - w.vx * traceStep;
        const nz = pz - w.vz * traceStep;

        // Smooth atmospheric dome envelope -> ZERO zig-zag clipping through peaks!
        const envA = sampleWindEnvelopeM(px, pz) * LAND_ELEV_SCALE * verticalExaggeration;
        const envB = sampleWindEnvelopeM(nx, nz) * LAND_ELEV_SCALE * verticalExaggeration;
        const py = Math.max(0.38, envA + 0.42 + laneOffset);
        const ny = Math.max(0.38, envB + 0.42 + laneOffset);

        const idx = baseV + s * 6;
        pos[idx] = px;
        pos[idx + 1] = py;
        pos[idx + 2] = pz;
        pos[idx + 3] = nx;
        pos[idx + 4] = ny;
        pos[idx + 5] = nz;

        const spdT = clamp((w.speedMs - 4) / 26, 0, 1);
        const rBase = lerp(0.28, 0.99, spdT * spdT);
        const gBase = lerp(0.76, 0.88, spdT);
        const bBase = lerp(1.0, 0.56, Math.max(0, spdT - 0.35) * 1.4);

        const fadeA = (1 - s / segs) * lifeFade;
        const fadeB = (1 - (s + 1) / segs) * lifeFade;

        col[idx] = rBase * fadeA;
        col[idx + 1] = gBase * fadeA;
        col[idx + 2] = bBase * fadeA;
        col[idx + 3] = rBase * fadeB;
        col[idx + 4] = gBase * fadeB;
        col[idx + 5] = bBase * fadeB;

        px = nx;
        pz = nz;
      }
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Live atmospheric blowing snow / polar ice crystal drift system activated
 * when flying low in Station Cam, Ridge Run, or Jetstream Chase views.
 */
export class SnowWeatherSystem {
  public readonly object: THREE.Points;
  private readonly count = 420;
  private readonly positions: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;

  constructor() {
    this.positions = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * 18;
      this.positions[i * 3 + 1] = 0.2 + Math.random() * 4.5;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.material = new THREE.PointsMaterial({
      color: 0xe6f4ff,
      size: 0.055,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.object = new THREE.Points(this.geometry, this.material);
    this.object.name = 'polar-snow-particles';
    this.object.visible = false;
  }

  public update(dt: number, windScale: number, focusPos: THREE.Vector3): void {
    const arr = this.positions;
    const drift = (0.8 + windScale * 1.6) * dt;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      let x = arr[i3] + drift;
      let y = arr[i3 + 1] - dt * 0.65;
      let z = arr[i3 + 2] + drift * 0.35;

      if (x > 9) x = -9;
      if (y < 0.1) y = 4.6;
      if (z > 9) z = -9;

      arr[i3] = x;
      arr[i3 + 1] = y;
      arr[i3 + 2] = z;
    }
    this.object.position.set(focusPos.x, Math.max(0, focusPos.y - 1.2), focusPos.z);
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class CurrentFlowSystem {
  public readonly group: THREE.Group;
  private readonly animItems: Array<{ line: THREE.Line; speed: number; baseRot: number }> = [];

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'southern-ocean-currents';

    const accMat = new THREE.LineDashedMaterial({
      color: 0x38bdf8,
      dashSize: 0.48,
      gapSize: 0.36,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const warmSlopeMat = new THREE.LineDashedMaterial({
      color: 0x2dd4bf,
      dashSize: 0.32,
      gapSize: 0.34,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });

    const rings = [
      { r: 7.55, speed: -0.075, mat: accMat },
      { r: 8.35, speed: -0.095, mat: accMat },
      { r: 9.15, speed: -0.085, mat: accMat },
      { r: 6.45, speed: 0.042, mat: warmSlopeMat },
    ];

    for (const ring of rings) {
      const pts: THREE.Vector3[] = [];
      const segs = 128;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const wob = Math.sin(a * 4 + ring.r) * 0.14;
        pts.push(new THREE.Vector3(Math.sin(a) * (ring.r + wob), 0.12, -Math.cos(a) * (ring.r + wob)));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ring.mat);
      line.computeLineDistances();
      this.group.add(line);
      this.animItems.push({ line, speed: ring.speed, baseRot: Math.random() * Math.PI * 2 });
    }

    const gyres = [
      { lat: -67.0, lon: -32.0, rx: 1.45, rz: 0.92, speed: -0.14 },
      { lat: -72.0, lon: 178.0, rx: 1.25, rz: 0.85, speed: -0.12 },
    ];
    for (const gy of gyres) {
      const [gx, gz] = latLonToXZ(gy.lat, gy.lon);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * gy.rx, 0.14, Math.sin(a) * gy.rz));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), warmSlopeMat);
      line.position.set(gx, 0, gz);
      line.computeLineDistances();
      this.group.add(line);
      this.animItems.push({ line, speed: gy.speed, baseRot: 0 });
    }
  }

  public update(timeSec: number): void {
    for (const item of this.animItems) {
      item.line.rotation.y = item.baseRot + timeSec * item.speed;
    }
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Line) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}

export function buildIsobarRingGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'synoptic-isobars';

  const mat = new THREE.LineBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const lowCenters = [
    { r: 6.7, ang: 0.3 },
    { r: 7.4, ang: 2.35 },
    { r: 6.9, ang: 4.5 },
  ];

  for (const c of lowCenters) {
    const cx = Math.sin(c.ang) * c.r;
    const cz = -Math.cos(c.ang) * c.r;
    for (let ring = 1; ring <= 3; ring++) {
      const rx = 0.65 + ring * 0.58;
      const rz = 0.5 + ring * 0.45;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rx, 0, Math.sin(a) * rz));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
      line.position.set(cx, 0, cz);
      line.rotation.y = -c.ang;
      group.add(line);
    }
  }

  return group;
}

export function buildAuroraCurtain(): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
} {
  const segs = 160;
  const hSegs = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= hSegs; iy++) {
    const v = iy / hSegs;
    const height = 0.65 + v * 1.55;
    for (let ix = 0; ix <= segs; ix++) {
      const u = ix / segs;
      const theta = u * Math.PI * 2;
      const ovalR = 4.65 + Math.sin(theta * 3.0) * 0.42 + Math.cos(theta * 2.0 - 0.8) * 0.35;
      const flare = v * 0.22;
      positions.push(
        Math.sin(theta) * (ovalR + flare),
        height,
        -Math.cos(theta) * (ovalR + flare)
      );
      uvs.push(u, v);
    }
  }

  const stride = segs + 1;
  for (let iy = 0; iy < hSegs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.62 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(uv.x * 37.699 + uTime * 0.8) * 0.16 + cos(uv.x * 62.831 - uTime * 0.55) * 0.08;
        float r = length(p.xz) + 0.001;
        vec2 dir = p.xz / r;
        p.xz += dir * wave * (0.3 + uv.y * 0.9);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float streak1 = sin(vUv.x * 110.0 + uTime * 1.1) * 0.5 + 0.5;
        float streak2 = sin(vUv.x * 230.0 - uTime * 0.7 + sin(vUv.x * 35.0) * 2.0) * 0.5 + 0.5;
        float curtain = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float intensity = curtain * (0.35 + 0.65 * streak1 * (0.45 + 0.55 * streak2));
        float packet = 0.5 + 0.5 * sin(vUv.x * 18.85 - uTime * 0.32);
        vec3 emerald = vec3(0.14, 0.95, 0.64);
        vec3 cyan = vec3(0.16, 0.78, 0.96);
        vec3 violet = vec3(0.58, 0.34, 0.95);
        vec3 col = mix(emerald, cyan, smoothstep(0.2, 0.6, vUv.y));
        col = mix(col, violet, smoothstep(0.58, 0.96, vUv.y));
        gl_FragColor = vec4(col, intensity * (0.38 + 0.62 * packet) * uOpacity);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'aurora-australis';
  mesh.renderOrder = 10;
  return { mesh, material };
}

export interface ClickableEntry {
  kind: 'station' | 'lake' | 'wildlife' | 'core' | 'iceberg';
  id: string;
  mesh: THREE.Object3D;
  hitProxy: THREE.Mesh;
  x: number;
  z: number;
  subKind?: 'penguin' | 'seal' | 'whale' | 'albatross';
}

export interface PenguinAnimRig {
  group: THREE.Group;
  leftFlipper: THREE.Object3D;
  rightFlipper: THREE.Object3D;
  head: THREE.Object3D;
  phase: number;
  baseX: number;
  baseZ: number;
  baseYaw: number;
  hopAmp: number;
  waddleSpeed: number;
}

export interface WildlifeAnimEntry {
  kind: 'penguin' | 'seal' | 'whale' | 'albatross';
  actor: THREE.Object3D;
  phase: number;
  baseY: number;
  penguins?: PenguinAnimRig[];
}

interface WildlifeMats {
  icePad: THREE.MeshStandardMaterial;
  penguinBlack: THREE.MeshStandardMaterial;
  penguinWhite: THREE.MeshStandardMaterial;
  emperorGold: THREE.MeshStandardMaterial;
  beakOrange: THREE.MeshStandardMaterial;
  sealBody: THREE.MeshStandardMaterial;
  sealBelly: THREE.MeshStandardMaterial;
  whaleBlue: THREE.MeshStandardMaterial;
  whaleHump: THREE.MeshStandardMaterial;
  whaleBelly: THREE.MeshStandardMaterial;
  wakeFoam: THREE.MeshBasicMaterial;
  albWhite: THREE.MeshStandardMaterial;
  albTip: THREE.MeshStandardMaterial;
}

function buildSinglePenguin(
  isEmperor: boolean,
  mats: WildlifeMats,
  scale: number
): { group: THREE.Group; leftFlipper: THREE.Object3D; rightFlipper: THREE.Object3D; head: THREE.Object3D } {
  const p = new THREE.Group();

  // Primary smooth tuxedo torso
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.056, 16, 12), mats.penguinBlack);
  body.scale.set(0.86, 1.6, 0.78);
  body.position.set(0, 0.112, 0);
  p.add(body);

  // Crisp white belly patch
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), mats.penguinWhite);
  belly.scale.set(0.76, 1.38, 0.62);
  belly.position.set(0, 0.108, 0.022);
  p.add(belly);

  // Articulated head pivot
  const head = new THREE.Group();
  head.position.set(0, 0.19, 0.004);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), mats.penguinBlack);
  headMesh.position.set(0, 0.024, 0.004);
  head.add(headMesh);

  // Emperor golden neck/ear patch vs Adélie crisp eye-ring vibe
  if (isEmperor) {
    const collar = new THREE.Mesh(new THREE.SphereGeometry(0.031, 12, 8), mats.emperorGold);
    collar.scale.set(1.12, 0.56, 0.76);
    collar.position.set(0, 0.188, 0.016);
    p.add(collar);
  } else {
    const eyeRingGeo = new THREE.SphereGeometry(0.006, 8, 8);
    const leftEye = new THREE.Mesh(eyeRingGeo, mats.penguinWhite);
    leftEye.position.set(-0.018, 0.03, 0.03);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.018;
    head.add(leftEye, rightEye);
  }

  // Tapered beak
  const beak = new THREE.Mesh(
    new THREE.ConeGeometry(0.011, 0.042, 10),
    isEmperor ? mats.beakOrange : mats.penguinBlack
  );
  beak.rotation.x = Math.PI * 0.58;
  beak.position.set(0, 0.02, 0.046);
  head.add(beak);
  p.add(head);

  // Shoulder-pivoted flippers for natural flapping dance
  const makeFlipper = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.044, 0.16, -0.002);
    const flipper = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mats.penguinBlack);
    flipper.scale.set(0.4, 2.5, 0.85);
    flipper.position.set(side * 0.008, -0.044, 0);
    flipper.rotation.z = side * -0.22;
    pivot.add(flipper);
    return pivot;
  };
  const leftFlipper = makeFlipper(-1);
  const rightFlipper = makeFlipper(1);
  p.add(leftFlipper, rightFlipper);

  // Webbed feet
  const footGeo = new THREE.BoxGeometry(0.026, 0.012, 0.048);
  const footMat = isEmperor ? mats.beakOrange : mats.sealBody;
  const leftFoot = new THREE.Mesh(footGeo, footMat);
  leftFoot.position.set(-0.024, 0.014, 0.016);
  const rightFoot = leftFoot.clone();
  rightFoot.position.x = 0.024;
  p.add(leftFoot, rightFoot);

  p.scale.setScalar(scale);
  return { group: p, leftFlipper, rightFlipper, head };
}

function buildPenguinColony(
  isEmperor: boolean,
  mats: WildlifeMats
): { group: THREE.Group; actor: THREE.Object3D; penguins: PenguinAnimRig[] } {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.012, 20), mats.icePad);
  plinth.position.y = 0.006;
  group.add(plinth);

  const actor = new THREE.Group();
  actor.scale.setScalar(0.115);
  const layout: Array<{ x: number; z: number; yaw: number; s: number }> = [
    { x: -0.08, z: 0.14, yaw: 0.18, s: isEmperor ? 1.35 : 1.12 },
    { x: 0.38, z: -0.08, yaw: -0.62, s: isEmperor ? 1.12 : 0.96 },
    { x: -0.45, z: -0.14, yaw: 0.72, s: isEmperor ? 1.18 : 1.02 },
    { x: 0.14, z: -0.45, yaw: -0.15, s: isEmperor ? 0.94 : 0.82 },
    { x: -0.24, z: 0.42, yaw: -0.95, s: isEmperor ? 0.84 : 0.74 },
  ];

  const penguins: PenguinAnimRig[] = layout.map((cfg, idx) => {
    const built = buildSinglePenguin(isEmperor, mats, cfg.s);
    built.group.position.set(cfg.x, 0.022, cfg.z);
    built.group.rotation.y = cfg.yaw;
    actor.add(built.group);
    return {
      group: built.group,
      leftFlipper: built.leftFlipper,
      rightFlipper: built.rightFlipper,
      head: built.head,
      phase: idx * 1.15,
      baseX: cfg.x,
      baseZ: cfg.z,
      baseYaw: cfg.yaw,
      hopAmp: 0.022 + (idx % 3) * 0.008,
      waddleSpeed: 4.2 + (idx % 3) * 0.85,
    };
  });

  group.add(actor);
  return { group, actor, penguins };
}

function buildSingleSeal(mats: WildlifeMats, scale: number): THREE.Group {
  const s = new THREE.Group();

  // Horizontal plump resting torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), mats.sealBody);
  torso.scale.set(0.9, 0.62, 1.95);
  torso.position.set(0, 0.065, 0);
  s.add(torso);

  // Silver-pale belly underside
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mats.sealBelly);
  belly.scale.set(0.84, 0.42, 1.72);
  belly.position.set(0, 0.048, 0.01);
  s.add(belly);

  // Raised head & neck
  const neck = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), mats.sealBody);
  neck.position.set(0, 0.095, 0.115);
  neck.scale.set(0.92, 0.85, 1.1);
  s.add(neck);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), mats.sealBelly);
  snout.scale.set(0.95, 0.72, 1.25);
  snout.position.set(0, 0.096, 0.16);
  s.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), mats.penguinBlack);
  nose.position.set(0, 0.104, 0.19);
  s.add(nose);

  // Pectoral side flippers
  const flipGeo = new THREE.BoxGeometry(0.095, 0.016, 0.042);
  const lf = new THREE.Mesh(flipGeo, mats.sealBody);
  lf.position.set(-0.072, 0.045, 0.065);
  lf.rotation.y = 0.55;
  lf.rotation.z = -0.22;
  const rf = lf.clone();
  rf.position.x = 0.072;
  rf.rotation.y = -0.55;
  rf.rotation.z = 0.22;
  s.add(lf, rf);

  // Rear tail taper & split fluke
  const rear = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.14, 10), mats.sealBody);
  rear.rotation.x = -Math.PI * 0.46;
  rear.position.set(0, 0.056, -0.155);
  s.add(rear);

  const flukeGeo = new THREE.BoxGeometry(0.036, 0.014, 0.078);
  const fl = new THREE.Mesh(flukeGeo, mats.sealBody);
  fl.position.set(-0.024, 0.055, -0.225);
  fl.rotation.y = -0.32;
  const fr = fl.clone();
  fr.position.x = 0.024;
  fr.rotation.y = 0.32;
  s.add(fl, fr);

  s.scale.setScalar(scale);
  return s;
}

function buildSealGroup(mats: WildlifeMats): { group: THREE.Group; actor: THREE.Object3D } {
  const group = new THREE.Group();

  const floe = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.032, 16), mats.icePad);
  floe.scale.set(1.25, 1, 0.92);
  floe.position.y = 0.016;
  group.add(floe);

  const actor = new THREE.Group();
  const adult = buildSingleSeal(mats, 1.32);
  adult.position.set(-0.02, 0.018, 0.02);
  adult.rotation.y = 0.35;
  actor.add(adult);

  const pup = buildSingleSeal(mats, 0.72);
  pup.position.set(0.11, 0.018, -0.05);
  pup.rotation.y = -0.1;
  actor.add(pup);

  group.add(actor);
  return { group, actor };
}

function buildWhaleGroup(isBlue: boolean, mats: WildlifeMats): { group: THREE.Group; actor: THREE.Object3D } {
  const group = new THREE.Group();
  const bodyMat = isBlue ? mats.whaleBlue : mats.whaleHump;

  // Foaming surface ring sitting on water
  const wake = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.31, 28), mats.wakeFoam);
  wake.rotation.x = -Math.PI / 2;
  wake.scale.set(0.85, 1.35, 1);
  wake.position.y = 0.025;
  group.add(wake);

  const actor = new THREE.Group();

  // Arched dorsal body cresting above water surface
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), bodyMat);
  torso.scale.set(0.95, 0.76, 2.35);
  torso.position.set(0, 0.055, 0.04);
  torso.rotation.x = 0.14;
  actor.add(torso);

  // Ventral throat pleats hint
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), mats.whaleBelly);
  belly.scale.set(0.86, 0.45, 1.9);
  belly.position.set(0, 0.018, 0.1);
  actor.add(belly);

  // Swept snout head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), bodyMat);
  head.scale.set(0.98, 0.65, 1.55);
  head.position.set(0, 0.035, 0.25);
  head.rotation.x = 0.22;
  actor.add(head);

  // Dorsal fin / hump
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.028, isBlue ? 0.068 : 0.085, 6), bodyMat);
  dorsal.scale.set(0.45, 1, 1.35);
  dorsal.rotation.x = -0.52;
  dorsal.position.set(0, 0.145, -0.05);
  actor.add(dorsal);

  // Pectoral flippers (extra long & pale-tipped on Humpback)
  const pecGeo = new THREE.BoxGeometry(isBlue ? 0.17 : 0.26, 0.018, 0.068);
  const pecMat = isBlue ? bodyMat : mats.whaleBelly;
  const lp = new THREE.Mesh(pecGeo, pecMat);
  lp.position.set(isBlue ? -0.13 : -0.17, 0.022, 0.12);
  lp.rotation.y = 0.42;
  lp.rotation.z = -0.18;
  const rp = lp.clone();
  rp.position.x = isBlue ? 0.13 : 0.17;
  rp.rotation.y = -0.42;
  rp.rotation.z = 0.18;
  actor.add(lp, rp);

  // Iconic rising tail stock + wide sculpted horizontal tail fluke
  const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.068, 0.24, 10), bodyMat);
  stock.rotation.x = 1.02;
  stock.position.set(0, 0.115, -0.22);
  actor.add(stock);

  const flukeShape = new THREE.Shape();
  flukeShape.moveTo(0, 0.03);
  flukeShape.quadraticCurveTo(0.12, 0.04, 0.23, -0.06);
  flukeShape.quadraticCurveTo(0.12, -0.03, 0, -0.015);
  flukeShape.quadraticCurveTo(-0.12, -0.03, -0.23, -0.06);
  flukeShape.quadraticCurveTo(-0.12, 0.04, 0, 0.03);
  const flukeGeo = new THREE.ExtrudeGeometry(flukeShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  flukeGeo.rotateX(Math.PI / 2 - 0.55);
  const fluke = new THREE.Mesh(flukeGeo, bodyMat);
  fluke.position.set(0, 0.2, -0.32);
  actor.add(fluke);

  actor.scale.setScalar(isBlue ? 1.25 : 1.08);
  group.add(actor);
  return { group, actor };
}

function buildAlbatrossGroup(mats: WildlifeMats): { group: THREE.Group; actor: THREE.Object3D } {
  const group = new THREE.Group();
  const actor = new THREE.Group();

  // Aerodynamic white body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), mats.albWhite);
  body.scale.set(0.86, 0.78, 2.3);
  actor.add(body);

  // Head & orange hooked beak
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mats.albWhite);
  head.position.set(0, 0.016, 0.095);
  actor.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.052, 8), mats.beakOrange);
  beak.rotation.x = Math.PI * 0.54;
  beak.position.set(0, 0.012, 0.14);
  actor.add(beak);

  // Swept wide inner white wings + dark charcoal outer tips (3.1m wingspan silhouette!)
  const makeWing = (side: -1 | 1) => {
    const wg = new THREE.Group();
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.095), mats.albWhite);
    inner.position.set(side * 0.135, 0.016, 0.01);
    inner.rotation.y = side * -0.14;
    inner.rotation.z = side * 0.09;
    wg.add(inner);

    const tipShape = new THREE.Shape();
    tipShape.moveTo(0, -0.044);
    tipShape.lineTo(0.23, -0.01);
    tipShape.lineTo(0.25, 0.02);
    tipShape.lineTo(0, 0.046);
    tipShape.closePath();
    const tipGeo = new THREE.ExtrudeGeometry(tipShape, {
      depth: 0.01,
      bevelEnabled: false,
    });
    tipGeo.rotateX(Math.PI / 2);
    const tip = new THREE.Mesh(tipGeo, mats.albTip);
    if (side === -1) tip.scale.x = -1;
    tip.position.set(side * 0.245, 0.032, -0.01);
    tip.rotation.y = side * -0.22;
    tip.rotation.z = side * -0.04;
    wg.add(tip);
    return wg;
  };
  actor.add(makeWing(-1), makeWing(1));

  // Tail fan
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 5), mats.albTip);
  tail.rotation.x = -Math.PI * 0.5;
  tail.scale.set(1.25, 1, 0.28);
  tail.position.set(0, 0.005, -0.13);
  actor.add(tail);

  actor.scale.setScalar(1.2);
  group.add(actor);
  return { group, actor };
}

/**
 * Multi-part architectural Antarctic stations (Year-round / Seasonal / Field Camps),
 * subglacial lakes, recognizable 3D wildlife animals, ice-core derricks, and mega-icebergs.
 */
export function buildFeatureMarkers(): {
  stationsGroup: THREE.Group;
  lakesGroup: THREE.Group;
  wildlifeGroup: THREE.Group;
  coresGroup: THREE.Group;
  icebergsGroup: THREE.Group;
  entries: ClickableEntry[];
  wildlifeAnims: WildlifeAnimEntry[];
} {
  const stationsGroup = new THREE.Group();
  stationsGroup.name = 'research-stations';

  const lakesGroup = new THREE.Group();
  lakesGroup.name = 'subglacial-lakes';

  const wildlifeGroup = new THREE.Group();
  wildlifeGroup.name = 'wildlife-sites';

  const coresGroup = new THREE.Group();
  coresGroup.name = 'ice-core-sites';

  const icebergsGroup = new THREE.Group();
  icebergsGroup.name = 'tracked-icebergs';

  const entries: ClickableEntry[] = [];
  const wildlifeAnims: WildlifeAnimEntry[] = [];

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.82 });
  const habMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.25 });
  const seasonalHabMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.42, metalness: 0.22 });
  const domeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.26, metalness: 0.12 });
  const campTentMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.56, metalness: 0.08 });
  const campTrimMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65, metalness: 0.1 });
  const accentAmber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.1,
  });
  const accentCyan = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.1,
  });
  const accentOrange = new THREE.MeshStandardMaterial({
    color: 0xfb923c,
    emissive: 0xea580c,
    emissiveIntensity: 0.95,
    roughness: 0.24,
    metalness: 0.08,
  });
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const flagTexCache = new Map<string, THREE.CanvasTexture>();
  const flagConeMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const flagBeaconMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const flagRingMatCache = new Map<string, THREE.MeshBasicMaterial>();

  const getFlagConeTexture = (country: string): THREE.CanvasTexture => {
    const existing = flagTexCache.get(country);
    if (existing) return existing;
    const info = getCountryFlagInfo(country);
    const [c1, c2, c3] = info.colors;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const ctx = canvas.getContext('2d')!;

    if (info.pattern === 'h3') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 16);
      ctx.fillStyle = c2;
      ctx.fillRect(0, 16, 64, 16);
      ctx.fillStyle = c3;
      ctx.fillRect(0, 32, 64, 16);
    } else if (info.pattern === 'v3') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 22, 48);
      ctx.fillStyle = c2;
      ctx.fillRect(22, 0, 20, 48);
      ctx.fillStyle = c3;
      ctx.fillRect(42, 0, 22, 48);
    } else if (info.pattern === 'h2') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 24);
      ctx.fillStyle = c2;
      ctx.fillRect(0, 24, 64, 24);
    } else if (info.pattern === 'cross-nordic') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 48);
      if (country === 'Norway') {
        ctx.fillStyle = c3;
        ctx.fillRect(0, 16, 64, 16);
        ctx.fillRect(20, 0, 14, 48);
        ctx.fillStyle = c2;
        ctx.fillRect(0, 20, 64, 8);
        ctx.fillRect(23, 0, 8, 48);
      } else {
        ctx.fillStyle = c2;
        ctx.fillRect(0, 19, 64, 10);
        ctx.fillRect(21, 0, 10, 48);
      }
    } else if (info.pattern === 'union') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 48);
      ctx.strokeStyle = c2;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(64, 48);
      ctx.moveTo(64, 0);
      ctx.lineTo(0, 48);
      ctx.stroke();
      ctx.fillStyle = c2;
      ctx.fillRect(0, 17, 64, 14);
      ctx.fillRect(25, 0, 14, 48);
      ctx.fillStyle = c3;
      ctx.fillRect(0, 20, 64, 8);
      ctx.fillRect(28, 0, 8, 48);
    } else if (info.pattern === 'usa') {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = c3;
      for (let y = 0; y < 48; y += 12) ctx.fillRect(0, y, 64, 6);
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 30, 26);
    } else if (info.pattern === 'chile') {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, 64, 24);
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 24, 24);
      ctx.fillStyle = c3;
      ctx.fillRect(0, 24, 64, 24);
    } else if (info.pattern === 'czechia') {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, 64, 24);
      ctx.fillStyle = c3;
      ctx.fillRect(0, 24, 64, 24);
      ctx.fillStyle = c1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(32, 24);
      ctx.lineTo(0, 48);
      ctx.closePath();
      ctx.fill();
    } else if (info.pattern === 'china') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.arc(16, 16, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(28, 10, 5, 5);
      ctx.fillRect(28, 22, 5, 5);
    } else if (info.pattern === 'japan') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.arc(32, 24, 13, 0, Math.PI * 2);
      ctx.fill();
    } else if (info.pattern === 'south-korea') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.arc(32, 24, 12, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = c3;
      ctx.beginPath();
      ctx.arc(32, 24, 12, 0, Math.PI);
      ctx.fill();
    } else if (info.pattern === 'brazil') {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.moveTo(32, 6);
      ctx.lineTo(58, 24);
      ctx.lineTo(32, 42);
      ctx.lineTo(6, 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c3;
      ctx.beginPath();
      ctx.arc(32, 24, 10, 0, Math.PI * 2);
      ctx.fill();
    } else if (info.pattern === 'uruguay') {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = c1;
      for (let y = 8; y < 48; y += 12) ctx.fillRect(0, y, 64, 5);
      ctx.fillStyle = c3;
      ctx.beginPath();
      ctx.arc(14, 12, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (info.pattern === 'south-africa') {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, 64, 24);
      ctx.fillStyle = c3;
      ctx.fillRect(0, 24, 64, 24);
      ctx.strokeStyle = c1;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(28, 24);
      ctx.lineTo(64, 24);
      ctx.moveTo(0, 48);
      ctx.lineTo(28, 24);
      ctx.stroke();
    } else if (info.pattern === 'fr-it') {
      ctx.fillStyle = '#0055a4';
      ctx.fillRect(0, 0, 11, 48);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(11, 0, 11, 48);
      ctx.fillStyle = '#ef4135';
      ctx.fillRect(22, 0, 10, 48);
      ctx.fillStyle = '#009246';
      ctx.fillRect(32, 0, 11, 48);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(43, 0, 11, 48);
      ctx.fillStyle = '#ce2b37';
      ctx.fillRect(54, 0, 10, 48);
    } else {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 22);
      ctx.fillStyle = c3;
      ctx.fillRect(0, 22, 64, 10);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    flagTexCache.set(country, tex);
    return tex;
  };

  // Shared realistic architectural materials & fluttering flag geometries
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.32 });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.15,
    roughness: 0.25,
    metalness: 0.1,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.22,
    metalness: 0.76,
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.85 });
  const fuelMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.35 });
  const stationRunwayMat = new THREE.MeshStandardMaterial({
    color: 0x8bb6cf,
    roughness: 0.55,
    metalness: 0.08,
    transparent: true,
    opacity: 0.62,
  });
  const accentStripeCache = new Map<string, THREE.MeshStandardMaterial>();

  const makeWavingFlagGeo = (w: number, h: number): THREE.PlaneGeometry => {
    const geo = new THREE.PlaneGeometry(w, h, 7, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const u = (px + w * 0.5) / w;
      pos.setZ(i, Math.sin(u * Math.PI * 1.85) * 0.008 * u);
    }
    geo.translate(w * 0.5, 0, 0);
    geo.computeVertexNormals();
    return geo;
  };
  const camFlagGeo = makeWavingFlagGeo(0.095, 0.062);
  const stdFlagGeo = makeWavingFlagGeo(0.066, 0.044);

  const getStationCountryMats = (country: string, isCam: boolean) => {
    const key = `${country}:${isCam ? '1' : '0'}`;
    let coneMat = flagConeMatCache.get(key);
    if (!coneMat) {
      const tex = getFlagConeTexture(country);
      coneMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: isCam ? 0.36 : 0.22,
        roughness: 0.55,
        metalness: 0.04,
        side: THREE.DoubleSide,
      });
      flagConeMatCache.set(key, coneMat);
    }
    let beaconMat = flagBeaconMatCache.get(country);
    if (!beaconMat) {
      const info = getCountryFlagInfo(country);
      beaconMat = new THREE.MeshStandardMaterial({
        color: info.primaryHex,
        emissive: info.emissiveHex,
        emissiveIntensity: 1.05,
        roughness: 0.22,
        metalness: 0.14,
      });
      flagBeaconMatCache.set(country, beaconMat);
    }
    let stripeMat = accentStripeCache.get(country);
    if (!stripeMat) {
      const info = getCountryFlagInfo(country);
      stripeMat = new THREE.MeshStandardMaterial({
        color: info.primaryHex,
        roughness: 0.42,
        metalness: 0.22,
      });
      accentStripeCache.set(country, stripeMat);
    }
    let ringMat = flagRingMatCache.get(country);
    if (!ringMat) {
      const info = getCountryFlagInfo(country);
      ringMat = new THREE.MeshBasicMaterial({
        color: info.primaryHex,
        transparent: true,
        opacity: 0.55,
      });
      flagRingMatCache.set(country, ringMat);
    }
    return { coneMat, beaconMat, stripeMat, ringMat };
  };

  // Slender flagpole + fluttering horizontal country flag + tiny metallic finial
  const attachCountryFlag = (
    g: THREE.Group,
    country: string,
    isCam: boolean,
    poleX: number,
    poleZ: number,
    baseY: number,
    poleH: number,
    yaw: number
  ) => {
    const { coneMat, beaconMat } = getStationCountryMats(country, isCam);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(isCam ? 0.0032 : 0.0024, isCam ? 0.0044 : 0.0032, poleH, 6),
      poleMat
    );
    pole.position.set(poleX, baseY + poleH * 0.5, poleZ);
    g.add(pole);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(isCam ? 0.0095 : 0.006, 8, 8), isCam ? beaconMat : poleMat);
    finial.position.set(poleX, baseY + poleH + 0.004, poleZ);
    g.add(finial);

    const flag = new THREE.Mesh(isCam ? camFlagGeo : stdFlagGeo, coneMat);
    flag.position.set(poleX, baseY + poleH - (isCam ? 0.033 : 0.024), poleZ);
    flag.rotation.y = yaw;
    g.add(flag);
  };

  // Differentiated Architectural Antarctic Research Stations & Field Camps
  // Deeply skirted foundations keep stations seated solidly on both flat snow & steep bedrock ridges!
  for (let stIdx = 0; stIdx < RESEARCH_STATIONS.length; stIdx++) {
    const st = RESEARCH_STATIONS[stIdx];
    const [x, z] = latLonToXZ(st.lat, st.lon);
    const isCam = LIVE_CAM_STATION_IDS.has(st.id);
    const { beaconMat, stripeMat } = getStationCountryMats(st.country, isCam);
    const orientYaw = ((stIdx * 1.15) % (Math.PI * 2));
    const flagYaw = -0.35 + ((stIdx % 5) - 2) * 0.14;
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    if (st.type === 'Camp') {
      // Field Camp (e.g., Union Glacier): subtle blue-ice skiway + orange geodesic dome + expedition tents + flagpole
      const baseSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.095, 10), plinthMat);
      baseSkirt.position.y = -0.04;
      g.add(baseSkirt);

      const runway = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.006, 0.042), stationRunwayMat);
      runway.position.set(0, 0.003, -0.058);
      runway.rotation.y = orientYaw * 0.25;
      g.add(runway);

      const mainDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.034, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
        campTentMat
      );
      mainDome.position.set(-0.01, 0.006, 0.01);
      g.add(mainDome);

      const tentA = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.024, 4), campTentMat);
      tentA.position.set(0.036, 0.016, 0.022);
      tentA.rotation.y = Math.PI * 0.25;
      g.add(tentA);

      const tentB = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.022, 4), campTrimMat);
      tentB.position.set(-0.044, 0.015, 0.028);
      tentB.rotation.y = Math.PI * 0.18;
      g.add(tentB);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(isCam ? 0.011 : 0.008, 8, 8), isCam ? beaconMat : accentOrange);
      beacon.position.set(0.012, 0.048, -0.005);
      g.add(beacon);

      attachCountryFlag(g, st.country, isCam, 0.028, -0.012, 0.006, isCam ? 0.165 : 0.125, flagYaw);

      const proxy = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), hitMat);
      proxy.position.y = 0.08;
      proxy.layers.enable(1);
      proxy.userData = { kind: 'station', id: st.id };
      g.add(proxy);

      stationsGroup.add(g);
      entries.push({ kind: 'station', id: st.id, mesh: g, hitProxy: proxy, x, z });
      continue;
    }

    if (st.type === 'Seasonal') {
      // Compact Seasonal Base: anchored steel skirt + raised insulated lab module + lit window strip + flag
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, 0.095, 8), plinthMat);
      skirt.position.y = -0.038;
      g.add(skirt);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.009, 0.048), steelMat);
      deck.position.y = 0.012;
      g.add(deck);

      const hab = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.026, 0.032), seasonalHabMat);
      hab.position.set(0, 0.028, 0);
      g.add(hab);

      const accentBand = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.006, 0.033), stripeMat);
      accentBand.position.set(0, 0.039, 0);
      g.add(accentBand);

      const win = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.006, 0.034), warmWinMat);
      win.position.set(0, 0.028, 0);
      g.add(win);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0038, 0.07, 6), steelMat);
      mast.position.set(-0.02, 0.072, -0.01);
      g.add(mast);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(isCam ? 0.01 : 0.007, 8, 8), isCam ? beaconMat : accentCyan);
      beacon.position.set(-0.02, 0.11, -0.01);
      g.add(beacon);

      attachCountryFlag(g, st.country, isCam, 0.022, -0.014, 0.015, isCam ? 0.155 : 0.11, flagYaw);

      const proxy = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), hitMat);
      proxy.position.y = 0.075;
      proxy.layers.enable(1);
      proxy.userData = { kind: 'station', id: st.id };
      g.add(proxy);

      stationsGroup.add(g);
      entries.push({ kind: 'station', id: st.id, mesh: g, hitProxy: proxy, x, z });
      continue;
    }

    // Year-round Polar Observatory Complex:
    // Anchored deep rocky/steel skirt + raised truss deck + twin insulated habitat modules with lit windows
    // + geodesic white radome + fuel silo + solar panel + thin mast + crisp waving country flag
    const s = isCam ? 1.18 : 0.92;
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.056 * s, 0.076 * s, 0.11, 10), plinthMat);
    skirt.position.y = -0.044;
    g.add(skirt);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.092 * s, 0.01, 0.068 * s), steelMat);
    deck.position.y = 0.014;
    deck.rotation.y = orientYaw * 0.25;
    g.add(deck);

    // Subtle thin nation-tinted deck trim (replaces giant floating neon torus rings!)
    const deckTrim = new THREE.Mesh(new THREE.BoxGeometry(0.094 * s, 0.003, 0.07 * s), stripeMat);
    deckTrim.position.y = 0.019;
    deckTrim.rotation.y = deck.rotation.y;
    g.add(deckTrim);

    const habGroup = new THREE.Group();
    habGroup.position.y = 0.02;
    habGroup.rotation.y = deck.rotation.y;

    // Main insulated module
    const habMain = new THREE.Mesh(new THREE.BoxGeometry(0.062 * s, 0.026 * s, 0.028 * s), habMat);
    habMain.position.set(-0.01 * s, 0.013 * s, -0.008 * s);
    habGroup.add(habMain);

    // Lit amber panoramic window band
    const winMain = new THREE.Mesh(new THREE.BoxGeometry(0.052 * s, 0.0065 * s, 0.03 * s), warmWinMat);
    winMain.position.set(-0.01 * s, 0.016 * s, -0.008 * s);
    habGroup.add(winMain);

    // Secondary wing painted in operator nation color
    const habWing = new THREE.Mesh(new THREE.BoxGeometry(0.028 * s, 0.022 * s, 0.034 * s), stripeMat);
    habWing.position.set(-0.022 * s, 0.011 * s, 0.016 * s);
    habGroup.add(habWing);

    // Geodesic satellite radome on short steel collar
    const domePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.009 * s, 0.011 * s, 0.012 * s, 8), steelMat);
    domePedestal.position.set(0.028 * s, 0.006 * s, 0.012 * s);
    habGroup.add(domePedestal);
    const radome = new THREE.Mesh(new THREE.SphereGeometry(0.016 * s, 12, 10), domeMat);
    radome.position.set(0.028 * s, 0.022 * s, 0.012 * s);
    habGroup.add(radome);

    // Fuel cylinder tank
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.008 * s, 0.008 * s, 0.024 * s, 8), fuelMat);
    tank.rotation.z = Math.PI * 0.5;
    tank.position.set(0.024 * s, 0.009 * s, -0.018 * s);
    habGroup.add(tank);

    // Tilted solar array panel
    const solar = new THREE.Mesh(new THREE.BoxGeometry(0.028 * s, 0.0025 * s, 0.018 * s), solarMat);
    solar.position.set(-0.002 * s, 0.028 * s, 0.02 * s);
    solar.rotation.x = 0.42;
    habGroup.add(solar);

    // Slender comms mast + subtle warning light
    const mastH = isCam ? 0.115 : 0.085;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0042, mastH, 6), steelMat);
    mast.position.set(-0.026 * s, mastH * 0.5, -0.016 * s);
    habGroup.add(mast);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(isCam ? 0.0115 : 0.008, 8, 8),
      beaconMat ?? accentAmber
    );
    beacon.position.set(-0.026 * s, mastH + 0.006, -0.016 * s);
    habGroup.add(beacon);

    g.add(habGroup);

    // Real waving horizontal country flag flying from flagpole
    attachCountryFlag(g, st.country, isCam, 0.03 * s, -0.02 * s, 0.02, isCam ? 0.195 : 0.135, flagYaw);

    const proxy = new THREE.Mesh(new THREE.SphereGeometry(isCam ? 0.21 : 0.17, 8, 8), hitMat);
    proxy.position.y = 0.095;
    proxy.layers.enable(1);
    proxy.userData = { kind: 'station', id: st.id };
    g.add(proxy);

    stationsGroup.add(g);
    entries.push({ kind: 'station', id: st.id, mesh: g, hitProxy: proxy, x, z });
  }

  // Subglacial Lakes
  const lakeMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.85,
    roughness: 0.14,
    metalness: 0.25,
    transparent: true,
    opacity: 0.88,
  });
  for (const lk of SUBGLACIAL_LAKES) {
    const [x, z] = latLonToXZ(lk.lat, lk.lon);
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const rScale = clamp(Math.sqrt(lk.areaKm2) / 165, 0.16, 0.5);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(rScale, rScale * 1.12, 0.05, 20), lakeMat);
    lens.position.y = 0.035;
    lens.scale.set(1.3, 1, 0.68);
    g.add(lens);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(rScale * 1.05, 0.016, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
    );
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.3, 0.68, 1);
    rim.position.y = 0.065;
    g.add(rim);

    const proxy = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.28, rScale * 1.2), 8, 8), hitMat);
    proxy.layers.enable(1);
    proxy.userData = { kind: 'lake', id: lk.id };
    g.add(proxy);

    lakesGroup.add(g);
    entries.push({ kind: 'lake', id: lk.id, mesh: g, hitProxy: proxy, x, z });
  }

  // Recognizable 3D Procedural Wildlife Animals (Penguins, Weddell Seals, Whales, Wandering Albatross)
  const wMats: WildlifeMats = {
    icePad: new THREE.MeshStandardMaterial({ color: 0xe6f2fa, roughness: 0.72, metalness: 0.02 }),
    penguinBlack: new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.55, metalness: 0.08 }),
    penguinWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48, metalness: 0.02 }),
    emperorGold: new THREE.MeshStandardMaterial({ color: 0xf5a623, emissive: 0x92400e, emissiveIntensity: 0.25, roughness: 0.42, metalness: 0.05 }),
    beakOrange: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.36, metalness: 0.08 }),
    sealBody: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.38, metalness: 0.14 }),
    sealBelly: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.46, metalness: 0.06 }),
    whaleBlue: new THREE.MeshStandardMaterial({ color: 0x2563a8, roughness: 0.26, metalness: 0.18 }),
    whaleHump: new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.28, metalness: 0.18 }),
    whaleBelly: new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.34, metalness: 0.08 }),
    wakeFoam: new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false }),
    albWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.04 }),
    albTip: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.06 }),
  };

  WILDLIFE_SITES.forEach((w, idx) => {
    const [x, z] = latLonToXZ(w.lat, w.lon);
    let built: { group: THREE.Group; actor: THREE.Object3D; penguins?: PenguinAnimRig[] };

    if (w.animal === 'penguin') {
      const isEmperor = /emperor/i.test(w.animalLabel);
      built = buildPenguinColony(isEmperor, wMats);
    } else if (w.animal === 'seal') {
      built = buildSealGroup(wMats);
    } else if (w.animal === 'whale') {
      const isBlue = /blue/i.test(w.animalLabel);
      built = buildWhaleGroup(isBlue, wMats);
    } else {
      built = buildAlbatrossGroup(wMats);
    }

    const g = built.group;
    g.position.set(x, w.animal === 'albatross' ? 0.68 : 0.06, z);
    // Slightly orient whales/seals tangent to coastline for a natural silhouette
    if (w.animal === 'whale' || w.animal === 'seal') {
      g.rotation.y = Math.atan2(x, z) + Math.PI * 0.5 + idx * 0.35;
    }

    const proxy = new THREE.Mesh(new THREE.SphereGeometry(w.animal === 'whale' ? 0.42 : 0.36, 8, 8), hitMat);
    proxy.position.y = w.animal === 'albatross' ? 0 : 0.16;
    proxy.layers.enable(1);
    proxy.userData = { kind: 'wildlife', id: w.id };
    g.add(proxy);

    wildlifeGroup.add(g);
    entries.push({ kind: 'wildlife', id: w.id, mesh: g, hitProxy: proxy, x, z, subKind: w.animal });
    wildlifeAnims.push({
      kind: w.animal,
      actor: built.actor,
      phase: idx * 1.17,
      baseY: built.actor.position.y,
      penguins: built.penguins,
    });
  });

  // Ice Core Drill Sites
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: 0xa855f7,
    emissiveIntensity: 0.85,
    roughness: 0.26,
    metalness: 0.6,
  });
  for (const c of ICE_CORE_SITES) {
    const [x, z] = latLonToXZ(c.lat, c.lon);
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.035, 8), steelMat);
    plate.position.y = 0.02;
    g.add(plate);

    const derrick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.065, 0.34, 4), coreMat);
    derrick.position.y = 0.19;
    g.add(derrick);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), coreMat);
    tip.position.y = 0.38;
    g.add(tip);

    const proxy = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), hitMat);
    proxy.position.y = 0.2;
    proxy.layers.enable(1);
    proxy.userData = { kind: 'core', id: c.id };
    g.add(proxy);

    coresGroup.add(g);
    entries.push({ kind: 'core', id: c.id, mesh: g, hitProxy: proxy, x, z });
  }

  // Tracked Tabular Mega-Icebergs
  const bergTopMat = new THREE.MeshStandardMaterial({
    color: 0xe6eff6,
    roughness: 0.72,
    metalness: 0.02,
  });
  const bergSideMat = new THREE.MeshStandardMaterial({
    color: 0x5c96b8,
    emissive: 0x0b2c40,
    emissiveIntensity: 0.1,
    roughness: 0.56,
    metalness: 0.04,
  });
  for (const berg of ICEBERGS) {
    const [x, z] = latLonToXZ(berg.lat, berg.lon);
    const g = new THREE.Group();
    g.position.set(x, 0.08, z);

    const s = 0.22 * berg.scale;
    const shape = new THREE.Shape();
    shape.moveTo(-s, -s * 0.5);
    shape.lineTo(s * 0.8, -s * 0.7);
    shape.lineTo(s * 1.1, s * 0.25);
    shape.lineTo(s * 0.3, s * 0.8);
    shape.lineTo(-s * 0.9, s * 0.55);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, [bergTopMat, bergSideMat]);
    g.add(mesh);

    const proxy = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), hitMat);
    proxy.layers.enable(1);
    proxy.userData = { kind: 'iceberg', id: berg.id };
    g.add(proxy);

    icebergsGroup.add(g);
    entries.push({ kind: 'iceberg', id: berg.id, mesh: g, hitProxy: proxy, x, z });
  }

  return {
    stationsGroup,
    lakesGroup,
    wildlifeGroup,
    coresGroup,
    icebergsGroup,
    entries,
    wildlifeAnims,
  };
}
