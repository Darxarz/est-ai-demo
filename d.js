// Сцена, шаги показа и управление
import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';
import { smooth } from './smooth.js';
import { t, apply, setLang, onLang, LANGS, lang } from './i18n.js';
import { SHEETS, SCHOOL, UNIF } from './psd.js';
import { CITIES, MEASURES } from './engine.js';
import { calcModel, ASSEMBLIES, OPENINGS, GUESS, Uof, extra, COLD } from './model.js';
import * as X from './d-text.js';
import * as G from './d-geo.js';
import { setCut, deskTex } from './d-tex.js';
import { drawSheet, PLAN, SMALL, EL, SEC, HV, px, pz } from './d-sheets.js';
import { buildModel, layersFor, fatLines, lineMat } from './d-model.js';
import * as P from './d-panel.js';

const $ = s => document.querySelector(s), U = X.U, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const N = CITIES.astana.norm, TOP = G.BASE + G.FLOORS * G.H;
await Promise.all(['400 20px Onest', '600 20px Onest'].flatMap(f => [document.fonts.load(f, 'Аb'), document.fonts.load(f, 'ҚӘ₸')])).catch(() => {});

// ===== сцена =====
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const soft = smooth(renderer);
renderer.setPixelRatio(Math.min(1.5, devicePixelRatio)); renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.1; renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const canvas = renderer.domElement; canvas.tabIndex = 0; $('#scene').append(canvas);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 8, 1400); scene.background = new THREE.Color('#d9d2c5');
scene.environmentIntensity = .42;
const makeEnv = async () => { const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(); pm.fromScene(room, .04).dispose(); await soft.idle(); scene.environment = soft.now(() => pm.fromScene(room, .04)).texture; pm.dispose(); }, env = makeEnv();
scene.add(new THREE.HemisphereLight('#f7f9fd', '#cbbfa8', 1.75));
{ const f = new THREE.DirectionalLight('#dfeaf5', .55); f.position.set(10, 40, 120); scene.add(f); }
const sun = new THREE.DirectionalLight('#fff6e8', 2.5); sun.position.set(150, 112, 52); sun.target.position.set(36, 0, 21); sun.castShadow = true; sun.shadow.mapSize.set(3072, 3072); sun.shadow.bias = -.0004; sun.shadow.normalBias = .06; sun.shadow.radius = 2.5;
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 60, bottom: -60, near: 30, far: 300 }); scene.add(sun, sun.target);
const dirtyShadow = () => { renderer.shadowMap.needsUpdate = true; };
const desk = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshBasicMaterial({ map: deskTex() })); desk.material.map.repeat.set(14, 28); desk.rotation.x = -Math.PI / 2; desk.position.y = -.5; scene.add(desk);

// листы: план лежит точно под моделью
const sheets = []; for (const [i, s] of SHEETS.entries()) {
  await soft.pause(0);
  const S = i ? SMALL : PLAN, w = S.w * S.s, h = S.h * S.s, g = new THREE.Group(), cv = document.createElement('canvas');
  drawSheet(i, cv, i ? 1536 : 3584); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2).translate(w / 2, 0, h / 2), i ? new THREE.MeshBasicMaterial({ map: tex, color: '#f3f2ef' }) : new THREE.MeshLambertMaterial({ map: tex })); m.receiveShadow = !i;
  const edge = new THREE.Mesh(new THREE.BoxGeometry(w, .3, h).translate(w / 2, -.17, h / 2), new THREE.MeshBasicMaterial({ color: '#d9d3c6' })); edge.castShadow = true; g.add(edge, m);
  // мягкая тень листа на столе
  const sc = document.createElement('canvas'); sc.width = 256; sc.height = 192; const c = sc.getContext('2d'); c.filter = 'blur(9px)'; c.fillStyle = 'rgba(70,44,14,.5)'; c.fillRect(22, 20, 212, 152); const sh = new THREE.Mesh(new THREE.PlaneGeometry(w * 256 / 212, h * 192 / 152).rotateX(-Math.PI / 2).translate(w / 2 - .8, -.4, h / 2 + 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })); g.add(sh);
  scene.add(g); sheets.push({ g, S, cv, tex, i, at: (x, y, up = .05) => g.localToWorld(new THREE.Vector3(x * S.s, up, y * S.s)) });
}
function placeSheets(port) {
  sheets[0].g.position.set(-PLAN.ox * PLAN.s, 0, -PLAN.oy * PLAN.s); const x0 = sheets[0].g.position.x, z0 = sheets[0].g.position.z;
  const at = port ? [[x0 - 1, z0 + 81], [x0 + 35, z0 + 81.5], [x0 + 71, z0 + 81]] : [[x0 + 109, z0 - 9], [x0 + 109.5, z0 + 39], [x0 - 65, z0 + 19]], r = port ? [0, 0, 0] : [-.012, .01, .014];
  [1, 2, 3].forEach((s, i) => { sheets[s].g.position.set(at[i][0], .02 * i, at[i][1]); sheets[s].g.rotation.y = r[i]; sheets[s].g.scale.setScalar(port ? .67 : 1.17); }); scene.updateMatrixWorld();
}
// карандаш и линейка на столе
{ const p = new G.Build(), hex = new THREE.CylinderGeometry(.55, .55, 17, 6).rotateZ(Math.PI / 2); p.add(hex, '#0b6a5f').add(new THREE.CylinderGeometry(.02, .55, 2.2, 6).rotateZ(Math.PI / 2), '#e2c190', new THREE.Matrix4().makeTranslation(-9.6, 0, 0)).add(new THREE.CylinderGeometry(.01, .17, .7, 6).rotateZ(Math.PI / 2), '#26343b', new THREE.Matrix4().makeTranslation(-10.45, 0, 0)).add(new THREE.CylinderGeometry(.56, .56, 1.2, 12).rotateZ(Math.PI / 2), '#b9c1c2', new THREE.Matrix4().makeTranslation(9, 0, 0));
  const m = new THREE.Mesh(p.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45 })); m.position.set(-55, .3, 55); m.rotation.y = .5; m.castShadow = true; scene.add(m); }

