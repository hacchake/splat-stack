// Splat Stack World — VRAM防衛バトル ＆ リアルタイム性能比較 ＆ 2.5D箱庭ジオラマデモ
import './game.css';
import {
  ISLAND_RADIUS, WorldRenderer, loadBuiltinWorldAssets, buildCarVariant,
  type ScanWave, type WorldAsset, type WorldCamera, type WorldInstance, type WorldParticle, type WorldRenderStats,
} from './world';
import type { PaletteMode } from './postprocess';
import { ChipBgm, SONG_TITLES, type SongId } from './bgm';
import { computeStats, type SplatData } from './splat';
import { eulerToM3, mul3, I3, type M3, type V3 } from './math';
import { loadSpriteFiles, spritesToGaussians } from './sprites';

type PlayMode = 'battle' | 'sandbox' | 'diorama';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------- レトロ効果音シンセ（外部音声ファイル不要） ----------------
let audioCtx: AudioContext | null = null;
function sfx(kind: 'pulse' | 'nova' | 'convert' | 'jump' | 'slam' | 'bump' | 'smash' | 'hurt' | 'star' | 'levelup' | 'boss' | 'win' | 'gameover' | 'laser' | 'boom' | 'chest') {
  try {
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (kind === 'pulse') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(960, now + 0.22);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now); osc.stop(now + 0.24);
    } else if (kind === 'nova') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(1280, now + 0.42);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc.start(now); osc.stop(now + 0.46);
    } else if (kind === 'convert') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.13);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now); osc.stop(now + 0.14);
    } else if (kind === 'jump') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.13);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now); osc.stop(now + 0.14);
    } else if (kind === 'slam') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.24);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now); osc.stop(now + 0.26);
    } else if (kind === 'bump') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.11);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now); osc.stop(now + 0.12);
    } else if (kind === 'smash') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.16);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now); osc.stop(now + 0.18);
    } else if (kind === 'hurt') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.linearRampToValueAtTime(70, now + 0.28);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now); osc.stop(now + 0.3);
    } else if (kind === 'star') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(700, now);
      osc.frequency.setValueAtTime(980, now + 0.05);
      osc.frequency.setValueAtTime(1400, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now); osc.stop(now + 0.2);
    } else if (kind === 'levelup' || kind === 'win') {
      osc.type = 'triangle';
      [523, 659, 784, 1046].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.075));
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.start(now); osc.stop(now + 0.42);
    } else if (kind === 'boss') {
      osc.type = 'sawtooth';
      [140, 110, 82].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.14));
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.start(now); osc.stop(now + 0.5);
    } else if (kind === 'laser') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(1500, now);
      osc.frequency.exponentialRampToValueAtTime(380, now + 0.12);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now); osc.stop(now + 0.13);
    } else if (kind === 'boom') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.35);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now); osc.stop(now + 0.36);
    } else if (kind === 'chest') {
      osc.type = 'triangle';
      [392, 523, 659, 784, 1046, 1318].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.06));
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.start(now); osc.stop(now + 0.5);
    } else if (kind === 'gameover') {
      osc.type = 'sawtooth';
      [330, 277, 220, 146].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.12));
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.start(now); osc.stop(now + 0.6);
    }
  } catch { /* 音声非対応環境は無視 */ }
}

// ---------------- テーマ別カラー設定 ----------------
const THEMES: Record<PaletteMode, {
  bg: [number, number, number];
  island: { grass1: [number, number, number]; grass2: [number, number, number]; road: [number, number, number]; cliff: [number, number, number] };
}> = {
  auto: {
    bg: [0.065, 0.078, 0.11],
    island: { grass1: [0.24, 0.52, 0.26], grass2: [0.21, 0.47, 0.24], road: [0.68, 0.56, 0.39], cliff: [0.42, 0.29, 0.2] },
  },
  auto256: {
    bg: [0.065, 0.078, 0.11],
    island: { grass1: [0.24, 0.52, 0.26], grass2: [0.21, 0.47, 0.24], road: [0.68, 0.56, 0.39], cliff: [0.42, 0.29, 0.2] },
  },
  full: {
    bg: [0.065, 0.078, 0.11],
    island: { grass1: [0.24, 0.52, 0.26], grass2: [0.21, 0.47, 0.24], road: [0.68, 0.56, 0.39], cliff: [0.42, 0.29, 0.2] },
  },
  pico8: {
    bg: [0.114, 0.169, 0.325],
    island: { grass1: [0.0, 0.53, 0.318], grass2: [0.0, 0.46, 0.28], road: [0.67, 0.32, 0.21], cliff: [0.37, 0.34, 0.31] },
  },
  nes: {
    bg: [0.18, 0.32, 0.68],
    island: { grass1: [0.0, 0.66, 0.0], grass2: [0.0, 0.56, 0.0], road: [0.94, 0.72, 0.45], cliff: [0.53, 0.22, 0.0] },
  },
  gb: {
    bg: [0.06, 0.22, 0.06],
    island: { grass1: [0.545, 0.675, 0.06], grass2: [0.48, 0.6, 0.06], road: [0.61, 0.74, 0.06], cliff: [0.19, 0.38, 0.19] },
  },
  sweetie16: {
    bg: [0.102, 0.11, 0.173],
    island: { grass1: [0.22, 0.718, 0.392], grass2: [0.145, 0.443, 0.475], road: [0.937, 0.49, 0.34], cliff: [0.365, 0.153, 0.365] },
  },
  endesga32: {
    bg: [0.094, 0.078, 0.145],
    island: { grass1: [0.243, 0.537, 0.282], grass2: [0.15, 0.36, 0.26], road: [0.894, 0.65, 0.447], cliff: [0.45, 0.243, 0.224] },
  },
  custom: {
    bg: [0.065, 0.078, 0.11],
    island: { grass1: [0.24, 0.52, 0.26], grass2: [0.21, 0.47, 0.24], road: [0.68, 0.56, 0.39], cliff: [0.42, 0.29, 0.2] },
  },
  keep: {
    bg: [0.065, 0.078, 0.11],
    island: { grass1: [0.24, 0.52, 0.26], grass2: [0.21, 0.47, 0.24], road: [0.68, 0.56, 0.39], cliff: [0.42, 0.29, 0.2] },
  },
};

function toast(msg: string, error = false, ms = 4200) {
  const el = $('game-toast');
  el.textContent = msg;
  el.className = error ? 'error' : '';
  el.hidden = false;
  clearTimeout((toast as any).t);
  (toast as any).t = setTimeout(() => (el.hidden = true), ms);
}

// ---------------- 画面ポップアップ演出データ ----------------
interface PopupText {
  x: number;
  y: number;
  z: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface ActiveWave extends ScanWave {
  /** バトルモード時のダメージ量（0なら見た目＆変換専用） */
  damage: number;
  knockback: number;
  /** 変換先のスタック方式（'gstack' または 'stack'） */
  targetStyle?: 'gstack' | 'stack';
}

/** スキルツリーの枝 */
type Branch = 'drive' | 'scan' | 'support' | 'evo';
interface SkillDef {
  id: string;
  branch: Branch;
  icon: string;
  title: string;
  max: number;
  /** 解放条件：[スキルID, 必要レベル] */
  req?: [string, number][];
  desc: (nextLv: number) => string;
  /** 取得（レベルアップ）した瞬間の効果。継続効果は lv(id) を各処理で参照する */
  apply?: (nextLv: number) => void;
}
/** 3択に並ぶ候補（スキル、または全部取り切ったときの救済カード） */
interface UpgradeChoice { skill: SkillDef | null; icon: string; title: string; desc: string; tag: string; apply: () => void }

/** 自機側の追尾スライス弾 */
interface PShot { x: number; z: number; vx: number; vz: number; life: number; dmg: number; pierce: number; hit: Set<number> }
/** 輪切りレーザーの残光 */
interface Beam { x0: number; z0: number; x1: number; z1: number; life: number; maxLife: number; color: string; width: number }
/** ネオン轍（走った跡に残るダメージ床） */
interface Puddle { x: number; z: number; r: number; life: number; maxLife: number; tick: number; dmg: number }
/** 遅延実行（余震など） */
interface Delayed { t: number; fn: () => void }

/** 敵の3DGS弾 */
interface Projectile { x: number; z: number; vx: number; vz: number; life: number; kind?: 'bullet' | 'snipe' | 'mine' | 'fire' | 'strike' | 'ink' | 'lava' | 'root' | 'lob' | 'drill';
  /** 放物線で飛ぶ弾（lob）の出発点と、予告つき攻撃の全体の長さ */
  ox?: number; oz?: number; max?: number }
/** ボス着地の衝撃波リング（ジャンプで回避） */
interface Hazard { x: number; z: number; r: number; maxR: number; speed: number; hitDone: boolean }
/** 変換の瞬間に輪切り面が弾け飛ぶ演出 */
interface SliceBurst {
  x: number; z: number; h: number; r: number;
  life: number; maxLife: number;
  color: string; label: string;
}
/** 画面中央のWAVEバナー */
interface Banner { text: string; sub: string; color: string; life: number; maxLife: number }

type ViewMode = 'single' | 'split2' | 'split3';
type RenderStyle = 'raw3dgs' | 'gstack' | 'stack';
interface Pane { x: number; w: number; override?: RenderStyle; title: string; color: string }

// ---------------- 初期化・ゲーム状態 ----------------
const canvas = $<HTMLCanvasElement>('world-gl');
const fxCanvas = $<HTMLCanvasElement>('fx-overlay');
const fxCtx = fxCanvas.getContext('2d')!;

let world: WorldRenderer;
try {
  world = new WorldRenderer(canvas);
} catch (e) {
  document.body.innerHTML = `<div style="padding:40px;color:#fff">${(e as Error).message}</div>`;
  throw e;
}

const assets: Record<string, WorldAsset> = {};
let nextId = 1;
const instances: WorldInstance[] = [];
const waves: ActiveWave[] = [];
const particles: WorldParticle[] = [];
const popups: PopupText[] = [];
const satellites: WorldInstance[] = [];
const projectiles: Projectile[] = [];
const hazards: Hazard[] = [];
const sliceBursts: SliceBurst[] = [];
const pShots: PShot[] = [];
const beams: Beam[] = [];
const puddles: Puddle[] = [];
const delayed: Delayed[] = [];
let banner: Banner | null = null;
const RANK_KEY = 'splatStackWorld.ranking.v1';

// ---------------- ローグライク：チャプター＝10部屋（5部屋目に中ボス、10部屋目にボス） ----------------
const ROOMS = 10;
const chapterOf = (wave: number) => Math.floor((wave - 1) / ROOMS) + 1;
const roomOf = (wave: number) => ((wave - 1) % ROOMS) + 1;
const stageLabel = (wave: number) => `${chapterOf(wave)}-${roomOf(wave)}`;
type PortalType = 'normal' | 'angel' | 'devil' | 'chapter';
const PORTAL_INFO: Record<PortalType, { icon: string; label: string; hint: string; col: string }> = {
  normal: { icon: '🚪', label: '次の部屋へ', hint: '光る扉へ進め！', col: '92,225,255' },
  angel: { icon: '😇', label: '天使の部屋', hint: '扉の先で天使が待っている…', col: '255,215,110' },
  devil: { icon: '😈', label: '悪魔の部屋', hint: '扉の先で悪魔が取引を持ちかける…', col: '255,70,90' },
  chapter: { icon: '🌟', label: '次のチャプターへ', hint: '天使の祝福を受けて次のチャプターへ！', col: '255,215,110' },
};

// ---------------- 永続データ：ゴールド・タレント・記録（このブラウザに保存） ----------------
const META_KEY = 'splatStackWorld.meta.v1';
interface Meta { gold: number; talents: Record<string, number>; best: number; clearedCh: number; startCh: number }
function loadMeta(): Meta {
  const def: Meta = { gold: 0, talents: {}, best: 0, clearedCh: 0, startCh: 1 };
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (m && typeof m === 'object') return { ...def, ...m, talents: { ...(m.talents ?? {}) } };
  } catch { /* 壊れていたら初期値 */ }
  return def;
}
const meta = loadMeta();
function saveMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* 保存不可環境は無視 */ }
}
interface TalentDef { id: string; icon: string; title: string; max: number; base: number; desc: (l: number) => string }
const TALENTS: TalentDef[] = [
  { id: 'hp', icon: '❤️', title: '強化シールド', max: 3, base: 80, desc: (l) => `最大シールド +${l}` },
  { id: 'power', icon: '⚔️', title: 'スキャン出力', max: 5, base: 50, desc: (l) => `敵に与えるダメージ +${l * 8}%` },
  { id: 'exp', icon: '📚', title: '学習効率', max: 5, base: 40, desc: (l) => `獲得経験値 +${l * 10}%` },
  { id: 'nova', icon: '🔋', title: '予備バッテリー', max: 4, base: 40, desc: (l) => `開幕の超スキャン波ゲージ +${l * 10}%` },
  { id: 'magnet', icon: '🧲', title: '吸引コイル', max: 3, base: 40, desc: (l) => `コインを引き寄せる範囲 +${l * 15}%` },
  { id: 'reroll', icon: '🎲', title: '引き直し券', max: 2, base: 120, desc: (l) => `スキル候補の引き直し +${l} 回（出撃ごと）` },
  { id: 'revive', icon: '😇', title: '天使の加護', max: 1, base: 300, desc: () => 'シールドが尽きても1度だけ全回復して復活' },
];
const tl = (id: string) => meta.talents[id] ?? 0;
const talentCost = (t: TalentDef, l: number) => t.base * (l + 1);

// ---------------- 地形：ぬかるみ（減速）・氷（滑る）・加速板（ダッシュ）。部屋ごとに配置が変わる ----------------
type ZoneType = 'slow' | 'ice' | 'boost';
interface Zone { x: number; z: number; r: number; type: ZoneType; dir: number }
const zones: Zone[] = [];
type RGB3 = [number, number, number];
interface BiomeTerrain { slowName: string; slowCol: RGB3; iceCol: RGB3; boostCol: RGB3; slow: number; ice: number; boost: number; rSlow: [number, number]; rIce: [number, number]; tip: string }
const BIOME_TERRAIN: BiomeTerrain[] = [
  { slowName: 'ぬかるみ', slowCol: [0.36, 0.25, 0.15], iceCol: [0.6, 0.8, 0.95], boostCol: [1.0, 0.78, 0.22], slow: 16, ice: 0, boost: 9, rSlow: [2.0, 3.2], rIce: [3, 5], tip: '🟫ぬかるみは減速、⏩加速板でダッシュ体当たり！' },
  { slowName: '流砂', slowCol: [0.6, 0.43, 0.22], iceCol: [0.6, 0.8, 0.95], boostCol: [1.0, 0.55, 0.2], slow: 20, ice: 0, boost: 6, rSlow: [2.8, 4.6], rIce: [3, 5], tip: '🏜️ 流砂に足を取られるな！' },
  { slowName: '深い雪', slowCol: [0.98, 0.99, 1.0], iceCol: [0.55, 0.78, 0.96], boostCol: [0.4, 0.9, 1.0], slow: 8, ice: 20, boost: 6, rSlow: [2.0, 3.0], rIce: [3.2, 5.6], tip: '🧊 氷の上はツルツル滑る！' },
  { slowName: 'バグ領域', slowCol: [0.55, 0.12, 0.45], iceCol: [0.6, 0.8, 0.95], boostCol: [0.2, 0.95, 1.0], slow: 10, ice: 0, boost: 16, rSlow: [2.0, 3.4], rIce: [3, 5], tip: '⏩ 加速レーンを乗り継げ！' },
];
/** バイオームごとに出やすい敵（重み×1.8） */
const BIOME_FAV: string[][] = [
  ['hopper', 'leaper', 'healer', 'splitter', 'bee', 'roller', 'stump', 'mimic'],
  ['orbiter', 'mineLayer', 'spreader', 'bomber', 'turtle', 'puffer', 'cactus', 'magman', 'mole'],
  ['wisp', 'blinker', 'tank', 'charger', 'cloud', 'knight', 'penguin', 'windup'],
  ['sniper', 'shooter', 'summoner', 'blinker', 'ninja', 'voidOrb', 'pumpkin', 'octopus', 'daruma'],
];
const terrainOf = (biome: number) => BIOME_TERRAIN[biome % BIOME_TERRAIN.length];

function generateZones() {
  zones.length = 0;
  const T = terrainOf(game.biome);
  const lim = FIELD_HALF - 6;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const place = (): [number, number] => {
    for (let k = 0; k < 20; k++) {
      const x = rnd(-lim, lim), z = rnd(-lim, lim);
      if (Math.hypot(x, z) > 7) return [x, z];
    }
    return [lim, lim];
  };
  for (let i = 0; i < T.slow; i++) { const [x, z] = place(); zones.push({ x, z, r: rnd(T.rSlow[0], T.rSlow[1]), type: 'slow', dir: 0 }); }
  for (let i = 0; i < T.ice; i++) { const [x, z] = place(); zones.push({ x, z, r: rnd(T.rIce[0], T.rIce[1]), type: 'ice', dir: 0 }); }
  // 加速板は2〜3枚ずつ同じ向きに並べてレーンにする
  for (let i = 0; i < T.boost; i++) {
    const [x, z] = place();
    const dir = Math.floor(Math.random() * 8) * (Math.PI / 4);
    const n = 2 + (Math.random() < 0.4 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      zones.push({ x: clampField(x + Math.cos(dir) * k * 3.4, 4), z: clampField(z + Math.sin(dir) * k * 3.4, 4), r: 1.25, type: 'boost', dir });
    }
  }
}

const ZONE_PRI: Record<ZoneType, number> = { slow: 1, ice: 2, boost: 3 };
function zoneAt(x: number, z: number): Zone | null {
  let best: Zone | null = null;
  for (const zn of zones) {
    const dx = x - zn.x, dz = z - zn.z;
    if (dx * dx + dz * dz < zn.r * zn.r && (!best || ZONE_PRI[zn.type] > ZONE_PRI[best.type])) best = zn;
  }
  return best;
}
function zoneColor(zn: Zone): RGB3 {
  const T = terrainOf(game.biome);
  return zn.type === 'slow' ? T.slowCol : zn.type === 'ice' ? T.iceCol : T.boostCol;
}
/** 地面タイルの色（ゾーンの上だけ塗り替える） */
const groundTint = (x: number, z: number): RGB3 | null => {
  const zn = zoneAt(x, z);
  return zn ? zoneColor(zn) : null;
};

// ---------------- スクロールステージ（バイオーム＆チャンク生成の飾りオブジェクト） ----------------
type Pal = { grass1: [number, number, number]; grass2: [number, number, number]; road: [number, number, number]; cliff: [number, number, number] };
interface Biome { name: string; pal: Pal | null; decor: string[] }
const BIOMES: Biome[] = [
  { name: '🌿 草原ステージ', pal: null, decor: ['tree', 'tree', 'mushroom', 'house'] },
  {
    name: '🏜️ 砂漠ステージ',
    pal: { grass1: [0.8, 0.67, 0.42], grass2: [0.74, 0.6, 0.37], road: [0.56, 0.41, 0.28], cliff: [0.5, 0.36, 0.24] },
    decor: ['cactus', 'cactus', 'house', 'cube'],
  },
  {
    name: '❄️ 雪原ステージ',
    pal: { grass1: [0.86, 0.9, 0.95], grass2: [0.79, 0.85, 0.93], road: [0.52, 0.6, 0.72], cliff: [0.4, 0.46, 0.56] },
    decor: ['tree', 'house', 'house', 'cube'],
  },
  {
    name: '🌌 電脳ステージ',
    pal: { grass1: [0.11, 0.1, 0.24], grass2: [0.15, 0.12, 0.31], road: [0.16, 0.55, 0.75], cliff: [0.1, 0.08, 0.2] },
    decor: ['cube', 'cube', 'house', 'tree'],
  },
];
const CHUNK = 10;
const chunks = new Map<string, WorldInstance[]>();
/** 画面の端までの距離（ワールド単位）。敵の湧き位置・消去距離に使う */
let viewR = 14;
/** バトルのフィールドは有限：中心から ±FIELD_HALF の正方形 */
const FIELD_HALF = 60;
function clampField(v: number, margin = 0.5) {
  const m = FIELD_HALF - margin;
  return Math.max(-m, Math.min(m, v));
}
/** (px,pz) から角度 a・距離 r の点。フィールド外なら角度を回して中に収まる点を探す */
function spawnPointAround(px: number, pz: number, r: number, a: number): [number, number] {
  for (let k = 0; k < 12; k++) {
    const aa = a + k * 2.39996;
    const x = px + Math.cos(aa) * r, z = pz + Math.sin(aa) * r;
    if (Math.abs(x) < FIELD_HALF - 1 && Math.abs(z) < FIELD_HALF - 1) return [x, z];
  }
  return [clampField(px + Math.cos(a) * r, 1), clampField(pz + Math.sin(a) * r, 1)];
}

const cam: WorldCamera = {
  x: 0,
  z: 0,
  yaw: 0.65,
  pitch: 34 * Math.PI / 180,
  ppu: 48,
};
let zoomMul = 1.0;

const BOSS_NAMES: Record<string, string> = {
  b_king: '⚠️ 魔王スライム',
  b_golem: '⚠️ 溶岩ゴーレム',
  b_eye: '⚠️ 巨大邪眼',
  b_dragon: '⚠️ 紅竜',
  b_queen: '⚠️ 女王バチ',
  b_mage: '⚠️ 大魔導士',
};

const game = {
  mode: 'battle' as PlayMode,
  theme: 'auto' as PaletteMode,
  targetStyle: 'gstack' as 'gstack' | 'stack',
  explodeMul: 1.0,
  outline: true,
  selectedProp: 'house',
  autoDrive: true,
  turntable: true,
  autoAngle: 0,
  recording: false,
  recCancel: false,
  pausedForModal: false,
  /** プレイヤーが自分で止めたポーズ（pausedForModal と一緒に立てる） */
  userPaused: false,
  viewMode: 'single' as ViewMode,
  /** 1画面のときの表示方式（既定はスプライトスタック） */
  singleStyle: 'gstack' as RenderStyle,
  /** 2画面のとき、③スプライトスタックと並べる方式 */
  compareStyle: 'gstack' as 'gstack' | 'raw3dgs',

  // プレイヤー車両の物理・アクション状態
  player: null as WorldInstance | null,
  playerKind: 'car',
  vx: 0,
  vy: 0,
  vz: 0,
  slamming: false,
  driftCharge: 0,
  invulnTimer: 0,
  bumpCooldown: 0,
  smokeTimer: 0,
  hitstop: 0,
  shakeAmp: 0,

  // バトル進行ステータス
  wave: 1,
  waveKills: 0,
  waveQuota: 10,
  intermission: 0,
  bossAlive: false,
  spawnTimer: 0.8,
  hp: 5,
  maxHp: 5,
  kills: 0,
  score: 0,
  totalSavedBytes: 0,
  combo: 0,
  comboTimer: 0,
  nova: 60, // 開幕は60%（回復は遅め）
  overloadLimitMB: 80,
  overloadGrace: 0,
  battleOver: false,

  // レベル＆ローグライト強化パラメータ
  level: 1,
  exp: 0,
  nextExp: 5,
  ramMul: 1.0,
  speedMul: 1.0,
  waveRadiusMul: 1.0,
  novaChargeMul: 1.0,
  slamMul: 1.0,
  magnetMul: 1.0,
  autoPulseInterval: 2.2,
  autoPulseTimer: 1.2,
  satelliteCount: 0,
  satAngle: 0,
  currentChoices: [] as UpgradeChoice[],

  // スキルツリー（スキルID → 現在レベル）と各スキルのタイマー
  skills: {} as Record<string, number>,
  expMul: 1.0,
  beamTimer: 1.0,
  slicerTimer: 1.0,
  satShotTimer: 1.0,
  auraTimer: 0.5,
  trailTimer: 0,
  regenTimer: 0,
  swarmTimer: 12,
  eliteSpawned: false,

  // スクロールステージ
  survivalTime: 0,
  biome: 0,

  // ローグライク（部屋制・扉・天使/悪魔・引き直し・ゴールド・復活）
  portal: null as null | { x: number; z: number; type: PortalType },
  /** 「まだ残る」を選んだあと、いったん扉から離れるまで確認を出さない */
  portalSnooze: false,
  /** 部屋のリザルト用：部屋に入った時点の記録と、累計のスター・被弾数 */
  roomStart: { t: 0, kills: 0, gold: 0, score: 0, stars: 0, hits: 0 },
  roomClearT: 0,
  starsGot: 0,
  /** 無敵スターの残り時間 */
  starTimer: 0,
  /** 墨や根っこで足が遅くなっている残り時間 */
  mireT: 0,
  hitsTaken: 0,
  gold: 0,
  rerolls: 1,
  revives: 0,
  pendingPicks: 0,
  /** まだ選んでいないレベルアップの数（1フレームで何度も上がったとき、画面が開いているときに貯める） */
  levelQueue: 0,
  dmgMul: 1.0,
  roomFadeAt: 0,
  padTimer: 0,
  // ボス撃破のスロー＆輪切り分解の見せ場
  slowUntil: 0,
  burstAt: 0,
  caption: null as null | { text: string; sub: string; until: number },
  // 節約レポート（倒した敵を3DGSのまま置いていたら…）
  rep: { raw: 0, gs: 0, px: 0, gauss: 0, quads: 0 },
  // 性能比較：境目ドラッグ比較・デモ
  wipe: false,
  wipeX: 0.5,
  demo: null as null | { i: number; t: number },

  // カスタム召喚データ保持
  customPending: null as null | { name: string; data: SplatData; R: M3; assetId: string },
};

function addPopup(x: number, y: number, z: number, text: string, color = '#5ce1ff', scale = 1.0, life = 0.95) {
  popups.push({
    x, y, z,
    vy: (1.55 + Math.random() * 0.4) * (0.95 / life) ** 0.5,
    text,
    color,
    scale,
    life,
    maxLife: life,
  });
}

function makeInstance(kind: string, x: number, z: number, heading = 0, morph = 0, scale = 1): WorldInstance {
  const inst: WorldInstance = {
    id: nextId++,
    kind,
    asset: assets[kind],
    x, y: 0, z,
    heading,
    scale,
    morph,
    morphTarget: morph,
    targetStyle: game.targetStyle,
    hitFlash: 0,
    ringColor: null,
    leanX: 0, leanZ: 0, velLeanX: 0, velLeanZ: 0,
    wobbleAmp: 0, wobblePhase: 0,
    squash: 1, velSquash: 0,
  };
  instances.push(inst);
  return inst;
}

function spawnPlayer(x = 0, z = 4.2) {
  const kind = assets[game.playerKind] ? game.playerKind : 'car';
  const p = makeInstance(kind, x, z, Math.PI, 1, 1);
  p.isPlayer = true;
  p.ringColor = [0.36, 0.9, 1.0, 0.55];
  game.player = p;
  lastCarParts = {};
  game.vx = 0; game.vy = 0; game.vz = 0;
  game.slamming = false;
  game.driftCharge = 0;
  syncSatellites();
}

function syncSatellites() {
  // 既存の衛星インスタンスを一旦除去して再生成
  for (let i = instances.length - 1; i >= 0; i--) {
    if ((instances[i] as any).isSatellite) instances.splice(i, 1);
  }
  satellites.length = 0;
  if (game.mode !== 'battle') return;
  for (let i = 0; i < game.satelliteCount; i++) {
    const satKind = lv('satshot') > 0 && assets.sat_gun ? 'sat_gun' : assets.sat ? 'sat' : 'star';
    const s = makeInstance(satKind, 0, 0, 0, 1, satKind === 'star' ? 0.72 : 0.78);
    (s as any).isSatellite = true;
    s.ringColor = [0.36, 0.92, 1.0, 0.45];
    satellites.push(s);
  }
}

function spawnParticles(x: number, y: number, z: number, count: number, color: [number, number, number], speed = 2.6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (0.3 + Math.random() * 0.7) * speed;
    particles.push({
      x, y: y + 0.2, z,
      vx: Math.cos(a) * sp,
      vy: 1.6 + Math.random() * 2.8,
      vz: Math.sin(a) * sp,
      size: 0.1 + Math.random() * 0.11,
      color,
      life: 0.42 + Math.random() * 0.42,
      maxLife: 0.85,
    });
  }
}

/** 金貨：拾うとゴールドと EXP（改造費）が両方たまる。ゴールドを払っても EXP は減らない */
function dropCoin(x: number, z: number, value: number) {
  const kind = assets.i_coin ? 'i_coin' : 'star';
  const c = makeInstance(kind, clampField(x), clampField(z), Math.random() * 6.28, 1, value >= 5 ? 1.25 : 1.0);
  c.isStar = true; // 吸い寄せ・全回収・扉での片付けはスターと同じ扱い
  (c as any).coin = value;
  c.squash = 1.35;
}

// ---------------- 回復・全回収アイテム ----------------
type ItemKind = 'heal' | 'magnet' | 'star';
const ITEM_INFO: Record<ItemKind, { kind: string; scale: number; ring: [number, number, number, number]; icon: string }> = {
  heal: { kind: 'i_heart', scale: 1.0, ring: [1.0, 0.36, 0.55, 0.95], icon: '❤️' },
  magnet: { kind: 'i_magnet', scale: 1.0, ring: [0.36, 0.9, 1.0, 0.95], icon: '🧲' },
  star: { kind: 'star', scale: 1.45, ring: [1.0, 0.85, 0.2, 0.95], icon: '⭐' },
};

function dropItem(item: ItemKind, x: number, z: number) {
  const info = ITEM_INFO[item];
  if (!assets[info.kind]) return;
  const it = makeInstance(info.kind, x, z, Math.random() * 6.28, 1, info.scale);
  (it as any).item = item;
  it.ringColor = info.ring;
  it.squash = 1.5;
  it.velSquash = 6;
}

/** 低確率でアイテムを落とす（mul：確率の倍率。体力が減っているほど回復が出やすい） */
function rollItemDrop(x: number, z: number, mul: number) {
  if (game.mode !== 'battle') return;
  let heals = 0, magnets = 0, stars = 0;
  for (const o of instances) {
    const it = (o as any).item as ItemKind | undefined;
    if (it === 'heal') heals++;
    else if (it === 'magnet') magnets++;
    else if (it === 'star') stars++;
  }
  const luck = 1 + 0.25 * lv('luck');
  const lowHp = game.hp <= Math.ceil(game.maxHp / 2) ? 1.6 : 1;
  // ハートは控えめに（以前の約1/3）。フィールドに同時に1個まで
  if (heals < 1 && Math.random() < 0.004 * mul * luck * lowHp) dropItem('heal', x, z);
  else if (magnets < 2 && Math.random() < 0.006 * mul * luck) dropItem('magnet', x, z);
  else if (stars < 1 && game.starTimer <= 0 && Math.random() < 0.0035 * mul * luck) dropItem('star', x, z);
}

function pickupItem(item: ItemKind, o: WorldInstance) {
  const p = game.player;
  if (!p) return;
  if (item === 'heal') {
    if (game.hp < game.maxHp) {
      const heal = Math.min(2, game.maxHp - game.hp);
      game.hp += heal;
      addPopup(p.x, 1.6, p.z, `❤️ +${heal} シールド回復！`, '#ff758f', 1.2);
    } else {
      game.score += 500;
      addPopup(p.x, 1.6, p.z, '❤️ 満タン！ +500 pt', '#ff758f', 1.1);
    }
    sfx('levelup');
    spawnParticles(o.x, 0.5, o.z, 18, [1.0, 0.4, 0.6], 2.6);
  } else if (item === 'star') {
    // 無敵スター：しばらく無敵＆触れた敵を体当たりで粉砕、移動も速くなる。超スキャン波ゲージも回復
    game.starTimer = 7;
    game.nova = Math.min(100, game.nova + 30);
    sfx('win');
    game.shakeAmp = Math.max(game.shakeAmp, 0.14);
    spawnParticles(o.x, 0.6, o.z, 30, [1.0, 0.9, 0.3], 3.6);
    addPopup(p.x, 1.7, p.z, '⭐ 無敵スター！ 7秒', '#ffd166', 1.3);
  } else {
    // 全回収：フィールド上の金貨をすべて自機へ吸い寄せる
    let n = 0;
    for (const s of instances) {
      if (s.isStar) { (s as any).vacuum = true; n++; }
    }
    sfx('chest');
    game.shakeAmp = Math.max(game.shakeAmp, 0.12);
    spawnParticles(o.x, 0.5, o.z, 22, [0.36, 0.9, 1.0], 3.2);
    triggerScanWave(p.x, p.z, true, viewR * 1.6, 0, 0, 22);
    addPopup(p.x, 1.6, p.z, `🧲 コイン全回収！（${n}枚）`, '#5ce1ff', 1.25);
  }
}

function triggerScanWave(
  x: number, z: number, toPixel = true, maxRadius = ISLAND_RADIUS * 2.1,
  damage = 0, knockback = 0, speed = 10.5, targetStyle?: 'gstack' | 'stack',
) {
  waves.push({
    x, z, radius: 0.25, maxRadius, speed, toPixel, hitIds: new Set(), damage, knockback,
    targetStyle: targetStyle ?? game.targetStyle,
  });
}

// ---------------- 3つのモード初期化 ----------------
function startBattle() {
  instances.length = 0;
  waves.length = 0;
  particles.length = 0;
  popups.length = 0;
  satellites.length = 0;
  projectiles.length = 0;
  hazards.length = 0;
  sliceBursts.length = 0;
  banner = null;

  const startCh = Math.max(1, Math.min(meta.startCh, meta.clearedCh + 1));
  game.wave = (startCh - 1) * ROOMS + 1;
  game.waveKills = 0;
  game.waveQuota = 10;
  game.intermission = 0;
  game.bossAlive = false;
  game.spawnTimer = 0.4;
  // タレント（永続強化）を反映
  game.maxHp = 5 + tl('hp');
  game.hp = game.maxHp;
  game.dmgMul = 1 + 0.08 * tl('power');
  game.rerolls = 1 + tl('reroll');
  game.revives = tl('revive');
  game.gold = 0;
  game.portal = null;
  game.portalSnooze = false;
  game.starsGot = 0;
  game.starTimer = 0;
  game.mireT = 0;
  game.hitsTaken = 0;
  game.pendingPicks = 0;
  game.levelQueue = 0;
  game.padTimer = 0;
  game.slowUntil = 0;
  game.burstAt = 0;
  game.caption = null;
  game.rep = { raw: 0, gs: 0, px: 0, gauss: 0, quads: 0 };
  game.kills = 0;
  game.score = 0;
  game.totalSavedBytes = 0;
  game.combo = 0;
  game.comboTimer = 0;
  game.nova = 60 + 10 * tl('nova');
  game.overloadLimitMB = 80;
  game.overloadGrace = 0;
  game.battleOver = false;
  if (game.userPaused) setPaused(false);
  game.pausedForModal = false;

  game.level = 1;
  game.exp = 0;
  game.nextExp = 5;
  game.ramMul = 1.0;
  game.speedMul = 1.0;
  game.waveRadiusMul = 1.0;
  game.novaChargeMul = 1.0;
  game.slamMul = 1.0;
  game.magnetMul = 1.0 + 0.15 * tl('magnet');
  game.autoPulseInterval = 2.1;
  game.autoPulseTimer = 0.9;
  game.satelliteCount = 0;
  game.skills = {};
  game.expMul = 1.0 + 0.1 * tl('exp');
  game.beamTimer = 1.0;
  game.slicerTimer = 1.0;
  game.satShotTimer = 1.0;
  game.auraTimer = 0.5;
  game.trailTimer = 0;
  game.regenTimer = 0;
  game.swarmTimer = 14;
  game.eliteSpawned = false;
  game.survivalTime = 0;
  game.biome = startCh - 1;
  clearFieldState();
  updateSkillBar();

  $('upgrade-modal').hidden = true;
  $('battle-result').hidden = true;

  spawnPlayer(0, 0);
  cam.x = 0; cam.z = 0;
  updateChunks(0, 0);

  $('room-modal').hidden = true;
  $('meta-modal').hidden = true;
  beginWave(game.wave);
  updateBattleHud(0);
  toast('⚔️ 出撃！部屋の敵を倒すと光る扉が出現。5部屋目は中ボス、10部屋目はボス。倒れても🪙ゴールドでタレントを強化できる！', false, 6500);
}

