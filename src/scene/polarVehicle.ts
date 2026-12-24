import * as THREE from 'three';

export interface SnowcatRig {
  root: THREE.Group;
  beacon: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  headlightGlow: THREE.Mesh;
  wheels: THREE.Object3D[];
}

export interface TwinOtterRig {
  root: THREE.Group;
  leftProp: THREE.Group;
  rightProp: THREE.Group;
  beacon: THREE.Mesh;
}

export interface DancingPenguinEntry {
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
  turnAmp: number;
  danceStyle: 0 | 1 | 2;
}

/**
 * Create a soft radial contact shadow canvas texture so vehicles sit grounded on ice.
 */
function createVehicleShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(4, 10, 20, 0.62)');
  grad.addColorStop(0.55, 'rgba(4, 10, 20, 0.26)');
  grad.addColorStop(1, 'rgba(4, 10, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-detail procedural PistenBully 300 Polar / Hägglunds-inspired Antarctic Snowcat.
 * Rich triangle density: grouser track cleats, 6-wheel bogies + toothed drive sprockets,
 * curved ribbed moldboard plow blade with chrome hydraulic pistons, recessed glass cabin,
 * 6-lamp LED roof light bar, GPS radome, twin exhaust stacks, cargo ladder & jerrycans.
 * Oriented facing +Z (forward), pivoted cleanly at ground contact y = 0.
 */
export function buildSnowcatModel(): SnowcatRig {
  const root = new THREE.Group();
  root.name = 'expedition-snowcat';

  const redPaint = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.3,
    metalness: 0.24,
  });
  const darkRed = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.44,
    metalness: 0.22,
  });
  const steelDark = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.8,
  });
  const steelMid = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.34,
    metalness: 0.78,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94,
  });
  const trackRubber = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.86,
    metalness: 0.1,
  });
  const cleatMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.54,
    metalness: 0.62,
  });
  const bladeAmber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.34,
    metalness: 0.36,
  });
  const bladeOrange = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.42,
    metalness: 0.16,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091628,
    roughness: 0.06,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const cargoWhite = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.42,
    metalness: 0.16,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffe4a1,
    emissiveIntensity: 2.0,
    roughness: 0.12,
  });
  const fogLightMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xdc2626,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xcbd5e1,
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.7,
    roughness: 0.18,
  });
  const jerryGreen = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.48,
    metalness: 0.2,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.66),
    new THREE.MeshBasicMaterial({
      map: createVehicleShadowTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.0025;
  root.add(shadow);

  // Dual high-segment extruded caterpillar tracks + 32 raised grouser cleats per track
  const wheels: THREE.Object3D[] = [];
  const halfStraight = 0.145;
  const trackRadius = 0.038;
  const trackWidth = 0.072;

  const trackShape = new THREE.Shape();
  trackShape.moveTo(-halfStraight, 0);
  trackShape.lineTo(halfStraight, 0);
  trackShape.absarc(halfStraight, trackRadius, trackRadius, -Math.PI / 2, Math.PI / 2, false);
  trackShape.lineTo(-halfStraight, trackRadius * 2);
  trackShape.absarc(-halfStraight, trackRadius, trackRadius, Math.PI / 2, (Math.PI * 3) / 2, false);

  const trackGeo = new THREE.ExtrudeGeometry(trackShape, {
    depth: trackWidth,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 3,
  });
  trackGeo.rotateY(Math.PI / 2);

  // Grouser cleat bar geometry (spans track width with beveled grip ridge)
  const cleatGeo = new THREE.BoxGeometry(trackWidth + 0.012, 0.007, 0.008);

  // High-segment road wheel with sculpted rim, tire ring & hubcap
  const wheelTireGeo = new THREE.CylinderGeometry(0.028, 0.028, trackWidth + 0.012, 20);
  wheelTireGeo.rotateZ(Math.PI / 2);
  const wheelRimGeo = new THREE.CylinderGeometry(0.018, 0.018, trackWidth + 0.018, 16);
  wheelRimGeo.rotateZ(Math.PI / 2);
  const hubCapGeo = new THREE.CylinderGeometry(0.008, 0.009, trackWidth + 0.025, 10);
  hubCapGeo.rotateZ(Math.PI / 2);
  const lugBoltGeo = new THREE.CylinderGeometry(0.0022, 0.0022, trackWidth + 0.028, 6);
  lugBoltGeo.rotateZ(Math.PI / 2);
  const sprocketToothGeo = new THREE.BoxGeometry(trackWidth + 0.01, 0.009, 0.008);

  // Compute exact track perimeter points for cleats
  const cleatSpecs: Array<{ y: number; z: number; rx: number }> = [];
  const straightCount = 10;
  for (let i = 0; i < straightCount; i++) {
    const z = -halfStraight + ((i + 0.5) / straightCount) * (halfStraight * 2);
    cleatSpecs.push({ y: 0.002, z, rx: 0 });
    cleatSpecs.push({ y: 0.004 + trackRadius * 2 + 0.002, z, rx: 0 });
  }
  const arcCount = 6;
  for (let i = 0; i < arcCount; i++) {
    const ang = -Math.PI * 0.42 + (i / (arcCount - 1)) * (Math.PI * 0.84);
    const r = trackRadius + 0.0045;
    cleatSpecs.push({
      y: 0.004 + trackRadius + Math.sin(ang) * r,
      z: halfStraight + Math.cos(ang) * r,
      rx: Math.PI * 0.5 - ang,
    });
    cleatSpecs.push({
      y: 0.004 + trackRadius + Math.sin(ang) * r,
      z: -halfStraight - Math.cos(ang) * r,
      rx: -(Math.PI * 0.5 - ang),
    });
  }

  for (const side of [-1, 1]) {
    const trackX = side * 0.094;
    const tMesh = new THREE.Mesh(trackGeo, trackRubber);
    tMesh.position.set(trackX - trackWidth * 0.5, 0.004, 0);
    root.add(tMesh);

    // Inner track frame rail & suspension beam
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, 0.29), steelMid);
    rail.position.set(trackX - side * 0.022, 0.044, 0);
    root.add(rail);

    // Grouser cleats around track loop
    for (const c of cleatSpecs) {
      const cleat = new THREE.Mesh(cleatGeo, cleatMat);
      cleat.position.set(trackX, c.y, c.z);
      cleat.rotation.x = c.rx;
      root.add(cleat);
    }

    // 5 road wheels + raised rear toothed drive sprocket + front tension idler
    const wheelZPositions = [-0.145, -0.072, 0.0, 0.072, 0.145];
    wheelZPositions.forEach((wz, wi) => {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(trackX, 0.042, wz);

      const tire = new THREE.Mesh(wheelTireGeo, wi === 0 || wi === 4 ? steelDark : trackRubber);
      wheelGroup.add(tire);

      const rim = new THREE.Mesh(wheelRimGeo, wi === 0 ? bladeAmber : steelMid);
      wheelGroup.add(rim);

      const hub = new THREE.Mesh(hubCapGeo, wi === 0 ? redPaint : chromeMat);
      wheelGroup.add(hub);

      // Lug bolts so rotation reads crisply up close!
      for (let b = 0; b < 5; b++) {
        const ang = (b * Math.PI * 2) / 5;
        const bolt = new THREE.Mesh(lugBoltGeo, steelDark);
        bolt.position.set(0, Math.sin(ang) * 0.012, Math.cos(ang) * 0.012);
        wheelGroup.add(bolt);
      }

      // Rear drive sprocket teeth
      if (wi === 0) {
        for (let t = 0; t < 10; t++) {
          const ang = (t * Math.PI * 2) / 10;
          const tooth = new THREE.Mesh(sprocketToothGeo, steelDark);
          tooth.position.set(0, Math.sin(ang) * 0.031, Math.cos(ang) * 0.031);
          tooth.rotation.x = -ang;
          wheelGroup.add(tooth);
        }
      }

      // Suspension swing arm linking wheel to chassis
      const swing = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.036), steelDark);
      swing.position.set(trackX - side * 0.036, 0.056, wz + 0.012);
      swing.rotation.x = 0.45;
      root.add(swing);

      root.add(wheelGroup);
      wheels.push(wheelGroup);
    });
  }

  // Sculpted chassis deck, side fenders & front boarding steps
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.188, 0.04, 0.355), steelDark);
  deck.position.set(0, 0.084, 0);
  root.add(deck);

  const fenderGeo = new THREE.BoxGeometry(0.078, 0.01, 0.34);
  const mudFlapGeo = new THREE.BoxGeometry(0.076, 0.044, 0.008);
  for (const side of [-1, 1]) {
    const fender = new THREE.Mesh(fenderGeo, darkRed);
    fender.position.set(side * 0.095, 0.094, 0.0);
    root.add(fender);

    // Rear mudflap
    const flap = new THREE.Mesh(mudFlapGeo, trackRubber);
    flap.position.set(side * 0.095, 0.064, -0.172);
    flap.rotation.x = -0.12;
    root.add(flap);

    // Boarding step plate beside cab door
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.065), chromeMat);
    step.position.set(side * 0.122, 0.102, 0.075);
    root.add(step);
  }

  // Front steel bumper + twin tow shackles
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.028), steelMid);
  bumper.position.set(0, 0.09, 0.18);
  root.add(bumper);
  for (const side of [-1, 1]) {
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.003, 8, 14), redPaint);
    shackle.position.set(side * 0.082, 0.088, 0.197);
    shackle.rotation.y = Math.PI * 0.5;
    root.add(shackle);
  }

  // Main forward cab (smooth beveled silhouette with high curve segments)
  const cabShape = new THREE.Shape();
  cabShape.moveTo(-0.082, 0);
  cabShape.lineTo(0.118, 0);
  cabShape.lineTo(0.132, 0.044);
  cabShape.lineTo(0.088, 0.116);
  cabShape.lineTo(-0.082, 0.116);
  cabShape.closePath();

  const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
    depth: 0.172,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3,
  });
  cabGeo.rotateY(-Math.PI / 2);
  const cab = new THREE.Mesh(cabGeo, redPaint);
  cab.position.set(0.086, 0.098, 0.046);
  root.add(cab);

  // Recessed windshield gasket frame + panoramic glass + twin wiper arms
  const gasket = new THREE.Mesh(new THREE.BoxGeometry(0.162, 0.064, 0.014), steelDark);
  gasket.position.set(0, 0.174, 0.145);
  gasket.rotation.x = -0.47;
  root.add(gasket);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.052, 0.016), glassMat);
  windshield.position.set(0, 0.174, 0.147);
  windshield.rotation.x = -0.47;
  root.add(windshield);

  for (const wx of [-0.032, 0.032]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.042, 0.005), steelDark);
    wiper.position.set(wx, 0.164, 0.16);
    wiper.rotation.x = -0.47;
    wiper.rotation.z = -0.28;
    root.add(wiper);
  }

  // Side windows + window mullions + door handles + grab rails + wing mirrors
  const sideWinFrameGeo = new THREE.BoxGeometry(0.01, 0.05, 0.098);
  const sideWinGlassGeo = new THREE.BoxGeometry(0.012, 0.041, 0.084);
  const handleGeo = new THREE.BoxGeometry(0.01, 0.006, 0.022);
  const grabGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.064, 8);
  for (const side of [-1, 1]) {
    const wFrame = new THREE.Mesh(sideWinFrameGeo, steelDark);
    wFrame.position.set(side * 0.093, 0.174, 0.072);
    const wGlass = new THREE.Mesh(sideWinGlassGeo, glassMat);
    wGlass.position.set(side * 0.094, 0.174, 0.072);
    root.add(wFrame, wGlass);

    // Door seam & handle
    const handle = new THREE.Mesh(handleGeo, chromeMat);
    handle.position.set(side * 0.098, 0.132, 0.048);
    root.add(handle);

    // Vertical cab entry grab rail
    const grab = new THREE.Mesh(grabGeo, chromeMat);
    grab.position.set(side * 0.102, 0.16, 0.018);
    root.add(grab);

    // Side wing mirror stalk & housing
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.036, 8), steelDark);
    stalk.rotation.z = Math.PI * 0.5;
    stalk.position.set(side * 0.112, 0.178, 0.122);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.028, 0.016), steelDark);
    mirror.position.set(side * 0.128, 0.18, 0.122);
    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.022), chromeMat);
    mirrorGlass.position.set(side * 0.128, 0.18, 0.1135);
    mirrorGlass.rotation.y = Math.PI;
    root.add(stalk, mirror, mirrorGlass);
  }

  // Front radiator grille slats
  for (let g = 0; g < 4; g++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.004, 0.008), steelDark);
    slat.position.set(0, 0.118 + g * 0.009, 0.184);
    root.add(slat);
  }

  // Twin chrome exhaust stacks behind cab with heat shields
  for (const side of [-1, 1]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.135, 12), chromeMat);
    stack.position.set(side * 0.094, 0.188, -0.024);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.068, 12), steelDark);
    shield.position.set(side * 0.094, 0.172, -0.024);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.022, 10), chromeMat);
    tip.position.set(side * 0.094, 0.256, -0.032);
    tip.rotation.x = -0.6;
    root.add(stack, shield, tip);
  }

  // Rear insulated expedition cargo pod (beveled extrusion + vertical structural ribs)
  const podShape = new THREE.Shape();
  podShape.moveTo(-0.082, 0);
  podShape.lineTo(0.082, 0);
  podShape.lineTo(0.082, 0.086);
  podShape.lineTo(-0.082, 0.086);
  podShape.closePath();

  const podGeo = new THREE.ExtrudeGeometry(podShape, {
    depth: 0.156,
    curveSegments: 12,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  const cargoPod = new THREE.Mesh(podGeo, redPaint);
  cargoPod.position.set(0, 0.104, -0.176);
  root.add(cargoPod);

  // Structural pod side ribs
  for (let r = 0; r < 3; r++) {
    const rz = -0.145 + r * 0.048;
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.082, 0.008), darkRed);
      rib.position.set(side * 0.091, 0.146, rz);
      root.add(rib);
    }
  }

  // White insulated cargo roof cap + tie-down rails + spare fuel drums + jerrycans + coiled tow cable
  const cargoCap = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.018, 0.156), cargoWhite);
  cargoCap.position.set(0, 0.204, -0.098);
  root.add(cargoCap);

  const railGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.145, 8);
  railGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const tieRail = new THREE.Mesh(railGeo, chromeMat);
    tieRail.position.set(side * 0.072, 0.222, -0.098);
    root.add(tieRail);
  }

  const drumGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.056, 16);
  const drumBandGeo = new THREE.TorusGeometry(0.0225, 0.0025, 6, 18);
  drumBandGeo.rotateX(Math.PI / 2);
  const drumSpecs: Array<{ x: number; mat: THREE.Material }> = [
    { x: -0.042, mat: bladeAmber },
    { x: 0.042, mat: darkRed },
  ];
  for (const ds of drumSpecs) {
    const drum = new THREE.Mesh(drumGeo, ds.mat);
    drum.position.set(ds.x, 0.24, -0.125);
    const bandA = new THREE.Mesh(drumBandGeo, steelDark);
    bandA.position.set(ds.x, 0.226, -0.125);
    const bandB = bandA.clone();
    bandB.position.y = 0.252;
    root.add(drum, bandA, bandB);
  }

  // Twin jerrycans mounted ahead of fuel drums
  const jerryGeo = new THREE.BoxGeometry(0.028, 0.042, 0.018);
  const jA = new THREE.Mesh(jerryGeo, jerryGreen);
  jA.position.set(-0.022, 0.232, -0.068);
  const jB = new THREE.Mesh(jerryGeo, bladeAmber);
  jB.position.set(0.022, 0.232, -0.068);
  root.add(jA, jB);

  // Coiled steel tow cable on rear door
  const cableCoil = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0055, 10, 22), steelMid);
  cableCoil.position.set(-0.036, 0.148, -0.186);
  root.add(cableCoil);

  // Rear vertical steel access ladder
  for (const lx of [0.028, 0.062]) {
    const stile = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.118, 8), steelDark);
    stile.position.set(lx, 0.156, -0.188);
    root.add(stile);
  }
  for (let rung = 0; rung < 4; rung++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.034, 8), chromeMat);
    bar.rotation.z = Math.PI * 0.5;
    bar.position.set(0.045, 0.112 + rung * 0.026, -0.188);
    root.add(bar);
  }

  // Roof expedition rack + 6-lamp LED light bar + GPS/SATCOM radome + twin strobe beacons + whip antenna
  const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.01, 0.132), steelDark);
  rackBase.position.set(0, 0.228, 0.044);
  root.add(rackBase);

  const ledHousing = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.016, 0.018), steelDark);
  ledHousing.position.set(0, 0.24, 0.11);
  root.add(ledHousing);
  for (let li = 0; li < 6; li++) {
    const lx = -0.05 + li * 0.02;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), headlightMat);
    led.position.set(lx, 0.24, 0.119);
    root.add(led);
  }

  const radome = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    cargoWhite
  );
  radome.position.set(0.034, 0.232, 0.026);
  root.add(radome);

  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.03, 16), beaconMat);
  beacon.position.set(-0.046, 0.246, 0.052);
  root.add(beacon);

  const beaconR = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.026, 16), beaconMat);
  beaconR.position.set(0.046, 0.244, 0.088);
  root.add(beaconR);

  const antennaSpring = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.016, 10), chromeMat);
  antennaSpring.position.set(-0.068, 0.236, -0.012);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.004, 0.185, 8), steelDark);
  antenna.position.set(-0.068, 0.326, -0.022);
  antenna.rotation.x = -0.1;
  root.add(antennaSpring, antenna);

  // Curved high-detail steel moldboard snow-plow blade + vertical ribs + tip flags + chrome hydraulic pistons
  const plowShape = new THREE.Shape();
  plowShape.moveTo(0, 0);
  plowShape.quadraticCurveTo(0.026, 0.034, 0.008, 0.072);
  plowShape.lineTo(-0.006, 0.072);
  plowShape.quadraticCurveTo(0.01, 0.034, -0.012, 0);
  plowShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(plowShape, {
    depth: 0.325,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  bladeGeo.rotateY(Math.PI / 2);
  const blade = new THREE.Mesh(bladeGeo, bladeAmber);
  blade.position.set(-0.1625, 0.012, 0.258);
  root.add(blade);

  // Bottom steel scraper cutting edge
  const scraper = new THREE.Mesh(new THREE.BoxGeometry(0.335, 0.009, 0.012), steelDark);
  scraper.position.set(0, 0.011, 0.252);
  root.add(scraper);

  // 6 vertical moldboard reinforcing ribs
  for (let ri = 0; ri < 6; ri++) {
    const rx = -0.13 + ri * 0.052;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.058, 0.018), steelDark);
    rib.position.set(rx, 0.044, 0.244);
    rib.rotation.x = 0.2;
    root.add(rib);
  }

  // Flexible orange plow corner marker flags
  for (const side of [-1, 1]) {
    const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.072, 8), bladeOrange);
    marker.position.set(side * 0.16, 0.114, 0.258);
    const tipBall = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), cargoWhite);
    tipBall.position.set(side * 0.16, 0.15, 0.258);
    root.add(marker, tipBall);
  }

  // Twin push arms + crossbeam + chrome hydraulic lift pistons
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.092), steelDark);
    arm.position.set(side * 0.068, 0.044, 0.205);
    root.add(arm);

    const cylBody = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.048, 12), steelMid);
    cylBody.position.set(side * 0.048, 0.078, 0.195);
    cylBody.rotation.x = -0.92;
    const pistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.048, 10), chromeMat);
    pistonRod.position.set(side * 0.048, 0.062, 0.224);
    pistonRod.rotation.x = -0.92;
    root.add(cylBody, pistonRod);
  }
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.014, 0.016), steelDark);
  crossBeam.position.set(0, 0.044, 0.228);
  root.add(crossBeam);

  // Recessed round headlights + fog lamps + rear brake/reverse clusters
  const bezelGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.01, 16);
  bezelGeo.rotateX(Math.PI / 2);
  const lampGeo = new THREE.SphereGeometry(0.013, 14, 12);
  const fogGeo = new THREE.SphereGeometry(0.008, 10, 8);
  for (const side of [-1, 1]) {
    const bezel = new THREE.Mesh(bezelGeo, steelDark);
    bezel.position.set(side * 0.062, 0.138, 0.181);
    const hl = new THREE.Mesh(lampGeo, headlightMat);
    hl.position.set(side * 0.062, 0.138, 0.183);
    const fog = new THREE.Mesh(fogGeo, fogLightMat);
    fog.position.set(side * 0.095, 0.116, 0.178);
    root.add(bezel, hl, fog);
  }

  const tailGeo = new THREE.BoxGeometry(0.03, 0.014, 0.01);
  const revGeo = new THREE.BoxGeometry(0.014, 0.012, 0.01);
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(tailGeo, tailLightMat);
    tl.position.set(side * 0.062, 0.122, -0.184);
    const rev = new THREE.Mesh(revGeo, reverseLightMat);
    rev.position.set(side * 0.035, 0.122, -0.184);
    root.add(tl, rev);
  }

  // Forward soft additive illumination cone
  const coneGeo = new THREE.ConeGeometry(0.16, 0.56, 20, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 0.28);
  const headlightGlow = new THREE.Mesh(
    coneGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffe8b3,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  headlightGlow.position.set(0, 0.125, 0.184);
  root.add(headlightGlow);

  return { root, beacon, beaconMat, headlightGlow, wheels };
}

