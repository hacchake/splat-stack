// 敵モンスター＆アイテム専用の3DGSモデル（手続き生成）
// 地上オブジェクト（家・木・キノコ・サボテン・宝箱・立方体）や自機（車）とは見た目を完全に分けるため、
// すべて「目のある生き物」や専用アイテムの形で作る。座標は y が上、地面が y=0、正面は +z。
import type { SplatData } from './splat';
import { Builder, rng } from './dummy';

type C4 = [number, number, number, number];
type V = [number, number, number];
const ID: [number, number, number, number] = [1, 0, 0, 0];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
function shadeCol(c: C4, k: number, r: () => number, jitter = 0.05): C4 {
  const j = () => (r() - 0.5) * jitter;
  return [clamp01(c[0] * k + j()), clamp01(c[1] * k + j()), clamp01(c[2] * k + j()), c[3]];
}

/** 楕円体（表面寄りに分布・上ほど明るい） */
function blob(
  b: Builder, r: () => number, c: V, rad: V, col: C4, n: number, s = 0.035,
  opts: { solid?: boolean; tiltZ?: number; tiltX?: number } = {},
) {
  const cz = Math.cos(opts.tiltZ ?? 0), sz = Math.sin(opts.tiltZ ?? 0);
  const cx = Math.cos(opts.tiltX ?? 0), sx = Math.sin(opts.tiltX ?? 0);
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, th = r() * Math.PI * 2;
    const q = Math.sqrt(1 - u * u);
    const dx = q * Math.cos(th), dy = u, dz = q * Math.sin(th);
    const k = opts.solid ? Math.cbrt(r()) : 0.82 + r() * 0.18;
    let x = dx * rad[0] * k, y = dy * rad[1] * k, z = dz * rad[2] * k;
    // 傾き（Z軸 → X軸）
    let t = x * cz - y * sz; y = x * sz + y * cz; x = t;
    t = y * cx - z * sx; z = y * sx + z * cx; y = t;
    const light = 0.72 + 0.3 * dy + 0.08 * dz;
    b.add([c[0] + x, c[1] + y, c[2] + z], [s, s, s], ID, shadeCol(col, light, r));
  }
}

/** 直方体の表面 */
function box(b: Builder, r: () => number, c: V, half: V, col: C4, n: number, s = 0.04) {
  const areas = [half[1] * half[2], half[0] * half[2], half[0] * half[1]];
  const tot = areas[0] + areas[1] + areas[2];
  for (let i = 0; i < n; i++) {
    const a = r() * tot;
    const axis = a < areas[0] ? 0 : a < areas[0] + areas[1] ? 1 : 2;
    const sign = r() < 0.5 ? -1 : 1;
    const p: V = [(r() * 2 - 1) * half[0], (r() * 2 - 1) * half[1], (r() * 2 - 1) * half[2]];
    p[axis] = sign * half[axis];
    const light = axis === 1 ? (sign > 0 ? 1.12 : 0.6) : axis === 2 && sign > 0 ? 0.95 : 0.8;
    b.add([c[0] + p[0], c[1] + p[1], c[2] + p[2]], [s, s, s], ID, shadeCol(col, light, r));
  }
}

/** 円錐（角・トゲ・帽子）。dir 方向に伸びる */
function cone(b: Builder, r: () => number, base: V, dir: V, radius: number, len: number, col: C4, n: number, s = 0.03) {
  const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d: V = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
  // d に直交する2軸
  const a: V = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u: V = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const ul = Math.hypot(u[0], u[1], u[2]) || 1;
  u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const w: V = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  for (let i = 0; i < n; i++) {
    const h = Math.pow(r(), 0.8);
    const rr = radius * (1 - h);
    const th = r() * Math.PI * 2;
    const ox = Math.cos(th) * rr, oy = Math.sin(th) * rr;
    b.add([
      base[0] + d[0] * len * h + u[0] * ox + w[0] * oy,
      base[1] + d[1] * len * h + u[1] * ox + w[1] * oy,
      base[2] + d[2] * len * h + u[2] * ox + w[2] * oy,
    ], [s, s, s], ID, shadeCol(col, 0.8 + 0.35 * h, r));
  }
}

/** 正面（+z）に2つ目玉 */
function eyes(
  b: Builder, r: () => number, y: number, z: number, sep: number, size: number,
  white: C4 = [1, 1, 1, 1], pupil: C4 = [0.05, 0.05, 0.08, 1],
) {
  for (const sx of [-1, 1]) {
    blob(b, r, [sx * sep, y, z], [size, size, size * 0.6], white, 90, size * 0.32, { solid: true });
    blob(b, r, [sx * sep, y, z + size * 0.5], [size * 0.5, size * 0.5, size * 0.25], pupil, 50, size * 0.25, { solid: true });
  }
}

const done = (b: Builder) => b.build(ID, [0, 0, 0]);

// ---------------- 雑魚モンスター ----------------
export function makeSlime(body: C4 = [0.3, 0.85, 0.4, 0.92], seed = 1): SplatData {
  const r = rng(seed), b = new Builder();
  blob(b, r, [0, 0.36, 0], [0.56, 0.36, 0.56], body, 1500, 0.045);
  blob(b, r, [-0.18, 0.58, 0.18], [0.12, 0.06, 0.1], [1, 1, 1, 0.8], 60, 0.03);
  eyes(b, r, 0.44, 0.44, 0.17, 0.09);
  return done(b);
}

