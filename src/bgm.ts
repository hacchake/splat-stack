// チップチューン風BGM：矩形波のメロディ＋三角波のベース＋ノイズのドラムを WebAudio で鳴らす小さなシーケンサー
// 楽譜は「音名:長さ」を空白区切りで並べた文字列（長さは16分音符の数、省略時は1）。「.」は休符。

export type SongId = 'meadow' | 'desert' | 'snow' | 'cyber' | 'boss' | 'bench';

interface SongDef {
  title: string;
  bpm: number;
  lead: string;
  bass: string;
  drums: string; // 1文字＝16分音符1つ。k=キック s=スネア h=ハイハット .=なし
  leadWave: OscillatorType;
  leadVol: number;
}

const rep = (s: string, n: number) => Array(n).fill(s).join(' ');

const SONGS: Record<SongId, SongDef> = {
  meadow: {
    title: '草原のマーチ', bpm: 132, leadWave: 'square', leadVol: 0.045,
    lead: 'C5:2 E5:2 G5:2 E5:2 C6:4 G5:4  F5:2 A5:2 C6:2 A5:2 G5:4 E5:4  D5:2 F5:2 A5:2 F5:2 E5:2 G5:2 C6:4  B5:2 A5:2 G5:2 F5:2 D5:4 .:4',
    bass: 'C3:4 G3:4 C3:4 G3:4  F2:4 C3:4 F2:4 C3:4  D3:4 A2:4 C3:4 G2:4  G2:4 D3:4 G2:4 .:4',
    drums: 'k.h.s.h.kkh.s.h.',
  },
  desert: {
    title: '砂漠のキャラバン', bpm: 112, leadWave: 'square', leadVol: 0.04,
    lead: 'A4:3 B4:1 C5:2 D#5:2 E5:4 .:2 E5:2  F5:2 E5:2 D#5:2 C5:2 B4:4 A4:4  A4:3 B4:1 C5:2 E5:2 A5:4 G#5:2 F5:2  E5:2 D#5:2 C5:2 B4:2 A4:6 .:2',
    bass: 'A2:2 .:2 A2:2 E3:2 A2:2 .:2 A2:2 E3:2  F2:2 .:2 F2:2 C3:2 E2:2 .:2 E2:2 B2:2  A2:2 .:2 A2:2 E3:2 D3:2 .:2 D3:2 A2:2  E2:2 .:2 E2:2 B2:2 A2:4 .:4',
    drums: 'k..hs.h.k.hhs..h',
  },
  snow: {
    title: '雪原のオルゴール', bpm: 96, leadWave: 'triangle', leadVol: 0.09,
    lead: 'A5:4 G5:2 F5:2 C5:8  D5:4 F5:2 A5:2 G5:8  A5:4 C6:2 A5:2 G5:4 F5:4  E5:4 G5:2 E5:2 F5:8',
    bass: 'F3:8 C3:8  D3:8 C3:8  F3:8 C3:8  C3:8 F2:8',
    drums: 'k...h...s...h...',
  },
  cyber: {
    title: '電脳ハイウェイ', bpm: 150, leadWave: 'square', leadVol: 0.035,
    lead: 'E5 G5 B5 E6 B5 G5 E5 G5 B5 E6 B5 G5 E5 B4 E5 G5  C5 E5 G5 C6 G5 E5 C5 E5 G5 C6 G5 E5 C5 G4 C5 E5  '
      + 'D5 F#5 A5 D6 A5 F#5 D5 F#5 A5 D6 A5 F#5 D5 A4 D5 F#5  B4 D#5 F#5 B5 F#5 D#5 B4 D#5 F#5 B5 A5 G5 F#5 E5 D#5 B4',
    bass: `${rep('E2:2 E3:2', 4)}  ${rep('C2:2 C3:2', 4)}  ${rep('D2:2 D3:2', 4)}  ${rep('B1:2 B2:2', 4)}`,
    drums: 'k.hks.h.k.hks.hh',
  },
  boss: {
    title: 'ボス戦', bpm: 160, leadWave: 'square', leadVol: 0.045,
    lead: 'D5:2 D5 D5 F5:2 D5:2 A5:2 G5:2 F5:2 E5:2  D5:2 D5 D5 F5:2 A5:2 C6:2 A#5:2 A5:2 G5:2  A#5:2 A5:2 G5:2 F5:2 G5:2 F5:2 E5:2 C#5:2  D5:4 A4:4 D5:4 .:4',
    bass: `${rep('D2 D2 D3 D2', 8)}  ${rep('A#1 A#1 A#2 A#1', 2)} ${rep('A1 A1 A2 A1', 2)}  ${rep('D2 D2 D3 D2', 4)}`,
    drums: 'khshkkshkhshkkss',
  },
  bench: {
    title: 'ベンチマーク・ラウンジ', bpm: 100, leadWave: 'triangle', leadVol: 0.08,
    lead: 'E5:4 G5:4 B5:4 A5:4  F5:4 A5:4 C6:4 B5:4  E5:4 G5:4 A5:4 G5:4  D5:4 F5:4 G5:8',
    bass: 'C3:8 E3:8  F3:8 A3:8  A2:8 C3:8  G2:8 B2:8',
    drums: 'k...h...s...h.h.',
  },
};

