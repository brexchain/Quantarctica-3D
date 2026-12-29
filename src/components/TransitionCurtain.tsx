import React, { useEffect, useRef, useState } from 'react';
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
  const timersRef = useRef<number[]>([]);
  const rafsRef = useRef<number[]>([]);
  const onMidpointRef = useRef(onMidpoint);
  const onFinishedRef = useRef(onFinished);

  onMidpointRef.current = onMidpoint;
  onFinishedRef.current = onFinished;

  useEffect(() => {
    const clearScheduled = () => {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
      for (const id of rafsRef.current) cancelAnimationFrame(id);
      rafsRef.current = [];
    };

    if (!active) {
      clearScheduled();
      setPhase('idle');
      return;
    }

    clearScheduled();
    setPhase('swoop-in');

    // Step 1: Cover viewport briefly, then swap the active 3D view
    const midTimer = window.setTimeout(() => {
      setPhase('swap');
      onMidpointRef.current?.();

      // Step 2: Wait for two animation frames AFTER the synchronous mount finishes
      // so the incoming WebGL canvas has actually painted before revealing it (zero black flash).
      const raf1 = requestAnimationFrame(() => {
        const raf2 = requestAnimationFrame(() => {
          const settleTimer = window.setTimeout(() => {
            setPhase('swoop-out');

            const finishTimer = window.setTimeout(() => {
              setPhase('idle');
              onFinishedRef.current?.();
            }, 220);
            timersRef.current.push(finishTimer);
          }, 40);
          timersRef.current.push(settleTimer);
        });
        rafsRef.current.push(raf2);
      });
      rafsRef.current.push(raf1);
    }, 150);
    timersRef.current.push(midTimer);

    return clearScheduled;
  }, [active]);

  if (phase === 'idle' && !active) {
    return null;
  }

  const isOpaque = phase === 'swoop-in' || phase === 'swap';

  return (
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center transition-opacity duration-200 ease-out ${
        isOpaque ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      style={{
        background: 'radial-gradient(ellipse at center, rgba(8, 18, 36, 0.96) 0%, rgba(3, 7, 18, 0.99) 100%)',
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
        className={`absolute inset-0 pointer-events-none transition-transform duration-200 ease-out ${
          phase === 'swoop-in' ? 'scale-105 opacity-60' : 'scale-95 opacity-15'
        }`}
        style={{
          background: 'radial-gradient(circle at center, transparent 35%, rgba(14, 165, 233, 0.12) 65%, rgba(6, 182, 212, 0.25) 100%)',
        }}
      />

      {/* Center Mission Transit Card */}
      <div
        className={`relative max-w-md w-11/12 mx-auto p-5 sm:p-6 rounded-2xl border border-cyan-500/30 bg-[#0a1426]/95 shadow-[0_0_50px_rgba(6,182,212,0.25)] text-center transition-all duration-200 ease-out ${
          isOpaque ? 'scale-100 translate-y-0 opacity-100' : 'scale-95 translate-y-1 opacity-0'
        }`}
      >
        {/* Animated Reticle Icon */}
        <div className="relative w-14 h-14 mx-auto mb-3 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-dashed border-cyan-400/50 animate-[spin_10s_linear_infinite]" />
          <div className="relative w-10 h-10 rounded-full bg-cyan-950/80 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.6)]">
            {icon === 'station' ? (
              <MapPin className="w-5 h-5 text-cyan-300" />
            ) : icon === 'alpine' ? (
              <Mountain className="w-5 h-5 text-emerald-300" />
            ) : icon === 'atlas' ? (
              <Compass className="w-5 h-5 text-sky-300" />
            ) : (
              <Crosshair className="w-5 h-5 text-cyan-300" />
            )}
          </div>
        </div>

        {/* Badge */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-500/40 text-[10px] font-mono tracking-widest text-cyan-300 uppercase mb-2">
          <Radio className="w-2.5 h-2.5 text-cyan-400" />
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
            <span>SYNCHRONIZING VIEWPORT</span>
            <span>READY</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-900 border border-cyan-500/30 overflow-hidden relative">
            <div className="h-full bg-gradient-to-r from-cyan-500 via-sky-300 to-emerald-400 rounded-full w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
