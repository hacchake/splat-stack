// 複数オブジェクト対応の 2.5D 箱庭描画エンジン（スプライトスタック ＋ ガウシアン・スタック ＋ ジオラマ台座）
import { computeStats, packSplats, type SplatData } from './splat';
import { SliceBaker, type BakeRaw, type BakeRegion } from './baker';
import { buildGaussianStack, GaussianStackRenderer, type GaussianStack } from './gstack';
import { finish, type Finished, type PaletteMode } from './postprocess';
import { GpuTimer } from './gputimer';
import { Builder, OFFSET, TILT, quatAxisAngle, quatMul, quatRotate, rng, type Q } from './dummy';
import { makeCube, makeTree } from './dummy';
import { makeCar, makeHouse, makeMushroom, makeChest, makeCactus, makeSatellite, type CarParts } from './dummy2';
import { I3, type M3, type V3 } from './math';
import {
  makeSlime, makeBat, makeGolem, makeUrchin, makeEyeball, makeBomb, makeGhost, makeCrystal, makeSprout,
  makeJelly, makeImp, makeCrab, makeSnail, makeFrog, makeWisp, makeMage, makeKingSlime, makeHeart, makeMagnet,
  makeNinja, makeTurtle, makeBee, makeKnight, makePuffer, makeVoid, makeCloud, makeRoller, makeDragon, makeQueenBee, makeArchmage, makeCoin,
  makeMagman, makePenguin, makeWindup, makeMimic, makeCactusBoxer, makeOctopus, makeStump, makeDrillMole, makePumpkin, makeDaruma,
} from './monsters';

export interface WorldAsset {
  id: string;
  label: string;
  raw: BakeRaw;
  finished: Finished;
  tex: WebGLTexture;
  gs: GaussianStack;
  gsTex: WebGLTexture;
  gsOrderBuf: WebGLBuffer;
  /** 箱庭空間での横幅（メートル相当） */
  worldWidth: number;
  /** 箱庭空間での高さ */
  worldHeight: number;
  /** 当たり判定の半径 */
  radius: number;
  /** 元の3DGSとしてのガウシアン個数 */
  splatCount: number;
  /** 元の3DGSとして描画する場合に必要なGPUバイト数（1個52B相当：テクスチャ48B＋ソート順4B） */
  splatGpuBytes: number;
  /** ガウシアン・スタックのGPUバイト数 */
  gstackGpuBytes: number;
  /** ドット絵スプライトスタックのGPUバイト数（res×res×slices×4） */
  pixelGpuBytes: number;
}

export type StackStyle = 'raw3dgs' | 'gstack' | 'stack';

export interface WorldRenderStats {
  gpuMs: number | null;
  gpuSupported: boolean;
  /** 現在の状態での実効VRAM使用量（3DGS・ガウシアンスタック・スプライトスタックの合計） */
  activeVramBytes: number;
  /** もし全オブジェクトが元の3DGSのままだった場合のVRAM量 */
  all3dgsVramBytes: number;
  /** もし全オブジェクトがガウシアン・スタックだった場合のVRAM量 */
  allGStackVramBytes: number;
  /** もし全オブジェクトがスプライトスタックだった場合のVRAM量 */
  allPixelVramBytes: number;
  /** アセット共有込みで実際にGPUへ確保しているテクスチャ＋バッファ総量 */
  allocatedGpuBytes: number;
  activeGaussians: number;
  activeQuads: number;
  count3dgs: number;
  countGStack: number;
  countSprite: number;
}

export interface WorldInstance {
  id: number;
  kind: string;
  asset: WorldAsset;
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
  /** 0 = 元の3DGS, 1 = スタック変換完了（targetStyle の方式） */
  morph: number;
  morphTarget: number;
  /** 変換後のスタック方式：'gstack'（ガウシアン・スタック＝滑らか）または 'stack'（スプライトスタック＝画像スライス） */
  targetStyle?: 'gstack' | 'stack';
  /** 被弾・体当たり時の白フラッシュ 0〜1 */
  hitFlash?: number;
  /** 敵リング色（指定があれば足元にサークルを描く） */
  ringColor?: [number, number, number, number] | null;
  /** 上の層ほど慣性・衝撃で横ズレする量（ワールドX, Z） */
  leanX: number;
  leanZ: number;
  velLeanX: number;
  velLeanZ: number;
  /** ぶつかったときの波打ち振動 */
  wobbleAmp: number;
  wobblePhase: number;
  /** ジャンプ・着地時の縦伸縮（1 = 通常） */
  squash: number;
  velSquash: number;
  isPlayer?: boolean;
  isStar?: boolean;
  isEnemy?: boolean;
  isBoss?: boolean;
  hp?: number;
  maxHp?: number;
  vx?: number;
  vz?: number;
  aiType?: 'chaser' | 'charger' | 'hopper' | 'boss' | 'shooter' | 'splitter'
    | 'swarm' | 'bomber' | 'healer' | 'blinker' | 'spreader' | 'elite'
    | 'tank' | 'summoner' | 'sniper' | 'orbiter' | 'mineLayer' | 'leaper' | 'wisp'
    | 'ninja' | 'turtle' | 'bee' | 'knight' | 'puffer' | 'voidOrb' | 'cloud' | 'roller'
    | 'magman' | 'penguin' | 'windup' | 'mimic' | 'cactus' | 'octopus' | 'stump' | 'mole' | 'pumpkin' | 'daruma';
  aiTimer?: number;
  /**
   * 撃破演出：ガウシアン・スタックの「層」を1枚ずつ動かして崩す（0〜1 で進む）。
   * 層ごとに位置・向き・大きさを変えるだけで済むのは、層に分かれているガウシアン・スタックならでは
   */
  death?: { mode: number; t: number; seed: number };
}

export interface ScanWave {
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  speed: number;
  toPixel: boolean;
  hitIds: Set<number>;
}

export interface WorldParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: [number, number, number];
  life: number;
  maxLife: number;
}

export interface WorldCamera {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  /** ワールド1単位あたりの画面ピクセル数（DPR反映後） */
  ppu: number;
}

export const ISLAND_RADIUS = 9.2;

// ---------------- スプライトスタック描画シェーダー（層しなり・波打ち対応） ----------------
const STACK_VS = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 u_viewport;
uniform vec2 u_baseCenter;   // オブジェクト底面中心の画面座標
uniform float u_res;
uniform int u_sub;
uniform float u_layerWorld;  // 1層のワールド高さ
uniform float u_slices;
uniform float u_unitPx;      // スライス1pxあたりの画面ピクセル数
uniform float u_worldPpu;    // ワールド1単位あたりの画面ピクセル数
uniform float u_yaw;         // カメラyaw + オブジェクトheading
uniform float u_pitch;
uniform vec2 u_leanScreen;   // 最上層での画面上の横ズレ(px)
uniform float u_wobbleAmp;   // 画面上の波打ち振幅(px)
uniform float u_wobblePhase;
uniform vec2 u_offset;       // 輪郭線用の1ドットずらし
uniform int u_shadow;
uniform vec2 u_lightScreen;  // ワールド高さ1あたりの地面影の画面ズレ(px)
out vec2 v_uv;
flat out float v_layer;
out float v_u;
void main() {
  int k = gl_InstanceID / u_sub;
  int j = gl_InstanceID - k * u_sub;
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  v_uv = c;
  v_layer = float(k);
  float lf = float(k) + float(j) / float(u_sub);
  float u = lf / max(u_slices, 1.0);
  v_u = u;
  float hWorld = lf * u_layerWorld;

  vec2 p = (c - 0.5) * u_res;
  float cy = cos(u_yaw), sy = sin(u_yaw);
  vec2 g = vec2(p.x * cy - p.y * sy, p.x * sy + p.y * cy);

  if (u_shadow == 1) {
    vec2 screen = u_baseCenter + vec2(g.x, g.y * sin(u_pitch)) * u_unitPx + u_lightScreen * hWorld;
    gl_Position = vec4(screen.x / u_viewport.x * 2.0 - 1.0, 1.0 - screen.y / u_viewport.y * 2.0, 0.0, 1.0);
    return;
  }

  float bend = u * u;
  float wave = sin(u * 9.5 - u_wobblePhase) * u_wobbleAmp * u;
  vec2 jelly = u_leanScreen * bend + vec2(wave, 0.0);
  vec2 screen = u_baseCenter + vec2(g.x, g.y * sin(u_pitch)) * u_unitPx
    + vec2(0.0, -hWorld * cos(u_pitch) * u_worldPpu) + jelly + u_offset;
  gl_Position = vec4(screen.x / u_viewport.x * 2.0 - 1.0, 1.0 - screen.y / u_viewport.y * 2.0, 0.0, 1.0);
}`;

const STACK_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform sampler2DArray u_tex;
uniform int u_shadow;
uniform float u_shade;
uniform float u_flashLayer;
uniform float u_flash;
uniform float u_hitFlash;
uniform vec4 u_outline;
in vec2 v_uv;
flat in float v_layer;
in float v_u;
out vec4 o;
void main() {
  vec4 t = texture(u_tex, vec3(v_uv, v_layer));
  if (u_shadow == 1) { if (t.a < 0.5) discard; o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  if (u_outline.a > 0.0) { if (t.a < 0.5) discard; o = vec4(u_outline.rgb, 1.0); return; }
  if (t.a < 0.004) discard;
  float b = mix(1.0 - u_shade, 1.0, v_u);
  vec3 c = t.rgb * b;
  float fl = max(u_hitFlash, abs(v_layer - u_flashLayer) < 0.5 ? u_flash : 0.0);
  c = mix(c, vec3(t.a), fl);
  o = vec4(c, t.a);
}`;

