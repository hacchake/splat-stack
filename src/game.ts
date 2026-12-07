// Splat Stack World — VRAM防衛バトル ＆ リアルタイム性能比較 ＆ 2.5D箱庭ジオラマデモ
import './game.css';
import {
  ISLAND_RADIUS, WorldRenderer, loadBuiltinWorldAssets,
  type ScanWave, type WorldAsset, type WorldCamera, type WorldInstance, type WorldParticle, type WorldRenderStats,
} from './world';
import type { PaletteMode } from './postprocess';
import { computeStats, type SplatData } from './splat';
import { eulerToM3, mul3, I3, type M3, type V3 } from './math';
import { loadSpriteFiles, spritesToGaussians } from './sprites';

type PlayMode = 'battle' | 'sandbox' | 'diorama';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------- レトロ効果音シンセ（外部音声ファイル不要） ----------------
let audioCtx: AudioContext | null = null;
function sfx(kind: 'pulse' | 'nova' | 'convert' | 'jump' | 'slam' | 'bump' | 'smash' | 'hurt' | 'star' | 'levelup' | 'boss' | 'win' | 'gameover') {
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

interface UpgradeDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
  apply: () => void;
}

/** 敵の3DGS弾 */
interface Projectile { x: number; z: number; vx: number; vz: number; life: number }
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
interface Pane { x: number; w: number; override?: 'raw3dgs' | 'gstack' | 'stack'; title: string; color: string }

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
let banner: Banner | null = null;
const RANK_KEY = 'splatStackWorld.ranking.v1';

const cam: WorldCamera = {
  x: 0,
  z: 0,
  yaw: 0.65,
  pitch: 34 * Math.PI / 180,
  ppu: 48,
};
let zoomMul = 1.0;

const BOSS_NAMES: Record<string, string> = {
  house: '⚠️ 巨大3DGSフォートレス',
  tree: '⚠️ 巨大エルダートゥリー',
  chest: '⚠️ 巨大3DGSミミック',
};

const game = {
  mode: 'battle' as PlayMode,
  theme: 'auto' as PaletteMode,
  targetStyle: 'stack' as 'gstack' | 'stack',
  explodeMul: 1.0,
  outline: true,
  selectedProp: 'house',
  autoDrive: true,
  turntable: true,
  autoAngle: 0,
  recording: false,
  recCancel: false,
  pausedForModal: false,
  viewMode: 'single' as ViewMode,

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
  nova: 100, // 開幕から1発撃てるように100%スタート！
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
  currentChoices: [] as UpgradeDef[],

  // カスタム召喚データ保持
  customPending: null as null | { name: string; data: SplatData; R: M3; assetId: string },
};

