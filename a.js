// Вариант «Живой макет»: белый архитектурный макет на берёзовом подмакетнике.
import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { LineSegments2 } from './vendor/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { mergeVertices } from './vendor/utils/BufferGeometryUtils.js';
import { CASE, SAVING, NOTE, METHOD, RATE, mln, blocks, CORE, FLOOR_H } from './case.js';
import { MONTHS, MON, LANGS, lang, t as tr, apply, setLang, onLang } from './i18n.js';

const $ = id => document.getElementById(id);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const span = (t, from, dur) => clamp((t - from) / dur);            // доля отрезка времени
const inOut = t => t * t * (3 - 2 * t);
const inOut5 = t => t < .5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2;
const out3 = t => 1 - (1 - t) ** 3;
const settle = t => t >= 1 ? 1 : 1 - Math.exp(-6.5 * t) * Math.cos(7.2 * t) * (1 - t); // садится с лёгкой отдачей
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* ------------------------------------------------------------------ размеры */
const TURN = 20 * Math.PI / 180, SHIFT = [-7, -2];                  // разворот здания на подмакетнике
const toWorld = ([x, z]) => [x * Math.cos(TURN) + z * Math.sin(TURN) + SHIFT[0], -x * Math.sin(TURN) + z * Math.cos(TURN) + SHIFT[1]];
const PLINTH = { x: 107, z: 88, h: 9 };                              // полуразмеры
const PAPER = { x: 99, z: 80 };
const TRAY = { x: 97, z0: 88, len: 27, top: -4.5, h: 4.5 };          // выдвижная полка с графиком
const GROUND = -PLINTH.h - .6;
const TOP = -.35;                                                    // верх фанеры, бумага лежит на нуле
const COL = { step: 15, w: 11.4, d: 5.6, z: TRAY.z0 + 7.5, k: 29 / (2100 * RATE) };    // столбики: метров на тысячу тенге

/* ------------------------------------------------------------------ сцена */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;                      // мягкость считается своим фильтром ниже
renderer.shadowMap.autoUpdate = false;
const BG = new THREE.Color('#e9ebe9');
const scene = new THREE.Scene();
scene.background = BG;
const camera = new THREE.PerspectiveCamera(26, 1, 60, 1800);

const key = new THREE.DirectionalLight(new THREE.Color(1, .972, .93), Math.PI * .8);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 50, far: 550 });
key.shadow.bias = -.0004; key.shadow.normalBias = .12;
scene.add(key, key.target);
const sky = new THREE.HemisphereLight(new THREE.Color(.93, .965, 1), new THREE.Color(.92, .87, .8), Math.PI * .5);
scene.add(sky);

/* ---------------------------------------------- мягкие тени: чем дальше от предмета, тем шире край */
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('float getShadow(', 'float getShadowPlain(') + /* glsl */`
#ifdef USE_SHADOWMAP
vec2 vogel(int i, float n, float phi){ float r = sqrt((float(i)+.5)/n), a = float(i)*2.39996+phi; return r*vec2(cos(a),sin(a)); }
float getShadow(sampler2D map, vec2 size, float intensity, float bias, float radius, vec4 c){
  vec3 p = c.xyz/c.w;
  if (p.x<.01||p.x>.99||p.y<.01||p.y>.99||p.z>1.) return 1.;
  vec3 n = uShadowN*vWN;                                            // наклон поверхности в координатах света
  if (n.z>0.) return 1.;                                            // грань отвёрнута от света
  vec2 slope = clamp(-n.xy/min(n.z,-1e-4), -3., 3.);
  p.z += bias;
  if (unpackRGBAToDepth(textureLod(uNear,p.xy,0.)) > p.z+length(slope)*.014) return 1.;  // над этим местом ничего нет
  float phi = 6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))));
  float zb = 0., k = 0.;
  for(int i=0;i<10;i++){ vec2 o = vogel(i,10.,phi); o *= length(o)*.014; float d = unpackRGBAToDepth(textureLod(map,p.xy+o,0.)); if(d < p.z+dot(o,slope)-.0008){ zb+=d; k+=1.; } }
  if(k<.5) return 1.;
  float w = clamp((p.z-zb/k)*.12, .0007, .014), s = 0.;
  for(int i=0;i<18;i++){ vec2 o = vogel(i,18.,phi)*w; s += step(p.z+dot(o,slope)-.0005, unpackRGBAToDepth(textureLod(map,p.xy+o,0.))); }
  return s/18.;
}
#endif`;

/* ------------------------------------------------------------------ здание: контуры */
// Каждая рёберная линия блока либо наружная стена, либо стык с соседом.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const mix2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];
const inCore = ([x, z], e = 0) => Math.abs(x) < 10 - e && Math.abs(z) < 32 - e;

function hitCore(from, toward) {                                     // где стена крыла упирается в центральный корпус
  const d = sub(toward, from); let t0 = -1e9;
  for (const [i, half] of [[0, 10], [1, 32]]) if (Math.abs(d[i]) > 1e-6) t0 = Math.max(t0, Math.min((-half - from[i]) / d[i], (half - from[i]) / d[i]));
  return add(from, d, t0);
}

const raw = blocks(), parts = [];
const coreCuts = [[], [], [], []];                                   // занятые крыльями участки на четырёх гранях
for (const b of raw) {
  if (b.id === 'core') continue;
  const i = +b.id.slice(1), next = raw.find(q => q.id === b.wing + (i + 1)), prev = raw.find(q => q.id === b.wing + (i - 1));
  let [a0, a1, b1, b0] = b.poly;                                      // a и b: длинные фасады
  const p = { ...b, a0, a1, b0, b1, prevFloors: prev ? prev.floors : 4, nextFloors: next ? next.floors : 0 };
  if (i === 0) {
    p.a0 = a0 = hitCore(a1, a0); p.b0 = b0 = hitCore(b1, b0);
    const corner = [[10, 32], [-10, -32]].find(c => { const s = v => cross2(sub(a1, a0), sub(v, a0)); return s(c) * s(b1) > 0 && cross2(sub(b1, b0), sub(c, b0)) * cross2(sub(b1, b0), sub(a1, b0)) > 0 && dist(c, mix2(a0, b0, .5)) < 16; });
    p.pts = corner ? [a0, a1, b1, b0, corner] : [a0, a1, b1, b0];
    p.wall = corner ? ['ext', 'end', 'ext', 'core', 'core'] : ['ext', 'end', 'ext', 'core'];
    p.cuts = corner ? [[b0, corner], [corner, a0]] : [[b0, a0]];
  } else { p.pts = [a0, a1, b1, b0]; p.wall = ['ext', 'end', 'ext', 'start']; }
  parts.push(p);
}
{ // периметр центрального корпуса без участков, к которым примыкают крылья
  const c = [[-10, -32], [10, -32], [10, 32], [-10, 32]], pts = [], wall = [];
  for (let e = 0; e < 4; e++) {
    const P = c[e], Q = c[(e + 1) % 4], L = dist(P, Q), at = v => ((v[0] - P[0]) * (Q[0] - P[0]) + (v[1] - P[1]) * (Q[1] - P[1])) / L;
    const on = v => Math.abs(cross2(sub(Q, P), sub(v, P))) / L < .01;
    const cuts = parts.flatMap(p => p.cuts || []).filter(([u, v]) => on(u) && on(v)).map(([u, v]) => [at(u), at(v)].sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]);
    let s = 0;
    for (const [u, v] of cuts) { if (u > s + .05) { pts.push(mix2(P, Q, s / L)); wall.push('ext'); } pts.push(mix2(P, Q, u / L)); wall.push('core'); s = v; }
    if (s < L - .05) { pts.push(mix2(P, Q, s / L)); wall.push('ext'); }
  }
  parts.unshift({ ...raw[0], pts, wall, nextFloors: 0, prevFloors: 0 });
}
for (const p of parts) {                                             // единый обход
  let s = 0; p.pts.forEach((v, i) => s += cross2(v, p.pts[(i + 1) % p.pts.length]));
  if (s < 0) { p.pts.reverse(); p.wall.reverse(); p.wall.push(p.wall.shift()); }
}
const isWall = (p, i, f) => {
  const w = p.wall[i];
  return w === 'ext' || (w === 'end' && f >= p.nextFloors);           // ниже соседа стены нет, выше есть
};

/* ------------------------------------------------------------------ сборка геометрии */
class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.h = []; }
  tri(a, b, c, n, tone, heat) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const d = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
    for (const q of d < 0 ? [a, c, b] : [a, b, c]) { this.p.push(...q); this.n.push(...n); this.c.push(tone, tone, tone); this.h.push(heat); }
  }
  quad(a, b, c, d, n, tone = 1, heat = 0) { this.tri(a, b, c, n, tone, heat); this.tri(a, c, d, n, tone, heat); }
  flat(poly, y, tone, heat) {
    const v = poly.map(q => new THREE.Vector2(...q));
    for (const f of THREE.ShapeUtils.triangulateShape(v, [])) this.tri(...f.map(i => [poly[i][0], y, poly[i][1]]), [0, 1, 0], tone, heat);
  }
  box(a, b, th, y0, y1, tone = 1, heat = 0) {                                    // тонкая перегородка от a до b
    const d = sub(b, a), l = Math.hypot(...d), n = [-d[1] / l * th / 2, d[0] / l * th / 2], N = [n[0] / th * 2, 0, n[1] / th * 2];
    const A = add(a, n), B = add(b, n), C = add(b, n, -1), D = add(a, n, -1), at = (p, y) => [p[0], y, p[1]];
    this.quad(at(A, y0), at(B, y0), at(B, y1), at(A, y1), N, tone, heat);
    this.quad(at(D, y0), at(C, y0), at(C, y1), at(D, y1), N.map(v => -v), tone, heat);
    this.quad(at(A, y1), at(B, y1), at(C, y1), at(D, y1), [0, 1, 0], tone, heat);
    const e = [d[0] / l, 0, d[1] / l];
    this.quad(at(B, y0), at(C, y0), at(C, y1), at(B, y1), e, tone, heat);
    this.quad(at(A, y0), at(D, y0), at(D, y1), at(A, y1), e.map(v => -v), tone, heat);
  }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aHeat', new THREE.Float32BufferAttribute(this.h, 1));
    return g;
  }
}
// Точка стены i на её конце, сдвинутая внутрь на th, с аккуратным углом к соседней грани.
function corner(p, i, end, th, f) {
  const n = p.pts.length, P = p.pts[i], Q = p.pts[(i + 1) % n], V = end ? Q : P, j = end ? (i + 1) % n : (i + n - 1) % n;
  const dir = (a, b) => { const d = sub(b, a), l = Math.hypot(...d); return [d[0] / l, d[1] / l]; };
  const d = dir(P, Q), m = [-d[1], d[0]], e = dir(p.pts[j], p.pts[(j + 1) % n]), k = isWall(p, j, f) ? th : 0, me = [-e[1], e[0]];
  const c = cross2(d, e);
  if (Math.abs(c) < .05) return add(V, m, th);
  const A = add(V, m, th), B = add(V, me, k), t = cross2(sub(B, A), e) / c;
  return add(A, d, t);
}
const TH = .45, SILL = 1.0, HEAD = 3.05, BAY = 3.4;
const windowsList = [];                                               // окна всех этажей, дальше один общий набор
const plan = { outer: [], inner: [] };                                 // линии чертежа