// ---------------- ガウシアン・スタック描画シェーダー（箱庭ワールド配置対応） ----------------
const GSTACK_VS = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D u_tex;
uniform uint u_base;
uniform float u_regionW;
uniform float u_scaleWorld;  // region.width → worldWidth の倍率
uniform vec2 u_viewport;
uniform vec2 u_baseCenter;
uniform float u_worldPpu;
uniform float u_layerWorld;
uniform float u_slices;
uniform float u_yaw;
uniform float u_pitch;
uniform float u_thick;
uniform float u_shade;
uniform vec2 u_leanScreen;
uniform float u_wobbleAmp;
uniform float u_wobblePhase;
layout(location=0) in vec2 a_corner;
layout(location=1) in uint a_local;
out vec4 v_color;
out vec2 v_pos;
void main() {
  uint idx = u_base + a_local;
  uvec4 t = texelFetch(u_tex, ivec2(int(idx & 4095u), int(idx >> 12u)), 0);
  vec2 pos = (vec2(float(t.x & 0xffffu), float(t.x >> 16u)) / 65535.0 - 0.5) * u_regionW * u_scaleWorld;
  vec2 sig = unpackHalf2x16(t.y) * u_regionW * u_scaleWorld;
  float theta = unpackHalf2x16(t.z & 0xffffu).x;
  float layer = float((t.z >> 16u) & 0xffu);
  float frac = float(t.z >> 24u) / 255.0;
  vec4 col = vec4(uvec4(t.w & 0xffu, (t.w >> 8u) & 0xffu, (t.w >> 16u) & 0xffu, t.w >> 24u)) / 255.0;

  float lf = layer + frac;
  float u = lf / max(u_slices, 1.0);
  float hWorld = lf * u_layerWorld;
  float cy = cos(u_yaw), sy = sin(u_yaw), sp = sin(u_pitch), cp = cos(u_pitch);

  vec2 center = vec2(pos.x * cy - pos.y * sy, (pos.x * sy + pos.y * cy) * sp - hWorld * cp);
  mat2 A = mat2(cy, sy * sp, -sy, cy * sp);
  float ct = cos(theta), st = sin(theta);
  mat2 Rt = mat2(ct, st, -st, ct);
  mat2 S = Rt * mat2(sig.x * sig.x, 0.0, 0.0, sig.y * sig.y) * transpose(Rt);
  mat2 C = A * S * transpose(A);
  float yStd = u_thick * u_layerWorld * 0.5;
  C[1][1] += cp * cp * yStd * yStd;
  C *= u_worldPpu * u_worldPpu;

  float a = C[0][0] + 0.35, b = C[0][1], c = C[1][1] + 0.35;
  float mid = 0.5 * (a + c);
  float rad = length(vec2(0.5 * (a - c), b));
  float l1 = mid + rad, l2 = max(mid - rad, 0.01);
  vec2 dir = abs(b) < 1e-12 ? (a >= c ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) : normalize(vec2(b, l1 - a));
  vec2 major = min(3.0 * sqrt(l1), 512.0) * dir;
  vec2 minor = min(3.0 * sqrt(l2), 512.0) * vec2(-dir.y, dir.x);

  float bend = u * u;
  float wave = sin(u * 9.5 - u_wobblePhase) * u_wobbleAmp * u;
  vec2 sc = u_baseCenter + center * u_worldPpu + u_leanScreen * bend + vec2(wave, 0.0);
  float rmax = length(major);
  if (sc.x < -rmax || sc.y < -rmax || sc.x > u_viewport.x + rmax || sc.y > u_viewport.y + rmax) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vec2 screen = sc + a_corner.x * major + a_corner.y * minor;
  float bright = mix(1.0 - u_shade * 0.6, 1.0, u);
  v_color = vec4(col.rgb * bright, col.a);
  v_pos = a_corner * 3.0;
  gl_Position = vec4(screen.x / u_viewport.x * 2.0 - 1.0, 1.0 - screen.y / u_viewport.y * 2.0, 0.0, 1.0);
}`;

const GSTACK_FS = `#version 300 es
precision highp float;
uniform float u_hitFlash;
uniform float u_alpha;
in vec4 v_color;
in vec2 v_pos;
out vec4 o;
void main() {
  float r2 = dot(v_pos, v_pos);
  if (r2 > 9.0) discard;
  float al = min(0.99, exp(-0.5 * r2) * v_color.a) * u_alpha;
  if (al < 1.0 / 255.0) discard;
  vec3 rgb = mix(v_color.rgb, vec3(1.0), u_hitFlash);
  o = vec4(rgb * al, al);
}`;

// ---------------- 汎用2Dポリゴン・リング・パーティクル描画シェーダー ----------------
const POLY_VS = `#version 300 es
precision highp float;
uniform vec2 u_viewport;
layout(location=0) in vec2 a_screen;
layout(location=1) in vec4 a_color;
out vec4 v_color;
void main() {
  v_color = a_color;
  gl_Position = vec4(a_screen.x / u_viewport.x * 2.0 - 1.0, 1.0 - a_screen.y / u_viewport.y * 2.0, 0.0, 1.0);
}`;
const POLY_FS = `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 o;
void main() { o = vec4(v_color.rgb * v_color.a, v_color.a); }`;

const FILL_VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const FILL_FS = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 o;
void main() { o = vec4(u_color.rgb * u_color.a, u_color.a); }`;

