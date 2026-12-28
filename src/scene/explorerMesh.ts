import * as THREE from 'three';

export interface SculptedExplorerRig {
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
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  legWing: THREE.Mesh;
  leftPole: THREE.Group;
  rightPole: THREE.Group;
  leftSkiTipPos: THREE.Object3D;
  rightSkiTipPos: THREE.Object3D;
}

/**
 * Create a contoured curved extruded triangle-mesh racing ski with rockered tip & tail.
 */
function createRacingSkiGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Side-view silhouette of a 1.8m twin-tip alpine ski
  shape.moveTo(-0.82, 0.04);
  shape.quadraticCurveTo(-0.72, 0.0, -0.58, 0.0);
  shape.lineTo(0.62, 0.0);
  shape.quadraticCurveTo(0.84, 0.015, 0.96, 0.14);
  shape.lineTo(0.93, 0.17);
  shape.quadraticCurveTo(0.79, 0.055, 0.60, 0.036);
  shape.lineTo(-0.56, 0.036);
  shape.quadraticCurveTo(-0.71, 0.038, -0.80, 0.07);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.125,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Rotate so length is along +Z, thickness vertical +Y, width centered on X
  geo.rotateY(-Math.PI * 0.5);
  geo.translate(0.0625, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted anatomical parka torso triangle mesh via LatheGeometry + subtle chest/back flattening.
 */
function createSculptedTorsoGeometry(): THREE.LatheGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.02),
    new THREE.Vector2(0.16, 0.0), // hip/waist hem
    new THREE.Vector2(0.185, 0.12), // lower parka flare
    new THREE.Vector2(0.165, 0.25), // athletic waist taper
    new THREE.Vector2(0.215, 0.44), // broad chest / deltoid ribcage
    new THREE.Vector2(0.225, 0.54), // shoulders
    new THREE.Vector2(0.14, 0.61), // fur collar base
    new THREE.Vector2(0.08, 0.63), // neck socket
  ];
  const geo = new THREE.LatheGeometry(profile, 18);
  // Anatomically compress front-to-back depth so chest looks human, not cylindrical
  geo.scale(1.08, 1.0, 0.72);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured anatomical limb segment triangle mesh (thigh / calf / upper arm).
 */
function createSculptedLimbGeometry(
  topR: number,
  midR: number,
  botR: number,
  len: number
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -len),
    new THREE.Vector2(botR, -len * 0.92),
    new THREE.Vector2(botR * 1.04, -len * 0.65),
    new THREE.Vector2(midR, -len * 0.42),
    new THREE.Vector2(topR, -len * 0.12),
    new THREE.Vector2(topR * 0.75, 0),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted aerodynamic alpine ski helmet + rear spoiler shell.
 */
function createAeroHelmetGeometry(): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.09),
    new THREE.Vector2(0.13, -0.07),
    new THREE.Vector2(0.162, -0.01),
    new THREE.Vector2(0.158, 0.07),
    new THREE.Vector2(0.12, 0.135),
    new THREE.Vector2(0.055, 0.165),
    new THREE.Vector2(0.005, 0.17),
  ];
  const geo = new THREE.LatheGeometry(profile, 18);
  geo.scale(0.95, 1.0, 1.15); // elongated front-to-back aero teardrop
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted curved ski goggle visor extruded to wrap across the front of the helmet.
 */
function createCurvedVisorGeometry(): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(
    0.162,
    0.156,
    0.095,
    18,
    1,
    true,
    -Math.PI * 0.36,
    Math.PI * 0.72
  );
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a sculpted multi-ribbed airfoil wingsuit delta panel per side.
 */
