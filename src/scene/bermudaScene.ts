import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { isSoftwareWebGL } from '../utils/webglInfo';

export type BermudaViewMode = 'behind' | 'fpv';

export interface BermudaCallbacks {
  onContextLost?: () => void;
  onPortalEnter?: () => void;
  onWakeComplete?: () => void;
  onDistanceToPortal?: (distM: number) => void;
}

export interface BermudaInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
}

interface ExplorerAvatarParts {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
}

export class BermudaSceneController {
  private readonly container: HTMLElement;
  private readonly callbacks: BermudaCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmremTarget: THREE.WebGLRenderTarget;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly isSoftwareGl: boolean;
  private gl2: WebGL2RenderingContext | null = null;
  private pendingFence: WebGLSync | null = null;

  private oceanGeo: THREE.PlaneGeometry | null = null;
  private oceanBaseY: Float32Array | null = null;
  private buoyGroup: THREE.Group | null = null;
  private portalGroup: THREE.Group | null = null;
  private portalRing: THREE.Mesh | null = null;
  private returnPortalGroup: THREE.Group | null = null;
  private returnPortalRings: THREE.Mesh[] = [];
  private palmCrowns: THREE.Group[] = [];
  private clouds: THREE.Group[] = [];
  private avatar!: ExplorerAvatarParts;

