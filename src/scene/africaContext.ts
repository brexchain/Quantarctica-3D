import * as THREE from 'three';
import { R_DISC, latLonToXZ, latLonToXZUnclamped } from '../data/polarMath';

export interface AfricaLabelDef {
  id: string;
  text: string;
  lat: number;
  lon: number;
  tier: 'africa-country' | 'africa-city' | 'africa-ocean' | 'rim-cue';
  elevY?: number;
}

export const AFRICA_LABELS: AfricaLabelDef[] = [
  { id: 'af-sa', text: 'SOUTH AFRICA', lat: -29.2, lon: 24.4, tier: 'africa-country', elevY: 0.42 },
  { id: 'af-ct', text: 'Cape Town · 33.9°S', lat: -33.92, lon: 18.42, tier: 'africa-city', elevY: 0.56 },
  { id: 'af-agulhas', text: 'Cape Agulhas · 34.8°S', lat: -35.85, lon: 20.4, tier: 'africa-ocean', elevY: 0.25 },
  { id: 'af-dbn', text: 'Durban', lat: -29.85, lon: 31.02, tier: 'africa-city', elevY: 0.48 },
  { id: 'af-nam', text: 'NAMIBIA', lat: -23.0, lon: 17.5, tier: 'africa-country', elevY: 0.36 },
  { id: 'af-mad', text: 'MADAGASCAR', lat: -22.5, lon: 46.8, tier: 'africa-country', elevY: 0.36 },
  { id: 'af-corridor', text: 'Cape Town → SANAE IV / Troll (~4,400 km)', lat: -46.2, lon: 13.5, tier: 'africa-ocean', elevY: 0.32 },
  { id: 'af-indian', text: 'INDIAN OCEAN', lat: -39.0, lon: 48.0, tier: 'africa-ocean', elevY: 0.14 },
  { id: 'af-atlantic', text: 'SOUTH ATLANTIC', lat: -39.5, lon: -6.0, tier: 'africa-ocean', elevY: 0.14 },
  { id: 'rim-samerica', text: '← South America (Ushuaia)', lat: -49.5, lon: -66.0, tier: 'rim-cue', elevY: 0.22 },
  { id: 'rim-aus', text: 'Australia / NZ →', lat: -49.5, lon: 152.0, tier: 'rim-cue', elevY: 0.22 },
];

/** Southern Africa outline from 20°S southward in clockwise geographic order */
const SOUTHERN_AFRICA_LATLON: Array<[number, number]> = [
  [-20.0, 13.0],
  [-21.8, 14.0],
  [-22.9, 14.5],
  [-24.8, 14.8],
  [-26.6, 15.1],
  [-28.6, 16.4],
  [-30.3, 17.3],
  [-32.4, 18.2],
  [-33.0, 17.9],
  [-33.92, 18.37],
  [-34.36, 18.47],
  [-34.12, 18.88],
  [-34.83, 20.0],
  [-34.42, 21.4],
  [-34.18, 22.15],
  [-34.05, 23.05],
  [-34.0, 24.9],
  [-33.96, 25.62],
  [-33.65, 26.8],
  [-33.02, 27.9],
  [-31.65, 29.55],
  [-29.85, 31.02],
  [-28.75, 32.1],
  [-27.0, 32.88],
  [-25.97, 32.6],
  [-24.85, 34.85],
  [-23.8, 35.5],
  [-21.9, 35.4],
  [-20.0, 34.9],
  [-20.0, 28.0],
  [-20.0, 20.5],
];

/** South Africa northern border polyline (Orange River -> Kalahari -> Limpopo -> Kosi Bay) */
const SA_BORDER_LATLON: Array<[number, number]> = [
  [-28.6, 16.45],
  [-28.9, 18.2],
  [-28.45, 20.0],
  [-26.8, 20.0],
  [-25.9, 22.8],
  [-25.7, 25.6],
  [-23.6, 27.2],
  [-22.2, 29.4],
  [-22.4, 31.3],
  [-24.8, 32.0],
  [-26.85, 32.1],
  [-26.88, 32.88],
];