export function makeBat(): SplatData {
  const r = rng(2), b = new Builder();
  const body: C4 = [0.32, 0.18, 0.42, 1];
  blob(b, r, [0, 0.8, 0], [0.24, 0.26, 0.22], body, 700, 0.04);
  for (const sx of [-1, 1]) {
    blob(b, r, [sx * 0.5, 0.86, -0.02], [0.36, 0.04, 0.22], [0.22, 0.1, 0.3, 1], 500, 0.035, { tiltZ: sx * 0.35 });
    cone(b, r, [sx * 0.12, 1.0, 0], [sx * 0.2, 1, 0], 0.07, 0.18, body, 70);
  }
  eyes(b, r, 0.84, 0.2, 0.09, 0.055, [1, 0.25, 0.2, 1]);
  return done(b);
}

export function makeGolem(stone: C4 = [0.55, 0.55, 0.6, 1], glow: C4 = [0.3, 0.95, 1, 1], seed = 3): SplatData {
  const r = rng(seed), b = new Builder();
  box(b, r, [0, 0.62, 0], [0.42, 0.36, 0.3], stone, 1100, 0.05);
  box(b, r, [0, 1.16, 0.02], [0.24, 0.18, 0.22], stone, 500, 0.045);
  for (const sx of [-1, 1]) {
    box(b, r, [sx * 0.6, 0.6, 0], [0.13, 0.32, 0.14], shadeCol(stone, 0.85, r, 0), 380, 0.045);
    box(b, r, [sx * 0.22, 0.14, 0], [0.13, 0.14, 0.15], shadeCol(stone, 0.75, r, 0), 220, 0.045);
  }
  for (const sx of [-1, 1]) blob(b, r, [sx * 0.1, 1.2, 0.25], [0.05, 0.035, 0.02], glow, 60, 0.025, { solid: true });
  blob(b, r, [0, 0.66, 0.31], [0.1, 0.1, 0.02], glow, 70, 0.025, { solid: true });
  return done(b);
}

export function makeUrchin(): SplatData {
  const r = rng(4), b = new Builder();
  const body: C4 = [0.9, 0.25, 0.2, 1];
  blob(b, r, [0, 0.45, 0], [0.4, 0.38, 0.4], body, 1000, 0.045);
  for (let i = 0; i < 34; i++) {
    const u = r() * 1.6 - 0.6, th = r() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    const d: V = [q * Math.cos(th), u, q * Math.sin(th)];
    if (d[2] > 0.7 && Math.abs(d[1]) < 0.4) continue; // 顔のあたりは空ける
    cone(b, r, [d[0] * 0.36, 0.45 + d[1] * 0.34, d[2] * 0.36], d, 0.06, 0.3, [1, 0.85, 0.4, 1], 30, 0.025);
  }
  eyes(b, r, 0.52, 0.36, 0.13, 0.08, [1, 1, 0.85, 1]);
  return done(b);
}

export function makeEyeball(iris: C4 = [0.6, 0.25, 0.95, 1], seed = 5): SplatData {
  const r = rng(seed), b = new Builder();
  blob(b, r, [0, 0.78, 0], [0.42, 0.42, 0.42], [0.96, 0.94, 0.92, 1], 1300, 0.045);
  blob(b, r, [0, 0.8, 0.37], [0.22, 0.22, 0.06], iris, 260, 0.03, { solid: true });
  blob(b, r, [0, 0.8, 0.43], [0.1, 0.1, 0.03], [0.02, 0.02, 0.04, 1], 120, 0.025, { solid: true });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    cone(b, r, [Math.cos(a) * 0.18, 0.42, Math.sin(a) * 0.18], [Math.cos(a) * 0.4, -1, Math.sin(a) * 0.4], 0.06, 0.38, shadeCol(iris, 0.7, r, 0), 60);
  }
  return done(b);
}

export function makeBomb(): SplatData {
  const r = rng(6), b = new Builder();
  blob(b, r, [0, 0.42, 0], [0.42, 0.4, 0.42], [0.16, 0.16, 0.2, 1], 1200, 0.045);
  box(b, r, [0, 0.86, 0], [0.1, 0.06, 0.1], [0.5, 0.5, 0.55, 1], 120, 0.03);
  cone(b, r, [0, 0.9, 0], [0.4, 1, 0], 0.03, 0.22, [0.55, 0.38, 0.2, 1], 60, 0.02);
  blob(b, r, [0.1, 1.12, 0], [0.08, 0.08, 0.08], [1, 0.65, 0.15, 1], 90, 0.03, { solid: true });
  eyes(b, r, 0.5, 0.38, 0.14, 0.08, [1, 1, 1, 1], [0.9, 0.1, 0.05, 1]);
  return done(b);
}

export function makeGhost(): SplatData {
  const r = rng(7), b = new Builder();
  const body: C4 = [0.93, 0.95, 1, 0.62];
  blob(b, r, [0, 0.86, 0], [0.36, 0.4, 0.34], body, 1000, 0.05);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    cone(b, r, [Math.cos(a) * 0.22, 0.6, Math.sin(a) * 0.22], [Math.cos(a) * 0.3, -1, Math.sin(a) * 0.3], 0.14, 0.42, body, 80, 0.04);
  }
  eyes(b, r, 0.94, 0.32, 0.12, 0.07, [0.08, 0.08, 0.14, 1], [0.02, 0.02, 0.05, 1]);
  blob(b, r, [0, 0.74, 0.33], [0.07, 0.05, 0.02], [0.1, 0.05, 0.12, 1], 50, 0.02, { solid: true });
  return done(b);
}

