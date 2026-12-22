(function (root) {
  'use strict';

  const NS = (root.ChimeraLife = root.ChimeraLife || {});

  // D-minor / F-major pentatonic scale across 3 octaves (D4..D6)
  const PENTATONIC = [
    293.66, 349.23, 392.00, 440.00, 523.25,
    587.33, 698.46, 783.99, 880.00, 1046.50,
    1174.66,
  ];

  class ChimeraAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.unlocked = false;
      this.lastBirthMs = 0;
      this.lastChimeraMs = 0;
      this.lastTickMs = 0;
    }

    unlock() {
      if (typeof window === 'undefined') return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
    }

    isMuted() {
      return this.muted;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    _tone(freq, duration, gainPeak, type = 'sine', delay = 0) {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    _yToFreq(y, rows) {
      const ratio = 1 - Math.max(0, Math.min(1, y / Math.max(1, rows - 1)));
      const idx = Math.round(ratio * (PENTATONIC.length - 1));
      return PENTATONIC[idx];
    }

    playStepEvents(events, rows) {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const nowMs = performance.now();

      if (events.newlyLitBeacons && events.newlyLitBeacons.length > 0) {
        this.playBeaconLit();
      }

      if (events.chimeraBirths && events.chimeraBirths.length > 0 && nowMs - this.lastChimeraMs >= 180) {
        this.lastChimeraMs = nowMs;
        this.playChimeraChord(events.chimeraBirths[0].y, rows);
      }

      if (events.births && events.births.length > 0 && nowMs - this.lastBirthMs >= 65) {
        this.lastBirthMs = nowMs;
        const limit = Math.min(2, events.births.length);
        for (let i = 0; i < limit; i++) {
          const b = events.births[i];
          const freq = this._yToFreq(b.y, rows);
          if (b.strain === 1) {
            this._tone(freq, 0.14, 0.028, 'sine', i * 0.022);
          } else if (b.strain === 2) {
            this._tone(freq, 0.13, 0.022, 'triangle', i * 0.022);
          } else if (b.strain === 3) {
            this._tone(freq, 0.15, 0.024, 'sine', i * 0.022);
            this._tone(freq * 1.5, 0.09, 0.008, 'triangle', i * 0.022);
          }
        }
      }
    }

    playChimeraChord(y, rows) {
      const base = this._yToFreq(y, rows);
      this._tone(base, 0.42, 0.032, 'sine', 0);
      this._tone(base * 1.25, 0.46, 0.022, 'triangle', 0.035);
      this._tone(base * 1.5, 0.52, 0.022, 'sine', 0.07);
    }

    playBeaconLit() {
      this._tone(587.33, 0.35, 0.055, 'triangle', 0);
      this._tone(880.0, 0.4, 0.05, 'sine', 0.07);
      this._tone(1174.66, 0.55, 0.045, 'sine', 0.14);
    }

    playVictory() {
      const notes = [293.66, 440.0, 587.33, 698.46, 880.0, 1174.66];
      notes.forEach((f, idx) => {
        this._tone(f, 0.72, 0.048, idx % 2 === 0 ? 'triangle' : 'sine', idx * 0.075);
      });
    }

    playFail() {
      this._tone(349.23, 0.35, 0.045, 'triangle', 0);
      this._tone(293.66, 0.42, 0.04, 'triangle', 0.12);
      this._tone(220.0, 0.6, 0.038, 'sine', 0.25);
    }

    playPaintTick(strain = 1) {
      const nowMs = performance.now();
      if (nowMs - this.lastTickMs < 35) return;
      this.lastTickMs = nowMs;
      const freq = strain === 1 ? 523.25 : strain === 2 ? 587.33 : strain === 3 ? 698.46 : strain === 0 ? 220 : 880;
      this._tone(freq, 0.055, 0.02, 'sine', 0);
    }
  }

  const exportsObj = { ChimeraAudio, PENTATONIC };
  Object.assign(NS, exportsObj);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
