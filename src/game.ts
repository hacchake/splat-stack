// Splat Stack World — 実物3DGS ⇄ 2.5Dドット箱庭ドライブ＆ジオラマメーカー
import './game.css';
import {
  ISLAND_RADIUS, WorldRenderer, loadBuiltinWorldAssets,
  type ScanWave, type WorldAsset, type WorldCamera, type WorldInstance, type WorldParticle,
} from './world';
import type { PaletteMode } from './postprocess';
import { computeStats, type SplatData } from './splat';
import { eulerToM3, mul3, I3, type M3, type V3 } from './math';
import { loadSpriteFiles, spritesToGaussians } from './sprites';

type PlayMode = 'drive' | 'rally' | 'diorama';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------- レトロ効果音シンセ（外部音声ファイル不要） ----------------
let audioCtx: AudioContext | null = null;
function sfx(kind: 'pulse' | 'convert' | 'jump' | 'bump' | 'star' | 'win') {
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
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.28);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now); osc.stop(now + 0.3);
    } else if (kind === 'convert') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(1040, now + 0.12);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now); osc.stop(now + 0.13);
    } else if (kind === 'jump') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.14);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now); osc.stop(now + 0.15);
    } else if (kind === 'bump') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.12);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now); osc.stop(now + 0.13);
    } else if (kind === 'star') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.06);
      osc.frequency.setValueAtTime(1320, now + 0.12);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now); osc.stop(now + 0.24);
    } else if (kind === 'win') {
      osc.type = 'triangle';
      [523, 659, 784, 1046].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.08));
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now); osc.stop(now + 0.45);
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

// ---------------- ゲーム状態 ----------------
const canvas = $<HTMLCanvasElement>('world-gl');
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
const waves: ScanWave[] = [];
const particles: WorldParticle[] = [];

const cam: WorldCamera = {
  x: 0,
  z: 0,
  yaw: 0.65,
  pitch: 33 * Math.PI / 180,
  ppu: 48,
};
let zoomMul = 1.0;

const game = {
  mode: 'drive' as PlayMode,
  theme: 'auto' as PaletteMode,
  explodeMul: 1.0,
  outline: true,
  selectedProp: 'house',
  autoDrive: true,
  turntable: true,
  autoAngle: 0,
  recording: false,
  recCancel: false,
  // プレイヤー車両の物理状態
  player: null as WorldInstance | null,
  vx: 0,
  vy: 0,
  vz: 0,
  bumpCooldown: 0,
  smokeTimer: 0,
  // 30秒ラリー状態
  rallyTime: 30,
  rallyScore: 0,
  rallyTotalProps: 0,
  rallyTotalStars: 0,
  rallyConverted: 0,
  rallyStars: 0,
  rallyFinished: false,
  // カスタム召喚データ保持（向き補正用）
  customPending: null as null | { name: string; data: SplatData; R: M3; assetId: string },
};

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
    leanX: 0, leanZ: 0, velLeanX: 0, velLeanZ: 0,
    wobbleAmp: 0, wobblePhase: 0,
    squash: 1, velSquash: 0,
  };
  instances.push(inst);
  return inst;
}

function populateDefaultVillage(allReal3DGS = true) {
  instances.length = 0;
  waves.length = 0;
  particles.length = 0;

  // プレイヤー車両（コース上手前からスタート、最初からドット絵スタック）
  const p = makeInstance(game.player?.kind && assets[game.player.kind] ? game.player.kind : 'car', 0, 5.0, Math.PI / 2, 1, 1);
  p.isPlayer = true;
  game.player = p;
  game.vx = 0; game.vy = 0; game.vz = 0;

  const m = allReal3DGS ? 0 : 1;
  // 中央広場
  makeInstance('house', -1.2, -0.8, 0.35, m, 1.05);
  makeInstance('tree', 1.6, -1.1, 0.9, m, 1.0);
  makeInstance('chest', 0.4, 0.9, -0.3, m, 1.0);
  makeInstance('mushroom', -2.2, 1.3, 0.2, m, 0.95);
  makeInstance('cactus', 2.2, 1.1, -0.5, m, 0.95);

  // 外周リング（コースの外側を彩る箱庭オブジェクト）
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
  for (const [kind, x, z, rot, sc] of ring) {
    makeInstance(kind, x, z, rot, m, sc);
  }
}

