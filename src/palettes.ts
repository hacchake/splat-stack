// レトロ風プリセットで使う固定パレットとカスタムパレット読み込み
export type RGB = [number, number, number];
const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

/** ゲームボーイ風の4階調（暗い→明るい） */
export const GAMEBOY: RGB[] = ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'].map(hex);

/** ファミコン風（よく使われるNESの色表） */
export const NES: RGB[] = [
  '#7c7c7c', '#0000fc', '#0000bc', '#4428bc', '#940084', '#a80020', '#a81000', '#881400', '#503000', '#007800', '#006800',
  '#005800', '#004058', '#000000', '#bcbcbc', '#0078f8', '#0058f8', '#6844fc', '#d800cc', '#e40058', '#f83800', '#e45c10',
  '#ac7c00', '#00b800', '#00a800', '#00a844', '#008888', '#f8f8f8', '#3cbcfc', '#6888fc', '#9878f8', '#f878f8', '#f85898',
  '#f87858', '#fca044', '#f8b800', '#b8f818', '#58d854', '#58f898', '#00e8d8', '#787878', '#fcfcfc', '#a4e4fc', '#b8b8f8',
  '#d8b8f8', '#f8b8f8', '#f8a4c0', '#f0d0b0', '#fce0a8', '#f8d878', '#d8f878', '#b8f8b8', '#b8f8d8', '#00fcfc', '#f8d8f8',
].map(hex);

/** PICO-8 の16色 */
export const PICO8: RGB[] = [
  '#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
  '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa',
].map(hex);

/** Sweetie 16（ドット絵で人気の16色パレット） */
export const SWEETIE16: RGB[] = [
  '#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179',
  '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57',
].map(hex);

/** ENDESGA 32（ドット絵で定番の32色パレット） */
export const ENDESGA32: RGB[] = [
  '#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633',
  '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e',
  '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
  '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569',
].map(hex);

export function nearest(pal: RGB[], r: number, g: number, b: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < pal.length; i++) {
    const dr = pal[i][0] - r, dg = pal[i][1] - g, db = pal[i][2] - b;
    const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Lospec 等の .hex / .pal テキストからパレット（最大256色）を読み取る */
export function parsePaletteText(text: string): RGB[] {
  const out: RGB[] = [];
  const seen = new Set<number>();
  const lines = text.split(/\r?\n/);
  const isJasc = lines[0]?.trim() === 'JASC-PAL';
  for (let idx = 0; idx < lines.length && out.length < 256; idx++) {
    const line = lines[idx].trim();
    if (!line || line.startsWith(';') || line.startsWith('//')) continue;
    if (isJasc && idx < 3) continue;
    const hexMatch = line.match(/^#?([0-9a-fA-F]{6})\b/);
    let c: RGB | null = null;
    if (hexMatch) {
      const h = hexMatch[1];
      c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    } else {
      const rgbMatch = line.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\b/);
      if (rgbMatch) {
        const r = Number(rgbMatch[1]), g = Number(rgbMatch[2]), b = Number(rgbMatch[3]);
        if (r <= 255 && g <= 255 && b <= 255) c = [r, g, b];
      }
    }
    if (!c) continue;
    const key = (c[0] << 16) | (c[1] << 8) | c[2];
    if (!seen.has(key)) { seen.add(key); out.push(c); }
  }
  if (!out.length) throw new Error('パレットファイルから色を読み取れませんでした（.hex / .pal / .png に対応）');
  return out;
}

/** パレット用の PNG 画像から重複を除いた色（最大256色）を取り出す */
export async function parsePaletteImage(file: Blob): Promise<RGB[]> {
  const bmp = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const out: RGB[] = [];
  const seen = new Set<number>();
  const step = Math.max(1, Math.floor((data.length / 4) / 65536));
  for (let p = 0; p < data.length && out.length < 256; p += step * 4) {
    if (data[p + 3] < 128) continue;
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const key = (r << 16) | (g << 8) | b;
    if (!seen.has(key)) { seen.add(key); out.push([r, g, b]); }
  }
  if (!out.length) throw new Error('画像から不透明な色が見つかりませんでした');
  return out;
}
