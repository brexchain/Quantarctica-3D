import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { computeOrbitalState } from '../data/astronomy';
import { ANTARCTICA_COAST_LATLON } from '../data/antarcticaData';
import { createCoronaGlowTexture, createSunTexture } from './earthTextures';
import type { GlassGlobeConfig } from '../types';

const DEG2RAD = Math.PI / 180;
const EARTH_R = 2.65;

const _camGoal = new THREE.Vector3();
const _tgtGoal = new THREE.Vector3();

function latLonToSphere(latDeg: number, lonDeg: number, r: number): THREE.Vector3 {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  return new THREE.Vector3(
    Math.cos(lat) * Math.cos(lon) * r,
    Math.sin(lat) * r,
    -Math.cos(lat) * Math.sin(lon) * r
  );
}

/**
 * Solid or dotted horizontal latitude circle on a sphere of radius R.
 */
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
 * Build opaque 3D spherical-cap Antarctica mesh from grounded ANTARCTICA_COAST_LATLON.
 * Rest of the Earth sphere remains crystal clear glass so stars & constellations show through!
 */
function buildAntarcticaSphericalMesh(radius: number): THREE.Group {
  const group = new THREE.Group();
  const coast = ANTARCTICA_COAST_LATLON;

  // Fan triangles from South Pole (-90, 0) to every coastline vertex (with radial subdivisions for crisp curvature!)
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

      const h0 = 0.042 * (1 - f0 * f0 * 0.72);
      const h1 = 0.042 * (1 - f1 * f1 * 0.72);
      const c0 = f0 < 0.45 ? poleCol : f0 < 0.85 ? domeCol : coastCol;
      const c1 = f1 < 0.45 ? poleCol : f1 < 0.85 ? domeCol : coastCol;

      // Two triangles per quad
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

  // Crisp glowing cyan Antarctic coastline outline
  const coastPts = coast.map(([la, lo]) => latLonToSphere(la, lo, radius + 0.025));
  coastPts.push(coastPts[0].clone());
  group.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(coastPts),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 })
    )
  );

  // Subtle glowing South Pole spike marker
  const polePos = latLonToSphere(-90, 0, radius + 0.045);
  const polePin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.032, 0.42, 10),
    new THREE.MeshBasicMaterial({ color: 0xf472b6 })
  );
  polePin.position.copy(polePos).add(new THREE.Vector3(0, -0.21, 0));
  group.add(polePin);

  return group;
}

/**
 * Rich deep starfield + visible 3D constellation stick-figures surrounding the glass globe
 * so you literally see Crux, Orion, Big Dipper, Cassiopeia & Scorpius right through Earth!
 */
function buildCelestialConstellations(): { stars: THREE.Points; constellations: THREE.Group } {
  const starCount = 2200;
  const pos = new Float32Array(starCount * 3);
  const cols = new Float32Array(starCount * 3);
  let seed = 31415;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < starCount; i++) {
    const r = 16 + rand() * 34;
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
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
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
    const R = 17.5;
    const dotGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color });
    const lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.58 });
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
    const lbl = makeStarLabel(name, colorHex, 0.42);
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
 * Curved spacetime funnel wireframe surrounding the falling Sun in Vortex Chase mode!
 */