/** Southern Madagascar outline (south of 20°S) */
const MADAGASCAR_LATLON: Array<[number, number]> = [
  [-20.0, 44.3],
  [-21.4, 43.9],
  [-23.3, 43.65],
  [-25.0, 44.0],
  [-25.6, 45.15],
  [-25.02, 47.0],
  [-23.6, 47.55],
  [-22.0, 48.05],
  [-20.0, 48.85],
];

/** Generate crisp procedural sandstone/plateau/coastal canvas texture for Southern Africa */
function createAfricaSurfaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich cartographic terrain gradient: warm Karoo/Kalahari interior to temperate southern coast
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.65, 20, size * 0.5, size * 0.5, size * 0.7);
    grad.addColorStop(0.0, '#6a7450'); // Fynbos & coastal belt
    grad.addColorStop(0.32, '#8b7352'); // Karoo plateau
    grad.addColorStop(0.68, '#9a7a55'); // Kalahari & bushveld
    grad.addColorStop(1.0, '#725d47'); // Northern rim
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle elevation contour hatching & mineral variation
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 4 + rand() * 24;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(214, 178, 126, 0.08)' : 'rgba(56, 68, 48, 0.09)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine cartographic grid lines
    ctx.strokeStyle = 'rgba(255, 240, 210, 0.08)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= size; g += 48) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function buildExtrudedLandmass(
  latLons: Array<[number, number]>,
  depth: number,
  material: THREE.Material
): { mesh: THREE.Mesh; outline: THREE.Line } {
  // THREE.Shape lives in XY; after rotation.x = -PI/2, shape (x, y) maps to world (x, 0, -y).
  // So pass (x, -z) into Shape so world coordinates match (x, y, z) exactly!
  const shape = new THREE.Shape();
  const outlinePts: THREE.Vector3[] = [];
  latLons.forEach(([lat, lon], idx) => {
    const [x, z] = latLonToXZUnclamped(lat, lon);
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
    outlinePts.push(new THREE.Vector3(x, depth + 0.04, z));
  });
  shape.closePath();
  outlinePts.push(outlinePts[0].clone());

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);

  // Normalize UVs smoothly across the landmass bounding box
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const spanX = Math.max(1e-3, bb.max.x - bb.min.x);
  const spanZ = Math.max(1e-3, bb.max.z - bb.min.z);
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const pz = posAttr.getZ(i);
    uvAttr.setXY(i, (px - bb.min.x) / spanX, (pz - bb.min.z) / spanZ);
  }
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;

  const outlineGeo = new THREE.BufferGeometry().setFromPoints(outlinePts);
  const outlineMat = new THREE.LineBasicMaterial({
    color: 0xe6c894,
    transparent: true,
    opacity: 0.72,
  });
  const outline = new THREE.Line(outlineGeo, outlineMat);
  return { mesh, outline };
}

function buildCityBeacon(lat: number, lon: number, colorHex: number): THREE.Group {
  const [x, z] = latLonToXZUnclamped(lat, lon);
  const g = new THREE.Group();
  g.position.set(x, 0.24, z);

  // Composite 3-part harbor beacon (plinth, tower shaft, glowing lantern head)
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.08, 16),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.55, metalness: 0.6 })
  );
  plinth.position.y = 0.04;
  g.add(plinth);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.055, 0.28, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.15 })
  );
  shaft.position.y = 0.2;
  g.add(shaft);

  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 16, 12),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  lantern.position.y = 0.36;
  g.add(lantern);

  return g;
}

