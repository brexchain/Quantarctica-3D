import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { computeOrbitalState } from '../data/astronomy';
import { ANTARCTICA_COAST_LATLON } from '../data/antarcticaData';
import { createCoronaGlowTexture, createSunTexture } from './earthTextures';
import type { GlassGlobeCameraPreset, GlassGlobeConfig } from '../types';

const DEG2RAD = Math.PI / 180;
const EARTH_R = 2.65;
const VORTEX_SUN_R = 1.32;
const VORTEX_EARTH_R = 0.88;
const VORTEX_EARTH_ORBIT_R = 4.6;
const NPC_SURFACE_LON = 25;
const SUN_AXIAL_TILT_DEG = 7.25;
const VORTEX_OVERVIEW_CAM = new THREE.Vector3(16.2, 4.6, 17.5);
const VORTEX_OVERVIEW_TGT = new THREE.Vector3(0, -0.3, -6.5);

// Reusable scratch math objects (zero per-frame GC)
const _camGoal = new THREE.Vector3();
const _tgtGoal = new THREE.Vector3();
const _vSunDir = new THREE.Vector3();
const _vVortexDir = new THREE.Vector3();
const _vLocalUp = new THREE.Vector3();
const _vLocalEast = new THREE.Vector3();
const _vLocalSouth = new THREE.Vector3();
const _vDirHoriz = new THREE.Vector3();
const _vLookDir = new THREE.Vector3();
const _vEyeFocus = new THREE.Vector3();
const _vNpcWorld = new THREE.Vector3();
const _vEarthWorld = new THREE.Vector3();
const _vTempA = new THREE.Vector3();
const _vRadial = new THREE.Vector3();
const _vTangent = new THREE.Vector3();
const _vPoleDir = new THREE.Vector3();
const _qSpinWorld = new THREE.Quaternion();
const _qAlignUp = new THREE.Quaternion();
const _axisY = new THREE.Vector3(0, 1, 0);

function latLonToSphere(latDeg: number, lonDeg: number, r: number): THREE.Vector3 {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  return new THREE.Vector3(
    Math.cos(lat) * Math.cos(lon) * r,
    Math.sin(lat) * r,
    -Math.cos(lat) * Math.sin(lon) * r
  );
}

function getPresetLatitude(preset: GlassGlobeCameraPreset): number | null {
  switch (preset) {
    case 'npc-antarctica':
      return -78;
    case 'npc-equator':
      return 0;
    case 'npc-cancer':
      return 23.44;
    case 'npc-capricorn':
      return -23.44;
    default:
      return null;
  }
}

function isNpcPreset(preset: GlassGlobeCameraPreset): boolean {
  return (
    preset === 'npc-antarctica' ||
    preset === 'npc-equator' ||
    preset === 'npc-cancer' ||
    preset === 'npc-capricorn'
  );
}

function createLatCircle(
  latDeg: number,
  radius: number,
  color: number,
  dotted: boolean,
  opacity = 0.92
): THREE.Line {
  const r = Math.cos(latDeg * DEG2RAD) * radius;
  const y = Math.sin(latDeg * DEG2RAD) * radius;
  const pts: THREE.Vector3[] = [];
  const segs = 160;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  if (dotted) {
    const mat = new THREE.LineDashedMaterial({
      color,
      dashSize: 0.085,
      gapSize: 0.095,
      transparent: true,
      opacity,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    return line;
  }
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
}

export interface GlassSpeedLabelPos {
  id: 'equator' | 'tropic' | 'antarctic' | 'south-pole';
  x: number;
  y: number;
  visible: boolean;
}

function makeStarLabel(text: string, color: string, scale = 0.24): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const tmpCtx = canvas.getContext('2d')!;
  const font = 'bold 34px "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace';
  tmpCtx.font = font;
  const textW = Math.ceil(tmpCtx.measureText(text).width);
  canvas.width = Math.max(192, textW + 40);
  canvas.height = 68;
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(scale * (canvas.width / canvas.height), scale, 1);
  return s;
}

/**
 * Composite 4-part NPC explorer figure standing flush on Earth's surface (+Y normal).
 */
function buildNpcExplorerMesh(scale = 1): THREE.Group {
  const npc = new THREE.Group();

  const ringPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a) * 0.14 * scale, 0.008 * scale, Math.sin(a) * 0.14 * scale));
  }
  npc.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 })
    )
  );

  // Subtle East-pointing compass chevron on the ground under NPC's feet so spin direction is unmistakable
  const arrowPts = [
    new THREE.Vector3(-0.08 * scale, 0.01 * scale, 0.12 * scale),
    new THREE.Vector3(0, 0.01 * scale, 0.2 * scale),
    new THREE.Vector3(0.08 * scale, 0.01 * scale, 0.12 * scale),
  ];
  npc.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(arrowPts),
      new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.9 })
    )
  );

  const boots = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032 * scale, 0.042 * scale, 0.025 * scale, 10),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.15 })
  );
  boots.position.y = 0.0125 * scale;
  npc.add(boots);

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.028 * scale, 0.055 * scale, 6, 10),
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0x9a3412,
      emissiveIntensity: 0.5,
      roughness: 0.48,
      metalness: 0.08,
    })
  );
  torso.position.y = 0.068 * scale;
  npc.add(torso);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.024 * scale, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.2 })
  );
  helmet.position.y = 0.125 * scale;
  npc.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.028 * scale, 0.014 * scale, 0.016 * scale),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee })
  );
  visor.position.set(0, 0.126 * scale, 0.018 * scale);
  npc.add(visor);

  return npc;
}

