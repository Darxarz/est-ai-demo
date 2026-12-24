// Вариант «c»: гость рисует контур, контур встаёт зданием, здание считается вживую (engine.js, слои стен в psd.js, языки в i18n.js).
// Разделы: данные → распознавание контура → сцена → построение здания → доска (рисование, подписи) → ход показа → колонка → лист расчёта.
import * as THREE from 'three';
import { LineSegments2 } from './vendor/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { calc, area, CITIES, MEASURES, FLOOR_H, WWR, T_IN } from './engine.js';
import { WALL, ROOF, WOOL, R as sumR, UNIF } from './psd.js';
import { t as tr, lang, LANGS, MON, apply, setLang, onLang } from './i18n.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const REDUCED = matchMedia('(prefers-reduced-motion:reduce)').matches;
const NB = '\u00a0', TS = '\u202f';                       // неразрывный и тонкий пробелы
const num = n => Math.round(n).toLocaleString('ru-RU').replace(/[\u00a0\u202f]/g, TS);
const plural = (n, a, b, c) => { const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c; };
const T = (ru, kk) => ({ ru, kk }), both = (ru, kk) => `data-ru="${ru}" data-kk="${kk}"`;       // надпись на двух языках
const wallsText = n => T(`${n}${NB}${plural(n, 'стена', 'стены', 'стен')}`, `${n}${NB}қабырға`);
const floorsText = n => T(`${n}${NB}${plural(n, 'этаж', 'этажа', 'этажей')}`, `${n}${NB}қабат`);
const dec = (v, d = 1) => v.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/[\u00a0\u202f]/g, TS).replace('-', '−');   // запятая в числах одинакова в обоих языках
// Деньги: от миллиона в миллионах с одним знаком, меньше миллиона в тысячах
const money = v => v >= 999500 ? `${dec(v / 1e6)}${NB}млн${NB}₸` : `${num(Math.max(0, v) / 1e3)}${NB}${tr(T('тыс.', 'мың'))}${NB}₸`;
const kwh = v => { const t = v / 1000; return t < 10 ? dec(t) : num(t); };   // тыс. кВт·ч

const PRESETS = [
  { id: 'school', name: T('Школа', 'Мектеп'), floors: 3, poly: [[-36,-22],[-20,-22],[-20,-7],[20,-7],[20,-22],[36,-22],[36,22],[20,22],[20,9],[-20,9],[-20,22],[-36,22]] },
  { id: 'hospital', name: T('Больница', 'Аурухана'), floors: 5, poly: [[-46,-22],[46,-22],[46,22],[30,22],[30,-6],[8,-6],[8,22],[-8,22],[-8,-6],[-30,-6],[-30,22],[-46,22]] },
  { id: 'house', name: T('Жилой дом', 'Тұрғын үй'), floors: 9, poly: [[-42,-10],[0,-10],[0,-4],[42,-4],[42,10],[0,10],[0,4],[-42,4]] },
  { id: 'yard', name: T('Двор-колодец', 'Ішкі аула'), floors: 5, poly: [[-32,-32],[32,-32],[32,32],[5,32],[5,17],[17,17],[17,-17],[-17,-17],[-17,17],[-5,17],[-5,32],[-32,32]] },
];
const PARTS = [['roof', T('Крыша', 'Шатыр')], ['walls', T('Стены', 'Қабырға')], ['floor', T('Пол', 'Еден')], ['air', T('Воздух', 'Ауа')], ['windows', T('Окна', 'Терезе')]];
const OWN = T('Ваше здание', 'Сіздің ғимаратыңыз');
const S = { mode: 'intro', name: OWN, preset: null, poly: null, floors: 3, city: 'astana', on: [], busy: false };

/* ---------- Распознавание контура ---------- */

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pathLen = (p, closed) => p.reduce((s, q, i) => s + (i ? dist(q, p[i - 1]) : closed ? dist(q, p[p.length - 1]) : 0), 0);
const bbox = p => { const x = p.map(q => q[0]), z = p.map(q => q[1]); return [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)]; };
function rdp(p, eps) {
  if (p.length < 3) return p.slice();
  const a = p[0], b = p[p.length - 1], L = dist(a, b); let im = 0, dm = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = L < 1e-6 ? dist(p[i], a) : Math.abs((b[0]-a[0])*(a[1]-p[i][1]) - (a[0]-p[i][0])*(b[1]-a[1])) / L;
    if (d > dm) { dm = d; im = i; }
  }
  return dm > eps ? [...rdp(p.slice(0, im + 1), eps).slice(0, -1), ...rdp(p.slice(im), eps)] : [a, b];
}
function rdpRing(p, eps) {                                  // начинаем с самой дальней точки: это всегда угол
  const c = [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  const far = o => p.reduce((m, q, i) => dist(q, o) > dist(p[m], o) ? i : m, 0);
  const i = far(c), r = [...p.slice(i), ...p.slice(0, i)], c2 = r[0];
  const j = r.reduce((m, q, k) => dist(q, c2) > dist(r[m], c2) ? k : m, 0);
  return [...rdp(r.slice(0, j + 1), eps).slice(0, -1), ...rdp([...r.slice(j), r[0]], eps).slice(0, -1)];
}
function cross(a, b, c, d) {                                // точка пересечения отрезков
  const r = [b[0]-a[0], b[1]-a[1]], s = [d[0]-c[0], d[1]-c[1]], k = r[0]*s[1] - r[1]*s[0];
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0]-a[0])*s[1] - (c[1]-a[1])*s[0]) / k, u = ((c[0]-a[0])*r[1] - (c[1]-a[1])*r[0]) / k;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? [a[0] + r[0]*t, a[1] + r[1]*t] : null;
}
function untangle(p) {                                      // самопересечения: оставляем большую петлю
  for (let guard = 0; guard < 60; guard++) {
    const n = p.length; let hit = null;
    for (let i = 0; i < n && !hit; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const x = cross(p[i], p[i+1], p[j], p[(j+1) % n]);
      if (x) { hit = [[x, ...p.slice(i + 1, j + 1)], [x, ...p.slice(j + 1), ...p.slice(0, i + 1)]]; break; }
    }
    if (!hit) return p;
    p = Math.abs(area(hit[0])) > Math.abs(area(hit[1])) ? hit[0] : hit[1];
  }
  return p;
}
const rot = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return p.map(([x, z]) => [x*c - z*s, x*s + z*c]); };
function mainAngle(p, closed) {                             // главное направление стен, по модулю 90°
  let x = 0, y = 0, L = 0;
  for (let i = closed ? 0 : 1; i < p.length; i++) {
    const a = p[(i || p.length) - 1], b = p[i], l = dist(a, b), t = Math.atan2(b[1]-a[1], b[0]-a[0]) * 4;
    x += l * Math.cos(t); y += l * Math.sin(t); L += l;
  }
  return { a: Math.atan2(y, x) / 4, k: Math.hypot(x, y) / (L || 1) };
}
// Почти прямые углы становятся прямыми, короткие огрехи убираются, размеры округляются до метра
function straighten(pts, closed, minL) {
  const m = mainAngle(pts, closed), boxy = m.k > 0.5, a0 = boxy && Math.abs(m.a) > 0.19 ? m.a : 0, tol = Math.tan(boxy ? 0.34 : 0.14);
  let p = rot(pts, -a0);
  const E = () => { const n = p.length; return p.slice(0, closed ? n : n - 1).map((a, i) => { const b = p[(i+1) % n], dx = Math.abs(b[0]-a[0]), dz = Math.abs(b[1]-a[1]); return { L: dist(a, b), c: dz < tol*dx ? 'H' : dx < tol*dz ? 'V' : 0 }; }); };
  const align = () => {
    const e = E(), n = p.length;
    p = p.map((q, i) => { const o = q.slice();
      for (const k of [i - 1, i]) { const j = closed ? (k + n) % n : k; if (j < 0 || j >= e.length || !e[j].c) continue;
        const ax = e[j].c === 'H' ? 1 : 0; o[ax] = (p[j][ax] + p[(j+1) % n][ax]) / 2; }
      return o; });
  };
  for (let guard = 0; guard < 80; guard++) {
    const n = p.length, e = E(); let done = true;
    if (n <= (closed ? 3 : 2)) break;
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {               // две подряд в одну сторону — одна стена
      const a = e[(i - 1 + n) % n], b = e[i];
      if (a && b && a.c && a.c === b.c) { p.splice(i, 1); done = false; break; }
    }
    if (!done) continue;
    align();
    const f = E(), s = f.reduce((k, x, i) => x.L < minL && (k < 0 || x.L < f[k].L) ? i : k, -1);
    if (s < 0) break;
    const N = p.length; if (N <= (closed ? 4 : 2)) break;
    const j = (s + 1) % N, A = p[(s - 1 + N) % N], B = p[s], C = p[j], D = p[(j + 1) % N], mid = [(B[0]+C[0])/2, (B[1]+C[1])/2];
    let q = mid;
    if (closed || (s > 0 && j < N - 1)) {
      const r = [B[0]-A[0], B[1]-A[1]], t = [D[0]-C[0], D[1]-C[1]], k = r[0]*t[1] - r[1]*t[0];
      if (Math.abs(k) > 0.3 * Math.hypot(...r) * Math.hypot(...t)) { const u = ((C[0]-A[0])*t[1] - (C[1]-A[1])*t[0]) / k; const X = [A[0]+r[0]*u, A[1]+r[1]*u]; if (dist(X, mid) < minL * 2) q = X; }
    }
    p[s] = q; p.splice(j, 1);
  }
  align();
  if (closed) for (let i = p.length - 1; i >= 0 && p.length > 3; i--) {         // лишние точки на прямой
    const n = p.length, a = p[(i-1+n) % n], b = p[i], c = p[(i+1) % n], k = (b[0]-a[0])*(c[1]-b[1]) - (b[1]-a[1])*(c[0]-b[0]);
    if (Math.abs(k) < 0.14 * dist(a, b) * dist(b, c)) p.splice(i, 1);
  }
  return rot(p.map(q => q.map(Math.round)), a0);
}
function resample(p, n) {                                   // n точек через равный шаг по замкнутому контуру
  const L = pathLen(p, true), out = []; let s = 0, k = 0, want = 0;
  const r = [...p, p[0]];
  for (let i = 1; i < r.length; i++) { const d = dist(r[i-1], r[i]);
    while (k < n && want <= s + d + 1e-9) { const t = d ? (want - s) / d : 0; out.push([lerp(r[i-1][0], r[i][0], t), lerp(r[i-1][1], r[i][1], t)]); want = L * ++k / n; }
    s += d; }
  return out;
}
export function recognise(raw) {
  if (raw.length < 3) return { why: 'small' };
  const [x0, z0, x1, z1] = bbox(raw), diag = Math.hypot(x1 - x0, z1 - z0);
  if (Math.min(x1 - x0, z1 - z0) < 7 || diag < 14) return { why: 'small' };
  let ring = untangle(rdp(raw, 0.25)), p;
  const even = resample(ring, 36), sq = resample(ring.map(q => [(q[0]-x0) / (x1-x0), (q[1]-z0) / (z1-z0)]), 36), round = 4 * Math.PI * Math.abs(area(sq)) / pathLen(sq, true) ** 2;
  if (round > 0.925) {                                      // круг или овал: ровные грани
    const sm = even.map((q, i) => { const o = [0, 0]; for (let k = -2; k <= 2; k++) { const w = even[(i+k+36) % 36]; o[0] += w[0]/5; o[1] += w[1]/5; } return o; });
    p = resample(sm, clamp(Math.round(pathLen(sm, true) / 8), 10, 20));
  } else p = untangle(straighten(untangle(rdpRing(ring, Math.max(1.5, diag * 0.028))), true, Math.max(3, diag * 0.05)));
  const A = Math.abs(area(p)), b = bbox(p);
  if (p.length < 3 || A < 150 || Math.min(b[2]-b[0], b[3]-b[1]) < 7 || 2 * A / pathLen(p, true) < 3) return { why: 'small' };
  return { poly: area(p) < 0 ? p.reverse() : p };
}
function inside(p, x, z) { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1]) + p[i][0]) r = !r; return r; }
function toEdge(p, x, z) { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i+1) % p.length], dx = b[0]-a[0], dz = b[1]-a[1], t = clamp(((x-a[0])*dx + (z-a[1])*dz) / (dx*dx + dz*dz || 1), 0, 1); m = Math.min(m, Math.hypot(x-a[0]-dx*t, z-a[1]-dz*t)); } return m; }
function offset(p, d) {                                     // параллельный контур, d > 0 наружу (обход: area > 0)
  const n = p.length, N = p.map((a, i) => { const b = p[(i+1) % n], L = dist(a, b) || 1; return [(b[1]-a[1])/L, -(b[0]-a[0])/L]; });
  return p.map((q, i) => { const a = N[(i-1+n) % n], b = N[i], k = d / Math.max(0.35, 1 + a[0]*b[0] + a[1]*b[1]); return [q[0] + (a[0]+b[0])*k, q[1] + (a[1]+b[1])*k]; });
}
const outward = (p, i) => { const a = p[i], b = p[(i+1) % p.length], L = dist(a, b) || 1; return [(b[1]-a[1])/L, -(b[0]-a[0])/L]; };

