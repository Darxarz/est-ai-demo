// Геометрия школы: одна и та же для чертежей и для 3D. Метры, x на восток, z на юг, y вверх.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { SCHOOL } from './psd.js';
import { FLOOR_H } from './engine.js';
import { GUESS } from './model.js';

export const H = FLOOR_H, T0 = 0.55, BASE = 0.6, CELL = 3, SLAB = 0.23, FLOORS = SCHOOL.floors;
export const WIN = { w: 1.8, h: 1.8, sill: 1.0 }, DOOR = { w: 3.6, top: 2.8, at: 21 };
const uniq = i => [...new Set(SCHOOL.poly.map(p => p[i]))].sort((a, b) => a - b);
export const [X0, X1, X2, X3] = uniq(0), [Z0, Z1, Z2] = uniq(1);
const GAP = 0.005;

// Отрезок фасада a→b идёт в порядке обхода контура. ca, cb: угол на конце (1 внешний, -1 внутренний, 0 продолжение стены).
// Местная ось x идёт от b к a, z наружу. peel: у какого конца слои сняты ступенями, чтобы их было видно
const seg = (a, b, ca, cb, cells, peel) => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (a[0] - b[0]) / L, uz = (a[1] - b[1]) / L;
  const n = Math.round(L / CELL);
  return { a, b, ca, cb, L, u: [ux, uz], n: [-uz, ux], peel, cells: cells === 'all' ? [...Array(n).keys()] : cells };
};
const FAC = [
  { id: 'N',  block: 'main', side: 'street', segs: [seg([X0,Z0],[X3,Z0], 1, 1, 'all', 'b')] },
  { id: 'ME', block: 'main', side: 'east',   segs: [seg([X3,Z0],[X3,Z1], 1, 0, [2], 'a')] },
  { id: 'EO', block: 'east', side: 'street', segs: [seg([X3,Z1],[X3,Z2], 0, 1, 'all', 'b'), seg([X3,Z2],[X2,Z2], 1, 1, [2], 'a')] },
  { id: 'EC', block: 'east', side: 'court',  segs: [seg([X2,Z2],[X2,Z1], 1, -1, 'all')] },
  { id: 'MC', block: 'main', side: 'court',  segs: [seg([X2,Z1],[X1,Z1], -1, -1, 'all')], door: true },
  { id: 'WC', block: 'west', side: 'court',  segs: [seg([X1,Z1],[X1,Z2], -1, 1, 'all', 'b')] },
  { id: 'WO', block: 'west', side: 'street', segs: [seg([X1,Z2],[X0,Z2], 1, 1, [2], 'a'), seg([X0,Z2],[X0,Z1], 1, 0, 'all')] },
  { id: 'MW', block: 'main', side: 'west',   segs: [seg([X0,Z1],[X0,Z0], 0, 1, [2])] },
];
export const FACADES = FAC;
export function holes(fac, s, f) {
  const out = s.cells.filter(c => !(fac.door && f === 0 && (c === 6 || c === 7)))
    .map(c => ({ x0: c * CELL + (CELL - WIN.w) / 2, x1: c * CELL + (CELL + WIN.w) / 2, y0: WIN.sill, y1: WIN.sill + WIN.h }));
  if (fac.door && f === 0) out.push({ x0: DOOR.at - DOOR.w / 2, x1: DOOR.at + DOOR.w / 2, y0: SLAB, y1: DOOR.top, door: true });
  return out;
}
export const toWorld = (s, x, o) => [s.b[0] + s.u[0] * x + s.n[0] * o, s.b[1] + s.u[1] * x + s.n[1] * o];
export const segMatrix = s => new THREE.Matrix4().set(s.u[0], 0, s.n[0], s.b[0], 0, 1, 0, 0, s.u[1], 0, s.n[1], s.b[1], 0, 0, 0, 1);

export const ROOFS = [
  { id: 'RM', block: 'main', rect: [X0, Z0, X3, Z1], edges: [[X0,Z0,X3,Z0],[X3,Z0,X3,Z1],[X2,Z1,X1,Z1],[X0,Z1,X0,Z0]] },
  { id: 'RW', block: 'west', rect: [X0, Z1, X1, Z2], edges: [[X1,Z1,X1,Z2],[X1,Z2,X0,Z2],[X0,Z2,X0,Z1]] },
  { id: 'RE', block: 'east', rect: [X2, Z1, X3, Z2], edges: [[X3,Z1,X3,Z2],[X3,Z2,X2,Z2],[X2,Z2,X2,Z1]] },
];
// Элементы для calcModel. У восточного корпуса в учебных документах нет разреза стены и крыши и нет марки одной группы окон
export function makeElements() {
  const el = [], unk = id => /^E[OC]\d$/.test(id) || id === 'RE' || id === 'EO1w';
  const push = e => { const u = unk(e.id); el.push({ ...e, asm: u ? null : GUESS[e.type], src: u ? 'none' : 'psd', unknown: u }); };
  for (const F of FAC) for (let f = 0; f < FLOORS; f++) {
    const hs = F.segs.flatMap(s => holes(F, s, f)), wa = hs.reduce((q, h) => q + (h.x1 - h.x0) * (h.y1 - h.y0), 0);
    push({ id: F.id + f, type: 'wall', f, fac: F, block: F.block, side: F.side, area: F.segs.reduce((q, s) => q + s.L, 0) * H - wa });
    push({ id: F.id + f + 'w', type: 'window', f, fac: F, block: F.block, side: F.side, area: wa, count: hs.filter(h => !h.door).length });
  }
  for (const R of ROOFS) push({ id: R.id, type: 'roof', f: FLOORS, roof: R, block: R.block, area: (R.rect[2] - R.rect[0]) * (R.rect[3] - R.rect[1]) });
  return el;
}