await soft.pause(0); // ===== модель =====
const elements = G.makeElements(), model = buildModel(elements); scene.add(model.root);
const S = { elements, sel: [], tab: 'mat', pick: null, multi: false, list: false, on: [], now: null, after: null, similar: e => elements.filter(q => q.type === e.type && (e.src === 'none' || e.src === 'guess' ? q.src === e.src : q.src !== 'none' && q.src !== 'guess' && q.asm === e.asm && P.customSame(q.layers || [{ m: 0, d: 0 }], e.layers || [{ m: 0, d: 0 }]))) };
const recalc = () => { const a = { ...SCHOOL, elements, city: 'astana' }; S.now = calcModel(a); S.after = calcModel({ ...a, on: S.on }); }; recalc();
// тень-подложка под зданием
{ const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), k = 512 / 100; g.filter = 'blur(10px)'; g.fillStyle = 'rgba(60,45,25,.62)'; g.beginPath(); SCHOOL.poly.forEach((p, i) => g.lineTo((p[0] + 14) * k, (p[1] + 29) * k)); g.fill(); g.filter = 'blur(1px)'; g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); G.inset(.3).forEach(p => g.lineTo((p[0] + 14) * k, (p[1] + 29) * k)); g.fill();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(100, 100).rotateX(-Math.PI / 2).translate(36, 0, 21), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0 })); m.position.y = .06; scene.add(m); var contact = m; }

await soft.pause(0); // ===== линии находок =====
const GR = '#00887A', AM = '#D98B0B', res = new THREE.Vector2(); const mats = [];
const LM = (c, w, o) => { const m = lineMat(c, w, o); mats.push(m); return m; };
const cut = (x0, y0, x1, y1, st = 12) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / st)), o = []; for (let i = 0; i < n; i++) o.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, x0 + (x1 - x0) * (i + 1) / n, y0 + (y1 - y0) * (i + 1) / n]); return o; };
const rect = (x, y, w, h, st) => [...cut(x, y, x + w, y, st), ...cut(x + w, y, x + w, y + h, st), ...cut(x + w, y + h, x, y + h, st), ...cut(x, y + h, x, y, st)];
const planLine = (a, b, c, d, st) => cut(px(a), pz(b), px(c), pz(d), st);
const winPlan = G.FACADES.flatMap(F => F.segs.flatMap(s => G.holes(F, s, 0).filter(h => !h.door).map(h => { const a = G.toWorld(s, h.x0, -.27), b = G.toWorld(s, h.x1, -.27); return [px(a[0]), pz(a[1]), px(b[0]), pz(b[1])]; })));
const elev = [[EL.y1, false], [EL.y2, true]], eh = h => (G.BASE + h) * EL.s;
const winElev = elev.flatMap(([y, north]) => G.FACADES.flatMap(F => F.segs.flatMap(s => (north ? s.n[1] > -.9 : s.n[1] < .9) ? [] : [0, 1, 2].flatMap(f => G.holes(F, s, f).flatMap(h => { const a = G.toWorld(s, h.x0, 0)[0], b = G.toWorld(s, h.x1, 0)[0], q = x => EL.x + (north ? 72 - x : x) * EL.s, l = Math.min(q(a), q(b)); return rect(l, y - eh(f * G.H + h.y1), Math.abs(q(b) - q(a)), (h.y1 - h.y0) * EL.s, 99); })))));
const secW = (() => { let x = SEC.x; const o = []; for (const l of ASSEMBLIES.brick510.layers) { o.push(...rect(x, SEC.y, l.d * SEC.k, SEC.h, 9)); x += l.d * SEC.k; } return o; })(), secR = (() => { let y = SEC.ry + 40; const o = []; for (const l of ASSEMBLIES.roofclay.layers) { const h = l.d * SEC.rk; y -= h; o.push(...rect(SEC.rx, y, SEC.rw, h, 9)); } return o; })();
const hx = x => HV.x + x * HV.s, hz = z => HV.y + z * HV.s;
const SCAN = [
  { s: 0, c: GR, w: 4.5, at: .6, d: 1.5, seg: SCHOOL.poly.flatMap((p, i, a) => planLine(...p, ...a[(i + 1) % 8], 8)), lab: X.FOUND.contour, pos: [px(9), pz(0)], m: 66 },
  { s: 0, c: GR, w: 2.2, at: 1.7, d: 1.2, seg: G.PARTS.flatMap(p => p.ax === 'x' ? planLine(p.a, p.at, p.b, p.at) : planLine(p.at, p.a, p.at, p.b)), lab: X.FOUND.rooms, pos: [px(36), pz(12)], dn: 1, m: 52 },
  { s: 0, c: GR, w: 2.6, at: 2.7, d: .9, seg: [...cut(px(0), pz(0) - 40, px(72), pz(0) - 40), ...cut(px(0) - 40, pz(0), px(0) - 40, pz(42)), ...cut(px(0), pz(42) + 26, px(72), pz(42) + 26)], lab: X.FOUND.dims, pos: [px(7.5), pz(42) + 26], dn: 1, m: 17 },
  { s: 1, c: GR, w: 2.6, at: 3.5, d: .8, seg: elev.flatMap(([y]) => [0, 1, 2, 3].flatMap(f => cut(EL.x, y - eh(f * G.H), EL.x + 72 * EL.s, y - eh(f * G.H)))), lab: X.FOUND.floors, pos: [EL.x + 90, EL.y1 - eh(9.9)], m: 38 },
  { s: 1, c: GR, w: 2, at: 4.2, d: 1.1, seg: winElev, lab: X.FOUND.wins(model.winCount), pos: [EL.x + 70, EL.y2 - eh(1)], dn: 1, m: 25 },
  { s: 2, c: GR, w: 3, at: 5.3, d: .9, seg: secW, lab: X.FOUND.wall, pos: [SEC.x + 1, SEC.y], al: 'r', ap: 'c', m: 46 },
  { s: 2, c: GR, w: 3, at: 6.1, d: .9, seg: secR, lab: X.FOUND.roof, pos: [SEC.rx + 87, SEC.ry + 34], dn: 1, al: 'r', ap: 'c', m: 80 },
  { s: 3, c: GR, w: 3.4, at: 7, d: .9, seg: [...cut(hx(7.5), hz(39), hx(7.5), hz(7.5)), ...cut(hx(7.5), hz(7.5), hx(64.5), hz(7.5)), ...cut(hx(64.5), hz(7.5), hx(64.5), hz(39))], lab: X.FOUND.vent, pos: [hx(36), hz(7.5)], m: 58 },
  { s: 3, c: GR, w: 3, at: 7.8, d: .8, seg: winPlan.map(q => q.map((v, i) => i % 2 ? hz((v - PLAN.oy) * PLAN.s) : hx((v - PLAN.ox) * PLAN.s))), lab: X.FOUND.rads, pos: [hx(57), hz(28)], dn: 1, al: 'l', m: 16 },
  { s: 0, c: AM, w: 6, at: 8.8, d: 1, seg: [...planLine(57, 15, 57, 42, 8), ...planLine(57, 42, 72, 42, 8), ...planLine(72, 42, 72, 15, 8), ...planLine(72, 15, 57, 15, 8)], lab: X.FOUND.none, pos: [px(57), pz(29)], ask: true, dn: 1, al: 'l', m: 20 },
];
for (const q of SCAN) { const g = sheets[q.s], k = g.S.s; q.line = fatLines(q.seg.flatMap(a => [a[0] * k, .14, a[1] * k, a[2] * k, .14, a[3] * k]), LM(q.c, q.w)); q.line.renderOrder = 3; q.n = q.seg.length; q.line.geometry.instanceCount = 0; g.g.add(q.line); }
// контур, который поднимается с листа вместе со стенами
const rise = new THREE.Group(); scene.add(rise);
{ const o = []; const add = (a, b, c, d) => o.push(a, 0, b, c, 0, d); SCHOOL.poly.forEach((p, i, a) => add(...p, ...a[(i + 1) % 8])); G.inset(G.T0).forEach((p, i, a) => add(...p, ...a[(i + 1) % 8])); rise.add(fatLines(o, LM(GR, 3.4))); const q = []; for (const p of G.PARTS) p.ax === 'x' ? q.push(p.a, 0, p.at, p.b, 0, p.at) : q.push(p.at, 0, p.a, p.at, 0, p.b); rise.add(fatLines(q, LM(GR, 1.6))); }
let selLine = null, askLine = null; const selM = LM(GR, 5), selB = LM(GR, 2, { depthTest: false, opacity: .2 }), askM = LM(AM, 3);
const outlineObj = (list, ms) => { const g = new THREE.Group(); if (list.length) { const p = model.outline(list); ms.forEach((m, i) => { const l = fatLines(p, m); l.renderOrder = 4 + i; g.add(l); }); } model.root.add(g); return g; };
const drop = g => { if (g) { g.children.forEach(c => c.geometry.dispose()); g.removeFromParent(); } };
const outlines = () => { drop(selLine); drop(askLine); selLine = outlineObj(step === 2 ? S.sel : [], [selM, selB]); askLine = outlineObj(step === 2 ? elements.filter(e => e.type === 'window' && e.src === 'none' && !S.sel.includes(e)) : [], [askM]); };

