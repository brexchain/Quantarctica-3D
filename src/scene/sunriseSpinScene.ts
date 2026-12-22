import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MOON_ORBIT_INCLINATION_DEG, computeOrbitalState } from '../data/astronomy';
import {
  computeDeclinationDeg,
  computeEquationOfTimeMin,
  computeSeasonalComparison,
  computeWanderingPlanets,
} from '../data/sunriseMath';
import {
  createCoronaGlowTexture,
  createEarthTextures,
  createMoonTexture,
  createSunTexture,
} from './earthTextures';
import type { SunriseSpinCameraPreset, SunriseSpinConfig } from '../types';

const DEG2RAD = Math.PI / 180;
const EARTH_R = 2.0;

interface RayPulse {
  mesh: THREE.Mesh;
  baseY: number;
  baseZ: number;
  phase: number;
}

interface PlanetNode {
  id: string;
  group: THREE.Group;
}

export interface SunriseLiveTelemetry {
  isDaylight: boolean;
  sunElevDeg: number;
  localSolarHour: number;
  subsolarLatDeg: number;
  subsolarLonDeg: number;
  eqOfTimeMin: number;
  moonPhaseName: string;
  moonIllumPct: number;
}

const _tmpV = new THREE.Vector3();
const _obsWorld = new THREE.Vector3();
const _obsUp = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _tgtGoal = new THREE.Vector3();
const _sunDir = new THREE.Vector3(1, 0, 0);
const _radialLocal = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();

function createRing(radius: number, color: number, opacity = 0.65, y = 0): THREE.Line {
  const pts: THREE.Vector3[] = [];
  const segs = 96;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  return new THREE.Line(geo, mat);
}

function createStarfield(count = 1400): THREE.Points {
  const pos = new Float32Array(count * 3);
  let seed = 7717;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    const r = 42 + rand() * 44;
    const u = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = r * s * Math.cos(th);
    pos[i * 3 + 1] = r * u;
    pos[i * 3 + 2] = r * s * Math.sin(th);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xcbd5e1,
    size: 0.17,
    transparent: true,
    opacity: 0.62,
    sizeAttenuation: true,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

function makeTextSprite(text: string, color: string, scale = 0.28): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 34px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 4, scale, 1);
  return sprite;
}

