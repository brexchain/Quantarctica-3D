import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Camera,
  ChevronRight,
  Compass,
  Footprints,
  LogOut,
  Mountain,
  Radio,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  ALPINE_TRACKS,
  saveAlpineRunResult,
  type AlpineTrackSpec,
} from '../data/alpineTracks';
import { AlpineRunSceneController } from '../scene/alpineRunScene';
import type { AlpineStartMode, AlpineTelemetry, WalkStationId } from '../types';
import { AlpineAudioEngine } from '../utils/alpineAudio';
import { CountryFlag } from './CountryFlag';

interface AlpineRunViewProps {
  track: AlpineTrackSpec;
  startMode: AlpineStartMode;
  onSelectTrack: (track: AlpineTrackSpec, mode: AlpineStartMode) => void;
  onEnterStationWalk: (stationId: WalkStationId) => void;
  onOpenHub: () => void;
  onExit: () => void;
  onContextLost?: () => void;
}

function formatRunTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export function AlpineRunView({
  track,
  startMode,
  onSelectTrack,
  onEnterStationWalk,
  onOpenHub,
  onExit,
  onContextLost,
}: AlpineRunViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AlpineRunSceneController | null>(null);
  const audioRef = useRef<AlpineAudioEngine | null>(null);

  const [muted, setMuted] = useState(false);
  const [runNonce, setRunNonce] = useState(0);
  const topSpeedRef = useRef(0);
  const savedFinishRef = useRef(false);
  const [topSpeedDisplay, setTopSpeedDisplay] = useState(0);

  const [telemetry, setTelemetry] = useState<AlpineTelemetry>({
    trackId: track.id,
    motionState: startMode === 'wingsuit' ? 'wingsuit' : 'skiing',
    camMode: 'chase',
    speedKmh: startMode === 'wingsuit' ? 155 : 94,
    verticalSpeedMs: -4,
    aglM: startMode === 'wingsuit' ? 38 : 0,
    cliffProximityM: 22,
    proximityActive: false,
    progressPct: 0,
    elapsedSec: 0,
    gatesHit: 0,
    gatesTotal: 14,
    ringsHit: 0,
    ringsTotal: 8,
    wingsuitSec: 0,
    score: 0,
    proximityScore: 0,
    comboMult: 1,
    calloutText: null,
    storyDispatch: track.storyIntro,
    wildlifeNearby: null,
    factCard: null,
    crevasseHits: 0,
    penguinHits: 0,
    eggsFound: 0,
    eggsTotal: 4,
    finished: false,
  });

  const nextTrack = useMemo(
    () => ALPINE_TRACKS.find((t) => t.chapter === track.chapter + 1) ?? null,
    [track.chapter]
  );

  // Mount Three.js Alpine Run Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const audio = new AlpineAudioEngine();
    audioRef.current = audio;
    audio.setMuted(muted);

    topSpeedRef.current = 0;
    savedFinishRef.current = false;
    setTopSpeedDisplay(0);

    const ctrl = new AlpineRunSceneController(container, track, startMode, audio, {
      onTelemetry: (tel) => {
        if (tel.speedKmh > topSpeedRef.current) {
          topSpeedRef.current = tel.speedKmh;
          setTopSpeedDisplay(tel.speedKmh);
        }
        if (tel.finished && !savedFinishRef.current) {
          savedFinishRef.current = true;
          saveAlpineRunResult(
            track.id,
            tel.elapsedSec,
            Math.max(topSpeedRef.current, tel.speedKmh),
            tel.score
          );
        }
        setTelemetry(tel);
      },
      onContextLost,
    });
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track.id, startMode, runNonce]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.ensureStarted();
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleRestart = useCallback(() => {
    topSpeedRef.current = 0;
    savedFinishRef.current = false;
    setTopSpeedDisplay(0);
    controllerRef.current?.resetRun(startMode);
  }, [startMode]);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      audioRef.current?.ensureStarted();

      const k = e.key.toLowerCase();
      if (k === 'a' || e.key === 'ArrowLeft') {
        if (e.key === 'ArrowLeft') e.preventDefault();
        controllerRef.current?.setInput('left', true);
      } else if (k === 'd' || e.key === 'ArrowRight') {
        if (e.key === 'ArrowRight') e.preventDefault();
        controllerRef.current?.setInput('right', true);
      } else if (k === 'w' || e.key === 'ArrowUp' || e.key === 'Shift') {
        if (e.key === 'ArrowUp') e.preventDefault();
        controllerRef.current?.setInput('tuck', true);
      } else if (k === 's' || e.key === 'ArrowDown') {
        if (e.key === 'ArrowDown') e.preventDefault();
        controllerRef.current?.setInput('brake', true);
      } else if ((e.key === ' ' || k === 'f') && !e.repeat) {
        e.preventDefault();
        controllerRef.current?.toggleWingsuitOrJump();
      } else if (k === 'c' && !e.repeat) {
        controllerRef.current?.cycleCameraMode();
      } else if (k === 'r' && !e.repeat) {
        handleRestart();
      } else if (k === 'm' && !e.repeat) {
        handleToggleMute();
      } else if (e.key === 'Escape') {
        onExit();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'a' || e.key === 'ArrowLeft') controllerRef.current?.setInput('left', false);
      if (k === 'd' || e.key === 'ArrowRight') controllerRef.current?.setInput('right', false);
      if (k === 'w' || e.key === 'ArrowUp' || e.key === 'Shift')
        controllerRef.current?.setInput('tuck', false);
      if (k === 's' || e.key === 'ArrowDown') controllerRef.current?.setInput('brake', false);
    };

    const onBlur = () => {
      controllerRef.current?.setInput('left', false);
      controllerRef.current?.setInput('right', false);
      controllerRef.current?.setInput('tuck', false);
      controllerRef.current?.setInput('brake', false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleRestart, handleToggleMute, onExit]);

  const beatPar = telemetry.elapsedSec <= track.targetParSec;

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden bg-[#060c18] select-none"
      onPointerDown={() => audioRef.current?.ensureStarted()}
    >
      {/* 3D WebGL Viewport */}
      <div ref={mountRef} className="w-full h-full" />

      {/* TOP HUD BAR */}
      <div className="fixed top-2 sm:top-3 inset-x-2 sm:inset-x-4 z-20 pointer-events-none flex items-start justify-between gap-2">
        {/* Left: Track Identity & Progress */}
        <div className="pointer-events-auto flex flex-col gap-1.5 bg-black/55 backdrop-blur-md border border-white/12 rounded-xl px-3 py-2 shadow-2xl max-w-[66vw] sm:max-w-md">
          <div className="flex items-center gap-2 min-w-0">
            <CountryFlag country={track.country} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                  {track.codename}
                </span>
                <span className="text-[10px] text-slate-400">·</span>
                <span className="text-[10px] text-slate-300 truncate">{track.stationName}</span>
              </div>
              <div className="text-xs sm:text-sm font-semibold text-white truncate">
                {track.name}
              </div>
            </div>
          </div>

          {/* Progress Bar to Station */}
          <div className="flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  telemetry.motionState === 'wingsuit'
                    ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                    : 'bg-gradient-to-r from-sky-400 to-amber-300'
                }`}
                style={{ width: `${telemetry.progressPct}%` }}
              />
            </div>
            <span className="font-[Oxanium] tabular-nums text-[11px] font-semibold text-sky-200 w-10 text-right">
              {Math.round(telemetry.progressPct)}%
            </span>
          </div>
        </div>

        {/* Center: Timer & Motion Mode */}
        <div className="hidden md:flex pointer-events-auto items-center gap-3 bg-black/55 backdrop-blur-md border border-white/12 rounded-xl px-3.5 py-2 shadow-2xl">
          <div className="text-center">
            <div className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
              Run Time
            </div>
            <div className="font-[Oxanium] tabular-nums text-lg font-bold text-white leading-tight">
              {formatRunTime(telemetry.elapsedSec)}
            </div>
          </div>
          <div className="h-6 w-px bg-white/12" />
          <div className="text-center">
            <div className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
              Target Par
            </div>
            <div className="font-[Oxanium] tabular-nums text-sm font-semibold text-emerald-300 leading-tight">
              {formatRunTime(track.targetParSec)}
            </div>
          </div>
          <div className="h-6 w-px bg-white/12" />
          <div
            className={`px-2.5 py-1 rounded-lg font-mono text-[10.5px] font-bold uppercase tracking-wider border ${
              telemetry.motionState === 'wingsuit'
                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                : telemetry.motionState === 'airborne'
                  ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                  : 'bg-sky-500/25 text-sky-200 border-sky-400/50'
            }`}
          >
            {telemetry.motionState === 'wingsuit'
              ? 'Wingsuit Flight'
              : telemetry.motionState === 'airborne'
                ? 'Airborne'
                : telemetry.motionState === 'finished'
                  ? 'Station Arrival'
                  : 'Alpine Ski'}
          </div>
        </div>

        {/* Right: Quick Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => controllerRef.current?.cycleCameraMode()}
            title="Cycle Camera (C): Chase / Visor FPV / Cinematic"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-xs font-medium text-slate-100 cursor-pointer transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-sky-300" />
            <span className="hidden sm:inline capitalize">{telemetry.camMode}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            title="Toggle Audio (M)"
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="p-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-slate-100 cursor-pointer transition-colors"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-300" />
            )}
          </button>
          <button
            type="button"
            onClick={handleRestart}
            title="Restart Track (R)"
            aria-label="Restart Track"
            className="p-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-slate-100 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4 text-amber-300" />
          </button>
          <button
            type="button"
            onClick={onOpenHub}
            title="Select Another Chapter"
            className="hidden sm:flex items-center gap-1 px-2.5 py-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-xs font-medium text-sky-200 cursor-pointer transition-colors"
          >
            <Mountain className="w-3.5 h-3.5" />
            <span>Tracks</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            title="Return to Polar Atlas (Esc)"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 border border-rose-400/60 text-xs font-semibold text-white cursor-pointer transition-colors shadow-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </div>

      {/* CENTER ACTION CALLOUT & WILDLIFE TOAST */}
      <div className="fixed top-20 sm:top-24 inset-x-0 z-20 pointer-events-none flex flex-col items-center gap-2 px-4">
        {telemetry.calloutText && !telemetry.finished && (
          <div className="px-4 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-sky-400/50 text-sky-100 font-[Oxanium] text-xs sm:text-sm font-bold tracking-wider uppercase shadow-xl">
            {telemetry.calloutText}
          </div>
        )}
        {telemetry.wildlifeNearby && !telemetry.finished && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/80 border border-amber-400/50 text-amber-200 text-[11px] font-medium shadow-lg">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>{telemetry.wildlifeNearby}</span>
          </div>
        )}
        {telemetry.factCard && !telemetry.finished && (
          <div
            className={`max-w-md px-3.5 py-2.5 rounded-xl backdrop-blur-md border shadow-2xl text-left ${
              telemetry.factCard.kind === 'easter-egg'
                ? 'bg-emerald-950/88 border-emerald-400/60 text-emerald-100'
                : telemetry.factCard.kind === 'penguin'
                  ? 'bg-rose-950/88 border-amber-400/65 text-amber-100'
                  : 'bg-sky-950/90 border-rose-400/65 text-sky-100'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-bold uppercase tracking-wider mb-0.5">
              {telemetry.factCard.kind === 'easter-egg' ? (
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              )}
              <span>{telemetry.factCard.title}</span>
            </div>
            <p className="text-[11px] leading-snug opacity-95">{telemetry.factCard.detail}</p>
          </div>
        )}
      </div>

      {/* SECONDARY STORY RADIO SUBTITLE (non-blocking, fades automatically) */}
      {telemetry.storyDispatch && !telemetry.finished && (
        <div className="fixed bottom-24 sm:bottom-20 left-1/2 -translate-x-1/2 z-20 pointer-events-none w-[90vw] max-w-xl">
          <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-black/68 backdrop-blur-md border border-sky-400/35 shadow-2xl">
            <Radio className="w-4 h-4 text-sky-400 shrink-0 mt-0.5 animate-pulse" />
            <div className="text-[11.5px] sm:text-xs text-slate-100 leading-snug">
              <span className="font-mono text-[10px] uppercase tracking-wider text-sky-300 mr-2">
                Deep Ice Radio:
              </span>
              {telemetry.storyDispatch}
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM LEFT: SPEED & PROXIMITY TELEMETRY */}
      {!telemetry.finished && (
        <div className="fixed bottom-3 left-3 z-20 pointer-events-none flex items-end gap-2">
          <div className="bg-black/55 backdrop-blur-md border border-white/12 rounded-xl px-3.5 py-2.5 shadow-2xl">
            <div className="flex items-baseline gap-1.5">
              <span className="font-[Oxanium] tabular-nums text-3xl sm:text-4xl font-bold text-white leading-none">
                {telemetry.speedKmh}
              </span>
              <span className="text-[11px] font-mono text-sky-300">km/h</span>
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-[11px] font-mono tabular-nums">
              <span className="text-slate-300">
                AGL <strong className="text-white">{telemetry.aglM.toFixed(1)}m</strong>
              </span>
              <span
                className={
                  telemetry.proximityActive
                    ? 'text-emerald-300 font-bold'
                    : 'text-slate-400'
                }
              >
                WALL{' '}
                <strong className={telemetry.proximityActive ? 'text-emerald-200' : 'text-slate-200'}>
                  {telemetry.cliffProximityM.toFixed(1)}m
                </strong>
              </span>
            </div>
            {telemetry.proximityActive && (
              <div className="mt-1 text-[10px] font-[Oxanium] font-bold tracking-wider uppercase text-emerald-300 animate-pulse">
                PROXIMITY SKIM +{telemetry.proximityScore}
              </div>
            )}
          </div>

          <div className="hidden sm:block bg-black/55 backdrop-blur-md border border-white/12 rounded-xl px-3 py-2.5 shadow-2xl text-[11px] font-mono tabular-nums">
            <div className="text-slate-400 flex items-center justify-between gap-3">
              <span>
                SCORE <strong className="font-[Oxanium] text-base text-amber-300 ml-1">{telemetry.score.toLocaleString()}</strong>
              </span>
              <span className="text-emerald-300 font-semibold">
                Eggs {telemetry.eggsFound}/{telemetry.eggsTotal}
              </span>
            </div>
            <div className="text-slate-300 mt-0.5 flex items-center gap-2.5">
              <span>Gates {telemetry.gatesHit}/{telemetry.gatesTotal}</span>
              <span>Rings {telemetry.ringsHit}/{telemetry.ringsTotal}</span>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM RIGHT: DESKTOP HINT + TOUCH / ACTION WINGSUIT CONTROLS */}
      {!telemetry.finished && (
        <div className="fixed bottom-3 right-3 z-20 flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {/* Touch Steer Left / Right */}
            <button
              type="button"
              onPointerDown={() => controllerRef.current?.setInput('left', true)}
              onPointerUp={() => controllerRef.current?.setInput('left', false)}
              onPointerLeave={() => controllerRef.current?.setInput('left', false)}
              aria-label="Steer Left"
              className="sm:hidden p-3.5 rounded-xl bg-black/60 active:bg-sky-500/40 border border-white/15 text-white cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onPointerDown={() => controllerRef.current?.setInput('right', true)}
              onPointerUp={() => controllerRef.current?.setInput('right', false)}
              onPointerLeave={() => controllerRef.current?.setInput('right', false)}
              aria-label="Steer Right"
              className="sm:hidden p-3.5 rounded-xl bg-black/60 active:bg-sky-500/40 border border-white/15 text-white cursor-pointer"
            >
              <ArrowRight className="w-5 h-5" />
            </button>

            <button
              type="button"
              onPointerDown={() => controllerRef.current?.setInput('tuck', true)}
              onPointerUp={() => controllerRef.current?.setInput('tuck', false)}
              onPointerLeave={() => controllerRef.current?.setInput('tuck', false)}
              className="px-3 py-2.5 rounded-xl bg-black/60 hover:bg-slate-800/80 active:bg-amber-500/40 border border-white/15 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              {telemetry.motionState === 'wingsuit' ? 'Dive (W)' : 'Tuck (W)'}
            </button>

            <button
              type="button"
              onClick={() => controllerRef.current?.toggleWingsuitOrJump()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-semibold text-xs border shadow-xl cursor-pointer transition-all active:scale-95 ${
                telemetry.motionState === 'wingsuit'
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400'
              }`}
            >
              <Wind className="w-4 h-4" />
              <span>
                {telemetry.motionState === 'skiing'
                  ? 'Jump / Suit (Space)'
                  : telemetry.motionState === 'airborne'
                    ? 'Open Wingsuit (Space)'
                    : 'Fold Suit (Space)'}
              </span>
            </button>
          </div>

          <div className="hidden sm:block text-[10px] font-mono text-slate-300/80 bg-black/45 px-2.5 py-1 rounded-lg border border-white/10">
            A/D Carve · W/S Dive/Flare · Space/F Wingsuit · C Cam · R Restart
          </div>
        </div>
      )}

      {/* FINISH APRON SUMMARY OVERLAY */}
      {telemetry.finished && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#081222]/96 border border-sky-400/45 p-5 sm:p-6 shadow-2xl text-slate-100">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <CountryFlag country={track.country} size="sm" />
                  <span className="text-[11px] font-mono uppercase tracking-wider text-sky-300">
                    {track.codename} · Arrival
                  </span>
                </div>
                <h2 className="text-xl font-bold text-white mt-1">
                  Touchdown at {track.stationName}!
                </h2>
                <p className="text-xs text-slate-400">{track.name}</p>
              </div>
              <div
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-bold border ${
                  beatPar
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                    : 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>{beatPar ? 'BEAT PAR!' : 'COMPLETE'}</span>
              </div>
            </div>

            {/* Key Run Stats */}
            <div className="grid grid-cols-4 gap-2 mt-4">
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-center">
                <div className="text-[10px] font-mono text-slate-400">TIME</div>
                <div className="font-[Oxanium] tabular-nums text-lg font-bold text-white">
                  {formatRunTime(telemetry.elapsedSec)}
                </div>
                <div className="text-[9.5px] text-slate-400">Par {track.targetParSec}s</div>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-center">
                <div className="text-[10px] font-mono text-slate-400">TOP SPD</div>
                <div className="font-[Oxanium] tabular-nums text-lg font-bold text-sky-300">
                  {topSpeedDisplay}
                </div>
                <div className="text-[9.5px] text-slate-400">km/h</div>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-center">
                <div className="text-[10px] font-mono text-slate-400">SKIM PTS</div>
                <div className="font-[Oxanium] tabular-nums text-lg font-bold text-emerald-300">
                  {telemetry.proximityScore.toLocaleString()}
                </div>
                <div className="text-[9.5px] text-slate-400">
                  {telemetry.ringsHit}/{telemetry.ringsTotal} rings
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-center">
                <div className="text-[10px] font-mono text-slate-400">SCORE</div>
                <div className="font-[Oxanium] tabular-nums text-lg font-bold text-amber-300">
                  {telemetry.score.toLocaleString()}
                </div>
                <div className="text-[9.5px] text-slate-400">
                  {telemetry.gatesHit}/{telemetry.gatesTotal} gates
                </div>
              </div>
            </div>

            {/* Story Dispatch Epilogue + Field Exploration Summary */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/75 border border-slate-800 text-[11px] font-mono">
              <span className="text-amber-300 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                Easter Eggs: {telemetry.eggsFound}/{telemetry.eggsTotal}
              </span>
              <span className="text-sky-300">
                Crevasse Falls: {telemetry.crevasseHits}
              </span>
              <span className="text-rose-300">
                Penguin Ambushes: {telemetry.penguinHits}
              </span>
            </div>

            <div className="mt-3 rounded-xl bg-slate-900/75 border border-sky-500/25 p-3 flex items-start gap-2.5">
              <Radio className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-200 leading-relaxed">{track.storyFinish}</p>
            </div>

            {/* Action Buttons */}
            <div className="mt-5 flex flex-col sm:flex-row gap-2">
              {nextTrack ? (
                <button
                  type="button"
                  onClick={() => {
                    setRunNonce((n) => n + 1);
                    onSelectTrack(nextTrack, startMode);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs shadow-lg cursor-pointer transition-all active:scale-95"
                >
                  <span>Next: Ch {nextTrack.chapter} ({nextTrack.stationName})</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenHub}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs shadow-lg cursor-pointer transition-all active:scale-95"
                >
                  <Award className="w-4 h-4" />
                  <span>Expedition Complete — View All 12</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onEnterStationWalk(track.stationId)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-lg cursor-pointer transition-all active:scale-95"
              >
                <Footprints className="w-4 h-4" />
                <span>Explore {track.stationName}</span>
              </button>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Replay Track</span>
              </button>
              <button
                type="button"
                onClick={onOpenHub}
                className="inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-sky-200 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>All 12 Chapters</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Polar Atlas</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