// Размерные линии: одни и те же для рисования пальцем и для готового чертежа
const DIM = 5, TXT = 3.1;
function dims(poly, closed = true) {
  if (closed && area(poly) < 0) poly = poly.slice().reverse();
  const n = poly.length, out = [], order = poly.slice(0, closed ? n : n - 1).map((a, i) => [i, dist(a, poly[(i+1) % n])]).filter(e => e[1] >= 7).sort((a, b) => b[1] - a[1]);
  for (const [i, L] of order) {
    if (out.length >= 14) break;
    const a = poly[i], b = poly[(i+1) % n], N = outward(poly, i), at = (t, o) => [lerp(a[0], b[0], t) + N[0]*o, lerp(a[1], b[1], t) + N[1]*o];
    if (closed && [0.04, 0.3, 0.5, 0.7, 0.96].some(t => { const q = at(t, DIM); return inside(poly, ...q) || (Math.abs(t - .5) < .3 && toEdge(poly, ...q) < 4.95); })) continue;
    let r = [(b[0]-a[0])/L, (b[1]-a[1])/L]; if (r[0] < -0.02 || (Math.abs(r[0]) <= 0.02 && r[1] > 0)) r = [-r[0], -r[1]];
    const up = [r[1], -r[0]], m = at(0.5, DIM), c = [m[0] + up[0]*2, m[1] + up[1]*2];
    if (out.some(o => dist(o.c, c) < (n > 12 ? 30 : 6))) continue;
    out.push({ a: at(0, DIM), b: at(1, DIM), ea: [at(0, 1), at(0, DIM + 1)], eb: [at(1, 1), at(1, DIM + 1)], c, r, text: `${Math.round(L)}${NB}м` });
  }
  return out;
}
const dimSegs = d => { const k = 0.9, s = [], n = [(d.b[0]-d.a[0]), (d.b[1]-d.a[1])], L = Math.hypot(...n) || 1, u = [n[0]/L, n[1]/L], t = [(u[0]-u[1])*k, (u[1]+u[0])*k];
  return [[d.a, d.b], d.ea, d.eb, ...[d.a, d.b].map(q => [[q[0]-t[0], q[1]-t[1]], [q[0]+t[0], q[1]+t[1]]])]; };

/* ---------- Сцена ---------- */

const board = $('#board'), gl = $('#gl'), ink = $('#ink'), g2 = ink.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, powerPreference: 'high-performance' });
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const C = { green: 0x004A42, white: 0xffffff, wall: 0xE3EFEA, roof: 0xC3DBD3, coral: 0xFF6A45, ink: 0x06302B, shade: 0x00362F };
const scene = new THREE.Scene(); scene.background = new THREE.Color(C.green);
const camera = new THREE.PerspectiveCamera(20, 1, 40, 4000);
const SUN = new THREE.Vector3(-0.5, 0.85, 0.72).normalize();
const amb = new THREE.AmbientLight(new THREE.Color(0.47, 0.66, 0.60), Math.PI), sun = new THREE.DirectionalLight(new THREE.Color(0.92, 0.60, 0.70), Math.PI);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.25; sun.shadow.bias = -0.0004;
scene.add(amb, sun, sun.target);

const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);           // выше этой плоскости здания ещё нет
const poff = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
const lam = (c, o) => new THREE.MeshLambertMaterial({ color: c, ...poff, ...o });
const M = {
  wall: lam(C.wall, { clippingPlanes: [cut] }), parapet: lam(C.wall), roof: lam(C.roof), base: lam(C.wall), gear: lam(0xD3E7DF), shaft: lam(0xD3E7DF),
  tile: lam(C.white, { clippingPlanes: [cut] }), corner: lam(C.white), slab: lam(C.white),
};
const U = { cut: { value: 0 }, walls: { value: 0 }, win: { value: 0 }, led: { value: 0 }, tint: { value: 0 }, };
const line = (color, w, o) => new LineMaterial({ color, linewidth: w, ...o });
const L = { ink: line(C.ink, 1.7, { clippingPlanes: [cut], clipping: true }), floor: line(C.ink, 0.9, { clippingPlanes: [cut], clipping: true, transparent: true, opacity: 0.45 }),
  top: line(C.ink, 1.7), out: line(C.ink, 1.7, { transparent: true, opacity: 0 }), chalk: line(0xF4FAF7, 3.2, { transparent: true }), dim: line(0xF4FAF7, 1.3, { transparent: true, depthWrite: false }) };

// Чем больше доля потерь, тем теплее поверхность: белый → абрикосовый → коралловый.
// Цвет смешивается после освещения, поэтому в тени он остаётся чистым, только темнее
const HEAT = { walls: { value: 0 }, roof: { value: 0 }, floor: { value: 0 }, air: { value: 0 } };
const RAMP = `vec3 ramp(float t){ vec3 a = vec3(1.,.60,.38), b = vec3(1.,.150,.062); t = max(0., (t - .15) / .85); return t < .4 ? mix(vec3(1.), a, t/.4) : mix(a, b, (t-.4)/.6); }`;
function heated(mat, uT, { vHead = '', fHead = '', vert = '#include <begin_vertex>', frag = '' } = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uT, uP: U.walls });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vW; uniform float uP; ${vHead}`)
      .replace('#include <begin_vertex>', `${vert}
        #ifdef USE_INSTANCING
          vW = (instanceMatrix * vec4(transformed, 1.)).xyz;
        #else
          vW = position;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; uniform float uT; ${fHead} ${RAMP}
        float seam(float v, float w){ float f = fwidth(v); return 1. - smoothstep(w, w + f, .5 - abs(fract(v) - .5)); }`)
      .replace('#include <color_fragment>', frag)
      .replace('#include <opaque_fragment>', `
        vec3 li = outgoingLight / max(vec3(.02), diffuseColor.rgb); float lit = clamp(dot(li, vec3(.33)), 0., 1.);
        vec3 warm = mix(vec3(.52,.27,.25), vec3(1.), smoothstep(.30, 1., lit));
        outgoingLight = ramp(uT) * mix(outgoingLight, mix(min(li, vec3(1.)), warm, smoothstep(.16, .36, uT)), smoothstep(.05, .20, uT));
        #include <opaque_fragment>`);
  };
}
heated(M.wall, HEAT.walls); heated(M.parapet, HEAT.walls); heated(M.corner, HEAT.walls); heated(M.base, HEAT.floor); heated(M.shaft, HEAT.air);
heated(M.roof, HEAT.roof, { frag: 'diffuseColor.rgb *= 1. - .12*seam(vW.x/4., .012);' });          // полосы рубероида
heated(M.slab, HEAT.roof, { frag: 'diffuseColor.rgb *= 1. - .16*max(seam(vW.x/3., .012), seam(vW.z/3., .012));' });   // швы плит
heated(M.tile, HEAT.walls, { vHead: 'attribute float aPh; varying vec2 vT;', fHead: 'varying vec2 vT;',      // плиты прилетают волной и садятся на стену
  vert: 'float k = smoothstep(aPh*.65, aPh*.65+.35, uP); vec3 transformed = position; vT = position.xy; transformed.xy *= mix(.4,1.,k); transformed.z += (1.-k)*(1.-k)*26.; transformed *= step(.002, k);',
  frag: 'vec2 q = .5 - abs(vT); vec2 f = fwidth(vT); float j = 1. - min(smoothstep(.0, f.x*1.2, q.x), smoothstep(.0, f.y*1.2, q.y)); diffuseColor.rgb *= 1. - .22*j;' });
const winMat = new THREE.ShaderMaterial({
  uniforms: { uCut: U.cut, uWin: U.win, uLed: U.led, uT: U.tint, uP: U.walls }, side: THREE.FrontSide,
  vertexShader: `attribute float aPh; attribute vec3 aD; varying vec2 vP; varying float vK, vL, vY, vLit; varying vec2 vS; uniform float uWin, uLed, uP;
    void main(){ vS = aD.xy; vP = (position.xy + .5) * aD.xy; vLit = aD.z;
      vK = smoothstep(aPh*.65, aPh*.65+.35, uWin); vL = smoothstep(aPh*.6, aPh*.6+.12, uLed);
      vec4 w = modelMatrix * instanceMatrix * vec4(position.xy, .185*smoothstep(aPh*.65 + .2, aPh*.65 + .35, uP), 1.); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: RAMP + `varying vec2 vP, vS; varying float vK, vL, vY, vLit; uniform float uCut, uT;
    float bar(float v, float c, float w){ float f = fwidth(v); return (1. - smoothstep(w - f*.5, w + f*.5, abs(v - c))) * min(1., 2.2*w/f); }
    void main(){ if (vY > uCut) discard;
      vec2 u = vP / vS, d = min(vP, vS - vP), f = vec2(fwidth(vP.x), fwidth(vP.y));
      float nw = step(u.y, vK);                                          // новое окно закрывает старое снизу вверх
      vec2 o2 = smoothstep(vec2(.05), vec2(.05) + f, d); float inkE = 1. - o2.x*o2.y;
      vec2 fr = smoothstep(vec2(mix(.13,.17,nw)), vec2(mix(.13,.17,nw)) + f, d); float frame = 1. - fr.x*fr.y;
      float mul = mix(max(max(bar(vP.x, vS.x*.36, .05), bar(vP.x, vS.x*.64, .05)), bar(vP.y, vS.y*.68, .05)), bar(vP.x, vS.x*.5, .055), nw);
      vec3 ink = vec3(.002,.030,.024), glass = mix(vec3(.004,.085,.070), vec3(.012,.17,.14), u.y);
      vec3 clean = mix(vec3(.012,.20,.165), vec3(.05,.36,.30), u.y);
      float gl = step(.0, sin((u.x + u.y*.8)*7. - .6) - .78); clean = mix(clean, vec3(.45,.75,.68), gl*.45);
      vec3 pane = mix(glass, clean, nw);
      pane = mix(pane, ramp(max(uT, .4)) * mix(.55, 1., vLit) * mix(.88, 1.06, u.y), smoothstep(.12, .6, uT));
      pane = mix(pane, vec3(1.,.98,.90), vL * smoothstep(.30, .95, u.y) * .95);
      vec3 fc = mix(vec3(.55,.70,.64), vec3(1.), nw) * mix(vec3(1.), ramp(uT*.8), 1. - nw) * vLit;
      vec3 c = mix(pane, fc, max(frame, mul)); c = mix(c, ink, inkE);
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }` });

// Сетка доски: 5 м тонкая, 25 м заметнее
const grid = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uR: { value: 400 } },
  vertexShader: 'varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 w; uniform float uR; float g(float s, float t){ vec2 p = w.xz / s, f = fwidth(p); vec2 a = abs(fract(p - .5) - .5) / f; vec2 l = clamp(t - a, 0., 1.) * min(vec2(1.), .35 / f); return max(l.x, l.y); }
    void main(){ float a = max(g(5., 1.)*.10, g(25., 1.1)*.22) * (1. - smoothstep(uR*.35, uR, length(w.xz))); gl_FragColor = vec4(.72,.90,.84, a);
    #include <colorspace_fragment>
    }` }));
grid.renderOrder = -2; scene.add(grid);

/* ---------- Здание ---------- */

// Всё, что плавно меняется
const A = { cut: 0, az: 0, pol: 0.0005, d: 1500, tx: 0, ty: 0, tz: 0, sx: 0, sy: 0, ink: 1, chalk: 0, tint: 0, labs: 0,
  walls: 0, win: 0, roof: 0, vent: 0, co2: 0, auto: 0, led: 0, h_walls: 0, h_windows: 0, h_roof: 0, h_floor: 0, h_air: 0 };
let B = null, dirty = true;

const flat = p => { const s = new THREE.Shape(); p.forEach(([x, z], i) => i ? s.lineTo(x, -z) : s.moveTo(x, -z)); return s; };
const slabGeo = (p, h) => new THREE.ExtrudeGeometry(flat(p), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
const segs = (arr, mat, order = 0) => { const g = new LineSegmentsGeometry(); g.setPositions(arr.length ? arr : [0,-9,0,0,-9,0]); const m = new LineSegments2(g, mat); m.frustumCulled = false; m.renderOrder = order; return m; };
function quads(list) {                                      // [a,b,y0,y1,n] вертикальные; список готовых четырёхугольников
  const pos = [], nor = []; for (const [q, n] of list) for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); nor.push(...n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const upright = (a, b, y0, y1, n) => [[[b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]], [n[0], 0, n[1]]];
const ringSegs = (p, y, out = []) => { p.forEach((a, i) => { const b = p[(i+1) % p.length]; out.push(a[0], y, a[1], b[0], y, b[1]); }); return out; };
const boxSegs = (cx, y, cz, w, h, l, a, out) => { const c = Math.cos(a), s = Math.sin(a), k = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i, j]) => [cx + i*w/2*c + j*l/2*s, cz - i*w/2*s + j*l/2*c]);
  k.forEach((p, i) => { const q = k[(i+1) % 4]; out.push(p[0], y, p[1], q[0], y, q[1], p[0], y+h, p[1], q[0], y+h, q[1], p[0], y, p[1], p[0], y+h, p[1]); }); return out; };
const sharp = (p, i) => { const n = p.length, a = outward(p, (i-1+n) % n), b = outward(p, i); return { dot: a[0]*b[0] + a[1]*b[1], turn: a[0]*b[1] - a[1]*b[0], a, b }; };
const WIN_H = 1.65, SILL = 0.95, TH = 0.22, PAR = 0.9;