await soft.pause(0); // ===== подписи =====
const labs = [];
function label(o, pos, ask, dn, end, al = 'c') { const d = document.createElement('div'); d.className = 'lab ' + al + (ask ? ' ask' : '') + (dn ? ' dn' : ''); d.innerHTML = '<b></b>'; $('#labels').append(d); const l = { d, b: d.firstChild, pos, end, o, al, on: false }; l.b.textContent = t(o); labs.push(l); return l; }
for (const q of SCAN) q.label = label(q.lab, () => sheets[q.s].at(...q.pos), q.ask, q.dn, () => sheets[q.s].at(q.pos[0], q.pos[1] + (q.dn ? q.m : -q.m)), q.al);
const alignLabs = () => { for (const q of SCAN) { const l = q.label, a = port && q.ap || q.al || 'c'; l.d.classList.remove('l', 'r', 'c'); l.d.classList.add(l.al = a); } };
const partL = [label(X.PART_L.roof, () => new THREE.Vector3(24, TOP + 2.8, 7.2)), label(X.PART_L.door, () => new THREE.Vector3(36, 3.9, 17)), label(X.PART_L.wall, () => new THREE.Vector3(15, TOP + .9, 42)), label(X.PART_L.east, () => new THREE.Vector3(72, 8.6, 30), true)];
const show = (l, v) => { l.on = v; l.d.classList.toggle('on', v); };