/**
 * Build an expressive, higher-triangle articulated penguin troupe for close-up Snowcat mode.
 * Each penguin has shoulder-pivoted flippers & head for joyful waddling, flapping, and hopping.
 */
export function buildDancingPenguinHuddle(count = 14): {
  group: THREE.Group;
  penguins: DancingPenguinEntry[];
} {
  const group = new THREE.Group();
  group.name = 'dancing-penguin-huddle';

  const blackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.48, metalness: 0.12 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.04 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x92400e,
    emissiveIntensity: 0.25,
    roughness: 0.38,
    metalness: 0.08,
  });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.32, metalness: 0.1 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
  const footSlateMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });

  // Shared high-segment geometries for smooth close-up silhouettes
  const bodyGeo = new THREE.SphereGeometry(0.056, 18, 14);
  const bellyGeo = new THREE.SphereGeometry(0.048, 16, 12);
  const headGeo = new THREE.SphereGeometry(0.036, 16, 12);
  const collarGeo = new THREE.SphereGeometry(0.033, 14, 10);
  const beakGeo = new THREE.ConeGeometry(0.011, 0.044, 12);
  const flipperGeo = new THREE.SphereGeometry(0.022, 12, 10);
  const footGeo = new THREE.BoxGeometry(0.024, 0.012, 0.048);
  const tailGeo = new THREE.ConeGeometry(0.022, 0.044, 8);
  const eyeGeo = new THREE.SphereGeometry(0.0055, 8, 8);
  const pupilGeo = new THREE.SphereGeometry(0.0032, 6, 6);

  const penguins: DancingPenguinEntry[] = [];

  for (let i = 0; i < count; i++) {
    const isEmperor = i % 3 !== 2;
    const isChick = i % 5 === 4;
    const scale = isChick ? 0.68 : isEmperor ? 1.12 + (i % 3) * 0.06 : 0.88 + (i % 2) * 0.06;

    // Staggered welcoming semicircle ahead & flanking the Snowcat headlights (+Z)
    const row = i < 8 ? 0 : 1;
    const rowCount = row === 0 ? 8 : Math.max(1, count - 8);
    const idxInRow = row === 0 ? i : i - 8;
    const u = rowCount === 1 ? 0.5 : idxInRow / (rowCount - 1);
    const spreadAng = -1.08 + u * 2.16 + (row === 1 ? 0.14 : 0);
    const radius = row === 0 ? 0.88 + (i % 2) * 0.14 : 1.24 + (i % 2) * 0.16;

    const baseX = Math.sin(spreadAng) * radius;
    const baseZ = Math.cos(spreadAng) * radius;
    const baseYaw = Math.atan2(-baseX, -baseZ) + ((i % 3) - 1) * 0.32;

    const pg = new THREE.Group();
    pg.position.set(baseX, 0, baseZ);
    pg.rotation.y = baseYaw;
    pg.scale.setScalar(scale);

    // Rounded tuxedo torso
    const body = new THREE.Mesh(bodyGeo, blackMat);
    body.scale.set(0.86, 1.56, 0.8);
    body.position.set(0, 0.108, 0);
    pg.add(body);

    // Crisp white belly patch
    const belly = new THREE.Mesh(bellyGeo, whiteMat);
    belly.scale.set(0.76, 1.36, 0.64);
    belly.position.set(0, 0.104, 0.023);
    pg.add(belly);

    // Cute rear tail wedge
    const tail = new THREE.Mesh(tailGeo, blackMat);
    tail.rotation.x = -Math.PI * 0.62;
    tail.position.set(0, 0.048, -0.044);
    pg.add(tail);

    // Emperor golden neck patch
    if (isEmperor) {
      const collar = new THREE.Mesh(collarGeo, goldMat);
      collar.scale.set(1.12, 0.55, 0.78);
      collar.position.set(0, 0.184, 0.017);
      pg.add(collar);
    }

    // Articulated head pivot
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.188, 0.004);
    const headMesh = new THREE.Mesh(headGeo, blackMat);
    headMesh.position.set(0, 0.024, 0.004);
    headPivot.add(headMesh);

    const beak = new THREE.Mesh(beakGeo, isEmperor ? beakMat : blackMat);
    beak.rotation.x = Math.PI * 0.56;
    beak.position.set(0, 0.02, 0.046);
    headPivot.add(beak);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, isEmperor ? goldMat : eyeWhiteMat);
      eye.position.set(side * 0.019, 0.032, 0.028);
      const pupil = new THREE.Mesh(pupilGeo, blackMat);
      pupil.position.set(side * 0.02, 0.032, 0.032);
      headPivot.add(eye, pupil);
    }
    pg.add(headPivot);

    // Shoulder-pivoted flippers for authentic joyful penguin flapping
    const makeFlipper = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.044, 0.16, 0.0);
      const blade = new THREE.Mesh(flipperGeo, blackMat);
      blade.scale.set(0.38, 2.5, 0.85);
      blade.position.set(side * 0.008, -0.046, 0.0);
      blade.rotation.z = side * -0.22;
      pivot.add(blade);
      return pivot;
    };
    const leftFlipper = makeFlipper(-1);
    const rightFlipper = makeFlipper(1);
    pg.add(leftFlipper, rightFlipper);

    // Webbed feet
    const footMat = isEmperor ? beakMat : footSlateMat;
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(footGeo, footMat);
      foot.position.set(side * 0.023, 0.008, 0.016);
      foot.rotation.y = side * 0.18;
      pg.add(foot);
    }

    group.add(pg);
    penguins.push({
      group: pg,
      leftFlipper,
      rightFlipper,
      head: headPivot,
      phase: i * 0.93,
      baseX,
      baseZ,
      baseYaw,
      hopAmp: isChick ? 0.042 : 0.026 + (i % 3) * 0.008,
      waddleSpeed: 4.8 + (i % 4) * 0.75,
      turnAmp: 0.22 + (i % 3) * 0.08,
      danceStyle: (i % 3) as 0 | 1 | 2,
    });
  }

  return { group, penguins };
}