function compileProg(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const mk = (t: number, src: string) => {
    const s = gl.createShader(t)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader error: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link error: ' + gl.getProgramInfoLog(p));
  return p;
}

export class WorldRenderer {
  readonly gl: WebGL2RenderingContext;
  private gpuTimer: GpuTimer;
  private stackProg: WebGLProgram;
  private gsProg: WebGLProgram;
  private polyProg: WebGLProgram;
  private fillProg: WebGLProgram;
  private emptyVao: WebGLVertexArrayObject;
  private gsVao: WebGLVertexArrayObject;
  private polyVao: WebGLVertexArrayObject;
  private polyBuf: WebGLBuffer;
  private bakeTex: WebGLTexture;
  private baker: SliceBaker;
  private su: Record<string, WebGLUniformLocation | null> = {};
  private gu: Record<string, WebGLUniformLocation | null> = {};
  private puViewport: WebGLUniformLocation | null;
  private fuColor: WebGLUniformLocation | null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, stencil: true, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL2に対応していません。ChromeまたはEdgeの最新版で開いてください。');
    this.gl = gl;
    this.gpuTimer = new GpuTimer(gl);

    this.stackProg = compileProg(gl, STACK_VS, STACK_FS);
    for (const k of ['u_viewport', 'u_baseCenter', 'u_res', 'u_sub', 'u_layerWorld', 'u_slices', 'u_unitPx',
      'u_worldPpu', 'u_yaw', 'u_pitch', 'u_leanScreen', 'u_wobbleAmp', 'u_wobblePhase', 'u_offset', 'u_shadow',
      'u_lightScreen', 'u_tex', 'u_shade', 'u_flashLayer', 'u_flash', 'u_hitFlash', 'u_outline']) {
      this.su[k] = gl.getUniformLocation(this.stackProg, k);
    }

    this.gsProg = compileProg(gl, GSTACK_VS, GSTACK_FS);
    for (const k of ['u_tex', 'u_base', 'u_regionW', 'u_scaleWorld', 'u_viewport', 'u_baseCenter', 'u_worldPpu',
      'u_layerWorld', 'u_slices', 'u_yaw', 'u_pitch', 'u_thick', 'u_shade', 'u_leanScreen', 'u_wobbleAmp', 'u_wobblePhase', 'u_hitFlash', 'u_alpha']) {
      this.gu[k] = gl.getUniformLocation(this.gsProg, k);
    }

    this.polyProg = compileProg(gl, POLY_VS, POLY_FS);
    this.puViewport = gl.getUniformLocation(this.polyProg, 'u_viewport');
    this.fillProg = compileProg(gl, FILL_VS, FILL_FS);
    this.fuColor = gl.getUniformLocation(this.fillProg, 'u_color');

    this.emptyVao = gl.createVertexArray()!;

    this.gsVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.gsVao);
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.polyVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.polyVao);
    this.polyBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.polyBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);
    gl.bindVertexArray(null);

    this.bakeTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.bakeTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.baker = new SliceBaker(gl, this.bakeTex);
  }

  /** ワールド座標 (wx, wy, wz) → 画面座標 (sx, sy) */
  project(wx: number, wy: number, wz: number, cam: WorldCamera, w: number, h: number): [number, number, number] {
    const rx = wx - cam.x, rz = wz - cam.z;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const gx = rx * cy - rz * sy;
    const gz = rx * sy + rz * cy;
    const sx = w * 0.5 + gx * cam.ppu;
    const scrY = h * 0.53 + (gz * Math.sin(cam.pitch) - wy * Math.cos(cam.pitch)) * cam.ppu;
    return [sx, scrY, gz];
  }

  /** 画面上のクリック位置 (sx, sy) → 地面 (wy=0) 上のワールド座標 (wx, wz) */
  unprojectGround(sx: number, sy: number, cam: WorldCamera, w: number, h: number): [number, number] {
    const gx = (sx - w * 0.5) / cam.ppu;
    const gz = (sy - h * 0.53) / (cam.ppu * Math.max(0.15, Math.sin(cam.pitch)));
    const cy = Math.cos(cam.yaw), syaw = Math.sin(cam.yaw);
    const wx = cam.x + gx * cy + gz * syaw;
    const wz = cam.z - gx * syaw + gz * cy;
    return [wx, wz];
  }

  /** SplatData を輪切り焼き込み＆ガウシアン・スタック化して箱庭アセットを作る */
  async buildAsset(
    id: string, label: string, data: SplatData, R: M3, center: V3, mask: Uint8Array | null,
    opts: { slices: number; resolution: number; targetWidth: number; palette: PaletteMode },
  ): Promise<WorldAsset> {
    const gl = this.gl;
    const packed = packSplats(data);
    gl.bindTexture(gl.TEXTURE_2D, this.bakeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, packed.width, packed.height, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, packed.data);

    const n = data.count, P = data.positions;
    let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
    let vis = 0;
    for (let i = 0; i < n; i++) {
      if (mask && !mask[i]) continue;
      const px = P[i * 3] - center[0], py = P[i * 3 + 1] - center[1], pz = P[i * 3 + 2] - center[2];
      const ax = R[0] * px + R[1] * py + R[2] * pz;
      const ay = R[3] * px + R[4] * py + R[5] * pz;
      const az = R[6] * px + R[7] * py + R[8] * pz;
      if (ax < bx0) bx0 = ax; if (ax > bx1) bx1 = ax;
      if (ay < by0) by0 = ay; if (ay > by1) by1 = ay;
      if (az < bz0) bz0 = az; if (az > bz1) bz1 = az;
      vis++;
    }
    if (!vis) throw new Error('表示できるガウシアンがありません');

    const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
    const spanXZ = Math.max(bx1 - bx0, bz1 - bz0, 1e-5) * 1.08;
    const spanY = Math.max(by1 - by0, 1e-5);
    const region: BakeRegion = { originX: cx - spanXZ / 2, originZ: cz - spanXZ / 2, width: spanXZ, y0: by0, y1: by0 + spanY * 1.0001 };

    // 下から上へのインデックス並び替え
    const FINE = 1024, B = opts.slices * FINE;
    const keys = new Int32Array(n).fill(-1);
    const counts = new Uint32Array(B + 1);
    const scaleK = B / (region.y1 - region.y0);
    for (let i = 0; i < n; i++) {
      if (mask && !mask[i]) continue;
      const px = P[i * 3] - center[0], py = P[i * 3 + 1] - center[1], pz = P[i * 3 + 2] - center[2];
      const y = R[3] * px + R[4] * py + R[5] * pz;
      let k = Math.floor((y - region.y0) * scaleK);
      if (k < 0) k = 0; else if (k >= B) k = B - 1;
      keys[i] = k;
      counts[k + 1]++;
    }
    for (let k = 1; k <= B; k++) counts[k] += counts[k - 1];
    const starts = new Uint32Array(opts.slices + 1);
    for (let s = 0; s <= opts.slices; s++) starts[s] = counts[s * FINE];
    const order = new Uint32Array(vis);
    for (let i = 0; i < n; i++) if (keys[i] >= 0) order[counts[keys[i]]++] = i;

    const raw = (await this.baker.bake({
      R, center, region, slices: opts.slices, resolution: opts.resolution, order, starts,
    }, () => {}, () => false))!;

    const gs = await buildGaussianStack(data, R, center, region, order, starts, opts.slices, () => {});
    const finished = this.finishWithPalette(raw, opts.palette);
    const tex = gl.createTexture()!;
    this.uploadSlicesTex(tex, finished);

    const gsTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, gsTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 4096, gs.texHeight, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, gs.tex);

    const gsOrderBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, gsOrderBuf);
    gl.bufferData(gl.ARRAY_BUFFER, gs.orders, gl.STATIC_DRAW);

    const worldWidth = opts.targetWidth;
    const worldHeight = worldWidth * (spanY / spanXZ);
    const splatGpuBytes = vis * 52; // 3DGS標準描画（テクスチャ3テクセル48B＋ソート順4B）
    const gstackGpuBytes = gs.tex.byteLength + gs.orders.byteLength;
    const pixelGpuBytes = opts.resolution * opts.resolution * opts.slices * 4;
    return {
      id, label, raw, finished, tex, gs, gsOrderBuf, gsTex,
      worldWidth, worldHeight, radius: worldWidth * 0.42,
      splatCount: vis,
      splatGpuBytes,
      gstackGpuBytes,
      pixelGpuBytes,
    };
  }

  finishWithPalette(raw: BakeRaw, palette: PaletteMode): Finished {
    const colors = palette === 'gb' ? 4 : palette === 'nes' ? 12 : palette === 'endesga32' ? 32 : palette === 'auto256' ? 256 : 16;
    return finish(raw, 'pixel', {
      colors, alphaThreshold: 0.45, outline: false, outlineColor: [24, 20, 34],
      fillInside: true, palette, dither: false,
    });
  }

  recolorAsset(asset: WorldAsset, palette: PaletteMode) {
    asset.finished = this.finishWithPalette(asset.raw, palette);
    this.uploadSlicesTex(asset.tex, asset.finished);
  }

  private uploadSlicesTex(tex: WebGLTexture, f: Finished) {
    const gl = this.gl;
    const res = f.resolution, slices = f.slices.length;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    const buf = new Uint8Array(res * res * slices * 4);
    f.slices.forEach((img, k) => {
      const s = img.data;
      const off = k * res * res * 4;
      for (let i = 0; i < s.length; i += 4) {
        const a = s[i + 3];
        buf[off + i] = (s[i] * a + 127) / 255;
        buf[off + i + 1] = (s[i + 1] * a + 127) / 255;
        buf[off + i + 2] = (s[i + 2] * a + 127) / 255;
        buf[off + i + 3] = a;
      }
    });
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, res, res, slices, 0, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** 分割表示時：複数パネルをまとめて1回のGPU計測にする */
  beginFrameTiming() { this.gpuTimer.begin('world'); }
  endFrameTiming() { this.gpuTimer.end(); this.gpuTimer.poll(); }

  /** 箱庭全体の1フレーム描画（デモ用のメモリ・GPU計測結果も返す） */
  render(params: {
    width: number;
    height: number;
    cam: WorldCamera;
    instances: WorldInstance[];
    waves: ScanWave[];
    particles: WorldParticle[];
    explodeMul: number;
    outline: boolean;
    themeBg: [number, number, number];
    islandPalette: { grass1: [number, number, number]; grass2: [number, number, number]; road: [number, number, number]; cliff: [number, number, number] };
    /** 分割比較表示用：画面左端からの描画位置（px）。省略時は 0 */
    viewportX?: number;
    /** 分割比較表示用：全オブジェクトを強制的にこの方式で描く */
    styleOverride?: StackStyle;
    /** false のときGPU計測を呼び出し側（beginFrameTiming/endFrameTiming）に任せる */
    manageTiming?: boolean;
    /** 'field' のときは円形台座ではなく、カメラ周囲に無限に続くスクロール地面を描く */
    ground?: 'island' | 'field';
    /** 'field' のときのフィールドの広さ（中心から端までの距離）。省略時は無限 */
    fieldHalf?: number;
    /** フィールドのタイル色を地形（ぬかるみ・氷・加速板など）で塗り替える。null ならそのまま */
    groundTint?: (x: number, z: number) => [number, number, number] | null;
    /** 分割比較の境目用：この範囲（x, 幅）だけに描く */
    scissorX?: [number, number];
  }): WorldRenderStats {
    const gl = this.gl;
    const { width: W, height: H, cam } = params;
    const vx = params.viewportX ?? 0;
    const manageTiming = params.manageTiming !== false;

    if (manageTiming) this.gpuTimer.begin('world');
    gl.viewport(vx, 0, W, H);
    gl.enable(gl.SCISSOR_TEST);
    if (params.scissorX) gl.scissor(params.scissorX[0], 0, params.scissorX[1], H);
    else gl.scissor(vx, 0, W, H);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(params.themeBg[0], params.themeBg[1], params.themeBg[2], 1);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 1) 立体ジオラマ台座（バトルはスクロールする無限フィールド）
    if (params.ground === 'field') this.drawScrollField(W, H, cam, params.islandPalette, params.fieldHalf, params.groundTint);
    else this.drawDioramaIsland(W, H, cam, params.islandPalette);

    // 1.5) 敵・ボスの足元サークルリング
    this.drawFootRings(W, H, cam, params.instances);

    // 2) 次元スキャン波リング（地面上）
    if (params.waves.length > 0) this.drawWaves(W, H, cam, params.waves);

    // 3) 全オブジェクトの地面ドロップシャドウ
    this.drawAllShadows(W, H, cam, params.instances, params.explodeMul);

    // 4) オブジェクトを奥→手前にソートして描画＆統計集計
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const sorted = params.instances.slice().sort((a, b) => {
      const da = (a.x - cam.x) * sy + (a.z - cam.z) * cy + a.y * 0.25;
      const db = (b.x - cam.x) * sy + (b.z - cam.z) * cy + b.y * 0.25;
      return da - db;
    });

    let activeVramBytes = 0;
    let all3dgsVramBytes = 0;
    let allGStackVramBytes = 0;
    let allPixelVramBytes = 0;
    let activeGaussians = 0;
    let activeQuads = 0;
    let count3dgs = 0;
    let countGStack = 0;
    let countSprite = 0;
    const seenAssets = new Set<WorldAsset>();

    const cullField = params.ground === 'field';
    for (const inst of sorted) {
      if (cullField) {
        // スクロールステージでは画面外のオブジェクトを描かない（統計も画面内のみ）
        const [bx, by] = this.project(inst.x, 0, inst.z, cam, W, H);
        const m = (inst.asset.worldWidth + inst.asset.worldHeight) * inst.scale * cam.ppu + 40;
        if (bx < -m || bx > W + m || by < -m || by > H + m) continue;
      }
      const savedMorph = inst.morph;
      const savedStyle = inst.targetStyle;
      if (params.styleOverride === 'raw3dgs') {
        inst.morph = 0;
      } else if (params.styleOverride) {
        inst.morph = 1;
        inst.targetStyle = params.styleOverride;
      }
      const res = this.drawInstance(W, H, cam, inst, params.explodeMul, params.outline);
      activeGaussians += res.drawnGaussians;
      activeQuads += res.drawnQuads;

      const a = inst.asset;
      seenAssets.add(a);
      const densityMul = inst.isBoss ? 2.5 : 1.0;
      const b3d = a.splatGpuBytes * densityMul;
      const bGs = a.gstackGpuBytes * (inst.isBoss ? 1.8 : 1.0);
      const bPx = a.pixelGpuBytes;
      all3dgsVramBytes += b3d;
      allGStackVramBytes += bGs;
      allPixelVramBytes += bPx;

      const m = Math.max(0, Math.min(1, inst.morph));
      const isGStack = inst.targetStyle === 'gstack';
      const targetBytes = isGStack ? bGs : bPx;
      activeVramBytes += b3d * (1 - m) + targetBytes * m;

      if (m >= 0.99) {
        if (isGStack) countGStack++;
        else countSprite++;
      } else {
        count3dgs++;
      }
      inst.morph = savedMorph;
      inst.targetStyle = savedStyle;
    }

    // 5) ドット煙・キラキラ粒子
    if (params.particles.length > 0) this.drawParticles(W, H, cam, params.particles);

    gl.disable(gl.SCISSOR_TEST);
    if (manageTiming) {
      this.gpuTimer.end();
      this.gpuTimer.poll();
    }

    let allocatedGpuBytes = 0;
    for (const a of seenAssets) allocatedGpuBytes += a.gstackGpuBytes + a.pixelGpuBytes;

    return {
      gpuMs: this.gpuTimer.get('world'),
      gpuSupported: this.gpuTimer.supported,
      activeVramBytes,
      all3dgsVramBytes,
      allGStackVramBytes,
      allPixelVramBytes,
      allocatedGpuBytes,
      activeGaussians,
      activeQuads,
      count3dgs,
      countGStack,
      countSprite,
    };
  }

  private drawFootRings(W: number, H: number, cam: WorldCamera, instances: WorldInstance[]) {
    const SEG = 28;
    const verts: number[] = [];
    for (const inst of instances) {
      if (!inst.ringColor) continue;
      const [cr, cg, cb, ca] = inst.ringColor;
      const rad = inst.asset.radius * inst.scale * 1.18;
      const rIn = rad * 0.82;
      for (let i = 0; i < SEG; i++) {
        const a0 = (i / SEG) * Math.PI * 2;
        const a1 = ((i + 1) / SEG) * Math.PI * 2;
        const [ix0, iy0] = this.project(inst.x + Math.cos(a0) * rIn, 0.015, inst.z + Math.sin(a0) * rIn, cam, W, H);
        const [ox0, oy0] = this.project(inst.x + Math.cos(a0) * rad, 0.015, inst.z + Math.sin(a0) * rad, cam, W, H);
        const [ix1, iy1] = this.project(inst.x + Math.cos(a1) * rIn, 0.015, inst.z + Math.sin(a1) * rIn, cam, W, H);
        const [ox1, oy1] = this.project(inst.x + Math.cos(a1) * rad, 0.015, inst.z + Math.sin(a1) * rad, cam, W, H);
        verts.push(
          ix0, iy0, cr, cg, cb, ca * 0.25,
          ox0, oy0, cr, cg, cb, ca,
          ox1, oy1, cr, cg, cb, ca,
          ix0, iy0, cr, cg, cb, ca * 0.25,
          ox1, oy1, cr, cg, cb, ca,
          ix1, iy1, cr, cg, cb, ca * 0.25,
        );
      }
    }
    if (verts.length) this.drawPolys(W, H, verts, this.gl.TRIANGLES);
  }

  private drawPolys(W: number, H: number, verts: number[], mode: number) {
    if (!verts.length) return;
    const gl = this.gl;
    gl.useProgram(this.polyProg);
    gl.uniform2f(this.puViewport, W, H);
    gl.bindVertexArray(this.polyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.polyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STREAM_DRAW);
    gl.drawArrays(mode, 0, verts.length / 6);
    gl.bindVertexArray(null);
  }

  /** カメラに見えている範囲だけタイル状の地面を敷き詰める（スクロールステージ用） */
  private drawScrollField(
    W: number, H: number, cam: WorldCamera,
    pal: { grass1: [number, number, number]; grass2: [number, number, number]; road: [number, number, number]; cliff: [number, number, number] },
    fieldHalf?: number,
    groundTint?: (x: number, z: number) => [number, number, number] | null,
  ) {
    const corners = [
      this.unprojectGround(0, 0, cam, W, H), this.unprojectGround(W, 0, cam, W, H),
      this.unprojectGround(0, H, cam, W, H), this.unprojectGround(W, H, cam, W, H),
    ];
    const T = 1.5;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of corners) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const i0 = Math.floor(x0 / T) - 1, i1 = Math.ceil(x1 / T) + 1;
    const j0 = Math.floor(z0 / T) - 1, j1 = Math.ceil(z1 / T) + 1;
    if ((i1 - i0) * (j1 - j0) > 40000) return; // 極端なズームアウト時の安全弁
    const nx = i1 - i0 + 1;
    const pts: number[] = [];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const [sx, sy] = this.project(i * T, 0, j * T, cam, W, H);
        pts.push(sx, sy);
      }
    }
    const hash = (i: number, j: number) => {
      let h = (i * 374761393 + j * 668265263) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const verts: number[] = [];
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        const a = ((j - j0) * nx + (i - i0)) * 2;
        const b = a + 2, c = a + nx * 2, d = c + 2;
        const h = hash(i, j);
        // 有限フィールド：外側は描かず、境界の1マスは崖（輪切りの地層っぽい縁）
        let edge = false;
        if (fieldHalf !== undefined) {
          const lim = Math.round(fieldHalf / T);
          const out = i < -lim || i >= lim || j < -lim || j >= lim;
          if (out) {
            const near = i >= -lim - 1 && i < lim + 1 && j >= -lim - 1 && j < lim + 1;
            if (!near) continue;
            edge = true;
          }
        }
        // 数十タイルごとに縦横に走る土の小道
        const isRoad = ((i % 24) + 24) % 24 < 2 || ((j % 30) + 30) % 30 < 2;
        const tint = !edge && groundTint ? groundTint((i + 0.5) * T, (j + 0.5) * T) : null;
        const col = edge ? pal.cliff : tint ? tint : isRoad ? pal.road : ((i + j) & 1) ? pal.grass1 : pal.grass2;
        const k = tint ? 0.9 + h * 0.12 + ((i + j) & 1 ? 0.05 : 0) : edge ? 0.7 + h * 0.15 : 0.94 + h * 0.1 - (!isRoad && h > 0.93 ? 0.12 : 0);
        const r = col[0] * k, g = col[1] * k, bl = col[2] * k;
        verts.push(
          pts[a], pts[a + 1], r, g, bl, 1, pts[b], pts[b + 1], r, g, bl, 1, pts[d], pts[d + 1], r, g, bl, 1,
          pts[a], pts[a + 1], r, g, bl, 1, pts[d], pts[d + 1], r, g, bl, 1, pts[c], pts[c + 1], r, g, bl, 1,
        );
      }
    }
    this.drawPolys(W, H, verts, this.gl.TRIANGLES);
  }

  /** 厚みのある円形2.5Dジオラマ台座を描く */
  private drawDioramaIsland(
    W: number, H: number, cam: WorldCamera,
    pal: { grass1: [number, number, number]; grass2: [number, number, number]; road: [number, number, number]; cliff: [number, number, number] },
  ) {
    const SEG = 56;
    const R = ISLAND_RADIUS;
    const verts: number[] = [];
    const pushTri = (
      ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
      r: number, g: number, b: number, a = 1,
    ) => {
      verts.push(ax, ay, r, g, b, a, bx, by, r, g, b, a, cx, cy, r, g, b, a);
    };

    // 下の地層スライスを7枚重ねて「輪切り台座」の立体感を出す
    const LAYERS = 7;
    for (let l = 0; l < LAYERS; l++) {
      const y = -0.72 * (1 - l / (LAYERS - 1));
      const rad = R * (0.96 + 0.04 * (l / (LAYERS - 1)));
      const shade = 0.58 + 0.42 * (l / (LAYERS - 1));
      const isTop = l === LAYERS - 1;
      const col = isTop ? pal.grass1 : [pal.cliff[0] * shade, pal.cliff[1] * shade, pal.cliff[2] * shade];
      const [cx, cy] = this.project(0, y, 0, cam, W, H);
      for (let i = 0; i < SEG; i++) {
        const a0 = (i / SEG) * Math.PI * 2;
        const a1 = ((i + 1) / SEG) * Math.PI * 2;
        const [x0, y0] = this.project(Math.cos(a0) * rad, y, Math.sin(a0) * rad, cam, W, H);
        const [x1, y1] = this.project(Math.cos(a1) * rad, y, Math.sin(a1) * rad, cam, W, H);
        const alt = isTop && (i & 1) ? pal.grass2 : col;
        pushTri(cx, cy, x0, y0, x1, y1, alt[0], alt[1], alt[2], 1);
      }
    }

    // ドーナツ状の小道（ドライブコース R=4.1〜5.9）
    const R_IN = 4.0, R_OUT = 5.9;
    for (let i = 0; i < SEG; i++) {
      const a0 = (i / SEG) * Math.PI * 2;
      const a1 = ((i + 1) / SEG) * Math.PI * 2;
      const [ix0, iy0] = this.project(Math.cos(a0) * R_IN, 0.005, Math.sin(a0) * R_IN, cam, W, H);
      const [ox0, oy0] = this.project(Math.cos(a0) * R_OUT, 0.005, Math.sin(a0) * R_OUT, cam, W, H);
      const [ix1, iy1] = this.project(Math.cos(a1) * R_IN, 0.005, Math.sin(a1) * R_IN, cam, W, H);
      const [ox1, oy1] = this.project(Math.cos(a1) * R_OUT, 0.005, Math.sin(a1) * R_OUT, cam, W, H);
      const k = (i & 1) ? 0.95 : 1.03;
      const rc = pal.road;
      pushTri(ix0, iy0, ox0, oy0, ox1, oy1, rc[0] * k, rc[1] * k, rc[2] * k, 1);
      pushTri(ix0, iy0, ox1, oy1, ix1, iy1, rc[0] * k, rc[1] * k, rc[2] * k, 1);
    }

    this.drawPolys(W, H, verts, this.gl.TRIANGLES);
  }

  private drawWaves(W: number, H: number, cam: WorldCamera, waves: ScanWave[]) {
    const SEG = 64;
    const verts: number[] = [];
    for (const w of waves) {
      const life = 1 - w.radius / w.maxRadius;
      const alpha = Math.max(0, Math.min(1, life * 1.25)) * 0.85;
      const col = w.toPixel ? [0.36, 0.9, 1.0] : [1.0, 0.72, 0.3];
      const rIn = Math.max(0, w.radius - 0.38);
      const rOut = w.radius;
      for (let i = 0; i < SEG; i++) {
        const a0 = (i / SEG) * Math.PI * 2;
        const a1 = ((i + 1) / SEG) * Math.PI * 2;
        const [ix0, iy0] = this.project(w.x + Math.cos(a0) * rIn, 0.03, w.z + Math.sin(a0) * rIn, cam, W, H);
        const [ox0, oy0] = this.project(w.x + Math.cos(a0) * rOut, 0.03, w.z + Math.sin(a0) * rOut, cam, W, H);
        const [ix1, iy1] = this.project(w.x + Math.cos(a1) * rIn, 0.03, w.z + Math.sin(a1) * rIn, cam, W, H);
        const [ox1, oy1] = this.project(w.x + Math.cos(a1) * rOut, 0.03, w.z + Math.sin(a1) * rOut, cam, W, H);
        verts.push(
          ix0, iy0, col[0], col[1], col[2], 0,
          ox0, oy0, col[0], col[1], col[2], alpha,
          ox1, oy1, col[0], col[1], col[2], alpha,
          ix0, iy0, col[0], col[1], col[2], 0,
          ox1, oy1, col[0], col[1], col[2], alpha,
          ix1, iy1, col[0], col[1], col[2], 0,
        );
      }
    }
    this.drawPolys(W, H, verts, this.gl.TRIANGLES);
  }

  private drawAllShadows(W: number, H: number, cam: WorldCamera, instances: WorldInstance[], explodeMul: number) {
    if (!instances.length) return;
    const gl = this.gl;
    gl.useProgram(this.stackProg);
    gl.uniform2f(this.su.u_viewport, W, H);
    gl.uniform1f(this.su.u_worldPpu, cam.ppu);
    gl.uniform1f(this.su.u_pitch, cam.pitch);
    gl.uniform1i(this.su.u_shadow, 1);

    // 光の方向（右上奥から左下へ落ちる自然な角度）
    const lx = 0.42 * cam.ppu;
    const ly = 0.28 * Math.sin(cam.pitch) * cam.ppu;
    gl.uniform2f(this.su.u_lightScreen, lx, ly);

    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.colorMask(false, false, false, false);
    gl.bindVertexArray(this.emptyVao);

    for (const inst of instances) {
      const a = inst.asset;
      const [bx, by] = this.project(inst.x, 0, inst.z, cam, W, H);
      const scaleJump = Math.max(0.45, 1 - inst.y * 0.18);
      const unitPx = (a.worldWidth * inst.scale * scaleJump / a.finished.resolution) * cam.ppu;
      const layerWorld = (a.worldHeight * inst.scale * inst.squash * explodeMul) / a.finished.slices.length;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, a.tex);
      gl.uniform1i(this.su.u_tex, 0);
      gl.uniform2f(this.su.u_baseCenter, bx + inst.y * lx, by + inst.y * ly);
      gl.uniform1f(this.su.u_res, a.finished.resolution);
      gl.uniform1i(this.su.u_sub, 1);
      gl.uniform1f(this.su.u_layerWorld, layerWorld);
      gl.uniform1f(this.su.u_slices, a.finished.slices.length);
      gl.uniform1f(this.su.u_unitPx, unitPx);
      gl.uniform1f(this.su.u_yaw, cam.yaw + inst.heading);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, a.finished.slices.length);
    }

    gl.colorMask(true, true, true, true);
    gl.useProgram(this.fillProg);
    gl.stencilFunc(gl.EQUAL, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(this.fuColor, 0, 0, 0, 0.3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.STENCIL_TEST);
    gl.bindVertexArray(null);
  }

  private drawInstance(
    W: number, H: number, cam: WorldCamera, inst: WorldInstance, explodeMul: number, outlineOn: boolean,
  ): { drawnGaussians: number; drawnQuads: number } {
    const gl = this.gl;
    const a = inst.asset;
    const N = a.finished.slices.length;
    const kf = Math.max(0, Math.min(1, inst.morph)) * N;
    const k = Math.floor(kf);
    const hitFlash = Math.max(0, Math.min(1, inst.hitFlash ?? 0));
    let drawnGaussians = 0;
    let drawnQuads = 0;

    const [bx, by] = this.project(inst.x, inst.y, inst.z, cam, W, H);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const leanGx = inst.leanX * cy - inst.leanZ * sy;
    const leanGz = inst.leanX * sy + inst.leanZ * cy;
    const leanSx = leanGx * cam.ppu;
    const leanSy = leanGz * Math.sin(cam.pitch) * cam.ppu;
    const wobblePx = inst.wobbleAmp * cam.ppu;

    const unitPx = (a.worldWidth * inst.scale / a.finished.resolution) * cam.ppu;
    const layerWorld = (a.worldHeight * inst.scale * inst.squash * explodeMul) / N;
    const gapPx = layerWorld * Math.cos(cam.pitch) * cam.ppu;
    const sub = explodeMul > 1.15 ? 1 : Math.max(1, Math.min(8, Math.ceil(gapPx)));
    const localYaw = cam.yaw + inst.heading;
    const death = inst.death;
    // 撃破演出中は層ごとに動かすので、必ずガウシアン・スタックで描く
    const isGStackMode = inst.targetStyle === 'gstack' || !!death;

    // 1) スプライトスタック（画像スライス）になった層（targetStyle === 'stack' のときのみ 0 .. k-1）
    if (!isGStackMode && k > 0) {
      gl.useProgram(this.stackProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, a.tex);
      gl.uniform1i(this.su.u_tex, 0);
      gl.uniform2f(this.su.u_viewport, W, H);
      gl.uniform2f(this.su.u_baseCenter, bx, by);
      gl.uniform1f(this.su.u_res, a.finished.resolution);
      gl.uniform1i(this.su.u_sub, sub);
      gl.uniform1f(this.su.u_layerWorld, layerWorld);
      gl.uniform1f(this.su.u_slices, N);
      gl.uniform1f(this.su.u_unitPx, unitPx);
      gl.uniform1f(this.su.u_worldPpu, cam.ppu);
      gl.uniform1f(this.su.u_yaw, localYaw);
      gl.uniform1f(this.su.u_pitch, cam.pitch);
      gl.uniform2f(this.su.u_leanScreen, leanSx, leanSy);
      gl.uniform1f(this.su.u_wobbleAmp, wobblePx);
      gl.uniform1f(this.su.u_wobblePhase, inst.wobblePhase);
      gl.uniform1i(this.su.u_shadow, 0);
      gl.uniform1f(this.su.u_shade, 0.32);
      gl.uniform1f(this.su.u_flashLayer, k - 1);
      gl.uniform1f(this.su.u_flash, k < N ? 0.85 * (1 - (kf - k)) : 0);
      gl.uniform1f(this.su.u_hitFlash, hitFlash);
      gl.bindVertexArray(this.emptyVao);

      const instCount = k * sub;
      drawnQuads = instCount;
      if (outlineOn) {
        const d = Math.max(1, Math.round(Math.min(3, unitPx)));
        gl.blendFunc(gl.ONE, gl.ZERO);
        gl.uniform4f(this.su.u_outline, 0.08, 0.07, 0.12, 1);
        for (const [ox, oy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
          gl.uniform2f(this.su.u_offset, ox, oy);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
        }
        gl.uniform4f(this.su.u_outline, 0, 0, 0, 0);
      } else {
        gl.uniform4f(this.su.u_outline, 0, 0, 0, 0);
      }
      gl.uniform2f(this.su.u_offset, 0, 0);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
      gl.bindVertexArray(null);
    }

    // 2) ガウシアン描画（ガウシアン・スタック時は全層 0..N-1、スプライトスタック時は未変換の k..N-1）
    const gsStartLayer = isGStackMode ? 0 : k;
    if (gsStartLayer < N && a.gs.count > 0) {
      const gs = a.gs;
      const scaleWorld = (a.worldWidth * inst.scale) / gs.region.width;
      const dir = GaussianStackRenderer.dirFor(localYaw);
      gl.useProgram(this.gsProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, a.gsTex);
      gl.uniform1i(this.gu.u_tex, 0);
      gl.uniform1f(this.gu.u_regionW, gs.region.width);
      gl.uniform1f(this.gu.u_scaleWorld, scaleWorld);
      gl.uniform2f(this.gu.u_viewport, W, H);
      gl.uniform2f(this.gu.u_baseCenter, bx, by);
      gl.uniform1f(this.gu.u_worldPpu, cam.ppu);
      gl.uniform1f(this.gu.u_layerWorld, layerWorld);
      gl.uniform1f(this.gu.u_slices, N);
      gl.uniform1f(this.gu.u_yaw, localYaw);
      gl.uniform1f(this.gu.u_pitch, cam.pitch);
      gl.uniform1f(this.gu.u_thick, explodeMul > 1.15 ? 0.35 : 0.95);
      gl.uniform1f(this.gu.u_shade, 0.25);
      gl.uniform2f(this.gu.u_leanScreen, leanSx, leanSy);
      gl.uniform1f(this.gu.u_wobbleAmp, wobblePx);
      gl.uniform1f(this.gu.u_wobblePhase, inst.wobblePhase);
      gl.uniform1f(this.gu.u_hitFlash, hitFlash);

      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.gsVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, a.gsOrderBuf);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribDivisor(1, 1);

      const dirBase = dir * gs.count;
      gl.uniform1f(this.gu.u_alpha, 1);
      if (death) {
        drawnGaussians += this.drawDeathLayers(inst, death, gs, cam, bx, by, layerWorld, localYaw, scaleWorld, hitFlash, N);
      } else for (let g = 0; g < gs.groupLayer.length; g++) {
        if (gs.groupLayer[g] < gsStartLayer) continue;
        const start = gs.groups[g], cnt = gs.groups[g + 1] - start;
        if (cnt <= 0) continue;
        gl.uniform1ui(this.gu.u_base, start);
        gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 0, (dirBase + start) * 2);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt);
        drawnGaussians += cnt;
      }
      gl.bindVertexArray(null);
    }

    // 3) 変身中のスキャンライン枠
    if (kf > 0.01 && kf < N - 0.01) {
      const r = a.worldWidth * inst.scale * 0.52;
      const h = kf * layerWorld;
      const u = kf / N;
      const jx = leanSx * u * u, jy = leanSy * u * u;
      const c = Math.cos(localYaw), s = Math.sin(localYaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
      const corners: [number, number][] = [[-r, -r], [r, -r], [r, r], [-r, r]];
      const pts = corners.map(([ux, uz]) => {
        const gx = ux * c - uz * s, gz = ux * s + uz * c;
        return [bx + gx * cam.ppu + jx, by + (gz * sp - h * cp) * cam.ppu + jy] as [number, number];
      });
      const lineVerts: number[] = [];
      for (let i = 0; i < 4; i++) {
        const p0 = pts[i], p1 = pts[(i + 1) % 4];
        lineVerts.push(p0[0], p0[1], 0.4, 0.95, 1.0, 0.95, p1[0], p1[1], 0.4, 0.95, 1.0, 0.95);
      }
      this.drawPolys(W, H, lineVerts, gl.LINES);
    }
    return { drawnGaussians, drawnQuads };
  }

  /**
   * 撃破演出：層（輪切り）ごとに位置・向き・大きさ・透明度を変えて描く。
   * 0 層ばらし（各層が四方へ飛び散る） / 1 輪切りスライド（トランプを広げるようにずれる） /
   * 2 ねじれ昇天（層ごとにねじれながら上へ） / 3 ぺしゃんこ（層が潰れて広がる） /
   * 4 上から消去（上の層から1枚ずつ光って消える） / 5 アコーディオン（層の間が伸びて弾ける）
   */
  private drawDeathLayers(
    inst: WorldInstance, death: { mode: number; t: number; seed: number }, gs: WorldAsset['gs'], cam: WorldCamera,
    bx: number, by: number, layerWorld: number, localYaw: number, scaleWorld: number, hitFlash: number, N: number,
  ): number {
    const gl = this.gl;
    const t = Math.max(0, Math.min(1, death.t));
    const ease = 1 - (1 - t) * (1 - t);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    const rnd = (k: number) => { const v = Math.sin(k * 12.9898 + death.seed * 78.233) * 43758.5453; return v - Math.floor(v); };
    // 層の高さ方向の伸び縮み（モード3・5）
    const lw = death.mode === 3 ? layerWorld * (1 - ease) * (1 - ease) + 1e-4 : death.mode === 5 ? layerWorld * (1 + ease * 3.5) : layerWorld;
    gl.uniform1f(this.gu.u_layerWorld, lw);
    let drawn = 0;
    for (let g = 0; g < gs.groupLayer.length; g++) {
      const L = gs.groupLayer[g];
      const start = gs.groups[g], cnt = gs.groups[g + 1] - start;
      if (cnt <= 0) continue;
      const f = N > 1 ? L / (N - 1) : 0;
      let ox = 0, oz = 0, up = 0, yaw = localYaw, sc = 1, alpha = 1 - Math.max(0, (t - 0.55) / 0.45), flash = hitFlash;
      switch (death.mode) {
        case 0: { // 層ばらし
          const a = rnd(L) * Math.PI * 2, d = ease * (1.2 + rnd(L + 50) * 1.6) * (0.4 + f);
          ox = Math.cos(a) * d; oz = Math.sin(a) * d; up = ease * (0.6 + rnd(L + 90) * 1.2) * (1 - t * 0.6);
          yaw += (rnd(L + 7) - 0.5) * 4 * ease;
          break;
        }
        case 1: { // 輪切りスライド
          const a = inst.heading + Math.PI / 2, d = (f - 0.3) * ease * 2.6;
          ox = Math.cos(a) * d; oz = Math.sin(a) * d;
          break;
        }
        case 2: // ねじれ昇天
          yaw += f * ease * 7; up = ease * (0.4 + f * 1.4); sc = 1 - ease * 0.55;
          break;
        case 3: // ぺしゃんこ
          sc = 1 + ease * (0.5 + f * 0.6);
          alpha = 1 - Math.max(0, (t - 0.65) / 0.35);
          break;
        case 4: { // 上から消去：上の層から順に光って消える
          const cut = 1 - t * 1.15;
          if (f > cut + 0.06) continue;
          if (f > cut - 0.06) flash = 1;
          alpha = 1;
          break;
        }
        case 5: // アコーディオン
          ox = Math.sin(f * 9 + t * 8) * ease * 0.25; sc = 1 - ease * 0.3;
          break;
      }
      if (alpha <= 0.01 || sc <= 0.02) continue;
      const gx = ox * cy - oz * sy, gz = ox * sy + oz * cy;
      gl.uniform2f(this.gu.u_baseCenter, bx + gx * cam.ppu, by + (gz * sp - up * cp) * cam.ppu);
      gl.uniform1f(this.gu.u_yaw, yaw);
      gl.uniform1f(this.gu.u_scaleWorld, scaleWorld * sc);
      gl.uniform1f(this.gu.u_alpha, alpha);
      gl.uniform1f(this.gu.u_hitFlash, flash);
      const dBase = GaussianStackRenderer.dirFor(yaw) * gs.count;
      gl.uniform1ui(this.gu.u_base, start);
      gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 0, (dBase + start) * 2);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt);
      drawn += cnt;
    }
    gl.uniform1f(this.gu.u_alpha, 1);
    return drawn;
  }

  private drawParticles(W: number, H: number, cam: WorldCamera, particles: WorldParticle[]) {
    const verts: number[] = [];
    for (const p of particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      const [sx, sy] = this.project(p.x, p.y, p.z, cam, W, H);
      const r = Math.max(1.5, p.size * cam.ppu * 0.5);
      const [cr, cg, cb] = p.color;
      verts.push(
        sx - r, sy - r, cr, cg, cb, alpha,
        sx + r, sy - r, cr, cg, cb, alpha,
        sx + r, sy + r, cr, cg, cb, alpha,
        sx - r, sy - r, cr, cg, cb, alpha,
        sx + r, sy + r, cr, cg, cb, alpha,
        sx - r, sy + r, cr, cg, cb, alpha,
      );
    }
    this.drawPolys(W, H, verts, this.gl.TRIANGLES);
  }
}

