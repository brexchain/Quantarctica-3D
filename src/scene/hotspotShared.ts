import * as THREE from 'three';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import type { StationInfo } from '../types';

export type HotspotCamMode = 'behind' | 'fpv' | 'drone';
export type HotspotAtmosphere = 'day' | 'golden' | 'twilight';

export interface HotspotLandmarkDef<TId extends string = string> {
  id: TId;
  shortLabel: string;
  title: string;
  subtitle: string;
  story: string;
  x: number;
  y?: number;
  z: number;
  surveyTask: boolean;
  spawnYaw: number;
  realElevationM: number;
  country?: string;
  yearBuilt?: string;
  /** Optional custom drone framing when clicking this landmark chip. */
  droneTargetY?: number;
  droneDist?: number;
  dronePitch?: number;
  droneYaw?: number;
}

export interface HotspotNeighborStation {
  id: string;
  station: StationInfo;
  regionGroup: string;
  distanceKm: number;
  bearingDeg: number;
  x: number;
  z: number;
  elevY: number;
  accentHex: string;
}

export interface ProjectedHotspotPin {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  completed: boolean;
  distM: number;
}

export interface ProjectedHotspotNeighborPin {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  distanceKm: number;
}

export interface HotspotZoomOutHandoff {
  lat: number;
  lon: number;
  localYaw: number;
  localPitch: number;
  focusStationId?: string;
}

export interface HotspotTelemetry {
  camMode: HotspotCamMode;
  atmosphere: HotspotAtmosphere;
  groundElevM: number;
  compassDeg: number;
  droneDist: number;
  nearestLandmark: string;
  completedIds: string[];
  surveysDone: number;
  surveysTotal: number;
  justCompletedTitle: string | null;
  allComplete: boolean;
  soundEnabled: boolean;
}

export interface HotspotCallbacks {
  onTelemetry: (t: HotspotTelemetry) => void;
  onPins: (pins: ProjectedHotspotPin[]) => void;
  onNeighborPins: (pins: ProjectedHotspotNeighborPin[]) => void;
  onZoomOutToAtlas?: (handoff: HotspotZoomOutHandoff) => void;
  onContextLost?: () => void;
}

export interface HotspotInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
}

export interface HotspotController {
  setCamMode(mode: HotspotCamMode): void;
  setAtmosphere(mode: HotspotAtmosphere): void;
  setInput(key: keyof HotspotInputState, value: boolean): void;
  toggleAudio(): boolean;
  jumpToLandmark(id: string, keepDrone?: boolean): void;
  focusSiteOverview(): void;
  focusRegionOverview(): void;
  adjustZoom(factor: number): void;
  inspectNeighborStation(stationId: string): void;
  triggerZoomOutToAtlas(focusStationId?: string): void;
  completeActiveNearestSurvey(): void;
  resetSurveys(): void;
  dispose(): void;
}