function bays(L) { const n = L > 4.5 ? Math.max(1, Math.round((L - 1.4) / BAY)) : 0; return { n, bw: n ? (L - 1.4) / n : 0 }; }

function facade(g, p, i, f, heat) {
  const P = p.pts[i], Q = p.pts[(i + 1) % p.pts.length], L = dist(P, Q), d = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], o = [d[1], -d[0]], N = [o[0], 0, o[1]];
  const Pi = corner(p, i, 0, TH, f), Qi = corner(p, i, 1, TH, f), along = v => (v[0] - P[0]) * d[0] + (v[1] - P[1]) * d[1], q0 = along(Pi), q1 = along(Qi);
  const { n, bw } = bays(L), ww = bw * .66, xs = [0];
  for (let k = 0; k < n; k++) xs.push(.7 + bw * k + (bw - ww) / 2, .7 + bw * k + (bw + ww) / 2);
  xs.push(L);
  const ys = [0, SILL, HEAD, FLOOR_H], out = (x, y) => [P[0] + d[0] * x, y, P[1] + d[1] * x], inn = (x, y) => { x = clamp(x, q0, q1); return [P[0] + d[0] * x - o[0] * TH, y, P[1] + d[1] * x - o[1] * TH]; };
  const back = N.map(v => -v), D = [d[0], 0, d[1]], Dm = D.map(v => -v);
  for (let a = 0; a < xs.length - 1; a++) for (let b = 0; b < 3; b++) {
    const [x0, x1, y0, y1] = [xs[a], xs[a + 1], ys[b], ys[b + 1]];
    if (b === 1 && a % 2) {
      g.quad(out(x0, y0), out(x1, y0), inn(x1, y0), inn(x0, y0), [0, 1, 0], 1, heat);
      g.quad(out(x0, y1), out(x1, y1), inn(x1, y1), inn(x0, y1), [0, -1, 0], .92, heat);
      g.quad(out(x0, y0), out(x0, y1), inn(x0, y1), inn(x0, y0), D, 1, heat);
      g.quad(out(x1, y0), out(x1, y1), inn(x1, y1), inn(x1, y0), Dm, 1, heat);
      windowsList.push({ x: (x0 + x1) / 2, P, d, o, w: x1 - x0, f, step: p.step, floors: p.floors, along: x0 / L, heat: Math.min(1, heat + .42) });
    } else {
      g.quad(out(x0, y0), out(x1, y0), out(x1, y1), out(x0, y1), N, 1, heat + (b === 0 ? .07 : b === 2 ? .04 : -.03));
      g.quad(inn(x0, y0), inn(x1, y0), inn(x1, y1), inn(x0, y1), back, .97, 0);
    }
  }
  const y = FLOOR_H; g.quad(out(0, y), out(L, y), [Qi[0], y, Qi[1]], [Pi[0], y, Pi[1]], [0, 1, 0], 1, 0);
  ledge(g, p, i, f, .3, 0, .42, heat);
}
function ledge(g, p, i, f, off, y0, y1, heat) {                         // тонкий выступающий поясок: линия этажа
  const P = p.pts[i], Q = p.pts[(i + 1) % p.pts.length], A = corner(p, i, 0, -off, f), B = corner(p, i, 1, -off, f), L = dist(P, Q), N = [(Q[1] - P[1]) / L, 0, -(Q[0] - P[0]) / L];
  g.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], N, 1, heat);
  g.quad([A[0], y1, A[1]], [B[0], y1, B[1]], [Q[0], y1, Q[1]], [P[0], y1, P[1]], [0, 1, 0], 1, heat);
  g.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [Q[0], y0, Q[1]], [P[0], y0, P[1]], [0, -1, 0], .9, heat);
}
const CORE_ROOMS = [[-1, [-18, -11.5, -5, 1, 6.5]], [1, [-7, -1, 6, 12.5]]];  // сторона и поперечные стены
const COLUMNS = [-29, -23.5, 18.5, 24, 29].flatMap(z => [[-4.6, z], [4.6, z]]);
function rooms(p, emit) {                                              // перегородки: комнаты и коридоры
  if (p.id === 'core') {                                               // коридор посередине, комнаты у свободных стен, на концах холлы с колоннами
    for (const [side, zs] of CORE_ROOMS) {
      for (const z of zs) emit([side * 2.4, z], [side * 9.6, z]);
      for (let k = 1; k < zs.length; k++) emit([side * 2.4, zs[k - 1]], [side * 2.4, zs[k] - 1.5]);
    }
    for (const [x, z] of COLUMNS) emit([x - .35, z], [x + .35, z], .7);
    return;
  }
  const L = dist(mix2(p.a0, p.b0, .5), mix2(p.a1, p.b1, .5)), n = Math.max(2, Math.round(L / 6.4));
  const at = (t, s) => { const A = mix2(p.a0, p.a1, t), B = mix2(p.b0, p.b1, t); return mix2(A, B, s); };
  const put = (u, v) => { if (!inCore(u, -.3) && !inCore(v, -.3)) emit(u, v); };
  for (let k = 0; k < n; k++) for (const s of [0, 1]) {
    const c = s ? .59 : .41, wall = s ? .975 : .025;
    put(at((k + .08) / n, c), at((k + .78) / n, c));
    if (k) put(at(k / n, c), at(k / n, wall));
  }
}

