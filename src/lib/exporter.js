// Turns pieces on the desk into PNG images.
// unit: 'piece' (one image per piece) | 'paper' (one per source paper) | 'desk' (one image of everything)
import { drawPiece, pieceBounds } from './desk.js';

/** @typedef {import('./desk.js').Desk} Desk */
/** @typedef {import('./desk.js').Piece} Piece */
/** @typedef {import('./desk.js').Bounds} Bounds */
/** @typedef {{name: string, base: string, pieces: Piece[], bounds: Bounds}} ExportJob 書き出す1ファイル分。base はもとにした名前（ZIP の名前に使う） */
/** @typedef {{name: string, base: string, blob: Blob, url: string, w: number, h: number}} ExportImage 書き出した画像。url は object URL */

/** 書き出す画像の長辺の上限（ピクセル） */
const MAX_SIDE = 4096;

/**
 * ピースの外接矩形をすべて含む矩形に、余白を足して返す。
 * @param {Piece[]} list
 * @param {number} margin 余白
 * @returns {Bounds}
 */
function union(list, margin) {
  const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  for (const p of list) {
    const q = pieceBounds(p);
    b.x0 = Math.min(b.x0, q.x0); b.y0 = Math.min(b.y0, q.y0); b.x1 = Math.max(b.x1, q.x1); b.y1 = Math.max(b.y1, q.y1);
  }
  return { x0: b.x0 - margin, y0: b.y0 - margin, x1: b.x1 + margin, y1: b.y1 + margin };
}

/**
 * 元のファイル名が決まらないとき（複数の紙をまとめるとき）に使う名前（例: "papertear_20261104-1130"）。
 * @returns {string}
 */
export function stamp() {
  const d = new Date(), z = (n) => String(n).padStart(2, '0');
  return `papertear_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
}

/**
 * ファイル名が重なったら「 (2)」のように番号を付けて、すべて別の名前にする。同じ名前の画像を2枚置いたときのため。
 * @param {ExportJob[]} jobs
 * @returns {ExportJob[]}
 */
function uniqueNames(jobs) {
  const used = new Set();
  for (const job of jobs) {
    const head = job.name.replace(/\.png$/, '');
    let name = job.name;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${head} (${n}).png`;
    used.add(name.toLowerCase());
    job.name = name;
  }
  return jobs;
}

/**
 * 書き出すファイルの一覧を作る。描画はしないので、枚数の表示にも使える。
 * ファイル名は元の画像ファイルの名前をもとにする（例: "photo.jpg" → "photo.png" / "photo_piece-01.png"）。
 * @param {Desk} desk
 * @param {'piece'|'paper'|'desk'} unit 書き出しの単位
 * @returns {ExportJob[]}
 */
export function planExport(desk, unit) {
  const list = desk.pieces.slice();
  if (!list.length) return [];
  if (unit === 'piece') {
    const total = new Map(), seen = new Map();
    for (const p of list) total.set(p.paper, (total.get(p.paper) || 0) + 1);
    return uniqueNames(list.map((p) => {
      const i = (seen.get(p.paper) || 0) + 1, w = Math.max(2, String(total.get(p.paper)).length);
      seen.set(p.paper, i);
      return { name: `${p.paper.name}_piece-${String(i).padStart(w, '0')}.png`, base: p.paper.name, pieces: [p], bounds: pieceBounds(p) };
    }));
  }
  if (unit === 'paper') {
    return uniqueNames(desk.papers
      .map((paper) => ({ paper, pieces: list.filter((p) => p.paper === paper) }))
      .filter((g) => g.pieces.length)
      .map((g) => ({ name: `${g.paper.name}.png`, base: g.paper.name, pieces: g.pieces, bounds: union(g.pieces, 16) })));
  }
  const names = new Set(list.map((p) => p.paper.name));
  const base = names.size === 1 ? [...names][0] : stamp();
  return [{ name: `${base}.png`, base, pieces: list, bounds: union(list, 24) }];
}

/**
 * 1ファイル分のピースを PNG に描く。長辺が MAX_SIDE を超えるときは縮小する。
 * @param {ExportJob} job
 * @param {string|null} background 背景色。null なら透明
 * @returns {Promise<ExportImage>}
 */
function render(job, background) {
  const { x0, y0, x1, y1 } = job.bounds, w = x1 - x0, h = y1 - y0;
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d');
  if (background) { g.fillStyle = background; g.fillRect(0, 0, c.width, c.height); }
  g.scale(k, k); g.translate(-x0, -y0);
  for (const p of job.pieces) drawPiece(g, p);
  return new Promise((res) => c.toBlob((blob) => res({ name: job.name, base: job.base, blob, url: URL.createObjectURL(blob), w: c.width, h: c.height }), 'image/png'));
}

/**
 * 机の上のピースを PNG 画像に書き出す。
 * @param {Desk} desk
 * @param {{unit: 'piece'|'paper'|'desk', background: 'none'|'white'|'desk'}} opts 書き出しの単位と背景
 * @returns {Promise<ExportImage[]>}
 */
export function exportImages(desk, { unit, background }) {
  const desktop = getComputedStyle(document.documentElement).getPropertyValue('--desk').trim();
  const bg = background === 'desk' ? desktop : background === 'white' ? '#ffffff' : null;
  return Promise.all(planExport(desk, unit).map((job) => render(job, bg)));
}