await soft.pause(0); // ===== время, камера =====
const E = { io: k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2, out: k => 1 - (1 - k) ** 3, lin: k => k };
let tweens = [], timers = [];
const tween = (dur, fn, { delay = 0, ease = E.io, tag } = {}) => new Promise(r => { if (tag) tweens = tweens.filter(w => w.tag !== tag); if (calm || dur <= 0) { fn(1); r(); } else tweens.push({ a: -delay, dur, fn, ease, r, tag }); });
const after = (s, fn) => { const o = { t: s, fn }; timers.push(o); return o; };
const st = { rise: 0, ex: 0, cz: 999, off: [0, 0] };
const controls = new OrbitControls(camera, canvas); Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, minPolarAngle: .12, maxPolarAngle: 1.5, rotateSpeed: .55, zoomSpeed: .7 });
let free = { x: 0, y: 0, w: 1, h: 1 }, port = false, drift = true, driftT = 0;
const B0 = [0, 0, 0, 72, TOP + 2.6, 42];
const CAM = {                                                  // угол и объём, который должен поместиться в свободную часть экрана
  desk: { az: 0, pol: 8, box: [-85, 0, -28, 153, 0, 65], pad: .985 }, deskP: { az: 0, pol: 5, box: [-20, 0, -20, 88, 0, 90], pad: .97 },
  model: { az: 38, pol: 57, box: B0, pad: .95 }, floors: { az: 40, pol: 58, box: [0, 0, 0, 72, TOP + 20, 42], pad: .97 }, cut: { az: 16, pol: 60, box: [0, 0, 0, 72, TOP + 2, 24], pad: .95 },
  mats: { az: 46, pol: 58, box: B0, pad: .95 }, sol: { az: 40, pol: 57, box: B0, pad: .95 },
};
const probe = new THREE.PerspectiveCamera(26, 1, 1, 5000), pq = new THREE.Vector3();
function goal(name) {
  const c = CAM[name === 'desk' && port ? 'deskP' : name], [a, b, d, e, f, g] = c.box, at = new THREE.Vector3((a + e) / 2, (b + f) / 2 * .8, (d + g) / 2), th = c.az * Math.PI / 180, ph = c.pol * Math.PI / 180; probe.aspect = innerWidth / innerHeight; probe.updateProjectionMatrix();
  const see = r => { probe.position.setFromSpherical(new THREE.Spherical(r, ph, th)).add(at); probe.lookAt(at); probe.updateMatrixWorld(); const m = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < 8; i++) { pq.set(i & 1 ? a : e, i & 2 ? b : f, i & 4 ? d : g).project(probe); const x = (pq.x + 1) / 2 * innerWidth, y = (1 - pq.y) / 2 * innerHeight; m[0] = Math.min(m[0], x); m[1] = Math.min(m[1], y); m[2] = Math.max(m[2], x); m[3] = Math.max(m[3], y); } return m; };
  let lo = 60, hi = 900; for (let i = 0; i < 22; i++) { const r = (lo + hi) / 2, m = see(r); if (m[2] - m[0] > free.w * c.pad || m[3] - m[1] > free.h * c.pad) lo = r; else hi = r; }
  const m = see(hi); return { d: hi, th, ph, at, off: [(m[0] + m[2]) / 2 - (free.x + free.w / 2), (m[1] + m[3]) / 2 - (free.y + free.h / 2)] };
}
let camNow = 'desk';
const place = (g, s = new THREE.Spherical(g.d, g.ph, g.th)) => { camera.position.setFromSpherical(s).add(g.at); controls.target.copy(g.at); };
function fly(name, dur = 1.8) {
  camNow = name; const b = goal(name), v = camera.position.clone().sub(controls.target), s = new THREE.Spherical().setFromVector3(v), a = { d: s.radius, ph: s.phi, th: s.theta, at: controls.target.clone() }; let dth = b.th - a.th; dth = Math.atan2(Math.sin(dth), Math.cos(dth)); const o0 = [...st.off], o1 = b.off;
  controls.minDistance = 0; controls.maxDistance = 1e4; busy = true;
  return tween(dur, k => { place({ d: a.d + (b.d - a.d) * k, ph: a.ph + (b.ph - a.ph) * k, th: a.th + dth * k, at: a.at.clone().lerp(b.at, k) }); st.off = [o0[0] + (o1[0] - o0[0]) * k, o0[1] + (o1[1] - o0[1]) * k]; if (k === 1) { busy = false; lim(b.d); driftT = 0; } }, { tag: 'cam' });
}
let busy = false; const lim = d => { controls.minDistance = d * .38; controls.maxDistance = d * 1.25; };
const offs = () => goal(camNow).off;
function measure() {
  port = innerWidth / innerHeight <= 1; const nav = $('#nav').offsetHeight, head = $('#head').getBoundingClientRect().bottom, pan = $('#panel'), on = !pan.classList.contains('off'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), pw = on && !port ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue(certOn ? '--pww' : '--pw')) * rem + parseFloat(getComputedStyle(pan).right) : 0; document.documentElement.style.setProperty('--navh', nav + 'px');
  const ph = on && port ? pan.offsetHeight : 0, bar = !$('#modes').hidden ? $('#modes') : port && !$('#heatkey').hidden ? $('#heatkey') : null, md = bar ? Math.max(0, innerHeight - nav - ph - bar.getBoundingClientRect().top + 10) : 0; const y0 = port ? head + 6 : step <= 0 ? $('#right').getBoundingClientRect().bottom + 22 : head * .8;
  free = { x: 0, y: y0, w: innerWidth - pw, h: innerHeight - nav - ph - md - y0 }; $('#modes').style.left = free.w / 2 + 'px';
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); mats.forEach(m => m.resolution.set(w, h)); const was = port; measure(); alignLabs(); placeSheets(port); tweens = tweens.filter(q => q.tag !== 'cam' || (q.fn(1), q.r(), false)); place(goal(camNow)); st.off = offs(); lim(goal(camNow).d); dirtyShadow(); }

await soft.pause(0); // ===== состояние здания =====
let mode = 'whole';
function setRise(k) { st.rise = k; const y = k * (TOP + 4.5); model.root.visible = k > 0; rise.visible = k > 0 && k < 1; rise.position.y = Math.min(y, TOP); rise.children.forEach(c => c.material.opacity = Math.min(1, (1 - k) * 5)); rise.children[1].visible = y < TOP; contact.material.opacity = Math.min(1, k * 3); setCut(k >= 1 ? 999 : y, st.cz); dirtyShadow(); }
function setCutZ(v) { st.cz = v <= 0 ? 999 : 42.4 - v / 100 * 38.6; setCut(st.rise >= 1 ? 999 : st.rise * (TOP + 4.5), st.cz); const r = $('#cut'); r.value = v; r.style.setProperty('--v', v + '%'); dirtyShadow(); }
const setEx = k => { st.ex = k; model.explode(k); if (step === 2) outlines(); dirtyShadow(); };
function setMode(m, inst) {
  mode = m; const e0 = st.ex, e1 = m === 'floors' ? 1 : 0, c0 = +$('#cut').value, c1 = m === 'cut' ? 58 : 0; $('#cutbox').hidden = m !== 'cut'; segm(); partL.forEach(l => show(l, false));
  tween(inst ? 0 : 1.5, k => { setEx(e0 + (e1 - e0) * k); }, { tag: 'ex' }); if (c0 !== c1) tween(inst ? 0 : 1.8, k => setCutZ(c0 + (c1 - c0) * k), { tag: 'cut' }); measure(); fly(m === 'whole' ? (step === 2 ? 'mats' : step === 3 ? 'sol' : 'model') : m, inst ? 0 : 1.7);
}
const segm = () => { $('#segm').innerHTML = [['whole', U.whole], ['floors', U.floors], ['cut', U.cut]].map(([k, l]) => `<button data-mode="${k}" aria-pressed="${mode === k}">${t(l)}</button>`).join(''); };