function spawnParticles(x: number, y: number, z: number, count: number, color: [number, number, number], speed = 2.6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (0.3 + Math.random() * 0.7) * speed;
    particles.push({
      x, y: y + 0.2, z,
      vx: Math.cos(a) * sp,
      vy: 1.6 + Math.random() * 2.6,
      vz: Math.sin(a) * sp,
      size: 0.1 + Math.random() * 0.1,
      color,
      life: 0.45 + Math.random() * 0.45,
      maxLife: 0.9,
    });
  }
}

function triggerScanWave(x: number, z: number, toPixel = true, maxRadius = ISLAND_RADIUS * 2.1) {
  waves.push({ x, z, radius: 0.2, maxRadius, speed: 9.5, toPixel, hitIds: new Set() });
  sfx('pulse');
}

// ---------------- 入力管理（キーボード・仮想スティック・カメラドラッグ） ----------------
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (e.code === 'Space' && !game.recording) {
    e.preventDefault();
    if (game.player) triggerScanWave(game.player.x, game.player.z, true);
    else triggerScanWave(0, 0, true);
  }
  if (k === 'e' && !game.recording) jumpPlayer();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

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
function jumpPlayer() {
  const p = game.player;
  if (!p || p.y > 0.05) return;
  game.vy = 5.6;
  p.squash = 1.32;
  p.velSquash = 0;
  sfx('jump');
  spawnParticles(p.x, 0.05, p.z, 8, [0.92, 0.9, 0.85], 1.8);
}

$('act-jump').onclick = () => jumpPlayer();
$('act-pulse').onclick = () => {
  if (game.player) triggerScanWave(game.player.x, game.player.z, true);
};
$('act-boost').addEventListener('pointerdown', () => { boostHeld = true; });
window.addEventListener('pointerup', () => { boostHeld = false; });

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

// ---------------- モード切替・ラリー・UIボタン ----------------
function setPlayMode(mode: PlayMode) {
  game.mode = mode;
  $('play-modes').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('diorama-bar').hidden = mode !== 'diorama';
  $('touch-controls').hidden = mode === 'diorama';
  $('rally-hud').hidden = mode !== 'rally';
  $('rally-result').hidden = true;

  if (mode === 'rally') startRally();
  else {
    // 残っているラリー用スターを消す
    for (let i = instances.length - 1; i >= 0; i--) if (instances[i].isStar) instances.splice(i, 1);
    if (mode === 'diorama') toast('台座をクリックするとオブジェクトを配置・削除できます！');
  }
}

$('play-modes').querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => setPlayMode(b.dataset.mode as PlayMode));
});

function startRally() {
  populateDefaultVillage(true);
  // 8個の光るスターをコース周辺に配置
  const starCount = 8;
  for (let i = 0; i < starCount; i++) {
    const a = (i / starCount) * Math.PI * 2 + 0.35;
    const rad = i % 2 === 0 ? 4.9 : 2.9;
    const st = makeInstance('star', Math.cos(a) * rad, Math.sin(a) * rad, a, 1, 1);
    st.isStar = true;
  }
  game.rallyTime = 30;
  game.rallyScore = 0;
  game.rallyConverted = 0;
  game.rallyStars = 0;
  game.rallyTotalProps = instances.filter((x) => !x.isPlayer && !x.isStar).length;
  game.rallyTotalStars = starCount;
  game.rallyFinished = false;
  toast('🏁 30秒ラリー開始！Spaceで街をドット絵に変身させながらスターを集めよう！', false, 5000);
}

$('res-retry').onclick = () => { $('rally-result').hidden = true; startRally(); };
$('res-free').onclick = () => setPlayMode('drive');

$('btn-wave-pixel').onclick = () => {
  const p = game.player;
  triggerScanWave(p ? p.x : 0, p ? p.z : 0, true);
};
$('btn-wave-3dgs').onclick = () => {
  const p = game.player;
  triggerScanWave(p ? p.x : 0, p ? p.z : 0, false);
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
  const p = game.player;
  triggerScanWave(p ? p.x : 0, p ? p.z : 0, true);
  toast('パレットを切り替え、スキャン波を発射しました！');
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
    $('summon-name').textContent = `「${file.name}」（${splat.count.toLocaleString()} ガウシアン）\nもし横向きの場合は下のボタンで向きを直せます。`;
    $('summon-modal').hidden = false;
  } catch (err) {
    loader.hidden = true;
    toast('読み込みに失敗しました：' + (err as Error).message, true, 7000);
  }
}

