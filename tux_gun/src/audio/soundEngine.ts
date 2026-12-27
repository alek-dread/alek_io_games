import type { WeaponId, WeaponSpec } from '../types';

/**
 * Computes comfortable stereo pan (-0.85..+0.85) for a world sound source relative to the listener's yaw.
 * Listener faces (-sin(yaw), -cos(yaw)); listener right vector is (+cos(yaw), -sin(yaw)).
 */
export function computeStereoPan(
  sourcePos: { x: number; z: number },
  listenerPos: { x: number; z: number },
  listenerYaw: number
): number {
  const dx = sourcePos.x - listenerPos.x;
  const dz = sourcePos.z - listenerPos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.5) return 0;
  const rightX = Math.cos(listenerYaw);
  const rightZ = -Math.sin(listenerYaw);
  const dot = (dx * rightX + dz * rightZ) / dist;
  return Math.max(-0.85, Math.min(0.85, dot * 0.85));
}

interface WeaponAcousticProfile {
  dur: number;
  nWaveMs: number;
  nWaveAmp: number;
  boreLowFreq: number;
  boreLowEnd: number;
  boreLowAmp: number;
  boreLowDecay: number;
  barkFreq: number;
  barkQ: number;
  barkAmp: number;
  barkDecay: number;
  blastCutoffStart: number;
  blastCutoffEnd: number;
  blastAmp: number;
  blastDecay: number;
  supersonicCrack: number;
  drive: number;
  mechDelayMs: number;
  mechFreqA: number;
  mechFreqB: number;
  mechAmp: number;
  reverbSend: number;
  closeGain: number;
  suppressed: boolean;
  shellDelay: number;
  heavyShell: boolean;
}

