// Sound, synthesized live with WebAudio: no audio files, nothing fetched. The whistle is two
// bursts of a high square wave, a kick is a falling sine thump, a cheer is filtered noise that
// swells and fades, and the crowd is a quiet looped noise bed whose gain follows the match.
// Everything is guarded: audio starts only after a user gesture, and a browser without
// WebAudio simply stays silent.

export function createAudio() {
  let context = null;
  let crowdGain = null;
  let crowdSource = null;
  let unlocked = false;

  function ensure() {
    if (context !== null) return context;
    try {
      const Ctor = window.AudioContext ?? window.webkitAudioContext;
      if (Ctor === undefined) return null;
      context = new Ctor();
    } catch {
      context = null;
    }
    return context;
  }

  function noiseBuffer(seconds) {
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Call from a user gesture: creates the context and starts the crowd bed. */
  function unlock() {
    const ctx = ensure();
    if (ctx === null || unlocked) return;
    unlocked = true;
    if (ctx.state === 'suspended') void ctx.resume();
    try {
      crowdGain = ctx.createGain();
      crowdGain.gain.value = 0.015;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      crowdSource = ctx.createBufferSource();
      crowdSource.buffer = noiseBuffer(2);
      crowdSource.loop = true;
      crowdSource.connect(filter);
      filter.connect(crowdGain);
      crowdGain.connect(ctx.destination);
      crowdSource.start();
    } catch {
      // A silent game is still a playable game.
    }
  }

  /** Raise or lower the crowd bed (0 to 1). */
  function setCrowd(level) {
    if (context === null || crowdGain === null) return;
    try {
      crowdGain.gain.setTargetAtTime(0.012 + level * 0.05, context.currentTime, 0.4);
    } catch {
      // Ignore.
    }
  }

  function whistleBlast(when, length) {
    const osc = context.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 2350;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.12, when + 0.02);
    gain.gain.setValueAtTime(0.12, when + length - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(when);
    osc.stop(when + length + 0.05);
  }

  /** One long blast, or two short ones for full time. */
  function whistle(double) {
    const ctx = ensure();
    if (ctx === null) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime + 0.02;
    try {
      if (double) {
        whistleBlast(now, 0.22);
        whistleBlast(now + 0.3, 0.22);
        whistleBlast(now + 0.6, 0.55);
      } else {
        whistleBlast(now, 0.5);
      }
    } catch {
      // Ignore.
    }
  }

  /** The thump of a boot on the ball; harder kicks thump lower and longer. */
  function kick(power) {
    const ctx = ensure();
    if (ctx === null) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150 + power * 60, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.25 + power * 0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // Ignore.
    }
  }

  /** The crowd roars: noise through a band-pass filter, swelling up and fading out. */
  function cheer() {
    const ctx = ensure();
    if (ctx === null) return;
    const now = ctx.currentTime;
    try {
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer(2.2);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.32, now + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(now);
      source.stop(now + 2.2);
    } catch {
      // Ignore.
    }
  }

  /** A short click for starting and pausing. */
  function click() {
    const ctx = ensure();
    if (ctx === null) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 660;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Ignore.
    }
  }

  return { unlock, setCrowd, whistle, kick, cheer, click };
}
