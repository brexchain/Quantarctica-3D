import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Crosshair,
  Footprints,
  Gamepad2,
  LogOut,
  Maximize2,
  MessageSquare,
  MessageSquareOff,
  Minimize2,
  Mountain,
  Radio,
  RotateCcw,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  ALPINE_TRACKS,
  saveAlpineRunResult,
  type AlpineTrackSpec,
} from '../data/alpineTracks';
import { AlpineRunSceneController } from '../scene/alpineRunScene';
import type {
  AlpineDifficultyMode,
  AlpineResumeCheckpoint,
  AlpineStartMode,
  AlpineTelemetry,
  StationWeather,
  WalkStationId,
} from '../types';
import { AlpineAudioEngine } from '../utils/alpineAudio';
import {
  exitAppFullscreen,
  isNativeFullscreen,
  requestAppFullscreen,
} from '../utils/fullscreen';
import { CountryFlag } from './CountryFlag';

type TiltStatus = 'off' | 'active' | 'needs-permission' | 'denied' | 'unsupported';
type TiltSignalState = 'waiting' | 'orientation' | 'motion' | 'no-signal';

interface MotionEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const screenAngle = window.screen?.orientation?.angle;
  if (typeof screenAngle === 'number' && Number.isFinite(screenAngle)) return screenAngle;
  const legacyAngle = (window as unknown as { orientation?: number }).orientation;
  return typeof legacyAngle === 'number' && Number.isFinite(legacyAngle) ? legacyAngle : 0;
}

function getOrientationTiltDeg(e: DeviceOrientationEvent): number | null {
  if (e.gamma === null && e.beta === null) return null;
  if (e.gamma === 0 && e.beta === 0 && (e.alpha === 0 || e.alpha === null)) return null;
  const angle = ((getScreenOrientationAngle() % 360) + 360) % 360;
  if (angle === 90) return typeof e.beta === 'number' ? e.beta : null;
  if (angle === 270) return typeof e.beta === 'number' ? -e.beta : null;
  if (angle === 180) return typeof e.gamma === 'number' ? -e.gamma : null;
  return typeof e.gamma === 'number' ? e.gamma : null;
}

function getMotionGravityTiltDeg(e: DeviceMotionEvent): number | null {
  const g = e.accelerationIncludingGravity;
  if (!g) return null;
  const gx = g.x;
  const gy = g.y;
  const gz = g.z;
  if (typeof gx !== 'number' || typeof gy !== 'number' || typeof gz !== 'number') return null;
  const mag = Math.hypot(gx, gy, gz);
  if (mag < 1.5) return null;

  const angle = ((getScreenOrientationAngle() % 360) + 360) % 360;
  // W3C gravity normal vector projected onto phone axes: + = tilt RIGHT
  let lat = -gx;
  let ref = Math.hypot(gy, gz);
  if (angle === 180) {
    lat = gx;
  } else if (angle === 90) {
    lat = gy;
    ref = Math.hypot(gx, gz);
  } else if (angle === 270) {
    lat = -gy;
    ref = Math.hypot(gx, gz);
  }
  return (Math.atan2(lat, Math.max(0.5, ref)) * 180) / Math.PI;
}

function shortestAngleDiffDeg(current: number, baseline: number): number {
  let diff = current - baseline;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  return diff;
}

function isTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0 ||
    'ontouchstart' in window
  );
}

interface SwipeDismissProps {
  onDismiss: () => void;
  className?: string;
  direction?: 'horizontal-or-up' | 'horizontal-or-down';
  children: React.ReactNode;
}

