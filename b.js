// Вариант b: «Тепло зимней ночью». Сцена, тепловизор, сценарий из четырёх шагов.
import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { FullScreenQuad } from './vendor/postprocessing/Pass.js';
import { SimplexNoise } from './vendor/math/SimplexNoise.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { CASE, SAVING, SAVING_PCT, NOTE, FLOOR_H, blocks, mln } from './case.js';
import { t as tr, lang, LANGS, MONTHS, MON, apply, setLang, onLang } from './i18n.js';

const $ = s => document.querySelector(s);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const V3 = THREE.Vector3;

/* ---------- рендер ---------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // перевод в sRGB делает последний проход
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap; // мягкость даёт поворот четырёх проб, накопление кадров убирает зерно
{
  const from = 'shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );', chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (!chunk.includes(from)) console.error('Изменился шейдер теней three.js');
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(from, `
    float ang = 6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy + 5.588*floor(mod(uTime*60.,64.)), vec2(.06711056,.00583715))));
    vec2 rv = vec2(cos(ang),sin(ang))*shadowRadius/shadowMapSize, rn = vec2(-rv.y,rv.x);
    shadow = .25*(texture2DCompare(shadowMap,shadowCoord.xy+rv,shadowCoord.z)+texture2DCompare(shadowMap,shadowCoord.xy-rv*.75,shadowCoord.z)+texture2DCompare(shadowMap,shadowCoord.xy+rn*.5,shadowCoord.z)+texture2DCompare(shadowMap,shadowCoord.xy-rn,shadowCoord.z));`);
}
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 16 / 9, 8, 4200);

/* ---------- общие величины для всех шейдеров ---------- */
const lin = hex => new THREE.Color(hex); // three переводит hex в линейный цвет сам
function paletteTexture() { // палитра тепловизора
  const stops = [[0, '#0a0824'], [.14, '#17104a'], [.3, '#481080'], [.46, '#a8187f'], [.6, '#e8474f'], [.74, '#ff8a2e'], [.88, '#ffc95a'], [1, '#fff4c8']];
  const data = new Float32Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255; let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const c = lin(stops[k][1]).lerp(lin(stops[k + 1][1]), (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0]));
    data.set([c.r, c.g, c.b, 1], i * 4);
  }
  const half = Uint16Array.from(data, THREE.DataUtils.toHalfFloat);
  const tx = new THREE.DataTexture(half, 256, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  tx.magFilter = tx.minFilter = THREE.LinearFilter; tx.needsUpdate = true; return tx;
}
function noiseTexture(n = 256) { // бесшовный облачный шум
  const oct = [4, 8, 16, 32, 64].map(f => ({ f, g: Float32Array.from({ length: f * f }, rnd) }));
  const at = (o, x, y) => o.g[(y % o.f) * o.f + (x % o.f)];
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, w = 0, fine = 0;
    oct.forEach((o, i) => {
      const u = x / n * o.f, t = y / n * o.f, xi = u | 0, yi = t | 0, a = ss(0, 1, u - xi), b = ss(0, 1, t - yi);
      const s = lerp(lerp(at(o, xi, yi), at(o, xi + 1, yi), a), lerp(at(o, xi, yi + 1), at(o, xi + 1, yi + 1), a), b);
      v += s / 2 ** i; w += 1 / 2 ** i; if (i > 2) fine += s / 2;
    });
    const k = (y * n + x) * 4; d[k] = v / w * 255; d[k + 1] = fine * 255; d[k + 2] = rnd() * 255; d[k + 3] = 255;
  }
  const tx = new THREE.DataTexture(d, n, n); tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 8; tx.needsUpdate = true; return tx;
}
const U = {
  uTime: { value: 0 }, uSplit: { value: 1e5 }, uHeatA: { value: 1 }, uHeatB: { value: .4 },
  uThermal: { value: 0 }, uFront: { value: 0 }, uScan: { value: -120 }, uLine: { value: 0 }, uModel: { value: 0 }, uExplode: { value: 0 }, uBuild: { value: 1e4 },
  uSnow: { value: 1 }, uDay: { value: 0 }, uCamD: { value: 200 }, uFog: { value: lin('#33475f') },
  uMap: { value: null }, uNoise: { value: noiseTexture() }, uPal: { value: paletteTexture() },
};
const MAP = 360; // сторона карты земли, м

