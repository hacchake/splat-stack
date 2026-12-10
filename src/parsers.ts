// .ply（3DGS標準形式）と .splat 形式の読み込み
import type { SplatData } from './splat';

const C0 = 0.28209479177387814; // 0次の球面調和関数の係数

type PlyType = 'int8' | 'uint8' | 'int16' | 'uint16' | 'int32' | 'uint32' | 'float32' | 'float64';
const TYPE_ALIAS: Record<string, PlyType> = {
  char: 'int8', int8: 'int8', uchar: 'uint8', uint8: 'uint8',
  short: 'int16', int16: 'int16', ushort: 'uint16', uint16: 'uint16',
  int: 'int32', int32: 'int32', uint: 'uint32', uint32: 'uint32',
  float: 'float32', float32: 'float32', double: 'float64', float64: 'float64',
};
const TYPE_SIZE: Record<PlyType, number> = {
  int8: 1, uint8: 1, int16: 2, uint16: 2, int32: 4, uint32: 4, float32: 4, float64: 8,
};

interface PlyProp { name: string; type: PlyType; list: boolean }
interface PlyElement { name: string; count: number; props: PlyProp[] }

function readValue(dv: DataView, off: number, t: PlyType, le: boolean): number {
  switch (t) {
    case 'float32': return dv.getFloat32(off, le);
    case 'uint8': return dv.getUint8(off);
    case 'int8': return dv.getInt8(off);
    case 'int16': return dv.getInt16(off, le);
    case 'uint16': return dv.getUint16(off, le);
    case 'int32': return dv.getInt32(off, le);
    case 'uint32': return dv.getUint32(off, le);
    case 'float64': return dv.getFloat64(off, le);
  }
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const clamp255 = (v: number) => (v < 0 ? 0 : v > 1 ? 255 : Math.round(v * 255));

export function parsePly(buf: ArrayBuffer, onProgress: (p: number) => void): SplatData {
  const bytes = new Uint8Array(buf);
  const headText = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 1 << 17)));
  const endIdx = headText.indexOf('end_header');
  if (endIdx < 0) throw new Error('PLYファイルのヘッダーが読めません');
  let bodyStart = endIdx + 'end_header'.length;
  if (bytes[bodyStart] === 13) bodyStart++;
  if (bytes[bodyStart] === 10) bodyStart++;

  let format = '';
  const elements: PlyElement[] = [];
  for (const raw of headText.slice(0, endIdx).split(/\r?\n/)) {
    const t = raw.trim().split(/\s+/);
    if (t[0] === 'format') format = t[1];
    else if (t[0] === 'element') elements.push({ name: t[1], count: parseInt(t[2], 10), props: [] });
    else if (t[0] === 'property' && elements.length) {
      const el = elements[elements.length - 1];
      if (t[1] === 'list') el.props.push({ name: t[4], type: TYPE_ALIAS[t[3]] ?? 'uint8', list: true });
      else {
        const type = TYPE_ALIAS[t[1]];
        if (!type) throw new Error(`PLYの型「${t[1]}」に対応していません`);
        el.props.push({ name: t[2], type, list: false });
      }
    }
  }
  if (elements.some((e) => e.name === 'chunk')) {
    if (format !== 'binary_little_endian' && format !== 'binary_big_endian') {
      throw new Error('圧縮PLYの形式に対応していません');
    }
    return parseCompressedPly(buf, bodyStart, elements, format === 'binary_little_endian', onProgress);
  }
  const vi = elements.findIndex((e) => e.name === 'vertex');
  if (vi < 0) throw new Error('PLYに頂点(vertex)データがありません');
  const vertex = elements[vi];
  const names = vertex.props.map((p) => p.name);
  for (const req of ['x', 'y', 'z']) if (!names.includes(req)) throw new Error(`PLYに「${req}」がありません`);
  if (vertex.props.some((p) => p.list)) throw new Error('頂点にリスト型のプロパティがあるPLYには対応していません');

  const n = vertex.count;
  const out: SplatData = {
    count: n,
    positions: new Float32Array(n * 3),
    scales: new Float32Array(n * 3),
    rotations: new Float32Array(n * 4),
    colors: new Uint8Array(n * 4),
  };

  const has = (k: string) => names.includes(k);
  const hasScale = has('scale_0') && has('scale_1') && has('scale_2');
  const hasRot = has('rot_0') && has('rot_1') && has('rot_2') && has('rot_3');
  const hasDC = has('f_dc_0') && has('f_dc_1') && has('f_dc_2');
  const hasRGB = has('red') && has('green') && has('blue');
  const hasOpacity = has('opacity');

  // 1行ごとの値を受け取って変換する
  const idx = (k: string) => names.indexOf(k);
  const iX = idx('x'), iY = idx('y'), iZ = idx('z');
  const iS = [idx('scale_0'), idx('scale_1'), idx('scale_2')];
  const iR = [idx('rot_0'), idx('rot_1'), idx('rot_2'), idx('rot_3')];
  const iD = hasDC ? [idx('f_dc_0'), idx('f_dc_1'), idx('f_dc_2')] : [idx('red'), idx('green'), idx('blue')];
  const iO = idx('opacity');
  const rgbIs8bit = !hasDC && hasRGB && vertex.props[iD[0]].type === 'uint8';
  const row = new Float64Array(names.length);

  const store = (i: number) => {
    out.positions[i * 3] = row[iX];
    out.positions[i * 3 + 1] = row[iY];
    out.positions[i * 3 + 2] = row[iZ];
    if (hasScale) {
      out.scales[i * 3] = Math.exp(row[iS[0]]);
      out.scales[i * 3 + 1] = Math.exp(row[iS[1]]);
      out.scales[i * 3 + 2] = Math.exp(row[iS[2]]);
    } else {
      out.scales[i * 3] = out.scales[i * 3 + 1] = out.scales[i * 3 + 2] = -1; // 後で決める
    }
    if (hasRot) {
      let w = row[iR[0]], x = row[iR[1]], y = row[iR[2]], z = row[iR[3]];
      const l = Math.hypot(w, x, y, z) || 1;
      w /= l; x /= l; y /= l; z /= l;
      out.rotations[i * 4] = w; out.rotations[i * 4 + 1] = x; out.rotations[i * 4 + 2] = y; out.rotations[i * 4 + 3] = z;
    } else {
      out.rotations[i * 4] = 1;
    }
    if (hasDC) {
      out.colors[i * 4] = clamp255(0.5 + C0 * row[iD[0]]);
      out.colors[i * 4 + 1] = clamp255(0.5 + C0 * row[iD[1]]);
      out.colors[i * 4 + 2] = clamp255(0.5 + C0 * row[iD[2]]);
    } else if (hasRGB) {
      const k = rgbIs8bit ? 1 / 255 : 1;
      out.colors[i * 4] = clamp255(row[iD[0]] * k);
      out.colors[i * 4 + 1] = clamp255(row[iD[1]] * k);
      out.colors[i * 4 + 2] = clamp255(row[iD[2]] * k);
    } else {
      out.colors[i * 4] = out.colors[i * 4 + 1] = out.colors[i * 4 + 2] = 200;
    }
    out.colors[i * 4 + 3] = hasOpacity ? clamp255(sigmoid(row[iO])) : 255;
  };

  if (format === 'ascii') {
    const text = new TextDecoder('latin1').decode(bytes.subarray(bodyStart));
    const lines = text.split(/\r?\n/);
    // vertexより前の要素の行を飛ばす
    let li = 0;
    for (let e = 0; e < vi; e++) li += elements[e].count;
    for (let i = 0; i < n; i++) {
      const t = lines[li + i].trim().split(/\s+/);
      for (let k = 0; k < names.length; k++) row[k] = parseFloat(t[k]);
      store(i);
      if ((i & 0xffff) === 0) onProgress(i / n);
    }
  } else if (format === 'binary_little_endian' || format === 'binary_big_endian') {
    const le = format === 'binary_little_endian';
    let off = bodyStart;
    for (let e = 0; e < vi; e++) {
      const el = elements[e];
      if (el.props.some((p) => p.list)) throw new Error(`PLYの要素「${el.name}」が読み飛ばせません`);
      off += el.count * el.props.reduce((s, p) => s + TYPE_SIZE[p.type], 0);
    }
    const offsets: number[] = [];
    let stride = 0;
    for (const p of vertex.props) { offsets.push(stride); stride += TYPE_SIZE[p.type]; }
    if (off + stride * n > bytes.length) throw new Error('PLYファイルが途中で切れています');
    const dv = new DataView(buf);
    // 必要なプロパティだけ読む
    const need = new Set([iX, iY, iZ, ...iS, ...iR, ...iD, iO].filter((v) => v >= 0));
    const needList = [...need];
    const types = vertex.props.map((p) => p.type);
    for (let i = 0; i < n; i++) {
      const base = off + i * stride;
      for (let j = 0; j < needList.length; j++) {
        const k = needList[j];
        row[k] = readValue(dv, base + offsets[k], types[k], le);
      }
      store(i);
      if ((i & 0xffff) === 0) onProgress(i / n);
    }
  } else {
    throw new Error(`PLYの形式「${format}」に対応していません`);
  }

  if (!hasScale) fillDefaultScales(out);
  return out;
}