// ---------------- 内蔵モデルのクリーン直立化 ＆ スター生成 ----------------
const tiltOf = (x: number, z: number): Q => quatMul(quatAxisAngle(0, 0, 1, z), quatAxisAngle(1, 0, 0, x));

function stripAndUntilt(raw: SplatData, tilt: Q, dropTail: number, extraYaw = 0): SplatData {
  const n = Math.max(1, raw.count - dropTail);
  const inv: Q = [tilt[0], -tilt[1], -tilt[2], -tilt[3]];
  const rotQ = extraYaw ? quatMul(quatAxisAngle(0, 1, 0, extraYaw), inv) : inv;
  const out: SplatData = {
    count: n,
    positions: new Float32Array(n * 3),
    scales: raw.scales.slice(0, n * 3),
    rotations: new Float32Array(n * 4),
    colors: raw.colors.slice(0, n * 4),
  };
  for (let i = 0; i < n; i++) {
    const p = quatRotate(rotQ, [
      raw.positions[i * 3] - OFFSET[0],
      raw.positions[i * 3 + 1] - OFFSET[1],
      raw.positions[i * 3 + 2] - OFFSET[2],
    ]);
    out.positions[i * 3] = p[0];
    out.positions[i * 3 + 1] = p[1];
    out.positions[i * 3 + 2] = p[2];
    const q = quatMul(rotQ, [raw.rotations[i * 4], raw.rotations[i * 4 + 1], raw.rotations[i * 4 + 2], raw.rotations[i * 4 + 3]]);
    out.rotations.set(q, i * 4);
  }
  return out;
}