/** スクロールステージ用の一時データ（飾り・弾・床）を全消去 */
function clearFieldState() {
  for (const list of chunks.values()) for (const inst of list) removeInstance(inst);
  chunks.clear();
  pShots.length = 0;
  beams.length = 0;
  puddles.length = 0;
  delayed.length = 0;
}

function removeInstance(inst: WorldInstance) {
  const idx = instances.indexOf(inst);
  if (idx >= 0) instances.splice(idx, 1);
}

/** 決定的な疑似乱数（チャンク座標から毎回同じ配置を作る） */
function hash3(a: number, b: number, c: number) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** プレイヤー周囲のチャンクに飾りの3DGSオブジェクトを生成し、遠くのチャンクは片付ける */
function updateChunks(px: number, pz: number) {
  const ci = Math.floor(px / CHUNK), cj = Math.floor(pz / CHUNK);
  const decor = BIOMES[game.biome % BIOMES.length].decor;
  const sd = game.wave * 1013; // 部屋ごとに配置を変える
  for (let dj = -2; dj <= 2; dj++) {
    for (let di = -2; di <= 2; di++) {
      const i = ci + di, j = cj + dj;
      const key = `${i},${j}`;
      if (chunks.has(key)) continue;
      const list: WorldInstance[] = [];
      const n = Math.floor(hash3(i, j, game.biome * 7 + 1 + sd) * 3.2);
      for (let k = 0; k < n; k++) {
        const x = (i + 0.1 + hash3(i, j, k * 3 + 11 + sd) * 0.8) * CHUNK;
        const z = (j + 0.1 + hash3(i, j, k * 3 + 12 + sd) * 0.8) * CHUNK;
        if (Math.hypot(x - px, z - pz) < 4) continue;
        if (Math.abs(x) > FIELD_HALF - 1.5 || Math.abs(z) > FIELD_HALF - 1.5) continue;
        const kind = decor[Math.floor(hash3(i, j, k * 3 + 13) * decor.length) % decor.length];
        if (!assets[kind]) continue;
        const inst = makeInstance(kind, x, z, hash3(i, j, k + 40) * Math.PI * 2, 0, 0.95 + hash3(i, j, k + 50) * 0.35);
        (inst as any).isDecor = true;
        list.push(inst);
      }
      chunks.set(key, list);
    }
  }
  for (const [key, list] of chunks) {
    const [i, j] = key.split(',').map(Number);
    if (Math.abs(i - ci) > 3 || Math.abs(j - cj) > 3) {
      for (const inst of list) removeInstance(inst);
      chunks.delete(key);
    }
  }
}

/** ボスを倒すごとに次のステージ（バイオーム）へ。飾りも作り直す */
function advanceBiome() {
  game.biome++;
  for (const list of chunks.values()) for (const inst of list) removeInstance(inst);
  chunks.clear();
  if (game.player) updateChunks(game.player.x, game.player.z);
}

function stagePalette(): Pal {
  const b = BIOMES[game.biome % BIOMES.length];
  return b.pal ?? (THEMES[game.theme] ?? THEMES.auto).island;
}

function showBanner(text: string, sub: string, color: string, life = 2.4) {
  banner = { text, sub, color, life, maxLife: life };
}

/** 部屋クリア：残りを一掃してスターを回収し、次の部屋への扉を出す */
function clearWave() {
  const room = roomOf(game.wave), ch = chapterOf(game.wave);
  const bonus = 300 * game.wave + game.hp * 100;
  game.score += bonus;
  game.intermission = 1;
  game.roomClearT = game.survivalTime;
  const goldGain = room === ROOMS ? 60 + 40 * ch : 4 + room;
  game.gold += goldGain;
  sfx('levelup');
  const p = game.player;
  if (p) triggerScanWave(p.x, p.z, true, ISLAND_RADIUS * 2.2, 999, 6, 16);
  projectiles.length = 0;
  hazards.length = 0;
  for (const st of instances) if (st.isStar) (st as any).vacuum = true;
  const type: PortalType = room === ROOMS ? 'chapter' : room === 5 ? 'devil' : room === 2 || room === 7 ? 'angel' : 'normal';
  if (p) {
    // 扉はフィールドの中央寄り・自機の少し先に出す
    let dx = -p.x, dz = -p.z;
    const d = Math.hypot(dx, dz);
    if (d < 3) { dx = 0; dz = -1; } else { dx /= d; dz /= d; }
    game.portal = { x: clampField(p.x + dx * 5, 3), z: clampField(p.z + dz * 5, 3), type };
  }
  if (room === ROOMS) {
    meta.clearedCh = Math.max(meta.clearedCh, ch);
    saveMeta();
  }
  showBanner(
    room === ROOMS ? `CHAPTER ${ch} CLEAR!` : `STAGE ${ch}-${room} CLEAR!`,
    `+${bonus.toLocaleString()} pt ／ 🪙+${goldGain}　${PORTAL_INFO[type].hint}`,
    '#4ade80', 3.0,
  );
}

const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** 扉に触れた：この部屋の簡単なリザルトを見せて、次へ進むか確認する（取り残しがあれば警告） */
function openPortalConfirm() {
  const pt = game.portal, p = game.player;
  if (!pt || !p || game.pausedForModal) return;
  const rs = game.roomStart;
  const coins = instances.filter((o) => (o as any).coin !== undefined).length;
  const enemies = instances.filter((o) => o.isEnemy).length;
  const items = instances.filter((o) => (o as any).item || (o as any).isTreasure).length;
  const room = roomOf(game.wave), ch = chapterOf(game.wave);
  const stat = (icon: string, label: string, val: string) => `<div class="rr-stat"><span>${icon} ${label}</span><b>${val}</b></div>`;
  const warns: string[] = [];
  if (coins) warns.push(`🪙 コインがまだ <b>${coins}</b> 枚 残っています（拾うと EXP とゴールド）`);
  if (items) warns.push(`🎁 アイテム・宝箱が <b>${items}</b> 個 落ちています（これは次の部屋にも残ります）`);
  if (enemies) warns.push(`👾 敵がまだ <b>${enemies}</b> 体 残っています（倒すと EXP・ゴールド）`);
  const html = `
    <div class="rr-grid">
      ${stat('⏱️', 'クリアタイム', fmtTime(Math.max(0, game.roomClearT - rs.t)))}
      ${stat('💥', '撃破', `${game.kills - rs.kills} 体`)}
      ${stat('💔', '被弾', `${game.hitsTaken - rs.hits} 回`)}
      ${stat('🪙', 'コイン', `${game.starsGot - rs.stars} 枚（+${game.gold - rs.gold}G）`)}
      ${stat('🏆', 'スコア', `+${(game.score - rs.score).toLocaleString()}`)}
    </div>
    ${warns.length ? `<div class="rr-warn">${warns.map((w) => `<div>${w}</div>`).join('')}</div>` : '<div class="rr-ok">✨ 取り残しはありません</div>'}`;
  const info = PORTAL_INFO[pt.type];
  sfx('pulse');
  openRoomModal(`🏁 STAGE ${ch}-${room} リザルト`, html, [
    {
      icon: info.icon, title: `${info.label}（Enter）`, tag: '進む', color: `rgb(${info.col})`,
      desc: coins || enemies ? '残ったコインと敵は消えます。次の部屋へ進みます' : '次の部屋へ進みます',
      fn: () => enterPortal(),
    },
    {
      icon: '↩️', title: 'まだ残る', tag: '戻る', color: '#94a3b8',
      desc: '扉の前から離れて、残りを回収してから進む',
      fn: () => {
        game.portalSnooze = true;
        // 扉から少し押し戻す
        const dx = p.x - pt.x, dz = p.z - pt.z, d = Math.hypot(dx, dz) || 1;
        game.vx = (dx / d) * 6; game.vz = (dz / d) * 6;
      },
    },
  ], true);
  $('room-modal').dataset.enter = '1';
}

/** 扉に入った：敵と飾りを片付けて自機を中央へ。特別な部屋なら天使・悪魔が現れる */
function enterPortal() {
  const pt = game.portal;
  const p = game.player;
  if (!pt || !p) return;
  game.portal = null;
  for (let i = instances.length - 1; i >= 0; i--) {
    const o = instances[i];
    if (o.isEnemy || o.isStar) instances.splice(i, 1);
  }
  projectiles.length = 0;
  hazards.length = 0;
  waves.length = 0;
  clearFieldState();
  p.x = 0; p.z = 0; p.y = 0;
  game.vx = 0; game.vz = 0; game.vy = 0;
  game.slamming = false;
  cam.x = 0; cam.z = 0;
  game.roomFadeAt = performance.now();
  sfx('nova');
  beginWave(game.wave + 1);
  updateChunks(0, 0);
  if (pt.type === 'angel' || pt.type === 'chapter') openAngelModal(pt.type === 'chapter');
  else if (pt.type === 'devil') openDevilModal();
}

function beginWave(n: number) {
  const room = roomOf(n), ch = chapterOf(n);
  game.wave = n;
  game.waveKills = 0;
  game.intermission = 0;
  game.roomStart = { t: game.survivalTime, kills: game.kills, gold: game.gold, score: game.score, stars: game.starsGot, hits: game.hitsTaken };
  game.eliteSpawned = false;
  game.overloadLimitMB = 80 + (n - 1) * 6;
  if (ch - 1 !== game.biome) {
    // 新しいチャプター：見た目（バイオーム）が変わる
    game.biome = ch - 1;
    for (const list of chunks.values()) for (const inst of list) removeInstance(inst);
    chunks.clear();
    if (game.player) updateChunks(game.player.x, game.player.z);
  }
  generateZones();
  const stageName = BIOMES[game.biome % BIOMES.length].name;
  if (room === 5 || room === ROOMS) {
    game.waveQuota = 0;
    spawnEnemy(undefined, true);
    showBanner(room === ROOMS ? `⚠ CHAPTER ${ch} BOSS` : `⚠ STAGE ${ch}-${room} 中ボス`, '着地の赤い衝撃波はジャンプ（E）でかわせ！', '#ff5c6c', 3.0);
  } else {
    game.waveQuota = Math.min(36, 5 + room * 2 + (ch - 1) * 5);
    for (let i = 0; i < 4; i++) spawnEnemy((i / 4) * Math.PI * 2 + Math.random());
    showBanner(
      room === 1 ? `CHAPTER ${ch}` : `STAGE ${ch}-${room}`,
      room === 1 ? `${stageName}　${terrainOf(game.biome).tip}` : `${stageName}　野生の3DGSを ${game.waveQuota} 体スタック化せよ！`,
      room === 1 ? '#5ce1ff' : '#ffb547', room === 1 ? 3.0 : 2.4,
    );
  }
}

// ---------------- 天使・悪魔の部屋 ----------------
interface RoomChoice { icon: string; title: string; desc: string; tag: string; color: string; disabled?: boolean; fn: () => void }
function openRoomModal(title: string, desc: string, choices: RoomChoice[], descHtml = false) {
  game.pausedForModal = true;
  $('room-modal').dataset.enter = '';
  $('room-title').textContent = title;
  if (descHtml) $('room-desc').innerHTML = desc; else $('room-desc').textContent = desc;
  const box = $('room-choices');
  box.innerHTML = '';
  box.className = choices.length === 2 ? 'upgrade-grid two' : 'upgrade-grid';
  choices.forEach((c, idx) => {
    const btn = document.createElement('button');
    btn.className = 'upg-btn';
    btn.style.setProperty('--br', c.color);
    btn.disabled = !!c.disabled;
    btn.innerHTML = `
      <span class="upg-icon">${c.icon}</span>
      <span class="upg-title">[${idx + 1}] ${c.title}</span>
      <span class="upg-tag">${c.tag}</span>
      <span class="upg-desc">${c.desc}</span>
    `;
    btn.onclick = () => {
      $('room-modal').hidden = true;
      game.pausedForModal = false;
      c.fn();
      openQueuedLevelUp();
    };
    box.appendChild(btn);
  });
  $('room-modal').hidden = false;
}

function openAngelModal(chapter: boolean) {
  sfx('chest');
  openRoomModal(
    chapter ? '🌟 チャプター突破！ 天使の祝福' : '😇 天使の部屋',
    '天使がひとつだけ願いを叶えてくれる。どちらを選ぶ？',
    [
      {
        icon: '❤️', title: '癒やしの光', tag: '回復', color: '#ff758f',
        desc: game.hp >= game.maxHp ? 'シールドは満タン。かわりに最大シールド +1' : `シールドを全回復（${game.hp} → ${game.maxHp}）`,
        fn: () => {
          if (game.hp >= game.maxHp) game.maxHp++;
          game.hp = game.maxHp;
          sfx('levelup');
          if (game.player) addPopup(game.player.x, 1.6, game.player.z, '❤️ シールド全回復！', '#ff758f', 1.2);
        },
      },
      {
        icon: '🎁', title: '天使の贈り物', tag: 'スキル', color: '#ffd166',
        desc: 'スキルを1つ選んで獲得する',
        fn: () => openUpgradeModal('angel'),
      },
    ],
  );
}

function openDevilModal() {
  sfx('boss');
  const can = game.maxHp > 1;
  const cost = 20 + 10 * chapterOf(game.wave);
  const canPay = game.gold >= cost;
  openRoomModal(
    '😈 悪魔の部屋',
    `「最大シールドを1つ差し出せば、力を2つくれてやろう…。コインで払ってもいいぞ」（所持 🪙 ${game.gold}）`,
    [
      {
        icon: '🩸', title: '取引する', tag: 'ハイリスク', color: '#ff5c6c', disabled: !can,
        desc: can ? `最大シールド -1（${game.maxHp} → ${game.maxHp - 1}）のかわりにスキルを2つ続けて獲得` : '最大シールドが1しかないので取引できない',
        fn: () => {
          game.maxHp = Math.max(1, game.maxHp - 1);
          game.hp = Math.min(game.hp, game.maxHp);
          game.pendingPicks = 1;
          openUpgradeModal('devil');
        },
      },
      {
        icon: '🪙', title: 'コインで取引', tag: `🪙 ${cost}`, color: '#ffd166', disabled: !canPay,
        desc: canPay
          ? `コインを ${cost} 枚払って、スキルを1つ獲得（払っても EXP は減らない）`
          : `コインが足りない（あと ${cost - game.gold} 枚）`,
        fn: () => {
          game.gold -= cost;
          if (game.player) addPopup(game.player.x, 1.6, game.player.z, `🪙 -${cost}`, '#ffd166', 1.1);
          openUpgradeModal('devil');
        },
      },
      {
        icon: '🙅', title: '断る', tag: '安全', color: '#aab0c4',
        desc: '取引はしない。悪魔が置いていったコイン 🪙 30 枚を拾う',
        fn: () => {
          game.gold += 30;
          if (game.player) addPopup(game.player.x, 1.6, game.player.z, '🪙 +30', '#ffd166', 1.1);
        },
      },
    ],
  );
}

// ---------------- タレント強化画面（永続アップグレード・チャプター選択） ----------------
function openMetaModal() {
  renderMeta();
  $('meta-modal').hidden = false;
}

function renderMeta() {
  const best = meta.best > 0 ? stageLabel(meta.best) : '—';
  $('meta-info').textContent = `所持ゴールド 🪙 ${meta.gold.toLocaleString()}　／　最高到達ステージ ${best}　／　クリアしたチャプター ${meta.clearedCh}`;
  const sel = $<HTMLSelectElement>('meta-chapter');
  sel.innerHTML = '';
  const maxCh = Math.min(BIOMES.length * 3, meta.clearedCh + 1);
  for (let c = 1; c <= maxCh; c++) {
    const o = document.createElement('option');
    o.value = String(c);
    o.textContent = `CHAPTER ${c}　${BIOMES[(c - 1) % BIOMES.length].name}${c > meta.clearedCh ? '（未クリア）' : ''}`;
    sel.appendChild(o);
  }
  meta.startCh = Math.max(1, Math.min(meta.startCh, maxCh));
  sel.value = String(meta.startCh);
  const box = $('meta-talents');
  box.innerHTML = '';
  for (const t of TALENTS) {
    const l = tl(t.id);
    const maxed = l >= t.max;
    const cost = talentCost(t, l);
    const el = document.createElement('div');
    el.className = 'talent' + (maxed ? ' maxed' : '');
    el.innerHTML = `
      <div class="t-head"><span>${t.icon}</span><span>${t.title}</span><span class="t-pips">${'●'.repeat(l)}${'○'.repeat(t.max - l)}</span></div>
      <div class="t-desc">${maxed ? '最大まで強化済み：' + t.desc(l) : (l > 0 ? '今：' + t.desc(l) + '<br>' : '') + '次：' + t.desc(l + 1)}</div>
    `;
    const btn = document.createElement('button');
    btn.textContent = maxed ? '✔ MAX' : `🪙 ${cost} で強化`;
    btn.disabled = maxed || meta.gold < cost;
    btn.onclick = () => {
      if (maxed || meta.gold < cost) return;
      meta.gold -= cost;
      meta.talents[t.id] = l + 1;
      saveMeta();
      sfx('levelup');
      renderMeta();
    };
    el.appendChild(btn);
    box.appendChild(el);
  }
}

function fireProjectile(x: number, z: number, dx: number, dz: number, speed: number, kind: 'bullet' | 'snipe' | 'fire' = 'bullet') {
  projectiles.push({ x, z, vx: dx * speed, vz: dz * speed, life: kind === 'snipe' ? 2.0 : kind === 'fire' ? 1.5 : 4.0, kind });
}

/** 落雷の予告：1秒後にその場所へ雷が落ちる（ジャンプか移動でかわす） */
function addStrike(x: number, z: number) {
  projectiles.push({ x: clampField(x), z: clampField(z), vx: 0, vz: 0, life: 1.0, kind: 'strike' });
}

function addSliceBurst(inst: WorldInstance, toStyle: 'gstack' | 'stack') {
  sliceBursts.push({
    x: inst.x, z: inst.z,
    h: inst.asset.worldHeight * inst.scale,
    r: inst.asset.worldWidth * inst.scale * 0.5,
    life: 0.75, maxLife: 0.75,
    color: toStyle === 'gstack' ? '#c084fc' : '#5ce1ff',
    label: toStyle === 'gstack' ? '3DGS → G-STACK' : '3DGS → SPRITE',
  });
}

function populateSandbox(count = 24, all3dgs = true) {
  instances.length = 0;
  waves.length = 0;
  particles.length = 0;
  popups.length = 0;
  satellites.length = 0;
  projectiles.length = 0;
  hazards.length = 0;
  sliceBursts.length = 0;
  banner = null;

  spawnPlayer(0, 5.0);
  const kinds = ['house', 'tree', 'mushroom', 'chest', 'cactus', 'cube'];
  const m = all3dgs ? 0 : 1;
  for (let i = 0; i < count; i++) {
    const k = kinds[i % kinds.length];
    const r = 1.2 + Math.sqrt((i + 0.5) / Math.max(1, count)) * (ISLAND_RADIUS - 2.1);
    const a = i * 2.39996; // 黄金角でバランスよく配置
    let x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x - 0, z - 5.0) < 1.8) { x = -x; z = -z; }
    makeInstance(k, x, z, (i * 1.1) % (Math.PI * 2), m, 0.92 + (i % 3) * 0.08);
  }
}

function populateDefaultVillage(allReal3DGS = false) {
  instances.length = 0;
  waves.length = 0;
  particles.length = 0;
  popups.length = 0;
  satellites.length = 0;
  projectiles.length = 0;
  hazards.length = 0;
  sliceBursts.length = 0;
  banner = null;

  spawnPlayer(0, 5.0);
  if (game.player) game.player.ringColor = null;

  const m = allReal3DGS ? 0 : 1;
  makeInstance('house', -1.2, -0.8, 0.35, m, 1.05);
  makeInstance('tree', 1.6, -1.1, 0.9, m, 1.0);
  makeInstance('chest', 0.4, 0.9, -0.3, m, 1.0);
  makeInstance('mushroom', -2.2, 1.3, 0.2, m, 0.95);
  makeInstance('cactus', 2.2, 1.1, -0.5, m, 0.95);

  const ring: [string, number, number, number, number][] = [
    ['house', 5.8, -4.4, -0.7, 1.0],
    ['tree', -6.4, -3.5, 1.2, 1.1],
    ['tree', 6.8, 2.2, 2.1, 1.05],
    ['tree', -5.8, 4.5, 0.4, 1.0],
    ['mushroom', -2.8, -6.5, 0.8, 1.05],
    ['mushroom', 4.2, 6.1, -1.1, 0.95],
    ['chest', -6.9, 0.4, 1.4, 1.05],
    ['cactus', 1.8, -6.8, 0.3, 1.05],
    ['cactus', -1.8, 6.8, 2.0, 1.0],
    ['cube', 6.5, -1.0, 0.5, 0.95],
  ];
  for (const [kind, x, z, rot, sc] of ring) makeInstance(kind, x, z, rot, m, sc);
}

// ---------------- 敵モンスター＆巨大ボス生成・ダメージ・撃破 ----------------
function spawnEnemy(forceAngle?: number, asBoss = false) {
  const ang = forceAngle ?? Math.random() * Math.PI * 2;
  // スクロールステージ：画面のすぐ外側（自機中心）から湧く。ボスは少し内側に登場
  const spawnR = asBoss ? viewR * 0.72 : viewR + 1.2;
  const px = game.player?.x ?? 0, pz = game.player?.z ?? 0;
  const [x, z] = spawnPointAround(px, pz, spawnR, ang);

  if (asBoss) {
    const bossKinds = ['b_king', 'b_golem', 'b_eye', 'b_dragon', 'b_queen', 'b_mage'];
    const bi = (chapterOf(game.wave) - 1) * 2 + (roomOf(game.wave) === ROOMS ? 1 : 0);
    const kind = bossKinds[bi % bossKinds.length];
    const scale = kind === 'b_eye' ? 2.3 : kind === 'b_dragon' ? 2.1 : 2.0;
    const hp = Math.round((320 + game.wave * 90) * (roomOf(game.wave) === 5 ? 0.75 : 1.1));
    game.bossAlive = true;
    const b = makeInstance(kind, x, z, ang + Math.PI, 0, scale);
    b.isEnemy = true;
    b.isBoss = true;
    b.hp = hp;
    b.maxHp = hp;
    b.vx = 0; b.vz = 0;
    b.aiType = 'boss';
    b.aiTimer = 1.5;
    (b as any).spTimer = 3.0;
    b.squash = 0.5;
    b.velSquash = 8.0;
    b.ringColor = [1.0, 0.25, 0.38, 0.85];
    sfx('boss');
    game.shakeAmp = Math.max(game.shakeAmp, 0.32);
    spawnParticles(x, 0.6, z, 24, [1.0, 0.35, 0.45], 3.8);
    addPopup(x, 2.4, z, BOSS_NAMES[kind] ?? '⚠️ 巨大3DGSボス出現！', '#ff6b7a', 1.35);
    toast(`${BOSS_NAMES[kind] ?? '巨大3DGSボス'} が出現！体当たりと超スキャン波でスタック軽量化し切れ！`, false, 4800);
    return;
  }

  // WAVEが進むほど出現する敵の種類が増える（重み付き抽選）
  const w = game.wave;
  const table: [EnemyType, number][] = [['hopper', 26], ['chaser', 26], ['wisp', 10]];
  if (w >= 2) table.push(['charger', 12], ['shooter', 11], ['orbiter', 8]);
  if (w >= 3) table.push(['bomber', 9], ['leaper', 9]);
  if (w >= 4) table.push(['splitter', 9], ['healer', 5], ['tank', 6]);
  if (w >= 5) table.push(['blinker', 8], ['mineLayer', 7]);
  if (w >= 6) table.push(['sniper', 7], ['summoner', 5]);
  if (w >= 7) table.push(['spreader', 7]);
  table.push(['bee', 7]);
  if (w >= 2) table.push(['ninja', 9], ['roller', 8]);
  if (w >= 3) table.push(['puffer', 8], ['knight', 7]);
  if (w >= 4) table.push(['turtle', 7], ['cloud', 6]);
  if (w >= 5) table.push(['voidOrb', 5]);
  table.push(['penguin', 7], ['mimic', 4]);
  if (w >= 2) table.push(['magman', 7], ['windup', 7], ['cactus', 7]);
  if (w >= 3) table.push(['octopus', 7], ['pumpkin', 6]);
  if (w >= 4) table.push(['mole', 6], ['stump', 5]);
  if (w >= 5) table.push(['daruma', 4]);
  const fav = BIOME_FAV[game.biome % BIOME_FAV.length];
  for (const t of table) if (fav.includes(t[0])) t[1] *= 1.8;
  let total = 0;
  for (const [, wt] of table) total += wt;
  let r = Math.random() * total;
  let type: EnemyType = 'hopper';
  for (const [t, wt] of table) { r -= wt; if (r <= 0) { type = t; break; } }

  // 1WAVEに1体、途中で宝箱を落とすエリートが出る（WAVE2以降）
  if (w >= 2 && !game.eliteSpawned && game.waveKills >= game.waveQuota * 0.45) {
    game.eliteSpawned = true;
    type = 'elite';
  }
  if (type === 'bee') {
    // ハチは3匹の群れで来る
    for (let k = 0; k < 3; k++) makeEnemy('bee', clampField(x + (Math.random() - 0.5) * 1.6), clampField(z + (Math.random() - 0.5) * 1.6), ang + Math.PI);
    return;
  }
  makeEnemy(type, x, z, ang + Math.PI);
}

type EnemyType = 'hopper' | 'chaser' | 'charger' | 'shooter' | 'splitter'
  | 'swarm' | 'bomber' | 'healer' | 'blinker' | 'spreader' | 'elite'
  | 'tank' | 'summoner' | 'sniper' | 'orbiter' | 'mineLayer' | 'leaper' | 'wisp'
  | 'ninja' | 'turtle' | 'bee' | 'knight' | 'puffer' | 'voidOrb' | 'cloud' | 'roller'
  | 'magman' | 'penguin' | 'windup' | 'mimic' | 'cactus' | 'octopus' | 'stump' | 'mole' | 'pumpkin' | 'daruma';

/**
 * 敵の種類ごとの見た目・HP・足元リング色・名前。
 * 見た目はすべて敵専用モデル（m_ / b_）で、地上オブジェクトや自機（車）とは被らない
 */
const ENEMY_CONFIG: Record<EnemyType, { kind: string; hp: number; scale: number; ring: [number, number, number, number]; name: string }> = {
  hopper: { kind: 'm_slime', hp: 38, scale: 1.0, ring: [1.0, 0.48, 0.32, 0.55], name: 'スライム' },
  chaser: { kind: 'm_imp', hp: 52, scale: 1.0, ring: [0.95, 0.32, 0.52, 0.58], name: 'インプ' },
  wisp: { kind: 'm_wisp', hp: 20, scale: 0.9, ring: [0.4, 0.75, 1.0, 0.5], name: 'ウィスプ' },
  charger: { kind: 'm_urchin', hp: 58, scale: 1.0, ring: [1.0, 0.76, 0.22, 0.68], name: 'トゲボール' },
  shooter: { kind: 'm_eye', hp: 40, scale: 1.0, ring: [0.75, 0.35, 1.0, 0.7], name: '目玉' },
  orbiter: { kind: 'm_crab', hp: 46, scale: 0.9, ring: [1.0, 0.55, 0.2, 0.65], name: 'カニ' },
  splitter: { kind: 'm_jelly', hp: 70, scale: 1.15, ring: [0.3, 1.0, 0.55, 0.7], name: 'ゼリー' },
  swarm: { kind: 'm_bat', hp: 14, scale: 0.62, ring: [1.0, 0.6, 0.8, 0.45], name: 'コウモリ' },
  bomber: { kind: 'm_bomb', hp: 34, scale: 0.95, ring: [1.0, 0.2, 0.1, 0.8], name: 'ボム' },
  leaper: { kind: 'm_frog', hp: 50, scale: 1.0, ring: [0.5, 0.9, 0.3, 0.65], name: 'カエル' },
  healer: { kind: 'm_sprout', hp: 60, scale: 1.0, ring: [0.35, 1.0, 0.45, 0.85], name: 'スプラウト' },
  tank: { kind: 'm_golem', hp: 240, scale: 1.25, ring: [0.6, 0.7, 0.8, 0.75], name: 'ゴーレム' },
  blinker: { kind: 'm_ghost', hp: 48, scale: 1.0, ring: [0.65, 0.3, 1.0, 0.8], name: 'ゴースト' },
  mineLayer: { kind: 'm_snail', hp: 70, scale: 1.0, ring: [0.95, 0.65, 0.3, 0.7], name: 'カタツムリ' },
  sniper: { kind: 'm_eye_red', hp: 44, scale: 1.0, ring: [1.0, 0.15, 0.15, 0.8], name: '狙撃目玉' },
  summoner: { kind: 'm_mage', hp: 80, scale: 1.0, ring: [0.6, 0.35, 1.0, 0.8], name: 'メイジ' },
  spreader: { kind: 'm_crystal', hp: 90, scale: 1.0, ring: [1.0, 0.45, 0.85, 0.75], name: 'クリスタル' },
  ninja: { kind: 'm_ninja', hp: 44, scale: 0.95, ring: [0.3, 0.35, 0.8, 0.7], name: 'ニンジャ' },
  turtle: { kind: 'm_turtle', hp: 110, scale: 1.05, ring: [0.35, 0.8, 0.35, 0.7], name: 'カメ砲台' },
  bee: { kind: 'm_bee', hp: 22, scale: 0.8, ring: [1.0, 0.85, 0.1, 0.55], name: 'ハチ' },
  knight: { kind: 'm_knight', hp: 120, scale: 1.05, ring: [0.3, 0.5, 1.0, 0.8], name: '盾ナイト' },
  puffer: { kind: 'm_puffer', hp: 50, scale: 1.0, ring: [1.0, 0.8, 0.3, 0.7], name: 'フグ' },
  voidOrb: { kind: 'm_void', hp: 90, scale: 1.0, ring: [0.6, 0.2, 1.0, 0.85], name: 'ボイド' },
  cloud: { kind: 'm_cloud', hp: 60, scale: 1.0, ring: [1.0, 0.95, 0.3, 0.7], name: '雷雲' },
  roller: { kind: 'm_roller', hp: 75, scale: 1.0, ring: [0.85, 0.6, 0.4, 0.7], name: 'アルマジロ' },
  magman: { kind: 'm_magman', hp: 70, scale: 1.0, ring: [1.0, 0.45, 0.1, 0.8], name: 'マグマン' },
  penguin: { kind: 'm_penguin', hp: 55, scale: 0.95, ring: [0.4, 0.6, 0.95, 0.7], name: 'ペンギン兵' },
  windup: { kind: 'm_windup', hp: 90, scale: 1.0, ring: [0.9, 0.3, 0.25, 0.75], name: 'ゼンマイ兵' },
  mimic: { kind: 'm_mimic', hp: 100, scale: 1.0, ring: [0.95, 0.75, 0.25, 0.3], name: 'ミミック' },
  cactus: { kind: 'm_cactus', hp: 85, scale: 1.0, ring: [0.4, 0.8, 0.3, 0.75], name: 'サボテンボクサー' },
  octopus: { kind: 'm_octo', hp: 60, scale: 1.0, ring: [0.75, 0.3, 0.45, 0.75], name: 'タコ砲兵' },
  stump: { kind: 'm_stump', hp: 140, scale: 1.05, ring: [0.55, 0.4, 0.2, 0.8], name: 'キリカブじいさん' },
  mole: { kind: 'm_mole', hp: 70, scale: 1.0, ring: [1.0, 0.6, 0.15, 0.75], name: 'ドリルモグラ' },
  pumpkin: { kind: 'm_pumpkin', hp: 65, scale: 1.0, ring: [1.0, 0.55, 0.1, 0.75], name: 'カボチャ爆弾魔' },
  daruma: { kind: 'm_daruma', hp: 220, scale: 1.1, ring: [0.9, 0.2, 0.15, 0.9], name: 'ダルマ武者' },
  elite: { kind: 'm_king', hp: 300, scale: 1.4, ring: [1.0, 0.85, 0.2, 0.95], name: 'キングスライム' },
};

/** ボスごとの必殺技（着地プレスとは別に、一定間隔で使う） */
function bossSpecial(e: WorldInstance, p: WorldInstance, ux: number, uz: number, dist: number, enraged: boolean, dt: number) {
  const st = ((e as any).spTimer ?? 3) - dt;
  (e as any).spTimer = st;
  if (st > 0) return;
  const alive = () => instances.includes(e) && !game.battleOver;
  switch (e.kind) {
    case 'b_king': { // 子分のスライムを呼ぶ
      (e as any).spTimer = enraged ? 5 : 7;
      for (let k = 0; k < 3; k++) {
        const a = Math.random() * Math.PI * 2;
        const m = makeEnemy('hopper', clampField(e.x + Math.cos(a) * 2), clampField(e.z + Math.sin(a) * 2), a);
        m.scale *= 0.8;
      }
      addPopup(e.x, 3, e.z, '👑 子分よ来い！', '#c084fc', 1.0);
      break;
    }
    case 'b_golem': { // 溶岩の噴き出し：自機のまわりに落雷のような溶岩柱
      (e as any).spTimer = enraged ? 4 : 5.5;
      for (let k = 0; k < (enraged ? 5 : 3); k++) addStrike(p.x + (Math.random() - 0.5) * 4, p.z + (Math.random() - 0.5) * 4);
      break;
    }
    case 'b_eye': { // うずまき弾幕
      (e as any).spTimer = enraged ? 3 : 4;
      const n = enraged ? 16 : 12, off = Math.random() * Math.PI;
      for (let w = 0; w < 3; w++) delayed.push({ t: w * 0.22, fn: () => {
        if (!alive()) return;
        for (let k = 0; k < n; k++) {
          const a = off + w * 0.18 + (k / n) * Math.PI * 2;
          fireProjectile(e.x, e.z, Math.cos(a), Math.sin(a), 3.8);
        }
      } });
      break;
    }
    case 'b_dragon': { // 火炎ブレス：扇状に火の玉を連射
      (e as any).spTimer = enraged ? 3.4 : 4.6;
      e.wobbleAmp = Math.max(e.wobbleAmp, 0.3);
      addPopup(e.x, 3, e.z, '🔥 ブレス！', '#ff9a3c', 1.0);
      const base = Math.atan2(uz, ux);
      for (let w = 0; w < (enraged ? 5 : 3); w++) delayed.push({ t: 0.6 + w * 0.16, fn: () => {
        if (!alive()) return;
        for (let k = -3; k <= 3; k++) {
          const a = base + k * 0.16 + (Math.random() - 0.5) * 0.06;
          fireProjectile(e.x + Math.cos(base) * 1.2, e.z + Math.sin(base) * 1.2, Math.cos(a), Math.sin(a), 7.5, 'fire');
        }
        sfx('boom');
      } });
      break;
    }
    case 'b_queen': { // ハチの群れを呼び、怒ると突進
      (e as any).spTimer = enraged ? 4 : 6;
      for (let k = 0; k < (enraged ? 5 : 4); k++) {
        const a = (k / 4) * Math.PI * 2;
        makeEnemy('bee', clampField(e.x + Math.cos(a) * 1.8), clampField(e.z + Math.sin(a) * 1.8), a);
      }
      addPopup(e.x, 3, e.z, '🐝 親衛隊！', '#facc15', 1.0);
      if (enraged || dist > 6) delayed.push({ t: 0.7, fn: () => { if (alive()) { e.vx = (e.vx ?? 0) + ux * 13; e.vz = (e.vz ?? 0) + uz * 13; e.squash = 1.4; } } });
      break;
    }
    case 'b_mage': { // ワープして、自機のまわりに雷を落とす
      (e as any).spTimer = enraged ? 3.8 : 5;
      spawnParticles(e.x, 0.8, e.z, 18, [0.6, 0.35, 1.0], 3);
      const a = Math.random() * Math.PI * 2;
      e.x = clampField(p.x + Math.cos(a) * 6.5);
      e.z = clampField(p.z + Math.sin(a) * 6.5);
      e.vx = 0; e.vz = 0;
      spawnParticles(e.x, 0.8, e.z, 18, [0.6, 0.35, 1.0], 3);
      addStrike(p.x + game.vx * 0.3, p.z + game.vz * 0.3);
      for (let k = 0; k < (enraged ? 5 : 3); k++) {
        const b = (k / (enraged ? 5 : 3)) * Math.PI * 2;
        addStrike(p.x + Math.cos(b) * 2.2, p.z + Math.sin(b) * 2.2);
      }
      break;
    }
    default:
      (e as any).spTimer = 99;
  }
}

