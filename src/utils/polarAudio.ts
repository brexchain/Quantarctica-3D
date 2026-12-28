/**
 * Shared procedural Web Audio polar soundscape engine.
 * Synthesizes howling katabatic wind, blowing spindrift hiss, distant
 * turbine hum, subtle ice-shelf creaks, and crunching snow footsteps
 * without external audio assets.
 */
export interface PolarAudioEnv {
  windSpeedMs: number;
  shelterFactor?: number; // 0 = exposed ridge, 1 = fully sheltered behind module/indoors
  turbineProximity?: number; // 0..1
}

export interface VehicleAudioState {
  active: boolean;
  kind: 'snowcat' | 'twin-otter';
  speedNorm: number; // 0..1.5
  boost?: boolean;
  inCockpit?: boolean;
}

export class PolarAudioEngine {
  private readonly ambientEnabled: boolean;

  constructor(options?: { ambientEnabled?: boolean }) {
    this.ambientEnabled = options?.ambientEnabled ?? true;
  }
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windLowFilter: BiquadFilterNode | null = null;
  private windLowGain: GainNode | null = null;
  private windHissFilter: BiquadFilterNode | null = null;
  private windHissGain: GainNode | null = null;
  private turbineOsc: OscillatorNode | null = null;
  private turbineGain: GainNode | null = null;
  private dieselOsc: OscillatorNode | null = null;
  private propOscA: OscillatorNode | null = null;
  private propOscB: OscillatorNode | null = null;
  private dieselGain: GainNode | null = null;
  private treadFilter: BiquadFilterNode | null = null;
  private treadGain: GainNode | null = null;
  private propGain: GainNode | null = null;
  private cabinFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private creakTimer: number | null = null;
  private muted = false;
  private started = false;
  private disposed = false;

