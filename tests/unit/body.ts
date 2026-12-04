// A made-up side-on body at a given hip and knee angle, for the judge tests.
import { L, type Pt } from '../../web/lib/judge';

export function body(o: { hipDeg?: number; kneeDeg?: number; vis?: Partial<Record<number, number>>; at?: Partial<Record<number, [number, number]>> } = {}): Pt[] {
  const p: Pt[] = Array.from({ length: 33 }, () => [0.5, 0.5, 0.95, 0] as Pt);
  const set = (i: number, x: number, y: number) => { p[i] = [x, y, o.vis?.[i] ?? 0.95, 0]; };
  // knee, then the hip above-and-behind it at the knee angle, then the shoulder at the hip angle
  const knee = { x: 0.5, y: 0.7 };
  const ankle = { x: 0.5, y: 0.9 };
  const k = ((o.kneeDeg ?? 180) * Math.PI) / 180;
  const hip = { x: knee.x - 0.2 * Math.sin(Math.PI - k), y: knee.y - 0.2 * Math.cos(Math.PI - k) };
  const h = ((o.hipDeg ?? 180) * Math.PI) / 180;
  const thighDir = Math.atan2(knee.y - hip.y, knee.x - hip.x);
  const shDir = thighDir + h;
  const sh = { x: hip.x + 0.25 * Math.cos(shDir), y: hip.y + 0.25 * Math.sin(shDir) };
  for (const [l, r] of [[L.leftShoulder, L.rightShoulder], [L.leftHip, L.rightHip], [L.leftKnee, L.rightKnee], [L.leftAnkle, L.rightAnkle]] as const) {
    const pt = l === L.leftShoulder ? sh : l === L.leftHip ? hip : l === L.leftKnee ? knee : ankle;
    set(l, pt.x, pt.y);
    set(r, pt.x + 0.01, pt.y);
    p[r][2] = 0.4; // the far side is less visible, so the near side is the left
  }
  set(L.leftElbow, sh.x + 0.1, sh.y + 0.1); set(L.leftWrist, sh.x + 0.2, sh.y);
  set(L.leftHeel, 0.48, 0.92); set(L.nose, sh.x, sh.y - 0.1);
  for (const [i, xy] of Object.entries(o.at ?? {})) { p[+i][0] = xy![0]; p[+i][1] = xy![1]; }
  return p;
}
