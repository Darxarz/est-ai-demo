// Вариант b: «Тепло зимней ночью». Сцена, тепловизор, сценарий из четырёх шагов.
import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { FullScreenQuad } from './vendor/postprocessing/Pass.js';
import { SimplexNoise } from './vendor/math/SimplexNoise.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { CASE, SAVING, SAVING_PCT, FLOOR_H, OFFICE, HALL, blocks, mln } from './case.js';
import { smooth } from './smooth.js';
import { t as tr, lang, LANGS, MONTHS, MON, apply, setLang, onLang } from './i18n.js';

const $ = s => document.querySelector(s);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const V3 = THREE.Vector3, F1 = x => x.toFixed(2); // число для шейдера

/* ---------- рендер ---------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // перевод в sRGB делает последний проход
const soft = smooth(renderer);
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

/* ---------- общие величины для всех шейдеров ---------- */ await soft.pause(0);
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
  uThermal: { value: 0 }, uFront: { value: 0 }, uScan: { value: -90 }, uLine: { value: 0 }, uModel: { value: 0 }, uExplode: { value: 0 }, uBuild: { value: 1e4 },
  uSnow: { value: 1 }, uDay: { value: 0 }, uCamD: { value: 200 }, uFog: { value: lin('#33475f') },
  uMap: { value: null }, uNoise: { value: noiseTexture() }, uPal: { value: paletteTexture() },
};
const MAP = 360; // сторона карты земли, м

// Линия идёт по участку наискосок: от левого переднего угла офиса к дальнему углу цеха, срез всё время повёрнут к зрителю
const DIR = [.6, -.8], along = (x, z) => x * DIR[0] + z * DIR[1], ALONG = `vec2(${DIR})`;

const GLSL = /* glsl */`
uniform float uTime,uSplit,uHeatA,uHeatB,uThermal,uFront,uScan,uLine,uModel,uSnow,uDay,uCamD;
uniform vec3 uFog; uniform sampler2D uMap,uNoise,uPal;
varying vec3 vW; varying vec3 vWN;
vec3 pal(float t){ return texture2D(uPal, vec2(clamp(t,.004,.996),.5)).rgb; }
float along(vec3 w){ return dot(w.xz,${ALONG}); }
float heatNow(){ return mix(uHeatA,uHeatB, smoothstep(uSplit-.75,uSplit+.75,gl_FragCoord.x)); }
float thermalMask(vec3 w){ return uThermal*(1.-.5*uDay)*(1.-smoothstep(uFront-34.,uFront,length(w.xz))); }
float modelMask(vec3 w){
#ifdef REAL
  return 0.;
#else
  return uModel*smoothstep(uScan+.2,uScan-.2,along(w));
#endif
}
vec4 land(vec3 w){ return texture2D(uMap, w.xz/${MAP.toFixed(1)}+.5); }
vec3 scanLight(vec3 w){ float d=uScan-along(w);
  return uLine*(vec3(1.35)*exp(-d*d*7.) + vec3(.35,.5,.62)*.5*exp(-max(d,0.)/5.)*step(0.,d)); }
// дымка: ближний план тёмный, за зданием светлая
vec3 air(vec3 c, vec3 w){
  float d=distance(w,cameraPosition), b=max(d-uCamD-10.,0.);
  float f=1.-exp(-b*.00105); f=min(f,.88);
  vec3 fog=mix(uFog, pal(.13), .82*uThermal*(1.-.55*uDay));
  c*=mix(.34,1.,max(smoothstep(-84.,-36.,d-uCamD),.75*uModel));
  return mix(c,fog,f);
}
// окружение под тепловизором: холодное, но рельеф и сезон читаются
vec3 coldView(vec3 c, float extra, vec3 w){
  float l=dot(c,vec3(.3,.55,.15)); float m=thermalMask(w);
  vec3 t=pal(.03+sqrt(l)*.2+extra)*.95+c*vec3(.05,.05,.09);
  return mix(c,t,m*.93);
}
`;
const GAP = 11, STAGGER = 7, RISE = 11, OPEN = [22, 42]; // метры пути линии: пауза с чертежом, шаг этажей, рост этажа, раскрытие зон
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
 wp.xyz += vec3(aZone.x,0.,aZone.z)*uExplode*smoothstep(aZone.w+OPEN0,aZone.w+OPEN1,uBuild)+vec3(0.,aZone.y*1.3*uExplode,0.);
 if (gr<=0.) wp.xyz = vec3(0.,-60.,0.);
 #endif
