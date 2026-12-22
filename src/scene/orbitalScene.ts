import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  MOON_ORBIT_INCLINATION_DEG,
  SEASON_MILESTONES,
  computeOrbitalState,
} from '../data/astronomy';
import { RESEARCH_STATIONS } from '../data/antarcticaData';
import type { OrbitalCameraPreset, OrbitalConfig } from '../types';
import {
  createCoronaGlowTexture,
  createEarthTextures,
  createMoonTexture,
  createSunTexture,
} from './earthTextures';

export interface OrbitalLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  visible: boolean;
  tone: 'sun' | 'milestone' | 'earth' | 'pole' | 'city';
}

export interface OrbitalSceneCallbacks {
  onTimeTick?: (dayOfYear: number, utcHour: number) => void;
  onLabelsProject?: (labels: OrbitalLabel[]) => void;
  onCameraCancelled?: () => void;
}

const SUN_RADIUS = 3.8;
const EARTH_RADIUS = 0.72;
const TRUE_A = 13.8;
const TRUE_ECC = 0.01671;
const EXAG_ECC = 0.28;
const MOON_ORBIT_R = 1.9;

const _v3 = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _tgtGoal = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _upDefault = new THREE.Vector3(0, 1, 0);

function latLonToSphereLocal(latDeg: number, lonDeg: number, radius: number): THREE.Vector3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  // Matches Three.js SphereGeometry UV layout: lon=0 => +X, lon=90E => -Z, lat=90N => +Y
  return new THREE.Vector3(
    Math.cos(lat) * Math.cos(lon) * radius,
    Math.sin(lat) * radius,
    -Math.cos(lat) * Math.sin(lon) * radius
  );
}

function getOrbitPoint(orbitAngleRad: number, exaggerate: boolean): [number, number] {
  const e = exaggerate ? EXAG_ECC : TRUE_ECC;
  const a = TRUE_A;
  const b = a * Math.sqrt(1 - e * e);
  // Perihelion occurs near Jan 3 (orbitAngle ≈ +0.226 rad) so shift ellipse focus along that axis
  const c = a * e;
  const periAng = ((3 - 355 + 365) / 365.2422) * Math.PI * 2;
  const rawX = Math.cos(orbitAngleRad) * a;
  const rawZ = -Math.sin(orbitAngleRad) * b;
  const focusX = -Math.cos(periAng) * c;
  const focusZ = Math.sin(periAng) * c;
  return [rawX + focusX, rawZ + focusZ];
}

