'use client';
// Copies her saved "Sound and motion" choices to this phone (plan 5.22), so a choice made on
// another phone shows here too.
import { useEffect } from 'react';
import { applyPrefs, type Prefs } from '@/lib/prefs';

export function PrefsSync({ prefs }: { prefs: Prefs }) {
  const { motion, theme, sound } = prefs;
  useEffect(() => { applyPrefs({ motion, theme, sound }); }, [motion, theme, sound]);
  return null;
}
