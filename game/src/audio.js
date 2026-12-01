// All sound is synthesised with WebAudio: short oscillator blips and filtered
// noise, nothing loaded from a file. The context is created on the first user
// gesture (browsers block audio before one) and every call after that is safe
// to make even when it never was.
export function createAudio() {
  let context = null;
  let master = null;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.16;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, endFreq, seconds, type, volume, delay) {
    if (!ensure() || context.state === 'suspended') return;
    const start = context.currentTime + (delay || 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  function noise(seconds, volume, cutoff, delay) {
    if (!ensure() || context.state === 'suspended') return;
    const start = context.currentTime + (delay || 0);
    const length = Math.max(1, Math.floor(context.sampleRate * seconds));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  }

  return {
    /** Call from any user gesture so later sounds are allowed to play. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume();
    },
    shatter(combo) {
      const base = 420 + Math.min(combo, 8) * 55;
      tone(base, base * 2.2, 0.12, 'triangle', 0.5, 0);
      noise(0.08, 0.25, 3200, 0);
    },
    dash() {
      noise(0.14, 0.3, 1400, 0);
      tone(180, 520, 0.12, 'sine', 0.18, 0);
    },
    nearMiss() {
      tone(880, 1320, 0.07, 'square', 0.12, 0);
    },
    hit() {
      tone(160, 40, 0.35, 'sawtooth', 0.5, 0);
      noise(0.25, 0.4, 700, 0);
    },
    flare() {
      tone(660, 660, 0.08, 'sine', 0.3, 0);
      tone(990, 990, 0.1, 'sine', 0.3, 0.08);
    },
    waveClear() {
      tone(523, 523, 0.1, 'triangle', 0.35, 0);
      tone(659, 659, 0.1, 'triangle', 0.35, 0.1);
      tone(784, 784, 0.18, 'triangle', 0.35, 0.2);
    },
    gameOver() {
      tone(392, 392, 0.16, 'triangle', 0.35, 0);
      tone(311, 311, 0.16, 'triangle', 0.35, 0.16);
      tone(233, 180, 0.4, 'triangle', 0.35, 0.32);
    },
  };
}
