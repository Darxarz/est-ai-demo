// Чертежи учебного примера: рисуются из той же геометрии и тех же слоёв, что и модель
import { t, lang } from './i18n.js';
import { SHEETS } from './psd.js';
import { MATERIALS, ASSEMBLIES } from './model.js';
import { FACADES, holes, toWorld, PARTS, ROOMS, STAIRS, DOOR_IN, T0, H, FLOORS, X0, X1, X2, X3, Z0, Z1, Z2, CELL, WIN, inset } from './d-geo.js';
import { canvasOf, metres } from './d-tex.js';
import { SCHOOL } from './psd.js';
const INK = '#1a2930', MID = '#3c4d56', THIN = '#667780', PAPER = '#fcfbf7', F = "'Onest','Golos Text',sans-serif";
export const mm = v => Math.round(v * 1000).toLocaleString('ru-RU').replace(/\s/g, '\u202f');
const W = {
  school: { ru: 'Школа, учебный пример', kk: 'Мектеп, оқу мысалы' }, sheet: { ru: 'Лист', kk: 'Парақ' },
  cls: { ru: 'Кабинет', kk: 'Сынып' }, cor: { ru: 'Коридор', kk: 'Дәліз' }, lobby: { ru: 'Вестибюль', kk: 'Вестибюль' },
  south: { ru: 'Фасад со двора', kk: 'Аула жақтағы қасбет' }, north: { ru: 'Фасад с улицы', kk: 'Көше жақтағы қасбет' },
  wallS: { ru: 'Стена', kk: 'Қабырға' }, roofS: { ru: 'Крыша', kk: 'Шатыр' }, inn: { ru: 'внутри', kk: 'іште' }, out: { ru: 'снаружи', kk: 'сыртта' },
  rad: { ru: 'Радиатор', kk: 'Радиатор' }, duct: { ru: 'Воздуховод', kk: 'Ауа құбыры' }, unit: { ru: 'Приточная установка', kk: 'Ауа беру қондырғысы' }, mm: { ru: 'мм', kk: 'мм' },
  noSec: { ru: '1–1, главный и западный корпус', kk: '1–1, негізгі және батыс корпус' },
};
export const PLAN = { w: 700, h: 495, s: 0.15, ox: 125, oy: 122 };                    // мм листа → метры модели: x = (mm - ox)*s
const px = x => PLAN.ox + x / PLAN.s, pz = z => PLAN.oy + z / PLAN.s;
export const SMALL = { w: 420, h: 297, s: 0.124 };