function build(poly, floors) {
  if (B) { scene.remove(B.group); B.group.traverse(o => { o.geometry?.dispose(); o.isInstancedMesh && o.dispose(); }); B.atlas?.dispose(); }
  const n = poly.length, H = floors * FLOOR_H, group = new THREE.Group(), roofG = new THREE.Group(), seed = mulberry(7);
  const mesh = (g, m, parent = group, o = {}) => { const x = Object.assign(new THREE.Mesh(g, m), { receiveShadow: true, frustumCulled: false }, o); parent.add(x); return x; };
  group.add(roofG);

  // Стены, углы, линии этажей
  mesh(quads(poly.map((a, i) => upright(a, poly[(i+1) % n], 0, H, outward(poly, i)))), M.wall);
  const eInk = [], eFloor = [], outP = offset(poly, 0.02);
  poly.forEach((p, i) => { if (Math.abs(sharp(poly, i).dot) < 0.97) eInk.push(p[0], 0, p[1], p[0], H, p[1]); });
  for (let f = 1; f < floors; f++) ringSegs(outP, f * FLOOR_H, eFloor);
  group.add(segs(eInk, L.ink), segs(eFloor, L.floor));

  // Окна: шаг около 3 м, площадь окон ровно 25 % стены, как в расчёте
  const bays = [];
  poly.forEach((a, i) => { const b = poly[(i+1) % n], len = dist(a, b), N = outward(poly, i), k = Math.max(1, Math.round(len / 3)), bay = len / k;
    if (len < 1.5) return;
    for (let j = 0; j < k; j++) { const t = (j + 0.5) / k; for (let f = 0; f < floors; f++) bays.push({ x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), N, bay, f, i, j, k }); } });
  const [bx0, bz0, bx1, bz1] = bbox(poly), span = (bx1 - bx0) + (bz1 - bz0);
  const ph = b => clamp(0.8 * ((b.x - bx0) + (bz1 - b.z)) / span + 0.2 * b.f / floors, 0, 1);
  const quat = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const winW = b => b.bay * FLOOR_H * WWR / WIN_H;
  const inst = (geo, mat, off, scale) => { const im = new THREE.InstancedMesh(geo, mat, bays.length);
    bays.forEach((b, i) => { quat.setFromAxisAngle(Y, Math.atan2(b.N[0], b.N[1])); const o = off(b); im.setMatrixAt(i, m4.compose(v3(b.x + b.N[0]*o[1], o[0], b.z + b.N[1]*o[1]), quat, scale(b))); });
    geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(new Float32Array(bays.map(ph)), 1)); im.frustumCulled = false; group.add(im); return im; };
  const wg = new THREE.PlaneGeometry(1, 1);
  wg.setAttribute('aD', new THREE.InstancedBufferAttribute(new Float32Array(bays.flatMap(b => [winW(b), WIN_H, 0.62 + 0.38 * clamp((b.N[0]*SUN.x + b.N[1]*SUN.z) * 2, 0, 1)])), 3));
  inst(wg, winMat, b => [b.f * FLOOR_H + SILL + WIN_H/2, 0.05], b => v3(winW(b), WIN_H, 1));

  // Утепление: плита с проёмом на каждое окно плюс уголки
  const sh = new THREE.Shape([[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(p => new THREE.Vector2(...p))), hw = FLOOR_H * WWR / WIN_H / 2, y0 = SILL / FLOOR_H - .5, y1 = (SILL + WIN_H) / FLOOR_H - .5;
  sh.holes.push(new THREE.Path([[-hw,y0],[-hw,y1],[hw,y1],[hw,y0]].map(p => new THREE.Vector2(...p))));
  const tiles = inst(new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }), M.tile, b => [(b.f + .5) * FLOOR_H, 0.02], b => v3(b.bay, FLOOR_H, TH)); tiles.receiveShadow = true;
  const oT = offset(poly, TH + 0.02), corner = [], eOut = [];
  poly.forEach((p, i) => { const s = sharp(poly, i), a = [p[0] + s.a[0]*TH, p[1] + s.a[1]*TH], b = [p[0] + s.b[0]*TH, p[1] + s.b[1]*TH], q = oT[i];
    if (s.turn > 0.02) { corner.push(upright(a, q, 0, H, s.a), upright(q, b, 0, H, s.b)); corner.push([[[p[0],H,p[1]], [b[0],H,b[1]], [q[0],H,q[1]], [a[0],H,a[1]]], [0,1,0]]); }
    if (Math.abs(s.dot) < 0.97) eOut.push(q[0], 0, q[1], q[0], H, q[1]); });
  ringSegs(oT, H, eOut);
  const corners = mesh(quads(corner), M.corner), outline = segs(eOut, L.out, 1); group.add(outline);

  // Цоколь: через него показан пол
  const bp = offset(poly, 0.6), eBase = ringSegs(bp, 0.8); bp.forEach((p, i) => Math.abs(sharp(poly, i).dot) < 0.97 && eBase.push(p[0], 0, p[1], p[0], 0.8, p[1]));
  mesh(slabGeo(bp, 0.8), M.base); group.add(segs(eBase, L.ink));

  // Крыша с парапетом едет вверх вместе со стенами
  const inn = offset(poly, -0.8), rq = [], ro = [];
  poly.forEach((a, i) => { const j = (i+1) % n, b = poly[j], c = inn[i], d = inn[j], N = outward(poly, i);
    ro.push(upright(a, b, -0.08, PAR, N)); rq.push(upright(d, c, 0, PAR, [-N[0], -N[1]]), [[[c[0],PAR,c[1]], [d[0],PAR,d[1]], [b[0],PAR,b[1]], [a[0],PAR,a[1]]], [0,1,0]]); });
  mesh(quads(rq), M.parapet, roofG, { castShadow: true }); mesh(quads(ro), M.parapet, roofG, { receiveShadow: false });
  mesh(new THREE.ShapeGeometry(flat(inn)).rotateX(-Math.PI / 2), M.roof, roofG);
  const eTop = ringSegs(inn, PAR, ringSegs(poly, PAR)); poly.forEach((p, i) => Math.abs(sharp(poly, i).dot) < 0.97 && eTop.push(p[0], 0, p[1], p[0], PAR, p[1]));
  roofG.add(segs(eTop, L.top));

  // Внутренние точки крыши: место под установку и шахты
  const pts = []; for (let x = bx0 + 1; x < bx1; x += 1.5) for (let z = bz0 + 1; z < bz1; z += 1.5) if (inside(poly, x, z)) pts.push({ x, z, r: toEdge(poly, x, z) });
  const cxy = [(bx0+bx1)/2, (bz0+bz1)/2];
  pts.sort((a, b) => (Math.min(b.r, 7) - Math.min(a.r, 7)) || dist([a.x,a.z], cxy) - dist([b.x,b.z], cxy));
  const pole = pts[0] || { x: cxy[0], z: cxy[1], r: 4 };
  let near = 0, nd = 1e9; poly.forEach((a, i) => { const d = toEdge([a, poly[(i+1) % n]], pole.x, pole.z) - dist(a, poly[(i+1) % n]) * .02; if (d < nd) { nd = d; near = i; } });
  const dir = outward(poly, near), ang = Math.atan2(dir[0], dir[1]);
  const shafts = []; for (const p of pts) { if (shafts.length >= 7) break; if (p.r > 2.4 && dist([p.x,p.z],[pole.x,pole.z]) > 9 && shafts.every(q => dist([p.x,p.z],[q.x,q.z]) > 13)) shafts.push(p); }
  if (!shafts.length) shafts.push(pole);
  const eGear = [], gear = (parent, x, y, z, w, h, l, a, arr, mat = M.gear) => { const m = mesh(new THREE.BoxGeometry(w, h, l), mat, parent, { castShadow: true }); m.position.set(x, y + h/2, z); m.rotation.y = a; boxSegs(x, y, z, w, h, l, a, arr); };
  shafts.forEach(p => { gear(roofG, p.x, 0, p.z, 1.6, 2.1, 1.6, ang, eGear, M.shaft); gear(roofG, p.x, 2.1, p.z, 2.2, 0.35, 2.2, ang, eGear, M.shaft); });
  roofG.add(segs(eGear, L.top));

  // Утепление крыши: плита опускается сверху
  const sp = offset(poly, -0.85), slab = new THREE.Group(), eSlab = ringSegs(sp, 0.5); shafts.forEach(p => { const b = []; boxSegs(p.x, 0.5, p.z, 1.6, 0, 1.6, ang, b); eSlab.push(...b); });
  mesh(slabGeo(sp, 0.5), M.slab, slab, { castShadow: true }); slab.add(segs(eSlab, L.top)); roofG.add(slab);

  // Установка, возвращающая тепло
  const unit = new THREE.Group(), k = clamp(pole.r / 5, 0.55, 1.15), eU = []; 
  [[0, .6, 0, 7, 2.3, 2.8], [-1.9, 2.9, 0, 2, .5, 2], [1.9, 2.9, 0, 2, .5, 2], [4.4, .8, 0, 1.8, 1.4, 1.4], [-4.4, .8, 0, 1.8, 1.4, 1.4]].forEach(([x, y, z, w, h, l]) => gear(unit, x, y, z, w, h, l, 0, eU));
  for (const x of [-1.15, 1.15]) eU.push(x, .6, 1.41, x, 2.9, 1.41); for (let i = 0; i < 4; i++) eU.push(1.5, 1 + i*.4, 1.42, 3.1, 1 + i*.4, 1.42);
  unit.add(segs(eU, L.top)); unit.position.set(pole.x, 0, pole.z); unit.rotation.y = ang; unit.scale.setScalar(k); roofG.add(unit);

  // Датчики CO₂: приборы на стойках у шахт, по ним заслонки подают столько воздуха, сколько нужно людям
  const sensors = new THREE.Group(), eC = [], heads = shafts.map(p => { const s = (p.x - pole.x)*dir[1] - (p.z - pole.z)*dir[0] < 0 ? -1 : 1, x = p.x + dir[1]*s*1.9, z = p.z - dir[0]*s*1.9;
    gear(sensors, x, 0, z, .22, 2.5, .22, ang, eC); gear(sensors, x, 2.5, z, 1.3, .9, .7, ang, eC); return [x, 3.4, z]; });
  sensors.add(segs(eC, L.top)); roofG.add(sensors);

  // Ввод тепла: труба по земле и шкаф управления, который подстраивает отопление под погоду
  let wi = 0, best = -1; poly.forEach((a, i) => { const b = poly[(i+1) % n], N = outward(poly, i), edge = Math.min(bx1 - a[0]*.5 - b[0]*.5, bz1 - a[1]*.5 - b[1]*.5) < 1, s = N[1] * 2 + N[0] + dist(a, b) / 60 + (edge ? 3 : 0) + Math.min(dist(a, b), 60) / 25, m = [(a[0]+b[0])/2 + N[0]*14, (a[1]+b[1])/2 + N[1]*14]; if (s > best && dist(a, b) > 6 && !inside(poly, ...m) && toEdge(poly, ...m) > 13) { best = s; wi = i; } });
  const wa = poly[wi], wb = poly[(wi+1) % n], wN = outward(poly, wi), wq = Math.max(.2, 4 / dist(wa, wb)), wm = [lerp(wa[0], wb[0], 1 - wq), lerp(wa[1], wb[1], 1 - wq)];
  const heat = new THREE.Group(), eH = []; gear(heat, 0, 0, 0, 3.4, 2.6, 1.8, 0, eH); eH.push(0, 0, .92, 0, 2.6, .92, 1.2, 2.6, 0, 1.2, 5.4, 0, .6, 5.4, 0, 1.8, 5.4, 0); heat.add(segs(eH, L.top));
  heat.position.set(wm[0] + wN[0]*2.1, 0, wm[1] + wN[1]*2.1); heat.rotation.y = Math.atan2(wN[0], wN[1]); group.add(heat);

  // Невидимая масса даёт собственные тени, она же, сплющенная, — тень на доске
  const unitMass = slabGeo(poly, 1), caster = new THREE.Mesh(unitMass, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); caster.castShadow = true; caster.frustumCulled = false; group.add(caster);
  const shade = new THREE.Mesh(unitMass, new THREE.MeshBasicMaterial({ color: C.shade, transparent: true, depthWrite: false, side: THREE.DoubleSide })); shade.matrixAutoUpdate = false; shade.renderOrder = -3; shade.frustumCulled = false; group.add(shade);

  // Чертёж на земле: контур, размеры, условные деревья
  const chalk = segs(ringSegs(poly, 0.03), L.chalk, 2), D = dims(poly);
  const dimL = D.map(d => segs(dimSegs(d).flatMap(([a, b]) => [a[0], 0, a[1], b[0], 0, b[1]]), L.dim, -1));
  const cv = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), cx = cv.getContext('2d'); cx.fillStyle = '#F4FAF7'; cx.font = '500 84px Onest'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
  const tp = [], tu = []; D.forEach((d, i) => { const c = i % 3, r = Math.floor(i / 3); cx.fillText(d.text, c*340 + 170, r*128 + 64); const w = TXT * 2.05, h = TXT * .77, u = [d.r[1], -d.r[0]];
    const P = (sx, sy) => [d.c[0] + d.r[0]*w*sx + u[0]*h*sy, 0, d.c[1] + d.r[1]*w*sx + u[1]*h*sy], T = (sx, sy) => [(c*340 + 170 + sx*170) / 1024, 1 - (r*128 + 64 - sy*64) / 1024];
    for (const [x, y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) { tp.push(...P(x, y)); tu.push(...T(x, y)); } });
  const atlas = new THREE.CanvasTexture(cv); atlas.anisotropy = 8; atlas.colorSpace = THREE.SRGBColorSpace;
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2));
  const texts = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false })); texts.frustumCulled = false; texts.renderOrder = -1;
  const flips = D.map(() => 1), face = az => D.forEach((d, i) => { const k = d.r[0]*Math.cos(az) - d.r[1]*Math.sin(az) < -.05 ? -1 : 1; if (k === flips[i]) return; flips[i] = k;   // размеры не бывают вверх ногами
    const p = tg.attributes.position; for (let v = i*6; v < i*6 + 6; v++) p.setXYZ(v, 2*d.c[0] - p.getX(v), 0, 2*d.c[1] - p.getZ(v)); p.needsUpdate = true; });
  const clear = () => D.forEach((d, i) => { const w = d.text.length * .9, h = 1.4, u = [d.r[1], -d.r[0]], ok = [[-w,-h],[-w/2,-h],[0,-h],[w/2,-h],[w,-h],[-w,h],[0,h],[w,h]].every(([a, b]) => seen(d.c[0] + d.r[0]*a + u[0]*b, 0, d.c[1] + d.r[1]*a + u[1]*b));
    if (ok === dimL[i].visible) return; dimL[i].visible = ok; const ix = []; D.forEach((_, j) => { if (dimL[j].visible) for (let v = 0; v < 6; v++) ix.push(j*6 + v); }); tg.setIndex(ix); });
  const tr = [], R = Math.max(bx1-bx0, bz1-bz0) / 2, trees = []; 
  for (let t = 0; t < 400 && trees.length < 26; t++) { const a = seed() * 6.283, r = R + 14 + seed() * R * .75, x = cxy[0] + Math.cos(a)*r, z = cxy[1] + Math.sin(a)*r, q = 1.7 + seed()*1.6;
    if (inside(poly, x, z) || toEdge(poly, x, z) < 12 || (x-cxy[0])*Math.sin(VIEW.az) + (z-cxy[1])*Math.cos(VIEW.az) > R*.55 || trees.some(o => dist(o, [x, z]) < 6)) continue; trees.push([x, z]);
    const lobe = e => { const b = e*.10472 + a, v = q * (.86 + .22 * Math.abs(Math.sin(e*.31416))); return [x + Math.cos(b)*v, 0, z + Math.sin(b)*v]; };
    for (let i = 0; i < 60; i++) tr.push(...lobe(i), ...lobe(i + 1));
    for (const [u, v] of [[.22, 0], [0, .22]]) tr.push(x - u*q, 0, z - v*q, x + u*q, 0, z + v*q); }
  const tgeo = new THREE.BufferGeometry(); tgeo.setAttribute('position', new THREE.Float32BufferAttribute(tr, 3));
  const treeL = new THREE.LineSegments(tgeo, new THREE.LineBasicMaterial({ color: 0xBFE0D6, transparent: true, opacity: .5, depthWrite: false })); treeL.frustumCulled = false; treeL.renderOrder = -1;
  group.add(chalk, ...dimL, texts, treeL);

  scene.add(group);
  sun.target.position.set(cxy[0], H/2, cxy[1]); sun.position.copy(sun.target.position).addScaledVector(SUN, 400); sun.target.updateMatrixWorld();
  const rr = Math.hypot(R * 1.42, H) + 4, sc = sun.shadow.camera; Object.assign(sc, { left: -rr, right: rr, top: rr, bottom: -rr, near: 200, far: 620 }); sc.updateProjectionMatrix();
  B = { face, clear, poly, floors, H, group, roofG, slab, unit, sensors, heads, heat, corners, tiles, outline, caster, shade, texts, treeL, atlas, bays, winW, shafts, pole, pts, center: cxy, anchors: {}, box: [bx0, bz0, bx1, bz1] };
  dirty = true;
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- Время: плавные изменения и паузы на одних часах ---------- */