/**
 * Composite procedural DHC-6 Twin Otter ski-equipped Antarctic bush plane.
 * Iconic red/white livery used by BAS, ALE (Union Glacier), and NSF.
 * Oriented facing +Z (forward).
 */
export function buildTwinOtterModel(): TwinOtterRig {
  const root = new THREE.Group();
  root.name = 'expedition-twin-otter';

  const redPaint = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.32,
    metalness: 0.2,
  });
  const whitePaint = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.36,
    metalness: 0.14,
  });
  const steelDark = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.78,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1a2f,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
  });
  const skiMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.26,
    metalness: 0.35,
  });
  const propBladeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.65,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.5,
  });

  // Main fuselage
  const fuse = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.11, 0.36), redPaint);
  fuse.position.set(0, 0.14, 0.02);
  root.add(fuse);

  const bellyStripe = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.024, 0.34), whitePaint);
  bellyStripe.position.set(0, 0.112, 0.02);
  root.add(bellyStripe);

  // Tapered nose cone & black radome
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.13, 14), redPaint);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1.12, 1, 0.92);
  nose.position.set(0, 0.134, 0.255);
  root.add(nose);

  const radome = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), steelDark);
  radome.position.set(0, 0.128, 0.305);
  root.add(radome);

  // Cockpit glass
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.044, 0.05), glassMat);
  cockpit.position.set(0, 0.175, 0.185);
  cockpit.rotation.x = -0.35;
  root.add(cockpit);

  // Tail boom
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.058, 0.22, 12), redPaint);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 0.148, -0.255);
  root.add(boom);

  // Swept vertical fin + horizontal stabilizer
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.16, 0.095), redPaint);
  fin.position.set(0, 0.235, -0.325);
  fin.rotation.x = -0.25;
  root.add(fin);

  const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.028, 0.075), whitePaint);
  finTip.position.set(0, 0.3, -0.34);
  root.add(finTip);

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.016, 0.075), whitePaint);
  hStab.position.set(0, 0.175, -0.33);
  root.add(hStab);

  // High straight wing (classic Twin Otter STOL silhouette)
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.022, 0.135), whitePaint);
  wing.position.set(0, 0.206, 0.03);
  root.add(wing);

  const tipGeo = new THREE.BoxGeometry(0.09, 0.024, 0.138);
  const tipL = new THREE.Mesh(tipGeo, redPaint);
  tipL.position.set(-0.44, 0.206, 0.03);
  const tipR = tipL.clone();
  tipR.position.x = 0.44;
  root.add(tipL, tipR);

  // Diagonal wing struts
  const strutGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.22, 8);
  const strutL = new THREE.Mesh(strutGeo, steelDark);
  strutL.position.set(-0.155, 0.152, 0.03);
  strutL.rotation.z = -1.08;
  const strutR = strutL.clone();
  strutR.position.x = 0.155;
  strutR.rotation.z = 1.08;
  root.add(strutL, strutR);

  // Twin wing-mounted turboprop nacelles + spinning 3-blade props
  const makeEngine = (side: -1 | 1): THREE.Group => {
    const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.175, 14), redPaint);
    nac.rotation.x = Math.PI / 2;
    nac.position.set(side * 0.2, 0.186, 0.075);
    root.add(nac);

    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.045, 12), whitePaint);
    spinner.rotation.x = Math.PI / 2;
    spinner.position.set(side * 0.2, 0.186, 0.18);
    root.add(spinner);

    const prop = new THREE.Group();
    prop.position.set(side * 0.2, 0.186, 0.172);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.14, 0.008), propBladeMat);
      blade.rotation.z = (i * Math.PI * 2) / 3;
      blade.position.set(
        Math.sin((i * Math.PI * 2) / 3) * 0.06,
        Math.cos((i * Math.PI * 2) / 3) * 0.06,
        0
      );
      prop.add(blade);
    }
    root.add(prop);
    return prop;
  };
  const leftProp = makeEngine(-1);
  const rightProp = makeEngine(1);

  // Fixed triple snow-ski landing gear
  const makeSki = (x: number, y: number, z: number, len: number) => {
    const ski = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, len), skiMat);
    ski.position.set(x, y, z);
    root.add(ski);
    const skiTip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, 0.042), redPaint);
    skiTip.position.set(x, y + 0.01, z + len * 0.5 + 0.015);
    skiTip.rotation.x = -0.42;
    root.add(skiTip);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.095, 8), steelDark);
    leg.position.set(x, y + 0.048, z);
    root.add(leg);
  };
  makeSki(0, 0.018, 0.22, 0.13);
  makeSki(-0.115, 0.018, 0.01, 0.18);
  makeSki(0.115, 0.018, 0.01, 0.18);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 10), beaconMat);
  beacon.position.set(0, 0.318, -0.34);
  root.add(beacon);

  return { root, leftProp, rightProp, beacon };
}