function addPopup(x: number, y: number, z: number, text: string, color = '#5ce1ff', scale = 1.0) {
  popups.push({
    x, y, z,
    vy: 1.55 + Math.random() * 0.4,
    text,
    color,
    scale,
    life: 0.95,
    maxLife: 0.95,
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
    const s = makeInstance('star', 0, 0, 0, 1, 0.72);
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

  game.wave = 1;
  game.waveKills = 0;
  game.waveQuota = 10;
  game.intermission = 0;
  game.bossAlive = false;
  game.spawnTimer = 0.4;
  game.hp = 5;
  game.maxHp = 5;
  game.kills = 0;
  game.score = 0;
  game.totalSavedBytes = 0;
  game.combo = 0;
  game.comboTimer = 0;
  game.nova = 100;
  game.overloadLimitMB = 80;
  game.overloadGrace = 0;
  game.battleOver = false;
  game.pausedForModal = false;

  game.level = 1;
  game.exp = 0;
  game.nextExp = 5;
  game.ramMul = 1.0;
  game.speedMul = 1.0;
  game.waveRadiusMul = 1.0;
  game.novaChargeMul = 1.0;
  game.slamMul = 1.0;
  game.magnetMul = 1.0;
  game.autoPulseInterval = 2.1;
  game.autoPulseTimer = 0.9;
  game.satelliteCount = 0;

  $('upgrade-modal').hidden = true;
  $('battle-result').hidden = true;

  spawnPlayer(0, 3.2);

  // 開幕からすぐ戦えるように初期の野生3DGSモンスターを6体召喚
  for (let i = 0; i < 6; i++) {
    spawnEnemy((i / 6) * Math.PI * 2 + 0.3);
  }
  updateBattleHud(0);
  showBanner('WAVE 1', `野生の3DGSを ${game.waveQuota} 体スタック化せよ！`, '#ffb547');
  toast('⚔️ VRAM防衛バトル開始！Shiftドリフト体当たりやSpace超スキャン波で野生の3DGSをスタック軽量化しよう！', false, 6000);
}

function showBanner(text: string, sub: string, color: string, life = 2.4) {
  banner = { text, sub, color, life, maxLife: life };
}

function clearWave() {
  const bonus = 500 * game.wave + game.hp * 100;
  game.score += bonus;
  game.intermission = 3.0;
  sfx('levelup');
  // 残っている雑魚を一掃（クリア演出の大スキャン波）
  if (game.player) triggerScanWave(game.player.x, game.player.z, true, ISLAND_RADIUS * 2.2, 999, 6, 16);
  projectiles.length = 0;
  hazards.length = 0;
  const nextIsBoss = (game.wave + 1) % 3 === 0;
  showBanner(`WAVE ${game.wave} CLEAR!`, `ボーナス +${bonus.toLocaleString()} pt${nextIsBoss ? '　…次は巨大ボスが来る！' : ''}`, '#4ade80', 2.8);
}

function beginWave(n: number) {
  game.wave = n;
  game.waveKills = 0;
  game.intermission = 0;
  game.overloadLimitMB = 80 + (n - 1) * 6;
  const isBossWave = n % 3 === 0;
  if (isBossWave) {
    game.waveQuota = 0;
    spawnEnemy(undefined, true);
    showBanner(`⚠ BOSS WAVE ${n}`, '着地の赤い衝撃波はジャンプ（E）でかわせ！', '#ff5c6c', 3.0);
  } else {
    game.waveQuota = 8 + n * 4;
    showBanner(`WAVE ${n}`, `野生の3DGSを ${game.waveQuota} 体スタック化せよ！`, '#ffb547');
  }
}

function fireProjectile(x: number, z: number, dx: number, dz: number, speed: number) {
  projectiles.push({ x, z, vx: dx * speed, vz: dz * speed, life: 4.0 });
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
  const spawnR = ISLAND_RADIUS - 1.05;
  const x = Math.cos(ang) * spawnR;
  const z = Math.sin(ang) * spawnR;

  if (asBoss) {
    const bossKinds = ['house', 'tree', 'chest'];
    const kind = bossKinds[Math.floor(game.wave / 3 - 1 + bossKinds.length) % bossKinds.length];
    const scale = kind === 'chest' ? 2.25 : 1.85;
    const hp = 320 + game.wave * 90;
    game.bossAlive = true;
    const b = makeInstance(kind, x, z, ang + Math.PI, 0, scale);
    b.isEnemy = true;
    b.isBoss = true;
    b.hp = hp;
    b.maxHp = hp;
    b.vx = 0; b.vz = 0;
    b.aiType = 'boss';
    b.aiTimer = 1.5;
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

  const roll = Math.random();
  let kind = 'mushroom';
  let aiType: 'hopper' | 'chaser' | 'charger' | 'shooter' | 'splitter' = 'hopper';
  let baseHp = 42;
  let ring: [number, number, number, number] = [1.0, 0.42, 0.35, 0.58];
  let scale = 0.95 + Math.random() * 0.14;

  if (game.wave >= 2 && roll < 0.16) {
    // 遠距離から3DGS弾を撃つシューター
    kind = 'mushroom';
    aiType = 'shooter';
    baseHp = 40;
    ring = [0.75, 0.35, 1.0, 0.7];
  } else if (game.wave >= 4 && roll < 0.28) {
    // 倒すと2体に分裂するスプリッター
    kind = 'cube';
    aiType = 'splitter';
    baseHp = 70;
    scale = 1.25;
    ring = [0.3, 1.0, 0.55, 0.7];
  } else if (roll < 0.5) {
    kind = Math.random() < 0.65 ? 'mushroom' : 'cube';
    aiType = 'hopper';
    baseHp = 38;
    ring = [1.0, 0.48, 0.32, 0.55];
  } else if (roll < 0.8 || game.wave < 2) {
    kind = Math.random() < 0.55 ? 'cactus' : 'tree';
    aiType = 'chaser';
    baseHp = kind === 'tree' ? 68 : 50;
    ring = [0.95, 0.32, 0.52, 0.58];
  } else {
    kind = Math.random() < 0.5 ? 'car' : 'chest';
    aiType = 'charger';
    baseHp = 58;
    ring = [1.0, 0.76, 0.22, 0.68];
  }

  const hp = Math.round(baseHp * (1 + (game.wave - 1) * 0.16));
  const e = makeInstance(kind, x, z, ang + Math.PI, 0, scale);
  e.isEnemy = true;
  e.hp = hp;
  e.maxHp = hp;
  e.vx = 0; e.vz = 0;
  e.aiType = aiType;
  e.aiTimer = 0.6 + Math.random() * 1.4;
  e.squash = 0.6;
  e.velSquash = 6.5;
  e.ringColor = ring;
  spawnParticles(x, 0.25, z, 6, [1.0, 0.45, 0.55], 1.8);
}

function damageEnemy(
  e: WorldInstance, dmg: number, kx: number, kz: number, label?: string, isHeavy = false,
) {
  if (!e.isEnemy || e.hp === undefined || e.maxHp === undefined) return;
  e.hp = Math.max(0, e.hp - dmg);
  e.hitFlash = 1.0;
  e.wobbleAmp = Math.max(e.wobbleAmp, isHeavy ? 0.42 : 0.24);
  e.squash = isHeavy ? 0.72 : 0.84;

  const kbScale = e.isBoss ? 0.32 : 1.0;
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

function killEnemy(e: WorldInstance) {
  const idx = instances.indexOf(e);
  if (idx >= 0) instances.splice(idx, 1);

  const style = e.targetStyle ?? game.targetStyle;
  const densityMul = e.isBoss ? 2.5 : 1.0;
  const afterBytes = style === 'gstack' ? e.asset.gstackGpuBytes * (e.isBoss ? 1.8 : 1.0) : e.asset.pixelGpuBytes;
  const savedBytes = Math.max(0, e.asset.splatGpuBytes * densityMul - afterBytes);
  game.totalSavedBytes += savedBytes;
  const savedMB = savedBytes / 1048576;
  addSliceBurst(e, style);

  game.kills++;
  if (game.intermission <= 0) game.waveKills++;
  if (e.isBoss) {
    game.bossAlive = instances.some((x) => x.isBoss);
    hazards.length = 0;
  }
  // スプリッターは小さな2体に分裂
  if (e.aiType === 'splitter' && e.scale > 0.9) {
    for (let k = 0; k < 2; k++) {
      const a = Math.random() * Math.PI * 2;
      const m = makeInstance('cube', e.x + Math.cos(a) * 0.6, e.z + Math.sin(a) * 0.6, a, 0, 0.7);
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
  game.nova = Math.min(100, game.nova + (e.isBoss ? 45 : 6.5) * game.novaChargeMul);

  sfx(e.isBoss ? 'win' : 'convert');
  if (e.isBoss) {
    game.hitstop = 0.055;
    game.shakeAmp = 0.36;
  }

  // ドット絵のカラフル粒子を弾けさせる
  spawnParticles(e.x, e.asset.worldHeight * e.scale * 0.5, e.z, e.isBoss ? 38 : 15, [0.36, 0.95, 1.0], e.isBoss ? 4.4 : 2.9);
  spawnParticles(e.x, e.asset.worldHeight * e.scale * 0.5, e.z, e.isBoss ? 22 : 8, [1.0, 0.84, 0.25], 3.1);

  addPopup(
    e.x, e.asset.worldHeight * e.scale * 0.85, e.z,
    e.isBoss ? `BOSS撃破! -${savedMB.toFixed(1)}MB!` : `-${savedMB.toFixed(2)}MB 軽量化!`,
    e.isBoss ? '#ffdf5d' : '#4ade80',
    e.isBoss ? 1.4 : 1.02,
  );
  if (game.combo >= 3 && game.combo % 2 === 1) {
    addPopup(e.x, e.asset.worldHeight * e.scale + 0.55, e.z, `${game.combo} COMBO!`, '#ffb547', 1.15);
  }

  // EXPジェム（光るドット絵スター）をドロップ
  const gemCount = e.isBoss ? 8 : 1;
  for (let i = 0; i < gemCount; i++) {
    const a = (i / gemCount) * Math.PI * 2 + Math.random() * 0.5;
    const r = e.isBoss ? 0.9 + Math.random() * 0.8 : 0.1;
    const gx = Math.max(-ISLAND_RADIUS + 1, Math.min(ISLAND_RADIUS - 1, e.x + Math.cos(a) * r));
    const gz = Math.max(-ISLAND_RADIUS + 1, Math.min(ISLAND_RADIUS - 1, e.z + Math.sin(a) * r));
    const st = makeInstance('star', gx, gz, Math.random() * 6.28, 1, 0.78);
    st.isStar = true;
    st.squash = 1.35;
  }

  // ボス撃破ボーナスでシールド+1回復
  if (e.isBoss && game.hp < game.maxHp) {
    game.hp++;
    if (game.player) addPopup(game.player.x, 1.5, game.player.z, '+1 ❤️ シールド回復!', '#ff758f', 1.2);
  }
}

function hurtPlayer() {
  if (game.invulnTimer > 0 || game.battleOver || !game.player) return;
  game.hp = Math.max(0, game.hp - 1);
  game.invulnTimer = 1.25;
  game.combo = 0;
  game.hitstop = 0.045;
  game.shakeAmp = 0.34;
  game.player.hitFlash = 1.0;
  game.player.squash = 0.62;
  sfx('hurt');
  addPopup(game.player.x, 1.4, game.player.z, '💥 被弾 -1 ❤️', '#ff5c6c', 1.22);

  // 周囲の敵を弾き飛ばしてハメ死を防ぐ衝撃波
  triggerScanWave(game.player.x, game.player.z, true, 3.6, 18, 8.5, 14);

  if (game.hp <= 0) {
    endBattle('💥 シールド破損！ GAME OVER');
  }
}

function endBattle(title: string) {
  if (game.battleOver) return;
  game.battleOver = true;
  sfx('gameover');
  $('res-title').textContent = title;
  $('res-detail').textContent =
    `到達 WAVE：${game.wave}（Lv.${game.level}）\n` +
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
    row.textContent = `${i + 1}. ${r.score.toLocaleString()} pt　WAVE ${r.wave}　${r.kills}体　${r.date}`;
    rankBox.appendChild(row);
  });
  $('battle-result').hidden = false;
}

// ---------------- ローグライト3択パワーアップ ----------------
const UPGRADE_POOL: UpgradeDef[] = [
  {
    id: 'ram',
    icon: '🔥',
    title: 'ドリフト粉砕バンパー',
    desc: 'ドリフト体当たり威力 +55% ＆ 最高速度 +10%',
    apply: () => { game.ramMul += 0.55; game.speedMul += 0.1; },
  },
  {
    id: 'sat',
    icon: '🛸',
    title: '自動スキャン衛星 +1',
    desc: '自機の周囲を回転して3DGSを自動スタック軽量化する衛星を追加',
    apply: () => { game.satelliteCount++; syncSatellites(); },
  },
  {
    id: 'nova',
    icon: '⚡',
    title: '超スキャン増幅コア',
    desc: 'スキャン波の範囲 +28% ＆ 必殺ゲージ蓄積速度 +35%',
    apply: () => { game.waveRadiusMul += 0.28; game.novaChargeMul += 0.35; game.nova = Math.min(100, game.nova + 35); },
  },
  {
    id: 'slam',
    icon: '🔨',
    title: 'メテオ・プレス強化',
    desc: 'ジャンプ＆空中プレス（E）の着地衝撃波ダメージ +65%',
    apply: () => { game.slamMul += 0.65; },
  },
  {
    id: 'autopulse',
    icon: '📡',
    title: '高周波オートスキャン',
    desc: '走行中に自動発射されるミニスキャン波の間隔を28%短縮',
    apply: () => { game.autoPulseInterval = Math.max(0.65, game.autoPulseInterval * 0.72); },
  },
  {
    id: 'magnet',
    icon: '🧲',
    title: '超電磁マグネット＆修復',
    desc: 'スター吸引範囲 +65% ＆ シールドを ❤️+2 回復（最大値+1）',
    apply: () => {
      game.magnetMul += 0.65;
      game.maxHp = Math.min(8, game.maxHp + 1);
      game.hp = Math.min(game.maxHp, game.hp + 2);
    },
  },
];

function openUpgradeModal() {
  game.pausedForModal = true;
  sfx('levelup');
  const shuffled = UPGRADE_POOL.slice().sort(() => Math.random() - 0.5);
  game.currentChoices = shuffled.slice(0, 3);

  const box = $('upgrade-choices');
  box.innerHTML = '';
  game.currentChoices.forEach((u, idx) => {
    const btn = document.createElement('button');
    btn.className = 'upg-btn';
    btn.innerHTML = `
      <span class="upg-icon">${u.icon}</span>
      <span class="upg-title">[${idx + 1}] ${u.title}</span>
      <span class="upg-desc">${u.desc}</span>
    `;
    btn.onclick = () => selectUpgrade(idx);
    box.appendChild(btn);
  });
  $('upgrade-modal').hidden = false;
}

function selectUpgrade(idx: number) {
  const u = game.currentChoices[idx];
  if (!u) return;
  u.apply();
  $('upgrade-modal').hidden = true;
  game.pausedForModal = false;
  sfx('pulse');
  if (game.player) {
    triggerScanWave(game.player.x, game.player.z, true, 5.2 * game.waveRadiusMul, 36, 7.5, 13);
    addPopup(game.player.x, 1.5, game.player.z, `${u.icon} ${u.title}!`, '#5ce1ff', 1.25);
  }
}

function gainExp(amount: number) {
  game.exp += amount;
  if (game.exp >= game.nextExp && !game.battleOver) {
    game.exp -= game.nextExp;
    game.level++;
    game.nextExp = Math.round(game.nextExp * 1.38 + 3);
    openUpgradeModal();
  }
}

// ---------------- 入力管理（キーボード・仮想スティック・カメラドラッグ） ----------------
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (!($('upgrade-modal').hidden)) {
    if (e.key === '1') { selectUpgrade(0); return; }
    if (e.key === '2') { selectUpgrade(1); return; }
    if (e.key === '3') { selectUpgrade(2); return; }
  }
  const k = e.key.toLowerCase();
  keys.add(k);
  if (e.code === 'Space' && !game.recording && !game.pausedForModal) {
    e.preventDefault();
    firePlayerScanWave();
  }
  if (k === 'e' && !game.recording && !game.pausedForModal) jumpOrSlamPlayer();
  if (k === 'v' && !game.recording && !game.pausedForModal) {
    const order: ViewMode[] = ['single', 'split2', 'split3'];
    setViewMode(order[(order.indexOf(game.viewMode) + 1) % order.length]);
  }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'shift') releaseDriftBurst();
  keys.delete(k);
});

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
    triggerScanWave(ox, oz, true, ISLAND_RADIUS * 2.25, 95 * (1 + (game.level - 1) * 0.12), 10.5, 13.5);
    addPopup(ox, 1.6, oz, '⚡ SUPER SCAN NOVA!!', '#5ce1ff', 1.45);
  } else if (game.nova >= 30) {
    // 30%消費で中範囲タクティカル・スキャン波
    game.nova -= 30;
    sfx('pulse');
    triggerScanWave(ox, oz, true, 5.4 * game.waveRadiusMul, 42 * (1 + (game.level - 1) * 0.1), 6.5, 12.0);
  } else {
    toast('⚡ 超スキャン波ゲージを溜めています！（スター回収・時間経過で回復）', false, 1800);
  }
}