let now = 0, run = 0; const tweens = new Map(), timers = new Set();
const ease = { io: t => t < .5 ? 4*t*t*t : 1 - (-2*t + 2) ** 3 / 2, out: t => 1 - (1 - t) ** 3, lin: t => t };
const to = (vals, ms, e = 'io', delay = 0) => { for (const k in vals) { if (REDUCED || ms <= 0) { tweens.delete(k); A[k] = vals[k]; } else tweens.set(k, { a: null, b: vals[k], t: now + delay, ms, e: ease[e] }); } dirty = true; };
const wait = ms => new Promise(r => timers.add({ t: now + (REDUCED ? Math.min(ms, 30) : ms), r }));
function tick(dt) {
  now += dt;
  for (const [k, w] of tweens) { if (now < w.t) continue; w.a ??= A[k]; const t = clamp((now - w.t) / w.ms, 0, 1); A[k] = lerp(w.a, w.b, w.e(t)); dirty = true; if (t >= 1) tweens.delete(k); }
  for (const t of timers) if (now >= t.t) { timers.delete(t); t.r(); }
}

/* ---------- Доска: камера, рисование, подписи ---------- */

let W = 1, HH = 1, rem = 16, mpp = 0.1, dpr = 1;
const TAN = Math.tan(camera.fov * Math.PI / 360);
function resize() {
  W = board.clientWidth; HH = board.clientHeight; rem = parseFloat(getComputedStyle(document.documentElement).fontSize); dpr = Math.min(devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(dpr); renderer.setSize(W, HH, false); ink.width = W * dpr; ink.height = HH * dpr; camera.aspect = W / HH;
  mpp = 118 / Math.min(HH, W * .8);                         // удобный жест даёт здание 30–120 м
  const lw = clamp(HH / 1080, .72, 2); L.ink.linewidth = L.top.linewidth = L.out.linewidth = 1.7 * lw; L.floor.linewidth = .9 * lw; L.dim.linewidth = 1.3 * lw; L.chalk.linewidth = 3.2 * lw;
  labels.forEach(l => { l.w = 0; });
  if (S.mode === 'draw' || !B || phase === 'ink') to(topView(), 0); else aim(0);
}
const topView = () => ({ az: 0, pol: 0.0005, d: mpp * HH / 2 / TAN, tx: 0, ty: 0, tz: 0, sx: 0, sy: 0 });
const toWorld = (px, py) => [(px - W/2) * mpp, (py - HH/2) * mpp], fromWorld = ([x, z]) => [W/2 + x/mpp, HH/2 + z/mpp];
// Подбор расстояния: здание целиком между подписями
function safe() { const f = $('.foot').offsetHeight + 1.6*rem, small = W < 760, m = small ? 8.5*rem : 11*rem; return { l: m, r: W - m, t: 7*rem, b: HH - f - 2.5*rem }; }
function fit(az, pol) {
  const s = safe(), t = [B.center[0], S.floors * FLOOR_H * .4, B.center[1]], hh = S.floors * FLOOR_H + 2.5;
  const r = [Math.cos(az), 0, -Math.sin(az)], c = [Math.sin(pol)*Math.sin(az), Math.cos(pol), Math.sin(pol)*Math.cos(az)], u = [-Math.cos(pol)*Math.sin(az), Math.sin(pol), -Math.cos(pol)*Math.cos(az)];
  const P = offset(B.poly, 2).flatMap(([x, z]) => [[x-t[0], -t[1], z-t[2]], [x-t[0], hh-t[1], z-t[2]]]).map(p => [r, u, c].map(a => a[0]*p[0] + a[1]*p[1] + a[2]*p[2]));
  const ext = d => { let e = [9,-9,9,-9]; for (const p of P) { const w = TAN * (d - p[2]), x = p[0]/w/camera.aspect, y = p[1]/w; e = [Math.min(e[0], x), Math.max(e[1], x), Math.min(e[2], y), Math.max(e[3], y)]; } return e; };
  let lo = 80, hi = 3500; const sw = (s.r - s.l) / W * 2, sh = (s.b - s.t) / HH * 2;
  for (let i = 0; i < 40; i++) { const d = (lo + hi) / 2, e = ext(d); if (e[1]-e[0] > sw || e[3]-e[2] > sh) lo = d; else hi = d; }
  const e = ext(hi); return { az, pol, d: hi, tx: t[0], ty: t[1], tz: t[2], sx: (s.l + s.r)/W - 1 - (e[0]+e[1])/2, sy: 1 - (s.t + s.b)/HH - (e[2]+e[3])/2 };
}
const VIEW = { az: 0.62, pol: 0.98 };
const aim = (ms, az = VIEW.az, pol = VIEW.pol) => B && to(fit(az, pol), ms);
function placeCamera() {
  camera.position.set(A.tx + A.d*Math.sin(A.pol)*Math.sin(A.az), A.ty + A.d*Math.cos(A.pol), A.tz + A.d*Math.sin(A.pol)*Math.cos(A.az));
  camera.lookAt(A.tx, A.ty, A.tz); camera.near = Math.max(20, A.d - 500); camera.far = A.d + 1600; camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8] = -A.sx; camera.projectionMatrix.elements[9] = -A.sy; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); camera.updateMatrixWorld();
}
const tmp = new THREE.Vector3();
const project = (x, y, z) => { tmp.set(x, y, z).project(camera); return [(tmp.x + 1) * W / 2, (1 - tmp.y) * HH / 2]; };

// Линия пальца и её ровная версия, в координатах вида сверху
let blank = 0, raw = [], live = null, phase = 'ink', fade = 1, pen = null;
function drawInk() {
  if (phase !== 'ink') return;
  const path = (p, closed) => { g2.beginPath(); p.forEach((q, i) => g2[i ? 'lineTo' : 'moveTo'](...fromWorld(q))); closed && g2.closePath(); };
  g2.lineJoin = g2.lineCap = 'round';
  if (raw.length > 1) { path(raw); g2.strokeStyle = `rgba(190,224,214,${.42 * fade})`; g2.lineWidth = .5*rem; g2.stroke(); }
  if (live) {
    const { poly, closed } = live;
    path(poly, closed); if (closed) { g2.fillStyle = 'rgba(244,250,247,.07)'; g2.fill(); }
    g2.strokeStyle = '#F4FAF7'; g2.lineWidth = 3.2; g2.stroke();
    if (!closed && poly.length > 2) { g2.beginPath(); g2.moveTo(...fromWorld(poly[poly.length-1])); g2.lineTo(...fromWorld(poly[0])); g2.setLineDash([.5*rem, .6*rem]); g2.lineWidth = 1.4; g2.strokeStyle = 'rgba(244,250,247,.55)'; g2.stroke(); g2.setLineDash([]); }
    const size = Math.max(13, 84/128 * TXT * 1.54 / mpp);
    g2.strokeStyle = 'rgba(244,250,247,.75)'; g2.lineWidth = 1.3; g2.fillStyle = '#F4FAF7'; g2.font = `500 ${size}px Onest`; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    for (const d of dims(poly, closed)) { g2.beginPath(); for (const [a, b] of dimSegs(d)) { g2.moveTo(...fromWorld(a)); g2.lineTo(...fromWorld(b)); } g2.stroke();
      g2.save(); g2.translate(...fromWorld(d.c)); g2.rotate(Math.atan2(d.r[1], d.r[0])); g2.fillText(d.text, 0, 0); g2.restore(); }
    for (const q of poly) { const [x, y] = fromWorld(q); g2.beginPath(); g2.arc(x, y, 4.5, 0, 7); g2.fillStyle = '#004A42'; g2.fill(); g2.lineWidth = 2; g2.strokeStyle = '#F4FAF7'; g2.stroke(); }
  }
  if (S.mode === 'draw' && !stroke && !raw.length && !REDUCED) {                  // подсказка: бледная линия, которую ведёт палец
    const u = ((now - blank) % 5200) / 5200, k = Math.round(ease.io(clamp(u / .62, 0, 1)) * (HINT.length - 1)), a = .5 * clamp((1 - u) / .15, 0, 1);
    const q = HINT.slice(0, k + 1).map(([x, z]) => [x * .8, z * .8 + 6]); if (q.length > 1) { path(q); g2.strokeStyle = `rgba(190,224,214,${a})`; g2.lineWidth = .3*rem; g2.stroke(); const [x, y] = fromWorld(q[k]); g2.beginPath(); g2.arc(x, y, 1.2*rem, 0, 7); g2.lineWidth = 1.5; g2.strokeStyle = `rgba(244,250,247,${a * 1.4})`; g2.stroke(); }
  }
  if (pen) { const [x, y] = fromWorld(pen); g2.beginPath(); g2.arc(x, y, .55*rem, 0, 7); g2.fillStyle = '#F4FAF7'; g2.fill(); g2.beginPath(); g2.arc(x, y, 1.5*rem, 0, 7); g2.lineWidth = 1.5; g2.strokeStyle = 'rgba(244,250,247,.6)'; g2.stroke(); }
}
function preview() {                                        // пока палец ведёт линию, она уже выпрямляется
  if (raw.length < 3) { live = null; return; }
  const L0 = pathLen(raw), near = dist(raw[0], raw[raw.length-1]);
  if (L0 > 45 && near < Math.max(7, L0 * .06)) { const r = recognise(raw); if (r.poly) { live = { poly: r.poly, closed: true }; return; } }
  const [x0, z0, x1, z1] = bbox(raw), d = Math.hypot(x1-x0, z1-z0); if (d < 5) { live = null; return; }
  live = { poly: straighten(rdp(raw, Math.max(1.5, d * .028)), false, Math.max(3, d * .05)), closed: false };
}