async function buildCustomAsset(assetId: string, rawName: string, data: SplatData, R: M3) {
  const st = computeStats(data);
  const c = st.center as V3;
  // 外れ値（遠いゴミや薄いモヤ）を自動で除外するマスクを作る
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

  // ジオラマ配置パレットにもボタンを追加（重複しなければ）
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
  // 既に召喚済みインスタンスがあれば最新アセットに更新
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
  game.player.kind = cur.assetId;
  game.player.asset = assets[cur.assetId];
  game.player.morph = 1;
  game.player.morphTarget = 1;
  game.player.squash = 1.35;
  $('summon-modal').hidden = true;
  sfx('win');
  spawnParticles(game.player.x, 0.4, game.player.z, 22, [0.4, 0.95, 1.0], 3.2);
  toast(`「${assets[cur.assetId].label}」を自機にしました！走り回ってみましょう！`);
};

$('summon-prop').onclick = () => {
  const cur = game.customPending;
  if (!cur) return;
  const inst = makeInstance(cur.assetId, 0, 0, 0, 0, 1.15);
  triggerScanWave(0, 0, true, 3.5);
  inst.squash = 1.3;
  $('summon-modal').hidden = true;
  toast(`「${assets[cur.assetId].label}」を箱庭に召喚しました！（ジオラマ編集モードで何個でも置けます）`, false, 5500);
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

// ---------------- 物理シミュレーション更新 ----------------
function stepWorld(dt: number) {
  const p = game.player;
  if (game.bumpCooldown > 0) game.bumpCooldown -= dt;

  // 1) プレイヤー移動（フリードライブ / ラリー / ジオラマ自動運転）
  if (p) {
    const prevVx = game.vx, prevVz = game.vz;
    if (game.mode === 'diorama') {
      if (game.autoDrive) {
        game.autoAngle -= dt * 0.72;
        const R = 4.95;
        const tx = Math.cos(game.autoAngle) * R;
        const tz = Math.sin(game.autoAngle) * R;
        const dx = tx - p.x, dz = tz - p.z;
        game.vx = dx * 4.5;
        game.vz = dz * 4.5;
        p.heading = Math.atan2(-game.vx, game.vz);
      } else {
        game.vx *= Math.exp(-8 * dt);
        game.vz *= Math.exp(-8 * dt);
      }
      if (game.turntable) cam.yaw += dt * 0.28;
      cam.x += (0 - cam.x) * Math.min(1, dt * 4);
      cam.z += (0 - cam.z) * Math.min(1, dt * 4);
    } else {
      // カメラの向きに合わせた直感的な方向入力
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
      const boosting = boostHeld || keys.has('shift');
      const maxSpeed = boosting ? 8.2 : 5.4;
      const accel = il > 0.05 ? 18 : 9;
      game.vx += (wx * maxSpeed - game.vx) * Math.min(1, accel * dt);
      game.vz += (wz * maxSpeed - game.vz) * Math.min(1, accel * dt);

      const spd = Math.hypot(game.vx, game.vz);
      if (spd > 0.25) {
        const targetH = Math.atan2(-game.vx, game.vz);
        let diff = ((targetH - p.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        p.heading += diff * Math.min(1, dt * 12);
        if (boosting && p.y <= 0.02 && Math.random() < dt * 28) {
          spawnParticles(p.x, 0.05, p.z, 1, [0.95, 0.85, 0.65], 0.9);
        }
      }
      // カメラはプレイヤーをゆるやかに追従（箱庭全体も見渡せるよう45%追従）
      cam.x += (p.x * 0.42 - cam.x) * Math.min(1, dt * 5);
      cam.z += (p.z * 0.42 - cam.z) * Math.min(1, dt * 5);
    }

    p.x += game.vx * dt;
    p.z += game.vz * dt;

    // 加速度に応じた「層しなり（慣性で上の層が遅れて傾く！）」
    const ax = (game.vx - prevVx) / Math.max(dt, 1e-3);
    const az = (game.vz - prevVz) / Math.max(dt, 1e-3);
    p.velLeanX -= ax * 0.045;
    p.velLeanZ -= az * 0.045;

    // ジャンプ重力
    if (p.y > 0 || game.vy !== 0) {
      p.y += game.vy * dt;
      game.vy -= 15.5 * dt;
      if (p.y <= 0) {
        p.y = 0;
        if (game.vy < -2) {
          p.squash = 0.72;
          p.velSquash = 4.0;
          spawnParticles(p.x, 0.04, p.z, 6, [0.85, 0.82, 0.75], 1.5);
        }
        game.vy = 0;
      }
    }

    // 台座の端からはみ出さないようにバウンス
    const rFromCenter = Math.hypot(p.x, p.z);
    const maxR = ISLAND_RADIUS - p.asset.radius * 0.9;
    if (rFromCenter > maxR) {
      const nx = p.x / rFromCenter, nz = p.z / rFromCenter;
      p.x = nx * maxR;
      p.z = nz * maxR;
      const vn = game.vx * nx + game.vz * nz;
      if (vn > 0) {
        game.vx -= 1.5 * vn * nx;
        game.vz -= 1.5 * vn * nz;
        p.velLeanX += nx * 2.2;
        p.velLeanZ += nz * 2.2;
      }
    }

    // 他オブジェクトとの当たり判定 ＆ 体当たりだるま揺れ
    for (let i = instances.length - 1; i >= 0; i--) {
      const o = instances[i];
      if (o === p) continue;
      const dx = p.x - o.x, dz = p.z - o.z;
      const dist = Math.hypot(dx, dz);
      const minDist = (p.asset.radius * p.scale + o.asset.radius * o.scale) * 0.78;
      if (dist < minDist && p.y < o.asset.worldHeight * o.scale * 0.65) {
        if (o.isStar) {
          instances.splice(i, 1);
          game.rallyStars++;
          game.rallyScore += 200;
          sfx('star');
          spawnParticles(o.x, 0.4, o.z, 18, [1.0, 0.88, 0.25], 3.2);
          continue;
        }
        const nx = dist > 1e-4 ? dx / dist : 1;
        const nz = dist > 1e-4 ? dz / dist : 0;
        p.x = o.x + nx * minDist;
        p.z = o.z + nz * minDist;
        const relV = game.vx * (-nx) + game.vz * (-nz);
        if (relV > 0.6) {
          game.vx += nx * relV * 1.25;
          game.vz += nz * relV * 1.25;
          // ぶつかった相手のスライス層をグニャグニャ揺らす！
          const hit = Math.min(0.42, relV * 0.06);
          o.wobbleAmp = Math.max(o.wobbleAmp, hit);
          o.velLeanX -= nx * relV * 0.45;
          o.velLeanZ -= nz * relV * 0.45;
          o.squash = 0.84;
          p.wobbleAmp = Math.max(p.wobbleAmp, hit * 0.6);
          if (game.bumpCooldown <= 0) {
            game.bumpCooldown = 0.16;
            sfx('bump');
            const pCol: [number, number, number] = o.kind === 'chest' ? [1.0, 0.82, 0.2]
              : o.kind === 'tree' ? [0.92, 0.25, 0.2]
              : [0.95, 0.9, 0.8];
            spawnParticles(o.x, o.asset.worldHeight * 0.6, o.z, 10, pCol, 2.5);
          }
        }
      }
    }
  }

  // 2) 全インスタンスのバネ物理・変身進行・煙突の煙
  game.smokeTimer += dt;
  const emitSmoke = game.smokeTimer > 0.38;
  if (emitSmoke) game.smokeTimer = 0;

  for (const inst of instances) {
    if (inst.isStar) {
      inst.heading += dt * 2.6;
      inst.y = 0.18 + Math.sin(performance.now() * 0.004 + inst.id) * 0.1;
    }

    // 2次バネ減衰（層しなり）
    const kSpring = 42, damp = 7.5;
    inst.velLeanX += (-kSpring * inst.leanX - damp * inst.velLeanX) * dt;
    inst.velLeanZ += (-kSpring * inst.leanZ - damp * inst.velLeanZ) * dt;
    inst.leanX = Math.max(-0.55, Math.min(0.55, inst.leanX + inst.velLeanX * dt));
    inst.leanZ = Math.max(-0.55, Math.min(0.55, inst.leanZ + inst.velLeanZ * dt));

    // 波打ち減衰
    if (inst.wobbleAmp > 0.001) {
      inst.wobblePhase += dt * 24;
      inst.wobbleAmp *= Math.exp(-4.2 * dt);
    } else {
      inst.wobbleAmp = 0;
    }

    // 縦伸縮バネ
    inst.velSquash += (-55 * (inst.squash - 1) - 8.5 * inst.velSquash) * dt;
    inst.squash = Math.max(0.5, Math.min(1.5, inst.squash + inst.velSquash * dt));

    // 3DGS ⇄ ドット絵 変身アニメーション
    if (inst.morph !== inst.morphTarget) {
      const dir = inst.morphTarget > inst.morph ? 1 : -1;
      inst.morph = Math.max(0, Math.min(1, inst.morph + dir * dt * 1.35));
    }

    // 家の煙突からドット煙を出す
    if (emitSmoke && inst.kind === 'house') {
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
        life: 1.4,
        maxLife: 1.4,
      });
    }
  }

  // 3) スキャン波の広がりと通過オブジェクトの変身トリガー
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i];
    w.radius += w.speed * dt;
    for (const inst of instances) {
      if (inst.isPlayer || inst.isStar || w.hitIds.has(inst.id)) continue;
      const d = Math.hypot(inst.x - w.x, inst.z - w.z);
      if (d <= w.radius) {
        w.hitIds.add(inst.id);
        const target = w.toPixel ? 1 : 0;
        if (inst.morphTarget !== target) {
          inst.morphTarget = target;
          inst.squash = 1.22;
          sfx('convert');
          spawnParticles(inst.x, inst.asset.worldHeight * 0.4, inst.z, 9,
            w.toPixel ? [0.4, 0.95, 1.0] : [1.0, 0.75, 0.35], 2.1);
          if (game.mode === 'rally' && w.toPixel && !inst.convertedInRally) {
            inst.convertedInRally = true;
            game.rallyConverted++;
            game.rallyScore += 150;
          }
        }
      }
    }
    if (w.radius >= w.maxRadius) waves.splice(i, 1);
  }

  // 4) パーティクル更新
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    if (pt.vy > 1.2) pt.vy -= 6.5 * dt; // 飛び散る破片は重力で落ち、煙はゆっくり昇る
    if (pt.y < 0.03 && pt.vy < 0) { pt.y = 0.03; pt.vy *= -0.45; }
  }

  // 5) ラリー進行管理
  if (game.mode === 'rally' && !game.rallyFinished) {
    game.rallyTime = Math.max(0, game.rallyTime - dt);
    $('rally-time').textContent = `${game.rallyTime.toFixed(1)}s`;
    $('rally-converted').textContent = `${game.rallyConverted} / ${game.rallyTotalProps}`;
    $('rally-stars').textContent = `${game.rallyStars} / ${game.rallyTotalStars}`;
    $('rally-score').textContent = String(game.rallyScore);

    const allDone = game.rallyConverted >= game.rallyTotalProps && game.rallyStars >= game.rallyTotalStars;
    if (allDone || game.rallyTime <= 0) {
      game.rallyFinished = true;
      const bonus = allDone ? Math.round(game.rallyTime * 50) : 0;
      game.rallyScore += bonus;
      $('rally-score').textContent = String(game.rallyScore);
      sfx('win');
      $('res-title').textContent = allDone ? '🎉 パーフェクト・スキャン！' : '⏱️ タイムアップ！';
      $('res-detail').textContent =
        `ドット変身：${game.rallyConverted} / ${game.rallyTotalProps} 個\n` +
        `スター回収：${game.rallyStars} / ${game.rallyTotalStars} 個\n` +
        (bonus > 0 ? `残り時間ボーナス：+${bonus}\n` : '') +
        `最終スコア：${game.rallyScore.toLocaleString()} pt`;
      $('rally-result').hidden = false;
    }
  }

  // 6) 上部ドット化率ピルの更新
  const props = instances.filter((x) => !x.isPlayer && !x.isStar);
  if (props.length > 0) {
    const avg = props.reduce((s, x) => s + x.morph, 0) / props.length;
    const pct = Math.round(avg * 100);
    $('stat-pixel').textContent = `箱庭のドット化率 ${pct}%`;
  }
}