export function makeCrystal(): SplatData {
  const r = rng(8), b = new Builder();
  const cols: C4[] = [[0.95, 0.35, 0.85, 0.92], [0.7, 0.35, 1, 0.92], [1, 0.55, 0.9, 0.92]];
  const parts: [number, number, number, number, number][] = [
    [0, 0, 0.18, 1.1, 0], [0.24, 0.08, 0.13, 0.75, -0.4], [-0.24, -0.04, 0.13, 0.8, 0.45], [0.06, -0.22, 0.12, 0.6, 0.3], [-0.05, 0.22, 0.11, 0.55, -0.3],
  ];
  parts.forEach(([x, z, rad, h, tilt], i) => {
    blob(b, r, [x, h * 0.5, z], [rad, h * 0.5, rad], cols[i % 3], 360, 0.035, { tiltZ: tilt });
    cone(b, r, [x - Math.sin(tilt) * h * 0.9, h * 0.95, z], [-Math.sin(tilt), 1, 0], rad * 0.9, 0.25, cols[i % 3], 60, 0.03);
  });
  eyes(b, r, 0.55, 0.19, 0.08, 0.06, [1, 1, 0.7, 1]);
  return done(b);
}

export function makeSprout(): SplatData {
  const r = rng(9), b = new Builder();
  blob(b, r, [0, 0.36, 0], [0.38, 0.34, 0.36], [0.55, 0.85, 0.4, 1], 1000, 0.045);
  for (const sx of [-1, 1]) {
    blob(b, r, [sx * 0.24, 0.86, 0], [0.26, 0.04, 0.13], [0.25, 0.75, 0.3, 1], 300, 0.035, { tiltZ: sx * 0.5 });
  }
  cone(b, r, [0, 0.66, 0], [0, 1, 0], 0.04, 0.22, [0.3, 0.6, 0.25, 1], 40, 0.02);
  blob(b, r, [0, 0.95, 0], [0.11, 0.08, 0.11], [1, 0.55, 0.75, 1], 120, 0.03, { solid: true });
  eyes(b, r, 0.42, 0.33, 0.13, 0.07);
  return done(b);
}

export function makeJelly(): SplatData {
  const r = rng(10), b = new Builder();
  box(b, r, [0, 0.42, 0], [0.4, 0.4, 0.4], [1, 0.45, 0.7, 0.75], 1300, 0.05);
  blob(b, r, [0, 0.42, 0], [0.25, 0.25, 0.25], [1, 0.7, 0.85, 0.6], 200, 0.04, { solid: true });
  eyes(b, r, 0.52, 0.42, 0.15, 0.08);
  return done(b);
}

export function makeImp(): SplatData {
  const r = rng(11), b = new Builder();
  const body: C4 = [0.85, 0.18, 0.22, 1];
  blob(b, r, [0, 0.48, 0], [0.34, 0.42, 0.3], body, 1000, 0.045);
  for (const sx of [-1, 1]) {
    cone(b, r, [sx * 0.18, 0.84, 0], [sx * 0.4, 1, 0.1], 0.07, 0.3, [0.98, 0.9, 0.7, 1], 90, 0.025);
    blob(b, r, [sx * 0.36, 0.6, -0.15], [0.24, 0.03, 0.16], [0.45, 0.06, 0.12, 1], 220, 0.03, { tiltZ: sx * 0.6 });
    box(b, r, [sx * 0.14, 0.06, 0.04], [0.08, 0.06, 0.1], [0.4, 0.07, 0.1, 1], 60, 0.03);
  }
  eyes(b, r, 0.6, 0.27, 0.12, 0.07, [1, 0.9, 0.2, 1]);
  return done(b);
}

export function makeCrab(): SplatData {
  const r = rng(12), b = new Builder();
  const shell: C4 = [0.98, 0.45, 0.18, 1];
  blob(b, r, [0, 0.32, 0], [0.48, 0.2, 0.36], shell, 1000, 0.045);
  for (const sx of [-1, 1]) {
    blob(b, r, [sx * 0.42, 0.36, 0.42], [0.17, 0.12, 0.13], shell, 220, 0.035);
    for (let k = 0; k < 3; k++) {
      cone(b, r, [sx * 0.38, 0.26, -0.15 + k * 0.15], [sx * 1, -0.7, 0], 0.04, 0.34, shadeCol(shell, 0.8, r, 0), 40, 0.02);
    }
    cone(b, r, [sx * 0.12, 0.45, 0.2], [0, 1, 0.2], 0.03, 0.22, shell, 30, 0.02);
  }
  eyes(b, r, 0.68, 0.24, 0.13, 0.06);
  return done(b);
}