function createWingsuitPanelGroup(
  side: -1 | 1,
  fabricMat: THREE.Material,
  trimMat: THREE.Material,
  ribMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const grp = new THREE.Group();

  // Multi-triangle cambered airfoil membrane (8 triangles per wing for sleek camber & shading)
  const positions = new Float32Array([
    // Shoulder root -> inner mid -> outer wingtip -> hip trailing root
    0.04 * side, 0.50, 0.02,      // 0: shoulder front
    0.54 * side, 0.44, -0.01,     // 1: elbow leading edge
    1.04 * side, 0.32, -0.08,     // 2: wrist wingtip
    0.48 * side, 0.08, -0.05,     // 3: mid trailing edge
    0.12 * side, -0.14, -0.02,    // 4: hip trailing corner
    0.06 * side, 0.22, 0.03,      // 5: mid-torso camber crest
  ]);
  const indices = [
    0, 5, 1,
    5, 3, 1,
    1, 3, 2,
    5, 4, 3,
    0, 4, 5,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(side > 0 ? indices : [...indices].reverse());
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, fabricMat);
  mesh.castShadow = true;
  grp.add(mesh);

  // Leading-edge pressurized ram-air intake rib & neon expedition trim stripe
  const leadPts = [
    new THREE.Vector3(0.06 * side, 0.50, 0.025),
    new THREE.Vector3(0.54 * side, 0.44, -0.005),
    new THREE.Vector3(1.04 * side, 0.32, -0.075),
  ];
  const leadCurve = new THREE.CatmullRomCurve3(leadPts);
  const leadGeo = new THREE.TubeGeometry(leadCurve, 12, 0.024, 7, false);
  const leadMesh = new THREE.Mesh(leadGeo, trimMat);
  grp.add(leadMesh);

  // Internal airfoil ribs
  const ribGeo = new THREE.CylinderGeometry(0.009, 0.007, 0.56, 6);
  const rib1 = new THREE.Mesh(ribGeo, ribMat);
  rib1.position.set(0.50 * side, 0.27, -0.03);
  rib1.rotation.z = side * -0.18;
  grp.add(rib1);

  disposables.push(geo, leadGeo, ribGeo);
  return grp;
}

/**
 * Full 1:1 High-Detail Sculpted Triangle-Mesh Explorer Rig (Skier + Deployable Airfoil Wingsuit).
 */