  public ensureStarted(): void {
    if (this.disposed) return;
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        this.ctx = new AudioCtor();
      } catch {
        return;
      }
      this.setupGraph();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.started = true;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish filtered noise for natural polar wind
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.4));
    }
    return buffer;
  }

  private setupGraph(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(ctx.destination);

    this.noiseBuffer = this.createNoiseBuffer(ctx, 4);
    this.noiseSource = ctx.createBufferSource();
    this.noiseSource.buffer = this.noiseBuffer;
    this.noiseSource.loop = true;

    // Low howling katabatic wind band
    this.windLowFilter = ctx.createBiquadFilter();
    this.windLowFilter.type = 'bandpass';
    this.windLowFilter.frequency.value = 210;
    this.windLowFilter.Q.value = 1.6;
    this.windLowGain = ctx.createGain();
    this.windLowGain.gain.value = 0.08;

    // Gentle LFO sweeping the howl pitch
    this.lfoOsc = ctx.createOscillator();
    this.lfoOsc.type = 'sine';
    this.lfoOsc.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 65;
    this.lfoOsc.connect(lfoGain);
    lfoGain.connect(this.windLowFilter.frequency);
    this.lfoOsc.start();

    // High crystalline spindrift hiss
    this.windHissFilter = ctx.createBiquadFilter();
    this.windHissFilter.type = 'highpass';
    this.windHissFilter.frequency.value = 2100;
    this.windHissGain = ctx.createGain();
    this.windHissGain.gain.value = 0.015;

    this.noiseSource.connect(this.windLowFilter);
    this.windLowFilter.connect(this.windLowGain);
    this.windLowGain.connect(this.masterGain);

    this.noiseSource.connect(this.windHissFilter);
    this.windHissFilter.connect(this.windHissGain);
    this.windHissGain.connect(this.masterGain);
    this.noiseSource.start();

    // Distant station wind-turbine / generator drone
    this.turbineOsc = ctx.createOscillator();
    this.turbineOsc.type = 'triangle';
    this.turbineOsc.frequency.value = 58;
    const turbLp = ctx.createBiquadFilter();
    turbLp.type = 'lowpass';
    turbLp.frequency.value = 135;
    this.turbineGain = ctx.createGain();
    this.turbineGain.gain.value = this.ambientEnabled ? 0.012 : 0;
    this.turbineOsc.connect(turbLp);
    turbLp.connect(this.turbineGain);
    this.turbineGain.connect(this.masterGain);
    this.turbineOsc.start();

    if (!this.ambientEnabled) {
      this.windLowGain.gain.value = 0;
      this.windHissGain.gain.value = 0;
    }

    // Shared cabin acoustics filter for vehicles (open-air bright in chase vs muffled warm in FPV cockpit)
    this.cabinFilter = ctx.createBiquadFilter();
    this.cabinFilter.type = 'lowpass';
    this.cabinFilter.frequency.value = 2800;
    this.cabinFilter.Q.value = 0.7;
    this.cabinFilter.connect(this.masterGain);

    // Snowcat diesel engine rumble (warm filtered sawtooth)
    this.dieselOsc = ctx.createOscillator();
    this.dieselOsc.type = 'sawtooth';
    this.dieselOsc.frequency.value = 42;
    this.dieselGain = ctx.createGain();
    this.dieselGain.gain.value = 0;
    const dieselLp = ctx.createBiquadFilter();
    dieselLp.type = 'lowpass';
    dieselLp.frequency.value = 180;
    this.dieselOsc.connect(dieselLp);
    dieselLp.connect(this.dieselGain);
    this.dieselGain.connect(this.cabinFilter);
    this.dieselOsc.start();

    // Snowcat rubber tread snow-crunch layer
    this.treadFilter = ctx.createBiquadFilter();
    this.treadFilter.type = 'bandpass';
    this.treadFilter.frequency.value = 520;
    this.treadFilter.Q.value = 1.1;
    this.treadGain = ctx.createGain();
    this.treadGain.gain.value = 0;
    this.noiseSource.connect(this.treadFilter);
    this.treadFilter.connect(this.treadGain);
    this.treadGain.connect(this.cabinFilter);

    // Twin Otter dual-engine turboprop hum (slightly detuned for realistic twin-blade beat)
    this.propOscA = ctx.createOscillator();
    this.propOscA.type = 'sawtooth';
    this.propOscA.frequency.value = 88;
    this.propOscB = ctx.createOscillator();
    this.propOscB.type = 'triangle';
    this.propOscB.frequency.value = 91.5;
    this.propGain = ctx.createGain();
    this.propGain.gain.value = 0;
    const propLp = ctx.createBiquadFilter();
    propLp.type = 'lowpass';
    propLp.frequency.value = 280;
    this.propOscA.connect(propLp);
    this.propOscB.connect(propLp);
    propLp.connect(this.propGain);
    this.propGain.connect(this.cabinFilter);
    this.propOscA.start();
    this.propOscB.start();

    // Occasional distant glacial ice-shelf creak (Station Walk / ambient mode only)
    if (this.ambientEnabled) {
      this.scheduleNextCreak();
    }
  }

  private scheduleNextCreak(): void {
    if (this.disposed) return;
    const delayMs = 9000 + Math.random() * 14000;
    this.creakTimer = window.setTimeout(() => {
      if (!this.disposed && !this.muted && this.ctx?.state === 'running') {
        this.playIceShelfCreak();
      }
      this.scheduleNextCreak();
    }, delayMs);
  }

  private playIceShelfCreak(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    const baseFreq = 52 + Math.random() * 28;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, now + 1.35);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(240, now);
    filt.frequency.exponentialRampToValueAtTime(95, now + 1.35);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.022, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);

    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.45);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.06);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateEnvironment(env: PolarAudioEnv): void {
    if (!this.ctx || !this.started || !this.windLowGain || !this.windHissGain || !this.windLowFilter || !this.turbineGain || !this.turbineOsc) {
      return;
    }
    const now = this.ctx.currentTime;
    const windNorm = Math.max(0, Math.min(1, env.windSpeedMs / 26));
    const shelter = Math.max(0, Math.min(1, env.shelterFactor ?? 0));
    const exposed = 1 - shelter * 0.68;

    this.windLowFilter.frequency.setTargetAtTime(160 + windNorm * 310 - shelter * 55, now, 0.25);
    this.windLowGain.gain.setTargetAtTime((0.04 + windNorm * 0.24) * exposed, now, 0.22);
    this.windHissGain.gain.setTargetAtTime((0.004 + Math.pow(windNorm, 1.4) * 0.085) * exposed, now, 0.2);

    const turb = Math.max(0, Math.min(1, env.turbineProximity ?? 0.35));
    this.turbineOsc.frequency.setTargetAtTime(52 + windNorm * 22, now, 0.4);
    this.turbineGain.gain.setTargetAtTime(0.006 + turb * 0.028 * (0.65 + windNorm * 0.35), now, 0.3);
  }

  public updateVehicleAudio(state: VehicleAudioState): void {
    if (
      !this.ctx ||
      !this.started ||
      !this.dieselOsc ||
      !this.dieselGain ||
      !this.treadFilter ||
      !this.treadGain ||
      !this.propOscA ||
      !this.propOscB ||
      !this.propGain ||
      !this.cabinFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!state.active) {
      this.dieselGain.gain.setTargetAtTime(0, now, 0.12);
      this.treadGain.gain.setTargetAtTime(0, now, 0.1);
      this.propGain.gain.setTargetAtTime(0, now, 0.14);
      if (!this.ambientEnabled) {
        this.windLowGain?.gain.setTargetAtTime(0, now, 0.14);
        this.windHissGain?.gain.setTargetAtTime(0, now, 0.14);
      }
      return;
    }

    const spd = Math.max(0, Math.min(1.5, state.speedNorm));
    const boostAdd = state.boost ? 0.18 : 0;
    const inCockpit = Boolean(state.inCockpit);

    // Muffled warm cabin acoustics inside FPV cockpit vs crisp exterior audio in chase/orbit view
    const cabinCutoff = inCockpit ? 380 : 2800;
    this.cabinFilter.frequency.setTargetAtTime(cabinCutoff, now, 0.16);
    const cockpitGainScale = inCockpit ? 0.72 : 1.0;

    if (state.kind === 'snowcat') {
      // Diesel idle rumble -> throaty climb pitch + snow tread crunch
      const dieselFreq = 38 + spd * 44 + boostAdd * 22;
      this.dieselOsc.frequency.setTargetAtTime(dieselFreq, now, 0.12);
      this.dieselGain.gain.setTargetAtTime((0.06 + spd * 0.11) * cockpitGainScale, now, 0.12);

      this.treadFilter.frequency.setTargetAtTime(360 + spd * 540, now, 0.1);
      this.treadGain.gain.setTargetAtTime(
        spd > 0.04 ? Math.min(0.11, spd * 0.09) * (inCockpit ? 0.45 : 1.0) : 0,
        now,
        0.09
      );

      this.propGain.gain.setTargetAtTime(0, now, 0.12);
      if (!this.ambientEnabled) {
        const extWind = inCockpit ? 0.01 : 0.032;
        this.windLowGain?.gain.setTargetAtTime(extWind, now, 0.18);
        this.windHissGain?.gain.setTargetAtTime(inCockpit ? 0.002 : 0.012, now, 0.18);
      }
    } else {
      // Twin Otter turboprop hum + propwash airflow
      const propBase = 84 + spd * 64 + boostAdd * 30;
      this.propOscA.frequency.setTargetAtTime(propBase, now, 0.14);
      this.propOscB.frequency.setTargetAtTime(propBase * 1.036, now, 0.14);
      this.propGain.gain.setTargetAtTime((0.055 + spd * 0.085) * cockpitGainScale, now, 0.14);

      this.dieselGain.gain.setTargetAtTime(0, now, 0.12);
      this.treadGain.gain.setTargetAtTime(0, now, 0.1);
      if (!this.ambientEnabled) {
        const airRush = (0.03 + spd * 0.09) * (inCockpit ? 0.36 : 1.0);
        this.windLowGain?.gain.setTargetAtTime(airRush, now, 0.14);
        this.windHissGain?.gain.setTargetAtTime(airRush * 0.38, now, 0.14);
      }
    }
  }

  public playFootstepSnow(intensity = 1): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer || this.ctx.state !== 'running') {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350 + Math.random() * 650, now);
    bp.frequency.exponentialRampToValueAtTime(620 + Math.random() * 240, now + 0.11);
    bp.Q.value = 1.4;

    const g = ctx.createGain();
    const peak = Math.max(0.02, Math.min(0.16, 0.085 * intensity));
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    const offset = Math.random() * 2.5;
    src.start(now, offset, 0.14);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.creakTimer !== null) {
      window.clearTimeout(this.creakTimer);
      this.creakTimer = null;
    }
    try {
      this.noiseSource?.stop();
      this.lfoOsc?.stop();
      this.turbineOsc?.stop();
      this.dieselOsc?.stop();
      this.propOscA?.stop();
      this.propOscB?.stop();
    } catch {
      // Ignore already stopped sources
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
