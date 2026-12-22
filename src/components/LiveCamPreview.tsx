import { useEffect, useRef, useState } from 'react';
import { ExternalLink, MonitorPlay, Video, Wind } from 'lucide-react';
import type { CamSceneKind, StationWebcamInfo } from '../data/polarStories';
import { getSolarElevationDeg } from '../services/weatherService';
import type { StationInfo, StationWeather } from '../types';

interface LiveCamPreviewProps {
  station: StationInfo;
  cam: StationWebcamInfo;
  weather?: StationWeather;
  compact?: boolean;
}

function drawStationSilhouette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  kind: CamSceneKind,
  skyBright: number,
  t: number
): void {
  const hy = h * 0.58;
  // Distant mountain / terrain horizon color blended with daylight
  const ridgeShade = Math.round(18 + skyBright * 145);
  const ridgeBlue = Math.round(32 + skyBright * 165);
  const snowTop = Math.round(35 + skyBright * 215);

  ctx.fillStyle = `rgb(${ridgeShade},${ridgeShade + 12},${ridgeBlue})`;
  ctx.beginPath();
  ctx.moveTo(0, hy);

  if (kind === 'volcano') {
    ctx.lineTo(w * 0.16, hy - h * 0.06);
    ctx.lineTo(w * 0.34, hy - h * 0.24);
    ctx.lineTo(w * 0.41, hy - h * 0.26); // Mt. Erebus caldera rim
    ctx.lineTo(w * 0.47, hy - h * 0.24);
    ctx.lineTo(w * 0.68, hy - h * 0.08);
    ctx.lineTo(w * 0.85, hy - h * 0.14);
    ctx.lineTo(w, hy - h * 0.04);
    ctx.lineTo(w, hy + h * 0.08);
    ctx.lineTo(0, hy + h * 0.08);
    ctx.closePath();
    ctx.fill();

    // Subtle volcanic steam plume drifting from Mt. Erebus!
    const plumeX = w * 0.41;
    const plumeY = hy - h * 0.27;
    for (let i = 0; i < 6; i++) {
      const drift = (t * 8 + i * 16) % 70;
      ctx.fillStyle = `rgba(${snowTop},${snowTop},${Math.min(255, snowTop + 12)},${Math.max(0, 0.28 - drift / 260)})`;
      ctx.beginPath();
      ctx.arc(plumeX + drift * 0.9, plumeY - drift * 0.25, 5 + drift * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'peninsula') {
    const peaks = [0, 0.08, 0.19, 0.28, 0.39, 0.52, 0.61, 0.74, 0.84, 0.93, 1];
    const heights = [0.06, 0.2, 0.11, 0.26, 0.12, 0.29, 0.15, 0.23, 0.1, 0.18, 0.07];
    for (let i = 0; i < peaks.length; i++) {
      ctx.lineTo(w * peaks[i], hy - h * heights[i]);
    }
    ctx.lineTo(w, hy + h * 0.08);
    ctx.lineTo(0, hy + h * 0.08);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'runway') {
    const peaks = [0, 0.12, 0.26, 0.38, 0.56, 0.68, 0.82, 0.92, 1];
    const heights = [0.16, 0.22, 0.12, 0.04, 0.03, 0.18, 0.24, 0.13, 0.09];
    for (let i = 0; i < peaks.length; i++) {
      ctx.lineTo(w * peaks[i], hy - h * heights[i]);
    }
    ctx.lineTo(w, hy + h * 0.08);
    ctx.lineTo(0, hy + h * 0.08);
    ctx.closePath();
    ctx.fill();
  } else {
    // Plateau / ice-shelf / coastal gentle shelf
    ctx.lineTo(w * 0.28, hy - h * 0.02);
    ctx.lineTo(w * 0.58, hy - h * 0.035);
    ctx.lineTo(w, hy - h * 0.015);
    ctx.lineTo(w, hy + h * 0.08);
    ctx.lineTo(0, hy + h * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  // Snowfield foreground gradient
  const fg = ctx.createLinearGradient(0, hy, 0, h);
  const sTop = Math.round(28 + skyBright * 195);
  const sBot = Math.round(14 + skyBright * 145);
  fg.addColorStop(0, `rgb(${sTop},${sTop + 10},${Math.min(255, sTop + 26)})`);
  fg.addColorStop(1, `rgb(${sBot},${sBot + 14},${Math.min(255, sBot + 36)})`);
  ctx.fillStyle = fg;
  ctx.fillRect(0, hy, w, h - hy);

  // Subtle station silhouette landmark matching station type
  if (kind === 'ice-shelf') {
    // Elevated modular Halley VI / Neumayer III silhouette on stilts
    ctx.fillStyle = skyBright > 0.25 ? '#1e3a5f' : '#0f172a';
    for (let m = 0; m < 4; m++) {
      const mx = w * 0.24 + m * w * 0.13;
      const my = hy - h * 0.085;
      ctx.fillStyle = m === 1 ? '#dc2626' : '#0284c7';
      ctx.globalAlpha = 0.55 + skyBright * 0.45;
      ctx.fillRect(mx, my, w * 0.1, h * 0.055);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(mx + w * 0.012, my + h * 0.055, 2, h * 0.045);
      ctx.fillRect(mx + w * 0.082, my + h * 0.055, 2, h * 0.045);
      // Warm glowing station windows
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(mx + w * 0.02, my + h * 0.018, w * 0.016, h * 0.015);
      ctx.fillRect(mx + w * 0.055, my + h * 0.018, w * 0.016, h * 0.015);
    }
  } else if (kind === 'plateau') {
    // Elevated South Pole / Concordia main block & observatory mast
    ctx.fillStyle = skyBright > 0.25 ? '#334155' : '#0f172a';
    ctx.fillRect(w * 0.36, hy - h * 0.06, w * 0.28, h * 0.045);
    ctx.fillStyle = '#fde68a';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(w * 0.385 + i * w * 0.04, hy - h * 0.045, w * 0.02, h * 0.014);
    }
    // Red ceremonial marker pole / weather mast
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.22, hy + h * 0.05);
    ctx.lineTo(w * 0.22, hy - h * 0.14);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(w * 0.22, hy - h * 0.145, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'runway') {
    // Subtle blue-ice runway strip converging toward the horizon
    ctx.fillStyle = `rgba(56, 140, 200, ${0.22 + skyBright * 0.28})`;
    ctx.beginPath();
    ctx.moveTo(w * 0.44, hy);
    ctx.lineTo(w * 0.56, hy);
    ctx.lineTo(w * 0.86, h);
    ctx.lineTo(w * 0.14, h);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'coastal') {
    // Frozen bay strip
    ctx.fillStyle = `rgba(14, 52, 92, ${0.42 + (1 - skyBright) * 0.3})`;
    ctx.fillRect(0, hy + h * 0.01, w, h * 0.11);
    // Tiny station buildings + mast
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(w * 0.16, hy - h * 0.035, w * 0.08, h * 0.04);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(w * 0.26, hy - h * 0.03, w * 0.06, h * 0.035);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(w * 0.18, hy - h * 0.02, w * 0.014, h * 0.012);
    ctx.fillRect(w * 0.21, hy - h * 0.02, w * 0.014, h * 0.012);
  }
}

export function LiveCamPreview({ station, cam, weather, compact = false }: LiveCamPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [embedMode, setEmbedMode] = useState(false);
  const [liveImgFailed, setLiveImgFailed] = useState(false);

  const solarDeg = getSolarElevationDeg(station.lat, station.lon);
  const tempC = weather?.temperatureC ?? -24;
  const windMs = weather?.windSpeedMs ?? 7.2;
  const cloudPct = weather?.cloudCoverPct ?? 42;
  const showLivePhoto = Boolean(cam.liveImageUrl) && !embedMode && !liveImgFailed;

  useEffect(() => {
    setEmbedMode(false);
    setLiveImgFailed(false);
  }, [station.id]);

  useEffect(() => {
    if (embedMode || showLivePhoto) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    let raf = 0;
    const flakes = Array.from({ length: Math.min(72, Math.round(14 + windMs * 3.5)) }, (_, i) => ({
      x: ((i * 73.1) % w),
      y: ((i * 41.7) % h),
      sz: 0.9 + (i % 3) * 0.65,
      sp: 0.6 + (i % 5) * 0.28,
    }));

    const start = performance.now();
    const render = () => {
      const t = (performance.now() - start) / 1000;
      const skyBright = Math.max(0, Math.min(1, (solarDeg + 10) / 36));

      // Sky gradient calibrated to real polar solar elevation
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
      if (solarDeg < -8) {
        sky.addColorStop(0, '#020612');
        sky.addColorStop(1, '#0c1b33');
      } else if (solarDeg < 6) {
        sky.addColorStop(0, '#0e1f40');
        sky.addColorStop(0.55, '#3b3d66');
        sky.addColorStop(1, '#f59e0b');
      } else {
        sky.addColorStop(0, '#1e4e8c');
        sky.addColorStop(0.6, '#5ca4d6');
        sky.addColorStop(1, '#d8ebf8');
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Stars or faint aurora during polar night / twilight
      if (solarDeg < 2) {
        const starAlpha = Math.min(0.9, (2 - solarDeg) / 14);
        ctx.fillStyle = `rgba(226,232,240,${starAlpha})`;
        for (let i = 0; i < 36; i++) {
          const sx = (i * 97.3) % w;
          const sy = (i * 31.1) % (h * 0.45);
          ctx.fillRect(sx, sy, 1.3, 1.3);
        }
        // Subtle green aurora ribbon at night
        if (solarDeg < -6) {
          ctx.save();
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.24)';
          ctx.lineWidth = 14;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 20) {
            const y = h * 0.26 + Math.sin(x * 0.025 + t * 0.55) * 10;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // Solar disc when sun is near/above horizon
      if (solarDeg > -4) {
        const sunY = h * 0.55 - Math.min(h * 0.42, (solarDeg + 2) * (h * 0.011));
        const sunX = w * 0.62;
        const glow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 46);
        glow.addColorStop(0, 'rgba(255, 250, 225, 0.95)');
        glow.addColorStop(0.25, 'rgba(253, 224, 71, 0.48)');
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cloud veil scaled by live cloudCoverPct
      if (cloudPct > 15) {
        ctx.fillStyle = `rgba(215, 228, 242, ${(cloudPct / 100) * 0.32 * (0.3 + skyBright * 0.7)})`;
        for (let c = 0; c < 4; c++) {
          const cx = ((c * 110 + t * (4 + windMs * 0.5)) % (w + 140)) - 70;
          const cy = h * (0.14 + (c % 2) * 0.11);
          ctx.beginPath();
          ctx.ellipse(cx, cy, 56, 12, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      drawStationSilhouette(ctx, w, h, cam.sceneKind, skyBright, t);

      // Blowing snow / spindrift driven by real Open-Meteo wind speed
      ctx.fillStyle = `rgba(241, 245, 249, ${0.28 + skyBright * 0.4})`;
      for (const f of flakes) {
        f.x = (f.x + (1.2 + windMs * 0.48) * f.sp) % w;
        f.y = (f.y + (0.65 + windMs * 0.14) * f.sp) % h;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, f.sz * (1 + windMs * 0.08), f.sz * 0.85, 0.25, 0, Math.PI * 2);
        ctx.fill();
      }

      // Authentic webcam scanline sheen
      ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
      for (let y = 0; y < h; y += 3) {
        ctx.fillRect(0, y, w, 1);
      }

      // Mast viewfinder top/bottom bar
      ctx.fillStyle = 'rgba(4, 10, 20, 0.55)';
      ctx.fillRect(0, 0, w, 20);
      ctx.fillRect(0, h - 18, w, 18);

      ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#34d399';
      ctx.fillText('● WEATHER CAM PREVIEW', 7, 13);
      const utcStr = new Date().toISOString().slice(11, 19) + ' UTC';
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'right';
      ctx.fillText(utcStr, w - 7, 13);

      ctx.textAlign = 'left';
      ctx.font = '9px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(
        `${station.shortName.toUpperCase()}  ${tempC.toFixed(1)}°C  WIND ${windMs.toFixed(1)} m/s  SUN ${solarDeg >= 0 ? '+' : ''}${solarDeg.toFixed(1)}°`,
        7,
        h - 6
      );

      raf = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(raf);
  }, [embedMode, showLivePhoto, station.shortName, cam.sceneKind, solarDeg, tempC, windMs, cloudPct]);

  return (
    <div className="rounded-md overflow-hidden border border-slate-700/80 bg-[#050b16]">
      <div className={`relative w-full ${compact ? 'h-[124px]' : 'h-[146px]'} bg-black`}>
        {embedMode ? (
          <iframe
            src={cam.officialUrl}
            title={`${station.name} Official Webcam`}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            referrerPolicy="no-referrer"
            className="w-full h-full border-0 bg-slate-950"
          />
        ) : showLivePhoto ? (
          <>
            <img
              src={cam.liveImageUrl}
              alt={`${station.name} Live Camera`}
              referrerPolicy="no-referrer"
              onError={() => setLiveImgFailed(true)}
              className="w-full h-full object-cover block"
            />
            <div className="absolute top-1 left-1.5 right-1.5 flex items-center justify-between text-[9px] font-mono bg-black/65 px-1.5 py-0.5 rounded text-emerald-300">
              <span>● LIVE SNAPSHOT</span>
              <span className="text-slate-200">{station.shortName.toUpperCase()}</span>
            </div>
          </>
        ) : (
          <canvas
            ref={canvasRef}
            width={320}
            height={180}
            className="w-full h-full block object-cover"
          />
        )}
      </div>

      <div className="px-2 py-1.5 bg-[#07101f] border-t border-slate-800 space-y-1">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[9.5px] font-mono text-emerald-300 truncate flex items-center gap-1">
            <Video className="w-2.5 h-2.5 shrink-0" />
            {cam.camName}
          </span>
          <button
            type="button"
            onClick={() => setEmbedMode((v) => !v)}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[8.5px] font-mono bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-600/70 cursor-pointer shrink-0"
            title="Toggle embedded iframe attempt (some agencies block framing)"
          >
            <MonitorPlay className="w-2.5 h-2.5" />
            {embedMode ? 'Weather View' : 'Try Embed'}
          </button>
        </div>

        <p className="text-[9px] text-slate-400 leading-tight flex items-center gap-1">
          <Wind className="w-2.5 h-2.5 shrink-0 text-slate-500" />
          <span className="truncate">{cam.bearingLabel}</span>
        </p>

        {embedMode && (
          <p className="text-[8.5px] text-amber-300/90 leading-tight">
            If blank, this agency blocks cross-site framing — open the official link below.
          </p>
        )}

        {/* Exact direct official site address */}
        <div className="flex flex-col gap-1 pt-1 border-t border-slate-800/80">
          <a
            href={cam.officialUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={cam.officialUrl}
            className="inline-flex items-start justify-between gap-1.5 px-1.5 py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[9px] font-mono transition-colors"
          >
            <span className="break-all leading-tight">{cam.officialUrl}</span>
            <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
          </a>
          {cam.secondaryUrl && (
            <a
              href={cam.secondaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={cam.secondaryUrl}
              className="text-[8.5px] font-mono text-slate-400 hover:text-sky-300 inline-flex items-start gap-1 px-0.5"
            >
              <span className="break-all leading-tight">
                {cam.secondaryLabel || 'Alternate'}: {cam.secondaryUrl}
              </span>
              <ExternalLink className="w-2 h-2 shrink-0 mt-0.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