$('act-jump').onclick = () => jumpOrSlamPlayer();
$('act-pulse').onclick = () => firePlayerScanWave();
$('act-boost').addEventListener('pointerdown', () => { boostHeld = true; });
window.addEventListener('pointerup', () => {
  if (boostHeld) { boostHeld = false; releaseDriftBurst(); }
});

// キャンバス上のドラッグ（カメラ回転・ピンチズーム・ジオラマ配置クリック）
{
  const ptrs = new Map<number, { x: number; y: number }>();
  let dragStart: { x: number; y: number; moved: boolean } | null = null;
  let lastPinch = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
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
  game.mode = mode;
  game.pausedForModal = false;
  $('play-modes').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('battle-hud').hidden = mode !== 'battle';
  $('sandbox-bar').hidden = mode !== 'sandbox';
  $('diorama-bar').hidden = mode !== 'diorama';
  $('touch-controls').hidden = mode === 'diorama';
  $('upgrade-modal').hidden = true;
  $('battle-result').hidden = true;

  if (mode === 'battle') {
    startBattle();
  } else if (mode === 'sandbox') {
    populateSandbox(26, true);
    toast('📊 性能比較モード：下のボタンでオブジェクトを増やし、3DGSとドット絵のメモリ・GPU差を比較できます！', false, 5500);
  } else {
    populateDefaultVillage(false);
    toast('🏡 ジオラマ編集モード：台座をクリックして好きな建物を配置・削除できます！');
  }
}