function enemyConfig(type: EnemyType) {
  const c = ENEMY_CONFIG[type];
  return { ...c, scale: c.scale * (0.95 + Math.random() * 0.1) };
}

function makeEnemy(type: EnemyType, x: number, z: number, heading: number): WorldInstance {
  const cfg = enemyConfig(type);
  const hp = Math.round(cfg.hp * (1 + (game.wave - 1) * 0.16));
  const e = makeInstance(cfg.kind, x, z, heading, 0, cfg.scale);
  e.isEnemy = true;
  e.hp = hp;
  e.maxHp = hp;
  e.vx = 0; e.vz = 0;
  e.aiType = type;
  e.aiTimer = 0.6 + Math.random() * 1.4;
  e.squash = 0.6;
  e.velSquash = 6.5;
  e.ringColor = cfg.ring;
  if (type === 'elite') {
    addPopup(x, 2.2, z, '👑 エリート出現！倒すと宝箱', '#ffd166', 1.15);
  }
  spawnParticles(x, 0.25, z, 6, [1.0, 0.45, 0.55], 1.8);
  return e;
}

/** 群れ：画面外から一直線に横切る小型3DGSの編隊 */
function spawnSwarm() {
  const p = game.player;
  if (!p) return;
  const ang = Math.random() * Math.PI * 2;
  const [sx, sz] = spawnPointAround(p.x, p.z, viewR + 1.5, ang);
  const dx = p.x - sx, dz = p.z - sz;
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  const n = 6 + Math.min(6, Math.floor(game.wave / 2));
  for (let k = 0; k < n; k++) {
    const side = (k - (n - 1) / 2) * 0.75;
    const back = (k % 2) * 0.9;
    const e = makeEnemy('swarm', sx - uz * side - ux * back, sz + ux * side - uz * back, Math.atan2(-ux, uz));
    e.vx = ux * 6.2; e.vz = uz * 6.2;
    (e as any).swarmDir = [ux, uz];
    (e as any).swarmLife = 9;
  }
  addPopup(p.x, 1.8, p.z, '⚠️ 3DGSの群れが接近！', '#ff8fb1', 1.05);
}

/** 爆弾魔の自爆（プレイヤーにも周囲の敵にもダメージ） */
function explodeBomber(e: WorldInstance, hurtsPlayer: boolean) {
  if ((e as any).exploded) return;
  (e as any).exploded = true;
  const R = 2.5;
  sfx('boom');
  game.shakeAmp = Math.max(game.shakeAmp, 0.22);
  spawnParticles(e.x, 0.4, e.z, 26, [1.0, 0.45, 0.15], 4.2);
  beams.push({ x0: e.x, z0: e.z, x1: e.x, z1: e.z, life: 0.35, maxLife: 0.35, color: '#ff7b2e', width: R });
  const p = game.player;
  if (hurtsPlayer && p && Math.hypot(p.x - e.x, p.z - e.z) < R && p.y < 0.6) hurtPlayer();
  for (const o of instances.slice()) {
    if (!o.isEnemy || o === e) continue;
    const d = Math.hypot(o.x - e.x, o.z - e.z);
    if (d < R) damageEnemy(o, 45, (o.x - e.x) / (d || 1) * 6, (o.z - e.z) / (d || 1) * 6, '💥', true);
  }
}

function damageEnemy(
  e: WorldInstance, dmg: number, kx: number, kz: number, label?: string, isHeavy = false,
) {
  // ゲームオーバー後に残ったスキャン波で撃破数・スコアが増え続けないように
  if (!e.isEnemy || e.hp === undefined || e.maxHp === undefined || e.hp <= 0 || (game.mode === 'battle' && game.battleOver)) return;
  if (game.mode === 'battle') dmg *= game.dmgMul;
  // 盾ナイト：正面からの攻撃は盾で軽減（プレスなどの重い一撃と、背後からは通る）
  if (e.aiType === 'knight' && !isHeavy && Math.hypot(kx, kz) > 1e-3) {
    const fx = -Math.sin(e.heading), fz = Math.cos(e.heading), kl = Math.hypot(kx, kz);
    if (-(fx * kx + fz * kz) / kl > 0.3) {
      dmg *= 0.25;
      if (Math.random() < 0.3) addPopup(e.x, 1.6, e.z, '🛡️ GUARD', '#93c5fd', 0.85);
    }
  }
  // ゼンマイ切れのゼンマイ兵は2倍、ダルマ武者は重い一撃以外を軽減
  if (e.aiType === 'windup' && ((e as any).rest ?? 0) > 0) dmg *= 2;
  if (e.aiType === 'daruma' && !isHeavy) dmg *= 0.6;
  // サボテンボクサー：叩かれるとトゲを全方向に飛ばして反撃（少し間をあける）
  if (e.aiType === 'cactus' && game.mode === 'battle') {
    const nowMs = performance.now();
    if (nowMs - ((e as any).spikeAt ?? 0) > 1800) {
      (e as any).spikeAt = nowMs;
      const off = Math.random() * Math.PI;
      for (let k = 0; k < 8; k++) fireProjectile(e.x, e.z, Math.cos(off + k * Math.PI / 4), Math.sin(off + k * Math.PI / 4), 4.2);
    }
  }
  e.hp = Math.max(0, e.hp - dmg);
  // ダメージ数（大きい一撃はオレンジで大きく）
  if (game.mode === 'battle' && dmg >= 1 && popups.length < 90) {
    const big = isHeavy || dmg >= 60;
    addPopup(e.x + (Math.random() - 0.5) * 0.6, e.asset.worldHeight * e.scale + 0.3, e.z, String(Math.round(dmg)), big ? '#ffb547' : '#ffffff', big ? 1.15 : 0.88, 1.7);
  }
  e.hitFlash = 1.0;
  e.wobbleAmp = Math.max(e.wobbleAmp, isHeavy ? 0.42 : 0.24);
  e.squash = isHeavy ? 0.72 : 0.84;

  const kbScale = e.isBoss ? 0.32 : e.aiType === 'tank' ? 0.3 : 1.0;
  e.vx = (e.vx ?? 0) + kx * kbScale;
  e.vz = (e.vz ?? 0) + kz * kbScale;
  e.velLeanX += kx * 0.12 * kbScale;
  e.velLeanZ += kz * 0.12 * kbScale;

  // HPが減るほど下からドット絵スライスに変わっていく！（Splat Stackならではの視覚ダメージ表現）
  const ratio = 1 - e.hp / e.maxHp;
  e.morph = Math.max(0, Math.min(0.96, ratio));
  e.morphTarget = e.morph;

  if (isHeavy) {
    game.hitstop = Math.max(game.hitstop, 0.028);
    game.shakeAmp = Math.max(game.shakeAmp, 0.14);
  }

  if (e.hp <= 0) {
    killEnemy(e);
  } else if (label) {
    addPopup(e.x, e.asset.worldHeight * e.scale + 0.2, e.z, label, '#ffd166', isHeavy ? 1.1 : 0.92);
  }
}

/** 撃破演出の種類（ガウシアン・スタックの層を1枚ずつ動かす） */
const DEATH_MODES = 6;
/** 倒した敵の「抜け殻」を残し、層ごとに崩れる演出を再生する（当たり判定なし） */
function spawnDeathFx(e: WorldInstance) {
  const mode = e.isBoss ? 0 : Math.floor(Math.random() * DEATH_MODES);
  const c = makeInstance(e.kind, e.x, e.z, e.heading, 1, e.scale);
  c.asset = e.asset;
  c.y = e.y;
  c.morph = c.morphTarget = e.morph;
  c.targetStyle = 'gstack';
  c.leanX = e.leanX; c.leanZ = e.leanZ;
  c.hitFlash = 0.6;
  c.death = { mode, t: 0, seed: Math.random() * 100 };
  (c as any).deathDur = e.isBoss ? 1.8 : 0.75 + Math.random() * 0.25;
}

function killEnemy(e: WorldInstance) {
  const idx = instances.indexOf(e);
  if (idx >= 0) instances.splice(idx, 1);
  if (idx >= 0 && game.mode === 'battle') spawnDeathFx(e);

  const style = e.targetStyle ?? game.targetStyle;
  const densityMul = e.isBoss ? 2.5 : 1.0;
  const afterBytes = style === 'gstack' ? e.asset.gstackGpuBytes * (e.isBoss ? 1.8 : 1.0) : e.asset.pixelGpuBytes;
  const savedBytes = Math.max(0, e.asset.splatGpuBytes * densityMul - afterBytes);
  game.totalSavedBytes += savedBytes;
  if (game.mode === 'battle') {
    game.rep.raw += e.asset.splatGpuBytes * densityMul;
    game.rep.gs += e.asset.gstackGpuBytes * (e.isBoss ? 1.8 : 1.0);
    game.rep.px += e.asset.pixelGpuBytes;
    game.rep.gauss += Math.round(e.asset.splatCount * densityMul);
    game.rep.quads += e.asset.finished.slices.length;
  }
  if (e.isBoss && game.mode === 'battle') {
    // スローモーション＋層がバラッと分かれる演出で「中身は輪切り画像の束」を見せる
    const nowMs = performance.now();
    game.slowUntil = nowMs + 1300;
    game.burstAt = nowMs;
    game.caption = {
      text: '🔍 中身は輪切り画像の束！',
      sub: `ガウシアン ${Math.round(e.asset.splatCount * densityMul).toLocaleString()} 個 → 板 ${e.asset.finished.slices.length} 枚（描く数 1/${Math.round((e.asset.splatCount * densityMul) / Math.max(1, e.asset.finished.slices.length))}）。並べ替えも要らない`,
      until: nowMs + 4200,
    };
  }
  addSliceBurst(e, style);

  game.kills++;
  if (game.intermission <= 0) game.waveKills++;
  if (game.mode === 'battle') {
    // 金貨だけを落とす（1枚ごとに EXP 1、ゴールドは金貨の額）
    const n = e.isBoss ? 8 : e.aiType === 'elite' ? 4 : e.aiType === 'swarm' ? (Math.random() < 0.5 ? 1 : 0) : 1;
    const g = Math.max(n, e.isBoss ? (roomOf(game.wave) === ROOMS ? 50 : 25) : e.aiType === 'elite' ? 10 : 1);
    for (let k = 0; k < n; k++) {
      const v = Math.floor(g / n) + (k < g % n ? 1 : 0);
      const a = (k / Math.max(1, n)) * Math.PI * 2 + Math.random() * 0.6 + 1.3;
      const r = n > 1 ? 0.8 + Math.random() * 0.7 : 0.45;
      dropCoin(e.x + Math.cos(a) * r, e.z + Math.sin(a) * r, v);
    }
  }
  if (e.isBoss) {
    game.bossAlive = instances.some((x) => x.isBoss);
    hazards.length = 0;
  }
  // スプリッターは小さな2体に分裂
  if (e.aiType === 'splitter' && e.scale > 0.9) {
    for (let k = 0; k < 2; k++) {
      const a = Math.random() * Math.PI * 2;
      const m = makeInstance('m_jelly', e.x + Math.cos(a) * 0.6, e.z + Math.sin(a) * 0.6, a, 0, 0.6);
      m.isEnemy = true;
      m.hp = m.maxHp = 22 + game.wave * 3;
      m.vx = Math.cos(a) * 5; m.vz = Math.sin(a) * 5;
      m.aiType = 'hopper';
      m.aiTimer = 0.5;
      m.ringColor = [0.3, 1.0, 0.55, 0.55];
      m.squash = 1.4;
    }
  }
  game.combo++;
  game.comboTimer = 3.6;
  const mult = 1 + Math.min(4, Math.floor(game.combo / 4) * 0.5);
  const pts = Math.round((e.isBoss ? 1500 : 120) * mult);
  game.score += pts;
  game.nova = Math.min(100, game.nova + (e.isBoss ? 25 : 1.8) * game.novaChargeMul);

  sfx(e.isBoss ? 'win' : 'convert');
  if (e.isBoss) {
    game.hitstop = 0.055;
    game.shakeAmp = 0.36;
  }

  // ドット絵のカラフル粒子を弾けさせる
  spawnParticles(e.x, e.asset.worldHeight * e.scale * 0.5, e.z, e.isBoss ? 38 : 15, [0.36, 0.95, 1.0], e.isBoss ? 4.4 : 2.9);
  spawnParticles(e.x, e.asset.worldHeight * e.scale * 0.5, e.z, e.isBoss ? 22 : 8, [1.0, 0.84, 0.25], 3.1);

  if (e.isBoss) addPopup(e.x, e.asset.worldHeight * e.scale * 0.85, e.z, 'BOSS撃破!', '#ffdf5d', 1.4, 1.6);
  if (game.combo >= 3 && game.combo % 2 === 1) {
    addPopup(e.x, e.asset.worldHeight * e.scale + 0.55, e.z, `${game.combo} COMBO!`, '#ffb547', 1.15);
  }

  // たまに回復・全回収・無敵スターを落とす（ボスは全回収とスターを確定ドロップ）
  if (e.isBoss) { dropItem('magnet', e.x - 1.2, e.z); dropItem('star', e.x + 1.2, e.z); }
  else rollItemDrop(e.x, e.z, 1);

  // エリートは宝箱を落とす（拾うとスキルを無料で1つ獲得）
  if (e.aiType === 'elite' || (!e.isBoss && Math.random() < 0.004 * lv('luck'))) {
    const tc = makeInstance('chest', e.x, e.z, Math.random() * 6.28, 1, 0.9);
    (tc as any).isTreasure = true;
    tc.ringColor = [1.0, 0.85, 0.2, 0.9];
    tc.squash = 1.5;
    addPopup(e.x, 1.6, e.z, '🎁 宝箱ドロップ！', '#ffd166', 1.15);
  }
  // 爆弾魔は倒されても爆発（周りの敵を巻き込む）
  if (e.aiType === 'bomber') explodeBomber(e, false);
  // 連鎖スタック：倒した敵からミニスキャン波
  const chainLv = lv('chain');
  if (chainLv > 0 && !e.isBoss) {
    triggerScanWave(e.x, e.z, true, 1.5 + chainLv * 0.4, 10 + chainLv * 7, 4.5, 12);
  }

  // ボス撃破ボーナスでシールド+1回復
  if (e.isBoss && game.hp < game.maxHp) {
    game.hp++;
    if (game.player) addPopup(game.player.x, 1.5, game.player.z, '+1 ❤️ シールド回復!', '#ff758f', 1.2);
  }
}

function hurtPlayer() {
  if (game.starTimer > 0 || game.invulnTimer > 0 || game.battleOver || !game.player) return;
  game.hp = Math.max(0, game.hp - 1);
  game.hitsTaken++;
  game.invulnTimer = 1.25;
  game.combo = 0;
  game.hitstop = 0.045;
  game.shakeAmp = 0.34;
  game.player.hitFlash = 1.0;
  game.player.squash = 0.62;
  sfx('hurt');
  addPopup(game.player.x, 1.4, game.player.z, '💥 被弾 -1 ❤️', '#ff5c6c', 1.22);

  // 周囲の敵を弾き飛ばしてハメ死を防ぐ衝撃波（進化「要塞装甲」なら大反撃）
  if (lv('fortress') > 0) {
    game.invulnTimer = 2.3;
    triggerScanWave(game.player.x, game.player.z, true, 4.8, 120, 12, 16);
    addPopup(game.player.x, 1.9, game.player.z, '🏰 FORTRESS COUNTER!', '#ffd166', 1.2);
  } else {
    triggerScanWave(game.player.x, game.player.z, true, 3.6, 18, 8.5, 14);
  }

  if (game.hp <= 0) {
    if (game.revives > 0) {
      // タレント「天使の加護」：1度だけ全回復して復活、周りの敵を吹き飛ばす
      game.revives--;
      game.hp = game.maxHp;
      game.invulnTimer = 3.0;
      triggerScanWave(game.player.x, game.player.z, true, viewR * 1.3, 200, 14, 18);
      showBanner('😇 天使の加護で復活！', 'シールド全回復＆周りの敵を吹き飛ばした', '#ffd166', 2.6);
      sfx('win');
    } else {
      endBattle('💥 シールド破損！ GAME OVER');
    }
  }
}

function endBattle(title: string) {
  if (game.battleOver) return;
  game.battleOver = true;
  sfx('gameover');
  $('res-title').textContent = title;
  meta.gold += game.gold;
  const newBest = game.wave > meta.best;
  if (newBest) meta.best = game.wave;
  saveMeta();
  $('res-detail').textContent =
    `到達ステージ：${stageLabel(game.wave)}（Lv.${game.level}）${newBest ? '　🏅 自己ベスト更新！' : ''}\n` +
    `獲得ゴールド：🪙 ${game.gold}（所持 🪙 ${meta.gold.toLocaleString()}）→ タレント強化に使えます\n` +
    `スタック軽量化した3DGS数：${game.kills} 体\n` +
    `累計GPUメモリ削減量：-${(game.totalSavedBytes / 1048576).toFixed(1)} MB\n` +
    `最終スコア：${game.score.toLocaleString()} pt`;

  // ローカル・ハイスコアランキング（このブラウザに保存）
  let ranking: { score: number; wave: number; kills: number; date: string }[] = [];
  try { ranking = JSON.parse(localStorage.getItem(RANK_KEY) || '[]'); } catch { ranking = []; }
  const entry = { score: game.score, wave: game.wave, kills: game.kills, date: new Date().toLocaleDateString('ja-JP') };
  ranking.push(entry);
  ranking.sort((a, b) => b.score - a.score);
  ranking = ranking.slice(0, 5);
  try { localStorage.setItem(RANK_KEY, JSON.stringify(ranking)); } catch { /* 保存不可環境は無視 */ }
  renderSavingsReport();
  const rankBox = $('res-rank');
  rankBox.innerHTML = '';
  const isNew = ranking[0] === entry;
  const head = document.createElement('div');
  head.className = 'rank-head';
  head.textContent = isNew ? '🏆 NEW RECORD!' : '🏆 ハイスコア TOP5';
  rankBox.appendChild(head);
  ranking.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'rank-row' + (r === entry ? ' me' : '');
    row.textContent = `${i + 1}. ${r.score.toLocaleString()} pt　ステージ ${stageLabel(r.wave)}　${r.kills}体　${r.date}`;
    rankBox.appendChild(row);
  });
  $('battle-result').hidden = false;
}

/** 結果画面の「VRAM節約レポート」：倒した敵を3DGSのまま置いていたら…を3方式の棒グラフで */
function renderSavingsReport() {
  const box = $('res-report');
  const r = game.rep;
  if (r.raw <= 0) { box.innerHTML = ''; return; }
  const mb = (b: number) => b / 1048576;
  const rows: [string, number, string][] = [
    ['🌫️ ① 元の3DGSのまま', r.raw, '#ffb547'],
    ['🌀 ② ガウシアン・スタック', r.gs, '#c084fc'],
    ['🧱 ③ スプライトスタック', r.px, '#5ce1ff'],
  ];
  const ratio = r.px > 0 ? r.raw / r.px : 0;
  box.innerHTML = '<div class="rp-head">📉 VRAM節約レポート（倒した ' + game.kills + ' 体を残しておいた場合）</div>'
    + rows.map(([name, v, col]) => `<div class="rp-row"><span>${name}</span><div class="rp-track"><div class="rp-fill" style="width:${Math.max(1.5, (v / r.raw) * 100).toFixed(1)}%;background:${col}"></div></div><span class="rp-val">${mb(v).toFixed(1)} MB</span></div>`).join('')
    + `<div class="rp-note">描くものは <b>ガウシアン ${r.gauss.toLocaleString()} 個</b> → <b>板 ${r.quads.toLocaleString()} 枚</b>（<b>1/${Math.max(1, Math.round(r.gauss / Math.max(1, r.quads)))}</b>）、毎フレームの並べ替えも不要に。`
    + (ratio >= 1.2 ? `メモリは <b>1/${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}</b>。` : `小さな敵は輪切り画像のほうが大きくなるのでメモリ差は小さめ（大きな建物ほど効く → 性能比較タブで確認）。`)
    + '</div>';
}

// ---------------- ローグライト・スキルツリー ----------------
// 3つの枝（ドライブ／スキャン／サポート）＋ 条件を満たすと現れる「進化」スキル
const BRANCH_INFO: Record<Branch, { label: string; color: string }> = {
  drive: { label: '🚗 ドライブ', color: '#ffb547' },
  scan: { label: '📡 スキャン', color: '#5ce1ff' },
  support: { label: '🛡️ サポート', color: '#4ade80' },
  evo: { label: '🌟 進化', color: '#f472b6' },
};

const SKILLS: SkillDef[] = [
  // ---- 🚗 ドライブ（体当たり・機動） ----
  {
    id: 'ram', branch: 'drive', icon: '🔥', title: 'ドリフト粉砕バンパー', max: 5,
    desc: () => '体当たり・ドリフト威力 +45% ＆ 最高速度 +6%',
    apply: () => { game.ramMul += 0.45; game.speedMul += 0.06; },
  },
  {
    id: 'slam', branch: 'drive', icon: '🔨', title: 'メテオ・プレス強化', max: 5,
    desc: () => 'ジャンプ＆空中プレス（E）の着地衝撃波ダメージ +55%',
    apply: () => { game.slamMul += 0.55; },
  },
  {
    id: 'spikes', branch: 'drive', icon: '🦔', title: 'スパイク装甲', max: 4, req: [['ram', 2]],
    desc: (l) => `自機に触れている敵へ 0.5秒ごとに ${10 * l} ダメージのトゲ反撃`,
  },
  {
    id: 'trail', branch: 'drive', icon: '🌈', title: 'ネオン轍', max: 4, req: [['ram', 1]],
    desc: (l) => `速く走った跡にダメージ床を残す（威力 ${8 + 5 * l}・持続 ${(1.2 + 0.3 * l).toFixed(1)}秒）`,
  },
  {
    id: 'quake', branch: 'drive', icon: '🌋', title: '余震プレス', max: 3, req: [['slam', 2]],
    desc: (l) => `プレス着地のあと、広がる余震が ${l} 回追加で発生`,
  },
  // ---- 📡 スキャン（自動攻撃） ----
  {
    id: 'autopulse', branch: 'scan', icon: '📡', title: '高周波オートスキャン', max: 5,
    desc: () => '自動で出るミニスキャン波の間隔 -20%',
    apply: () => { game.autoPulseInterval = Math.max(0.6, game.autoPulseInterval * 0.8); },
  },
  {
    id: 'nova', branch: 'scan', icon: '⚡', title: '超スキャン増幅コア', max: 5,
    desc: () => 'スキャン波の範囲 +18% ＆ 必殺ゲージ蓄積速度 +30%',
    apply: () => { game.waveRadiusMul += 0.18; game.novaChargeMul += 0.3; game.nova = Math.min(100, game.nova + 15); },
  },
  {
    id: 'beam', branch: 'scan', icon: '🔦', title: '輪切りレーザー', max: 5,
    desc: (l) => `近くの敵へ貫通レーザーを自動照射（${l >= 5 ? 3 : l >= 3 ? 2 : 1}本・威力 ${26 + 9 * l}）`,
  },
  {
    id: 'chain', branch: 'scan', icon: '💠', title: '連鎖スタック', max: 4, req: [['autopulse', 2]],
    desc: (l) => `敵を倒すとその場でミニスキャン波が誘爆（威力 ${10 + 7 * l}）`,
  },
  {
    id: 'slicer', branch: 'scan', icon: '🪃', title: 'ホーミング・スライス', max: 5, req: [['beam', 2]],
    desc: (l) => `敵を追いかける輪切り弾を ${l} 発ずつ発射（貫通 ${1 + Math.floor(l / 2)}）`,
  },
  // ---- 🛡️ サポート ----
  {
    id: 'sat', branch: 'support', icon: '🛸', title: '自動スキャン衛星', max: 4,
    desc: () => '自機の周囲を回転して敵を削り、敵弾を消す衛星 +1',
    apply: () => { game.satelliteCount++; syncSatellites(); },
  },
  {
    id: 'magnet', branch: 'support', icon: '🧲', title: '超電磁マグネット', max: 5,
    desc: () => 'コイン吸引範囲 +50%',
    apply: () => { game.magnetMul += 0.5; },
  },
  {
    id: 'armor', branch: 'support', icon: '❤️', title: 'シールド増設', max: 3,
    desc: () => 'シールド最大値 +1 ＆ ❤️+2 回復',
    apply: () => { game.maxHp = Math.min(9, game.maxHp + 1); game.hp = Math.min(game.maxHp, game.hp + 2); },
  },
  {
    id: 'regen', branch: 'support', icon: '🩹', title: '自己修復ナノマシン', max: 3, req: [['armor', 1]],
    desc: (l) => `${30 - 6 * l} 秒ごとにシールド ❤️+1 自動回復`,
  },
  {
    id: 'luck', branch: 'support', icon: '🍀', title: '幸運のスキャナ', max: 4, req: [['magnet', 1]],
    desc: () => '獲得EXP +20% ＆ 宝箱ドロップ率アップ',
    apply: () => { game.expMul += 0.2; },
  },
  {
    id: 'satshot', branch: 'support', icon: '🛰️', title: '衛星砲', max: 3, req: [['sat', 2]],
    desc: (l) => `衛星がホーミング・スライス弾を撃つ（間隔 ${(2.0 - 0.35 * l).toFixed(2)}秒）`,
    apply: () => { if (lv('satshot') === 1) syncSatellites(); }, // 衛星を砲台つきの見た目に
  },
  // ---- 🌟 進化（2つのスキルを育てると出現） ----
  {
    id: 'singularity', branch: 'evo', icon: '🌀', title: '進化：特異点ノヴァ', max: 1, req: [['nova', 5], ['magnet', 3]],
    desc: () => '超スキャンノヴァが周囲の敵を吸い寄せ、ダメージ 1.8倍',
  },
  {
    id: 'storm', branch: 'evo', icon: '🌪️', title: '進化：衛星ストーム', max: 1, req: [['sat', 3], ['autopulse', 4]],
    desc: () => 'オートスキャン波が全ての衛星からも同時に発生',
  },
  {
    id: 'railgun', branch: 'evo', icon: '⚡', title: '進化：レールガン', max: 1, req: [['beam', 5], ['ram', 3]],
    desc: () => 'レーザーが画面端まで届き威力1.6倍。ドリフト解放時に4方向レーザー',
  },
  {
    id: 'fortress', branch: 'evo', icon: '🏰', title: '進化：要塞装甲', max: 1, req: [['spikes', 3], ['armor', 2]],
    desc: () => '被弾時に長い無敵＋威力120の大反撃スキャン波',
  },
];
const SKILL_BY_ID: Record<string, SkillDef> = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

function lv(id: string): number {
  return game.skills[id] ?? 0;
}

function skillUnlocked(s: SkillDef): boolean {
  return (s.req ?? []).every(([id, need]) => lv(id) >= need);
}

function reqText(s: SkillDef): string {
  return (s.req ?? []).map(([id, need]) => `${SKILL_BY_ID[id].icon}${SKILL_BY_ID[id].title} Lv${need}`).join(' ＋ ');
}

function buildChoices(): UpgradeChoice[] {
  const avail = SKILLS.filter((s) => lv(s.id) < s.max && skillUnlocked(s));
  const evos = avail.filter((s) => s.branch === 'evo');
  const normal = avail.filter((s) => s.branch !== 'evo');
  // 未取得スキルは少し出やすく、持っているスキルも育てやすい重み付きシャッフル
  const weighted = normal
    .map((s) => ({ s, k: Math.random() * (lv(s.id) > 0 ? 1.15 : 1.0) * (s.req ? 1.25 : 1.0) }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.s);
  const picks: SkillDef[] = [];
  if (evos.length) picks.push(evos[Math.floor(Math.random() * evos.length)]); // 進化は必ず1枠
  for (const s of weighted) { if (picks.length >= 3) break; picks.push(s); }

  const choices: UpgradeChoice[] = picks.map((s) => {
    const cur = lv(s.id);
    const next = cur + 1;
    return {
      skill: s,
      icon: s.icon,
      title: s.title,
      desc: s.desc(next),
      tag: s.branch === 'evo' ? '★ 進化' : cur === 0 ? (s.req ? '🔓 NEW（解放）' : 'NEW') : `Lv${cur} → ${next}${next === s.max ? '（MAX）' : ''}`,
      apply: () => {
        game.skills[s.id] = next;
        s.apply?.(next);
      },
    };
  });
  // 取り切ってしまったときの救済カード
  const fillers: UpgradeChoice[] = [
    {
      skill: null, icon: '🍖', title: 'シールド修理', desc: 'シールド ❤️+2 回復', tag: '回復',
      apply: () => { game.hp = Math.min(game.maxHp, game.hp + 2); },
    },
    {
      skill: null, icon: '💰', title: 'スコアボーナス', desc: '+2,000 pt', tag: 'ボーナス',
      apply: () => { game.score += 2000; },
    },
    {
      skill: null, icon: '⚡', title: 'ゲージ満タン', desc: '超スキャン波ゲージを100%に', tag: 'ボーナス',
      apply: () => { game.nova = 100; },
    },
  ];
  for (const f of fillers) { if (choices.length >= 3) break; choices.push(f); }
  return choices;
}

function openUpgradeModal(source: 'level' | 'treasure' | 'angel' | 'devil' = 'level') {
  game.pausedForModal = true;
  sfx(source === 'level' ? 'levelup' : 'chest');
  game.currentChoices = buildChoices();
  $('upg-title').textContent =
    source === 'treasure' ? '🎁 宝箱を開けた！ スキルを1つ獲得'
    : source === 'angel' ? '😇 天使の贈り物：スキルを1つ獲得'
    : source === 'devil' ? `😈 悪魔の力：スキルを獲得（あと ${game.pendingPicks + 1} つ）`
    : `⬆️ LEVEL UP!（Lv.${game.level}） スキルを選択`;
  renderUpgradeChoices();
  $('upgrade-modal').hidden = false;
}

/** 引き直し：候補3つを出し直す（回数は出撃ごと。タレントで増える） */
function rerollUpgrade() {
  if (game.rerolls <= 0 || $('upgrade-modal').hidden) return;
  game.rerolls--;
  game.currentChoices = buildChoices();
  renderUpgradeChoices();
  sfx('pulse');
}

function renderUpgradeChoices() {
  $('upg-reroll-n').textContent = String(game.rerolls);
  $<HTMLButtonElement>('upg-reroll').disabled = game.rerolls <= 0;
  const box = $('upgrade-choices');
  box.innerHTML = '';
  game.currentChoices.forEach((u, idx) => {
    const btn = document.createElement('button');
    const br = u.skill ? BRANCH_INFO[u.skill.branch] : { label: '🎲 おまけ', color: '#aab0c4' };
    btn.className = 'upg-btn' + (u.skill?.branch === 'evo' ? ' evo' : '');
    btn.style.setProperty('--br', br.color);
    btn.innerHTML = `
      <span class="upg-branch">${br.label}</span>
      <span class="upg-icon">${u.icon}</span>
      <span class="upg-title">[${idx + 1}] ${u.title}</span>
      <span class="upg-tag">${u.tag}</span>
      <span class="upg-desc">${u.desc}</span>
    `;
    btn.onclick = () => selectUpgrade(idx);
    box.appendChild(btn);
  });
  renderSkillTree();
}

/** レベルアップ画面の下に、スキルツリー全体（取得レベル・解放条件）を表示 */
function renderSkillTree() {
  const tree = $('skill-tree');
  tree.innerHTML = '';
  (['drive', 'scan', 'support', 'evo'] as Branch[]).forEach((b) => {
    const col = document.createElement('div');
    col.className = 'st-col';
    col.style.setProperty('--br', BRANCH_INFO[b].color);
    const head = document.createElement('div');
    head.className = 'st-head';
    head.textContent = BRANCH_INFO[b].label;
    col.appendChild(head);
    for (const s of SKILLS.filter((x) => x.branch === b)) {
      const cur = lv(s.id);
      const unlocked = skillUnlocked(s);
      const node = document.createElement('div');
      node.className = 'st-node' + (cur > 0 ? ' owned' : '') + (!unlocked ? ' locked' : '') + (s.req ? ' child' : '');
      node.title = s.desc(Math.max(1, cur)) + (s.req ? `\n解放条件：${reqText(s)}` : '');
      const pips = '●'.repeat(cur) + '○'.repeat(s.max - cur);
      node.innerHTML = `<span class="st-ic">${unlocked ? s.icon : '🔒'}</span><span class="st-name">${s.title.replace('進化：', '')}</span><span class="st-pips">${pips}</span>`;
      col.appendChild(node);
    }
    tree.appendChild(col);
  });
}

function selectUpgrade(idx: number) {
  const u = game.currentChoices[idx];
  if (!u) return;
  u.apply();
  $('upgrade-modal').hidden = true;
  game.pausedForModal = false;
  sfx(u.skill?.branch === 'evo' ? 'win' : 'pulse');
  if (game.player) {
    triggerScanWave(game.player.x, game.player.z, true, 5.2 * game.waveRadiusMul, 36, 7.5, 13);
    addPopup(game.player.x, 1.5, game.player.z, `${u.icon} ${u.title}!`, u.skill?.branch === 'evo' ? '#f472b6' : '#5ce1ff', 1.25);
  }
  updateSkillBar();
  // 悪魔の取引：続けてもう1つ選ぶ
  if (game.pendingPicks > 0) {
    game.pendingPicks--;
    openUpgradeModal('devil');
  } else {
    openQueuedLevelUp();
  }
}

/** HUD下段：取得済みスキルのアイコン＆レベル */
/** 取得スキルから自機（車）の強化パーツを決める */
function carPartsFromSkills() {
  const scan = lv('autopulse') + lv('nova') + lv('chain');
  let total = 0;
  for (const k of Object.keys(game.skills)) total += game.skills[k];
  return {
    bumper: lv('ram') >= 3 ? 2 : lv('ram') >= 1 ? 1 : 0,
    lift: lv('slam') >= 3 ? 2 : lv('slam') >= 1 ? 1 : 0,
    spikes: lv('spikes') >= 1,
    dish: scan >= 4 ? 2 : scan >= 1 ? 1 : 0,
    laser: lv('beam') >= 1,
    neon: lv('trail') >= 1,
    magnet: lv('magnet') >= 1,
    armor: lv('armor') >= 2 ? 2 : lv('armor') >= 1 ? 1 : 0,
    regen: lv('regen') >= 1,
    luck: lv('luck') >= 1,
    slicer: lv('slicer') >= 1,
    quake: lv('quake') >= 1,
    stripes: total >= 12 ? 2 : total >= 5 ? 1 : 0,
    paint: lv('railgun') ? [0.85, 0.16, 0.16] as [number, number, number]
      : lv('fortress') ? [0.38, 0.4, 0.45] as [number, number, number]
      : lv('storm') ? [0.1, 0.66, 0.7] as [number, number, number]
      : lv('singularity') ? [0.42, 0.18, 0.7] as [number, number, number] : undefined,
  };
}
/** 改造パーツの名前（差し替えたときに何が付いたか見せる） */
const CAR_PART_NAMES: Record<string, string> = {
  bumper: 'バンパー', lift: 'リフトアップ', spikes: 'スパイク', dish: 'パラボラアンテナ', laser: 'レーザー砲', neon: 'ネオン',
  magnet: 'U字マグネット', armor: '装甲板', regen: 'ナノ修復タンク', luck: '金のライン', slicer: '回転ノコ', quake: 'マフラー',
  stripes: 'レースライン', paint: '特別塗装',
};
let lastCarParts: Record<string, unknown> = {};
const carBaking = new Set<string>();
const carPartsFromSkillsEmpty = { bumper: 0, lift: 0, spikes: false, dish: 0, laser: false, neon: false, magnet: false, armor: 0, regen: false, luck: false, slicer: false, quake: false, stripes: 0, paint: undefined };
/** スキルを取ったら自機の見た目を強化する（必要な形を裏で焼き込んで差し替える） */
function refreshPlayerLook() {
  const p = game.player;
  if (!p || game.mode !== 'battle' || game.playerKind !== 'car' || p.kind !== 'car') return;
  const parts = carPartsFromSkills();
  const key = JSON.stringify(parts);
  const id = key === JSON.stringify(carPartsFromSkillsEmpty) ? 'car' : 'car_' + key;
  const swap = () => {
    if (game.player !== p || !assets[id] || p.asset === assets[id]) return;
    p.asset = assets[id];
    if (id !== 'car') {
      // 新しく付いた・強くなったパーツの名前を出す
      const now = parts as Record<string, unknown>;
      const added = Object.keys(now).filter((k) => now[k] && JSON.stringify(now[k]) !== JSON.stringify(lastCarParts[k])).map((k) => CAR_PART_NAMES[k] ?? k);
      addPopup(p.x, 1.9, p.z, added.length ? `🔧 ${added.join('・')} 装着！` : '🔧 車体強化！', '#facc15', 1.05);
      spawnParticles(p.x, 0.3, p.z, 26, [1, 0.85, 0.3], 3.4);
      p.squash = 1.35;
    }
    lastCarParts = { ...(parts as Record<string, unknown>) };
  };
  if (assets[id]) { swap(); return; }
  if (carBaking.has(id)) return;
  carBaking.add(id);
  const bakeTheme = game.theme;
  buildCarVariant(world, id, parts, bakeTheme).then((a) => {
    // 焼いている間にパレットを切り替えていたら、今のパレットに塗り直す
    if (game.theme !== bakeTheme) world.recolorAsset(a, game.theme);
    assets[id] = a;
    carBaking.delete(id);
    // 焼いている間にさらにスキルを取っていたら、最新の形だけ使う
    if (JSON.stringify(carPartsFromSkills()) === JSON.stringify(parts)) swap();
    else refreshPlayerLook();
  }).catch((e) => { carBaking.delete(id); console.warn('車の強化パーツの焼き込みに失敗', e); });
}

function updateSkillBar() {
  refreshPlayerLook();
  const bar = $('b-skills');
  bar.innerHTML = '';
  for (const s of SKILLS) {
    const l = lv(s.id);
    if (l <= 0) continue;
    const el = document.createElement('span');
    el.className = 'sk' + (s.branch === 'evo' ? ' evo' : '');
    el.title = `${s.title} Lv${l}`;
    el.textContent = s.branch === 'evo' ? s.icon : `${s.icon}${l}`;
    bar.appendChild(el);
  }
}

function gainExp(amount: number) {
  game.exp += amount * game.expMul;
  while (game.exp >= game.nextExp && !game.battleOver) {
    game.exp -= game.nextExp;
    game.level++;
    game.nextExp = Math.round(game.nextExp * 1.3 + 3);
    game.levelQueue++;
  }
  openQueuedLevelUp();
}

/** 貯まっているレベルアップがあれば、ほかの画面が閉じているときに1つずつスキル選択を開く */
function openQueuedLevelUp() {
  if (game.levelQueue <= 0 || game.pausedForModal || game.battleOver) return;
  game.levelQueue--;
  openUpgradeModal('level');
}

// ---------------- 入力管理（キーボード・仮想スティック・カメラドラッグ） ----------------
const keys = new Set<string>();
/**
 * 物理キー位置（e.code）→ 操作名。e.key は日本語IMEがオンだと 'Process' になったり、
 * Shift の有無で文字が変わったりして keydown と keyup が食い違い「押しっぱなし」が残るため使わない
 */
const KEY_MAP: Record<string, string> = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyE: 'e', KeyV: 'v', KeyF: 'f', KeyM: 'm',
  ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright',
  ShiftLeft: 'shift', ShiftRight: 'shift', Space: 'space',
};
const MOVE_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
const isTypingTarget = (t: EventTarget | null) =>
  (t instanceof HTMLInputElement && t.type === 'text') || t instanceof HTMLTextAreaElement;