function makeStarSplat(): SplatData {
  const r = rng(99);
  const b = new Builder();
  for (let i = 0; i < 2400; i++) {
    const arm = i % 5;
    const baseAng = (arm / 5) * Math.PI * 2 - Math.PI / 2;
    const u = Math.pow(r(), 0.7);
    const spread = (1 - u) * 0.16;
    const px = Math.cos(baseAng) * u * 0.42 + (r() - 0.5) * spread;
    const py = 0.45 + Math.sin(baseAng) * u * 0.42 + (r() - 0.5) * spread;
    const pz = (r() - 0.5) * (1 - u) * 0.22;
    const bright = 0.88 + r() * 0.12;
    b.add([px, py, pz], [0.022, 0.022, 0.016], [1, 0, 0, 0], [1.0 * bright, 0.84 * bright, 0.2 * bright, 0.98]);
  }
  return b.build([1, 0, 0, 0], [0, 0, 0]);
}

const CAR_WIDTH = 1.55;
const carData = (parts: CarParts = {}) => stripAndUntilt(makeCar(parts), tiltOf(0.2, 0.22), 5880 + 3150, -Math.PI / 2);
/** 水平方向の大きさ（buildAsset と同じ測り方）。強化パーツで車が大きくなっても縮んで見えないように使う */
function spanXZ(d: SplatData, c: number[]): number {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < d.count; i++) {
    const x = d.positions[i * 3] - c[0], z = d.positions[i * 3 + 2] - c[2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return Math.max(x1 - x0, z1 - z0);
}
let baseCarSpan = 0;
/** スキルで強化された自機（車）を焼き込む */
export async function buildCarVariant(world: WorldRenderer, id: string, parts: CarParts, palette: PaletteMode): Promise<WorldAsset> {
  if (!baseCarSpan) { const b = carData(); baseCarSpan = spanXZ(b, computeStats(b).center); }
  const d = carData(parts);
  const c = computeStats(d).center;
  const width = CAR_WIDTH * spanXZ(d, c) / baseCarSpan;
  return world.buildAsset(id, '強化車', d, I3(), c as V3, null, { slices: 30, resolution: 60, targetWidth: width, palette });
}

export async function loadBuiltinWorldAssets(
  world: WorldRenderer,
  palette: PaletteMode,
  onProgress: (label: string, p: number) => void,
): Promise<Record<string, WorldAsset>> {
  const specs: { id: string; label: string; make: () => SplatData; slices: number; res: number; width: number }[] = [
    { id: 'car', label: '車', make: () => carData(), slices: 26, res: 56, width: CAR_WIDTH },
    { id: 'house', label: '家', make: () => stripAndUntilt(makeHouse(), tiltOf(0.28, -0.18), 6750 + 3150), slices: 36, res: 64, width: 2.5 },
    { id: 'tree', label: '木', make: () => stripAndUntilt(makeTree(), TILT, 6000 + 3150), slices: 36, res: 56, width: 2.2 },
    { id: 'mushroom', label: 'キノコ', make: () => stripAndUntilt(makeMushroom(), tiltOf(-0.25, 0.3), 4320 + 3150), slices: 28, res: 48, width: 1.45 },
    { id: 'chest', label: '宝箱', make: () => stripAndUntilt(makeChest(), tiltOf(-0.3, -0.25), 5070 + 3150), slices: 24, res: 48, width: 1.2 },
    { id: 'cactus', label: 'サボテン', make: () => stripAndUntilt(makeCactus(), tiltOf(0.32, 0.15), 3630 + 3150), slices: 30, res: 48, width: 1.25 },
    { id: 'cube', label: '立方体', make: () => stripAndUntilt(makeCube(), TILT, 7000 + 3150), slices: 24, res: 40, width: 1.1 },
    { id: 'star', label: 'スター', make: makeStarSplat, slices: 20, res: 36, width: 0.85 },
    { id: 'sat', label: '衛星', make: () => makeSatellite(false), slices: 18, res: 40, width: 1.15 },
    { id: 'sat_gun', label: '衛星砲', make: () => makeSatellite(true), slices: 18, res: 40, width: 1.2 },
    // ---- 敵モンスター専用（地上オブジェクト・自機とは別の見た目） ----
    { id: 'm_slime', label: 'スライム', make: () => makeSlime(), slices: 20, res: 40, width: 1.15 },
    { id: 'm_slime_blue', label: '青スライム', make: () => makeSlime([0.3, 0.6, 1, 0.92], 21), slices: 20, res: 40, width: 1.15 },
    { id: 'm_bat', label: 'コウモリ', make: makeBat, slices: 20, res: 40, width: 1.3 },
    { id: 'm_golem', label: 'ゴーレム', make: () => makeGolem(), slices: 26, res: 44, width: 1.6 },
    { id: 'm_urchin', label: 'トゲボール', make: makeUrchin, slices: 22, res: 40, width: 1.25 },
    { id: 'm_eye', label: '目玉', make: () => makeEyeball(), slices: 24, res: 40, width: 1.0 },
    { id: 'm_eye_red', label: '赤目玉', make: () => makeEyeball([0.95, 0.15, 0.15, 1], 22), slices: 24, res: 40, width: 1.0 },
    { id: 'm_bomb', label: 'ボム', make: makeBomb, slices: 22, res: 40, width: 1.0 },
    { id: 'm_ghost', label: 'ゴースト', make: makeGhost, slices: 22, res: 40, width: 0.95 },
    { id: 'm_crystal', label: 'クリスタル', make: makeCrystal, slices: 24, res: 40, width: 0.9 },
    { id: 'm_sprout', label: 'スプラウト', make: makeSprout, slices: 22, res: 40, width: 1.0 },
    { id: 'm_jelly', label: 'ゼリー', make: makeJelly, slices: 20, res: 40, width: 1.0 },
    { id: 'm_imp', label: 'インプ', make: makeImp, slices: 22, res: 40, width: 1.15 },
    { id: 'm_crab', label: 'カニ', make: makeCrab, slices: 20, res: 40, width: 1.5 },
    { id: 'm_snail', label: 'カタツムリ', make: makeSnail, slices: 22, res: 40, width: 0.9 },
    { id: 'm_frog', label: 'カエル', make: makeFrog, slices: 20, res: 40, width: 1.25 },
    { id: 'm_wisp', label: 'ウィスプ', make: makeWisp, slices: 22, res: 40, width: 0.8 },
    { id: 'm_mage', label: 'メイジ', make: makeMage, slices: 26, res: 44, width: 1.1 },
    { id: 'm_ninja', label: 'ニンジャ', make: makeNinja, slices: 22, res: 40, width: 1.0 },
    { id: 'm_turtle', label: 'カメ砲台', make: makeTurtle, slices: 22, res: 40, width: 1.2 },
    { id: 'm_bee', label: 'ハチ', make: makeBee, slices: 20, res: 40, width: 1.0 },
    { id: 'm_knight', label: '盾ナイト', make: makeKnight, slices: 26, res: 44, width: 0.95 },
    { id: 'm_puffer', label: 'フグ', make: makePuffer, slices: 22, res: 40, width: 1.05 },
    { id: 'm_void', label: 'ボイド', make: makeVoid, slices: 22, res: 40, width: 1.1 },
    { id: 'm_cloud', label: '雷雲', make: makeCloud, slices: 22, res: 40, width: 1.1 },
    { id: 'm_roller', label: 'アルマジロ', make: makeRoller, slices: 20, res: 40, width: 0.95 },
    // ---- Gemini の設定画から起こした敵 ----
    { id: 'm_magman', label: 'マグマン', make: makeMagman, slices: 48, res: 52, width: 1.1 },
    { id: 'm_penguin', label: 'ペンギン兵', make: makePenguin, slices: 38, res: 52, width: 1.0 },
    { id: 'm_windup', label: 'ゼンマイ兵', make: makeWindup, slices: 42, res: 52, width: 1.0 },
    { id: 'm_mimic', label: 'ミミック', make: makeMimic, slices: 40, res: 52, width: 1.1 },
    { id: 'm_cactus', label: 'サボテンボクサー', make: makeCactusBoxer, slices: 46, res: 52, width: 1.0 },
    { id: 'm_octo', label: 'タコ砲兵', make: makeOctopus, slices: 30, res: 52, width: 1.25 },
    { id: 'm_stump', label: 'キリカブじいさん', make: makeStump, slices: 28, res: 52, width: 1.25 },
    { id: 'm_mole', label: 'ドリルモグラ', make: makeDrillMole, slices: 36, res: 52, width: 1.15 },
    { id: 'm_pumpkin', label: 'カボチャ爆弾魔', make: makePumpkin, slices: 46, res: 52, width: 1.05 },
    { id: 'm_daruma', label: 'ダルマ武者', make: makeDaruma, slices: 46, res: 52, width: 1.2 },
    { id: 'm_king', label: 'キングスライム', make: () => makeKingSlime(), slices: 24, res: 44, width: 1.35 },
    { id: 'b_king', label: '魔王スライム', make: () => makeKingSlime([0.6, 0.25, 0.85, 0.94], [0.3, 1, 0.5, 1], 40), slices: 28, res: 52, width: 1.4 },
    { id: 'b_golem', label: '溶岩ゴーレム', make: () => makeGolem([0.28, 0.2, 0.2, 1], [1, 0.5, 0.1, 1], 41), slices: 30, res: 52, width: 1.6 },
    { id: 'b_eye', label: '邪眼', make: () => makeEyeball([0.95, 0.1, 0.2, 1], 42), slices: 28, res: 52, width: 1.1 },
    { id: 'b_dragon', label: '紅竜', make: makeDragon, slices: 30, res: 56, width: 1.8 },
    { id: 'b_queen', label: '女王バチ', make: makeQueenBee, slices: 28, res: 52, width: 1.6 },
    { id: 'b_mage', label: '大魔導士', make: makeArchmage, slices: 30, res: 52, width: 1.3 },
    // ---- アイテム専用 ----
    { id: 'i_heart', label: 'ハート', make: makeHeart, slices: 18, res: 36, width: 0.8 },
    { id: 'i_coin', label: '金貨', make: makeCoin, slices: 14, res: 32, width: 0.62 },
    { id: 'i_magnet', label: 'マグネット', make: makeMagnet, slices: 18, res: 36, width: 0.8 },
  ];

  const out: Record<string, WorldAsset> = {};
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    onProgress(`「${s.label}」を輪切りに焼き込み中…`, i / specs.length);
    await new Promise((r) => setTimeout(r, 10));
    const d = s.make();
    const st = computeStats(d);
    out[s.id] = await world.buildAsset(s.id, s.label, d, I3(), st.center as V3, null, {
      slices: s.slices, resolution: s.res, targetWidth: s.width, palette,
    });
  }
  onProgress('箱庭の準備が完了しました！', 1);
  return out;
}