// тепловая окраска: чем больше Вт с квадратного метра в самый холодный день, тем краснее
const RAMP = ['#F7E9C9', '#F3B463', '#E4682F', '#B7281B'].map(c => new THREE.Color(c));
const heatCol = u => { const q = Math.log((20 - COLD.astana) * u / 9) / Math.log(145 / 9), k = Math.max(0, Math.min(.999, q)) * 3, i = k | 0; return RAMP[i].clone().lerp(RAMP[i + 1], k - i); };
let heat = true;
function uNow(e) { if (e.type === 'window') { const u = OPENINGS[e.asm || GUESS.window].U; return S.on.includes('win') ? Math.min(u, N.win) : u; } const ls = layersFor(e) || ASSEMBLIES[GUESS[e.type]].layers, on = S.on.includes(e.type === 'wall' ? 'walls' : 'roof'), d = on ? extra(ls, N[e.type], UNIF[e.type]) : 0; return Uof(d ? [...ls, { m: 'wool', d }] : ls); }
const tints = () => { for (const e of elements) if (step === 3 && heat) model.tint(e, heatCol(uNow(e)), .86); else if (step === 2 && S.sel.includes(e)) model.tint(e, GR, performance.now() < quiet ? 0 : .16); else model.tint(e, null, 0); };
// меры видны на модели: вата и новая штукатурка, новые окна
let dressed = new Map(), queue = [], quiet = 0;
function dressMeasures(inst) {
  for (const e of elements) { const on = step === 3 && S.on.includes({ wall: 'walls', roof: 'roof', window: 'win' }[e.type]) , was = dressed.get(e.id) || false; if (on === was) continue; dressed.set(e.id, on); queue.push(() => {
      if (e.type === 'window') { const a = e.asm; if (on && OPENINGS[a || GUESS.window].U > N.win) model.dress(e, { from: inst ? null : model.worldCenter(e), view: 'pvc2e' }); else model.dress(e); return; }
      const ls = layersFor(e) || ASSEMBLIES[GUESS[e.type]].layers, d = on ? extra(ls, N[e.type], UNIF[e.type]) : 0, x = !d ? null : e.type === 'wall' ? [...ls, { m: 'wool', d }, { m: 'plaster', d: .01 }] : [...ls.slice(0, -1), { m: 'wool', d }, ls.at(-1)];
      model.dress(e, { from: inst ? null : model.worldCenter(e), extraLayers: x }); }); }
  if (inst) flush();
}
const flush = () => { queue.forEach(f => f()); queue = []; model.finish(); dirtyShadow(); };

await soft.pause(0); // ===== панель =====
const body = $('#body'), footEl = $('#foot'); let certOn = false;
function render(k = 1) {
  const f = document.activeElement?.dataset?.k, top = body.scrollTop, same = body.dataset.v === view(); if (step !== 2 && step !== 3) return;
  body.innerHTML = step === 2 ? (S.sel.length ? P.editor(S) : P.overview(S)) : certOn ? P.cert(S) : P.solution(S); footEl.hidden = step === 3 && certOn; footEl.innerHTML = step === 2 ? P.foot(S) : P.solFoot(S); $('#panel').classList.toggle('wide', step === 3 && certOn);
  body.dataset.v = view(); body.scrollTop = same ? top : 0; P.draw(body, S, k); if (f) body.querySelector(`[data-k="${CSS.escape(f)}"]`)?.focus({ preventScroll: true });
}
const view = () => step + (certOn ? 'c' : '') + (S.sel.length ? 's' + S.tab + (S.pick ?? '') : 'o') + S.list;
const chartAnim = () => tween(.7, k => { const c = body.querySelector('#chart'); if (c) P.draw({ querySelectorAll: () => [], querySelector: s => s === '#chart' ? c : null }, S, k < 1 ? .16 : 1); }, { ease: E.lin, tag: 'chart' });
function select(ids, keep) { S.sel = (Array.isArray(ids) ? ids : [ids]).map(i => model.byId.get(i)).filter(Boolean); if (!keep) { S.pick = null; if (S.sel.some(e => e.src === 'none' || e.src === 'guess')) S.tab = 'mat'; } tints(); outlines(); render(); heads(); if (S.sel.length === 1) face(S.sel[0]); }
function face(e) { if (e.normal.y > .5) return; const v = camera.position.clone().sub(controls.target).setY(0).normalize(); if (v.dot(e.normal) > .25) return; const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)), to = Math.atan2(e.normal.x, e.normal.z) + .55, a = s.theta; let d = to - a; d = Math.atan2(Math.sin(d), Math.cos(d)); drift = false; tween(1.1, k => { s.theta = a + d * k; camera.position.setFromSpherical(s).add(controls.target); }, { tag: 'cam' }); }
function setAsm(list, asm, { layers = null, demo = false, from = null, inst = false } = {}) {
  for (const e of list) { e.asm = asm; if (layers) e.layers = layers.map(l => ({ ...l })); else delete e.layers; e.src = demo ? 'guess' : 'human'; const c = from && list.length === 1 ? from : model.worldCenter(e).add(new THREE.Vector3(0, 0, e.type === 'wall' && e.f % 2 ? 6 : 0)); queue.push(() => model.dress(e, { from: inst || calm ? null : c })); }
  if (inst) flush(); quiet = performance.now() + 2600; setTimeout(tints, 2700); recalc(); tints(); render(); outlines();
}
function editLayers(fn) { const ls = (layersFor(S.sel[0]) || ASSEMBLIES[GUESS[S.sel[0].type]].layers).map(l => ({ ...l })); fn(ls); const list = [...S.sel]; const eq = Object.keys(ASSEMBLIES).find(k => ASSEMBLIES[k].for === list[0].type && P.customSame(ASSEMBLIES[k].layers, ls)); setAsm(list, eq || null, { layers: eq ? null : ls }); }
const BR = [.12, .25, .38, .51, .64]; const stepD = (l, s) => { if (l.m === 'brick' || l.m === 'silicate') { const i = BR.reduce((b, v, j) => Math.abs(v - l.d) < Math.abs(BR[b] - l.d) ? j : b, 0); return BR[Math.max(0, Math.min(4, i + s))]; } const q = l.d > .1 + 1e-6 || (l.d > .1 - 1e-6 && s > 0) ? .05 : .01; return Math.max(.01, Math.min(.8, Math.round((l.d + s * q) * 100) / 100)); };
const setOn = on => { S.on = on; recalc(); tints(); dressMeasures(); render(.001); chartAnim(); };
const multi = v => { S.multi = v; controls.enabled = !v; };
const ACT = {
  close: () => { multi(false); select([]); }, list: () => { S.list = !S.list; render(); }, multi: () => { multi(!S.multi); render(); },
  sel: d => select(d.id), ids: d => select(d.ids.split(',')), group: d => select(elements.filter(e => e.src === 'none' && e.type === d.type).map(e => e.id)), same: () => select(S.similar(S.sel[0]).map(e => e.id), true),
  asm: d => { const l = [...S.sel]; setAsm(l, d.asm); }, tab: d => { S.tab = d.tab; S.pick = null; render(); }, pick: d => { S.pick = +d.i; render(); },
  setm: d => { const i = S.pick; S.pick = null; editLayers(ls => { ls[i].m = d.m; }); }, d: d => editLayers(ls => { const l = ls[+d.i]; l.d = stepD(l, +d.s); }), rm: d => editLayers(ls => ls.splice(+d.i, 1)), add: () => editLayers(ls => ls.splice(Math.max(1, ls.length - 1), 0, { m: 'wool', d: .1 })),
  meas: d => setOn(S.on.includes(d.id) ? S.on.filter(i => i !== d.id) : [...S.on, d.id]), all: () => setOn(S.on.length === MEASURES.length ? [] : MEASURES.map(m => m.id)), cert: () => { setCert(!certOn); chrome(); },
};
function setCert(v, inst) { certOn = v; $('#heatkey').hidden = v; render(); heads(); measure(); fly('sol', inst ? 0 : 1); if (!v) setTimeout(render, 580); }
body.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b.dataset); });