/* ------------------------------------------------------------------ карта высот для мягкого затенения в углах */
const HM = 256, HR = 125;
const roomLines = [], outline = parts.map(p => ({ p, poly: p.pts.map(toWorld) }));
const inside = (pt, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
const heights = new Float32Array(HM * HM);
for (let j = 0; j < HM; j++) for (let i = 0; i < HM; i++) {
  const v = [((i + .5) / HM * 2 - 1) * HR, ((j + .5) / HM * 2 - 1) * HR];
  for (const o of outline) if (inside(v, o.poly)) { heights[j * HM + i] = o.p.height + 1; break; }
}
function blur(src, r) {
  let a = src;
  for (let pass = 0; pass < 3; pass++) for (const [s, t] of [[1, HM], [HM, 1]]) {
    const b = new Float32Array(HM * HM);
    for (let l = 0; l < HM; l++) { let sum = 0; const g = k => a[l * t + clamp(k, 0, HM - 1) * s]; for (let k = -r; k <= r; k++) sum += g(k); for (let k = 0; k < HM; k++) { b[l * t + k * s] = sum / (2 * r + 1); sum += g(k + r + 1) - g(k - r); } }
    a = b;
  }
  return a;
}
const near = blur(heights, 1), farther = blur(heights, 6);
const nearAt = (x, z) => near[clamp(Math.floor((z / HR * .5 + .5) * HM), 0, HM - 1) * HM + clamp(Math.floor((x / HR * .5 + .5) * HM), 0, HM - 1)];
const hmTex = new THREE.DataTexture(new Uint16Array(HM * HM * 4), HM, HM, THREE.RGBAFormat, THREE.HalfFloatType);
for (let i = 0; i < HM * HM; i++) { hmTex.image.data[i * 4] = THREE.DataUtils.toHalfFloat(near[i]); hmTex.image.data[i * 4 + 1] = THREE.DataUtils.toHalfFloat(farther[i]); }
hmTex.minFilter = hmTex.magFilter = THREE.LinearFilter; hmTex.needsUpdate = true;

/* ------------------------------------------------------------------ материал макета */
const lin = c => new THREE.Color(c);
const U = {
  uShadowN: { value: new THREE.Matrix3() }, uNear: { value: null }, uHM: { value: hmTex }, uBuilt: { value: 1 },
  uHeat: { value: new THREE.Vector2(0, 0) }, uWipe: { value: 1e6 }, uSoft: { value: 40 },
  uH1: { value: lin('#f7c9ac') }, uH2: { value: lin('#ea8450') }, uH3: { value: lin('#cc3a1e') },
  uSun: { value: new THREE.Vector2(0, 1) }, uTray: { value: 0 }, uCols: { value: 0 }, uWin: { value: 99 }, uLift: { value: 0 },
};
const PARS = /* glsl */`
varying vec3 vW; varying vec3 vWN; varying float vHeat;
uniform mat3 uShadowN; uniform sampler2D uHM, uNear; uniform vec2 uSun; uniform float uBuilt,uWipe,uSoft,uTray,uCols; uniform vec2 uHeat; uniform vec3 uH1,uH2,uH3;
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float sdBox(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
vec3 heatTint(vec3 base){
  if(vHeat<=0.||uHeat.x+uHeat.y<.001) return base;
  float s = mix(uHeat.x,uHeat.y,smoothstep(uWipe-uSoft,uWipe+uSoft,gl_FragCoord.x));
  float n = noise(vec2(vW.x+vW.z*.6,vW.y*1.6+vW.z*.5)*.11)*.7+noise(vW.xz*.32+vW.y*.3)*.3;
  float t = clamp(s*vHeat*(.5+.95*n),0.,1.);
  vec3 c = mix(base,uH1,smoothstep(.04,.34,t)); c = mix(c,uH2,smoothstep(.3,.62,t)); return mix(c,uH3,smoothstep(.58,.95,t));
}
// Мягкий свет из высокого окна студии: косые полосы на столе, поворачиваются вместе с солнцем.
float studio(vec2 p){
  vec2 q = vec2(dot(p,vec2(uSun.y,-uSun.x)), dot(p,uSun)); float d = abs(mod(q.x+145.,330.)-165.), b = smoothstep(152.,118.,d)*mix(.8,1.,smoothstep(2.,13.,d));
  return b*mix(.75,1.,smoothstep(-6.,6.,abs(q.y-150.)))*smoothstep(-520.,-250.,q.y)*smoothstep(560.,240.,q.y);
}
float shade(){
  float ao = 1.;
  #if KIND == 0          // подставка под всё: стол
    ao *= 1.-.5*exp(-max(sdBox(vW.xz,vec2(${PLINTH.x}.,${PLINTH.z}.)),0.)/9.);
    ao *= 1.-.45*uTray*exp(-max(sdBox(vW.xz-vec2(0.,${TRAY.z0}.),vec2(${TRAY.x}.,max(uTray*${TRAY.len}.,1.))),0.)/5.)*step(${PLINTH.z}.,vW.z);
  #elif KIND == 1        // фанера
    if(vWN.y>.5) ao *= 1.-.3*exp(-max(sdBox(vW.xz,vec2(${PAPER.x}.,${PAPER.z}.)),0.)/.7);
    else ao *= mix(.62,1.,smoothstep(${GROUND.toFixed(1)},${GROUND.toFixed(1)}+7.,vW.y));
  #elif KIND == 2        // полка с графиком
    if(vWN.y>.5){
      vec2 q = vec2(mod(vW.x+${(COL.step / 2).toFixed(2)}+${(COL.step * 6 - COL.step / 2).toFixed(2)},${COL.step}.)-${(COL.step / 2).toFixed(2)},vW.z-${COL.z.toFixed(2)});
      if(abs(vW.x)<${(COL.step * 6).toFixed(1)}) ao *= 1.-.5*uCols*exp(-max(sdBox(q,vec2(${COL.w / 2},${COL.d / 2})),0.)/1.5);
      ao *= 1.-.5*exp(-max(vW.z-${TRAY.z0}.,0.)/4.);
    } else ao *= mix(.68,1.,smoothstep(${GROUND.toFixed(1)},${GROUND.toFixed(1)}+5.,vW.y));
  #elif KIND == 3        // бумага и здание
    vec2 uv = (vW.xz+vWN.xz*3.2)/${HR * 2}.+.5, uv2 = (vW.xz+vWN.xz*9.)/${HR * 2}.+.5;
    float a = clamp((texture2D(uHM,uv).r-vW.y)/9.,0.,1.), b = clamp((texture2D(uHM,uv2).g-vW.y)/15.,0.,1.);
    ao *= 1.-uBuilt*(.5*a+.42*b);
    if(abs(vWN.y)<.5) ao *= 1.-.3*uBuilt*exp(-vW.y/1.3);
  #endif
  return ao;
}
`;
function model(kind, opts = {}) {
  const m = new THREE.MeshLambertMaterial({ color: '#f4f3ef', ...opts });
  m.shadowSide = kind === 1 || kind === 2 ? THREE.BackSide : THREE.DoubleSide; m.dithering = true;
  m.onBeforeCompile = s => { patchVertex(s, kind === 'win'); patchFragment(s, kind === 'win' ? 3 : kind); };
  m.customProgramCacheKey = () => 'a' + kind;
  return m;
}
function patchVertex(s, win) {
  Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
    varying vec3 vW; varying vec3 vWN; varying float vHeat;
    ${win ? 'attribute vec4 aI; uniform float uWin,uLift;' : 'attribute float aHeat;'}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    ${win ? `float e = clamp((uWin-aI.y)/.5,0.,1.); e = 1.-pow(1.-e,3.);
      transformed.z += (1.-e)*4.; transformed *= step(.001,e); transformed.y += aI.x*uLift*aI.w; vHeat = aI.z;` : 'vHeat = aHeat;'}
    { vec4 w4 = vec4(transformed,1.); vec3 wn = vec3(0.,1.,0.);
      #ifndef DEPTH_ONLY
        wn = objectNormal;
      #endif
      #ifdef USE_INSTANCING
        w4 = instanceMatrix*w4; mat3 im = mat3(instanceMatrix); wn = im*(wn/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])));
      #endif
      vW = (modelMatrix*w4).xyz; vWN = normalize(mat3(modelMatrix)*wn); }`);
}
function patchFragment(s, kind) {
  s.fragmentShader = `#define KIND ${kind}\n` + s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS)
    .replace('#include <color_fragment>', `#include <color_fragment>
      ${kind === 3 ? 'diffuseColor.rgb = heatTint(diffuseColor.rgb);' : ''}
      ${kind === 0 ? 'diffuseColor.rgb *= mix(1.02,.95,smoothstep(120.,620.,length(vW.xz-vec2(-40.,20.))))*mix(.93,1.035,studio(vW.xz));' : ''}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float ao = shade(); reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(1.,ao,.45);`);
}
// Геометриям из библиотеки добавляем нулевую «теплоту».
const plain = (g, v = 0) => { g.setAttribute('aHeat', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; };
const mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };

/* ------------------------------------------------------------------ здание: сетки по этажам */
const building = new THREE.Group(); building.rotation.y = TURN; building.position.set(SHIFT[0], 0, SHIFT[1]);
scene.add(building);
const matBuild = model(3, { vertexColors: true });
const units = [];                                                      // {mesh, part, floor, roof}
for (const p of parts) {
  for (let f = 0; f < p.floors; f++) {
    const g = new Build();
    p.wall.forEach((_, i) => {
      if (!isWall(p, i, f)) return;
      const a = p.pts[i], b = p.pts[(i + 1) % p.pts.length], north = clamp(-(toWorld(b)[0] - toWorld(a)[0]) / dist(a, b)) ;
      facade(g, p, i, f, .36 + .14 * north + (f === 0 ? .14 : 0) + (p.wall[i] === 'end' ? .16 : 0) + (p.id === 'core' ? .14 : 0));
    });
    g.flat(p.pts, .3, .9, 0);
    rooms(p, (a, b, w = .2) => g.box(a, b, w, .3, 3.35, 1));
    const m = mesh(g.done(), matBuild); building.add(m); units.push({ m, p, f });
  }
  const g = new Build(), f = p.floors, H = 1.25;                         // крыша с парапетом
  g.flat(p.pts, .35, .985, p.floors < 4 ? .72 : .58);
  p.wall.forEach((w, i) => {
    const free = w === 'ext' || (w === 'end' && p.nextFloors < f); if (!free && !(w === 'start' && p.prevFloors < f)) return;
    const P = p.pts[i], Q = p.pts[(i + 1) % p.pts.length], L = dist(P, Q), N = [(Q[1] - P[1]) / L, 0, -(Q[0] - P[0]) / L];
    const A = corner(p, i, 0, -.2, f - 1), B = corner(p, i, 1, -.2, f - 1), C = corner(p, i, 1, .5, f - 1), D = corner(p, i, 0, .5, f - 1), v = (q, y) => [q[0], y, q[1]];
    g.quad(v(A, 0), v(B, 0), v(B, H), v(A, H), N, 1, .66); g.quad(v(A, H), v(B, H), v(C, H), v(D, H), [0, 1, 0], 1, .6);
    g.quad(v(D, .35), v(C, .35), v(C, H), v(D, H), N.map(q => -q), 1, .7); g.quad(v(A, 0), v(B, 0), v(Q, 0), v(P, 0), [0, -1, 0], .9, .6);
  });
  // световые фонари и короба на крыше
  if (p.id === 'core') { for (let z = -24; z <= 20; z += 5.5) g.box([-3.2, z], [3.2, z], 3.4, .35, 1.7, 1, .5); }
  else {
    const c = t => mix2(mix2(p.a0, p.a1, t), mix2(p.b0, p.b1, t), .5), L = dist(c(0), c(1)), n = Math.floor(L / 7);
    for (let k = 0; k < n; k++) { const a = c((k + .5) / n - 1.5 / L), b = c((k + .5) / n + 1.5 / L); if (!inCore(a, -2)) g.box(a, b, 1.9, .35, k % 3 === 1 ? 2.3 : 1.35, 1, .5); }
  }
  const m = mesh(g.done(), matBuild); building.add(m); units.push({ m, p, f, roof: true });
}
{ // окна: одна рама со стеклом, повторённая сотни раз
  const g = new THREE.BufferGeometry(), P = [], N = [], C = [], quad = (x0, y0, x1, y1, z, c) => { P.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z); for (let i = 0; i < 6; i++) { N.push(0, 0, 1); C.push(...c); } };
  const glass = lin('#a9b4b4').toArray(), frame = [1, 1, 1];
  quad(-.5, 0, .5, 1, -.32, glass);
  for (const [a, b, c, d] of [[-.5, 0, -.45, 1], [.45, 0, .5, 1], [-.45, 0, .45, .05], [-.45, .95, .45, 1], [-.025, .05, .025, .95]]) quad(a, b, c, d, -.24, frame);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const n = windowsList.length, im = new THREE.InstancedMesh(g, model('win', { vertexColors: true }), n), info = new Float32Array(n * 4), M = new THREE.Matrix4();
  windowsList.forEach((w, i) => {
    const h = HEAD - SILL, x = w.P[0] + w.d[0] * w.x, z = w.P[1] + w.d[1] * w.x;
    M.set(-w.d[0] * w.w, 0, w.o[0], x, 0, h, 0, SILL + w.f * FLOOR_H, -w.d[1] * w.w, 0, w.o[1], z, 0, 0, 0, 1);
    im.setMatrixAt(i, M); info.set([w.f, unitStart(w.f, w.step) + .75 + w.along * .35 + rnd() * .15, w.heat, 1 / h], i * 4);
  });
  g.setAttribute('aI', new THREE.InstancedBufferAttribute(info, 4));
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = s => { s.vertexShader = '#define DEPTH_ONLY\n' + s.vertexShader; patchVertex(s, true); };
  im.customDepthMaterial = depth; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; building.add(im);
}
function unitStart(f, step) { return .25 + f * .72 + step * .3; }