const GLSL = /* glsl */`
uniform float uTime,uSplit,uHeatA,uHeatB,uThermal,uFront,uScan,uLine,uModel,uSnow,uDay,uCamD;
uniform vec3 uFog; uniform sampler2D uMap,uNoise,uPal;
varying vec3 vW; varying vec3 vWN;
vec3 pal(float t){ return texture2D(uPal, vec2(clamp(t,.004,.996),.5)).rgb; }
float heatNow(){ return mix(uHeatA,uHeatB, smoothstep(uSplit-.75,uSplit+.75,gl_FragCoord.x)); }
float thermalMask(vec3 w){ return uThermal*(1.-.5*uDay)*(1.-smoothstep(uFront-34.,uFront,length(w.xz))); }
float modelMask(vec3 w){
#ifdef REAL
  return 0.;
#else
  return uModel*smoothstep(uScan+.2,uScan-.2,w.x);
#endif
}
vec4 land(vec3 w){ return texture2D(uMap, w.xz/${MAP.toFixed(1)}+.5); }
vec3 scanLight(vec3 w){ float d=uScan-w.x;
  return uLine*(vec3(1.35)*exp(-d*d*7.) + vec3(.35,.5,.62)*.5*exp(-max(d,0.)/7.)*step(0.,d)); }
// дымка: ближний план тёмный, за зданием светлая
vec3 air(vec3 c, vec3 w){
  float d=distance(w,cameraPosition), b=max(d-uCamD-10.,0.);
  float f=1.-exp(-b*.00105); f=min(f,.88);
  vec3 fog=mix(uFog, pal(.13), .82*uThermal*(1.-.55*uDay));
  c*=mix(.34,1.,smoothstep(-125.,-55.,d-uCamD));
  return mix(c,fog,f);
}
// окружение под тепловизором: холодное, но рельеф и сезон читаются
vec3 coldView(vec3 c, float extra, vec3 w){
  float l=dot(c,vec3(.3,.55,.15)); float m=thermalMask(w);
  vec3 t=pal(.03+sqrt(l)*.2+extra)*.95+c*vec3(.05,.05,.09);
  return mix(c,t,m*.93);
}
`;
const GAP = 24, STAGGER = 9, RISE = 17; // метры пути линии: пауза с чертежом, шаг этажей, рост этажа
const PROJECT = /* glsl */`
vec4 wp = vec4(transformed,1.);
#ifdef USE_INSTANCING
 wp = instanceMatrix*wp;
#endif
wp = modelMatrix*wp; vW = wp.xyz;
#ifdef ZONED
 #ifndef REAL // зона (этаж блока) вырастает из чертежа вслед за линией, этаж за этажом
 float gr = clamp((uBuild-aZone.w-GAP-aZone.y*STAGGER)/RISE,0.,1.); gr = 1.-(1.-gr)*(1.-gr);
 float y0 = aZone.y*FLOOR; wp.y = y0+(wp.y-y0)*gr;
 wp.xyz += vec3(aZone.x,0.,aZone.z)*uExplode*smoothstep(aZone.w+48.,aZone.w+84.,uBuild)+vec3(0.,aZone.y*1.5*uExplode,0.);
 if (gr<=0.) wp.xyz = vec3(0.,-60.,0.);
 #endif
#endif
EXTRA
vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
`.replace('GAP', GAP.toFixed(1)).replace('STAGGER', STAGGER.toFixed(1)).replace('RISE', RISE.toFixed(1)).replace('*FLOOR;', `*${FLOOR_H.toFixed(1)};`);
// Надевает на стандартный материал общий код: дымку, тепловизор, линию сканирования.
function dress(mat, o) {
  mat.defines = { ...(mat.defines || {}), ...(o.zoned ? { ZONED: 1 } : {}), ...(o.real ? { REAL: 1 } : {}) };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, o.uniforms || {});
    const head = `varying vec3 vW; varying vec3 vWN; uniform float uExplode,uBuild,uScan,uModel,uTime,uSnow;\n${o.zoned ? 'attribute vec4 aZone;' : ''}\n${o.vHead || ''}\n`;
    sh.vertexShader = head + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vPre || ''}`)
      .replace('#include <project_vertex>', `
        #ifdef USE_INSTANCING
          mat3 iM = mat3(instanceMatrix); vec3 iS = vec3(dot(iM[0],iM[0]),dot(iM[1],iM[1]),dot(iM[2],iM[2]));
          vWN = normalize(iM*(normal/iS));
        #else
          vWN = normal;
        #endif
        ${PROJECT.replace('EXTRA', o.vPost || '')}`);
    sh.fragmentShader = GLSL + (o.fHead || '') + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `${o.real ? 'if (vW.x<uScan) discard;' : ''}\n#include <color_fragment>\n${o.albedo || ''}`)
      .replace('#include <opaque_fragment>', `${o.out || ''}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => o.key + (o.real ? '-real' : '');
  return mat;
}

/* ---------- геометрия здания ---------- */
const B = blocks();
const byId = Object.fromEntries(B.map(b => [b.id, b]));
const ATTIC = 1.3; // корпус чуть выше крыльев, чтобы крыши не совпадали
const TINTS = { core: ['#a4584c', '#a4584c', '#a4584c', '#a4584c'], w: ['#b8bd7a', '#8fae86', '#c08e6c', '#7fa3bd'], s: ['#c3bd78', '#94b48b', '#7fae9f', '#7fa3bd'], e: ['#a4584c', '#c08e6c', '#94b48b', '#7fa3bd'], n: ['#a4584c', '#c3bd78', '#7fae9f', '#7fa3bd'] };
for (const b of B) {
  b.poly = b.poly.map(p => [...p]);
  if (b.id !== 'core' && b.step === 1) for (const [i, j] of [[0, 1], [3, 2]]) { // крыло заходит внутрь корпуса, без щели на стыке
    const dx = b.poly[i][0] - b.poly[j][0], dz = b.poly[i][1] - b.poly[j][1], l = Math.hypot(dx, dz);
    b.poly[i][0] += dx / l * 7; b.poly[i][1] += dz / l * 7;
  }
  b.cx = b.poly.reduce((s, p) => s + p[0], 0) / 4; b.cz = b.poly.reduce((s, p) => s + p[1], 0) / 4;
  b.maxX = Math.max(...b.poly.map(p => p[0]));
  b.top = b.height + (b.id === 'core' ? ATTIC : 0);
  b.next = byId[b.wing + b.step]; // следующий блок крыла
  b.edges = b.poly.map((p, i) => {
    const q = b.poly[(i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; let n = [d[1], -d[0]];
    if ((p[0] - b.cx) * n[0] + (p[1] - b.cz) * n[1] < 0) n = [-n[0], -n[1]];
    let from = 0; // с какого этажа стена открыта
    if (b.id !== 'core') { if (i === 3) from = 99; if (i === 1 && b.next) from = b.next.floors < b.floors ? b.next.floors : 99; }
    return { p, q, L, d, n, from, bays: Math.max(1, Math.round(L / 3.5)) };
  });
}
for (const b of B) { // сдвиг зон, когда модель слегка раскрывается
  const ex = b.id === 'core' ? [0, 0] : (() => { const w = B.filter(k => k.wing === b.wing), a = w[0], z = w[w.length - 1], dx = z.cx - a.cx, dz = z.cz - a.cz, l = Math.hypot(dx, dz); return [dx / l * 2.6 * b.step, dz / l * 2.6 * b.step]; })();
  const lag = b.step === 1 ? Math.max(b.maxX, 10) : b.maxX; // первый блок крыла поднимается не раньше корпуса
  b.zone = f => [ex[0], f, ex[1], lag]; b.lag = lag;
}
const inside = (x, z, poly, m = 0) => { // точка внутри выпуклого многоугольника с запасом m
  const cx = poly.reduce((s, p) => s + p[0], 0) / 4, cz = poly.reduce((s, p) => s + p[1], 0) / 4;
  return poly.every((p, i) => { const q = poly[(i + 1) % 4], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz); const f = (a, c) => (dz * (a - p[0]) - dx * (c - p[1])) / l; return f(x, z) * Math.sign(f(cx, cz)) > -m; });
};
const covered = (x, z, f, self, m) => B.some(b => b !== self && b.wing !== self.wing && b.floors > f && inside(x, z, b.poly, m));

// Стены и крыши: замкнутая призма на каждую тепловую зону (блок + этаж).
function shellGeometry() {
  const a = { position: [], normal: [], aUV: [], aD: [], aZone: [], aTint: [] };
  const roofTint = lin('#a8cbe0');
  const put = (P, N, UV, D, Z, T) => { a.position.push(...P); a.normal.push(...N); a.aUV.push(...UV); a.aD.push(...D); a.aZone.push(...Z); a.aTint.push(T.r, T.g, T.b); };
  for (const b of B) for (let f = 0; f < b.floors; f++) {
    const y0 = f * FLOOR_H, last = f === b.floors - 1, y1 = last ? b.top : y0 + FLOOR_H, Z = b.zone(f), T = lin(TINTS[b.wing][f]);
    for (const e of b.edges) {
      const N = [e.n[0], 0, e.n[1]], bay = e.L / e.bays;
      const v = (s, y) => put([lerp(e.p[0], e.q[0], s), y, lerp(e.p[1], e.q[1], s)], N, [s * e.L, y, bay, 0], [s * e.L, (1 - s) * e.L, y, b.top - y], Z, T);
      const ccw = e.d[0] * e.n[1] - e.d[1] * e.n[0] > 0; // порядок вершин наружу
      const q = ccw ? [[0, y0], [1, y0], [1, y1], [0, y0], [1, y1], [0, y1]] : [[1, y0], [0, y0], [0, y1], [1, y0], [0, y1], [1, y1]];
      q.forEach(k => v(...k));
    }
    const area = b.poly.reduce((s, p, i) => { const q = b.poly[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    for (const up of [1, -1]) {
      const y = up > 0 ? y1 : y0, tri = (area > 0) === (up > 0) ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const i of tri) {
        const p = b.poly[i], D = b.edges.map(e => Math.abs((p[0] - e.p[0]) * e.n[0] + (p[1] - e.p[1]) * e.n[1]) + (e.from > 90 ? 50 : 0));
        put([p[0], y, p[1]], [0, up, 0], [0, 0, 1, up > 0 && last ? 1 : 2], D, Z, up > 0 && last ? roofTint : T);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  const n = { position: 3, normal: 3, aUV: 4, aD: 4, aZone: 4, aTint: 3 };
  for (const k in a) g.setAttribute(k, new THREE.Float32BufferAttribute(a[k], n[k]));
  return g;
}

// Список экземпляров: матрица + зона + цвет + тепло.
class Pile {
  constructor() { this.m = []; this.zone = []; this.tint = []; this.x = []; }
  add(pos, dir, size, zone, tint, x) { // dir: направление оси x детали в плане
    const m = new THREE.Matrix4().makeBasis(new V3(dir[0], 0, dir[1]).multiplyScalar(size[0]), new V3(0, size[1], 0), new V3(-dir[1], 0, dir[0]).multiplyScalar(size[2]));
    m.setPosition(...pos); this.m.push(m); this.zone.push(...zone); this.tint.push(tint.r, tint.g, tint.b); this.x.push(...x);
  }
  mesh(geo, mat) {
    const g = geo.clone();
    g.setAttribute('aZone', new THREE.InstancedBufferAttribute(new Float32Array(this.zone), 4));
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(this.tint), 3));
    g.setAttribute('aX', new THREE.InstancedBufferAttribute(new Float32Array(this.x), 4));
    const mesh = new THREE.InstancedMesh(g, mat, this.m.length);
    this.m.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.frustumCulled = false; return mesh;
  }
}
const trim = new Pile(), wins = new Pile(), lines = new Pile(), plumes = [];
const box = (pile, b, e, u, y, out, size, zone, tint, x) => // деталь на фасаде: u вдоль стены, out наружу
  pile.add([e.p[0] + e.d[0] * u + e.n[0] * out, y, e.p[1] + e.d[1] * u + e.n[1] * out], [e.n[1], -e.n[0]], size, zone, tint, x);
const STONE = lin('#9a938a');
for (const b of B) {
  for (const e of b.edges) {
    if (e.from > 90) continue;
    const bay = e.L / e.bays;
    for (let f = e.from; f < b.floors; f++) {
      const y = f * FLOOR_H, Z = b.zone(f), T = lin(TINTS[b.wing][f]);
      for (let k = 0; k <= e.bays; k++) { // вертикальные рёбра фасада
        const u = k * bay, x = e.p[0] + e.d[0] * u + e.n[0] * .4, z = e.p[1] + e.d[1] * u + e.n[1] * .4;
        if (!covered(x, z, f, b, .2)) box(trim, b, e, clamp(u, .2, e.L - .2), y + FLOOR_H / 2, .2, [.4, FLOOR_H, .56], Z, T, [.34, 0, 0, 0]);
      }
      for (let k = 0; k < e.bays; k++) {
        const u = (k + .5) * bay, off = [-.5, .5].some(s => covered(e.p[0] + e.d[0] * (u + s * bay) + e.n[0] * .4, e.p[1] + e.d[1] * (u + s * bay) + e.n[1] * .4, f, b, .4));
        if (off) continue;
        const room = Math.floor(k / 2) * 13.7 + f * 71.3 + b.cx * 3.1 + e.n[0] * 9.7, r = Math.abs(Math.sin(room * 12.9898) * 43758.5453) % 1;
        box(wins, b, e, u, y + 2.02, .04, [bay - .62, 2.5, 1], Z, T, [r, rnd(), f === 0 ? 1 : 0, 0]);
      }
      if (f > e.from || e.from > 0 || f > 0) box(trim, b, e, e.L / 2, y, .13, [e.L + .5, .42, .5], Z, T, [.42, 0, 0, 0]); // пояс этажа
    }
    // парапет
    box(trim, b, e, e.L / 2, b.top + .3, -.12, [e.L + .56, 1.0, .62], b.zone(b.floors - 1), lin('#a8cbe0'), [.6, 0, 0, 0]);
    // цоколь
    if (!e.from) box(trim, b, e, e.L / 2, .2, .16, [e.L + .5, .9, .56], b.zone(0), lin(TINTS[b.wing][0]), [.3, 0, 0, 0]);
  }
  // белые рёбра каждой зоны
  for (let f = 0; f < b.floors; f++) {
    const y0 = f * FLOOR_H, y1 = f === b.floors - 1 ? b.top : y0 + FLOOR_H, Z = b.zone(f), W = lin('#ffffff'), t = .24;
    for (const e of b.edges) {
      for (const y of [y0, y1]) lines.add([(e.p[0] + e.q[0]) / 2, y, (e.p[1] + e.q[1]) / 2], e.d, [e.L + t, t, t], Z, W, [0, 0, 0, 0]);
      lines.add([e.p[0], (y0 + y1) / 2, e.p[1]], e.d, [t, y1 - y0, t], Z, W, [0, 0, 0, 0]);
    }
  }
  // оборудование и вытяжки на крыше
  const [p0, p1, p2, p3] = b.poly, core = b.id === 'core', n = core ? 5 : 2;
  for (let i = 0; i < n; i++) {
    const s = core ? (i + .5) / n : (b.step === 1 ? .55 : .3) + i * .36, t = core ? .5 : .38 + .24 * (i % 2);
    const A = core ? [lerp(p0[0], p3[0], s), lerp(p0[1], p3[1], s)] : [lerp(p0[0], p1[0], s), lerp(p0[1], p1[1], s)];
    const C = core ? [lerp(p1[0], p2[0], s), lerp(p1[1], p2[1], s)] : [lerp(p3[0], p2[0], s), lerp(p3[1], p2[1], s)];
    const d = core ? [0, 1] : b.edges[0].d, S = core ? [6.5, 2.2, 4.6] : [3.2, 1.5, 2.4];
    trim.add([lerp(A[0], C[0], t), b.top + S[1] / 2 - .02, lerp(A[1], C[1], t)], d, S, b.zone(b.floors - 1), lin('#a8cbe0'), [.62, 0, 0, 0]);
  }
  // струи тёплого воздуха: крыша и кромки фасадов
  const long = core ? 64 : b.edges[0].L, m = Math.round(long / 5.5);
  for (let i = 0; i < m; i++) for (const t of [.12, .5, .88]) {
    const s = (i + .5 + (rnd() - .5) * .7) / m;
    const A = core ? [lerp(p0[0], p3[0], s), lerp(p0[1], p3[1], s)] : [lerp(p0[0], p1[0], s), lerp(p0[1], p1[1], s)];
    const C = core ? [lerp(p1[0], p2[0], s), lerp(p1[1], p2[1], s)] : [lerp(p3[0], p2[0], s), lerp(p3[1], p2[1], s)];
    const x = lerp(A[0], C[0], t), z = lerp(A[1], C[1], t);
    if (!core && inside(x, z, byId.core.poly, 1)) continue;
    plumes.push([x, b.top - .5, z, 7 + rnd() * 6, 17 + rnd() * 17, rnd(), t === .5 ? .8 : 1]);
  }
}
// вход: козырёк и колонны
const DOOR = [-3.6, 32];
trim.add([DOOR[0], 3.75, 35], [1, 0], [11, .5, 6.4], byId.core.zone(0), lin(TINTS.core[0]), [.5, 0, 0, 0]);
for (const s of [-1, 1]) trim.add([DOOR[0] + s * 4.8, 1.75, 37.6], [1, 0], [.45, 3.6, .45], byId.core.zone(0), lin(TINTS.core[0]), [.35, 0, 0, 0]);

/* ---------- карта земли: расстояние до стен, дорожки, свет фонарей ---------- */
const PATHS = [
  { w: 3.4, pts: [[-3.6, 33], [-4, 52], [-8, 72], [-16, 96], [-22, 118]] },
  { w: 5.2, pts: [[-190, 150], [-120, 131], [-22, 119], [60, 121], [130, 104], [190, 70]] },
];
const PARK = { x: 27, z: 103, w: 40, d: 12, rot: 0 }; // стоянка
const LAMPS = [[-9.5, 48], [1.5, 60], [-14, 76], [-5.5, 90], [-58, 113], [-88, 119], [-112, 122], [22, 113], [52, 114], [82, 111], [112, 101]];
const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
function wallDist(x, z) { let d = 1e9; for (const b of B) { if (inside(x, z, b.poly)) return 0; for (const e of b.edges) d = Math.min(d, segDist(x, z, e.p, e.q)); } return d; }
function pathDist(x, z) {
  let d = 1e9; for (const p of PATHS) for (let i = 1; i < p.pts.length; i++) d = Math.min(d, segDist(x, z, p.pts[i - 1], p.pts[i]) - p.w);
  const c = Math.cos(PARK.rot), s = Math.sin(PARK.rot), px = (x - PARK.x) * c + (z - PARK.z) * -s, pz = (x - PARK.x) * s + (z - PARK.z) * c;
  return Math.min(d, Math.max(Math.abs(px) - PARK.w / 2, Math.abs(pz) - PARK.d / 2));
}
{
  const n = 400, half = new Uint16Array(n * n * 4), H = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + .5) / n - .5) * MAP, z = ((j + .5) / n - .5) * MAP, k = (j * n + i) * 4;
    let l = 0; for (const p of LAMPS) { const r = (x - p[0]) ** 2 + (z - p[1]) ** 2; if (r < 1600) l += Math.exp(-r / 60) + .25 * Math.exp(-r / 260); }
    half[k] = H(wallDist(x, z)); half[k + 1] = H(clamp(pathDist(x, z), -20, 60)); half[k + 2] = H(l); half[k + 3] = H(1);
  }
  const t = new THREE.DataTexture(half, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.uMap.value = t;
}

/* ---------- материалы ---------- */
const lambert = o => new THREE.MeshLambertMaterial(o);
const WARM = 'vec3(1.,.62,.3)';
const shellMat = real => dress(lambert({ side: real ? THREE.DoubleSide : THREE.FrontSide }), {
  key: 'shell', zoned: true, real,
  vHead: 'attribute vec4 aUV,aD; attribute vec3 aTint; varying vec4 vUV2,vD; varying vec3 vT;', vPre: 'vUV2=aUV; vD=aD; vT=aTint;',
  fHead: 'varying vec4 vUV2,vD; varying vec3 vT;',
  albedo: /* glsl */`
    float roof = step(.5,vUV2.w); vec2 nz = texture2D(uNoise, vW.xz/46.).rg;
    float edgeD = min(min(vD.x,vD.y),min(vD.z,vD.w));
    float snowR = smoothstep(.02,.4, uSnow*1.35 - nz.x*.95 + .28*exp(-edgeD/1.4)*uSnow);
    float fin = abs(fract(vUV2.x/vUV2.z+.5)-.5)*vUV2.z; // до ближайшего ребра
    vec3 stone = vec3(.25,.25,.255)*(.62+.38*smoothstep(.2,1.,fin));
    diffuseColor.rgb = mix(stone, mix(vec3(.12,.125,.13)*(.8+.4*nz.y), vec3(1.75,1.84,1.96)*(.94+.14*nz.x), snowR), roof);`,
  out: /* glsl */`
    float heat = heatNow(), tm = thermalMask(vW), mm = modelMask(vW), T;
    float n1 = texture2D(uNoise, (vW.xz+vW.y*.7)/70. + vec2(0.,uTime*.0015)).r;
    if (roof < .5) {
      float fy = fract(vUV2.y/${FLOOR_H.toFixed(1)});
      outgoingLight += diffuseColor.rgb*${WARM}*(.50*exp(-vUV2.y/3.) + .06)*(1.-uDay*.4) + diffuseColor.rgb*vec3(.15,.19,.26);
      outgoingLight *= 1.-.35*smoothstep(.86,1.,fy);
      float bay = .5-.5*cos(6.2832*vUV2.x/vUV2.z), row = exp(-pow((fy-.54)/.27,2.));
      float corner = exp(-min(vD.x,vD.y)/1.5);
      T = .30 + .20*row*(.45+.55*bay) + .16*exp(-min(fy,1.-fy)*9.) + .30*corner + .26*exp(-vD.w/1.3) + .12*exp(-vD.z/1.2) + (n1-.5)*.26;
    } else {
      outgoingLight += vec3(.0);
      T = .30 + .40*exp(-edgeD/1.6) + .12*exp(-edgeD/5.) + (n1-.5)*.62;
      outgoingLight *= .82+.18*smoothstep(0.,3.,edgeD);
    }
    vec3 th = pal(.10 + .035*roof + T*heat);
    th *= .8+.28*clamp(dot(vWN,normalize(vec3(-.35,.75,.55)))*.5+.5,0.,1.);
    float sh = .60+.46*clamp(dot(vWN,normalize(vec3(-.45,.8,.62))),0.,1.);
    vec3 mdl = vT*sh*.90;
    outgoingLight = mix(outgoingLight, mdl, mm); outgoingLight = mix(outgoingLight, th, tm);
    #ifdef REAL // срез здания вдоль линии: видны перекрытия и тёплые комнаты
    if (!gl_FrontFacing || vUV2.w>1.5) {
      vec3 q = cameraPosition+(vW-cameraPosition)*(uScan-cameraPosition.x)/(vW.x-cameraPosition.x);
      float s = abs(fract(q.y/${FLOOR_H.toFixed(1)}+.5)-.5)*${FLOOR_H.toFixed(1)}, a = max(fwidth(q.y),.02);
      vec3 room = vec3(1.,.66,.33)*(.42+.5*exp(-(${(FLOOR_H / 2).toFixed(1)}-s)*.2)*smoothstep(0.,1.6,s));
      outgoingLight = mix(mix(vec3(1.05), room, clamp((s-.26)/a+.5,0.,1.)), th, tm);
    }
    #endif
    outgoingLight = air(outgoingLight, vW) + scanLight(vW);`,
});
const trimMat = real => dress(lambert(), {
  key: 'trim', zoned: true, real,
  vHead: 'attribute vec4 aX; attribute vec3 aTint; varying vec4 vX; varying vec3 vT;',
  vPre: 'vX=aX; vT=aTint; \n#ifndef REAL\n transformed *= 1.-uModel;\n#endif\n',
  fHead: 'varying vec4 vX; varying vec3 vT;',
  albedo: /* glsl */`
    vec2 nz = texture2D(uNoise, vW.xz/31.).rg; float snowT = smoothstep(.55,.8,vWN.y)*smoothstep(.05,.45,uSnow*1.4-nz.y*.8);
    diffuseColor.rgb = mix(vX.x>.55 ? vec3(.26,.27,.29) : vec3(.40,.41,.43), vec3(1.5,1.58,1.7), snowT);`,
  out: /* glsl */`
    float up = smoothstep(.5,.8,vWN.y);
    outgoingLight += diffuseColor.rgb*${WARM}*(.42*exp(-vW.y/3.2)+.035*step(vX.x,.55))*(1.-up)*(1.-uDay*.4);
    float n1 = texture2D(uNoise, (vW.xz+vW.y*.7)/70.).r;
    vec3 th = pal(.10 + (vX.x + (n1-.5)*.3)*heatNow()); th *= .8+.28*clamp(dot(vWN,normalize(vec3(-.35,.75,.55)))*.5+.5,0.,1.);
    outgoingLight = mix(outgoingLight, vT*.6, modelMask(vW)); outgoingLight = mix(outgoingLight, th, thermalMask(vW));
    outgoingLight = air(outgoingLight, vW) + scanLight(vW);`,
});
// Окно: стекло с объёмом комнаты за ним и переплёт
const winGeo = (() => {
  const parts = [], q = new THREE.PlaneGeometry(1, 1); q.deleteAttribute('uv');
  q.setAttribute('aF', new THREE.Float32BufferAttribute([0, 0, 0, 0], 1)); parts.push(q);
  for (const [x, y, w, h] of [[0, .48, 1, .05], [0, -.48, 1, .05], [-.48, 0, .05, 1], [.48, 0, .05, 1], [-.16, 0, .046, 1]]) {
    const g = new THREE.BoxGeometry(w, h, .14); g.translate(x, y, .05); g.deleteAttribute('uv');
    g.setAttribute('aF', new THREE.Float32BufferAttribute(new Array(24).fill(1), 1)); parts.push(g);
  }
  return mergeGeometries(parts);
})();
const winMat = real => dress(new THREE.MeshBasicMaterial(), {
  key: 'win', zoned: true, real,
  vHead: 'attribute vec4 aX; attribute vec3 aTint; attribute float aF; varying vec4 vX; varying vec3 vT,vP,vR; varying float vF; varying vec2 vS;',
  vPre: 'vX=aX; vT=aTint; vF=aF;\n#ifndef REAL\n transformed *= 1.-uModel*aF; // в модели переплёт рисует шейдер, без ряби\n#endif\n',
  vPost: `vec3 ax=normalize(instanceMatrix[0].xyz), az=normalize(instanceMatrix[2].xyz); vS=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
    vP=vec3(position.xy*vS,0.); vec3 ray=wp.xyz-cameraPosition; vR=vec3(dot(ray,ax),ray.y,dot(ray,az));`,
  fHead: 'varying vec4 vX; varying vec3 vT,vP,vR; varying float vF; varying vec2 vS;',
  out: /* glsl */`
    float on = smoothstep(.10,.16,vX.x), warm = fract(vX.x*17.3);
    vec3 d = normalize(vR), p = vP; vec3 R = vec3(vS.x*.5+.25, 1.55, 6.);
    float tx=(sign(d.x)*R.x-p.x)/d.x, ty=(sign(d.y)*R.y-p.y)/d.y, tz=-R.z/min(d.z,-.001), t=min(tx,min(ty,tz));
    vec3 h = p+d*t; float deep = 1.-.45*clamp(-h.z/R.z,0.,1.);
    float lampY = exp(-(R.y-h.y)*.75);
    vec3 col = vec3(1.,.66,.33)*(.72+.70*lampY)*deep;
    if (t==ty && d.y>0.) col = vec3(1.,.80,.56)*(.75+1.5*smoothstep(.5,.3,abs(h.x))*step(-4.8,h.z)*step(h.z,-.8));
    if (t==ty && d.y<=0.) col *= .74;
    if (t==tz) col *= .85+.3*step(.0,sin(h.x*3.+vX.y*20.));
    col *= mix(vec3(1.10,.88,.62), vec3(1.05,1.0,.95), warm)*(.95+.75*vX.y);
    float blind = step(.72,fract(vX.y*7.1))*step(vP.y, 1.3)*step(1.25-2.*fract(vX.y*31.)*.8, vP.y); col = mix(col, vec3(1.,.74,.45)*.62, blind);
    col = mix(vec3(.035,.045,.06), col, mix(.06,1.,on));
    vec3 V = normalize(vW-cameraPosition); float fr = pow(1.-abs(dot(V,vWN)),4.); col += uFog*(.1+fr)*.4;
    vec3 frame = vec3(.07,.065,.06);
    float heat = heatNow(), tm = thermalMask(vW), mm = modelMask(vW);
    float n1 = texture2D(uNoise, (vW.xz+vW.y*.7)/90. + vec2(0.,uTime*.0015)).r;
    float T = .67 + .15*smoothstep(-1.2,1.2,vP.y) + (vX.y-.5)*.12 + (n1-.5)*.62 - .10*smoothstep(.3,.5,abs(vP.x)/vS.x);
    vec3 th = pal(.12 + T*heat), thF = pal(.10 + .60*heat);
    vec2 px = max(fwidth(vP.xy),vec2(.002)), ed = vS*.5-abs(vP.xy); float ln = .13;
    vec2 cov = clamp((ln+px*.5-ed)/px,0.,1.)*min(vec2(1.),ln*1.6/px+.25); float mull = clamp((.055+px.x*.5-abs(vP.x+vS.x*.16))/px.x,0.,1.)*min(1.,.11/px.x);
    vec3 mdl = mix(vT*.40, vec3(.96), max(max(cov.x,cov.y),mull));
    outgoingLight = mix(mix(col,th*1.06,tm), mix(frame,thF,tm), vF);
    outgoingLight = mix(outgoingLight, mdl, mm*(1.-tm));
    outgoingLight = air(outgoingLight, vW) + scanLight(vW);`,
});
const lineMat = dress(new THREE.MeshBasicMaterial(), {
  key: 'line', zoned: true, vHead: 'attribute vec4 aX; attribute vec3 aTint;',
  vPre: 'vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); transformed *= mix(vec3(1.)-step(sc,vec3(.3)), vec3(1.), uModel);',
  out: 'outgoingLight = air(vec3(.93), vW);',
});

const building = new THREE.Group();
const shell = new THREE.Mesh(shellGeometry(), shellMat(false)); shell.castShadow = shell.receiveShadow = true; shell.frustumCulled = false;
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const trimMesh = trim.mesh(boxGeo, trimMat(false)); trimMesh.castShadow = trimMesh.receiveShadow = true;
const winMesh = wins.mesh(winGeo, winMat(false));
const lineMesh = lines.mesh(boxGeo, lineMat); lineMesh.visible = false;
building.add(shell, trimMesh, winMesh, lineMesh); scene.add(building);
// Настоящее здание для шага 1: его срезает линия, а модель растёт отдельно
const real = new THREE.Group(); real.visible = false; scene.add(real);
for (const [src, mat] of [[shell, shellMat], [trimMesh, trimMat], [winMesh, winMat]]) {
  const m = src.isInstancedMesh ? new THREE.InstancedMesh(src.geometry, mat(true), src.count) : new THREE.Mesh(src.geometry, mat(true));
  if (src.isInstancedMesh) m.instanceMatrix = src.instanceMatrix;
  m.receiveShadow = src.receiveShadow; m.frustumCulled = false; real.add(m);
}

/* ---------- земля, холмы, горы ---------- */
const simplex = new SimplexNoise({ random: rnd });
const ns = (x, y) => simplex.noise(x, y);
function terrainH(x, z) {
  const r = Math.hypot(x, z); if (r < 165) return 0;
  const hill = ss(165, 460, r) * (4 + 8 * ns(x / 260, z / 260) + 3 * ns(x / 90, z / 90));
  let m = 0, a = 1, f = 1 / 620, sum = 0;
  for (let i = 0; i < 5; i++) { const k = 1 - Math.abs(ns(x * f + i * 7, z * f - i * 3)); m += k * k * a; sum += a; a *= .48; f *= 2.05; }
  return hill + ss(620, 1500, r) * (20 + 285 * (m / sum) ** 1.9);
}
{
  const S = 420, R = [0, 60, 110, 165]; for (let r = 180; r < 2100; r *= 1.034) R.push(r);
  const pos = [], idx = [];
  R.forEach((r, i) => { for (let j = 0; j < S; j++) { const a = j / S * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, terrainH(x, z), z); if (i) { const p = (i - 1) * S + j, q = (i - 1) * S + (j + 1) % S, s = i * S + j, t = i * S + (j + 1) % S; idx.push(p, q, s, q, t, s); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const ground = new THREE.Mesh(g, dress(lambert(), {
    key: 'ground',
    albedo: /* glsl */`
      vec4 L = land(vW); float far = step(${(MAP / 2 - 2).toFixed(1)}, max(abs(vW.x),abs(vW.z))); L = mix(L, vec4(90.,60.,0.,1.), far);
      vec2 nz = texture2D(uNoise, vW.xz/61.).rg, n2 = texture2D(uNoise, vW.xz/9.).rg; float n3 = texture2D(uNoise, vW.xz/330.).r;
      float path = smoothstep(.7,-.7, L.y + (nz.x-.5)*1.6);
      float melt = exp(-L.x/1.1);
      float cover = smoothstep(.05,.4, uSnow*1.5 - nz.x*.95 - melt*.35);
      vec3 grass = mix(vec3(.035,.058,.034), vec3(.062,.082,.042), nz.x)*(.7+.6*n2.y);
      vec3 snow = vec3(.62,.67,.75)*(.80+.22*nz.x+.10*n2.x)*(.86+.3*n3);
      vec3 rd = mix(vec3(.085,.09,.10), snow*.60, uSnow*(.35+.45*smoothstep(.35,.62,nz.x)));
      float rocky = smoothstep(.80,.62,vWN.y)*smoothstep(500.,900.,length(vW.xz));
      vec3 alb = mix(grass, snow, cover); alb = mix(alb, rd, path); alb = mix(alb, vec3(.10,.12,.15), rocky*.8);
      diffuseColor.rgb = alb;`,
    out: /* glsl */`
      float ao = 1.-.62*exp(-L.x/2.2)-.16*exp(-L.x/9.);
      outgoingLight *= ao;
      float spill = (.95*exp(-L.x/3.2)+.34*exp(-L.x/11.))*(.75+.5*n2.x)*step(.01,L.x);
      outgoingLight += diffuseColor.rgb*vec3(1.,.60,.29)*spill*(1.-uDay*.3);
      outgoingLight += diffuseColor.rgb*vec3(1.,.83,.62)*L.z*.62;
      float mm = modelMask(vW)*step(length(vW.xz),400.);
      vec2 g1 = abs(fract(vW.xz/10.+.5)-.5)*10.; float gl = smoothstep(.16,.03,min(g1.x,g1.y))*smoothstep(150.,60.,length(vW.xz));
      vec3 sheet = vec3(.028,.052,.085)*(.55+.45*ao) + vec3(.10,.16,.22)*gl*.42;
      outgoingLight = mix(outgoingLight, sheet, mm*smoothstep(560.,200.,length(vW.xz)));
      outgoingLight = coldView(outgoingLight*(1.-.35*thermalMask(vW)), .30*exp(-L.x/2.6)*heatNow()+.07*exp(-L.x/14.)*heatNow(), vW);
      outgoingLight = air(outgoingLight, vW) + scanLight(vW)*smoothstep(150.,70.,length(vW.xz))*.8;`,
  }));
  ground.receiveShadow = true; ground.renderOrder = 3; scene.add(ground);
}
// небо
const sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 48, 24), new THREE.ShaderMaterial({
  uniforms: U, side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 vW,vWN; void main(){ vW=position; vWN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }',
  fragmentShader: GLSL + /* glsl */`void main(){ vec3 d=normalize(vW); float h=max(d.y,0.);
    float c=texture2D(uNoise, d.xz/(h+.16)*.09+uTime*.0004).r;
    vec3 top=mix(vec3(.010,.017,.032),vec3(.03,.055,.10),uDay);
    vec3 s=mix(uFog,top,smoothstep(0.,.34,h)); s*=.82+.42*c;
    s+=vec3(.05,.075,.10)*exp(-pow(distance(d,normalize(vec3(-.5,.22,-.8))),2.)*7.);
    vec3 t=mix(pal(.13),pal(.02),smoothstep(0.,.3,h)); s=mix(s,t,.82*uThermal*(1.-.55*uDay));
    gl_FragColor=vec4(s,1.); }`,
}));
sky.frustumCulled = false; sky.renderOrder = 4; scene.add(sky);

/* ---------- деревья ---------- */
const NEAR = [];
function firGeometry(layers, points, rough) { // ярусы лап: звезда с провисшими концами
  const pos = [], idx = [], trunk = .07, n = points * 2;
  for (let k = 0; k < layers; k++) {
    const s = k / layers, step = (1 - trunk) / layers, y0 = trunk + (1 - trunk) * s ** .94, y1 = Math.min(1, y0 + step * 2.1), r = (.20 * (1 - s) ** .9 + .012) * (1 + (rnd() - .5) * rough * .5), base = pos.length / 3, tw = k * 2.4;
    pos.push(0, y1, 0);
    for (let i = 0; i < n; i++) { const tip = i % 2 === 0, a = i / n * Math.PI * 2 + tw + (rnd() - .5) * .16, q = r * (tip ? 1 : .56) * (1 + (rnd() - .5) * rough); pos.push(Math.cos(a) * q, y0 + (tip ? -.022 : .02) * (1 - s * .6), Math.sin(a) * q); }
    for (let i = 0; i < n; i++) idx.push(base, base + 1 + (i + 1) % n, base + 1 + i);
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals();
  const c = new THREE.CylinderGeometry(.010, .016, trunk + .05, 5, 1, true).toNonIndexed(); c.translate(0, trunk / 2, 0); c.deleteAttribute('uv'); return mergeGeometries([g, c]);
}
const treeMat = dress(lambert(), {
  key: 'tree',
  vPre: 'transformed *= 1.-uModel*smoothstep(0.,4.,uScan-instanceMatrix[3].x)*smoothstep(112.,96.,length(instanceMatrix[3].xz));',
  albedo: /* glsl */`vec4 L = land(vW); float off=step(${(MAP / 2 - 2).toFixed(1)}, max(abs(vW.x),abs(vW.z))); L=mix(L,vec4(90.,60.,0.,1.),off);
    float nz = texture2D(uNoise, vW.xz/7.+vW.y*.09).r; float s = smoothstep(.10,.50, vWN.y + (nz-.5)*.9 - .05)*smoothstep(.1,.6,uSnow*1.3-nz*.3);
    diffuseColor.rgb = mix(vec3(.022,.040,.034), vec3(.72,.78,.86), s*.92);`,
  out: /* glsl */`outgoingLight += diffuseColor.rgb*(vec3(1.,.6,.3)*.75*exp(-L.x/9.)*exp(-vW.y/9.) + vec3(1.,.83,.62)*L.z*.5*exp(-vW.y/6.));
    float mm = modelMask(vW); outgoingLight = mix(outgoingLight, vec3(.05,.085,.125)*(.6+.8*max(vWN.y,0.)), mm*smoothstep(560.,200.,length(vW.xz)));
    outgoingLight = air(coldView(outgoingLight, .02, vW), vW);`,
});
function forest(list, geo, shadow) {
  const mesh = new THREE.InstancedMesh(geo, treeMat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0);
  list.forEach(([x, z, h, w], i) => mesh.setMatrixAt(i, m.compose(new V3(x, terrainH(x, z) - .1, z), q.setFromAxisAngle(up, rnd() * 6.28), new V3(h * w, h, h * w))));
  mesh.castShadow = shadow; mesh.frustumCulled = false; scene.add(mesh);
}
{
  const near = NEAR, mid = [], far = [];
  // у здания: несколько отдельных групп
  for (const [x, z, h] of [[-33, 50, 12], [-38, 54, 9], [-28, 56, 10.5], [26, 78, 9], [31, 84, 12], [22, 85, 10.5], [-27, 80, 8], [40, 14, 12], [46, 19, 9.5], [38, 22, 10.5], [52, 6, 11], [-24, -4, 12], [-30, -9, 10], [-22, -14, 13], [-40, 2, 11], [-46, 10, 9], [22, -50, 13], [28, -58, 11], [34, -47, 12], [15, -62, 10], [70, 32, 11], [76, 25, 9], [64, 22, 12.5], [-62, -10, 12], [-70, -2, 10], [-78, 8, 13]]) near.push([x, z, h, 1 + rnd() * .15]);
  for (let i = 0; i < 9000 && near.length < 330; i++) {
    const a = rnd() * 6.283, r = 100 + rnd() * 75, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (wallDist(x, z) < 17 || pathDist(x, z) < 5 || ns(x / 55, z / 55) < .12 || (z > 55 && Math.abs(x + 12) < 62)) continue;
    near.push([x, z, 8 + rnd() * 7, .95 + rnd() * .3]);
  }
  for (let i = 0; i < 9000 && mid.length < 620; i++) { const a = rnd() * 6.283, r = 172 + rnd() * 170, x = Math.cos(a) * r, z = Math.sin(a) * r; if (ns(x / 80, z / 80) < .08 || pathDist(x, z) < 6) continue; mid.push([x, z, 9 + rnd() * 8, .95 + rnd() * .35]); }
  for (let i = 0; i < 20000 && far.length < 2300; i++) { const a = rnd() * 6.283, r = 330 + rnd() ** 1.3 * 560, x = Math.cos(a) * r, z = Math.sin(a) * r; if (ns(x / 150, z / 150) < .02) continue; far.push([x, z, 9 + rnd() * 8, 1.2 + rnd() * .5]); }
  forest(near, firGeometry(14, 8, .3), true); forest(mid, firGeometry(8, 6, .3), false); forest(far, firGeometry(4, 4, .2), false);
}

/* ---------- чертёж: план этажа, который остаётся за линией ---------- */
let plan;
{
  const EXT = 224, N = 3072, k = N / EXT, OZ = 12, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, N, N);
  c.setTransform(k, 0, 0, k, N / 2, N / 2 - OZ * k); c.lineCap = 'square';
  const mix2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const line = (pts, w, v, dash = []) => { c.setLineDash(dash); c.lineWidth = w; c.strokeStyle = `rgb(${v},${v},${v})`; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.stroke(); };
  const ring = (x, z, r, w, v) => { c.setLineDash([]); c.lineWidth = w; c.strokeStyle = `rgb(${v},${v},${v})`; c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke(); };
  const fill = (pts, v) => { c.fillStyle = `rgb(${v},${v},${v})`; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.fill(); };
  // участок: дорожка, деревья, места стоянки
  for (const s of [-1, 1]) line(PATHS[0].pts.map(([x, z]) => [x + s * PATHS[0].w, z]), .3, 95);
  for (const [x, z, h] of NEAR) if (Math.hypot(x, z) < 100) { ring(x, z, h * .2, .26, 100); line([[x - .5, z], [x + .5, z]], .22, 100); line([[x, z - .5], [x, z + .5]], .22, 100); }
  for (let i = 0; i <= 12; i++) line([[PARK.x - 19 + i * 3.1, PARK.z - 3], [PARK.x - 19 + i * 3.1, PARK.z + 5]], .22, 90);
  for (const b of [...B.slice(1), B[0]]) {
    const [p0, p1, p2, p3] = b.poly, core = b.id === 'core', [a0, a1, d0, d1] = core ? [p0, p3, p1, p2] : [p0, p1, p3, p2];
    const L = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]), n = Math.round(L / 7), P = (s, t) => mix2(mix2(a0, a1, s), mix2(d0, d1, s), t);
    if (!core && !b.next) { const e = P(1.32, .5); line([P(0, .5), e], .24, 120, [3, 1, .6, 1]); ring(...P(1.32 + 2.2 / L, .5), 2.1, .36, 190); }
    fill(b.poly, core ? 30 : 24);
    for (const t of [.4, .6]) line([P(0, t), P(1, t)], .28, 170); // коридор
    for (let i = 1; i < n; i++) for (const [t0, t1] of [[0, .4], [.6, 1]]) line([P(i / n, t0), P(i / n, t1)], .28, 170);
    for (const e of b.edges) {
      if (e.from > 90 && !core) { line([e.p, e.q], .3, 170); continue; }
      line([e.p, e.q], .95, 255);
      for (let j = 0; j < e.bays; j++) { const m = mix2(e.p, e.q, (j + .5) / e.bays), h = .95; line([[m[0] - e.d[0] * h, m[1] - e.d[1] * h], [m[0] + e.d[0] * h, m[1] + e.d[1] * h]], .36, 30); } // окна в стене
    }
  }
  const px = c.getImageData(0, 0, N, N).data, one = new Uint8Array(N * N); for (let i = 0; i < one.length; i++) one[i] = px[i * 4];
  const tx = new THREE.DataTexture(one, N, N, THREE.RedFormat); tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 16; tx.needsUpdate = true;
  const g = new THREE.PlaneGeometry(EXT, EXT); g.rotateX(-Math.PI / 2); g.translate(0, .06, OZ);
  plan = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uPlan: { value: tx } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW,vWN; varying vec2 vU; void main(){ vW=position; vWN=vec3(0.,1.,0.); vU=vec2(uv.x,1.-uv.y); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: GLSL + `uniform float uBuild; uniform sampler2D uPlan; varying vec2 vU; void main(){ float d=uScan-vW.x; if(d<0.) discard; float v=texture2D(uPlan,vU).r; float a=clamp(v*1.25,0.,1.)*uModel*(1.-uThermal)*(1.-.72*smoothstep(105.,165.,uBuild)); // готовая модель важнее чертежа
 gl_FragColor=vec4(mix(vec3(.62,.80,.95),vec3(1.),v)*(1.+.9*exp(-d/9.)),a); }` }));
  plan.renderOrder = 4.5; plan.visible = false; scene.add(plan);
}

/* ---------- люди, машины, фонари ---------- */
const propMat = dress(lambert({ vertexColors: true }), {
  key: 'prop', vHead: 'attribute vec3 aCol; varying vec3 vC;', vPre: 'vC=aCol; transformed *= 1.-uModel*smoothstep(0.,3.,uScan-instanceMatrix[3].x);', fHead: 'varying vec3 vC;',
  albedo: 'vec4 L=land(vW); vec3 k=vColor.rgb; float glow=step(1.5,k.r); diffuseColor.rgb = k.b<.02 ? vC : min(k,vec3(1.)); if(k.g>.9 && k.r<1.5) diffuseColor.rgb = mix(vC, vec3(.75,.8,.88), uSnow*.85);',
  out: 'outgoingLight += diffuseColor.rgb*(vec3(1.,.6,.3)*.6*exp(-L.x/8.)+vec3(1.,.83,.62)*L.z*.6); if(glow>.5) outgoingLight=k*.75; outgoingLight = air(mix(outgoingLight, glow>.5?pal(.42):pal(.2+.12*step(vC.b,.0)), thermalMask(vW)*.9), vW);',
});
const paint = (g, r, gg, b) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [r, gg, b][i % 3]), 3)); return g; };
const slab = (w, h, d, x, y, z, tw = 1, td = 1) => { const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * tw); p.setZ(i, p.getZ(i) * td); } g.translate(x, y, z); const q = g.toNonIndexed(); q.computeVertexNormals(); return q; };
function props(geo, list) {
  const g = geo.clone(); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(o => { const c = lin(o.c); return [c.r, c.g, c.b]; })), 3));
  const mesh = new THREE.InstancedMesh(g, propMat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0);
  list.forEach((o, i) => mesh.setMatrixAt(i, m.compose(new V3(o.x, 0, o.z), q.setFromAxisAngle(up, o.a || 0), new V3(1, 1, 1).multiplyScalar(o.s || 1))));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
}
{ // машина: кузов, салон, стёкла, снег на крыше, фары
  const wheels = [[-1.35, .82], [1.35, .82], [-1.35, -.82], [1.35, -.82]].map(([x, z]) => { const w = new THREE.CylinderGeometry(.34, .34, .24, 10); w.rotateX(Math.PI / 2); w.translate(x, .34, z); return paint(w, .02, .02, .03); });
  const car = mergeGeometries([paint(slab(4.4, .62, 1.82, 0, .66, 0, .97, .94), 1, 0, 0), paint(slab(2.5, .55, 1.62, -.2, 1.23, 0, .72, .84), .02, .03, .045), paint(slab(1.75, .12, 1.36, -.2, 1.55, 0, .96, .94), .5, 1, .5), paint(slab(.9, .05, 1.5, 1.5, .99, 0), .5, 1, .5),
    paint(slab(.06, .16, .36, 2.2, .72, .6), 2.2, 2.0, 1.6), paint(slab(.06, .16, .36, 2.2, .72, -.6), 2.2, 2.0, 1.6), paint(slab(.06, .14, .4, -2.2, .76, .6), 1.6, .12, .06), paint(slab(.06, .14, .4, -2.2, .76, -.6), 1.6, .12, .06), ...wheels]);
  const cols = ['#5d6570', '#22272e', '#8b9097', '#3a2a26', '#1c2a3c', '#a5a9ad', '#30363d'], list = [], c = Math.cos(PARK.rot), s = Math.sin(PARK.rot);
  for (let i = 0; i < 12; i++) if (![2, 7, 8].includes(i)) { const u = -17.5 + i * 3.1, v = 2.6; list.push({ x: PARK.x + u * c + v * s, z: PARK.z - u * s + v * c, a: Math.PI / 2 + PARK.rot, c: cols[i % 7] }); }
  list.push({ x: 28, z: 118, a: -.02, c: '#20262d' }, { x: -98, z: 129, a: 2.95, c: '#6d747c' }, { x: 92, z: 114.5, a: .22 + Math.PI, c: '#2b3440' });
  props(car, list);
  const man = mergeGeometries([paint(new THREE.CapsuleGeometry(.27, .62, 3, 8).translate(0, 1.08, 0), 1, 0, 0), paint(new THREE.CylinderGeometry(.11, .08, .8, 6).translate(-.11, .4, 0), .015, .015, .03), paint(new THREE.CylinderGeometry(.11, .08, .8, 6).translate(.11, .4, .1), .015, .015, .03), paint(new THREE.SphereGeometry(.155, 8, 6).translate(0, 1.72, 0), .3, .2, .15)]);
  const coats = ['#1d232b', '#3b2622', '#27323d', '#4a463f', '#15181d'];
  props(man, [[-3, 40], [-4.2, 40.6], [-6.5, 57], [-2, 63], [-7.2, 66.4], [-8.4, 66], [-10, 79], [-13.5, 88], [-12.3, 88.8], [2, 41], [-9, 44], [-31, 100], [-40, 99], [-19, 105]].map(([x, z], i) => ({ x, z, a: rnd() * 6, c: coats[i % 5], s: .95 + rnd() * .12 })));
  const lamp = mergeGeometries([paint(new THREE.CylinderGeometry(.06, .1, 5.4, 6).translate(0, 2.7, 0), .06, .065, .075), paint(new THREE.CylinderGeometry(.34, .2, .42, 10).translate(0, 5.55, 0), 2.6, 2.2, 1.65), paint(new THREE.CylinderGeometry(.1, .42, .14, 10).translate(0, 5.83, 0), .5, 1, .5)]);
  props(lamp, LAMPS.map(([x, z]) => ({ x, z, c: '#111111' })));
}

/* ---------- свет ---------- */
const moon = new THREE.DirectionalLight('#a9c4ee', .92); moon.position.set(-150, 135, -95); moon.castShadow = true;
Object.assign(moon.shadow.camera, { left: -135, right: 135, top: 120, bottom: -120, near: 20, far: 460 });
moon.shadow.mapSize.set(4096, 4096); moon.shadow.bias = -.0004; moon.shadow.normalBias = .12; moon.shadow.radius = 3; moon.shadow.intensity = .72;
const hemi = new THREE.HemisphereLight('#5f7ba6', '#2a3140', .40);
scene.add(moon, hemi);

/* ---------- тёплый воздух ---------- */
let plumeMesh;
{
  const g = new THREE.InstancedBufferGeometry(); const p = new THREE.PlaneGeometry(1, 1); p.translate(0, .5, 0); g.index = p.index; g.attributes.position = p.attributes.position; g.attributes.uv = p.attributes.uv;
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(plumes.flatMap(q => [q[0], q[1], q[2], q[5]])), 4));
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(plumes.flatMap(q => [q[3], q[4], q[6]])), 3)); g.instanceCount = plumes.length;
  const m = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    vertexShader: /* glsl */`attribute vec4 aP; attribute vec3 aS; uniform float uTime,uHeatA; varying vec3 vW,vWN; varying vec2 vU; varying float vSd,vK;
      void main(){ vec3 r=normalize(cross(vec3(0,1,0),cameraPosition-aP.xyz)); vU=uv; vSd=aP.w; vK=aS.z;
        vec3 w=aP.xyz+r*position.x*aS.x*(1.+.9*uv.y)+vec3(0,1,0)*position.y*aS.y; w.x+=uv.y*uv.y*(3.5+2.*sin(uTime*.25+aP.w*6.)); w.z+=uv.y*uv.y*1.5;
        vW=w; vWN=vec3(0,1,0); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: GLSL + /* glsl */`varying vec2 vU; varying float vSd,vK;
      void main(){ float h=heatNow(), v=clamp(vU.y,0.,1.), t=uTime*(.035+.02*vSd);
        float wob=(texture2D(uNoise, vec2(vSd*3.1, v*.35-t*1.1)).r-.5)*.55*v;
        float x=(vU.x-.5)*2.+wob;
        float n=texture2D(uNoise, vec2(x*.16+vSd*7., v*.13-t*.6)).r*.62+texture2D(uNoise, vec2(x*.34+vSd*3., v*.26-t*1.1)).r*.38;
        float side=1.-smoothstep(.1,.95,abs(x));
        float body=smoothstep(0.,.14,v)*pow(1.-v,1.7+1.6*(1.-h))*side*smoothstep(.30,.78,n);
        float th=thermalMask(vW), cold=(1.-uThermal)*(1.-uModel);
        float a=body*vK*(th*h*.34);
        vec3 c=pal(.20+.52*h*pow(1.-v,1.5)*(.6+.6*n));
        float a0=body*.055*cold*uSnow; vec3 c0=vec3(.62,.66,.72);
        gl_FragColor=vec4(c*a+c0*a0, a*.55+a0); if(gl_FragColor.a<.002) discard; }`,
  });
  plumeMesh = new THREE.Mesh(g, m); plumeMesh.frustumCulled = false; plumeMesh.renderOrder = 5; scene.add(plumeMesh);
}
/* ---------- снегопад ---------- */
let flakes;
{
  const n = 3400, p = new Float32Array(n * 3), k = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([rnd(), rnd(), rnd()], i * 3); k[i] = rnd(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
  const uH = { value: 1 };
  flakes = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uH }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`attribute float aK; uniform float uTime,uSnow,uH; varying float vA; varying vec3 vW,vWN;
      void main(){ vec3 b=vec3(300.,95.,300.); vec3 q=position; q.y=fract(q.y-uTime*(.016+.012*aK)); q.x=fract(q.x+uTime*.006+.006*sin(uTime*.5+aK*40.)); q.z=fract(q.z+.004*cos(uTime*.4+aK*30.));
        vec3 w=(q-vec3(.5,0.,.5))*b+vec3(0.,-1.,25.); vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv; float s=uH*(.20+.22*aK)/-mv.z*2.0; gl_PointSize=clamp(s,1.4,uH*.011);
        vA=smoothstep(12.,60.,-mv.z)*(.30+.6*aK)*min(1.,s/1.4)*step(aK*.9,uSnow); vW=w; vWN=vec3(0.); }`,
    fragmentShader: GLSL + 'varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=vA*(1.-smoothstep(.25,1.,r))*(1.-.78*uThermal)*(1.-uModel*.8); gl_FragColor=vec4(mix(vec3(.80,.87,.96),pal(.25),uThermal),a); }',
  }));
  flakes.frustumCulled = false; flakes.renderOrder = 6; flakes.userData.uH = uH; scene.add(flakes);
}