// ---------------- 完全ループ MP4 ショーケース録画（10秒・60fps） ----------------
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
      const u = t / DUR; // 0 .. 1 でちょうど1周

      // カメラは中心を見ながらちょうど1回転
      cam.x = 0; cam.z = 0;
      cam.yaw = savedCam.yaw + u * Math.PI * 2;
      cam.ppu = 50 * zoomMul;

      // プレイヤー車両も周回コースをちょうど1周して元の位置に戻る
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

      // 中心から2回スキャン波（t=1.0sでドット絵へ変身 → t=6.0sで3DGSへ逆変身して完全ループ！）
      waves.length = 0;
      const waveDur = 1.6;
      if (t >= 1.0 && t <= 1.0 + waveDur) {
        waves.push({ x: 0, z: 0, radius: ((t - 1.0) / waveDur) * 11, maxRadius: 11, speed: 0, toPixel: true, hitIds: new Set() });
      } else if (t >= 6.0 && t <= 6.0 + waveDur) {
        waves.push({ x: 0, z: 0, radius: ((t - 6.0) / waveDur) * 11, maxRadius: 11, speed: 0, toPixel: false, hitIds: new Set() });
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
      world.render({
        width: W, height: H, cam, instances, waves, particles: [],
        explodeMul: game.explodeMul, outline: game.outline,
        themeBg: th.bg, islandPalette: th.island,
      });

      ctx.drawImage(canvas, 0, 0, W, H);
      // キャプション描画
      ctx.save();
      ctx.font = '700 38px "Segoe UI", "Hiragino Sans", "Yu Gothic UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.fillStyle = '#ffffff';
      const caption = t < 1.2 || t > 7.2
        ? '実物3DGSスキャンの箱庭'
        : t < 2.6
        ? '⚡ 次元スキャン波で輪切りドット化！'
        : '2.5D スプライトスタックの世界';
      ctx.strokeText(caption, W / 2, 42);
      ctx.fillText(caption, W / 2, 42);

      ctx.font = '700 22px "Segoe UI", "Hiragino Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.lineWidth = 4;
      ctx.strokeText('Splat Stack World', W - 28, H - 36);
      ctx.fillStyle = '#5ce1ff';
      ctx.fillText('Splat Stack World', W - 28, H - 36);
      ctx.restore();

      const vf = new VideoFrame(comp, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(vf, { keyFrame: i % (FPS * 2) === 0 });
      vf.close();
      while (encoder.encodeQueueSize > 6) await yieldFrame();
      if (i % 10 === 0) {
        $('stat-extra').textContent = `🎥 MP4書き出し中… ${Math.round((i / TOTAL) * 100)}%`;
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
    toast(`完全ループMP4動画を保存しました！（${(blob.size / 1048576).toFixed(1)} MB）`, false, 6000);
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
    $('stat-extra').textContent = '体当たりで層が揺れる！スペースで次元スキャン波';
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
  const th = THEMES[game.theme] ?? THEMES.auto;
  world.render({
    width: w, height: h, cam, instances, waves, particles,
    explodeMul: game.explodeMul, outline: game.outline,
    themeBg: th.bg, islandPalette: th.island,
  });
}

(async function boot() {
  const loaded = await loadBuiltinWorldAssets(world, game.theme, (lbl, p) => {
    $('loader-label').textContent = lbl;
    $('loader-fill').style.width = `${Math.round(p * 100)}%`;
  });
  Object.assign(assets, loaded);
  populateDefaultVillage(true);
  $('loading-overlay').hidden = true;
  requestAnimationFrame(loop);

  // 初見で凄さが一目でわかるよう、起動直後に小さなウェルカム・スキャン波を1発出して近くの小物をドット絵に変身させる
  setTimeout(() => {
    if (game.player && !game.recording) {
      triggerScanWave(game.player.x, game.player.z, true, 5.2);
      toast('WASD/矢印キーで運転！Spaceキーで「次元スキャン波」を撃って世界をドット絵に変身させよう！', false, 6500);
    }
  }, 650);
})();