/* ------------------------------------------------------------------ подмакетник, бумага, стол */
const tex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const birch = tex(2048, 1024, (x, w, h) => {
  x.fillStyle = '#e6d8bf'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${rnd() > .5 ? '255,246,228' : '196,166,122'},${.05 + rnd() * .06})`; const y = rnd() * h; x.fillRect(0, y, w, 20 + rnd() * 90); }
  for (let i = 0; i < 520; i++) {
    const y = rnd() * h, a = 2 + rnd() * 7, q = rnd() * 6, k = .002 + rnd() * .003;
    x.strokeStyle = `rgba(150,112,66,${.05 + rnd() * .12})`; x.lineWidth = .5 + rnd() * 1.1; x.beginPath();
    for (let u = 0; u <= w; u += 32) x.lineTo(u, y + Math.sin(u * k + q) * a + Math.sin(u * k * 2.7 + q) * a * .3); x.stroke();
  }
});
const ply = tex(8, 256, (x, w, h) => { const n = 9; for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? '#c5a277' : '#e9d9bb'; x.fillRect(0, i * h / n, w, h / n + 1); x.fillStyle = 'rgba(105,72,38,.55)'; x.fillRect(0, i * h / n, w, 2); } });
const woodBox = (w, h, d, kind) => mesh(plain(new THREE.BoxGeometry(w, h, d)), [0, 1, 2, 3, 4, 5].map(i => model(kind, { color: '#fff', map: i === 2 ? birch : ply })));
const plinth = woodBox(PLINTH.x * 2, PLINTH.h, PLINTH.z * 2, 1); plinth.position.y = TOP - PLINTH.h / 2; scene.add(plinth);
const tray = woodBox(TRAY.x * 2, TRAY.h, TRAY.len, 2); scene.add(tray);

const table = mesh(plain(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2)), model(0, { color: '#e9ebe9' }), false); table.position.y = GROUND; scene.add(table);
scene.fog = new THREE.Fog(BG, 700, 1500);

const paperTex = tex(2048, 1656, (x, w, h) => {
  x.fillStyle = '#fbfaf7'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${rnd() > .5 ? '120,112,100' : '255,255,255'},.05)`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1); }
});
const paper = mesh(plain(new THREE.BoxGeometry(PAPER.x * 2, .35, PAPER.z * 2)), model(3, { color: '#fff', map: paperTex })); paper.castShadow = false; paper.position.y = -.175; scene.add(paper);

/* ------------------------------------------------------------------ деревья, люди, машины */
const extras = new THREE.Group(); scene.add(extras);
const drive = { x: 13, z: 57, r: 12 };                                  // подъезд перед главным входом
const blocked = (x, z) => nearAt(x, z) > .15 || Math.abs(x) > PAPER.x - 9 || Math.abs(z) > PAPER.z - 8 || Math.abs(Math.hypot(x - drive.x, z - drive.z) - drive.r) < 5.5 || (Math.abs(x - drive.x) < 7 && z > drive.z + 8) || (Math.abs(x - 4) < 9 && z > 26 && z < 46) || (x > 48 && z > 62) || (x > 42 && z < -54);
const trees = [];
for (let i = 0; i < 2600 && trees.length < 74; i++) {
  const a = rnd() * 6.283, r = 30 + rnd() * 95, x = Math.cos(a) * r, z = Math.sin(a) * r * .85, s = 2 + rnd() * 1.5;
  if (noiseAt(x, z) < .46 || blocked(x, z) || [0, 1, 2, 3, 4, 5, 6, 7].some(k => nearAt(x + Math.cos(k * .785) * (s + 1.6), z + Math.sin(k * .785) * (s + 1.6)) > .5) || trees.some(t => Math.hypot(t.x - x, t.z - z) < (t.s + s) * 1.08)) continue;
  trees.push({ x, z, s, h: 1.7 + rnd() * 1.3, d: rnd() * .6 + r / 200 });
}
function noiseAt(x, z) { return .5 + .5 * Math.sin(x * .061 + 1.7) * Math.cos(z * .073 - .6) + .12 * Math.sin(x * .2 + z * .17); }
const instanced = (g, m, n) => { const o = new THREE.InstancedMesh(plain(g), m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; extras.add(o); return o; };
const crownGeo = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('uv').deleteAttribute('normal'), 1e-3);  // слегка неровный шар, как из бумажной массы
{ const q = crownGeo.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); v.multiplyScalar(1 + .055 * Math.sin(v.x * 5.1 + 1) * Math.sin(v.y * 4.7 + 2) * Math.sin(v.z * 5.6) + .03 * Math.sin(v.x * 9 + v.y * 7) * Math.cos(v.z * 8.3)); q.setXYZ(i, v.x, v.y, v.z); } crownGeo.computeVertexNormals(); }
const crowns = instanced(crownGeo, model(3, { color: '#eef0e9' }), trees.length);
const trunks = instanced(new THREE.CylinderGeometry(.26, .34, 1, 7).translate(0, .5, 0), model(3, { color: '#b99f78' }), trees.length);
const folk = [];
for (let i = 0; i < 1500 && folk.length < 46; i++) {
  const c = [[4, 40, 11], [13, 57, 8], [-34, 58, 16], [40, 62, 16], [52, 8, 22], [-46, 8, 22], [8, -52, 20], [30, 42, 9]][i % 8], x = c[0] + (rnd() - .5) * 2 * c[2], z = c[1] + (rnd() - .5) * 2 * c[2];
  if (nearAt(x, z) > .3 || Math.abs(z) > 76 || trees.some(t => Math.hypot(t.x - x, t.z - z) < 2) || Math.abs(Math.hypot(x - drive.x, z - drive.z) - drive.r) < 3) continue;
  folk.push({ x, z, s: 1.05 + rnd() * .2, d: rnd() * .7 });
}
const bodies = instanced(new THREE.CylinderGeometry(.2, .36, 1.5, 8).translate(0, .75, 0), model(3, { color: '#4b5553' }), folk.length);
const heads = instanced(new THREE.IcosahedronGeometry(.24, 1).translate(0, 1.72, 0), model(3, { color: '#4b5553' }), folk.length);
const cars = [[-.5], [.35], [1.3], [2.6], [3.6]].map(([a]) => ({ x: drive.x + Math.cos(a) * drive.r, z: drive.z + Math.sin(a) * drive.r, a: -a + Math.PI / 2 })).concat([[62, 72.5], [68, 72.5], [71, 72.5], [77, 72.5], [83, 72.5], [59, 72.5]].map(([x, z]) => ({ x, z, a: Math.PI / 2 })));
const carLow = instanced(new THREE.BoxGeometry(4.4, .85, 1.85).translate(0, .65, 0), model(3, { color: '#f4f3ef' }), cars.length);
const carTop = instanced(new THREE.BoxGeometry(2.3, .62, 1.6).translate(-.15, 1.36, 0), model(3, { color: '#9aa5a4' }), cars.length);
const M4 = new THREE.Matrix4(), Qn = new THREE.Quaternion(), Up = new THREE.Vector3(0, 1, 0), V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
const place = (o, i, x, y, z, sx, sy, sz, a = 0) => o.setMatrixAt(i, M4.compose(V1.set(x, y, z), Qn.setFromAxisAngle(Up, a), V2.set(sx || 1e-4, sy || 1e-4, sz || 1e-4)));
let extrasShown = -1;
function setExtras(e) {                                                   // 0 нет, 1 всё расставлено
  if (e === extrasShown) return; extrasShown = e; extras.visible = e > 0;
  trees.forEach((t, i) => { const k = settle(span(e * 1.7, t.d, .6)); place(crowns, i, t.x, t.h + t.s * .8 * k, t.z, t.s * k, t.s * k * 1.06, t.s * k); place(trunks, i, t.x, 0, t.z, k, t.h * k, k); });
  folk.forEach((f, i) => { const k = settle(span(e * 1.7, f.d + .3, .5)); place(bodies, i, f.x, 0, f.z, f.s * k, f.s * k, f.s * k); place(heads, i, f.x, 0, f.z, f.s * k, f.s * k, f.s * k); });
  cars.forEach((c, i) => { const y = (1 - out3(span(e * 1.7, .3 + i * .07, .5))) * 8, k = e * 1.7 > .3 + i * .07 ? 1 : 0; place(carLow, i, c.x, y, c.z, k, k, k, c.a); place(carTop, i, c.x, y, c.z, k, k, k, c.a); });
  for (const o of [crowns, trunks, bodies, heads, carLow, carTop]) o.instanceMatrix.needsUpdate = true;
}