/**
 * Lightweight pooled snow-spray / contrail particle wake behind the player's vehicle.
 */
export class VehicleWakeSystem {
  public readonly object: THREE.Points;
  private readonly count = 110;
  private readonly positions: Float32Array;
  private readonly ages: Float32Array;
  private readonly maxAge: Float32Array;
  private cursor = 0;
  private emitTimer = 0;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;

  constructor() {
    this.positions = new Float32Array(this.count * 3);
    this.ages = new Float32Array(this.count);
    this.maxAge = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3 + 1] = -99;
      this.ages[i] = 99;
      this.maxAge[i] = 1.0;
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.material = new THREE.PointsMaterial({
      color: 0xe6f4ff,
      size: 0.085,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.object = new THREE.Points(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.object.name = 'vehicle-snow-wake';
  }

  public update(
    dt: number,
    active: boolean,
    worldPos: THREE.Vector3,
    yaw: number,
    speed: number,
    isAircraft: boolean
  ): void {
    const arr = this.positions;
    for (let i = 0; i < this.count; i++) {
      this.ages[i] += dt;
      if (this.ages[i] < this.maxAge[i]) {
        arr[i * 3 + 1] += dt * (isAircraft ? 0.02 : 0.14);
      } else {
        arr[i * 3 + 1] = -99;
      }
    }

    if (active && Math.abs(speed) > 0.12) {
      this.emitTimer += dt;
      if (this.emitTimer > 0.032) {
        this.emitTimer = 0;
        const backX = -Math.sin(yaw) * (isAircraft ? 0.36 : 0.24);
        const backZ = -Math.cos(yaw) * (isAircraft ? 0.36 : 0.24);
        const sideX = Math.cos(yaw);
        const sideZ = -Math.sin(yaw);

        const offsets = isAircraft ? [-0.38, 0.38] : [-0.095, 0.095];
        for (const off of offsets) {
          const i = this.cursor;
          this.cursor = (this.cursor + 1) % this.count;
          arr[i * 3] = worldPos.x + backX + sideX * off + (Math.random() - 0.5) * 0.04;
          arr[i * 3 + 1] = worldPos.y + (isAircraft ? 0.2 : 0.04) + Math.random() * 0.03;
          arr[i * 3 + 2] = worldPos.z + backZ + sideZ * off + (Math.random() - 0.5) * 0.04;
          this.ages[i] = 0;
          this.maxAge[i] = isAircraft ? 1.35 : 0.85;
        }
      }
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
