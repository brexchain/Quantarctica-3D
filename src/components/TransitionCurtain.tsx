import React, { useEffect, useState } from 'react';
import { Compass, Crosshair, MapPin, Mountain, Radio } from 'lucide-react';

export interface TransitionCurtainProps {
  active: boolean;
  title: string;
  subtitle?: string;
  coordinates?: string;
  elevationMeters?: number;
  badge?: string;
  icon?: 'station' | 'atlas' | 'alpine' | 'general';
  onMidpoint?: () => void;
  onFinished?: () => void;
}

export function TransitionCurtain({
  active,
  title,
  subtitle = 'TERRAIN COORD ALIGNMENT',
  coordinates,
  elevationMeters,
  badge = 'EXPEDITION TRANSIT',
  icon = 'general',
  onMidpoint,
  onFinished,
}: TransitionCurtainProps) {
  // Phase state: 'idle' | 'swoop-in' | 'swap' | 'swoop-out'
  const [phase, setPhase] = useState<'idle' | 'swoop-in' | 'swap' | 'swoop-out'>('idle');

  useEffect(() => {
    if (!active) {
      if (phase !== 'idle') {
        setPhase('idle');
      }
      return;
    }

    // Step 1: Start swoop-in
    setPhase('swoop-in');

    // Step 2: At 220ms, trigger midpoint (scene switch)
    const midTimer = setTimeout(() => {
      setPhase('swap');
      onMidpoint?.();

      // Step 3: Hold 120ms for canvas/scene mount, then start swoop-out
      const outTimer = setTimeout(() => {
        setPhase('swoop-out');

        // Step 4: After swoop-out finish (260ms), report finished and reset to idle
        const finishTimer = setTimeout(() => {
          setPhase('idle');
          onFinished?.();
        }, 260);

        return () => clearTimeout(finishTimer);
      }, 120);

      return () => clearTimeout(outTimer);
    }, 220);

    return () => clearTimeout(midTimer);
  }, [active]);

  if (phase === 'idle' && !active) {
    return null;
  }

  const isOpaque = phase === 'swoop-in' || phase === 'swap';

  return (
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center pointer-events-auto transition-all duration-250 ease-out ${
        isOpaque ? 'opacity-100 backdrop-blur-md' : 'opacity-0 backdrop-blur-none pointer-events-none'
      }`}
      style={{
        background: 'radial-gradient(ellipse at center, rgba(8, 18, 36, 0.94) 0%, rgba(3, 7, 18, 0.98) 100%)',
      }}
    >
      {/* Subtle polar grid lines background */}
      <div
        className="absolute inset-0 opacity-15 pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(56, 189, 248, 0.4) 1px, transparent 1px), linear-gradient(to right, rgba(56, 189, 248, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(56, 189, 248, 0.08) 1px, transparent 1px)',
          backgroundSize: '40px 40px, 80px 80px, 80px 80px',
        }}
      />

      {/* Speed swooping radial lines */}
      <div
        className={`absolute inset-0 pointer-events-none transition-transform duration-300 ease-out ${
          phase === 'swoop-in' ? 'scale-110 opacity-70' : 'scale-95 opacity-20'
        }`}
        style={{
          background: 'radial-gradient(circle at center, transparent 35%, rgba(14, 165, 233, 0.12) 65%, rgba(6, 182, 212, 0.25) 100%)',
        }}
      />

      {/* Center Mission Transit Card */}
      <div
        className={`relative max-w-md w-11/12 mx-auto p-5 sm:p-6 rounded-2xl border border-cyan-500/30 bg-[#0a1426]/90 shadow-[0_0_50px_rgba(6,182,212,0.25)] text-center transition-all duration-250 ease-out ${
          isOpaque ? 'scale-100 translate-y-0 opacity-100' : 'scale-90 translate-y-2 opacity-0'
        }`}
      >
        {/* Animated Reticle Icon */}
        <div className="relative w-14 h-14 mx-auto mb-3 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-cyan-400/30 animate-ping opacity-60" />
          <div className="absolute inset-1 rounded-full border border-dashed border-cyan-400/50 animate-[spin_10s_linear_infinite]" />
          <div className="relative w-10 h-10 rounded-full bg-cyan-950/80 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.6)]">
            {icon === 'station' ? (
              <MapPin className="w-5 h-5 text-cyan-300 animate-pulse" />
            ) : icon === 'alpine' ? (
              <Mountain className="w-5 h-5 text-emerald-300 animate-pulse" />
            ) : icon === 'atlas' ? (
              <Compass className="w-5 h-5 text-sky-300 animate-pulse" />
            ) : (
              <Crosshair className="w-5 h-5 text-cyan-300 animate-pulse" />
            )}
          </div>
        </div>

        {/* Badge */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-500/40 text-[10px] font-mono tracking-widest text-cyan-300 uppercase mb-2">
          <Radio className="w-2.5 h-2.5 text-cyan-400 animate-pulse" />
          {badge}
        </div>

        {/* Title */}
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
          {title}
        </h2>

        {/* Subtitle */}
        <p className="text-xs font-mono text-cyan-300/80 tracking-wider uppercase mt-1 mb-3">
          {subtitle}
        </p>

        {/* Coordinates & Elevation Info */}
        {(coordinates || elevationMeters !== undefined) && (
          <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-lg bg-black/40 border border-cyan-500/20 text-[11px] font-mono text-slate-300">
            {coordinates && <span className="text-cyan-200">{coordinates}</span>}
            {elevationMeters !== undefined && (
              <span className="text-slate-400">
                • Elev <strong className="text-cyan-300">{elevationMeters}m</strong> ASL
              </span>
            )}
          </div>
        )}

        {/* Hi-tech calibration bar */}
        <div className="mt-4 pt-3 border-t border-cyan-500/20">
          <div className="flex items-center justify-between text-[9px] font-mono text-cyan-400/70 mb-1">
            <span>SYNCHRONIZING TOPOGRAPHY</span>
            <span>1:1 RESOLVED</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-900 border border-cyan-500/30 overflow-hidden relative">
            <div className="h-full bg-gradient-to-r from-cyan-500 via-sky-300 to-emerald-400 rounded-full animate-[pulse_1s_ease-in-out_infinite] w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