// Контур слоя с проёмами; если край слоя попал на окно, контур обходит его
function layerShape(L, hs, from, to) {
  const top = H - GAP, s = new THREE.Shape(), l = hs.find(h => h.x0 < from && h.x1 > from), r = hs.find(h => h.x0 < to && h.x1 > to);
  s.moveTo(from, 0); s.lineTo(to, 0);
  if (r) { s.lineTo(to, r.y0); s.lineTo(r.x0, r.y0); s.lineTo(r.x0, r.y1); s.lineTo(to, r.y1); }
  s.lineTo(to, top); s.lineTo(from, top);
  if (l) { s.lineTo(from, l.y1); s.lineTo(l.x1, l.y1); s.lineTo(l.x1, l.y0); s.lineTo(from, l.y0); }
  s.closePath();
  for (const h of hs) if (h.x0 >= from && h.x1 <= to) { const p = new THREE.Path(); p.moveTo(h.x0, h.y0); p.lineTo(h.x0, h.y1); p.lineTo(h.x1, h.y1); p.lineTo(h.x1, h.y0); p.closePath(); s.holes.push(p); }
  return s;
}
// Стена элемента по слоям: возвращает по одной геометрии на слой. layers изнутри наружу
export function wallGeos(F, f, layers, peel = true) {
  const core = layers.findIndex(l => l.d >= 0.15), nOut = core < 0 ? 0 : layers.length - 1 - core;
  let o = -T0;
  return layers.map((l, i) => {
    const o0 = o, d = l.d; o += d;
    const step = peel && i > core && core >= 0 ? (nOut === 1 ? 3 : 3 * (i - core) / nOut) : 0;
    const parts = F.segs.map(s => {
      const from = step && s.peel === 'b' ? step : 0, to = step && s.peel === 'a' ? s.L - step : s.L;
      const g = new THREE.ExtrudeGeometry(layerShape(s.L, holes(F, s, f), from, to), { depth: Math.max(d - GAP, 0.004), bevelEnabled: false });
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), w = o0 + GAP + p.getZ(k);
        if (!from && Math.abs(x) < 1e-4) p.setX(k, -s.cb * w);
        else if (to === s.L && Math.abs(x - s.L) < 1e-4) p.setX(k, s.L + s.ca * w);
        p.setZ(k, w);
      }
      g.clearGroups(); g.applyMatrix4(segMatrix(s)); return g;
    });
    return parts.length > 1 ? mergeGeometries(parts) : parts[0];
  });
}
export function rectShape([x0, z0, x1, z1]) { const s = new THREE.Shape(); s.moveTo(x0, z0); s.lineTo(x1, z0); s.lineTo(x1, z1); s.lineTo(x0, z1); s.closePath(); return s; }
// Плоская плита из контура (x,z), верх на высоте y
export function plate(shape, y, d) { const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, y, 0); g.clearGroups(); return g; }
export function roofGeos(R, layers) {
  let y = 0; const [x0, z0, x1, z1] = R.rect, g = GAP, a = R.id === 'RM' ? g : -g, b = g; // на стыке главного корпуса с крыльями зазора нет
  return layers.map(l => { y += l.d; return plate(rectShape([x0 + g, z0 + a, x1 - g, z1 - b]), y - GAP, l.d - GAP); });
}
export const inset = d => SCHOOL.poly.map((p, i, a) => {
  const q = a[(i + 1) % a.length], r = a[(i + a.length - 1) % a.length], n = (s, e) => { const L = Math.hypot(e[0]-s[0], e[1]-s[1]); return [(e[1]-s[1]) / L, -(e[0]-s[0]) / L]; };
  const n1 = n(r, p), n2 = n(p, q); return [p[0] - d * (n1[0] + n2[0]), p[1] - d * (n1[1] + n2[1])];
});
export const polyShape = pts => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath(); return s; };