#endif
EXTRA
vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
`.replace('GAP', GAP.toFixed(1)).replace('STAGGER', STAGGER.toFixed(1)).replace('RISE', RISE.toFixed(1)).replace('OPEN0', F1(OPEN[0])).replace('OPEN1', F1(OPEN[1])).replace('*FLOOR;', `*${FLOOR_H.toFixed(1)};`);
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
      .replace('#include <color_fragment>', `${o.real ? 'if (along(vW)<uScan) discard;' : ''}\n#include <color_fragment>\n${o.albedo || ''}`)
      .replace('#include <opaque_fragment>', `${o.out || ''}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => o.key + (o.real ? '-real' : '');
  return mat;
}

/* ---------- геометрия здания ---------- */ await soft.pause(0);
const O = OFFICE, HX = (HALL.x0 + HALL.x1) / 2, ENTRY = (O.x0 + O.x1) / 2, GATE_Z = HALL.z1 - 13.5;
const roofY = (b, x) => b.wing === 'hall' ? HALL.height + HALL.ridge * (1 - Math.abs(x - HX) / (HALL.x1 - HX)) : b.height; // у цеха пологая двускатная крыша
const TINTS = { // цвет зоны: офис по этажам, цех по пролётам
  office0: ['#c08e6c', '#7fae9f'], office1: ['#c3bd78', '#c08e6c'], office2: ['#a4584c', '#c3bd78'], office3: ['#8fae86', '#a4584c'],
  hall00: ['#7fa3bd'], hall01: ['#8fae86'], hall10: ['#b8bd7a'], hall11: ['#c08e6c'], hall20: ['#7fae9f'], hall21: ['#7fa3bd'],
};
const B = blocks();
const inside = (x, z, b, m = 0) => x > b.poly[0][0] - m && x < b.poly[2][0] + m && z > b.poly[0][1] - m && z < b.poly[2][1] + m;
for (const b of B) {
  b.cx = (b.poly[0][0] + b.poly[2][0]) / 2; b.cz = (b.poly[0][1] + b.poly[2][1]) / 2; b.hall = b.wing === 'hall';
  b.lag = Math.max(...b.poly.map(p => along(...p)));
  // сдвиг зон, когда модель слегка раскрывается: офис вперёд, пролёты цеха назад, половины в стороны
  const ex = Math.sign(b.cx - (b.hall ? HX : ENTRY)) * 1.1, ez = b.hall ? -2.2 * b.step : 2.6 + (b.cz > (O.z0 + O.z1) / 2 ? 2.2 : 0);
  b.zone = f => [ex, f, ez, b.lag];
}
for (const b of B) b.edges = b.poly.map((p, i) => {
  const q = b.poly[(i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [d[1], -d[0]];
  const at = (u, out) => [p[0] + d[0] * u + n[0] * out, p[1] + d[1] * u + n[1] * out];
  const near = (u, out) => { const c = at(u, out); return B.find(k => k !== b && inside(...c, k)); };
  const beyond = near(L / 2, .5), hidden = !!beyond && beyond.height >= b.height; // стена между зонами, снаружи её нет
  let open = 0; while (open < L && near(L - open - .25, .5)) open += .5; // hall: часть переднего фасада закрыта офисом
  return { p, q, L, d, n, at, hidden, side: Math.abs(n[0]) > .5, seam: [!!near(-.5, -.5), !!near(L + .5, -.5)], span: [0, L - open], bays: Math.round(L / (b.hall ? 4.5 : 3.33)) };
});

// Стены и крыши: замкнутая призма на каждую тепловую зону (блок + этаж).
function shellGeometry() {
  const a = { position: [], normal: [], aUV: [], aD: [], aZone: [], aTint: [] };
  const roofTint = lin('#a8cbe0');
  const put = (P, N, UV, D, Z, T) => { a.position.push(...P); a.normal.push(...N); a.aUV.push(...UV); a.aD.push(...D); a.aZone.push(...Z); a.aTint.push(T.r, T.g, T.b); };
  for (const b of B) for (let f = 0; f < b.floors; f++) {
    const y0 = f * FLOOR_H, last = f === b.floors - 1, topY = x => last ? roofY(b, x) : y0 + FLOOR_H, Z = b.zone(f), T = lin(TINTS[b.id][f]);
    for (const e of b.edges) {
      const N = [e.n[0], 0, e.n[1]], kind = e.hidden ? 2 : b.hall ? -1 : 0, bay = b.hall ? 3 : e.L / e.bays; // kind: 0 офис, -1 обшивка цеха, 1 крыша, 2 внутри здания
      const v = (s, up) => { const x = lerp(e.p[0], e.q[0], s), y = up ? topY(x) : y0; put([x, y, lerp(e.p[1], e.q[1], s)], N, [s * e.L, y, bay, kind], [s * e.L + (e.seam[0] ? 50 : 0), (1 - s) * e.L + (e.seam[1] ? 50 : 0), y, roofY(b, x) - y], Z, T); };
      [[1, 0], [0, 0], [0, 1], [1, 0], [0, 1], [1, 1]].forEach(k => v(...k));
    }
    for (const up of [1, -1]) {
      const slope = up > 0 && b.hall ? Math.sign(b.cx - HX) * HALL.ridge / (HALL.x1 - HX) : 0, roof = up > 0 && last;
      for (const i of up > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        const p = b.poly[i], D = b.edges.map(e => Math.abs((p[0] - e.p[0]) * e.n[0] + (p[1] - e.p[1]) * e.n[1]) + (e.hidden ? 50 : 0));
        put([p[0], up > 0 ? topY(p[0]) : Math.max(y0, .08), p[1]], [slope, up, 0], [0, 0, 1, roof ? 1 : 2], D, Z, roof ? roofTint.clone().lerp(T, .22) : T);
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
    m.setPosition(...pos); this.push(m, zone, tint, x);
  }
  beam(a, b, h, w, zone, tint, x) { // брус между двумя точками, может идти под наклоном
    const X = new V3(...b).sub(new V3(...a)), Z = X.clone().cross(Math.abs(X.y) > X.length() * .9 ? new V3(0, 0, -1) : new V3(0, 1, 0)).normalize(), Y = Z.clone().cross(X).normalize();
    this.push(new THREE.Matrix4().makeBasis(X, Y.multiplyScalar(h), Z.multiplyScalar(w)).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), zone, tint, x);
  }
  push(m, zone, tint, x) {
    this.m.push(m); this.zone.push(...zone); this.tint.push(tint.r, tint.g, tint.b); this.x.push(...x);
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
// Последние четыре числа детали. trim: тепло, светлота, свет снизу. wins: случайное, яркость, вид (0 офис, 1 цех, 2 ворота, 3 лампа, 4 фонарь крыши), место в комнате на две секции
const FIN = [.34, .30, 0, 0], RAIL = [.42, .30, 0, 0], BAND = [.5, .44, 0, 0], METAL = [.46, .40, 0, 0], UNIT = [.62, .26, 0, 0];
const GLASS = [[.5, 3.72], [4.72, 7.42]], BAND_Y = [7.42, 9.3]; // стекло по этажам и глухой пояс над ним
for (const b of B) {
  const lastF = b.floors - 1, Zt = b.zone(lastF);
  for (const e of b.edges) {
    if (e.hidden) continue;
    const bay = e.L / e.bays, dirN = [e.n[1], -e.n[0]];
    if (b.hall) {
      const T = lin(TINTS[b.id][0]), Z = b.zone(0), A = e.at(0, .2), C = e.at(e.L, .2);
      trim.beam([A[0], roofY(b, e.p[0]) + .1, A[1]], [C[0], roofY(b, e.q[0]) + .1, C[1]], .62, .44, Z, T, METAL); // кромка крыши
      if (e.span[1] > 0) box(trim, b, e, (e.span[0] + e.span[1]) / 2, .3, .13, [e.span[1] - e.span[0] + .12, .75, .3], Z, T, [.3, .2, 0, 0]);
      for (const [k, u] of [[0, 0], [1, e.L]]) if (!e.seam[k] && !(e.span[1] < e.L && k)) box(trim, b, e, u, 6.4, .1, [.42, 12.6, .3], Z, T, METAL); // уголок
      if (!e.side) continue;
      for (let k = 0; k < e.bays; k++) box(wins, b, e, (k + .5) * bay, 9.9, .04, [3.1, 1.35, 1], Z, T, [.5 + rnd() * .5, rnd(), 1, 0]); // лента окон под крышей
      for (const u of [4.5, 13.5]) { box(trim, b, e, u, 7.62, .3, [.5, .16, .6], Z, T, [.3, .12, 0, 0]); box(wins, b, e, u, 7.42, .5, [.42, .16, 1], Z, T, [1, 1, 3, 0]); }
      if (e.n[0] > 0 && b.step === 0) { const u = Math.abs(GATE_Z - e.p[1]); box(wins, b, e, u, 2.75, .06, [5.4, 5.3, 1], Z, T, [1, 1, 2, 0]); for (const s of [-1, 1]) box(trim, b, e, u + s * 2.85, 2.8, .12, [.3, 5.7, .4], Z, T, [.4, .22, 0, 0]); box(trim, b, e, u, 5.62, .12, [6, .3, .4], Z, T, [.4, .22, 0, 0]); }
      continue;
    }
    for (let f = 0; f < b.floors; f++) {
      const y = f * FLOOR_H, Z = b.zone(f), T = lin(TINTS[b.id][f]), [g0, g1] = GLASS[f];
      for (let k = 0; k <= e.bays; k++) { // тонкие стойки витража
        if (k === e.bays && e.seam[1]) continue;
        const corner = (k === 0 && !e.seam[0]) || (k === e.bays && !e.seam[1]);
        box(trim, b, e, k * bay, y + FLOOR_H / 2, corner ? .1 : .16, corner ? [.34, FLOOR_H, .34] : [.13, FLOOR_H, .34], Z, T, FIN);
      }
      for (let k = 0; k < e.bays; k++) {
        const door = f === 0 && e.n[1] > 0 && Math.abs(e.at((k + .5) * bay, 0)[0] - ENTRY) < bay, room = Math.floor(k / 2) * 13.7 + f * 71.3 + b.cx * 3.1 + b.cz * 1.7 + e.n[0] * 9.7, q = Math.abs(Math.sin(room * 12.9898) * 43758.5453) % 1;
        box(wins, b, e, (k + .5) * bay, (g0 + g1) / 2, .04, [bay - .1, g1 - g0, 1], Z, T, door ? [1, .95, 0, 0] : [e.n[1] > 0 && !f ? .2 + q * .8 : q, rnd(), 0, k % 2 ? 1 : -1]);
      }
      for (const v of [g0, g1]) if (v < BAND_Y[0]) box(trim, b, e, e.L / 2, v, .12, [e.L, .11, .24], Z, T, RAIL);
    }
    box(trim, b, e, e.L / 2, .24, .1, [e.L + .4, .52, .36], b.zone(0), lin(TINTS[b.id][0]), [.3, .24, 0, 0]); // цоколь
    // глухой пояс над верхним этажом, он же парапет
    box(trim, b, e, e.L / 2, (BAND_Y[0] + BAND_Y[1]) / 2, .08, [e.L + (e.seam[0] || e.seam[1] ? .33 : .66), BAND_Y[1] - BAND_Y[0], .5], Zt, lin('#a8cbe0'), BAND);
    for (let k = 0; k <= e.bays; k++) if (k < e.bays || !e.seam[1]) box(trim, b, e, k * bay, (BAND_Y[0] + BAND_Y[1]) / 2, .35, [.09, BAND_Y[1] - BAND_Y[0], .1], Zt, lin('#a8cbe0'), [.5, .22, 0, 0]);
  }
  // белые рёбра каждой зоны
  for (let f = 0; f < b.floors; f++) {
    const y0 = f * FLOOR_H, Z = b.zone(f), W = lin('#ffffff'), t = .17, top = x => f === lastF ? roofY(b, x) : y0 + FLOOR_H;
    for (const { p, q } of b.edges) {
      lines.beam([p[0], y0, p[1]], [q[0], y0, q[1]], t, t, Z, W, [0, 0, 0, 0]); lines.beam([p[0], top(p[0]), p[1]], [q[0], top(q[0]), q[1]], t, t, Z, W, [0, 0, 0, 0]);
      lines.beam([p[0], y0 - t / 2, p[1]], [p[0], top(p[0]) + t / 2, p[1]], t, t, Z, W, [0, 0, 0, 0]);
    }
  }
}
const find = id => B.find(b => b.id === id), ROOF = lin('#a8cbe0');
{ // крыша офиса: два световых фонаря и вентиляция; на цехе вытяжки вдоль конька
  for (const [id, x, z, w, d] of [['office2', -12.5, 30, 8.5, 7], ['office1', .5, 17.5, 6.5, 5]]) {
    const Z = find(id).zone(1); trim.add([x, O.height + .45, z], [1, 0], [w + .5, .9, d + .5], Z, ROOF, [.55, .34, 0, 0]);
    wins.push(new THREE.Matrix4().makeBasis(new V3(w, 0, 0), new V3(0, 0, -d), new V3(0, 1, 0)).setPosition(x, O.height + 1.1, z), Z, ROOF, [1, .8, 4, 0]);
  }
  for (const [id, x, z, w, h, d] of [['office3', 6.5, 34, 5.2, 1.7, 2.6], ['office0', -18, 12, 4.4, 1.5, 2.4], ['office0', -12, 10.5, 2.2, 1.2, 2.2]]) trim.add([x, O.height + h / 2 - .02, z], [1, 0], [w, h, d], find(id).zone(1), ROOF, UNIT);
  for (let k = 0; k < 3; k++) { const x = k % 2 ? 7 : -7, b = find('hall' + k + (x > HX ? 1 : 0)); trim.add([x, roofY(b, x) + .5, HALL.z1 - 9 - 18 * k], [1, 0], [3, 1.6, 2.2], b.zone(0), ROOF, UNIT); }
}
{ // вход: козырёк на двух наклонных опорах
  const Z = find('office2').zone(0), T = lin(TINTS.office2[0]), z = O.z1 + 3.1;
  trim.add([ENTRY, 4.3, z], [1, 0], [13.6, .26, 6], Z, T, [.5, .5, .55, 0]);
  for (let i = -3; i <= 3; i++) trim.add([ENTRY + i * 2.1, 4.5, z], [1, 0], [.14, .22, 6.3], Z, T, [.45, .5, 0, 0]);
  for (const s of [-1, 1]) trim.beam([ENTRY + s * 6.7, 0, z + 1.9], [ENTRY + s * 5.7, 4.25, z + 1.5], .62, .8, Z, T, [.38, .52, 0, 0]);
}
// струи тёплого воздуха над крышами
const vent = (n, m, x0, x1, z0, z1, y) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const edge = !i || !j || i === n - 1 || j === m - 1, x = lerp(x0, x1, (i + .5 + (rnd() - .5) * .6) / n), z = lerp(z0, z1, (j + .5 + (rnd() - .5) * .6) / m); plumes.push([x, y(x) - .5, z, 5 + rnd() * 4.5, 11 + rnd() * 11, rnd(), edge ? 1 : .8]); } };
vent(6, 6, O.x0, O.x1, O.z0 + 3, O.z1, () => O.height); vent(7, 8, HALL.x0, HALL.x1, HALL.z0, HALL.z1, x => roofY(B[0], x));

/* ---------- карта земли: расстояние до стен, дорожки, свет фонарей, свет окон ---------- */ await soft.pause(0);
const PATHS = [
  { w: 3, pts: [[ENTRY, 46], [ENTRY, 58], [-8, 70], [-10, 84]] },
  { w: 4.6, pts: [[-190, 112], [-100, 95], [-10, 86], [58, 84], [130, 92], [190, 110]] },
  { w: 4.4, pts: [[58, 84], [57, 44], [55, 8], [47, -6], [28, GATE_Z]] },
];
const PARK = { x: 44.5, z: 27, w: 34, d: 11.5, rot: Math.PI / 2 }; // стоянка у цеха
const LAMPS = [[-11.5, 54], [.5, 56], [-14, 72], [-44, 84], [-78, 87], [37, 46], [37, 8], [64, 26], [62, -8]];
const WALL_LAMPS = [[HALL.x1, 1], [HALL.x0, -1]].flatMap(([x, s]) => [0, 1, 2, 3, 4, 5].map(i => [x + s * 2, HALL.z1 - 4.5 - i * 9])); // светильники на стенах цеха
const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
const boxDist = (x, z, r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const wallDist = (x, z) => Math.min(boxDist(x, z, O), boxDist(x, z, HALL));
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
    for (const p of WALL_LAMPS) { const r = (x - p[0]) ** 2 + (z - p[1]) ** 2; if (r < 700) l += .8 * Math.exp(-r / 14) + .12 * Math.exp(-r / 90); }
    { const r = ((x - ENTRY) / 7) ** 2 + ((z - O.z1 - 3) / 4.5) ** 2; l += .9 * Math.exp(-r); } // свет из-под козырька
    const dO = boxDist(x, z, O), dH = boxDist(x, z, HALL), warm = .95 * Math.exp(-dO / 3.4) + .40 * Math.exp(-dO / 12) + .16 * Math.exp(-dH / 4); // стеклянный офис светит на снег, глухой цех почти нет
    half[k] = H(Math.min(dO, dH)); half[k + 1] = H(clamp(pathDist(x, z), -20, 60)); half[k + 2] = H(l); half[k + 3] = H(warm);
  }
  const t = new THREE.DataTexture(half, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.uMap.value = t;
}

/* ---------- материалы ---------- */ await soft.pause(0);
const lambert = o => new THREE.MeshLambertMaterial(o);
const WARM = 'vec3(1.,.62,.3)';
const shellMat = real => dress(lambert({ side: real ? THREE.DoubleSide : THREE.FrontSide }), {
  key: 'shell', zoned: true, real,
  vHead: 'attribute vec4 aUV,aD; attribute vec3 aTint; varying vec4 vUV2,vD; varying vec3 vT;', vPre: 'vUV2=aUV; vD=aD; vT=aTint;',
  fHead: 'varying vec4 vUV2,vD; varying vec3 vT;',
  albedo: /* glsl */`
    float roof = step(.5,vUV2.w), hall = step(vUV2.w,-.5); vec2 nz = texture2D(uNoise, vW.xz/46.).rg;
    float edgeD = min(min(vD.x,vD.y),min(vD.z,vD.w));
    float snowR = smoothstep(.02,.4, uSnow*1.35 - nz.x*.95 + .28*exp(-edgeD/1.4)*uSnow);
    float fin = abs(fract(vUV2.x/vUV2.z+.5)-.5)*vUV2.z; // до ближайшего ребра
    float seam = smoothstep(.02,.09,fin), px = fwidth(vUV2.x), rib = .5+.5*cos(vUV2.x*12.566); // обшивка цеха: листы по 3 м и мелкая волна
    vec3 stone = mix(vec3(.13,.145,.165), vec3(.47,.50,.54)*(.55+.45*seam)*mix(1.,.86+.2*rib,smoothstep(.25,.06,px))*(.94+.12*nz.y), hall);
    diffuseColor.rgb = mix(stone, mix(vec3(.12,.125,.13)*(.8+.4*nz.y), vec3(1.75,1.84,1.96)*(.94+.14*nz.x), snowR), roof);`,
  out: /* glsl */`
    float heat = heatNow(), tm = thermalMask(vW), mm = modelMask(vW), T;
    float n1 = texture2D(uNoise, (vW.xz+vW.y*.7)/70. + vec2(0.,uTime*.0015)).r;
    if (roof < .5) {
      float fy = fract(vUV2.y/${FLOOR_H.toFixed(1)});
      outgoingLight += diffuseColor.rgb*${WARM}*(.50*exp(-vUV2.y/3.) + .06)*(1.-hall)*(1.-uDay*.4) + diffuseColor.rgb*mix(vec3(.15,.19,.26), vec3(.17,.21,.28)*(.75+.4*vUV2.y/13.), hall);
      // светильники на стенах цеха: пятна света вниз и отсвет офиса на переднем фасаде
      float lu = (fract(vUV2.x/9.)-.5)*9., ld = 7.5-vUV2.y, lamp = step(0.,ld)*exp(-lu*lu/(1.1+ld*ld*.42))*exp(-ld*.23)*smoothstep(0.,.5,ld)*step(.5,abs(vWN.x));
      outgoingLight += diffuseColor.rgb*hall*(vec3(1.,.72,.44)*1.25*lamp + ${WARM}*(.10+.35*exp(-vUV2.y/4.))*step(.5,vWN.z)*exp(-abs(vW.x-${F1(O.x1)})/7.))*(1.-uDay*.4);
      float bay = .5-.5*cos(6.2832*vUV2.x/vUV2.z), row = exp(-pow((fy-.54)/.27,2.));
      float corner = exp(-min(vD.x,vD.y)/1.5);
      T = mix(.30 + .20*row*(.45+.55*bay) + .16*exp(-min(fy,1.-fy)*9.), .30 + .13*exp(-fin*3.) + .14*smoothstep(5.,13.,vUV2.y), hall) + .30*corner + .26*exp(-vD.w/1.3) + .12*exp(-vD.z/1.2) + (n1-.5)*.26;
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
    if (!gl_FrontFacing || vUV2.w>1.5 || (abs(vW.z-${F1(O.z0)})<.05 && vW.x<${F1(O.x1)} && vW.y<${F1(O.height)})) {
      float cs = along(cameraPosition); vec3 q = cameraPosition+(vW-cameraPosition)*(uScan-cs)/(along(vW)-cs);
      float office = step(${F1(O.z0)},q.z), top = ${F1(HALL.height)}+${F1(HALL.ridge)}*(1.-abs(q.x-${F1(HX)})/${F1(HALL.x1 - HX)});
      float s = abs(fract(q.y/${FLOOR_H.toFixed(1)}+.5)-.5)*${FLOOR_H.toFixed(1)}, a = max(fwidth(q.y),.02), high = max(top-q.y,0.); s = mix(min(abs(q.y),high), s, office);
      vec3 room = mix(vec3(1.,.72,.42)*(.30+.62*exp(-high*.22)), vec3(1.,.66,.33)*(.42+.5*exp(-(${(FLOOR_H / 2).toFixed(1)}-s)*.2)*smoothstep(0.,1.6,s)), office);
      s = min(s, abs(q.z-${F1(O.z0)}));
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
    diffuseColor.rgb = mix(vX.y*vec3(.97,1.,1.05), vec3(1.5,1.58,1.7), snowT);`,
  out: /* glsl */`
    float up = smoothstep(.5,.8,vWN.y);
    outgoingLight += diffuseColor.rgb*${WARM}*((.42*exp(-vW.y/3.2)+.035)*(1.-up) + 2.2*vX.z*step(vWN.y,-.5))*(1.-uDay*.4) + diffuseColor.rgb*vec3(.10,.13,.18)*(1.-up);
    float n1 = texture2D(uNoise, (vW.xz+vW.y*.7)/70.).r;
    vec3 th = pal(.10 + (vX.x + (n1-.5)*.3)*heatNow()); th *= .8+.28*clamp(dot(vWN,normalize(vec3(-.35,.75,.55)))*.5+.5,0.,1.);
    outgoingLight = mix(outgoingLight, vT*.6, modelMask(vW)); outgoingLight = mix(outgoingLight, th, thermalMask(vW));
    outgoingLight = air(outgoingLight, vW) + scanLight(vW);`,
});
// Окно: стекло с объёмом комнаты за ним и переплёт
const winGeo = (() => {
  const parts = [], q = new THREE.PlaneGeometry(1, 1); q.deleteAttribute('uv');
  q.setAttribute('aF', new THREE.Float32BufferAttribute([0, 0, 0, 0], 1)); parts.push(q);
  for (const [x, y, w, h] of [[0, .487, 1, .026], [0, -.487, 1, .026], [-.489, 0, .022, 1], [.489, 0, .022, 1], [0, 0, .024, 1]]) {
    const g = new THREE.BoxGeometry(w, h, .14); g.translate(x, y, .05); g.deleteAttribute('uv');
    g.setAttribute('aF', new THREE.Float32BufferAttribute(new Array(24).fill(1), 1)); parts.push(g);
  }
  return mergeGeometries(parts);
})();
const winMat = real => dress(new THREE.MeshBasicMaterial(), {
  key: 'win', zoned: true, real,
  vHead: 'attribute vec4 aX; attribute vec3 aTint; attribute float aF; varying vec4 vX; varying vec3 vT,vP,vR; varying float vF; varying vec2 vS;',
  vPre: 'vX=aX; vT=aTint; vF=aF;\n#ifndef REAL\n transformed *= 1.-uModel*aF; // в модели переплёт рисует шейдер, без ряби\n transformed *= 1.-uModel*step(2.5,aX.z)*step(aX.z,3.5);\n#endif\n',
  vPost: `vec3 ax=normalize(instanceMatrix[0].xyz), ay=normalize(instanceMatrix[1].xyz), az=normalize(instanceMatrix[2].xyz); vS=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
    vP=vec3(position.xy*vS,0.); vec3 ray=wp.xyz-cameraPosition; vR=vec3(dot(ray,ax),dot(ray,ay),dot(ray,az));`,
  fHead: 'varying vec4 vX; varying vec3 vT,vP,vR; varying float vF; varying vec2 vS;',
  out: /* glsl */`
    float on = smoothstep(.07,.10,vX.x), warm = fract(vX.x*17.3), hall = step(.5,vX.z)*step(vX.z,1.5), two = abs(vX.w);
    vec3 d = normalize(vR), p = vP+vec3(vX.w*vS.x*.5,0.,0.); vec3 R = vec3(vS.x*(.5+.5*two)+.2, vS.y*.5+.22, 7.); // комната на две секции витража
    float tx=(sign(d.x)*R.x-p.x)/d.x, ty=(sign(d.y)*R.y-p.y)/d.y, tz=-R.z/min(d.z,-.001), t=min(tx,min(ty,tz));
    vec3 h = p+d*t; float deep = 1.-.45*clamp(-h.z/R.z,0.,1.);
    float lampY = exp(-(R.y-h.y)*.75);
    vec3 col = vec3(1.,.66,.33)*(.72+.70*lampY)*deep;
    if (t==ty && d.y>0.) col = vec3(1.,.80,.56)*(.75+1.5*smoothstep(.32,.2,abs(abs(h.x)-R.x*.5))*step(-5.6,h.z)*step(h.z,-.8));
    if (t==ty && d.y<=0.) col *= .74;
    if (t==tz) col *= .85+.3*step(.0,sin(h.x*3.+vX.y*20.));
    { float k=-2.8/min(d.z,-.001); vec2 g=p.xy+d.xy*k; float cell=fract(g.x/2.1+vX.y*5.), desk=step(g.y,-R.y+1.05)*step(.1,cell)+step(g.y,-R.y+1.5)*step(.3,cell)*step(cell,.52); // столы и мониторы
      col *= 1.-.55*min(desk,1.)*step(k,t)*(1.-hall)*two; }
    col *= mix(vec3(1.10,.88,.62), vec3(1.05,1.0,.95), warm)*(.95+.75*vX.y);
    float blind = step(.72,fract(vX.y*7.1))*(1.-hall)*two*step(vS.y*.5-.15-2.4*fract(vX.y*31.), vP.y); col = mix(col, vec3(1.,.74,.45)*.62, blind);
    col = mix(vec3(.035,.045,.06), col, mix(.06,1.,on));
    col = mix(col, vec3(1.,.82,.58)*(.62+.5*vX.y), hall*.7);
    if (vX.z>1.5 && vX.z<2.5) { float py=vP.y+vS.y*.5, j=smoothstep(.0,.05,abs(fract(py/.88+.5)-.5)*.88), pane=step(abs(py-3.96),.26)*step(.12,abs(fract(vP.x/1.2+.5)-.5)); // ворота: секции и ряд стёкол
      col = mix(vec3(.30,.34,.40)*(.45+.55*j)*(vec3(.16,.2,.27)+vec3(1.,.72,.44)*1.5*exp((py-vS.y)*.30)*exp(-vP.x*vP.x*.09)), vec3(1.,.74,.42)*1.05, pane); }
    if (vX.z>2.5 && vX.z<3.5) col = vec3(2.3,1.8,1.15);
    if (vX.z>3.5) { vec2 gr=abs(fract(vP.xy/vec2(2.1,2.4)+.5)-.5); col = vec3(1.,.70,.40)*(1.02+.3*texture2D(uNoise,vW.xz/90.).r)*(.35+.65*smoothstep(.02,.045,min(gr.x,gr.y))); }
    vec3 V = normalize(vW-cameraPosition); float fr = pow(1.-abs(dot(V,vWN)),4.); col += uFog*(.1+fr)*.4;
    vec3 frame = vec3(.07,.065,.06);
    float heat = heatNow(), tm = thermalMask(vW), mm = modelMask(vW);
    float n1 = texture2D(uNoise, (vW.xz+vW.y*.7)/90. + vec2(0.,uTime*.0015)).r;
    float T = .67 + .15*smoothstep(-1.2,1.2,vP.y) + (vX.y-.5)*.12 + (n1-.5)*.62 - .10*smoothstep(.3,.5,abs(vP.x)/vS.x) - .26*step(1.5,vX.z)*step(vX.z,2.5);
    vec3 th = pal(.12 + T*heat), thF = pal(.10 + .60*heat);
    vec2 px = max(fwidth(vP.xy),vec2(.002)), ed = vS*.5-abs(vP.xy); float ln = .10;
    vec2 cov = clamp((ln+px*.5-ed)/px,0.,1.)*min(vec2(1.),ln*1.6/px+.25); float mull = clamp((.055+px.x*.5-abs(vP.x))/px.x,0.,1.)*step(vX.z,.5)*min(1.,.11/px.x);
    vec3 mdl = mix(vT*.40, vec3(.96), max(max(cov.x,cov.y),mull));
    outgoingLight = mix(mix(col,th*1.06,tm), mix(frame,thF,tm), vF);
    outgoingLight = mix(outgoingLight, mdl, mm*(1.-tm));
    outgoingLight = air(outgoingLight, vW) + scanLight(vW);`,
});
const lineMat = dress(new THREE.MeshBasicMaterial(), {
  key: 'line', zoned: true, vHead: 'attribute vec4 aX; attribute vec3 aTint;',
  vPre: 'vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); transformed *= mix(vec3(1.)-step(sc,vec3(.25)), vec3(1.), uModel);',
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

/* ---------- земля, холмы, горы ---------- */ await soft.pause(0);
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
      vec4 L = land(vW); float far = step(${(MAP / 2 - 2).toFixed(1)}, max(abs(vW.x),abs(vW.z))); L = mix(L, vec4(90.,60.,0.,0.), far);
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
      float spill = L.w*(.75+.5*n2.x)*step(.01,L.x);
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

/* ---------- деревья ---------- */ await soft.pause(0);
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
  vPre: `transformed *= 1.-uModel*smoothstep(0.,4.,uScan-dot(instanceMatrix[3].xz,${ALONG}))*smoothstep(112.,96.,length(instanceMatrix[3].xz)); transformed *= smoothstep(26.,48.,distance(instanceMatrix[3].xz,cameraPosition.xz)); // дерево перед самой камерой не загораживает здание
`,
  albedo: /* glsl */`vec4 L = land(vW); float off=step(${(MAP / 2 - 2).toFixed(1)}, max(abs(vW.x),abs(vW.z))); L=mix(L,vec4(90.,60.,0.,0.),off);
    float nz = texture2D(uNoise, vW.xz/7.+vW.y*.09).r; float s = smoothstep(.10,.50, vWN.y + (nz-.5)*.9 - .05)*smoothstep(.1,.6,uSnow*1.3-nz*.3);
    diffuseColor.rgb = mix(vec3(.022,.040,.034), vec3(.72,.78,.86), s*.92);`,
  out: /* glsl */`outgoingLight += diffuseColor.rgb*(vec3(1.,.6,.3)*.7*L.w*exp(-vW.y/9.) + vec3(1.,.83,.62)*L.z*.22*exp(-vW.y/6.));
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
  for (const [x, z, h] of [[-41, 47, 11.5], [-46, 52, 9], [-37, 53, 10], [-52, 41, 12.5], [-40, 8, 12], [-46, 0, 10], [-38, -12, 13], [-44, -24, 11], [-37, -38, 12.5], [-48, -44, 10], [-28, -62, 12], [-20, -66, 10], [-8, -61, 13], [2, -68, 11], [12, -62, 12.5], [22, -67, 10.5], [34, -60, 13], [42, -52, 11.5], [40, -40, 10], [48, -34, 12.5], [56, -26, 11], [70, -14, 12], [76, -4, 9.5], [72, 14, 11], [78, 22, 12.5], [74, 38, 11]]) near.push([x, z, h, 1 + rnd() * .15]);
  for (let i = 0; i < 9000 && near.length < 330; i++) {
    const a = rnd() * 6.283, r = 74 + rnd() * 100, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (wallDist(x, z) < 14 || pathDist(x, z) < 5 || ns(x / 55, z / 55) < .12 || (x * .57 + z * .82 > 0 && Math.abs(x * .82 - z * .57) < 88)) continue; // между камерой и зданием чисто
    near.push([x, z, 8 + rnd() * 7, .95 + rnd() * .3]);
  }
  for (let i = 0; i < 9000 && mid.length < 620; i++) { const a = rnd() * 6.283, r = 172 + rnd() * 170, x = Math.cos(a) * r, z = Math.sin(a) * r; if (ns(x / 80, z / 80) < .08 || pathDist(x, z) < 6) continue; mid.push([x, z, 9 + rnd() * 8, .95 + rnd() * .35]); }
  for (let i = 0; i < 20000 && far.length < 2300; i++) { const a = rnd() * 6.283, r = 330 + rnd() ** 1.3 * 560, x = Math.cos(a) * r, z = Math.sin(a) * r; if (ns(x / 150, z / 150) < .02) continue; far.push([x, z, 9 + rnd() * 8, 1.2 + rnd() * .5]); }
  forest(near, firGeometry(14, 8, .3), true); forest(mid, firGeometry(8, 6, .3), false); forest(far, firGeometry(4, 4, .2), false);
}

/* ---------- чертёж: план этажа, который остаётся за линией ---------- */ await soft.pause(0);
let plan;
{
  const EXT = 176, N = 3072, k = N / EXT, OZ = 8, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, N, N);
  c.setTransform(k, 0, 0, k, N / 2, N / 2 - OZ * k); c.lineCap = 'square';
  const line = (pts, w, v, dash = []) => { c.setLineDash(dash); c.lineWidth = w; c.strokeStyle = `rgb(${v},${v},${v})`; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.stroke(); };
  const ring = (x, z, r, w, v) => { c.setLineDash([]); c.lineWidth = w; c.strokeStyle = `rgb(${v},${v},${v})`; c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke(); };
  const fill = (pts, v) => { c.fillStyle = `rgb(${v},${v},${v})`; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.fill(); };
  // участок: дорожка, деревья, места стоянки
  for (const s of [-1, 1]) { line(PATHS[0].pts.map(([x, z]) => [x + s * PATHS[0].w, z]), .24, 95); line([[28, GATE_Z + s * 3.4], [47 - s * 3, GATE_Z + 3 + s * 3.4]], .24, 95); }
  for (const [x, z, h] of NEAR) if (Math.hypot(x, z) < 84) { ring(x, z, h * .2, .26, 100); line([[x - .5, z], [x + .5, z]], .22, 100); line([[x, z - .5], [x, z + .5]], .22, 100); }
  for (let i = 0; i <= 11; i++) line([[PARK.x - 5, PARK.z - 17 + i * 3.1], [PARK.x + 3, PARK.z - 17 + i * 3.1]], .2, 90);
  const axes = (r, xs, zs) => { // оси с марками по краям плана
    for (const x of xs) { line([[x, r.z0 - 3], [x, r.z1 + 3]], .15, 110, [2.4, .8, .4, .8]); ring(x, r.z1 + 4.6, 1.5, .24, 170); }
    for (const z of zs) { line([[r.x0 - 3, z], [r.x1 + 3, z]], .15, 110, [2.4, .8, .4, .8]); ring(r.x0 - 4.6, z, 1.5, .24, 170); }
  };
  for (const b of B) fill(b.poly, b.hall ? 22 : 30);
  axes({ ...O, z0: O.z0 + 3 }, [O.x0, O.x0 + 13.33, O.x1 - 13.33, O.x1], [O.z0 + 13.33, O.z1 - 13.33, O.z1]);
  axes({ ...HALL, z1: HALL.z1 - 3 }, [], [HALL.z0, HALL.z0 + 18, HALL.z1 - 18]);
  // офис: коридор кольцом вокруг ядра с лестницами, кабинеты вдоль фасадов, холл у входа
  { const w = 7.2, g = 2.6, x0 = O.x0, x1 = O.x1, z0 = O.z0, z1 = O.z1, V = 175;
    const rect = (a, b, c, d, t = .22) => line([[a, b], [c, b], [c, d], [a, d], [a, b]], t, V);
    rect(x0 + w, z0 + w, x1 - w, z1 - w); rect(x0 + w + g, z0 + w + g, x1 - w - g, z1 - w - g);
    for (let i = 1; i < 6; i++) { const x = lerp(x0, x1, i / 6); line([[x, z0], [x, z0 + w]], .22, V); if (i !== 3) line([[x, z1 - w], [x, z1]], .22, V); }
    for (let i = 2; i < 6; i++) { const z = lerp(z0, z1, i / 6.6); line([[x0, z], [x0 + w, z]], .22, V); line([[x1 - w, z], [x1, z]], .22, V); }
    const a = x0 + w + g, d = x1 - w - g, m = z0 + w + g, n = z1 - w - g; line([[a + 6, m], [a + 6, n]], .22, V); line([[d - 6, m], [d - 6, n]], .22, V);
    for (let i = 1; i < 9; i++) line([[a, m + i * 1.1], [a + 6, m + i * 1.1]], .13, 130); // лестница
    line([[d - 6, m], [d, n]], .13, 130); line([[d - 6, n], [d, m]], .13, 130);
  }
  // цех: сетка колонн, пути крана, ворота
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 6; j++) { const x = lerp(HALL.x0, HALL.x1, i / 4), z = lerp(HALL.z0, HALL.z1, j / 6), q = .55; fill([[x - q, z - q], [x + q, z - q], [x + q, z + q], [x - q, z + q]], 230); }
  for (const x of [-24.4, -1.6, 1.6, 24.4]) line([[x, HALL.z0 + 2], [x, HALL.z1 - 2]], .14, 120, [1.6, 1]);
  for (const b of B) for (const e of b.edges) {
    if (e.hidden) continue; line([e.p, e.q], .8, 255);
    if (!b.hall || e.side) for (let j = 0; j < e.bays; j++) { const u = (j + .5) * e.L / e.bays, h = b.hall ? 1.5 : 1.35; line([e.at(u - h, 0), e.at(u + h, 0)], .3, 30); } // окна в стене
  }
  line([[HALL.x1, GATE_Z - 2.7], [HALL.x1, GATE_Z + 2.7]], .9, 30); line([[ENTRY - 2.6, O.z1], [ENTRY + 2.6, O.z1]], .9, 30);
  const px = c.getImageData(0, 0, N, N).data, one = new Uint8Array(N * N); for (let i = 0; i < one.length; i++) one[i] = px[i * 4];
  const tx = new THREE.DataTexture(one, N, N, THREE.RedFormat); tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 16; tx.needsUpdate = true;
  const g = new THREE.PlaneGeometry(EXT, EXT); g.rotateX(-Math.PI / 2); g.translate(0, .06, OZ);
  plan = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uPlan: { value: tx } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW,vWN; varying vec2 vU; void main(){ vW=position; vWN=vec3(0.,1.,0.); vU=vec2(uv.x,1.-uv.y); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: GLSL + `uniform float uBuild; uniform sampler2D uPlan; varying vec2 vU; void main(){ float d=uScan-along(vW); if(d<0.) discard; float v=texture2D(uPlan,vU).r; float a=clamp(v*1.25,0.,1.)*uModel*(1.-uThermal)*(1.-.72*smoothstep(62.,96.,uBuild)); // готовая модель важнее чертежа
 gl_FragColor=vec4(mix(vec3(.62,.80,.95),vec3(1.),v)*(1.+.9*exp(-d/9.)),a); }` }));
  plan.renderOrder = 4.5; plan.visible = false; scene.add(plan);
}