// Стороны света и солнце: маленький чертёж на доске, поворачивается вместе с видом
function drawCompass() {
  const f = $('.foot'), small = W < 760, R = (small ? 2.3 : 3.1) * rem, cx = W - (small ? 4.2 : 6.4)*rem, cy = HH - f.offsetHeight - (small ? 6 : 6.4)*rem, k = Math.max(.45, Math.cos(A.pol));
  const P = (e, s, r = R) => [cx + (e*Math.cos(A.az) - s*Math.sin(A.az))*r, cy + (e*Math.sin(A.az) + s*Math.cos(A.az))*r*k];
  g2.lineJoin = g2.lineCap = 'round'; g2.strokeStyle = 'rgba(226,244,238,.55)'; g2.lineWidth = 1.3;
  g2.beginPath(); for (let i = 0; i <= 48; i++) g2[i ? 'lineTo' : 'moveTo'](...P(Math.sin(i*.1309), Math.cos(i*.1309))); g2.fillStyle = 'rgba(0,74,66,.9)'; g2.fill(); g2.stroke();
  g2.fillStyle = '#F4FAF7'; g2.beginPath(); [[0,-1],[.24,.5],[0,.28]].forEach((q, i) => g2[i ? 'lineTo' : 'moveTo'](...P(...q))); g2.closePath(); g2.fill();
  g2.beginPath(); [[0,-1],[-.24,.5],[0,.28]].forEach((q, i) => g2[i ? 'lineTo' : 'moveTo'](...P(...q))); g2.closePath(); g2.stroke();
  g2.font = `600 ${1.15*rem}px Onest`; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('С', ...P(0, -1.36));
  const h = Math.hypot(SUN.x, SUN.z), se = SUN.x/h, ss = SUN.z/h, [x, y] = P(se, ss, R * 1.62), r = .42*rem;
  g2.strokeStyle = '#F4FAF7'; g2.lineWidth = 1.6; g2.beginPath(); g2.arc(x, y, r, 0, 7); g2.stroke();
  g2.beginPath(); for (let i = 0; i < 8; i++) { const a = i*.7854; g2.moveTo(x + Math.cos(a)*r*1.6, y + Math.sin(a)*r*1.6); g2.lineTo(x + Math.cos(a)*r*2.2, y + Math.sin(a)*r*2.2); } g2.stroke();
}
// Воздух: струи над вытяжными шахтами, тем заметнее, чем больше тепла уходит
function drawAir(t) {
  const a = A.h_air * A.labs; if (a < .01 || !B) return;
  const s = 1 / (TAN * A.d) * HH / 2, hh = clamp(16 * s, 40, 120), n = 3;
  B.shafts.forEach((p, i) => { const [x, y] = project(p.x, A.cut + 2.5, p.z);
    for (let j = 0; j < n; j++) { const x0 = x + (j - 1) * 1.5 * s, H1 = hh * (j === 1 ? 1 : .72) * (.45 + 1.6*A.h_air), gr = g2.createLinearGradient(0, y, 0, y - H1), k = Math.min(1, a * 3.2);
      gr.addColorStop(0, `rgba(255,116,80,${k})`); gr.addColorStop(1, 'rgba(255,116,80,0)'); g2.strokeStyle = gr; g2.lineWidth = 1.2 + 5*A.h_air; g2.lineCap = 'round'; g2.beginPath();
      for (let q = 0; q <= 14; q++) { const v = q / 14, X = x0 + Math.sin(v*7 - t*.0022 + i + j*.5) * s * .75 * (.3 + v); g2[q ? 'lineTo' : 'moveTo'](X, y - v*H1); } g2.stroke(); } });
}

// Датчики CO₂: над каждым прибором расходится сигнал, один прибор подписан
function drawSensors(t) {
  const a = clamp((A.co2 - .6) / .4, 0, 1) * clamp(A.cut / B.H, 0, 1); if (a < .01) return;
  const P = B.heads.map(([x, y, z]) => project(x, A.cut + y * A.co2, z)), s = 1 / (TAN * A.d) * HH / 2, r = clamp(1.1 * s, 5, 14);
  g2.lineCap = 'round'; g2.lineWidth = clamp(.16 * s, 1.4, 2.6);
  P.forEach(([x, y], i) => { for (let k = 1; k < 3; k++) { const w = REDUCED ? 1 : .45 + .55 * Math.sin(t*.004 - k*1.3 + i*.8) ** 2; g2.strokeStyle = `rgba(6,48,43,${a * w})`; g2.beginPath(); g2.arc(x, y - r*.1, r * k * .75, -2.4, -.74); g2.stroke(); } });
  const [x, y] = P.reduce((m, q) => q[1] > m[1] ? q : m), f = Math.max(13, 1.05*rem); g2.font = `600 ${f}px Onest`; const w = g2.measureText('CO₂').width + f*.9, h = f*1.55, bx = x - w/2, by = y + 3.6*s;
  g2.globalAlpha = a; g2.beginPath(); g2.roundRect(bx, by, w, h, h*.3); g2.fillStyle = '#F4FAF7'; g2.fill(); g2.strokeStyle = '#06302B'; g2.lineWidth = 1.5; g2.stroke(); g2.fillStyle = '#06302B'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('CO₂', x, by + h*.54); g2.globalAlpha = 1;
}

// Подписи с выносками. Точка привязки остаётся на месте, пока её видно
const labels = PARTS.map(([id, name]) => { const el = document.createElement('div'); el.className = 'lab'; $('#labs').append(el); return { id, name, el, x: null, y: 0, w: 0, h: 0, txt: '' }; });
// видна ли точка: стена повёрнута к зрителю и её не закрывает другое крыло
const seen = (x, y, z, nx, nz) => { const e = Math.sin(A.az), s = Math.cos(A.az); if (nx !== undefined && nx*e + nz*s < .15) return false; const up = 1 / Math.tan(Math.max(.05, A.pol)); for (let q = .8; y + q*up < B.H; q += 1.5) if (inside(B.poly, x + e*q, z + s*q)) return false; return true; };
function anchor(id) {
  const facing = N => N[0]*Math.sin(A.az) + N[1]*Math.cos(A.az) > .18, pick = (list, q) => { const l = list.map(p => [project(...p)[0], p]).sort((a, b) => a[0] - b[0]); return l.length ? l[Math.floor((l.length - 1) * q)][1] : null; };
  const vis = p => p && seen(...p);
  if (id === 'walls' || id === 'windows') { const wl = id === 'walls', fl = [Math.floor(B.floors / 2), B.floors - 1, 0];
    for (const f of fl) { const l = B.bays.filter(b => b.f === f && facing(b.N) && (!wl || b.j)).map(b => wl ? [b.x + b.N[1]*b.bay*.5 + b.N[0]*.4, (f+.45)*FLOOR_H, b.z - b.N[0]*b.bay*.5 + b.N[1]*.4, ...b.N] : [b.x + b.N[0]*.2, f*FLOOR_H + SILL + WIN_H/2, b.z + b.N[1]*.2, ...b.N]).filter(vis); if (l.length) return pick(l, wl ? .1 : .93); } return null; }
  if (id === 'roof') { const l = B.pts.filter(p => p.r > 2 && B.shafts.every(s => dist([s.x,s.z],[p.x,p.z]) > 4)).map(p => [p.x, B.H + .5, p.z]).map(p => [project(...p), p]).sort((a, b) => a[0][0] - b[0][0]).slice(0, Math.max(1, Math.ceil(B.pts.length * .22)));
    return l.length ? l.reduce((m, q) => q[0][1] + q[0][0]*.35 < m[0][1] + m[0][0]*.35 ? q : m)[1] : null; }
  if (id === 'air') { const p = pick(B.shafts.map(p => [p.x, B.H + 2, p.z]), 1); return p; }
  const l = B.bays.filter(b => !b.f && facing(b.N)).map(b => [b.x + b.N[0]*.62, .4, b.z + b.N[1]*.62, ...b.N]).filter(vis); return pick(l, .12);
}
function drawLabels(dt) {
  const show = A.labs > .01 && B && phase !== 'ink';
  if (!show) { labels.forEach(l => { l.el.style.opacity = 0; l.x = null; }); return; }
  const s = safe(), xs = [], ys = []; for (const [x, z] of B.poly) for (const y of [0, B.H]) { const p = project(x, y, z); xs.push(p[0]); ys.push(p[1]); }
  const bl = Math.min(...xs), br = Math.max(...xs), mid = (bl + br) / 2, sides = { l: [], r: [] };
  for (const l of labels) {
    let a = B.anchors[l.id]; if (!a || (l.id !== 'roof' && l.id !== 'air' && !seen(...a)) ) a = B.anchors[l.id] = anchor(l.id); if (!a) { l.el.style.opacity = 0; continue; }
    if (!l.w) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
    l.p = project(...a); if (l.id === 'air') l.p[1] -= 1.6*rem;
    const side = l.id === 'roof' || l.id === 'walls' ? 'l' : l.id === 'floor' ? (l.p[0] < mid + 10 ? 'l' : 'r') : 'r';
    l.side = l.p[0] > mid + 40 && side === 'l' ? 'r' : l.p[0] < mid - 40 && side === 'r' ? 'l' : side;
    l.want = l.p[1] + ({ roof: -3.5, air: -3, walls: 0, windows: .5, floor: 4 })[l.id] * rem; sides[l.side].push(l);
  }
  const gap = 5 * rem, top = $('.top').offsetTop + $('.top').offsetHeight + 2.9*rem;
  for (const k of ['l', 'r']) { const q = sides[k].sort((a, b) => a.want - b.want); q.forEach((l, i) => { l.ty = Math.max(l.want, top, i ? q[i-1].ty + gap : 0); }); 
    let m = k === 'r' ? s.b - (W < 760 ? 7 : 10.4)*rem : s.b - .2*rem;                    // справа внизу место компаса
    for (let i = q.length - 1; i >= 0; i--, m -= gap) q[i].ty = m = Math.min(q[i].ty, m);
    q.forEach(l => { l.tx = k === 'l' ? Math.max(1.25*rem, Math.min(bl - 2.6*rem - l.w, W*.5)) : Math.min(W - 1.25*rem - l.w, br + 2.6*rem); }); }
  g2.lineWidth = 1.5; g2.lineJoin = 'round'; const ease = REDUCED ? 1 : 1 - Math.exp(-dt / 90);
  for (const l of labels) { if (!l.side || !l.p) continue; if (l.x === null) { l.x = l.tx; l.y = l.ty; } l.x = lerp(l.x, l.tx, ease); l.y = lerp(l.y, l.ty, ease);
    l.el.style.opacity = A.labs; l.el.style.textAlign = l.side === 'l' ? 'right' : 'left'; l.el.style.transform = `translate(${l.x.toFixed(1)}px,${(l.y - l.h/2).toFixed(1)}px)`;
    const e = l.side === 'l' ? l.x + l.w + .6*rem : l.x - .6*rem, k = l.side === 'l' ? 1.2*rem : -1.2*rem;
    g2.strokeStyle = `rgba(244,250,247,${.95 * A.labs})`; g2.beginPath(); g2.moveTo(e, l.y); g2.lineTo(e + k, l.y); g2.lineTo(...l.p);
    g2.save(); g2.lineWidth = 4; g2.strokeStyle = `rgba(6,48,43,${.7 * A.labs})`; g2.stroke(); g2.restore(); g2.stroke();
    g2.beginPath(); g2.arc(...l.p, .3*rem, 0, 7); g2.fillStyle = `rgba(244,250,247,${A.labs})`; g2.fill(); g2.strokeStyle = `rgba(6,48,43,${A.labs})`; g2.stroke(); }
}

/* ---------- Кадр ---------- */

const heatT = v => A.tint * Math.min(1, (v / .42) ** .95);
const shear = new THREE.Matrix4(), scl = new THREE.Matrix4();
let last = 0, shadowKey = '';
function applyScene() {
  cut.constant = A.cut + .001; U.cut.value = A.cut; U.walls.value = A.walls; U.win.value = A.win; U.led.value = A.led; U.tint.value = Math.min(1, heatT(A.h_windows) * lerp(2.3, .7, A.win));
  HEAT.walls.value = heatT(A.h_walls); HEAT.roof.value = heatT(A.h_roof); HEAT.floor.value = heatT(A.h_floor); HEAT.air.value = heatT(A.h_air); M.parapet.color.set(A.walls > .95 ? C.white : C.wall);
  L.chalk.opacity = A.chalk; L.dim.opacity = A.chalk * .7; L.out.opacity = clamp((A.walls - .85) / .15, 0, 1);
  if (!B) return; B.face(A.az); B.clear();
  B.group.visible = phase !== 'ink'; const h = Math.max(.01, A.cut);
  B.roofG.position.y = A.cut; B.roofG.visible = A.cut > .05; B.caster.scale.y = h;
  shear.set(1, -SUN.x/SUN.y, 0, 0, 0, 0, 0, .01, 0, -SUN.z/SUN.y, 1, 0, 0, 0, 0, 1); B.shade.matrix.copy(shear).multiply(scl.makeScale(1, h + PAR*.99, 1)); B.shade.matrixWorldNeedsUpdate = true;
  B.tiles.visible = A.walls > .001; const ck = clamp((A.walls - .7) / .3, 0, 1); B.corners.visible = B.outline.visible = ck > .01; B.corners.scale.y = Math.max(.01, ck); if (A.cut < B.H - .1) B.corners.visible = B.outline.visible = false;
  B.slab.visible = A.roof > .001; B.slab.position.y = (1 - A.roof) ** 2 * 16 + .02; B.unit.visible = A.vent > .001; B.unit.position.y = (1 - A.vent) ** 2 * 26; B.sensors.visible = A.co2 > .001; B.sensors.scale.y = Math.max(.001, A.co2);
  B.heat.visible = A.auto > .001; B.heat.scale.setScalar(Math.max(.001, A.auto)); B.texts.material.opacity = A.chalk; B.treeL.material.opacity = A.chalk * .42;
  const k = [A.cut, A.roof, A.vent, A.co2].map(v => v.toFixed(2)).join() + B.H; if (k !== shadowKey) { shadowKey = k; renderer.shadowMap.needsUpdate = true; }
}
function frame(t) {
  requestAnimationFrame(frame); if (!board.clientWidth || !board.clientHeight) return;   // доска скрыта: рисовать негде
  if (document.hidden) { last = t; return; }
  const dt = Math.min(60, t - last || 16); last = t; tick(dt); inertia(dt);
  if (dirty || tweens.size) { applyScene(); placeCamera(); renderer.render(scene, camera); dirty = false; }
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, W, HH);
  drawInk(); drawCompass(); if (phase !== 'ink' && B) { drawAir(t); drawSensors(t); } drawLabels(dt);
  if (S.mode !== 'intro' && !S.busy && now - touched > 60000) intro();
}

/* ---------- Ход показа ---------- */