// プルダウンやスライダーを操作したあとフォーカスが残ると、矢印キー・WASD がそちらに取られるので外す
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type !== 'file')) t.blur();
});

/** e.code が空で届く環境（IME経由など）向けの予備：keyCode → 操作名 */
const KEYCODE_MAP: Record<number, string> = {
  87: 'w', 65: 'a', 83: 's', 68: 'd', 69: 'e', 86: 'v', 70: 'f', 77: 'm',
  38: 'arrowup', 40: 'arrowdown', 37: 'arrowleft', 39: 'arrowright', 16: 'shift', 32: 'space',
};
const keyName = (e: KeyboardEvent): string | undefined => KEY_MAP[e.code] ?? (e.code ? undefined : KEYCODE_MAP[e.keyCode]);

// ---- 押しっぱなし見張り ----
// 押し続けている「最後に押したキー」には自動リピートの keydown が届き続ける。
// それが途切れたのに keyup が来ていなければ、keyup を取りこぼしたとみなして離したことにする。
const keyLastSeen = new Map<string, number>();
let lastPressedKey: string | null = null;
let lastPressStart = 0;
/** 実測したキーリピート開始までの遅延（未計測なら null） */
let repeatDelay: number | null = null;
function checkStuckKeys(now: number) {
  if (repeatDelay === null || !lastPressedKey || !keys.has(lastPressedKey)) return;
  const seen = keyLastSeen.get(lastPressedKey) ?? now;
  const gotRepeat = seen > lastPressStart;
  // リピート開始前はリピート遅延より長く、リピート中は間隔より十分長く途切れたら離したと判定
  const limit = gotRepeat ? 350 : Math.max(900, repeatDelay * 1.6);
  if (now - seen > limit) {
    keys.delete(lastPressedKey);
    if (lastPressedKey === 'shift') releaseDriftBurst();
    lastPressedKey = null;
  }
}

window.addEventListener('keydown', (e) => {
  if (!($('upgrade-modal').hidden)) {
    if (e.code === 'Digit1' || e.code === 'Numpad1') { selectUpgrade(0); return; }
    if (e.code === 'Digit2' || e.code === 'Numpad2') { selectUpgrade(1); return; }
    if (e.code === 'Digit3' || e.code === 'Numpad3') { selectUpgrade(2); return; }
    if (e.code === 'KeyR') { rerollUpgrade(); return; }
  }
  if (!($('room-modal').hidden)) {
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && $('room-modal').dataset.enter === '1') { ($('room-choices').children[0] as HTMLButtonElement | undefined)?.click(); e.preventDefault(); return; }
    const m = /^(?:Digit|Numpad)([123])$/.exec(e.code);
    if (m) { ($('room-choices').children[Number(m[1]) - 1] as HTMLButtonElement | undefined)?.click(); return; }
  }
  if (isTypingTarget(e.target) && e.code !== 'Space') return;
  if ((e.code === 'KeyP' || e.code === 'Escape' || (!e.code && (e.keyCode === 80 || e.keyCode === 27))) && !e.repeat) {
    if (game.userPaused) setPaused(false);
    else if (e.code !== 'Escape' || game.mode === 'battle') setPaused(true);
    e.preventDefault();
    return;
  }
  if (game.userPaused) return;
  const k = keyName(e);
  if (!k) return;
  const now = performance.now();
  keys.add(k);
  keyLastSeen.set(k, now);
  if (e.repeat) {
    if (k === lastPressedKey && repeatDelay === null) repeatDelay = now - lastPressStart;
    if (k !== lastPressedKey) { lastPressedKey = k; lastPressStart = now; }
    return; // 押しっぱなしの自動リピートでは単発アクションを出さない
  }
  lastPressedKey = k;
  lastPressStart = now;
  if (k === 'space' && !game.recording && !game.pausedForModal) {
    e.preventDefault();
    firePlayerScanWave();
  }
  if (k === 'e' && !game.recording && !game.pausedForModal) jumpOrSlamPlayer();
  if (k === 'f' && !game.recording) setMouseFollow(!mouseFollow);
  if (k === 'm') setBgm(!bgm.enabled);
  if (k === 'v' && !game.recording && !game.pausedForModal) {
    const order: ViewMode[] = ['single', 'split2', 'split3'];
    setViewMode(order[(order.indexOf(game.viewMode) + 1) % order.length]);
  }
});
window.addEventListener('keyup', (e) => {
  const k = keyName(e);
  if (!k) return;
  if (k === 'shift') releaseDriftBurst();
  keys.delete(k);
  if (k === lastPressedKey) lastPressedKey = null;
});

/** ポーズの切り替え。スキル選択・結果画面・録画中は切り替えない */
function setPaused(on: boolean) {
  if (on === game.userPaused) return;
  if (on && (game.pausedForModal || game.battleOver || game.recording || game.mode === 'diorama')) return;
  game.userPaused = on;
  game.pausedForModal = on;
  $('pause-modal').hidden = !on;
  $('act-pause').textContent = '';
  $('act-pause').append(on ? '▶ 再開' : '⏸ ポーズ');
  const kb = document.createElement('kbd');
  kb.textContent = 'P';
  $('act-pause').append(kb);
  if (on) releaseAllInput();
}

/** フォーカスが外れると keyup が届かないので、押下中の入力を全部離したことにする */
function releaseAllInput() {
  keys.clear();
  boostHeld = false;
  game.driftCharge = 0;
  mouse.inside = false;
}
window.addEventListener('blur', releaseAllInput);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  releaseAllInput();
  // タブを離れたらバトルは自動でポーズ
  if (game.mode === 'battle') setPaused(true);
});
$('act-pause').onclick = () => setPaused(!game.userPaused);
$('btn-resume').onclick = () => setPaused(false);

let stickVec: [number, number] = [0, 0];
{
  const zone = $('stick-zone');
  const knob = $('stick-knob');
  let activeId: number | null = null;
  const update = (cx: number, cy: number) => {
    const r = zone.getBoundingClientRect();
    const dx = cx - (r.left + r.width / 2);
    const dy = cy - (r.top + r.height / 2);
    const maxR = 34;
    const len = Math.hypot(dx, dy);
    const k = len > maxR ? maxR / len : 1;
    knob.style.transform = `translate(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px)`;
    stickVec = [len > 4 ? (dx * k) / maxR : 0, len > 4 ? (dy * k) / maxR : 0];
  };
  zone.addEventListener('pointerdown', (e) => {
    zone.setPointerCapture(e.pointerId);
    activeId = e.pointerId;
    update(e.clientX, e.clientY);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === activeId) update(e.clientX, e.clientY); });
  const reset = (e: PointerEvent) => {
    if (e.pointerId !== activeId) return;
    activeId = null;
    knob.style.transform = 'translate(0px, 0px)';
    stickVec = [0, 0];
  };
  zone.addEventListener('pointerup', reset);
  zone.addEventListener('pointercancel', reset);
  zone.addEventListener('lostpointercapture', reset);
}

let boostHeld = false;
function releaseDriftBurst() {
  const p = game.player;
  if (!p || game.driftCharge < 0.55) { game.driftCharge = 0; return; }
  const power = Math.min(1.6, game.driftCharge);
  game.driftCharge = 0;
  const fx = -Math.sin(p.heading), fz = Math.cos(p.heading);
  game.vx += fx * 6.5 * power;
  game.vz += fz * 6.5 * power;
  p.squash = 1.28;
  sfx('smash');
  spawnParticles(p.x, 0.15, p.z, 14, [0.36, 0.95, 1.0], 3.4);
  if (game.mode === 'battle') {
    triggerScanWave(p.x, p.z, true, 3.6 * game.waveRadiusMul, 38 * game.ramMul, 7.5, 14);
    addPopup(p.x, 1.1, p.z, '💨 DRIFT BURST!', '#5ce1ff', 1.08);
    if (lv('railgun') > 0) {
      for (let k = 0; k < 4; k++) {
        const a = p.heading + (k * Math.PI) / 2;
        fireBeam(p.x, p.z, -Math.sin(a), Math.cos(a), 18, (26 + 9 * lv('beam')) * 1.6, '#f472b6');
      }
    }
  }
}

/** 輪切りレーザー：線分上の敵すべてに貫通ダメージ */
function fireBeam(x: number, z: number, dx: number, dz: number, len: number, dmg: number, color = '#5ce1ff') {
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  for (const e of instances.slice()) {
    if (!e.isEnemy) continue;
    const rx = e.x - x, rz = e.z - z;
    const t = rx * ux + rz * uz;
    if (t < 0 || t > len) continue;
    const perp = Math.abs(rx * uz - rz * ux);
    if (perp < e.asset.radius * e.scale + 0.35) damageEnemy(e, dmg, ux * 4, uz * 4);
  }
  beams.push({ x0: x, z0: z, x1: x + ux * len, z1: z + uz * len, life: 0.22, maxLife: 0.22, color, width: 0.18 });
}

function fireSlicer(x: number, z: number, ang: number, dmg: number, pierce: number) {
  pShots.push({ x, z, vx: Math.cos(ang) * 8.5, vz: Math.sin(ang) * 8.5, life: 2.4, dmg, pierce, hit: new Set() });
}

function nearestEnemies(x: number, z: number, n: number, maxD: number): WorldInstance[] {
  return instances
    .filter((e) => e.isEnemy && Math.hypot(e.x - x, e.z - z) < maxD)
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
    .slice(0, n);
}

/** スキルツリーの自動攻撃・パッシブを1フレーム進める */
function stepSkills(dt: number, p: WorldInstance) {
  // 🔦 輪切りレーザー
  const beamLv = lv('beam');
  if (beamLv > 0) {
    game.beamTimer -= dt;
    if (game.beamTimer <= 0) {
      game.beamTimer = Math.max(0.75, 2.5 - beamLv * 0.28);
      const rail = lv('railgun') > 0;
      const targets = nearestEnemies(p.x, p.z, beamLv >= 5 ? 3 : beamLv >= 3 ? 2 : 1, rail ? 18 : 10);
      for (const t of targets) {
        fireBeam(p.x, p.z, t.x - p.x, t.z - p.z, rail ? 18 : 8 + beamLv, (26 + 9 * beamLv) * (rail ? 1.6 : 1), rail ? '#f472b6' : '#5ce1ff');
      }
      if (targets.length) sfx('laser');
    }
  }

  // 🪃 ホーミング・スライス
  const slLv = lv('slicer');
  if (slLv > 0) {
    game.slicerTimer -= dt;
    if (game.slicerTimer <= 0) {
      game.slicerTimer = Math.max(0.7, 1.9 - slLv * 0.2);
      for (let k = 0; k < slLv; k++) fireSlicer(p.x, p.z, (k / slLv) * Math.PI * 2 + game.survivalTime, 16 + slLv * 5, 1 + Math.floor(slLv / 2));
    }
  }

  // 🛰️ 衛星砲
  const ssLv = lv('satshot');
  if (ssLv > 0 && satellites.length) {
    game.satShotTimer -= dt;
    if (game.satShotTimer <= 0) {
      game.satShotTimer = 2.0 - 0.35 * ssLv;
      for (const s of satellites) fireSlicer(s.x, s.z, Math.atan2(s.z - p.z, s.x - p.x), 14 + ssLv * 6, 1);
    }
  }

  // 追尾弾の移動・命中
  for (let i = pShots.length - 1; i >= 0; i--) {
    const s = pShots[i];
    s.life -= dt;
    const tgt = nearestEnemies(s.x, s.z, 3, 7).find((e) => !s.hit.has(e.id));
    if (tgt) {
      const dx = tgt.x - s.x, dz = tgt.z - s.z, d = Math.hypot(dx, dz) || 1;
      s.vx += (dx / d * 10 - s.vx) * Math.min(1, dt * 5);
      s.vz += (dz / d * 10 - s.vz) * Math.min(1, dt * 5);
    }
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    for (const e of instances) {
      if (!e.isEnemy || s.hit.has(e.id)) continue;
      if (Math.hypot(e.x - s.x, e.z - s.z) < e.asset.radius * e.scale + 0.3) {
        s.hit.add(e.id);
        s.pierce--;
        damageEnemy(e, s.dmg, s.vx * 0.3, s.vz * 0.3);
        spawnParticles(s.x, 0.4, s.z, 3, [0.36, 0.95, 1.0], 1.4);
        break;
      }
    }
    if (s.life <= 0 || s.pierce < 0) pShots.splice(i, 1);
  }

  // 🦔 スパイク装甲：触れている敵へ定期ダメージ
  const spLv = lv('spikes');
  if (spLv > 0) {
    game.auraTimer -= dt;
    if (game.auraTimer <= 0) {
      game.auraTimer = 0.5;
      for (const e of instances.slice()) {
        if (!e.isEnemy) continue;
        const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 1;
        if (d < p.asset.radius * p.scale + e.asset.radius * e.scale + 0.45) damageEnemy(e, 10 * spLv, dx / d * 3, dz / d * 3);
      }
    }
  }

  // 🌈 ネオン轍
  const trLv = lv('trail');
  if (trLv > 0) {
    game.trailTimer -= dt;
    if (game.trailTimer <= 0 && Math.hypot(game.vx, game.vz) > 3.5 && p.y < 0.1) {
      game.trailTimer = 0.14;
      const life = 1.2 + 0.3 * trLv;
      puddles.push({ x: p.x, z: p.z, r: 0.75 + 0.08 * trLv, life, maxLife: life, tick: 0, dmg: 8 + 5 * trLv });
    }
  }
  for (let i = puddles.length - 1; i >= 0; i--) {
    const pd = puddles[i];
    pd.life -= dt;
    pd.tick -= dt;
    if (pd.tick <= 0) {
      pd.tick = 0.35;
      for (const e of instances.slice()) {
        if (e.isEnemy && Math.hypot(e.x - pd.x, e.z - pd.z) < pd.r + e.asset.radius * e.scale * 0.5) damageEnemy(e, pd.dmg, 0, 0);
      }
    }
    if (pd.life <= 0) puddles.splice(i, 1);
  }

  // 🩹 自己修復
  const rgLv = lv('regen');
  if (rgLv > 0 && game.hp < game.maxHp) {
    game.regenTimer += dt;
    if (game.regenTimer >= 30 - 6 * rgLv) {
      game.regenTimer = 0;
      game.hp++;
      addPopup(p.x, 1.5, p.z, '🩹 +1 ❤️', '#ff758f', 1.05);
    }
  }

  // 遅延実行（余震など）
  for (let i = delayed.length - 1; i >= 0; i--) {
    delayed[i].t -= dt;
    if (delayed[i].t <= 0) { const fn = delayed[i].fn; delayed.splice(i, 1); fn(); }
  }
}

function jumpOrSlamPlayer() {
  const p = game.player;
  if (!p) return;
  if (p.y <= 0.06) {
    game.vy = 6.4;
    game.slamming = false;
    p.squash = 1.36;
    p.velSquash = 0;
    sfx('jump');
    spawnParticles(p.x, 0.05, p.z, 8, [0.92, 0.9, 0.85], 1.9);
  } else if (!game.slamming) {
    // 空中で再度Eキー：メテオ・プレス急降下！
    game.vy = -16.5;
    game.slamming = true;
    p.squash = 0.68;
    sfx('jump');
  }
}

function firePlayerScanWave() {
  const p = game.player;
  const ox = p ? p.x : 0, oz = p ? p.z : 0;

  if (game.mode !== 'battle') {
    triggerScanWave(ox, oz, true, ISLAND_RADIUS * 2.1, 0, 0, 10.5);
    sfx('pulse');
    return;
  }

  if (game.nova >= 99.5) {
    // 100% 超スキャンノヴァ発動！（島全体に超特大ダメージ＆一斉ドット化）
    game.nova = 0;
    game.hitstop = 0.045;
    game.shakeAmp = 0.3;
    sfx('nova');
    const sing = lv('singularity') > 0;
    if (sing) {
      // 特異点ノヴァ：周囲の敵を自機の方へ吸い寄せてから一掃
      for (const e of instances) {
        if (!e.isEnemy || e.isBoss) continue;
        const dx = ox - e.x, dz = oz - e.z, d = Math.hypot(dx, dz) || 1;
        if (d < viewR * 1.2) { e.vx = dx / d * Math.min(16, d * 2.2); e.vz = dz / d * Math.min(16, d * 2.2); }
      }
      addPopup(ox, 2.0, oz, '🌀 SINGULARITY!', '#f472b6', 1.35);
    }
    triggerScanWave(ox, oz, true, ISLAND_RADIUS * 2.25, 95 * (1 + (game.level - 1) * 0.12) * (sing ? 1.8 : 1), sing ? -6 : 10.5, sing ? 9 : 13.5);
    addPopup(ox, 1.6, oz, '⚡ SUPER SCAN NOVA!!', '#5ce1ff', 1.45);
  } else if (game.nova >= 30) {
    // 30%消費で中範囲タクティカル・スキャン波
    game.nova -= 30;
    sfx('pulse');
    triggerScanWave(ox, oz, true, 5.4 * game.waveRadiusMul, 42 * (1 + (game.level - 1) * 0.1), 6.5, 12.0);
  } else {
    toast('⚡ 超スキャン波ゲージを溜めています！（コイン回収・時間経過で回復）', false, 1800);
  }
}

$('act-jump').onclick = () => jumpOrSlamPlayer();
$('act-pulse').onclick = () => firePlayerScanWave();
$('act-boost').addEventListener('pointerdown', () => { boostHeld = true; });
window.addEventListener('pointerup', () => {
  if (boostHeld) { boostHeld = false; releaseDriftBurst(); }
});

// ---- マウス操作（バトル中）：カーソルの方へ走る／左クリック＝ジャンプ・空中プレス／右クリック長押し＝ドリフト ----
const mouse = { x: 0, y: 0, inside: false };
const FOLLOW_KEY = 'splatStackWorld.mouseFollow';
/** カーソル追従 ON/OFF（OFF のときマウスはクリック操作だけ。WASD と併用しやすい）。既定は OFF */
let mouseFollow = (() => { try { return localStorage.getItem(FOLLOW_KEY) === '1'; } catch { return false; } })();
function setMouseFollow(on: boolean, silent = false) {
  mouseFollow = on;
  try { localStorage.setItem(FOLLOW_KEY, on ? '1' : '0'); } catch { /* 保存不可環境は無視 */ }
  $<HTMLInputElement>('chk-mousefollow').checked = on;
  if (!silent) {
    sfx('convert');
    toast(on
      ? '🖱️ カーソル追従 ON：キーを押していない間はカーソルの方へ走ります（Fキーで切替）'
      : '⌨️ カーソル追従 OFF：WASD/矢印で移動、マウスは左右クリックのアクションだけ（Fキーで切替）');
  }
}
$<HTMLInputElement>('chk-mousefollow').onchange = (e) => setMouseFollow((e.target as HTMLInputElement).checked);
setMouseFollow(mouseFollow, true);
/** バトル中のマウス：左右クリックはアクション、カメラ回転は中ボタンドラッグ */
const mouseBattle = (e: MouseEvent) =>
  game.mode === 'battle' && (!(e instanceof PointerEvent) || e.pointerType === 'mouse');
{
  const setPos = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  };
  canvas.addEventListener('mousemove', (e) => {
    setPos(e);
    mouse.inside = true;
  });
  canvas.addEventListener('mouseenter', (e) => { setPos(e); mouse.inside = true; });
  canvas.addEventListener('mouseleave', () => { mouse.inside = false; });
  canvas.addEventListener('mousedown', (e) => {
    if (!mouseBattle(e) || game.recording || game.pausedForModal || game.battleOver) return;
    setPos(e);
    if (e.button === 0) {
      jumpOrSlamPlayer();
    } else if (e.button === 2) {
      boostHeld = true;
    } else if (e.button === 1) {
      e.preventDefault(); // 中ボタンの自動スクロールを止める
    }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 2 && boostHeld) {
      boostHeld = false;
      releaseDriftBurst();
    }
  });
}

// キャンバス上のドラッグ（カメラ回転・ピンチズーム・ジオラマ配置クリック）
{
  const ptrs = new Map<number, { x: number; y: number }>();
  let dragStart: { x: number; y: number; moved: boolean } | null = null;
  let lastPinch = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    // バトル中のマウスは左右クリックがアクションなので、視点回転は中ボタンドラッグだけ
    if (mouseBattle(e) && e.button !== 1) return;
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) dragStart = { x: e.clientX, y: e.clientY, moved: false };
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      lastPinch = Math.hypot(b.x - a.x, b.y - a.y);
      if (dragStart) dragStart.moved = true;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const prev = ptrs.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (lastPinch > 5 && d > 5) {
        zoomMul = Math.max(0.55, Math.min(2.2, zoomMul * (d / lastPinch)));
      }
      lastPinch = d;
      return;
    }

    if (dragStart && Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 6) {
      dragStart.moved = true;
    }
    if (dragStart?.moved) {
      cam.yaw -= dx * 0.0065;
      cam.pitch = Math.max(20 * Math.PI / 180, Math.min(62 * Math.PI / 180, cam.pitch + dy * 0.005));
    }
  });

  const endPtr = (e: PointerEvent, cancel: boolean) => {
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0 && dragStart) {
      if (!cancel && !dragStart.moved && game.mode === 'diorama') {
        handleDioramaClick(e.clientX, e.clientY);
      }
      dragStart = null;
    }
  };
  canvas.addEventListener('pointerup', (e) => endPtr(e, false));
  canvas.addEventListener('pointercancel', (e) => endPtr(e, true));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomMul = Math.max(0.55, Math.min(2.2, zoomMul * Math.exp(-e.deltaY * 0.0012)));
  }, { passive: false });
}

function handleDioramaClick(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sx = (clientX - rect.left) * dpr;
  const sy = (clientY - rect.top) * dpr;
  const [wx, wz] = world.unprojectGround(sx, sy, cam, canvas.width, canvas.height);
  if (Math.hypot(wx, wz) > ISLAND_RADIUS - 0.5) {
    toast('台座の上をクリックしてください');
    return;
  }
  if (game.selectedProp === 'erase') {
    let bestIdx = -1, bestD = 1.6;
    instances.forEach((inst, idx) => {
      if (inst.isPlayer) return;
      const d = Math.hypot(inst.x - wx, inst.z - wz);
      if (d < bestD) { bestD = d; bestIdx = idx; }
    });
    if (bestIdx >= 0) {
      const removed = instances.splice(bestIdx, 1)[0];
      spawnParticles(removed.x, 0.3, removed.z, 12, [1, 0.55, 0.45], 2.2);
      sfx('bump');
    } else {
      toast('近くに消せるオブジェクトがありません');
    }
    return;
  }

  if (!assets[game.selectedProp]) return;
  const inst = makeInstance(game.selectedProp, wx, wz, Math.random() * Math.PI * 2, 1, 0.92 + Math.random() * 0.16);
  inst.squash = 0.55;
  inst.velSquash = 7.5;
  spawnParticles(wx, 0.2, wz, 10, [0.45, 0.92, 1.0], 2.0);
  sfx('convert');
}

// ---------------- モード切替・実験バー・UIボタン ----------------
function setPlayMode(mode: PlayMode) {
  if (game.mode === 'battle' && mode !== 'battle' && !game.battleOver && game.player) saveBattle();
  if (game.mode === 'sandbox' && mode !== 'sandbox') stopSandboxExtras();
  if (game.userPaused) setPaused(false);
  game.mode = mode;
  game.pausedForModal = false;
  clearFieldState();
  $('play-modes').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('battle-hud').hidden = mode !== 'battle';
  $('minimap').hidden = mode !== 'battle';
  document.body.classList.toggle('in-battle', mode === 'battle');
  $('sandbox-bar').hidden = mode !== 'sandbox';
  $('diorama-bar').hidden = mode !== 'diorama';
  $('touch-controls').hidden = mode === 'diorama';
  $('upgrade-modal').hidden = true;
  $('battle-result').hidden = true;
  $('room-modal').hidden = true;
  $('meta-modal').hidden = true;

  if (mode === 'battle') {
    if (battleSnap) restoreBattle();
    else startBattle();
  } else if (mode === 'sandbox') {
    populateSandbox(26, true);
    toast('📊 性能比較モード：下のボタンでオブジェクトを増やし、3DGSとドット絵のメモリ・GPU差を比較できます！', false, 5500);
  } else {
    populateDefaultVillage(false);
    toast('🏡 ジオラマ編集モード：台座をクリックして好きな建物を配置・削除できます！');
  }
}

$('play-modes').querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => {
    // バトル中にバトルのタブを押しても、やり直しにはしない
    if (b.dataset.mode === 'battle' && game.mode === 'battle' && !game.battleOver) return;
    setPlayMode(b.dataset.mode as PlayMode);
  });
});

// ---- バトルの続きを保存しておく（性能比較・ジオラマへ行って戻っても続きから） ----
const UI_KEYS = new Set(['mode', 'theme', 'targetStyle', 'explodeMul', 'outline', 'selectedProp', 'autoDrive', 'turntable', 'autoAngle',
  'recording', 'recCancel', 'pausedForModal', 'userPaused', 'viewMode', 'singleStyle', 'compareStyle', 'playerKind', 'customPending', 'wipe', 'wipeX', 'demo']);
interface BattleSnap {
  g: Record<string, unknown>;
  arrays: unknown[][];
  chunks: [string, WorldInstance[]][];
  zones: Zone[];
  camX: number; camZ: number;
  banner: Banner | null;
  upgradeOpen: boolean;
  roomOpen: boolean;
}
let battleSnap: BattleSnap | null = null;
const battleArrays = () => [instances, waves, particles, popups, satellites, projectiles, hazards, sliceBursts, pShots, beams, puddles, delayed] as unknown[][];
function saveBattle() {
  const g: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(game)) if (!UI_KEYS.has(k)) g[k] = v;
  battleSnap = {
    g,
    arrays: battleArrays().map((a) => a.slice()),
    chunks: [...chunks.entries()],
    zones: zones.slice(),
    camX: cam.x, camZ: cam.z,
    banner,
    upgradeOpen: !$('upgrade-modal').hidden,
    roomOpen: !$('room-modal').hidden,
  };
}
function restoreBattle() {
  const sn = battleSnap;
  if (!sn) return;
  battleSnap = null;
  Object.assign(game, sn.g);
  battleArrays().forEach((a, i) => { a.length = 0; for (const v of sn.arrays[i]) a.push(v); });
  chunks.clear();
  for (const [k, v] of sn.chunks) chunks.set(k, v);
  zones.length = 0;
  zones.push(...sn.zones);
  cam.x = sn.camX; cam.z = sn.camZ;
  banner = sn.banner;
  syncTargetStyle();
  updateSkillBar();
  updateBattleHud(0);
  if (sn.upgradeOpen) { $('upgrade-modal').hidden = false; game.pausedForModal = true; }
  else if (sn.roomOpen) { $('room-modal').hidden = false; game.pausedForModal = true; }
  else setPaused(true);
  toast('⚔️ バトルの続きから再開します（P / Esc で再開）', false, 4500);
}

$('res-retry').onclick = () => startBattle();
$('res-meta').onclick = () => openMetaModal();
$('meta-close').onclick = () => { $('meta-modal').hidden = true; };
$('meta-start').onclick = () => { $('meta-modal').hidden = true; if (game.mode === 'battle') startBattle(); else setPlayMode('battle'); };
$<HTMLSelectElement>('meta-chapter').onchange = (e) => { meta.startCh = Number((e.target as HTMLSelectElement).value) || 1; saveMeta(); };
$('upg-reroll').onclick = () => rerollUpgrade();
$('res-sandbox').onclick = () => setPlayMode('sandbox');

// ---- 画面数と表示方式 ----
// 1画面：③スプライトスタック（既定）／②ガウシアン・スタック／①元の3DGS から選択
// 2画面：③スプライトスタック ＋ 残り2種のどちらか
// 3画面：3種すべて
const STYLE_INFO: Record<RenderStyle, { title: string; short: string; color: string }> = {
  stack: { title: '③ スプライトスタック', short: '🧱 ③ スプライトスタック（超軽量）', color: '#5ce1ff' },
  gstack: { title: '② ガウシアン・スタック', short: '🌀 ② ガウシアン・スタック（滑らか）', color: '#c084fc' },
  raw3dgs: { title: '① 元の3DGS', short: '🌫️ ① 元の3DGS（重い）', color: '#ffb547' },
};

/** 右側パネルの「表示方式」プルダウンを、画面数に合わせて作り直す */
function syncStyleSelect() {
  const sel = $<HTMLSelectElement>('stack-style-select');
  const label = $('style-select-label');
  sel.innerHTML = '';
  const add = (v: string, text: string) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = text;
    sel.appendChild(o);
  };
  if (game.viewMode === 'single') {
    label.textContent = '表示方式';
    (['stack', 'gstack', 'raw3dgs'] as RenderStyle[]).forEach((s) => add(s, STYLE_INFO[s].short));
    sel.value = game.singleStyle;
    sel.disabled = false;
  } else if (game.viewMode === 'split2') {
    label.textContent = '③スプライトスタックと並べる方式';
    (['gstack', 'raw3dgs'] as RenderStyle[]).forEach((s) => add(s, STYLE_INFO[s].short));
    sel.value = game.compareStyle;
    sel.disabled = false;
  } else {
    label.textContent = '表示方式';
    add('all', '▥ 3種すべて表示中');
    sel.disabled = true;
  }
}

/** 変換演出（スキャン波・撃破時）が使う変換先を、いま主に見せている方式に合わせる */
function syncTargetStyle() {
  const st: 'gstack' | 'stack' = game.viewMode === 'single' && game.singleStyle === 'gstack' ? 'gstack' : 'stack';
  game.targetStyle = st;
  for (const inst of instances) inst.targetStyle = st;
}

function setViewMode(vm: ViewMode) {
  game.viewMode = vm;
  $<HTMLSelectElement>('view-mode-select').value = vm;
  syncStyleSelect();
  syncTargetStyle();
  sfx('convert');
  const msg = vm === 'single'
    ? `🖥️ 1画面表示：${STYLE_INFO[game.singleStyle].title}（右の「表示方式」で切替）`
    : vm === 'split2'
    ? `↔️ 2画面比較：③ スプライトスタック ⇔ ${STYLE_INFO[game.compareStyle].title}（Vキーで画面数を切替）`
    : '▥ 3画面比較：③ スプライトスタック ／ ② ガウシアン・スタック ／ ① 元の3DGS を同時表示！（Vキーで切替）';
  toast(msg, false, 4500);
}
$<HTMLSelectElement>('view-mode-select').onchange = (e) => {
  setViewMode((e.target as HTMLSelectElement).value as ViewMode);
};

/** 表示方式を選ぶ（1画面ならその方式、2画面なら③の相手） */
function setDisplayStyle(st: RenderStyle, withWave = true) {
  if (game.viewMode === 'split3') {
    toast('▥ 3画面表示では3種すべてを表示しています');
    return;
  }
  if (game.viewMode === 'split2') {
    if (st === 'stack') {
      toast('↔️ 2画面表示の左は常に ③ スプライトスタックです');
      return;
    }
    game.compareStyle = st;
  } else {
    game.singleStyle = st;
  }
  syncStyleSelect();
  syncTargetStyle();
  if (withWave) {
    const p = game.player;
    triggerScanWave(p?.x ?? 0, p?.z ?? 0, st !== 'raw3dgs', ISLAND_RADIUS * 2.2, 0, 0, 13, st === 'gstack' ? 'gstack' : 'stack');
  }
  sfx(st === 'stack' ? 'nova' : 'pulse');
  toast(st === 'stack'
    ? '🧱 ③ スプライトスタック表示（画像スライス焼き込みでメモリ約85〜90%削減）'
    : st === 'gstack'
    ? '🌀 ② ガウシアン・スタック表示（滑らかなまま事前ソート＆メモリ約38%削減）'
    : '🌫️ ① 元の3DGS表示（毎フレーム3Dソート・メモリ最大）');
}

// 左上メモリパネル折りたたみ
$('perf-toggle').onclick = () => {
  const body = $('perf-body');
  body.hidden = !body.hidden;
  $('perf-toggle').textContent = body.hidden ? '＋' : '−';
};

// 性能比較・実験バーのボタン
$('sb-add10').onclick = () => {
  stopSandboxExtras();
  if (instances.length >= 160) {
    toast('最大数（160個）に達しました！左上のメモリ・FPS変化をご覧ください');
    return;
  }
  const kinds = ['house', 'tree', 'mushroom', 'chest', 'cactus', 'cube'];
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.0 + Math.sqrt(Math.random()) * (ISLAND_RADIUS - 1.6);
    const k = kinds[Math.floor(Math.random() * kinds.length)];
    const inst = makeInstance(k, Math.cos(a) * r, Math.sin(a) * r, Math.random() * 6.28, 0, 0.88 + Math.random() * 0.22);
    inst.squash = 0.6;
    inst.velSquash = 6.5;
  }
  sfx('convert');
  toast(`3DGSオブジェクトを10個追加しました（計 ${instances.length} 個）`);
};

