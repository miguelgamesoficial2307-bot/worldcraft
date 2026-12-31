// Small synthesized sounds: no audio files to download or keep in memory.
export type SfxKind = "break" | "place" | "step" | "hurt" | "eat";

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let on = true;

export function setSfxOn(v: boolean): void {
  on = v;
}

const SHAPE: Record<SfxKind, { vol: number; dur: number; freq: number }> = {
  break: { vol: 0.3, dur: 0.16, freq: 1400 },
  place: { vol: 0.12, dur: 0.09, freq: 300 },
  step: { vol: 0.1, dur: 0.07, freq: 480 },
  hurt: { vol: 0.16, dur: 0.22, freq: 220 },
  eat: { vol: 0.2, dur: 0.12, freq: 2400 },
};

export function sfx(kind: SfxKind): void {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const { vol, dur, freq } = SHAPE[kind];
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    gain.connect(ctx.destination);
    if (kind === "place" || kind === "hurt") {
      const o = ctx.createOscillator();
      o.type = kind === "hurt" ? "sawtooth" : "square";
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(freq * 0.45, t + dur);
      o.connect(gain);
      o.start(t);
      o.stop(t + dur);
    } else {
      if (!noise) {
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = freq;
      src.connect(f);
      f.connect(gain);
      src.start(t, Math.random() * 0.5, dur);
    }
  } catch {
    // no audio on this device
  }
}