export function makeSnail(): SplatData {
  const r = rng(13), b = new Builder();
  blob(b, r, [0, 0.14, 0.05], [0.26, 0.14, 0.55], [0.7, 0.85, 0.55, 1], 600, 0.04);
  // 渦巻きの殻
  for (let i = 0; i < 900; i++) {
    const t = r();
    const ang = t * Math.PI * 5;
    const rad = 0.06 + 0.32 * t;
    const y = 0.45 + Math.sin(ang) * rad;
    const z = -0.12 + Math.cos(ang) * rad;
    const x = (r() - 0.5) * 0.36 * (0.4 + t);
    const stripe = Math.floor(ang / 1.2) % 2 === 0;
    const col: C4 = stripe ? [0.75, 0.42, 0.2, 1] : [0.95, 0.68, 0.35, 1];
    b.add([x, y, z], [0.04, 0.04, 0.04], ID, shadeCol(col, 0.9 + 0.15 * t, r));
  }
  for (const sx of [-1, 1]) cone(b, r, [sx * 0.08, 0.22, 0.5], [sx * 0.2, 1, 0.3], 0.03, 0.3, [0.6, 0.8, 0.45, 1], 40, 0.02);
  eyes(b, r, 0.52, 0.6, 0.12, 0.05);
  return done(b);
}

export function makeFrog(): SplatData {
  const r = rng(14), b = new Builder();
  const skin: C4 = [0.3, 0.7, 0.3, 1];
  blob(b, r, [0, 0.32, 0], [0.46, 0.3, 0.4], skin, 1000, 0.045);
  blob(b, r, [0, 0.24, 0.18], [0.32, 0.16, 0.24], [0.9, 0.95, 0.65, 1], 300, 0.035);
  for (const sx of [-1, 1]) {
    blob(b, r, [sx * 0.42, 0.16, -0.12], [0.18, 0.12, 0.26], skin, 260, 0.035);
    blob(b, r, [sx * 0.2, 0.62, 0.18], [0.12, 0.12, 0.12], skin, 160, 0.03);
  }
  eyes(b, r, 0.66, 0.26, 0.2, 0.08, [1, 0.95, 0.4, 1]);
  return done(b);
}

export function makeWisp(): SplatData {
  const r = rng(15), b = new Builder();
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    blob(b, r, [Math.sin(t * 3) * 0.05, 0.45 + t * 0.6, 0], [0.32 * (1 - t * 0.75), 0.2, 0.32 * (1 - t * 0.75)],
      [0.35 + 0.4 * t, 0.7 + 0.25 * t, 1, 0.8], 220, 0.04);
  }
  blob(b, r, [0, 0.55, 0], [0.16, 0.16, 0.16], [0.95, 1, 1, 0.95], 160, 0.035, { solid: true });
  eyes(b, r, 0.62, 0.26, 0.1, 0.06, [1, 1, 1, 1], [0.05, 0.1, 0.4, 1]);
  return done(b);
}

export function makeMage(): SplatData {
  const r = rng(16), b = new Builder();
  const robe: C4 = [0.42, 0.22, 0.7, 1];
  cone(b, r, [0, 0, 0], [0, 1, 0], 0.42, 0.85, robe, 1000, 0.045);
  blob(b, r, [0, 0.86, 0.02], [0.2, 0.2, 0.2], [0.12, 0.08, 0.18, 1], 300, 0.035);
  cone(b, r, [0, 1.0, 0], [0.15, 1, -0.1], 0.3, 0.6, [0.32, 0.15, 0.6, 1], 500, 0.04);
  box(b, r, [0, 1.02, 0], [0.32, 0.025, 0.32], [0.95, 0.8, 0.2, 1], 160, 0.03);
  cone(b, r, [0.4, 0, 0.1], [0, 1, 0], 0.03, 1.15, [0.55, 0.38, 0.2, 1], 80, 0.025);
  blob(b, r, [0.4, 1.2, 0.1], [0.1, 0.1, 0.1], [0.4, 1, 0.9, 1], 120, 0.03, { solid: true });
  eyes(b, r, 0.88, 0.2, 0.08, 0.045, [1, 0.9, 0.2, 1], [1, 0.6, 0.1, 1]);
  return done(b);
}

/** 王冠スライム（エリート／ボス） */
export function makeKingSlime(body: C4 = [0.35, 0.55, 1, 0.92], gem: C4 = [1, 0.2, 0.3, 1], seed = 17): SplatData {
  const r = rng(seed), b = new Builder();
  blob(b, r, [0, 0.42, 0], [0.62, 0.42, 0.62], body, 1800, 0.05);
  blob(b, r, [-0.2, 0.68, 0.2], [0.14, 0.07, 0.12], [1, 1, 1, 0.8], 70, 0.03);
  // 王冠
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2;
    b.add([Math.cos(a) * 0.26, 0.86 + r() * 0.08, Math.sin(a) * 0.26], [0.03, 0.03, 0.03], ID, shadeCol([1, 0.82, 0.2, 1], 1, r));
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    cone(b, r, [Math.cos(a) * 0.26, 0.92, Math.sin(a) * 0.26], [0, 1, 0], 0.06, 0.18, [1, 0.85, 0.25, 1], 40, 0.025);
  }
  blob(b, r, [0, 0.92, 0.27], [0.05, 0.05, 0.03], gem, 40, 0.025, { solid: true });
  eyes(b, r, 0.5, 0.5, 0.2, 0.1);
  return done(b);
}

