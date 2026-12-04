'use client';
// The judged set (plan 5.17). Filled in next on this branch: find your spot, the meet's commands
// per rep, the phone's lights, then the result.
import type { RepLight } from '@/db/schema';
import type { Lift } from '@/db/schema';

export type JudgedSetProps = {
  sessionId: string; lift: Lift; movement: string; division: 'barbell' | 'home'; units: 'lb' | 'kg'; week: number;
  weight: number | null; reps: number | null; demo: boolean; onDone: (lights: RepLight[] | null) => void;
};

export function JudgedSet({ onDone }: JudgedSetProps) {
  return <button className="btn ghost" onClick={() => onDone(null)}>Done</button>;
}