/* ------------------------------------------------------------------ чертёж: линии рисуются сами */
const wash = [], ink = [];                                                            // [ax,az,bx,bz,t0,t1,w]
const line = (a, b, t0, t1, w) => ink.push([a[0], a[1], b[0], b[1], t0, t1, w]);
const poly = (pts, t0, dur, w) => { const L = pts.slice(1).reduce((s, p, i) => s + dist(p, pts[i]), 0); let s = 0; for (let i = 1; i < pts.length; i++) { const d = dist(pts[i], pts[i - 1]); line(pts[i - 1], pts[i], t0 + s / L * dur, t0 + (s + d) / L * dur, w); s += d; } };
let penPath;
{
  const X = PAPER.x - 4, Z = PAPER.z - 4;
  poly([[-X, -Z], [X, -Z], [X, Z], [-X, Z], [-X, -Z]], 0, 1.1, .22);
  // наружный контур одной непрерывной линией
  const segs = []; for (const p of parts) p.wall.forEach((w, i) => { if (isWall(p, i, 0)) segs.push({ p, i, a: toWorld(p.pts[i]), b: toWorld(p.pts[(i + 1) % p.pts.length]) }); });
  const chain = [segs.shift()]; while (segs.length) { const e = chain[chain.length - 1].b; let k = 0, best = 1e9; segs.forEach((s, i) => { const d = dist(s.a, e); if (d < best) { best = d; k = i; } }); chain.push(segs.splice(k, 1)[0]); }
  const total = chain.reduce((s, c) => s + dist(c.a, c.b), 0), T0 = .6, T = 3.2; let s = 0; penPath = [];
  for (const c of chain) {
    const L = dist(c.a, c.b), t0 = T0 + s / total * T, t1 = T0 + (s + L) / total * T; s += L; penPath.push([t0, t1, c.a, c.b]);
    const { n, bw } = bays(L), d = [(c.b[0] - c.a[0]) / L, (c.b[1] - c.a[1]) / L], m = [-d[1], d[0]], when = x => lerp(t0, t1, clamp(x / L));
    const run = (x0, x1, off, w) => line(add(add(c.a, d, x0), m, off), add(add(c.a, d, x1), m, off), when(x0), Math.max(when(x1), when(x0) + .02), w);
    let from = .5;                                                             // простенки сплошные, окна двумя тонкими линиями
    for (let k = 0; k < n; k++) { const x = .7 + bw * k, u = x + bw * .17, v = x + bw * .83; run(from, u - .3, .4, .95); run(u, v, .02, .1); run(u, v, .78, .1); from = v + .3; }
    run(from, L - .5, .4, .95);
  }
  // перегородки: от центра к концам крыльев
  for (const p of parts) rooms(p, (a, b, w = .3) => { const A = toWorld(a), B = toWorld(b), t = 3.5 + Math.hypot(...A) / 90 * 1.9; line(A, B, t, t + .3, w); });
  // оси
  for (const p of parts) if (p.id !== 'core') { const a = toWorld(mix2(p.a0, p.b0, .5)), b = toWorld(mix2(p.a1, p.b1, .5)), L = dist(a, b); for (let k = 0; k < L; k += 4) line(mix2(a, b, k / L), mix2(a, b, Math.min(1, (k + 2.4) / L)), .5 + p.step * .3, 1 + p.step * .3, .11); }
  // лестницы в центральном корпусе
  for (const [side, z0, z1] of [[-1, -11.5, -5], [1, -1, 6]]) {
    for (let x = 4.4; x < 9.2; x += .7) line(toWorld([side * x, z0 + .5]), toWorld([side * x, z1 - .5]), 4.2 + x * .04, 4.4 + x * .04, .1);
    line(toWorld([side * 4.4, (z0 + z1) / 2]), toWorld([side * 9.2, (z0 + z1) / 2]), 4.3, 4.6, .2);
  }
  // найденные комнаты: лёгкая заливка
  for (const p of parts) {
    const add4 = q => { const w = q.map(toWorld), t = 3.75 + Math.hypot((w[0][0] + w[2][0]) / 2, (w[0][1] + w[2][1]) / 2) / 90 * 2; wash.push([w, t]); };
    if (p.id === 'core') { for (const [side, zs] of CORE_ROOMS) for (let k = 1; k < zs.length; k++) add4([[side * 2.4, zs[k - 1]], [side * 9.2, zs[k - 1]], [side * 9.2, zs[k]], [side * 2.4, zs[k]]]); continue; }
    const L = dist(mix2(p.a0, p.b0, .5), mix2(p.a1, p.b1, .5)), n = Math.max(2, Math.round(L / 6.4)), at = (t, s) => mix2(mix2(p.a0, p.a1, t), mix2(p.b0, p.b1, t), s);
    for (let k = 0; k < n; k++) for (const [u, v] of [[.05, .41], [.59, .95]]) { const q = [at(k / n, u), at((k + 1) / n, u), at((k + 1) / n, v), at(k / n, v)]; if (!q.some(c => inCore(c, -.3))) add4(q); }
  }
  // подъезд, стоянка, деревья
  const arc = (x, z, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
  poly(arc(drive.x, drive.z, drive.r + 3.2, Math.PI / 2 + .24, Math.PI * 2.5 - .24, 40), 4.4, 1.2, .2); poly(arc(drive.x, drive.z, drive.r - 3.2, 0, Math.PI * 2, 32), 4.6, 1, .2);
  for (const s of [-1, 1]) line([drive.x + s * 3.6, drive.z + 14.7], [drive.x + s * 3.6, Z], 5.4, 5.7, .2);
  for (let x = 57.5; x <= 90; x += 3) line([x, Z], [x, Z - 6.5], 5 + (x - 57) * .02, 5.3 + (x - 57) * .02, .16);
  const treeFrom = ink.length;                                               // эти линии исчезают, когда деревья встают на место
  trees.forEach((t, i) => { const u = 4.8 + i / trees.length * 1.3; poly(arc(t.x, t.z, t.s, i, i + 6.284, 14), u, .5, .15); line([t.x - .5, t.z], [t.x + .5, t.z], u, u + .2, .13); line([t.x, t.z - .5], [t.x, t.z + .5], u, u + .2, .13); });
  ink.slice(treeFrom).forEach(l => l[7] = 1);
  // штамп чертежа
  const bx = X - 46, bz = -Z; poly([[bx, bz], [bx, bz + 15], [X, bz + 15]], .9, .6, .22); line([bx, bz + 8.5], [X, bz + 8.5], 1.2, 1.5, .14); ink.slice(-3).forEach(l => l[7] = 1);
}
const inkGeo = new THREE.InstancedBufferGeometry();
inkGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 1, 0, -1, 1, 0, 1, 0, 0, 1], 3)); inkGeo.setIndex([0, 2, 1, 0, 3, 2]);
inkGeo.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(ink.flatMap(l => l.slice(0, 4))), 4)); inkGeo.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(ink.flatMap(l => [l[4], l[5], l[6], l[7] || 0])), 4));
inkGeo.instanceCount = ink.length;
const inkMat = new THREE.ShaderMaterial({
  uniforms: { uT: { value: 99 }, uPx: { value: .001 }, uFade: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `attribute vec4 aL, aT; uniform float uT,uPx,uFade; varying float vA,vD,vH;
    void main(){ float p = clamp((uT-aT.x)/max(aT.y-aT.x,.001),0.,1.); vec2 d = aL.zw-aL.xy; float l = max(length(d),1e-4); d /= l;
      vec4 c = viewMatrix*vec4((aL.x+aL.z)*.5,.06,(aL.y+aL.w)*.5,1.); float px = -c.z*uPx, w = max(aT.z,px*1.1), wide = w*.5+px; vA = clamp(aT.z/w,.4,1.)*mix(1.,uFade,aT.w);
      vD = position.z*wide/px; vH = w*.5/px;                                  // расстояние от середины линии в точках экрана
      vec2 q = aL.xy+d*(position.x*l*p+(position.x*2.-1.)*w*.45)+vec2(-d.y,d.x)*position.z*wide; if(p<=0.) q = aL.xy;
      gl_Position = projectionMatrix*viewMatrix*vec4(q.x,.06,q.y,1.); if(p<=0.) gl_Position = vec4(2.,2.,2.,1.); }`,
  fragmentShader: `varying float vA,vD,vH; void main(){ gl_FragColor = vec4(.018,.028,.027,vA*.92*clamp(vH+.5-abs(vD),0.,1.)); }`,
});
const drawing = new THREE.Mesh(inkGeo, inkMat); drawing.frustumCulled = false; drawing.renderOrder = 1; scene.add(drawing);
const washGeo = new THREE.BufferGeometry();
washGeo.setAttribute('position', new THREE.Float32BufferAttribute(wash.flatMap(([q]) => [0, 1, 2, 0, 2, 3].flatMap(i => [q[i][0], .04, q[i][1]])), 3));
washGeo.setAttribute('aT', new THREE.Float32BufferAttribute(wash.flatMap(([, t]) => Array(6).fill(t)), 1));
const washMat = new THREE.ShaderMaterial({ uniforms: { uT: inkMat.uniforms.uT }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'attribute float aT; uniform float uT; varying float vA; void main(){ float k = clamp((uT-aT)/.45,0.,1.); vA = .13*k+.2*k*(1.-k)*2.; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(.09,.13,.125,vA); }' });
const washed = new THREE.Mesh(washGeo, washMat); washed.frustumCulled = false; washed.renderOrder = .5; scene.add(washed);

// подпись в штампе
const stamp = new THREE.Mesh(new THREE.PlaneGeometry(44, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
stamp.position.set(PAPER.x - 4 - 23, .05, -PAPER.z + 4 + 7.5); scene.add(stamp);

// перо: идёт по контуру
const pen = new THREE.Group(); {
  const steel = model(3, { color: '#8d9897' }), dark = model(3, { color: '#26302e' });
  const tip = mesh(plain(new THREE.CylinderGeometry(.75, .1, 4, 20).translate(0, 2, 0)), steel), grip = mesh(plain(new THREE.CylinderGeometry(1.45, .75, 5, 24).translate(0, 6.5, 0)), dark), body = mesh(plain(new THREE.CylinderGeometry(1.45, 1.45, 30, 28).translate(0, 24, 0)), dark), ring = mesh(plain(new THREE.CylinderGeometry(1.52, 1.52, .7, 28).translate(0, 10, 0)), steel), cap = mesh(plain(new THREE.SphereGeometry(1.45, 24, 12).translate(0, 39, 0)), dark);
  pen.add(tip, grip, body, ring, cap); pen.rotation.set(-.42, 0, -.5); scene.add(pen);
}
function penAt(t) {
  const [T0, T1] = [penPath[0][0], penPath[penPath.length - 1][1]], c = clamp(t, T0, T1), s = penPath.find(q => c <= q[1]) || penPath[penPath.length - 1];
  const p = mix2(s[2], s[3], span(c, s[0], s[1] - s[0])), up = (1 - inOut(span(t, T0 - .7, .7))) + inOut(span(t, T1, .9));
  pen.visible = up < .999; pen.position.set(p[0] + up * 60, up * 70, p[1] - up * 30);
}

/* ------------------------------------------------------------------ график: двенадцать столбиков на выдвижной полке */
const sum = CASE.base.el.map((v, i) => [v + CASE.base.heat[i], CASE.proposed.el[i] + CASE.proposed.heat[i]]);
const chart = new THREE.Group(); scene.add(chart);
const unit = plain(new THREE.BoxGeometry(COL.w, 1, COL.d).translate(0, .5, 0));
const matEl = model(9, { color: '#f6f5f2' }), matHeat = model(9, { color: '#dd5a34' }), CAP = [lin('#f6f5f2'), lin('#f2ac8c')];
const cols = MON.ru.map((_, i) => {
  const x = (i - 5.5) * COL.step, matCap = model(9), el = mesh(unit, matEl), heat = mesh(unit, [matHeat, matHeat, matCap, matHeat, matHeat, matHeat]); el.position.set(x, 0, COL.z); heat.position.set(x, 0, COL.z); chart.add(el, heat);
  const y0 = (CASE.proposed.el[i] + CASE.proposed.heat[i]) * COL.k, y1 = sum[i][0] * COL.k, h = COL.w / 2 - .06, g = COL.d / 2 - .06, P = [], q = [[-h, -g], [h, -g], [h, g], [-h, g]];
  q.forEach((a, k) => { const b = q[(k + 1) % 4]; if (k > 1) P.push(a[0], y0, a[1], a[0], y1, a[1]); P.push(a[0], y1, a[1], b[0], y1, b[1]); });
  const ghost = new LineSegments2(new LineSegmentsGeometry().setPositions(P), ghostMat()); ghost.position.set(x, 0, COL.z); ghost.visible = false; chart.add(ghost);
  return { x, el, heat, ghost, matCap, a: 0, grow: 0, shown: '' };                  // a: 0 было, 1 стало
});
function ghostMat() { return ghostMat.m ||= new LineMaterial({ color: '#00887a', linewidth: 2 }); }
// наклонная планка с подписями
const RAIL = { w: COL.step * 12 + 3, h: 10.5 }, railCanvas = document.createElement('canvas'); railCanvas.width = 2920; railCanvas.height = 168;
const railCtx = railCanvas.getContext('2d', { willReadFrequently: true }), railTex = new THREE.CanvasTexture(railCanvas); railTex.colorSpace = THREE.SRGBColorSpace; railTex.anisotropy = 8;
const railMat = model(9, { color: '#fff', map: railTex }), white = model(9, { color: '#f6f5f2' });
const rail = mesh(plain(new THREE.BoxGeometry(RAIL.w, RAIL.h, .8).translate(0, RAIL.h / 2, 0)), [white, white, white, white, railMat, white]); chart.add(rail);
const mln1 = n => mln(n).split('\u00a0')[0];                                  // «11,3»: единица написана в пояснении к цветам
let railState = '', railAt = 0;
function drawRail(now) {                                                   // перерисовка не чаще 12 раз в секунду
  const s = lang + cols.map(c => c.shown).join('|'); if (s === railState || (!now && performance.now() - railAt < 80)) return; railState = s; railAt = performance.now();
  const c = railCtx, W = railCanvas.width, H = railCanvas.height, k = W / RAIL.w; c.fillStyle = '#f6f5f2'; c.fillRect(0, 0, W, H); c.textAlign = 'center';
  cols.forEach((o, i) => { const x = W / 2 + o.x * k; c.fillStyle = '#55615e'; c.font = "500 58px 'Golos Text'"; c.fillText(MON[lang][i], x, 62); c.fillStyle = o.a > .5 ? '#00695e' : '#17211f'; c.font = "650 82px 'Golos Text'"; c.fillText(o.shown, x, 145); });
  railTex.needsUpdate = true;
}

/* ------------------------------------------------------------------ камера */
// Пальцем вращают вспомогательную камеру; настоящая повторяет её и сама держит макет в свободной части экрана.
const rig = new THREE.PerspectiveCamera(26, 1, 1, 5000), controls = new OrbitControls(rig, canvas);
Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: .07, minPolarAngle: .2, maxPolarAngle: 1.36, rotateSpeed: .55, zoomSpeed: .6 });
let auto = true, touched = false, W = 1, H = 1, rigD = 1;
controls.addEventListener('start', () => {
  touched = true; if (!auto) return;
  auto = false; putCam(rig, cam.az, cam.el, cam.d, cam.y); controls.target.set(0, cam.y, 0); rigD = cam.d; controls.minDistance = rigD * .42; controls.maxDistance = rigD * 1.12;
});
const rad = Math.PI / 180;
const box = (x, z, y0, y1, zc = 0) => [[-x, y0, zc - z], [x, y0, zc - z], [x, y0, zc + z], [-x, y0, zc + z], [-x, y1, zc - z], [x, y1, zc - z], [x, y1, zc + z], [-x, y1, zc + z]];
const body3 = outline.flatMap(o => o.poly.flatMap(q => [[q[0], 0, q[1]], [q[0], o.p.height + 2, q[1]]]));
const tableBox = box(PLINTH.x, PLINTH.z, GROUND, 0), trayBox = box(TRAY.x, TRAY.len / 2, GROUND, 8, TRAY.z0 + TRAY.len / 2);
const SHOTS = {                                                             // кадр каждого шага
  '-1': { az: 15, el: 31, y: 4, pts: tableBox, pad: 1, swing: 7 },
  0: { az: -6, el: 54, y: 0, pts: tableBox, pad: 1, swing: 5 },
  1: { az: -17, el: 33, y: 0, pts: tableBox.concat(outline.flatMap(o => o.poly.map(q => [q[0], o.p.floors * 14 + 4, q[1]]))), pad: 1.03, swing: 9 },
  '1b': { az: -13, el: 29, y: 4, pts: tableBox, pad: 1, swing: 7 },                // этажи сомкнулись: камера ближе
  2: { az: 9, el: 33, y: 0, pts: tableBox.concat(trayBox), pad: 1, swing: 6 },
  3: { az: -7, el: 33, y: 0, pts: tableBox.concat(trayBox), pad: 1, swing: 6 },
};
const region = { x: 0, y: 0, w: 1, h: 1 };
const probe = new THREE.PerspectiveCamera(), v3 = new THREE.Vector3();
const putCam = (c, az, el, d, y) => { c.position.set(Math.sin(az) * Math.cos(el) * d, y + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d); c.lookAt(0, y, 0); };
function bounds(shot, az, el, d) {                                          // рамка, которую макет занимает на экране, в точках от центра
  putCam(probe, az, el, d, shot.y); probe.updateMatrixWorld(); let l = 1e9, r = -1e9, t = 1e9, b = -1e9;
  for (const p of shot.pts) { v3.set(...p).project(probe); const x = v3.x * W / 2, y = -v3.y * H / 2; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  return [l, r, t, b];
}
function centre(shot, az, el, d) { const [l, r, t, b] = bounds(shot, az, el, d); return [region.x + region.w / 2 - W / 2 - (l + r) / 2, region.y + region.h / 2 - H / 2 - (t + b) / 2]; }
function fitAt(shot, az, el) {                                              // расстояние, с которого макет помещается целиком
  let lo = 150, hi = 2600;
  for (let i = 0; i < 22; i++) { const d = (lo + hi) / 2, [l, r, t, b] = bounds(shot, az, el, d); if (r - l > region.w * shot.pad || b - t > region.h * shot.pad) lo = d; else hi = d; }
  return hi;
}
function fit(shot) {
  probe.fov = camera.fov; probe.aspect = W / H; probe.near = 1; probe.far = 5000; probe.updateProjectionMatrix();
  shot.d = Math.max(...[-1, 0, 1].map(k => fitAt(shot, (shot.az + k * shot.swing) * rad, shot.el * rad)));
  [shot.ox, shot.oy] = centre(shot, shot.az * rad, shot.el * rad, shot.d);
}
const cam = { az: 0, el: .5, d: 500, y: 0, ox: 0, oy: 0 };
let camFrom = null, camT = 1, sway = 0, camShot = SHOTS['-1'];
function aim(shot, instant) {
  camFrom = { ...cam }; camT = instant ? 1 : 0; camShot = shot; sway = 0; auto = true;
}
function moveCamera(dt) {
  if (!auto) {
    controls.update(); const p = rig.position, y = controls.target.y, d = p.distanceTo(controls.target), q = 1 - Math.exp(-dt * 7);
    cam.az = Math.atan2(p.x, p.z); cam.el = Math.asin((p.y - y) / d); cam.d = lerp(cam.d, fitAt(camShot, cam.az, cam.el) * d / rigD, q);
    const [ox, oy] = centre(camShot, cam.az, cam.el, cam.d); cam.ox = lerp(cam.ox, ox, q); cam.oy = lerp(cam.oy, oy, q);
    putCam(camera, cam.az, cam.el, cam.d, cam.y); applyOffset(); return;
  }
  camT = Math.min(1, camT + dt / 2.6); const k = inOut(camT), s = camShot;
  if (camT >= .6 && !REDUCED) sway += dt;
  const swing = Math.sin(sway * .11) * s.swing * rad;
  let da = s.az * rad - camFrom.az; da = Math.atan2(Math.sin(da), Math.cos(da));
  cam.az = camFrom.az + da * k + swing; cam.el = lerp(camFrom.el, s.el * rad, k); cam.d = lerp(camFrom.d, s.d, k); cam.y = lerp(camFrom.y, s.y, k); const [ox, oy] = centre(s, s.az * rad + swing, s.el * rad, s.d); cam.ox = lerp(camFrom.ox, ox, k); cam.oy = lerp(camFrom.oy, oy, k);
  putCam(camera, cam.az, cam.el, cam.d, cam.y); applyOffset();
}
function applyOffset() { camera.setViewOffset(W, H, -cam.ox, -cam.oy, W, H); }

/* ------------------------------------------------------------------ свет */
const HOME = { az: -52 * rad, el: 41 * rad }, inv = new THREE.Matrix4();
let frameNo = 0;
function setSun(az, el) {
  U.uSun.value.set(Math.sin(az), Math.cos(az));
  key.position.set(Math.sin(az) * Math.cos(el) * 300, Math.sin(el) * 300, Math.cos(az) * Math.cos(el) * 300); key.target.position.set(8, 0, 10); key.position.add(key.target.position);
  key.intensity = Math.PI * .8 * Math.min(1.12, Math.sin(HOME.el) / Math.sin(el));   // бумага остаётся одной яркости
  key.updateMatrixWorld(); key.target.updateMatrixWorld(); key.shadow.updateMatrices(key);
  U.uShadowN.value.setFromMatrix4(inv.copy(key.shadow.matrix).invert()).transpose();
}

// Крупная карта «ближайший к свету предмет рядом»: где пусто, тень не считаем. Экономит большую часть кадра.
const T128 = () => new THREE.WebGLRenderTarget(128, 128, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
const tiles = T128(), wide = T128(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quadMesh.frustumCulled = false;
const reduce = (n, from, size) => new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(position.xy,0.,1.); }',
  fragmentShader: `#include <packing>
    uniform sampler2D t; void main(){ ivec2 b = ivec2(gl_FragCoord.xy)*${size}+${from}; float d = 1.;
    for(int i=0;i<${n};i++) for(int j=0;j<${n};j++) d = min(d, unpackRGBAToDepth(texelFetch(t, clamp(b+ivec2(i,j),ivec2(0),textureSize(t,0)-1),0)));
    gl_FragColor = packDepthToRGBA(d); }` });
const toTiles = reduce(16, 0, 16), toWide = reduce(5, -2, 1);
renderer.setRenderTarget(wide); renderer.setClearColor(0, 0); renderer.clear(); renderer.setRenderTarget(null); U.uNear.value = wide.texture;
function mapShadows() {
  for (const [m, src, dst] of [[toTiles, key.shadow.map.texture, tiles], [toWide, tiles.texture, wide]]) { m.uniforms.t.value = src; quadMesh.material = m; renderer.setRenderTarget(dst); renderer.render(quadMesh, quadCam); }
  renderer.setRenderTarget(null);
}

/* ------------------------------------------------------------------ шаги */
const STEPS = [
  { name: { ru: 'Чертёж', kk: 'Сызба' }, dur: 8,
    lead: { ru: 'ИИ читает план этажа и находит на нём стены, комнаты и коридоры.', kk: 'ЖИ қабат жоспарын оқып, ондағы қабырғаларды, бөлмелерді және дәліздерді табады.' },
    todo: [[{ ru: 'Обводит наружные стены', kk: 'Сыртқы қабырғалардың сұлбасын сызады' }, .15, .56], [{ ru: 'Находит комнаты и коридоры', kk: 'Бөлмелер мен дәліздерді табады' }, .56, .8], [{ ru: 'Отмечает подъезд и деревья', kk: 'Кіреберіс жол мен ағаштарды белгілейді' }, .8, 1]] },
  { name: { ru: 'Модель', kk: 'Модель' }, dur: 9.2,
    lead: { ru: 'По чертежу ИИ собирает объёмную модель здания, этаж за этажом.', kk: 'ЖИ сызба бойынша ғимараттың үшөлшемді моделін қабат-қабат етіп құрастырады.' },
    todo: [[METHOD[0], 0, .38], [{ ru: 'Ставит окна и крыши', kk: 'Терезелер мен шатырларды орнатады' }, .38, .56], [{ ...METHOD[1], kk: 'Жүктемелер мен қабырғалардың қасиеттерін енгізеді' }, .56, 1]] },
  { name: { ru: 'Расчёт года', kk: 'Жылдық есеп' }, dur: 9.6,
    lead: { ru: 'ИИ проводит здание через двенадцать месяцев и считает, во что обходятся электричество и тепло.', kk: 'ЖИ он екі айды есептеп, электр энергиясы мен жылуға қанша ақша кететінін көрсетеді.' },
    todo: [[METHOD[2], .02, .16], [{ ...METHOD[3], kk: 'Инженерлік жүйелердің жұмыс режимін белгілейді' }, .1, .24], [METHOD[4], .16, 1]] },
  { name: { ru: 'Решение', kk: 'Шешім' }, dur: 9,
    lead: { ru: 'ИИ предлагает улучшенный вариант. Инженер EST\u00a0Group проверяет его и\u00a0подписывает.', kk: 'ЖИ жақсартылған нұсқаны ұсынады. EST\u00a0Group инженері оны тексеріп, қол\u00a0қояды.' },
    todo: [[{ ru: 'Подбирает решения по методике', kk: 'Әдістеме бойынша шешімдер таңдайды' }, 0, .22], [{ ru: 'Считает весь год заново', kk: 'Бүкіл жылды қайта есептейді' }, .22, .58], [{ ru: 'Инженер проверяет и подписывает', kk: 'Инженер тексеріп, қол қояды' }, .58, .72]] },
];
const TXT = {
  page: { ru: 'Живой макет. Энергорасчёт здания', kk: 'Жанды макет. Ғимараттың энергия тұтыну есебі' },
  title: { ru: 'Энергорасчёт здания с\u00a0помощью ИИ', kk: 'Ғимараттың энергия тұтынуын ЖИ\u00a0есептейді' },
  lead: { ru: 'Сейчас инженеры строят такую модель и считают её вручную. Посмотрите, как это сделает ИИ.', kk: 'Қазір мұндай модельді инженерлер қолмен құрып, есептейді. Жасанды интеллект (ЖИ) мұны қалай істейтінін көріңіз.' },
  step: { ru: 'Шаг: ', kk: 'Қадам: ' },
  begin: { ru: 'Начать', kk: 'Бастау' }, next: { ru: 'Дальше', kk: 'Әрі қарай' }, after: { ru: 'Как стало', kk: 'Кейін' }, before: { ru: 'Как было', kk: 'Бұрын' },
  year: { ru: 'Расходы за весь год', kk: 'Бір жылдық шығын' }, soFar: { ru: 'Расходы с начала года', kk: 'Жыл басынан бергі шығын' },
  plan: { ru: 'План этажа', kk: 'Қабат жоспары' }, institute: { ru: 'Институт КБТУ', kk: 'ҚБТУ институты' },
};
const MONTH0 = 1.5, MONTH = .56, WAVE = [1.6, 3.4];
const cum = [0]; sum.forEach(s => cum.push(cum[cum.length - 1] + s[0]));
let wipe = 1, wipeUser = false, wipeGoal = null;                                               // 1: везде «было», 0: везде «стало»
let step = -1, time = 0, playing = false, rate = 1, waited = 0, dirty = true, queued = null;

function pose(s, t) {                                                          // состояние макета в любой момент рассказа
  // здание
  const down = s === 0 ? inOut(span(t, 0, 1.2)) : 0, a = s === 1 ? t : 99;
  building.visible = down < 1; building.scale.y = Math.max(1 - down, .001);
  const lift = s === 1 ? inOut5(span(t, 5.1, 1.1)) * (1 - inOut5(span(t, 7.1, 1.2))) : 0, GAP = 13;
  for (const u of units) {
    const st = unitStart(u.roof ? u.p.floors : u.f, u.p.step), k = u.roof ? span(a, st + .15, .75) : span(a, st, .8);
    u.m.visible = k > 0;
    if (u.roof) u.m.position.y = u.f * FLOOR_H + (1 - settle(k)) * 16 + lift * GAP * u.f;
    else { u.m.scale.y = Math.max(settle(k), .001); u.m.position.y = u.f * FLOOR_H + lift * GAP * u.f; }
  }
  U.uWin.value = a; U.uLift.value = lift * GAP;
  U.uBuilt.value = s === 0 ? 1 - down : s === 1 ? inOut(span(t, .3, 3.2)) * (1 - .55 * lift) : 1;
  setExtras(s === 0 ? 1 - out3(span(t, 0, .8)) : s === 1 ? span(t, 3.4, 1.9) : 1);
  // чертёж
  inkMat.uniforms.uT.value = s === 0 ? (t < 1.2 ? (t > .9 ? -1 : 99) : t - 1.2) : 99;
  drawing.visible = washed.visible = !(s === 0 && t > .9 && t < 1.2);
  washed.visible &&= s === 0 || (s === 1 && t < 2.5);                          // потом заливку закрывает здание
  inkMat.uniforms.uFade.value = s === 0 ? (t < .9 ? 0 : 1) : s === 1 ? 1 - inOut(span(t, 3.2, 1)) : 0; stamp.material.opacity = inkMat.uniforms.uFade.value * (s === 0 ? inOut(span(t, 2.3, .5)) : 1);
  if (s === 0) penAt(t - 1.2); else pen.visible = false;
  // полка и столбики
  const open = s === 2 ? inOut(span(t, .1, 1.25)) : s > 2 ? 1 : 0;
  tray.visible = chart.visible = open > 0;
  tray.position.set(0, TRAY.top - TRAY.h / 2, TRAY.z0 - TRAY.len / 2 + TRAY.len * open - .1);
  chart.position.set(0, TRAY.top, -TRAY.len * (1 - open)); rail.position.z = TRAY.z0 + 17.4; rail.rotation.x = lerp(-1.5, -.72, out3(span(s === 2 ? t : 99, 1, .7)));
  U.uTray.value = open; 
  const m = s === 2 ? clamp((t - MONTH0) / MONTH, 0, 12) : s > 2 ? 12 : 0;
  cols.forEach((c, i) => c.grow = s === 2 ? settle(span(t, MONTH0 + i * MONTH, .85)) : s > 2 ? 1 : 0);
  // тепло следует за расходами на отопление по месяцам
  const hb = CASE.base.heat, hp = CASE.proposed.heat, q = clamp(m - .5, 0, 11), i0 = Math.floor(q), i1 = Math.min(11, i0 + 1), top = hb[0], on = s === 2 ? inOut(span(t, MONTH0 - .4, .9)) : s > 2 ? 1 : 0;
  U.uHeat.value.set(lerp(hb[i0], hb[i1], q - i0) / top * on, lerp(hp[i0], hp[i1], q - i0) / top * on * .62);
  // солнце: за год проходит справа налево, летом выше
  if (s === 2 && t > 0 && t < STEPS[2].dur && frameNo % 2) { /* свет и тень обновляются через кадр, вместе */ }
  else if (s === 2) {
    const back = inOut(span(t, 0, 1.5)), y = inOut(span(t, 1.3, 7.6)), from = 66 * rad;
    setSun(lerp(lerp(HOME.az, from, back), HOME.az, y), HOME.el - 14 * rad * back * (1 - y) + Math.sin(y * Math.PI) * 9 * rad);
  } else setSun(HOME.az, HOME.el);
  // волна решения
  if (s === 3 && !wipeUser) {
    const hint = Math.sin(span(t, 7.4, 1.5) * Math.PI) ** 2 * .2; wipe = 1 - inOut(span(t, ...WAVE)) + hint;
  } else if (s !== 3) wipe = 1;
}

const colAt = new THREE.Vector3();
const wipe0 = () => W < 1000 ? 40 : region.x - 26;                          // крайнее левое положение ручки
function wipeX() { return wipe0() + (region.x + region.w - wipe0()) * wipe; }
function runColumns(dt, instant) {                                             // столбик меняется, когда ручка проходит над ним
  let moving = false;
  const x = wipeX();
  for (const [i, c] of cols.entries()) {
    colAt.set(c.x, TRAY.top + 8, COL.z).project(camera); const px = (colAt.x * .5 + .5) * W;
    let goal = c.goal || 0; if (step !== 3 || wipe >= .999) goal = 0; else if (wipe <= .001) goal = 1; else if (px > x + 5) goal = 1; else if (px < x - 5) goal = 0;
    c.goal = goal; const before = c.a;
    c.a = instant ? goal : Math.abs(goal - c.a) < .002 ? goal : lerp(c.a, goal, 1 - Math.exp(-dt * 6.5)); if (c.a !== before) moving = true;
    const e = lerp(CASE.base.el[i], CASE.proposed.el[i], c.a) * COL.k * c.grow, h = lerp(CASE.base.heat[i], CASE.proposed.heat[i], c.a) * COL.k * c.grow;
    c.el.visible = c.heat.visible = c.grow > .001; c.el.scale.y = Math.max(e, .001); c.heat.position.y = e; c.heat.scale.y = Math.max(h, .001); c.matCap.color.lerpColors(CAP[0], CAP[1], clamp(h / COL.k / (200 * RATE))); c.ghost.visible = c.a > .02 && step === 3;
    c.shown = c.grow > .3 ? mln1(sum[i][c.a > .5 ? 1 : 0] * 1e3) : '';                 // подписи всегда из расчёта, без промежуточных чисел
  }
  U.uCols.value = cols.reduce((s, c) => s + clamp(c.grow), 0) / 12;
  drawRail(instant); return moving;
}

/* ------------------------------------------------------------------ интерфейс */
const ui = { items: [] };
STEPS.forEach((s, i) => { const b = document.createElement('button'); b.innerHTML = '<i></i><span></span>'; b.onclick = () => jump(i); $('steps').append(b); s.btn = b; });
$('was').textContent = mln(CASE.base.total); $('now').textContent = mln(CASE.proposed.total);
for (const [id, name] of LANGS) { const b = document.createElement('button'); b.textContent = name; b.lang = b.value = id; b.onclick = () => setLang(id); $('lang').append(b); }
function fillPage() {                                                          // всё, что не зависит от шага
  document.title = tr(TXT.page); $('name').textContent = tr(CASE.name); $('note').textContent = tr(NOTE);
  STEPS.forEach(s => { s.btn.lastElementChild.textContent = tr(s.name); s.btn.setAttribute('aria-label', tr(TXT.step) + tr(s.name)); });
  for (const id of ['back', 'restart']) $(id).title = $(id).getAttribute('aria-label');
  [...$('lang').children].forEach(b => b.setAttribute('aria-pressed', b.value === lang)); drawStamp();
}
function drawStamp() {                                                         // подпись в штампе чертежа
  const old = stamp.material.map;
  stamp.material.map = tex(1408, 448, (x, w, h) => { x.fillStyle = '#26302e'; x.font = "600 104px 'Golos Text'"; x.fillText(tr(TXT.institute), 40, 150); x.font = "400 88px 'Golos Text'"; x.fillText(tr(TXT.plan), 40, 370); });
  stamp.material.needsUpdate = !old; old?.dispose();
}
function fillText() {
  const s = STEPS[step];
  $('title').textContent = tr(s ? s.name : TXT.title);
  $('lead').textContent = tr(s ? s.lead : TXT.lead);
  $('todo').innerHTML = s ? s.todo.map(o => `<li><svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="11"/><circle class="arc" cx="14" cy="14" r="11"/><path class="tick" d="M9 14.4l3.6 3.6 6.6-7.4"/></svg><span>${tr(o[0])}</span></li>`).join('') : '';
  ui.items = [...$('todo').children].map(li => ({ li, arc: li.querySelector('.arc') }));
  STEPS.forEach((q, i) => i === step ? q.btn.setAttribute('aria-current', 'step') : q.btn.removeAttribute('aria-current'));
  $('year').hidden = step !== 2; $('key').classList.toggle('off', step < 2); $('back').disabled = step < 0;
}
const setText = (el, v) => { if (el.textContent !== v) el.textContent = v; };
function drawUi() {
  const s = STEPS[step], p = s ? time / s.dur : 0;
  STEPS.forEach((q, i) => q.btn.style.setProperty('--p', i < step ? 1 : i === step ? p.toFixed(3) : 0));
  setText($('next'), tr(step < 0 ? TXT.begin : step < 3 || playing ? TXT.next : (wipeGoal ?? wipe) > .5 ? TXT.after : TXT.before));
  if (!s) { $('result').classList.add('off'); $('work').classList.remove('off'); $('wipe').classList.add('off'); return; }
  ui.items.forEach((o, i) => { const k = span(p, s.todo[i][1], s.todo[i][2] - s.todo[i][1]); o.li.classList.toggle('now', k > 0 && k < 1); o.li.classList.toggle('done', k >= 1); o.arc.style.strokeDashoffset = 69 * (1 - k); });
  if (step === 2) {
    const m = clamp((time - MONTH0) / MONTH, 0, 12), i = Math.floor(m), money = lerp(cum[i], cum[Math.min(12, i + 1)], m - i) / cum[12] * CASE.base.total;
    setText($('yearCap'), m >= 12 ? tr(TXT.year) : tr(TXT.soFar) + (m > 0 ? ', ' + MONTHS[lang][i].toLowerCase() : '')); setText($('yearSum'), mln(money));
  }
  const res = step === 3 && time > 6.4; $('result').classList.toggle('off', !res); $('work').classList.toggle('off', res);
  if (res) setText($('big'), mln(SAVING * out3(span(time, 6.4, 1.1))));
  $('wipe').classList.toggle('off', !(step === 3 && time > 1.2));
  const x = wipeX(); $('wipe').style.transform = `translateX(${x.toFixed(1)}px)`; $('wipe').setAttribute('aria-valuenow', Math.round(100 - wipe * 100));
  $('wipe').firstElementChild.style.opacity = x < 130 || (W >= 1000 && wipe < .02) ? 0 : 1; $('wipe').lastElementChild.style.opacity = x > W - 110 ? 0 : 1;
}

/* ------------------------------------------------------------------ управление рассказом */
function start(s, instant) {
  step = s; time = instant ? STEPS[s].dur : 0; playing = !instant; rate = 1; waited = 0; touched = false; wipeUser = false; wipeGoal = null; wipe = s === 3 && instant ? 0 : 1;
  aim(SHOTS[s === 1 && instant ? '1b' : s], instant); fillText(); pose(step, time); moveCamera(0); runColumns(0, true); dirty = true; drawUi();
}
function intro() { step = -1; time = 0; playing = false; waited = 0; touched = false; wipe = 1; aim(SHOTS['-1'], true); fillText(); pose(-1, 0); moveCamera(0); runColumns(0, true); dirty = true; drawUi(); }
let fading = 0;
function unfade() { clearTimeout(fading); fading = 0; canvas.classList.remove('dim'); }
function fade(fn) { if (REDUCED) return fn(); clearTimeout(fading); canvas.classList.add('dim'); fading = setTimeout(() => { fn(); unfade(); }, 290); }
function go(s, { instant = false } = {}) { s = clamp(s, 0, 3); queued = null; unfade(); start(s, instant || REDUCED); }
function jump(s) { if (s === step + 1) next(); else fade(() => go(s)); }
function toggle() { grab(); wipeGoal = wipe > .5 ? 0 : 1; }
function next() { if (fading) return; if (step === 3 && !playing) return toggle(); if (playing) { rate = 7; queued = step < 3 ? step + 1 : null; } else go(step + 1); }
function back() { if (step === 0) restart(); else if (step > 0) fade(() => go(step - 1)); }
function restart() { queued = null; fade(intro); }
$('next').onclick = next; $('back').onclick = back; $('restart').onclick = restart;
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const onWipe = document.activeElement === $('wipe');
  if (onWipe && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { grab(); wipe = clamp(wipe + (e.key === 'ArrowRight' ? .05 : -.05)); e.preventDefault(); return; }
  if (e.code === 'Space' || e.key === 'ArrowRight') { if (e.code === 'Space' && document.activeElement?.tagName === 'BUTTON') document.activeElement.blur(); e.preventDefault(); if (!e.repeat) next(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); if (!e.repeat) back(); } else if (e.code === 'KeyR') restart();
});
function grab() { wipeUser = true; wipeGoal = null; touched = true; if (step === 3 && time < 6.4 && time > WAVE[0]) time = Math.max(time, 5); }
let wipeOff = 0;
$('wipe').addEventListener('pointerdown', e => { grab(); $('wipe').setPointerCapture(e.pointerId); wipeOff = wipeX() - e.clientX; e.preventDefault(); });
$('wipe').addEventListener('pointermove', e => { if ($('wipe').hasPointerCapture(e.pointerId)) wipe = clamp((e.clientX + wipeOff - wipe0()) / (region.x + region.w - wipe0())); });