await soft.pause(0); // ===== выбор на модели: нажатие, не перетаскивание =====
const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(); let down = null, paint = null;
function hit(x, y) { for (const [a, b] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) { v2.set((x + a) / innerWidth * 2 - 1, 1 - (y + b) / innerHeight * 2); ray.setFromCamera(v2, camera); const h = ray.intersectObjects(model.picks, false).find(q => q.point.z <= st.cz + .1); if (h) return h; } return null; }
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, moved: false }; if (step === 2 && S.multi) { paint = new Set(S.sel); const h = hit(e.clientX, e.clientY); if (h) paint.add(h.object.userData.e); canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', e => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) down.moved = true; if (paint && down) { const h = hit(e.clientX, e.clientY)?.object.userData.e, ty = [...paint][0]?.type; if (h && !paint.has(h) && (!ty || h.type === ty)) { paint.add(h); S.sel = [...paint]; tints(); outlines(); } } });
const up = e => { if (!down) return; const d = down; down = null; if (paint) { const l = [...paint], ty = l[0]?.type; paint = null; if (l.length) { multi(false); select(l.filter(q => q.type === ty).map(q => q.id)); } return; } if (step !== 2 || d.moved || e.type === 'pointercancel' || performance.now() - d.t > 700) return; const h = hit(e.clientX, e.clientY); if (h) select(h.object.userData.e.id); else if (S.sel.length) select([]); };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
controls.addEventListener('start', () => { drift = false; tweens = tweens.filter(w => w.tag !== 'cam'); if (busy) { busy = false; lim(goal(camNow).d); } });

await soft.pause(0); // ===== шаги =====
let step = -1, auto = true, run = 0;
function heads() { const i = step === 3 && certOn ? 4 : Math.max(0, step), [a, b] = X.HEAD[i], sub = i === 1 ? { ru: `${G.FLOORS} этажа, окон: ${model.winCount}`, kk: `${G.FLOORS} қабат, терезе: ${model.winCount}` } : b; $('#h1').textContent = t(a); $('#sub').textContent = sub ? t(sub) : ''; $('#sub').hidden = !sub; }
function chrome() {
  heads(); segm(); $('#lang').innerHTML = LANGS.map(([k, n]) => `<button data-l="${k}" lang="${k}" aria-pressed="${lang === k}">${n}</button>`).join(''); $('#steps').innerHTML = X.STEPS.map((s, i) => `<button data-s="${i}" ${i === step ? 'aria-current="step"' : ''}>${t(s)}</button>`).join('');
  $('#back').textContent = t(U.back); $('#next').textContent = t(step === 3 ? U.toCertS : U.next); $('#next').hidden = step === 3 && certOn; $('#restart').textContent = t(U.restart); $('#back').disabled = step <= 0; $('#cutl').textContent = t(U.cutHint); $('#cut').setAttribute('aria-label', t(U.cutHint));
  $('#heatkey').innerHTML = `<button role="switch" aria-checked="${heat}">${t(U.heatOn)}<span class="tg" style="margin:0"></span></button><span class="rm">${t(U.little)}<i></i>${t(U.much)}</span>`; canvas.setAttribute('aria-label', t(X.HEAD[Math.max(0, step)][0]));
}
const tag = on => document.body.classList.toggle('demo', !!on);
function go(n, { instant = false } = {}) {
  n = Math.max(0, Math.min(3, n)); instant ||= calm; const my = ++run, prev = step; step = n; tweens.forEach(w => { if (w.tag === 'scan' || w.tag === 'rise') w.dead = true; }); tweens = tweens.filter(w => !w.dead); timers = []; tag(null); certOn = false; S.sel = []; S.multi = false; S.pick = null; S.list = false; controls.enabled = true; drift = true;
  const D = s => instant ? 0 : s; $('#modes').hidden = n === 0 || n === 3; $('#heatkey').hidden = n !== 3; $('#panel').classList.toggle('off', n < 2); document.body.dataset.step = n; const m0 = mode; if (mode !== 'whole') { mode = 'whole'; $('#cutbox').hidden = true; } chrome(); measure();
  if (m0 !== 'whole') { const e0 = st.ex, c0 = +$('#cut').value; tween(D(1), k => { setEx(e0 * (1 - k)); setCutZ(c0 * (1 - k)); }, { tag: 'ex' }); tweens = tweens.filter(w => w.tag !== 'cut'); }
  if (n !== 3 && prev === 3) { S.on = []; recalc(); dressMeasures(true); }
  partL.forEach(l => show(l, false)); SCAN.forEach(q => show(q.label, false)); tints(); outlines(); render();
  if (n === 0) {
    const r0 = st.rise; if (r0 > 0) tween(D(.9), k => setRise(r0 * (1 - k)), { tag: 'rise' }); else setRise(0); fly('desk', D(prev < 0 ? 0 : 1.6)); SCAN.forEach(q => { q.line.visible = true; q.line.geometry.instanceCount = 0; });
    const base = prev < 0 ? 2.3 : 1.4; SCAN.forEach(q => { tween(D(q.d), k => { q.line.geometry.instanceCount = Math.ceil(k * q.n); if (k > .45 && !q.label.on && step === 0) show(q.label, true); }, { delay: base + q.at, ease: E.lin, tag: instant ? null : 'scan' + q.at }); });
    if (!instant || auto) after(base + 13.2, () => { if (auto && my === run) go(1); });
  } else {
    SCAN.forEach(q => { q.line.visible = n === 1 && !instant && q.s === 0 && prev < 1; }); tweens = tweens.filter(w => !(w.tag || '').startsWith('scan'));
    if (n === 1) {
      fly('model', D(2.4)); const r0 = st.rise >= 1 ? 0 : st.rise; if (prev < 1 || r0 > 0 || st.rise < 1) { if (!instant) setRise(.001); tween(D(6.4), k => { setRise(Math.max(.001, k)); if (k > .15) SCAN.forEach(q => q.line.visible = false); }, { delay: D(1), ease: k => .5 * k + .5 * E.io(k), tag: 'rise' }).then(() => { if (my === run && mode === 'whole') partL.forEach((l, i) => { after(D(.2 + i * .35), () => mode === 'whole' && show(l, true)).keep = true; }); }); } else { setRise(1); partL.forEach(l => show(l, true)); }
      if (auto && !calm) { after(11.6, () => auto && setMode('floors')); after(16.6, () => auto && setMode('cut')); after(22, () => auto && setMode('whole')); after(24.4, () => auto && go(2)); }
    } else { if (st.rise < 1) tween(D(1.6), k => setRise(Math.max(st.rise, k)), { tag: 'rise' }); fly(n === 2 ? 'mats' : 'sol', D(1.8)); }
    if (n === 2 && auto) after(12, () => auto && handoff(my));
    if (n === 3) { heat = true; tints(); if (auto) after(4, () => auto && demo3(my)); chartAnim(); }
  }
}
// показ без человека: предложения ИИ принимаются по очереди
function handoff(my) {
  tag(true); const gs = ['wall', 'roof', 'window']; let at = .4;
  for (const g of gs) { const l = elements.filter(e => e.src === 'none' && e.type === g); if (!l.length) continue; after(at, () => auto && my === run && select(l.map(e => e.id))); at += 2.2; for (const e of l) { after(at, () => { if (!auto || my !== run) return; setAsm([e], GUESS[e.type], { demo: true }); }); at += g === 'wall' ? .75 : 1; } at += .9; }
  after(at, () => auto && my === run && select([])); after(at + 4.5, () => auto && my === run && go(3));
}
function demo3(my) { tag(true); let at = .3; for (const m of MEASURES) { after(at, () => auto && my === run && !S.on.includes(m.id) && setOn([...S.on, m.id])); at += 1.5; } after(at + 5, () => { if (auto && my === run) { tag(null); setCert(true); chrome(); } }); }
const human = e => { if (!auto || e?.target?.closest?.('#lang')) return; auto = false; tag(null); timers = timers.filter(q => q.keep); };
const next = () => { if (step === 3) { if (certOn) return restart(); setCert(true); chrome(); } else go(step + 1); }, back = () => { if (step === 3 && certOn) { setCert(false); chrome(); } else if (step > 0) go(step - 1); };
function restart() { heavy = 0; if (renderer.getPixelRatio() < Math.min(1, devicePixelRatio)) { renderer.setPixelRatio(Math.min(1.5, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight, false); } for (const e of elements) { const s = e.unknown ? null : GUESS[e.type]; if (e.asm !== s || e.layers) { e.asm = s; delete e.layers; queue.push(() => model.dress(e)); } e.src = e.unknown ? 'none' : 'psd'; } S.on = []; dressed.clear(); elements.forEach(e => queue.push(() => model.dress(e))); flush(); recalc(); auto = true; go(0); }

let tabbed = false; // после касания пробел листает шаги, после Tab нажимает выбранную кнопку
addEventListener('pointerdown', () => { tabbed = false; human(); }, true);
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; const r = e.target.matches?.('input[type=range]'), b = tabbed && e.target.closest?.('button'); if (e.key === 'Tab') { tabbed = true; return human(); } if ((e.key === ' ' && !b) || (e.key === 'ArrowRight' && !r) || e.key === 'PageDown') { e.preventDefault(); human(); next(); } else if ((e.key === 'ArrowLeft' && !r) || e.key === 'PageUp') { e.preventDefault(); human(); back(); } else if (e.code === 'KeyR') restart(); else if (e.key === 'Escape') { human(); if (S.sel.length) ACT.close(); else if (certOn) { setCert(false); chrome(); } } else if (e.key === ' ' || e.key === 'Enter') human(); });
$('#next').onclick = next; $('#back').onclick = back; $('#restart').onclick = restart; $('#steps').onclick = e => { const b = e.target.closest('[data-s]'); if (b) go(+b.dataset.s); }; $('#lang').onclick = e => { const b = e.target.closest('[data-l]'); if (b) setLang(b.dataset.l); };
$('#segm').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); }; $('#cut').oninput = e => { tweens = tweens.filter(w => w.tag !== 'cut'); setCutZ(+e.target.value); }; $('#heatkey').onclick = e => { if (e.target.closest('button')) { heat = !heat; tints(); chrome(); $('#heatkey button').focus({ preventScroll: true }); } };
onLang(() => { chrome(); render(); labs.forEach(l => l.b.textContent = t(l.o)); measure(); st.off = offs(); sheets.forEach((s, i) => setTimeout(() => { drawSheet(s.i, s.cv, s.i ? 1536 : 3584); s.tex.needsUpdate = true; }, 30 + i * 90)); });