const WEAPON_ACOUSTICS: Record<WeaponId, WeaponAcousticProfile> = {
  ak_tux: {
    // 5.45×39 AK-74: throaty, barky mid-low Kalashnikov punch + distinct steel bolt carrier slap
    dur: 0.2,
    nWaveMs: 2.2,
    nWaveAmp: 0.95,
    boreLowFreq: 162,
    boreLowEnd: 52,
    boreLowAmp: 0.62,
    boreLowDecay: 0.068,
    barkFreq: 590,
    barkQ: 1.15,
    barkAmp: 0.92,
    barkDecay: 0.085,
    blastCutoffStart: 3600,
    blastCutoffEnd: 460,
    blastAmp: 0.88,
    blastDecay: 0.135,
    supersonicCrack: 0.55,
    drive: 2.4,
    mechDelayMs: 18,
    mechFreqA: 1850,
    mechFreqB: 3250,
    mechAmp: 0.3,
    reverbSend: 0.34,
    closeGain: 0.88,
    suppressed: false,
    shellDelay: 0.38,
    heavyShell: false,
  },
  m4_root: {
    // 5.56 NATO M4A1: taut, dry, snapping Western carbine crack + unmistakable AR buffer spring ring
    dur: 0.165,
    nWaveMs: 1.6,
    nWaveAmp: 1.0,
    boreLowFreq: 195,
    boreLowEnd: 68,
    boreLowAmp: 0.48,
    boreLowDecay: 0.052,
    barkFreq: 860,
    barkQ: 1.25,
    barkAmp: 0.85,
    barkDecay: 0.068,
    blastCutoffStart: 4200,
    blastCutoffEnd: 620,
    blastAmp: 0.82,
    blastDecay: 0.105,
    supersonicCrack: 0.68,
    drive: 2.2,
    mechDelayMs: 15,
    mechFreqA: 1120,
    mechFreqB: 2850,
    mechAmp: 0.26,
    reverbSend: 0.3,
    closeGain: 0.86,
    suppressed: false,
    shellDelay: 0.36,
    heavyShell: false,
  },
  mpx_bash: {
    // 9mm integrally suppressed SIG MPX-SD: silky, dark, warm "thup-thup-thup" — zero harsh chirp!
    dur: 0.088,
    nWaveMs: 1.5,
    nWaveAmp: 0.36,
    boreLowFreq: 155,
    boreLowEnd: 62,
    boreLowAmp: 0.58,
    boreLowDecay: 0.044,
    barkFreq: 440,
    barkQ: 0.82,
    barkAmp: 0.56,
    barkDecay: 0.046,
    blastCutoffStart: 1350,
    blastCutoffEnd: 260,
    blastAmp: 0.58,
    blastDecay: 0.056,
    supersonicCrack: 0.0,
    drive: 1.45,
    mechDelayMs: 12,
    mechFreqA: 1280,
    mechFreqB: 1950,
    mechAmp: 0.1,
    reverbSend: 0.06,
    closeGain: 0.64,
    suppressed: true,
    shellDelay: 0.3,
    heavyShell: false,
  },
  p90_gnu: {
    // 5.7×28mm FN P90: brisk, punchy, compact bullpup "pak-pak-pak" (tight mid-high bark, no hiss!)
    dur: 0.11,
    nWaveMs: 1.2,
    nWaveAmp: 0.85,
    boreLowFreq: 240,
    boreLowEnd: 88,
    boreLowAmp: 0.42,
    boreLowDecay: 0.04,
    barkFreq: 1080,
    barkQ: 1.4,
    barkAmp: 0.84,
    barkDecay: 0.05,
    blastCutoffStart: 3900,
    blastCutoffEnd: 740,
    blastAmp: 0.7,
    blastDecay: 0.068,
    supersonicCrack: 0.48,
    drive: 2.0,
    mechDelayMs: 10,
    mechFreqA: 2650,
    mechFreqB: 4100,
    mechAmp: 0.2,
    reverbSend: 0.22,
    closeGain: 0.78,
    suppressed: false,
    shellDelay: 0.26,
    heavyShell: false,
  },
  spas_tux: {
    // 12-gauge Franchi SPAS-12: wide chest-slapping cannon boom + heavy twin-bar steel pump rack
    dur: 0.32,
    nWaveMs: 3.4,
    nWaveAmp: 1.15,
    boreLowFreq: 104,
    boreLowEnd: 34,
    boreLowAmp: 0.92,
    boreLowDecay: 0.125,
    barkFreq: 380,
    barkQ: 0.9,
    barkAmp: 1.05,
    barkDecay: 0.14,
    blastCutoffStart: 3000,
    blastCutoffEnd: 290,
    blastAmp: 1.08,
    blastDecay: 0.22,
    supersonicCrack: 0.45,
    drive: 2.8,
    mechDelayMs: 0,
    mechFreqA: 0,
    mechFreqB: 0,
    mechAmp: 0,
    reverbSend: 0.6,
    closeGain: 0.96,
    suppressed: false,
    shellDelay: 0,
    heavyShell: true,
  },
  saiga_dev: {
    // 12-gauge Saiga-12K: aggressive, tighter semi-auto shotgun slam + heavy AK-style bolt carrier
    dur: 0.24,
    nWaveMs: 2.8,
    nWaveAmp: 1.05,
    boreLowFreq: 122,
    boreLowEnd: 40,
    boreLowAmp: 0.82,
    boreLowDecay: 0.095,
    barkFreq: 455,
    barkQ: 1.0,
    barkAmp: 0.98,
    barkDecay: 0.11,
    blastCutoffStart: 3250,
    blastCutoffEnd: 350,
    blastAmp: 0.96,
    blastDecay: 0.165,
    supersonicCrack: 0.48,
    drive: 2.6,
    mechDelayMs: 20,
    mechFreqA: 1680,
    mechFreqB: 3100,
    mechAmp: 0.36,
    reverbSend: 0.48,
    closeGain: 0.92,
    suppressed: false,
    shellDelay: 0.4,
    heavyShell: true,
  },
  m249_krnl: {
    // 5.56 FN M249 SAW: heavy rapid belt-fed rifle bark + crisp M27 steel disintegrating link clink
    dur: 0.175,
    nWaveMs: 1.9,
    nWaveAmp: 0.96,
    boreLowFreq: 168,
    boreLowEnd: 56,
    boreLowAmp: 0.58,
    boreLowDecay: 0.06,
    barkFreq: 720,
    barkQ: 1.15,
    barkAmp: 0.9,
    barkDecay: 0.075,
    blastCutoffStart: 3900,
    blastCutoffEnd: 510,
    blastAmp: 0.86,
    blastDecay: 0.12,
    supersonicCrack: 0.6,
    drive: 2.35,
    mechDelayMs: 15,
    mechFreqA: 2450,
    mechFreqB: 4300,
    mechAmp: 0.34,
    reverbSend: 0.36,
    closeGain: 0.86,
    suppressed: false,
    shellDelay: 0.36,
    heavyShell: false,
  },
  pkm_sys: {
    // 7.62×54mmR PKM: thunderous heavy iron machine-gun thump + deep stamped-steel receiver clank
    dur: 0.25,
    nWaveMs: 2.9,
    nWaveAmp: 1.08,
    boreLowFreq: 118,
    boreLowEnd: 38,
    boreLowAmp: 0.86,
    boreLowDecay: 0.105,
    barkFreq: 440,
    barkQ: 1.05,
    barkAmp: 1.0,
    barkDecay: 0.12,
    blastCutoffStart: 3200,
    blastCutoffEnd: 340,
    blastAmp: 0.96,
    blastDecay: 0.175,
    supersonicCrack: 0.58,
    drive: 2.7,
    mechDelayMs: 22,
    mechFreqA: 1520,
    mechFreqB: 2950,
    mechAmp: 0.38,
    reverbSend: 0.54,
    closeGain: 0.94,
    suppressed: false,
    shellDelay: 0.42,
    heavyShell: true,
  },
  vss_ssh: {
    // 9×39mm VSS Vintorez: unmistakable dark subsonic "thup-KLAK" — zero crack, heavy steel internal bolt
    dur: 0.105,
    nWaveMs: 1.6,
    nWaveAmp: 0.34,
    boreLowFreq: 142,
    boreLowEnd: 54,
    boreLowAmp: 0.48,
    boreLowDecay: 0.046,
    barkFreq: 470,
    barkQ: 1.4,
    barkAmp: 0.54,
    barkDecay: 0.048,
    blastCutoffStart: 1550,
    blastCutoffEnd: 320,
    blastAmp: 0.46,
    blastDecay: 0.06,
    supersonicCrack: 0.0,
    drive: 1.65,
    mechDelayMs: 14,
    mechFreqA: 1550,
    mechFreqB: 2450,
    mechAmp: 0.18,
    reverbSend: 0.05,
    closeGain: 0.68,
    suppressed: true,
    shellDelay: 0.36,
    heavyShell: false,
  },
  awp_ice: {
    // .338 Lapua Magnum AWM: shattering long-range sniper cannon + mountain valley echo + 3-step bolt
    dur: 0.4,
    nWaveMs: 3.2,
    nWaveAmp: 1.25,
    boreLowFreq: 96,
    boreLowEnd: 28,
    boreLowAmp: 0.96,
    boreLowDecay: 0.15,
    barkFreq: 340,
    barkQ: 0.85,
    barkAmp: 1.08,
    barkDecay: 0.17,
    blastCutoffStart: 4100,
    blastCutoffEnd: 260,
    blastAmp: 1.12,
    blastDecay: 0.28,
    supersonicCrack: 0.85,
    drive: 2.9,
    mechDelayMs: 0,
    mechFreqA: 0,
    mechFreqB: 0,
    mechAmp: 0,
    reverbSend: 0.82,
    closeGain: 1.0,
    suppressed: false,
    shellDelay: 0,
    heavyShell: true,
  },
  p99_tux: {
    // 9×19mm Walther P99: crisp, compact, authentic service pistol "POP!" + tight steel slide cycle
    dur: 0.115,
    nWaveMs: 1.3,
    nWaveAmp: 0.88,
    boreLowFreq: 215,
    boreLowEnd: 78,
    boreLowAmp: 0.44,
    boreLowDecay: 0.042,
    barkFreq: 960,
    barkQ: 1.35,
    barkAmp: 0.82,
    barkDecay: 0.052,
    blastCutoffStart: 3650,
    blastCutoffEnd: 650,
    blastAmp: 0.72,
    blastDecay: 0.072,
    supersonicCrack: 0.42,
    drive: 2.0,
    mechDelayMs: 13,
    mechFreqA: 2450,
    mechFreqB: 4050,
    mechAmp: 0.24,
    reverbSend: 0.22,
    closeGain: 0.8,
    suppressed: false,
    shellDelay: 0.32,
    heavyShell: false,
  },
  deagle_rm: {
    // .50 AE Desert Eagle: roaring heavy-bore hand cannon "BLAM!" + heavy stainless slide ring
    dur: 0.27,
    nWaveMs: 2.6,
    nWaveAmp: 1.12,
    boreLowFreq: 128,
    boreLowEnd: 42,
    boreLowAmp: 0.82,
    boreLowDecay: 0.095,
    barkFreq: 540,
    barkQ: 1.05,
    barkAmp: 1.02,
    barkDecay: 0.12,
    blastCutoffStart: 3700,
    blastCutoffEnd: 380,
    blastAmp: 0.98,
    blastDecay: 0.185,
    supersonicCrack: 0.65,
    drive: 2.65,
    mechDelayMs: 20,
    mechFreqA: 2250,
    mechFreqB: 3850,
    mechAmp: 0.36,
    reverbSend: 0.56,
    closeGain: 0.94,
    suppressed: false,
    shellDelay: 0.4,
    heavyShell: true,
  },
};

const CATEGORY_FALLBACK: Record<WeaponSpec['category'], WeaponId> = {
  ar: 'ak_tux',
  smg: 'p90_gnu',
  shotgun: 'spas_tux',
  lmg: 'm249_krnl',
  dmr: 'vss_ssh',
  sniper: 'awp_ice',
  pistol: 'p99_tux',
  magnum: 'deagle_rm',
};

