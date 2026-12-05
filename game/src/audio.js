// Synthesised sound: every effect is a WebAudio oscillator or a burst of noise,
// built at run time. No audio files, no network, and everything fails silently
// when the browser has no audio — the game never depends on sound working.

export function createAudio() {
  let context = null;
  let thrustOscillator = null;
  let thrustGain = null;
  let thrustFilter = null;

  /** Start the audio context; call from a user gesture so the browser allows it. */
  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return true;
    }
    try {
      const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContextClass) return false;
      context = new AudioContextClass();
    } catch {
      return false;
    }
    try {
      thrustOscillator = context.createOscillator();
      thrustOscillator.type = 'sawtooth';
      thrustOscillator.frequency.value = 52;
      thrustFilter = context.createBiquadFilter();
      thrustFilter.type = 'lowpass';
      thrustFilter.frequency.value = 320;
      thrustGain = context.createGain();
      thrustGain.gain.value = 0;
      thrustOscillator.connect(thrustFilter);
      thrustFilter.connect(thrustGain);
      thrustGain.connect(context.destination);
      thrustOscillator.start();
    } catch {
      thrustOscillator = null;
    }
    return true;
  }

  /** The engine hum follows the throttle: on while thrusting, silent otherwise. */
  function setThrust(on) {
    if (!context || !thrustGain) return;
    try {
      const target = on ? 0.045 : 0;
      thrustGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      if (thrustOscillator) {
        thrustOscillator.frequency.setTargetAtTime(on ? 64 : 52, context.currentTime, 0.1);
      }
    } catch {
      // Sound is garnish; a failed hum never stops the game.
    }
  }

  /** A short tone: frequency, length, shape and loudness. */
  function tone(frequency, seconds, type, volume, when) {
    if (!context) return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      const start = context.currentTime + (when ?? 0);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + seconds + 0.05);
    } catch {
      // See setThrust.
    }
  }

  /** The scanner's two-note bleep. */
  function scanBleep() {
    tone(880, 0.14, 'sine', 0.12, 0);
    tone(1318, 0.2, 'sine', 0.1, 0.1);
  }

  /** Docking chime: a soft rising pair. */
  function dockChime() {
    tone(523, 0.16, 'triangle', 0.12, 0);
    tone(784, 0.26, 'triangle', 0.1, 0.12);
  }

  /** A dull thud for an asteroid strike: a short burst of filtered noise. */
  function hitThud() {
    if (!context) return;
    try {
      const length = Math.floor(context.sampleRate * 0.18);
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) {
        data[index] = (Math.random() * 2 - 1) * (1 - index / length);
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      const gain = context.createGain();
      gain.gain.value = 0.22;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      source.start();
    } catch {
      // See setThrust.
    }
  }

  /** The mission-complete fanfare: four notes climbing home. */
  function fanfare() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((frequency, index) => {
      tone(frequency, 0.34, 'triangle', 0.12, index * 0.14);
    });
  }

  return { ensure, setThrust, scanBleep, dockChime, hitThud, fanfare };
}