function buildSpacetimeVortexGroup(): { group: THREE.Group; sunMesh: THREE.Mesh; earthOrb: THREE.Group; earthTrail: THREE.Line; sunTrail: THREE.Line } {
  const group = new THREE.Group();

  // Falling Sun plunging straight forward along +Z
  const sunTex = createSunTexture(4);
  const glowTex = createCoronaGlowTexture();
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 28, 20),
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
  corona.scale.set(5.4, 5.4, 1);
  sunMesh.add(corona);
  group.add(sunMesh);

  // Curved spacetime funnel rings trailing behind the falling Sun
  const ringMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.34 });
  const spokeMat = new THREE.LineBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.22 });
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const z = 1.6 - t * 14.5;
    const r = 1.6 + Math.pow(t, 0.72) * 6.8;
    const ring = createLatCircle(0, r, 0x38bdf8, false, 0.32 * (1 - t * 0.55));
    ring.rotation.x = Math.PI / 2;
    ring.position.z = z;
    group.add(ring);
    if (i % 3 === 0) ring.material = ringMat;
  }
  for (let s = 0; s < 12; s++) {
    const ang = (s / 12) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 18; i++) {
      const t = i / 17;
      const z = 1.6 - t * 14.5;
      const r = 1.6 + Math.pow(t, 0.72) * 6.8;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, z));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), spokeMat));
  }

  // Sun straight-ahead spacetime trajectory line
  const sunTrail = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -14.5),
      new THREE.Vector3(0, 0, 5.5),
    ]),
    new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })
  );
  group.add(sunTrail);

  // Golden helical vortex trail behind chasing Earth
  const trailPts: THREE.Vector3[] = [];
  for (let i = 0; i < 240; i++) {
    const u = i / 239;
    const ang = u * Math.PI * 10;
    const z = -14.0 + u * 14.0;
    const rad = 3.85;
    trailPts.push(new THREE.Vector3(Math.cos(ang) * rad, Math.sin(ang) * rad, z));
  }
  const earthTrail = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(trailPts),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
  );
  group.add(earthTrail);

  // Chasing miniature glass Earth with glowing cyan Antarctica cap!
  const earthOrb = new THREE.Group();
  earthOrb.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 24, 18),
      new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      })
    )
  );
  const antCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 18, 10, 0, Math.PI * 2, Math.PI * 0.78, Math.PI * 0.22),
    new THREE.MeshBasicMaterial({ color: 0xf0f9ff })
  );
  earthOrb.add(antCap);
  const earthLbl = makeStarLabel('EARTH chasing Sun', '#7dd3fc', 0.22);
  earthLbl.position.set(0, 0.72, 0);
  earthOrb.add(earthLbl);
  group.add(earthOrb);

  const sunLbl = makeStarLabel('SUN falling: 828,000 km/h (514k mph)', '#fde047', 0.26);
  sunLbl.position.set(0, 1.95, 0.5);
  group.add(sunLbl);

  return { group, sunMesh, earthOrb, earthTrail, sunTrail };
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
  private readonly terminatorRing: THREE.Line;
  private readonly sunRaysGroup: THREE.Group;
  private readonly speedLabelsGroup: THREE.Group;
  private readonly constellationsGroup: THREE.Group;
  private readonly vortexGroup: THREE.Group;
  private readonly vortexEarth: THREE.Group;
  private readonly vortexTrail: THREE.Line;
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
  private simTime = 0;
  private lastEmitTs = 0;
  private lastDay: number;
  private lastHour: number;
  private lastMode: 'terminator' | 'vortex';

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

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 200);
    this.camera.position.set(1.6, -2.1, 8.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 28;

    this.scene.add(new THREE.AmbientLight(0x88b4e6, 0.55));
    const sunDirLight = new THREE.DirectionalLight(0xfff1cc, 2.35);
    sunDirLight.position.set(18, 0, 0);
    this.scene.add(sunDirLight);

    // Rich stars + constellations visible RIGHT THROUGH the transparent globe!
    const sky = buildCelestialConstellations();
    this.scene.add(sky.stars);
    this.constellationsGroup = sky.constellations;
    this.scene.add(this.constellationsGroup);

    // === MODE 1: Transparent Antarctica-Focused Globe ===
    this.globeRoot = new THREE.Group();
    this.scene.add(this.globeRoot);

    // Crisp day/night terminator ring fixed perpendicular to incoming +X Sun
    this.terminatorRing = createLatCircle(0, EARTH_R + 0.12, 0x38bdf8, false, 0.92);
    this.terminatorRing.rotation.z = Math.PI / 2;
    this.globeRoot.add(this.terminatorRing);

    // Subtle dark half-hemisphere night shadow shell so Terminator line reads unmistakably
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

    // Parallel sunrays arriving from far-right +X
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

    // Tilted spin axis rod
    this.tiltGroup.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, EARTH_R * 2.55, 8),
        new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.85 })
      )
    );

    this.spinGroup = new THREE.Group();
    this.tiltGroup.add(this.spinGroup);

    // Crystal-clear transparent glass globe body (stars visible through it!)
    const glassShell = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R, 56, 42),
      new THREE.ShaderMaterial({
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
            gl_FragColor = vec4(col, 0.055 + rim * 0.32);
          }
        `,
      })
    );
    this.spinGroup.add(glassShell);

    // Subtle longitude wire meridians every 45° so transparent spin reads vividly
    const merMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.12 });
    for (let lon = 0; lon < 180; lon += 45) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -90; lat <= 90; lat += 6) {
        pts.push(latLonToSphere(lat, lon, EARTH_R));
      }
      for (let lat = 90; lat >= -90; lat -= 6) {
        pts.push(latLonToSphere(lat, lon + 180, EARTH_R));
      }
      this.spinGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), merMat));
    }

    // OPAQUE Antarctica focused at bottom of the transparent glass globe!
    this.spinGroup.add(buildAntarcticaSphericalMesh(EARTH_R));

    // Solid Equator + Dotted Tropics + Dashed Polar Circles!
    this.spinGroup.add(createLatCircle(0, EARTH_R + 0.018, 0xfbbf24, false, 0.98)); // SOLID Equator
    this.spinGroup.add(createLatCircle(23.44, EARTH_R + 0.018, 0xfb923c, true, 0.9)); // DOTTED Tropic of Cancer
    this.spinGroup.add(createLatCircle(-23.44, EARTH_R + 0.018, 0xfb923c, true, 0.9)); // DOTTED Tropic of Capricorn
    this.spinGroup.add(createLatCircle(66.56, EARTH_R + 0.018, 0x38bdf8, true, 0.65)); // Arctic Circle
    this.spinGroup.add(createLatCircle(-66.56, EARTH_R + 0.02, 0x7dd3fc, true, 0.92)); // Antarctic Circle

    // Well-spaced ring anchor pins for crisp screen-projected speed callouts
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

    // === MODE 2: Sun Falling Through Spacetime Vortex Chase ===
    const vortex = buildSpacetimeVortexGroup();
    this.vortexGroup = vortex.group;
    this.vortexEarth = vortex.earthOrb;
    this.vortexTrail = vortex.earthTrail;
    this.vortexGroup.visible = false;
    this.scene.add(this.vortexGroup);

    window.addEventListener('resize', this.handleResize);
    this.lastTs = performance.now();
    this.tick();
  }

  public applyConfig(next: GlassGlobeConfig): void {
    const modeChanged = next.mode !== this.lastMode;
    this.config = { ...next };
    this.lastDay = next.dayOfYear;
    this.lastHour = next.utcHour;
    if (modeChanged) {
      this.lastMode = next.mode;
      if (next.mode === 'vortex') {
        _camGoal.set(9.5, 4.4, 9.2);
        _tgtGoal.set(0, 0, -4.5);
      } else {
        _camGoal.set(1.6, -2.1, 8.6);
        _tgtGoal.set(0, -0.35, 0);
      }
      this.camera.position.copy(_camGoal);
      this.controls.target.copy(_tgtGoal);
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
    this.simTime += dt;

    if (this.config.isPlaying) {
      this.lastHour = (this.lastHour + dt * 1.8 * this.config.speedScale) % 24;
      if (now - this.lastEmitTs > 140) {
        this.lastEmitTs = now;
        this.onClockAdvance(this.lastDay, this.lastHour);
      }
    }

    const isVortex = this.config.mode === 'vortex';
    this.globeRoot.visible = !isVortex;
    this.vortexGroup.visible = isVortex;
    this.constellationsGroup.visible = this.config.showConstellations;
    this.speedLabelsGroup.visible = this.config.showSpeedLabels;
    this.sunRaysGroup.visible = this.config.showSunRays;

    if (!isVortex) {
      const orb = computeOrbitalState(this.lastDay, this.lastHour, this.config.axialTiltDeg);
      const tiltRad = this.config.axialTiltDeg * DEG2RAD;
      this.tiltGroup.rotation.order = 'ZYX';
      this.tiltGroup.rotation.z = tiltRad * Math.cos(orb.orbitAngleRad);
      this.tiltGroup.rotation.x = tiltRad * Math.sin(orb.orbitAngleRad);
      this.spinGroup.rotation.y = -orb.subsolarLonDeg * DEG2RAD;
    } else {
      // Animate chasing Earth spiraling around the curved spacetime funnel behind the plunging Sun!
      const u = (this.simTime * 0.22 * this.config.speedScale) % 1;
      const ang = this.simTime * 1.45 * this.config.speedScale;
      const z = -1.2 - Math.sin(u * Math.PI * 2) * 1.1;
      this.vortexEarth.position.set(Math.cos(ang) * 3.85, Math.sin(ang) * 3.85, z);
      this.vortexEarth.rotation.y = this.simTime * 2.2;
      this.vortexTrail.rotation.z = ang;
    }

    this.controls.update();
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
      // Prevent vertical overlap between neighboring projected speed cards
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
    window.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
