import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Zap } from 'lucide-react';
import type { VehicleKind } from '../types';

interface SteeringCircleProps {
  kind: VehicleKind;
  onAnalog: (throttle: number, steer: number) => void;
  onBoost: (active: boolean) => void;
  onAltitude: (dir: 'up' | 'down', active: boolean) => void;
}

const DEADZONE = 0.08;

function getIsCompact(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || window.innerHeight <= 540;
}

export function SteeringCircle({ kind, onAnalog, onBoost, onAltitude }: SteeringCircleProps) {
  const [compact, setCompact] = useState<boolean>(getIsCompact);
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const [boostHeld, setBoostHeld] = useState(false);

  useEffect(() => {
    const onResize = () => setCompact(getIsCompact());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const dialSize = compact ? 98 : 132;
  const half = dialSize / 2;
  const maxRadius = compact ? 33 : 45;
  const knobSize = compact ? 28 : 36;

  const emitFromOffset = useCallback(
    (rawX: number, rawY: number) => {
      const dist = Math.hypot(rawX, rawY);
      const clamped = Math.min(dist, maxRadius);
      const nx = dist > 0.001 ? (rawX / dist) * (clamped / maxRadius) : 0;
      const ny = dist > 0.001 ? (rawY / dist) * (clamped / maxRadius) : 0;

      setKnob({ x: nx, y: ny });

      const rawThrottle = -ny; // up on circle = forward (+1)
      const rawSteer = -nx; // left on circle = steer left (+1), right = -1
      const throttle = Math.abs(rawThrottle) < DEADZONE ? 0 : rawThrottle;
      const steer = Math.abs(rawSteer) < DEADZONE ? 0 : rawSteer;
      onAnalog(throttle, steer);
    },
    [maxRadius, onAnalog]
  );

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      emitFromOffset(clientX - (rect.left + rect.width / 2), clientY - (rect.top + rect.height / 2));
    },
    [emitFromOffset]
  );

  const release = useCallback(() => {
    pointerIdRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onAnalog(0, 0);
  }, [onAnalog]);

  const handlePointerDown = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      ev.preventDefault();
      ev.stopPropagation();
      pointerIdRef.current = ev.pointerId;
      ev.currentTarget.setPointerCapture(ev.pointerId);
      setActive(true);
      updateFromClient(ev.clientX, ev.clientY);
    },
    [updateFromClient]
  );

  const handlePointerMove = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      if (pointerIdRef.current !== ev.pointerId) return;
      ev.preventDefault();
      updateFromClient(ev.clientX, ev.clientY);
    },
    [updateFromClient]
  );

  const handlePointerUp = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      if (pointerIdRef.current !== ev.pointerId) return;
      ev.preventDefault();
      if (ev.currentTarget.hasPointerCapture(ev.pointerId)) {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      }
      release();
    },
    [release]
  );

  const knobPxX = knob.x * maxRadius;
  const knobPxY = knob.y * maxRadius;
  const throttlePct = Math.round(-knob.y * 100);
  const steerPct = Math.round(knob.x * 100);
  const knobMag = Math.hypot(knobPxX, knobPxY);

  return (
    <div
      className={`fixed z-20 flex flex-col items-center select-none pointer-events-auto ${
        compact ? 'bottom-[46px] right-2.5 gap-1' : 'bottom-[120px] right-5 gap-1.5'
      }`}
    >
      {!compact && (
        <div className="text-[10px] font-mono uppercase tracking-wider text-slate-300 bg-[#09101e]/94 border border-slate-700/75 px-2 py-0.5 rounded">
          Steering Pad
        </div>
      )}

      {/* Circular analog steering ring */}
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={release}
        style={{ width: dialSize, height: dialSize, touchAction: 'none' }}
        className={`relative rounded-full bg-[#09101e]/82 backdrop-blur-[2px] border-2 shadow-2xl cursor-grab active:cursor-grabbing transition-colors ${
          active ? 'border-red-400/90' : 'border-slate-500/80 hover:border-sky-400/70'
        }`}
        aria-label="Steering pad"
      >
        <svg
          width={dialSize}
          height={dialSize}
          className="absolute inset-0 pointer-events-none"
        >
          <circle
            cx={half}
            cy={half}
            r={maxRadius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.28)"
            strokeWidth={1.25}
            strokeDasharray="3 4"
          />
          <circle
            cx={half}
            cy={half}
            r={compact ? 15 : 22}
            fill="none"
            stroke="rgba(56, 189, 248, 0.22)"
            strokeWidth={1}
          />
          <line x1={half} y1={10} x2={half} y2={dialSize - 10} stroke="rgba(148,163,184,0.18)" strokeWidth={1} />
          <line x1={10} y1={half} x2={dialSize - 10} y2={half} stroke="rgba(148,163,184,0.18)" strokeWidth={1} />
          <line x1={half} y1={3} x2={half} y2={9} stroke="rgba(248,113,113,0.9)" strokeWidth={2} />
          <line x1={half} y1={dialSize - 9} x2={half} y2={dialSize - 3} stroke="rgba(148,163,184,0.55)" strokeWidth={1.5} />
          <line x1={3} y1={half} x2={9} y2={half} stroke="rgba(148,163,184,0.55)" strokeWidth={1.5} />
          <line x1={dialSize - 9} y1={half} x2={dialSize - 3} y2={half} stroke="rgba(148,163,184,0.55)" strokeWidth={1.5} />
          {knobMag > 2 && (
            <line
              x1={half}
              y1={half}
              x2={half + knobPxX}
              y2={half + knobPxY}
              stroke="#38bdf8"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          )}
        </svg>

        <span className="absolute top-[7px] left-1/2 -translate-x-1/2 text-[8px] sm:text-[9px] font-mono font-semibold text-red-300 pointer-events-none">
          FWD
        </span>
        <span className="absolute bottom-[6px] left-1/2 -translate-x-1/2 text-[7.5px] sm:text-[8.5px] font-mono text-slate-400 pointer-events-none">
          REV
        </span>
        <span className="absolute left-[7px] top-1/2 -translate-y-1/2 text-[8px] sm:text-[9px] font-mono text-slate-300 pointer-events-none">
          L
        </span>
        <span className="absolute right-[7px] top-1/2 -translate-y-1/2 text-[8px] sm:text-[9px] font-mono text-slate-300 pointer-events-none">
          R
        </span>

        <div
          style={{
            width: knobSize,
            height: knobSize,
            marginLeft: -knobSize / 2,
            marginTop: -knobSize / 2,
            transform: `translate(${knobPxX.toFixed(1)}px, ${knobPxY.toFixed(1)}px)`,
          }}
          className={`absolute top-1/2 left-1/2 rounded-full border-2 flex items-center justify-center shadow-lg pointer-events-none transition-colors ${
            active
              ? 'bg-red-500/95 border-amber-200'
              : 'bg-slate-800/95 border-sky-400/80'
          }`}
        >
          <div className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full ${active ? 'bg-white' : 'bg-sky-300'}`} />
        </div>
      </div>

      {/* Boost + optional Twin Otter Alt buttons */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onPointerDown={() => {
            setBoostHeld(true);
            onBoost(true);
          }}
          onPointerUp={() => {
            setBoostHeld(false);
            onBoost(false);
          }}
          onPointerLeave={() => {
            setBoostHeld(false);
            onBoost(false);
          }}
          onPointerCancel={() => {
            setBoostHeld(false);
            onBoost(false);
          }}
          className={`flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded text-[9.5px] sm:text-[10px] font-mono font-medium border cursor-pointer transition-colors ${
            boostHeld
              ? 'bg-amber-400 text-slate-950 border-amber-300'
              : 'bg-[#09101e]/90 text-amber-200 border-amber-400/45 hover:border-amber-300'
          }`}
        >
          <Zap className="w-3 h-3" />
          Boost
        </button>

        {kind === 'twin-otter' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onPointerDown={() => onAltitude('up', true)}
              onPointerUp={() => onAltitude('up', false)}
              onPointerLeave={() => onAltitude('up', false)}
              onPointerCancel={() => onAltitude('up', false)}
              className="p-1 rounded bg-[#09101e]/90 text-sky-200 border border-slate-600/80 hover:border-sky-400 cursor-pointer"
              aria-label="Climb"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onPointerDown={() => onAltitude('down', true)}
              onPointerUp={() => onAltitude('down', false)}
              onPointerLeave={() => onAltitude('down', false)}
              onPointerCancel={() => onAltitude('down', false)}
              className="p-1 rounded bg-[#09101e]/90 text-sky-200 border border-slate-600/80 hover:border-sky-400 cursor-pointer"
              aria-label="Descend"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {!compact && (
        <div className="text-[9.5px] font-mono tabular-nums text-slate-400 bg-[#09101e]/90 border border-slate-800 px-2 py-0.5 rounded">
          T {throttlePct >= 0 ? `+${throttlePct}` : throttlePct}% · S {steerPct >= 0 ? `+${steerPct}` : steerPct}%
        </div>
      )}
    </div>
  );
}