function SwipeDismiss({
  onDismiss,
  className = '',
  direction = 'horizontal-or-up',
  children,
}: SwipeDismissProps) {
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const elRef = useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={elRef}
      className={`touch-none pointer-events-auto transition-opacity ${className}`}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        startRef.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!startRef.current || !elRef.current) return;
        const dx = e.clientX - startRef.current.x;
        const dy = e.clientY - startRef.current.y;
        const effY = direction === 'horizontal-or-up' ? Math.min(0, dy) : Math.max(0, dy);
        elRef.current.style.transition = 'none';
        elRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${effY.toFixed(1)}px, 0)`;
        elRef.current.style.opacity = String(
          Math.max(0.25, 1 - (Math.abs(dx) + Math.abs(effY)) / 140)
        );
      }}
      onPointerUp={(e) => {
        if (!startRef.current || !elRef.current) return;
        const dx = e.clientX - startRef.current.x;
        const dy = e.clientY - startRef.current.y;
        startRef.current = null;
        const swipedVert =
          direction === 'horizontal-or-up' ? dy < -34 : dy > 34;
        if (Math.abs(dx) > 46 || swipedVert) {
          onDismiss();
        } else {
          elRef.current.style.transition = 'transform 160ms ease, opacity 160ms ease';
          elRef.current.style.transform = 'translate3d(0, 0, 0)';
          elRef.current.style.opacity = '1';
        }
      }}
      onPointerCancel={() => {
        startRef.current = null;
        if (elRef.current) {
          elRef.current.style.transition = 'transform 160ms ease, opacity 160ms ease';
          elRef.current.style.transform = 'translate3d(0, 0, 0)';
          elRef.current.style.opacity = '1';
        }
      }}
    >
      {children}
    </div>
  );
}

interface AlpineRunViewProps {
  track: AlpineTrackSpec;
  startMode: AlpineStartMode;
  difficultyMode?: AlpineDifficultyMode;
  onChangeDifficulty?: (mode: AlpineDifficultyMode) => void;
  routeQueue?: AlpineTrackSpec[];
  routeIndex?: number;
  onAdvanceRoute?: () => void;
  weatherByStation?: Record<string, StationWeather>;
  resumeCheckpoint?: AlpineResumeCheckpoint | null;
  onSelectTrack: (track: AlpineTrackSpec, mode: AlpineStartMode) => void;
  onEnterStationWalk: (stationId: WalkStationId) => void;
  onEnterBermuda?: (checkpoint: AlpineResumeCheckpoint) => void;
  onAnomalyWarp?: (stationId: WalkStationId, stationLabel: string) => void;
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
  difficultyMode = 'easy',
  onChangeDifficulty,
  routeQueue,
  routeIndex = 0,
  onAdvanceRoute,
  weatherByStation,
  resumeCheckpoint,
  onSelectTrack,
  onEnterStationWalk,
  onEnterBermuda,
  onAnomalyWarp,
  onOpenHub,
  onExit,
  onContextLost,
}: AlpineRunViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AlpineRunSceneController | null>(null);
  const audioRef = useRef<AlpineAudioEngine | null>(null);
  const stationWeather = weatherByStation?.[track.stationId];

  const [muted, setMuted] = useState(false);
  const [runNonce, setRunNonce] = useState(0);
  const topSpeedRef = useRef(0);
  const savedFinishRef = useRef(false);
  const [topSpeedDisplay, setTopSpeedDisplay] = useState(0);

  // Dual-thumb pressed states & action button state
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);
  const [tuckPressed, setTuckPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);

  // Fullscreen & Motion Sensor Tilt Steering
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? isNativeFullscreen() : false
  );
  const [tiltStatus, setTiltStatus] = useState<TiltStatus>('off');
  const [tiltSignal, setTiltSignal] = useState<TiltSignalState>('waiting');
  const [tiltInverted, setTiltInverted] = useState(false);
  const tiltInvertedRef = useRef(false);
  const tiltZeroRef = useRef<number | null>(null);
  const tiltFilteredRef = useRef(0);
  const tiltOrientationRef = useRef<number>(0);
  const tiltBarThumbRef = useRef<HTMLDivElement | null>(null);
  const tiltDegLabelRef = useRef<HTMLSpanElement | null>(null);
  const tiltActiveRef = useRef(false);
  const finishedRef = useRef(false);

  // Swipeable HUD, controls & message visibility states (keeps middle view clear)
  const [topMenuOpen, setTopMenuOpen] = useState(true);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [messagesEnabled, setMessagesEnabled] = useState(true);
  const [dismissedCallout, setDismissedCallout] = useState<string | null>(null);
  const [dismissedWildlife, setDismissedWildlife] = useState<string | null>(null);
  const [dismissedFactTitle, setDismissedFactTitle] = useState<string | null>(null);
  const [dismissedStory, setDismissedStory] = useState<string | null>(null);

  const topSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const bottomSwipeRef = useRef<{ x: number; y: number } | null>(null);

  const [telemetry, setTelemetry] = useState<AlpineTelemetry>({
    trackId: track.id,
    motionState: startMode === 'wingsuit' ? 'wingsuit' : 'skiing',
    camMode: 'chase',
    difficultyMode,
    speedKmh: startMode === 'wingsuit' ? 155 : difficultyMode === 'easy' ? 72 : 94,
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
      onEnterBermuda,
      onAnomalyWarp,
      resumeCheckpoint: runNonce === 0 ? resumeCheckpoint : null,
    });
    ctrl.setDifficultyMode(difficultyMode);
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track.id, startMode, runNonce, resumeCheckpoint]);

  useEffect(() => {
    controllerRef.current?.setDifficultyMode(difficultyMode);
  }, [difficultyMode, track.id, startMode, runNonce]);

  useEffect(() => {
    controllerRef.current?.setLiveWeather(stationWeather);
  }, [stationWeather, track.id, runNonce]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.ensureStarted();
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    tiltInvertedRef.current = tiltInverted;
  }, [tiltInverted]);

  const resetTiltOutput = useCallback(() => {
    tiltFilteredRef.current = 0;
    controllerRef.current?.setInput('steerAnalog', 0);
    if (tiltBarThumbRef.current) {
      tiltBarThumbRef.current.style.transform = 'translate(-50%, -50%)';
    }
    if (tiltDegLabelRef.current) {
      tiltDegLabelRef.current.textContent = '0°';
    }
  }, []);

  const recalibrateTilt = useCallback(() => {
    tiltZeroRef.current = null;
    tiltOrientationRef.current = getScreenOrientationAngle();
    resetTiltOutput();
  }, [resetTiltOutput]);

  const disableTilt = useCallback(() => {
    tiltActiveRef.current = false;
    tiltZeroRef.current = null;
    setTiltStatus('off');
    setTiltSignal('waiting');
    resetTiltOutput();
  }, [resetTiltOutput]);

  const requestSensorPermissionsSync = useCallback((): {
    needsPrompt: boolean;
    promise: Promise<'granted' | 'denied' | 'error'>;
  } | null => {
    if (typeof window === 'undefined') return null;
    const oriApi =
      typeof DeviceOrientationEvent !== 'undefined'
        ? (DeviceOrientationEvent as unknown as MotionEventWithPermission)
        : null;
    const motApi =
      typeof DeviceMotionEvent !== 'undefined'
        ? (DeviceMotionEvent as unknown as MotionEventWithPermission)
        : null;

    const reqOri =
      oriApi && typeof oriApi.requestPermission === 'function'
        ? oriApi.requestPermission
        : null;
    const reqMot =
      motApi && typeof motApi.requestPermission === 'function'
        ? motApi.requestPermission
        : null;

    if (!reqOri && !reqMot) return null;

    // Invoke synchronously inside the user tap gesture so iOS 13+ Safari approves cleanly!
    const calls: Array<Promise<'granted' | 'denied'>> = [];
    try {
      if (reqOri) calls.push(reqOri());
      if (reqMot) calls.push(reqMot());
    } catch {
      return { needsPrompt: true, promise: Promise.resolve('error') };
    }

    return {
      needsPrompt: true,
      promise: Promise.allSettled(calls).then((results) => {
        const anyGranted = results.some(
          (r) => r.status === 'fulfilled' && r.value === 'granted'
        );
        if (anyGranted) return 'granted';
        const anyDenied = results.some(
          (r) => r.status === 'fulfilled' && r.value === 'denied'
        );
        return anyDenied ? 'denied' : 'error';
      }),
    };
  }, []);

  const activateTiltStreams = useCallback(() => {
    tiltZeroRef.current = null;
    tiltOrientationRef.current = getScreenOrientationAngle();
    tiltFilteredRef.current = 0;
    tiltActiveRef.current = true;
    setTiltSignal('waiting');
    setTiltStatus('active');
  }, []);

  const enableTilt = useCallback(async (): Promise<boolean> => {
    if (
      typeof window === 'undefined' ||
      (typeof DeviceOrientationEvent === 'undefined' &&
        typeof DeviceMotionEvent === 'undefined')
    ) {
      setTiltStatus('unsupported');
      return false;
    }

    const perm = requestSensorPermissionsSync();
    if (perm) {
      const outcome = await perm.promise;
      if (outcome !== 'granted') {
        tiltActiveRef.current = false;
        setTiltStatus(outcome === 'denied' ? 'denied' : 'needs-permission');
        resetTiltOutput();
        return false;
      }
    }

    activateTiltStreams();
    return true;
  }, [activateTiltStreams, requestSensorPermissionsSync, resetTiltOutput]);

  const handleToggleTilt = useCallback(() => {
    audioRef.current?.ensureStarted();
    if (tiltStatus === 'active') {
      disableTilt();
    } else {
      void enableTilt();
    }
  }, [disableTilt, enableTilt, tiltStatus]);

  const handleToggleFullscreen = useCallback(() => {
    audioRef.current?.ensureStarted();
    if (isNativeFullscreen() || isFullscreen) {
      void exitAppFullscreen().then(() => setIsFullscreen(false));
      return;
    }

    // Request motion sensor permission synchronously during the exact same tap gesture for iOS!
    const touchDevice = isTouchCapableDevice();
    const perm =
      touchDevice && !tiltActiveRef.current ? requestSensorPermissionsSync() : null;

    const fsPromise = requestAppFullscreen(touchDevice);
    void fsPromise.then((entered) => {
      setIsFullscreen(entered || isNativeFullscreen());
    });

    if (touchDevice && !tiltActiveRef.current) {
      if (perm) {
        void perm.promise.then((outcome) => {
          if (outcome === 'granted') {
            activateTiltStreams();
          } else {
            setTiltStatus(outcome === 'denied' ? 'denied' : 'needs-permission');
          }
        });
      } else if (
        typeof DeviceOrientationEvent !== 'undefined' ||
        typeof DeviceMotionEvent !== 'undefined'
      ) {
        activateTiltStreams();
      } else {
        setTiltStatus('unsupported');
      }
    }
  }, [activateTiltStreams, isFullscreen, requestSensorPermissionsSync]);

  // Keep finishedRef synced and zero analog steering when run finishes
  useEffect(() => {
    finishedRef.current = telemetry.finished;
    if (telemetry.finished) {
      resetTiltOutput();
      setLeftPressed(false);
      setRightPressed(false);
      setTuckPressed(false);
    }
  }, [resetTiltOutput, telemetry.finished]);

  // Track fullscreen changes (e.g., user presses Esc or OS gesture)
  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(isNativeFullscreen());
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  // Triple-source tilt listener: deviceorientation -> deviceorientationabsolute -> devicemotion gravity
  useEffect(() => {
    if (tiltStatus !== 'active') return;

    const DEADZONE_DEG = 1.8;
    const MAX_TILT_DEG = 18.0;
    const SMOOTH_ALPHA = 0.34;

    let gotOrientationSample = false;
    let activeSource: TiltSignalState = 'waiting';
    let sampleCount = 0;

    const applyAngleDeg = (rawDeg: number, source: 'orientation' | 'motion') => {
      if (!tiltActiveRef.current || finishedRef.current) return;

      const oriAngle = getScreenOrientationAngle();
      if (oriAngle !== tiltOrientationRef.current) {
        tiltOrientationRef.current = oriAngle;
        tiltZeroRef.current = null;
      }

      if (activeSource !== source) {
        activeSource = source;
        setTiltSignal(source);
      }

      // Skip very first sample (~warm-up) so Android doesn't calibrate on a zero/stale packet
      sampleCount += 1;
      if (tiltZeroRef.current === null) {
        if (sampleCount >= 2 || source === 'motion') {
          tiltZeroRef.current = rawDeg;
        }
        return;
      }

      let deltaDeg = shortestAngleDiffDeg(rawDeg, tiltZeroRef.current);
      if (tiltInvertedRef.current) deltaDeg = -deltaDeg;

      const absDelta = Math.abs(deltaDeg);
      let normalized = 0;
      if (absDelta > DEADZONE_DEG) {
        const scaled = (absDelta - DEADZONE_DEG) / (MAX_TILT_DEG - DEADZONE_DEG);
        normalized = Math.sign(deltaDeg) * Math.min(1, scaled);
      }

      const nextFiltered =
        tiltFilteredRef.current + (normalized - tiltFilteredRef.current) * SMOOTH_ALPHA;
      tiltFilteredRef.current = Math.abs(nextFiltered) < 0.008 ? 0 : nextFiltered;

      controllerRef.current?.setInput('steerAnalog', tiltFilteredRef.current);

      if (tiltBarThumbRef.current) {
        const offsetPx = tiltFilteredRef.current * 38;
        tiltBarThumbRef.current.style.transform = `translate(calc(-50% + ${offsetPx.toFixed(1)}px), -50%)`;
      }
      if (tiltDegLabelRef.current) {
        const rounded = Math.round(deltaDeg);
        tiltDegLabelRef.current.textContent = `${rounded > 0 ? '+' : ''}${rounded}°`;
      }
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      const deg = getOrientationTiltDeg(e);
      if (deg === null || !Number.isFinite(deg)) return;
      gotOrientationSample = true;
      applyAngleDeg(deg, 'orientation');
    };

    const onMotion = (e: DeviceMotionEvent) => {
      // Prefer gyroscope orientation whenever it is delivering live samples
      if (gotOrientationSample) return;
      const deg = getMotionGravityTiltDeg(e);
      if (deg === null || !Number.isFinite(deg)) return;
      applyAngleDeg(deg, 'motion');
    };

    const onOrientationChange = () => {
      tiltZeroRef.current = null;
      tiltOrientationRef.current = getScreenOrientationAngle();
      sampleCount = 0;
      resetTiltOutput();
    };

    window.addEventListener('deviceorientation', onOrientation, true);
    window.addEventListener('deviceorientationabsolute' as keyof WindowEventMap, onOrientation as EventListener, true);
    window.addEventListener('devicemotion', onMotion, true);
    window.addEventListener('orientationchange', onOrientationChange);

    const noSignalTimer = window.setTimeout(() => {
      if (activeSource === 'waiting' && tiltActiveRef.current) {
        setTiltSignal('no-signal');
      }
    }, 1500);

    return () => {
      window.clearTimeout(noSignalTimer);
      window.removeEventListener('deviceorientation', onOrientation, true);
      window.removeEventListener(
        'deviceorientationabsolute' as keyof WindowEventMap,
        onOrientation as EventListener,
        true
      );
      window.removeEventListener('devicemotion', onMotion, true);
      window.removeEventListener('orientationchange', onOrientationChange);
      resetTiltOutput();
    };
  }, [resetTiltOutput, tiltStatus]);

  const handleRestart = useCallback(() => {
    topSpeedRef.current = 0;
    savedFinishRef.current = false;
    setTopSpeedDisplay(0);
    setLeftPressed(false);
    setRightPressed(false);
    setTuckPressed(false);
    resetTiltOutput();
    controllerRef.current?.resetRun(startMode);
  }, [resetTiltOutput, startMode]);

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
      } else if (k === 'q' && !e.repeat) {
        e.preventDefault();
        controllerRef.current?.sideJump(-1);
      } else if (k === 'e' && !e.repeat) {
        e.preventDefault();
        controllerRef.current?.sideJump(1);
      } else if (k === 'c' && !e.repeat) {
        controllerRef.current?.cycleCameraMode();
      } else if (k === 'r' && !e.repeat) {
        handleRestart();
      } else if (k === 'm' && !e.repeat) {
        handleToggleMute();
      } else if (k === 'h' && !e.repeat) {
        setTopMenuOpen((prev) => {
          const next = !prev;
          setControlsOpen(next);
          return next;
        });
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
      setLeftPressed(false);
      setRightPressed(false);
      setTuckPressed(false);
      resetTiltOutput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleRestart, handleToggleMute, onExit, resetTiltOutput]);

  const beatPar = telemetry.elapsedSec <= track.targetParSec;

  const visibleCallout =
    messagesEnabled && telemetry.calloutText && telemetry.calloutText !== dismissedCallout
      ? telemetry.calloutText
      : null;
  const visibleWildlife =
    messagesEnabled && telemetry.wildlifeNearby && telemetry.wildlifeNearby !== dismissedWildlife
      ? telemetry.wildlifeNearby
      : null;
  const visibleFact =
    messagesEnabled && telemetry.factCard && telemetry.factCard.title !== dismissedFactTitle
      ? telemetry.factCard
      : null;
  const visibleStory =
    messagesEnabled && telemetry.storyDispatch && telemetry.storyDispatch !== dismissedStory
      ? telemetry.storyDispatch
      : null;

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden bg-[#060c18] select-none"
      onPointerDown={() => audioRef.current?.ensureStarted()}
    >
      {/* 3D WebGL Viewport */}
      <div ref={mountRef} className="w-full h-full" />

      {/* TOP HUD BAR (swipe UP or tap collapse chevron to tuck away) */}
      {topMenuOpen ? (
        <div
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            topSwipeRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            if (!topSwipeRef.current) return;
            const dy = e.clientY - topSwipeRef.current.y;
            topSwipeRef.current = null;
            if (dy < -28) setTopMenuOpen(false);
          }}
          onPointerCancel={() => {
            topSwipeRef.current = null;
          }}
          className="fixed top-2 sm:top-3 inset-x-2 sm:inset-x-4 z-20 pointer-events-none flex items-start justify-between gap-2"
        >
          {/* Left: Track Identity & Progress */}
          <div className="pointer-events-auto flex flex-col gap-1 bg-black/52 backdrop-blur-md border border-white/12 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-2xl max-w-[46vw] sm:max-w-md">
            <div className="flex items-center gap-1.5 min-w-0">
              <CountryFlag country={track.country} size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[9.5px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                    {track.codename}
                  </span>
                  {routeQueue && routeQueue.length > 1 && (
                    <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/45 whitespace-nowrap">
                      Stop {routeIndex + 1}/{routeQueue.length}
                    </span>
                  )}
                  <span className="hidden sm:inline text-[10px] text-slate-400">·</span>
                  <span className="hidden sm:inline text-[10px] text-slate-300 truncate">
                    {track.stationName}
                  </span>
                  {stationWeather && (
                    <>
                      <span className="hidden md:inline text-[10px] text-slate-500">·</span>
                      <span className="hidden md:inline text-[10px] font-mono text-cyan-200 whitespace-nowrap">
                        {stationWeather.temperatureC.toFixed(0)}°C · {stationWeather.windSpeedMs.toFixed(0)} m/s
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[11px] sm:text-sm font-semibold text-white truncate">
                  {track.name}
                </div>
              </div>
            </div>

            {/* Progress Bar to Station */}
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1 rounded-full bg-white/12 overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    telemetry.motionState === 'wingsuit'
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                      : 'bg-gradient-to-r from-sky-400 to-amber-300'
                  }`}
                  style={{ width: `${telemetry.progressPct}%` }}
                />
              </div>
              <span className="font-[Oxanium] tabular-nums text-[10px] font-semibold text-sky-200 w-8 text-right">
                {Math.round(telemetry.progressPct)}%
              </span>
            </div>
          </div>

          {/* Center: Timer & Motion Mode */}
          <div className="hidden lg:flex pointer-events-auto items-center gap-3 bg-black/55 backdrop-blur-md border border-white/12 rounded-xl px-3.5 py-2 shadow-2xl">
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
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 flex-wrap justify-end max-w-[52vw] sm:max-w-none">
            {onChangeDifficulty && (
              <div
                className="flex items-center rounded-xl bg-black/62 border border-white/15 p-0.5 text-[10px] sm:text-[11px] font-mono font-bold"
                role="group"
                aria-label="Ski difficulty mode"
              >
                <button
                  type="button"
                  onClick={() => onChangeDifficulty('easy')}
                  title="Easy Mode: slower speed, gentle steering, glowing safe lane guide & obstacle warnings"
                  className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                    difficultyMode === 'easy'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Easy
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDifficulty('normal')}
                  title="Normal Mode: full manual carving & faster downhill speed"
                  className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                    difficultyMode === 'normal'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Normal
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleToggleTilt}
              title={
                tiltStatus === 'active'
                  ? 'Phone Tilt Steering Active (click to turn off)'
                  : tiltStatus === 'unsupported'
                    ? 'Motion sensors unavailable on this browser'
                    : 'Enable Phone Tilt Steering (left / right lean)'
              }
              aria-label={tiltStatus === 'active' ? 'Disable Tilt Steering' : 'Enable Tilt Steering'}
              aria-pressed={tiltStatus === 'active'}
              className={`flex items-center gap-1 px-2 py-1.5 sm:py-2 rounded-xl backdrop-blur-md border text-xs font-medium cursor-pointer transition-colors ${
                tiltStatus === 'active'
                  ? 'bg-cyan-500/25 border-cyan-300/70 text-cyan-100 shadow-lg shadow-cyan-500/15'
                  : tiltStatus === 'needs-permission'
                    ? 'bg-amber-500/25 border-amber-300/75 text-amber-100 animate-pulse'
                    : tiltStatus === 'denied' || tiltStatus === 'unsupported'
                      ? 'bg-black/45 border-white/10 text-slate-400'
                      : 'bg-black/55 hover:bg-slate-800/85 border-white/12 text-slate-100'
              }`}
            >
              <Smartphone
                className={`w-3.5 h-3.5 ${
                  tiltStatus === 'active'
                    ? 'text-cyan-300'
                    : tiltStatus === 'needs-permission'
                      ? 'text-amber-300'
                      : 'text-slate-300'
                }`}
              />
              <span className="hidden sm:inline">
                {tiltStatus === 'active' ? 'Tilt On' : 'Tilt'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={
                isFullscreen
                  ? 'Exit Fullscreen'
                  : 'Fullscreen (auto-enables mobile tilt steering)'
              }
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              className={`p-1.5 sm:p-2 rounded-xl backdrop-blur-md border text-slate-100 cursor-pointer transition-colors ${
                isFullscreen
                  ? 'bg-emerald-500/25 border-emerald-300/60 text-emerald-100'
                  : 'bg-black/55 hover:bg-slate-800/85 border-white/12'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-300" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMessagesEnabled((m) => !m)}
              title={messagesEnabled ? 'Hide Pop-up Messages' : 'Show Pop-up Messages'}
              aria-label={messagesEnabled ? 'Hide Messages' : 'Show Messages'}
              aria-pressed={messagesEnabled}
              className={`p-1.5 sm:p-2 rounded-xl backdrop-blur-md border cursor-pointer transition-colors ${
                messagesEnabled
                  ? 'bg-black/55 hover:bg-slate-800/85 border-white/12 text-sky-200'
                  : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
              }`}
            >
              {messagesEnabled ? (
                <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <MessageSquareOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setControlsOpen((c) => !c)}
              title={controlsOpen ? 'Hide On-Screen Controls' : 'Show On-Screen Controls'}
              aria-label={controlsOpen ? 'Hide On-Screen Controls' : 'Show On-Screen Controls'}
              className={`p-1.5 sm:p-2 rounded-xl backdrop-blur-md border cursor-pointer transition-colors ${
                controlsOpen
                  ? 'bg-black/55 hover:bg-slate-800/85 border-white/12 text-emerald-200'
                  : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              onClick={() => controllerRef.current?.cycleCameraMode()}
              title="Cycle Camera (C): Chase / Visor FPV / Cinematic"
              className="flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-xs font-medium text-slate-100 cursor-pointer transition-colors"
            >
              <Camera className="w-3.5 h-3.5 text-sky-300" />
              <span className="hidden sm:inline capitalize">{telemetry.camMode}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              title="Toggle Audio (M)"
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="p-1.5 sm:p-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-slate-100 cursor-pointer transition-colors"
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300" />
              )}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              title="Restart Track (R)"
              aria-label="Restart Track"
              className="p-1.5 sm:p-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-slate-100 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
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
              onClick={() => setTopMenuOpen(false)}
              title="Hide Top Menu (H)"
              aria-label="Hide Top Menu"
              className="p-1.5 sm:p-2 rounded-xl bg-black/55 hover:bg-slate-800/85 backdrop-blur-md border border-white/12 text-slate-200 cursor-pointer transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              onClick={onExit}
              title="Return to Polar Atlas (Esc)"
              className="flex items-center gap-1 px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 border border-rose-400/60 text-xs font-semibold text-white cursor-pointer transition-colors shadow-lg"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      ) : (
        /* Restorable Top Menu Handle (tap OR swipe DOWN to bring top menu back) */
        <button
          type="button"
          onClick={() => setTopMenuOpen(true)}
          onPointerDown={(e) => {
            topSwipeRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            if (!topSwipeRef.current) return;
            const dy = e.clientY - topSwipeRef.current.y;
            topSwipeRef.current = null;
            if (dy > 14) setTopMenuOpen(true);
          }}
          aria-label="Show Menu"
          className="fixed top-1.5 left-1/2 -translate-x-1/2 z-20 touch-none inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/48 hover:bg-black/75 backdrop-blur-md border border-white/20 text-[10.5px] font-mono text-slate-100 shadow-lg cursor-pointer"
        >
          <ChevronDown className="w-3.5 h-3.5 text-sky-300" />
          <span>Menu</span>
          {tiltStatus === 'active' && <span className="w-1.5 h-1.5 rounded-full bg-cyan-300" />}
        </button>
      )}

      {/* COMPACT MISSION TASK TRACKER PILL (Top-Left below header, never occludes center) */}
      {!telemetry.finished && telemetry.tasksTotal !== undefined && telemetry.tasksTotal > 0 && telemetry.activeTaskLabel && (
        <div
          className={`fixed ${
            topMenuOpen ? 'top-[62px] sm:top-[70px]' : 'top-9'
          } left-2.5 sm:left-3.5 z-10 pointer-events-none inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-black/62 border text-[10px] sm:text-[11px] font-mono shadow-lg ${
            telemetry.activeTaskKind === 'rescue'
              ? 'border-rose-400/65 text-rose-100'
              : telemetry.activeTaskKind === 'help'
                ? 'border-sky-400/65 text-sky-100'
                : telemetry.activeTaskKind === 'gold'
                  ? 'border-amber-400/65 text-amber-100'
                  : 'border-emerald-400/65 text-emerald-100'
          }`}
        >
          <span className="font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10">
            {telemetry.activeTaskKind === 'rescue'
              ? 'RESCUE'
              : telemetry.activeTaskKind === 'help'
                ? 'HELP'
                : telemetry.activeTaskKind === 'gold'
                  ? 'GOLD'
                  : 'DONE'}
          </span>
          <span className="font-semibold truncate max-w-[140px] sm:max-w-[200px]">
            {telemetry.activeTaskLabel}
          </span>
          {telemetry.activeTaskDistM !== null && telemetry.activeTaskDistM !== undefined && (
            <span className="tabular-nums opacity-85">
              {telemetry.activeTaskSide === 'left'
                ? '← '
                : telemetry.activeTaskSide === 'right'
                  ? '→ '
                  : '↑ '}
              {telemetry.activeTaskDistM}m
            </span>
          )}
          <span className="text-[9.5px] opacity-75 pl-1 border-l border-white/15">
            {telemetry.tasksDone ?? 0}/{telemetry.tasksTotal}
          </span>
        </div>
      )}

      {/* TOP-EDGE MESSAGES & EASY-MODE OBSTACLE GUIDE (pinned cleanly below header, zero backdrop-blur) */}
      {!telemetry.finished &&
        ((difficultyMode === 'easy' && telemetry.hazardWarning) ||
          visibleCallout ||
          visibleWildlife ||
          visibleFact) && (
        <div
          className={`fixed ${
            topMenuOpen ? 'top-[62px] sm:top-[72px]' : 'top-9'
          } inset-x-2 z-20 pointer-events-none flex flex-col items-center gap-1 max-h-[22vh] overflow-hidden`}
        >
          {difficultyMode === 'easy' && telemetry.hazardWarning && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-950/88 border border-emerald-400/70 text-emerald-100 text-[10.5px] sm:text-xs font-mono font-semibold shadow-lg max-w-[88vw] sm:max-w-lg">
              {telemetry.hazardWarning.includes('Anomaly') ? (
                <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              ) : telemetry.hazardWarning.includes('Crevasse') ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <Compass className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              )}
              <span className="truncate">{telemetry.hazardWarning}</span>
            </div>
          )}
          {visibleCallout && (
            <SwipeDismiss
              onDismiss={() => setDismissedCallout(visibleCallout)}
              direction="horizontal-or-up"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/72 border border-sky-400/50 text-sky-100 font-[Oxanium] text-[10.5px] sm:text-xs font-bold tracking-wider uppercase shadow-lg"
            >
              <span>{visibleCallout}</span>
              <button
                type="button"
                onClick={() => setDismissedCallout(visibleCallout)}
                aria-label="Close callout"
                className="p-0.5 rounded-full hover:bg-white/15 text-sky-200 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </SwipeDismiss>
          )}
          {visibleFact ? (
            <SwipeDismiss
              onDismiss={() => setDismissedFactTitle(visibleFact.title)}
              direction="horizontal-or-up"
              className={`max-w-[88vw] sm:max-w-md px-2.5 py-1.5 rounded-xl border shadow-xl text-left ${
                visibleFact.kind === 'anomaly'
                  ? 'bg-purple-950/92 border-cyan-400/75 text-cyan-100'
                  : visibleFact.kind === 'easter-egg' || visibleFact.kind === 'gold'
                    ? 'bg-amber-950/90 border-amber-400/65 text-amber-100'
                    : visibleFact.kind === 'rescue'
                      ? 'bg-rose-950/90 border-rose-400/70 text-rose-100'
                      : visibleFact.kind === 'help'
                        ? 'bg-sky-950/90 border-sky-400/70 text-sky-100'
                        : visibleFact.kind === 'penguin-air'
                          ? 'bg-orange-950/92 border-orange-400/75 text-orange-100'
                          : visibleFact.kind === 'trap'
                            ? 'bg-yellow-950/92 border-yellow-400/75 text-yellow-100'
                            : visibleFact.kind === 'penguin'
                              ? 'bg-rose-950/88 border-amber-400/65 text-amber-100'
                              : 'bg-sky-950/90 border-rose-400/65 text-sky-100'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[9.5px] sm:text-[10.5px] font-mono font-bold uppercase tracking-wider">
                    {visibleFact.kind === 'easter-egg' ? (
                      <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3 h-3 text-rose-300 shrink-0" />
                    )}
                    <span className="truncate">{visibleFact.title}</span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] leading-tight opacity-95 line-clamp-2">
                    {visibleFact.detail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedFactTitle(visibleFact.title)}
                  aria-label="Dismiss card"
                  className="p-0.5 rounded hover:bg-white/15 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </SwipeDismiss>
          ) : telemetry.stopped ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/88 border border-sky-400/55 text-sky-200 text-[10.5px] sm:text-xs font-mono shadow-lg">
              <span>Stopped (0 km/h) · Drag mouse to look around · Hold Tuck (W) to ski</span>
            </div>
          ) : (
            visibleWildlife && (
              <SwipeDismiss
                onDismiss={() => setDismissedWildlife(visibleWildlife)}
                direction="horizontal-or-up"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/82 border border-amber-400/50 text-amber-200 text-[10px] sm:text-[11px] font-medium shadow-lg"
              >
                <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                <span className="truncate max-w-[66vw]">{visibleWildlife}</span>
                <button
                  type="button"
                  onClick={() => setDismissedWildlife(visibleWildlife)}
                  aria-label="Close wildlife notice"
                  className="p-0.5 rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </SwipeDismiss>
            )
          )}
        </div>
      )}

      {/* BOTTOM-EDGE STORY RADIO SUBTITLE (sits BELOW the clear middle viewport, swipeable + close button) */}
      {visibleStory && !telemetry.finished && tiltStatus !== 'active' && (
        <div
          className={`fixed ${
            controlsOpen ? 'bottom-3 left-[84px] right-[84px] sm:bottom-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(460px,calc(100vw-200px))]' : 'bottom-11 left-1/2 -translate-x-1/2 w-[90vw] max-w-md'
          } z-20 pointer-events-none flex justify-center`}
        >
          <SwipeDismiss
            onDismiss={() => setDismissedStory(visibleStory)}
            direction="horizontal-or-down"
            className="w-full max-w-md flex items-start gap-2 px-2.5 py-1.5 rounded-xl bg-black/62 backdrop-blur-md border border-sky-400/35 shadow-xl"
          >
            <Radio className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
            <div className="text-[10px] sm:text-[11px] text-slate-100 leading-tight line-clamp-2 min-w-0 flex-1">
              <span className="hidden sm:inline font-mono text-[9.5px] uppercase tracking-wider text-sky-300 mr-1.5">
                Radio:
              </span>
              {visibleStory}
            </div>
            <button
              type="button"
              onClick={() => setDismissedStory(visibleStory)}
              aria-label="Dismiss radio message"
              className="p-0.5 rounded hover:bg-white/15 text-slate-300 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </SwipeDismiss>
        </div>
      )}

      {/* CONTROLS & TELEMETRY (swipeable down to hide, restorable from bottom pill) */}
      {!telemetry.finished && controlsOpen ? (
        <>
          {/* BOTTOM LEFT: COMPACT TELEMETRY (above left thumb pad, swipe down to hide controls) */}
          <div
            onPointerDown={(e) => {
              bottomSwipeRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              if (!bottomSwipeRef.current) return;
              const dy = e.clientY - bottomSwipeRef.current.y;
              bottomSwipeRef.current = null;
              if (dy > 26) setControlsOpen(false);
            }}
            onPointerCancel={() => {
              bottomSwipeRef.current = null;
            }}
            className="fixed bottom-[90px] sm:bottom-[96px] left-3 z-20 pointer-events-auto flex items-end gap-2 touch-none"
          >
            <div className="bg-black/50 backdrop-blur-md border border-white/12 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-xl">
              <div className="flex items-baseline gap-1">
                <span className="font-[Oxanium] tabular-nums text-xl sm:text-3xl font-bold text-white leading-none">
                  {telemetry.speedKmh}
                </span>
                <span className="text-[10px] font-mono text-sky-300">km/h</span>
                <button
                  type="button"
                  onClick={() => setControlsOpen(false)}
                  aria-label="Hide Controls"
                  title="Hide On-Screen Controls"
                  className="ml-1 p-0.5 rounded hover:bg-white/15 text-slate-300 cursor-pointer"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[9.5px] sm:text-[10.5px] font-mono tabular-nums">
                <span className="text-slate-300">
                  AGL <strong className="text-white">{telemetry.aglM.toFixed(0)}m</strong>
                </span>
                <span
                  className={
                    telemetry.proximityActive ? 'text-emerald-300 font-bold' : 'text-slate-400'
                  }
                >
                  W <strong className="text-slate-200">{telemetry.cliffProximityM.toFixed(0)}m</strong>
                </span>
              </div>
            </div>

            <div className="hidden sm:block bg-black/50 backdrop-blur-md border border-white/12 rounded-xl px-3 py-2 shadow-xl text-[11px] font-mono tabular-nums">
              <div className="text-slate-400 flex items-center justify-between gap-3">
                <span>
                  SCORE{' '}
                  <strong className="font-[Oxanium] text-base text-amber-300 ml-1">
                    {telemetry.score.toLocaleString()}
                  </strong>
                </span>
                <span className="text-emerald-300 font-semibold">
                  Eggs {telemetry.eggsFound}/{telemetry.eggsTotal}
                </span>
              </div>
              <div className="text-slate-300 mt-0.5 flex items-center gap-2.5">
                <span>
                  Gates {telemetry.gatesHit}/{telemetry.gatesTotal}
                </span>
                <span>
                  Rings {telemetry.ringsHit}/{telemetry.ringsTotal}
                </span>
              </div>
            </div>
          </div>

          {/* ERGONOMIC LEFT THUMB STEER BUTTON */}
          <button
            type="button"
            aria-label="Steer Left"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              audioRef.current?.ensureStarted();
              setLeftPressed(true);
              controllerRef.current?.setInput('left', true);
            }}
            onPointerUp={() => {
              setLeftPressed(false);
              controllerRef.current?.setInput('left', false);
            }}
            onPointerCancel={() => {
              setLeftPressed(false);
              controllerRef.current?.setInput('left', false);
            }}
            onLostPointerCapture={() => {
              setLeftPressed(false);
              controllerRef.current?.setInput('left', false);
            }}
            className={`fixed bottom-3 left-3 z-20 touch-none select-none w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] rounded-2xl border backdrop-blur-md flex flex-col items-center justify-center gap-0.5 shadow-2xl cursor-pointer transition-all ${
              leftPressed
                ? 'bg-sky-500/45 border-sky-300 text-white scale-95 shadow-sky-500/30'
                : 'bg-black/44 hover:bg-black/62 border-white/18 text-slate-100'
            }`}
          >
            <ArrowLeft className="w-7 h-7" />
            <span className="text-[9px] font-mono uppercase tracking-wider opacity-85">Left</span>
          </button>

          {/* BOTTOM LEFT: QUICK SIDE-HOP BUTTONS */}
          <div className="fixed bottom-[90px] sm:bottom-[96px] left-3 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                audioRef.current?.ensureStarted();
                controllerRef.current?.sideJump(-1);
              }}
              title="Side Jump Left (Q or A+Space)"
              className="touch-none select-none px-2.5 py-2 rounded-xl bg-black/55 hover:bg-sky-500/35 border border-sky-400/45 text-sky-100 text-[10.5px] sm:text-xs font-semibold cursor-pointer active:scale-95 transition-all"
            >
              ↖ Hop <span className="hidden sm:inline">(Q)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioRef.current?.ensureStarted();
                controllerRef.current?.sideJump(1);
              }}
              title="Side Jump Right (E or D+Space)"
              className="touch-none select-none px-2.5 py-2 rounded-xl bg-black/55 hover:bg-sky-500/35 border border-sky-400/45 text-sky-100 text-[10.5px] sm:text-xs font-semibold cursor-pointer active:scale-95 transition-all"
            >
              Hop ↗ <span className="hidden sm:inline">(E)</span>
            </button>
          </div>

          {/* BOTTOM RIGHT: ACTION BUTTONS (above right thumb pad) */}
          <div className="fixed bottom-[90px] sm:bottom-[96px] right-3 z-20 flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                audioRef.current?.ensureStarted();
                setBrakePressed(true);
                controllerRef.current?.setInput('brake', true);
              }}
              onPointerUp={() => {
                setBrakePressed(false);
                controllerRef.current?.setInput('brake', false);
              }}
              onPointerCancel={() => {
                setBrakePressed(false);
                controllerRef.current?.setInput('brake', false);
              }}
              onLostPointerCapture={() => {
                setBrakePressed(false);
                controllerRef.current?.setInput('brake', false);
              }}
              className={`touch-none select-none px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl backdrop-blur-md border text-[11px] sm:text-xs font-semibold cursor-pointer transition-all ${
                brakePressed
                  ? 'bg-sky-500/45 border-sky-300 text-white scale-95'
                  : 'bg-black/52 hover:bg-slate-800/80 border-white/15 text-sky-200'
              }`}
            >
              {telemetry.motionState === 'wingsuit' ? 'Flare' : 'Brake'}
              <span className="hidden sm:inline"> (S)</span>
            </button>

            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                audioRef.current?.ensureStarted();
                setTuckPressed(true);
                controllerRef.current?.setInput('tuck', true);
              }}
              onPointerUp={() => {
                setTuckPressed(false);
                controllerRef.current?.setInput('tuck', false);
              }}
              onPointerCancel={() => {
                setTuckPressed(false);
                controllerRef.current?.setInput('tuck', false);
              }}
              onLostPointerCapture={() => {
                setTuckPressed(false);
                controllerRef.current?.setInput('tuck', false);
              }}
              className={`touch-none select-none px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl backdrop-blur-md border text-[11px] sm:text-xs font-semibold cursor-pointer transition-all ${
                tuckPressed
                  ? 'bg-amber-500/45 border-amber-300 text-white scale-95'
                  : 'bg-black/52 hover:bg-slate-800/80 border-white/15 text-amber-200'
              }`}
            >
              {telemetry.motionState === 'wingsuit' ? 'Dive' : 'Tuck'}
              <span className="hidden sm:inline"> (W)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioRef.current?.ensureStarted();
                controllerRef.current?.toggleWingsuitOrJump();
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl font-semibold text-[11px] sm:text-xs border shadow-xl cursor-pointer transition-all active:scale-95 ${
                telemetry.motionState === 'wingsuit'
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400'
              }`}
            >
              <Wind className="w-4 h-4" />
              <span className="sm:hidden">
                {telemetry.motionState === 'skiing'
                  ? 'Jump'
                  : telemetry.motionState === 'airborne'
                    ? 'Suit'
                    : 'Fold'}
              </span>
              <span className="hidden sm:inline">
                {telemetry.motionState === 'skiing'
                  ? 'Jump / Suit (Space)'
                  : telemetry.motionState === 'airborne'
                    ? 'Open Wingsuit (Space)'
                    : 'Fold Suit (Space)'}
              </span>
            </button>
          </div>

          {/* ERGONOMIC RIGHT THUMB STEER BUTTON */}
          <button
            type="button"
            aria-label="Steer Right"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              audioRef.current?.ensureStarted();
              setRightPressed(true);
              controllerRef.current?.setInput('right', true);
            }}
            onPointerUp={() => {
              setRightPressed(false);
              controllerRef.current?.setInput('right', false);
            }}
            onPointerCancel={() => {
              setRightPressed(false);
              controllerRef.current?.setInput('right', false);
            }}
            onLostPointerCapture={() => {
              setRightPressed(false);
              controllerRef.current?.setInput('right', false);
            }}
            className={`fixed bottom-3 right-3 z-20 touch-none select-none w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] rounded-2xl border backdrop-blur-md flex flex-col items-center justify-center gap-0.5 shadow-2xl cursor-pointer transition-all ${
              rightPressed
                ? 'bg-sky-500/45 border-sky-300 text-white scale-95 shadow-sky-500/30'
                : 'bg-black/44 hover:bg-black/62 border-white/18 text-slate-100'
            }`}
          >
            <ArrowRight className="w-7 h-7" />
            <span className="text-[9px] font-mono uppercase tracking-wider opacity-85">Right</span>
          </button>
        </>
      ) : (
        !telemetry.finished && (
          /* Restorable Controls Handle (tap OR swipe UP to bring controls back) */
          <button
            type="button"
            onClick={() => setControlsOpen(true)}
            onPointerDown={(e) => {
              bottomSwipeRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              if (!bottomSwipeRef.current) return;
              const dy = e.clientY - bottomSwipeRef.current.y;
              bottomSwipeRef.current = null;
              if (dy < -14) setControlsOpen(true);
            }}
            aria-label="Show Controls"
            className="fixed bottom-2 left-1/2 -translate-x-1/2 z-20 touch-none inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/52 hover:bg-black/78 backdrop-blur-md border border-white/22 text-[10.5px] font-mono text-slate-100 shadow-lg cursor-pointer"
          >
            <ChevronUp className="w-3.5 h-3.5 text-emerald-300" />
            <Gamepad2 className="w-3.5 h-3.5 text-sky-300" />
            <span>Controls</span>
          </button>
        )
      )}

      {/* BOTTOM CENTER: LIVE TILT DIAGNOSTIC BAR (stays compact at bottom edge, swipeable to close) */}
      {!telemetry.finished && (
        <div
          className={`fixed ${controlsOpen ? 'bottom-3' : 'bottom-11'} left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 pointer-events-none`}
        >
          {tiltStatus === 'active' && (
            <SwipeDismiss
              onDismiss={disableTilt}
              direction="horizontal-or-down"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/68 backdrop-blur-md border border-cyan-400/50 shadow-xl"
            >
              {tiltSignal === 'no-signal' ? (
                <span className="text-[9.5px] font-mono text-amber-200 max-w-[165px] sm:max-w-none leading-tight">
                  No motion signal · use L/R pads
                </span>
              ) : (
                <>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      tiltSignal === 'waiting' ? 'bg-amber-300 animate-pulse' : 'bg-emerald-400'
                    }`}
                  />
                  <div className="relative w-16 sm:w-20 h-2 rounded-full bg-white/15 overflow-hidden">
                    <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/40 -translate-x-1/2" />
                    <div
                      ref={tiltBarThumbRef}
                      className="absolute top-1/2 left-1/2 w-3 h-3 rounded-full bg-cyan-300 shadow shadow-cyan-400/70"
                      style={{ transform: 'translate(-50%, -50%)' }}
                    />
                  </div>
                  <span
                    ref={tiltDegLabelRef}
                    className="text-[9.5px] font-mono tabular-nums text-cyan-200 w-7 text-right"
                  >
                    0°
                  </span>
                  <button
                    type="button"
                    onClick={recalibrateTilt}
                    title="Recenter phone tilt to current angle"
                    aria-label="Recenter tilt"
                    className="p-1 rounded-md bg-white/10 hover:bg-white/20 text-cyan-100 cursor-pointer"
                  >
                    <Crosshair className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTiltInverted((v) => !v)}
                    title={tiltInverted ? 'Tilt Direction: Inverted' : 'Invert Left/Right Tilt'}
                    aria-label="Invert tilt direction"
                    className={`px-1 py-0.5 rounded-md text-[9px] font-mono cursor-pointer ${
                      tiltInverted
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'bg-white/10 hover:bg-white/20 text-slate-200'
                    }`}
                  >
                    Flip
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={disableTilt}
                aria-label="Turn off tilt"
                className="p-0.5 rounded hover:bg-white/15 text-slate-300 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </SwipeDismiss>
          )}

          {tiltStatus === 'needs-permission' && (
            <button
              type="button"
              onClick={() => void enableTilt()}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/92 hover:bg-amber-400 text-slate-950 font-bold text-[11px] border border-amber-200 shadow-xl cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Allow Tilt Sensor</span>
            </button>
          )}

          {tiltStatus === 'denied' && (
            <SwipeDismiss
              onDismiss={() => setTiltStatus('off')}
              direction="horizontal-or-down"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/68 border border-rose-400/45 text-[10px] font-mono text-rose-200"
            >
              <span>Tilt blocked · enable Motion Sensors in browser</span>
              <button
                type="button"
                onClick={() => setTiltStatus('off')}
                aria-label="Close notice"
                className="p-0.5 hover:bg-white/15 rounded cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </SwipeDismiss>
          )}

          {tiltStatus !== 'active' && tiltStatus !== 'needs-permission' && tiltStatus !== 'denied' && controlsOpen && !visibleStory && (
            <div className="hidden lg:block text-[10px] font-mono text-slate-300/80 bg-black/45 px-2.5 py-1 rounded-lg border border-white/10">
              A/D Carve · Q/E Side Hop · A/D+Space Side Jump · W/S Dive/Flare · Space/F Suit · C Cam · R Restart
            </div>
          )}
        </div>
      )}

      {/* 3-SECOND VORTEX FREEFALL OVERLAY (Ice Shaft -> Dirt/Bedrock -> Bermuda Triangle) */}
      {telemetry.vortexFallActive && (
        <div className="fixed inset-0 z-40 pointer-events-none flex flex-col items-center justify-between py-10 px-4">
          <div className="px-4 py-2 rounded-xl bg-slate-950/80 border border-teal-300/70 shadow-2xl text-center">
            <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-teal-300">
              Vortex Anomaly · Antarctica → Atlantic
            </div>
            <div className="font-[Oxanium] text-lg sm:text-2xl font-bold text-white tracking-wider mt-0.5">
              {telemetry.vortexLayerLabel || 'FALLING THROUGH ICE SHAFT'}
            </div>
          </div>

          <div className="w-full max-w-sm rounded-xl bg-slate-950/82 border border-sky-300/50 p-3 shadow-2xl">
            <div className="flex items-center justify-between text-xs font-mono mb-1.5">
              <span className="text-sky-200">DEPTH</span>
              <span className="font-[Oxanium] text-base font-bold text-teal-300 tabular-nums">
                -{telemetry.vortexDepthM ?? 0} m
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-amber-500 to-teal-300 transition-all duration-75"
                style={{ width: `${Math.round((telemetry.vortexFallProgress ?? 0) * 100)}%` }}
              />
            </div>
            <div className="mt-1.5 flex justify-between text-[9.5px] font-mono text-slate-300 uppercase">
              <span>Ice</span>
              <span>Dirt & Rock</span>
              <span className="text-teal-300">Bermuda</span>
            </div>
          </div>
        </div>
      )}

      {/* FINISH APRON SUMMARY OVERLAY */}
      {telemetry.finished && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#081222]/96 border border-sky-400/45 p-5 sm:p-6 shadow-2xl text-slate-100">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <CountryFlag country={track.country} size="sm" />
                  <span className="text-[11px] font-mono uppercase tracking-wider text-sky-300">
                    {track.codename} · Arrival
                  </span>
                  {routeQueue && routeQueue.length > 1 && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/45">
                      Tour Stop {routeIndex + 1} / {routeQueue.length}
                    </span>
                  )}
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
              {routeQueue && routeIndex + 1 < routeQueue.length && onAdvanceRoute ? (
                <button
                  type="button"
                  onClick={() => {
                    setRunNonce((n) => n + 1);
                    onAdvanceRoute();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs shadow-lg cursor-pointer transition-all active:scale-95"
                >
                  <span>
                    Next Stop ({routeIndex + 2}/{routeQueue.length}): {routeQueue[routeIndex + 1].stationName}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : nextTrack ? (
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