// Внутренние стены: ось, положение, от, до, двери (центры). t: толщина
const cor = [], mk = (ax, at, a, b, doors = [], t = 0.25) => cor.push({ ax, at, a, b, doors, t });
const C1 = 6, C2 = 9, W2 = X2 + 6, W3 = X2 + 9;            // коридоры: z 6–9 в главном корпусе, x 6–9 и 63–66 в крыльях
mk('x', C1, X0, X3, [...Array(12).keys()].map(i => i * 6 + 1.3));
mk('x', C2, X0, 6, [4.6]); mk('x', C2, 9, 18, [10.4, 16.5]); mk('x', C2, 21, 33, [22.4, 28.4]);
mk('x', C2, 39, 51, [43.6, 49.6]); mk('x', C2, 54, W2, [55.5, 61.6]); mk('x', C2, W3, X3, [67.4]);
for (const x of [6, 9, W2, W3]) mk('z', x, C2, Z2, [16.4, 22.4, 28.4, 34.4]);
for (let x = 6; x < 72; x += 6) mk('z', x, Z0, C1, [], 0.14);
for (const x of [15, 18, 21, 27, 33, 39, 45, 51, 54, 57]) mk('z', x, C2, Z1, [], 0.14);
for (const z of [15, 21, 27, 33]) { mk('x', z, X0, 6, [], 0.14); mk('x', z, 9, X1, [], 0.14); mk('x', z, X2, W2, [], 0.14); mk('x', z, W3, X3, [], 0.14); }
export const PARTS = cor.map(p => {                         // концы не заходят в наружные стены
  const lim = p.ax === 'x' ? [X0, X3] : [Z0, Z2], q = { ...p };
  if (p.a === lim[0]) q.a += T0; if (p.b === lim[1]) q.b -= T0;
  if (p.ax === 'x' && p.at > Z1 - 1 && p.b === X1) q.b -= T0; if (p.ax === 'x' && p.at > Z1 - 1 && p.a === X2) q.a += T0;
  if (p.ax === 'z' && p.b === Z1) q.b -= T0;
  return q;
});
export const STAIRS = [[18, 21], [51, 54]];
export const DOOR_IN = { w: 1.0, h: 2.1 };
// Классы: прямоугольник, где доска
export const ROOMS = [];
const room = (x0, z0, x1, z1, kind) => ROOMS.push({ x0, z0, x1, z1, kind });
for (let i = 0; i < 12; i++) room(i * 6, Z0, i * 6 + 6, C1, 'class');
room(0, C2, 6, Z1, 'class'); room(9, C2, 15, Z1, 'class'); room(15, C2, 18, Z1, 'wc'); room(18, C2, 21, Z1, 'stair'); room(21, C2, 27, Z1, 'class'); room(27, C2, 33, Z1, 'class');
room(33, C2, 39, Z1, 'lobby'); room(39, C2, 45, Z1, 'class'); room(45, C2, 51, Z1, 'class'); room(51, C2, 54, Z1, 'stair'); room(54, C2, 57, Z1, 'wc'); room(57, C2, 63, Z1, 'class'); room(66, C2, 72, Z1, 'class');
for (const x of [0, 9, X2, W3]) { for (const z of [15, 21, 27]) room(x, z, x + 6, z + 6, 'class'); room(x, 33, x + 6, Z2, 'class'); }

// Сборщик прямоугольных деталей в одну геометрию: цвет вершин и развёртка в метрах
export class Build {
  p = []; n = []; u = []; c = []; m = null;
  quad(a, b, c, d, nn, uv, col) {
    for (const [v, t] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { this.p.push(...v); this.n.push(...nn); this.u.push(...uv[t]); this.c.push(col.r, col.g, col.b); }
  }
  box(x0, y0, z0, x1, y1, z1, color = '#ffffff') {
    const k = new THREE.Color(color), q = (a, b, c, d, n, f) => this.quad(a, b, c, d, n, [a, b, c, d].map(f), k), xy = v => [v[0], v[1]], zy = v => [v[2], v[1]], xz = v => [v[0], v[2]];
    q([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[0,0,1],xy); q([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[0,0,-1],xy);
    q([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[1,0,0],zy); q([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[-1,0,0],zy);
    q([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],[0,1,0],xz); q([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-1,0],xz);
    return this;
  }
  add(geo, color = '#ffffff', mat) {                         // готовая геометрия three.js
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()); if (mat) g.applyMatrix4(mat);
    const k = new THREE.Color(color), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.u.push(U.getX(i), U.getY(i)); this.c.push(k.r, k.g, k.b); }
    return this;
  }
  cyl(x, y0, z, r, y1, color, seg = 14) { return this.add(new THREE.CylinderGeometry(r, r, y1 - y0, seg), color, new THREE.Matrix4().makeTranslation(x, (y0 + y1) / 2, z)); }
  geo() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); return g;
  }
}