// ---------------- アイテム ----------------
export function makeHeart(): SplatData {
  const r = rng(30), b = new Builder();
  const red: C4 = [1, 0.25, 0.4, 1];
  for (let i = 0; i < 1400; i++) {
    // ハート曲線を板状に塗る
    const t = r() * Math.PI * 2;
    const k = Math.sqrt(r());
    const x = 16 * Math.pow(Math.sin(t), 3) / 17 * 0.45 * k;
    const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 * 0.45 * k;
    const z = (r() - 0.5) * 0.18 * (1 - k * 0.5);
    b.add([x, 0.55 + y, z], [0.035, 0.035, 0.035], ID, shadeCol(red, 0.85 + 0.3 * (y + 0.4), r));
  }
  blob(b, r, [-0.14, 0.72, 0.08], [0.06, 0.04, 0.02], [1, 1, 1, 0.9], 40, 0.02);
  return done(b);
}

export function makeMagnet(): SplatData {
  const r = rng(31), b = new Builder();
  for (let i = 0; i < 1400; i++) {
    const t = r();
    // U字：半円＋2本の脚
    let x: number, y: number;
    if (t < 0.5) {
      const a = Math.PI + (t / 0.5) * Math.PI;
      x = Math.cos(a) * 0.3; y = 0.45 + Math.sin(a) * 0.3;
    } else {
      const side = t < 0.75 ? -1 : 1;
      x = side * 0.3; y = 0.45 + ((t - (side < 0 ? 0.5 : 0.75)) / 0.25) * 0.42;
    }
    const th = r() * Math.PI * 2;
    const rr = 0.1 * Math.sqrt(r());
    const tip = y > 0.72;
    const col: C4 = tip ? [0.92, 0.92, 0.96, 1] : x < 0 || (t < 0.5 && x < 0) ? [0.95, 0.2, 0.2, 1] : [0.2, 0.4, 0.95, 1];
    b.add([x + Math.cos(th) * rr, y, Math.sin(th) * rr], [0.035, 0.035, 0.035], ID, shadeCol(col, 0.85 + 0.3 * Math.cos(th), r));
  }
  return done(b);
}

// ---------------- 追加の雑魚モンスター ----------------
/** ニンジャ：紺の装束・赤いマフラー・手裏剣 */
export function makeNinja(): SplatData {
  const r = rng(31), b = new Builder();
  const cloth: C4 = [0.14, 0.16, 0.32, 1];
  blob(b, r, [0, 0.42, 0], [0.3, 0.4, 0.26], cloth, 900, 0.042);
  blob(b, r, [0, 0.62, 0.05], [0.26, 0.07, 0.24], [0.95, 0.85, 0.7, 1], 160, 0.03); // 目元の肌
  box(b, r, [0, 0.74, 0], [0.28, 0.05, 0.25], [0.9, 0.15, 0.15, 1], 220, 0.03); // はちまき
  for (let i = 0; i < 4; i++) blob(b, r, [0.12 + i * 0.02, 0.74 - i * 0.05, -0.28 - i * 0.12], [0.06, 0.03, 0.07], [0.9, 0.15, 0.15, 1], 50, 0.025);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    cone(b, r, [0.42, 0.45, 0.12], [Math.cos(a), Math.sin(a), 0], 0.05, 0.14, [0.8, 0.82, 0.86, 1], 40, 0.02);
  }
  eyes(b, r, 0.62, 0.24, 0.1, 0.05, [1, 1, 1, 1]);
  return done(b);
}

/** カメ砲台：六角模様の甲羅と、背中の大砲 */
export function makeTurtle(): SplatData {
  const r = rng(32), b = new Builder();
  const skin: C4 = [0.55, 0.75, 0.35, 1];
  for (let i = 0; i < 1500; i++) {
    const u = r(), th = r() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    const x = q * Math.cos(th) * 0.55, y = 0.18 + u * 0.38, z = q * Math.sin(th) * 0.5;
    const hex = (Math.floor(x * 7 + 10) + Math.floor(z * 7 + 10)) % 2 === 0;
    b.add([x, y, z], [0.045, 0.045, 0.045], ID, shadeCol(hex ? [0.25, 0.5, 0.25, 1] : [0.35, 0.62, 0.3, 1], 0.75 + 0.35 * u, r));
  }
  blob(b, r, [0, 0.22, 0.55], [0.18, 0.15, 0.16], skin, 260, 0.035);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) blob(b, r, [sx * 0.4, 0.08, sz * 0.32], [0.1, 0.08, 0.1], skin, 80, 0.03);
  blob(b, r, [0, 0.62, -0.05], [0.13, 0.1, 0.13], [0.35, 0.35, 0.4, 1], 160, 0.03);
  cone(b, r, [0, 0.66, 0], [0, 1, 0], 0.08, 0.32, [0.3, 0.3, 0.34, 1], 140, 0.03);
  blob(b, r, [0, 0.98, 0], [0.06, 0.03, 0.06], [1, 0.4, 0.2, 1], 40, 0.02, { solid: true });
  eyes(b, r, 0.28, 0.68, 0.08, 0.045);
  return done(b);
}