$('play-modes').querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => setPlayMode(b.dataset.mode as PlayMode));
});

$('res-retry').onclick = () => startBattle();
$('res-sandbox').onclick = () => setPlayMode('sandbox');

function setViewMode(vm: ViewMode) {
  game.viewMode = vm;
  $<HTMLSelectElement>('view-mode-select').value = vm;
  sfx('convert');
  const msg = vm === 'single'
    ? '🖥️ 通常表示に戻しました'
    : vm === 'split2'
    ? '↔️ 左右比較表示：元の3DGS ⇔ 変換後スタックをリアルタイム比較！（Vキーで切替）'
    : '▥ 3分割比較表示：元の3DGS ／ ガウシアン・スタック ／ スプライトスタックを同時表示！（Vキーで切替）';
  toast(msg, false, 4500);
}
$<HTMLSelectElement>('view-mode-select').onchange = (e) => {
  setViewMode((e.target as HTMLSelectElement).value as ViewMode);
};

// 左上メモリパネル折りたたみ
$('perf-toggle').onclick = () => {
  const body = $('perf-body');
  body.hidden = !body.hidden;
  $('perf-toggle').textContent = body.hidden ? '＋' : '−';
};

// 性能比較・実験バーのボタン
$('sb-add10').onclick = () => {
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

$('sb-all-3dgs').onclick = () => {
  triggerScanWave(0, 0, false, ISLAND_RADIUS * 2.2, 0, 0, 13);
  sfx('pulse');
  toast('🌫️ ① 元の3DGSへ戻します（毎フレーム3Dソート・メモリ最大）');
};

$('sb-all-gstack').onclick = () => {
  game.targetStyle = 'gstack';
  $<HTMLSelectElement>('stack-style-select').value = 'gstack';
  if (game.player) game.player.targetStyle = 'gstack';
  triggerScanWave(0, 0, true, ISLAND_RADIUS * 2.2, 0, 0, 13, 'gstack');
  sfx('pulse');
  toast('🌀 ② ガウシアン・スタックへ変換！（ドット化せず滑らかなまま事前ソート＆メモリ約38%削減）');
};

$('sb-all-pixel').onclick = () => {
  game.targetStyle = 'stack';
  $<HTMLSelectElement>('stack-style-select').value = 'stack';
  if (game.player) game.player.targetStyle = 'stack';
  triggerScanWave(0, 0, true, ISLAND_RADIUS * 2.2, 0, 0, 13, 'stack');
  sfx('nova');
  toast('🧱 ③ スプライトスタックへ変換！（画像スライス焼き込みでメモリ約85〜90%削減！）');
};

$<HTMLSelectElement>('stack-style-select').onchange = (e) => {
  const st = (e.target as HTMLSelectElement).value as 'gstack' | 'stack';
  game.targetStyle = st;
  for (const inst of instances) {
    inst.targetStyle = st;
  }
  sfx('convert');
  toast(st === 'gstack'
    ? '🌀 変換方式を「ガウシアン・スタック（滑らか・ドット化なし）」に切り替えました'
    : '🧱 変換方式を「スプライトスタック（画像スライス・超軽量）」に切り替えました');
};

$('sb-reset').onclick = () => {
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
  if (game.pausedForModal) return;

  if (game.hitstop > 0) {
    game.hitstop = Math.max(0, game.hitstop - dt);
    return;
  }
  if (game.shakeAmp > 0.001) game.shakeAmp *= Math.exp(-12 * dt);
  else game.shakeAmp = 0;

  if (game.bumpCooldown > 0) game.bumpCooldown -= dt;
  if (game.invulnTimer > 0) game.invulnTimer = Math.max(0, game.invulnTimer - dt);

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
      const il = Math.hypot(ix, iy);
      if (il > 1) { ix /= il; iy /= il; }

      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const wx = ix * cy + iy * sy;
      const wz = -ix * sy + iy * cy;
      const maxSpeed = (boosting ? 8.8 : 5.7) * game.speedMul;
      const accel = il > 0.05 ? (boosting ? 15 : 19) : 9.5;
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

      cam.x += (p.x * 0.44 - cam.x) * Math.min(1, dt * 5.5);
      cam.z += (p.z * 0.44 - cam.z) * Math.min(1, dt * 5.5);
    } else {
      game.vx *= Math.exp(-6 * dt);
      game.vz *= Math.exp(-6 * dt);
    }

    p.x += game.vx * dt;
    p.z += game.vz * dt;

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
          }
        }
      }
    }

    // 台座端のバウンス
    const rFromCenter = Math.hypot(p.x, p.z);
    const maxR = ISLAND_RADIUS - p.asset.radius * 0.88;
    if (rFromCenter > maxR) {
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
      game.intermission -= dt;
      if (game.intermission <= 0) beginWave(game.wave + 1);
    } else if (game.waveKills >= game.waveQuota && !game.bossAlive) {
      clearWave();
    }

    // 時間経過で必殺ゲージが少しずつチャージ、コンボ減衰
    game.nova = Math.min(100, game.nova + dt * 4.2 * game.novaChargeMul);
    if (game.comboTimer > 0) {
      game.comboTimer -= dt;
      if (game.comboTimer <= 0) game.combo = 0;
    }

    // オート・スキャンパルス（初心者でも走って避けるだけで周囲の敵を削れる気持ちよさ）
    game.autoPulseTimer -= dt;
    if (game.autoPulseTimer <= 0) {
      game.autoPulseTimer = game.autoPulseInterval;
      triggerScanWave(p.x, p.z, true, 2.95 * game.waveRadiusMul, 22 * (1 + (game.level - 1) * 0.12), 4.2, 11.5);
    }

    // 自動スキャン衛星の周回＆接触ダメージ
    if (satellites.length > 0) {
      game.satAngle += dt * 3.8;
      const satR = 2.15;
      satellites.forEach((sat, idx) => {
        const a = game.satAngle + (idx / satellites.length) * Math.PI * 2;
        sat.x = p.x + Math.cos(a) * satR;
        sat.z = p.z + Math.sin(a) * satR;
        sat.y = 0.25;
        sat.heading += dt * 5.0;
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
    const maxEnemies = Math.min(44, 10 + game.wave * 4);
    game.spawnTimer -= dt;
    if (game.intermission <= 0 && game.spawnTimer <= 0 && enemyCount < maxEnemies) {
      const interval = Math.max(0.45, (game.bossAlive ? 2.6 : 1.5) - game.wave * 0.1);
      game.spawnTimer = interval;
      const batch = game.wave >= 4 && Math.random() < 0.35 ? 2 : 1;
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
      } else if (e.aiType === 'boss') {
        const enraged = (e.hp ?? 1) / (e.maxHp ?? 1) < 0.5;
        const bSpd = (1.75 + game.wave * 0.06) * (enraged ? 1.3 : 1);
        e.vx += ux * bSpd * 3.5 * dt;
        e.vz += uz * bSpd * 3.5 * dt;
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

      e.x += e.vx * dt;
      e.z += e.vz * dt;
      if (Math.hypot(e.vx, e.vz) > 0.2) {
        e.heading = Math.atan2(-e.vx, e.vz);
      }

      // 台座内に収める
      const er = Math.hypot(e.x, e.z);
      const emax = ISLAND_RADIUS - e.asset.radius * e.scale * 0.75;
      if (er > emax) {
        e.x = (e.x / er) * emax;
        e.z = (e.z / er) * emax;
      }
    }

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
      if (pr.life <= 0 || Math.hypot(pr.x, pr.z) > ISLAND_RADIUS + 0.5) { projectiles.splice(i, 1); continue; }
      if (Math.hypot(pr.x - p.x, pr.z - p.z) < 0.62 && p.y < 0.55) {
        projectiles.splice(i, 1);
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
    const isAttackingRam = boosting || pSpeed > 6.0 || game.invulnTimer > 0.9;

    for (let i = instances.length - 1; i >= 0; i--) {
      const o = instances[i];
      if (o === p || (o as any).isSatellite) continue;

      const dx = p.x - o.x, dz = p.z - o.z;
      const dist = Math.hypot(dx, dz);

      // 光るドット絵スター（EXP＆ゲージ回収マグネット）
      if (o.isStar) {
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
          game.score += 50;
          game.nova = Math.min(100, game.nova + 9.5 * game.novaChargeMul);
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

  for (const inst of instances) {
    if (inst.isStar) {
      inst.heading += dt * 3.0;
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
      if (!inst || inst.isPlayer || inst.isStar || (inst as any).isSatellite || w.hitIds.has(inst.id)) continue;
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
  if (banner) {
    banner.life -= dt;
    if (banner.life <= 0) banner = null;
  }
}

// ---------------- HUD更新 ＆ 2Dエフェクトオーバーレイ描画 ----------------
function updateBattleHud(enemyUncompressedBytes: number) {
  $('b-wave').textContent = game.bossAlive
    ? `${game.wave} BOSS`
    : game.intermission > 0 ? `${game.wave} CLEAR` : `${game.wave}（${Math.min(game.waveKills, game.waveQuota)}/${game.waveQuota}）`;
  $('b-hp').textContent = '❤️'.repeat(Math.max(0, game.hp)) + '🖤'.repeat(Math.max(0, game.maxHp - game.hp));
  $('b-kills').textContent = String(game.kills);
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

function drawWorldFx(W: number, H: number, renderCam: WorldCamera, dpr: number) {
  const sp = Math.sin(renderCam.pitch);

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

  // 敵の3DGS弾（赤紫のぼんやりした光球＋地面の影）
  for (const pr of projectiles) {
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
    g.addColorStop(0.35, 'rgba(230,90,255,0.85)');
    g.addColorStop(1, 'rgba(230,90,255,0)');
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
  if (game.recording) return;

  const now = performance.now();
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

  const minSide = Math.min(w, h);
  cam.ppu = (minSide / 19.5) * zoomMul;

  stepWorld(dt);

  // スクリーンシェイクを反映した描画用カメラ
  const renderCam: WorldCamera = {
    ...cam,
    x: cam.x + (Math.random() - 0.5) * game.shakeAmp,
    z: cam.z + (Math.random() - 0.5) * game.shakeAmp,
  };

  const th = THEMES[game.theme] ?? THEMES.auto;
  const panes: Pane[] = game.viewMode === 'split3'
    ? (() => {
        const w1 = Math.floor(w / 3);
        const w2 = Math.floor(w / 3);
        const w3 = w - w1 - w2;
        return [
          { x: 0, w: w1, override: 'raw3dgs', title: '① 元の3DGS', color: '#ffb547' },
          { x: w1, w: w2, override: 'gstack', title: '② ガウシアン・スタック', color: '#c084fc' },
          { x: w1 + w2, w: w3, override: 'stack', title: '③ スプライトスタック', color: '#5ce1ff' },
        ];
      })()
    : game.viewMode === 'split2'
    ? (() => {
        const w1 = Math.floor(w / 2);
        const rightIsGs = game.targetStyle === 'gstack';
        return [
          { x: 0, w: w1, override: 'raw3dgs', title: '① 元の3DGS', color: '#ffb547' },
          {
            x: w1, w: w - w1, override: game.targetStyle,
            title: rightIsGs ? '② ガウシアン・スタック' : '③ スプライトスタック',
            color: rightIsGs ? '#c084fc' : '#5ce1ff',
          },
        ];
      })()
    : [{ x: 0, w, title: '', color: '#ffffff' }];

  const rendered: RenderedPane[] = [];
  world.beginFrameTiming();
  for (const pane of panes) {
    const paneMin = panes.length === 1 ? Math.min(pane.w, h) : Math.min(pane.w * 1.18, h);
    const paneCam: WorldCamera = { ...renderCam, ppu: (paneMin / 19.5) * zoomMul };
    const st = world.render({
      width: pane.w, height: h, cam: paneCam, instances, waves, particles,
      explodeMul: game.explodeMul, outline: game.outline,
      themeBg: th.bg, islandPalette: th.island,
      viewportX: pane.x, styleOverride: pane.override, manageTiming: false,
    });
    rendered.push({ pane, cam: paneCam, stats: st });
  }
  world.endFrameTiming();

  updatePerfHud(dt, rendered[rendered.length - 1].stats);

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
}

(async function boot() {
  const loaded = await loadBuiltinWorldAssets(world, game.theme, (lbl, p) => {
    $('loader-label').textContent = lbl;
    $('loader-fill').style.width = `${Math.round(p * 100)}%`;
  });
  Object.assign(assets, loaded);
  $('loading-overlay').hidden = true;
  setPlayMode('battle');
  requestAnimationFrame(loop);
})();