await soft.pause(0); // ===== цикл =====
// видеокарта сбросилась: восстановить картинку, а если не вышло, перезагрузить страницу
let lost = 0; canvas.addEventListener('webglcontextlost', () => { lost = setTimeout(() => { try { sessionStorage.setItem('d-step', step + (auto ? 'a' : '')); } catch {} location.reload(); }, 1500); });
canvas.addEventListener('webglcontextrestored', async () => { clearTimeout(lost); await makeEnv(); scene.traverse(o => { for (const m of [].concat(o.material || [])) { if (m.map) m.map.needsUpdate = true; m.needsUpdate = true; } }); dirtyShadow(); });
const pv = new THREE.Vector3(); let last = 0, shadowT = 0, frames = 0, slow = 0, heavy = 0;
function frame(now) {
  if (document.hidden) { last = 0; return; } requestAnimationFrame(frame); const dt = Math.min(.05, last ? (now - last) / 1000 : 0); last = now;
  for (const o of [...timers]) if ((o.t -= dt) <= 0) { timers.splice(timers.indexOf(o), 1); o.fn(); }
  for (const w of [...tweens]) { if (!tweens.includes(w)) continue; w.a += dt; if (w.a < 0) continue; const k = Math.min(1, w.a / w.dur); if (k === 1) tweens = tweens.filter(q => q !== w); w.fn(k === 1 ? 1 : w.ease(k)); if (k === 1) w.r(); }
  if (queue.length) for (let i = 0; i < 2 && queue.length; i++) queue.shift()();
  if (model.tick(dt)) { shadowT += dt; if (shadowT > .1) { shadowT = 0; dirtyShadow(); } } else if (shadowT > 0) { shadowT = 0; dirtyShadow(); if (step === 2) outlines(); }
  if (step > 0 && drift && !busy && !calm) { const s = new THREE.Spherical().setFromVector3(pv.copy(camera.position).sub(controls.target)); driftT += dt; s.theta += Math.cos(driftT * .22) * .022 * dt; camera.position.setFromSpherical(s).add(controls.target); }
  if (!busy) controls.update(); else camera.lookAt(controls.target);
  camera.setViewOffset(innerWidth, innerHeight, st.off[0], st.off[1], innerWidth, innerHeight); camera.updateMatrixWorld();
  for (const l of labs) if (l.on || l.d.style.opacity) { pv.copy(l.pos()).project(camera); if (l.end) { const y = pv.y, h = Math.max(12, Math.abs(pv.copy(l.end()).project(camera).y - y) / 2 * innerHeight) | 0; if (h !== l.h) l.d.style.setProperty('--h', (l.h = h) + 'px'); pv.copy(l.pos()).project(camera); } const bw = l.b.offsetWidth, wl = (l.al === 'l' ? bw : l.al === 'r' ? 0 : bw / 2) + 8, wr = bw + 16 - wl, x = (pv.x + 1) / 2 * innerWidth; l.d.style.transform = `translate(${x.toFixed(1)}px,${((1 - pv.y) / 2 * innerHeight).toFixed(1)}px)`; const sh = Math.max(wl - x, Math.min(0, innerWidth - wr - x)); l.b.style.marginLeft = sh ? sh + 'px' : ''; }
  renderer.render(scene, camera);
  if (dt > 0 && !window.__rec) { slow += dt; if (++frames === 120) { const m = slow / frames, r = renderer.getPixelRatio(); heavy = m > .027 ? heavy + 1 : 0; if (heavy > 1 && r > .8) { heavy = 0; renderer.setPixelRatio(Math.max(.8, r * .85)); renderer.setSize(innerWidth, innerHeight, false); renderer.render(scene, camera); } frames = slow = 0; } }   // на слабой видеокарте чуть меньше точек, но плавно
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = 0; requestAnimationFrame(frame); } });
addEventListener('resize', () => { resize(); render(); });
let from = null; try { from = sessionStorage.getItem('d-step'); sessionStorage.removeItem('d-step'); } catch {}
apply(); chrome(); resize();
// прогрев: шейдеры и буферы модели готовятся, пока на экране лежат чертежи, иначе первый шаг начинается с рывка
{ const draw = () => { camera.lookAt(controls.target); camera.setViewOffset(innerWidth, innerHeight, st.off[0], st.off[1], innerWidth, innerHeight); camera.updateMatrixWorld(); renderer.render(scene, camera); };
  canvas.style.opacity = 0; setRise(0); await env;
  for (const q of sheets) { renderer.initTexture(q.tex); await soft.idle(); }   // большие листы отдаём видеокарте по одному
  await soft.ready(() => { dirtyShadow(); draw(); }, scene);
  setRise(0); dirtyShadow(); draw(); canvas.style.opacity = 1; }
if (from) { auto = from.endsWith('a'); go(parseInt(from), { instant: true }); } else go(0); requestAnimationFrame(frame);
window.demo = { go: (n, o) => { auto = false; go(n, o); }, get step() { return step; }, select: id => { if (step !== 2) go(2, { instant: true }); select(id); }, assign: (id, asm) => setAsm([].concat(id).map(i => model.byId.get(i)), asm), setMode, setCutZ, setOn, setCert: v => { setCert(v, true); chrome(); }, state: S, renderer, scene, camera, get auto() { return auto; }, play: n => { auto = true; go(n); } };