// 性能比較バーの①②③ボタン：1画面ならその方式に切替（2・3画面なら1画面に戻して切替）
const sandboxStyleButton = (st: RenderStyle) => () => {
  stopSandboxExtras();
  if (game.viewMode !== 'single') setViewMode('single');
  setDisplayStyle(st);
};
$('sb-all-3dgs').onclick = sandboxStyleButton('raw3dgs');
$('sb-all-gstack').onclick = sandboxStyleButton('gstack');
$('sb-all-pixel').onclick = sandboxStyleButton('stack');

$<HTMLSelectElement>('stack-style-select').onchange = (e) => {
  const v = (e.target as HTMLSelectElement).value;
  if (v === 'stack' || v === 'gstack' || v === 'raw3dgs') setDisplayStyle(v);
};

// ---------------- 性能比較：負荷テスト／境目ドラッグ比較／デモ（自動） ----------------
let perfFps = 0;
let wipeStats: [WorldRenderStats, WorldRenderStats] | null = null;
const BENCH_ORDER: RenderStyle[] = ['raw3dgs', 'gstack', 'stack'];
const BENCH_N = 160;
interface BenchRow { st: RenderStyle; fps: number; mb: number }
let bench: null | { idx: number; t: number; frames: number; time: number; mb: number; rows: BenchRow[] } = null;
let benchResult: null | { rows: BenchRow[]; until: number } = null;

/** トーストを出さずに表示方式を切り替える（デモ・計測用） */
function quietStyle(st: RenderStyle | 'split3') {
  if (st === 'split3') {
    game.viewMode = 'split3';
  } else {
    game.viewMode = 'single';
    game.singleStyle = st;
  }
  $<HTMLSelectElement>('view-mode-select').value = game.viewMode;
  syncStyleSelect();
  syncTargetStyle();
}
/** デモ・負荷テストの前の表示方式（終わったら戻す） */
let savedView: null | { vm: ViewMode; st: RenderStyle } = null;
function rememberView() { if (!savedView) savedView = { vm: game.viewMode, st: game.singleStyle }; }
function sliderExplode() { return parseFloat($<HTMLInputElement>('explode-range').value) || 1; }

function setWipe(on: boolean) {
  game.wipe = on;
  if (on) { rememberView(); game.wipeX = 0.5; quietStyle('stack'); }
  $('sb-wipe').classList.toggle('on', on);
}

function stopSandboxExtras() {
  if (game.demo) {
    game.demo = null;
    game.explodeMul = sliderExplode();
    $('sb-demo').classList.remove('on');
  }
  bench = null;
  $('sb-load').classList.remove('on');
  if (game.wipe) setWipe(false);
  if (savedView) {
    const v = savedView;
    savedView = null;
    game.singleStyle = v.st;
    if (v.vm === 'single') quietStyle(v.st);
    else { game.viewMode = v.vm; $<HTMLSelectElement>('view-mode-select').value = v.vm; syncStyleSelect(); syncTargetStyle(); }
  }
}

function startBench() {
  if (game.mode !== 'sandbox') return;
  stopSandboxExtras();
  populateSandbox(BENCH_N, true);
  for (const inst of instances) if (!inst.isPlayer) inst.scale *= 0.62;
  bench = { idx: 0, t: 0, frames: 0, time: 0, mb: 0, rows: [] };
  benchResult = null;
  rememberView();
  quietStyle(BENCH_ORDER[0]);
  $('sb-load').classList.add('on');
  sfx('boss');
  toast(`🔥 負荷テスト：${BENCH_N}個で ①→②→③ を4秒ずつ計測します`, false, 4000);
}

function stepBench(realDt: number, stats: WorldRenderStats) {
  if (!bench) return;
  bench.t += realDt;
  if (bench.t > 1.0) { bench.frames++; bench.time += realDt; bench.mb = stats.activeVramBytes / 1048576; }
  if (bench.t < 4.2) return;
  bench.rows.push({ st: BENCH_ORDER[bench.idx], fps: bench.frames / Math.max(1e-3, bench.time), mb: bench.mb });
  bench.idx++;
  if (bench.idx >= BENCH_ORDER.length) {
    benchResult = { rows: bench.rows, until: performance.now() + 16000 };
    bench = null;
    $('sb-load').classList.remove('on');
    stopSandboxExtras();
    sfx('win');
  } else {
    bench.t = 0; bench.frames = 0; bench.time = 0;
    quietStyle(BENCH_ORDER[bench.idx]);
  }
}

interface DemoStep { dur: number; cap: string; enter: () => void; tick?: (t: number) => void }
const DEMO_STEPS: DemoStep[] = [
  { dur: 6, cap: '① 元の3DGS：数万個のガウシアンを毎フレーム並べ替えて描く。きれいだけど重い', enter: () => { populateSandbox(26, true); quietStyle('raw3dgs'); } },
  { dur: 6, cap: '② ガウシアン・スタック：輪切りにして事前に並べておくので、毎フレームの並べ替えが要らない', enter: () => quietStyle('gstack') },
  { dur: 6, cap: '③ スプライトスタック：輪切りを画像に焼いて重ねるだけ。メモリはおよそ1/10', enter: () => quietStyle('stack') },
  {
    dur: 8, cap: '境目の左が ① 元の3DGS、右が ③ スプライトスタック。見た目はほぼ同じ、中身はこんなに違う',
    enter: () => { game.wipe = true; game.wipeX = 0.5; quietStyle('stack'); },
    tick: (t) => { game.wipeX = 0.5 + 0.34 * Math.sin(t * 1.1); },
  },
  {
    dur: 6, cap: '層のすき間を広げると…　中身は「輪切り画像の束」！',
    enter: () => { game.wipe = false; quietStyle('stack'); },
    tick: (t) => { game.explodeMul = 1 + 1.9 * Math.sin(Math.min(1, t / 5.2) * Math.PI); },
  },
  { dur: 7, cap: '160個に増やすと…　① 元の3DGSはメモリもFPSも苦しい', enter: () => { populateSandbox(160, true); for (const i of instances) if (!i.isPlayer) i.scale *= 0.62; quietStyle('raw3dgs'); } },
  { dur: 7, cap: '③ スプライトスタックなら、この数でも軽々', enter: () => quietStyle('stack') },
  { dur: 8, cap: '3方式を並べて比較：③ スプライトスタック ／ ② ガウシアン・スタック ／ ① 元の3DGS', enter: () => quietStyle('split3') },
];

function startDemo() {
  if (game.mode !== 'sandbox') return;
  stopSandboxExtras();
  benchResult = null;
  rememberView();
  game.demo = { i: -1, t: 0 };
  $('sb-demo').classList.add('on');
  nextDemoStep();
  toast('🎬 デモを自動再生します（もう一度押すと止まります）', false, 3500);
}
function nextDemoStep() {
  const d = game.demo;
  if (!d) return;
  d.i = (d.i + 1) % DEMO_STEPS.length;
  d.t = 0;
  game.wipe = false;
  game.explodeMul = sliderExplode();
  DEMO_STEPS[d.i].enter();
  sfx('convert');
}
function stepDemo(realDt: number) {
  const d = game.demo;
  if (!d) return;
  d.t += realDt;
  cam.yaw += realDt * 0.16;
  const st = DEMO_STEPS[d.i];
  st.tick?.(d.t);
  if (d.t >= st.dur) nextDemoStep();
}

$('sb-load').onclick = () => (bench ? stopSandboxExtras() : startBench());
$('sb-wipe').onclick = () => { const on = !game.wipe; stopSandboxExtras(); setWipe(on); if (on) toast('↔️ 境目をドラッグ：左＝① 元の3DGS ／ 右＝③ スプライトスタック', false, 4500); };
$('sb-demo').onclick = () => (game.demo ? stopSandboxExtras() : startDemo());

// 境目のドラッグ（カメラ操作より先に横取りする）
let wipeDrag = false;
window.addEventListener('pointerdown', (e) => {
  if (game.mode !== 'sandbox' || !game.wipe || !(e.target instanceof HTMLCanvasElement)) return;
  const r = canvas.getBoundingClientRect();
  if (Math.abs(e.clientX - (r.left + game.wipeX * r.width)) > 30) return;
  wipeDrag = true;
  if (game.demo) { game.demo = null; $('sb-demo').classList.remove('on'); }
  e.stopPropagation();
  e.preventDefault();
}, true);
window.addEventListener('pointermove', (e) => {
  if (!wipeDrag) return;
  const r = canvas.getBoundingClientRect();
  game.wipeX = Math.max(0.04, Math.min(0.96, (e.clientX - r.left) / r.width));
  e.stopPropagation();
}, true);
window.addEventListener('pointerup', () => { wipeDrag = false; }, true);

// ---------------- チップチューンBGM ----------------
const BGM_KEY = 'splatStackWorld.bgm';
const bgm = new ChipBgm(() => {
  if (!audioCtx) audioCtx = new AudioContext();
  return audioCtx;
});
let bgmTitleShown: SongId | null = null;
function setBgm(on: boolean) {
  bgm.setEnabled(on);
  $<HTMLInputElement>('chk-bgm').checked = on;
  try { localStorage.setItem(BGM_KEY, on ? '1' : '0'); } catch { /* 保存不可環境は無視 */ }
  bgmTitleShown = null;
  if (!on) $('bgm-title').textContent = '';
}
$<HTMLInputElement>('chk-bgm').onchange = (e) => setBgm((e.target as HTMLInputElement).checked);
setBgm(localStorage.getItem(BGM_KEY) !== '0');
const BIOME_SONGS: SongId[] = ['meadow', 'desert', 'snow', 'cyber'];
function updateBgm() {
  const id: SongId = game.mode !== 'battle' ? 'bench' : game.bossAlive ? 'boss' : BIOME_SONGS[game.biome % BIOME_SONGS.length];
  bgm.play(id);
  bgm.setDuck(game.userPaused || (game.mode === 'battle' && game.battleOver));
  if (bgm.enabled && bgmTitleShown !== id) {
    bgmTitleShown = id;
    $('bgm-title').textContent = `♪ ${SONG_TITLES[id]}`;
  }
}

$('sb-reset').onclick = () => {
  stopSandboxExtras();
  populateSandbox(26, true);
  toast('標準の26個にリセットしました');
};

$<HTMLInputElement>('explode-range').oninput = (e) => {
  game.explodeMul = parseFloat((e.target as HTMLInputElement).value);
};
$<HTMLInputElement>('chk-outline').onchange = (e) => {
  game.outline = (e.target as HTMLInputElement).checked;
};
$<HTMLInputElement>('chk-autodrive').onchange = (e) => {
  game.autoDrive = (e.target as HTMLInputElement).checked;
};
$<HTMLInputElement>('chk-turntable').onchange = (e) => {
  game.turntable = (e.target as HTMLInputElement).checked;
};
$('btn-reset-map').onclick = () => {
  populateDefaultVillage(false);
  toast('箱庭を初期配置に戻しました');
};
$('btn-clear-map').onclick = () => {
  for (let i = instances.length - 1; i >= 0; i--) if (!instances[i].isPlayer) instances.splice(i, 1);
  toast('プレイヤー以外を更地にしました。自由に配置しましょう！');
};

function bindPropButtons() {
  $('prop-buttons').querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      game.selectedProp = b.dataset.prop!;
      $('prop-buttons').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
}
bindPropButtons();

$<HTMLSelectElement>('theme-select').onchange = (e) => {
  const theme = (e.target as HTMLSelectElement).value as PaletteMode;
  game.theme = theme;
  for (const k of Object.keys(assets)) world.recolorAsset(assets[k], theme);
  sfx('convert');
  toast('パレットを切り替えました！');
};

// ---------------- 自分のスキャン（.ply / .splat / .spz / .vox / .png）召喚 ----------------
async function importUserScan(file: File) {
  const loader = $('loading-overlay');
  const label = $('loader-label');
  const fill = $('loader-fill');
  loader.hidden = false;
  label.textContent = `${file.name} を解析中…`;
  fill.style.width = '20%';

  try {
    let splat: SplatData;
    if (/\.(vox|png|zip)$/i.test(file.name)) {
      const { src } = await loadSpriteFiles([file], { layout: 'auto', frame: 0, firstIsBottom: true });
      splat = spritesToGaussians(src, { layerPx: 1, softness: 0.55 }).data;
    } else {
      const buffer = await file.arrayBuffer();
      splat = await new Promise<SplatData>((resolve, reject) => {
        const w = new Worker(new URL('./workers/loader.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (ev) => {
          const m = ev.data;
          if (m.type === 'progress') {
            label.textContent = `${m.label}… ${Math.round(m.p * 100)}%`;
            fill.style.width = `${Math.round(20 + m.p * 50)}%`;
          } else {
            w.terminate();
            if (m.type === 'error') reject(new Error(m.message));
            else resolve(m.data as SplatData);
          }
        };
        w.postMessage({ buffer, name: file.name }, [buffer]);
      });
    }

    label.textContent = '輪切りスライスへ焼き込み中…';
    fill.style.width = '80%';
    await new Promise((r) => setTimeout(r, 20));

    const assetId = 'custom_' + Date.now();
    await buildCustomAsset(assetId, file.name, splat, I3());
    game.customPending = { name: file.name, data: splat, R: I3(), assetId };
    loader.hidden = true;
    const a = assets[assetId];
    $('summon-name').textContent =
      `「${file.name}」（${splat.count.toLocaleString()} ガウシアン）\n` +
      `元3DGS換算 ${(a.splatGpuBytes / 1048576).toFixed(2)} MB → ドット絵 ${(a.pixelGpuBytes / 1048576).toFixed(2)} MB に軽量化！`;
    $('summon-modal').hidden = false;
  } catch (err) {
    loader.hidden = true;
    toast('読み込みに失敗しました：' + (err as Error).message, true, 7000);
  }
}

async function buildCustomAsset(assetId: string, rawName: string, data: SplatData, R: M3) {
  const st = computeStats(data);
  const c = st.center as V3;
  const mask = new Uint8Array(data.count);
  const step = Math.max(1, Math.floor(data.count / 100000));
  const xs: number[] = [], ys: number[] = [], zs: number[] = [];
  for (let i = 0; i < data.count; i += step) {
    if (data.colors[i * 4 + 3] < 20) continue;
    const px = data.positions[i * 3] - c[0], py = data.positions[i * 3 + 1] - c[1], pz = data.positions[i * 3 + 2] - c[2];
    xs.push(R[0] * px + R[1] * py + R[2] * pz);
    ys.push(R[3] * px + R[4] * py + R[5] * pz);
    zs.push(R[6] * px + R[7] * py + R[8] * pz);
  }
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b); zs.sort((a, b) => a - b);
  const q = (arr: number[], t: number) => arr[Math.floor(t * Math.max(0, arr.length - 1))] ?? 0;
  const x0 = q(xs, 0.02), x1 = q(xs, 0.98);
  const y0 = q(ys, 0.02), y1 = q(ys, 0.98);
  const z0 = q(zs, 0.02), z1 = q(zs, 0.98);
  const padX = (x1 - x0) * 0.08 + 1e-4, padY = (y1 - y0) * 0.08 + 1e-4, padZ = (z1 - z0) * 0.08 + 1e-4;

  for (let i = 0; i < data.count; i++) {
    if (data.colors[i * 4 + 3] < 20) continue;
    const px = data.positions[i * 3] - c[0], py = data.positions[i * 3 + 1] - c[1], pz = data.positions[i * 3 + 2] - c[2];
    const ax = R[0] * px + R[1] * py + R[2] * pz;
    const ay = R[3] * px + R[4] * py + R[5] * pz;
    const az = R[6] * px + R[7] * py + R[8] * pz;
    if (ax >= x0 - padX && ax <= x1 + padX && ay >= y0 - padY && ay <= y1 + padY && az >= z0 - padZ && az <= z1 + padZ) {
      mask[i] = 1;
    }
  }

  const shortName = rawName.replace(/\.[^.]+$/, '').slice(0, 12);
  assets[assetId] = await world.buildAsset(assetId, shortName, data, R, c, mask, {
    slices: 32, resolution: 64, targetWidth: 1.8, palette: game.theme,
  });

  if (!document.querySelector(`#prop-buttons button[data-prop="${assetId}"]`)) {
    const btn = document.createElement('button');
    btn.dataset.prop = assetId;
    btn.textContent = `📦 ${shortName}`;
    const eraseBtn = $('prop-buttons').querySelector('[data-prop="erase"]');
    $('prop-buttons').insertBefore(btn, eraseBtn);
    bindPropButtons();
  }
}

async function rotatePendingCustom(rot: M3) {
  const cur = game.customPending;
  if (!cur) return;
  cur.R = mul3(rot, cur.R);
  toast('向きを回転して焼き直しています…');
  await buildCustomAsset(cur.assetId, cur.name, cur.data, cur.R);
  for (const inst of instances) if (inst.kind === cur.assetId) inst.asset = assets[cur.assetId];
  toast('向きを更新しました！');
}

$('summon-rot-x').onclick = () => void rotatePendingCustom(eulerToM3(90, 0, 0));
$('summon-rot-z').onclick = () => void rotatePendingCustom(eulerToM3(0, 0, 90));
$('summon-flip').onclick = () => void rotatePendingCustom(eulerToM3(180, 0, 0));
$('summon-close').onclick = () => ($('summon-modal').hidden = true);

$('summon-player').onclick = () => {
  const cur = game.customPending;
  if (!cur || !game.player) return;
  game.playerKind = cur.assetId;
  game.player.kind = cur.assetId;
  game.player.asset = assets[cur.assetId];
  game.player.morph = 1;
  game.player.morphTarget = 1;
  game.player.squash = 1.35;
  $('summon-modal').hidden = true;
  sfx('win');
  spawnParticles(game.player.x, 0.4, game.player.z, 22, [0.4, 0.95, 1.0], 3.2);
  toast(`「${assets[cur.assetId].label}」を自機にして出撃しました！`);
};

$('summon-prop').onclick = () => {
  const cur = game.customPending;
  if (!cur) return;
  if (game.mode === 'battle') setPlayMode('diorama');
  const inst = makeInstance(cur.assetId, 0, 0, 0, 0, 1.15);
  triggerScanWave(0, 0, true, 3.8, 0, 0, 9.5);
  inst.squash = 1.3;
  $('summon-modal').hidden = true;
  toast(`「${assets[cur.assetId].label}」を箱庭に召喚しました！`, false, 5500);
};

$<HTMLInputElement>('custom-file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  (e.target as HTMLInputElement).value = '';
  if (f) void importUserScan(f);
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop-overlay').hidden = false; });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-overlay').hidden = true; } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop-overlay').hidden = true;
  const f = e.dataTransfer?.files?.[0];
  if (f) void importUserScan(f);
});

