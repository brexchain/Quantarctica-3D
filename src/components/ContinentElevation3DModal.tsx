import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Mountain, RotateCcw, Snowflake, X } from 'lucide-react';
import {
  CONTINENT_ELEVATIONS,
  type ContinentElevationEntry,
  type ElevationCompareMode,
} from '../data/continentElevationData';

interface ContinentElevation3DModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: ElevationCompareMode;
}

interface LabelProj {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

const COMPARE_MODES: Array<{ id: ElevationCompareMode; label: string; hint: string }> = [
  { id: 'average', label: 'Average Height', hint: 'Why Antarctica (#1) towers over Australia' },
  { id: 'peak', label: 'Highest Peak', hint: 'Everest vs Aconcagua vs Vinson vs Kosciuszko' },
  { id: 'ice-dome', label: 'Ice Dome vs Bedrock', hint: 'Antarctica & Greenland ice sheet cutaway' },
];

function createExtrudedContinentShape(entry: ContinentElevationEntry, scale = 0.85): THREE.Shape {
  const s = new THREE.Shape();
  entry.shapeXZ.forEach(([x, z], i) => {
    const px = x * scale;
    const py = -z * scale;
    if (i === 0) s.moveTo(px, py);
    else s.lineTo(px, py);
  });
  s.closePath();
  return s;
}

export function ContinentElevation3DModal({
  open,
  onClose,
  initialMode = 'average',
}: ContinentElevation3DModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [mode, setMode] = useState<ElevationCompareMode>(initialMode);
  const [exagg, setExagg] = useState(1.6);
  const [selectedId, setSelectedId] = useState<string>('antarctica');

  const modeRef = useRef(mode);
  const exaggRef = useRef(exagg);
  const selectedRef = useRef(selectedId);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    exaggRef.current = exagg;
  }, [exagg]);
  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  const rebuildRef = useRef<(() => void) | null>(null);
  const resetCamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open) return;
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02120a);
    scene.fog = new THREE.FogExp2(0x02120a, 0.024);

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 260);
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 120);
    camera.position.set(0, 7.2, 16.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 4.5;
    controls.maxDistance = 30;
    controls.target.set(0, 1.4, 0);

    // Phosphor emerald studio lighting
    scene.add(new THREE.HemisphereLight(0x86efac, 0x032012, 1.1));
    const key = new THREE.DirectionalLight(0xdcfce7, 1.85);
    key.position.set(10, 18, 12);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x34d399, 1.25);
    rim.position.set(-12, 8, -10);
    scene.add(rim);

    // Sea-level phosphor grid plinth
    const grid = new THREE.GridHelper(28, 28, 0x16a34a, 0x064e3b);
    grid.position.y = -0.01;
    scene.add(grid);

    const seaPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.MeshBasicMaterial({
        color: 0x032214,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    seaPlane.rotation.x = -Math.PI / 2;
    seaPlane.position.y = -0.02;
    scene.add(seaPlane);

    const modelsGroup = new THREE.Group();
    scene.add(modelsGroup);

    const datumGroup = new THREE.Group();
    scene.add(datumGroup);

    const labelAnchors: Array<{ id: string; pos: THREE.Vector3 }> = [];

    const clearGroup = (grp: THREE.Group) => {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      while (grp.children.length > 0) grp.remove(grp.children[0]);
    };

    const rebuildScene = () => {
      clearGroup(modelsGroup);
      clearGroup(datumGroup);
      labelAnchors.length = 0;

      const curMode = modeRef.current;
      const curEx = exaggRef.current;
      const curSel = selectedRef.current;

      const items =
        curMode === 'ice-dome'
          ? CONTINENT_ELEVATIONS.filter((c) => c.id === 'antarctica' || c.id === 'greenland' || c.id === 'australia')
          : CONTINENT_ELEVATIONS;

      const maxMeters = curMode === 'peak' ? 9000 : 3000;
      const baseHeightUnits = curMode === 'peak' ? 4.4 : 3.2;
      const mToY = (m: number) => Math.max(0.04, (m / maxMeters) * baseHeightUnits * curEx);

      // Horizontal glowing elevation datum reference lines (1000 m steps)
      const stepM = curMode === 'peak' ? 2000 : 1000;
      const spanX = curMode === 'ice-dome' ? 6.2 : 11.4;
      for (let m = stepM; m <= maxMeters; m += stepM) {
        const y = mToY(m);
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-spanX, y, -2.1),
          new THREE.Vector3(spanX, y, -2.1),
        ]);
        const lineMat = new THREE.LineBasicMaterial({
          color: m === 2000 || m === 4000 ? 0x4ade80 : 0x15803d,
          transparent: true,
          opacity: 0.48,
        });
        datumGroup.add(new THREE.Line(lineGeo, lineMat));
      }

      const spacing = curMode === 'ice-dome' ? 4.4 : 2.25;
      const startX = -((items.length - 1) * spacing) * 0.5;

      items.forEach((entry, idx) => {
        const x = startX + idx * spacing;
        const isSel = entry.id === curSel;
        const g = new THREE.Group();
        g.position.set(x, 0, 0);

        const shapeScale = curMode === 'ice-dome' ? (entry.id === 'antarctica' ? 1.45 : entry.id === 'greenland' ? 1.08 : 1.12) : 0.86;
        const shape = createExtrudedContinentShape(entry, shapeScale);

        if (curMode === 'ice-dome') {
          // Cutaway showing bedrock base vs massive glacial ice sheet on top
          const bedH = mToY(entry.bedrockAvgM);
          const totalH = mToY(entry.avgElevM);
          const iceH = Math.max(0.0, totalH - bedH);

          // Bedrock layer (dark olive-slate phosphor)
          const bedGeo = new THREE.ExtrudeGeometry(shape, { depth: bedH, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 });
          bedGeo.rotateX(-Math.PI / 2);
          const bedMat = new THREE.MeshStandardMaterial({
            color: 0x3b4d3f,
            emissive: 0x0b1f12,
            emissiveIntensity: 0.35,
            roughness: 0.86,
            metalness: 0.12,
          });
          g.add(new THREE.Mesh(bedGeo, bedMat));

          // Ice sheet dome layer (bright glowing translucent mint-emerald)
          if (iceH > 0.02) {
            const iceGeo = new THREE.ExtrudeGeometry(shape, {
              depth: iceH,
              bevelEnabled: true,
              bevelThickness: Math.min(0.28, iceH * 0.28),
              bevelSize: 0.05,
              bevelSegments: 4,
            });
            iceGeo.rotateX(-Math.PI / 2);
            const iceMat = new THREE.MeshStandardMaterial({
              color: 0x86efac,
              emissive: entry.isIceSheetDome ? 0x22c55e : 0x064e3b,
              emissiveIntensity: isSel ? 0.58 : 0.38,
              roughness: 0.32,
              metalness: 0.08,
              transparent: true,
              opacity: 0.88,
            });
            const iceMesh = new THREE.Mesh(iceGeo, iceMat);
            iceMesh.position.y = bedH;
            g.add(iceMesh);

            const wireMat = new THREE.MeshBasicMaterial({
              color: 0xbbf7d0,
              wireframe: true,
              transparent: true,
              opacity: isSel ? 0.35 : 0.18,
            });
            const wireMesh = new THREE.Mesh(iceGeo, wireMat);
            wireMesh.position.y = bedH + 0.004;
            g.add(wireMesh);
          }

          // Highest peak needle spire
          const peakTotalH = mToY(entry.peakElevM * 0.45);
          const spireH = Math.max(0.18, peakTotalH - totalH * 0.4);
          const spire = new THREE.Mesh(
            new THREE.ConeGeometry(0.11, spireH, 10),
            new THREE.MeshStandardMaterial({
              color: 0xdcfce7,
              emissive: 0x4ade80,
              emissiveIntensity: 0.72,
              roughness: 0.24,
            })
          );
          spire.position.set(entry.peakOffsetXZ[0] * shapeScale * 0.7, totalH + spireH * 0.5, entry.peakOffsetXZ[1] * shapeScale * 0.7);
          g.add(spire);

          labelAnchors.push({ id: entry.id, pos: new THREE.Vector3(x, totalH + spireH + 0.42, 0) });
        } else {
          // Average elevation plateau OR Highest peak bar comparison
          const mainH = curMode === 'peak' ? mToY(entry.avgElevM) : mToY(entry.avgElevM);
          const geo = new THREE.ExtrudeGeometry(shape, {
            depth: mainH,
            bevelEnabled: true,
            bevelThickness: entry.isIceSheetDome ? Math.min(0.24, mainH * 0.14) : 0.04,
            bevelSize: 0.025,
            bevelSegments: entry.isIceSheetDome ? 3 : 2,
          });
          geo.rotateX(-Math.PI / 2);

          const col = new THREE.Color(entry.tintHex);
          const mat = new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: isSel ? 0.48 : entry.id === 'antarctica' || entry.id === 'greenland' ? 0.26 : 0.14,
            roughness: 0.42,
            metalness: 0.14,
            transparent: true,
            opacity: isSel ? 0.96 : 0.84,
          });
          const mesh = new THREE.Mesh(geo, mat);
          g.add(mesh);

          // Glowing phosphor contour wireframe over extruded continent
          const edges = new THREE.EdgesGeometry(geo, 24);
          const edgeMat = new THREE.LineBasicMaterial({
            color: isSel ? 0xdcfce7 : 0x4ade80,
            transparent: true,
            opacity: isSel ? 0.92 : 0.48,
          });
          g.add(new THREE.LineSegments(edges, edgeMat));

          // Peak mountain spire rising above plateau
          const spireTopY = curMode === 'peak' ? mToY(entry.peakElevM) : mainH + (entry.peakElevM / 9000) * 0.95 * curEx;
          const spireH = Math.max(0.18, spireTopY - mainH);
          const spireR = curMode === 'peak' ? 0.26 : 0.14;
          const spireGeo = new THREE.ConeGeometry(spireR, spireH, 10);
          const spireMat = new THREE.MeshStandardMaterial({
            color: 0xdcfce7,
            emissive: isSel ? 0x86efac : 0x22c55e,
            emissiveIntensity: isSel ? 0.78 : 0.42,
            roughness: 0.26,
          });
          const spire = new THREE.Mesh(spireGeo, spireMat);
          spire.position.set(
            entry.peakOffsetXZ[0] * shapeScale * 0.65,
            mainH + spireH * 0.5,
            entry.peakOffsetXZ[1] * shapeScale * 0.65
          );
          g.add(spire);

          // Glowing peak beacon tip
          const tip = new THREE.Mesh(
            new THREE.SphereGeometry(isSel ? 0.08 : 0.055, 8, 8),
            new THREE.MeshBasicMaterial({ color: isSel ? 0xffffff : 0xbbf7d0 })
          );
          tip.position.set(spire.position.x, spireTopY + 0.04, spire.position.z);
          g.add(tip);

          labelAnchors.push({ id: entry.id, pos: new THREE.Vector3(x, spireTopY + 0.36, 0) });
        }

        // Subtle glowing selection halo ring on sea floor
        if (isSel) {
          const halo = new THREE.Mesh(
            new THREE.RingGeometry(0.95 * shapeScale, 1.06 * shapeScale, 32),
            new THREE.MeshBasicMaterial({
              color: 0x86efac,
              transparent: true,
              opacity: 0.78,
              side: THREE.DoubleSide,
            })
          );
          halo.rotation.x = -Math.PI / 2;
          halo.position.y = 0.015;
          g.add(halo);
        }

        modelsGroup.add(g);
      });
    };

    rebuildRef.current = rebuildScene;
    resetCamRef.current = () => {
      camera.position.set(0, 7.2, 16.2);
      controls.target.set(0, 1.4, 0);
      controls.update();
    };
    rebuildScene();

    const tmpProj = new THREE.Vector3();
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);

      const cw = container.clientWidth || 1;
      const ch = container.clientHeight || 1;
      const activeIds = new Set(labelAnchors.map((a) => a.id));

      for (const entry of CONTINENT_ELEVATIONS) {
        const el = labelRefs.current[entry.id];
        if (el && !activeIds.has(entry.id)) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      }

      const projList: LabelProj[] = labelAnchors.map((a) => {
        tmpProj.copy(a.pos).project(camera);
        return {
          id: a.id,
          x: (tmpProj.x * 0.5 + 0.5) * cw,
          y: (-tmpProj.y * 0.5 + 0.5) * ch,
          visible: tmpProj.z >= -1 && tmpProj.z <= 1 && Math.abs(tmpProj.x) <= 1.05 && Math.abs(tmpProj.y) <= 1.05,
        };
      });

      for (const p of projList) {
        const el = labelRefs.current[p.id];
        if (!el) continue;
        if (p.visible) {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      }
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const nw = Math.max(container.clientWidth, 1);
      const nh = Math.max(container.clientHeight, 1);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      clearGroup(modelsGroup);
      clearGroup(datumGroup);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rebuildRef.current = null;
      resetCamRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    if (open) rebuildRef.current?.();
  }, [open, mode, exagg, selectedId]);

  if (!open) return null;

  const selected =
    CONTINENT_ELEVATIONS.find((c) => c.id === selectedId) || CONTINENT_ELEVATIONS[0];
  const ant = CONTINENT_ELEVATIONS[0];
  const aus = CONTINENT_ELEVATIONS.find((c) => c.id === 'australia')!;
  const ratioVsAus = (selected.avgElevM / aus.avgElevM).toFixed(1);
  const deltaVsAnt = selected.avgElevM - ant.avgElevM;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4 pointer-events-auto">
      <div className="relative w-full max-w-[1120px] h-[88vh] max-h-[760px] flex flex-col rounded-xl border border-emerald-400/60 bg-[#02120a] shadow-2xl shadow-emerald-950/60 overflow-hidden">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-emerald-500/35 bg-[#031c10]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-md bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Mountain className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-emerald-200 tracking-wide truncate">
                InfraGreen 3D · Continent Elevation Compare
              </h2>
              <p className="text-[10px] font-mono text-emerald-400/80 truncate">
                Antarctica (2,500 m avg) vs Greenland (1,792 m avg) vs all continents (Australia 330 m avg)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => resetCamRef.current?.()}
              className="hidden sm:flex items-center gap-1 px-2 py-1 rounded border border-emerald-500/40 bg-emerald-950/80 hover:bg-emerald-900/70 text-[10.5px] font-mono text-emerald-200 cursor-pointer"
              title="Reset 3D camera"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold border border-red-300 shadow cursor-pointer active:scale-95"
              title="Close 3D elevation comparison"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Mode & Vertical Scale Toolbar */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-emerald-500/25 bg-[#02160c] overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1 shrink-0">
            {COMPARE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                title={m.hint}
                className={`px-2.5 py-1 rounded text-[10.5px] font-mono font-semibold border cursor-pointer whitespace-nowrap transition-colors ${
                  mode === m.id
                    ? 'bg-emerald-400 text-[#021a0e] border-emerald-200 shadow shadow-emerald-500/30'
                    : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/35 hover:bg-emerald-900/60'
                }`}
              >
                {m.id === 'ice-dome' && <Snowflake className="w-3 h-3 inline mr-1 -mt-0.5" />}
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono text-emerald-300">
            <span className="text-emerald-400/75">Height scale</span>
            {[1, 1.6, 2.5].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setExagg(s)}
                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                  Math.abs(exagg - s) < 0.05
                    ? 'bg-emerald-400 text-[#021a0e] border-emerald-200 font-bold'
                    : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {s === 1.6 ? '1.6×' : `${s}×`}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive 3D Viewport */}
        <div className="relative flex-1 min-h-0 overflow-hidden">
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

          {/* Projected 3D labels above every continent */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {CONTINENT_ELEVATIONS.map((entry) => {
              const isSel = entry.id === selectedId;
              const numTxt =
                mode === 'peak'
                  ? `${entry.peakElevM.toLocaleString()} m peak`
                  : `${entry.avgElevM.toLocaleString()} m avg`;
              return (
                <button
                  key={entry.id}
                  type="button"
                  ref={(el) => {
                    labelRefs.current[entry.id] = el;
                  }}
                  onClick={() => setSelectedId(entry.id)}
                  style={{ opacity: 0, willChange: 'transform, opacity' }}
                  className={`absolute top-0 left-0 px-1.5 py-0.5 rounded border font-mono leading-tight whitespace-nowrap cursor-pointer transition-colors ${
                    isSel
                      ? 'bg-emerald-400 text-[#021a0e] border-white font-bold shadow-lg shadow-emerald-500/40 z-20'
                      : 'bg-[#02190d]/90 text-emerald-200 border-emerald-500/50 hover:border-emerald-300 z-10'
                  }`}
                >
                  <div className="text-[9.5px] font-bold tracking-wide">{entry.shortName}</div>
                  <div className="text-[8.5px] tabular-nums opacity-90">{numTxt}</div>
                </button>
              );
            })}
          </div>

          {/* Subtle scanline & drag hint */}
          <div className="pointer-events-none absolute top-2.5 left-3 px-2 py-0.5 rounded bg-[#02180c]/85 border border-emerald-500/35 text-[9.5px] font-mono text-emerald-300/90">
            Drag to orbit · Scroll to zoom · {mode === 'peak' ? 'Grid lines every 2,000 m' : 'Grid lines every 1,000 m'}
          </div>
        </div>

        {/* Selected Continent Scientific Readout & Quick Chips */}
        <div className="border-t border-emerald-500/35 bg-[#031a0f] px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs sm:text-sm font-bold text-emerald-200">
                  {selected.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9.5px] font-mono font-bold text-emerald-300">
                  {ratioVsAus}× Australia avg
                </span>
                {selected.id !== 'antarctica' && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-emerald-500/30 text-[9.5px] font-mono text-emerald-200/85">
                    {deltaVsAnt.toLocaleString()} m vs Antarctica
                  </span>
                )}
              </div>
              <p className="text-[10.5px] text-emerald-100/85 leading-snug mt-0.5">
                {selected.fact}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center shrink-0">
              <div className="px-2 py-1 rounded bg-[#02130a] border border-emerald-500/30">
                <div className="text-[8.5px] text-emerald-400/80 uppercase">Avg Elev</div>
                <div className="text-[11.5px] font-bold text-emerald-200">
                  {selected.avgElevM.toLocaleString()} m
                </div>
              </div>
              <div className="px-2 py-1 rounded bg-[#02130a] border border-emerald-500/30">
                <div className="text-[8.5px] text-emerald-400/80 uppercase">
                  {selected.iceThicknessAvgM > 0 ? 'Avg Ice' : 'Bedrock'}
                </div>
                <div className="text-[11.5px] font-bold text-lime-300">
                  {selected.iceThicknessAvgM > 0
                    ? `${selected.iceThicknessAvgM.toLocaleString()} m`
                    : `${selected.bedrockAvgM.toLocaleString()} m`}
                </div>
              </div>
              <div className="px-2 py-1 rounded bg-[#02130a] border border-emerald-500/30">
                <div className="text-[8.5px] text-emerald-400/80 uppercase truncate max-w-[82px]">
                  {selected.peakName.split(' ')[0]} Peak
                </div>
                <div className="text-[11.5px] font-bold text-emerald-100">
                  {selected.peakElevM.toLocaleString()} m
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {CONTINENT_ELEVATIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`px-2 py-0.5 rounded text-[9.5px] font-mono border cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedId === c.id
                    ? 'bg-emerald-400 text-[#021a0e] border-emerald-200 font-bold'
                    : 'bg-[#02130a] text-emerald-300/90 border-emerald-500/30 hover:border-emerald-400/60'
                }`}
              >
                {c.code} · {c.avgElevM.toLocaleString()}m
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