let R0 = null, R1 = null, touched = 0;
const result = on => calc({ poly: S.poly, floors: S.floors, city: S.city, on });
const energy = r => r.heat + r.light + r.fan;                 // вентиляторам тоже нужна энергия
const KEY = { walls: 'walls', windows: 'win', roof: 'roof' };
function recalc(ms = 700) {
  if (!S.poly) return; R0 = result([]); R1 = result(S.on);
  const v = {}; for (const [k] of PARTS) v['h_' + k] = R1.H[k] / R0.Ht; to(v, ms); labelText();
}
function labelText() {
  // проценты сегодняшних потерь в сумме дают ровно 100
  const raw0 = PARTS.map(([k]) => R0.H[k] / R0.Ht * 100), fl = raw0.map(Math.floor); let rest = 100 - fl.reduce((a, b) => a + b, 0);
  raw0.map((x, i) => [x - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest-- > 0) fl[i]++; });
  labels.forEach((l, i) => { const was = fl[i], cur = R1.H[l.id] < R0.H[l.id] * .999 ? Math.min(was, Math.round(R1.H[l.id] / R0.Ht * 100)) : was, txt = cur < was ? `${tr(l.name)}<br><i>${was} →</i> <b class="ok">${cur}${TS}%</b>` : `${tr(l.name)}<br><b>${was}${TS}%</b>`; if (txt !== l.txt) { l.txt = txt; l.el.innerHTML = txt; l.w = 0; } });
}
const IDLE_STEPS = [T('Контур распознан', 'Контур танылды'), T('Построена модель', 'Модель құрылды'), T('Посчитан год', 'Бір жылдық есеп дайын'), T('Найдено, где уходит тепло', 'Жылудың қайдан кететіні анықталды'), T('Меры подобраны', 'Шаралар таңдалды')];
const stepTxt = IDLE_STEPS.slice(), paintSteps = () => $$('.steps').forEach(u => [...u.children].forEach((li, i) => { li.lastElementChild.textContent = tr(stepTxt[i]); }));
const setSteps = (k, txt) => { $$('.steps').forEach(u => u.children[k]?.classList.toggle('on', txt !== null)); if (txt) { stepTxt[k] = txt; paintSteps(); } };
const modelStep = () => setSteps(1, T(`Построена модель: площадь ${num(R0.floorArea)}${NB}м²`, `Модель құрылды: ауданы ${num(R0.floorArea)}${NB}м²`));
const FROM = { roof: T('через крышу', 'шатыр арқылы'), walls: T('через стены', 'қабырға арқылы'), floor: T('через пол', 'еден арқылы'), air: T('с воздухом', 'ауамен бірге'), windows: T('через окна', 'терезе арқылы') };
// Подсказка по умолчанию: главный вывод расчёта и что значат проценты на здании
let whyTxt = '';
const why = txt => { const f = R0 && FROM[Object.keys(R0.H).reduce((a, b) => R0.H[b] > R0.H[a] ? b : a)]; whyTxt = txt ?? (f ? T(`Больше всего тепла уходит ${f.ru}. Проценты считаются от сегодняшних теплопотерь.`, `Жылудың ең көп бөлігі ${f.kk} кетеді. Пайыздар қазіргі жылу шығынынан есептелген.`) : ''); $('#why').textContent = tr(whyTxt); };
const clearSteps = () => IDLE_STEPS.forEach((s, i) => { setSteps(i, s); setSteps(i, null); });
let sayTxt = '';
const say = (txt, ms) => { const e = $('#say'); if (txt) { sayTxt = txt; e.textContent = tr(txt); } e.classList.toggle('on', !!txt); if (txt && ms) { const r = run; wait(ms).then(() => r === run && e.classList.remove('on')); } };
function mode(m) { S.mode = m; $('#intro').hidden = m !== 'intro'; $('#drawing').hidden = m !== 'draw'; $('#result').hidden = m !== 'built'; document.body.classList.toggle('built', m === 'built'); $('#floorCtl').hidden = m === 'draw'; paint(); }

// Контур → модель → год → потери. Одна и та же дорога для заставки, заготовок и рисунка гостя
async function raise(poly, floors, quick) {
  const me = run, dead = () => me !== run, sp = quick ? .8 : 1;
  Object.assign(S, { poly, floors, on: [] }); clearSteps(); why(''); [...tweens.keys()].forEach(k => tweens.delete(k));
  Object.assign(A, { cut: 0, tint: 0, labs: 0, walls: 0, win: 0, roof: 0, vent: 0, co2: 0, auto: 0, led: 0, chalk: 1 }); recalc(0); paint(); reveal(0);
  live = { poly, closed: true }; pen = null; phase = 'ink'; to(topView(), 0);
  const wt = wallsText(poly.length); setSteps(0, T(`Контур распознан: ${wt.ru}`, `Контур танылды: ${wt.kk}`));
  for (let i = 0; i < 8; i++) { fade = 1 - i / 7; await wait(45 * sp); if (dead()) return true; }
  raw = []; build(poly, floors); phase = '3d'; dirty = true; const H = floors * FLOOR_H;
  settle = 0; zoomK = 1; spin = [0, 0]; aim(1500 * sp); to({ cut: H }, 1250 * sp, 'io', 200);
  await wait(900 * sp); if (dead()) return true; modelStep();
  await wait(450 * sp); if (dead()) return true; reveal(1);
  for (let m = 1; m <= 12; m++) { bars(m); await wait(38); if (dead()) return true; } setSteps(2, T(`Посчитан год: 12${NB}месяцев`, `Бір жылдық есеп дайын: 12${NB}ай`)); reveal(2);
  to({ tint: 1 }, 600); to({ labs: 1 }, 450, 'out', 150); setSteps(3, IDLE_STEPS[3]); reveal(3); why();
  await wait(500); return dead();
}
const handmade = poly => {                                  // неровная линия, как от руки
  const p = [...poly, poly[0]], r = mulberry(poly.length * 31), out = []; let k = 0; const ph = [r()*6, r()*6];
  for (let i = 1; i < p.length; i++) { const L = dist(p[i-1], p[i]), n = Math.ceil(L / .8); for (let j = 0; j < n; j++, k++) { const t = j / n, w = .75; out.push([lerp(p[i-1][0], p[i][0], t) + Math.sin(k*.17 + ph[0])*w + Math.sin(k*.41)*w*.35, lerp(p[i-1][1], p[i][1], t) + Math.cos(k*.19 + ph[1])*w + Math.sin(k*.37)*w*.35]); } }
  return out;
};
const HINT = handmade([[-34,-20],[34,-20],[34,4],[4,4],[4,24],[-34,24]]);
async function sketch(poly, ms) {                           // линия рисует себя сама
  const me = run, h = handmade(poly), t0 = now; phase = 'ink'; fade = 1; live = null; raw = []; A.labs = 0; to(topView(), 0); if (B) B.group.visible = false; dirty = true;
  if (!REDUCED) while (now - t0 < ms) { const k = ease.io((now - t0) / ms), n = Math.max(2, Math.round(k * h.length)); raw = h.slice(0, n); pen = raw[n-1]; preview(); await wait(1); if (me !== run) return true; }
  raw = h; pen = null; return me !== run;
}
function reset() { run++; timers.clear(); tweens.clear(); S.busy = false; $('#say').classList.remove('on'); $('#dlg').open && $('#dlg').close(); pen = null; stroke = null; }
async function intro() {
  reset(); const me = run; touched = now; S.preset = null; S.city = 'astana'; mode('intro');
  for (let i = 0; ; i = (i + 1) % 3) {
    const p = PRESETS[[0, 1, 3][i]]; clearSteps(); reveal(0);
    if (await sketch(p.poly, 1500) || await raise(p.poly, p.floors)) return;
    await wait(1900); if (me !== run) return;
    if (await greedy(520)) return; const pc = Math.round((1 - R1.heat / R0.heat) * 100); setSteps(4, T(`Меры подобраны: тепла на ${pc}${TS}% меньше`, `Шаралар таңдалды: жылу ${pc}${TS}%-ға аз кетеді`));
    if (REDUCED) return; await wait(6000); if (me !== run) return;
    to({ labs: 0, chalk: 0 }, 300); await wait(320); if (me !== run) return;
  }
}
function drawMode(msg) {
  reset(); touched = now; Object.assign(S, { preset: null, poly: null, on: [] }); mode('draw'); raw = []; live = null; phase = 'ink'; fade = 1; A.labs = 0; to(topView(), 0); if (B) B.group.visible = false; dirty = true; blank = now; stats();
  say(msg || T('Начните с любого угла', 'Кез келген бұрыштан бастаңыз'));
}
async function preset(id) { const p = PRESETS.find(q => q.id === id); if (!p) return; reset(); touched = now; S.preset = id; S.name = p.name; S.floors = p.floors; S.poly = p.poly; S.on = []; mode('built'); clearSteps(); reveal(0); if (await sketch(p.poly, 600)) return; await raise(p.poly, p.floors, true); }
async function setPoly(poly, floors = 3) { reset(); touched = now; if (area(poly) < 0) poly = poly.slice().reverse(); S.preset = null; S.name = OWN; S.poly = poly; S.floors = floors; S.on = []; mode('built'); await raise(poly, floors, true); }

const TIME = { walls: 1500, win: 1300, roof: 900, vent: 900, co2: 800, auto: 700, led: 1100 };
function measure(id, on = !S.on.includes(id)) {
  if (!S.poly || !B || S.on.includes(id) === on) return; S.on = on ? [...S.on, id] : S.on.filter(x => x !== id);
  to({ [id]: on ? 1 : 0 }, on ? TIME[id] : 600, id === 'roof' || id === 'vent' || id === 'co2' || id === 'auto' ? 'out' : 'io'); recalc(on ? TIME[id] : 600); paint();
}
// Настоящий перебор: на каждом шаге считаем год для каждой оставшейся меры и берём ту, что экономит больше всего энергии
const SHORT = { walls: T('стены', 'қабырға'), win: T('окна', 'терезе'), roof: T('крыша', 'шатыр'), vent: T('вентиляция', 'желдету'), co2: T('CO₂', 'CO₂'), auto: T('отопление', 'жылыту'), led: T('свет', 'жарық') };
async function greedy(ms) {
  const me = run, order = [];
  for (;;) { const base = energy(result(S.on)); let best = null, gain = 0;
    for (const m of MEASURES) if (!S.on.includes(m.id)) { const g = base - energy(result([...S.on, m.id])); if (g > gain) { gain = g; best = m.id; } }
    if (!best) { const l = k => order.map(id => SHORT[id][k]).join(', '); why(T(`ИИ включил меры по силе эффекта: ${l('ru')}.`, `ЖИ шараларды тиімділік ретімен қосты: ${l('kk')}.`)); return false; }
    order.push(best); measure(best, true); const m = MEASURES.find(q => q.id === best); why(T(`Сейчас сильнее всего помогает мера «${m.name}».`, `Қазір ең тиімді шара: «${m.kk}».`)); await wait(ms); if (me !== run) return true; }
}
async function auto() {
  if (S.busy || !S.poly) return; const me = run; S.busy = true;
  if (S.on.length) { for (const id of S.on.slice()) measure(id, false); await wait(750); if (me !== run) return; }
  paint(); await greedy(950); if (me !== run) return; S.busy = false; touched = now; paint();
}
function setFloors(n) {
  n = clamp(n, 1, 12); if (n === S.floors || !B || phase === 'ink') return; const up = n > S.floors, H = n * FLOOR_H; S.floors = n;
  recalc(400); why(); modelStep(); paint(); const poly = S.poly;
  if (up) { build(poly, n); to({ cut: H }, 450, 'out'); } else { to({ cut: H }, 350, 'out'); const me = run; wait(360).then(() => { if (me === run && S.floors === n) { build(poly, n); } }); }
  settle = 0; zoomK = 1; aim(600, A.az, A.pol > .2 ? A.pol : VIEW.pol);
}

/* ---------- Палец на доске ---------- */

const ptr = new Map(); let strokeId = null, settle = 0, zoomK = 1, stroke = null, spin = [0, 0], pinch = 0;
const local = e => { const r = gl.getBoundingClientRect(); return [clamp(e.clientX - r.left, 0, W), clamp(e.clientY - r.top, 0, HH)]; };
gl.addEventListener('pointerdown', e => {
  touched = now; if (e.button) return; gl.setPointerCapture(e.pointerId); const p = local(e); ptr.set(e.pointerId, p);
  if (S.mode !== 'built') { if (ptr.size === 1) { stroke = [p]; strokeId = e.pointerId; } } else { spin = [0, 0]; for (const k of ['az', 'pol']) tweens.delete(k); if (ptr.size === 2) pinch = 0; }
});
gl.addEventListener('pointermove', e => {
  if (!ptr.has(e.pointerId)) return; touched = now; const p = local(e), o = ptr.get(e.pointerId); ptr.set(e.pointerId, p);
  if (stroke && S.mode !== 'built') {
    if (e.pointerId !== strokeId) return;
    if (stroke.length === 1 && dist(stroke[0], p) < 6) return;
    if (stroke.length === 1) { const s = stroke; if (S.mode === 'intro') drawMode(); say(''); live = null; stroke = s; }
    for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents().map(local) : [p]) if (dist(q, stroke[stroke.length-1]) > 2) stroke.push(q);
    raw = stroke.map(q => toWorld(...q)); fade = 1; preview(); stats(); return;
  }
  if (S.mode !== 'built' || phase === 'ink') return;
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = dist(a, b); if (pinch) zoom(pinch / d); pinch = d; return; }
  spin = [-(p[0]-o[0]) * .005, -(p[1]-o[1]) * .004]; turn(...spin);
});
const lift = e => { if (!ptr.delete(e.pointerId)) return; pinch = 0; touched = now; if (!stroke || e.pointerId !== strokeId) return; const s = stroke; stroke = null; if (S.mode === 'built') return;
  if (s.length < 4) { drawMode(); return; } finish(); };