function buildAntarcticaSphericalMesh(radius: number): THREE.Group {
  const group = new THREE.Group();
  const coast = ANTARCTICA_COAST_LATLON;

  const rings = 7;
  const n = coast.length;
  const positions: number[] = [];
  const colors: number[] = [];

  const poleCol = new THREE.Color(0xf8fbff);
  const domeCol = new THREE.Color(0xe2eef8);
  const coastCol = new THREE.Color(0x9bd2ee);

  const pushVert = (lat: number, lon: number, rOff: number, col: THREE.Color) => {
    const v = latLonToSphere(lat, lon, radius + rOff);
    positions.push(v.x, v.y, v.z);
    colors.push(col.r, col.g, col.b);
  };

  for (let i = 0; i < n; i++) {
    const [latA, lonA] = coast[i];
    const [latB, lonB] = coast[(i + 1) % n];

    for (let r = 0; r < rings; r++) {
      const f0 = r / rings;
      const f1 = (r + 1) / rings;
      const la0 = -90 + (latA + 90) * f0;
      const lb0 = -90 + (latB + 90) * f0;
      const la1 = -90 + (latA + 90) * f1;
      const lb1 = -90 + (latB + 90) * f1;

      const h0 = radius * 0.015 * (1 - f0 * f0 * 0.72);
      const h1 = radius * 0.015 * (1 - f1 * f1 * 0.72);
      const c0 = f0 < 0.45 ? poleCol : f0 < 0.85 ? domeCol : coastCol;
      const c1 = f1 < 0.45 ? poleCol : f1 < 0.85 ? domeCol : coastCol;

      pushVert(la0, lonA, h0, c0);
      pushVert(la1, lonA, h1, c1);
      pushVert(lb1, lonB, h1, c1);

      pushVert(la0, lonA, h0, c0);
      pushVert(lb1, lonB, h1, c1);
      pushVert(lb0, lonB, h0, c0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.52,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(geo, mat));

  const coastPts = coast.map(([la, lo]) => latLonToSphere(la, lo, radius + radius * 0.009));
  coastPts.push(coastPts[0].clone());
  group.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(coastPts),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 })
    )
  );

  return group;
}

function createGlassGlobeShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(clamp(1.0 - abs(dot(vNormal, vView)), 0.0, 1.0), 2.5);
        vec3 col = mix(vec3(0.18, 0.45, 0.78), vec3(0.45, 0.82, 1.0), rim);
        gl_FragColor = vec4(col, 0.065 + rim * 0.34);
      }
    `,
  });
}

function buildCelestialConstellations(): { stars: THREE.Points; constellations: THREE.Group } {
  const starCount = 2400;
  const pos = new Float32Array(starCount * 3);
  const cols = new Float32Array(starCount * 3);
  let seed = 31415;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < starCount; i++) {
    const r = 24 + rand() * 44;
    const u = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = r * s * Math.cos(th);
    pos[i * 3 + 1] = r * u;
    pos[i * 3 + 2] = r * s * Math.sin(th);
    const tint = rand();
    const c = tint > 0.72 ? [0.75, 0.88, 1.0] : tint > 0.35 ? [1.0, 0.96, 0.88] : [1.0, 0.82, 0.68];
    cols[i * 3] = c[0];
    cols[i * 3 + 1] = c[1];
    cols[i * 3 + 2] = c[2];
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const stars = new THREE.Points(
    sGeo,
    new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );

  const constellations = new THREE.Group();
  const makeConst = (
    name: string,
    color: number,
    colorHex: string,
    ptsLatLon: Array<[number, number]>,
    edges: Array<[number, number]>,
    labelPos: [number, number]
  ) => {
    const R = 21.5;
    const dotGeo = new THREE.SphereGeometry(0.13, 8, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color });
    const lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 });
    const vecs = ptsLatLon.map(([la, lo]) => latLonToSphere(la, lo, R));
    for (const v of vecs) {
      const m = new THREE.Mesh(dotGeo, dotMat);
      m.position.copy(v);
      constellations.add(m);
    }
    for (const [a, b] of edges) {
      constellations.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints([vecs[a], vecs[b]]), lineMat)
      );
    }
    const lbl = makeStarLabel(name, colorHex, 0.48);
    lbl.position.copy(latLonToSphere(labelPos[0], labelPos[1], R));
    constellations.add(lbl);
  };

  makeConst('CRUX (Southern Cross)', 0x7dd3fc, '#7dd3fc', [[-56, -55], [-63, -55], [-59, -62], [-59, -49]], [[0, 1], [2, 3]], [-52, -55]);
  makeConst('ORION', 0xfde68a, '#fde68a', [[7, 25], [6, 12], [0, 16], [-1, 19], [-2, 22], [-10, 12], [-8, 26]], [[0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6], [0, 1], [5, 6]], [12, 19]);
  makeConst('BIG DIPPER', 0xf9a8d4, '#f9a8d4', [[50, -135], [55, -125], [56, -112], [58, -98], [54, -95], [57, -80], [62, -79]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]], [64, -108]);
  makeConst('CASSIOPEIA', 0xc4b5fd, '#c4b5fd', [[59, 60], [56, 72], [60, 84], [55, 96], [63, 108]], [[0, 1], [1, 2], [2, 3], [3, 4]], [68, 84]);
  makeConst('SCORPIUS', 0xfb7185, '#fb7185', [[-22, 145], [-26, 150], [-30, 155], [-36, 158], [-42, 153], [-38, 146]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]], [-16, 150]);

  return { stars, constellations };
}

/**
 * Build Equinox / Ecliptic plane ring + seasonal nodes cleanly for both modes.
 */
function buildEquinoxPlaneRing(radius: number, tiltPlaneToXY = false): THREE.Group {
  const g = new THREE.Group();
  const ring = createLatCircle(0, radius, 0x22d3ee, true, 0.58);
  const disc = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.92, radius * 1.0, 96),
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  disc.rotation.x = Math.PI / 2;
  g.add(ring);
  g.add(disc);

  // Cardinal Equinox & Solstice axis ticks
  const axesPts = [
    new THREE.Vector3(-radius * 1.08, 0, 0),
    new THREE.Vector3(radius * 1.08, 0, 0),
    new THREE.Vector3(0, 0, -radius * 1.08),
    new THREE.Vector3(0, 0, radius * 1.08),
  ];
  g.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(axesPts),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.36 })
    )
  );

  if (tiltPlaneToXY) {
    g.rotation.x = Math.PI / 2;
  }
  return g;
}

/**
 * Expanded deep 3D helical spacetime vortex surrounding the plunging Sun & chasing Glass Earth.
 */
function buildSpacetimeVortexGroup(): {
  group: THREE.Group;
  sunTiltGroup: THREE.Group;
  sunMesh: THREE.Mesh;
  earthOrb: THREE.Group;
  earthTilt: THREE.Group;
  earthSpin: THREE.Group;
  earthNpcMarker: THREE.Group;
  earthEquinoxRing: THREE.Group;
  earthEquatorLine: THREE.Line;
  earthTropicsGroup: THREE.Group;
  earthPolarGroup: THREE.Group;
  earthTrailGroup: THREE.Group;
  funnelGroup: THREE.Group;
  vortexStreamPts: THREE.Points;
  vortexRibGroup: THREE.Group;
  equinoxPlaneGroup: THREE.Group;
  earthLbl: THREE.Sprite;
  sunLbl: THREE.Sprite;
} {
  const group = new THREE.Group();

  // Sun oriented along ecliptic normal (+Z) with its real 7.25° axial tilt & prograde CCW spin
  const sunTiltGroup = new THREE.Group();
  const sunPoleAxis = new THREE.Vector3(
    Math.sin(SUN_AXIAL_TILT_DEG * DEG2RAD),
    0,
    Math.cos(SUN_AXIAL_TILT_DEG * DEG2RAD)
  ).normalize();
  sunTiltGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunPoleAxis);
  group.add(sunTiltGroup);

  const sunTex = createSunTexture(4);
  const glowTex = createCoronaGlowTexture();
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(VORTEX_SUN_R, 32, 24),
    new THREE.MeshBasicMaterial({ map: sunTex })
  );
  const corona = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  corona.scale.set(6.0, 6.0, 1);
  sunMesh.add(corona);
  sunTiltGroup.add(sunMesh);

  // Sun 7.25° spin axis indicator rod
  sunTiltGroup.add(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, VORTEX_SUN_R * 2.9, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.72 })
    )
  );

  // Funnel group (+2.0 down to -22.5, flaring smoothly so full cone fits cleanly in overview)
  const funnelGroup = new THREE.Group();
  const funnelRingCount = 18;
  const zNose = 2.0;
  const zTail = -22.5;
  const funnelRadius = (t: number) => 1.75 + Math.pow(t, 0.72) * 7.4;

  for (let i = 0; i < funnelRingCount; i++) {
    const t = i / (funnelRingCount - 1);
    const z = zNose + (zTail - zNose) * t;
    const r = funnelRadius(t);
    const ringCol = i % 3 === 0 ? 0x38bdf8 : i % 3 === 1 ? 0x60a5fa : 0x818cf8;
    const ring = createLatCircle(0, r, ringCol, false, 0.4 * (1 - t * 0.48));
    ring.rotation.x = Math.PI / 2;
    ring.position.z = z;
    funnelGroup.add(ring);
  }

  const vortexRibGroup = new THREE.Group();
  const ribCount = 14;
  for (let s = 0; s < ribCount; s++) {
    const baseAng = (s / ribCount) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    const cols: number[] = [];
    const isAccent = s % 3 === 0;
    const cHead = new THREE.Color(isAccent ? 0x38bdf8 : 0x6366f1);
    const cTail = new THREE.Color(isAccent ? 0x1e3a8a : 0x1e1b4b);
    const segs = 36;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = zNose + (zTail - zNose) * t;
      const r = funnelRadius(t);
      const twistAng = baseAng - t * Math.PI * 1.1;
      pts.push(new THREE.Vector3(Math.cos(twistAng) * r, Math.sin(twistAng) * r, z));
      const c = cHead.clone().lerp(cTail, t * 0.85);
      cols.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    vortexRibGroup.add(
      new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: isAccent ? 0.52 : 0.3,
        })
      )
    );
  }
  funnelGroup.add(vortexRibGroup);

  for (let k = 0; k < 4; k++) {
    const phase = (k / 4) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    const cols: number[] = [];
    const cA = new THREE.Color(0xfde047);
    const cB = new THREE.Color(0x0284c7);
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const z = 1.5 + (-21.5 - 1.5) * t;
      const r = 1.65 + Math.pow(t, 0.85) * 3.6;
      const ang = phase - t * Math.PI * 7;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, z));
      const c = cA.clone().lerp(cB, Math.min(1, t * 1.15));
      cols.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    funnelGroup.add(
      new THREE.Line(
        g,
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.38 })
      )
    );
  }

  const sunTrail = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -23.0),
      new THREE.Vector3(0, 0, 5.5),
    ]),
    new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })
  );
  funnelGroup.add(sunTrail);

  const pCount = 560;
  const pPos = new Float32Array(pCount * 3);
  const pCol = new Float32Array(pCount * 3);
  let pSeed = 9182;
  const pRand = () => {
    pSeed = (pSeed * 16807) % 2147483647;
    return (pSeed - 1) / 2147483646;
  };
  for (let i = 0; i < pCount; i++) {
    const t = pRand();
    const z = zNose + (zTail - zNose) * t;
    const r = funnelRadius(t) * (0.45 + pRand() * 0.52);
    const a = pRand() * Math.PI * 2;
    pPos[i * 3] = Math.cos(a) * r;
    pPos[i * 3 + 1] = Math.sin(a) * r;
    pPos[i * 3 + 2] = z;
    const bright = 0.4 + 0.6 * (1 - t);
    const isGold = pRand() > 0.62;
    pCol[i * 3] = (isGold ? 1.0 : 0.35) * bright;
    pCol[i * 3 + 1] = (isGold ? 0.82 : 0.78) * bright;
    pCol[i * 3 + 2] = (isGold ? 0.25 : 1.0) * bright;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const vortexStreamPts = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  funnelGroup.add(vortexStreamPts);
  group.add(funnelGroup);

  // Sun-orbiting Ecliptic / Equinox Reference Plane in XY
  const equinoxPlaneGroup = buildEquinoxPlaneRing(VORTEX_EARTH_ORBIT_R, true);
  group.add(equinoxPlaneGroup);

  // Trailing Earth + Moon expanded multi-coil helical vortex group
  const earthTrailGroup = new THREE.Group();
  const buildHelixLine = (
    turns: number,
    radFn: (u: number) => number,
    phaseOffset: number,
    headColHex: number,
    tailColHex: number,
    opacity: number,
    moonWobble = 0
  ) => {
    const pts: THREE.Vector3[] = [];
    const cols: number[] = [];
    const cHead = new THREE.Color(headColHex);
    const cTail = new THREE.Color(tailColHex);
    const steps = 420;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const past = 1 - u;
      const z = -22.0 * past;
      const ang = -past * Math.PI * 2 * turns + phaseOffset;
      const r = radFn(past);
      let x = Math.cos(ang) * r;
      let y = Math.sin(ang) * r;
      if (moonWobble > 0) {
        const mAng = past * Math.PI * 2 * 34;
        x += Math.cos(ang) * Math.cos(mAng) * moonWobble;
        y += Math.sin(ang) * Math.cos(mAng) * moonWobble + Math.sin(mAng) * moonWobble * 0.55;
      }
      pts.push(new THREE.Vector3(x, y, z));
      const c = cTail.clone().lerp(cHead, Math.pow(u, 0.7));
      cols.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity })
    );
  };

  earthTrailGroup.add(
    buildHelixLine(6.4, (p) => VORTEX_EARTH_ORBIT_R + Math.pow(p, 1.32) * 2.9, 0, 0xfde047, 0x92400e, 0.94)
  );
  earthTrailGroup.add(
    buildHelixLine(6.4, (p) => VORTEX_EARTH_ORBIT_R + 0.24 + Math.pow(p, 1.32) * 3.2, 0.08, 0x38bdf8, 0x1e3a8a, 0.64)
  );
  earthTrailGroup.add(
    buildHelixLine(6.4, (p) => VORTEX_EARTH_ORBIT_R - 0.22 + Math.pow(p, 1.32) * 2.5, -0.07, 0xfb923c, 0x7c2d12, 0.55)
  );
  earthTrailGroup.add(
    buildHelixLine(6.4, (p) => VORTEX_EARTH_ORBIT_R + Math.pow(p, 1.32) * 2.9, 0, 0xe2e8f0, 0x4338ca, 0.52, 0.42)
  );
  group.add(earthTrailGroup);

  // Chasing miniature Glass Earth (tilted 23.44° from ecliptic normal +Z, spinning continuously around Y!)
  const earthOrb = new THREE.Group();
  const earthTilt = new THREE.Group();
  earthOrb.add(earthTilt);

  earthTilt.add(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, VORTEX_EARTH_R * 2.55, 8),
      new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.85 })
    )
  );

  const earthEquinoxRing = buildEquinoxPlaneRing(VORTEX_EARTH_R * 1.65, false);
  earthTilt.add(earthEquinoxRing);

  const earthSpin = new THREE.Group();
  earthTilt.add(earthSpin);

  earthSpin.add(new THREE.Mesh(new THREE.SphereGeometry(VORTEX_EARTH_R, 40, 28), createGlassGlobeShaderMaterial()));
  earthSpin.add(buildAntarcticaSphericalMesh(VORTEX_EARTH_R));

  const merMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18 });
  for (let lon = 0; lon < 180; lon += 30) {
    const pts: THREE.Vector3[] = [];
    for (let lat = -90; lat <= 90; lat += 10) pts.push(latLonToSphere(lat, lon, VORTEX_EARTH_R));
    for (let lat = 90; lat >= -90; lat -= 10) pts.push(latLonToSphere(lat, lon + 180, VORTEX_EARTH_R));
    earthSpin.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), merMat));
  }

  const earthEquatorLine = createLatCircle(0, VORTEX_EARTH_R + 0.013, 0xfbbf24, false, 0.98);
  earthSpin.add(earthEquatorLine);

  const earthTropicsGroup = new THREE.Group();
  earthTropicsGroup.add(createLatCircle(23.44, VORTEX_EARTH_R + 0.013, 0xfb923c, true, 0.94));
  earthTropicsGroup.add(createLatCircle(-23.44, VORTEX_EARTH_R + 0.013, 0xfb923c, true, 0.94));
  earthSpin.add(earthTropicsGroup);

  const earthPolarGroup = new THREE.Group();
  earthPolarGroup.add(createLatCircle(66.56, VORTEX_EARTH_R + 0.013, 0x38bdf8, true, 0.7));
  earthPolarGroup.add(createLatCircle(-66.56, VORTEX_EARTH_R + 0.015, 0x7dd3fc, true, 0.94));
  earthSpin.add(earthPolarGroup);

  // NPC bolted directly to the spinning surface!
  const earthNpcMarker = buildNpcExplorerMesh(0.95);
  earthNpcMarker.visible = false;
  earthSpin.add(earthNpcMarker);

  const earthLbl = makeStarLabel('EARTH chasing Sun', '#7dd3fc', 0.24);
  earthLbl.position.set(0, VORTEX_EARTH_R + 0.42, 0);
  earthOrb.add(earthLbl);
  group.add(earthOrb);

  const sunLbl = makeStarLabel('SUN (7.25° tilt · CCW spin)', '#fde047', 0.26);
  sunLbl.position.set(0, VORTEX_SUN_R + 0.85, 0.5);
  group.add(sunLbl);

  return {
    group,
    sunTiltGroup,
    sunMesh,
    earthOrb,
    earthTilt,
    earthSpin,
    earthNpcMarker,
    earthEquinoxRing,
    earthEquatorLine,
    earthTropicsGroup,
    earthPolarGroup,
    earthTrailGroup,
    funnelGroup,
    vortexStreamPts,
    vortexRibGroup,
    equinoxPlaneGroup,
    earthLbl,
    sunLbl,
  };
}

export class GlassGlobeController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly globeRoot: THREE.Group;
  private readonly tiltGroup: THREE.Group;
  private readonly spinGroup: THREE.Group;
  private readonly terminatorNpcMarker: THREE.Group;
  private readonly terminatorRing: THREE.Line;
  private readonly terminatorEquatorLine: THREE.Line;
  private readonly terminatorTropicsGroup: THREE.Group;
  private readonly terminatorPolarGroup: THREE.Group;
  private readonly terminatorEquinoxGroup: THREE.Group;
  private readonly sunRaysGroup: THREE.Group;
  private readonly speedLabelsGroup: THREE.Group;
  private readonly constellationsGroup: THREE.Group;

  private readonly vortexGroup: THREE.Group;
  private readonly vortexSun: THREE.Mesh;
  private readonly vortexEarth: THREE.Group;
  private readonly vortexEarthTilt: THREE.Group;
  private readonly vortexEarthSpin: THREE.Group;
  private readonly vortexNpcMarker: THREE.Group;
  private readonly vortexEarthEquinoxRing: THREE.Group;
  private readonly vortexEarthEquatorLine: THREE.Line;
  private readonly vortexEarthTropicsGroup: THREE.Group;
  private readonly vortexEarthPolarGroup: THREE.Group;
  private readonly vortexEarthTrailGroup: THREE.Group;
  private readonly vortexFunnelGroup: THREE.Group;
  private readonly vortexStreamPts: THREE.Points;
  private readonly vortexRibGroup: THREE.Group;
  private readonly vortexEquinoxPlaneGroup: THREE.Group;
  private readonly vortexEarthLbl: THREE.Sprite;
  private readonly vortexSunLbl: THREE.Sprite;
  private readonly nightCapMesh: THREE.Mesh;

  private readonly speedAnchors: Array<{
    id: GlassSpeedLabelPos['id'];
    node: THREE.Mesh;
  }> = [];

  private config: GlassGlobeConfig;
  private readonly onClockAdvance: (day: number, hour: number) => void;
  private readonly onSpeedLabelsProject?: (labels: GlassSpeedLabelPos[]) => void;
  private readonly _projVec = new THREE.Vector3();
  private rafId = 0;
  private disposed = false;
  private lastTs = 0;
  private vortexOrbitAngle = 0;
  private vortexSpinAngle = 0;
  private lastEmitTs = 0;
  private lastDay: number;
  private lastHour: number;
  private lastMode: 'terminator' | 'vortex';
  private lastPreset: GlassGlobeCameraPreset;
  private lastLookTarget: 'sun' | 'vortex';

  // NPC surface ground look state (anchored to spinning Earth's compass!)
  private npcYaw = 0; // 0 = looking East along spin tangent
  private npcYawGoal = 0;
  private npcPitch = 0.08;
  private npcPitchGoal = 0.08;
  private npcCamDist = 0.52;
  private pendingLookAlign: 'sun' | 'vortex' | null = null;
  private pointerDown = false;
  private pointerLastX = 0;
  private pointerLastY = 0;

  private orbitTransitioning = false;

  constructor(
    container: HTMLElement,
    initialConfig: GlassGlobeConfig,
    onClockAdvance: (day: number, hour: number) => void,
    onSpeedLabelsProject?: (labels: GlassSpeedLabelPos[]) => void
  ) {
    this.container = container;
    this.config = { ...initialConfig };
    this.lastDay = initialConfig.dayOfYear;
    this.lastHour = initialConfig.utcHour;
    this.lastMode = initialConfig.mode;
    this.lastPreset = initialConfig.cameraPreset;
    this.lastLookTarget = initialConfig.vortexLookTarget;
    this.onClockAdvance = onClockAdvance;
    this.onSpeedLabelsProject = onSpeedLabelsProject;

    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03060f);

    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.03, 240);
    if (initialConfig.mode === 'vortex') {
      this.camera.position.copy(VORTEX_OVERVIEW_CAM);
    } else {
      this.camera.position.set(1.6, -2.1, 8.6);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 48;
    this.controls.target.copy(
      initialConfig.mode === 'vortex' ? VORTEX_OVERVIEW_TGT : new THREE.Vector3(0, -0.35, 0)
    );
    this.controls.addEventListener('start', () => {
      this.orbitTransitioning = false;
    });

    this.scene.add(new THREE.AmbientLight(0x88b4e6, 0.65));
    const sunDirLight = new THREE.DirectionalLight(0xfff1cc, 2.35);
    sunDirLight.position.set(18, 4, 6);
    this.scene.add(sunDirLight);

    const sky = buildCelestialConstellations();
    this.scene.add(sky.stars);
    this.constellationsGroup = sky.constellations;
    this.scene.add(this.constellationsGroup);

    // === MODE 1: Transparent Antarctica-Focused Globe ===
    this.globeRoot = new THREE.Group();
    this.scene.add(this.globeRoot);

    this.terminatorRing = createLatCircle(0, EARTH_R + 0.12, 0x38bdf8, false, 0.92);
    this.terminatorRing.rotation.z = Math.PI / 2;
    this.globeRoot.add(this.terminatorRing);

    this.terminatorEquinoxGroup = buildEquinoxPlaneRing(EARTH_R * 1.48, false);
    this.globeRoot.add(this.terminatorEquinoxGroup);

    this.nightCapMesh = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R - 0.015, 48, 36, Math.PI * 0.5, Math.PI, 0, Math.PI),
      new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.nightCapMesh.rotation.y = Math.PI * 0.5;
    this.globeRoot.add(this.nightCapMesh);

    this.sunRaysGroup = new THREE.Group();
    const rayMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.4 });
    for (const ry of [-2.1, -1.25, -0.45, 0.45, 1.25, 2.1]) {
      this.sunRaysGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(7.2, ry, 0),
            new THREE.Vector3(EARTH_R + 0.25, ry, 0),
          ]),
          rayMat
        )
      );
    }
    this.globeRoot.add(this.sunRaysGroup);

    this.tiltGroup = new THREE.Group();
    this.globeRoot.add(this.tiltGroup);

    this.tiltGroup.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, EARTH_R * 2.55, 8),
        new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.85 })
      )
    );

    this.spinGroup = new THREE.Group();
    this.tiltGroup.add(this.spinGroup);

    this.spinGroup.add(
      new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 56, 42), createGlassGlobeShaderMaterial())
    );

    const merMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14 });
    for (let lon = 0; lon < 180; lon += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -90; lat <= 90; lat += 6) {
        pts.push(latLonToSphere(lat, lon, EARTH_R));
      }
      for (let lat = 90; lat >= -90; lat -= 6) {
        pts.push(latLonToSphere(lat, lon + 180, EARTH_R));
      }
      this.spinGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), merMat));
    }

    this.spinGroup.add(buildAntarcticaSphericalMesh(EARTH_R));

    this.terminatorEquatorLine = createLatCircle(0, EARTH_R + 0.018, 0xfbbf24, false, 0.98);
    this.spinGroup.add(this.terminatorEquatorLine);

    this.terminatorTropicsGroup = new THREE.Group();
    this.terminatorTropicsGroup.add(createLatCircle(23.44, EARTH_R + 0.018, 0xfb923c, true, 0.92));
    this.terminatorTropicsGroup.add(createLatCircle(-23.44, EARTH_R + 0.018, 0xfb923c, true, 0.92));
    this.spinGroup.add(this.terminatorTropicsGroup);

    this.terminatorPolarGroup = new THREE.Group();
    this.terminatorPolarGroup.add(createLatCircle(66.56, EARTH_R + 0.018, 0x38bdf8, true, 0.68));
    this.terminatorPolarGroup.add(createLatCircle(-66.56, EARTH_R + 0.02, 0x7dd3fc, true, 0.92));
    this.spinGroup.add(this.terminatorPolarGroup);

    this.terminatorNpcMarker = buildNpcExplorerMesh(1.45);
    this.terminatorNpcMarker.visible = false;
    this.spinGroup.add(this.terminatorNpcMarker);

    this.speedLabelsGroup = new THREE.Group();
    const anchors: Array<{
      id: GlassSpeedLabelPos['id'];
      color: number;
      pos: THREE.Vector3;
    }> = [
      { id: 'equator', color: 0xfbbf24, pos: latLonToSphere(0, -118, EARTH_R + 0.03) },
      { id: 'tropic', color: 0xfb923c, pos: latLonToSphere(-23.44, -22, EARTH_R + 0.03) },
      { id: 'antarctic', color: 0x7dd3fc, pos: latLonToSphere(-66.56, -72, EARTH_R + 0.04) },
      { id: 'south-pole', color: 0xf472b6, pos: new THREE.Vector3(0, -EARTH_R - 0.24, 0) },
    ];
    const dotGeo = new THREE.SphereGeometry(0.055, 12, 12);
    for (const a of anchors) {
      const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: a.color }));
      m.position.copy(a.pos);
      this.speedLabelsGroup.add(m);
      this.speedAnchors.push({ id: a.id, node: m });
    }
    this.tiltGroup.add(this.speedLabelsGroup);

    // === MODE 2: Sun Falling Through Expanded Spacetime Vortex ===
    const vortex = buildSpacetimeVortexGroup();
    this.vortexGroup = vortex.group;
    this.vortexSun = vortex.sunMesh;
    this.vortexEarth = vortex.earthOrb;
    this.vortexEarthTilt = vortex.earthTilt;
    this.vortexEarthSpin = vortex.earthSpin;
    this.vortexNpcMarker = vortex.earthNpcMarker;
    this.vortexEarthEquinoxRing = vortex.earthEquinoxRing;
    this.vortexEarthEquatorLine = vortex.earthEquatorLine;
    this.vortexEarthTropicsGroup = vortex.earthTropicsGroup;
    this.vortexEarthPolarGroup = vortex.earthPolarGroup;
    this.vortexEarthTrailGroup = vortex.earthTrailGroup;
    this.vortexFunnelGroup = vortex.funnelGroup;
    this.vortexStreamPts = vortex.vortexStreamPts;
    this.vortexRibGroup = vortex.vortexRibGroup;
    this.vortexEquinoxPlaneGroup = vortex.equinoxPlaneGroup;
    this.vortexEarthLbl = vortex.earthLbl;
    this.vortexSunLbl = vortex.sunLbl;
    this.vortexGroup.visible = initialConfig.mode === 'vortex';
    this.globeRoot.visible = initialConfig.mode !== 'vortex';
    this.scene.add(this.vortexGroup);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('resize', this.handleResize);

    this.applyPresetCamera(initialConfig, true);
    this.lastTs = performance.now();
    this.tick();
  }

  private isVortexNpcGroundMode(): boolean {
    return this.config.mode === 'vortex' && isNpcPreset(this.config.cameraPreset);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.isVortexNpcGroundMode()) return;
    this.pointerDown = true;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;
    this.pendingLookAlign = null;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown || !this.isVortexNpcGroundMode()) return;
    const dx = e.clientX - this.pointerLastX;
    const dy = e.clientY - this.pointerLastY;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;
    this.npcYawGoal += dx * 0.0065;
    this.npcPitchGoal = THREE.MathUtils.clamp(this.npcPitchGoal + dy * 0.005, -0.58, 1.18);
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!this.isVortexNpcGroundMode()) return;
    e.preventDefault();
    this.npcCamDist = THREE.MathUtils.clamp(this.npcCamDist + e.deltaY * 0.0014, 0.2, 3.2);
  };

  private applyPresetCamera(cfg: GlassGlobeConfig, immediate = false): void {
    const isVortex = cfg.mode === 'vortex';
    const npcLat = getPresetLatitude(cfg.cameraPreset);

    if (isVortex && npcLat !== null) {
      this.controls.enabled = false;
      this.orbitTransitioning = false;
      // Align head once toward selected target ('sun' or 'vortex') while Earth keeps spinning underneath
      this.pendingLookAlign = cfg.vortexLookTarget;
      return;
    }

    this.controls.enabled = true;
    this.camera.up.set(0, 1, 0);

    if (isVortex) {
      _camGoal.copy(VORTEX_OVERVIEW_CAM);
      _tgtGoal.copy(VORTEX_OVERVIEW_TGT);
    } else if (npcLat !== null) {
      const latRad = npcLat * DEG2RAD;
      const focusDir = new THREE.Vector3(Math.cos(latRad) * 0.72, Math.sin(latRad), Math.cos(latRad) * 0.69).normalize();
      _tgtGoal.copy(focusDir).multiplyScalar(EARTH_R * 0.52);
      _camGoal.copy(focusDir).multiplyScalar(EARTH_R + 4.4);
    } else {
      _camGoal.set(1.6, -2.1, 8.6);
      _tgtGoal.set(0, -0.35, 0);
    }

    if (immediate) {
      this.camera.position.copy(_camGoal);
      this.controls.target.copy(_tgtGoal);
      this.orbitTransitioning = false;
    } else {
      this.orbitTransitioning = true;
    }
  }

  public applyConfig(next: GlassGlobeConfig): void {
    const modeChanged = next.mode !== this.lastMode;
    const presetChanged = next.cameraPreset !== this.lastPreset;
    const lookChanged = next.vortexLookTarget !== this.lastLookTarget;

    this.config = { ...next };
    this.lastDay = next.dayOfYear;
    this.lastHour = next.utcHour;
    this.lastMode = next.mode;
    this.lastPreset = next.cameraPreset;
    this.lastLookTarget = next.vortexLookTarget;

    if (modeChanged || presetChanged) {
      this.applyPresetCamera(next, modeChanged && !isNpcPreset(next.cameraPreset));
    } else if (lookChanged && next.mode === 'vortex' && isNpcPreset(next.cameraPreset)) {
      this.pendingLookAlign = next.vortexLookTarget;
    }
  }

  public alignNpcLook(target: 'sun' | 'vortex'): void {
    if (this.isVortexNpcGroundMode()) {
      this.pendingLookAlign = target;
    }
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;

    if (this.config.isPlaying) {
      // Real continuous spinning feel (~1 Earth day every ~10s at 1×) + steady orbital vortex travel
      this.vortexSpinAngle += dt * 0.62 * this.config.speedScale;
      this.vortexOrbitAngle += dt * 0.16 * this.config.speedScale;
      this.lastHour = (this.lastHour + dt * 2.2 * this.config.speedScale) % 24;
      if (now - this.lastEmitTs > 140) {
        this.lastEmitTs = now;
        this.onClockAdvance(this.lastDay, this.lastHour);
      }
    }

    const isVortex = this.config.mode === 'vortex';
    this.globeRoot.visible = !isVortex;
    this.vortexGroup.visible = isVortex;

    // Layer visibility toggles synced across scenes
    this.constellationsGroup.visible = this.config.showConstellations;
    this.speedLabelsGroup.visible = this.config.showSpeedLabels;
    this.sunRaysGroup.visible = this.config.showSunRays;

    this.terminatorEquatorLine.visible = this.config.showEquator;
    this.terminatorTropicsGroup.visible = this.config.showTropics;
    this.terminatorPolarGroup.visible = this.config.showPolarCircles;
    this.terminatorEquinoxGroup.visible = this.config.showEquinoxPlane;

    this.vortexEarthEquatorLine.visible = this.config.showEquator;
    this.vortexEarthTropicsGroup.visible = this.config.showTropics;
    this.vortexEarthPolarGroup.visible = this.config.showPolarCircles;
    this.vortexEquinoxPlaneGroup.visible = this.config.showEquinoxPlane;
    this.vortexEarthEquinoxRing.visible = this.config.showEquinoxPlane;
    this.vortexFunnelGroup.visible = this.config.showVortexFunnel;
    this.vortexEarthTrailGroup.visible = this.config.showVortexHelix;

    const npcLat = getPresetLatitude(this.config.cameraPreset);

    if (!isVortex) {
      const orb = computeOrbitalState(this.lastDay, this.lastHour, this.config.axialTiltDeg);
      const tiltRad = this.config.axialTiltDeg * DEG2RAD;
      this.tiltGroup.rotation.order = 'ZYX';
      this.tiltGroup.rotation.z = tiltRad * Math.cos(orb.orbitAngleRad);
      this.tiltGroup.rotation.x = tiltRad * Math.sin(orb.orbitAngleRad);
      this.spinGroup.rotation.y = -orb.subsolarLonDeg * DEG2RAD;

      if (npcLat !== null) {
        this.terminatorNpcMarker.visible = true;
        const pos = latLonToSphere(npcLat, NPC_SURFACE_LON, EARTH_R + 0.01);
        this.terminatorNpcMarker.position.copy(pos);
        _vLocalUp.copy(pos).normalize();
        _qAlignUp.setFromUnitVectors(_axisY, _vLocalUp);
        this.terminatorNpcMarker.quaternion.copy(_qAlignUp);
      } else {
        this.terminatorNpcMarker.visible = false;
      }

      if (this.orbitTransitioning) {
        const k = 1 - Math.exp(-5.5 * dt);
        this.camera.position.lerp(_camGoal, k);
        this.controls.target.lerp(_tgtGoal, k);
        if (this.camera.position.distanceTo(_camGoal) < 0.04) {
          this.orbitTransitioning = false;
        }
      }
      this.controls.update();
    } else {
      // Spiral Earth around the Sun in XY while Earth spins continuously on its 23.44° tilted axis!
      const ang = this.vortexOrbitAngle;
      this.vortexEarth.position.set(
        Math.cos(ang) * VORTEX_EARTH_ORBIT_R,
        Math.sin(ang) * VORTEX_EARTH_ORBIT_R,
        0
      );
      this.vortexEarthTrailGroup.rotation.z = ang;

      // Orient Earth's polar axis relative to the ecliptic normal (+Z) according to dayOfYear & axialTiltDeg
      const tiltRad = this.config.axialTiltDeg * DEG2RAD;
      const seasonPhase = ((this.lastDay - 172) / 365.25) * Math.PI * 2;
      _vRadial.set(Math.cos(ang), Math.sin(ang), 0);
      _vTangent.set(-Math.sin(ang), Math.cos(ang), 0);
      _vPoleDir
        .set(0, 0, Math.cos(tiltRad))
        .addScaledVector(_vRadial, -Math.cos(seasonPhase) * Math.sin(tiltRad))
        .addScaledVector(_vTangent, Math.sin(seasonPhase) * Math.sin(tiltRad))
        .normalize();
      this.vortexEarthTilt.quaternion.setFromUnitVectors(_axisY, _vPoleDir);

      // Continuous prograde CCW spin around local +Y axis (West -> East), matching prograde Sun spin & Earth orbit
      this.vortexEarthSpin.rotation.y = this.vortexSpinAngle;
      this.vortexSun.rotation.y = this.vortexOrbitAngle * 3.0;
      this.vortexRibGroup.rotation.z = this.vortexOrbitAngle * 0.45;

      // Animate streaming vortex particles flowing backward down the cone (-Z)
      const posAttr = this.vortexStreamPts.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const flowSpeed = this.config.isPlaying ? dt * 5.8 * this.config.speedScale : 0;
      if (flowSpeed > 0) {
        for (let i = 0; i < arr.length; i += 3) {
          let z = arr[i + 2] - flowSpeed;
          if (z < -22.5) z += 24.5;
          arr[i + 2] = z;
        }
        posAttr.needsUpdate = true;
      }

      const inNpcMode = npcLat !== null;
      this.vortexEarthLbl.visible = !inNpcMode;
      this.vortexSunLbl.visible = !inNpcMode;

      if (inNpcMode) {
        // Bolt NPC directly onto the spinning Earth surface at (npcLat, NPC_SURFACE_LON)!
        this.vortexNpcMarker.visible = true;
        const lonRad = NPC_SURFACE_LON * DEG2RAD;
        _vTempA.copy(latLonToSphere(npcLat, NPC_SURFACE_LON, 1)).normalize();
        this.vortexNpcMarker.position.copy(_vTempA).multiplyScalar(VORTEX_EARTH_R);
        _qAlignUp.setFromUnitVectors(_axisY, _vTempA);
        this.vortexNpcMarker.quaternion.copy(_qAlignUp);

        this.vortexEarthSpin.updateMatrixWorld(true);
        this.vortexEarthSpin.getWorldQuaternion(_qSpinWorld);
        _vNpcWorld.copy(this.vortexNpcMarker.position).applyMatrix4(this.vortexEarthSpin.matrixWorld);
        _vEarthWorld.copy(this.vortexEarth.position);

        // Local spinning surface horizon basis: zenith up, East tangent, South tangent
        _vLocalUp.copy(_vTempA).applyQuaternion(_qSpinWorld).normalize();
        _vLocalEast
          .set(-Math.sin(lonRad), 0, -Math.cos(lonRad))
          .applyQuaternion(_qSpinWorld)
          .normalize();
        _vLocalSouth.crossVectors(_vLocalEast, _vLocalUp).normalize();

        // One-shot snap/turn toward Sun or Vortex when preset or quick-look button is clicked;
        // afterward, head stays mounted on the spinning Earth compass so you feel Earth turning!
        if (this.pendingLookAlign !== null) {
          if (this.pendingLookAlign === 'sun') {
            _vTempA.set(0, 0, 0).sub(_vEarthWorld).normalize();
            this.npcPitchGoal = 0.08;
          } else {
            _vTempA.set(_vEarthWorld.x * 0.25, _vEarthWorld.y * 0.25, -13.5).sub(_vEarthWorld).normalize();
            this.npcPitchGoal = 0.05;
          }
          _vVortexDir.copy(_vTempA).addScaledVector(_vLocalUp, -_vTempA.dot(_vLocalUp));
          if (_vVortexDir.lengthSq() > 1e-4) {
            _vVortexDir.normalize();
            this.npcYawGoal = Math.atan2(_vLocalSouth.dot(_vVortexDir), _vLocalEast.dot(_vVortexDir));
          }
          this.pendingLookAlign = null;
        }

        let diff = this.npcYawGoal - this.npcYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const dampK = 1 - Math.exp(-8.5 * dt);
        this.npcYaw += diff * dampK;
        this.npcPitch += (this.npcPitchGoal - this.npcPitch) * dampK;

        _vDirHoriz
          .copy(_vLocalEast)
          .multiplyScalar(Math.cos(this.npcYaw))
          .addScaledVector(_vLocalSouth, Math.sin(this.npcYaw))
          .normalize();
        _vLookDir
          .copy(_vDirHoriz)
          .multiplyScalar(Math.cos(this.npcPitch))
          .addScaledVector(_vLocalUp, Math.sin(this.npcPitch))
          .normalize();

        _vEyeFocus.copy(_vNpcWorld).addScaledVector(_vLocalUp, 0.14);
        this.camera.position
          .copy(_vNpcWorld)
          .addScaledVector(_vLocalUp, 0.15 + this.npcCamDist * 0.24)
          .addScaledVector(_vDirHoriz, -this.npcCamDist * 0.82);
        _vTempA.copy(_vEyeFocus).addScaledVector(_vLookDir, 6.0);
        this.camera.up.copy(_vLocalUp);
        this.camera.lookAt(_vTempA);
      } else {
        this.vortexNpcMarker.visible = false;
        if (this.orbitTransitioning) {
          const k = 1 - Math.exp(-5.5 * dt);
          this.camera.position.lerp(_camGoal, k);
          this.controls.target.lerp(_tgtGoal, k);
          if (this.camera.position.distanceTo(_camGoal) < 0.05) {
            this.orbitTransitioning = false;
          }
        }
        this.controls.update();
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.onSpeedLabelsProject) {
      const show = !isVortex && this.config.showSpeedLabels;
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      const maxX = Math.max(220, w - 495);
      const minY = 148;
      const maxY = Math.max(minY + 60, h - 98);
      const projected: GlassSpeedLabelPos[] = this.speedAnchors.map((a) => {
        if (!show) return { id: a.id, x: 0, y: 0, visible: false };
        a.node.getWorldPosition(this._projVec);
        this._projVec.project(this.camera);
        const visible = this._projVec.z >= -1 && this._projVec.z <= 1;
        const rawX = (this._projVec.x * 0.5 + 0.5) * w;
        const rawY = (-this._projVec.y * 0.5 + 0.5) * h;
        const clampedX = Math.max(195, Math.min(maxX, rawX));
        const clampedY = Math.max(minY, Math.min(maxY, rawY));
        return { id: a.id, x: clampedX, y: clampedY, visible };
      });
      const vis = projected.filter((p) => p.visible).sort((a, b) => a.y - b.y);
      for (let i = 1; i < vis.length; i++) {
        const prev = vis[i - 1];
        const curr = vis[i];
        if (Math.abs(curr.x - prev.x) < 310 && curr.y - prev.y < 54) {
          curr.y = Math.min(maxY, prev.y + 54);
        }
      }
      this.onSpeedLabelsProject(projected);
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