// ---------------- バトル＆箱庭の物理シミュレーション ----------------
function stepWorld(dt: number) {
  // 一時停止中（スキル選択など）は画面揺れも止める（揺れたまま固まると酔う）
  if (game.pausedForModal) { game.shakeAmp = 0; return; }

  if (game.hitstop > 0) {
    game.hitstop = Math.max(0, game.hitstop - dt);
    return;
  }
  if (game.shakeAmp > 0.001) game.shakeAmp *= Math.exp(-12 * dt);
  else game.shakeAmp = 0;

  if (game.bumpCooldown > 0) game.bumpCooldown -= dt;
  if (game.invulnTimer > 0) game.invulnTimer = Math.max(0, game.invulnTimer - dt);
  if (game.mireT > 0) game.mireT = Math.max(0, game.mireT - dt);
  if (game.starTimer > 0 && game.player) {
    // 無敵スター中：足元の輪が虹色に光る
    game.starTimer = Math.max(0, game.starTimer - dt);
    const h = (performance.now() * 0.004) % 1;
    const c = (k: number) => 0.5 + 0.5 * Math.cos(2 * Math.PI * (h + k));
    game.player.ringColor = game.starTimer > 0 ? [c(0), c(0.33), c(0.67), 0.95] : [0.36, 0.9, 1.0, 0.55];
    if (game.starTimer > 0 && Math.random() < dt * 20) spawnParticles(game.player.x, 0.4, game.player.z, 1, [c(0), c(0.33), c(0.67)], 1.4);
  }

  const p = game.player;
  const boosting = boostHeld || keys.has('shift');

  // 1) プレイヤー車両の移動・ドリフトチャージ・着地メテオ衝撃波
  if (p) {
    const prevVx = game.vx, prevVz = game.vz;
    if (game.mode === 'diorama') {
      if (game.autoDrive) {
        game.autoAngle -= dt * 0.72;
        const R = 4.95;
        const tx = Math.cos(game.autoAngle) * R;
        const tz = Math.sin(game.autoAngle) * R;
        game.vx = (tx - p.x) * 4.5;
        game.vz = (tz - p.z) * 4.5;
        p.heading = Math.atan2(-game.vx, game.vz);
      } else {
        game.vx *= Math.exp(-8 * dt);
        game.vz *= Math.exp(-8 * dt);
      }
      if (game.turntable) cam.yaw += dt * 0.28;
      cam.x += (0 - cam.x) * Math.min(1, dt * 4);
      cam.z += (0 - cam.z) * Math.min(1, dt * 4);
    } else if (!game.battleOver || game.mode === 'sandbox') {
      let ix = stickVec[0], iy = stickVec[1];
      if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
      if (keys.has('d') || keys.has('arrowright')) ix += 1;
      if (keys.has('w') || keys.has('arrowup')) iy -= 1;
      if (keys.has('s') || keys.has('arrowdown')) iy += 1;
      let il = Math.hypot(ix, iy);
      if (il > 1) { ix /= il; iy /= il; }

      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      let wx = ix * cy + iy * sy;
      let wz = -ix * sy + iy * cy;

      // マウス操作：キー・スティック入力がないときは、カーソルの方へ走る（自機の近くで止まる）
      if (il < 0.05 && mouseFollow && mouse.inside && game.mode === 'battle' && game.viewMode === 'single') {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const [tx, tz] = world.unprojectGround(mouse.x * dpr, mouse.y * dpr, cam, canvas.width, canvas.height);
        const dx = tx - p.x, dz = tz - p.z;
        const d = Math.hypot(dx, dz);
        const mag = Math.max(0, Math.min(1, (d - 0.7) / 2.2));
        if (mag > 0) {
          wx = (dx / d) * mag;
          wz = (dz / d) * mag;
          il = mag;
        }
      }
      // 地形：ぬかるみ（減速）・氷（滑る）・加速板（ダッシュ）
      let zSpeed = 1, zAccel = 1;
      if (game.mode === 'battle' && p.y < 0.15 && zones.length) {
        const zn = zoneAt(p.x, p.z);
        if (zn?.type === 'slow') {
          zSpeed = 0.5;
          if (Math.random() < dt * 12) spawnParticles(p.x, 0.02, p.z, 1, zoneColor(zn), 0.8);
        } else if (zn?.type === 'ice') {
          zAccel = 0.14;
          zSpeed = 1.15;
        } else if (zn?.type === 'boost' && game.padTimer < 0.45) {
          game.vx = Math.cos(zn.dir) * 14 * game.speedMul;
          game.vz = Math.sin(zn.dir) * 14 * game.speedMul;
          game.padTimer = 0.75;
          sfx('pulse');
          spawnParticles(p.x, 0.1, p.z, 8, zoneColor(zn), 2.2);
          addPopup(p.x, 1.3, p.z, '⏩ DASH!', '#ffd166', 0.9);
        }
      }
      if (game.padTimer > 0) {
        game.padTimer -= dt;
        zSpeed = Math.max(zSpeed, 2.3);
        zAccel = Math.min(zAccel, 0.25);
      }
      const maxSpeed = (boosting ? 8.8 : 5.7) * game.speedMul * zSpeed * (game.starTimer > 0 ? 1.3 : 1) * (game.mireT > 0 && game.starTimer <= 0 ? 0.5 : 1);
      const accel = (il > 0.05 ? (boosting ? 15 : 19) : 9.5) * zAccel;
      game.vx += (wx * maxSpeed - game.vx) * Math.min(1, accel * dt);
      game.vz += (wz * maxSpeed - game.vz) * Math.min(1, accel * dt);

      const spd = Math.hypot(game.vx, game.vz);
      if (spd > 0.25) {
        const targetH = Math.atan2(-game.vx, game.vz);
        const diff = ((targetH - p.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        p.heading += diff * Math.min(1, dt * (boosting ? 9.5 : 13));

        if (boosting && p.y <= 0.03) {
          game.driftCharge = Math.min(1.6, game.driftCharge + dt * (1.1 + Math.abs(diff) * 0.8));
          if (Math.random() < dt * 36) {
            const sparkCol: [number, number, number] = game.driftCharge > 0.9
              ? [0.36, 0.95, 1.0]
              : game.driftCharge > 0.45
              ? [1.0, 0.68, 0.22]
              : [0.95, 0.9, 0.72];
            spawnParticles(p.x, 0.05, p.z, 1, sparkCol, 1.3);
          }
        }
      }
      if (!boosting && game.driftCharge > 0) game.driftCharge = Math.max(0, game.driftCharge - dt * 2.5);

      if (game.mode === 'battle') {
        // スクロールステージ：自機を中心に、進行方向を少し先読みして追従
        cam.x += (p.x + game.vx * 0.22 - cam.x) * Math.min(1, dt * 6);
        cam.z += (p.z + game.vz * 0.22 - cam.z) * Math.min(1, dt * 6);
      } else {
        cam.x += (p.x * 0.44 - cam.x) * Math.min(1, dt * 5.5);
        cam.z += (p.z * 0.44 - cam.z) * Math.min(1, dt * 5.5);
      }
    } else {
      game.vx *= Math.exp(-6 * dt);
      game.vz *= Math.exp(-6 * dt);
    }

    p.x += game.vx * dt;
    p.z += game.vz * dt;
    if (game.mode === 'battle') {
      const lim = FIELD_HALF - p.asset.radius * 0.9;
      if (Math.abs(p.x) > lim) {
        p.x = Math.sign(p.x) * lim;
        if (game.vx * p.x > 0) { game.vx *= -0.55; p.velLeanX += Math.sign(p.x) * 2.0; }
      }
      if (Math.abs(p.z) > lim) {
        p.z = Math.sign(p.z) * lim;
        if (game.vz * p.z > 0) { game.vz *= -0.55; p.velLeanZ += Math.sign(p.z) * 2.0; }
      }
    }

    const ax = (game.vx - prevVx) / Math.max(dt, 1e-3);
    const az = (game.vz - prevVz) / Math.max(dt, 1e-3);
    p.velLeanX -= ax * 0.045;
    p.velLeanZ -= az * 0.045;

    // ジャンプ＆メテオ・プレス着地
    if (p.y > 0 || game.vy !== 0) {
      p.y += game.vy * dt;
      game.vy -= 16.5 * dt;
      if (p.y <= 0) {
        const impactVy = game.vy;
        const wasSlam = game.slamming;
        p.y = 0;
        game.vy = 0;
        game.slamming = false;
        if (impactVy < -2) {
          p.squash = wasSlam ? 0.52 : 0.72;
          p.velSquash = 5.5;
          spawnParticles(p.x, 0.05, p.z, wasSlam ? 18 : 7, wasSlam ? [1.0, 0.78, 0.28] : [0.85, 0.82, 0.75], wasSlam ? 3.4 : 1.6);
          if (game.mode === 'battle' && (wasSlam || game.slamMul > 1.05)) {
            sfx('slam');
            game.shakeAmp = Math.max(game.shakeAmp, wasSlam ? 0.24 : 0.12);
            const rad = (wasSlam ? 3.9 : 2.6) * game.waveRadiusMul;
            const dmg = (wasSlam ? 58 : 28) * game.slamMul;
            triggerScanWave(p.x, p.z, true, rad, dmg, 9.0, 15);
            if (wasSlam) addPopup(p.x, 1.1, p.z, '🔨 METEOR SLAM!', '#ffb547', 1.18);
            const qLv = wasSlam ? lv('quake') : 0;
            const sx = p.x, sz = p.z;
            for (let k = 1; k <= qLv; k++) {
              delayed.push({
                t: 0.26 * k,
                fn: () => {
                  triggerScanWave(sx, sz, true, rad * (1 + 0.4 * k), dmg * 0.6, 6, 15);
                  game.shakeAmp = Math.max(game.shakeAmp, 0.14);
                  sfx('slam');
                },
              });
            }
          }
        }
      }
    }

    // 台座端のバウンス（バトルはスクロールステージなので端がない）
    const rFromCenter = Math.hypot(p.x, p.z);
    const maxR = ISLAND_RADIUS - p.asset.radius * 0.88;
    if (game.mode !== 'battle' && rFromCenter > maxR) {
      const nx = p.x / rFromCenter, nz = p.z / rFromCenter;
      p.x = nx * maxR;
      p.z = nz * maxR;
      const vn = game.vx * nx + game.vz * nz;
      if (vn > 0) {
        game.vx -= 1.45 * vn * nx;
        game.vz -= 1.45 * vn * nz;
        p.velLeanX += nx * 2.0;
        p.velLeanZ += nz * 2.0;
      }
    }
  }

  // 2) バトルモード固有の進行（敵スポーン・敵AI・衛星・オートパルス・当たり判定）
  if (game.mode === 'battle' && !game.battleOver && p) {
    // ---- WAVE進行：ノルマ撃破 → クリア演出 → 次WAVE（3の倍数はボスWAVE） ----
    if (game.intermission > 0) {
      const pt = game.portal;
      if (pt) {
        const dPt = Math.hypot(p.x - pt.x, p.z - pt.z);
        if (game.portalSnooze) { if (dPt > 2.6) game.portalSnooze = false; }
        else if (dPt < 1.5 && p.y < 0.5) openPortalConfirm();
      }
    } else if (game.waveKills >= game.waveQuota && !game.bossAlive) {
      clearWave();
    }

    game.survivalTime += dt;
    updateChunks(p.x, p.z);
    stepSkills(dt, p);

    // 群れイベント（WAVE2以降、一定間隔で画面を横切る編隊）
    if (game.wave >= 2 && game.intermission <= 0) {
      game.swarmTimer -= dt;
      if (game.swarmTimer <= 0) {
        game.swarmTimer = Math.max(8, 18 - game.wave * 0.8);
        spawnSwarm();
      }
    }

    // 時間経過で必殺ゲージが少しずつチャージ、コンボ減衰
    game.nova = Math.min(100, game.nova + dt * 1.1 * game.novaChargeMul);
    if (game.comboTimer > 0) {
      game.comboTimer -= dt;
      if (game.comboTimer <= 0) game.combo = 0;
    }

    // オート・スキャンパルス（初心者でも走って避けるだけで周囲の敵を削れる気持ちよさ）
    game.autoPulseTimer -= dt;
    if (game.autoPulseTimer <= 0) {
      game.autoPulseTimer = game.autoPulseInterval;
      const apDmg = 22 * (1 + (game.level - 1) * 0.12);
      triggerScanWave(p.x, p.z, true, 2.95 * game.waveRadiusMul, apDmg, 4.2, 11.5);
      if (lv('storm') > 0) {
        for (const s of satellites) triggerScanWave(s.x, s.z, true, 2.2 * game.waveRadiusMul, apDmg * 0.8, 3.5, 11.5);
      }
    }

    // 自動スキャン衛星の周回＆接触ダメージ
    if (satellites.length > 0) {
      game.satAngle += dt * 3.8;
      const satR = 2.15;
      satellites.forEach((sat, idx) => {
        const a = game.satAngle + (idx / satellites.length) * Math.PI * 2;
        sat.x = p.x + Math.cos(a) * satR;
        sat.z = p.z + Math.sin(a) * satR;
        sat.y = sat.kind === 'star' ? 0.25 : 0.75 + Math.sin(game.satAngle * 0.7 + idx * 2) * 0.12;
        sat.heading = sat.kind === 'star' ? sat.heading + dt * 5.0 : -a; // 衛星は進む向きにパネルを広げて周回
        for (let j = instances.length - 1; j >= 0; j--) {
          const e = instances[j];
          if (!e.isEnemy || (e.hitFlash ?? 0) > 0.35) continue;
          const dx = e.x - sat.x, dz = e.z - sat.z;
          const d = Math.hypot(dx, dz);
          if (d < e.asset.radius * e.scale + 0.55) {
            const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
            damageEnemy(e, 24, nx * 4.5, nz * 4.5);
            sfx('bump');
          }
        }
        // 衛星は敵弾もかき消す
        for (let j = projectiles.length - 1; j >= 0; j--) {
          if (Math.hypot(projectiles[j].x - sat.x, projectiles[j].z - sat.z) < 0.6) projectiles.splice(j, 1);
        }
      });
    }

    // 野生の3DGSモンスター定期湧き（クリア演出中は止める）
    const enemyCount = instances.filter((x) => x.isEnemy).length;
    const maxEnemies = Math.min(60, 14 + game.wave * 5);
    game.spawnTimer -= dt;
    if (game.intermission <= 0 && game.spawnTimer <= 0 && enemyCount < maxEnemies) {
      const interval = Math.max(0.4, (game.bossAlive ? 2.4 : 1.3) - game.wave * 0.1);
      game.spawnTimer = interval;
      const rb = Math.random();
      const batch = game.wave >= 6 && rb < 0.2 ? 3 : game.wave >= 3 && rb < 0.4 ? 2 : 1;
      for (let b = 0; b < batch; b++) spawnEnemy();
    }

    // 敵AIの移動＆同士押し出し
    const enemies = instances.filter((x) => x.isEnemy);
    for (const e of enemies) {
      const dx = p.x - e.x, dz = p.z - e.z;
      const dist = Math.max(1e-4, Math.hypot(dx, dz));
      const ux = dx / dist, uz = dz / dist;
      e.vx = (e.vx ?? 0) * Math.exp(-4.5 * dt);
      e.vz = (e.vz ?? 0) * Math.exp(-4.5 * dt);
      e.aiTimer = (e.aiTimer ?? 0) - dt;

      if (e.aiType === 'hopper' || e.aiType === 'splitter') {
        if (e.y <= 0.01 && (e.aiTimer ?? 0) <= 0) {
          e.aiTimer = (e.aiType === 'splitter' ? 1.1 : 0.75) + Math.random() * 0.35;
          (e as any).vy = e.aiType === 'splitter' ? 3.4 : 4.2;
          e.vx += ux * 3.8;
          e.vz += uz * 3.8;
          e.squash = 1.26;
        }
      } else if (e.aiType === 'shooter') {
        // 一定距離を保ちながら回り込み、3DGS弾を撃ってくる
        const want = 5.2;
        const radial = dist > want + 0.6 ? 1 : dist < want - 0.6 ? -1 : 0;
        e.vx += (ux * radial * 3.2 + -uz * 1.6) * dt * 2.2;
        e.vz += (uz * radial * 3.2 + ux * 1.6) * dt * 2.2;
        if ((e.aiTimer ?? 0) < 0.45 && (e.aiTimer ?? 0) > 0) e.wobbleAmp = Math.max(e.wobbleAmp, 0.12);
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = Math.max(1.4, 2.8 - game.wave * 0.1);
          fireProjectile(e.x, e.z, ux, uz, 4.6 + game.wave * 0.15);
          e.squash = 1.2;
        }
      } else if (e.aiType === 'charger') {
        if ((e.aiTimer ?? 0) <= 0) {
          // 突進ダッシュ！
          e.aiTimer = 2.4 + Math.random() * 0.6;
          e.vx += ux * 9.2;
          e.vz += uz * 9.2;
          e.squash = 1.3;
          spawnParticles(e.x, 0.1, e.z, 5, [1.0, 0.8, 0.25], 1.8);
        } else if ((e.aiTimer ?? 0) < 0.55) {
          // 突進前の溜めブルブル予備動作
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.16);
        } else {
          e.vx += ux * 4.5 * dt;
          e.vz += uz * 4.5 * dt;
        }
      } else if (e.aiType === 'swarm') {
        // 群れ：決まった方向へ一直線に横切り、しばらくすると去っていく
        const sd = ((e as any).swarmDir as [number, number] | undefined) ?? [ux, uz];
        e.vx += (sd[0] * 6.2 - e.vx) * Math.min(1, dt * 3);
        e.vz += (sd[1] * 6.2 - e.vz) * Math.min(1, dt * 3);
        (e as any).swarmLife = ((e as any).swarmLife ?? 9) - dt;
        if ((e as any).swarmLife <= 0) (e as any).despawn = true;
      } else if (e.aiType === 'bomber') {
        // 爆弾魔：近づくと導火線に点火 → 0.9秒後に周囲ごと自爆
        const fuse = (e as any).fuse as number | undefined;
        if (fuse !== undefined) {
          const nf = fuse - dt;
          (e as any).fuse = nf;
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.3);
          e.hitFlash = (Math.floor(nf * 14) & 1) ? 0.8 : 0;
          e.ringColor = [1.0, 0.2, 0.1, 0.55 + 0.45 * Math.sin(performance.now() * 0.04)];
          e.vx *= Math.exp(-6 * dt);
          e.vz *= Math.exp(-6 * dt);
          if (nf <= 0) {
            explodeBomber(e, true);
            (e as any).despawn = true;
          }
        } else {
          const spd = 3.3 + game.wave * 0.1;
          e.vx += ux * spd * 4.2 * dt;
          e.vz += uz * spd * 4.2 * dt;
          if (dist < 1.9) {
            (e as any).fuse = 0.9;
            addPopup(e.x, 1.4, e.z, '💣 点火！離れろ！', '#ff7b2e', 1.0);
          }
        }
      } else if (e.aiType === 'healer') {
        // ヒーラー：後方から仲間の3DGSを修復（スタック化を元に戻す）
        const want = 6.5;
        const radial = dist > want + 0.8 ? 1 : dist < want - 0.8 ? -1 : 0;
        e.vx += (ux * radial * 3.0 + uz * 1.2) * dt * 2.2;
        e.vz += (uz * radial * 3.0 - ux * 1.2) * dt * 2.2;
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 3.2;
          let healed = 0;
          for (const o of enemies) {
            if (o === e || o.hp === undefined || o.maxHp === undefined || o.hp <= 0) continue;
            if (Math.hypot(o.x - e.x, o.z - e.z) > 4.5 || o.hp >= o.maxHp) continue;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.3);
            o.morph = o.morphTarget = Math.max(0, Math.min(0.96, 1 - o.hp / o.maxHp));
            spawnParticles(o.x, 0.6, o.z, 5, [0.35, 1.0, 0.45], 1.4);
            healed++;
          }
          if (healed) addPopup(e.x, 1.8, e.z, `💚 ${healed}体を3DGSに修復`, '#4ade80', 0.95);
          e.squash = 1.25;
        }
      } else if (e.aiType === 'blinker') {
        // ワープ：震えて予告したあと、自機のすぐそばへ瞬間移動して突っ込む
        if ((e.aiTimer ?? 0) <= 0) {
          if (!(e as any).blinkCharging) {
            (e as any).blinkCharging = true;
            e.aiTimer = 0.6;
          } else {
            (e as any).blinkCharging = false;
            e.aiTimer = 3.0 + Math.random();
            spawnParticles(e.x, 0.5, e.z, 10, [0.65, 0.3, 1.0], 2.2);
            const a = Math.random() * Math.PI * 2;
            e.x = clampField(p.x + Math.cos(a) * 3.0);
            e.z = clampField(p.z + Math.sin(a) * 3.0);
            e.vx = -Math.cos(a) * 5.5;
            e.vz = -Math.sin(a) * 5.5;
            e.squash = 1.4;
            spawnParticles(e.x, 0.5, e.z, 10, [0.65, 0.3, 1.0], 2.2);
          }
        } else if ((e as any).blinkCharging) {
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.28);
          e.hitFlash = 0.5;
        } else {
          e.vx += ux * 1.6 * 4.2 * dt;
          e.vz += uz * 1.6 * 4.2 * dt;
        }
      } else if (e.aiType === 'spreader') {
        // 拡散砲台：距離を取りながら5方向の扇状弾
        const want = 7;
        const radial = dist > want + 0.8 ? 1 : dist < want - 0.8 ? -1 : 0;
        e.vx += ux * radial * 2.6 * dt * 2.2;
        e.vz += uz * radial * 2.6 * dt * 2.2;
        if ((e.aiTimer ?? 0) < 0.5 && (e.aiTimer ?? 0) > 0) e.wobbleAmp = Math.max(e.wobbleAmp, 0.14);
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = Math.max(2.2, 3.6 - game.wave * 0.08);
          const base = Math.atan2(uz, ux);
          for (let k = -2; k <= 2; k++) {
            const a = base + k * 0.26;
            fireProjectile(e.x, e.z, Math.cos(a), Math.sin(a), 4.0 + game.wave * 0.1);
          }
          e.squash = 1.25;
        }
      } else if (e.aiType === 'wisp') {
        // ウィスプ：くねくね蛇行しながら素早く迫る
        const wob = Math.sin(game.survivalTime * 4 + e.id) * 0.9;
        const cw = Math.cos(wob), sw = Math.sin(wob);
        const dx2 = ux * cw - uz * sw, dz2 = ux * sw + uz * cw;
        const spd = 4.2 + game.wave * 0.1;
        e.vx += dx2 * spd * 4.2 * dt;
        e.vz += dz2 * spd * 4.2 * dt;
      } else if (e.aiType === 'tank') {
        // ゴーレム：のろいが硬い。近づくと地面を踏み鳴らして衝撃波（ジャンプでかわせる）
        e.vx += ux * 1.3 * 4.2 * dt;
        e.vz += uz * 1.3 * 4.2 * dt;
        if ((e.aiTimer ?? 0) < 0.6 && (e.aiTimer ?? 0) > 0 && dist < 5) e.wobbleAmp = Math.max(e.wobbleAmp, 0.2);
        if ((e.aiTimer ?? 0) <= 0) {
          if (dist < 5) {
            e.aiTimer = 3.8;
            hazards.push({ x: e.x, z: e.z, r: 0.6, maxR: 3.6, speed: 4.6, hitDone: false });
            e.squash = 0.6;
            game.shakeAmp = Math.max(game.shakeAmp, 0.12);
            sfx('slam');
          } else {
            e.aiTimer = 0.8;
          }
        }
      } else if (e.aiType === 'summoner') {
        // メイジ：離れた所からスライムを2体ずつ召喚する
        const want = 8;
        const radial = dist > want + 1 ? 1 : dist < want - 1 ? -1 : 0;
        e.vx += (ux * radial * 2.6 - uz * 0.8) * dt * 2.2;
        e.vz += (uz * radial * 2.6 + ux * 0.8) * dt * 2.2;
        if ((e.aiTimer ?? 0) < 0.6 && (e.aiTimer ?? 0) > 0) e.wobbleAmp = Math.max(e.wobbleAmp, 0.15);
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 5.5;
          if (enemies.length < Math.min(50, 14 + game.wave * 4)) {
            for (let k = 0; k < 2; k++) {
              const a = Math.random() * Math.PI * 2;
              const m = makeEnemy('hopper', clampField(e.x + Math.cos(a) * 1.2), clampField(e.z + Math.sin(a) * 1.2), a);
              m.scale *= 0.75;
              m.hp = m.maxHp = Math.round((m.maxHp ?? 30) * 0.6);
            }
            spawnParticles(e.x, 0.8, e.z, 14, [0.6, 0.35, 1.0], 2.4);
            addPopup(e.x, 1.8, e.z, '🔮 召喚！', '#c084fc', 0.95);
          }
          e.squash = 1.3;
        }
      } else if (e.aiType === 'sniper') {
        // 狙撃目玉：赤い照準線で狙ってから高速弾を撃つ（照準中は止まる）
        const aim = (e as any).aim as { x: number; z: number; t: number } | undefined;
        if (aim) {
          aim.t -= dt;
          e.vx *= Math.exp(-8 * dt);
          e.vz *= Math.exp(-8 * dt);
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.08);
          if (aim.t <= 0) {
            const dx2 = aim.x - e.x, dz2 = aim.z - e.z, d2 = Math.hypot(dx2, dz2) || 1;
            fireProjectile(e.x, e.z, dx2 / d2, dz2 / d2, 13, 'snipe');
            (e as any).aim = undefined;
            e.aiTimer = 3.2;
            e.squash = 1.3;
            sfx('laser');
          }
        } else {
          const want = 9;
          const radial = dist > want + 1 ? 1 : dist < want - 1 ? -1 : 0;
          e.vx += (ux * radial * 2.8 + uz * 1.0) * dt * 2.2;
          e.vz += (uz * radial * 2.8 - ux * 1.0) * dt * 2.2;
          if ((e.aiTimer ?? 0) <= 0 && dist < 14) (e as any).aim = { x: p.x, z: p.z, t: 0.9 };
        }
      } else if (e.aiType === 'orbiter') {
        // カニ：自機の周りを横歩きでぐるぐる回り、ときどき内側へ弾を撃つ
        const want = 4.2;
        const radial = (dist - want) * 1.2;
        const side = e.id % 2 ? 1 : -1;
        e.vx += (ux * radial + -uz * side * 3.6 - e.vx * 0.5) * dt * 3;
        e.vz += (uz * radial + ux * side * 3.6 - e.vz * 0.5) * dt * 3;
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 2.6;
          fireProjectile(e.x, e.z, ux, uz, 5.0);
          e.squash = 1.2;
        }
      } else if (e.aiType === 'mineLayer') {
        // カタツムリ：ゆっくり這いながら、触れると爆発する地雷を置いていく
        e.vx += ux * 1.2 * 4.2 * dt;
        e.vz += uz * 1.2 * 4.2 * dt;
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 2.2;
          if (projectiles.filter((q) => q.kind === 'mine').length < 14) {
            projectiles.push({ x: e.x, z: e.z, vx: 0, vz: 0, life: 12, kind: 'mine' });
          }
        }
      } else if (e.aiType === 'leaper') {
        // カエル：ためてから自機のいた場所へ大ジャンプ、着地で小さな衝撃波
        const leap = (e as any).leapV as [number, number] | undefined;
        if (leap && e.y > 0) {
          e.vx = leap[0];
          e.vz = leap[1];
        } else if ((e.aiTimer ?? 0) <= 0 && e.y <= 0.01) {
          const T = 0.95;
          const tx = p.x + game.vx * 0.4, tz = p.z + game.vz * 0.4;
          (e as any).leapV = [(tx - e.x) / T, (tz - e.z) / T];
          (e as any).vy = 6.9;
          (e as any).leaping = true;
          e.aiTimer = 2.6 + Math.random() * 0.6;
          e.squash = 1.4;
          sfx('jump');
        } else if ((e.aiTimer ?? 0) < 0.5) {
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.18);
          e.squash = 0.8;
        } else {
          e.vx += ux * 1.0 * 4.2 * dt;
          e.vz += uz * 1.0 * 4.2 * dt;
        }
      } else if (e.aiType === 'ninja') {
        // ニンジャ：横へ素早く跳んでから、手裏剣を3方向に投げる
        const want = 4.8;
        const radial = dist > want + 0.6 ? 1 : dist < want - 0.6 ? -1 : 0;
        e.vx += ux * radial * 3.4 * dt * 2.2;
        e.vz += uz * radial * 3.4 * dt * 2.2;
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 2.0 + Math.random() * 0.6;
          const side = Math.random() < 0.5 ? 1 : -1;
          e.vx += -uz * side * 8.5; e.vz += ux * side * 8.5;
          const base = Math.atan2(uz, ux);
          delayed.push({ t: 0.25, fn: () => {
            if (!instances.includes(e)) return;
            for (let k = -1; k <= 1; k++) fireProjectile(e.x, e.z, Math.cos(base + k * 0.22), Math.sin(base + k * 0.22), 6.2 + game.wave * 0.1);
          } });
          e.squash = 1.25;
          spawnParticles(e.x, 0.2, e.z, 5, [0.4, 0.45, 0.8], 1.6);
        }
      } else if (e.aiType === 'turtle') {
        // カメ砲台：のろのろ近づき、まわり全方向へ弾をばらまく
        e.vx += ux * 0.8 * 4.2 * dt;
        e.vz += uz * 0.8 * 4.2 * dt;
        if ((e.aiTimer ?? 0) < 0.6 && (e.aiTimer ?? 0) > 0) e.wobbleAmp = Math.max(e.wobbleAmp, 0.16);
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 3.4;
          const n = game.wave >= 8 ? 10 : 8, off = Math.random() * Math.PI;
          for (let k = 0; k < n; k++) {
            const a = off + (k / n) * Math.PI * 2;
            fireProjectile(e.x, e.z, Math.cos(a), Math.sin(a), 3.6);
          }
          e.squash = 0.7;
        }
      } else if (e.aiType === 'bee') {
        // ハチ：まわりを飛び回り、ブルッと震えてから一直線に急降下
        const radial = (dist - 3.6) * 1.1;
        const side = e.id % 2 ? 1 : -1;
        e.vx += (ux * radial + -uz * side * 3.0) * dt * 2.6;
        e.vz += (uz * radial + ux * side * 3.0) * dt * 2.6;
        if ((e.aiTimer ?? 0) < 0.4 && (e.aiTimer ?? 0) > 0) e.wobbleAmp = Math.max(e.wobbleAmp, 0.2);
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 2.2 + Math.random() * 0.8;
          e.vx += ux * 10.5; e.vz += uz * 10.5;
          e.squash = 1.3;
        }
      } else if (e.aiType === 'knight') {
        // 盾ナイト：盾を構えてじりじり迫る（正面からは効きにくい）
        const spd = 1.7 + game.wave * 0.05;
        e.vx += ux * spd * 4.2 * dt;
        e.vz += uz * spd * 4.2 * dt;
      } else if (e.aiType === 'puffer') {
        // フグ：近づくとふくらみ、全方向にトゲ弾を飛ばす
        const base = ((e as any).baseScale ??= e.scale) as number;
        const puff = (e as any).puff as number | undefined;
        if (puff !== undefined) {
          const np = puff - dt;
          (e as any).puff = np;
          e.scale = base * (1 + 0.4 * Math.min(1, (0.7 - np) / 0.7));
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.18);
          e.vx *= Math.exp(-6 * dt); e.vz *= Math.exp(-6 * dt);
          if (np <= 0) {
            (e as any).puff = undefined;
            e.scale = base;
            e.aiTimer = 3.0;
            for (let k = 0; k < 12; k++) {
              const a = (k / 12) * Math.PI * 2;
              fireProjectile(e.x, e.z, Math.cos(a), Math.sin(a), 4.4);
            }
            e.squash = 0.6;
            sfx('bump');
          }
        } else {
          e.vx += ux * 2.2 * 4.2 * dt;
          e.vz += uz * 2.2 * 4.2 * dt;
          if (dist < 2.8 && (e.aiTimer ?? 0) <= 0) (e as any).puff = 0.7;
        }
      } else if (e.aiType === 'voidOrb') {
        // ボイド：ゆっくり漂いながら、近くの自機を吸い寄せる
        e.vx += ux * 1.0 * 4.2 * dt;
        e.vz += uz * 1.0 * 4.2 * dt;
        if (dist < 7 && p.y < 0.3) {
          const k = 5.5 * (1 - dist / 7);
          game.vx -= ux * k * dt;
          game.vz -= uz * k * dt;
        }
        e.ringColor = [0.6, 0.2, 1.0, 0.55 + 0.35 * Math.sin(performance.now() * 0.006 + e.id)];
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = 4.0;
          const off = Math.random() * Math.PI;
          for (let k = 0; k < 4; k++) fireProjectile(e.x, e.z, Math.cos(off + k * Math.PI / 2), Math.sin(off + k * Math.PI / 2), 3.0);
        }
      } else if (e.aiType === 'cloud') {
        // 雷雲：少し離れて漂い、自機の行き先に雷を落とす
        const want = 5.5;
        const radial = dist > want + 1 ? 1 : dist < want - 1 ? -1 : 0;
        e.vx += (ux * radial * 2.4 + uz * 1.0) * dt * 2.2;
        e.vz += (uz * radial * 2.4 - ux * 1.0) * dt * 2.2;
        if ((e.aiTimer ?? 0) <= 0 && dist < 12) {
          e.aiTimer = 2.8 + Math.random() * 0.6;
          addStrike(p.x + game.vx * 0.35, p.z + game.vz * 0.35);
          if (game.wave >= 6) addStrike(p.x + (Math.random() - 0.5) * 3, p.z + (Math.random() - 0.5) * 3);
          e.squash = 1.2;
        }
      } else if (e.aiType === 'roller') {
        // アルマジロ：丸まって一直線に転がり、止まって休む
        const roll = (e as any).roll as { dx: number; dz: number; t: number } | undefined;
        if (roll) {
          roll.t -= dt;
          const ox = e.x, oz = e.z;
          e.vx = roll.dx * 8.8; e.vz = roll.dz * 8.8;
          if (clampField(ox + e.vx * dt) !== ox + e.vx * dt) roll.dx = -roll.dx; // 端で跳ね返る
          if (clampField(oz + e.vz * dt) !== oz + e.vz * dt) roll.dz = -roll.dz;
          e.leanX += roll.dx * 0.02; e.leanZ += roll.dz * 0.02;
          if (roll.t <= 0) { (e as any).roll = undefined; e.aiTimer = 1.1; }
        } else if ((e.aiTimer ?? 0) <= 0) {
          (e as any).roll = { dx: ux, dz: uz, t: 1.6 };
          e.squash = 0.7;
          sfx('bump');
        } else if ((e.aiTimer ?? 0) < 0.45) {
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.18);
        } else {
          e.vx += ux * 1.2 * 4.2 * dt;
          e.vz += uz * 1.2 * 4.2 * dt;
        }
      } else if (e.aiType === 'magman') {
        // マグマン：追いかけながら、通ったあとに溶岩だまりを残す
        e.vx += ux * 2.1 * 4.2 * dt;
        e.vz += uz * 2.1 * 4.2 * dt;
        const lt = ((e as any).lavaT ?? 0) - dt;
        (e as any).lavaT = lt;
        if (lt <= 0 && Math.hypot(e.vx, e.vz) > 0.5) {
          (e as any).lavaT = 0.42;
          let pools = 0;
          for (const q of projectiles) if (q.kind === 'lava') pools++;
          if (pools < 40) projectiles.push({ x: e.x, z: e.z, vx: 0, vz: 0, life: 2.6, max: 2.6, kind: 'lava' });
        }
      } else if (e.aiType === 'penguin') {
        // ペンギン兵：腹ばいになって一直線に滑ってくる
        const sl = (e as any).slide as { dx: number; dz: number; t: number } | undefined;
        if (sl) {
          sl.t -= dt;
          e.vx = sl.dx * 9.5; e.vz = sl.dz * 9.5;
          if (clampField(e.x + e.vx * dt) !== e.x + e.vx * dt) sl.dx = -sl.dx;
          if (clampField(e.z + e.vz * dt) !== e.z + e.vz * dt) sl.dz = -sl.dz;
          if (sl.t <= 0) { (e as any).slide = undefined; e.aiTimer = 2.4 + Math.random(); e.squash = 1.2; }
        } else {
          e.vx += ux * 1.6 * 4.2 * dt;
          e.vz += uz * 1.6 * 4.2 * dt;
          if ((e.aiTimer ?? 0) < 0.4 && (e.aiTimer ?? 0) > 0) e.wobbleAmp = Math.max(e.wobbleAmp, 0.18);
          if ((e.aiTimer ?? 0) <= 0 && dist < 8) {
            (e as any).slide = { dx: ux, dz: uz, t: 1.0 };
            e.squash = 0.6;
            spawnParticles(e.x, 0.1, e.z, 6, [0.85, 0.92, 1], 1.8);
          }
        }
      } else if (e.aiType === 'windup') {
        // ゼンマイ兵：向きを決めたらまっすぐ歩き続け、ゼンマイが切れると止まる（止まっている間は2倍ダメージ）
        const rest = (e as any).rest ?? 0;
        const wd = (e as any).wind as { dx: number; dz: number; t: number } | undefined;
        if (rest > 0) {
          (e as any).rest = rest - dt;
          e.vx *= Math.exp(-8 * dt); e.vz *= Math.exp(-8 * dt);
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.06);
        } else if (wd) {
          wd.t -= dt;
          e.vx += (wd.dx * 3.4 - e.vx) * Math.min(1, 6 * dt);
          e.vz += (wd.dz * 3.4 - e.vz) * Math.min(1, 6 * dt);
          if (wd.t <= 0) {
            (e as any).wind = undefined;
            (e as any).rest = 1.8;
            addPopup(e.x, 1.6, e.z, '💤 ゼンマイ切れ', '#fca5a5', 0.85);
          }
        } else {
          (e as any).wind = { dx: ux, dz: uz, t: 2.6 };
          e.squash = 1.2;
        }
      } else if (e.aiType === 'mimic') {
        // ミミック：宝箱のふりをしてじっと待ち、近づくと噛みつきながら追いかける
        const st = (e as any).bite ?? 0; // >0 追いかけ中 / <0 ひと休み / 0 待ち伏せ
        if (st > 0) {
          (e as any).bite = st - dt <= 0 ? -1.4 : st - dt;
          e.vx += ux * 4.6 * 4.2 * dt;
          e.vz += uz * 4.6 * 4.2 * dt;
          if (Math.random() < dt * 4) e.squash = 0.75;
        } else if (st < 0) {
          (e as any).bite = Math.min(0, st + dt);
          e.vx *= Math.exp(-5 * dt); e.vz *= Math.exp(-5 * dt);
          if ((e as any).bite === 0 && dist < 6) (e as any).bite = 2.6;
        } else {
          e.vx *= Math.exp(-8 * dt); e.vz *= Math.exp(-8 * dt);
          if (dist < 3.3) {
            (e as any).bite = 2.8;
            e.squash = 1.5;
            e.ringColor = [1.0, 0.75, 0.2, 0.9];
            addPopup(e.x, 1.5, e.z, '😱 ミミックだ！', '#fbbf24', 1.0);
            sfx('bump');
          }
        }
      } else if (e.aiType === 'cactus') {
        // サボテンボクサー：じりじり近づいて、間合いに入るとパンチで踏み込む
        e.vx += ux * 2.0 * 4.2 * dt;
        e.vz += uz * 2.0 * 4.2 * dt;
        if ((e.aiTimer ?? 0) <= 0 && dist < 2.4) {
          e.aiTimer = 1.5;
          e.vx += ux * 9; e.vz += uz * 9;
          e.squash = 1.3;
        }
      } else if (e.aiType === 'octopus') {
        // タコ砲兵：距離をとって墨弾を3発。当たると足が遅くなる
        const want = 5.0;
        const radial = dist > want + 0.8 ? 1 : dist < want - 0.8 ? -1 : 0;
        e.vx += ux * radial * 2.0 * 4.2 * dt;
        e.vz += uz * radial * 2.0 * 4.2 * dt;
        if ((e.aiTimer ?? 0) <= 0 && dist < 11) {
          e.aiTimer = 2.6;
          const base = Math.atan2(uz, ux);
          for (let k = -1; k <= 1; k++) {
            const a = base + k * 0.2;
            projectiles.push({ x: e.x, z: e.z, vx: Math.cos(a) * 5.2, vz: Math.sin(a) * 5.2, life: 3.0, kind: 'ink' });
          }
          e.squash = 0.75;
        }
      } else if (e.aiType === 'stump') {
        // キリカブじいさん：ほとんど動かず、自機の足元に根っこを生やして足止めする
        e.vx += ux * 0.5 * 4.2 * dt;
        e.vz += uz * 0.5 * 4.2 * dt;
        if ((e.aiTimer ?? 0) <= 0 && dist < 10) {
          e.aiTimer = 3.6;
          projectiles.push({ x: clampField(p.x + game.vx * 0.3), z: clampField(p.z + game.vz * 0.3), vx: 0, vz: 0, life: 0.9, max: 0.9, kind: 'root' });
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.2);
        }
      } else if (e.aiType === 'mole') {
        // ドリルモグラ：地面にもぐって、自機の真下から飛び出す（足元に予告の円）
        const H = e.asset.worldHeight * e.scale;
        const ml = (e as any).mole as { ph: 'dig' | 'under'; t: number } | undefined;
        if (ml?.ph === 'dig') {
          ml.t -= dt;
          e.vx = 0; e.vz = 0;
          e.y = -H * (1 - Math.max(0, ml.t) / 0.5);
          if (Math.random() < dt * 20) spawnParticles(e.x, 0.1, e.z, 1, [0.55, 0.4, 0.25], 1.6);
          if (ml.t <= 0) {
            (e as any).under = true;
            e.x = clampField(p.x + game.vx * 0.4);
            e.z = clampField(p.z + game.vz * 0.4);
            projectiles.push({ x: e.x, z: e.z, vx: 0, vz: 0, life: 0.9, max: 0.9, kind: 'drill' });
            (e as any).mole = { ph: 'under', t: 0.9 };
          }
        } else if (ml?.ph === 'under') {
          ml.t -= dt;
          e.vx = 0; e.vz = 0; e.y = -H;
          if (ml.t <= 0) {
            (e as any).mole = undefined;
            (e as any).under = false;
            e.y = 0; (e as any).vy = 5.5;
            e.squash = 1.5;
            e.aiTimer = 3.8 + Math.random();
          }
        } else {
          e.vx += ux * 1.5 * 4.2 * dt;
          e.vz += uz * 1.5 * 4.2 * dt;
          if ((e.aiTimer ?? 0) <= 0 && dist < 9 && e.y <= 0.01) (e as any).mole = { ph: 'dig', t: 0.5 };
        }
      } else if (e.aiType === 'pumpkin') {
        // カボチャ爆弾魔：離れたところからカボチャ爆弾を放り投げる（落ちる場所に予告の円）
        const want = 5.5;
        const radial = dist > want + 0.8 ? 1 : dist < want - 0.8 ? -1 : 0;
        e.vx += ux * radial * 1.8 * 4.2 * dt;
        e.vz += uz * radial * 1.8 * 4.2 * dt;
        if ((e.aiTimer ?? 0) <= 0 && dist < 11) {
          e.aiTimer = 2.8;
          projectiles.push({ x: clampField(p.x + game.vx * 0.6), z: clampField(p.z + game.vz * 0.6), vx: 0, vz: 0, life: 1.15, max: 1.15, kind: 'lob', ox: e.x, oz: e.z });
          e.squash = 1.25;
        }
      } else if (e.aiType === 'daruma') {
        // ダルマ武者：ゆらゆら揺れながら重たく迫る。とても固い
        e.vx += ux * 1.3 * 4.2 * dt;
        e.vz += uz * 1.3 * 4.2 * dt;
        e.wobbleAmp = Math.max(e.wobbleAmp, 0.08);
      } else if (e.aiType === 'boss') {
        const enraged = (e.hp ?? 1) / (e.maxHp ?? 1) < 0.5;
        const bSpd = (1.75 + game.wave * 0.06) * (enraged ? 1.3 : 1);
        e.vx += ux * bSpd * 3.5 * dt;
        e.vz += uz * bSpd * 3.5 * dt;
        bossSpecial(e, p, ux, uz, dist, enraged, dt);
        if ((e.aiTimer ?? 0) < 0.9 && (e.aiTimer ?? 0) > 0) {
          // 予兆：ブルブル震えて足元に赤い警告円
          e.wobbleAmp = Math.max(e.wobbleAmp, 0.22);
          e.ringColor = [1.0, 0.1, 0.2, 0.6 + 0.4 * Math.sin(performance.now() * 0.03)];
        }
        if ((e.aiTimer ?? 0) <= 0) {
          e.aiTimer = enraged ? 3.4 : 4.6;
          e.ringColor = [1.0, 0.25, 0.38, 0.85];
          (e as any).vy = 5.2;
          (e as any).slamPending = true;
          e.squash = 1.3;
        }
      } else {
        const spd = 2.35 + game.wave * 0.12;
        e.vx += ux * spd * 4.2 * dt;
        e.vz += uz * spd * 4.2 * dt;
      }

      // 敵のジャンプ重力（ホッパー・ボス）
      const evy = (e as any).vy ?? 0;
      if (e.y > 0 || evy !== 0) {
        e.y += evy * dt;
        (e as any).vy = evy - 14.5 * dt;
        if (e.y <= 0) {
          e.y = 0;
          (e as any).vy = 0;
          e.squash = 0.78;
          if (e.isBoss) game.shakeAmp = Math.max(game.shakeAmp, 0.16);
          if ((e as any).leaping) {
            (e as any).leaping = false;
            (e as any).leapV = undefined;
            e.vx = 0; e.vz = 0;
            hazards.push({ x: e.x, z: e.z, r: 0.4, maxR: 2.3, speed: 4.2, hitDone: false });
            spawnParticles(e.x, 0.1, e.z, 8, [0.5, 0.9, 0.3], 2.0);
          }
          if ((e as any).slamPending) {
            // ボスの着地衝撃波：地面を走る赤いリング。ジャンプ（E）でかわせ！
            (e as any).slamPending = false;
            const enraged = (e.hp ?? 1) / (e.maxHp ?? 1) < 0.5;
            hazards.push({ x: e.x, z: e.z, r: e.asset.radius * e.scale, maxR: enraged ? 10 : 7.5, speed: 5.2, hitDone: false });
            game.shakeAmp = Math.max(game.shakeAmp, 0.3);
            sfx('slam');
            if (enraged) {
              // 発狂時：8方向に3DGS弾をばらまく
              for (let k = 0; k < 8; k++) {
                const a = (k / 8) * Math.PI * 2 + Math.random() * 0.2;
                fireProjectile(e.x, e.z, Math.cos(a), Math.sin(a), 4.2);
              }
            }
          }
        }
      }

      if (zones.length && e.y <= 0.05 && !e.isBoss) {
        const zn = zoneAt(e.x, e.z);
        if (zn?.type === 'slow') { e.vx *= Math.exp(-5 * dt); e.vz *= Math.exp(-5 * dt); }
      }
      e.x = clampField(e.x + e.vx * dt, e.asset.radius * e.scale * 0.6);
      e.z = clampField(e.z + e.vz * dt, e.asset.radius * e.scale * 0.6);
      if (Math.hypot(e.vx, e.vz) > 0.2) {
        e.heading = Math.atan2(-e.vx, e.vz);
      }
      if (e.aiType === 'knight') e.heading = Math.atan2(-ux, uz); // 盾はいつも自機に向ける

      // スクロールで置いていかれた敵は、自機の進行方向の画面外へ回り込ませる
      if (!e.isBoss && Math.hypot(p.x - e.x, p.z - e.z) > viewR * 1.7 + 3) {
        if (e.aiType === 'swarm') {
          (e as any).despawn = true;
        } else {
          const moving = Math.hypot(game.vx, game.vz) > 1;
          const a = (moving ? Math.atan2(game.vz, game.vx) : Math.random() * Math.PI * 2) + (Math.random() - 0.5) * 1.6;
          const [rx, rz] = spawnPointAround(p.x, p.z, viewR + 1.2, a);
          e.x = rx; e.z = rz;
          e.vx = 0; e.vz = 0;
        }
      }
    }
    for (const e of enemies) if ((e as any).despawn) removeInstance(e);

    // 敵同士の軽い押し合い（1箇所に重なりすぎないよう分散）
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) {
        const a = enemies[i], b = enemies[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const minD = (a.asset.radius * a.scale + b.asset.radius * b.scale) * 0.68;
        if (d > 1e-4 && d < minD) {
          const push = (minD - d) * 0.5;
          const nx = dx / d, nz = dz / d;
          if (!a.isBoss) { a.x -= nx * push; a.z -= nz * push; }
          if (!b.isBoss) { b.x += nx * push; b.z += nz * push; }
        }
      }
    }

    // 敵弾の移動・被弾判定
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      if (pr.kind === 'lava') {
        // 溶岩だまり：上を通るとダメージ（ジャンプ中は平気）
        if (pr.life <= 0) { projectiles.splice(i, 1); continue; }
        if (Math.hypot(pr.x - p.x, pr.z - p.z) < 0.5 && p.y < 0.3) hurtPlayer();
        continue;
      }
      if (pr.kind === 'root' || pr.kind === 'lob' || pr.kind === 'drill') {
        // 予告が終わった瞬間に発動：根っこは足止め、カボチャ爆弾とドリルはダメージ
        if (pr.life <= 0) {
          projectiles.splice(i, 1);
          const d = Math.hypot(pr.x - p.x, pr.z - p.z);
          if (pr.kind === 'root') {
            spawnParticles(pr.x, 0.2, pr.z, 12, [0.45, 0.32, 0.18], 2.4);
            if (d < 1.1 && p.y < 0.4 && game.starTimer <= 0) {
              game.mireT = Math.max(game.mireT, 1.8);
              addPopup(p.x, 1.4, p.z, '🌿 根っこに捕まった！', '#86efac', 1.0);
            }
          } else {
            const R = pr.kind === 'lob' ? 1.25 : 0.95;
            spawnParticles(pr.x, 0.3, pr.z, 18, pr.kind === 'lob' ? [1, 0.55, 0.12] : [0.55, 0.4, 0.25], 3.2);
            game.shakeAmp = Math.max(game.shakeAmp, 0.12);
            sfx('boom');
            if (d < R && p.y < 0.55) hurtPlayer();
          }
        }
        continue;
      }
      if (pr.kind === 'strike') {
        // 落雷：予告が終わった瞬間だけ当たる
        if (pr.life <= 0) {
          projectiles.splice(i, 1);
          spawnParticles(pr.x, 0.2, pr.z, 14, [1, 0.95, 0.4], 3.2);
          game.shakeAmp = Math.max(game.shakeAmp, 0.1);
          sfx('laser');
          if (Math.hypot(pr.x - p.x, pr.z - p.z) < 1.15 && p.y < 0.55) hurtPlayer();
        }
        continue;
      }
      if (pr.life <= 0) { projectiles.splice(i, 1); continue; }
      const hitR = pr.kind === 'mine' ? 0.85 : pr.kind === 'snipe' ? 0.5 : 0.62;
      if (Math.hypot(pr.x - p.x, pr.z - p.z) < hitR && p.y < 0.55) {
        if (pr.kind === 'mine') {
          sfx('boom');
          spawnParticles(pr.x, 0.3, pr.z, 16, [1.0, 0.5, 0.15], 3.0);
        }
        projectiles.splice(i, 1);
        if (pr.kind === 'ink' && game.starTimer <= 0) {
          game.mireT = Math.max(game.mireT, 2.2);
          addPopup(p.x, 1.4, p.z, '🐙 墨で足が遅い！', '#c4b5fd', 0.95);
        }
        hurtPlayer();
      }
    }

    // ボス衝撃波リングの拡大・被弾判定（ジャンプ中は無効）
    for (let i = hazards.length - 1; i >= 0; i--) {
      const hz = hazards[i];
      hz.r += hz.speed * dt;
      if (!hz.hitDone) {
        const d = Math.hypot(p.x - hz.x, p.z - hz.z);
        if (Math.abs(d - hz.r) < 0.42) {
          hz.hitDone = true;
          if (p.y < 0.35) hurtPlayer();
          else addPopup(p.x, 1.3, p.z, '✨ JUST JUMP!', '#5ce1ff', 1.1);
        }
      }
      if (hz.r >= hz.maxR) hazards.splice(i, 1);
    }
  }

  // 3) プレイヤーとスター・敵・建物との衝突処理
  if (p) {
    const pSpeed = Math.hypot(game.vx, game.vz);
    const isAttackingRam = boosting || pSpeed > 6.0 || game.invulnTimer > 0.9 || game.starTimer > 0;

    for (let i = instances.length - 1; i >= 0; i--) {
      const o = instances[i];
      if (o === p || (o as any).isSatellite || o.death || (o as any).under) continue;

      const dx = p.x - o.x, dz = p.z - o.z;
      const dist = Math.hypot(dx, dz);

      // 回復・全回収アイテム
      const item = (o as any).item as ItemKind | undefined;
      if (item) {
        if (game.mode === 'battle' && dist > viewR * 2.5) { instances.splice(i, 1); continue; }
        if (dist < 1.2 && game.mode === 'battle' && !game.battleOver) {
          instances.splice(i, 1);
          pickupItem(item, o);
        }
        continue;
      }

      // 宝箱：拾うとスキルを1つ無料獲得
      if ((o as any).isTreasure) {
        o.heading += dt * 1.5;
        if (dist < 1.25 && game.mode === 'battle' && !game.battleOver) {
          instances.splice(i, 1);
          spawnParticles(o.x, 0.5, o.z, 24, [1.0, 0.85, 0.25], 3.4);
          openUpgradeModal('treasure');
        }
        continue;
      }

      // 光るドット絵スター（EXP＆ゲージ回収マグネット）
      if (o.isStar) {
        if ((o as any).vacuum) {
          // 全回収中：距離に関係なく自機へ飛んでくる
          const sp = Math.max(14, dist * 3.2) * dt;
          if (dist > 1e-3) { o.x += (dx / dist) * Math.min(sp, dist); o.z += (dz / dist) * Math.min(sp, dist); }
        } else if (game.mode === 'battle' && dist > viewR * 2.2) { instances.splice(i, 1); continue; }
        const magR = 2.8 * game.magnetMul;
        if (dist < magR && dist > 1e-3) {
          const pull = (1 - dist / magR) * 12.5 * dt;
          o.x += (dx / dist) * pull;
          o.z += (dz / dist) * pull;
        }
        if (dist < 1.05) {
          instances.splice(i, 1);
          sfx('star');
          spawnParticles(o.x, 0.35, o.z, 10, [1.0, 0.88, 0.25], 2.4);
          const coin = (o as any).coin as number | undefined;
          if (coin !== undefined) {
            // 金貨：ゴールドと EXP（改造費）が両方たまる
            game.gold += coin;
            if (coin >= 2) addPopup(o.x, 1.1, o.z, `🪙+${coin}`, '#ffd166', 0.95);
            if (game.mode === 'battle') game.starsGot++;
          }
          game.score += 50;
          game.nova = Math.min(100, game.nova + 2.6 * game.novaChargeMul);
          gainExp(1);
        }
        continue;
      }

      const minDist = (p.asset.radius * p.scale + o.asset.radius * o.scale) * 0.78;
      if (dist < minDist && p.y < o.asset.worldHeight * o.scale * 0.7) {
        const nx = dist > 1e-4 ? dx / dist : 1;
        const nz = dist > 1e-4 ? dz / dist : 0;
        p.x = o.x + nx * minDist;
        p.z = o.z + nz * minDist;

        if (o.isEnemy && game.mode === 'battle') {
          if (isAttackingRam || p.y > 0.25) {
            // ドリフトブースト体当たりで敵のスライスを粉砕！
            const ramDmg = (34 + pSpeed * 4.5) * game.ramMul;
            sfx('smash');
            damageEnemy(o, ramDmg, -nx * 9.5, -nz * 9.5, '🔥 SMASH!', true);
            game.vx += nx * 3.2;
            game.vz += nz * 3.2;
            p.wobbleAmp = Math.max(p.wobbleAmp, 0.22);
          } else {
            // 低速で無防備にぶつかるとシールド被弾
            hurtPlayer();
            game.vx = nx * 5.5;
            game.vz = nz * 5.5;
          }
          continue;
        }

        // 実験・ジオラマモードの建物とのぷるぷるバウンス
        const relV = game.vx * (-nx) + game.vz * (-nz);
        if (relV > 0.6) {
          game.vx += nx * relV * 1.25;
          game.vz += nz * relV * 1.25;
          const hit = Math.min(0.42, relV * 0.06);
          o.wobbleAmp = Math.max(o.wobbleAmp, hit);
          o.velLeanX -= nx * relV * 0.45;
          o.velLeanZ -= nz * relV * 0.45;
          o.squash = 0.84;
          p.wobbleAmp = Math.max(p.wobbleAmp, hit * 0.6);
          if (game.bumpCooldown <= 0) {
            game.bumpCooldown = 0.15;
            sfx('bump');
            spawnParticles(o.x, o.asset.worldHeight * 0.6, o.z, 8, [0.95, 0.9, 0.8], 2.3);
          }
        }
      }
    }
  }

  // 4) 全インスタンスのバネ物理・被弾フラッシュ減衰・変身進行・煙突の煙
  game.smokeTimer += dt;
  const emitSmoke = game.smokeTimer > 0.42;
  if (emitSmoke) game.smokeTimer = 0;

  // 撃破演出の抜け殻：時間で進め、終わったら消す
  for (let i = instances.length - 1; i >= 0; i--) {
    const d = instances[i].death;
    if (!d) continue;
    d.t += dt / ((instances[i] as any).deathDur ?? 0.8);
    if (d.t >= 1) instances.splice(i, 1);
  }
  for (const inst of instances) {
    if ((inst as any).item) {
      inst.heading += dt * 2.2;
      inst.y = 0.25 + Math.sin(performance.now() * 0.004 + inst.id) * 0.12;
    }
    if (inst.isStar) {
      inst.heading += dt * ((inst as any).coin !== undefined ? 4.5 : 3.0);
      inst.y = 0.18 + Math.sin(performance.now() * 0.005 + inst.id) * 0.09;
    }
    if (inst.hitFlash && inst.hitFlash > 0) {
      inst.hitFlash = Math.max(0, inst.hitFlash - dt * 5.5);
    }
    if (inst.isPlayer && game.invulnTimer > 0) {
      inst.hitFlash = (Math.floor(game.invulnTimer * 16) & 1) ? 0.65 : 0;
    }

    const kSpring = 42, damp = 7.5;
    inst.velLeanX += (-kSpring * inst.leanX - damp * inst.velLeanX) * dt;
    inst.velLeanZ += (-kSpring * inst.leanZ - damp * inst.velLeanZ) * dt;
    inst.leanX = Math.max(-0.55, Math.min(0.55, inst.leanX + inst.velLeanX * dt));
    inst.leanZ = Math.max(-0.55, Math.min(0.55, inst.leanZ + inst.velLeanZ * dt));

    if (inst.wobbleAmp > 0.001) {
      inst.wobblePhase += dt * 25;
      inst.wobbleAmp *= Math.exp(-4.2 * dt);
    } else {
      inst.wobbleAmp = 0;
    }

    inst.velSquash += (-55 * (inst.squash - 1) - 8.5 * inst.velSquash) * dt;
    inst.squash = Math.max(0.48, Math.min(1.52, inst.squash + inst.velSquash * dt));

    if (!inst.isEnemy && inst.morph !== inst.morphTarget) {
      const dir = inst.morphTarget > inst.morph ? 1 : -1;
      inst.morph = Math.max(0, Math.min(1, inst.morph + dir * dt * 1.5));
    }

    if (emitSmoke && inst.kind === 'house' && !inst.isEnemy) {
      const ch = Math.cos(inst.heading), sh = Math.sin(inst.heading);
      const lx = 0.35 * inst.scale, lz = -0.28 * inst.scale;
      particles.push({
        x: inst.x + lx * ch - lz * sh,
        y: inst.asset.worldHeight * inst.scale * 0.92,
        z: inst.z + lx * sh + lz * ch,
        vx: (Math.random() - 0.5) * 0.25,
        vy: 0.75 + Math.random() * 0.35,
        vz: (Math.random() - 0.5) * 0.25,
        size: 0.14,
        color: [0.92, 0.93, 0.96],
        life: 1.3,
        maxLife: 1.3,
      });
    }
  }

  // 5) スキャン波の拡大とヒット処理
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i];
    w.radius += w.speed * dt;
    if (w.damage > 0) {
      // 攻撃スキャン波は敵弾をかき消す
      for (let j = projectiles.length - 1; j >= 0; j--) {
        const pr = projectiles[j];
        if (Math.hypot(pr.x - w.x, pr.z - w.z) <= w.radius) {
          spawnParticles(pr.x, 0.4, pr.z, 3, [0.36, 0.95, 1.0], 1.4);
          projectiles.splice(j, 1);
        }
      }
    }
    for (let j = instances.length - 1; j >= 0; j--) {
      const inst = instances[j];
      if (!inst || inst.isPlayer || inst.isStar || inst.death || (inst as any).under || (inst as any).isSatellite || (inst as any).item || (inst as any).isTreasure || w.hitIds.has(inst.id)) continue;
      const dx = inst.x - w.x, dz = inst.z - w.z;
      const d = Math.hypot(dx, dz);
      if (d <= w.radius) {
        w.hitIds.add(inst.id);
        if (inst.isEnemy && w.damage > 0) {
          const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
          damageEnemy(inst, w.damage, nx * w.knockback, nz * w.knockback);
        } else if (!inst.isEnemy) {
          const target = w.toPixel ? 1 : 0;
          const nextStyle = w.targetStyle ?? game.targetStyle;
          const styleChanged = w.toPixel && inst.targetStyle !== nextStyle;
          if (w.toPixel) inst.targetStyle = nextStyle;
          if (inst.morphTarget !== target || styleChanged) {
            // バトル中、ステージの飾り3DGSを初めてスタック化するとボーナス（たまにスターも出る）
            if (game.mode === 'battle' && (inst as any).isDecor && !(inst as any).decorScanned && w.toPixel && w.damage > 0) {
              (inst as any).decorScanned = true;
              game.score += 30;
              game.nova = Math.min(100, game.nova + 0.5 * game.novaChargeMul);
              if (Math.random() < 0.3 + 0.08 * lv('luck')) dropCoin(inst.x + 0.6, inst.z + 0.3, 1);
              rollItemDrop(inst.x - 0.6, inst.z + 0.3, 2.5);
            }
            if (styleChanged && inst.morph >= 0.95) inst.morph = 0.05;
            if (w.toPixel) addSliceBurst(inst, nextStyle);
            inst.morphTarget = target;
            inst.squash = 1.22;
            spawnParticles(inst.x, inst.asset.worldHeight * 0.4, inst.z, 7,
              w.toPixel ? [0.4, 0.95, 1.0] : [1.0, 0.75, 0.35], 2.0);
          }
        }
      }
    }
    if (w.radius >= w.maxRadius) waves.splice(i, 1);
  }

  // 6) パーティクル＆ポップアップ更新
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    if (pt.vy > 1.2) pt.vy -= 6.8 * dt;
    if (pt.y < 0.03 && pt.vy < 0) { pt.y = 0.03; pt.vy *= -0.45; }
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    const pp = popups[i];
    pp.life -= dt;
    if (pp.life <= 0) { popups.splice(i, 1); continue; }
    pp.y += pp.vy * dt;
    pp.vy *= Math.exp(-2.2 * dt);
  }
  for (let i = sliceBursts.length - 1; i >= 0; i--) {
    sliceBursts[i].life -= dt;
    if (sliceBursts[i].life <= 0) sliceBursts.splice(i, 1);
  }
  for (let i = beams.length - 1; i >= 0; i--) {
    beams[i].life -= dt;
    if (beams[i].life <= 0) beams.splice(i, 1);
  }
  if (banner) {
    banner.life -= dt;
    if (banner.life <= 0) banner = null;
  }
}