gl.addEventListener('pointerup', lift); gl.addEventListener('pointercancel', lift);
gl.addEventListener('contextmenu', e => e.preventDefault()); gl.addEventListener('webglcontextrestored', () => { shadowKey = ''; dirty = true; });
gl.addEventListener('wheel', e => { e.preventDefault(); touched = now; if (S.mode === 'built' && phase !== 'ink') zoom(1 + Math.sign(e.deltaY) * .06); }, { passive: false });
function turn(a, p) { A.az += a; A.pol = clamp(A.pol + p, .4, 1.3); settle = now + 700; dirty = true; }
function zoom(k) { zoomK = clamp(zoomK * k, .86, 1.4); settle = now + 700; }
function inertia(dt) {                                      // после поворота здание мягко возвращается в середину доски
  if (S.mode !== 'built' || phase === 'ink' || !B) return;
  if (!ptr.size && Math.abs(spin[0]) + Math.abs(spin[1]) > 2e-4) { const k = Math.exp(-dt / 160); spin = spin.map(v => v * k); turn(...spin); }
  if (!settle) return; const f = fit(A.az, A.pol), k = now > settle ? 1 : 1 - Math.exp(-dt / 110); f.d *= zoomK;
  for (const q of ['sx', 'sy', 'tx', 'ty', 'tz', 'd']) A[q] = lerp(A[q], f[q], k); dirty = true;
  if (now > settle && !ptr.size) { settle = 0; B.anchors = {}; }
}
function finish() {
  const r = recognise(raw); if (!r.poly) { drawMode(T('Контур получился слишком маленьким. Нарисуйте покрупнее, на половину доски', 'Контур тым кішкентай болып шықты. Үлкенірек, тақтаның жартысындай етіп сызыңыз')); return; }
  reset(); touched = now; S.name = OWN; S.preset = null; S.poly = r.poly; S.floors = 3; S.on = []; mode('built'); raise(r.poly, 3, true);
}
function stats() { const p = live?.poly; $('.live').style.opacity = p ? 1 : .4; $('#lvN').textContent = p ? p.length - (live.closed ? 0 : 1) : 0; $('#lvP').textContent = `${num(p ? pathLen(p, live.closed) : 0)}${NB}м`; $('#lvA').textContent = `${num(p && p.length > 2 ? Math.abs(area(p)) : 0)}${NB}м²`; }

/* ---------- Правая колонка ---------- */

