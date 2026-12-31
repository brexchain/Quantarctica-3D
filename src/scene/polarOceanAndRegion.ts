import * as THREE from 'three';
import { sampleTerrain } from '../data/antarcticaData';
import { latLonToXZ } from '../data/polarMath';
import { fbm2D } from './hotspotShared';

export type RegionTopographyMode = 'natural' | 'relief' | 'bathymetry';

function smoothstep(e0: number, e1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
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

function compassBearingRad(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dL = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dL) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dL);
  return Math.atan2(y, x);
}

export interface RegionalProjection {
  originLat: number;
  originLon: number;
  innerClearR: number;
  /** Real Earth (lat, lon) -> scene (x, z) outside the hero inner diorama. */
  project: (lat: number, lon: number) => { x: number; z: number; distKm: number; bearingDeg: number };
  /** Scene (x, z) -> approximate real Earth (lat, lon) for sampling Antarctica data polygons. */
  unproject: (x: number, z: number) => { lat: number; lon: number; distKm: number };
}

/**
 * Radial non-linear geographic projection centered on a hotspot so the detailed hero island
 * (e.g. Deception Island) stays huge and walkable while nearby islands (40-150 km) and the
 * real Antarctic Peninsula / ice shelves (300-2,000 km) remain unmistakably distinct around it.
 */
export function createRegionalProjection(originLat: number, originLon: number, innerClearR = 104): RegionalProjection {
  // Forward mapping: sceneR = innerClearR + distKm^0.72 * 2.05
  // Inverse mapping: distKm = ((sceneR - innerClearR) / 2.05)^(1 / 0.72)
  const EXP = 0.72;
  const K = 2.05;
  const cosLat = Math.max(0.18, Math.cos((originLat * Math.PI) / 180));

  return {
    originLat,
    originLon,
    innerClearR,
    project: (lat, lon) => {
      const distKm = haversineKm(originLat, originLon, lat, lon);
      const bRad = compassBearingRad(originLat, originLon, lat, lon);
      const sceneR = innerClearR + Math.pow(Math.max(0.1, distKm), EXP) * K;
      return {
        x: Math.sin(bRad) * sceneR,
        z: -Math.cos(bRad) * sceneR,
        distKm,
        bearingDeg: ((bRad * 180) / Math.PI + 360) % 360,
      };
    },
    unproject: (x, z) => {
      const r = Math.hypot(x, z);
      const distKm = r <= innerClearR ? 0 : Math.pow((r - innerClearR) / K, 1 / EXP);
      if (distKm <= 0.01) return { lat: originLat, lon: originLon, distKm: 0 };
      const bRad = Math.atan2(x, -z);
      const dNorthKm = Math.cos(bRad) * distKm;
      const dEastKm = Math.sin(bRad) * distKm;
      const lat = THREE.MathUtils.clamp(originLat + dNorthKm / 111.32, -89.8, -50);
      const lon = originLon + dEastKm / (111.32 * cosLat);
      return { lat, lon, distKm };
    },
  };
}

/**
 * Generates a coast-depth texture baked from a local height sampler so the Polar Ocean shader
 * renders crisp shallow turquoise water and animated white surf/foam right against shorelines!
 */