/** ハチ：黄色と黒のしま・羽・針 */
export function makeBee(): SplatData {
  const r = rng(33), b = new Builder();
  for (let i = 0; i < 900; i++) {
    const u = r() * 2 - 1, th = r() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    const x = q * Math.cos(th) * 0.26, y = 0.7 + q * Math.sin(th) * 0.24, z = u * 0.4;
    const stripe = Math.floor((z + 1) * 6) % 2 === 0;
    b.add([x, y, z], [0.04, 0.04, 0.04], ID, shadeCol(stripe ? [1, 0.8, 0.1, 1] : [0.12, 0.1, 0.08, 1], 0.8 + 0.3 * Math.sin(th), r));
  }
  for (const sx of [-1, 1]) blob(b, r, [sx * 0.3, 0.98, -0.02], [0.26, 0.03, 0.15], [0.85, 0.95, 1, 0.6], 260, 0.03, { tiltZ: sx * 0.5 });
  cone(b, r, [0, 0.68, -0.38], [0, -0.2, -1], 0.06, 0.2, [0.15, 0.12, 0.1, 1], 50, 0.02);
  for (const sx of [-1, 1]) cone(b, r, [sx * 0.08, 0.88, 0.32], [sx * 0.3, 1, 0.4], 0.02, 0.2, [0.12, 0.1, 0.08, 1], 30, 0.018);
  eyes(b, r, 0.76, 0.38, 0.1, 0.06);
  return done(b);
}

/** 盾ナイト：鎧・正面の大盾・兜の羽飾り */
export function makeKnight(): SplatData {
  const r = rng(34), b = new Builder();
  const steel: C4 = [0.62, 0.65, 0.72, 1];
  box(b, r, [0, 0.48, 0], [0.28, 0.32, 0.22], steel, 900, 0.045);
  blob(b, r, [0, 0.95, 0], [0.22, 0.2, 0.22], steel, 500, 0.04);
  box(b, r, [0, 0.95, 0.2], [0.14, 0.025, 0.02], [0.08, 0.08, 0.1, 1], 60, 0.02); // 兜のすき間
  cone(b, r, [0, 1.12, -0.05], [0, 1, -0.6], 0.07, 0.3, [0.9, 0.2, 0.25, 1], 120, 0.03);
  // 大盾（正面）
  for (let i = 0; i < 900; i++) {
    const x = (r() * 2 - 1) * 0.32, y = 0.15 + r() * 0.72;
    const cross = Math.abs(x) < 0.05 || Math.abs(y - 0.6) < 0.05;
    b.add([x, y, 0.36 + Math.cos(x * 2.5) * 0.06], [0.04, 0.04, 0.02], ID,
      shadeCol(cross ? [1, 0.82, 0.25, 1] : [0.2, 0.35, 0.75, 1], 0.95, r));
  }
  for (const sx of [-1, 1]) box(b, r, [sx * 0.14, 0.1, 0], [0.09, 0.1, 0.12], shadeCol(steel, 0.7, r, 0), 90, 0.035);
  return done(b);
}

/** フグ：トゲトゲの丸い体（近づくとふくらんで弾をばらまく） */
export function makePuffer(): SplatData {
  const r = rng(35), b = new Builder();
  blob(b, r, [0, 0.5, 0], [0.42, 0.4, 0.42], [1, 0.82, 0.35, 1], 1200, 0.045);
  blob(b, r, [0, 0.32, 0.12], [0.3, 0.16, 0.3], [1, 0.97, 0.85, 1], 250, 0.035);
  for (let i = 0; i < 30; i++) {
    const u = r() * 1.6 - 0.6, th = r() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    const d: V = [q * Math.cos(th), u, q * Math.sin(th)];
    if (d[2] > 0.7 && Math.abs(d[1]) < 0.4) continue;
    cone(b, r, [d[0] * 0.4, 0.5 + d[1] * 0.38, d[2] * 0.4], d, 0.035, 0.16, [0.75, 0.55, 0.2, 1], 22, 0.02);
  }
  for (const sx of [-1, 1]) blob(b, r, [sx * 0.42, 0.5, 0], [0.04, 0.12, 0.12], [1, 0.6, 0.3, 0.9], 50, 0.025);
  blob(b, r, [0, 0.42, 0.42], [0.06, 0.04, 0.03], [0.9, 0.35, 0.35, 1], 30, 0.02, { solid: true });
  eyes(b, r, 0.6, 0.38, 0.16, 0.08);
  return done(b);
}

/** ボイド：黒紫の球と、まわりを回る光の輪（自機を吸い寄せる） */
export function makeVoid(): SplatData {
  const r = rng(36), b = new Builder();
  blob(b, r, [0, 0.62, 0], [0.32, 0.32, 0.32], [0.12, 0.05, 0.2, 1], 1000, 0.045, { solid: true });
  for (let i = 0; i < 700; i++) {
    const a = r() * Math.PI * 2, rr = 0.48 + r() * 0.14;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    b.add([x, 0.62 + z * 0.35, z * 0.94], [0.03, 0.03, 0.03], ID, shadeCol([0.75, 0.4, 1, 0.85], 0.8 + 0.3 * r(), r));
  }
  blob(b, r, [0, 0.66, 0.3], [0.12, 0.12, 0.05], [1, 0.85, 1, 1], 120, 0.03, { solid: true });
  blob(b, r, [0, 0.66, 0.34], [0.06, 0.09, 0.03], [0.6, 0.1, 0.9, 1], 60, 0.025, { solid: true });
  return done(b);
}

