// Per-device preferences. Storage can be unavailable (private mode), so every access is guarded.
/** How much detail the 3D scenes draw: Fast suits phones and older computers. */
export type Graphics = 'fast' | 'balanced' | 'detailed';
export interface Settings { graphics: Graphics; sound: boolean; /** Sound volume, 0–100. */ volume: number; fastDice: boolean; reduceMotion: boolean; doubleTapTravel: boolean; fastBattle: boolean; followerPrompt: boolean; turnPing: boolean; /** System notifications for turns (if the browser allows them). */ alerts: boolean }

const KEY = 'creature-circuit-settings-v1';
const defaults: Settings = {
  graphics: typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) ? 'fast' : 'balanced',
  sound: true,
  volume: 80,
  fastDice: false,
  doubleTapTravel: true,
  fastBattle: false,
  followerPrompt: true,
  turnPing: true,
  alerts: true,
  reduceMotion: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
};

let current: Settings = { ...defaults };
try { current = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* storage unavailable */ }

export const settings = (): Readonly<Settings> => current;
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  current = { ...current, [k]: v };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* ignore */ }
  document.documentElement.classList.toggle('reduce-motion', current.reduceMotion);
}
document.documentElement.classList.toggle('reduce-motion', current.reduceMotion);
