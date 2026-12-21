// Procedural Web Audio synthesizer for Cobalt Bolometer
// Pure Web Audio API — zero external asset files required.

(function () {
  class CobaltAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.unlocked = false;
      this.ambienceStarted = false;
      this.fluxOsc = null;
      this.fluxGain = null;
      this.fluxFilter = null;
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.48;
        this.master.connect(this.ctx.destination);
        this.unlocked = true;
        this.startAmbience();
      } catch (_err) {
        // Ignore audio init errors in restricted environments
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    startAmbience() {
      if (!this.ctx || this.ambienceStarted) return;
      this.ambienceStarted = true;

      // Deep subterranean cavern drone
      const drone = this.ctx.createOscillator();
      drone.type = "triangle";
      drone.frequency.value = 46;

      const drone2 = this.ctx.createOscillator();
      drone2.type = "sine";
      drone2.frequency.value = 69.2;

      const droneFilter = this.ctx.createBiquadFilter();
      droneFilter.type = "lowpass";
      droneFilter.frequency.value = 115;

      const droneGain = this.ctx.createGain();
      droneGain.gain.value = 0.085;

      drone.connect(droneFilter);
      drone2.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(this.master);

      drone.start();
      drone2.start();

      // Continuous live bolometer thermal-flux resonance hum (quiet, dynamic)
      this.fluxOsc = this.ctx.createOscillator();
      this.fluxOsc.type = "sine";
      this.fluxOsc.frequency.value = 190;

      this.fluxFilter = this.ctx.createBiquadFilter();
      this.fluxFilter.type = "bandpass";
      this.fluxFilter.frequency.value = 340;
      this.fluxFilter.Q.value = 3.2;

      this.fluxGain = this.ctx.createGain();
      this.fluxGain.gain.value = 0;

      this.fluxOsc.connect(this.fluxFilter);
      this.fluxFilter.connect(this.fluxGain);
      this.fluxGain.connect(this.master);
      this.fluxOsc.start();
    }

    updateFlux(fluxLevel, isLocked, active) {
      if (!this.ctx || !this.fluxGain || !this.fluxOsc || !this.fluxFilter) return;
      const now = this.ctx.currentTime;
      if (!active || this.muted || fluxLevel < 0.08) {
        this.fluxGain.gain.setTargetAtTime(0, now, 0.06);
        return;
      }
      const clamped = Math.max(0, Math.min(1, fluxLevel));
      const baseFreq = isLocked ? 520 : 185 + clamped * 290;
      const targetGain = isLocked ? 0.075 : 0.014 + clamped * 0.045;
      this.fluxOsc.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.fluxFilter.frequency.setTargetAtTime(baseFreq * 1.45, now, 0.04);
      this.fluxGain.gain.setTargetAtTime(targetGain, now, 0.05);
    }

    playFire() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.14);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2100, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.14);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    playExactMatch(combo = 1) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const boost = Math.min(combo - 1, 4) * 0.06;
      const notes = [523.25, 659.25, 783.99, 1046.5];

      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = now + idx * 0.052;
        osc.type = idx % 2 === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq * (1 + boost), start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.18, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.48);

        osc.connect(gain);
        gain.connect(this.master);
        osc.start(start);
        osc.stop(start + 0.52);
      });
    }

    playGraze() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + 0.24);

      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.3);
    }

    playMiss() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.16);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 340;

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    playTremorHit() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;

      // Crackle + magnetic bass drop
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.32);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(640, now);
      filter.frequency.exponentialRampToValueAtTime(120, now + 0.32);
      filter.Q.value = 2.0;

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.38);

      // Static burst
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.16);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const nGain = this.ctx.createGain();
      nGain.gain.value = 0.22;
      noise.connect(nGain);
      nGain.connect(this.master);
      noise.start(now);
    }

    playWin() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const chord = [392.0, 493.88, 587.33, 783.99, 987.77];
      chord.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.08;
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.76);
      });
    }

    playLose() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const notes = [293.66, 261.63, 220.0, 146.83];
      notes.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.11;
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(f, t);

        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 460;

        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    }
  }

  window.CobaltAudio = CobaltAudio;
})();