export function buildSculptedExplorerRig(
  disposables: Array<{ dispose: () => void }>
): SculptedExplorerRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const parkaOrange = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.44,
    metalness: 0.08,
  });
  const slateSuit = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.58,
    metalness: 0.12,
  });
  const furCollarMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.92,
    metalness: 0.0,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.32,
  });
  const skiDeckMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    roughness: 0.22,
    metalness: 0.35,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.2,
    metalness: 0.22,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0369a1,
    emissiveIntensity: 0.45,
    metalness: 0.9,
    roughness: 0.06,
    clearcoat: 1.0,
    side: THREE.DoubleSide,
  });
  const wingFabricMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x0284c7,
    emissiveIntensity: 0.28,
    roughness: 0.42,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const wingTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.32,
    metalness: 0.72,
  });

  disposables.push(
    parkaOrange,
    slateSuit,
    furCollarMat,
    bootMat,
    skiDeckMat,
    helmetMat,
    visorMat,
    wingFabricMat,
    wingTrimMat,
    carbonMat
  );

  // Shared Geometries
  const torsoGeo = createSculptedTorsoGeometry();
  const thighGeo = createSculptedLimbGeometry(0.115, 0.1, 0.078, 0.42);
  const calfGeo = createSculptedLimbGeometry(0.082, 0.078, 0.068, 0.40);
  const upperArmGeo = createSculptedLimbGeometry(0.082, 0.072, 0.062, 0.32);
  const forearmGeo = createSculptedLimbGeometry(0.062, 0.056, 0.048, 0.28);
  const bootGeo = new THREE.BoxGeometry(0.12, 0.15, 0.29);
  const skiGeo = createRacingSkiGeometry();
  const helmetGeo = createAeroHelmetGeometry();
  const visorGeo = createCurvedVisorGeometry();
  const collarGeo = new THREE.TorusGeometry(0.14, 0.036, 8, 16);
  const gloveGeo = new THREE.SphereGeometry(0.054, 10, 8);
  const chestHarGeo = new THREE.BoxGeometry(0.32, 0.12, 0.28);
  const poleShaftGeo = new THREE.CylinderGeometry(0.012, 0.01, 1.18, 6);
  const poleBasketGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.012, 8);

  disposables.push(
    torsoGeo,
    thighGeo,
    calfGeo,
    upperArmGeo,
    forearmGeo,
    bootGeo,
    skiGeo,
    helmetGeo,
    visorGeo,
    collarGeo,
    gloveGeo,
    chestHarGeo,
    poleShaftGeo,
    poleBasketGeo
  );

  // Articulated Legs + Bent Knees + Boots + Racing Skis
  const makeLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group; tipPos: THREE.Object3D } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.17, 0.88, 0);

    const thigh = new THREE.Mesh(thighGeo, slateSuit);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.41, 0.03);
    hip.add(knee);

    const calf = new THREE.Mesh(calfGeo, slateSuit);
    calf.castShadow = true;
    knee.add(calf);

    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -0.40, 0.04);
    boot.castShadow = true;
    knee.add(boot);

    const ski = new THREE.Mesh(skiGeo, skiDeckMat);
    ski.position.set(0, -0.47, 0.02);
    ski.castShadow = true;
    knee.add(ski);

    const tipPos = new THREE.Object3D();
    tipPos.position.set(0, -0.44, -0.78);
    knee.add(tipPos);

    return { hip, knee, tipPos };
  };

  const lLeg = makeLeg(-1);
  const rLeg = makeLeg(1);
  bodyPivot.add(lLeg.hip, rLeg.hip);

  // Leg Wingsuit Membrane (cambered triangle fan between ankles & thighs)
  const legWingGeo = new THREE.BufferGeometry();
  legWingGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        -0.16, 0.82, -0.02,
        0.16, 0.82, -0.02,
        0.0, 0.80, -0.06,
        -0.14, 0.16, -0.03,
        0.14, 0.16, -0.03,
        0.0, 0.14, -0.05,
      ]),
      3
    )
  );
  legWingGeo.setIndex([0, 2, 3, 2, 5, 3, 2, 1, 5, 1, 4, 5]);
  legWingGeo.computeVertexNormals();
  const legWing = new THREE.Mesh(legWingGeo, wingFabricMat);
  legWing.visible = false;
  bodyPivot.add(legWing);
  disposables.push(legWingGeo);

  // Sculpted Torso, Fur Hood Collar, Harness & Expedition Telemetry Pack
  const torso = new THREE.Group();
  torso.position.set(0, 0.86, 0);

  const torsoMesh = new THREE.Mesh(torsoGeo, parkaOrange);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  const chestHarness = new THREE.Mesh(chestHarGeo, slateSuit);
  chestHarness.position.set(0, 0.34, 0.02);
  torso.add(chestHarness);

  const collar = new THREE.Mesh(collarGeo, furCollarMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0.60, 0.01);
  torso.add(collar);

  // Sculpted Aero Pack + Twin Radio Telemetry Antennas
  const packGeo = new THREE.BoxGeometry(0.28, 0.42, 0.16);
  const pack = new THREE.Mesh(packGeo, slateSuit);
  pack.position.set(0, 0.35, -0.17);
  torso.add(pack);

  const finGeo = new THREE.ConeGeometry(0.06, 0.24, 6);
  const fin = new THREE.Mesh(finGeo, wingTrimMat);
  fin.rotation.x = -Math.PI * 0.38;
  fin.position.set(0, 0.53, -0.24);
  torso.add(fin);

  const antGeo = new THREE.CylinderGeometry(0.008, 0.01, 0.45, 6);
  const ant = new THREE.Mesh(antGeo, carbonMat);
  ant.position.set(0.09, 0.66, -0.20);
  torso.add(ant);
  disposables.push(packGeo, finGeo, antGeo);

  bodyPivot.add(torso);

  // Head + Aero Helmet + Curved Iridescent Visor
  const head = new THREE.Group();
  head.position.set(0, 0.70, 0.02);

  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.castShadow = true;
  head.add(helmet);

  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.01, 0.025);
  head.add(visor);
  torso.add(head);

  // Articulated Arms + Forearms + Gloves + Ski Poles + Wingsuit Panels
  const makeArm = (side: -1 | 1): { arm: THREE.Group; pole: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.23, 0.52, 0);

    const upper = new THREE.Mesh(upperArmGeo, parkaOrange);
    upper.castShadow = true;
    arm.add(upper);

    const forearm = new THREE.Mesh(forearmGeo, slateSuit);
    forearm.position.set(0, -0.31, 0.02);
    forearm.rotation.x = -0.45;
    arm.add(forearm);

    const glove = new THREE.Mesh(gloveGeo, wingTrimMat);
    glove.position.set(0, -0.44, 0.14);
    arm.add(glove);

    const pole = new THREE.Group();
    pole.position.set(0, -0.44, 0.14);
    const shaft = new THREE.Mesh(poleShaftGeo, carbonMat);
    shaft.rotation.x = Math.PI * 0.42;
    shaft.position.set(0, -0.1, -0.46);
    pole.add(shaft);
    const basket = new THREE.Mesh(poleBasketGeo, parkaOrange);
    basket.position.set(0, -0.25, -0.96);
    basket.rotation.x = Math.PI * 0.42;
    pole.add(basket);
    arm.add(pole);

    torso.add(arm);
    return { arm, pole };
  };

  const lArm = makeArm(-1);
  const rArm = makeArm(1);

  const leftWing = createWingsuitPanelGroup(-1, wingFabricMat, wingTrimMat, carbonMat, disposables);
  const rightWing = createWingsuitPanelGroup(1, wingFabricMat, wingTrimMat, carbonMat, disposables);
  leftWing.visible = false;
  rightWing.visible = false;
  torso.add(leftWing, rightWing);

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm: lArm.arm,
    rightArm: rArm.arm,
    leftLeg: lLeg.hip,
    rightLeg: rLeg.hip,
    leftKnee: lLeg.knee,
    rightKnee: rLeg.knee,
    leftWing,
    rightWing,
    legWing,
    leftPole: lArm.pole,
    rightPole: rArm.pole,
    leftSkiTipPos: lLeg.tipPos,
    rightSkiTipPos: rLeg.tipPos,
  };
}