export class OrbitalSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: TrackballControls;
  private readonly isSoftwareGl: boolean;
  private readonly callbacks: OrbitalSceneCallbacks;

  private readonly sunGroup: THREE.Group;
  private readonly sunCore: THREE.Mesh;
  private readonly sunCorona: THREE.Sprite;
  private readonly sunScrewGroup: THREE.Group;
  private readonly screwBeacons: Array<{ mesh: THREE.Mesh; phase: number; radiusScale: number }> = [];
  private readonly orbitLine: THREE.Line;
  private readonly orbitMilestonesGroup: THREE.Group;
  private readonly milestoneCache: Array<{ id: string; text: string; day: number; mesh: THREE.Mesh }> = [];
  private readonly distanceGuideLine: THREE.Line;

  private readonly earthOrbitNode: THREE.Group;
  private readonly tiltGroup: THREE.Group;
  private readonly earthSpinGroup: THREE.Group;
  private readonly earthMat: THREE.ShaderMaterial;
  private readonly atmosphereMat: THREE.ShaderMaterial;
  private readonly polarCircleN: THREE.Line;
  private readonly polarCircleS: THREE.Line;
  private readonly moonOrbitTiltGroup: THREE.Group;
  private readonly moonMesh: THREE.Mesh;
  private readonly moonMat: THREE.ShaderMaterial;
  private readonly rayBundleGroup: THREE.Group;
  private readonly stationPin: THREE.Group;
  private readonly capeTownPin: THREE.Group;
  private readonly southPolePin: THREE.Mesh;
  private readonly northPolePin: THREE.Mesh;
  private readonly earthLight: THREE.DirectionalLight;
  private readonly spacetimeWellGroup: THREE.Group;
  private readonly wellGridGeo: THREE.BufferGeometry;
  private readonly upperWellGridGeo: THREE.BufferGeometry;
  private readonly wellGridBaseX: Float32Array;
  private readonly wellGridBaseZ: Float32Array;
  private readonly lattice3dGeo: THREE.BufferGeometry;
  private readonly lattice3dNodes: Float32Array;
  private readonly lattice3dSegments: Array<[number, number]>;
  private readonly earthWellGroup: THREE.Group;
  private readonly moonWellGroup: THREE.Group;
  private readonly lensingPhotons: Array<{
    mesh: THREE.Mesh;
    curve: THREE.CatmullRomCurve3;
    phase: number;
    speed: number;
  }> = [];
  private readonly helixGroup: THREE.Group;
  private readonly helixSunTrail: THREE.Line;
  private readonly helixEarthTrail: THREE.Line;
  private readonly helixSunPoints: Float32Array;
  private readonly helixEarthPoints: Float32Array;
  private helixPhase = 0;

  private readonly texDisposables: THREE.Texture[] = [];

  private config: OrbitalConfig;
  private simDay: number;
  private simHour: number;
  private lastExagg: boolean;
  private lastTiltDeg: number;
  private lastFocusStationId: string;
  private lastTickEmit = 0;
  private lastTs = 0;
  private frameId = 0;
  private disposed = false;
  private camGoalActive = false;

  constructor(container: HTMLElement, initialConfig: OrbitalConfig, callbacks: OrbitalSceneCallbacks) {
    this.container = container;
    this.config = { ...initialConfig };
    this.simDay = initialConfig.dayOfYear;
    this.simHour = initialConfig.utcHour;
    this.lastExagg = initialConfig.exaggerateOrbit;
    this.lastTiltDeg = initialConfig.axialTiltDeg;
    this.lastFocusStationId = initialConfig.focusStationId;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const p = document.createElement('canvas');
        const gl = p.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04070e);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect =
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 220);
    this.camera.position.set(16.5, 11.2, 20.5);

    this.controls = new TrackballControls(this.camera, this.renderer.domElement);
    this.controls.rotateSpeed = 2.6;
    this.controls.zoomSpeed = 1.25;
    this.controls.panSpeed = 0.85;
    this.controls.dynamicDampingFactor = this.isSoftwareGl ? 0.35 : 0.12;
    this.controls.minDistance = 3.6;
    this.controls.maxDistance = 64;
    this.controls.addEventListener('start', () => {
      this.camGoalActive = false;
      this.callbacks.onCameraCancelled?.();
    });

    // Subtle deep-space starfield
    const starCount = 720;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 72 + Math.random() * 48;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0xcbe2ff, size: 0.22, transparent: true, opacity: 0.65, depthWrite: false })
      )
    );

    // Subtle ecliptic plane reference grid ring
    const eclipticRing = new THREE.Mesh(
      new THREE.RingGeometry(TRUE_A - 0.15, TRUE_A + 0.15, 128),
      new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
    );
    eclipticRing.rotation.x = -Math.PI / 2;
    this.scene.add(eclipticRing);

    // Dynamic 5-Layer Continuous 3D Spacetime Web + Upper/Lower Focal Nets + Gravity-Strain Ripping Colors
    this.spacetimeWellGroup = new THREE.Group();
    const wellGeo = new THREE.PlaneGeometry(54, 54, 64, 64);
    wellGeo.rotateX(-Math.PI / 2);
    const wPos = wellGeo.attributes.position as THREE.BufferAttribute;
    this.wellGridBaseX = new Float32Array(wPos.count);
    this.wellGridBaseZ = new Float32Array(wPos.count);
    for (let i = 0; i < wPos.count; i++) {
      this.wellGridBaseX[i] = wPos.getX(i);
      this.wellGridBaseZ[i] = wPos.getZ(i);
    }
    wellGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(wPos.count * 3), 3));
    this.wellGridGeo = wellGeo;
    const wellWire = new THREE.Mesh(
      wellGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        wireframe: true,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    this.spacetimeWellGroup.add(wellWire);

    // Upper Spacetime Fabric Net curving downward over the giant Sun & Earth
    const upperWellGeo = new THREE.PlaneGeometry(54, 54, 52, 52);
    upperWellGeo.rotateX(-Math.PI / 2);
    const uwPos = upperWellGeo.attributes.position as THREE.BufferAttribute;
    upperWellGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uwPos.count * 3), 3));
    this.upperWellGridGeo = upperWellGeo;
    const upperWellWire = new THREE.Mesh(
      upperWellGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        wireframe: true,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.spacetimeWellGroup.add(upperWellWire);

    // Continuous 5-Layer 3D Volumetric Spacetime Web (15×15×5 = 1,125 nodes linked seamlessly in X, Y, Z)
    const latVals = [-26, -22, -18, -14, -10.5, -7, -3.5, 0, 3.5, 7, 10.5, 14, 18, 22, 26];
    const latYVals = [-7.6, -3.8, 0.0, 3.8, 7.6];
    const nPerRow = latVals.length;
    const nodes: number[] = [];
    const nodeIdx = (yi: number, zi: number, xi: number) =>
      yi * nPerRow * nPerRow + zi * nPerRow + xi;
    for (const ly of latYVals) {
      for (const lz of latVals) {
        for (const lx of latVals) {
          nodes.push(lx, ly, lz);
        }
      }
    }
    this.lattice3dNodes = new Float32Array(nodes);
    this.lattice3dSegments = [];
    for (let yi = 0; yi < latYVals.length; yi++) {
      for (let zi = 0; zi < nPerRow; zi++) {
        for (let xi = 0; xi < nPerRow; xi++) {
          const cur = nodeIdx(yi, zi, xi);
          if (xi + 1 < nPerRow) this.lattice3dSegments.push([cur, nodeIdx(yi, zi, xi + 1)]);
          if (zi + 1 < nPerRow) this.lattice3dSegments.push([cur, nodeIdx(yi, zi + 1, xi)]);
          if (yi + 1 < latYVals.length) this.lattice3dSegments.push([cur, nodeIdx(yi + 1, zi, xi)]);
        }
      }
    }
    this.lattice3dGeo = new THREE.BufferGeometry();
    this.lattice3dGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(this.lattice3dSegments.length * 6), 3)
    );
    this.lattice3dGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(this.lattice3dSegments.length * 6), 3)
    );
    this.spacetimeWellGroup.add(
      new THREE.LineSegments(
        this.lattice3dGeo,
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false })
      )
    );

    // Massive Solar Funnel Contours descending wide & deep below the giant Sun
    for (const r of [4.4, 7.0, 10.2, 13.8, 18.0]) {
      const depth = 1.65 - 14.8 / Math.sqrt(r * r * 0.085 + 0.95);
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 96; j++) {
        const a = (j / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, depth, Math.sin(a) * r));
      }
      this.spacetimeWellGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: r < 8 ? 0xf59e0b : 0x38bdf8,
            transparent: true,
            opacity: r < 8 ? 0.52 : 0.2,
          })
        )
      );
    }

    // Giant Sun's Spinning Downward Corkscrew Vortex ("ripping/screwdriving downward through spacetime")
    this.sunScrewGroup = new THREE.Group();
    const helixArmCount = 6;
    for (let arm = 0; arm < helixArmCount; arm++) {
      const baseAngle = (arm / helixArmCount) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 80; s++) {
        const frac = s / 80; // 0 = top crown (+4.8) -> 1 = deep vortex tail (-15.5)
        const y = 4.8 - frac * 20.3;
        const rad = 4.35 * Math.pow(1 - frac * 0.72, 0.88);
        const a = baseAngle + frac * Math.PI * 5.8;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad));
      }
      this.sunScrewGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: arm % 2 === 0 ? 0xfbbf24 : 0xf97316,
            transparent: true,
            opacity: 0.68,
          })
        )
      );
    }
    // Downward motion arrow/chevron beacons sliding down the Sun's wide screwdriving vortex
    const chevronGeo = new THREE.ConeGeometry(0.32, 0.68, 8);
    chevronGeo.rotateX(Math.PI); // Point downward (-Y)
    for (let k = 0; k < 6; k++) {
      const beacon = new THREE.Mesh(
        chevronGeo,
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 })
      );
      this.sunScrewGroup.add(beacon);
      this.screwBeacons.push({ mesh: beacon, phase: k / 6, radiusScale: 1 });
    }
    this.spacetimeWellGroup.add(this.sunScrewGroup);

    // Subtle localized Earth & Moon gravity pockets riding along the Sun's giant sloped spacetime funnel
    this.earthWellGroup = new THREE.Group();
    for (const [rad, dy, col, op] of [
      [0.95, -2.55, 0x22d3ee, 0.75],
      [1.65, -2.15, 0x0ea5e9, 0.4],
    ] as Array<[number, number, number, number]>) {
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 48; j++) {
        const a = (j / 48) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, dy, Math.sin(a) * rad));
      }
      this.earthWellGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op })
        )
      );
    }
    this.spacetimeWellGroup.add(this.earthWellGroup);

    this.moonWellGroup = new THREE.Group();
    const moonRingWellPts: THREE.Vector3[] = [];
    for (let j = 0; j <= 32; j++) {
      const a = (j / 32) * Math.PI * 2;
      moonRingWellPts.push(new THREE.Vector3(Math.cos(a) * 0.45, -1.95, Math.sin(a) * 0.45));
    }
    this.moonWellGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(moonRingWellPts),
        new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.48 })
      )
    );
    this.spacetimeWellGroup.add(this.moonWellGroup);

    // Gravitational Light-Bending / Lensing Geodesic Rays skimming around the larger Sun's gravity well
    const photonGeo = new THREE.SphereGeometry(0.13, 10, 8);
    const impactRays: Array<{ b: number; yOff: number; rotY: number; color: number; speed: number }> = [
      { b: 5.35, yOff: 0.4, rotY: 0.0, color: 0x67e8f9, speed: 0.32 },
      { b: -5.35, yOff: 0.4, rotY: 0.0, color: 0x67e8f9, speed: 0.32 },
      { b: 6.45, yOff: 1.0, rotY: 0.0, color: 0x38bdf8, speed: 0.28 },
      { b: -6.45, yOff: -0.75, rotY: 0.0, color: 0x38bdf8, speed: 0.28 },
      { b: 5.45, yOff: 3.1, rotY: 0.45, color: 0xa5f3fc, speed: 0.31 },
      { b: -5.65, yOff: 2.3, rotY: 0.45, color: 0xfde68a, speed: 0.29 },
      { b: 5.5, yOff: 0.55, rotY: Math.PI * 0.5, color: 0x7dd3fc, speed: 0.3 },
      { b: -5.5, yOff: -0.55, rotY: Math.PI * 0.5, color: 0x7dd3fc, speed: 0.3 },
      { b: 7.75, yOff: 0.25, rotY: Math.PI * 0.25, color: 0xbae6fd, speed: 0.26 },
      { b: -7.75, yOff: 0.25, rotY: Math.PI * 0.25, color: 0xbae6fd, speed: 0.26 },
    ];
    impactRays.forEach((ray, idx) => {
      const pts: THREE.Vector3[] = [];
      const bAbs = Math.abs(ray.b);
      const signB = ray.b >= 0 ? 1 : -1;
      const totalDeflect = 2.35 / Math.pow(bAbs * 0.33, 1.25);
      const cosR = Math.cos(ray.rotY);
      const sinR = Math.sin(ray.rotY);
      for (let s = 0; s <= 44; s++) {
        const u = (s / 44) * 48 - 24; // -24 .. +24 along incident path
        const bendFrac = 0.5 + 0.5 * Math.tanh(u * 0.25);
        const dip = Math.exp(-(u * u) / (bAbs * bAbs * 1.9 + 5));
        const xLocal = u;
        const zLocal = ray.b - signB * totalDeflect * bendFrac * (Math.max(0, u + 5) * 0.17) - signB * dip * 0.95;
        const yLocal = ray.yOff * (1 - 0.32 * dip) - dip * 0.65;
        pts.push(
          new THREE.Vector3(
            xLocal * cosR - zLocal * sinR,
            yLocal,
            xLocal * sinR + zLocal * cosR
          )
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(72));
      this.spacetimeWellGroup.add(
        new THREE.Line(
          tubeGeo,
          new THREE.LineBasicMaterial({ color: ray.color, transparent: true, opacity: 0.72 })
        )
      );
      const photon = new THREE.Mesh(
        photonGeo,
        new THREE.MeshBasicMaterial({ color: ray.color })
      );
      this.spacetimeWellGroup.add(photon);
      this.lensingPhotons.push({
        mesh: photon,
        curve,
        phase: (idx * 0.17) % 1,
        speed: ray.speed,
      });
    });

    // Subtle dashed undeflected line-of-sight reference vs lensed beam
    const straightRef = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-24, 0.4, 5.35),
        new THREE.Vector3(24, 0.4, 5.35),
      ]),
      new THREE.LineDashedMaterial({ color: 0xf472b6, dashSize: 0.65, gapSize: 0.45, transparent: true, opacity: 0.42 })
    );
    straightRef.computeLineDistances();
    this.spacetimeWellGroup.add(straightRef);

    this.scene.add(this.spacetimeWellGroup);

    // Galactic Helical Solar-Chase Trail (shows Sun moving ~230 km/s through the Milky Way while Earth spirals behind it)
    this.helixGroup = new THREE.Group();
    const trailSegs = 220;
    this.helixSunPoints = new Float32Array(trailSegs * 3);
    this.helixEarthPoints = new Float32Array(trailSegs * 3);
    const sunTrailGeo = new THREE.BufferGeometry();
    sunTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.helixSunPoints, 3));
    this.helixSunTrail = new THREE.Line(
      sunTrailGeo,
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
    );
    const earthTrailGeo = new THREE.BufferGeometry();
    earthTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.helixEarthPoints, 3));
    this.helixEarthTrail = new THREE.Line(
      earthTrailGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 })
    );
    this.helixGroup.add(this.helixSunTrail, this.helixEarthTrail);
    this.scene.add(this.helixGroup);

    // Sun at focus (0, 0, 0)
    this.sunGroup = new THREE.Group();
    const sunTex = createSunTexture(maxAniso);
    const coronaTex = createCoronaGlowTexture();
    this.texDisposables.push(sunTex, coronaTex);

    this.sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_RADIUS, 48, 32),
      new THREE.MeshBasicMaterial({ map: sunTex })
    );
    this.sunGroup.add(this.sunCore);

    this.sunCorona = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: coronaTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.sunCorona.scale.set(15.2, 15.2, 1);
    this.sunGroup.add(this.sunCorona);
    this.scene.add(this.sunGroup);

    // Light rig for pins/beacons
    this.scene.add(new THREE.HemisphereLight(0x88b8ff, 0x0f172a, 0.45));
    this.earthLight = new THREE.DirectionalLight(0xfff4dd, 2.2);
    this.scene.add(this.earthLight);

    // Orbit path line
    this.orbitLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.65 })
    );
    this.scene.add(this.orbitLine);

    // Season milestone pins on orbit
    this.orbitMilestonesGroup = new THREE.Group();
    for (const m of SEASON_MILESTONES) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 16, 12),
        new THREE.MeshBasicMaterial({ color: m.color })
      );
      this.orbitMilestonesGroup.add(mesh);
      this.milestoneCache.push({ id: `ms-${m.day}`, text: m.short, day: m.day, mesh });
    }
    this.scene.add(this.orbitMilestonesGroup);

    // Sun <-> Earth distance vector line
    this.distanceGuideLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineDashedMaterial({ color: 0xfbbf24, dashSize: 0.45, gapSize: 0.3, transparent: true, opacity: 0.55 })
    );
    this.scene.add(this.distanceGuideLine);

    // Earth orbital node
    this.earthOrbitNode = new THREE.Group();
    this.scene.add(this.earthOrbitNode);

    // Axial tilt frame (FIXED IN INERTIAL SPACE pointing toward Polaris!)
    this.tiltGroup = new THREE.Group();
    this.earthOrbitNode.add(this.tiltGroup);

    // Spin axis rod (South Pole -> North Pole)
    const axisMat = new THREE.LineBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.78 });
    this.tiltGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, -EARTH_RADIUS - 0.52, 0),
          new THREE.Vector3(0, EARTH_RADIUS + 0.52, 0),
        ]),
        axisMat
      )
    );
    this.northPolePin = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.16, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    this.northPolePin.position.y = EARTH_RADIUS + 0.52;
    this.tiltGroup.add(this.northPolePin);

    this.southPolePin = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    this.southPolePin.rotation.x = Math.PI;
    this.southPolePin.position.y = -EARTH_RADIUS - 0.52;
    this.tiltGroup.add(this.southPolePin);

    // Spinning Earth sphere with custom day/night terminator GLSL shader
    this.earthSpinGroup = new THREE.Group();
    this.tiltGroup.add(this.earthSpinGroup);

    const { dayMap, nightMap } = createEarthTextures(maxAniso);
    this.texDisposables.push(dayMap, nightMap);

    this.earthMat = new THREE.ShaderMaterial({
      uniforms: {
        uDayMap: { value: dayMap },
        uNightMap: { value: nightMap },
        uSunDirWorld: { value: new THREE.Vector3(-1, 0, 0) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDayMap;
        uniform sampler2D uNightMap;
        uniform vec3 uSunDirWorld;
        varying vec2 vUv;
        varying vec3 vWorldNormal;

        void main() {
          vec3 N = normalize(vWorldNormal);
          float ndl = dot(N, normalize(uSunDirWorld));
          // Soft civil twilight terminator
          float dayFactor = smoothstep(-0.14, 0.14, ndl);
          vec3 dayCol = texture2D(uDayMap, vUv).rgb;
          vec3 nightCol = texture2D(uNightMap, vUv).rgb;

          // Subtle diffuse illumination so curved hemisphere reads unmistakably as a 3D ball
          float lit = 0.22 + 0.95 * max(0.0, ndl);
          vec3 litDay = dayCol * lit;
          vec3 darkNight = dayCol * 0.08 + nightCol * 1.45;

          // Golden sunrise/sunset rim right on the terminator
          float sunset = exp(-pow(ndl / 0.10, 2.0));
          vec3 col = mix(darkNight, litDay, dayFactor) + vec3(0.95, 0.48, 0.18) * sunset * 0.28;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 64, 48), this.earthMat);
    this.earthSpinGroup.add(earthMesh);

    // Blue Fresnel atmospheric limb shell
    this.atmosphereMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uSunDirWorld: { value: new THREE.Vector3(-1, 0, 0) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDirW = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDirWorld;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        void main() {
          float rim = pow(1.0 - max(dot(vNormalW, vViewDirW), 0.0), 3.0);
          float sunSide = smoothstep(-0.35, 0.55, dot(vNormalW, normalize(uSunDirWorld)));
          vec3 col = mix(vec3(0.18, 0.35, 0.72), vec3(0.45, 0.78, 1.0), sunSide);
          gl_FragColor = vec4(col, rim * (0.28 + 0.5 * sunSide));
        }
      `,
    });
    this.earthSpinGroup.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS * 1.045, 48, 32), this.atmosphereMat));

    // Equator ring (gold)
    const eqPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      eqPts.push(new THREE.Vector3(Math.cos(a) * (EARTH_RADIUS + 0.025), 0, Math.sin(a) * (EARTH_RADIUS + 0.025)));
    }
    this.earthSpinGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(eqPts),
        new THREE.LineBasicMaterial({ color: 0xe6c894, transparent: true, opacity: 0.65 })
      )
    );

    // Arctic & Antarctic Circle rings (dynamically resize with axialTiltDeg!)
    this.polarCircleN = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
    );
    this.polarCircleS = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.92 })
    );
    this.earthSpinGroup.add(this.polarCircleN, this.polarCircleS);

    // Highlighted Cape Town pin on Earth sphere
    this.capeTownPin = new THREE.Group();
    const ctDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    this.capeTownPin.add(ctDot);
    const ctPos = latLonToSphereLocal(-33.92, 18.42, EARTH_RADIUS + 0.02);
    this.capeTownPin.position.copy(ctPos);
    this.earthSpinGroup.add(this.capeTownPin);

    // Focused Antarctic station beacon pin rotating with the ball
    this.stationPin = new THREE.Group();
    const stDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    this.stationPin.add(stDot);
    const stMast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8),
      new THREE.MeshBasicMaterial({ color: 0xfed7aa })
    );
    stMast.position.y = 0.08;
    this.stationPin.add(stMast);
    this.earthSpinGroup.add(this.stationPin);

    // Incoming parallel Sun rays bundle attached to earthOrbitNode (oriented from Sun)
    this.rayBundleGroup = new THREE.Group();
    const rayMat = new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.45 });
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const offsets: Array<[number, number]> = [
      [0, 0.62],
      [0, 0.3],
      [0, 0.0],
      [0, -0.3],
      [0, -0.62],
      [0.42, 0.2],
      [-0.42, -0.2],
    ];
    for (const [oz, oy] of offsets) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-2.3, oy, oz),
        new THREE.Vector3(-0.98, oy, oz),
      ]);
      this.rayBundleGroup.add(new THREE.Line(geo, rayMat));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.1, 8), arrowMat);
      cone.rotation.z = -Math.PI / 2;
      cone.position.set(-0.95, oy, oz);
      this.rayBundleGroup.add(cone);
    }
    this.earthOrbitNode.add(this.rayBundleGroup);

    // Moon on 5.14° inclined orbit around Earth
    this.moonOrbitTiltGroup = new THREE.Group();
    this.moonOrbitTiltGroup.rotation.x = (MOON_ORBIT_INCLINATION_DEG * Math.PI) / 180;
    this.earthOrbitNode.add(this.moonOrbitTiltGroup);

    const moonRingPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      moonRingPts.push(new THREE.Vector3(Math.cos(a) * MOON_ORBIT_R, 0, Math.sin(a) * MOON_ORBIT_R));
    }
    this.moonOrbitTiltGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(moonRingPts),
        new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.42 })
      )
    );

    const moonTex = createMoonTexture(maxAniso);
    this.texDisposables.push(moonTex);
    this.moonMat = new THREE.ShaderMaterial({
      uniforms: {
        uMoonMap: { value: moonTex },
        uSunDirWorld: { value: new THREE.Vector3(-1, 0, 0) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMoonMap;
        uniform vec3 uSunDirWorld;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vec3 N = normalize(vWorldNormal);
          float ndl = dot(N, normalize(uSunDirWorld));
          vec3 albedo = texture2D(uMoonMap, vUv).rgb;
          float lit = 0.08 + 1.15 * smoothstep(-0.08, 0.25, ndl) * max(0.05, ndl);
          gl_FragColor = vec4(albedo * lit, 1.0);
        }
      `,
    });
    this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(0.21, 32, 24), this.moonMat);
    this.moonOrbitTiltGroup.add(this.moonMesh);

    this.rebuildOrbitGeometry(initialConfig.exaggerateOrbit);
    this.rebuildPolarCircles(initialConfig.axialTiltDeg);
    this.positionStationPin(initialConfig.focusStationId);
    this.updateTransforms();
    this.setCameraPreset(initialConfig.cameraPreset, true);

    window.addEventListener('resize', this.handleResize);
    this.lastTs = performance.now();
    this.tick();
  }

  private rebuildOrbitGeometry(exaggerate: boolean): void {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 144; i++) {
      const ang = (i / 144) * Math.PI * 2;
      const [x, z] = getOrbitPoint(ang, exaggerate);
      pts.push(new THREE.Vector3(x, 0, z));
    }
    this.orbitLine.geometry.dispose();
    this.orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);

    for (const m of this.milestoneCache) {
      const orbAng = (((m.day - 355) / 365.2422) * Math.PI * 2 + Math.PI * 2) % (Math.PI * 2);
      const [x, z] = getOrbitPoint(orbAng, exaggerate);
      m.mesh.position.set(x, 0, z);
    }
  }

  private rebuildPolarCircles(tiltDeg: number): void {
    const circleLat = Math.max(0.5, 90 - Math.max(0, Math.min(85, tiltDeg)));
    const makeCircle = (latDeg: number) => {
      const latR = (latDeg * Math.PI) / 180;
      const y = Math.sin(latR) * (EARTH_RADIUS + 0.028);
      const r = Math.cos(latR) * (EARTH_RADIUS + 0.028);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
      return new THREE.BufferGeometry().setFromPoints(pts);
    };
    this.polarCircleN.geometry.dispose();
    this.polarCircleN.geometry = makeCircle(circleLat);
    this.polarCircleS.geometry.dispose();
    this.polarCircleS.geometry = makeCircle(-circleLat);
  }

  private positionStationPin(stationId: string): void {
    const st =
      RESEARCH_STATIONS.find((s) => s.id === stationId) ||
      RESEARCH_STATIONS.find((s) => s.id === 'union-glacier') ||
      RESEARCH_STATIONS[0];
    const p = latLonToSphereLocal(st.lat, st.lon, EARTH_RADIUS + 0.03);
    this.stationPin.position.copy(p);
    this.stationPin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().normalize());
  }

  public applyConfig(next: OrbitalConfig): void {
    const prevPreset = this.config.cameraPreset;
    const prevPlaying = this.config.isPlaying;
    this.config = { ...next };

    if (!next.isPlaying || Math.abs(next.dayOfYear - this.simDay) > 0.7 || prevPlaying !== next.isPlaying) {
      this.simDay = next.dayOfYear;
    }
    if (!next.isPlaying || Math.abs(next.utcHour - this.simHour) > 0.6) {
      this.simHour = next.utcHour;
    }

    if (next.exaggerateOrbit !== this.lastExagg) {
      this.lastExagg = next.exaggerateOrbit;
      this.rebuildOrbitGeometry(next.exaggerateOrbit);
    }
    if (Math.abs(next.axialTiltDeg - this.lastTiltDeg) > 0.01) {
      this.lastTiltDeg = next.axialTiltDeg;
      this.rebuildPolarCircles(next.axialTiltDeg);
    }
    if (next.focusStationId !== this.lastFocusStationId) {
      this.lastFocusStationId = next.focusStationId;
      this.positionStationPin(next.focusStationId);
    }

    this.rayBundleGroup.visible = next.showRays;
    this.moonOrbitTiltGroup.visible = next.showMoonOrbit;
    this.polarCircleN.visible = next.showTerminatorGuides;
    this.polarCircleS.visible = next.showTerminatorGuides;
    this.spacetimeWellGroup.visible = next.showSpacetimeWell;
    this.helixGroup.visible = next.showHelixMotion;

    if (next.cameraPreset !== prevPreset) {
      this.setCameraPreset(next.cameraPreset, false);
    }
  }

  public setCameraPreset(preset: OrbitalCameraPreset, snap = false): void {
    this.config.cameraPreset = preset;
    this.computePresetGoal(preset, _camGoal, _tgtGoal);
    if (snap) {
      this.camera.position.copy(_camGoal);
      this.controls.target.copy(_tgtGoal);
      this.camGoalActive = false;
    } else {
      this.camGoalActive = true;
    }
  }

  public flipUpsideDown(): void {
    this.camGoalActive = false;
    const offset = _v3.copy(this.camera.position).sub(this.controls.target);
    offset.y = -offset.y;
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.up.negate();
  }

  private computePresetGoal(preset: OrbitalCameraPreset, outCam: THREE.Vector3, outTgt: THREE.Vector3): void {
    const ep = this.earthOrbitNode.position;
    if (preset === 'overview') {
      outCam.set(10.5, 18.5, 28.0);
      outTgt.set(0, -1.2, 0);
    } else if (preset === 'spacetime-well') {
      outCam.set(-16.2, 9.4, 22.8);
      outTgt.set(0, -2.5, 0);
    } else if (preset === 'earth-closeup') {
      outTgt.copy(ep);
      outCam.set(ep.x + 1.35, ep.y + 0.85, ep.z + 3.6);
    } else if (preset === 'south-pole') {
      outTgt.set(ep.x, ep.y - 0.25, ep.z);
      outCam.set(ep.x + 0.45, ep.y - 3.1, ep.z + 1.45);
    } else if (preset === 'north-pole') {
      outTgt.set(ep.x, ep.y + 0.25, ep.z);
      outCam.set(ep.x + 0.45, ep.y + 3.1, ep.z + 1.45);
    } else {
      // Side ecliptic view looking from +Z edge-on so 23.44° tilt vs horizontal Sun rays stands out dramatically
      outTgt.copy(ep);
      outCam.set(ep.x, ep.y + 0.2, ep.z + 4.4);
    }
  }

  private updateTransforms(): void {
    const st = computeOrbitalState(this.simDay, this.simHour, this.config.axialTiltDeg);
    const [ex, ez] = getOrbitPoint(st.orbitAngleRad, this.config.exaggerateOrbit);
    // Keep Earth aligned cleanly on the orbital ecliptic plane (y = 0) so rays, Moon, and 3D spacetime wells stay legible
    this.earthOrbitNode.position.set(ex, 0, ez);

    // Sun direction vector from Earth center
    _sunDir.set(-ex, 0, -ez).normalize();
    this.earthMat.uniforms.uSunDirWorld.value.copy(_sunDir);
    this.atmosphereMat.uniforms.uSunDirWorld.value.copy(_sunDir);
    this.moonMat.uniforms.uSunDirWorld.value.copy(_sunDir);
    this.earthLight.position.set(0, 0, 0);

    // Update curved galactic helical vortex trail ("chasing the Sun" at ~230 km/s through the Milky Way)
    if (this.config.showHelixMotion) {
      const segs = this.helixSunPoints.length / 3;
      const sunPosAttr = this.helixSunTrail.geometry.attributes.position as THREE.BufferAttribute;
      const earthPosAttr = this.helixEarthTrail.geometry.attributes.position as THREE.BufferAttribute;
      const driftPerRev = 5.4;
      for (let i = 0; i < segs; i++) {
        const back = i / (segs - 1);
        const distBack = back * 2.6 * driftPerRev;
        const pastAng = st.orbitAngleRad - back * 2.6 * Math.PI * 2;
        const [px, pz] = getOrbitPoint(pastAng, this.config.exaggerateOrbit);
        const dropY = -distBack;
        this.helixSunPoints[i * 3] = 0;
        this.helixSunPoints[i * 3 + 1] = dropY;
        this.helixSunPoints[i * 3 + 2] = 0;

        this.helixEarthPoints[i * 3] = px;
        this.helixEarthPoints[i * 3 + 1] = dropY;
        this.helixEarthPoints[i * 3 + 2] = pz;
      }
      sunPosAttr.needsUpdate = true;
      earthPosAttr.needsUpdate = true;
    }

    // Orient incoming parallel Sun rays bundle from Sun -> Earth
    const rayYaw = Math.atan2(-_sunDir.z, _sunDir.x) - Math.PI;
    this.rayBundleGroup.rotation.y = rayYaw;

    // Distance guide line from Sun to Earth
    const posArr = this.distanceGuideLine.geometry.attributes.position as THREE.BufferAttribute;
    posArr.setXYZ(0, 0, 0, 0);
    posArr.setXYZ(1, ex, 0, ez);
    posArr.needsUpdate = true;
    this.distanceGuideLine.computeLineDistances();

    // Fixed inertial axial tilt! North Pole leans +X at Dec Solstice, toward Sun (-X => +X) at Jun Solstice
    this.tiltGroup.rotation.z = -(this.config.axialTiltDeg * Math.PI) / 180;

    // Rotate Earth on its axis so the exact subsolar longitude faces the Sun
    const sunAz = Math.atan2(-_sunDir.z, _sunDir.x);
    const subLonRad = (st.subsolarLonDeg * Math.PI) / 180;
    this.earthSpinGroup.rotation.y = sunAz - subLonRad;

    // Position Moon along its 5.14°-inclined orbit based on live lunar phase
    const moonAz = Math.atan2(_sunDir.z, _sunDir.x) + st.moonPhaseRad;
    this.moonMesh.position.set(Math.cos(moonAz) * MOON_ORBIT_R, 0, Math.sin(moonAz) * MOON_ORBIT_R);

    // Deform 5-layer continuous 3D Spacetime Web + Upper/Lower nets!
    // Unbent space stays quiet dark-slate; ONLY regions curved/ripped by Sun, Earth, & Moon ignite with stress color!
    if (this.config.showSpacetimeWell) {
      this.earthOrbitNode.updateMatrixWorld(true);
      this.moonMesh.getWorldPosition(_v3);
      const mx = _v3.x;
      const mz = _v3.z;
      const earthOrbAng = Math.atan2(-ez, ex);

      this.earthWellGroup.position.set(ex, 0, ez);
      this.moonWellGroup.position.set(mx, 0, mz);

      const computeStrainColor = (
        px: number,
        py: number,
        pz: number,
        outCol: [number, number, number]
      ) => {
        const dSun = Math.hypot(px, py * 0.68, pz);
        const dEarth = Math.hypot(px - ex, py, pz - ez);
        const dMoon = Math.hypot(px - mx, py, pz - mz);

        // Solar gravity ripping stress (wide dominant vortex + downward shaft)
        const sunPull = Math.exp(-Math.pow(dSun / 8.8, 1.55));
        const sunCore = Math.exp(-Math.pow(dSun / 4.2, 2.0));
        // Earth small moving pocket + trailing orbital wake
        const earthPull = Math.exp(-Math.pow(dEarth / 1.9, 1.8));
        const rNode = Math.hypot(px, pz);
        const rOrbit = Math.hypot(ex, ez);
        let angBehind = earthOrbAng - Math.atan2(-pz, px);
        while (angBehind < 0) angBehind += Math.PI * 2;
        while (angBehind > Math.PI * 2) angBehind -= Math.PI * 2;
        const wakeBand =
          angBehind > 0 && angBehind < 0.42
            ? Math.exp(-Math.pow((rNode - rOrbit) / 0.9, 2)) *
              Math.exp(-Math.pow(py / 1.6, 2)) *
              (1 - angBehind / 0.42) *
              0.72
            : 0;
        const moonPull = Math.exp(-Math.pow(dMoon / 0.72, 2.0));

        const eTot = Math.min(1, earthPull + wakeBand);
        // Calm deep-slate baseline for flat unbent space; blaze molten-amber/crimson at Sun, cyan at Earth!
        outCol[0] = Math.min(1, 0.06 + sunPull * 0.88 + sunCore * 0.35 + moonPull * 0.45);
        outCol[1] = Math.min(1, 0.12 + sunPull * 0.38 + sunCore * 0.45 + eTot * 0.76 + moonPull * 0.55);
        outCol[2] = Math.min(1, 0.22 - sunPull * 0.1 + eTot * 0.82 + moonPull * 0.75);
      };

      const tmpRgb: [number, number, number] = [0, 0, 0];

      // 1. Lower curved spacetime net
      const wPos = this.wellGridGeo.attributes.position as THREE.BufferAttribute;
      const wCol = this.wellGridGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < wPos.count; i++) {
        const bx = this.wellGridBaseX[i];
        const bz = this.wellGridBaseZ[i];
        const rSun = Math.hypot(bx, bz);
        const swirl = 0.65 * Math.exp(-rSun * 0.16);
        const cosSw = Math.cos(swirl);
        const sinSw = Math.sin(swirl);
        const wx = bx * cosSw - bz * sinSw;
        const wz = bx * sinSw + bz * cosSw;

        const rEarth = Math.hypot(wx - ex, wz - ez);
        const rMoon = Math.hypot(wx - mx, wz - mz);

        const dSun = -14.8 / Math.sqrt(rSun * rSun * 0.085 + 0.95);
        const dEarth = -1.15 / Math.sqrt(rEarth * rEarth * 1.9 + 0.32);
        const dMoon = -0.26 / Math.sqrt(rMoon * rMoon * 3.8 + 0.16);
        const wy = 1.65 + dSun + dEarth + dMoon;
        wPos.setXYZ(i, wx, wy, wz);

        computeStrainColor(wx, wy * 0.45, wz, tmpRgb);
        wCol.setXYZ(i, tmpRgb[0], tmpRgb[1], tmpRgb[2]);
      }
      wPos.needsUpdate = true;
      wCol.needsUpdate = true;

      // 2. Upper curved spacetime net above Sun & Earth
      const uwPos = this.upperWellGridGeo.attributes.position as THREE.BufferAttribute;
      const uwCol = this.upperWellGridGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < uwPos.count; i++) {
        const ux = uwPos.getX(i);
        const uz = uwPos.getZ(i);
        const rSun = Math.hypot(ux, uz);
        const rEarth = Math.hypot(ux - ex, uz - ez);
        const rMoon = Math.hypot(ux - mx, uz - mz);

        const dSunUp = -4.9 / Math.sqrt(rSun * rSun * 0.11 + 1.1);
        const dEarthUp = -0.38 / Math.sqrt(rEarth * rEarth * 1.7 + 0.42);
        const dMoonUp = -0.09 / Math.sqrt(rMoon * rMoon * 3.4 + 0.2);
        const uy = 6.6 + dSunUp + dEarthUp + dMoonUp;
        uwPos.setY(i, uy);

        computeStrainColor(ux, uy * 0.45, uz, tmpRgb);
        uwCol.setXYZ(i, tmpRgb[0], tmpRgb[1], tmpRgb[2]);
      }
      uwPos.needsUpdate = true;
      uwCol.needsUpdate = true;

      // 3. Continuous 5-Layer 3D Volumetric Web pinching inward toward Sun, Earth & Moon with stress colors!
      const lPos = this.lattice3dGeo.attributes.position as THREE.BufferAttribute;
      const lCol = this.lattice3dGeo.attributes.color as THREE.BufferAttribute;
      const nodeDeformed = new Float32Array(this.lattice3dNodes.length);
      const nodeColors = new Float32Array(this.lattice3dNodes.length);
      const nCount = this.lattice3dNodes.length / 3;
      for (let ni = 0; ni < nCount; ni++) {
        const bx = this.lattice3dNodes[ni * 3];
        const by = this.lattice3dNodes[ni * 3 + 1];
        const bz = this.lattice3dNodes[ni * 3 + 2];
        const dS2 = bx * bx + by * by + bz * bz + 9.5;
        const dE2 = (bx - ex) * (bx - ex) + by * by + (bz - ez) * (bz - ez) + 2.6;
        const pS = 11.2 / dS2;
        const pE = 0.62 / dE2;
        // Pull inward + drag downward down the Sun's massive vortex funnel!
        const rHoriz = Math.hypot(bx, bz);
        const funnelDrop = -5.2 / Math.sqrt(rHoriz * rHoriz * 0.1 + 1.4);
        const nx = bx - bx * pS - (bx - ex) * pE;
        const ny = by - by * pS * 0.72 - by * pE + funnelDrop * 0.45;
        const nz = bz - bz * pS - (bz - ez) * pE;
        nodeDeformed[ni * 3] = nx;
        nodeDeformed[ni * 3 + 1] = ny;
        nodeDeformed[ni * 3 + 2] = nz;

        computeStrainColor(nx, ny * 0.65, nz, tmpRgb);
        nodeColors[ni * 3] = tmpRgb[0];
        nodeColors[ni * 3 + 1] = tmpRgb[1];
        nodeColors[ni * 3 + 2] = tmpRgb[2];
      }
      for (let s = 0; s < this.lattice3dSegments.length; s++) {
        const [i0, i1] = this.lattice3dSegments[s];
        lPos.setXYZ(s * 2, nodeDeformed[i0 * 3], nodeDeformed[i0 * 3 + 1], nodeDeformed[i0 * 3 + 2]);
        lPos.setXYZ(s * 2 + 1, nodeDeformed[i1 * 3], nodeDeformed[i1 * 3 + 1], nodeDeformed[i1 * 3 + 2]);
        lCol.setXYZ(s * 2, nodeColors[i0 * 3], nodeColors[i0 * 3 + 1], nodeColors[i0 * 3 + 2]);
        lCol.setXYZ(s * 2 + 1, nodeColors[i1 * 3], nodeColors[i1 * 3 + 1], nodeColors[i1 * 3 + 2]);
      }
      lPos.needsUpdate = true;
      lCol.needsUpdate = true;
    }
  }

  private projectLabels(): void {
    if (!this.callbacks.onLabelsProject) return;
    if (!this.config.showLabels) {
      this.callbacks.onLabelsProject([]);
      return;
    }
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const out: OrbitalLabel[] = [];

    const push = (id: string, text: string, wp: THREE.Vector3, tone: OrbitalLabel['tone']) => {
      _proj.copy(wp).project(this.camera);
      const vis = _proj.z >= -1 && _proj.z <= 1 && Math.abs(_proj.x) <= 1.05 && Math.abs(_proj.y) <= 1.05;
      out.push({
        id,
        text,
        x: (_proj.x * 0.5 + 0.5) * w,
        y: (-_proj.y * 0.5 + 0.5) * h,
        visible: vis,
        tone,
      });
    };

    push('sun', 'SUN · 109× wider · 333,000× Earth mass', _v3.set(0, SUN_RADIUS + 0.9, 0), 'sun');

    if (this.camera.position.distanceTo(this.earthOrbitNode.position) > 9.5) {
      for (const m of this.milestoneCache) {
        _v3.copy(m.mesh.position);
        _v3.y += 0.45;
        push(m.id, m.text, _v3, 'milestone');
      }
    }

    const ep = this.earthOrbitNode.position;
    push('earth', `Earth (${this.config.axialTiltDeg.toFixed(1)}° tilt)`, _v3.set(ep.x, ep.y + EARTH_RADIUS + 0.85, ep.z), 'earth');

    // Poles
    this.northPolePin.getWorldPosition(_v3);
    _v3.y += 0.18;
    push('np', 'North Pole', _v3, 'pole');
    this.southPolePin.getWorldPosition(_v3);
    _v3.y -= 0.18;
    push('sp', 'South Pole (Antarctica)', _v3, 'pole');

    // Station & Cape Town markers when zoomed near Earth
    if (this.camera.position.distanceTo(ep) < 12) {
      const st = RESEARCH_STATIONS.find((s) => s.id === this.config.focusStationId);
      this.stationPin.getWorldPosition(_v3);
      push('st-pin', st ? st.shortName : 'Station', _v3, 'city');

      this.capeTownPin.getWorldPosition(_v3);
      push('ct-pin', 'Cape Town', _v3, 'city');
    }

    if (this.config.showMoonOrbit) {
      this.moonMesh.getWorldPosition(_v3);
      _v3.y += 0.36;
      push('moon', 'Moon (5.14° orbit)', _v3, 'milestone');
    }

    this.callbacks.onLabelsProject(out);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.controls.handleResize();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;

    if (this.config.isPlaying) {
      if (this.config.speedMode === 'day') {
        this.simHour = (this.simHour + dt * 3.8) % 24;
      } else {
        this.simDay = ((this.simDay - 1 + dt * 24) % 365) + 1;
        this.simHour = (this.simHour + dt * 14) % 24;
      }
      if (now - this.lastTickEmit > 110) {
        this.lastTickEmit = now;
        this.callbacks.onTimeTick?.(this.simDay, this.simHour);
      }
    }

    this.updateTransforms();

    if (this.camGoalActive) {
      this.computePresetGoal(this.config.cameraPreset, _camGoal, _tgtGoal);
      const alpha = 1 - Math.exp(-5.0 * dt);
      this.camera.position.lerp(_camGoal, alpha);
      this.controls.target.lerp(_tgtGoal, alpha);
      this.camera.up.lerp(_upDefault, alpha).normalize();
      if (this.camera.position.distanceTo(_camGoal) < 0.06) {
        this.camGoalActive = false;
      }
    } else if (this.config.cameraPreset !== 'overview' && this.config.speedMode === 'year' && this.config.isPlaying) {
      // Gently track moving Earth when orbiting year-speed in close-up preset
      this.computePresetGoal(this.config.cameraPreset, _camGoal, _tgtGoal);
      this.controls.target.lerp(_tgtGoal, 1 - Math.exp(-6.0 * dt));
    }

    // Spin the Sun continuously so active sunspots rotate + corkscrew downward through spacetime!
    const spinRate = this.config.isPlaying ? 0.55 : 0.16;
    this.sunCore.rotation.y += dt * spinRate;
    this.sunScrewGroup.rotation.y += dt * spinRate * 1.25;
    this.sunCorona.material.rotation += dt * 0.04;
    if (this.config.showHelixMotion && this.config.isPlaying) {
      this.helixPhase += dt;
    }
    if (this.config.showSpacetimeWell) {
      const tSec = now * 0.001;
      for (let i = 0; i < this.lensingPhotons.length; i++) {
        const lp = this.lensingPhotons[i];
        const u = ((tSec * lp.speed + lp.phase) % 1 + 1) % 1;
        lp.curve.getPoint(u, _v3);
        lp.mesh.position.copy(_v3);
      }
      // Slide downward corkscrew beacons down the wide solar vortex (-Y)
      for (let k = 0; k < this.screwBeacons.length; k++) {
        const sb = this.screwBeacons[k];
        const f = ((tSec * 0.34 + sb.phase) % 1 + 1) % 1;
        const y = -2.4 - f * 13.0;
        const rad = 3.5 * (1 - f * 0.7);
        const ang = f * Math.PI * 4.2;
        sb.mesh.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.projectLabels();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    for (const tex of this.texDisposables) tex.dispose();
    this.earthMat.dispose();
    this.atmosphereMat.dispose();
    this.moonMat.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    const dom = this.renderer.domElement;
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