function buildHorizonWedgeGeometry(
  riseDeg: number,
  setDeg: number,
  innerR: number,
  outerR: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const startA = riseDeg * DEG2RAD;
  const endA = setDeg * DEG2RAD;
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const a = startA + ((endA - startA) * i) / steps;
    const x = Math.sin(a) * outerR;
    const y = Math.cos(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = startA + ((endA - startA) * i) / steps;
    const x = Math.sin(a) * innerR;
    const y = Math.cos(a) * innerR;
    shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Helper to create a crisp constellation star group + connecting lines.
 */
function buildConstellation(
  stars: Array<{ pos: [number, number, number]; size?: number; color?: number }>,
  edges: Array<[number, number]>,
  lineColor: number
): THREE.Group {
  const group = new THREE.Group();
  const starGeo = new THREE.SphereGeometry(1, 10, 8);
  for (const s of stars) {
    const m = new THREE.Mesh(
      starGeo,
      new THREE.MeshBasicMaterial({ color: s.color ?? 0xf8fafc })
    );
    m.scale.setScalar(s.size ?? 0.055);
    m.position.set(s.pos[0], s.pos[1], s.pos[2]);
    group.add(m);
  }
  const lineMat = new THREE.LineBasicMaterial({ color: lineColor, transparent: true, opacity: 0.72 });
  for (const [a, b] of edges) {
    const pts = [
      new THREE.Vector3(...stars[a].pos),
      new THREE.Vector3(...stars[b].pos),
    ];
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
  }
  return group;
}

/**
 * Build the 3D solar Analemma figure-8 hovering along the noon meridian facing +X Sun.
 * Horizontal longitude offset = Equation of Time (±16 min scaled ×2.4 for visual clarity).
 */
function buildAnalemmaPoints(axialTiltDeg: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const R = EARTH_R + 0.095;
  for (let d = 1; d <= 366; d += 3) {
    const dec = computeDeclinationDeg(d, axialTiltDeg) * DEG2RAD;
    const eotMin = computeEquationOfTimeMin(d);
    // 1 min = 0.25°; visually boost ×4.5 so the figure-8 curve reads unmistakably from space!
    const lonOff = eotMin * 0.25 * 4.5 * DEG2RAD;
    pts.push(
      new THREE.Vector3(
        R * Math.cos(dec) * Math.cos(lonOff),
        R * Math.sin(dec),
        -R * Math.cos(dec) * Math.sin(lonOff)
      )
    );
  }
  return pts;
}

export class SunriseSpinController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly isSoftwareGl: boolean;

  private readonly earthTiltGroup: THREE.Group;
  private readonly earthSpinGroup: THREE.Group;
  private readonly earthMat: THREE.ShaderMaterial;
  private readonly observerFrame: THREE.Group;
  private readonly latRingGroup: THREE.Group;
  private readonly raysGroup: THREE.Group;
  private readonly rayPulses: RayPulse[] = [];
  private readonly forcesGroup: THREE.Group;
  private readonly comparisonGroup: THREE.Group;
  private readonly beamGroup: THREE.Group;
  private readonly beamMesh: THREE.Mesh;
  private readonly beamHitRing: THREE.Mesh;
  private readonly sunRayFromObs: THREE.Line;
  private readonly sunRayMat: THREE.LineBasicMaterial;
  private readonly obsMarkerMat: THREE.MeshStandardMaterial;
  private readonly gravityArrow: THREE.ArrowHelper;
  private readonly centrifugalArrow: THREE.ArrowHelper;
  private readonly summerWedgeMesh: THREE.Mesh;
  private readonly winterWedgeMesh: THREE.Mesh;
  private readonly summerRisePin: THREE.Mesh;
  private readonly summerSetPin: THREE.Mesh;
  private readonly winterRisePin: THREE.Mesh;
  private readonly winterSetPin: THREE.Mesh;
  private readonly curRisePin: THREE.Mesh;
  private readonly curSetPin: THREE.Mesh;

  // Celestial & climate layers
  private readonly moonGroup: THREE.Group;
  private readonly moonOrbitTilt: THREE.Group;
  private readonly moonMesh: THREE.Mesh;
  private readonly planetsGroup: THREE.Group;
  private readonly planetNodes: PlanetNode[] = [];
  private readonly northStarsGroup: THREE.Group;
  private readonly southStarsGroup: THREE.Group;
  private readonly hotspotGroup: THREE.Group;
  private readonly hotspotRingOuter: THREE.Mesh;
  private readonly analemmaGroup: THREE.Group;
  private readonly analemmaLine: THREE.Line;
  private readonly analemmaDot: THREE.Mesh;

  private config: SunriseSpinConfig;
  private readonly onClockAdvance: (nextDayOfYear: number, nextUtcHour: number) => void;
  private readonly onTelemetry: (tel: SunriseLiveTelemetry) => void;

  private rafId = 0;
  private disposed = false;
  private lastTs = 0;
  private simTime = 0;
  private lastTelTs = 0;
  private lastDay = 355;
  private lastHour = 12;
  private lastObsKey = '';
  private lastAnalemmaTilt = -1;
  private lastPreset: SunriseSpinCameraPreset = 'parallel-rays';
  private userDragging = false;
  private cameraLockedToPreset = true;
  private dayTex: THREE.CanvasTexture;
  private nightTex: THREE.CanvasTexture;
  private moonTex: THREE.CanvasTexture;
  private sunTex: THREE.CanvasTexture;
  private glowTex: THREE.CanvasTexture;

  constructor(
    container: HTMLElement,
    initialConfig: SunriseSpinConfig,
    callbacks: {
      onClockAdvance: (nextDayOfYear: number, nextUtcHour: number) => void;
      onTelemetry: (tel: SunriseLiveTelemetry) => void;
    }
  ) {
    this.container = container;
    this.config = { ...initialConfig };
    this.onClockAdvance = callbacks.onClockAdvance;
    this.onTelemetry = callbacks.onTelemetry;
    this.lastDay = initialConfig.dayOfYear;
    this.lastHour = initialConfig.utcHour;

    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const ren = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    this.isSoftwareGl = /swiftshader|llvmpipe|software/i.test(ren);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050912);
    this.scene.add(createStarfield(this.isSoftwareGl ? 650 : 1400));

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.08, 220);
    this.camera.position.set(1.3, 1.85, 8.2);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 24;
    this.controls.target.set(0.3, 0, 0);
    this.controls.addEventListener('start', () => {
      this.userDragging = true;
      this.cameraLockedToPreset = false;
    });
    this.controls.addEventListener('end', () => {
      this.userDragging = false;
    });

    // Subtle cool ambient + strong parallel sun from +X
    this.scene.add(new THREE.AmbientLight(0x88b4e6, 0.35));
    const sunLight = new THREE.DirectionalLight(0xfff1cc, 2.2);
    sunLight.position.set(22, 0, 0);
    this.scene.add(sunLight);

    const textures = createEarthTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.dayTex = textures.dayMap;
    this.nightTex = textures.nightMap;
    this.moonTex = createMoonTexture(this.renderer.capabilities.getMaxAnisotropy());
    this.sunTex = createSunTexture(this.renderer.capabilities.getMaxAnisotropy());
    this.glowTex = createCoronaGlowTexture();

    // Far-away Sun sphere on +X
    const farSunGroup = new THREE.Group();
    farSunGroup.position.set(12.2, 0, 0);
    farSunGroup.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(1.18, 28, 20),
        new THREE.MeshBasicMaterial({ map: this.sunTex })
      )
    );
    const corona = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    corona.scale.set(5.6, 5.6, 1);
    farSunGroup.add(corona);
    this.scene.add(farSunGroup);

    const sunBadge = makeTextSprite('SUN → (149.6M km)', '#fde68a', 0.28);
    sunBadge.position.set(6.3, 2.2, 0);
    this.scene.add(sunBadge);

    // Fixed Terminator Ring (perpendicular to incoming +X parallel sunrays)
    const terminator = createRing(EARTH_R + 0.14, 0x38bdf8, 0.5);
    terminator.rotation.z = Math.PI / 2;
    this.scene.add(terminator);

    // Parallel Golden Sunrays flowing strictly along -X
    this.raysGroup = new THREE.Group();
    const rayMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.38 });
    const pulseGeo = new THREE.ConeGeometry(0.048, 0.19, 8);
    pulseGeo.rotateZ(Math.PI / 2);
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.9 });

    const yLevels = [-1.85, -1.1, -0.35, 0.35, 1.1, 1.85];
    const zOffsets = [-0.85, 0, 0.85];
    let pIdx = 0;
    for (const ry of yLevels) {
      for (const rz of zOffsets) {
        if (Math.hypot(ry, rz) > EARTH_R + 0.18) continue;
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(6.8, ry, rz),
            new THREE.Vector3(-2.6, ry, rz),
          ]),
          rayMat
        );
        this.raysGroup.add(line);
        const pulse = new THREE.Mesh(pulseGeo, pulseMat);
        this.raysGroup.add(pulse);
        this.rayPulses.push({ mesh: pulse, baseY: ry, baseZ: rz, phase: pIdx * 0.61 });
        pIdx++;
      }
    }
    this.scene.add(this.raysGroup);

    // Observer-aligned parallel beam spotlight + surface cosine ellipse
    this.beamGroup = new THREE.Group();
    const beamGeo = new THREE.CylinderGeometry(0.22, 0.22, 5.2, 20, 1, true);
    beamGeo.rotateZ(Math.PI / 2);
    this.beamMesh = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.beamGroup.add(this.beamMesh);

    this.beamHitRing = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.28, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      })
    );
    this.beamGroup.add(this.beamHitRing);
    this.scene.add(this.beamGroup);

    // Subsolar "Sun Hotspot" right on the +X surface intercept
    this.hotspotGroup = new THREE.Group();
    const hotCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfffbeb })
    );
    this.hotspotGroup.add(hotCore);
    const hotRingInner = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.21, 32),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
    );
    hotRingInner.rotation.y = Math.PI / 2;
    this.hotspotGroup.add(hotRingInner);
    this.hotspotRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.29, 0.35, 36),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.58, side: THREE.DoubleSide })
    );
    this.hotspotRingOuter.rotation.y = Math.PI / 2;
    this.hotspotGroup.add(this.hotspotRingOuter);
    const hotLbl = makeTextSprite('SUN HOTSPOT (90°)', '#fed7aa', 0.2);
    hotLbl.position.set(0.45, 0.34, 0);
    this.hotspotGroup.add(hotLbl);
    this.hotspotGroup.position.set(EARTH_R + 0.035, 0, 0);
    this.scene.add(this.hotspotGroup);

    // 3D Solar Analemma Figure-8 hovering along the sunlit noon meridian
    this.analemmaGroup = new THREE.Group();
    this.analemmaLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92 })
    );
    this.analemmaDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.078, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f })
    );
    const analemmaLbl = makeTextSprite('ANALEMMA', '#fde047', 0.19);
    analemmaLbl.position.set(EARTH_R + 0.22, 1.05, 0);
    this.analemmaGroup.add(this.analemmaLine, this.analemmaDot, analemmaLbl);
    this.scene.add(this.analemmaGroup);

    // Tilted Earth frame + daily spin group
    this.earthTiltGroup = new THREE.Group();
    this.scene.add(this.earthTiltGroup);

    const axisRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, EARTH_R * 3.15, 10),
      new THREE.MeshBasicMaterial({ color: 0xf472b6 })
    );
    this.earthTiltGroup.add(axisRod);
    const northCap = makeTextSprite('N', '#f9a8d4', 0.22);
    northCap.position.set(0, EARTH_R * 1.66, 0);
    const southCap = makeTextSprite('S', '#7dd3fc', 0.22);
    southCap.position.set(0, -EARTH_R * 1.66, 0);
    this.earthTiltGroup.add(northCap, southCap);

    // Polaris & Northern Constellations (Big Dipper + Cassiopeia) anchored along tilted North axis!
    this.northStarsGroup = new THREE.Group();
    const northAxisDash = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, EARTH_R + 0.2, 0),
        new THREE.Vector3(0, 4.65, 0),
      ]),
      new THREE.LineDashedMaterial({ color: 0xf9a8d4, dashSize: 0.14, gapSize: 0.1, transparent: true, opacity: 0.68 })
    );
    northAxisDash.computeLineDistances();
    this.northStarsGroup.add(northAxisDash);

    const polaris = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff8dc })
    );
    polaris.position.set(0, 4.65, 0);
    this.northStarsGroup.add(polaris);
    const polarisGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xe0f2fe,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    polarisGlow.position.set(0, 4.65, 0);
    polarisGlow.scale.set(0.95, 0.95, 1);
    this.northStarsGroup.add(polarisGlow);
    const polarisLbl = makeTextSprite('POLARIS ★ (North Star)', '#fef08a', 0.24);
    polarisLbl.position.set(0, 5.05, 0);
    this.northStarsGroup.add(polarisLbl);

    // Big Dipper (Ursa Major) with pointer stars pointing straight at Polaris
    const bigDipper = buildConstellation(
      [
        { pos: [-1.75, 3.8, 0.65], size: 0.055 }, // Alkaid
        { pos: [-1.42, 3.92, 0.45], size: 0.058 }, // Mizar
        { pos: [-1.1, 4.02, 0.35], size: 0.052 }, // Alioth
        { pos: [-0.82, 4.06, 0.12], size: 0.048 }, // Megrez
        { pos: [-0.72, 3.92, -0.22], size: 0.054 }, // Phecda
        { pos: [-0.36, 4.05, -0.26], size: 0.058, color: 0xfef08a }, // Merak (pointer)
        { pos: [-0.28, 4.25, 0.08], size: 0.064, color: 0xfef08a }, // Dubhe (pointer)
      ],
      [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
      0x7dd3fc
    );
    this.northStarsGroup.add(bigDipper);
    const dipperLbl = makeTextSprite('Big Dipper', '#7dd3fc', 0.17);
    dipperLbl.position.set(-1.3, 4.35, 0.4);
    this.northStarsGroup.add(dipperLbl);

    // Cassiopeia (W shape opposite Polaris)
    const cass = buildConstellation(
      [
        { pos: [0.85, 4.18, -0.4], size: 0.052 },
        { pos: [1.08, 3.96, -0.18], size: 0.055 },
        { pos: [1.34, 4.16, 0.02], size: 0.056 },
        { pos: [1.58, 3.94, 0.25], size: 0.052 },
        { pos: [1.82, 4.14, 0.42], size: 0.048 },
      ],
      [[0, 1], [1, 2], [2, 3], [3, 4]],
      0xc4b5fd
    );
    this.northStarsGroup.add(cass);
    const cassLbl = makeTextSprite('Cassiopeia', '#c4b5fd', 0.17);
    cassLbl.position.set(1.38, 4.46, 0.1);
    this.northStarsGroup.add(cassLbl);
    this.earthTiltGroup.add(this.northStarsGroup);

    // South Stars (Sigma Octantis + Southern Cross Crux + Alpha/Beta Centauri Pointers)
    this.southStarsGroup = new THREE.Group();
    const southAxisDash = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -EARTH_R - 0.2, 0),
        new THREE.Vector3(0, -4.55, 0),
      ]),
      new THREE.LineDashedMaterial({ color: 0x38bdf8, dashSize: 0.14, gapSize: 0.1, transparent: true, opacity: 0.68 })
    );
    southAxisDash.computeLineDistances();
    this.southStarsGroup.add(southAxisDash);

    const sigmaOct = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd })
    );
    sigmaOct.position.set(0, -4.55, 0);
    this.southStarsGroup.add(sigmaOct);
    const scpLbl = makeTextSprite('σ Octantis (S. Pole)', '#7dd3fc', 0.21);
    scpLbl.position.set(0, -4.92, 0);
    this.southStarsGroup.add(scpLbl);

    const crux = buildConstellation(
      [
        { pos: [-0.72, -3.95, 0.2], size: 0.072, color: 0xfff8dc }, // Acrux
        { pos: [-1.05, -3.72, -0.15], size: 0.066, color: 0xfef08a }, // Gacrux
        { pos: [-0.62, -3.72, -0.2], size: 0.058, color: 0xbae6fd }, // Mimosa
        { pos: [-1.14, -3.92, 0.26], size: 0.05, color: 0xe2e8f0 }, // Imai
        { pos: [-1.62, -3.98, 0.45], size: 0.062, color: 0xfde68a }, // Beta Cen
        { pos: [-1.92, -4.15, 0.62], size: 0.078, color: 0xfbbf24 }, // Alpha Cen
      ],
      [[0, 1], [2, 3], [4, 5]],
      0x38bdf8
    );
    this.southStarsGroup.add(crux);
    const cruxLbl = makeTextSprite('Southern Cross (Crux)', '#bae6fd', 0.2);
    cruxLbl.position.set(-1.1, -3.45, 0.05);
    this.southStarsGroup.add(cruxLbl);
    const ptrLbl = makeTextSprite('α/β Centauri', '#fde68a', 0.16);
    ptrLbl.position.set(-1.82, -4.45, 0.55);
    this.southStarsGroup.add(ptrLbl);
    this.earthTiltGroup.add(this.southStarsGroup);

    this.earthSpinGroup = new THREE.Group();
    this.earthTiltGroup.add(this.earthSpinGroup);

    // Custom Earth Day/Night + Seasonal Ice, Snow & Temperature Overlay Shader
    this.earthMat = new THREE.ShaderMaterial({
      uniforms: {
        uDayMap: { value: this.dayTex },
        uNightMap: { value: this.nightTex },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uClimateMix: { value: 0.0 },
        uDeclinationRad: { value: -23.44 * DEG2RAD },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying float vLatRad;
        void main() {
          vUv = uv;
          vLatRad = asin(clamp(normalize(position).y, -1.0, 1.0));
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDayMap;
        uniform sampler2D uNightMap;
        uniform vec3 uSunDir;
        uniform float uClimateMix;
        uniform float uDeclinationRad;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying float vLatRad;
        void main() {
          vec3 n = normalize(vWorldNormal);
          float ndl = dot(n, normalize(uSunDir));
          float dayFactor = smoothstep(-0.14, 0.22, ndl);
          vec3 dayCol = texture2D(uDayMap, vUv).rgb * (0.35 + 0.92 * max(0.0, ndl));
          vec3 nightCol = texture2D(uNightMap, vUv).rgb * 1.35 + vec3(0.018, 0.032, 0.068);

          // Seasonal Ice/Snow & Temperature Heatmap driven by subsolar latitude!
          if (uClimateMix > 0.01) {
            float thermalLat = vLatRad - uDeclinationRad * 0.95;
            float warmth = clamp(cos(thermalLat * 1.15), 0.0, 1.0);
            vec3 cold = vec3(0.14, 0.34, 0.85);
            vec3 mild = vec3(0.18, 0.72, 0.56);
            vec3 hot = vec3(0.98, 0.42, 0.14);
            vec3 heatCol = warmth < 0.5 ? mix(cold, mild, warmth * 2.0) : mix(mild, hot, (warmth - 0.5) * 2.0);

            // Advancing winter snowline / Antarctic sea-ice skirt!
            float winterNorth = smoothstep(0.62 - uDeclinationRad * 0.65, 1.15, vLatRad);
            float winterSouth = smoothstep(0.64 + uDeclinationRad * 0.65, 1.12, -vLatRad);
            float snowIce = max(winterNorth, winterSouth);
            vec3 climateCol = mix(heatCol, vec3(0.88, 0.95, 1.0), snowIce * 0.86);
            dayCol = mix(dayCol, climateCol * (0.45 + 0.75 * max(0.0, ndl)), uClimateMix * 0.72);
            nightCol = mix(nightCol, climateCol * 0.22, uClimateMix * 0.45);
          }

          vec3 col = mix(nightCol, dayCol, dayFactor);
          float twilight = exp(-pow(ndl / 0.11, 2.0));
          col += vec3(0.55, 0.22, 0.06) * twilight * 0.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.earthSpinGroup.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 64, 48), this.earthMat));

    // Atmospheric Fresnel glow shell
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R * 1.032, 48, 36),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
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
            float rim = pow(clamp(0.72 - dot(vNormal, vView), 0.0, 1.0), 3.2);
            gl_FragColor = vec4(0.32, 0.68, 1.0, rim * 0.6);
          }
        `,
      })
    );
    this.earthSpinGroup.add(atmo);

    // Latitude guide rings (Equator, Tropics ±23.4°, Polar Circles ±66.6°)
    this.earthSpinGroup.add(createRing(EARTH_R + 0.015, 0x94a3b8, 0.48, 0));
    for (const lat of [23.44, -23.44]) {
      this.earthSpinGroup.add(
        createRing(Math.cos(lat * DEG2RAD) * (EARTH_R + 0.014), 0xfbbf24, 0.35, Math.sin(lat * DEG2RAD) * (EARTH_R + 0.014))
      );
    }
    for (const lat of [66.56, -66.56]) {
      this.earthSpinGroup.add(
        createRing(Math.cos(lat * DEG2RAD) * (EARTH_R + 0.014), 0x38bdf8, 0.48, Math.sin(lat * DEG2RAD) * (EARTH_R + 0.014))
      );
    }

    this.latRingGroup = new THREE.Group();
    this.earthSpinGroup.add(this.latRingGroup);

    // Observer tangent horizon frame
    this.observerFrame = new THREE.Group();
    this.earthSpinGroup.add(this.observerFrame);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 48),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    disc.rotation.x = -Math.PI / 2;
    this.observerFrame.add(disc);
    this.observerFrame.add(createRing(0.46, 0x94a3b8, 0.85, 0.004));

    const nLbl = makeTextSprite('N', '#f87171', 0.09);
    nLbl.position.set(0, 0.05, -0.52);
    const sLbl = makeTextSprite('S', '#94a3b8', 0.085);
    sLbl.position.set(0, 0.05, 0.52);
    const eLbl = makeTextSprite('E', '#fbbf24', 0.09);
    eLbl.position.set(0.52, 0.05, 0);
    const wLbl = makeTextSprite('W', '#7dd3fc', 0.09);
    wLbl.position.set(-0.52, 0.05, 0);
    this.observerFrame.add(nLbl, sLbl, eLbl, wLbl);

    this.obsMarkerMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.16, 10), this.obsMarkerMat);
    mast.position.y = 0.08;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), this.obsMarkerMat);
    head.position.y = 0.17;
    this.observerFrame.add(mast, head);

    this.comparisonGroup = new THREE.Group();
    this.summerWedgeMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.48, side: THREE.DoubleSide })
    );
    this.summerWedgeMesh.position.y = 0.01;
    this.winterWedgeMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.52, side: THREE.DoubleSide })
    );
    this.winterWedgeMesh.position.y = 0.014;
    this.comparisonGroup.add(this.summerWedgeMesh, this.winterWedgeMesh);

    const pinGeo = new THREE.SphereGeometry(0.032, 10, 8);
    this.summerRisePin = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    this.summerSetPin = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    this.winterRisePin = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    this.winterSetPin = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: 0x0284c7 }));
    this.curRisePin = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.curSetPin = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 8), new THREE.MeshBasicMaterial({ color: 0xfda4af }));
    this.comparisonGroup.add(
      this.summerRisePin,
      this.summerSetPin,
      this.winterRisePin,
      this.winterSetPin,
      this.curRisePin,
      this.curSetPin
    );
    this.observerFrame.add(this.comparisonGroup);

    // Observer-to-Sun line
    this.sunRayMat = new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92 });
    this.sunRayFromObs = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]),
      this.sunRayMat
    );
    this.scene.add(this.sunRayFromObs);

    // Gravity vs Centrifugal Force Arrows
    this.forcesGroup = new THREE.Group();
    this.gravityArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.85, 0x38bdf8, 0.16, 0.09);
    this.centrifugalArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.65, 0xfb923c, 0.15, 0.09);
    this.forcesGroup.add(this.gravityArrow, this.centrifugalArrow);
    this.scene.add(this.forcesGroup);

    // Moon orbiting Earth on its inclined 5.14° plane with real phases lit from +X Sun!
    this.moonGroup = new THREE.Group();
    this.moonOrbitTilt = new THREE.Group();
    this.moonOrbitTilt.rotation.x = MOON_ORBIT_INCLINATION_DEG * DEG2RAD;
    this.moonOrbitTilt.add(createRing(3.55, 0x94a3b8, 0.36));
    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 24, 18),
      new THREE.MeshStandardMaterial({ map: this.moonTex, roughness: 0.92, metalness: 0.02 })
    );
    const moonLbl = makeTextSprite('MOON', '#e2e8f0', 0.19);
    moonLbl.position.set(0, 0.48, 0);
    this.moonMesh.add(moonLbl);
    this.moonOrbitTilt.add(this.moonMesh);
    this.moonGroup.add(this.moonOrbitTilt);
    this.scene.add(this.moonGroup);

    // Planets ("Wandering Stars") ring drifting along the ecliptic
    this.planetsGroup = new THREE.Group();
    this.planetsGroup.add(createRing(5.15, 0x475569, 0.22));
    this.planetsGroup.add(createRing(6.25, 0x475569, 0.18));
    this.planetsGroup.add(createRing(7.65, 0x475569, 0.16));
    const initPlanets = computeWanderingPlanets(initialConfig.dayOfYear);
    for (const p of initPlanets) {
      const pg = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(p.size, 16, 12),
        new THREE.MeshBasicMaterial({ color: p.color })
      );
      pg.add(sphere);
      if (p.id === 'saturn') {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(p.size * 1.4, p.size * 2.1, 24),
          new THREE.MeshBasicMaterial({ color: 0xe9d5ff, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
        );
        ring.rotation.x = Math.PI * 0.38;
        pg.add(ring);
      }
      const lbl = makeTextSprite(`${p.symbol} ${p.name}`, p.color, 0.18);
      lbl.position.set(0, p.size + 0.22, 0);
      pg.add(lbl);
      this.planetsGroup.add(pg);
      this.planetNodes.push({ id: p.id, group: pg });
    }
    this.scene.add(this.planetsGroup);

    this.syncObserverGeometry();
    this.syncAnalemmaGeometry();
    this.applyPresetCamera(this.config.cameraPreset, true);

    window.addEventListener('resize', this.handleResize);
    this.lastTs = performance.now();
    this.tick();
  }

  public applyConfig(next: SunriseSpinConfig): void {
    const presetChanged = next.cameraPreset !== this.lastPreset;
    const tiltChanged = Math.abs(next.axialTiltDeg - this.lastAnalemmaTilt) > 0.05;
    this.config = { ...next };
    this.lastDay = next.dayOfYear;
    this.lastHour = next.utcHour;
    this.syncObserverGeometry();
    if (tiltChanged) this.syncAnalemmaGeometry();
    if (presetChanged) {
      this.lastPreset = next.cameraPreset;
      this.cameraLockedToPreset = true;
      this.applyPresetCamera(next.cameraPreset, false);
    }
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private syncAnalemmaGeometry(): void {
    this.lastAnalemmaTilt = this.config.axialTiltDeg;
    const pts = buildAnalemmaPoints(this.config.axialTiltDeg);
    this.analemmaLine.geometry.dispose();
    this.analemmaLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  }

  private syncObserverGeometry(): void {
    const { latDeg, lonDeg, dayOfYear, axialTiltDeg } = this.config;
    const key = `${latDeg.toFixed(1)}:${lonDeg.toFixed(1)}:${Math.round(dayOfYear)}:${axialTiltDeg.toFixed(1)}`;
    if (key === this.lastObsKey) return;
    this.lastObsKey = key;

    while (this.latRingGroup.children.length > 0) {
      const ch = this.latRingGroup.children.pop()!;
      if (ch instanceof THREE.Line) {
        ch.geometry.dispose();
        (ch.material as THREE.Material).dispose();
      }
    }
    const r = Math.cos(latDeg * DEG2RAD) * (EARTH_R + 0.022);
    const y = Math.sin(latDeg * DEG2RAD) * (EARTH_R + 0.022);
    if (r > 0.04) {
      this.latRingGroup.add(createRing(r, 0xfbbf24, 0.85, y));
    }

    const latR = latDeg * DEG2RAD;
    const lonR = lonDeg * DEG2RAD;
    const up = new THREE.Vector3(
      Math.cos(latR) * Math.cos(lonR),
      Math.sin(latR),
      -Math.cos(latR) * Math.sin(lonR)
    ).normalize();
    const east = new THREE.Vector3(-Math.sin(lonR), 0, -Math.cos(lonR)).normalize();
    const south = new THREE.Vector3().crossVectors(east, up).normalize();

    this.observerFrame.position.copy(up).multiplyScalar(EARTH_R + 0.02);
    const basis = new THREE.Matrix4().makeBasis(east, up, south);
    this.observerFrame.quaternion.setFromRotationMatrix(basis);

    const cmp = computeSeasonalComparison(latDeg, dayOfYear, axialTiltDeg);
    const setPin = (mesh: THREE.Mesh, azDeg: number | null, radius: number, h: number) => {
      if (azDeg === null) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const a = azDeg * DEG2RAD;
      mesh.position.set(Math.sin(a) * radius, h, -Math.cos(a) * radius);
    };

    this.summerWedgeMesh.geometry.dispose();
    if (
      cmp.summerLocal.status === 'normal' &&
      cmp.summerLocal.sunriseAzimuthDeg !== null &&
      cmp.summerLocal.sunsetAzimuthDeg !== null
    ) {
      this.summerWedgeMesh.geometry = buildHorizonWedgeGeometry(
        cmp.summerLocal.sunriseAzimuthDeg,
        cmp.summerLocal.sunsetAzimuthDeg,
        0.16,
        0.43
      );
      this.summerWedgeMesh.visible = true;
    } else {
      this.summerWedgeMesh.geometry = new THREE.BufferGeometry();
      this.summerWedgeMesh.visible = false;
    }

    this.winterWedgeMesh.geometry.dispose();
    if (
      cmp.winterLocal.status === 'normal' &&
      cmp.winterLocal.sunriseAzimuthDeg !== null &&
      cmp.winterLocal.sunsetAzimuthDeg !== null
    ) {
      this.winterWedgeMesh.geometry = buildHorizonWedgeGeometry(
        cmp.winterLocal.sunriseAzimuthDeg,
        cmp.winterLocal.sunsetAzimuthDeg,
        0.08,
        0.34
      );
      this.winterWedgeMesh.visible = true;
    } else {
      this.winterWedgeMesh.geometry = new THREE.BufferGeometry();
      this.winterWedgeMesh.visible = false;
    }

    setPin(this.summerRisePin, cmp.summerLocal.sunriseAzimuthDeg, 0.43, 0.04);
    setPin(this.summerSetPin, cmp.summerLocal.sunsetAzimuthDeg, 0.43, 0.04);
    setPin(this.winterRisePin, cmp.winterLocal.sunriseAzimuthDeg, 0.34, 0.04);
    setPin(this.winterSetPin, cmp.winterLocal.sunsetAzimuthDeg, 0.34, 0.04);
    setPin(this.curRisePin, cmp.selected.sunriseAzimuthDeg, 0.46, 0.075);
    setPin(this.curSetPin, cmp.selected.sunsetAzimuthDeg, 0.46, 0.075);
  }

  private applyPresetCamera(preset: SunriseSpinCameraPreset, instant: boolean): void {
    if (preset === 'parallel-rays') {
      _camGoal.set(1.3, 1.85, 8.2);
      _tgtGoal.set(0.3, 0, 0);
    } else if (preset === 'spin-axis') {
      _camGoal.set(3.8, 4.1, 5.8);
      _tgtGoal.set(0, 0.1, 0);
    } else if (preset === 'side-compare') {
      _camGoal.set(0.0, 0.45, 9.6);
      _tgtGoal.set(0.4, 0, 0);
    } else if (preset === 'north-polaris') {
      _camGoal.set(0.2, 6.2, 7.6);
      _tgtGoal.set(0, 2.75, 0);
    } else if (preset === 'south-crux') {
      _camGoal.set(-0.6, -5.8, 7.8);
      _tgtGoal.set(0, -2.55, 0);
    } else if (preset === 'analemma-view') {
      _camGoal.set(5.4, 0.65, 2.65);
      _tgtGoal.set(1.35, 0, 0);
    } else {
      return;
    }
    if (instant) {
      this.camera.position.copy(_camGoal);
      this.controls.target.copy(_tgtGoal);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;
    this.simTime += dt;

    if (this.config.isPlaying) {
      if (this.config.animMode === 'year-loop') {
        this.lastDay = ((this.lastDay - 1 + dt * this.config.yearLoopDaysPerSec) % 365 + 365) % 365 + 1;
        this.lastHour = (this.lastHour + dt * this.config.spinSpeedHoursPerSec * 1.35) % 24;
      } else {
        this.lastHour = (this.lastHour + dt * this.config.spinSpeedHoursPerSec) % 24;
      }
      if (now - this.lastTelTs > 110) {
        this.onClockAdvance(this.lastDay, this.lastHour);
      }
    }

    const orb = computeOrbitalState(this.lastDay, this.lastHour, this.config.axialTiltDeg);
    const tiltRad = this.config.axialTiltDeg * DEG2RAD;
    const eqOfTimeMin = computeEquationOfTimeMin(this.lastDay);

    // Update Earth shader climate overlay & seasonal declination
    this.earthMat.uniforms.uClimateMix.value = THREE.MathUtils.damp(
      this.earthMat.uniforms.uClimateMix.value as number,
      this.config.showClimateOverlay ? 1.0 : 0.0,
      5.0,
      dt
    );
    this.earthMat.uniforms.uDeclinationRad.value = orb.declinationDeg * DEG2RAD;

    // Tilt Earth axis toward/away from parallel +X Sun
    this.earthTiltGroup.rotation.order = 'ZYX';
    this.earthTiltGroup.rotation.z = tiltRad * Math.cos(orb.orbitAngleRad);
    this.earthTiltGroup.rotation.x = tiltRad * Math.sin(orb.orbitAngleRad);
    this.earthSpinGroup.rotation.y = -orb.subsolarLonDeg * DEG2RAD;
    this.earthTiltGroup.updateMatrixWorld(true);

    // Toggle all layers
    this.raysGroup.visible = this.config.showRays;
    this.comparisonGroup.visible = this.config.showComparisonArcs;
    this.forcesGroup.visible = this.config.showForces;
    this.moonGroup.visible = this.config.showMoon;
    this.planetsGroup.visible = this.config.showPlanets;
    this.northStarsGroup.visible = this.config.showPolarisNorth;
    this.southStarsGroup.visible = this.config.showSouthStars;
    this.hotspotGroup.visible = this.config.showSunHotspot;
    this.analemmaGroup.visible = this.config.showAnalemma;

    // Pulse parallel rays
    if (this.config.showRays) {
      for (let i = 0; i < this.rayPulses.length; i++) {
        const rp = this.rayPulses[i];
        const frac = ((this.simTime * 0.42 + rp.phase) % 1 + 1) % 1;
        rp.mesh.position.set(6.8 - frac * 9.4, rp.baseY, rp.baseZ);
      }
    }

    // Pulse Sun hotspot outer ring
    if (this.config.showSunHotspot) {
      const pulse = 1 + Math.sin(this.simTime * 3.8) * 0.14;
      this.hotspotRingOuter.scale.set(pulse, pulse, 1);
    }

    // Slide live dot around the 3D figure-8 Analemma
    if (this.config.showAnalemma) {
      const R = EARTH_R + 0.095;
      const decR = orb.declinationDeg * DEG2RAD;
      const lonOff = eqOfTimeMin * 0.25 * 4.5 * DEG2RAD;
      this.analemmaDot.position.set(
        R * Math.cos(decR) * Math.cos(lonOff),
        R * Math.sin(decR),
        -R * Math.cos(decR) * Math.sin(lonOff)
      );
    }

    // Update Moon position from real lunar synodic phase (0 = New Moon toward +X Sun, PI = Full Moon toward -X)
    if (this.config.showMoon) {
      const ma = orb.moonPhaseRad;
      this.moonMesh.position.set(Math.cos(ma) * 3.55, 0, Math.sin(ma) * 3.55);
      this.moonMesh.rotation.y = -ma;
    }

    // Update Planets ("Wandering Stars") positions
    if (this.config.showPlanets) {
      const planets = computeWanderingPlanets(this.lastDay);
      for (let i = 0; i < planets.length; i++) {
        const p = planets[i];
        const node = this.planetNodes[i];
        if (!node) continue;
        node.group.position.set(
          Math.cos(p.angleRad) * p.orbitDist,
          Math.sin(p.inclinationRad) * p.orbitDist,
          Math.sin(p.angleRad) * p.orbitDist
        );
      }
    }

    // Update observer world position & Sun elevation
    this.observerFrame.getWorldPosition(_obsWorld);
    _obsUp.copy(_obsWorld).normalize();
    const sunDot = _obsUp.dot(_sunDir);
    const sunElevDeg = Math.asin(Math.max(-1, Math.min(1, sunDot))) / DEG2RAD;
    const isDaylight = sunDot > 0;

    // Observer beam spotlight
    this.beamGroup.visible = this.config.showBeamFootprint && isDaylight;
    if (this.beamGroup.visible) {
      this.beamMesh.position.set(_obsWorld.x + 2.6, _obsWorld.y, _obsWorld.z);
      this.beamHitRing.position.copy(_obsWorld).addScaledVector(_obsUp, 0.032);
      _tmpV.copy(this.beamHitRing.position).add(_obsUp);
      this.beamHitRing.lookAt(_tmpV);
      this.beamHitRing.scale.set(Math.min(3.4, 1 / Math.max(0.22, sunDot)), 1, 1);
    }

    const rPos = this.sunRayFromObs.geometry.attributes.position as THREE.BufferAttribute;
    rPos.setXYZ(0, _obsWorld.x, _obsWorld.y, _obsWorld.z);
    rPos.setXYZ(1, _obsWorld.x + 2.4, _obsWorld.y, _obsWorld.z);
    rPos.needsUpdate = true;
    this.sunRayMat.color.setHex(isDaylight ? 0xfde047 : 0x475569);
    this.sunRayMat.opacity = isDaylight ? 0.92 : 0.3;
    this.obsMarkerMat.emissive.setHex(isDaylight ? 0xf59e0b : 0x38bdf8);
    this.obsMarkerMat.color.setHex(isDaylight ? 0xfbbf24 : 0x7dd3fc);

    // Gravity vs Centrifugal arrows
    if (this.config.showForces) {
      this.gravityArrow.position.copy(_obsWorld);
      this.gravityArrow.setDirection(_tmpV.copy(_obsUp).negate());
      const localObs = this.observerFrame.position;
      _radialLocal.set(localObs.x, 0, localObs.z);
      const cosLat = Math.max(0, Math.cos(this.config.latDeg * DEG2RAD));
      if (_radialLocal.lengthSq() > 1e-4) {
        _worldQuat.copy(this.earthTiltGroup.quaternion).multiply(this.earthSpinGroup.quaternion);
        _radialLocal.normalize().applyQuaternion(_worldQuat);
        this.centrifugalArrow.visible = true;
        this.centrifugalArrow.position.copy(_obsWorld);
        this.centrifugalArrow.setDirection(_radialLocal);
        this.centrifugalArrow.setLength(0.28 + cosLat * 0.72, 0.14, 0.08);
      } else {
        this.centrifugalArrow.visible = false;
      }
    }

    // Smooth preset camera transitions
    if (!this.userDragging && this.cameraLockedToPreset) {
      if (this.config.cameraPreset === 'horizon-cam') {
        _camGoal.copy(_obsWorld).addScaledVector(_obsUp, 1.15).add(new THREE.Vector3(0.45, 0.25, 1.15));
        _tgtGoal.copy(_obsWorld);
      }
      const alpha = 1 - Math.exp(-4.8 * dt);
      this.camera.position.lerp(_camGoal, alpha);
      this.controls.target.lerp(_tgtGoal, alpha);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    if (now - this.lastTelTs > 110) {
      this.lastTelTs = now;
      const localSolarHour = (((this.lastHour + this.config.lonDeg / 15) % 24) + 24) % 24;
      this.onTelemetry({
        isDaylight,
        sunElevDeg,
        localSolarHour,
        subsolarLatDeg: orb.declinationDeg,
        subsolarLonDeg: orb.subsolarLonDeg,
        eqOfTimeMin,
        moonPhaseName: orb.moonPhaseName,
        moonIllumPct: orb.moonIlluminationPct,
      });
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.dayTex.dispose();
    this.nightTex.dispose();
    this.moonTex.dispose();
    this.sunTex.dispose();
    this.glowTex.dispose();
    this.summerWedgeMesh.geometry.dispose();
    this.winterWedgeMesh.geometry.dispose();
    this.analemmaLine.geometry.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
