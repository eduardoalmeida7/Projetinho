// Alerta sonoro — preserva a campainha original (PRRIM, PRRIM) extraída do puxafila.html.
import type { Settings } from "./types";

const KEY = "puxafila_som";
let bell: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;
let enabled = localStorage.getItem(KEY) === "1";
const listeners = new Set<(v: boolean) => void>();

export const isSoundOn = () => enabled;
export function onSoundChange(fn: (v: boolean) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setSound(on: boolean) {
  enabled = on;
  localStorage.setItem(KEY, on ? "1" : "0");
  if (on) {
    bell ??= new Audio("/campainha.mp3");
    bell.preload = "auto";
    try {
      ctx ??= new AudioContext();
      void ctx.resume();
    } catch {
      /* sem WebAudio */
    }
  }
  listeners.forEach((l) => l(on));
}

function beep(volume: number) {
  if (!ctx) return;
  [0, 0.35].forEach((offset) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.frequency.value = 880;
    g.gain.value = volume * 0.4;
    o.connect(g).connect(ctx!.destination);
    o.start(ctx!.currentTime + offset);
    o.stop(ctx!.currentTime + offset + 0.25);
  });
}

export function playBell(s?: Pick<Settings, "som" | "volume">) {
  if (!enabled) return false;
  const volume = s?.volume ?? 1;
  if (s?.som === "bip") {
    beep(volume);
    return true;
  }
  bell ??= new Audio("/campainha.mp3");
  const play = () => {
    if (!bell) return;
    bell.volume = volume;
    bell.currentTime = 0;
    bell.play().catch((e) => console.warn("Campainha bloqueada pelo navegador:", e));
  };
  play();
  setTimeout(play, 850);
  return true;
}