/** 雷雲：もこもこの灰色の雲と、下に伸びる稲妻 */
export function makeCloud(): SplatData {
  const r = rng(37), b = new Builder();
  const gray: C4 = [0.55, 0.58, 0.68, 0.95];
  for (const [x, y, z, s] of [[0, 1.0, 0, 0.32], [-0.3, 0.92, 0.05, 0.24], [0.3, 0.92, 0.05, 0.24], [0.12, 1.14, -0.1, 0.22], [-0.15, 1.1, -0.12, 0.2]] as const) {
    blob(b, r, [x, y, z], [s, s * 0.85, s], gray, 420, 0.045);
  }
  const bolt: V[] = [[0.05, 0.72, 0.1], [-0.08, 0.5, 0.12], [0.08, 0.42, 0.12], [-0.04, 0.12, 0.14]];
  for (let k = 0; k < bolt.length - 1; k++) {
    for (let i = 0; i < 40; i++) {
      const t = i / 39;
      const p = bolt[k].map((v, j) => v + (bolt[k + 1][j] - v) * t) as V;
      b.add(p, [0.035, 0.035, 0.035], ID, [1, 0.95, 0.3, 1]);
    }
  }
  eyes(b, r, 1.0, 0.3, 0.11, 0.06, [1, 1, 1, 1], [0.15, 0.1, 0.3, 1]);
  return done(b);
}

/** アルマジロ：帯状のよろいで丸まって転がってくる */
export function makeRoller(): SplatData {
  const r = rng(38), b = new Builder();
  for (let i = 0; i < 1400; i++) {
    const u = r() * 2 - 1, th = r() * Math.PI;
    const z = u * 0.5, rad = 0.38 * Math.sqrt(1 - u * u * 0.6);
    const x = Math.cos(th) * rad, y = 0.08 + Math.sin(th) * rad;
    const band = Math.floor((z + 1) * 8) % 2 === 0;
    b.add([x, y, z], [0.045, 0.045, 0.045], ID, shadeCol(band ? [0.72, 0.55, 0.42, 1] : [0.55, 0.4, 0.3, 1], 0.75 + 0.35 * Math.sin(th), r));
  }
  blob(b, r, [0, 0.2, 0.52], [0.13, 0.12, 0.16], [0.85, 0.7, 0.58, 1], 200, 0.03);
  for (const sx of [-1, 1]) cone(b, r, [sx * 0.07, 0.3, 0.5], [sx * 0.3, 1, -0.2], 0.04, 0.14, [0.85, 0.65, 0.55, 1], 30, 0.02);
  cone(b, r, [0, 0.12, -0.48], [0, -0.2, -1], 0.06, 0.3, [0.6, 0.45, 0.35, 1], 60, 0.025);
  eyes(b, r, 0.26, 0.62, 0.07, 0.035);
  return done(b);
}

// ---------------- 追加のボス ----------------
/** 紅竜：赤い体・翼・角・しっぽ（火を吐く） */
export function makeDragon(): SplatData {
  const r = rng(51), b = new Builder();
  const red: C4 = [0.85, 0.2, 0.15, 1], belly: C4 = [1, 0.8, 0.45, 1];
  blob(b, r, [0, 0.55, 0], [0.42, 0.38, 0.55], red, 1600, 0.05);
  blob(b, r, [0, 0.45, 0.2], [0.3, 0.26, 0.35], belly, 400, 0.04);
  blob(b, r, [0, 0.95, 0.5], [0.24, 0.22, 0.28], red, 700, 0.045);
  blob(b, r, [0, 0.88, 0.75], [0.14, 0.1, 0.12], red, 200, 0.035);
  for (const sx of [-1, 1]) {
    cone(b, r, [sx * 0.12, 1.12, 0.45], [sx * 0.3, 1, -0.5], 0.06, 0.3, [1, 0.95, 0.8, 1], 80, 0.025);
    blob(b, r, [sx * 0.62, 0.95, -0.05], [0.42, 0.04, 0.32], [0.6, 0.1, 0.12, 0.95], 600, 0.04, { tiltZ: sx * 0.45 });
    blob(b, r, [sx * 0.28, 0.15, 0.2], [0.12, 0.15, 0.14], red, 140, 0.035);
    blob(b, r, [sx * 0.28, 0.15, -0.25], [0.12, 0.15, 0.14], red, 140, 0.035);
  }
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    blob(b, r, [Math.sin(t * 2) * 0.12, 0.45 - t * 0.3, -0.55 - t * 0.5], [0.14 * (1 - t * 0.7), 0.12 * (1 - t * 0.7), 0.14], red, 140, 0.035);
  }
  for (let i = 0; i < 5; i++) cone(b, r, [0, 0.9 - i * 0.08, 0.25 - i * 0.2], [0, 1, -0.3], 0.05, 0.16, [1, 0.6, 0.2, 1], 30, 0.02);
  eyes(b, r, 1.02, 0.7, 0.1, 0.05, [1, 0.9, 0.2, 1]);
  return done(b);
}

