// Her "Sound and motion" choices on this phone (plan 5.22). Saved on her account and copied to
// localStorage, so the head script can set the theme and motion before the first paint:
// fm-theme ('light' | 'dark', look 2), fm-motion ('off' | 'on'), fm-sound ('0' | '1').
export type MotionPref = 'system' | 'off' | 'on';
export type ThemePref = 'system' | 'day' | 'lights_down';
export type Prefs = { motion: MotionPref; theme: ThemePref; sound: boolean };

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode: this visit only */ }
};

/** True when motion should be left out: "Less motion", or "Follow my phone" with the phone asking for less. */
export function lessMotion(): boolean {
  if (typeof document === 'undefined') return false;
  const m = document.documentElement.dataset.motion;
  if (m === 'off') return true;
  if (m === 'on') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** "Spoken commands": on unless she turned them off. */
export const soundPref = () => get('fm-sound') !== '0';

export function applyPrefs(p: Prefs) {
  const root = document.documentElement;
  const theme = p.theme === 'day' ? 'light' : p.theme === 'lights_down' ? 'dark' : null;
  set('fm-theme', theme);
  if (theme) root.dataset.theme = theme; else delete root.dataset.theme;
  const motion = p.motion === 'system' ? null : p.motion;
  set('fm-motion', motion);
  if (motion) root.dataset.motion = motion; else delete root.dataset.motion;
  set('fm-sound', p.sound ? '1' : '0');
}