  private readonly input: BermudaInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
  };

  private playerPos = new THREE.Vector3(0, 1.9, 15.5);
  private yaw = Math.PI; // looking out toward the shoreline Return Vortex & ocean
  private pitch = -0.18;
  private viewMode: BermudaViewMode = 'behind';
  private wakeElapsed = 0;
  private readonly wakeDuration = 1.65;
  private wakeDone = false;
  private walkPhase = 0;
  private portalDispatched = false;
  private lastPortalDistEmit = 0;

  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private rafId = 0;
  private lastTime = performance.now();
  private disposed = false;

  // Reusable scratch vectors (zero per-frame allocs)
  private readonly moveVec = new THREE.Vector3();
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly smoothedCamPos = new THREE.Vector3();
  private readonly smoothedLook = new THREE.Vector3();
  private camInitialized = false;
  private readonly returnPortalPos = new THREE.Vector3(0, 0, 2.4);

  constructor(container: HTMLElement, callbacks: BermudaCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    this.isSoftwareGl = isSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      this.gl2 = gl;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isSoftwareGl ? 1 : 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7dd3fc');
    this.scene.fog = new THREE.FogExp2('#bae6fd', 0.0046);

    this.camera = new THREE.PerspectiveCamera(64, w / h, 0.14, 650);
    this.camera.rotation.order = 'YXZ';

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.pmremTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.pmremTarget.texture;
    this.scene.environmentIntensity = 0.55;
    roomEnv.dispose();
    pmrem.dispose();

    // Warm tropical sun & cool turquoise hemisphere fill
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xfde68a, 1.08);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff7ed, 2.85);
    sun.position.set(55, 68, -42);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 220;
      const d = 60;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
    }
    this.scene.add(sun);

    this.buildSkyDome();
    this.buildBeachTerrain();
    this.buildOcean();
    this.buildPalmTrees();
    this.buildStoryProps();
    this.buildShorelineReturnVortex();
    this.buildBermudaPortalArch();
    this.buildClouds();
    this.buildExplorerAvatar();

    const startGround = Math.max(0.15, this.beachHeightAt(this.playerPos.x, this.playerPos.z));
    this.playerPos.y = startGround;
    this.avatar.root.position.copy(this.playerPos);

    this.bindEvents();
    this.updateCamera(1);
    this.loop();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.yaw -= dx * 0.0048;
    // Allow deep downward pitch in 1st-person so the player can inspect their own legs & footsteps!
    const minPitch = this.viewMode === 'fpv' ? -1.18 : -0.68;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, minPitch, 0.72);
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.forward = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.backward = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = true;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.forward = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.backward = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = false;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  public setInput<K extends keyof BermudaInputState>(key: K, val: boolean): void {
    this.input[key] = val;
  }

  public setViewMode(mode: BermudaViewMode): void {
    this.viewMode = mode;
    if (mode === 'fpv') {
      // Tilt slightly down toward legs & feet on switch so legs are immediately visible
      this.pitch = Math.min(this.pitch, -0.45);
    } else {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -0.68, 0.72);
    }
  }

  public triggerReturnPortal(): void {
    if (this.portalDispatched) return;
    this.portalDispatched = true;
    this.callbacks.onPortalEnter?.();
  }

  private beachHeightAt(x: number, z: number): number {
    // Ocean sits at z < -6; pink-gold sand beach rises gently for z > -6
    const curveZ = z + Math.sin(x * 0.045) * 4.5 + x * x * 0.004;
    if (curveZ < -8) return -1.8;
    const t = Math.max(0, (curveZ + 8) / 48);
    const dune = Math.sin(x * 0.09) * 0.55 + Math.cos(z * 0.08 + x * 0.05) * 0.35;
    return -1.4 + t * 5.8 + Math.max(0, t - 0.18) * dune;
  }

  private buildExplorerAvatar(): void {
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.92;
    root.add(bodyPivot);

    const vestMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48 }); // bright expedition orange vest
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.68 }); // rolled snow-pants / shorts
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf5c9a6, roughness: 0.6 }); // visible warm calves / forearms!
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.2 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.8 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
    this.disposables.push(vestMat, shirtMat, shortsMat, skinMat, bootMat, visorMat, helmetMat);

    // Torso
    const torso = new THREE.Group();
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.26), vestMat);
    chest.position.y = 0.32;
    chest.castShadow = !this.isSoftwareGl;
    torso.add(chest);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 10), shirtMat);
    collar.position.y = 0.63;
    torso.add(collar);
    bodyPivot.add(torso);

    // Head + helmet + cyan visor
    const head = new THREE.Group();
    head.position.set(0, 0.78, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), skinMat);
    skull.castShadow = !this.isSoftwareGl;
    head.add(skull);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.185, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      helmetMat
    );
    helmet.position.y = 0.02;
    head.add(helmet);
    const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.08), visorMat);
    goggles.position.set(0, 0.03, -0.15);
    head.add(goggles);
    bodyPivot.add(head);

    // Arms
    const armUpperGeo = new THREE.CylinderGeometry(0.065, 0.058, 0.32, 10);
    const forearmGeo = new THREE.CylinderGeometry(0.052, 0.044, 0.28, 10);
    this.disposables.push(armUpperGeo, forearmGeo);

    const makeArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.3, 0.55, 0);
      const u = new THREE.Mesh(armUpperGeo, shirtMat);
      u.position.y = -0.14;
      u.castShadow = !this.isSoftwareGl;
      arm.add(u);
      const f = new THREE.Mesh(forearmGeo, skinMat);
      f.position.y = -0.4;
      f.castShadow = !this.isSoftwareGl;
      arm.add(f);
      return arm;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    bodyPivot.add(leftArm, rightArm);

    // Articulated Legs: cargo shorts thigh + bare skin calf + trail/ski boot so looking down highlights them clearly!
    const thighGeo = new THREE.CylinderGeometry(0.095, 0.082, 0.42, 10);
    const calfGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.38, 10);
    const bootGeo = new THREE.BoxGeometry(0.14, 0.14, 0.28);
    this.disposables.push(thighGeo, calfGeo, bootGeo);

    const makeLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.13, 0.02, 0);
      const thigh = new THREE.Mesh(thighGeo, shortsMat);
      thigh.position.y = -0.21;
      thigh.castShadow = !this.isSoftwareGl;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      const calf = new THREE.Mesh(calfGeo, skinMat);
      calf.position.y = -0.19;
      calf.castShadow = !this.isSoftwareGl;
      knee.add(calf);

      const boot = new THREE.Mesh(bootGeo, bootMat);
      boot.position.set(0, -0.41, -0.04);
      boot.castShadow = !this.isSoftwareGl;
      knee.add(boot);

      hip.add(knee);
      return { hip, knee };
    };

    const leftLegParts = makeLeg(-1);
    const rightLegParts = makeLeg(1);
    bodyPivot.add(leftLegParts.hip, rightLegParts.hip);

    this.scene.add(root);
    this.avatar = {
      root,
      bodyPivot,
      torso,
      head,
      leftArm,
      rightArm,
      leftLeg: leftLegParts.hip,
      rightLeg: rightLegParts.hip,
      leftKnee: leftLegParts.knee,
      rightKnee: rightLegParts.knee,
    };
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(420, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color('#0284c7') },
        uMid: { value: new THREE.Color('#38bdf8') },
        uHorizon: { value: new THREE.Color('#fef3c7') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uTop, smoothstep(0.28, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));
    this.disposables.push(skyGeo, skyMat);

    // Warm tropical sun disc
    const sunGeo = new THREE.CircleGeometry(14, 24);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false });
    const sunDisc = new THREE.Mesh(sunGeo, sunMat);
    sunDisc.position.set(110, 118, -160);
    sunDisc.lookAt(0, 0, 0);
    this.scene.add(sunDisc);
    this.disposables.push(sunGeo, sunMat);
  }

  private buildBeachTerrain(): void {
    const geo = new THREE.PlaneGeometry(190, 140, 80, 60);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cWet = new THREE.Color('#d6a893');
    const cPinkSand = new THREE.Color('#f7d2c4'); // iconic Bermuda pink-gold sand
    const cGrass = new THREE.Color('#4d9a53');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + 18;
      pos.setZ(i, z);
      const y = this.beachHeightAt(x, z);
      pos.setY(i, y);

      if (y < 0.25) {
        tmp.copy(cWet);
      } else if (y < 2.2) {
        tmp.copy(cWet).lerp(cPinkSand, THREE.MathUtils.smoothstep(y, 0.25, 1.5));
      } else {
        tmp.copy(cPinkSand).lerp(cGrass, THREE.MathUtils.smoothstep(y, 2.2, 4.4));
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });
    const beach = new THREE.Mesh(geo, mat);
    beach.receiveShadow = true;
    this.scene.add(beach);
    this.disposables.push(geo, mat);

    // Coastal limestone boulders framing the cove
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.92 });
    this.disposables.push(rockGeo, rockMat);
    const rockCoords: Array<[number, number, number]> = [
      [-32, 6, 4.8],
      [-26, 2, 3.1],
      [29, 8, 5.2],
      [35, 1, 3.6],
      [-18, 22, 2.4],
      [22, 19, 2.9],
    ];
    for (const [rx, rz, rs] of rockCoords) {
      const m = new THREE.Mesh(rockGeo, rockMat);
      m.position.set(rx, this.beachHeightAt(rx, rz) + rs * 0.25, rz);
      m.scale.set(rs * 1.4, rs * 0.72, rs * 1.15);
      m.rotation.set(rx * 0.1, rz * 0.2, 0.15);
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  private buildOcean(): void {
    const geo = new THREE.PlaneGeometry(520, 320, 72, 48);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    this.oceanBaseY = new Float32Array(pos.count);
    const colors = new Float32Array(pos.count * 3);
    const cShallow = new THREE.Color('#2dd4bf');
    const cMid = new THREE.Color('#0284c7');
    const cDeep = new THREE.Color('#0c4a6e');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i) - 132;
      pos.setZ(i, z);
      this.oceanBaseY[i] = 0;
      const dist = Math.max(0, -z / 190);
      tmp.copy(cShallow).lerp(cMid, Math.min(1, dist * 1.6)).lerp(cDeep, Math.max(0, dist - 0.35));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.28,
      transparent: true,
      opacity: 0.91,
    });
    const ocean = new THREE.Mesh(geo, mat);
    ocean.position.y = 0.0;
    this.scene.add(ocean);
    this.oceanGeo = geo;
    this.disposables.push(geo, mat);
  }

  private buildPalmTrees(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x92623a, roughness: 0.92 });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const segGeo = new THREE.CylinderGeometry(0.24, 0.31, 1.35, 8);
    const frondGeo = new THREE.PlaneGeometry(0.85, 4.4, 1, 4);
    const fp = frondGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const y = fp.getY(i);
      const t = (y + 2.2) / 4.4;
      fp.setZ(i, -t * t * 1.45);
    }
    frondGeo.computeVertexNormals();
    this.disposables.push(trunkMat, frondMat, segGeo, frondGeo);

    const placements: Array<[number, number, number, number]> = [
      [-14, 14, 1.05, 0.35],
      [-21, 20, 1.25, -0.4],
      [-8, 25, 0.95, 0.18],
      [13, 15, 1.15, -0.25],
      [20, 22, 1.3, 0.52],
      [9, 27, 1.0, -0.32],
    ];

    for (const [px, pz, scale, lean] of placements) {
      const tree = new THREE.Group();
      tree.position.set(px, this.beachHeightAt(px, pz) - 0.1, pz);
      tree.scale.setScalar(scale);

      let cx = 0;
      let cy = 0;
      let rotZ = lean * 0.25;
      for (let s = 0; s < 6; s++) {
        const seg = new THREE.Mesh(segGeo, trunkMat);
        seg.position.set(cx, cy + 0.6, 0);
        seg.rotation.z = rotZ;
        seg.castShadow = !this.isSoftwareGl;
        tree.add(seg);
        cx -= Math.sin(rotZ) * 1.15;
        cy += Math.cos(rotZ) * 1.15;
        rotZ += lean * 0.08;
      }

      const crown = new THREE.Group();
      crown.position.set(cx, cy, 0);
      for (let f = 0; f < 7; f++) {
        const frond = new THREE.Mesh(frondGeo, frondMat);
        const angle = (f / 7) * Math.PI * 2;
        frond.rotation.y = angle;
        frond.rotation.x = Math.PI * 0.42;
        frond.position.set(Math.sin(angle) * 1.6, 0.25, Math.cos(angle) * 1.6);
        crown.add(frond);
      }
      tree.add(crown);
      this.palmCrowns.push(crown);
      this.scene.add(tree);
    }
  }

  private buildStoryProps(): void {
    // 1. Washed-up single ski sticking out of the pink sand near wake spot
    const skiGrp = new THREE.Group();
    const skiX = -3.4;
    const skiZ = 9.2;
    skiGrp.position.set(skiX, this.beachHeightAt(skiX, skiZ), skiZ);
    const skiGeo = new THREE.BoxGeometry(0.24, 2.35, 0.06);
    const skiMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.3 });
    const ski = new THREE.Mesh(skiGeo, skiMat);
    ski.position.y = 0.85;
    ski.rotation.set(0.32, 0.5, -0.28);
    skiGrp.add(ski);
    this.scene.add(skiGrp);
    this.disposables.push(skiGeo, skiMat);

    // 2. Tilted wooden shipwreck bow in the shallow surf
    const wreck = new THREE.Group();
    wreck.position.set(14.5, -0.25, -10.5);
    wreck.rotation.set(0.18, -0.58, -0.26);
    const hullGeo = new THREE.BoxGeometry(3.8, 2.1, 8.6);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.94 });
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.7;
    wreck.add(hull);
    const mastGeo = new THREE.CylinderGeometry(0.12, 0.19, 6.2, 8);
    const mast = new THREE.Mesh(mastGeo, hullMat);
    mast.position.set(0, 3.8, -0.8);
    mast.rotation.z = 0.22;
    wreck.add(mast);
    this.scene.add(wreck);
    this.disposables.push(hullGeo, hullMat, mastGeo);

    // 3. Signpost pointing into the Return Vortex Portal back to Antarctica!
    const postGrp = new THREE.Group();
    const postX = 4.6;
    const postZ = 6.2;
    postGrp.position.set(postX, this.beachHeightAt(postX, postZ), postZ);
    const postGeo = new THREE.CylinderGeometry(0.09, 0.11, 2.4, 8);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.9 });
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.y = 1.15;
    postGrp.add(post);

    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 128;
    const sCtx = signCanvas.getContext('2d')!;
    sCtx.fillStyle = '#e0f2fe';
    sCtx.fillRect(0, 0, 512, 128);
    sCtx.strokeStyle = '#0284c7';
    sCtx.lineWidth = 10;
    sCtx.strokeRect(5, 5, 502, 118);
    sCtx.fillStyle = '#0c4a6e';
    sCtx.font = 'bold 30px monospace';
    sCtx.textAlign = 'center';
    sCtx.fillText('← VORTEX TO ANTARCTICA', 256, 74);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const boardGeo = new THREE.BoxGeometry(2.9, 0.72, 0.08);
    const boardMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.75 });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.y = 1.95;
    board.rotation.y = -0.45;
    postGrp.add(board);
    this.scene.add(postGrp);
    this.disposables.push(postGeo, postMat, signTex, boardGeo, boardMat);

    // 4. Bobbing red ocean buoy
    const buoy = new THREE.Group();
    buoy.position.set(-11.5, 0.25, -24);
    const bBodyGeo = new THREE.CylinderGeometry(0.9, 1.1, 1.4, 12);
    const bMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const bLightGeo = new THREE.SphereGeometry(0.28, 12, 12);
    const bLightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    buoy.add(new THREE.Mesh(bBodyGeo, bMat));
    const bLight = new THREE.Mesh(bLightGeo, bLightMat);
    bLight.position.y = 1.1;
    buoy.add(bLight);
    this.scene.add(buoy);
    this.buoyGroup = buoy;
    this.disposables.push(bBodyGeo, bMat, bLightGeo, bLightMat);
  }

  private buildShorelineReturnVortex(): void {
    const px = 0;
    const pz = 2.4;
    const py = Math.max(0.18, this.beachHeightAt(px, pz));
    this.returnPortalPos.set(px, py, pz);

    const grp = new THREE.Group();
    grp.position.set(px, py + 0.06, pz);

    // Icy-cyan ground pad & glowing funnel back to Antarctica
    const discGeo = new THREE.CircleGeometry(2.6, 32);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.rotation.x = -Math.PI * 0.5;
    grp.add(disc);

    const colGeo = new THREE.CylinderGeometry(1.75, 2.45, 7.5, 24, 1, true);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const col = new THREE.Mesh(colGeo, colMat);
    col.position.y = 3.75;
    grp.add(col);
    this.disposables.push(discGeo, discMat, colGeo, colMat);

    this.returnPortalRings = [];
    const colors = [0x38bdf8, 0x2dd4bf, 0xe0f2fe];
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(2.2 - i * 0.34, 0.14, 10, 32);
      const rMat = new THREE.MeshBasicMaterial({
        color: colors[i],
        transparent: true,
        opacity: 0.9,
      });
      const rm = new THREE.Mesh(rGeo, rMat);
      rm.position.y = 1.9 + i * 0.15;
      grp.add(rm);
      this.returnPortalRings.push(rm);
      this.disposables.push(rGeo, rMat);
    }

    this.scene.add(grp);
    this.returnPortalGroup = grp;
  }

  private buildBermudaPortalArch(): void {
    const grp = new THREE.Group();
    grp.position.set(0, 12, -96);

    // Iconic glowing turquoise Bermuda Triangle prism frame on the horizon
    const triGeo = new THREE.TorusGeometry(20, 0.65, 10, 3);
    const triMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.85,
    });
    const tri = new THREE.Mesh(triGeo, triMat);
    tri.rotation.z = Math.PI * 0.5;
    grp.add(tri);
    this.portalRing = tri;

    const glowGeo = new THREE.CircleGeometry(19.5, 3);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.rotation.z = Math.PI * 0.5;
    grp.add(glow);

    this.scene.add(grp);
    this.portalGroup = grp;
    this.disposables.push(triGeo, triMat, glowGeo, glowMat);
  }

  private buildClouds(): void {
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
    const puffGeo = new THREE.SphereGeometry(5.5, 12, 10);
    this.disposables.push(cMat, puffGeo);

    const coords: Array<[number, number, number]> = [
      [-60, 48, -120],
      [42, 54, -140],
      [-12, 62, -175],
      [92, 46, -110],
    ];
    for (const [cx, cy, cz] of coords) {
      const cGrp = new THREE.Group();
      cGrp.position.set(cx, cy, cz);
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(puffGeo, cMat);
        puff.position.set((i - 1.5) * 6.5, (i % 2) * 2.2, 0);
        puff.scale.set(1.4, 0.72, 1.0);
        cGrp.add(puff);
      }
      this.scene.add(cGrp);
      this.clouds.push(cGrp);
    }
  }

  private updateCamera(dt: number): void {
    const wakeT = THREE.MathUtils.clamp(this.wakeElapsed / this.wakeDuration, 0, 1);
    const standT = THREE.MathUtils.smoothstep(wakeT, 0, 1);
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);

    if (standT < 0.999) {
      // Dramatic Wake-Up sequence on sand looking straight at your own visible legs -> rising into Behind View!
      const wakeCamY = THREE.MathUtils.lerp(this.playerPos.y + 0.56, this.playerPos.y + 2.35, standT);
      const wakeBack = THREE.MathUtils.lerp(-0.18, 4.15, standT);
      this.desiredCamPos.set(
        this.playerPos.x - fwdX * wakeBack,
        wakeCamY,
        this.playerPos.z - fwdZ * wakeBack
      );
      const lookLegsY = THREE.MathUtils.lerp(this.playerPos.y + 0.16, this.playerPos.y + 1.3, standT);
      const lookDist = THREE.MathUtils.lerp(0.95, 4.2, standT);
      this.desiredLook.set(
        this.playerPos.x + fwdX * lookDist,
        lookLegsY,
        this.playerPos.z + fwdZ * lookDist
      );
      this.camera.position.copy(this.desiredCamPos);
      this.camera.lookAt(this.desiredLook);
      this.smoothedCamPos.copy(this.desiredCamPos);
      this.smoothedLook.copy(this.desiredLook);
      this.camInitialized = true;
      return;
    }

    if (this.viewMode === 'fpv') {
      // First-Person eye set slightly forward of chin so looking down cleanly reveals your stepping legs & boots!
      this.desiredCamPos.set(
        this.playerPos.x + fwdX * 0.22,
        this.playerPos.y + 1.66,
        this.playerPos.z + fwdZ * 0.22
      );
      const cosP = Math.cos(this.pitch);
      const sinP = Math.sin(this.pitch);
      this.desiredLook.set(
        this.desiredCamPos.x + fwdX * cosP * 8.0,
        this.desiredCamPos.y + sinP * 8.0,
        this.desiredCamPos.z + fwdZ * cosP * 8.0
      );
      this.camera.position.copy(this.desiredCamPos);
      this.camera.lookAt(this.desiredLook);
      this.smoothedCamPos.copy(this.desiredCamPos);
      this.smoothedLook.copy(this.desiredLook);
    } else {
      // Behind View: 3rd-person over-the-shoulder beach explorer camera showing legs, boots & cove!
      const camDist = 4.2;
      const eyeOff = 2.35;
      const pitchShiftY = Math.sin(-this.pitch) * 1.65;
      this.desiredCamPos.set(
        this.playerPos.x - fwdX * camDist,
        Math.max(this.beachHeightAt(this.playerPos.x - fwdX * camDist, this.playerPos.z - fwdZ * camDist) + 0.65, this.playerPos.y + eyeOff + pitchShiftY),
        this.playerPos.z - fwdZ * camDist
      );
      this.desiredLook.set(
        this.playerPos.x + fwdX * 4.5,
        this.playerPos.y + 1.28 + Math.sin(this.pitch) * 2.8,
        this.playerPos.z + fwdZ * 4.5
      );
      const alpha = 1 - Math.exp(-12 * dt);
      if (!this.camInitialized) {
        this.smoothedCamPos.copy(this.desiredCamPos);
        this.smoothedLook.copy(this.desiredLook);
        this.camInitialized = true;
      } else {
        this.smoothedCamPos.lerp(this.desiredCamPos, alpha);
        this.smoothedLook.lerp(this.desiredLook, alpha);
      }
      this.camera.position.copy(this.smoothedCamPos);
      this.camera.lookAt(this.smoothedLook);
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const t = now * 0.001;

    if (!this.wakeDone) {
      this.wakeElapsed = Math.min(this.wakeDuration, this.wakeElapsed + dt);
      if (this.wakeElapsed >= this.wakeDuration) {
        this.wakeDone = true;
        this.callbacks.onWakeComplete?.();
      }
    }

    const wakeT = THREE.MathUtils.clamp(this.wakeElapsed / this.wakeDuration, 0, 1);
    const standT = THREE.MathUtils.smoothstep(wakeT, 0, 1);

    // Walk movement relative to look yaw (active once mostly stood up)
    let isMoving = false;
    if (standT > 0.72) {
      let fwd = 0;
      let strafe = 0;
      if (this.input.forward) fwd += 1;
      if (this.input.backward) fwd -= 1;
      if (this.input.left) strafe -= 1;
      if (this.input.right) strafe += 1;

      if (fwd !== 0 || strafe !== 0) {
        isMoving = true;
        const sinY = Math.sin(this.yaw);
        const cosY = Math.cos(this.yaw);
        this.moveVec.set(-sinY * fwd + cosY * strafe, 0, -cosY * fwd - sinY * strafe).normalize();
        const walkSpeed = 7.6;
        this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x + this.moveVec.x * walkSpeed * dt, -34, 34);
        this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z + this.moveVec.z * walkSpeed * dt, -10, 32);
        this.walkPhase += dt * 11.5;
      }
    }

    const groundY = Math.max(0.15, this.beachHeightAt(this.playerPos.x, this.playerPos.z));
    this.playerPos.y = THREE.MathUtils.lerp(this.playerPos.y, groundY, Math.min(1, dt * 12));

    // Pose Explorer Avatar (waking up sitting on pink sand with outstretched legs -> standing & walking!)
    this.avatar.root.position.copy(this.playerPos);
    // Notice our avatar faces -Z when rotation.y = 0, matching camera yaw = Math.PI looking toward -Z? Wait:
    // Forward direction in camera coords is (-sin(yaw), 0, -cos(yaw)). In Three.js mesh coords, -Z with rotY = yaw points (-sin(yaw), 0, -cos(yaw))!
    this.avatar.root.rotation.set(0, this.yaw, 0);

    if (standT < 0.999) {
      const lieBack = (1 - standT) * 1.15; // reclined back at t=0, upright at t=1
      this.avatar.bodyPivot.position.y = THREE.MathUtils.lerp(0.24, 0.92, standT);
      this.avatar.bodyPivot.rotation.x = lieBack;
      // Legs stretched straight forward on the pink sand at start so user sees legs immediately!
      const legStretch = (1 - standT) * -1.42;
      this.avatar.leftLeg.rotation.x = legStretch;
      this.avatar.rightLeg.rotation.x = legStretch + (1 - standT) * 0.14;
      this.avatar.leftKnee.rotation.x = (1 - standT) * 0.25;
      this.avatar.rightKnee.rotation.x = (1 - standT) * 0.35;
      this.avatar.leftArm.rotation.x = (1 - standT) * 0.6;
      this.avatar.rightArm.rotation.x = (1 - standT) * 0.6;
      this.avatar.head.rotation.x = (1 - standT) * -0.45;
    } else {
      const stride = isMoving ? Math.sin(this.walkPhase) * 0.68 : 0;
      this.avatar.bodyPivot.position.y = 0.92 + (isMoving ? Math.abs(Math.cos(this.walkPhase)) * 0.045 : 0);
      this.avatar.bodyPivot.rotation.x = isMoving ? 0.06 : 0;
      this.avatar.leftLeg.rotation.x = THREE.MathUtils.lerp(this.avatar.leftLeg.rotation.x, stride, dt * 14);
      this.avatar.rightLeg.rotation.x = THREE.MathUtils.lerp(this.avatar.rightLeg.rotation.x, -stride, dt * 14);
      const lKnee = isMoving ? Math.max(0, -Math.cos(this.walkPhase)) * 0.55 : 0;
      const rKnee = isMoving ? Math.max(0, Math.cos(this.walkPhase)) * 0.55 : 0;
      this.avatar.leftKnee.rotation.x = THREE.MathUtils.lerp(this.avatar.leftKnee.rotation.x, lKnee, dt * 14);
      this.avatar.rightKnee.rotation.x = THREE.MathUtils.lerp(this.avatar.rightKnee.rotation.x, rKnee, dt * 14);
      this.avatar.leftArm.rotation.x = THREE.MathUtils.lerp(this.avatar.leftArm.rotation.x, -stride * 0.72, dt * 14);
      this.avatar.rightArm.rotation.x = THREE.MathUtils.lerp(this.avatar.rightArm.rotation.x, stride * 0.72, dt * 14);
      this.avatar.head.rotation.x = 0;
    }

    this.updateCamera(dt);

    // Check distance to Shoreline Return Vortex Portal
    const distToPortal = Math.hypot(
      this.playerPos.x - this.returnPortalPos.x,
      this.playerPos.z - this.returnPortalPos.z
    );
    if (now - this.lastPortalDistEmit > 120) {
      this.lastPortalDistEmit = now;
      this.callbacks.onDistanceToPortal?.(Math.round(distToPortal * 10) / 10);
    }
    if (standT >= 0.99 && distToPortal < 2.8 && !this.portalDispatched) {
      this.triggerReturnPortal();
    }

    // Animate shoreline return portal rings
    if (this.returnPortalGroup) {
      this.returnPortalRings.forEach((rm, idx) => {
        rm.rotation.x = t * (1.2 + idx * 0.45) * (idx % 2 === 0 ? 1 : -1);
        rm.rotation.y = t * (0.9 + idx * 0.35);
      });
    }

    // Animate ocean swells
    if (this.oceanGeo && this.oceanBaseY) {
      const pos = this.oceanGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, Math.sin(x * 0.075 + t * 1.4) * 0.35 + Math.cos(z * 0.09 + t * 1.1) * 0.28);
      }
      pos.needsUpdate = true;
    }

    if (this.buoyGroup) {
      this.buoyGroup.position.y = 0.2 + Math.sin(t * 1.9) * 0.35;
      this.buoyGroup.rotation.z = Math.sin(t * 1.5) * 0.14;
    }

    this.palmCrowns.forEach((c, idx) => {
      c.rotation.z = Math.sin(t * 1.3 + idx * 0.9) * 0.06;
    });

    if (this.portalGroup && this.portalRing) {
      this.portalRing.rotation.z += dt * 0.22;
      this.portalGroup.position.y = 12 + Math.sin(t * 1.2) * 1.2;
    }

    this.clouds.forEach((c, idx) => {
      c.position.x += dt * (1.1 + idx * 0.25);
      if (c.position.x > 140) c.position.x = -140;
    });

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl && this.gl2) {
      if (this.pendingFence) {
        this.gl2.deleteSync(this.pendingFence);
      }
      this.pendingFence = this.gl2.fenceSync(this.gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      this.gl2.flush();
    }
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    if (this.pendingFence && this.gl2) {
      this.gl2.deleteSync(this.pendingFence);
      this.pendingFence = null;
    }

    for (const d of this.disposables) {
      d.dispose();
    }
    this.pmremTarget.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
