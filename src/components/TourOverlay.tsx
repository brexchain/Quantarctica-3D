import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  List,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { TOUR_STEPS, type TourPlacement, type TourQuickAction } from '../data/tourSteps';

interface TourOverlayProps {
  active: boolean;
  stepIndex: number;
  autoPlaying: boolean;
  onPrev: () => void;
  onNext: () => void;
  onJump: (index: number) => void;
  onToggleAuto: () => void;
  onRestart: () => void;
  onClose: () => void;
  onQuickAction: (action: TourQuickAction) => void;
}

const PLACEMENT_CLASSES: Record<TourPlacement, string> = {
  'top-right': 'top-[62px] sm:top-[64px] right-2 sm:right-4',
  'bottom-right': 'bottom-[14px] sm:bottom-[18px] right-2 sm:right-4',
  'bottom-left': 'bottom-[14px] sm:bottom-[18px] left-2 sm:left-4',
  'bottom-center': 'bottom-[14px] sm:bottom-[18px] left-1/2 -translate-x-1/2',
};

export function TourOverlay({
  active,
  stepIndex,
  autoPlaying,
  onPrev,
  onNext,
  onJump,
  onToggleAuto,
  onRestart,
  onClose,
  onQuickAction,
}: TourOverlayProps) {
  const [minimized, setMinimized] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [progressPct, setProgressPct] = useState(0);

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Reset countdown bar whenever step or autoPlay state changes
  useEffect(() => {
    setProgressPct(0);
    if (!active || !autoPlaying) return;

    const totalMs = step.durationSec * 1000;
    const startedAt = performance.now();

    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      setProgressPct(pct);
      if (elapsed >= totalMs) {
        window.clearInterval(interval);
        if (!isLast) {
          onNext();
        } else {
          onToggleAuto();
        }
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [active, autoPlaying, stepIndex, step.durationSec, isLast, onNext, onToggleAuto]);

  useEffect(() => {
    if (!active) {
      setMinimized(false);
      setListOpen(false);
    }
  }, [active]);

  // Keyboard shortcuts (ArrowLeft / ArrowRight / Escape)
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onClose]);

  if (!active) return null;

  if (minimized) {
    return (
      <div className={`fixed ${PLACEMENT_CLASSES[step.placement]} z-[60] pointer-events-auto`}>
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#07111f]/95 border border-cyan-400/70 shadow-2xl text-slate-100">
          <Compass className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="text-[11px] font-semibold text-cyan-100 hover:text-white cursor-pointer whitespace-nowrap"
          >
            Tour {stepIndex + 1}/{TOUR_STEPS.length}
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={isLast}
            aria-label="Next tour stop"
            className="p-0.5 rounded hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="End tour"
            className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-red-600/80 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Guided app tour"
      className={`fixed ${PLACEMENT_CLASSES[step.placement]} z-[60] w-[min(352px,calc(100vw-1rem))] pointer-events-auto rounded-xl bg-[#07111f]/95 border border-cyan-400/65 shadow-2xl overflow-hidden text-slate-100`}
    >
      {/* Top progress bar */}
      <div className="h-1 w-full bg-slate-800/90 overflow-hidden">
        <div
          className="h-full bg-cyan-400 transition-[width] duration-100 ease-linear"
          style={{
            width: autoPlaying
              ? `${((stepIndex + progressPct / 100) / TOUR_STEPS.length) * 100}%`
              : `${((stepIndex + 1) / TOUR_STEPS.length) * 100}%`,
          }}
        />
      </div>

      <div className="p-3">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
              <span className="text-cyan-300 font-bold">
                Tour {stepIndex + 1}/{TOUR_STEPS.length}
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-amber-300 truncate">{step.section}</span>
            </div>
            <h2 className="text-[13px] font-semibold text-white leading-snug mt-0.5">
              {step.title}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setListOpen((v) => !v)}
              title="Browse all tour stops"
              aria-label="Toggle tour stops list"
              className={`p-1 rounded border text-slate-300 cursor-pointer transition-colors ${
                listOpen
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              title="Minimize tour card"
              aria-label="Minimize tour card"
              className="p-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Exit tour"
              aria-label="Exit tour"
              className="p-1 rounded bg-red-600/90 hover:bg-red-500 border border-red-400 text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Jumpable stop directory */}
        {listOpen ? (
          <div className="mt-2 max-h-[210px] overflow-y-auto pr-1 divide-y divide-slate-800/80 rounded border border-slate-800 bg-slate-950/60">
            {TOUR_STEPS.map((s, idx) => {
              const activeItem = idx === stepIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onJump(idx);
                    setListOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 text-left text-[11px] cursor-pointer transition-colors ${
                    activeItem
                      ? 'bg-cyan-500/20 text-cyan-200 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
                  }`}
                >
                  <span className="font-mono text-[9.5px] text-slate-400 w-5 shrink-0 tabular-nums">
                    {idx + 1}.
                  </span>
                  <span className="truncate flex-1">{s.title}</span>
                  <span className="text-[9px] font-mono text-amber-300/85 shrink-0">
                    {s.section}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <p className="text-[11.5px] text-slate-200 leading-relaxed mt-1.5">{step.summary}</p>
            <p className="text-[10px] text-cyan-200/85 mt-1.5 leading-snug border-l-2 border-cyan-400/60 pl-2">
              {step.tip}
            </p>

            {/* Step-specific live quick-try buttons */}
            {step.quickActions && step.quickActions.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {step.quickActions.map((act, idx) => (
                  <button
                    key={`${step.id}-${idx}-${act.label}`}
                    type="button"
                    onClick={() => onQuickAction(act)}
                    className="px-2 py-0.5 rounded bg-slate-800/95 hover:bg-cyan-400 hover:text-slate-950 border border-cyan-400/45 text-[10px] font-mono font-medium text-cyan-100 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* Playback & Navigation Controls */}
        <div className="flex items-center justify-between gap-1.5 mt-2.5 pt-2 border-t border-slate-800/90">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              disabled={isFirst}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-[11px] font-medium text-slate-100 border border-slate-700 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={onToggleAuto}
              title={autoPlaying ? 'Pause automatic tour progression' : 'Auto-play tour stops'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono font-semibold border cursor-pointer transition-colors ${
                autoPlaying
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-200 border-amber-400/45'
              }`}
            >
              {autoPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{autoPlaying ? 'Pause' : 'Auto'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {isLast && (
              <button
                type="button"
                onClick={onRestart}
                title="Restart tour from the beginning"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-mono text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Replay</span>
              </button>
            )}
            <button
              type="button"
              onClick={isLast ? onClose : onNext}
              className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[11px] font-bold shadow cursor-pointer"
            >
              <span>{isLast ? 'Finish' : 'Next'}</span>
              {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