export function buildAfricaContextGroup(maxAnisotropy: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'southern-africa-orientation-layer';

  // 1. Subtle outer ocean reference disc apron (50°S -> 20°S)
  const [, outerZ] = latLonToXZUnclamped(-20.0, 0);
  const outerR = Math.abs(outerZ) + 0.6;
  const apronGeo = new THREE.RingGeometry(R_DISC + 1.88, outerR, 128, 1);
  const apronMat = new THREE.MeshBasicMaterial({
    color: 0x0b1a2e,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.y = -0.02;
  group.add(apronMesh);

  // 2. Context latitude rings (-50°, -40°, -30°, -20°)
  const latRingMat = new THREE.LineBasicMaterial({
    color: 0x4b779e,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  for (const lat of [-50, -40, -30, -20]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 144; i++) {
      const lon = (i / 144) * 360 - 180;
      const [x, z] = latLonToXZUnclamped(lat, lon);
      pts.push(new THREE.Vector3(x, 0.0, z));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), latRingMat));
  }

  // Subtle meridian sightlines from bezel edge outward every 30°
  const merMat = new THREE.LineBasicMaterial({
    color: 0x4b779e,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  for (let lon = 0; lon < 360; lon += 30) {
    const [ax, az] = latLonToXZUnclamped(-51.0, lon);
    const [bx, bz] = latLonToXZUnclamped(-20.0, lon);
    group.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(ax, 0.0, az),
          new THREE.Vector3(bx, 0.0, bz),
        ]),
        merMat
      )
    );
  }

  // 3. Southern Africa extruded continental relief
  const landTex = createAfricaSurfaceTexture(maxAnisotropy);
  const landMat = new THREE.MeshStandardMaterial({
    map: landTex,
    roughness: 0.78,
    metalness: 0.08,
  });
  const africa = buildExtrudedLandmass(SOUTHERN_AFRICA_LATLON, 0.22, landMat);
  africa.mesh.name = 'southern-africa-land';
  group.add(africa.mesh);
  group.add(africa.outline);

  // Subtle raised Drakensberg escarpment ridge in eastern South Africa
  const [drX, drZ] = latLonToXZUnclamped(-29.2, 29.2);
  const drakensberg = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 0.42, 7),
    new THREE.MeshStandardMaterial({ color: 0x7c6a56, roughness: 0.88, metalness: 0.05 })
  );
  drakensberg.position.set(drX, 0.36, drZ);
  drakensberg.scale.set(0.85, 0.7, 1.85);
  drakensberg.rotation.y = 0.38;
  group.add(drakensberg);

  // South Africa border line
  const borderPts = SA_BORDER_LATLON.map(([lat, lon]) => {
    const [x, z] = latLonToXZUnclamped(lat, lon);
    return new THREE.Vector3(x, 0.295, z);
  });
  group.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(borderPts),
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.82 })
    )
  );

  // 4. Madagascar silhouette for instant geographic recognition
  const madagascarMat = new THREE.MeshStandardMaterial({
    map: landTex,
    color: 0xd9c7ad,
    roughness: 0.82,
    metalness: 0.06,
  });
  const madagascar = buildExtrudedLandmass(MADAGASCAR_LATLON, 0.18, madagascarMat);
  madagascar.mesh.name = 'madagascar-land';
  group.add(madagascar.mesh);
  group.add(madagascar.outline);

  // 5. Cape Town & Durban beacons
  group.add(buildCityBeacon(-33.92, 18.42, 0xfbbf24)); // Cape Town
  group.add(buildCityBeacon(-29.85, 31.02, 0x38bdf8)); // Durban

  // 6. Cape Town -> Antarctic gateway arcs (SANAE IV, Troll, Novolazarevskaya/Maitri)
  const gateways: Array<[number, number, number]> = [
    [-71.67, -2.84, 0xfbbf24], // SANAE IV (South Africa)
    [-72.01, 2.53, 0x38bdf8], // Troll (DROMLAN hub)
    [-70.77, 11.83, 0x34d399], // Novo / Maitri
  ];
  const [ctX, ctZ] = latLonToXZUnclamped(-33.92, 18.42);
  for (const [tLat, tLon, hex] of gateways) {
    const [ax, az] = latLonToXZ(tLat, tLon);
    const start = new THREE.Vector3(ctX, 0.34, ctZ);
    const end = new THREE.Vector3(ax, 0.28, az);
    const mid = start.clone().lerp(end, 0.5);
    mid.y = 1.65;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
    const lineMat = new THREE.LineDashedMaterial({
      color: hex,
      dashSize: 0.32,
      gapSize: 0.18,
      transparent: true,
      opacity: 0.72,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    line.computeLineDistances();
    group.add(line);
  }

  return group;
}

/**
 * Polar Disc Solar Terminator & Sun/Moon Azimuth Indicator.
 * Projects the real solar day/night hemisphere directly onto the circular polar map
 * so users can watch 24-hour polar daylight (Dec) vs polar night (Jun).
 */
export interface PolarTerminatorRig {
  group: THREE.Group;
  overlayMat: THREE.ShaderMaterial;
  sunMarker: THREE.Group;
  moonMarker: THREE.Group;
  update: (declinationDeg: number, subsolarLonDeg: number, moonPhaseRad: number, moonSubLatDeg: number) => void;
  dispose: () => void;
}

export function buildPolarTerminatorRig(): PolarTerminatorRig {
  const group = new THREE.Group();
  group.name = 'polar-solar-terminator';

  const overlayGeo = new THREE.CircleGeometry(R_DISC - 0.01, 128);
  const overlayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uDeclinationRad: { value: -23.44 * (Math.PI / 180) },
      uSubsolarLonRad: { value: 0 },
      uOpacity: { value: 0.68 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vXZ;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vXZ = worldPos.xz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDeclinationRad;
      uniform float uSubsolarLonRad;
      uniform float uOpacity;
      varying vec2 vXZ;

      const float R_DISC = 10.0;
      const float TAN_MAX = 0.3249197; // tan(18 deg)

      void main() {
        float r = length(vXZ);
        if (r > R_DISC) discard;
        // Exact inverse South Polar Stereographic to get lat/lon
        float scale = R_DISC / TAN_MAX;
        float colat = 2.0 * atan(r / scale);
        float lat = -1.57079632679 + colat;
        float lon = atan(vXZ.x, -vXZ.y);

        float ha = lon - uSubsolarLonRad;
        float sinElev = sin(lat) * sin(uDeclinationRad) + cos(lat) * cos(uDeclinationRad) * cos(ha);

        // Smooth terminator band: civil twilight around 0 to -6° (~sin -0.104)
        float nightMask = smoothstep(0.06, -0.16, sinElev);
        float twilightBand = exp(-pow((sinElev + 0.03) / 0.085, 2.0));

        vec3 shadowCol = vec3(0.015, 0.035, 0.095);
        vec3 twilightCol = vec3(0.95, 0.56, 0.26);

        vec3 col = mix(shadowCol, twilightCol, twilightBand * 0.58);
        float alpha = clamp(nightMask * uOpacity + twilightBand * 0.22, 0.0, 0.72);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const overlayMesh = new THREE.Mesh(overlayGeo, overlayMat);
  overlayMesh.rotation.x = -Math.PI / 2;
  overlayMesh.position.y = 1.05;
  overlayMesh.renderOrder = 10;
  group.add(overlayMesh);

  // Sun bezel beacon
  const sunMarker = new THREE.Group();
  const sunCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd166 })
  );
  sunMarker.add(sunCore);
  const sunHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.68, 32),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
  );
  sunHalo.rotation.x = -Math.PI / 2;
  sunMarker.add(sunHalo);
  const rayLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 1.45),
    ]),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.7 })
  );
  sunMarker.add(rayLine);
  group.add(sunMarker);

  // Moon bezel beacon
  const moonMarker = new THREE.Group();
  const moonOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 20, 14),
    new THREE.MeshStandardMaterial({ color: 0xdbeafe, emissive: 0x60a5fa, emissiveIntensity: 0.35, roughness: 0.85 })
  );
  moonMarker.add(moonOrb);
  group.add(moonMarker);

  const update = (
    declinationDeg: number,
    subsolarLonDeg: number,
    moonPhaseRad: number,
    moonSubLatDeg: number
  ) => {
    const decRad = (declinationDeg * Math.PI) / 180;
    const lonRad = (subsolarLonDeg * Math.PI) / 180;
    overlayMat.uniforms.uDeclinationRad.value = decRad;
    overlayMat.uniforms.uSubsolarLonRad.value = lonRad;

    const sunOrbitR = R_DISC + 2.45;
    sunMarker.position.set(
      Math.sin(lonRad) * sunOrbitR,
      1.1 + (-declinationDeg / 23.44) * 1.15,
      -Math.cos(lonRad) * sunOrbitR
    );
    sunMarker.lookAt(0, 0.5, 0);

    const moonLonRad = lonRad + moonPhaseRad;
    const moonR = R_DISC + 2.15;
    moonMarker.position.set(
      Math.sin(moonLonRad) * moonR,
      1.0 + (-moonSubLatDeg / 25) * 0.95,
      -Math.cos(moonLonRad) * moonR
    );
  };

  const dispose = () => {
    overlayGeo.dispose();
    overlayMat.dispose();
  };

  return { group, overlayMat, sunMarker, moonMarker, update, dispose };
}