export interface RegionalStationSeed {
  id: string;
  regionGroup: string;
  elevY?: number;
  /** Optional angular nudge (deg) to prevent overlapping labels for tight clusters. */
  dBearing?: number;
  /** Optional radial override in scene units. */
  sceneR?: number;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function compassBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLam = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function stationAccentHex(country: string): string {
  switch (country) {
    case 'USA':
      return '#38bdf8';
    case 'New Zealand':
      return '#22c55e';
    case 'Russia':
      return '#60a5fa';
    case 'China':
      return '#f87171';
    case 'South Korea':
      return '#a78bfa';
    case 'Italy':
    case 'France / Italy':
      return '#34d399';
    case 'France':
      return '#818cf8';
    case 'Australia':
      return '#f59e0b';
    case 'Japan':
      return '#fb7185';
    case 'India':
      return '#fb923c';
    case 'Germany':
      return '#facc15';
    case 'Belgium':
      return '#fde047';
    case 'Romania':
      return '#67e8f9';
    default:
      return '#e2e8f0';
  }
}

export function buildRegionalStations(
  originLat: number,
  originLon: number,
  seeds: RegionalStationSeed[],
  minRadius = 155,
  maxRadius = 610
): HotspotNeighborStation[] {
  const out: HotspotNeighborStation[] = [];
  for (const seed of seeds) {
    const st = RESEARCH_STATIONS.find((s) => s.id === seed.id);
    if (!st) continue;
    const distanceKm = haversineKm(originLat, originLon, st.lat, st.lon);
    const bearingDeg = compassBearingDeg(originLat, originLon, st.lat, st.lon);
    const sceneR =
      seed.sceneR ??
      THREE.MathUtils.clamp(minRadius + Math.sqrt(Math.max(10, distanceKm)) * 8.2, minRadius, maxRadius);
    const adjB = ((bearingDeg + (seed.dBearing ?? 0)) * Math.PI) / 180;
    out.push({
      id: seed.id,
      station: st,
      regionGroup: seed.regionGroup,
      distanceKm,
      bearingDeg,
      x: Math.sin(adjB) * sceneR,
      z: -Math.cos(adjB) * sceneR,
      elevY: seed.elevY ?? (distanceKm > 1200 ? 11.5 : 8),
      accentHex: stationAccentHex(st.country),
    });
  }
  return out;
}

export function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise2D(x * freq, z * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

export function createHotspotSkyDome(radius = 1580): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setColors: (top: string, horizon: string, bottom: string, sunDir: THREE.Vector3, sunColor: string, glowStrength: number) => void;
} {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#27548a') },
      uHorizonColor: { value: new THREE.Color('#b6d4ec') },
      uBottomColor: { value: new THREE.Color('#132234') },
      uSunDir: { value: new THREE.Vector3(0.45, 0.42, 0.78).normalize() },
      uSunColor: { value: new THREE.Color('#fff1d6') },
      uGlow: { value: 0.42 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uGlow;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.58))
          : mix(uHorizonColor, uBottomColor, pow(clamp(-h, 0.0, 1.0), 0.45));
        float sunAmt = max(0.0, dot(d, normalize(uSunDir)));
        col += uSunColor * (pow(sunAmt, 16.0) * uGlow + pow(sunAmt, 240.0) * (uGlow * 1.4));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), material);
  mesh.frustumCulled = false;
  return {
    mesh,
    material,
    setColors: (top, horizon, bottom, sunDir, sunColor, glowStrength) => {
      material.uniforms.uTopColor.value.set(top);
      material.uniforms.uHorizonColor.value.set(horizon);
      material.uniforms.uBottomColor.value.set(bottom);
      material.uniforms.uSunDir.value.copy(sunDir).normalize();
      material.uniforms.uSunColor.value.set(sunColor);
      material.uniforms.uGlow.value = glowStrength;
    },
  };
}

export interface ExplorerAvatarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  setFpvVisibility: (isFpv: boolean) => void;
  animate: (dt: number, walkSpeed: number, time: number) => void;
}

export function createExplorerAvatar(parkaHex = '#ea580c'): ExplorerAvatarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const parkaMat = new THREE.MeshStandardMaterial({ color: parkaHex, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.82 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.75 });
  const packMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.68 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#eab696', roughness: 0.62 });
  const gogglesMat = new THREE.MeshStandardMaterial({
    color: '#0ea5e9',
    metalness: 0.72,
    roughness: 0.16,
    emissive: '#075985',
    emissiveIntensity: 0.25,
  });

  // Legs (pivot at hip height y = 0.85)
  const makeLeg = (xOff: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(xOff, 0.85, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.74, 0.25), pantsMat);
    thigh.position.y = -0.37;
    thigh.castShadow = true;
    g.add(thigh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.36), bootMat);
    boot.position.set(0, -0.76, -0.05);
    boot.castShadow = true;
    g.add(boot);
    const crampon = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.04, 0.38), trimMat);
    crampon.position.set(0, -0.84, -0.05);
    g.add(crampon);
    root.add(g);
    return g;
  };
  const leftLeg = makeLeg(-0.15);
  const rightLeg = makeLeg(0.15);

  // Torso parka
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.74, 0.36), parkaMat);
  torso.position.y = 1.24;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.09, 0.38), trimMat);
  belt.position.y = 0.96;
  bodyGroup.add(belt);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.22), packMat);
  pack.position.set(0, 1.3, 0.26);
  pack.castShadow = true;
  bodyGroup.add(pack);

  // Arms
  const makeArm = (xOff: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(xOff, 1.52, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.19), parkaMat);
    sleeve.position.y = -0.28;
    sleeve.castShadow = true;
    g.add(sleeve);
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.18), trimMat);
    glove.position.y = -0.62;
    g.add(glove);
    bodyGroup.add(g);
    return g;
  };
  const leftArm = makeArm(-0.37);
  const rightArm = makeArm(0.37);

  // Head & hood
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.76, 0);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), parkaMat);
  hood.castShadow = true;
  headGroup.add(hood);
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.06), skinMat);
  face.position.set(0, -0.02, -0.19);
  headGroup.add(face);
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.07), gogglesMat);
  goggles.position.set(0, 0.04, -0.21);
  headGroup.add(goggles);
  bodyGroup.add(headGroup);

  let phase = 0;
  return {
    root,
    bodyGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    setFpvVisibility: (isFpv: boolean) => {
      headGroup.visible = !isFpv;
      bodyGroup.visible = !isFpv;
      // Legs remain visible in FPV ("See Legs"!)
      leftLeg.visible = true;
      rightLeg.visible = true;
    },
    animate: (dt: number, walkSpeed: number, time: number) => {
      if (walkSpeed > 0.2) {
        phase += dt * (4.8 + walkSpeed * 0.65);
        const swing = Math.min(0.62, walkSpeed * 0.065);
        leftLeg.rotation.x = Math.sin(phase) * swing;
        rightLeg.rotation.x = -Math.sin(phase) * swing;
        leftArm.rotation.x = -Math.sin(phase) * swing * 0.72;
        rightArm.rotation.x = Math.sin(phase) * swing * 0.72;
        bodyGroup.position.y = Math.abs(Math.cos(phase)) * 0.055;
      } else {
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0, Math.min(1, dt * 10));
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0, Math.min(1, dt * 10));
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0, Math.min(1, dt * 10));
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0, Math.min(1, dt * 10));
        bodyGroup.position.y = Math.sin(time * 1.8) * 0.015;
      }
    },
  };
}