/* ------------------------------------------------------------------ размеры экрана */
let quality = 1;
function resize() {
  W = innerWidth; H = innerHeight; const stacked = W < 1000, small = H <= 860;
  if (stacked) Object.assign(region, { x: 30, y: 96, w: W - 60, h: H - 530 });
  else if (small) Object.assign(region, { x: 410, y: 70, w: W - 410 - 36, h: H - 70 - 160 });
  else { const k = clamp(W / 1920, .7, 1.6); Object.assign(region, { x: 584, y: 92, w: W - 584 - 56 * k, h: H - 92 - 172 }); }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(3.8e6 / (W * H))) * quality); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  Object.values(SHOTS).forEach(fit);
  inkMat.uniforms.uPx.value = 2 * Math.tan(camera.fov * rad / 2) / H; U.uSoft.value = 34 * renderer.getPixelRatio();
  $('wipe').style.top = region.y + 4 + 'px'; $('wipe').style.height = region.h + 20 + 'px';
  if (auto) { camFrom = { ...camShot, az: camShot.az * rad, el: camShot.el * rad }; } applyOffset(); dirty = true;
}
addEventListener('resize', resize);
canvas.addEventListener('webglcontextrestored', () => dirty = true);          // видеокарта перезапустилась: тени считаем заново

