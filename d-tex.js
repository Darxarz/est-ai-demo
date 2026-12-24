// Процедурные текстуры материалов и материалы three.js со срезом: срез показывает настоящую начинку
import * as THREE from 'three';
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; };   // холсты в обычной памяти: переживают сброс видеокарты
const hex = (a, b, k) => { const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k))})`; };
function speck(g, w, h, r, n, cols, s0, s1, al = 1) {
  for (let i = 0; i < n; i++) { g.globalAlpha = al * (.3 + .7 * r()); g.fillStyle = cols[(r() * cols.length) | 0]; const s = s0 + r() * (s1 - s0), x = r() * w, y = r() * h;
    for (const dx of [0, w, -w]) for (const dy of [0, h, -h]) if (x + dx > -s && x + dx < w + s && y + dy > -s && y + dy < h + s) { g.beginPath(); g.ellipse(x + dx, y + dy, s, s * (.6 + .4 * r()), r() * 3, 0, 7); g.fill(); } }
  g.globalAlpha = 1;
}
function bricks(w, h, cols, rows, a, b, mortar, seed, joint = 5) {
  const c = cv(w, h), g = c.getContext('2d'), r = rng(seed); g.fillStyle = mortar; g.fillRect(0, 0, w, h); speck(g, w, h, r, 900, ['#fff', '#8d8475'], .5, 1.6, .25);
  const bw = w / cols, bh = h / rows;
  for (let y = 0; y < rows; y++) for (let x = -1; x <= cols; x++) {
    const o = (y % 2) * bw / 2, s = rng(seed + y * 97 + ((x + cols) % cols) * 13 + 7), k = (s(), s());
    g.fillStyle = hex(a, b, k); const X = x * bw + o + joint / 2, Y = y * bh + joint / 2, W = bw - joint, HH = bh - joint; g.fillRect(X, Y, W, HH);
    g.fillStyle = 'rgba(255,240,220,.16)'; g.fillRect(X, Y, W, 2); g.fillStyle = 'rgba(40,10,0,.2)'; g.fillRect(X, Y + HH - 2.5, W, 2.5);
  }
  speck(g, w, h, r, 1600, ['#fff', '#5a2415'], .4, 1.5, .12); return c;
}
function noise(w, base, cols, n, s0, s1, al, seed) { const c = cv(w), g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, w, w); speck(g, w, w, rng(seed), n, cols, s0, s1, al); return c; }
function pebbles(base, cols, n, s0, s1, seed) {
  const c = noise(512, base, ['#fff', '#000'], 900, .5, 2, .08, seed), g = c.getContext('2d'), r = rng(seed + 5);
  for (let i = 0; i < n; i++) { const s = s0 + r() * (s1 - s0), x = r() * 512, y = r() * 512, col = cols[(r() * cols.length) | 0];
    for (const dx of [0, 512, -512]) for (const dy of [0, 512, -512]) { const X = x + dx, Y = y + dy; if (X < -s || X > 512 + s || Y < -s || Y > 512 + s) continue;
      g.fillStyle = 'rgba(50,30,15,.35)'; g.beginPath(); g.arc(X + s * .12, Y + s * .16, s, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(X, Y, s * .94, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,220,.28)'; g.beginPath(); g.arc(X - s * .28, Y - s * .3, s * .42, 0, 7); g.fill(); } }
  return c;
}
function wool() {
  const c = cv(512), g = c.getContext('2d'), r = rng(31); g.fillStyle = '#e3c36b'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1500; i++) { g.strokeStyle = ['#f6e3a3', '#c79f45', '#fff3cb', '#d4ad52'][(r() * 4) | 0]; g.globalAlpha = .5; g.lineWidth = .8 + r() * 1.4; const x = r() * 512, y = r() * 512, a = r() * 40 - 20, l = 24 + r() * 46;
    for (const dy of [0, 512, -512]) for (const dx of [0, 512, -512]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.quadraticCurveTo(x + dx + l / 2, y + dy + a, x + dx + l, y + dy + r() * 2); g.stroke(); } }
  g.globalAlpha = 1; return c;
}
function wood(a = '#d8b27e', b = '#b98a52', n = 90, seed = 9, al = .3) {
  const c = cv(1024, 512), g = c.getContext('2d'), r = rng(seed); g.fillStyle = a; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < n; i++) { const y = r() * 512, A = 2 + r() * 7, k = 1 + ((r() * 2) | 0), ph = r() * 6; g.strokeStyle = b; g.globalAlpha = al * (.3 + r()); g.lineWidth = .6 + r() * 2.4;
    for (const d of [0, 512, -512]) { g.beginPath(); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y + d + Math.sin(x / 1024 * 6.2832 * k + ph) * A); g.stroke(); } }
  g.globalAlpha = 1; return c;
}
function hatch() {                                            // «ИИ не нашёл»: бледная поверхность с янтарной штриховкой
  const c = cv(256), g = c.getContext('2d'); g.fillStyle = '#f8f5ee'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#E39A1F'; g.lineWidth = 17;
  for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 128 - 20, 276); g.lineTo(i * 128 + 276, -20); g.stroke(); } return c;
}
// ключ: холст, размер плитки в метрах, шероховатость
const DEF = {
  brick:    [() => bricks(512, 512, 4, 8, '#b9573a', '#93402a', '#d2c6b3', 3), 2, 1.32, .92],
  silicate: [() => bricks(512, 512, 4, 8, '#efebe0', '#d9d3c4', '#b9b3a6', 5), 2, 1.32, .9],
  gas:      [() => { const c = bricks(512, 512, 2, 4, '#f0f0ec', '#e2e3df', '#bfc0bb', 7, 4), g = c.getContext('2d'); speck(g, 512, 512, rng(8), 2600, ['#c4c6c2', '#fff'], .6, 2, .6); return c; }, 2.4, 2.4, .95],
  concrete: [() => pebbles('#c3c1bb', ['#a9a7a1', '#d3d1cb', '#b5b0a5'], 90, 4, 13, 11), 1.6, 1.6, .85],
  claycon:  [() => pebbles('#b9afa2', ['#8f7462', '#a5887200'.slice(0, 7), '#94806f'], 260, 7, 17, 13), 1.5, 1.5, .92],
  clay:     [() => pebbles('#8a5a3c', ['#b5734a', '#a5623b', '#c58a60', '#96573a'], 620, 13, 24, 17), 1.6, 1.6, .95],
  wool:     [wool, 1.4, 1.4, 1],
  eps:      [() => pebbles('#e8edf0', ['#fbfdfe', '#f1f6f8'], 560, 10, 17, 21), 1, 1, .85],
  plaster:  [() => noise(512, '#ebe2cf', ['#fbf5e8', '#d8ccb4', '#e3d8c2'], 5200, .8, 3, .35, 23), 2.5, 2.5, .95],
  screed:   [() => noise(512, '#c4c5c2', ['#d8d9d6', '#aeb0ad', '#b9bab6'], 4200, .8, 3.5, .4, 25), 3, 3, .95],
  wood:     [() => wood(), 2, 1, .7],
  parquet:  [() => { const c = wood('#d9bd92', '#b28d5a', 60, 41, .22), g = c.getContext('2d'); g.fillStyle = 'rgba(90,60,30,.4)'; for (let y = 0; y < 512; y += 64) { g.fillRect(0, y, 1024, 2); g.fillRect((y * 5.3) % 1024, y, 2, 64); g.fillRect((y * 5.3 + 512) % 1024, y, 2, 64); } return c; }, 3, 1.5, .6],
  inner:    [() => noise(256, '#f4efe4', ['#fff', '#e6dfd0'], 700, .8, 3, .3, 27), 2, 2, .95],
  unknown:  [hatch, 2.2, 2.2, .95],
};
const KEY = { rc: 'concrete', hollow: 'concrete' };           // материалы модели → текстура
export const texKey = m => KEY[m] || (DEF[m] ? m : 'plaster');
const cvs = {}, texs = {};
export const canvasOf = m => cvs[texKey(m)] ??= DEF[texKey(m)][0]();
export const metres = m => DEF[texKey(m)].slice(1, 3);
export function texOf(m) {
  const k = texKey(m); if (texs[k]) return texs[k];
  const t = new THREE.CanvasTexture(canvasOf(k)); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(1 / DEF[k][1], 1 / DEF[k][2]); t.updateMatrix(); t.matrixAutoUpdate = false; return texs[k] = t;
}
export function deskTex() { const t = new THREE.CanvasTexture(wood('#d9d2c5', '#b5a98f', 260, 77, .13)); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }

// Две плоскости среза: горизонтальная (рост и «снять крышу») и вертикальная поперёк двора
export const planeY = new THREE.Plane(new THREE.Vector3(0, -1, 0), 999), planeZ = new THREE.Plane(new THREE.Vector3(0, 0, -1), 999);
const PL = [planeY, planeZ], uPY = { value: 999 }, uPZ = { value: 999 };
export function setCut(y, z) { planeY.constant = uPY.value = y; planeZ.constant = uPZ.value = z; }
const inject = (m, uni, instTint) => {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uni, { uPY, uPZ });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wq=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wq=instanceMatrix*wq;
      #endif
      vWP=(modelMatrix*wq).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; uniform float uPY,uPZ,uR,uInv,uTK; uniform vec3 uC,uT;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { float rr=distance(vWP,uC); if(uInv<.5? rr>uR : rr<uR) discard; }`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,uT,uTK);')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if(!gl_FrontFacing){ // срез: точка на плоскости разреза, а не на задней стенке
        float ty=(uPY-cameraPosition.y)/(vWP.y-cameraPosition.y), tz=(uPZ-cameraPosition.z)/(vWP.z-cameraPosition.z);
        bool oy=cameraPosition.y>uPY, oz=cameraPosition.z>uPZ; ty=oy?ty:0.; tz=oz?tz:0.;
        vec3 q=mix(cameraPosition,vWP,max(ty,tz)); vec2 cu=ty>tz?q.xz:q.xy; vec3 cc=diffuse;
        #ifdef USE_COLOR
          cc*=vColor.rgb;
        #endif
        #ifdef USE_MAP
          vec2 cm=cu*uRep; cc*=textureGrad(map,cm,dFdx(cm),dFdy(cm)).rgb;
        #endif
        gl_FragColor=vec4(mix(cc,uT,uTK*.6)*(ty>tz?1.05:.95),gl_FragColor.a);
      }`).replace('uniform vec3 uC,uT;', 'uniform vec3 uC,uT; uniform vec2 uRep;');
  };
  m.customProgramCacheKey = () => 'cap' + (m.map ? 1 : 0) + (m.vertexColors ? 1 : 0);
};
export function solid(key, opt = {}) {
  const map = key ? texOf(key) : null, uni = { uR: { value: 1e6 }, uInv: { value: 0 }, uC: { value: new THREE.Vector3() }, uT: { value: new THREE.Color() }, uTK: { value: 0 }, uRep: { value: map ? map.repeat : new THREE.Vector2(1, 1) } };
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, clippingPlanes: PL, clipShadows: true, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, shadowSide: THREE.DoubleSide, ...opt });
  m.userData.u = uni; inject(m, uni); return m;
}
export const clipped = m => { m.clippingPlanes = PL; return m; };