export function buildCoastMaskTexture(
  sampleHeightAt: (x: number, z: number) => number,
  worldSpan: number,
  size = 256
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const half = worldSpan * 0.5;
  for (let iy = 0; iy < size; iy++) {
    const z = -half + (iy / (size - 1)) * worldSpan;
    for (let ix = 0; ix < size; ix++) {
      const x = -half + (ix / (size - 1)) * worldSpan;
      const h = sampleHeightAt(x, z);
      // R = normalized elevation around waterline (-12..+12 -> 0..255)
      const hNorm = Math.round(THREE.MathUtils.clamp((h + 12) / 24, 0, 1) * 255);
      // G = shoreline proximity (peaks near h=0..+0.8)
      const shore = Math.exp(-Math.pow(h / 1.4, 2));
      const gNorm = Math.round(shore * 255);
      const idx = (iy * size + ix) * 4;
      data[idx] = hNorm;
      data[idx + 1] = gNorm;
      data[idx + 2] = h < 0 ? Math.round(THREE.MathUtils.clamp(-h / 8, 0, 1) * 255) : 0;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export interface PolarOceanHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setAtmosphere: (
    deepHex: string,
    shallowHex: string,
    horizonHex: string,
    sunDir: THREE.Vector3,
    sunColor: string,
    fogDensity: number
  ) => void;
  setTopographyMode: (mode: RegionTopographyMode) => void;
  update: (time: number, fogDensity: number) => void;
  dispose: () => void;
}

/**
 * Photorealistic animated Southern Ocean water shader:
 * - Unmistakably deep dark-navy polar ocean contrasting crisply against snow & basalt
 * - Traveling multi-directional wave shimmer & glittering sun specular path
 * - Shallow turquoise tint + animated white surf/foam along the real coastline
 * - Seamless exponential horizon fog (zero square plane edges!)
 */
export function createPolarOceanShader(
  size: number,
  coastTex: THREE.DataTexture,
  coastSpan: number
): PolarOceanHandle {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color('#07243d') },
      uMidColor: { value: new THREE.Color('#0d3b5c') },
      uShallowColor: { value: new THREE.Color('#197c94') },
      uFoamColor: { value: new THREE.Color('#e6f4fa') },
      uFogColor: { value: new THREE.Color('#b6cadb') },
      uFogDensity: { value: 0.0012 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.42, 0.65).normalize() },
      uSunColor: { value: new THREE.Color('#fff5e0') },
      uOpacity: { value: 0.96 },
      uCoastTex: { value: coastTex },
      uCoastSpan: { value: coastSpan },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Subtle animated ocean swell
        float w = sin(wp.x * 0.045 + uTime * 1.1) * 0.14
                + cos(wp.z * 0.052 - uTime * 0.85) * 0.11
                + sin((wp.x - wp.z) * 0.025 + uTime * 0.62) * 0.08;
        wp.y += w;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uOpacity;
      uniform sampler2D uCoastTex;
      uniform float uCoastSpan;
      varying vec3 vWorldPos;

      float waveNoise(vec2 p) {
        return sin(p.x * 1.7 + sin(p.y * 1.3 + uTime * 0.7)) * 0.5
             + cos(p.y * 2.1 - sin(p.x * 1.5 - uTime * 0.6)) * 0.5;
      }

      void main() {
        vec2 wp = vWorldPos.xz;
        float dist = length(cameraPosition - vWorldPos);

        // Multi-scale animated wave normal perturbation
        vec2 uv1 = wp * 0.08 + vec2(uTime * 0.16, -uTime * 0.11);
        vec2 uv2 = wp * 0.21 + vec2(-uTime * 0.24, uTime * 0.19);
        vec2 uv3 = wp * 0.52 + vec2(uTime * 0.34, uTime * 0.27);
        float nx = waveNoise(uv1) * 0.45 + waveNoise(uv2) * 0.35 + waveNoise(uv3) * 0.2;
        float nz = waveNoise(uv1 + vec2(3.7, 1.9)) * 0.45 + waveNoise(uv2 + vec2(7.1, 4.3)) * 0.35 + waveNoise(uv3 + vec2(2.3, 8.1)) * 0.2;

        // Soften high-frequency ripple far from camera to avoid moire shimmer
        float detailFade = smoothstep(750.0, 90.0, dist);
        vec3 N = normalize(vec3(nx * (0.09 + 0.11 * detailFade), 1.0, nz * (0.09 + 0.11 * detailFade)));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // Fresnel blend: looking straight down reveals deep polar ocean; grazing reflects crisp sky
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        vec3 baseCol = mix(uDeepColor, uMidColor, 0.35 + 0.65 * clamp(nx * 0.5 + 0.5, 0.0, 1.0));

        // Large-scale ocean current streaks so zoomed-out view reads unmistakably as LIVE SEA
        float swellBand = 0.5 + 0.5 * sin(wp.x * 0.018 + wp.y * 0.012 + sin(wp.y * 0.009) * 2.5 + uTime * 0.22);
        baseCol = mix(baseCol, uMidColor * 1.18, swellBand * 0.28);

        // Sample Deception Island shoreline mask (shallow turquoise + white animated surf)
        vec2 cUv = (wp / uCoastSpan) + 0.5;
        float foam = 0.0;
        if (cUv.x > 0.01 && cUv.x < 0.99 && cUv.y > 0.01 && cUv.y < 0.99) {
          vec4 cm = texture2D(uCoastTex, cUv);
          float elevNorm = cm.r;
          float shoreProx = cm.g;
          // Shallow glacial turquoise water halo right around volcano rim & inside Port Foster
          float shallowAmt = smoothstep(0.32, 0.51, elevNorm) * smoothstep(0.62, 0.48, elevNorm);
          baseCol = mix(baseCol, uShallowColor, shallowAmt * 0.72);
          // Crisp animated surf foam ringing the shoreline
          float foamWave = 0.55 + 0.45 * sin(elevNorm * 42.0 - uTime * 2.8 + nx * 3.0);
          foam = smoothstep(0.45, 0.85, shoreProx) * foamWave * 0.82;
        }

        // Open-ocean subtle whitecap sparkle crests
        float crest = smoothstep(0.76, 0.98, nx * 0.5 + nz * 0.5 + 0.1) * detailFade * 0.16;
        foam = max(foam, crest);

        // Crisp sun specular glitter path across dark waves
        float specTight = pow(max(dot(N, H), 0.0), 190.0) * 1.85;
        float specBroad = pow(max(dot(N, H), 0.0), 22.0) * 0.26;
        vec3 skyRefl = mix(uMidColor * 1.35, uFogColor, 0.65);
        vec3 col = mix(baseCol, skyRefl, fresnel * 0.68);
        col += uSunColor * (specTight + specBroad);
        col = mix(col, uFoamColor, clamp(foam, 0.0, 0.88));

        // Exponential distance fog seamlessly matching scene horizon
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        // Keep edge softly transparent far beyond zoom range
        float edgeFade = smoothstep(uCoastSpan * 6.0, uCoastSpan * 3.5, length(wp));
        gl_FragColor = vec4(col, uOpacity * mix(0.92, 1.0, edgeFade));
      }
    `,
  });

  const geo = new THREE.PlaneGeometry(size, size, 88, 88);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = 0.0;
  mesh.renderOrder = 1;

  return {
    mesh,
    material,
    setAtmosphere: (deepHex, shallowHex, horizonHex, sunDir, sunColor, fogDensity) => {
      material.uniforms.uDeepColor.value.set(deepHex);
      material.uniforms.uMidColor.value.set(deepHex).lerp(new THREE.Color(shallowHex), 0.36);
      material.uniforms.uShallowColor.value.set(shallowHex);
      material.uniforms.uFogColor.value.set(horizonHex);
      material.uniforms.uSunDir.value.copy(sunDir).normalize();
      material.uniforms.uSunColor.value.set(sunColor);
      material.uniforms.uFogDensity.value = fogDensity;
    },
    setTopographyMode: (mode) => {
      if (mode === 'bathymetry') {
        material.uniforms.uOpacity.value = 0.28;
        material.depthWrite = false;
      } else if (mode === 'relief') {
        material.uniforms.uOpacity.value = 0.78;
        material.depthWrite = true;
      } else {
        material.uniforms.uOpacity.value = 0.96;
        material.depthWrite = true;
      }
    },
    update: (time, fogDensity) => {
      material.uniforms.uTime.value = time;
      material.uniforms.uFogDensity.value = fogDensity;
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
      coastTex.dispose();
    },
  };
}

export interface RealRegionalTerrainHandle {
  mesh: THREE.Mesh;
  sampleHeightAt: (x: number, z: number) => number;
  setTopographyMode: (mode: RegionTopographyMode, reliefScale: number) => void;
  dispose: () => void;
}

/**
 * Builds a continuous real-data Antarctic landmass heightfield around the hotspot using the
 * app's REAL coastline polygons, ice shelves, islands, and Bedmap2-style elevation model!
 * Eliminates every clone-stamped octagonal coaster island.
 */
export function buildRealRegionalTerrain(
  proj: RegionalProjection,
  worldSize = 1480,
  segs = 132
): RealRegionalTerrainHandle {
  const geo = new THREE.PlaneGeometry(worldSize, worldSize, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const baseY = new Float32Array(pos.count);
  const colorsNatural = new Float32Array(pos.count * 3);
  const colorsRelief = new Float32Array(pos.count * 3);
  const colorsBathy = new Float32Array(pos.count * 3);

  const sampleHeightAt = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    // Cleanly fade down inside hero Deception Island caldera radius so hero volcano dominates
    if (r < proj.innerClearR - 6) return -18;
    const innerFade = smoothstep(proj.innerClearR - 6, proj.innerClearR + 20, r);

    const { lat, lon } = proj.unproject(x, z);
    const [px, pz] = latLonToXZ(lat, lon);
    const t = sampleTerrain(px, pz);

    // Sculpt realistic jagged ridges & valleys from real elevation + ice-shelf data
    const nBig = fbm2D(x * 0.011 + 4.2, z * 0.011 - 2.9, 4);
    const nRidge = 1.0 - Math.abs(fbm2D(x * 0.028 - 1.5, z * 0.028 + 3.1, 3) * 2 - 1);

    let y = -12;
    if (t.isLand) {
      // Continental Antarctica & Antarctic Peninsula dramatic ridged spine!
      const elevM = Math.max(80, t.iceSurfaceM);
      const ridgeLift = Math.pow(nRidge, 1.5) * 14 * smoothstep(200, 1200, elevM);
      const coastCliff = smoothstep(-0.02, 0.25, t.coastSignedDist);
      y = (2.8 + (elevM / 2600) * 44 + (nBig - 0.5) * 8 + ridgeLift) * (0.45 + 0.55 * coastCliff);
    } else if (t.isIceShelf) {
      // Flat-topped floating ice shelf with crisp turquoise calving wall
      y = 3.2 + (t.iceSurfaceM / 120) * 2.4 + (nBig - 0.5) * 1.1;
    } else if (t.isIsland) {
      // Real irregular island chains (King George, Livingston, Anvers, South Orkneys)
      y = 3.6 + (nBig * 0.45 + Math.pow(nRidge, 1.4) * 0.85) * 16.5;
    } else {
      // Real bathymetry seabed dropping smoothly beneath water
      y = -11.5 + smoothstep(-2800, -150, t.bathymetryM) * 7.2 + (nBig - 0.5) * 2.2;
    }

    return THREE.MathUtils.lerp(-18, y, innerFade);
  };

  const cDeepSea = new THREE.Color('#09253f');
  const cRock = new THREE.Color('#343942');
  const cSlate = new THREE.Color('#4c5460');
  const cShelfEdge = new THREE.Color('#8ec8e3');
  const cSnow = new THREE.Color('#ecf3fa');
  const cGlacier = new THREE.Color('#c3dcee');

  const cRelSea = new THREE.Color('#10385c');
  const cRelShore = new THREE.Color('#1f9d6f');
  const cRelMid = new THREE.Color('#d9a441');
  const cRelHigh = new THREE.Color('#c84f31');
  const cRelPeak = new THREE.Color('#f4f7fb');
  const cContour = new THREE.Color('#0b111b');

  const cBatDeep = new THREE.Color('#071d38');
  const cBatShallow = new THREE.Color('#1ca7cc');
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const innerFade = smoothstep(proj.innerClearR - 6, proj.innerClearR + 20, r);
    const { lat, lon } = proj.unproject(x, z);
    const [px, pz] = latLonToXZ(lat, lon);
    const t = sampleTerrain(px, pz);

    const nBig = fbm2D(x * 0.011 + 4.2, z * 0.011 - 2.9, 4);
    const nRidge = 1.0 - Math.abs(fbm2D(x * 0.028 - 1.5, z * 0.028 + 3.1, 3) * 2 - 1);

    let y = -12;
    if (t.isLand) {
      const elevM = Math.max(80, t.iceSurfaceM);
      const ridgeLift = Math.pow(nRidge, 1.5) * 14 * smoothstep(200, 1200, elevM);
      const coastCliff = smoothstep(-0.02, 0.25, t.coastSignedDist);
      y = (2.8 + (elevM / 2600) * 44 + (nBig - 0.5) * 8 + ridgeLift) * (0.45 + 0.55 * coastCliff);
    } else if (t.isIceShelf) {
      y = 3.2 + (t.iceSurfaceM / 120) * 2.4 + (nBig - 0.5) * 1.1;
    } else if (t.isIsland) {
      y = 3.6 + (nBig * 0.45 + Math.pow(nRidge, 1.4) * 0.85) * 16.5;
    } else {
      y = -11.5 + smoothstep(-2800, -150, t.bathymetryM) * 7.2 + (nBig - 0.5) * 2.2;
    }
    y = THREE.MathUtils.lerp(-18, y, innerFade);
    baseY[i] = y;
    pos.setY(i, y);

    // 1) Natural realistic Antarctic coloration
    if (y < 0.2) {
      cTmp.copy(cDeepSea);
    } else if (t.isIceShelf) {
      cTmp.lerpColors(cShelfEdge, cSnow, smoothstep(0.5, 4.2, y));
    } else if (t.isIsland) {
      // Dark volcanic rock sea cliffs crowned by snow & glacier ice
      const snowAmt = smoothstep(5.2, 12.5, y + (nBig - 0.5) * 6);
      cTmp.lerpColors(cRock, cSnow, snowAmt * 0.92);
    } else {
      // Steep coastal dark rock outcrops on Peninsula transitioning to blue-white glacial ice
      const rockAmt = smoothstep(10, 2.5, y) * (0.45 + nRidge * 0.45);
      cTmp.lerpColors(cGlacier, cSnow, smoothstep(6, 26, y));
      cTmp.lerp(cSlate, rockAmt * 0.72);
    }
    colorsNatural[i * 3] = cTmp.r;
    colorsNatural[i * 3 + 1] = cTmp.g;
    colorsNatural[i * 3 + 2] = cTmp.b;

    // 2) Relief hypsometric contour ramp
    if (y < 0) {
      cTmp.copy(cRelSea).lerp(new THREE.Color('#1d6f8a'), smoothstep(-12, 0, y));
    } else if (y < 8) {
      cTmp.lerpColors(cRelShore, cRelMid, smoothstep(0, 8, y));
    } else if (y < 22) {
      cTmp.lerpColors(cRelMid, cRelHigh, smoothstep(8, 22, y));
    } else {
      cTmp.lerpColors(cRelHigh, cRelPeak, smoothstep(22, 42, y));
    }
    const band = Math.abs((((y / 4.0) % 1) + 1) % 1 - 0.5);
    if (band < 0.055 && y > -6) cTmp.lerp(cContour, 0.55);
    colorsRelief[i * 3] = cTmp.r;
    colorsRelief[i * 3 + 1] = cTmp.g;
    colorsRelief[i * 3 + 2] = cTmp.b;

    // 3) Bathymetry seabed shading
    if (y < 0) {
      cTmp.lerpColors(cBatDeep, cBatShallow, smoothstep(-14, 0, y));
      const bBand = Math.abs((((y / 2.2) % 1) + 1) % 1 - 0.5);
      if (bBand < 0.07) cTmp.lerp(new THREE.Color('#e0f2fe'), 0.36);
    } else {
      cTmp.lerpColors(cSlate, cSnow, smoothstep(0, 32, y));
    }
    colorsBathy[i * 3] = cTmp.r;
    colorsBathy[i * 3 + 1] = cTmp.g;
    colorsBathy[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colorsNatural.slice(), 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;

  return {
    mesh,
    sampleHeightAt,
    setTopographyMode: (mode, reliefScale) => {
      const cAttr = geo.attributes.color as THREE.BufferAttribute;
      const src = mode === 'relief' ? colorsRelief : mode === 'bathymetry' ? colorsBathy : colorsNatural;
      (cAttr.array as Float32Array).set(src);
      cAttr.needsUpdate = true;

      const pAttr = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pAttr.count; i++) {
        const b = baseY[i];
        pAttr.setY(i, b >= 0 ? b * reliefScale : b);
      }
      pAttr.needsUpdate = true;
      geo.computeVertexNormals();
      mat.roughness = mode === 'relief' ? 0.78 : mode === 'bathymetry' ? 0.68 : 0.86;
      mat.needsUpdate = true;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