export interface SurveyBeaconObj {
  id: string;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  orb: THREE.Mesh;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  completed: boolean;
}

export function createSurveyBeacon(
  id: string,
  x: number,
  y: number,
  z: number,
  pendingHex = '#fbbf24',
  ringHex = '#f59e0b'
): SurveyBeaconObj {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.55, 28),
    new THREE.MeshBasicMaterial({
      color: ringHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.58, 0),
    new THREE.MeshStandardMaterial({
      color: pendingHex,
      emissive: ringHex,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.35,
    })
  );
  orb.position.y = 2.6;
  group.add(orb);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.22, 12, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: pendingHex,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  beam.position.y = 6.2;
  group.add(beam);

  return { id, x, y, z, group, orb, ring, beam, completed: false };
}

export interface StationTerrainInfo {
  kind: 'ice-shelf' | 'ice-sheet' | 'coastal-rock' | 'island';
  label: string;
  detail: string;
  baseHex: string;
  topHex: string;
}

const ICE_SHELF_IDS = new Set(['halley', 'neumayer', 'belgrano-ii']);
const ISLAND_STATION_IDS = new Set([
  'ohridski',
  'juan-carlos-i',
  'bellingshausen',
  'great-wall',
  'frei',
  'escudero',
  'king-sejong',
  'carlini',
  'arctowski',
  'ferraz',
  'machu-picchu',
  'palmer',
  'vernadsky',
  'signy',
  'orcadas',
  'gabriel-de-castilla',
  'mcmurdo',
  'scott-base',
  'marambio',
  'mendel',
]);

export function classifyStationTerrain(station: StationInfo): StationTerrainInfo {
  if (ICE_SHELF_IDS.has(station.id)) {
    return {
      kind: 'ice-shelf',
      label: 'Floating Ice Shelf',
      detail: `Built on thick floating sea-attached ice (~${Math.max(150, station.iceThicknessM || 180)} m thick) drifting slowly over deep ocean.`,
      baseHex: '#7cc5e3',
      topHex: '#edf6fc',
    };
  }
  if (station.iceThicknessM >= 350 || station.elevationM >= 550) {
    return {
      kind: 'ice-sheet',
      label: 'Inland Ice Sheet',
      detail: `Sits ${station.elevationM.toLocaleString()} m high atop ${station.iceThicknessM > 0 ? `${station.iceThicknessM.toLocaleString()} m` : 'deep'} solid polar ice over bedrock.`,
      baseHex: '#8eb8d9',
      topHex: '#f1f6fb',
    };
  }
  if (ISLAND_STATION_IDS.has(station.id)) {
    return {
      kind: 'island',
      label: 'Rocky Island',
      detail: `Anchored on ice-free volcanic or coastal bedrock island (${station.elevationM} m above sea level).`,
      baseHex: '#434a54',
      topHex: '#dce6ef',
    };
  }
  return {
    kind: 'coastal-rock',
    label: 'Coastal Bedrock',
    detail: `Built on exposed Antarctic coastal rock outcrop at ${station.elevationM} m elevation near the sea-ice edge.`,
    baseHex: '#4b5563',
    topHex: '#dbe7f3',
  };
}