/* ---------- люди, машины, фонари ---------- */ await soft.pause(0);
const propMat = dress(lambert({ vertexColors: true }), {
  key: 'prop', vHead: 'attribute vec3 aCol; varying vec3 vC;', vPre: `vC=aCol; transformed *= 1.-uModel*smoothstep(0.,3.,uScan-dot(instanceMatrix[3].xz,${ALONG}));`, fHead: 'varying vec3 vC;',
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
  for (let i = 0; i < 12; i++) if (![2, 6, 7, 9].includes(i) && i < 11) { const u = -15.5 + i * 3.1, v = -1; list.push({ x: PARK.x + u * c + v * s, z: PARK.z - u * s + v * c, a: Math.PI / 2 + PARK.rot, c: cols[i % 7] }); }
  list.push({ x: -58, z: 92.4, a: -.09, c: '#20262d' }, { x: 43.5, z: -7.2, a: 2.96, c: '#39424c' });
  props(car, list);
  const man = mergeGeometries([paint(new THREE.CapsuleGeometry(.27, .62, 3, 8).translate(0, 1.08, 0), 1, 0, 0), paint(new THREE.CylinderGeometry(.11, .08, .8, 6).translate(-.11, .4, 0), .015, .015, .03), paint(new THREE.CylinderGeometry(.11, .08, .8, 6).translate(.11, .4, .1), .015, .015, .03), paint(new THREE.SphereGeometry(.155, 8, 6).translate(0, 1.72, 0), .3, .2, .15)]);
  const coats = ['#1d232b', '#3b2622', '#27323d', '#4a463f', '#15181d'];
  props(man, [[-4.6, 48.6], [-5.8, 49.1], [-7.6, 56], [-4.6, 60], [-8.2, 65.4], [-9.3, 65], [-9.4, 74], [4.6, 47.4], [-14, 48.2], [39.6, 20], [40.2, 33], [31.4, -3.6], [32.3, -4.3]].map(([x, z], i) => ({ x, z, a: rnd() * 6, c: coats[i % 5], s: .95 + rnd() * .12 })));
  const lamp = mergeGeometries([paint(new THREE.CylinderGeometry(.06, .1, 5.4, 6).translate(0, 2.7, 0), .06, .065, .075), paint(new THREE.CylinderGeometry(.34, .2, .42, 10).translate(0, 5.55, 0), 2.6, 2.2, 1.65), paint(new THREE.CylinderGeometry(.1, .42, .14, 10).translate(0, 5.83, 0), .5, 1, .5)]);
  props(lamp, LAMPS.map(([x, z]) => ({ x, z, c: '#111111' })));
}

/* ---------- свет ---------- */ await soft.pause(0);
const moon = new THREE.DirectionalLight('#a9c4ee', .92); moon.position.set(-150, 135, -95); moon.castShadow = true;
Object.assign(moon.shadow.camera, { left: -112, right: 112, top: 100, bottom: -100, near: 20, far: 460 });
moon.shadow.mapSize.set(4096, 4096); moon.shadow.bias = -.0004; moon.shadow.normalBias = .12; moon.shadow.radius = 3.4; moon.shadow.intensity = .72;
const hemi = new THREE.HemisphereLight('#5f7ba6', '#2a3140', .40);
scene.add(moon, hemi);

/* ---------- тёплый воздух ---------- */ await soft.pause(0);
let plumeMesh;
{
  const g = new THREE.InstancedBufferGeometry(); const p = new THREE.PlaneGeometry(1, 1); p.translate(0, .5, 0); g.index = p.index; g.attributes.position = p.attributes.position; g.attributes.uv = p.attributes.uv;
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(plumes.flatMap(q => [q[0], q[1], q[2], q[5]])), 4));
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(plumes.flatMap(q => [q[3], q[4], q[6]])), 3)); g.instanceCount = plumes.length;
  const m = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    vertexShader: /* glsl */`attribute vec4 aP; attribute vec3 aS; uniform float uTime,uHeatA; varying vec3 vW,vWN; varying vec2 vU; varying float vSd,vK;
      void main(){ vec3 r=normalize(cross(vec3(0,1,0),cameraPosition-aP.xyz)); vU=uv; vSd=aP.w; vK=aS.z;
        vec3 w=aP.xyz+r*position.x*aS.x*(1.+.9*uv.y)+vec3(0,1,0)*position.y*aS.y; w.x+=uv.y*uv.y*(2.4+1.4*sin(uTime*.25+aP.w*6.)); w.z+=uv.y*uv.y;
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
/* ---------- снегопад ---------- */ await soft.pause(0);
let flakes;
{
  const n = 3400, p = new Float32Array(n * 3), k = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([rnd(), rnd(), rnd()], i * 3); k[i] = rnd(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
  const uH = { value: 1 };
  flakes = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uH }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`attribute float aK; uniform float uTime,uSnow,uH; varying float vA; varying vec3 vW,vWN;
      void main(){ vec3 b=vec3(190.,60.,190.); vec3 q=position; q.y=fract(q.y-uTime*(.016+.012*aK)); q.x=fract(q.x+uTime*.006+.006*sin(uTime*.5+aK*40.)); q.z=fract(q.z+.004*cos(uTime*.4+aK*30.));
        vec3 w=(q-vec3(.5,0.,.5))*b+vec3(8.,-1.,16.); vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv; float s=uH*(.126+.14*aK)/-mv.z*2.0; gl_PointSize=clamp(s,1.4,uH*.011);
        vA=smoothstep(8.,38.,-mv.z)*(.30+.6*aK)*min(1.,s/1.4)*step(aK*.9,uSnow); vW=w; vWN=vec3(0.); }`,
    fragmentShader: GLSL + 'varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=vA*(1.-smoothstep(.25,1.,r))*(1.-.78*uThermal)*(1.-uModel*.8); gl_FragColor=vec4(mix(vec3(.80,.87,.96),pal(.25),uThermal),a); }',
  }));
  flakes.frustumCulled = false; flakes.renderOrder = 6; flakes.userData.uH = uH; scene.add(flakes);
}

/* ---------- постобработка: сглаживание, мягкое свечение, тон ---------- */ await soft.pause(0);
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
    float g=(u.x<0.||u.x>1.||u.y<0.||u.y>1.)?0.:keep; vec3 P=w.xyz/w.w; float pd=dot(P.xz,${ALONG}); if(pd>moving.x && pd<moving.y && dot(P.xz,P.xz)<6400. && P.y>-1. && P.y<30.) g=min(g,.6); gl_FragColor=vec4(rgb(mix(cur,old,g)),1.); }`,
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
  if (st.step === 1 ? A.build < 112 : A.expl > .01) u0.moving.value.set(st.step === 1 ? A.build - 62 : -80, st.step === 1 ? A.scan + 3 : 80); else u0.moving.value.set(1, 0);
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