/**
 * Zero-dependency Web Audio realistic tactical sound engine.
 * Pre-synthesizes physically modeled per-weapon PCM gunshot samples (N-wave blast impulse,
 * bore formant resonances, band-limited gunpowder roar, mechanical bolt/slide signatures)
 * paired with stereo alpine-valley convolution reverb and natural military foley.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private satCurve: Float32Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private weaponBuffers = new Map<WeaponId, AudioBuffer>();
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private volume = 0.7;
  private lastRemoteShotTime = 0;
  private lastExplosionTime = 0;
  private lastVehicleGunTime = 0;
  private lastRicochetTime = 0;
  private lastRamImpactTime = 0;
  private lastWhizTime = 0;
  private primed = false;
  private gestureListenersBound = false;

  private readonly onUserGesture = (): void => {
    this.unlock();
  };

  private readonly onVisibilityChange = (): void => {
    if (typeof document === 'undefined' || !this.ctx || this.ctx.state === 'closed') return;
    if (document.visibilityState === 'hidden') {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (document.visibilityState === 'visible' && this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
  };

  bindAutoUnlock(): void {
    if (this.gestureListenersBound || typeof window === 'undefined') return;
    this.gestureListenersBound = true;
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener('pointerdown', this.onUserGesture, opts);
    window.addEventListener('mousedown', this.onUserGesture, opts);
    window.addEventListener('keydown', this.onUserGesture, opts);
    window.addEventListener('touchstart', this.onUserGesture, opts);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  dispose(): void {
    if (this.gestureListenersBound && typeof window !== 'undefined') {
      this.gestureListenersBound = false;
      window.removeEventListener('pointerdown', this.onUserGesture, true);
      window.removeEventListener('mousedown', this.onUserGesture, true);
      window.removeEventListener('keydown', this.onUserGesture, true);
      window.removeEventListener('touchstart', this.onUserGesture, true);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
      }
    }
    this.stopAmbience();
    if (this.engineOscA) {
      try { this.engineOscA.stop(); this.engineOscA.disconnect(); } catch { /* ignore */ }
      this.engineOscA = null;
    }
    if (this.engineOscB) {
      try { this.engineOscB.stop(); this.engineOscB.disconnect(); } catch { /* ignore */ }
      this.engineOscB = null;
    }
    if (this.engineFilter) {
      try { this.engineFilter.disconnect(); } catch { /* ignore */ }
      this.engineFilter = null;
    }
    if (this.engineGain) {
      try { this.engineGain.disconnect(); } catch { /* ignore */ }
      this.engineGain = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.reverbNode = null;
    this.reverbReturn = null;
    this.noiseBuffer = null;
    this.weaponBuffers.clear();
    this.primed = false;
  }

  getState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  getVolume(): number {
    return this.volume;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;

    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;

        // Tight peak-limiting ceiling prevents clipping under stacked explosions & full-auto firefights
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          this.compressor = this.ctx.createDynamicsCompressor();
          this.compressor.threshold.value = -6;
          this.compressor.knee.value = 6;
          this.compressor.ratio.value = 12;
          this.compressor.attack.value = 0.002;
          this.compressor.release.value = 0.085;
          this.masterGain.connect(this.compressor);
          this.compressor.connect(this.ctx.destination);
        } else {
          this.compressor = null;
          this.masterGain.connect(this.ctx.destination);
        }

        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
        this.satCurve = this.createSaturationCurve(1024, 2.2);
        this.buildAllWeaponBuffers(this.ctx);

        // Outdoor stereo Alpine Valley reverb (discrete bunker/ridge slapbacks + natural decay)
        if (typeof this.ctx.createConvolver === 'function') {
          this.reverbNode = this.ctx.createConvolver();
          this.reverbNode.buffer = this.createAlpineImpulseResponse(this.ctx, 1.2);
          this.reverbReturn = this.ctx.createGain();
          this.reverbReturn.gain.value = 0.28;
          this.reverbNode.connect(this.reverbReturn);
          this.reverbReturn.connect(this.masterGain);
        } else {
          this.reverbNode = null;
          this.reverbReturn = null;
        }

        this.lastRemoteShotTime = 0;
        this.lastWhizTime = 0;
        this.primed = false;
        this.startAlpineWindAmbience();
      } catch {
        this.ctx = null;
        this.masterGain = null;
        this.compressor = null;
        this.reverbNode = null;
        this.reverbReturn = null;
        this.noiseBuffer = null;
        this.weaponBuffers.clear();
        return;
      }
    }

    if (this.ctx.state !== 'running') {
      void this.ctx.resume().then(() => {
        if (this.ctx && this.ctx.state === 'running') this.primed = true;
      }).catch(() => {});
    }

    // 1-sample silent wake buffer ensures Chromium/WebKit/PipeWire start rendering immediately
    if (!this.primed && this.ctx) {
      try {
        const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate || 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
        if (this.ctx.state === 'running') {
          this.primed = true;
        }
      } catch {
        // Ignore if context is not yet ready
      }
    }
  }

  setVolume(vol: number): void {
    if (!Number.isFinite(vol)) return;
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      if (this.ctx.state === 'running') {
        this.masterGain.gain.setTargetAtTime(this.volume, now, 0.02);
      } else {
        this.masterGain.gain.value = this.volume;
      }
    }
  }

  private ensureReady(): boolean {
    if (this.volume <= 0.001) return false;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.unlock();
    }
    if (!this.ctx || !this.masterGain) return false;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
      // Prevent scheduling piled-up bursts onto a still-suspended AudioContext
      if (this.getState() !== 'running') return false;
    }
    return true;
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createSaturationCurve(samples: number, drive: number): Float32Array<ArrayBuffer> {
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = x >= 0 ? Math.tanh(x * drive) : Math.tanh(x * drive * 0.88);
    }
    return curve;
  }

  /**
   * Physically models a bespoke PCM gunshot impulse sample for each of the 12 firearms:
   * 1) Bipolar Friedlander/N-wave muzzle blast shockwave (0..3.5ms)
   * 2) Caliber-specific bore low-thump & midrange throat formant (250..1150 Hz)
   * 3) State-variable band-limited gunpowder expansion roar (capped below harsh white-noise hiss!)
   * 4) Supersonic ballistic whip micro-transients (omitted on subsonic VSS/MPX)
   * 5) Distinct close-range metallic action signature (bolt carrier / buffer spring / link clank)
   */
  private buildAllWeaponBuffers(ctx: AudioContext): void {
    this.weaponBuffers.clear();
    const ids = Object.keys(WEAPON_ACOUSTICS) as WeaponId[];
    for (const id of ids) {
      this.weaponBuffers.set(id, this.synthesizeWeaponBuffer(ctx, WEAPON_ACOUSTICS[id]));
    }
  }

  private synthesizeWeaponBuffer(ctx: AudioContext, p: WeaponAcousticProfile): AudioBuffer {
    const sr = ctx.sampleRate || 44100;
    const len = Math.max(1, Math.floor(sr * (p.dur + 0.04)));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);

    // Deterministic per-profile PRNG seed so each weapon has repeatable tight character
    let seed = Math.floor(p.barkFreq * 131 + p.boreLowFreq * 37 + p.dur * 10000) | 1;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    const nWaveSec = p.nWaveMs * 0.001;
    const mechStartSec = p.mechDelayMs * 0.001;
    let borePhase = 0;

    // 2-pole SVF for midrange barrel bark
    let barkLp = 0;
    let barkBp = 0;
    const barkF = Math.min(0.85, 2 * Math.sin((Math.PI * Math.min(sr * 0.35, p.barkFreq)) / sr));
    const barkDamp = 1 / Math.max(0.5, p.barkQ);

    // Sweeping low-pass SVF for gunpowder roar (zero shrill white-noise hiss!)
    let blastLp1 = 0;
    let blastLp2 = 0;

    // Supersonic crack band-limited filter (centered ~2.6kHz, rolled off >5kHz)
    let crackBp = 0;
    let crackLp = 0;
    const crackF = Math.min(0.85, 2 * Math.sin((Math.PI * 2450) / sr));

    // Mechanical metal double-resonator (bolt carrier / slide / buffer spring)
    let mPhaseA = 0;
    let mPhaseB = 0;

    let maxAbs = 0.001;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const white = rand();

      // 1. Friedlander / N-wave physical blast pressure shockwave (instantaneous rise -> linear drop -> negative tail)
      let nWave = 0;
      if (t < nWaveSec) {
        const u = t / nWaveSec;
        // Sharp asymmetric shock front: +1 at u=0.08 -> 0 at u=0.52 -> -0.55 trough -> 0
        if (u < 0.08) {
          nWave = u / 0.08;
        } else {
          const v = (u - 0.08) / 0.92;
          nWave = (1 - 2.1 * v) * Math.exp(-v * 1.45);
        }
        nWave *= p.nWaveAmp;
      }

      // 2. Bore low-frequency pressure resonance (pitch drops smoothly as blast expands out of muzzle)
      const boreEnv = Math.exp(-t / Math.max(0.015, p.boreLowDecay));
      const boreFreq = p.boreLowEnd + (p.boreLowFreq - p.boreLowEnd) * Math.exp(-t / (p.boreLowDecay * 0.45));
      borePhase += (2 * Math.PI * boreFreq) / sr;
      const bore = Math.sin(borePhase) * boreEnv * p.boreLowAmp;

      // 3. Midrange barrel throat bark (THE core vocal identity of each real firearm: 340..1100 Hz!)
      const barkEnv = Math.exp(-t / Math.max(0.018, p.barkDecay)) * (t < 0.0015 ? t / 0.0015 : 1);
      const barkHp = white - barkLp - barkDamp * barkBp;
      barkBp += barkF * barkHp;
      barkLp += barkF * barkBp;
      const bark = barkBp * barkEnv * p.barkAmp;

      // 4. Sweeping gunpowder combustion roar (2-pole LP keeps natural air while eliminating harsh 8-16kHz static!)
      const blastProgress = Math.min(1, t / Math.max(0.03, p.blastDecay));
      const cutoff = p.blastCutoffEnd + (p.blastCutoffStart - p.blastCutoffEnd) * Math.pow(1 - blastProgress, 2.2);
      const alpha = Math.min(0.92, (2 * Math.PI * cutoff) / (sr + 2 * Math.PI * cutoff));
      // Add subtle sparse powder grain crackle in the first 35ms
      const grain = t < 0.035 && Math.abs(white) > 0.88 ? white * 1.65 : white;
      blastLp1 += (grain - blastLp1) * alpha;
      blastLp2 += (blastLp1 - blastLp2) * alpha;
      const blastEnv = Math.exp(-t / Math.max(0.025, p.blastDecay)) * (t < 0.001 ? t / 0.001 : 1);
      const blast = blastLp2 * blastEnv * p.blastAmp;

      // 5. Controlled supersonic bullet whip crack (2.4 kHz band-limited snap — sharp, NOT screechy!)
      let crack = 0;
      if (p.supersonicCrack > 0.01 && t < 0.042) {
        const cHp = white - crackLp - 0.85 * crackBp;
        crackBp += crackF * cHp;
        crackLp += crackF * crackBp;
        const cEnv = Math.exp(-t / 0.0095) * (t < 0.0005 ? t / 0.0005 : 1);
        crack = crackBp * cEnv * p.supersonicCrack * 0.85;
      }

      // 6. Close-range weapon-specific steel mechanical bolt/slide/buffer signature (dry clack, never tonal beep!)
      let mech = 0;
      if (p.mechAmp > 0 && t >= mechStartSec && t < mechStartSec + 0.034) {
        const mt = t - mechStartSec;
        const mEnv = Math.exp(-mt / 0.0065) * (mt < 0.0008 ? mt / 0.0008 : 1);
        mPhaseA += (2 * Math.PI * p.mechFreqA) / sr;
        mPhaseB += (2 * Math.PI * p.mechFreqB) / sr;
        mech = (Math.sin(mPhaseA) * 0.28 + Math.sin(mPhaseB) * 0.16 + white * 0.65) * mEnv * p.mechAmp;
      }

      // Warm asymmetric soft-clip saturation (turns raw layers into cohesive real-world gunfire!)
      const raw = nWave + bore + bark + blast + crack + mech;
      let sample = raw >= 0 ? Math.tanh(raw * p.drive) : Math.tanh(raw * p.drive * 0.9);

      // Clean fade-out at buffer end
      if (i > len - 120) {
        sample *= (len - i) / 120;
      }

      out[i] = sample;
      const a = Math.abs(sample);
      if (a > maxAbs) maxAbs = a;
    }

    // Peak-normalize to 0.94 so every firearm hits with consistent authoritative headroom
    const norm = 0.94 / maxAbs;
    for (let i = 0; i < len; i++) {
      out[i] *= norm;
    }

    return buf;
  }

  private createAlpineImpulseResponse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sr = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sr * durationSec));
    const ir = ctx.createBuffer(2, length, sr);
    const left = ir.getChannelData(0);
    const right = ir.getChannelData(1);

    // Discrete outdoor concrete & mountain ridge early slapbacks
    const taps: Array<[number, number, number]> = [
      [0.036, 0.34, 0.22],
      [0.064, 0.21, 0.32],
      [0.105, 0.25, 0.17],
      [0.162, 0.15, 0.22],
      [0.245, 0.11, 0.09],
      [0.36, 0.07, 0.08],
    ];
    for (const [sec, lAmp, rAmp] of taps) {
      const idx = Math.min(length - 1, Math.floor(sec * sr));
      left[idx] += lAmp;
      right[idx] += rAmp;
    }

    // Balanced open-air mountain valley diffusion tail (neither underwater-muffled nor hissy)
    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const decay = Math.pow(1 - t, 2.45) * (t < 0.01 ? t / 0.01 : 1);
      const alpha = 0.34 * (1 - t * 0.62);
      lpL += ((Math.random() * 2 - 1) - lpL) * alpha;
      lpR += ((Math.random() * 2 - 1) - lpR) * alpha;
      left[i] += lpL * decay * 0.48;
      right[i] += lpR * decay * 0.48;
    }
    return ir;
  }

  private startAlpineWindAmbience(): void {
    this.stopAmbience();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 280;
      lp.Q.value = 0.9;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.018;

      const lfo = this.ctx.createOscillator();
      const lfoDepth = this.ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12;
      lfoDepth.gain.value = 95;
      lfo.connect(lfoDepth);
      lfoDepth.connect(lp.frequency);

      src.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);

      src.start(0);
      lfo.start(0);
      this.windSource = src;
      this.windLfo = lfo;
    } catch {
      this.stopAmbience();
    }
  }

  private stopAmbience(): void {
    try {
      this.windSource?.stop();
      this.windSource?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.windLfo?.stop();
      this.windLfo?.disconnect();
    } catch {
      // ignore
    }
    this.windSource = null;
    this.windLfo = null;
  }

  private createSatNode(ctx: AudioContext): WaveShaperNode | null {
    if (!this.satCurve || typeof ctx.createWaveShaper !== 'function') return null;
    const ws = ctx.createWaveShaper();
    ws.curve = this.satCurve;
    ws.oversample = 'none';
    return ws;
  }

  private scheduleMechanicalAction(
    offsetSec: number,
    freqA: number,
    freqB: number,
    gain: number,
    dur = 0.038,
    q = 4.2
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + Math.max(0, offsetSec);
    const safeGain = Math.max(0.004, gain);
    const safeDur = Math.max(0.014, dur);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.max(150, freqA), t);
    bp.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(safeGain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + safeDur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.6, safeDur + 0.015);

    if (freqB > 0) {
      const src2 = this.ctx.createBufferSource();
      src2.buffer = this.noiseBuffer;
      const bp2 = this.ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.setValueAtTime(Math.max(300, freqB), t);
      bp2.Q.value = q * 1.4;
      const g2 = this.ctx.createGain();
      g2.gain.setValueAtTime(Math.max(0.003, safeGain * 0.55), t);
      g2.gain.exponentialRampToValueAtTime(0.001, t + safeDur * 0.72);
      src2.connect(bp2);
      bp2.connect(g2);
      g2.connect(this.masterGain);
      src2.start(t, Math.random() * 0.6, safeDur + 0.01);
    }
  }

  private scheduleShellCasingClink(delaySec: number, heavy = false): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime + delaySec;
    const baseFreq = (heavy ? 3200 : 4600) + Math.random() * 850;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.86, t + 0.028);
    g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    g.gain.setValueAtTime(heavy ? 0.024 : 0.016, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.032);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.038);
  }

  private connectWithPan(node: AudioNode, pan: number): void {
    if (!this.ctx || !this.masterGain) return;
    if (Math.abs(pan) > 0.02 && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      node.connect(panner);
      panner.connect(this.masterGain);
    } else {
      node.connect(this.masterGain);
    }
  }

  playWeaponFire(kind: WeaponId | WeaponSpec['category'], distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const weaponId: WeaponId = kind in WEAPON_ACOUSTICS
      ? (kind as WeaponId)
      : CATEGORY_FALLBACK[kind as WeaponSpec['category']] ?? 'ak_tux';
    const profile = WEAPON_ACOUSTICS[weaponId];

    // Throttle distant AI shots cleanly (>25m) while NEVER muting nearby close-range threats!
    if (distance > 1) {
      if (distance > 125) return;
      if (distance >= 25 && now >= this.lastRemoteShotTime && now - this.lastRemoteShotTime < 0.038) return;
      if (distance >= 25) this.lastRemoteShotTime = now;
    }

    const buf = this.weaponBuffers.get(weaponId);
    if (!buf) return;

    const close = distance <= 1.5;
    const atten = close ? 1.0 : Math.max(0.045, 1 / (1 + distance * (profile.suppressed ? 0.14 : 0.048)));
    const dryGainVal = atten * (close ? profile.closeGain : profile.closeGain * 0.72);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    // Slight organic pitch variation per round so full-auto bursts sound alive, never robotic
    if (src.playbackRate) {
      src.playbackRate.value = 0.965 + Math.random() * 0.07;
    }

    // Natural air absorption low-pass: close shots stay full & balanced; distant shots roll off naturally
    const airLp = this.ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    const distFactor = Math.min(1, Math.max(0, (distance - 8) / 70));
    const airCutoff = close ? 6800 : Math.max(950, 5600 * (1 - distFactor * 0.78));
    airLp.frequency.setValueAtTime(airCutoff, now);
    airLp.Q.value = 0.55;

    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(Math.max(0.004, dryGainVal), now);

    src.connect(airLp);
    airLp.connect(outGain);
    this.connectWithPan(outGain, close ? 0 : pan);

    // Outdoor alpine valley reflection send (grows with distance on unsuppressed calibers)
    const reverbSend = Math.min(
      0.95,
      profile.reverbSend + distFactor * (profile.suppressed ? 0.06 : 0.42)
    );
    if (this.reverbNode && reverbSend > 0.02) {
      const wet = this.ctx.createGain();
      wet.gain.value = Math.max(0.01, reverbSend * atten * (close ? 0.65 : 0.95));
      outGain.connect(wet);
      wet.connect(this.reverbNode);
    }

    src.start(now);

    // Weapon-specific delayed manual cycling foley (1st-person close shots!)
    if (close) {
      if (weaponId === 'spas_tux') {
        // Heavy Franchi SPAS-12 twin-bar steel pump action: pull back + chamber forward lock
        this.scheduleMechanicalAction(0.22, 1350, 2950, 0.26, 0.056, 3.2);
        this.scheduleMechanicalAction(0.35, 1950, 3950, 0.3, 0.05, 3.8);
      } else if (weaponId === 'awp_ice') {
        // 3-stage Accuracy International 60° steel magnum bolt cycle + heavy brass drop
        this.scheduleMechanicalAction(0.3, 2150, 4150, 0.22, 0.04, 4.4);
        this.scheduleMechanicalAction(0.46, 1350, 2750, 0.24, 0.062, 2.8);
        this.scheduleMechanicalAction(0.65, 2050, 3950, 0.28, 0.045, 4.6);
        this.scheduleShellCasingClink(0.75, true);
      } else if (profile.shellDelay > 0 && Math.random() < 0.65) {
        this.scheduleShellCasingClink(profile.shellDelay + Math.random() * 0.1, profile.heavyShell);
      }
    }
  }

  /**
   * Authentic 40mm under-barrel grenade launcher (GP-25 / M203) hollow steel tube "THOOMP!"
   */
  playLauncherThump(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    og.gain.setValueAtTime(0.88, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(185, now + 0.14);
    bp.Q.value = 2.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.66, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    if (this.reverbNode) {
      const wet = this.ctx.createGain();
      wet.gain.value = 0.42;
      g.connect(wet);
      wet.connect(this.reverbNode);
    }
    src.start(now, Math.random() * 0.4, 0.18);

    this.scheduleMechanicalAction(0.004, 1950, 3400, 0.15, 0.028, 3.8);
  }

  /**
   * Supersonic bullet crack + Doppler air-rip whiz when an enemy round misses close by!
   */
  playBulletWhiz(closeness = 1.0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now >= this.lastWhizTime && now - this.lastWhizTime < 0.11) return;
    this.lastWhizTime = now;

    const c = Math.max(0.25, Math.min(1, closeness));

    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const bpSnap = this.ctx.createBiquadFilter();
    bpSnap.type = 'bandpass';
    bpSnap.frequency.setValueAtTime(2200, now);
    bpSnap.Q.value = 1.1;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.46 * c, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    snap.connect(bpSnap);
    bpSnap.connect(sg);
    sg.connect(this.masterGain);
    snap.start(now, Math.random() * 0.4, 0.03);

    const whiz = this.ctx.createBufferSource();
    whiz.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600, now);
    bp.frequency.exponentialRampToValueAtTime(560, now + 0.11);
    bp.Q.value = 4.2;
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.24 * c, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    whiz.connect(bp);
    bp.connect(wg);
    wg.connect(this.masterGain);
    whiz.start(now, Math.random() * 0.4, 0.13);
  }

  playHitmarker(headshot: boolean, kill: boolean): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    if (headshot) {
      this.scheduleMechanicalAction(0, 2650, 4250, 0.44, 0.052, 6.0);
      const crunch = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      crunch.type = 'triangle';
      crunch.frequency.setValueAtTime(1220, now);
      crunch.frequency.exponentialRampToValueAtTime(380, now + 0.048);
      cg.gain.setValueAtTime(0.24, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      crunch.connect(cg);
      cg.connect(this.masterGain);
      crunch.start(now);
      crunch.stop(now + 0.06);
    } else {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, now);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.3, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now, Math.random() * 0.5, 0.035);

      const thud = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(205, now);
      thud.frequency.exponentialRampToValueAtTime(75, now + 0.036);
      tg.gain.setValueAtTime(0.26, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
      thud.connect(tg);
      tg.connect(this.masterGain);
      thud.start(now);
      thud.stop(now + 0.046);
    }

    if (kill) {
      const kOsc = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(142, now + 0.02);
      kOsc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
      kg.gain.setValueAtTime(0.0001, now);
      kg.gain.setValueAtTime(0.32, now + 0.02);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      kOsc.connect(kg);
      kg.connect(this.masterGain);
      kOsc.start(now + 0.02);
      kOsc.stop(now + 0.13);
    }
  }

  playReloadClick(stage: 'start' | 'finish'): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (stage === 'start') {
      this.scheduleMechanicalAction(0, 2250, 3950, 0.2, 0.028, 4.2);
      this.scheduleMechanicalAction(0.055, 720, 1350, 0.18, 0.065, 2.2);
    } else {
      const now = this.ctx.currentTime;
      const thud = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(168, now);
      thud.frequency.exponentialRampToValueAtTime(58, now + 0.05);
      tg.gain.setValueAtTime(0.26, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.056);
      thud.connect(tg);
      tg.connect(this.masterGain);
      thud.start(now);
      thud.stop(now + 0.06);

      this.scheduleMechanicalAction(0.008, 1180, 2350, 0.22, 0.036, 3.2);
      this.scheduleMechanicalAction(0.095, 2450, 4450, 0.28, 0.042, 4.6);
    }
  }

  playWeaponSwitch(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    this.scheduleMechanicalAction(0, 860, 1650, 0.14, 0.072, 1.5);
    this.scheduleMechanicalAction(0.075, 2350, 4100, 0.16, 0.026, 4.4);
  }

  playGrenadeThrow(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    this.scheduleMechanicalAction(0, 3400, 5400, 0.18, 0.026, 6.5);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now + 0.045);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    bp.Q.value = 1.3;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.setValueAtTime(0.24, now + 0.045);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now + 0.045, Math.random() * 0.4, 0.16);
  }

  playGadgetDeploy(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(132, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.085);
    tg.gain.setValueAtTime(0.34, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    thud.connect(tg);
    tg.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.1);
    this.scheduleMechanicalAction(0.015, 1100, 2250, 0.22, 0.045, 2.8);
    this.scheduleMechanicalAction(0.09, 2650, 4400, 0.16, 0.03, 5.0);
  }

  /**
   * Authentic Battlefield Medic Defibrillator high-voltage charge & arc shock discharge!
   */
  playDefibZap(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Brief capacitor pitch-rise chirp into dual high-voltage discharge
    const whine = this.ctx.createOscillator();
    const wg = this.ctx.createGain();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(840, now);
    whine.frequency.exponentialRampToValueAtTime(2850, now + 0.075);
    wg.gain.setValueAtTime(0.08, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.088);
    whine.connect(wg);
    wg.connect(this.masterGain);
    whine.start(now);
    whine.stop(now + 0.095);

    // High-voltage crackling twin electric snap burst
    for (const offset of [0.035, 0.078]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(offset < 0.05 ? 3600 : 2800, now + offset);
      bp.frequency.exponentialRampToValueAtTime(720, now + offset + 0.14);
      bp.Q.value = 1.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.setValueAtTime(offset < 0.05 ? 0.48 : 0.34, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now + offset, Math.random() * 0.4, 0.16);
    }

    // Low chest thump of shock discharge
    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(165, now + 0.035);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.setValueAtTime(0.42, now + 0.035);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.175);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now + 0.035);
    thump.stop(now + 0.185);
  }

  /**
   * Shoulder-fired RPG-7X rocket ignition backblast + launch tube pop + propellant whoosh!
   */
  playRocketLaunch(distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 220) return;
    const now = this.ctx.currentTime;
    const atten = distance <= 1.5 ? 1.0 : Math.max(0.06, 1 / (1 + distance * 0.025));
    const bus = this.ctx.createGain();
    bus.gain.value = 1.0;
    this.connectWithPan(bus, distance < 2 ? 0 : pan);

    // 1. Pressurized launch tube backblast sub-thump
    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(132, now);
    thump.frequency.exponentialRampToValueAtTime(28, now + 0.28);
    tg.gain.setValueAtTime(Math.max(0.004, 1.0 * atten), now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    thump.connect(tg);
    tg.connect(bus);
    thump.start(now);
    thump.stop(now + 0.32);

    // 2. Metallic tube ignition bark
    if (distance < 40) {
      this.scheduleMechanicalAction(0, 420, 1180, 0.42 * atten, 0.065, 1.8);
    }

    // 3. Sustained rocket propellant ignition whoosh into alpine valley reverb
    const whoosh = this.ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.max(320, 780 - distance * 2.5), now);
    bp.frequency.exponentialRampToValueAtTime(185, now + 0.68);
    bp.Q.value = 1.05;
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(Math.max(0.004, 0.84 * atten), now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    whoosh.connect(bp);
    bp.connect(wg);
    wg.connect(bus);
    if (this.reverbNode) {
      const wet = this.ctx.createGain();
      wet.gain.value = Math.min(0.85, 0.62 * atten + 0.1);
      wg.connect(wet);
      wet.connect(this.reverbNode);
    }
    whoosh.start(now, Math.random() * 0.3, 0.75);
  }

  /**
   * Multi-harmonic metallic titanium clang + armored glass thud when SHIELD-OS blocks bullets!
   */
  playShieldClang(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const base = 760 + Math.random() * 260;
    for (const [mult, amp, dur] of [
      [1.0, 0.28, 0.16],
      [1.62, 0.16, 0.11],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base * mult, now);
      osc.frequency.exponentialRampToValueAtTime(base * mult * 0.68, now + dur);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.02);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }
    this.scheduleMechanicalAction(0, 1950, 3800, 0.38, 0.042, 5.4);
  }

  /**
   * Heavy armored ballistic Shield Bash swing & impact thud!
   */
  playShieldBash(impact = false): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const whoosh = this.ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.16);
    lp.Q.value = 1.1;
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.32, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    whoosh.connect(lp);
    lp.connect(wg);
    wg.connect(this.masterGain);
    whoosh.start(now, Math.random() * 0.3, 0.18);

    if (impact) {
      const thud = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(135, now);
      thud.frequency.exponentialRampToValueAtTime(42, now + 0.13);
      tg.gain.setValueAtTime(0.55, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      thud.connect(tg);
      tg.connect(this.masterGain);
      thud.start(now);
      thud.stop(now + 0.15);
      this.playShieldClang();
    }
  }

  /**
   * Crisp pitch-varied carbon steel swoosh + razor shimmer for Recon's TUX-BLADE slash or throwing knife!
   */
  playBladeSlash(alt = false): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(alt ? 2350 : 1920, now);
    bp.frequency.exponentialRampToValueAtTime(alt ? 610 : 450, now + 0.14);
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, 0.16);
    this.scheduleMechanicalAction(0.008, alt ? 4100 : 3550, 5600, 0.14, 0.032, 6.8);
  }

  /**
   * Crisp knife-embed impact thud/tink when Recon's throwing knife sticks into a wall, crate, or metal!
   */
  playKnifeImpact(metallic: boolean | string, distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 45) return;
    const isMetal = typeof metallic === 'boolean' ? metallic : metallic === 'metal';
    const atten = distance <= 1.5 ? 1.0 : Math.max(0.08, 1 / (1 + distance * 0.08));
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isMetal ? 3200 : 880, now);
    bp.Q.value = isMetal ? 5.6 : 2.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.004, (isMetal ? 0.24 : 0.28) * atten), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    src.connect(bp);
    bp.connect(g);
    this.connectWithPan(g, distance < 1.5 ? 0 : pan);
    src.start(now, Math.random() * 0.4, 0.06);
  }

  /**
   * Tactile M57 remote C4 detonator clacker double-click!
   */
  playC4Clacker(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    this.scheduleMechanicalAction(0, 2600, 4400, 0.34, 0.024, 5.4);
    this.scheduleMechanicalAction(0.055, 3150, 5100, 0.4, 0.028, 6.2);
  }

  /**
   * Adhesive Velcro-thump + short electronic arming beep when a sticky C4 charge attaches to a surface!
   */
  playC4Stick(distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 45) return;
    const now = this.ctx.currentTime;
    const atten = distance <= 1.5 ? 1.0 : Math.max(0.08, 1 / (1 + distance * 0.07));
    this.scheduleMechanicalAction(0, 360, 920, 0.26 * atten, 0.04, 1.8);
    const beep = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    beep.type = 'sine';
    beep.frequency.setValueAtTime(2250, now + 0.04);
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.setValueAtTime(Math.max(0.004, 0.11 * atten), now + 0.04);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    beep.connect(bg);
    this.connectWithPan(bg, distance < 1.5 ? 0 : pan);
    beep.start(now + 0.04);
    beep.stop(now + 0.115);
  }

  playFootstep(onSnow: boolean, gain = 1, pan = 0, muffled = false): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Subtle, non-fatiguing grounded footsteps with soft attack
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(
      muffled ? 380 : onSnow ? 880 + Math.random() * 240 : 520 + Math.random() * 140,
      now
    );
    lp.Q.value = 0.55;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(onSnow ? 220 : 110, now);

    const g = this.ctx.createGain();
    const dur = onSnow ? 0.082 : 0.055;
    const peak = gain * (onSnow ? 0.042 : 0.052);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + (onSnow ? 0.016 : 0.006));
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(lp);
    lp.connect(hp);
    hp.connect(g);
    this.connectWithPan(g, pan);
    src.start(now, Math.random() * 0.8, dur + 0.015);
  }

  playExplosion(distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 260) return;
    const now = this.ctx.currentTime;
    if (distance > 18 && now - this.lastExplosionTime < 0.045) return;
    this.lastExplosionTime = now;
    const atten = Math.max(0.06, 1 / (1 + distance * 0.028));

    const expOut = this.ctx.createGain();
    expOut.gain.value = 1.0;
    this.connectWithPan(expOut, distance < 2 ? 0 : pan);
    if (this.reverbNode) {
      const wet = this.ctx.createGain();
      wet.gain.value = Math.min(1.0, 0.72 * atten + 0.16);
      expOut.connect(wet);
      wet.connect(this.reverbNode);
    }

    // 1. Overpressure detonation crack
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const cbp = this.ctx.createBiquadFilter();
    cbp.type = 'bandpass';
    cbp.frequency.setValueAtTime(Math.max(420, 1350 - distance * 9), now);
    cbp.Q.value = 0.65;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(Math.max(0.004, 1.05 * atten), now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    const sat1 = this.createSatNode(this.ctx);
    crack.connect(cbp);
    if (sat1) {
      cbp.connect(sat1);
      sat1.connect(cg);
    } else {
      cbp.connect(cg);
    }
    cg.connect(expOut);
    crack.start(now, Math.random() * 0.3, 0.1);

    // 2. Massive rolling detonation rumble
    const roar = this.ctx.createBufferSource();
    roar.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.max(260, 880 - distance * 6), now);
    lp.frequency.exponentialRampToValueAtTime(62, now + 1.15);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(Math.max(0.004, 1.1 * atten), now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    const sat2 = this.createSatNode(this.ctx);
    roar.connect(lp);
    if (sat2) {
      lp.connect(sat2);
      sat2.connect(rg);
    } else {
      lp.connect(rg);
    }
    rg.connect(expOut);
    roar.start(now, Math.random() * 0.3, 1.3);

    // 3. Concussive sub-bass shockwave
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(78, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.5);
    sg.gain.setValueAtTime(Math.max(0.004, 1.05 * atten), now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.58);

    // 4. Falling shrapnel / gravel debris when close
    if (distance < 34) {
      const debrisCount = distance < 14 ? 4 : 2;
      for (let d = 0; d < debrisCount; d++) {
        this.scheduleMechanicalAction(
          0.16 + d * 0.12 + Math.random() * 0.09,
          1200 + Math.random() * 1800,
          2800 + Math.random() * 1400,
          0.14 * atten,
          0.03,
          3.2
        );
      }
    }
  }

  playDamageTaken(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(125, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.13);
    tg.gain.setValueAtTime(0.52, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.145);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.155);

    this.scheduleMechanicalAction(0, 580, 1650, 0.3, 0.062, 1.4);
  }

  playCaptureChime(friendly: boolean): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const squelch = this.ctx.createBufferSource();
    squelch.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2000, now);
    bp.Q.value = 2.8;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.1, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    squelch.connect(bp);
    bp.connect(sg);
    sg.connect(this.masterGain);
    squelch.start(now, Math.random() * 0.4, 0.055);

    const tones = friendly ? [440, 587.33] : [370, 277.18];
    tones.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + 0.04 + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  playUavSonar(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(1080, now + 0.18);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    if (this.reverbNode) {
      const wet = this.ctx.createGain();
      wet.gain.value = 0.26;
      g.connect(wet);
      wet.connect(this.reverbNode);
    }
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playStimHeal(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    this.scheduleMechanicalAction(0, 2450, 4200, 0.22, 0.025, 4.8);

    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, now + 0.02);
    bp.frequency.exponentialRampToValueAtTime(1200, now + 0.26);
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.setValueAtTime(0.2, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    hiss.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    hiss.start(now + 0.02, Math.random() * 0.4, 0.28);
  }

  playSpotPing(): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.scheduleMechanicalAction(0, 2100, 0, 0.07, 0.016, 4.0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1380, now);
    osc.frequency.setValueAtTime(1640, now + 0.032);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.076);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.082);
  }

  /**
   * 125mm Main Battle Tank smoothbore cannon blast: concussive chest boom + steel breech recoil clang!
   */
  playTankCannon(distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 260) return;
    const now = this.ctx.currentTime;
    if (distance > 20 && now - this.lastVehicleGunTime < 0.03) return;
    this.lastVehicleGunTime = now;
    const atten = Math.max(0.06, 1 / (1 + distance * 0.018));

    const out = this.ctx.createGain();
    out.gain.value = 1.0;
    this.connectWithPan(out, distance < 2 ? 0 : pan);
    if (this.reverbNode) {
      const wet = this.ctx.createGain();
      wet.gain.value = Math.min(1.0, 0.68 * atten + 0.14);
      out.connect(wet);
      wet.connect(this.reverbNode);
    }

    // Sub-bass cannon punch
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(112, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.42);
    sg.gain.setValueAtTime(Math.max(0.004, 1.12 * atten), now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.48);

    // High-pressure muzzle blast roar
    const blast = this.ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.max(380, 1700 - distance * 8), now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.72);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(Math.max(0.004, 1.08 * atten), now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    blast.connect(lp);
    lp.connect(bg);
    bg.connect(out);
    blast.start(now, Math.random() * 0.3, 0.82);

    // Metallic breech block recoil & shell eject ring when close
    if (distance < 18) {
      this.scheduleMechanicalAction(0.11, 880, 2150, 0.32 * atten, 0.09, 3.8);
      this.scheduleMechanicalAction(0.32, 1650, 3100, 0.2 * atten, 0.06, 5.2);
    }
  }

  /**
   * 30mm IFV Autocannon rhythmic heavy thump!
   */
  playAutocannon(distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 220) return;
    const now = this.ctx.currentTime;
    if (distance > 20 && now - this.lastVehicleGunTime < 0.025) return;
    this.lastVehicleGunTime = now;
    const atten = Math.max(0.06, 1 / (1 + distance * 0.024));
    const bus = this.ctx.createGain();
    bus.gain.value = 1.0;
    this.connectWithPan(bus, distance < 2 ? 0 : pan);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.14);
    og.gain.setValueAtTime(Math.max(0.004, 0.78 * atten), now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(og);
    og.connect(bus);
    osc.start(now);
    osc.stop(now + 0.18);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.max(340, 820 - distance * 4), now);
    bp.Q.value = 0.85;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(Math.max(0.004, 0.82 * atten), now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(bus);
    n.start(now, Math.random() * 0.4, 0.2);
  }

  /**
   * .50cal Roof HMG deep rapid bark!
   */
  playHeavyMg(distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 200) return;
    const now = this.ctx.currentTime;
    if (distance > 20 && now - this.lastVehicleGunTime < 0.025) return;
    this.lastVehicleGunTime = now;
    const atten = Math.max(0.05, 1 / (1 + distance * 0.026));
    const bus = this.ctx.createGain();
    bus.gain.value = 1.0;
    this.connectWithPan(bus, distance < 2 ? 0 : pan);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.max(420, 1180 - distance * 5), now);
    bp.Q.value = 1.05;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(Math.max(0.004, 0.62 * atten), now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(bus);
    n.start(now, Math.random() * 0.4, 0.11);

    const punch = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(210, now);
    punch.frequency.exponentialRampToValueAtTime(64, now + 0.065);
    pg.gain.setValueAtTime(Math.max(0.004, 0.46 * atten), now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    punch.connect(pg);
    pg.connect(this.masterGain);
    punch.start(now);
    punch.stop(now + 0.08);
  }

  /**
   * Metallic ricochet ping when small-arms rounds glance off heavy tank armor!
   */
  playArmorRicochet(distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain) return;
    if (distance > 120) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRicochetTime < 0.035) return;
    this.lastRicochetTime = now;
    const atten = Math.max(0.08, 1 / (1 + distance * 0.04));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 1850 + Math.random() * 900;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.38, now + 0.16);
    g.gain.setValueAtTime(Math.max(0.004, 0.28 * atten), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    this.connectWithPan(g, distance < 2 ? 0 : pan);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /**
   * Heavy chassis thud + crunch when a moving vehicle rams infantry.
   */
  playVehicleRamImpact(heavy: boolean, lethal: boolean, distance = 0, pan = 0): void {
    if (!this.ensureReady() || !this.ctx || !this.masterGain) return;
    if (distance > 110) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRamImpactTime < 0.04) return;
    this.lastRamImpactTime = now;

    const atten = Math.max(0.08, 1 / (1 + distance * 0.032));
    const power = (heavy ? 1.15 : 0.92) * (lethal ? 1.2 : 0.85) * atten;

    // 1. Low chassis impact thump
    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(heavy ? 96 : 122, now);
    thump.frequency.exponentialRampToValueAtTime(30, now + 0.17);
    tg.gain.setValueAtTime(Math.max(0.004, 0.52 * power), now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    thump.connect(tg);
    this.connectWithPan(tg, distance < 2.5 ? 0 : pan);
    thump.start(now);
    thump.stop(now + 0.2);

    // 2. Band-passed metallic/body crunch burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(lethal ? 520 : 380, now);
      bp.frequency.exponentialRampToValueAtTime(140, now + 0.14);
      bp.Q.value = 1.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(Math.max(0.003, 0.34 * power), now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(bp);
      bp.connect(ng);
      this.connectWithPan(ng, distance < 2.5 ? 0 : pan);
      src.start(now);
      src.stop(now + 0.16);
    }
  }

  /**
   * Smooth continuous dual-oscillator diesel/turbine engine loop for driven vehicles
   * (eliminates choppy oscillator pulsing and cleanly ramps off when disembarking).
   */
  updateVehicleEngine(active: boolean, isHeavy: boolean, rpmRatio: number): void {
    if (!active || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      if (this.engineGain && this.ctx && this.ctx.state === 'running') {
        const now = this.ctx.currentTime;
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.04);
      }
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.engineOscA || !this.engineOscB || !this.engineFilter || !this.engineGain) {
      try {
        const oscA = this.ctx.createOscillator();
        const oscB = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        oscA.type = 'sawtooth';
        oscB.type = 'triangle';
        filter.type = 'lowpass';
        filter.Q.value = 1.4;
        gain.gain.value = 0.0001;
        oscA.connect(filter);
        oscB.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        oscA.start(now);
        oscB.start(now);
        this.engineOscA = oscA;
        this.engineOscB = oscB;
        this.engineFilter = filter;
        this.engineGain = gain;
      } catch {
        return;
      }
    }
    const r = Math.max(0, Math.min(1, rpmRatio));
    const baseFreq = isHeavy ? 32 + r * 30 : 48 + r * 58;
    this.engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineOscB.frequency.setTargetAtTime(baseFreq * (isHeavy ? 1.5 : 2.0), now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(isHeavy ? 125 + r * 120 : 195 + r * 210, now, 0.07);
    this.engineGain.gain.setTargetAtTime(0.055 + r * 0.065, now, 0.06);
  }

  /**
   * Short pulsed diesel/turbine engine rumble tick while driving a vehicle (legacy fallback).
   */
  playVehicleEnginePulse(isHeavy: boolean, speedRatio: number): void {
    this.updateVehicleEngine(true, isHeavy, speedRatio);
  }
}
