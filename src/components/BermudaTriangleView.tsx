import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Compass, Mountain, X } from 'lucide-react';
import { BermudaSceneController } from '../scene/bermudaScene';

interface BermudaTriangleViewProps {
  onBackToSki: () => void;
  onExitAtlas: () => void;
  onContextLost?: () => void;
}

export function BermudaTriangleView({
  onBackToSki,
  onExitAtlas,
  onContextLost,
}: BermudaTriangleViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<BermudaSceneController | null>(null);
  const [bannerOpen, setBannerOpen] = useState(true);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const ctrl = new BermudaSceneController(container, { onContextLost });
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, [onContextLost]);

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-sky-300 select-none">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Arrival Banner */}
      {bannerOpen && (
        <div className="fixed top-[104px] sm:top-[68px] left-1/2 -translate-x-1/2 z-20 w-[min(460px,calc(100vw-24px))] rounded-xl bg-slate-950/84 border border-teal-300/65 px-3.5 py-2.5 shadow-2xl text-slate-50 flex items-start gap-2.5">
          <Compass className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-teal-300">
              Bermuda Triangle · Atlantic Arrival
            </div>
            <p className="text-xs sm:text-sm font-semibold text-white mt-0.5">
              Washed ashore from Antarctica — wait, where&apos;s my other ski?!
            </p>
            <p className="text-[11px] text-slate-200/85 mt-0.5">
              Drag to look around the pink-sand cove. A full Bermuda game mode is coming next.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBannerOpen(false)}
            aria-label="Close welcome banner"
            className="p-1 rounded hover:bg-white/15 text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom Compact Action & Walk Controls */}
      <div className="fixed bottom-3 inset-x-3 z-20 flex items-end justify-between gap-2 pointer-events-none">
        {/* Touch walk pad for mobile/tablet */}
        <div className="pointer-events-auto grid grid-cols-3 gap-1 w-[112px] sm:hidden">
          <div />
          <button
            type="button"
            aria-label="Walk forward"
            onPointerDown={() => controllerRef.current?.setInput('forward', true)}
            onPointerUp={() => controllerRef.current?.setInput('forward', false)}
            onPointerCancel={() => controllerRef.current?.setInput('forward', false)}
            className="h-9 rounded-lg bg-slate-950/75 border border-white/20 text-white flex items-center justify-center active:bg-teal-500/70"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <div />
          <button
            type="button"
            aria-label="Walk left"
            onPointerDown={() => controllerRef.current?.setInput('left', true)}
            onPointerUp={() => controllerRef.current?.setInput('left', false)}
            onPointerCancel={() => controllerRef.current?.setInput('left', false)}
            className="h-9 rounded-lg bg-slate-950/75 border border-white/20 text-white flex items-center justify-center active:bg-teal-500/70"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Walk backward"
            onPointerDown={() => controllerRef.current?.setInput('backward', true)}
            onPointerUp={() => controllerRef.current?.setInput('backward', false)}
            onPointerCancel={() => controllerRef.current?.setInput('backward', false)}
            className="h-9 rounded-lg bg-slate-950/75 border border-white/20 text-white flex items-center justify-center active:bg-teal-500/70"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Walk right"
            onPointerDown={() => controllerRef.current?.setInput('right', true)}
            onPointerUp={() => controllerRef.current?.setInput('right', false)}
            onPointerCancel={() => controllerRef.current?.setInput('right', false)}
            className="h-9 rounded-lg bg-slate-950/75 border border-white/20 text-white flex items-center justify-center active:bg-teal-500/70"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="hidden sm:block pointer-events-none text-[10.5px] font-mono text-white bg-slate-950/72 border border-white/15 px-3 py-1.5 rounded-lg shadow">
          WASD / Arrows Walk · Drag Mouse to Look Around
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onBackToSki}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs shadow-lg cursor-pointer transition-colors"
          >
            <Mountain className="w-3.5 h-3.5" />
            <span>Back to Ski</span>
          </button>
          <button
            type="button"
            onClick={onExitAtlas}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/84 hover:bg-slate-800 border border-white/20 text-slate-100 font-semibold text-xs shadow-lg cursor-pointer transition-colors"
          >
            <span>Polar Atlas</span>
          </button>
        </div>
      </div>
    </div>
  );
}