/* ---------- постобработка: сглаживание, мягкое свечение, тон ---------- */
const PACKED = { type: THREE.HalfFloatType, format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' }; // вдвое легче для встроенной графики
const rtMain = new THREE.WebGLRenderTarget(4, 4, { ...PACKED, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
const past = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { ...PACKED, depthBuffer: false }));
const small = [0, 1, 2].map(() => [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { ...PACKED, depthBuffer: false })));
const pass = (fs, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv;' + fs }));
const down = pass(`uniform sampler2D t; uniform vec2 px; uniform float cut; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1., (i==0||i==2)?-1.:1.); vec3 s=min(texture2D(t,vUv+o*px).rgb,vec3(2.5)); float l=max(s.r,max(s.g,s.b)); c+=s*smoothstep(cut,cut+.5,l+step(cut,0.)); } gl_FragColor=vec4(c*.25,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
const blur = pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,vUv).rgb*.227; c+=(texture2D(t,vUv+px*1.385).rgb+texture2D(t,vUv-px*1.385).rgb)*.316; c+=(texture2D(t,vUv+px*3.231).rgb+texture2D(t,vUv-px*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
const final = pass(`uniform sampler2D t,a,b,c; uniform float uTime,glow; 
  float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  void main(){ vec3 s=texture2D(t,vUv).rgb; s+=glow*(texture2D(a,vUv).rgb*.30+texture2D(b,vUv).rgb*.36+texture2D(c,vUv).rgb*.40);
    s=mix(s, .72+.28*(1.-exp(-(s-.72)/.28)), step(.72,s));
    vec2 q=(vUv-vec2(.5,.56))*vec2(1.,.92); s*=1.-.42*smoothstep(.30,.78,length(q));
    s=mix(s*12.92, 1.055*pow(max(s,vec3(1e-5)),vec3(1./2.4))-.055, step(.0031308,s));
    s+=(h(gl_FragCoord.xy+fract(uTime)*61.)-.5)*(1.6/255.); gl_FragColor=vec4(s,1.); }`,
  { t: { value: null }, a: { value: null }, b: { value: null }, c: { value: null }, uTime: U.uTime, glow: { value: .62 } });
// Сглаживание накоплением: каждый кадр сдвинут на долю пикселя, прошлый кадр переносится по глубине.
const taa = pass(`uniform sampler2D t,h,d; uniform vec2 px,jit; uniform mat4 inv,prev; uniform float keep; uniform vec2 moving;
  vec3 yc(vec3 c){ c=c/(1.+max(c.r,max(c.g,c.b))); return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); }
  vec3 rgb(vec3 y){ vec3 c=max(vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z),0.); return c/max(1.-max(c.r,max(c.g,c.b)),.02); }
  void main(){ float z=1.; vec3 m=vec3(0.),q=vec3(0.),cur=vec3(0.); float ws=0.;
    for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){ vec2 o=vec2(float(i),float(j)); vec3 c=yc(texture2D(t,vUv+o*px).rgb); m+=c; q+=c*c; vec2 e=o-jit; float w=exp(-2.2*dot(e,e)); cur+=c*w; ws+=w; if(i==0||j==0) z=min(z,texture2D(d,vUv+o*px).r); }
    m/=9.; cur/=ws; vec3 sd=sqrt(max(q/9.-m*m,0.));
    vec4 w=inv*vec4(vec3(vUv,z)*2.-1.,1.); vec4 p=prev*vec4(w.xyz/w.w,1.); vec2 u=p.xy/p.w*.5+.5;
    vec2 S=u/px, c0=floor(S-.5)+.5, f=S-c0; vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w12=w1+w2;
    vec2 a=(c0-1.)*px, b=(c0+w2/w12)*px, c=(c0+2.)*px;
    vec4 H=vec4(texture2D(h,vec2(b.x,a.y)).rgb,1.)*w12.x*w0.y+vec4(texture2D(h,vec2(a.x,b.y)).rgb,1.)*w0.x*w12.y+vec4(texture2D(h,b).rgb,1.)*w12.x*w12.y+vec4(texture2D(h,vec2(c.x,b.y)).rgb,1.)*w3.x*w12.y+vec4(texture2D(h,vec2(b.x,c.y)).rgb,1.)*w12.x*w3.y;
    vec3 old=yc(max(H.rgb/H.a,0.)); vec3 r=(old-m)/max(sd*1.35,vec3(1e-4)); float k=max(abs(r.x),max(abs(r.y),abs(r.z))); if(k>1.) old=m+(old-m)/k;
    float g=(u.x<0.||u.x>1.||u.y<0.||u.y>1.)?0.:keep; vec3 P=w.xyz/w.w; if(P.x>moving.x && P.x<moving.y && abs(P.z)<100. && P.y>-1. && P.y<30.) g=min(g,.6); gl_FragColor=vec4(rgb(mix(cur,old,g)),1.); }`,
  { t: { value: null }, h: { value: null }, d: { value: null }, px: { value: new THREE.Vector2() }, jit: { value: new THREE.Vector2() }, inv: { value: new THREE.Matrix4() }, prev: { value: new THREE.Matrix4() }, keep: { value: 0 }, moving: { value: new THREE.Vector2(1, 0) } }); // moving: полоса, где зоны раздвигаются
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const vp = new THREE.Matrix4(); let tick = 0, fresh = true;
function renderFrame() {
  camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  const u0 = taa.material.uniforms, w = rtMain.width, h = rtMain.height, k = tick++ % 8 + 1, jx = halton(k, 2) - .5, jy = halton(k, 3) - .5;
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); u0.inv.value.copy(vp).invert();
  camera.projectionMatrix.elements[8] += jx * 2 / w; camera.projectionMatrix.elements[9] += jy * 2 / h; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  renderer.setRenderTarget(rtMain); renderer.render(scene, camera);
  camera.updateProjectionMatrix();
  const cur = past[tick % 2], old = past[(tick + 1) % 2];
  u0.t.value = rtMain.texture; u0.d.value = rtMain.depthTexture; u0.h.value = old.texture; u0.px.value.set(1 / w, 1 / h); u0.jit.value.set(-jx, -jy); u0.keep.value = fresh ? 0 : .91; fresh = false;
  if (st.step === 1 ? A.build < 175 : A.expl > .01) u0.moving.value.set(st.step === 1 ? A.build - 100 : -110, st.step === 1 ? A.scan + 3 : 110); else u0.moving.value.set(1, 0);
  renderer.setRenderTarget(cur); taa.render(renderer); u0.prev.value.copy(vp);
  let src = cur;
  small.forEach(([A, Bt], i) => {
    down.material.uniforms.t.value = src.texture; down.material.uniforms.px.value.set(1 / src.width, 1 / src.height); down.material.uniforms.cut.value = i ? 0 : .42;
    renderer.setRenderTarget(A); down.render(renderer);
    blur.material.uniforms.t.value = A.texture; blur.material.uniforms.px.value.set(1 / A.width, 0); renderer.setRenderTarget(Bt); blur.render(renderer);
    blur.material.uniforms.t.value = Bt.texture; blur.material.uniforms.px.value.set(0, 1 / A.height); renderer.setRenderTarget(A); blur.render(renderer); src = A;
  });
  const u = final.material.uniforms; u.t.value = cur.texture; u.a.value = small[0][0].texture; u.b.value = small[1][0].texture; u.c.value = small[2][0].texture;
  renderer.setRenderTarget(null); final.render(renderer);
}

/* ---------- камера ---------- */
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = .06; controls.rotateSpeed = .55;
controls.minPolarAngle = .92; controls.maxPolarAngle = 1.46;
const TARGET = new V3(5, 5, 8); controls.target.copy(TARGET);
const rad = Math.PI / 180;
const SHOTS = [ // азимут, наклон, расстояние
  { az: -12, pol: 82, d: 212 }, { az: -13, pol: 62, d: 236 }, { az: -14, pol: 79, d: 220 }, { az: -2, pol: 78, d: 220 },
];
const shotOf = i => narrow ? { ...SHOTS[i], pol: SHOTS[i].pol - (i === 1 ? 6 : 15) } : SHOTS[i]; // в узком окне смотрим круче: здание занимает больше высоты
const cam = { az: -24, pol: 70, d: 232, drift: 0, touched: 0 };
let fit = 1;

/* ---------- размеры ---------- */
const DPR = Math.min(devicePixelRatio || 1, 1.5);
let dpr = DPR, W = 1, H = 1, narrow = false;
function resize() {
  W = innerWidth; H = innerHeight; narrow = W <= 1000 || W / H < 1.1;
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  fresh = true; rtMain.setSize(w, h); past.forEach(r => r.setSize(w, h)); small.forEach((p, i) => p.forEach(r => r.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))));
  camera.aspect = W / H; camera.fov = narrow ? 40 : 31;
  const half = Math.tan(camera.fov * rad / 2) * camera.aspect; fit = Math.max(1, (narrow ? .455 : .478) / half);
  shiftView(); $('#labels').style.setProperty('--k', narrow ? .8 : clamp(H / 1080, .5, 1.6));
  controls.minDistance = 95 * fit; controls.maxDistance = 250 * fit;
  flakes.userData.uH.value = h / Math.tan(camera.fov * rad / 2) / 2;
  foot();
}
function foot() { document.documentElement.style.setProperty('--foot', $('footer').offsetHeight + 24 + 'px'); } // где кончается линия раздела

let lift = -1; // насколько сцена поднята над нижней панелью, доля высоты
function shiftView(to) { lift = to ?? (lift < 0 ? liftGoal() : lift); camera.setViewOffset(W, H, 0, H * lift, W, H); }
const liftGoal = () => narrow ? (st.step > 1 ? .13 : .07) : st.step === 1 ? .085 : .075;

/* ---------- подписи на модели ---------- */
const CORE_T = { ru: 'Главный корпус', kk: 'Бас корпус' }, WING_T = { ru: 'Крыло', kk: 'Қанат' };
const LABELS = [
  { t: CORE_T, p: [0, 17, -6], h: 92 }, { t: WING_T, p: [-56, 15.5, 32], h: 54, low: [-66, 0, 47] }, { t: WING_T, p: [60, 7.6, 71], h: 50, low: [46, 0, 74] },
  { t: WING_T, p: [60, 15.5, -24], h: 50 }, { t: WING_T, p: [-32, 12, -55], h: 44 },
].map(l => { const e = document.createElement('div'); e.className = 'lb'; e.append(document.createElement('span')); e.style.setProperty('--h', l.h); $('#labels').append(e); return { ...l, e, v: new V3() }; });

/* ---------- цифры ---------- */
const base = CASE.base, prop = CASE.proposed, ZONES = B.reduce((s, b) => s + b.floors, 0);
const HMAX = Math.max(...base.heat), heatOf = v => Math.pow(v / HMAX, .8);
const cum = base.el.map((e, i) => e + base.heat[i]).reduce((a, v) => (a.push((a.at(-1) || 0) + v), a), []);
const SNOW = [1, 1, .72, .22, 0, 0, 0, 0, 0, .12, .6, 1], DAY = [0, .05, .25, .5, .8, 1, 1, .85, .55, .3, .08, 0];
const at = (arr, m) => { const i = Math.floor(clamp(m, 0, 11)), k = ss(0, 1, clamp(m, 0, 11) - i); return lerp(arr[i], arr[Math.min(11, i + 1)], k); };
const IN = {
  ru: ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'],
  kk: ['қаңтарда', 'ақпанда', 'наурызда', 'сәуірде', 'мамырда', 'маусымда', 'шілдеде', 'тамызда', 'қыркүйекте', 'қазанда', 'қарашада', 'желтоқсанда'],
};
const num = n => mln(n).split('\u00a0')[0]; // 110 304 201 → «110,3»
const LESS = { ru: 'меньше 0,1\u00a0млн\u00a0₸', kk: '0,1\u00a0млн\u00a0₸-ден аз' };
const month = k => k * 1000 < 5e4 ? tr(LESS) : mln(k * 1000); // месяц приходит в тысячах тенге; летом тепла почти нет, но это не ноль
const word = (n, a, b, c) => { const d = n % 100, u = n % 10; return d > 10 && d < 20 ? c : u === 1 ? a : u > 1 && u < 5 ? b : c; };
$('#save').textContent = num(SAVING); $('#pct').textContent = Math.round(SAVING_PCT) + '\u00a0%';
const YMAX = Math.max(...base.el.map((e, i) => e + base.heat[i]));
const cols = MON.ru.map((s, i) => {
  const e = document.createElement('div'); e.className = 'm'; e.innerHTML = `<div class="col"><div class="ghost"></div><div class="el"></div><div class="ht"></div></div><span></span>`; $('#bars').append(e);
  const [g, el, ht] = e.querySelectorAll('.col div'); g.style.height = (base.el[i] + base.heat[i]) / YMAX * 100 + '%'; return { e, g, el, ht, i };
});
const put = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const digits = (el, s) => { // крупное число: каждая цифра в своей ячейке, счётчик не дрожит
  if (el.dataset.s === s) return; el.dataset.s = s;
  while (el.children.length < s.length) el.append(document.createElement('i'));
  while (el.children.length > s.length) el.lastChild.remove();
  [...s].forEach((c, i) => { const k = el.children[i]; put(k, c); k.className = c === ',' ? 'sep' : ''; });
};
/* ---------- язык: меняются только надписи, сцена и ход шага остаются как есть ---------- */
$('#lang').append(...LANGS.map(([id, name]) => { const b = document.createElement('button'); b.type = 'button'; b.lang = b.dataset.l = id; b.textContent = name; b.addEventListener('click', () => setLang(id)); return b; }));
function relabel() {
  $('#place').textContent = tr(CASE.name); $('#note').textContent = tr(NOTE);
  LABELS.forEach(l => { l.e.firstChild.textContent = tr(l.t); });
  cols.forEach(q => { q.e.lastChild.textContent = MON[lang][q.i]; });
  document.querySelectorAll('#lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === lang));
}
onLang(() => {
  relabel(); foot();
  if (/^#(ru|kk)$/.test(location.hash)) try { history.replaceState(null, '', '#' + lang); } catch {} // обновление страницы не вернёт прежний язык
});
apply(); relabel();
document.fonts.ready.then(foot);
for (const f of ['400 16px Onest', '700 16px Oswald']) document.fonts.load(f, 'ӘҚ₸'); // казахские буквы готовы до переключения

/* ---------- сценарий ---------- */
const DUR = [7, 9.4, 10.6, 7.5], WAIT = 6;
const st = { step: 0, t: 0, auto: true, userSplit: null, userMonth: null, first: true };
const A = { scan: -110, build: 1e4, model: 0, expl: 0, thermal: 0, front: 0, month: 0, split: 1.02, bars: 0, fall: 0 }; // текущие величины
const io = x => x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2;
const SPEED = 37; // скорость линии, м/с
function goal(step, t) { // что должно быть на экране в момент t шага
  const g = { scan: -110, build: 1e4, model: 0, expl: 0, thermal: 0, front: 0, month: 0, split: 1.02, bars: 0, fall: 0 };
  if (step === 1) { g.model = 1; const run = -96 + (t - .6) * SPEED, over = Math.max(0, run - 108) / SPEED; g.scan = t < .6 ? lerp(-700, -96, 1 - (1 - t / .6) ** 3) : run + (over / 1.3) ** 2 * 700; g.build = run; g.expl = 1; }
  if (step > 1) { g.scan = 2600; g.thermal = 1; g.front = 5000; }
  if (step === 2) { g.thermal = ss(.2, .9, t); g.front = lerp(10, 420, io(clamp((t - .2) / 3)) ** 1.25) + clamp((t - 3) / 1.5) ** 2 * 4600; g.bars = clamp((t - 2) / 7.4) * 12; g.month = clamp(g.bars - .5, 0, 11); }
  if (step === 3) { g.bars = 12; g.month = 0; const s = t < 3.4 ? lerp(1.02, .24, io(clamp((t - .7) / 2.7))) : lerp(.24, .5, io(clamp((t - 3.6) / 1.9))); g.split = s; g.fall = io(clamp((t - .7) / 2.7)); }
  if (st.userMonth !== null && step > 1) { g.month = st.userMonth; }
  if (st.userSplit !== null && step === 3) { g.split = st.userSplit; g.fall = 1; }
  return g;
}
function go(step, o = {}) {
  step = clamp(step, 0, 3); const from = st.step; const instant = o.instant || REDUCED;
  st.step = step; st.t = st.t0 = instant ? DUR[step] : 0; st.auto = true; st.userMonth = null; st.userSplit = null; st.first = false;
  document.body.dataset.step = step; cam.touched = 0; cam.drift = 0;
  if (calm > 240 && dpr < DPR && raises < 3) { raises++; calm = 0; dpr = Math.min(DPR, dpr + .15); resize(); } // видеокарта освободилась: возвращаем чёткость на смене шага
  if (step === 1 && from !== 1) { A.scan = -700; A.build = -700; A.model = 1; A.expl = 1; }
  if (step === 2 && from < 2) { A.front = 0; A.month = 0; }
  if (step === 3) A.split = 1.02;
  document.querySelectorAll('.say>div').forEach((d, i) => d.classList.toggle('on', i === step));
  document.querySelectorAll('nav button').forEach((b, i) => { b.classList.toggle('done', i < step); i === step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); b.lastElementChild.style.transform = ''; });
  $('#next').classList.toggle('end', step === 3);
  if (instant) { fresh = true; Object.assign(A, goal(step, 99)); const s = shotOf(step); Object.assign(cam, { az: s.az, pol: s.pol, d: s.d }); }
  demo.step = step; foot();
}
const demo = window.demo = { go, step: 0 };
const next = () => go(st.step === 3 ? 0 : st.step + 1);
const ease = (cur, to, dt, k) => cur + (to - cur) * (1 - Math.exp(-dt * k));

function advance(dt) {
  st.t += dt; const { step, t } = st, g = goal(step, t);
  // прямые величины идут по сценарию, остальные догоняют плавно
  if (step === 1) { A.scan = Math.min(g.scan, 2600); A.build = g.build; }
  else {
    A.build = A.build > 400 ? 1e4 : Math.max(-120, A.build) + dt * 420; // ушли с шага посреди стройки: быстро достраиваем
    if (step > 1 || A.model >= .02) A.scan = Math.max(-120, A.scan, ease(A.scan, 2600, dt, 6)); else A.scan = -700;
  }
  A.model = ease(A.model, g.model, dt, step === 0 ? 5 : 2.4); if (A.model < .004) A.model = 0;
  A.expl = ease(A.expl, g.expl, dt, 2.6); if (A.expl < .002) A.expl = 0;
  A.thermal = step === 2 ? Math.max(A.thermal, g.thermal) : ease(A.thermal, g.thermal, dt, 3); if (A.thermal < .004) A.thermal = 0;
  A.front = step === 2 ? Math.max(A.front, g.front) : step === 3 ? Math.max(ease(A.front, 5000, dt, 3), A.front) : A.front;
  A.month = step === 2 && st.userMonth === null ? g.month : ease(A.month, g.month, dt, 4);
  A.split = st.userSplit !== null ? ease(A.split, g.split, dt, 16) : step === 3 ? g.split : 1.02;
  A.bars = g.bars; A.fall = g.fall;

  const m = A.month, S = at(SNOW, m), D = at(DAY, m);
  U.uScan.value = A.scan; U.uModel.value = A.model; U.uExplode.value = A.expl; U.uBuild.value = A.build; U.uThermal.value = A.thermal; U.uFront.value = A.front;
  U.uLine.value = step === 1 ? ss(.3, .7, t) * (1 - ss(5.9, 6.5, t)) : 0;
  U.uHeatA.value = heatOf(at(base.heat, m)); U.uHeatB.value = heatOf(at(prop.heat, m));
  U.uSplit.value = A.split * rtMain.width; U.uSnow.value = S; U.uDay.value = D;
  U.uFog.value.set('#34495f').lerp(tmpC.set('#4b6f8c'), D); 
  hemi.intensity = .40 + D * .85; moon.intensity = .92 - .35 * D;
  lineMesh.visible = A.model > 0; real.visible = A.model > 0 && A.scan < 110; plan.visible = A.model > 0; plumeMesh.visible = A.model < .98;
  flakes.visible = S > .02;

  // камера
  const shot = shotOf(step);
  if (cam.touched && performance.now() - cam.touched < 25000 && !cam.resume) controls.update();
  else {
    if (cam.touched) { readCam(); cam.touched = 0; }
    if (!REDUCED) cam.drift += dt * .42;
    const k = st.first ? .55 : .95, dAz = ((shot.az + Math.sin(cam.drift * .1) * 7 - cam.az + 540) % 360) - 180;
    cam.az += dAz * (1 - Math.exp(-dt * k)); cam.pol = ease(cam.pol, shot.pol, dt, k); cam.d = ease(cam.d, shot.d, dt, k);
    camera.position.setFromSphericalCoords(cam.d * fit, cam.pol * rad, cam.az * rad).add(TARGET); camera.lookAt(TARGET);
  }
  shiftView(st.first || REDUCED ? liftGoal() : ease(lift, liftGoal(), dt, 2));
  U.uCamD.value = camera.position.distanceTo(TARGET);
}
const tmpC = new THREE.Color(), sph = new THREE.Spherical();
function readCam() { sph.setFromVector3(camera.position.clone().sub(TARGET)); cam.az = sph.theta / rad; cam.pol = sph.phi / rad; cam.d = sph.radius / fit; }

function paintUI() {
  const { step, t } = st;
  const bar = document.querySelector(`nav button:nth-child(${step + 1}) i`); bar.style.transform = `scaleX(${clamp(t / DUR[step])})`;
  $('#next').style.boxShadow = '';
  if (step === 1) {
    const n = B.reduce((s, b) => s + Array.from({ length: b.floors }, (_, f) => +(A.build > b.lag + GAP + f * STAGGER + RISE * .4)).reduce((a, v) => a + v, 0), 0); digits($('#zones'), String(n)); put($('#zonesWord'), lang === 'kk' ? 'жылу аймағы' : word(n, 'тепловая зона', 'тепловые зоны', 'тепловых зон'));
  }
  if (step > 1) {
    const f = Math.floor(A.bars), part = A.bars - f, k = f >= 12 ? 1 : ((f ? cum[f - 1] : 0) + (cum[f] - (f ? cum[f - 1] : 0)) * part) / cum[11];
    digits($('#cost'), num(base.total * k)); put($('#costUnit'), 'млн\u00a0₸' + (k < 1 ? '' : tr({ ru: ' в год', kk: ' жылдық шығын' }))); digits($('#cost2'), num(lerp(base.total, prop.total, A.fall)));
    $('#cost').classList.toggle('still', k >= 1); $('#cost2').classList.toggle('still', A.fall === 0 || A.fall === 1);
    const i = Math.round(clamp(A.month, 0, 11)), c = step === 3, heat = v => tr({ ru: `тепло в ${IN.ru[i]} `, kk: `${IN.kk[i]} жылуға ` }) + month(v);
    put($('#mName'), MONTHS[lang][i]);
    if (c) { put($('#tagA'), heat(base.heat[i])); put($('#tagZ'), heat(prop.heat[i])); put($('#kEl'), tr({ ru: 'сегодня ', kk: 'бүгін ' }) + month(base.el[i] + base.heat[i])); put($('#kHt'), tr({ ru: 'после ', kk: 'кейін ' }) + month(prop.el[i] + prop.heat[i])); }
    else { put($('#kEl'), tr({ ru: 'электричество ', kk: 'электр энергиясы ' }) + month(base.el[i])); put($('#kHt'), tr({ ru: 'тепло ', kk: 'жылу ' }) + month(base.heat[i])); }
    $('.read').classList.toggle('cmp', c); $('#bars').setAttribute('aria-valuenow', i + 1); $('#bars').setAttribute('aria-valuetext', MONTHS[lang][i]);
    for (const q of cols) {
      const grow = clamp(A.bars - q.i), e = lerp(base.el[q.i], prop.el[q.i], A.fall) / YMAX * 100, h = lerp(base.heat[q.i], prop.heat[q.i], A.fall) / YMAX * 100;
      q.el.style.height = e * grow + '%'; q.ht.style.height = h * grow + '%'; q.ht.style.bottom = e * grow + '%'; q.g.style.opacity = A.fall; q.e.classList.toggle('sel', q.i === i && grow > 0);
    }
  }
  if (step === 3) {
    const x = A.split * W; $('#split').style.transform = `translateX(${x}px)`; const need = $('#split .a').offsetWidth + 30;
    $('#split .a').style.opacity = x > need ? 1 : 0; $('#split .z').style.opacity = W - x > need ? 1 : 0; $('#split').style.opacity = A.split > 1.005 ? 0 : '';
  }
  for (const l of LABELS) {
    const on = step === 1 && A.build > l.p[0] + 66 && t > 1; l.e.classList.toggle('on', on); if (!on && step !== 1) continue;
    const low = narrow && l.low; l.e.classList.toggle('low', !!low); if (low) l.v.set(...l.low); else l.v.set(l.p[0], l.p[1] + 5.5 * A.expl, l.p[2]); l.v.project(camera); l.e.style.transform = `translate(${((l.v.x + 1) / 2 * W).toFixed(1)}px,${((1 - l.v.y) / 2 * H).toFixed(1)}px)`;
  }
}

/* ---------- управление ---------- */
const hold = () => { st.auto = false; }; // зритель взялся сам: шаг больше не переключается
canvas.addEventListener('pointerdown', () => { hold(); });
controls.addEventListener('start', () => { cam.touched = performance.now(); });
controls.addEventListener('change', () => { if (cam.touched) cam.touched = performance.now(); });
let dragging = false;
const setSplit = x => { hold(); st.userSplit = clamp(x / W, .04, .96); };
for (const el of [canvas, $('#split .grip')]) {
  el.addEventListener('pointerdown', e => { if (st.step !== 3 || e.button) return; dragging = true; controls.enabled = false; el.setPointerCapture(e.pointerId); if (el === canvas) setSplit(e.clientX); }, true);
  el.addEventListener('pointermove', e => { if (dragging) setSplit(e.clientX); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { dragging = false; controls.enabled = true; });
}
$('#split .grip').addEventListener('keydown', e => { const d = { ArrowLeft: -.04, ArrowRight: .04 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); setSplit(((st.userSplit ?? A.split) + d) * W); } });
const bars = $('#bars'); let scrub = false;
const pick = e => { const r = bars.getBoundingClientRect(); hold(); if (st.step === 2) st.t = Math.max(st.t, DUR[2]); st.userMonth = Math.floor(clamp((e.clientX - r.left) / r.width, 0, .999) * 12); };
bars.addEventListener('pointerdown', e => { scrub = true; bars.setPointerCapture(e.pointerId); pick(e); });
bars.addEventListener('pointermove', e => scrub && pick(e));
for (const n of ['pointerup', 'pointercancel']) bars.addEventListener(n, () => { scrub = false; });
bars.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); hold(); st.userMonth = clamp((st.userMonth ?? Math.round(A.month)) + d, 0, 11); } });
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(+b.dataset.go)));
$('#next').addEventListener('click', next);
// после касания или щелчка фокус снимается, чтобы пробел и стрелки снова листали шаги
addEventListener('click', e => { if (e.detail) document.activeElement?.blur(); });
addEventListener('pointerup', () => { if ([bars, $('#split .grip')].includes(document.activeElement)) document.activeElement.blur(); });
addEventListener('keydown', e => { // PageDown и PageUp присылает пульт для презентаций
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyR') go(0);
  else if (e.key === 'PageUp') { e.preventDefault(); go(st.step - 1); }
  else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); if (st.step < 3) next(); }
  else if (e.key === 'ArrowLeft') go(st.step - 1);
  else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); next(); }
});

/* ---------- кадр ---------- */
let last = 0, slow = 0, frames = 0, calm = 0, raises = 0;
function frame(now) {
  if (document.hidden) { last = 0; return; }
  requestAnimationFrame(frame);
  const raw = last ? (now - last) / 1000 : .016, dt = Math.min(raw, .05); last = now;
  if (!REDUCED) U.uTime.value += dt;
  advance(dt); paintUI(); renderFrame();
  calm = raw < .0185 ? calm + 1 : Math.max(0, calm - 8);
  // слабая видеокарта: немного снижаем разрешение вместо рывков
  if (++frames > 90) { slow = raw > .024 ? slow + 1 : Math.max(0, slow - .5); if (slow > 45 && dpr > .75 && !window.__rec) { dpr = Math.max(.75, dpr - .15); slow = 0; frames = 0; resize(); renderFrame(); } }
  const lead = st.first ? st.t0 + 3 : DUR[st.step] + WAIT;
  if (st.auto && st.step < 3 && st.t > lead) next();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = 0; requestAnimationFrame(frame); } });
addEventListener('resize', resize);
go(0); st.first = true;
resize(); renderer.shadowMap.needsUpdate = true; real.visible = plan.visible = lineMesh.visible = true; renderer.compile(scene, camera); advance(0); paintUI(); renderFrame();
requestAnimationFrame(t => { $('#veil').classList.add('off'); frame(t); });