/* ---------- камера ---------- */ await soft.pause(0);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = .06; controls.rotateSpeed = .55;
controls.minPolarAngle = .92; controls.maxPolarAngle = 1.46;
const TARGET = new V3(0, 5, 2); controls.target.copy(TARGET);
const rad = Math.PI / 180;
const SHOTS = [ // азимут, наклон, расстояние, сдвиг кадра вправо (доля ширины)
  { az: 31, pol: 81.5, d: 121, pan: .06 }, { az: 39, pol: 63, d: 149, pan: .03 }, { az: 34, pol: 78, d: 130, pan: .02 }, { az: 38, pol: 77, d: 130, pan: 0 },
];
const shotOf = i => narrow ? { ...SHOTS[i], pol: SHOTS[i].pol - (i === 1 ? 6 : 15) } : { ...SHOTS[i], d: SHOTS[i].d * (1 + low * [.04, .08, .1, .17][i]) }; // в узком окне смотрим круче: здание занимает больше высоты
const cam = { az: 22, pol: 70, d: 136, drift: 0, touched: 0 };
let fit = 1, low = 0; // low: окно невысокое, надписи занимают больше места, здание чуть дальше и выше

/* ---------- размеры ---------- */ await soft.pause(0);
const DPR = Math.min(devicePixelRatio || 1, 1.5);
let dpr = DPR, W = 1, H = 1, narrow = false;
function resize() {
  W = innerWidth; H = innerHeight; narrow = W <= 1000 || W / H < 1.1; low = narrow ? 0 : clamp((820 - H) / 170);
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  fresh = true; rtMain.setSize(w, h); past.forEach(r => r.setSize(w, h)); small.forEach((p, i) => p.forEach(r => r.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))));
  camera.aspect = W / H; camera.fov = narrow ? 40 : 31;
  const half = Math.tan(camera.fov * rad / 2) * camera.aspect; fit = Math.max(1, (narrow ? .455 : .478) / half);
  shiftView(); $('#labels').style.setProperty('--k', narrow ? .8 : clamp(H / 1080, .5, 1.6));
  controls.minDistance = 62 * fit; controls.maxDistance = 150 * fit;
  flakes.userData.uH.value = h / Math.tan(camera.fov * rad / 2) / 2;
  foot();
}
function foot() { document.documentElement.style.setProperty('--foot', $('footer').offsetHeight + 24 + 'px'); } // где кончается линия раздела