// ---------------- HUD更新 ＆ 2Dエフェクトオーバーレイ描画 ----------------
function updateBattleHud(enemyUncompressedBytes: number) {
  const st = stageLabel(game.wave);
  $('b-wave').textContent = game.bossAlive
    ? `${st} BOSS`
    : game.intermission > 0 ? `${st} 🚪扉へ` : `${st}（${Math.min(game.waveKills, game.waveQuota)}/${game.waveQuota}）`;
  $('b-gold').textContent = game.gold.toLocaleString();
  $('b-hp').textContent = '❤️'.repeat(Math.max(0, game.hp)) + '🖤'.repeat(Math.max(0, game.maxHp - game.hp));
  $('b-kills').textContent = String(game.kills);
  const t = Math.floor(game.survivalTime);
  $('b-time').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  $('b-stage').textContent = `CH${chapterOf(game.wave)} ${BIOMES[game.biome % BIOMES.length].name}`;
  $('b-score').textContent = game.score.toLocaleString();

  const enemyMB = enemyUncompressedBytes / 1048576;
  const loadPct = Math.min(100, (enemyMB / game.overloadLimitMB) * 100);
  $('b-overload-fill').style.width = `${loadPct.toFixed(1)}%`;
  $('b-overload-txt').textContent = `${enemyMB.toFixed(1)} / ${game.overloadLimitMB} MB`;
  $('battle-hud').classList.toggle('alert', loadPct >= 80);

  const novaPct = Math.max(0, Math.min(100, game.nova));
  $('b-nova-fill').style.width = `${novaPct.toFixed(1)}%`;
  $('b-nova-txt').textContent = novaPct >= 99.5 ? '⚡ READY!' : `${Math.floor(novaPct)}%`;
  $('act-pulse').classList.toggle('ready', novaPct >= 99.5);

  $('b-lv').textContent = `Lv.${game.level}`;
  $('b-exp-fill').style.width = `${Math.min(100, (game.exp / Math.max(1, game.nextExp)) * 100).toFixed(1)}%`;
  $('b-combo').textContent = game.combo >= 2 ? `🔥 ${game.combo} COMBO` : '';
}

let perfAccum = 0, perfFrames = 0, uiTimer = 0;
function updatePerfHud(dt: number, stats: WorldRenderStats) {
  perfAccum += dt;
  perfFrames++;
  uiTimer += dt;
  if (uiTimer < 0.14) return;
  uiTimer = 0;

  const fps = perfFrames / Math.max(1e-4, perfAccum);
  perfFps = fps;
  perfAccum = 0;
  perfFrames = 0;

  const gpuStr = stats.gpuMs !== null ? `${stats.gpuMs.toFixed(2)} ms` : (stats.gpuSupported ? '計測中' : 'N/A');
  $('m-fps').textContent = `${fps.toFixed(0)} fps / ${gpuStr}`;
  $('m-counts').textContent = `3D ${stats.count3dgs} / GS ${stats.countGStack} / SP ${stats.countSprite}`;
  $('m-gauss').textContent = `${stats.activeGaussians.toLocaleString()} 個`;
  $('m-quads').textContent = `${stats.activeQuads.toLocaleString()} 枚`;

  const nowMB = stats.activeVramBytes / 1048576;
  const rawMB = stats.all3dgsVramBytes / 1048576;
  const gsMB = stats.allGStackVramBytes / 1048576;
  const spMB = stats.allPixelVramBytes / 1048576;
  const savedRatio = rawMB > 0.01 ? Math.max(0, 1 - nowMB / rawMB) : 0;
  const barRatio = rawMB > 0.01 ? Math.min(100, (nowMB / rawMB) * 100) : 0;

  $('m-vram-now').textContent = `${nowMB.toFixed(2)} MB`;
  $('m-vram-raw').textContent = `全3DGS換算: ${rawMB.toFixed(2)} MB`;
  $('m-vram-saved').textContent = `-${(rawMB - nowMB).toFixed(1)} MB (-${Math.round(savedRatio * 100)}%)`;
  $('m-vram-tiers').textContent = `Gスタック換算: ${gsMB.toFixed(1)} MB / スプライト換算: ${spMB.toFixed(1)} MB`;

  const bar = $('m-vram-bar');
  bar.style.width = `${Math.max(4, barRatio).toFixed(1)}%`;
  bar.className = 'meter-fill ' + (barRatio > 65 ? 'hot' : 'cyan');

  const allocMB = stats.allocatedGpuBytes / 1048576;
  const jsMem = (performance as any).memory?.usedJSHeapSize;
  $('m-heap').textContent = jsMem
    ? `GPU確保実測: ${allocMB.toFixed(1)} MB / JS Heap: ${(jsMem / 1048576).toFixed(0)} MB`
    : `GPU確保実測（共有込み）: ${allocMB.toFixed(1)} MB`;
}

interface RenderedPane { pane: Pane; cam: WorldCamera; stats: WorldRenderStats }

function drawFxOverlay(W: number, H: number, rendered: RenderedPane[], enemyLoadRatio: number) {
  if (fxCanvas.width !== W || fxCanvas.height !== H) {
    fxCanvas.width = W;
    fxCanvas.height = H;
  }
  fxCtx.clearRect(0, 0, W, H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  // メモリパンク寸前の赤警報ビネット
  if (game.mode === 'battle' && enemyLoadRatio >= 0.82 && !game.battleOver) {
    const pulse = 0.22 + 0.16 * Math.sin(performance.now() * 0.012);
    const grad = fxCtx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.28, W / 2, H / 2, Math.max(W, H) * 0.72);
    grad.addColorStop(0, 'rgba(255,40,60,0)');
    grad.addColorStop(1, `rgba(255,40,60,${pulse.toFixed(3)})`);
    fxCtx.fillStyle = grad;
    fxCtx.fillRect(0, 0, W, H);

    if (game.overloadGrace > 0) {
      fxCtx.save();
      fxCtx.font = `800 ${Math.round(22 * dpr)}px "Segoe UI", sans-serif`;
      fxCtx.textAlign = 'center';
      fxCtx.fillStyle = '#ff5c6c';
      fxCtx.strokeStyle = 'rgba(0,0,0,0.85)';
      fxCtx.lineWidth = 5 * dpr;
      const warn = `⚠️ VRAMパンクまで ${(3.0 - game.overloadGrace).toFixed(1)} 秒！ Spaceでスタック軽量化せよ！`;
      fxCtx.strokeText(warn, W / 2, H * 0.24);
      fxCtx.fillText(warn, W / 2, H * 0.24);
      fxCtx.restore();
    }
  }

  // 各パネル（分割表示時は左右／3分割それぞれ）に、ワールド座標に紐づく演出を描く
  for (const rp of rendered) {
    fxCtx.save();
    fxCtx.beginPath();
    fxCtx.rect(rp.pane.x, 0, rp.pane.w, H);
    fxCtx.clip();
    fxCtx.translate(rp.pane.x, 0);
    drawWorldFx(rp.pane.w, H, rp.cam, dpr);
    if (rendered.length > 1) drawPaneLabel(rp, H, dpr);
    fxCtx.restore();
  }
  if (game.mode === 'battle') drawMinimap(dpr);
  // 部屋移動の暗転（0.6秒で明ける）
  if (game.mode === 'battle' && game.roomFadeAt > 0) {
    const a = 1 - (performance.now() - game.roomFadeAt) / 600;
    if (a > 0) {
      fxCtx.save();
      fxCtx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
      fxCtx.fillRect(0, 0, fxCtx.canvas.width, fxCtx.canvas.height);
      fxCtx.restore();
    } else game.roomFadeAt = 0;
  }
  // パネル境界線
  if (rendered.length > 1) {
    fxCtx.save();
    fxCtx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 1; i < rendered.length; i++) fxCtx.fillRect(rendered[i].pane.x - 1 * dpr, 0, 2 * dpr, H);
    fxCtx.restore();
  }

  // 中央のWAVEバナー
  if (banner) {
    const t = banner.life / banner.maxLife;
    const appear = Math.min(1, (1 - t) * 6);
    const alpha = Math.min(1, t * 4) * appear;
    fxCtx.save();
    fxCtx.globalAlpha = alpha;
    fxCtx.textAlign = 'center';
    const y = H * 0.4;
    fxCtx.fillStyle = 'rgba(8,10,16,0.55)';
    fxCtx.fillRect(0, y - 52 * dpr, W, 84 * dpr);
    const scale = 1 + (1 - appear) * 0.6;
    fxCtx.font = `900 ${Math.round(40 * dpr * scale)}px "Segoe UI", "Hiragino Sans", sans-serif`;
    fxCtx.lineWidth = 6 * dpr;
    fxCtx.strokeStyle = 'rgba(0,0,0,0.9)';
    fxCtx.fillStyle = banner.color;
    fxCtx.strokeText(banner.text, W / 2, y);
    fxCtx.fillText(banner.text, W / 2, y);
    fxCtx.font = `700 ${Math.round(15 * dpr)}px "Segoe UI", "Hiragino Sans", sans-serif`;
    fxCtx.lineWidth = 4 * dpr;
    fxCtx.fillStyle = '#ffffff';
    fxCtx.strokeText(banner.sub, W / 2, y + 24 * dpr);
    fxCtx.fillText(banner.sub, W / 2, y + 24 * dpr);
    fxCtx.restore();
  }
}

/** 分割表示の各パネル上部に、方式名とそのパネルの実効メモリ・描画数を表示 */
function drawPaneLabel(rp: RenderedPane, H: number, dpr: number) {
  const { pane, stats } = rp;
  const mb = stats.activeVramBytes / 1048576;
  const raw = Math.max(1e-6, stats.all3dgsVramBytes / 1048576);
  const pct = Math.round((1 - mb / raw) * 100);
  const lines = [
    pane.title,
    `VRAM ${mb.toFixed(1)} MB${pane.override === 'raw3dgs' ? '' : `（-${Math.max(0, pct)}%）`}`,
    stats.activeGaussians > 0
      ? `ガウシアン ${stats.activeGaussians.toLocaleString()} 個`
      : `スライス板 ${stats.activeQuads.toLocaleString()} 枚`,
  ];
  const cx = pane.w / 2;
  const top = H - 118 * dpr;
  fxCtx.save();
  fxCtx.fillStyle = 'rgba(8,10,16,0.72)';
  const bw = Math.min(pane.w - 12 * dpr, 250 * dpr);
  fxCtx.fillRect(cx - bw / 2, top, bw, 64 * dpr);
  fxCtx.fillStyle = pane.color;
  fxCtx.fillRect(cx - bw / 2, top, bw, 3 * dpr);
  fxCtx.textAlign = 'center';
  fxCtx.font = `800 ${Math.round(14 * dpr)}px "Segoe UI", "Hiragino Sans", sans-serif`;
  fxCtx.fillStyle = pane.color;
  fxCtx.fillText(lines[0], cx, top + 21 * dpr);
  fxCtx.font = `700 ${Math.round(12 * dpr)}px Consolas, "Segoe UI", sans-serif`;
  fxCtx.fillStyle = '#ffffff';
  fxCtx.fillText(lines[1], cx, top + 39 * dpr);
  fxCtx.fillStyle = '#aab0c4';
  fxCtx.fillText(lines[2], cx, top + 56 * dpr);
  fxCtx.restore();
}

/** 右上のミニマップ：有限フィールド全体と、自機・敵・ボス・アイテムの位置 */
function drawMinimap(dpr: number) {
  const cv = document.getElementById('minimap') as HTMLCanvasElement | null;
  if (!cv || cv.hidden) return;
  const cssW = cv.clientWidth || 150;
  const size = Math.round(cssW * dpr);
  if (cv.width !== size) { cv.width = size; cv.height = size; }
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const pad = 6 * dpr;
  const S = size - pad * 2;
  // 画面と同じ向き（カメラのヨー回転）で描く。回した正方形が収まるよう √2 で縮める
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const k = S / (FIELD_HALF * 2 * Math.SQRT2);
  const c0 = size / 2;
  const mp = (x: number, z: number): [number, number] => [c0 + (x * cy - z * sy) * k, c0 + (x * sy + z * cy) * k];
  ctx.clearRect(0, 0, size, size);
  const pal = stagePalette();
  const g = pal.grass1;
  const F = FIELD_HALF;
  const corners = [mp(-F, -F), mp(F, -F), mp(F, F), mp(-F, F)];
  ctx.beginPath();
  corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = `rgba(${Math.round(g[0] * 255)},${Math.round(g[1] * 255)},${Math.round(g[2] * 255)},0.6)`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.5 * dpr;
  ctx.stroke();
  // 今見えている範囲（画面に平行な四角）
  const p = game.player;
  {
    const asp = window.innerWidth / Math.max(1, window.innerHeight / Math.sin(cam.pitch));
    const hw = (viewR * asp) / Math.hypot(1, asp), hd = viewR / Math.hypot(1, asp);
    const [vx, vy] = mp(cam.x, cam.z);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1 * dpr;
    ctx.strokeRect(vx - hw * k, vy - hd * k, hw * 2 * k, hd * 2 * k);
  }
  const dot = (x: number, z: number, r: number, col: string) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    const [qx, qy] = mp(x, z);
    ctx.arc(qx, qy, r * dpr, 0, Math.PI * 2);
    ctx.fill();
  };
  // 罠や床（減速・氷・加速板）は描かない。敵・コイン・アイテムだけ
  const ring = (x: number, z: number, r: number, fill: string) => {
    dot(x, z, r + 1, 'rgba(0,0,0,0.75)');
    dot(x, z, r, fill);
  };
  for (const inst of instances) {
    if ((inst as any).isDecor || inst.isPlayer || inst.death || (inst as any).isSatellite) continue;
    if (inst.isStar) {
      if ((inst as any).coin !== undefined) dot(inst.x, inst.z, (inst as any).coin >= 5 ? 2.8 : 2.1, '#ffd84a');
      continue;
    }
    if (inst.isEnemy && !inst.isBoss && inst.aiType !== 'elite') dot(inst.x, inst.z, 2.3, 'rgba(255,110,130,0.9)');
  }
  // 大事なもの（ボス・エリート・宝箱・アイテム）は上に重ねて大きめに
  for (const inst of instances) {
    const item = (inst as any).item as ItemKind | undefined;
    if (inst.isBoss) ring(inst.x, inst.z, 4.5, '#ff3b4e');
    else if (inst.aiType === 'elite') ring(inst.x, inst.z, 3.4, '#ffd166');
    else if ((inst as any).isTreasure) ring(inst.x, inst.z, 3.4, '#ffb547');
    else if (item) ring(inst.x, inst.z, 3, item === 'heal' ? '#ff758f' : item === 'star' ? '#fff27a' : '#5ce1ff');
  }
  if (game.portal) {
    const pc = PORTAL_INFO[game.portal.type].col;
    const pulse = 3.5 + 1.5 * Math.sin(performance.now() * 0.008);
    dot(game.portal.x, game.portal.z, pulse, `rgb(${pc})`);
  }
  if (p) {
    ctx.save();
    const [qx, qy] = mp(p.x, p.z);
    ctx.translate(qx, qy);
    ctx.rotate(Math.atan2(game.vx * sy + game.vz * cy, game.vx * cy - game.vz * sy) || 0);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(5 * dpr, 0); ctx.lineTo(-3.5 * dpr, -3.5 * dpr); ctx.lineTo(-3.5 * dpr, 3.5 * dpr); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

function drawWorldFx(W: number, H: number, renderCam: WorldCamera, dpr: number) {
  const sp = Math.sin(renderCam.pitch);

  // 加速板：流れる矢印（≫）
  if (game.mode === 'battle' && zones.length) {
    const tt = (performance.now() * 0.0018) % 1;
    fxCtx.save();
    fxCtx.lineCap = 'round';
    fxCtx.lineJoin = 'round';
    for (const zn of zones) {
      if (zn.type !== 'boost') continue;
      const [cx, cy] = world.project(zn.x, 0, zn.z, renderCam, W, H);
      if (cx < -60 || cx > W + 60 || cy < -60 || cy > H + 60) continue;
      const dx = Math.cos(zn.dir), dz = Math.sin(zn.dir);
      const px = -dz, pz = dx;
      for (let k = 0; k < 3; k++) {
        const off = (k - 1) * 0.55 + tt * 0.55 - 0.27;
        const bx = zn.x + dx * off, bz = zn.z + dz * off;
        const [ax, ay] = world.project(bx + dx * 0.32, 0.02, bz + dz * 0.32, renderCam, W, H);
        const [lx, ly] = world.project(bx - dx * 0.1 + px * 0.5, 0.02, bz - dz * 0.1 + pz * 0.5, renderCam, W, H);
        const [rx, ry] = world.project(bx - dx * 0.1 - px * 0.5, 0.02, bz - dz * 0.1 - pz * 0.5, renderCam, W, H);
        fxCtx.strokeStyle = `rgba(255,255,255,${(0.35 + 0.55 * (k / 2)).toFixed(2)})`;
        fxCtx.lineWidth = 3.5 * dpr;
        fxCtx.beginPath();
        fxCtx.moveTo(lx, ly); fxCtx.lineTo(ax, ay); fxCtx.lineTo(rx, ry);
        fxCtx.stroke();
      }
    }
    fxCtx.restore();
  }

  // ネオン轍（地面のダメージ床）
  for (const pd of puddles) {
    const [cx, cy] = world.project(pd.x, 0.02, pd.z, renderCam, W, H);
    const a = Math.min(1, pd.life / pd.maxLife * 1.5) * 0.45;
    fxCtx.save();
    fxCtx.fillStyle = `rgba(120,240,255,${a.toFixed(3)})`;
    fxCtx.beginPath();
    fxCtx.ellipse(cx, cy, pd.r * renderCam.ppu, pd.r * renderCam.ppu * sp, 0, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }

  // スパイク装甲の範囲
  if (game.player && game.mode === 'battle' && lv('spikes') > 0) {
    const p = game.player;
    const rr = p.asset.radius * p.scale + 0.85;
    const [cx, cy] = world.project(p.x, 0.03, p.z, renderCam, W, H);
    fxCtx.save();
    fxCtx.strokeStyle = 'rgba(255,181,71,0.75)';
    fxCtx.lineWidth = 2 * dpr;
    fxCtx.setLineDash([5 * dpr, 4 * dpr]);
    fxCtx.lineDashOffset = -performance.now() * 0.02;
    fxCtx.beginPath();
    fxCtx.ellipse(cx, cy, rr * renderCam.ppu, rr * renderCam.ppu * sp, 0, 0, Math.PI * 2);
    fxCtx.stroke();
    fxCtx.restore();
  }

  // 輪切りレーザー＆爆発
  for (const bm of beams) {
    const t = bm.life / bm.maxLife;
    fxCtx.save();
    fxCtx.globalAlpha = Math.max(0, t);
    if (bm.x0 === bm.x1 && bm.z0 === bm.z1) {
      // 爆発（半径 width の閃光）
      const [cx, cy] = world.project(bm.x0, 0.05, bm.z0, renderCam, W, H);
      const r = bm.width * (1.2 - t * 0.2) * renderCam.ppu;
      const g = fxCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,220,0.95)');
      g.addColorStop(0.45, 'rgba(255,140,40,0.7)');
      g.addColorStop(1, 'rgba(255,60,20,0)');
      fxCtx.fillStyle = g;
      fxCtx.beginPath();
      fxCtx.ellipse(cx, cy, r, r * Math.max(0.5, sp), 0, 0, Math.PI * 2);
      fxCtx.fill();
    } else {
      const [ax, ay] = world.project(bm.x0, 0.5, bm.z0, renderCam, W, H);
      const [bx, by] = world.project(bm.x1, 0.5, bm.z1, renderCam, W, H);
      fxCtx.lineCap = 'round';
      fxCtx.shadowColor = bm.color;
      fxCtx.shadowBlur = 14 * dpr;
      fxCtx.strokeStyle = bm.color;
      fxCtx.lineWidth = bm.width * renderCam.ppu * (0.6 + t);
      fxCtx.beginPath(); fxCtx.moveTo(ax, ay); fxCtx.lineTo(bx, by); fxCtx.stroke();
      fxCtx.strokeStyle = '#ffffff';
      fxCtx.lineWidth = bm.width * renderCam.ppu * 0.35;
      fxCtx.beginPath(); fxCtx.moveTo(ax, ay); fxCtx.lineTo(bx, by); fxCtx.stroke();
    }
    fxCtx.restore();
  }

  // ホーミング・スライス弾（回転する輪切り板）
  for (const s of pShots) {
    const [sx, sy] = world.project(s.x, 0.5, s.z, renderCam, W, H);
    const r = 0.2 * renderCam.ppu;
    fxCtx.save();
    fxCtx.translate(sx, sy);
    fxCtx.rotate(performance.now() * 0.02 + s.x);
    fxCtx.fillStyle = 'rgba(92,225,255,0.9)';
    fxCtx.strokeStyle = '#ffffff';
    fxCtx.lineWidth = 1.5 * dpr;
    fxCtx.beginPath();
    fxCtx.moveTo(0, -r); fxCtx.lineTo(r * 0.6, 0); fxCtx.lineTo(0, r); fxCtx.lineTo(-r * 0.6, 0); fxCtx.closePath();
    fxCtx.fill(); fxCtx.stroke();
    fxCtx.restore();
  }

  // 次の部屋への扉（光る渦と柱）
  if (game.mode === 'battle' && game.portal) {
    const pt = game.portal;
    const info = PORTAL_INFO[pt.type];
    const t = performance.now() * 0.003;
    const [cx, cy] = world.project(pt.x, 0.02, pt.z, renderCam, W, H);
    const R = 1.3 * renderCam.ppu;
    const colH = 2.6 * renderCam.ppu;
    fxCtx.save();
    const g = fxCtx.createLinearGradient(cx, cy, cx, cy - colH);
    g.addColorStop(0, `rgba(${info.col},0.5)`);
    g.addColorStop(1, `rgba(${info.col},0)`);
    fxCtx.fillStyle = g;
    fxCtx.fillRect(cx - R * 0.75, cy - colH, R * 1.5, colH);
    fxCtx.shadowColor = `rgb(${info.col})`;
    fxCtx.shadowBlur = 14 * dpr;
    for (let k = 0; k < 3; k++) {
      const rr = R * (0.42 + 0.3 * k + 0.07 * Math.sin(t * 2 + k * 1.7));
      fxCtx.strokeStyle = `rgba(${info.col},${0.95 - 0.25 * k})`;
      fxCtx.lineWidth = (4 - k) * dpr;
      fxCtx.beginPath();
      fxCtx.ellipse(cx, cy, rr, rr * sp, t * (k % 2 ? -1 : 1), 0, Math.PI * 2);
      fxCtx.stroke();
    }
    fxCtx.shadowBlur = 0;
    fxCtx.textAlign = 'center';
    fxCtx.font = `${Math.round(28 * dpr)}px sans-serif`;
    fxCtx.fillText(info.icon, cx, cy - colH * 0.75 + Math.sin(t * 2) * 5 * dpr);
    fxCtx.font = `bold ${Math.round(13 * dpr)}px sans-serif`;
    fxCtx.lineWidth = 3 * dpr;
    fxCtx.strokeStyle = 'rgba(0,0,0,0.85)';
    fxCtx.strokeText(info.label, cx, cy + R * sp + 16 * dpr);
    fxCtx.fillStyle = `rgb(${info.col})`;
    fxCtx.fillText(info.label, cx, cy + R * sp + 16 * dpr);
    // 画面外なら方向の矢印
    const m = 30 * dpr;
    if (!(cx > m && cx < W - m && cy > m && cy < H - m)) {
      const ccx = W / 2, ccy = H / 2;
      const ang = Math.atan2(cy - ccy, cx - ccx);
      const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(Math.cos(ang))), (H / 2 - m) / Math.max(1e-3, Math.abs(Math.sin(ang))));
      fxCtx.translate(ccx + Math.cos(ang) * k, ccy + Math.sin(ang) * k);
      fxCtx.rotate(ang);
      fxCtx.fillStyle = `rgb(${info.col})`;
      fxCtx.strokeStyle = 'rgba(0,0,0,0.8)';
      fxCtx.lineWidth = 2 * dpr;
      fxCtx.beginPath();
      fxCtx.moveTo(14 * dpr, 0); fxCtx.lineTo(-9 * dpr, -10 * dpr); fxCtx.lineTo(-9 * dpr, 10 * dpr); fxCtx.closePath();
      fxCtx.fill(); fxCtx.stroke();
      fxCtx.rotate(-ang);
      fxCtx.font = `${Math.round(16 * dpr)}px sans-serif`;
      fxCtx.fillText(info.icon, -Math.cos(ang) * 22 * dpr, -Math.sin(ang) * 22 * dpr + 6 * dpr);
    }
    fxCtx.restore();
  }

  // 画面外のボス・エリート・宝箱の方向を示す矢印
  if (game.mode === 'battle') {
    for (const inst of instances) {
      const isTreasure = (inst as any).isTreasure;
      const item = (inst as any).item as ItemKind | undefined;
      if (!inst.isBoss && inst.aiType !== 'elite' && !isTreasure && !item) continue;
      const [sx, sy] = world.project(inst.x, 0.5, inst.z, renderCam, W, H);
      const m = 24 * dpr;
      if (sx > m && sx < W - m && sy > m && sy < H - m) {
        // 画面内のアイテムは頭上にアイコンを出して見分けやすく
        if (item) {
          const [ix, iy] = world.project(inst.x, inst.asset.worldHeight * inst.scale + 0.55 + inst.y, inst.z, renderCam, W, H);
          fxCtx.save();
          fxCtx.font = `${Math.round(18 * dpr)}px sans-serif`;
          fxCtx.textAlign = 'center';
          fxCtx.globalAlpha = 0.75 + 0.25 * Math.sin(performance.now() * 0.008);
          fxCtx.fillText(ITEM_INFO[item].icon, ix, iy);
          fxCtx.restore();
        }
        continue;
      }
      const cx = W / 2, cy = H / 2;
      const ang = Math.atan2(sy - cy, sx - cx);
      const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(Math.cos(ang))), (H / 2 - m) / Math.max(1e-3, Math.abs(Math.sin(ang))));
      const ax = cx + Math.cos(ang) * k, ay = cy + Math.sin(ang) * k;
      fxCtx.save();
      fxCtx.translate(ax, ay);
      fxCtx.rotate(ang);
      fxCtx.fillStyle = inst.isBoss ? '#ff5c6c' : item === 'heal' ? '#ff758f' : item === 'magnet' ? '#5ce1ff' : '#ffd166';
      fxCtx.strokeStyle = 'rgba(0,0,0,0.8)';
      fxCtx.lineWidth = 2 * dpr;
      fxCtx.beginPath();
      fxCtx.moveTo(12 * dpr, 0); fxCtx.lineTo(-8 * dpr, -9 * dpr); fxCtx.lineTo(-8 * dpr, 9 * dpr); fxCtx.closePath();
      fxCtx.fill(); fxCtx.stroke();
      fxCtx.rotate(-ang);
      fxCtx.font = `${Math.round(14 * dpr)}px sans-serif`;
      fxCtx.textAlign = 'center';
      fxCtx.fillText(inst.isBoss ? '💀' : isTreasure ? '🎁' : item ? ITEM_INFO[item].icon : '👑', -Math.cos(ang) * 20 * dpr, -Math.sin(ang) * 20 * dpr + 5 * dpr);
      fxCtx.restore();
    }
  }

  // ボスの衝撃波リング（地面）
  for (const hz of hazards) {
    const [cx, cy] = world.project(hz.x, 0.02, hz.z, renderCam, W, H);
    fxCtx.save();
    fxCtx.strokeStyle = 'rgba(255,60,80,0.9)';
    fxCtx.lineWidth = 6 * dpr;
    fxCtx.shadowColor = '#ff3050';
    fxCtx.shadowBlur = 12 * dpr;
    fxCtx.beginPath();
    fxCtx.ellipse(cx, cy, hz.r * renderCam.ppu, hz.r * renderCam.ppu * sp, 0, 0, Math.PI * 2);
    fxCtx.stroke();
    fxCtx.restore();
  }

  // 狙撃目玉の照準線（撃つ直前ほど濃く）
  for (const inst of instances) {
    const aim = (inst as any).aim as { x: number; z: number; t: number } | undefined;
    if (!aim || !inst.isEnemy) continue;
    const [ax, ay] = world.project(inst.x, 0.5, inst.z, renderCam, W, H);
    const dx = aim.x - inst.x, dz = aim.z - inst.z, d = Math.hypot(dx, dz) || 1;
    const [bx, by] = world.project(inst.x + (dx / d) * 26, 0.5, inst.z + (dz / d) * 26, renderCam, W, H);
    fxCtx.save();
    fxCtx.strokeStyle = `rgba(255,40,60,${0.35 + 0.6 * (1 - aim.t / 0.9)})`;
    fxCtx.lineWidth = (1.5 + 2.5 * (1 - aim.t / 0.9)) * dpr;
    fxCtx.setLineDash([10 * dpr, 6 * dpr]);
    fxCtx.beginPath(); fxCtx.moveTo(ax, ay); fxCtx.lineTo(bx, by); fxCtx.stroke();
    fxCtx.restore();
  }

  // 敵の3DGS弾（赤紫のぼんやりした光球＋地面の影）。地雷は地面に置かれた点滅する円
  for (const pr of projectiles) {
    if (pr.kind === 'mine') {
      const [mx, my] = world.project(pr.x, 0.02, pr.z, renderCam, W, H);
      const rr = 0.42 * renderCam.ppu;
      const blink = 0.5 + 0.5 * Math.sin(performance.now() * 0.012 + pr.x);
      fxCtx.save();
      fxCtx.fillStyle = 'rgba(40,30,30,0.85)';
      fxCtx.strokeStyle = `rgba(255,120,40,${0.5 + 0.5 * blink})`;
      fxCtx.lineWidth = 2.5 * dpr;
      fxCtx.beginPath(); fxCtx.ellipse(mx, my, rr, rr * sp, 0, 0, Math.PI * 2); fxCtx.fill(); fxCtx.stroke();
      fxCtx.fillStyle = `rgba(255,80,40,${0.4 + 0.6 * blink})`;
      fxCtx.beginPath(); fxCtx.arc(mx, my - 2 * dpr, rr * 0.28, 0, Math.PI * 2); fxCtx.fill();
      fxCtx.restore();
      continue;
    }
    if (pr.kind === 'lava') {
      // 溶岩だまり（消える前に薄くなる）
      const [mx, my] = world.project(pr.x, 0.02, pr.z, renderCam, W, H);
      const rr = 0.5 * renderCam.ppu, a = Math.min(1, pr.life / 0.6);
      const fl = 0.75 + 0.25 * Math.sin(performance.now() * 0.01 + pr.x * 3);
      fxCtx.save();
      fxCtx.fillStyle = `rgba(255,${Math.round(90 * fl)},20,${(0.55 * a).toFixed(2)})`;
      fxCtx.beginPath(); fxCtx.ellipse(mx, my, rr, rr * sp, 0, 0, Math.PI * 2); fxCtx.fill();
      fxCtx.fillStyle = `rgba(255,210,80,${(0.5 * a * fl).toFixed(2)})`;
      fxCtx.beginPath(); fxCtx.ellipse(mx, my, rr * 0.5, rr * 0.5 * sp, 0, 0, Math.PI * 2); fxCtx.fill();
      fxCtx.restore();
      continue;
    }
    if (pr.kind === 'root' || pr.kind === 'lob' || pr.kind === 'drill') {
      // 予告円：だんだん塗りつぶされる。カボチャ爆弾は放物線で飛んでくる
      const [mx, my] = world.project(pr.x, 0.02, pr.z, renderCam, W, H);
      const R = pr.kind === 'lob' ? 1.25 : pr.kind === 'drill' ? 0.95 : 1.1;
      const rr = R * renderCam.ppu, t = 1 - Math.max(0, pr.life) / (pr.max ?? 1);
      const col = pr.kind === 'root' ? '120,220,110' : pr.kind === 'lob' ? '255,120,40' : '200,150,90';
      fxCtx.save();
      fxCtx.strokeStyle = `rgba(${col},0.9)`;
      fxCtx.lineWidth = 2.5 * dpr;
      fxCtx.beginPath(); fxCtx.ellipse(mx, my, rr, rr * sp, 0, 0, Math.PI * 2); fxCtx.stroke();
      fxCtx.fillStyle = `rgba(${col},${(0.1 + 0.3 * t).toFixed(2)})`;
      fxCtx.beginPath(); fxCtx.ellipse(mx, my, rr * t, rr * t * sp, 0, 0, Math.PI * 2); fxCtx.fill();
      if (pr.kind === 'lob' && pr.ox !== undefined && pr.oz !== undefined) {
        const bx = pr.ox + (pr.x - pr.ox) * t, bz = pr.oz + (pr.z - pr.oz) * t, by = 0.5 + 4.2 * t * (1 - t);
        const [qx, qy] = world.project(bx, by, bz, renderCam, W, H);
        fxCtx.fillStyle = '#ff8a1f'; fxCtx.strokeStyle = '#5a2a05'; fxCtx.lineWidth = 2 * dpr;
        fxCtx.beginPath(); fxCtx.arc(qx, qy, 0.2 * renderCam.ppu, 0, Math.PI * 2); fxCtx.fill(); fxCtx.stroke();
        fxCtx.fillStyle = '#ffe14a';
        fxCtx.beginPath(); fxCtx.arc(qx + 0.08 * renderCam.ppu, qy - 0.22 * renderCam.ppu, 0.06 * renderCam.ppu, 0, Math.PI * 2); fxCtx.fill();
      }
      fxCtx.restore();
      continue;
    }
    if (pr.kind === 'strike') {
      // 落雷の予告円（だんだん塗りつぶされ、最後に稲妻）
      const [mx, my] = world.project(pr.x, 0.02, pr.z, renderCam, W, H);
      const rr = 1.15 * renderCam.ppu, t = 1 - Math.max(0, pr.life);
      fxCtx.save();
      fxCtx.strokeStyle = 'rgba(255,230,80,0.9)';
      fxCtx.lineWidth = 2.5 * dpr;
      fxCtx.beginPath(); fxCtx.ellipse(mx, my, rr, rr * sp, 0, 0, Math.PI * 2); fxCtx.stroke();
      fxCtx.fillStyle = `rgba(255,220,60,${(0.12 + 0.3 * t).toFixed(2)})`;
      fxCtx.beginPath(); fxCtx.ellipse(mx, my, rr * t, rr * t * sp, 0, 0, Math.PI * 2); fxCtx.fill();
      if (pr.life < 0.12) {
        const [tx, ty] = world.project(pr.x, 6, pr.z, renderCam, W, H);
        fxCtx.strokeStyle = 'rgba(255,255,200,0.95)';
        fxCtx.lineWidth = 5 * dpr;
        fxCtx.shadowColor = '#ffe14a'; fxCtx.shadowBlur = 16 * dpr;
        fxCtx.beginPath(); fxCtx.moveTo(tx, ty);
        for (let k = 1; k <= 5; k++) fxCtx.lineTo(tx + (mx - tx) * k / 5 + (k < 5 ? (Math.random() - 0.5) * 24 * dpr : 0), ty + (my - ty) * k / 5);
        fxCtx.stroke();
      }
      fxCtx.restore();
      continue;
    }
    const [gx, gy] = world.project(pr.x, 0, pr.z, renderCam, W, H);
    const [sx, sy] = world.project(pr.x, 0.45, pr.z, renderCam, W, H);
    const r = 0.22 * renderCam.ppu;
    fxCtx.save();
    fxCtx.fillStyle = 'rgba(0,0,0,0.3)';
    fxCtx.beginPath();
    fxCtx.ellipse(gx, gy, r, r * sp, 0, 0, Math.PI * 2);
    fxCtx.fill();
    const g = fxCtx.createRadialGradient(sx, sy, 0, sx, sy, r * 1.6);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    const col = pr.kind === 'snipe' ? '255,50,60' : pr.kind === 'fire' ? '255,140,30' : pr.kind === 'ink' ? '70,40,110' : '230,90,255';
    g.addColorStop(0.35, `rgba(${col},0.85)`);
    g.addColorStop(1, `rgba(${col},0)`);
    fxCtx.fillStyle = g;
    fxCtx.beginPath();
    fxCtx.arc(sx, sy, r * 1.6, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }

  // 変換の瞬間：輪切りの面が上下に弾けて広がる演出
  for (const sb of sliceBursts) {
    const t = 1 - sb.life / sb.maxLife; // 0→1
    const N = 9;
    fxCtx.save();
    fxCtx.strokeStyle = sb.color;
    fxCtx.lineWidth = 2 * dpr;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      const y = sb.h * u * (1 + t * 0.9);
      const rr = sb.r * (1 + t * 0.7);
      const [cx, cy] = world.project(sb.x, y, sb.z, renderCam, W, H);
      fxCtx.globalAlpha = (1 - t) * (0.35 + 0.65 * u);
      fxCtx.beginPath();
      fxCtx.ellipse(cx, cy, rr * renderCam.ppu, rr * renderCam.ppu * sp, 0, 0, Math.PI * 2);
      fxCtx.stroke();
    }
    if (t < 0.85) {
      const [lx, ly] = world.project(sb.x, sb.h * (1.2 + t * 0.9), sb.z, renderCam, W, H);
      fxCtx.globalAlpha = 1 - t;
      fxCtx.font = `800 ${Math.round(11 * dpr)}px Consolas, "Segoe UI", sans-serif`;
      fxCtx.textAlign = 'center';
      fxCtx.lineWidth = 3 * dpr;
      fxCtx.strokeStyle = 'rgba(0,0,0,0.85)';
      fxCtx.strokeText(sb.label, lx, ly);
      fxCtx.fillStyle = sb.color;
      fxCtx.fillText(sb.label, lx, ly);
    }
    fxCtx.restore();
  }

  // プレイヤー足元のドリフトチャージゲージ円弧
  if (game.player && game.driftCharge > 0.08 && game.mode !== 'diorama') {
    const [px, py] = world.project(game.player.x, 0.05, game.player.z, renderCam, W, H);
    const rad = 32 * dpr;
    const ratio = Math.min(1, game.driftCharge / 1.1);
    fxCtx.save();
    fxCtx.lineWidth = 4 * dpr;
    fxCtx.strokeStyle = game.driftCharge > 0.9 ? '#5ce1ff' : '#ffb547';
    fxCtx.beginPath();
    fxCtx.arc(px, py, rad, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
    fxCtx.stroke();
    fxCtx.restore();
  }

  // 巨大ボスの頭上HP＆ドット化率バー
  for (const inst of instances) {
    if (!inst.isBoss || inst.hp === undefined || inst.maxHp === undefined) continue;
    const [sx, sy] = world.project(inst.x, inst.asset.worldHeight * inst.scale + 0.45, inst.z, renderCam, W, H);
    const bw = 150 * dpr, bh = 9 * dpr;
    const x0 = sx - bw / 2, y0 = sy - bh / 2;
    const hpRatio = Math.max(0, inst.hp / inst.maxHp);
    const pixPct = Math.round((1 - hpRatio) * 100);

    fxCtx.save();
    fxCtx.fillStyle = 'rgba(10,12,18,0.85)';
    fxCtx.fillRect(x0 - 2 * dpr, y0 - 2 * dpr, bw + 4 * dpr, bh + 4 * dpr);
    fxCtx.fillStyle = '#ff4d5e';
    fxCtx.fillRect(x0, y0, bw * hpRatio, bh);

    fxCtx.font = `700 ${Math.round(11.5 * dpr)}px "Segoe UI", sans-serif`;
    fxCtx.textAlign = 'center';
    fxCtx.lineWidth = 3.5 * dpr;
    fxCtx.strokeStyle = 'rgba(0,0,0,0.85)';
    fxCtx.fillStyle = '#ffd166';
    const label = `${BOSS_NAMES[inst.kind] ?? 'BOSS'}（スタック化 ${pixPct}%）`;
    fxCtx.strokeText(label, sx, y0 - 5 * dpr);
    fxCtx.fillText(label, sx, y0 - 5 * dpr);
    fxCtx.restore();
  }

  // フローティング文字ポップアップ（-X.XX MB 軽量化! / SMASH! / COMBO!）
  for (const pp of popups) {
    const [sx, sy] = world.project(pp.x, pp.y, pp.z, renderCam, W, H);
    const alpha = Math.max(0, Math.min(1, (pp.life / pp.maxLife) * 1.4));
    fxCtx.save();
    fxCtx.globalAlpha = alpha;
    fxCtx.font = `800 ${Math.round(14 * pp.scale * dpr)}px "Segoe UI", "Hiragino Sans", sans-serif`;
    fxCtx.textAlign = 'center';
    fxCtx.lineWidth = 4 * dpr;
    fxCtx.strokeStyle = 'rgba(8, 10, 16, 0.88)';
    fxCtx.fillStyle = pp.color;
    fxCtx.strokeText(pp.text, sx, sy);
    fxCtx.fillText(pp.text, sx, sy);
    fxCtx.restore();
  }
}