export const SONG_TITLES: Record<SongId, string> = Object.fromEntries(
  (Object.keys(SONGS) as SongId[]).map((k) => [k, SONGS[k].title]),
) as Record<SongId, string>;

const NOTE: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

/** 楽譜 → 開始ステップごとの [MIDI番号, 長さ]（休符は入らない） */
function parse(score: string): { steps: number; notes: Map<number, [number, number]> } {
  const notes = new Map<number, [number, number]>();
  let t = 0;
  for (const tok of score.trim().split(/\s+/)) {
    const [name, lenStr] = tok.split(':');
    const len = lenStr ? Number(lenStr) : 1;
    if (name !== '.') {
      const m = /^([A-G]#?)(\d)$/.exec(name);
      if (m) notes.set(t, [12 * (Number(m[2]) + 1) + NOTE[m[1]], len]);
    }
    t += len;
  }
  return { steps: t, notes };
}

interface ParsedSong { def: SongDef; lead: ReturnType<typeof parse>; bass: ReturnType<typeof parse>; steps: number }
const parsed = new Map<SongId, ParsedSong>();
function getSong(id: SongId): ParsedSong {
  let p = parsed.get(id);
  if (!p) {
    const def = SONGS[id];
    const lead = parse(def.lead), bass = parse(def.bass);
    p = { def, lead, bass, steps: Math.max(lead.steps, bass.steps) };
    parsed.set(id, p);
  }
  return p;
}

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export class ChipBgm {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private current: SongId | null = null;
  private wanted: SongId | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private unlocked = false;
  enabled = true;
  private duck = false;

  constructor(private getCtx: () => AudioContext) {
    // ブラウザは操作の前に音を鳴らせないので、最初のクリック・キー入力で始める
    const unlock = () => {
      this.unlocked = true;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      if (this.enabled && this.wanted) this.start(this.wanted);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  private ensure() {
    if (this.ctx) return this.ctx;
    const ctx = this.getCtx();
    if (ctx.state === 'suspended') void ctx.resume();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.duck ? 0.35 : 1;
    this.master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 0.3);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** 流したい曲を指定（毎フレーム呼んでよい。同じ曲なら何もしない） */
  play(id: SongId) {
    this.wanted = id;
    if (!this.enabled || !this.unlocked || this.current === id) return;
    this.start(id);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.stop();
    else if (this.unlocked && this.wanted) this.start(this.wanted);
  }

  /** ポーズ中などは音量を下げる */
  setDuck(on: boolean) {
    if (on === this.duck) return;
    this.duck = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.35 : 1, this.ctx.currentTime, 0.1);
  }

  private start(id: SongId) {
    const ctx = this.ensure();
    this.current = id;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.08;
    if (this.timer === null) this.timer = window.setInterval(() => this.tick(), 25);
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.current = null;
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.current) return;
    const song = getSong(this.current);
    const stepDur = 60 / song.def.bpm / 4;
    // タブが裏に回って遅れたら、追いかけずに今から鳴らし直す
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.scheduleStep(song, this.step % song.steps, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
  }

  private scheduleStep(song: ParsedSong, s: number, t: number, stepDur: number) {
    const ln = song.lead.notes.get(s % song.lead.steps);
    if (ln) this.tone(song.def.leadWave, freq(ln[0]), t, ln[1] * stepDur, song.def.leadVol);
    const bn = song.bass.notes.get(s % song.bass.steps);
    if (bn) this.tone('triangle', freq(bn[0]), t, bn[1] * stepDur * 0.92, 0.11);
    const dr = song.def.drums[s % song.def.drums.length];
    if (dr === 'k') this.kick(t);
    else if (dr === 's') this.hit(t, 'bandpass', 1800, 0.12, 0.07);
    else if (dr === 'h') this.hit(t, 'highpass', 7000, 0.04, 0.03);
  }

  private tone(type: OscillatorType, f: number, t: number, dur: number, vol: number) {
    const ctx = this.ctx!, out = this.master!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.setValueAtTime(vol * 0.8, t + Math.max(0.01, dur - 0.03));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private kick(t: number) {
    const ctx = this.ctx!, out = this.master!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.16);
  }

  private hit(t: number, type: BiquadFilterType, fq: number, dur: number, vol: number) {
    const ctx = this.ctx!, out = this.master!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = fq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t);
    src.stop(t + dur + 0.01);
  }
}