$$('.steps').forEach((u, k) => { u.innerHTML = IDLE_STEPS.slice(0, k ? 4 : 5).map(() => `<li><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10.5l5 5L17 5"/></svg><span></span></li>`).join(''); });
$('#introRes').innerHTML = $('#res').innerHTML;
$$('.bars').forEach(e => e.innerHTML = MON.ru.map((m, i) => `<div><span><i class="was"></i><i class="now"></i></span><small ${both(m, MON.kk[i])}></small></div>`).join(''));
$('#list').innerHTML = MEASURES.map(m => `<button class="m" data-id="${m.id}" aria-pressed="false"><span ${both(m.name, m.kk)}></span><em></em><u></u></button>`).join('');
const icon = p => { const [x0, z0, x1, z1] = bbox(p); return `<svg viewBox="${x0} ${z0} ${x1-x0} ${z1-z0}" aria-hidden="true"><path d="M${p.map(q => q.join(' ')).join('L')}Z"/></svg>`; };
$('#presets').innerHTML = `<button class="preset own" id="own"><svg viewBox="0 0 60 34" aria-hidden="true"><path d="M8 27C6 18 8 9 9 6c9-2 22 1 28-1 2 5 0 8 1 11 5 1 10 0 14 1 1 4 0 8 0 10-12 2-25 0-37 1"/></svg><span ${both('Нарисовать', 'Сызу')}></span></button>` + PRESETS.map(p => `<button class="preset" data-id="${p.id}">${icon(p.poly)}<span ${both(p.name.ru, p.name.kk)}></span></button>`).join('');
$('#cities').innerHTML = Object.entries(CITIES).map(([id, c]) => `<button data-city="${id}" ${both(c.name, c.kk)}></button>`).join('');
$('#langs').innerHTML = LANGS.map(([id, name]) => `<button data-l="${id}" lang="${id}">${name}</button>`).join('');
let shownBars = 12;
function bars(k = shownBars) { shownBars = k; if (!R0) return; const m = Math.max(...R0.months); $$('.bars').forEach(e => [...e.children].forEach((d, i) => { const h = v => i < k ? `${v / m * 100}%` : '0'; d.querySelector('.was').style.height = h(R0.months[i]); d.querySelector('.now').style.height = h(R1.months[i]); })); }
let shown = 3;
const each = (q, f) => $$(q).forEach(f);
function reveal(k) { shown = k; each('.res', e => e.style.opacity = k >= 1 ? 1 : 0); each('.nums,.money', e => e.style.opacity = k >= 2 ? 1 : 0); $('.do').style.opacity = k >= 3 ? 1 : .3; if (k === 0) bars(0); paint(); }
function paint() {
  $('#floors').textContent = tr(floorsText(S.floors)); $('#less').disabled = S.floors <= 1; $('#more').disabled = S.floors >= 12;
  $$('#cities button').forEach(b => b.setAttribute('aria-pressed', b.dataset.city === S.city)); $$('#presets [data-id]').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === S.preset)); $('#own').setAttribute('aria-pressed', S.mode === 'draw' || (S.mode === 'built' && !S.preset));
  $$('#langs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === lang)); $('#auto').textContent = tr(S.busy ? T('ИИ подбирает', 'ЖИ таңдап жатыр') : T('ИИ подберёт', 'ЖИ таңдайды'));
  $('#name').textContent = tr(S.name); if (S.mode === 'draw' || !S.poly || !R0) return;
  const any = S.on.length > 0; let prev = energy(R0); const eff = {}; S.on.forEach((id, i) => { const e = energy(result(S.on.slice(0, i + 1))); eff[id] = prev - e; prev = e; });
  $$('.m').forEach(b => { const on = S.on.includes(b.dataset.id); b.setAttribute('aria-pressed', on); b.disabled = shown < 3; b.style.opacity = 1; b.querySelector('em').textContent = on ? kwh(eff[b.dataset.id]) : ''; });
  $('#effCap').style.visibility = any ? 'visible' : 'hidden';
  const pc = Math.round((R1.heat / R0.heat - 1) * 100), dm = R0.cost - R1.cost, set = (q, t) => each(q, e => e.textContent = t);
  set('.was b', kwh(R0.heat)); set('.now b', kwh(R1.heat)); set('.was small', tr(any ? T('Было', 'Бұрын') : T('Сейчас', 'Қазір'))); each('.nums .now', e => e.hidden = !any);
  set('.pct b', any ? `${pc < 0 ? '−' : pc > 0 ? '+' : ''}${Math.abs(pc)}${TS}%` : '');
  each('.nums', e => { e.classList.toggle('any', any); e.classList.toggle('wide', R0.heat >= 1e7); });
  set('.money span', tr(any && dm > 0 ? T('Расчётная экономия в год', 'Жылдық есептік үнем') : T('Тепло и свет в год', 'Жылдық жылу мен жарық'))); set('.money b', money(any && dm > 0 ? dm : any ? R1.cost : R0.cost));
  $('#auto').disabled = shown < 3 || S.busy; $('#open').disabled = shown < 2; bars();
}
document.addEventListener('pointerdown', () => { touched = now; }, true); document.addEventListener('keydown', () => { touched = now; }, true);
$('#list').onclick = e => { const b = e.target.closest('.m'); if (b && !S.busy) { measure(b.dataset.id); why(); } };
$('#presets').onclick = e => { const b = e.target.closest('button'); if (b) b.id === 'own' ? drawMode() : preset(b.dataset.id); };
$('#start').onclick = () => drawMode(); $('#auto').onclick = auto;
$('#less').onclick = () => setFloors(S.floors - 1); $('#more').onclick = () => setFloors(S.floors + 1);
function city(c) { S.city = c; recalc(500); if (shown > 2) why(); paint(); } $('#cities').onclick = e => { const c = e.target.dataset.city; if (c) city(c); };
$('#langs').onclick = e => { const l = e.target.dataset.l; if (l) setLang(l); };
// Смена языка переписывает только надписи: рисунок, здание и меры остаются как были
function relabel() {
  const h = $('.foot').offsetHeight; apply(); paintSteps(); paint(); $('#why').textContent = tr(whyTxt); $('#say').textContent = tr(sayTxt); if (R0) labelText(); labels.forEach(l => { l.w = 0; });
  if ($('#dlg').open) { const y = $('#sheet').scrollTop; $('#sheet').innerHTML = sheet(); $('#sheet').scrollTop = y; }
  if (S.mode === 'built' && phase !== 'ink' && !tweens.has('d') && $('.foot').offsetHeight !== h) settle = now + 500;
}
onLang(() => { if (/^#(ru|kk)$/.test(location.hash)) try { history.replaceState(null, '', '#' + lang); } catch {} relabel(); });
addEventListener('keydown', e => { if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) intro(); });

/* ---------- Лист расчёта ---------- */

$('#open').onclick = () => { $('#sheet').innerHTML = sheet(); $('#dlg').showModal(); $('#sheet').scrollTop = 0; };
$('#shut').onclick = () => $('#dlg').close(); $('#dlg').onclick = e => { if (e.target === $('#dlg')) $('#dlg').close(); };
// Источники тарифов: записаны в engine.js рядом с числами, здесь те же слова для листа
const TARIFF = {
  astana: T('Астана: тепло с апреля 2026 года, по сообщениям СМИ; электроэнергия «Астана-РЭК», с октября 2026 года', 'Астана: жылу 2026 жылғы сәуірден, БАҚ хабарлары бойынша; электр энергиясы «Астана-РЭК», 2026 жылғы қазаннан'),
  almaty: T('Алматы: тепло «Алматинские тепловые сети», с 1 января 2027 года, приказ № 162-ОД; электроэнергия с сентября 2026 года', 'Алматы: жылу «Алматы жылу желілері», 2027 жылғы 1 қаңтардан, № 162-ОД бұйрық; электр энергиясы 2026 жылғы қыркүйектен'),
};
const DAYS = [31,28,31,30,31,30,31,31,30,31,30,31];
function sheet() {
  const l = (ru, kk) => tr(T(ru, kk)), c = CITIES[S.city], p0 = R0.p, p1 = R1.p, g = R0, mt = R1.mat, any = S.on.length > 0, pair = (a, b, d) => dec(a, d) === dec(b, d) ? dec(a, d) : `${dec(a, d)} → ${dec(b, d)}`;
  // Постоянные, которые engine.js не отдаёт по имени, получаем из его же результата
  const v = result(['vent']), fanH = v.months.reduce((s, q, m) => s + (q > 0 ? 24 * DAYS[m] : 0), 0), fanK = fanH ? v.fan * 1000 / (v.p.vent * g.volume * fanH) : 0, lightH = R0.light * 1000 / (p0.light * g.floorArea);
  const airK = R0.H.air / (g.volume * (p0.inf + p0.vent * (1 - p0.hr))), floorK = R0.H.floor / (g.foot * p0.floor);
  const row = (...x) => `<tr>${x.map(q => `<td>${q}</td>`).join('')}</tr>`, sum = (...x) => row(...x).replace('<tr>', '<tr class="sum">'), head = (...x) => `<tr>${x.map(q => `<th>${q}</th>`).join('')}</tr>`;
  const D = dims(S.poly), [x0, z0, x1, z1] = bbox(offset(S.poly, 10)), pl = p => 'M' + p.map(q => q.map(w => w.toFixed(2)).join(' ')).join('L');
  const svg = `<svg viewBox="${x0} ${z0} ${x1-x0} ${z1-z0}" role="img" aria-label="${l('План здания', 'Ғимарат жоспары')}"><path d="${pl(S.poly)}Z" fill="#E3EFEA" stroke="#06302B" stroke-width=".5"/>${D.map(d => `<path d="${dimSegs(d).map(pl).join('')}" stroke="#4C716A" stroke-width=".18" fill="none"/><text x="0" y="1" transform="translate(${d.c}) rotate(${Math.atan2(d.r[1], d.r[0]) * 57.2958})" font-size="3" text-anchor="middle" fill="#06302B">${d.text}</text>`).join('')}</svg>`;
  const part = (n, k, ar, w) => row(n, num(ar) + ' м²', pair(p0[k], p1[k], 2), pair(R0.H[w], R1.H[w], 0), `${dec(R0.H[w] / R0.Ht * 100)} %`);
  // Стена и крыша по слоям, изнутри наружу; вата появляется, когда выбрана мера
  const layers = (name, ls, d, r, k) => `<div><h3>${name}</h3><table>${head(l('Слой изнутри наружу', 'Қабат, іштен сыртқа'), l('Толщина, мм', 'Қалыңдығы, мм'), 'λ, Вт/(м·К)', 'R, м²·К/Вт')}${ls.map(x => row(tr(x.name), num(x.d * 1000), dec(x.l, x.l * 100 % 1 ? 3 : 2), dec(x.d / x.l, 2))).join('')}${d ? row(tr(WOOL.name) + l(', добавляется', ', қосылады'), num(d * 1000), dec(WOOL.l, 3), dec(d / WOOL.l, 2)) : ''}${row(l('Теплообмен у поверхностей', 'Беттердегі жылу алмасу'), '', '', dec(sumR([]), 2))}${d ? row(l('Однородность r', 'Біртектілік r'), '', '', dec(r, 1)) : ''}${sum(l('Итого R', 'Жалпы R'), '', '', pair(sumR(ls), 1 / p1[k], 2))}${sum('U = 1 / R, Вт/(м²·К)', '', '', pair(p0[k], p1[k], 2))}</table></div>`;
  $('#shName').textContent = `${tr(S.name)}: ${l('расчёт тепла за год', 'жылдық жылу есебі')}`;
  $('#shSub').textContent = `${l(c.name, c.kk)}, ${tr(floorsText(S.floors))}, ${l('высота этажа', 'қабат биіктігі')} ${dec(FLOOR_H)} м. ${any ? l('Стрелкой показано, что изменится после выбранных мер.', 'Көрсеткі таңдалған шаралардан кейінгі өзгерісті білдіреді.') : l('Меры не выбраны, показано здание как сейчас.', 'Шаралар таңдалмаған, ғимараттың қазіргі күйі көрсетілген.')}`;
  const buy = [mt.wool ? row(l('Минеральная вата для стен', 'Қабырғаға арналған минералды мақта'), num(mt.wallArea) + ' м²', num(mt.wool * 1000) + ' мм', dec(mt.wallArea * mt.wool) + ' м³') : '', mt.woolRoof ? row(l('Минеральная вата для крыши', 'Шатырға арналған минералды мақта'), num(mt.roofArea) + ' м²', num(mt.woolRoof * 1000) + ' мм', dec(mt.roofArea * mt.woolRoof) + ' м³') : '',
    mt.woolM3 ? sum(l('Утеплитель, всего', 'Жылулағыш, барлығы'), '', '', dec(mt.woolM3) + ' м³') : '', mt.windows ? sum(l('Окна, всего', 'Терезелер, барлығы'), '', '', num(mt.windows) + ' м²') : ''].join('');
  return `<div class="cols"><div>${svg}</div><div><h3>${l('Размеры по контуру', 'Контур бойынша өлшемдер')}</h3><table>${row(l('Площадь этажа', 'Қабат ауданы'), num(g.foot) + ' м²')}${row(l('Площадь всех этажей', 'Барлық қабаттың ауданы'), num(g.floorArea) + ' м²')}${row(l('Объём', 'Көлемі'), num(g.volume) + ' м³')}${row(l('Наружные стены с окнами', 'Сыртқы қабырғалар, терезелермен бірге'), num(g.wallGross) + ' м²')}${row(l(`Окна, ${WWR*100} % стен`, `Терезелер, қабырғаның ${WWR*100} %-ы`), num(g.mat.winArea) + ' м²')}</table></div></div>
  <h3>${l('Где уходит тепло', 'Жылу қайдан кетеді')}</h3><div class="tw"><table>${head(l('Часть здания', 'Ғимарат бөлігі'), l('Площадь', 'Ауданы'), 'U, Вт/(м²·К)', l('Потери, Вт/К', 'Жылу шығыны, Вт/К'), l('Доля сейчас', 'Қазіргі үлесі'))}${part(l('Стены', 'Қабырға'), 'wall', g.mat.wallArea, 'walls')}${part(l('Окна', 'Терезе'), 'win', g.mat.winArea, 'windows')}${part(l('Крыша', 'Шатыр'), 'roof', g.foot, 'roof')}${part(l(`Пол, с коэффициентом ${dec(floorK)}`, `Еден, ${dec(floorK)} коэффициентімен`), 'floor', g.foot, 'floor')}${row(l('Воздух', 'Ауа'), num(g.volume) + ' м³', '', pair(R0.H.air, R1.H.air, 0), dec(R0.H.air / R0.Ht * 100) + ' %')}</table></div>
  <div class="cols">${layers(l('Стена по слоям', 'Қабырға қабаттары'), WALL, p1.wool, UNIF.wall, 'wall')}${layers(l('Крыша по слоям', 'Шатыр қабаттары'), ROOF, p1.woolRoof, UNIF.roof, 'roof')}</div>
  <p class="fine">${l(`Коэффициент однородности утеплённой стены ${dec(UNIF.wall)}, крыши ${dec(UNIF.roof)}: крепёж, откосы и углы ухудшают утепление. Это допущение для демонстрации, его уточняет инженер. Толщина ваты подбирается до U не выше ${dec(c.norm.wall, 2)} для стен и ${dec(c.norm.roof, 2)} для крыши и округляется вверх до 10 мм. Для новых окон принято U ${dec(c.norm.win, 2)}. Эти значения взяты по СН РК 2.04-07-2022 для школ.`,
    `Жылуланған қабырғаның біртектілік коэффициенті ${dec(UNIF.wall)}, шатырдікі ${dec(UNIF.roof)}: бекіткіштер, терезе ойықтарының жиектері мен бұрыштар жылулауды нашарлатады. Бұл көрсетілім үшін алынған болжам, оны инженер нақтылайды. Мақтаның қалыңдығы U мәні қабырға үшін ${dec(c.norm.wall, 2)}, шатыр үшін ${dec(c.norm.roof, 2)} шамасынан аспайтындай етіп таңдалады және 10 мм-ге дейін жоғары қарай дөңгелектенеді. Жаңа терезелер үшін U ${dec(c.norm.win, 2)} алынды. Бұл мәндер мектептерге арналған ҚР ҚН 2.04-07-2022 бойынша алынған.`)}</p>
  <h3>${l('Материалы для выбранных мер', 'Таңдалған шараларға керек материалдар')}</h3>${buy ? `<div class="tw"><table>${buy}</table></div><p class="fine">${l('Чистый объём по расчёту: запас на раскрой и крепёж не учтены.', 'Есеп бойынша таза көлем: пішуге кететін қор мен бекіткіштер есепке алынбаған.')}</p>` : `<p>${l('Включите утепление или замену окон, и здесь появится список.', 'Жылулауды немесе терезе ауыстыруды қоссаңыз, тізім осы жерде пайда болады.')}</p>`}
  <h3>${l('Формула для каждого месяца', 'Әр айға арналған формула')}</h3><p class="formula">Q = [ H · (${T_IN} − T<sub>${l('нар', 'сырт')}</sub>) · t − η · (Q<sub>${l('люди и свет', 'адамдар мен жарық')}</sub> + Q<sub>${l('солнце', 'күн')}</sub>) ] / ${l('КПД', 'ПӘК')}<br>η = (1 − γ<sup>a</sup>) / (1 − γ<sup>a+1</sup>), γ = ${l('притоки / потери', 'жылу түсімі / жылу шығыны')}, a = 1 + τ / 15<br>H<sub>${l('воздух', 'ауа')}</sub> = ${dec(airK, 2)} · ${l('объём · (щели + приток · (1 − возврат тепла))', 'көлем · (саңылаулар + желдету · (1 − қайтарылған жылу))')}<br>H = ${pair(R0.Ht, R1.Ht, 0)} Вт/К, ${l('КПД отопления', 'жылыту ПӘК-і')} = ${pair(p0.sys, p1.sys, 2)}</p>
  <h3>${l('По месяцам', 'Айлар бойынша')}</h3><div class="tw"><table>${head('', ...MON[lang])}${row(l('Снаружи, °C', 'Сыртта, °C'), ...c.T.map(q => dec(q)))}${row(l('Сейчас, тыс. кВт·ч', 'Қазір, мың кВт·сағ'), ...R0.months.map(q => dec(q / 1000)))}${any ? row(l('После мер, тыс. кВт·ч', 'Шаралардан кейін, мың кВт·сағ'), ...R1.months.map(q => dec(q / 1000))) : ''}</table></div>
  <div class="cols"><div><h3>${l('Принято в расчёте', 'Есепте қабылданған мәндер')}</h3><table>${row(l('Внутри', 'Іште'), T_IN + ' °C')}${row(l('Вентиляция, в среднем за сутки, объёмов в час', 'Желдету, тәуліктік орташа ауа алмасу, 1/сағ'), pair(p0.vent, p1.vent, 1))}${row(l('Воздух через щели, объёмов в час', 'Саңылаулар арқылы ауа алмасу, 1/сағ'), pair(p0.inf, p1.inf, 1))}${row(l('Возврат тепла вентиляции', 'Желдетуден қайтарылатын жылу'), pair(p0.hr * 100, p1.hr * 100, 0) + ' %')}${row(l('Вентиляторы при возврате тепла, на 1 м³ воздуха', `Жылуды қайтару кезіндегі желдеткіштер, 1${NB}м³${NB}ауаға`), dec(fanK, 2) + l(' Вт·ч', ' Вт·сағ'))}${row(l('Люди и техника', 'Адамдар мен техника'), '2,5 Вт/м²')}${row(l(`Освещение, ${num(lightH)} ч в год`, `Жарықтандыру, жылына ${num(lightH)} сағ`), pair(p0.light, p1.light, 0) + ' Вт/м²')}${row(l('Пропускание солнца окнами', 'Терезенің күн энергиясын өткізуі'), pair(p0.g, p1.g, 2))}${row(l('Поправки на солнце', 'Күн энергиясына түзетулер'), '0,8 · 0,9 · 0,75')}${row(l('Теплоёмкость здания', 'Ғимараттың жылу сыйымдылығы'), '260 кДж/(м²·К)')}</table></div>
  <div><h3>${l('Итог за год', 'Жылдық қорытынды')}</h3><table>${row(l('Тепло, тыс. кВт·ч', 'Жылу, мың кВт·сағ'), pair(R0.heat / 1000, R1.heat / 1000, 1))}${row(l('Тепло, Гкал', 'Жылу, Гкал'), pair(R0.gcal, R1.gcal, 0))}${row(l('Тепло на 1 м², кВт·ч', '1 м²-ге жылу, кВт·сағ'), pair(R0.perM2, R1.perM2, 0))}${row(l('Освещение, тыс. кВт·ч', 'Жарықтандыру, мың кВт·сағ'), pair(R0.light / 1000, R1.light / 1000, 1))}${R1.fan ? row(l('Вентиляторы, тыс. кВт·ч', 'Желдеткіштер, мың кВт·сағ'), pair(0, R1.fan / 1000, 1)) : ''}${row(l('Тариф на тепло', 'Жылу тарифі'), dec(c.heat, 2) + ' ₸/Гкал')}${row(l('Тариф на электроэнергию', 'Электр энергиясының тарифі'), dec(c.el, 2) + l(' ₸/кВт·ч', ' ₸/кВт·сағ'))}${sum(l('Тепло и электроэнергия, примерно', 'Жылу мен электр энергиясы, шамамен'), money(R0.cost) + (any ? ' → ' + money(R1.cost) : ''))}${any && R0.cost > R1.cost ? sum(l('Расчётная экономия в год', 'Жылдық есептік үнем'), money(R0.cost - R1.cost)) : ''}</table><p class="fine">${l('Тарифы для бюджетных организаций, без НДС. ', 'Бюджеттік ұйымдарға арналған тарифтер, ҚҚС-сыз. ')}${tr(TARIFF[S.city])}.</p></div></div>
  <h3>${l('Что важно знать', 'Нені білу маңызды')}</h3><ul>${[
    T('Это демонстрация: упрощённый помесячный расчёт по методу ISO 13790, исходные данные типовые. Результат подтверждает инженер.', 'Бұл көрсетілім: ISO 13790 әдісімен айлар бойынша жасалған жеңілдетілген есеп, бастапқы деректер типтік. Нәтижені инженер растайды.'),
    T('Для любого здания приняты одни и те же исходные данные: учебный пример типовой старой школы. Стены, окна, инженерные системы и тарифы инженер уточняет по проекту и обследованию.', 'Кез келген ғимарат үшін бірдей бастапқы деректер алынған: типтік ескі мектептің оқу мысалы. Қабырғаларды, терезелерді, инженерлік жүйелерді және тарифтерді инженер жоба мен тексеру бойынша нақтылайды.'),
    T(`Внутри принято ${T_IN} °C круглые сутки весь отопительный период. Если сейчас в здании холоднее, экономия будет меньше.`, `Жылыту маусымында ғимарат ішінде тәулік бойы ${T_IN} °C деп алынған. Қазір ғимарат ішінде одан суық болса, үнем азырақ болады.`),
    T('Теплопотери и расход тепла не равны: часть потерь покрывают люди, свет и солнце, часть тепла теряется в самой системе отопления.', 'Ғимараттан шығатын жылу мен жылытуға кететін жылу бірдей емес: шығатын жылудың бір бөлігін адамдар, жарық және күн өтейді, ал берілген жылудың бір бөлігі жылыту жүйесінің өзінде жоғалады.'),
    T('Экономия здесь расчётная: это потенциал, а не гарантия. Эффект каждой меры зависит от того, какие меры уже включены.', 'Мұндағы үнем есептік: бұл кепілдік емес, әлеует қана. Әр шараның әсері бұған дейін қандай шаралар қосылғанына байланысты.'),
    T('Учтены отопление, освещение и вентиляторы. Горячая вода, охлаждение, розетки и стоимость работ не учтены.', 'Жылыту, жарықтандыру және желдеткіштер есепке алынған. Ыстық су, салқындату, розеткалар және жұмыс құны есепке алынбаған.'),
    T('Погода: средние температуры за 1991–2020 годы по данным метеостанции, солнце по данным NASA POWER.', 'Ауа райы: метеостанция деректері бойынша 1991–2020 жылдардағы орташа температура, күн сәулесі NASA POWER деректері бойынша.'),
  ].map(q => `<li>${tr(q)}</li>`).join('')}</ul>`;
}

window.demo = { lang: setLang, setPoly, preset, measure, auto, setFloors, city, recognise, draw: drawMode, intro,
  state: () => ({ mode: S.mode, phase, poly: S.poly, walls: S.poly?.length, floors: S.floors, city: S.city, on: S.on, heat0: R0?.heat, heat1: R1?.heat, cost0: R0?.cost, cost1: R1?.cost, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }) };
document.fonts.load('500 40px Onest', 'м 0').finally(() => { relabel(); new ResizeObserver(resize).observe(board); resize(); requestAnimationFrame(frame); intro(); });