let lift = -1, pan = 0; // насколько сцена поднята над нижней панелью и сдвинута вправо, доли экрана
function shiftView(to, side = pan) { lift = to ?? (lift < 0 ? liftGoal() : lift); pan = side; camera.setViewOffset(W, H, -W * pan, H * lift, W, H); }
const panGoal = () => narrow ? 0 : SHOTS[st.step].pan;
const liftGoal = () => narrow ? (st.step > 1 ? .13 : .07) : [.075, .105, .085, .1][st.step] + low * (st.step ? .035 : .01);

/* ---------- подписи на модели ---------- */ await soft.pause(0);
const LABELS = [
  { t: { ru: 'Офис', kk: 'Кеңсе' }, p: [ENTRY, O.height, 27], h: 78 }, { t: { ru: 'Цех', kk: 'Цех' }, p: [HX, HALL.height + HALL.ridge, -27], h: 58 },
].map(l => { const e = document.createElement('div'); e.className = 'lb'; e.append(document.createElement('span')); e.style.setProperty('--h', l.h); $('#labels').append(e); return { ...l, e, v: new V3() }; });

/* ---------- цифры ---------- */ await soft.pause(0);
const base = CASE.base, prop = CASE.proposed;
const HMAX = Math.max(...base.heat), heatOf = v => Math.pow(v / HMAX, .7);
const SNOW = [1, 1, .72, .22, 0, 0, 0, 0, 0, .12, .6, 1], DAY = [0, .05, .25, .5, .8, 1, 1, .85, .55, .3, .08, 0];
const at = (arr, m) => { m = (m % 12 + 12) % 12; const i = Math.floor(m), k = ss(0, 1, m - i); return lerp(arr[i], arr[(i + 1) % 12], k); };   // год по кругу: после декабря январь
const num = n => mln(n).split('\u00a0')[0]; // 13 574 297 → «13,6»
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
/* ---------- язык: меняются только надписи, сцена и ход шага остаются как есть ---------- */ await soft.pause(0);
$('#lang').append(...LANGS.map(([id, name]) => { const b = document.createElement('button'); b.type = 'button'; b.lang = b.dataset.l = id; b.textContent = name; b.addEventListener('click', () => setLang(id)); return b; }));
function relabel() {
  $('#place').textContent = tr(CASE.name);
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

/* ---------- сценарий ---------- */ await soft.pause(0);
const DUR = [7, 9.4, 10.6, 7.5], WAIT = 6;
const st = { step: 0, t: 0, auto: true, userSplit: null, userMonth: null, first: true };
const A = { scan: -90, build: 1e4, model: 0, expl: 0, thermal: 0, front: 0, month: 0, split: 1.02, bars: 0, fall: 0 }; // текущие величины
const io = x => x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2;
const SPEED = 26, FROM = -62; // скорость линии, м/с
function goal(step, t) { // что должно быть на экране в момент t шага
  const g = { scan: -90, build: 1e4, model: 0, expl: 0, thermal: 0, front: 0, month: 0, split: 1.02, bars: 0, fall: 0 };
  if (step === 1) { g.model = 1; const run = FROM + (t - .6) * SPEED, over = Math.max(0, run - 66) / SPEED; g.scan = t < .6 ? lerp(-700, FROM, 1 - (1 - t / .6) ** 3) : run + (over / 1.3) ** 2 * 700; g.build = run; g.expl = 1; }
  if (step > 1) { g.scan = 2600; g.thermal = 1; g.front = 5000; }
  if (step === 2) { g.thermal = ss(.2, .9, t); g.front = lerp(8, 300, io(clamp((t - .2) / 3)) ** 1.25) + clamp((t - 3) / 1.5) ** 2 * 4600; g.bars = clamp((t - 2) / 7.4) * 12; g.month = clamp(g.bars - .5, 0, 11); }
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
  if (step === 3) { A.split = 1.02; if (A.month > 6) A.month -= 12; }   // к январю идём через Новый год, а не назад через лето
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
    A.build = A.build > 260 ? 1e4 : Math.max(-90, A.build) + dt * 300; // ушли с шага посреди стройки: быстро достраиваем
    if (step > 1 || A.model >= .02) A.scan = Math.max(-90, A.scan, ease(A.scan, 2600, dt, 6)); else A.scan = -700;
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
  lineMesh.visible = A.model > 0; real.visible = A.model > 0 && A.scan < 70; plan.visible = A.model > 0; plumeMesh.visible = A.model < .98;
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
  shiftView(st.first || REDUCED ? liftGoal() : ease(lift, liftGoal(), dt, 2), st.first || REDUCED ? panGoal() : ease(pan, panGoal(), dt, 1.2));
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
    const k = Math.min(1, A.bars / 12); // счётчик идёт ровно и не выдаёт месячные суммы базового варианта
    digits($('#cost'), num(base.total * k)); put($('#costUnit'), 'млн\u00a0₸' + (k < 1 ? '' : tr({ ru: ' в год', kk: ' жылдық шығын' }))); digits($('#cost2'), num(lerp(base.total, prop.total, A.fall)));
    $('#cost').classList.toggle('still', k >= 1); $('#cost2').classList.toggle('still', A.fall === 0 || A.fall === 1);
    const i = Math.round(clamp(A.month, 0, 11)), c = step === 3, heat = v => tr({ ru: `тепло ${mln(v)} в год`, kk: `жылуға жылына ${mln(v)}` }); // числа только за год: по месяцам базовый вариант в источнике не разложен
    put($('#mName'), MONTHS[lang][i]);
    if (c) { put($('#tagA'), heat(base.heatTotal)); put($('#tagZ'), heat(prop.heatTotal)); put($('#kEl'), tr({ ru: 'базовый', kk: 'базалық' })); put($('#kHt'), tr({ ru: 'улучшенный', kk: 'жақсартылған' })); }
    else { put($('#kEl'), tr({ ru: 'электричество', kk: 'электр энергиясы' })); put($('#kHt'), tr({ ru: 'тепло', kk: 'жылу' })); }
    $('.read').classList.toggle('cmp', c); $('#bars').setAttribute('aria-valuenow', i + 1); $('#bars').setAttribute('aria-valuetext', MONTHS[lang][i]);
    for (const q of cols) {
      const grow = clamp(A.bars - q.i), e = lerp(base.el[q.i], prop.el[q.i], A.fall) / YMAX * 100, h = lerp(base.heat[q.i], prop.heat[q.i], A.fall) / YMAX * 100;
      q.el.style.height = e * grow + '%'; q.ht.style.height = h * grow + '%'; q.ht.style.bottom = e * grow + '%'; q.g.style.opacity = A.fall; q.e.classList.toggle('sel', q.i === i && grow > 0);
    }
  }
  if (step === 3) {
    const x = A.split * W; $('#split').style.transform = `translateX(${x}px)`; const need = $('#split .a').offsetWidth + (narrow ? 20 : 30);
    $('#split .a').style.opacity = x > need ? 1 : 0; $('#split .z').style.opacity = W - x > need ? 1 : 0; $('#split').style.opacity = A.split > 1.005 ? 0 : '';
  }
  for (const l of LABELS) {
    const on = step === 1 && A.build > along(l.p[0], l.p[2]) + 40 && t > 1; l.e.classList.toggle('on', on); if (!on && step !== 1) continue;
    l.v.set(l.p[0], l.p[1] + (l.p[2] > O.z0 ? 1.3 : 0) * A.expl, l.p[2]); l.v.project(camera); l.e.style.transform = `translate(${((l.v.x + 1) / 2 * W).toFixed(1)}px,${((1 - l.v.y) / 2 * H).toFixed(1)}px)`;
  }
}

/* ---------- управление ---------- */ await soft.pause(0);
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

/* ---------- кадр ---------- */ await soft.pause(0);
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
resize(); real.visible = plan.visible = lineMesh.visible = true; advance(0); paintUI();
await soft.ready(() => { renderer.shadowMap.needsUpdate = true; renderFrame(); }, scene); fresh = true; renderer.shadowMap.needsUpdate = true; advance(0); renderFrame();
requestAnimationFrame(t => { $('#veil').classList.add('off'); frame(t); });
