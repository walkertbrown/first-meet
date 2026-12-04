// Her "Sound and motion" choices on this phone (plan 5.22). Saved on her account and copied to
// localStorage, so the head script can set the theme and motion before the first paint:
// fm-theme ('light' | 'dark', look 2), fm-motion ('off' | 'on'; none for "Follow my phone"), fm-sound ('0' | '1').
export type MotionPref = 'system' | 'off' | 'on';
export type ThemePref = 'system' | 'day' | 'lights_down';
export type Prefs = { motion: MotionPref; theme: ThemePref; sound: boolean };

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode: this visit only */ }
};

const REDUCE = '(prefers-reduced-motion: reduce)';

/** What goes on <html data-motion>, from her choice and the phone's setting (5.22, look 6): "off" for "Less motion",
 *  or "Follow my phone" with the phone asking for less; "on" for "Full", or "Follow my phone" with the phone not asking. */
export function effectiveMotion(choice: string | null, phoneReduce: boolean): 'off' | 'on' {
  if (choice === 'off') return 'off';
  if (choice === 'on') return 'on';
  return phoneReduce ? 'off' : 'on';
}

/** The head script (layout.tsx), before the first paint: sets data-motion from fm-motion and the phone, and sets it
 *  again whenever the phone's setting changes. Every motion-off stylesheet rule keys on :root[data-motion="off"]
 *  only, so this attribute is the one place her choice and the phone meet. Same rule as effectiveMotion. The query is
 *  kept on window: a MediaQueryList nothing holds can be garbage-collected, and its change listener with it. */
export const motionScript = `(function(){try{var d=document.documentElement,mq=window.matchMedia?matchMedia('${REDUCE}'):null;var f=function(){var c=null;try{c=localStorage.getItem('fm-motion');}catch(e){}d.dataset.motion=c==='off'?'off':c==='on'?'on':mq&&mq.matches?'off':'on';};f();if(mq){window.__fmMotionQuery=mq;if(mq.addEventListener)mq.addEventListener('change',f);else if(mq.addListener)mq.addListener(f);}}catch(e){}})();`;

const phoneReduce = () => typeof matchMedia === 'function' && matchMedia(REDUCE).matches;

/** True when motion should be left out: "Less motion", or "Follow my phone" with the phone asking for less. */
export function lessMotion(): boolean {
  if (typeof document === 'undefined') return false;
  const m = document.documentElement.dataset.motion;
  if (m === 'off' || m === 'on') return m === 'off';
  return effectiveMotion(get('fm-motion'), phoneReduce()) === 'off';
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
  root.dataset.motion = effectiveMotion(motion, phoneReduce());
  set('fm-sound', p.sound ? '1' : '0');
}