// ---------------- 完全ループ MP4 ショーケース録画（10秒・60fps・メモリ比較テロップ入り） ----------------
async function recordShowcaseLoop() {
  if (game.recording) { game.recCancel = true; return; }
  if (typeof VideoEncoder === 'undefined') {
    toast('MP4録画には Chrome または Edge（最新版）をお使いください', true, 6000);
    return;
  }
  const W = 1080, H = 1080, FPS = 60, DUR = 10, TOTAL = DUR * FPS;
  let codec: string | null = null;
  for (const c of ['avc1.640033', 'avc1.640032', 'avc1.64002a', 'avc1.4d0033', 'avc1.4d0032']) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec: c, width: W, height: H, bitrate: 12_000_000, framerate: FPS });
      if (r.supported) { codec = c; break; }
    } catch { /* 次を試す */ }
  }
  if (!codec) { toast('H.264 エンコーダに対応していません', true); return; }

  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  game.recording = true;
  game.recCancel = false;
  const recBtn = $<HTMLButtonElement>('btn-rec');
  recBtn.textContent = '⏹️ 録画中止';

  const savedCam = { ...cam };
  const savedMorphs = instances.map((x) => ({ m: x.morph, mt: x.morphTarget, x: x.x, z: x.z, h: x.heading }));
  waves.length = 0;

  const comp = document.createElement('canvas');
  comp.width = W; comp.height = H;
  const ctx = comp.getContext('2d')!;

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    fastStart: 'in-memory',
  });
  let encodeErr: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encodeErr = e as Error; },
  });
  encoder.configure({ codec, width: W, height: H, bitrate: 12_000_000, framerate: FPS });

  const yieldFrame = () => new Promise<void>((r) => {
    const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0);
  });

  try {
    canvas.width = W; canvas.height = H;
    for (let i = 0; i < TOTAL; i++) {
      if (game.recCancel) throw new Error('cancel');
      if (encodeErr) throw encodeErr;
      const t = i / FPS;
      const u = t / DUR;

      cam.x = 0; cam.z = 0;
      cam.yaw = savedCam.yaw + u * Math.PI * 2;
      cam.ppu = 50 * zoomMul;

      if (game.player) {
        const ang = -u * Math.PI * 2 + Math.PI / 2;
        const R = 4.95;
        game.player.x = Math.cos(ang) * R;
        game.player.z = Math.sin(ang) * R;
        const vx = Math.sin(ang), vz = -Math.cos(ang);
        game.player.heading = Math.atan2(-vx, vz);
        game.player.y = 0;
        game.player.leanX = Math.cos(ang) * 0.14;
        game.player.leanZ = Math.sin(ang) * 0.14;
      }

      waves.length = 0;
      const waveDur = 1.6;
      if (t >= 1.0 && t <= 1.0 + waveDur) {
        waves.push({ x: 0, z: 0, radius: ((t - 1.0) / waveDur) * 11, maxRadius: 11, speed: 0, toPixel: true, hitIds: new Set(), damage: 0, knockback: 0 });
      } else if (t >= 6.0 && t <= 6.0 + waveDur) {
        waves.push({ x: 0, z: 0, radius: ((t - 6.0) / waveDur) * 11, maxRadius: 11, speed: 0, toPixel: false, hitIds: new Set(), damage: 0, knockback: 0 });
      }

      for (const inst of instances) {
        if (inst.isPlayer) { inst.morph = 1; continue; }
        const dist = Math.hypot(inst.x, inst.z);
        const tHit1 = 1.0 + (dist / 11) * waveDur;
        const tHit2 = 6.0 + (dist / 11) * waveDur;
        let m = 0;
        if (t >= tHit1 && t < tHit2) m = Math.min(1, (t - tHit1) / 0.8);
        else if (t >= tHit2) m = Math.max(0, 1 - (t - tHit2) / 0.8);
        inst.morph = m;
      }

      const th = THEMES[game.theme] ?? THEMES.auto;
      const st = world.render({
        width: W, height: H, cam, instances, waves, particles: [],
        explodeMul: game.explodeMul, outline: game.outline,
        themeBg: th.bg, islandPalette: th.island,
      });

      ctx.drawImage(canvas, 0, 0, W, H);
      ctx.save();
      ctx.font = '700 36px "Segoe UI", "Hiragino Sans", "Yu Gothic UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.fillStyle = '#ffffff';
      const targetLabel = game.targetStyle === 'gstack'
        ? 'ガウシアン・スタック（滑らか＆事前ソート）'
        : '2.5D スプライトスタック（超軽量画像スライス）';
      const caption = t < 1.2 || t > 7.2
        ? '実物3DGSスキャン群の箱庭'
        : t < 2.6
        ? '⚡ スキャン波で輪切りスタック化！'
        : targetLabel;
      ctx.strokeText(caption, W / 2, 52);
      ctx.fillText(caption, W / 2, 52);

      // デモ用の実効メモリ比較バッジも動画下部に焼き込む
      const nowMB = st.activeVramBytes / 1048576;
      const rawMB = Math.max(0.01, st.all3dgsVramBytes / 1048576);
      const savedPct = Math.max(0, Math.round((1 - nowMB / rawMB) * 100));
      const memBadge = `実効VRAM: ${nowMB.toFixed(1)} MB / 全3DGS換算 ${rawMB.toFixed(1)} MB（-${savedPct}% 削減）`;
      ctx.font = '700 24px Consolas, "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.lineWidth = 5;
      ctx.strokeText(memBadge, 28, H - 36);
      ctx.fillStyle = savedPct >= 50 ? '#4ade80' : '#ffb547';
      ctx.fillText(memBadge, 28, H - 36);

      ctx.font = '700 22px "Segoe UI", "Hiragino Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.strokeText('Splat Stack World', W - 28, H - 36);
      ctx.fillStyle = '#5ce1ff';
      ctx.fillText('Splat Stack World', W - 28, H - 36);
      ctx.restore();

      const vf = new VideoFrame(comp, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(vf, { keyFrame: i % (FPS * 2) === 0 });
      vf.close();
      while (encoder.encodeQueueSize > 6) await yieldFrame();
      if (i % 12 === 0) {
        recBtn.textContent = `⏹️ ${Math.round((i / TOTAL) * 100)}%`;
        await yieldFrame();
      }
    }

    await encoder.flush();
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `splat_stack_world_${game.theme}_loop.mp4`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast(`メモリ比較入り完全ループMP4動画を保存しました！（${(blob.size / 1048576).toFixed(1)} MB）`, false, 6000);
  } catch (e) {
    if ((e as Error).message === 'cancel') toast('録画を中止しました');
    else toast('録画エラー：' + (e as Error).message, true, 6000);
  } finally {
    try { if (encoder.state !== 'closed') encoder.close(); } catch { /* ignore */ }
    Object.assign(cam, savedCam);
    instances.forEach((inst, idx) => {
      const s = savedMorphs[idx];
      if (!s) return;
      inst.morph = s.m; inst.morphTarget = s.mt;
      inst.x = s.x; inst.z = s.z; inst.heading = s.h;
      inst.leanX = 0; inst.leanZ = 0;
    });
    waves.length = 0;
    game.recording = false;
    recBtn.textContent = '🎥 ループ録画';
  }
}
$('btn-rec').onclick = () => void recordShowcaseLoop();

// ---------------- メイン描画ループ ＆ 起動処理 ----------------
let lastTime = performance.now();
function loop() {
  requestAnimationFrame(loop);
  frame();
}
/** 1フレーム分の更新と描画（デバッグ用の手動送りからも呼ぶ） */
function frame() {
  if (game.recording) return;

  const now = performance.now();
  checkStuckKeys(now);
  const rawDt = (now - lastTime) / 1000;
  const dt = Math.min(0.05, rawDt);
  lastTime = now;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

  const minSide = Math.min(w, h);
  cam.ppu = (minSide / 19.5) * zoomMul;
  {
    // 画面の隅までの地面上の距離（敵はこの外側から湧く）
    const sp = Math.max(0.25, Math.sin(cam.pitch));
    const halfW = w / 2 / cam.ppu;
    const halfD = (0.53 * h) / (cam.ppu * sp);
    viewR = Math.max(9, Math.min(28, Math.hypot(halfW, halfD)));
  }

  // ボス撃破直後はスローモーション
  stepWorld(now < game.slowUntil ? dt * 0.3 : dt);
  if (game.mode === 'sandbox') stepDemo(dt);
  updateBgm();

  // スクリーンシェイクを反映した描画用カメラ
  const renderCam: WorldCamera = {
    ...cam,
    x: cam.x + (Math.random() - 0.5) * game.shakeAmp,
    z: cam.z + (Math.random() - 0.5) * game.shakeAmp,
  };

  const th = THEMES[game.theme] ?? THEMES.auto;
  // 基本はスプライトスタック：分割表示でも左端は常に ③ スプライトスタック
  const pane = (x: number, pw: number, st: RenderStyle): Pane =>
    ({ x, w: pw, override: st, title: STYLE_INFO[st].title, color: STYLE_INFO[st].color });
  const panes: Pane[] = game.viewMode === 'split3'
    ? (() => {
        const w1 = Math.floor(w / 3);
        const w2 = Math.floor(w / 3);
        return [pane(0, w1, 'stack'), pane(w1, w2, 'gstack'), pane(w1 + w2, w - w1 - w2, 'raw3dgs')];
      })()
    : game.viewMode === 'split2'
    ? (() => {
        const w1 = Math.floor(w / 2);
        return [pane(0, w1, 'stack'), pane(w1, w - w1, game.compareStyle)];
      })()
    : [pane(0, w, game.singleStyle)];

  const rendered: RenderedPane[] = [];
  const battle = game.mode === 'battle';
  const common = {
    instances, waves, particles,
    explodeMul: game.explodeMul * burstFactor(now), outline: game.outline,
    themeBg: th.bg, islandPalette: battle ? stagePalette() : th.island, fieldHalf: FIELD_HALF,
    manageTiming: false, ground: (battle ? 'field' : 'island') as 'field' | 'island',
    groundTint: battle && zones.length ? groundTint : undefined,
  };
  world.beginFrameTiming();
  if (game.mode === 'sandbox' && game.wipe) {
    // 境目ドラッグ比較：同じカメラで、左を①元の3DGS・右を③スプライトスタックで描く
    const sx = Math.round(w * game.wipeX);
    const paneCam: WorldCamera = { ...renderCam, ppu: (Math.min(w, h) / 19.5) * zoomMul };
    const a = world.render({ ...common, width: w, height: h, cam: paneCam, viewportX: 0, styleOverride: 'raw3dgs', scissorX: [0, Math.max(1, sx)] });
    const b = world.render({ ...common, width: w, height: h, cam: paneCam, viewportX: 0, styleOverride: 'stack', scissorX: [sx, Math.max(1, w - sx)] });
    wipeStats = [a, b];
    rendered.push({ pane: pane(0, w, 'stack'), cam: paneCam, stats: b });
  } else {
    wipeStats = null;
    for (const pane of panes) {
      const paneMin = panes.length === 1 ? Math.min(pane.w, h) : Math.min(pane.w * 1.18, h);
      const paneCam: WorldCamera = { ...renderCam, ppu: (paneMin / 19.5) * zoomMul };
      const st = world.render({ ...common, width: pane.w, height: h, cam: paneCam, viewportX: pane.x, styleOverride: pane.override });
      rendered.push({ pane, cam: paneCam, stats: st });
    }
  }
  world.endFrameTiming();
  if (game.mode === 'sandbox') stepBench(rawDt, rendered[rendered.length - 1].stats);

  updatePerfHud(rawDt, rendered[rendered.length - 1].stats);

  // バトル中の未圧縮3DGSメモリ負荷チェック
  let enemyUncompressedBytes = 0;
  if (game.mode === 'battle') {
    for (const inst of instances) {
      if (!inst.isEnemy) continue;
      const densityMul = inst.isBoss ? 2.5 : 1.0;
      enemyUncompressedBytes += inst.asset.splatGpuBytes * densityMul * (1 - inst.morph);
    }
    updateBattleHud(enemyUncompressedBytes);

    const limitBytes = game.overloadLimitMB * 1048576;
    if (!game.battleOver && !game.pausedForModal) {
      if (enemyUncompressedBytes >= limitBytes) {
        game.overloadGrace += dt;
        if (game.overloadGrace >= 3.0) {
          endBattle('💥 GPU MEMORY OVERFLOW!（未圧縮3DGS過多）');
        }
      } else {
        game.overloadGrace = Math.max(0, game.overloadGrace - dt * 1.5);
      }
    }
  }

  const loadRatio = enemyUncompressedBytes / (game.overloadLimitMB * 1048576);
  drawFxOverlay(w, h, rendered, loadRatio);
  drawExtraOverlay(w, h, dpr, rendered[rendered.length - 1].stats);
}

/** ボス撃破の輪切り分解：層のすき間が一瞬ぐっと開いて戻る（1.8秒） */
function burstFactor(now: number) {
  if (!game.burstAt) return 1;
  const t = (now - game.burstAt) / 1800;
  if (t >= 1) { game.burstAt = 0; return 1; }
  return 1 + 1.6 * Math.sin(Math.PI * t);
}

/** 画面に重ねる追加表示：ボス撃破の字幕、性能比較の大きな数値・境目・デモ字幕・計測結果 */
function drawExtraOverlay(W: number, H: number, dpr: number, stats: WorldRenderStats) {
  const ctx = fxCtx;
  const now = performance.now();
  const box = (x: number, y: number, w: number, h: number, alpha = 0.72) => {
    ctx.fillStyle = `rgba(8,10,18,${alpha})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10 * dpr);
    ctx.fill();
  };
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // バトル：ボス撃破の字幕
  if (game.mode === 'battle' && game.caption && now < game.caption.until) {
    const c = game.caption;
    const a = Math.min(1, (c.until - now) / 500);
    ctx.globalAlpha = a;
    ctx.font = `bold ${Math.round(13 * dpr)}px sans-serif`;
    const w = Math.max(ctx.measureText(c.sub).width, 200 * dpr) + 36 * dpr;
    const y = H * 0.36;
    box(W / 2 - w / 2, y - 30 * dpr, w, 58 * dpr);
    ctx.fillStyle = '#5ce1ff';
    ctx.font = `bold ${Math.round(20 * dpr)}px sans-serif`;
    ctx.fillText(c.text, W / 2, y - 10 * dpr);
    ctx.fillStyle = '#e6e9f2';
    ctx.font = `${Math.round(13 * dpr)}px sans-serif`;
    ctx.fillText(c.sub, W / 2, y + 15 * dpr);
    ctx.globalAlpha = 1;
  }

  if (game.mode === 'sandbox') {
    const mb = (b: number) => (b / 1048576).toFixed(1);
    if (game.wipe && wipeStats) {
      // 境目の線とつまみ、左右のラベル
      const sx = W * game.wipeX;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(sx - 1.5 * dpr, 0, 3 * dpr, H);
      ctx.beginPath();
      ctx.arc(sx, H / 2, 17 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.font = `bold ${Math.round(15 * dpr)}px sans-serif`;
      ctx.fillText('↔', sx, H / 2 + 1 * dpr);
      const lab = (x: number, title: string, col: string, st: WorldRenderStats) => {
        const t2 = `VRAM ${mb(st.activeVramBytes)} MB ／ ガウシアン ${st.activeGaussians.toLocaleString()} 個 ／ 板 ${st.activeQuads.toLocaleString()} 枚`;
        ctx.font = `${Math.round(11 * dpr)}px sans-serif`;
        const w = Math.max(ctx.measureText(t2).width, 120 * dpr) + 24 * dpr;
        const bx = Math.max(6 * dpr, Math.min(W - w - 6 * dpr, x - w / 2));
        box(bx, H * 0.22, w, 46 * dpr);
        ctx.fillStyle = col;
        ctx.font = `bold ${Math.round(14 * dpr)}px sans-serif`;
        ctx.fillText(title, bx + w / 2, H * 0.22 + 15 * dpr);
        ctx.fillStyle = '#e6e9f2';
        ctx.font = `${Math.round(11 * dpr)}px sans-serif`;
        ctx.fillText(t2, bx + w / 2, H * 0.22 + 33 * dpr);
      };
      lab(sx / 2, '🌫️ ① 元の3DGS', STYLE_INFO.raw3dgs.color, wipeStats[0]);
      lab(sx + (W - sx) / 2, '🧱 ③ スプライトスタック', STYLE_INFO.stack.color, wipeStats[1]);
    } else if (game.viewMode === 'single') {
      // 大きな数値：いまの方式・FPS・メモリ（3DGSのままだったら）
      const st = game.singleStyle;
      const raw = stats.all3dgsVramBytes;
      const save = raw > 0 ? Math.round((1 - stats.activeVramBytes / raw) * 100) : 0;
      const line = `${perfFps.toFixed(0)} fps　｜　VRAM ${mb(stats.activeVramBytes)} MB${st !== 'raw3dgs' ? `（3DGSのままなら ${mb(raw)} MB → -${save}%）` : ''}`;
      ctx.font = `bold ${Math.round(17 * dpr)}px sans-serif`;
      const w = Math.max(ctx.measureText(line).width, 260 * dpr) + 40 * dpr;
      const y = 100 * dpr;
      box(W / 2 - w / 2, y, w, 60 * dpr);
      ctx.fillStyle = STYLE_INFO[st].color;
      ctx.font = `bold ${Math.round(15 * dpr)}px sans-serif`;
      ctx.fillText(STYLE_INFO[st].title + (bench ? `　計測中 ${bench.idx + 1}/3` : ''), W / 2, y + 18 * dpr);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(17 * dpr)}px sans-serif`;
      ctx.fillText(line, W / 2, y + 42 * dpr);
    }

    // デモの字幕
    if (game.demo) {
      const stp = DEMO_STEPS[game.demo.i];
      ctx.font = `bold ${Math.round(16 * dpr)}px sans-serif`;
      const w = Math.min(W - 20 * dpr, ctx.measureText(stp.cap).width + 48 * dpr);
      const y = H - 120 * dpr;
      box(W / 2 - w / 2, y - 24 * dpr, w, 48 * dpr, 0.8);
      ctx.fillStyle = '#ffd166';
      ctx.font = `${Math.round(11 * dpr)}px sans-serif`;
      ctx.fillText(`🎬 デモ ${game.demo.i + 1} / ${DEMO_STEPS.length}`, W / 2, y - 12 * dpr);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(16 * dpr)}px sans-serif`;
      ctx.fillText(stp.cap, W / 2, y + 8 * dpr, W - 40 * dpr);
      // 進み具合
      ctx.fillStyle = 'rgba(255,209,102,0.85)';
      ctx.fillRect(W / 2 - w / 2 + 12 * dpr, y + 20 * dpr, (w - 24 * dpr) * Math.min(1, game.demo.t / stp.dur), 2 * dpr);
    }

    // 負荷テストの結果
    if (benchResult && now < benchResult.until) {
      const rows = benchResult.rows;
      const maxFps = Math.max(1, ...rows.map((r) => r.fps));
      const maxMb = Math.max(0.01, ...rows.map((r) => r.mb));
      const w = Math.min(W - 20 * dpr, 520 * dpr), h = 58 * dpr + rows.length * 44 * dpr;
      const x0 = W / 2 - w / 2, y0 = H / 2 - h / 2;
      box(x0, y0, w, h, 0.88);
      ctx.fillStyle = '#ffb547';
      ctx.font = `bold ${Math.round(16 * dpr)}px sans-serif`;
      ctx.fillText(`🔥 負荷テスト結果（${BENCH_N}個）`, W / 2, y0 + 22 * dpr);
      ctx.textAlign = 'left';
      rows.forEach((r, i) => {
        const y = y0 + 50 * dpr + i * 44 * dpr;
        const info = STYLE_INFO[r.st];
        ctx.fillStyle = info.color;
        ctx.font = `bold ${Math.round(12.5 * dpr)}px sans-serif`;
        ctx.fillText(info.title, x0 + 14 * dpr, y);
        const bx = x0 + 160 * dpr, bw = w - 270 * dpr;
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(bx, y - 12 * dpr, bw, 9 * dpr);
        ctx.fillRect(bx, y + 3 * dpr, bw, 9 * dpr);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(bx, y - 12 * dpr, bw * (r.fps / maxFps), 9 * dpr);
        ctx.fillStyle = info.color;
        ctx.fillRect(bx, y + 3 * dpr, bw * (r.mb / maxMb), 9 * dpr);
        ctx.fillStyle = '#e6e9f2';
        ctx.font = `${Math.round(11 * dpr)}px Consolas, monospace`;
        ctx.fillText(`${r.fps.toFixed(0)} fps`, bx + bw + 8 * dpr, y - 7 * dpr);
        ctx.fillText(`${r.mb.toFixed(1)} MB`, bx + bw + 8 * dpr, y + 8 * dpr);
      });
      ctx.textAlign = 'center';
    }
  }
  ctx.restore();
}

(async function boot() {
  const loaded = await loadBuiltinWorldAssets(world, game.theme, (lbl, p) => {
    $('loader-label').textContent = lbl;
    $('loader-fill').style.width = `${Math.round(p * 100)}%`;
  });
  Object.assign(assets, loaded);
  $('loading-overlay').hidden = true;
  syncStyleSelect();
  setPlayMode('battle');
  requestAnimationFrame(loop);
})();

// 開発サーバー（npm run dev）のときだけ、動作確認用に内部状態を触れるようにする（本番ビルドには入らない）
if (import.meta.env.DEV) {
  Object.assign(window as unknown as Record<string, unknown>, {
    __dbg: { game, meta, instances, zones, gainExp, openPortalConfirm, clearWave, enterPortal, beginWave, openMetaModal, hurtPlayer, endBattle, killEnemy, setPlayMode, startBench, startDemo, updateSkillBar, syncSatellites, assets, makeEnemy, spawnEnemy, setPaused, tick: () => frame(), setZoom: (z: number) => { zoomMul = z; } },
  });
}