/** 女王バチ：大きなハチと王冠 */
export function makeQueenBee(): SplatData {
  const r = rng(52), b = new Builder();
  for (let i = 0; i < 2200; i++) {
    const u = r() * 2 - 1, th = r() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    const x = q * Math.cos(th) * 0.42, y = 0.75 + q * Math.sin(th) * 0.4, z = u * 0.62 - 0.1;
    const stripe = Math.floor((z + 1) * 5) % 2 === 0;
    b.add([x, y, z], [0.05, 0.05, 0.05], ID, shadeCol(stripe ? [0.95, 0.65, 0.1, 1] : [0.2, 0.08, 0.15, 1], 0.8 + 0.3 * Math.sin(th), r));
  }
  blob(b, r, [0, 0.95, 0.55], [0.26, 0.24, 0.22], [0.25, 0.1, 0.18, 1], 500, 0.04);
  for (const sx of [-1, 1]) {
    blob(b, r, [sx * 0.48, 1.22, -0.05], [0.42, 0.04, 0.22], [0.85, 0.9, 1, 0.55], 500, 0.035, { tiltZ: sx * 0.5 });
    cone(b, r, [sx * 0.1, 1.15, 0.65], [sx * 0.3, 1, 0.4], 0.025, 0.26, [0.2, 0.08, 0.15, 1], 40, 0.02);
  }
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2;
    const h = r() * (0.12 + 0.08 * Math.max(0, Math.cos(a * 5)));
    b.add([Math.cos(a) * 0.15, 1.2 + h, 0.5 + Math.sin(a) * 0.15], [0.025, 0.025, 0.025], ID, [1, 0.85, 0.2, 1]);
  }
  cone(b, r, [0, 0.7, -0.7], [0, -0.3, -1], 0.08, 0.3, [0.2, 0.08, 0.15, 1], 80, 0.025);
  eyes(b, r, 1.0, 0.75, 0.12, 0.07, [1, 0.3, 0.4, 1]);
  return done(b);
}

/** 大魔導士：星柄のローブ・とんがり帽子・浮かぶ宝珠 */
export function makeArchmage(): SplatData {
  const r = rng(53), b = new Builder();
  for (let i = 0; i < 1800; i++) {
    const h = Math.pow(r(), 0.8), th = r() * Math.PI * 2;
    const rr = 0.5 * (1 - h * 0.6);
    const x = Math.cos(th) * rr, z = Math.sin(th) * rr, y = h * 0.95;
    const star = (Math.floor(th * 6) + Math.floor(h * 8)) % 7 === 0;
    b.add([x, y, z], [0.045, 0.045, 0.045], ID, shadeCol(star ? [1, 0.9, 0.4, 1] : [0.12, 0.25, 0.6, 1], 0.75 + 0.35 * Math.cos(th), r));
  }
  blob(b, r, [0, 1.05, 0.02], [0.22, 0.22, 0.22], [0.08, 0.05, 0.12, 1], 400, 0.035);
  blob(b, r, [0, 0.9, 0.18], [0.14, 0.16, 0.06], [0.95, 0.95, 1, 1], 200, 0.03); // ひげ
  cone(b, r, [0, 1.2, 0], [0.2, 1, -0.15], 0.38, 0.8, [0.12, 0.25, 0.6, 1], 800, 0.04);
  box(b, r, [0, 1.2, 0], [0.4, 0.025, 0.4], [1, 0.85, 0.3, 1], 220, 0.03);
  cone(b, r, [0.55, 0, 0.15], [0, 1, 0], 0.035, 1.3, [0.5, 0.32, 0.18, 1], 100, 0.025);
  blob(b, r, [0.55, 1.4, 0.15], [0.14, 0.14, 0.14], [1, 0.3, 0.9, 1], 200, 0.03, { solid: true });
  eyes(b, r, 1.08, 0.2, 0.08, 0.045, [1, 0.95, 0.4, 1], [1, 0.5, 0.1, 1]);
  return done(b);
}

/** 金貨：縦に立った金色のコイン（縁と、真ん中の星の刻印） */
export function makeCoin(): SplatData {
  const r = rng(31), b = new Builder();
  const gold: C4 = [1, 0.78, 0.2, 1];
  for (let i = 0; i < 1300; i++) {
    const a = r() * Math.PI * 2, k = Math.sqrt(r());
    const x = Math.cos(a) * 0.3 * k, y = 0.4 + Math.sin(a) * 0.3 * k;
    const side = r() < 0.5 ? -1 : 1;
    // 星の刻印（5つの角）
    const ang = Math.atan2(y - 0.4, x), rr = k;
    const starR = 0.32 + 0.22 * Math.max(0, Math.cos(ang * 5 - Math.PI / 2));
    const rim = k > 0.86, star = rr < starR * 0.9;
    const c: C4 = rim ? [0.85, 0.58, 0.1, 1] : star ? [1, 0.92, 0.45, 1] : gold;
    b.add([x, y, side * (rim ? 0.045 : star ? 0.04 : 0.03)], [0.03, 0.03, 0.012], ID, shadeCol(c, 0.9 + 0.2 * (y - 0.4) / 0.3, r));
  }
  // 縁の厚み
  for (let i = 0; i < 300; i++) {
    const a = r() * Math.PI * 2;
    b.add([Math.cos(a) * 0.3, 0.4 + Math.sin(a) * 0.3, (r() - 0.5) * 0.09], [0.025, 0.025, 0.025], ID, shadeCol([0.8, 0.55, 0.1, 1], 1, r));
  }
  return done(b);
}