/** スケール情報がない点群PLY用：全体の大きさから適当な大きさを決める */
function fillDefaultScales(d: SplatData) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < d.count; i++) {
    const x = d.positions[i * 3], y = d.positions[i * 3 + 1], z = d.positions[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const vol = Math.max(1e-9, (maxX - minX) * (maxY - minY) * (maxZ - minZ));
  const s = Math.cbrt(vol / Math.max(1, d.count)) * 0.6;
  d.scales.fill(s);
}

/** .splat形式（antimatter15形式：1個32バイト） */
export function parseSplatFile(buf: ArrayBuffer, onProgress: (p: number) => void): SplatData {
  const n = Math.floor(buf.byteLength / 32);
  if (n === 0) throw new Error('.splatファイルが空です');
  const f = new Float32Array(buf, 0, n * 8);
  const u = new Uint8Array(buf);
  const out: SplatData = {
    count: n,
    positions: new Float32Array(n * 3),
    scales: new Float32Array(n * 3),
    rotations: new Float32Array(n * 4),
    colors: new Uint8Array(n * 4),
  };
  for (let i = 0; i < n; i++) {
    out.positions[i * 3] = f[i * 8];
    out.positions[i * 3 + 1] = f[i * 8 + 1];
    out.positions[i * 3 + 2] = f[i * 8 + 2];
    out.scales[i * 3] = f[i * 8 + 3];
    out.scales[i * 3 + 1] = f[i * 8 + 4];
    out.scales[i * 3 + 2] = f[i * 8 + 5];
    const b = i * 32;
    out.colors[i * 4] = u[b + 24];
    out.colors[i * 4 + 1] = u[b + 25];
    out.colors[i * 4 + 2] = u[b + 26];
    out.colors[i * 4 + 3] = u[b + 27];
    let w = (u[b + 28] - 128) / 128, x = (u[b + 29] - 128) / 128, y = (u[b + 30] - 128) / 128, z = (u[b + 31] - 128) / 128;
    const l = Math.hypot(w, x, y, z) || 1;
    out.rotations[i * 4] = w / l; out.rotations[i * 4 + 1] = x / l; out.rotations[i * 4 + 2] = y / l; out.rotations[i * 4 + 3] = z / l;
    if ((i & 0xffff) === 0) onProgress(i / n);
  }
  return out;
}

/** SuperSplat / PlayCanvas の圧縮PLY（chunk量子化形式）を展開する */
function parseCompressedPly(
  buf: ArrayBuffer, bodyStart: number, elements: PlyElement[], le: boolean, onProgress: (p: number) => void,
): SplatData {
  const dv = new DataView(buf);
  const elStride = (el: PlyElement) => {
    if (el.props.some((p) => p.list)) throw new Error(`圧縮PLYの要素「${el.name}」に未対応のリスト属性があります`);
    return el.props.reduce((s, p) => s + TYPE_SIZE[p.type], 0);
  };
  let off = bodyStart;
  const elOffset = new Map<string, { el: PlyElement; offset: number; stride: number }>();
  for (const el of elements) {
    const stride = elStride(el);
    elOffset.set(el.name, { el, offset: off, stride });
    off += el.count * stride;
  }
  if (off > buf.byteLength) throw new Error('圧縮PLYファイルが途中で切れています');

  const chunkInfo = elOffset.get('chunk');
  const vertInfo = elOffset.get('vertex');
  if (!chunkInfo || !vertInfo) throw new Error('圧縮PLYに必要な chunk / vertex 要素がありません');

  const propOffset = (el: PlyElement) => {
    const m = new Map<string, { off: number; type: PlyType }>();
    let o = 0;
    for (const p of el.props) { m.set(p.name, { off: o, type: p.type }); o += TYPE_SIZE[p.type]; }
    return m;
  };
  const cm = propOffset(chunkInfo.el);
  const vm = propOffset(vertInfo.el);
  const reqChunk = ['min_x', 'min_y', 'min_z', 'max_x', 'max_y', 'max_z', 'min_scale_x', 'min_scale_y', 'min_scale_z', 'max_scale_x', 'max_scale_y', 'max_scale_z'];
  for (const k of reqChunk) if (!cm.has(k)) throw new Error(`圧縮PLYのchunkに「${k}」がありません`);
  for (const k of ['packed_position', 'packed_rotation', 'packed_scale', 'packed_color']) {
    if (!vm.has(k)) throw new Error(`圧縮PLYのvertexに「${k}」がありません`);
  }

  const cNum = chunkInfo.el.count;
  const cRead = (ci: number, name: string) => {
    const p = cm.get(name)!;
    return readValue(dv, chunkInfo.offset + ci * chunkInfo.stride + p.off, p.type, le);
  };
  const hasColorBounds = cm.has('min_r') && cm.has('min_g') && cm.has('min_b') && cm.has('max_r') && cm.has('max_g') && cm.has('max_b');
  const chunks = new Float32Array(cNum * 18);
  for (let c = 0; c < cNum; c++) {
    const b = c * 18;
    chunks[b] = cRead(c, 'min_x'); chunks[b + 1] = cRead(c, 'min_y'); chunks[b + 2] = cRead(c, 'min_z');
    chunks[b + 3] = cRead(c, 'max_x'); chunks[b + 4] = cRead(c, 'max_y'); chunks[b + 5] = cRead(c, 'max_z');
    chunks[b + 6] = cRead(c, 'min_scale_x'); chunks[b + 7] = cRead(c, 'min_scale_y'); chunks[b + 8] = cRead(c, 'min_scale_z');
    chunks[b + 9] = cRead(c, 'max_scale_x'); chunks[b + 10] = cRead(c, 'max_scale_y'); chunks[b + 11] = cRead(c, 'max_scale_z');
    if (hasColorBounds) {
      chunks[b + 12] = cRead(c, 'min_r'); chunks[b + 13] = cRead(c, 'min_g'); chunks[b + 14] = cRead(c, 'min_b');
      chunks[b + 15] = cRead(c, 'max_r'); chunks[b + 16] = cRead(c, 'max_g'); chunks[b + 17] = cRead(c, 'max_b');
    }
  }

  const n = vertInfo.el.count;
  const out: SplatData = {
    count: n,
    positions: new Float32Array(n * 3),
    scales: new Float32Array(n * 3),
    rotations: new Float32Array(n * 4),
    colors: new Uint8Array(n * 4),
  };
  const oPos = vm.get('packed_position')!.off;
  const oRot = vm.get('packed_rotation')!.off;
  const oScl = vm.get('packed_scale')!.off;
  const oCol = vm.get('packed_color')!.off;
  const q = [0, 0, 0, 0];

  for (let i = 0; i < n; i++) {
    const ci = Math.min(cNum - 1, i >>> 8) * 18;
    const vb = vertInfo.offset + i * vertInfo.stride;
    const pPos = dv.getUint32(vb + oPos, le);
    const pRot = dv.getUint32(vb + oRot, le);
    const pScl = dv.getUint32(vb + oScl, le);
    const pCol = dv.getUint32(vb + oCol, le);

    const ux = ((pPos >>> 21) & 0x7ff) / 2047;
    const uy = ((pPos >>> 11) & 0x3ff) / 1023;
    const uz = (pPos & 0x7ff) / 2047;
    out.positions[i * 3] = chunks[ci] + ux * (chunks[ci + 3] - chunks[ci]);
    out.positions[i * 3 + 1] = chunks[ci + 1] + uy * (chunks[ci + 4] - chunks[ci + 1]);
    out.positions[i * 3 + 2] = chunks[ci + 2] + uz * (chunks[ci + 5] - chunks[ci + 2]);

    const sx = chunks[ci + 6] + (((pScl >>> 21) & 0x7ff) / 2047) * (chunks[ci + 9] - chunks[ci + 6]);
    const sy = chunks[ci + 7] + (((pScl >>> 11) & 0x3ff) / 1023) * (chunks[ci + 10] - chunks[ci + 7]);
    const sz = chunks[ci + 8] + ((pScl & 0x7ff) / 2047) * (chunks[ci + 11] - chunks[ci + 8]);
    out.scales[i * 3] = Math.exp(sx);
    out.scales[i * 3 + 1] = Math.exp(sy);
    out.scales[i * 3 + 2] = Math.exp(sz);

    const largest = (pRot >>> 30) & 3;
    const ra = (((pRot >>> 20) & 0x3ff) / 1023 - 0.5) * Math.SQRT2;
    const rb = (((pRot >>> 10) & 0x3ff) / 1023 - 0.5) * Math.SQRT2;
    const rc = ((pRot & 0x3ff) / 1023 - 0.5) * Math.SQRT2;
    const vals = [ra, rb, rc];
    let vi = 0;
    for (let k = 0; k < 4; k++) if (k !== largest) q[k] = vals[vi++];
    q[largest] = Math.sqrt(Math.max(0, 1 - ra * ra - rb * rb - rc * rc));
    const ql = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    out.rotations[i * 4] = q[0] / ql;
    out.rotations[i * 4 + 1] = q[1] / ql;
    out.rotations[i * 4 + 2] = q[2] / ql;
    out.rotations[i * 4 + 3] = q[3] / ql;

    const cr = (pCol >>> 24) & 0xff, cg = (pCol >>> 16) & 0xff, cb = (pCol >>> 8) & 0xff, ca = pCol & 0xff;
    if (hasColorBounds) {
      out.colors[i * 4] = clamp255(chunks[ci + 12] + (cr / 255) * (chunks[ci + 15] - chunks[ci + 12]));
      out.colors[i * 4 + 1] = clamp255(chunks[ci + 13] + (cg / 255) * (chunks[ci + 16] - chunks[ci + 13]));
      out.colors[i * 4 + 2] = clamp255(chunks[ci + 14] + (cb / 255) * (chunks[ci + 17] - chunks[ci + 14]));
    } else {
      out.colors[i * 4] = cr;
      out.colors[i * 4 + 1] = cg;
      out.colors[i * 4 + 2] = cb;
    }
    out.colors[i * 4 + 3] = ca;

    if ((i & 0xffff) === 0) onProgress(i / n);
  }
  return out;
}

/** IEEE 754 binary16（半精度浮動小数点）→ float64 */
function fromHalf(h: number): number {
  const s = (h & 0x8000) ? -1 : 1;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}

/** .spz 形式（Niantic / Scaniverse の圧縮ガウシアン形式 v1〜v3）を読み込む */
export async function parseSpz(buf: ArrayBuffer, onProgress: (p: number) => void): Promise<SplatData> {
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  let rawBuf = buf;
  if (head[0] === 0x1f && head[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('このブラウザは .spz の展開（DecompressionStream）に対応していません');
    const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    rawBuf = await new Response(ds).arrayBuffer();
  }
  if (rawBuf.byteLength < 16) throw new Error('.spz ファイルが壊れているか短すぎます');
  const dv = new DataView(rawBuf);
  const u8 = new Uint8Array(rawBuf);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x5053474e) throw new Error('有効な .spz ファイルではありません（ヘッダー不一致）');
  const version = dv.getUint32(4, true);
  if (version >= 4) {
    throw new Error('SPZ v4（ZSTD圧縮形式）にはまだ対応していません。Scaniverse等でPLY形式またはSPZ v2/v3として書き出してください。');
  }
  if (version < 1 || version > 3) throw new Error(`.spz のバージョン（v${version}）に対応していません`);

  const n = dv.getUint32(8, true);
  const fractionalBits = dv.getUint8(13);
  if (n === 0) throw new Error('.spz にガウシアンが含まれていません');

  const out: SplatData = {
    count: n,
    positions: new Float32Array(n * 3),
    scales: new Float32Array(n * 3),
    rotations: new Float32Array(n * 4),
    colors: new Uint8Array(n * 4),
  };

  let p = 16;
  const posBytes = version === 1 ? n * 6 : n * 9;
  const rotBytes = version >= 3 ? n * 4 : n * 3;
  const needed = 16 + posBytes + n + n * 3 + n * 3 + rotBytes;
  if (rawBuf.byteLength < needed) throw new Error('.spz ファイルのデータが途中で切れています');

  // 1) 位置（SPZはRUB座標系なので、3DGS標準のRDF座標系へ y,z を反転してそろえる）
  const invScale = 1 / (1 << fractionalBits);
  if (version === 1) {
    for (let i = 0; i < n; i++, p += 6) {
      out.positions[i * 3] = fromHalf(dv.getUint16(p, true));
      out.positions[i * 3 + 1] = -fromHalf(dv.getUint16(p + 2, true));
      out.positions[i * 3 + 2] = -fromHalf(dv.getUint16(p + 4, true));
    }
  } else {
    for (let i = 0; i < n; i++, p += 9) {
      const rx = ((u8[p] | (u8[p + 1] << 8) | (u8[p + 2] << 16)) << 8) >> 8;
      const ry = ((u8[p + 3] | (u8[p + 4] << 8) | (u8[p + 5] << 16)) << 8) >> 8;
      const rz = ((u8[p + 6] | (u8[p + 7] << 8) | (u8[p + 8] << 16)) << 8) >> 8;
      out.positions[i * 3] = rx * invScale;
      out.positions[i * 3 + 1] = -ry * invScale;
      out.positions[i * 3 + 2] = -rz * invScale;
      if ((i & 0x1ffff) === 0) onProgress(0.35 * (i / n));
    }
  }

  // 2) 不透明度（シグモイド済みの 0〜255）
  for (let i = 0; i < n; i++) out.colors[i * 4 + 3] = u8[p++];

  // 3) 色（0.15スケール量子化された0次SH → RGB）
  const colorFactor = C0 / 0.15;
  for (let i = 0; i < n; i++) {
    out.colors[i * 4] = clamp255(0.5 + ((u8[p++] / 255) - 0.5) * colorFactor);
    out.colors[i * 4 + 1] = clamp255(0.5 + ((u8[p++] / 255) - 0.5) * colorFactor);
    out.colors[i * 4 + 2] = clamp255(0.5 + ((u8[p++] / 255) - 0.5) * colorFactor);
  }
  onProgress(0.7);

  // 4) スケール（対数空間で 1/16 刻み・オフセット -10）
  for (let i = 0; i < n * 3; i++) out.scales[i] = Math.exp(u8[p++] / 16 - 10);

  // 5) 回転クォータニオン（RUB→RDF変換のため qy, qz の符号を反転）
  const q = [0, 0, 0, 0]; // x, y, z, w
  if (version <= 2) {
    for (let i = 0; i < n; i++) {
      const qx = u8[p++] / 127.5 - 1;
      const qy = u8[p++] / 127.5 - 1;
      const qz = u8[p++] / 127.5 - 1;
      const qw = Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy - qz * qz));
      const l = Math.hypot(qw, qx, qy, qz) || 1;
      out.rotations[i * 4] = qw / l;
      out.rotations[i * 4 + 1] = qx / l;
      out.rotations[i * 4 + 2] = -qy / l;
      out.rotations[i * 4 + 3] = -qz / l;
    }
  } else {
    for (let i = 0; i < n; i++, p += 4) {
      let comp = dv.getUint32(p, true);
      const iLargest = (comp >>> 30) & 3;
      let sumSq = 0;
      for (let k = 3; k >= 0; k--) {
        if (k === iLargest) continue;
        const mag = comp & 511;
        const neg = (comp >>> 9) & 1;
        comp >>>= 10;
        const v = Math.SQRT1_2 * (mag / 511);
        q[k] = neg ? -v : v;
        sumSq += v * v;
      }
      q[iLargest] = Math.sqrt(Math.max(0, 1 - sumSq));
      const l = Math.hypot(q[3], q[0], q[1], q[2]) || 1;
      out.rotations[i * 4] = q[3] / l;
      out.rotations[i * 4 + 1] = q[0] / l;
      out.rotations[i * 4 + 2] = -q[1] / l;
      out.rotations[i * 4 + 3] = -q[2] / l;
    }
  }
  onProgress(1);
  return out;
}