const pen = (g, w, c = INK, dash = []) => { g.lineWidth = w * 1.35 + .22; g.strokeStyle = c; g.setLineDash(dash); };
const line = (g, ...p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const text = (g, s, x, y, size, al = 'center', c = INK, w = 400, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.font = `${w + 100} ${size * 1.12}px ${F}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, 0, 0); g.restore(); };
function hatchPoly(g, path, step = 2.2, c = MID, w = .28, box) {
  g.save(); path(); g.clip(); pen(g, w, c); const [x0, y0, x1, y1] = box; g.beginPath();
  for (let d = x0 - (y1 - y0); d < x1; d += step) { g.moveTo(d, y1); g.lineTo(d + (y1 - y0), y0); } g.stroke(); g.restore();
}
function frame(g, w, h, i) {
  g.fillStyle = PAPER; g.fillRect(0, 0, w, h); const k = w > 500 ? 1 : .72;
  pen(g, .8 * k); g.strokeRect(20 * k, 7 * k, w - 27 * k, h - 14 * k); pen(g, .2, THIN); g.strokeRect(1, 1, w - 2, h - 2);
  const S = SHEETS[i], bw = 190 * k, bh = 44 * k, x = w - 7 * k - bw, y = h - 7 * k - bh;                 // основная надпись
  g.fillStyle = PAPER; g.fillRect(x, y, bw, bh); pen(g, .7 * k); g.strokeRect(x, y, bw, bh);
  for (const q of [.24, .82]) line(g, x + bw * q, y, x + bw * q, y + bh); pen(g, .3 * k, MID); for (let r = 1; r < 5; r++) line(g, x, y + bh * r / 5, x + bw * .24, y + bh * r / 5); line(g, x + bw * .12, y, x + bw * .12, y + bh); line(g, x + bw * .24, y + bh * .45, x + bw * .82, y + bh * .45); line(g, x + bw * .82, y + bh * .5, x + bw, y + bh * .5);
  text(g, t(W.school), x + bw * .53, y + bh * .24, 7 * k); { g.font = `700 ${8.2 * k * 1.12}px ${F}`; const f = Math.min(1, bw * .54 / g.measureText(t(S)).width); text(g, t(S), x + bw * .53, y + bh * .73, 8.2 * k * f, 'center', INK, 600); }
  text(g, S.mark, x + bw * .91, y + bh * .27, 9 * k, 'center', INK, 600); text(g, t(W.sheet) + '\u00a0' + (i + 1), x + bw * .91, y + bh * .76, 7 * k);
}
function dim(g, x0, y0, x1, y1, label, size = 7.5, off = 5) {   // размер с засечками
  pen(g, .35, MID); line(g, x0, y0, x1, y1); const v = Math.abs(x1 - x0) < .01;
  for (const [x, y] of [[x0, y0], [x1, y1]]) { pen(g, .8); line(g, x - 2, y + 2, x + 2, y - 2); }
  text(g, label, (x0 + x1) / 2 - (v ? off : 0), (y0 + y1) / 2 - (v ? 0 : off), size, 'center', INK, 400, v ? -Math.PI / 2 : 0);
}
const ring = (g, pts) => { pts.forEach((p, i) => i ? g.lineTo(px(p[0]), pz(p[1])) : g.moveTo(px(p[0]), pz(p[1]))); g.closePath(); };
function walls(g, fill = true) {                               // наружные стены с проёмами
  const path = () => { g.beginPath(); ring(g, SCHOOL.poly); ring(g, inset(T0).reverse()); };
  if (fill) hatchPoly(g, path, 1.9, MID, .3, [px(0), pz(0), px(X3), pz(Z2)]);
  pen(g, .9); path(); g.stroke();
  for (const Fc of FACADES) for (const s of Fc.segs) for (const h of holes(Fc, s, 0)) {
    const q = (x, o) => { const [a, b] = toWorld(s, x, o); return [px(a), pz(b)]; }, a = q(h.x0, 0), b = q(h.x1, 0), c = q(h.x1, -T0), d = q(h.x0, -T0);
    g.fillStyle = PAPER; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.lineTo(...d); g.closePath(); g.fill();
    pen(g, .55); line(g, ...a, ...d); line(g, ...b, ...c); pen(g, .4); line(g, ...a, ...b); line(g, ...c, ...d); line(g, ...q(h.x0, -.26), ...q(h.x1, -.26));
    if (h.door) { pen(g, .35, MID); for (const [x, sg] of [[h.x0, 1], [h.x1, -1]]) { const [cx, cy] = q(x, -T0), [ex, ey] = q(x, -T0 - DOOR_IN.w * 1.4); line(g, cx, cy, ex, ey); } }
  }
}
function parts(g, col = INK, w = .55) {
  pen(g, w, col);
  for (const p of PARTS) {
    const X = p.ax === 'x', cuts = [...p.doors].sort((a, b) => a - b), pt = (u, v) => X ? [px(u), pz(p.at + v)] : [px(p.at + v), pz(u)]; let a = p.a;
    for (const d of [...cuts, null]) { const b = d == null ? p.b : d - DOOR_IN.w / 2; g.beginPath(); for (const q of [pt(a, -p.t / 2), pt(b, -p.t / 2), pt(b, p.t / 2), pt(a, p.t / 2)]) g.lineTo(...q); g.closePath(); g.fillStyle = '#e4e0d5'; g.fill(); g.stroke(); if (d != null) a = d + DOOR_IN.w / 2; }
  }
}
function plan(g) {
  frame(g, PLAN.w, PLAN.h, 0);
  // оси
  const yT = pz(0) - 62, xL = px(0) - 62; pen(g, .3, THIN, [9, 2, 1.5, 2]);
  for (let i = 0; i <= 12; i++) line(g, px(i * 6), yT + 7, px(i * 6), pz(i * 6 <= X1 || i * 6 >= X2 ? Z2 : Z1) + 8);
  const zs = [0, 6, 9, 15, 21, 27, 33, 42]; zs.forEach(z => line(g, xL + 7, pz(z), px(z > 15 ? X1 : X3) + 8, pz(z)));
  for (let i = 0; i <= 12; i++) { g.fillStyle = PAPER; pen(g, .5); g.beginPath(); g.arc(px(i * 6), yT, 7, 0, 7); g.fill(); g.stroke(); text(g, String(i + 1), px(i * 6), yT + .5, 7.5); }
  zs.forEach((z, i) => { const y = pz(z); g.fillStyle = PAPER; pen(g, .5); g.beginPath(); g.arc(xL, y, 7, 0, 7); g.fill(); g.stroke(); text(g, 'АБВГДЕЖИ'[zs.length - 1 - i], xL, y + .5, 7.5); });
  // размеры
  for (let i = 0; i < 12; i++) dim(g, px(i * 6), pz(0) - 22, px(i * 6 + 6), pz(0) - 22, mm(6), 6);
  dim(g, px(0), pz(0) - 40, px(X3), pz(0) - 40, mm(X3), 8); for (let i = 1; i < zs.length; i++) dim(g, px(0) - 22, pz(zs[i - 1]), px(0) - 22, pz(zs[i]), mm(zs[i] - zs[i - 1]), 5.6);
  dim(g, px(0) - 40, pz(0), px(0) - 40, pz(Z2), mm(Z2), 8); dim(g, px(0), pz(Z2) + 26, px(X1), pz(Z2) + 26, mm(X1), 7); dim(g, px(X1), pz(Z2) + 26, px(X2), pz(Z2) + 26, mm(X2 - X1), 7); dim(g, px(X2), pz(Z2) + 26, px(X3), pz(Z2) + 26, mm(X3 - X2), 7);
  parts(g); walls(g);
  // двери с дугой открывания
  pen(g, .4, MID);
  for (const p of PARTS) for (const d of p.doors) { const X = p.ax === 'x', side = p.at === 6 || p.at === X2 + 6 ? -1 : 1, w = DOOR_IN.w, a = d - w / 2, o = side * p.t / 2;
    const cx = X ? px(a) : px(p.at + o), cy = X ? pz(p.at + o) : pz(a), r = w / PLAN.s; g.beginPath(); g.moveTo(cx, cy);
    if (X) { g.lineTo(cx, cy + side * r); g.arc(cx, cy, r, side * Math.PI / 2, 0, side > 0); } else { g.lineTo(cx + side * r, cy); g.arc(cx, cy, r, side > 0 ? 0 : Math.PI, Math.PI / 2, side < 0); } g.stroke(); }
  for (const [a, b] of STAIRS) { pen(g, .4); for (let i = 0; i < 12; i++) { const z = 9.6 + i * .31; line(g, px(a + .1), pz(z), px(b - .1), pz(z)); } line(g, px((a + b) / 2), pz(9.6), px((a + b) / 2), pz(13)); }
  // названия
  let no = 101; for (const r of ROOMS) { const cx = px((r.x0 + r.x1) / 2), cy = pz((r.z0 + r.z1) / 2); if (r.kind === 'class') { g.fillStyle = PAPER; g.fillRect(cx - 13.5, cy - 9, 27, 17); text(g, String(no++), cx, cy - 4.5, 6.4, 'center', INK, 600); text(g, t(W.cls), cx, cy + 4, 5.6, 'center', MID); } if (r.kind === 'lobby') text(g, t(W.lobby), cx, cy, 6, 'center', MID); }
  text(g, t(W.cor), px(30), pz(7.5), 7, 'center', MID); text(g, t(W.cor), px(7.5), pz(27), 7, 'center', MID, 400, -Math.PI / 2); text(g, t(W.cor), px(X2 + 7.5), pz(27), 7, 'center', MID, 400, -Math.PI / 2);
  // крыльцо и линия разреза 1–1 через западный корпус
  pen(g, .5); for (let i = 0; i < 4; i++) g.strokeRect(px(33 - i * .32), pz(Z1), (6 + i * .64) / PLAN.s, (1.8 + i * .32) / PLAN.s);
  for (const x of [-3.4, X1 + 3.4]) { const s = x < 0 ? 1 : -1; pen(g, 1.6); line(g, px(x), pz(24), px(x + s * 1.6), pz(24)); pen(g, .5); line(g, px(x), pz(24), px(x), pz(24) - 12); text(g, '1', px(x) - s * 6, pz(24) - 8, 9, 'center', INK, 600); }
  // север
  const nx = PLAN.w - 50, ny = 52; pen(g, .5); g.beginPath(); g.arc(nx, ny, 13, 0, 7); g.stroke(); g.fillStyle = INK; g.beginPath(); g.moveTo(nx, ny - 18); g.lineTo(nx + 5, ny + 9); g.lineTo(nx, ny + 4); g.closePath(); g.fill(); g.beginPath(); g.moveTo(nx, ny - 18); g.lineTo(nx - 5, ny + 9); g.lineTo(nx, ny + 4); g.closePath(); g.stroke(); text(g, lang === 'kk' ? 'С' : 'С', nx, ny - 25, 8, 'center', INK, 600);
}
export const EL = { s: 4.45, x: 50, y1: 118, y2: 222 };        // фасады: мм листа на метр
function elevation(g, y, south) {
  const s = EL.s, X = x => EL.x + (south ? x : X3 - x) * s, Y = h => y - h * s, top = FLOORS * H + .6;
  const blk = (a, b, h) => { const l = Math.min(X(a), X(b)), w = Math.abs(X(b) - X(a)); g.fillStyle = PAPER; g.fillRect(l, Y(h), w, h * s); pen(g, .6); g.strokeRect(l, Y(h), w, h * s); pen(g, .3, MID); g.strokeRect(l - .6, Y(h) - 1.6, w + 1.2, 1.6); };
  blk(X0, X3, top + .9); if (south) { blk(X0, X1, top + .9); blk(X2, X3, top + .9); }
  pen(g, .4); g.strokeRect(X(24) - 6, Y(top + 2.7), 24, 1.8 * s); g.strokeRect(X(48) - 6, Y(top + 2.7), 24, 1.8 * s);
  pen(g, .25, MID); for (let f = 0; f <= FLOORS; f++) line(g, X(X0), Y(.6 + f * H), X(X3), Y(.6 + f * H));
  const wins = [];
  for (const Fc of FACADES) for (const q of Fc.segs) { if ((south && q.n[1] < .9) || (!south && q.n[1] > -.9)) continue;
    for (let f = 0; f < FLOORS; f++) for (const h of holes(Fc, q, f)) { const a = toWorld(q, h.x0, 0)[0], b = toWorld(q, h.x1, 0)[0], l = Math.min(X(a), X(b)), w = Math.abs(X(b) - X(a)), yy = Y(.6 + f * H + h.y1), hh = (h.y1 - h.y0) * s;
      g.fillStyle = '#eef1f0'; g.fillRect(l, yy, w, hh); pen(g, .45); g.strokeRect(l, yy, w, hh); pen(g, .25, MID); if (h.door) { for (let i = 1; i < 4; i++) line(g, l + w * i / 4, yy, l + w * i / 4, yy + hh); } else { line(g, l + w * .64, yy, l + w * .64, yy + hh); line(g, l, yy + hh * .28, l + w * .64, yy + hh * .28); } wins.push([l, yy, w, hh]); } }
  if (south) { pen(g, .5); g.fillStyle = PAPER; g.fillRect(X(32.6), Y(3.75), 6.8 * s, 1.1); g.strokeRect(X(32.6), Y(3.75), 6.8 * s, 1.1); for (const x of [33, 39]) line(g, X(x), Y(3.7), X(x), Y(0)); }
  pen(g, 1); line(g, EL.x - 14, y, EL.x + X3 * s + 14, y);
  for (let f = 0; f <= FLOORS; f++) { const h = .6 + f * H, x = EL.x + X3 * s + 5; pen(g, .3, MID); line(g, x - 3, Y(h), x + 9, Y(h)); line(g, x + 1, Y(h), x + 3, Y(h) - 3, x + 5, Y(h)); text(g, (f ? '+' : '') + (f * H).toFixed(3).replace('.', ','), x + 3, Y(h) - 6, 4.6, 'left', INK); }
  return wins;
}
export const SEC = { x: 52, y: 58, k: 190, h: 146, rx: 200, ry: 92, rk: 190, rw: 88 };      // k: мм листа на метр толщины
function pat(g, m, k) { const c = canvasOf(m), p = g.createPattern(c, 'repeat'), [a, b] = metres(m); p.setTransform(new DOMMatrix().scale(a * k / c.width, b * k / c.height)); return p; }
function section(g) {
  frame(g, SMALL.w, SMALL.h, 2);
  const S = SEC, lw = ASSEMBLIES.brick510.layers, lr = ASSEMBLIES.roofclay.layers, thick = ls => ls.reduce((s, l) => s + l.d, 0);
  text(g, t(W.wallS), S.x + 52, 26, 9.5, 'center', INK, 600); text(g, t(W.roofS), S.rx + S.rw / 2, 26, 9.5, 'center', INK, 600);
  let x = S.x; g.globalAlpha = .8;
  for (const l of lw) { const w = l.d * S.k; g.fillStyle = pat(g, l.m, 95); g.fillRect(x, S.y, w, S.h); x += w; } g.globalAlpha = 1; x = S.x;
  for (const l of lw) { const w = l.d * S.k; pen(g, .6); g.strokeRect(x, S.y, w, S.h); x += w; }
  pen(g, .5); for (const y of [S.y, S.y + S.h]) line(g, S.x - 8, y, S.x + 46, y, S.x + 50, y - 5, S.x + 56, y + 5, S.x + 60, y, x + 8, y);
  dim(g, S.x, S.y + S.h + 14, x, S.y + S.h + 14, mm(thick(lw)), 7.5, 4.6);
  text(g, t(W.inn), S.x - 13, S.y + S.h / 2, 7, 'center', MID, 400, -Math.PI / 2); text(g, t(W.out), x + 13, S.y + S.h - 22, 7, 'center', MID, 400, -Math.PI / 2);
  // выноски слоёв
  const lead = (ls, ax, ay, tx, ty, vert) => { let o = 0; ls.forEach((l, i) => { const c = o + l.d / 2; o += l.d; const X = vert ? ax + c * S.k : ax, Y = vert ? ay : ay - c * S.rk; pen(g, .35); g.fillStyle = INK; g.beginPath(); g.arc(X, Y, 1, 0, 7); g.fill(); const yy = ty + (ls.length - 1 - i) * 11.5; line(g, X, Y, vert ? X : tx - 5, yy, tx, yy); g.font = `400 6.6px ${F}`; text(g, `${t(MATERIALS[l.m].name)}, ${mm(l.d)} ${t(W.mm)}`, tx + 1.5, yy - 3.8, 6.4, 'left'); line(g, tx, yy, tx + 104, yy); }); };
  let y = S.ry + 40; const y0 = y; g.globalAlpha = .8; for (const l of lr) { const h = l.d * S.rk; g.fillStyle = pat(g, l.m, 95); g.fillRect(S.rx, y - h, S.rw, h); y -= h; } g.globalAlpha = 1; y = y0;
  for (const l of lr) { const h = l.d * S.rk; pen(g, .6); g.strokeRect(S.rx, y - h, S.rw, h); if (l.m === 'hollow') for (let i = 0; i < 4; i++) { g.fillStyle = PAPER; g.beginPath(); g.arc(S.rx + 11 + i * 22, y - h / 2, 8.5, 0, 7); g.fill(); g.stroke(); } y -= h; }
  dim(g, S.rx - 9, y0, S.rx - 9, y, mm(thick(lr)), 7, 4.6); text(g, t(W.out), S.rx + S.rw / 2, y - 6, 7, 'center', MID); text(g, t(W.inn), S.rx + S.rw / 2, y0 + 7, 7, 'center', MID);
  lead(lr, S.rx + S.rw - 8, y0, S.rx + S.rw + 14, y0 - 66, false);
  { let o = 0; lw.forEach((l, i) => { const X = S.x + (o + l.d / 2) * S.k, Y = S.y + S.h * (.3 + i * .0) + 0, sy = 177 + i * 11; o += l.d; pen(g, .35); g.fillStyle = INK; g.beginPath(); g.arc(X, sy - 0, 1, 0, 7); g.fill(); line(g, X, sy, S.rx - 16, sy, S.rx + 84, sy); text(g, `${t(MATERIALS[l.m].name)}, ${mm(l.d)} ${t(W.mm)}`, S.rx - 14, sy - 4, 6.4, 'left'); }); }
  text(g, t(W.noSec), S.x + 60, 41, 6.6, 'center', INK);
}
export const HV = { s: 4.35, x: 54, y: 36 };
function heat(g) {
  frame(g, SMALL.w, SMALL.h, 3); const s = HV.s, X = x => HV.x + x * s, Y = z => HV.y + z * s;
  g.save(); g.translate(HV.x - PLAN.ox * s * PLAN.s, HV.y - PLAN.oy * s * PLAN.s); g.scale(s * PLAN.s, s * PLAN.s); parts(g, THIN, .5); pen(g, .9, MID); g.beginPath(); ring(g, SCHOOL.poly); ring(g, inset(T0)); g.stroke(); g.restore();
  g.fillStyle = INK; for (const Fc of FACADES) for (const q of Fc.segs) for (const h of holes(Fc, q, 0)) { if (h.door) continue; const [a, b] = toWorld(q, h.x0 + .2, -T0 - .35), [c, d] = toWorld(q, h.x1 - .2, -T0 - .75); g.fillRect(Math.min(X(a), X(c)), Math.min(Y(b), Y(d)), Math.max(Math.abs(X(a) - X(c)), 1.2), Math.max(Math.abs(Y(b) - Y(d)), 1.2)); }
  pen(g, 1.6); line(g, X(7.5), Y(39), X(7.5), Y(7.5), X(X2 + 7.5), Y(7.5), X(X2 + 7.5), Y(39)); pen(g, .5); for (let x = 3; x < 72; x += 6) line(g, X(x), Y(7.5), X(x), Y(3.4)); for (const c of [7.5, X2 + 7.5]) for (const z of [18, 24, 30, 37]) line(g, X(c - 4), Y(z), X(c + 4), Y(z));
  g.fillStyle = PAPER; pen(g, .8); for (const x of [24, 48]) { g.fillRect(X(x) - 11, Y(7.5) - 6, 22, 12); g.strokeRect(X(x) - 11, Y(7.5) - 6, 22, 12); line(g, X(x) - 11, Y(7.5) + 6, X(x) + 11, Y(7.5) - 6); }
  const ly = 234; pen(g, 1.6); line(g, 30, ly, 44, ly); text(g, t(W.duct), 48, ly, 6.6, 'left'); g.fillStyle = INK; g.fillRect(30, ly + 10, 14, 2.4); text(g, t(W.rad), 48, ly + 11.5, 6.6, 'left'); pen(g, .8); g.strokeRect(31, ly + 19, 12, 7); line(g, 31, ly + 26, 43, ly + 19); text(g, t(W.unit), 48, ly + 23, 6.6, 'left');
}
function face(g) { frame(g, SMALL.w, SMALL.h, 1); text(g, t(W.south), EL.x + X3 * EL.s / 2, EL.y1 - 78, 9, 'center', INK, 600); text(g, t(W.north), EL.x + X3 * EL.s / 2, EL.y2 - 74, 9, 'center', INK, 600); elevation(g, EL.y1, true); elevation(g, EL.y2, false); }
const DRAW = [plan, face, section, heat];
// Рисует лист i на холст; px: ширина холста в пикселях
export function drawSheet(i, canvas, width) {
  const S = i ? SMALL : PLAN; canvas.width = width; canvas.height = Math.round(width * S.h / S.w);
  const g = canvas.getContext('2d', { willReadFrequently: true }), k = width / S.w; g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = 'butt'; g.lineJoin = 'miter'; DRAW[i](g); return canvas;
}
export { PAPER, px, pz, pat };