export function createRegionalStationMarker(ns: HotspotNeighborStation): THREE.Group {
  const terrain = classifyStationTerrain(ns.station);
  const g = new THREE.Group();
  g.position.set(ns.x, ns.elevY, ns.z);

  const dropDepth = ns.elevY + 3.5;

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 2.2, 4.0),
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.88 })
  );
  pad.position.y = -0.7;
  g.add(pad);

  const mound = new THREE.Mesh(
    new THREE.IcosahedronGeometry(terrain.kind === 'ice-sheet' ? 14 : 11, 1),
    new THREE.MeshStandardMaterial({
      color: terrain.kind === 'ice-shelf' ? terrain.baseHex : terrain.kind === 'ice-sheet' ? terrain.topHex : terrain.baseHex,
      roughness: terrain.kind === 'ice-shelf' ? 0.56 : 0.9,
      flatShading: true,
    })
  );
  mound.scale.set(terrain.kind === 'ice-shelf' ? 1.15 : 1.0, (dropDepth * 0.48) / 11, terrain.kind === 'ice-shelf' ? 0.95 : 0.82);
  mound.position.y = -dropDepth * 0.42;
  g.add(mound);

  const moduleMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 2.5, 3.0),
    new THREE.MeshStandardMaterial({
      color: ns.accentHex,
      emissive: ns.accentHex,
      emissiveIntensity: 0.24,
      roughness: 0.45,
      metalness: 0.2,
    })
  );
  moduleMesh.position.y = 1.45;
  g.add(moduleMesh);

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.26, 9.2, 6),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.65, roughness: 0.3 })
  );
  mast.position.set(1.8, 5.2, 0);
  g.add(mast);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 10, 8),
    new THREE.MeshBasicMaterial({ color: ns.accentHex })
  );
  beacon.position.set(1.8, 10.2, 0);
  g.add(beacon);

  return g;
}

export function createRegionalLandmass(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  peakY: number,
  colorHex: string,
  snowHex: string,
  rotY = 0
): THREE.Mesh {
  const geom = new THREE.CylinderGeometry(0.76, 1.0, 1, 20, 4);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cRock = new THREE.Color(colorHex);
  const cSnow = new THREE.Color(snowHex);
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n = fbm2D(x * 2.1 + cx * 0.03, z * 2.1 + cz * 0.03, 3);
    const radialScale = 0.8 + n * 0.44;
    x *= rx * radialScale;
    z *= rz * radialScale;
    if (y > -0.45) {
      const hFrac = (y + 0.5);
      y = hFrac * peakY * (0.45 + n * 0.82);
    } else {
      y = -1.6;
    }
    pos.setXYZ(i, x, y, z);
    const snowMix = THREE.MathUtils.clamp((y / Math.max(1, peakY)) * 1.15, 0, 1);
    cTmp.lerpColors(cRock, cSnow, snowMix);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(cx, 0, cz);
  mesh.rotation.y = rotY;
  return mesh;
}

export class HotspotAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(rumbleFreq = 52): boolean {
    if (!this.enabled) {
      this.start(rumbleFreq);
      this.enabled = true;
    } else {
      this.stop();
      this.enabled = false;
    }
    return this.enabled;
  }

  private start(rumbleFreq: number): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.001;
        this.masterGain.connect(this.ctx.destination);

        // Wind bed
        const bufSize = this.ctx.sampleRate * 2;
        const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
        const noise = this.ctx.createBufferSource();
        noise.buffer = buf;
        noise.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 320;
        filter.Q.value = 1.6;
        const wGain = this.ctx.createGain();
        wGain.gain.value = 0.08;
        noise.connect(filter);
        filter.connect(wGain);
        wGain.connect(this.masterGain);
        noise.start();

        // Subtle volcanic or subglacial harmonic drone
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = rumbleFreq;
        const rGain = this.ctx.createGain();
        rGain.gain.value = 0.05;
        osc.connect(rGain);
        rGain.connect(this.masterGain);
        osc.start();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.65, this.ctx.currentTime, 0.25);
      }
    } catch {
      // Ignore audio blocked environments
    }
  }

  private stop(): void {
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
    }
  }

  public playSurveyChime(allDone: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const freqs = allDone ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25];
      freqs.forEach((f, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.001, now + idx * 0.09);
        g.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.09 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.48);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.55);
      });
    } catch {
      // Ignore chime errors
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export function createWavingFlagMesh(stripeColors: string[]): THREE.Group {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 6.2, 6),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.65, roughness: 0.3 })
  );
  pole.position.y = 3.1;
  group.add(pole);

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 42;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = canvas.height / stripeColors.length;
    stripeColors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, i * h, canvas.width, h + 1);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 1.65, 6, 1),
    new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.72 })
  );
  flag.position.set(1.32, 5.25, 0);
  flag.name = 'flag-cloth';
  group.add(flag);
  return group;
}

export function createConcentricRangeRings(radii: number[], colorHex = '#38bdf8'): THREE.Group {
  const g = new THREE.Group();
  for (const r of radii) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.55, r + 0.55, 72),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.28;
    g.add(ring);
  }
  return g;
}