/* ------------------------------------------------------------------ кадр */
let last = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) { last = now; return; }
  const raw = now - last, dt = Math.min(raw / 1000, .05); last = now;
  slow = lerp(slow, raw, .02); if (slow > 24 && quality > .86 && now > 6000 && !window.fixedQuality) { quality -= .1; slow = 16; resize(); }  // слабая машина: чуть меньше точек
  if (step < 0) { waited += dt; if (waited > 2.5) { if (!REDUCED) go(0); else go(0, { instant: true }); } }
  else if (playing) {
    time = Math.min(STEPS[step].dur, time + dt * rate); if (time >= STEPS[step].dur) { playing = false; waited = 0; }
    if (step === 1 && auto && time > 7.3 && camShot === SHOTS[1]) aim(SHOTS['1b']);
    pose(step, time); dirty = true; drawUi();
  } else if (queued !== null) { const q = queued; queued = null; go(q); }
  else if (!touched && step < 3) { waited += dt; if (waited > 6) go(step + 1); }
  if (step === 3 && wipeUser) {
    if (wipeGoal !== null) { const d = wipeGoal - wipe; wipe = REDUCED || Math.abs(d) < .004 ? wipeGoal : wipe + d * (1 - Math.exp(-dt * 3.2)); if (wipe === wipeGoal) wipeGoal = null; }
    drawUi();
  }
  moveCamera(dt); camera.updateMatrixWorld();
  if (runColumns(dt, REDUCED)) dirty = true;
  U.uWipe.value = step === 3 ? (wipe >= .999 ? 1e6 : wipe <= .001 ? -1e6 : wipeX() * renderer.getPixelRatio()) : 1e6;
  const redraw = dirty && !(playing && frameNo % 2); frameNo++; renderer.shadowMap.needsUpdate = redraw; if (redraw) dirty = false;
  renderer.render(scene, camera); if (redraw) mapShadows();
}

apply();
await Promise.all([400, 500, 600, 650].map(w => document.fonts.load(w + " 82px 'Golos Text'", 'янв 0123 ҚӘң ₸')));
fillPage();
onLang(() => { fillPage(); fillText(); drawUi(); });                           // меняются только надписи: шаг, время и камера остаются
resize(); intro(); requestAnimationFrame(t => { last = t; frame(t); });
window.demo = { gpu: () => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return [e && g.getParameter(e.UNMASKED_RENDERER_WEBGL), renderer.info.render, quality]; }, go, get step() { return step; }, get time() { return time; }, set time(v) { time = v; } };
