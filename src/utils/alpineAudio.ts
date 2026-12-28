/**
 * Procedural zero-dependency Web Audio API synthesizer for Antarctic skiing,
 * icy edge carving, cliff-proximity wingsuit wind rush, landings, and gate chimes.
 */
export class AlpineAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private skiGain: GainNode | null = null;
  private skiFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private roarGain: GainNode | null = null;
  private roarFilter: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private started = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public ensureStarted(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.45;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 2-second looping pink-tinted white noise buffer
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16;
      }

      this.noiseBuf = noiseBuf;

      // Layer 1: Crisp Ski Edge Carve hiss
      const skiSrc = ctx.createBufferSource();
      skiSrc.buffer = noiseBuf;
      skiSrc.loop = true;
      const skiFilter = ctx.createBiquadFilter();
      skiFilter.type = 'bandpass';
      skiFilter.frequency.value = 1800;
      skiFilter.Q.value = 1.6;
      const skiGain = ctx.createGain();
      skiGain.gain.value = 0;
      skiSrc.connect(skiFilter);
      skiFilter.connect(skiGain);
      skiGain.connect(master);
      skiSrc.start();
      this.skiFilter = skiFilter;
      this.skiGain = skiGain;

      // Layer 1b: High-frequency granular ice-scrape edge shimmer
      const scrapeSrc = ctx.createBufferSource();
      scrapeSrc.buffer = noiseBuf;
      scrapeSrc.loop = true;
      const scrapeFilter = ctx.createBiquadFilter();
      scrapeFilter.type = 'highpass';
      scrapeFilter.frequency.value = 3400;
      const scrapeGain = ctx.createGain();
      scrapeGain.gain.value = 0;
      scrapeSrc.connect(scrapeFilter);
      scrapeFilter.connect(scrapeGain);
      scrapeGain.connect(master);
      scrapeSrc.start();
      this.scrapeFilter = scrapeFilter;
      this.scrapeGain = scrapeGain;

      // Layer 2: Aerodynamic Wingsuit / High-Speed Wind rush
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 1.2;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Layer 2b: Altitude-reactive sub-bass aerodynamic roar (stronger when diving low near snow & ridges)
      const roarSrc = ctx.createBufferSource();
      roarSrc.buffer = noiseBuf;
      roarSrc.loop = true;
      const roarFilter = ctx.createBiquadFilter();
      roarFilter.type = 'bandpass';
      roarFilter.frequency.value = 145;
      roarFilter.Q.value = 0.9;
      const roarGain = ctx.createGain();
      roarGain.gain.value = 0;
      roarSrc.connect(roarFilter);
      roarFilter.connect(roarGain);
      roarGain.connect(master);
      roarSrc.start();
      this.roarFilter = roarFilter;
      this.roarGain = roarGain;

      this.started = true;
    } catch {
      // Ignore WebAudio restriction errors until next user gesture
    }
  }

  public updateMotion(
    speedKmh: number,
    carveAmount: number,
    grounded: boolean,
    wingsuit: boolean,
    proximity: boolean,
    aglM = 0
  ): void {
    if (!this.ctx || !this.skiGain || !this.skiFilter || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    const normSpd = Math.min(1.5, speedKmh / 140);
    const carveAbs = Math.min(1, Math.abs(carveAmount));

    if (grounded) {
      const carveBoost = 0.26 + carveAbs * 1.05;
      this.skiGain.gain.setTargetAtTime(normSpd * carveBoost * 0.34, now, 0.055);
      this.skiFilter.frequency.setTargetAtTime(1050 + carveAbs * 2050 + speedKmh * 6.5, now, 0.055);
      if (this.scrapeGain && this.scrapeFilter) {
        this.scrapeGain.gain.setTargetAtTime(normSpd * Math.pow(carveAbs, 1.2) * 0.22, now, 0.05);
        this.scrapeFilter.frequency.setTargetAtTime(2900 + carveAbs * 1900, now, 0.05);
      }
    } else {
      this.skiGain.gain.setTargetAtTime(0, now, 0.05);
      this.scrapeGain?.gain.setTargetAtTime(0, now, 0.05);
    }

    // Altitude-reactive wingsuit wind: dense low roar near ground, thinner crystalline rush higher up
    const lowAltFactor = wingsuit ? Math.max(0, Math.min(1, 1 - aglM / 85)) : 0;
    const highAltFactor = wingsuit ? Math.max(0, Math.min(1, aglM / 110)) : 0;
    const wingBoost = wingsuit ? (proximity ? 1.4 : 0.96 + lowAltFactor * 0.24) : 0.46;
    this.windGain.gain.setTargetAtTime(Math.max(0.02, normSpd * wingBoost * 0.42), now, 0.08);
    this.windFilter.frequency.setTargetAtTime(
      240 + speedKmh * (wingsuit ? 7.8 : 3.1) + (proximity ? 520 : 0) + highAltFactor * 360,
      now,
      0.08
    );

    if (this.roarGain && this.roarFilter) {
      const roarLevel = wingsuit
        ? normSpd * (0.22 + lowAltFactor * 0.34 + (proximity ? 0.26 : 0))
        : normSpd * 0.08;
      this.roarGain.gain.setTargetAtTime(Math.max(0, roarLevel), now, 0.09);
      this.roarFilter.frequency.setTargetAtTime(
        115 + speedKmh * (wingsuit ? 1.15 : 0.55) + lowAltFactor * 85 + (proximity ? 95 : 0),
        now,
        0.09
      );
    }
  }

  /** Authentic VHF expedition radio squelch burst + dispatch chirp for story updates. */
  public playRadioCrackle(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted || this.ctx.state !== 'running') {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Bandpass-filtered VHF static burst
    const staticSrc = ctx.createBufferSource();
    staticSrc.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
    bp.Q.value = 3.2;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.18, now + 0.015);
    sg.gain.exponentialRampToValueAtTime(0.02, now + 0.09);
    sg.gain.linearRampToValueAtTime(0.11, now + 0.13);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    staticSrc.connect(bp);
    bp.connect(sg);
    sg.connect(this.masterGain);
    staticSrc.start(now, Math.random() * 1.4, 0.24);

    // Subtle polar VHF roger/alert beep
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now + 0.03);
    osc.frequency.setValueAtTime(1480, now + 0.085);
    og.gain.setValueAtTime(0.0001, now + 0.03);
    og.gain.linearRampToValueAtTime(0.06, now + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now + 0.03);
    osc.stop(now + 0.17);
  }

  public playWingsuitOpen(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playLandImpact(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.15);
    g.gain.setValueAtTime(Math.min(0.45, intensity * 0.38), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playGateChime(combo: number, isRing = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const base = isRing ? 660 : 520;
    const freq = base * Math.pow(1.06, Math.min(10, combo));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * (isRing ? 1.5 : 1.25), now + 0.18);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playFinishChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = this.ctx.currentTime + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public dispose(): void {
    try {
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.started = false;
  }
}
