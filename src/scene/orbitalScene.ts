import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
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

const EARTH_RADIUS = 1.65;
const TRUE_A = 11.2;
const TRUE_ECC = 0.01671;
const EXAG_ECC = 0.28;
const MOON_ORBIT_R = 3.25;

const _v3 = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _tgtGoal = new THREE.Vector3();
const _proj = new THREE.Vector3();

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
  private readonly controls: OrbitControls;
  private readonly isSoftwareGl: boolean;
  private readonly callbacks: OrbitalSceneCallbacks;

  private readonly sunGroup: THREE.Group;
  private readonly sunCorona: THREE.Sprite;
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

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 3.6;
    this.controls.maxDistance = 60;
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

    // Curved 3D Spacetime Gravity Well (Einstein potential funnel bent by the massive Sun!)
    this.spacetimeWellGroup = new THREE.Group();
    const wellGeo = new THREE.PlaneGeometry(42, 42, 44, 44);
    wellGeo.rotateX(-Math.PI / 2);
    const wPos = wellGeo.attributes.position as THREE.BufferAttribute;
    const wCols = new Float32Array(wPos.count * 3);
    const colA = new THREE.Color(0x0ea5e9);
    const colB = new THREE.Color(0xf59e0b);
    const tmpC = new THREE.Color();
    for (let i = 0; i < wPos.count; i++) {
      const wx = wPos.getX(i);
      const wz = wPos.getZ(i);
      const r = Math.hypot(wx, wz);
      // Gravitational potential funnel: deep curved depression right under the Sun
      const depth = -9.6 / Math.sqrt(r * r * 0.22 + 1.35);
      wPos.setY(i, depth + 0.72);
      const heat = Math.max(0, Math.min(1, Math.exp(-r * r * 0.025)));
      tmpC.copy(colA).lerp(colB, heat);
      wCols[i * 3] = tmpC.r;
      wCols[i * 3 + 1] = tmpC.g;
      wCols[i * 3 + 2] = tmpC.b;
    }
    wellGeo.setAttribute('color', new THREE.BufferAttribute(wCols, 3));
    wellGeo.computeVertexNormals();
    const wellWire = new THREE.Mesh(
      wellGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        wireframe: true,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.spacetimeWellGroup.add(wellWire);

    // Glowing gravity well contour rings descending into the solar mass funnel
    for (const r of [2.8, 5.2, 8.2, 11.2, 15.0]) {
      const depth = -9.6 / Math.sqrt(r * r * 0.22 + 1.35) + 0.73;
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 96; j++) {
        const a = (j / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, depth, Math.sin(a) * r));
      }
      this.spacetimeWellGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: r < 6 ? 0xfbbf24 : 0x38bdf8,
            transparent: true,
            opacity: r < 6 ? 0.48 : 0.24,
          })
        )
      );
    }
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

    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 48, 32),
      new THREE.MeshBasicMaterial({ map: sunTex })
    );
    this.sunGroup.add(sunCore);

    this.sunCorona = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: coronaTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.sunCorona.scale.set(9.2, 9.2, 1);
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
        new THREE.SphereGeometry(0.18, 16, 12),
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
          new THREE.Vector3(0, -EARTH_RADIUS - 0.95, 0),
          new THREE.Vector3(0, EARTH_RADIUS + 0.95, 0),
        ]),
        axisMat
      )
    );
    this.northPolePin = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.28, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    this.northPolePin.position.y = EARTH_RADIUS + 0.95;
    this.tiltGroup.add(this.northPolePin);

    this.southPolePin = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.28, 12),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    this.southPolePin.rotation.x = Math.PI;
    this.southPolePin.position.y = -EARTH_RADIUS - 0.95;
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
      new THREE.SphereGeometry(0.065, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    this.capeTownPin.add(ctDot);
    const ctPos = latLonToSphereLocal(-33.92, 18.42, EARTH_RADIUS + 0.035);
    this.capeTownPin.position.copy(ctPos);
    this.earthSpinGroup.add(this.capeTownPin);

    // Focused Antarctic station beacon pin rotating with the ball
    this.stationPin = new THREE.Group();
    const stDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    this.stationPin.add(stDot);
    const stMast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8),
      new THREE.MeshBasicMaterial({ color: 0xfed7aa })
    );
    stMast.position.y = 0.14;
    this.stationPin.add(stMast);
    this.earthSpinGroup.add(this.stationPin);

    // Incoming parallel Sun rays bundle attached to earthOrbitNode (oriented from Sun)
    this.rayBundleGroup = new THREE.Group();
    const rayMat = new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.42 });
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const offsets: Array<[number, number]> = [
      [0, 1.35],
      [0, 0.65],
      [0, 0.0],
      [0, -0.65],
      [0, -1.35],
      [0.85, 0.4],
      [-0.85, -0.4],
    ];
    for (const [oz, oy] of offsets) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-4.2, oy, oz),
        new THREE.Vector3(-2.1, oy, oz),
      ]);
      this.rayBundleGroup.add(new THREE.Line(geo, rayMat));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 8), arrowMat);
      cone.rotation.z = -Math.PI / 2;
      cone.position.set(-2.06, oy, oz);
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
    this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), this.moonMat);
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

  private computePresetGoal(preset: OrbitalCameraPreset, outCam: THREE.Vector3, outTgt: THREE.Vector3): void {
    const ep = this.earthOrbitNode.position;
    if (preset === 'overview') {
      outCam.set(8.5, 16.5, 22.8);
      outTgt.set(0, 0, 0);
    } else if (preset === 'earth-closeup') {
      outTgt.copy(ep);
      outCam.set(ep.x + 2.4, ep.y + 1.4, ep.z + 6.4);
    } else if (preset === 'south-pole') {
      outTgt.set(ep.x, ep.y - 0.55, ep.z);
      outCam.set(ep.x + 0.8, ep.y - 5.4, ep.z + 2.6);
    } else if (preset === 'north-pole') {
      outTgt.set(ep.x, ep.y + 0.55, ep.z);
      outCam.set(ep.x + 0.8, ep.y + 5.4, ep.z + 2.6);
    } else {
      // Side ecliptic view looking from +Z edge-on so 23.44° tilt vs horizontal Sun rays stands out dramatically
      outTgt.copy(ep);
      outCam.set(ep.x, ep.y + 0.3, ep.z + 8.6);
    }
  }

  private updateTransforms(): void {
    const st = computeOrbitalState(this.simDay, this.simHour, this.config.axialTiltDeg);
    const [ex, ez] = getOrbitPoint(st.orbitAngleRad, this.config.exaggerateOrbit);
    // Slightly drop Earth smoothly to hug the curved spacetime gravity well rim when visible
    const er = Math.hypot(ex, ez);
    const wellY = this.config.showSpacetimeWell
      ? -9.6 / Math.sqrt(er * er * 0.22 + 1.35) + 0.72 + 1.05
      : 0;
    this.earthOrbitNode.position.set(ex, wellY, ez);

    // Sun direction vector from Earth center
    _sunDir.set(-ex, -wellY, -ez).normalize();
    this.earthMat.uniforms.uSunDirWorld.value.copy(_sunDir);
    this.atmosphereMat.uniforms.uSunDirWorld.value.copy(_sunDir);
    this.moonMat.uniforms.uSunDirWorld.value.copy(_sunDir);
    this.earthLight.position.set(0, 0, 0);

    // Update curved galactic helical vortex trail ("chasing the Sun" at ~230 km/s through the Milky Way)
    if (this.config.showHelixMotion) {
      const segs = this.helixSunPoints.length / 3;
      const sunPosAttr = this.helixSunTrail.geometry.attributes.position as THREE.BufferAttribute;
      const earthPosAttr = this.helixEarthTrail.geometry.attributes.position as THREE.BufferAttribute;
      // Trail stretches downward/behind the Sun along a tilted galactic axis so it frames cleanly in Overview
      const driftPerRev = 5.4;
      for (let i = 0; i < segs; i++) {
        const back = i / (segs - 1); // 0 = now, 1 = ~2.6 years behind
        const distBack = back * 2.6 * driftPerRev;
        const pastAng = st.orbitAngleRad - back * 2.6 * Math.PI * 2;
        const [px, pz] = getOrbitPoint(pastAng, this.config.exaggerateOrbit);
        const dropY = -distBack;
        this.helixSunPoints[i * 3] = 0;
        this.helixSunPoints[i * 3 + 1] = dropY;
        this.helixSunPoints[i * 3 + 2] = 0;

        this.helixEarthPoints[i * 3] = px;
        this.helixEarthPoints[i * 3 + 1] = wellY + dropY;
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
    // At New Moon (phase = 0), Moon sits between Earth and Sun along _sunDir
    const moonAz = Math.atan2(_sunDir.z, _sunDir.x) + st.moonPhaseRad;
    this.moonMesh.position.set(Math.cos(moonAz) * MOON_ORBIT_R, 0, Math.sin(moonAz) * MOON_ORBIT_R);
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

    push('sun', 'SUN (147.1–152.1M km away)', _v3.set(0, 2.75, 0), 'sun');

    if (this.camera.position.distanceTo(this.earthOrbitNode.position) > 9.5) {
      for (const m of this.milestoneCache) {
        _v3.copy(m.mesh.position);
        _v3.y += 0.52;
        push(m.id, m.text, _v3, 'milestone');
      }
    }

    const ep = this.earthOrbitNode.position;
    push('earth', `Earth (${this.config.axialTiltDeg.toFixed(1)}° tilt)`, _v3.set(ep.x, ep.y + 3.0, ep.z), 'earth');

    // Poles
    this.northPolePin.getWorldPosition(_v3);
    _v3.y += 0.25;
    push('np', 'North Pole', _v3, 'pole');
    this.southPolePin.getWorldPosition(_v3);
    _v3.y -= 0.25;
    push('sp', 'South Pole (Antarctica)', _v3, 'pole');

    // Station & Cape Town markers when zoomed near Earth
    if (this.camera.position.distanceTo(ep) < 16) {
      const st = RESEARCH_STATIONS.find((s) => s.id === this.config.focusStationId);
      this.stationPin.getWorldPosition(_v3);
      push('st-pin', st ? st.shortName : 'Station', _v3, 'city');

      this.capeTownPin.getWorldPosition(_v3);
      push('ct-pin', 'Cape Town', _v3, 'city');
    }

    if (this.config.showMoonOrbit) {
      this.moonMesh.getWorldPosition(_v3);
      _v3.y += 0.65;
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
      if (this.camera.position.distanceTo(_camGoal) < 0.06) {
        this.camGoalActive = false;
      }
    } else if (this.config.cameraPreset !== 'overview' && this.config.speedMode === 'year' && this.config.isPlaying) {
      // Gently track moving Earth when orbiting year-speed in close-up preset
      this.computePresetGoal(this.config.cameraPreset, _camGoal, _tgtGoal);
      this.controls.target.lerp(_tgtGoal, 1 - Math.exp(-6.0 * dt));
    }

    this.sunCorona.material.rotation += dt * 0.04;
    if (this.config.showHelixMotion && this.config.isPlaying) {
      this.helixPhase += dt;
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