/**
 * High-detail Sculpted Triangle-Mesh Polar Explorer NPC Marker for Globe / Sphere views.
 * Replaces the basic cylinder/capsule figure with contoured parks, skis/boots, fur collar, and beacon.
 */
export function buildSculptedNpcExplorerMesh(
  scale = 1,
  includeBeaconPole = true
): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.16 });
  const parkaMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.08 });
  const furMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.2 });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    metalness: 0.88,
    roughness: 0.08,
  });

  const fig = new THREE.Group();
  fig.scale.setScalar(scale * 0.24);

  const torsoGeo = createSculptedTorsoGeometry();
  const legGeo = createSculptedLimbGeometry(0.105, 0.088, 0.068, 0.72);
  const armGeo = createSculptedLimbGeometry(0.072, 0.06, 0.048, 0.54);
  const helmetGeo = createAeroHelmetGeometry();
  const visorGeo = createCurvedVisorGeometry();
  const skiGeo = createRacingSkiGeometry();

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, darkMat);
    leg.position.set(side * 0.13, 0.76, 0);
    fig.add(leg);

    const ski = new THREE.Mesh(skiGeo, parkaMat);
    ski.position.set(side * 0.14, 0.04, 0);
    fig.add(ski);

    const arm = new THREE.Mesh(armGeo, parkaMat);
    arm.position.set(side * 0.23, 1.34, 0);
    arm.rotation.z = side * 0.18;
    fig.add(arm);
  }

  const torso = new THREE.Mesh(torsoGeo, parkaMat);
  torso.position.y = 0.78;
  fig.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 16), furMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 1.38, 0.01);
  fig.add(collar);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.15), trimMat);
  pack.position.set(0, 1.12, -0.16);
  fig.add(pack);

  const helmet = new THREE.Mesh(helmetGeo, furMat);
  helmet.position.set(0, 1.50, 0.02);
  fig.add(helmet);

  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 1.51, 0.04);
  fig.add(visor);

  if (includeBeaconPole) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.65, 8), trimMat);
    pole.position.set(0.32, 1.15, -0.14);
    fig.add(pole);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    beacon.position.set(0.32, 2.02, -0.14);
    fig.add(beacon);
  }

  g.add(fig);
  return g;
}
