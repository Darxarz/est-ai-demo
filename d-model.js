// Подробная модель школы: наружные элементы (их читает calcModel) и всё, что внутри
import * as THREE from 'three';
import { LineSegments2 } from './vendor/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { SCHOOL } from './psd.js';
import { ASSEMBLIES } from './model.js';
import * as G from './d-geo.js';
import { solid, clipped } from './d-tex.js';
const { H, T0, BASE, SLAB, FLOORS, WIN, DOOR, X0, X1, X2, X3, Z0, Z1, Z2 } = G;
const M4 = THREE.Matrix4, V3 = THREE.Vector3, ZERO = new M4().makeScale(0, 0, 0);
export const UNKNOWN = [{ m: 'unknown', d: T0 }];
export const layersFor = e => e.layers || (e.asm && ASSEMBLIES[e.asm]?.layers) || null;
export const lineMat = (color, width, o = {}) => new LineMaterial({ color, linewidth: width, transparent: true, ...o });
export function fatLines(pos, mat) { const g = new LineSegmentsGeometry(); g.setPositions(pos); const l = new LineSegments2(g, mat); l.frustumCulled = false; return l; }

export function buildModel(elements) {
  const root = new THREE.Group(), levels = [], byId = new Map(elements.map(e => [e.id, e])), picks = [], reveals = [];
  for (let i = 0; i <= FLOORS; i++) { const g = new THREE.Group(); g.position.y = BASE + i * H; root.add(g); levels.push(g); }
  const vc = solid(null, { vertexColors: true }), plasterIn = solid('inner', { vertexColors: true }), conc = solid('concrete', { color: '#e9e6df' }), floorM = solid('parquet');
  const mesh = (geo, mat, parent, cast = true, rec = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = rec; m.matrixAutoUpdate = false; m.updateMatrix(); parent.add(m); return m; };
  const inside = m => { m.renderOrder = 1; return m; };   // внутренность рисуется после стен: меньше лишней работы
  const inst = (geo, mat, mats, parent, cast = true) => { const m = new THREE.InstancedMesh(geo, mat, mats.length); mats.forEach((q, i) => m.setMatrixAt(i, q)); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; parent.add(m); return m; };

  // цоколь
  { const s = G.polyShape(G.inset(-0.05)), h = new THREE.Path(); G.inset(T0 + .1).reverse().forEach((p, i) => i ? h.lineTo(...p) : h.moveTo(...p)); h.closePath(); s.holes.push(h);
    mesh(G.plate(s, BASE - .005, BASE - .01), solid('concrete', { color: '#cfcabf' }), root); mesh(G.plate(G.polyShape(G.inset(T0 + .12)), BASE - .02, BASE - .05), solid('screed', { color: '#cfc3ad' }), root, false); }

  // ===== этажи =====
  const bx = r => { const w = r.z0 >= Z1; return [r.x0 === X0 || (w && r.x0 === X2) ? r.x0 + T0 : r.x0 + .1, r.z0 === Z0 ? r.z0 + T0 : r.z0 + .1, r.x1 === X3 || (w && r.x1 === X1) ? r.x1 - T0 : r.x1 - .1, r.z1 === Z2 || (r.z1 === Z1 && r.x0 >= X1 && r.x1 <= X2) ? r.z1 - T0 : r.z1 - .1]; };
  const desk = new G.Build(); { const w = '#dcb684', c = '#6f8f86', st = '#8f979a';
    desk.box(-.25, .72, -.6, .25, .76, .6, w).box(-.2, 0, -.55, .2, .72, -.51, st).box(-.2, 0, .51, .2, .72, .55, st);
    for (const z of [-.3, .3]) desk.box(.42, .42, z - .2, .82, .46, z + .2, c).box(.8, .46, z - .2, .84, .86, z + .2, c).box(.46, 0, z - .17, .5, .42, z + .17, st).box(.76, 0, z - .17, .8, .42, z + .17, st); }
  const board = new G.Build().box(0, .85, -1.5, .06, 2.05, 1.5, '#2f5a4d').box(-.01, .8, -1.55, .1, .85, 1.55, '#d9c19a');
  const leaf = new G.Build().box(0, 0, -.025, .94, 2.06, .025, '#c79a66').box(.8, .98, -.07, .88, 1.02, .07, '#8f979a');
  const rad = new G.Build(); for (let i = 0; i < 10; i++) rad.box(-.7 + i * .14, .12, -.05, -.59 + i * .14, .66, .05, '#ffffff'); rad.box(-.72, .15, -.02, .72, .19, .02, '#f1f1ee').box(-.72, .59, -.02, .72, .63, .02, '#f1f1ee');
  const dG = desk.geo(), bG = board.geo(), lG = leaf.geo(), rG = rad.geo();
  const frame = (wood) => { const b = new G.Build(), w = WIN.w / 2, h = WIN.h, t = wood ? .085 : .1, c = '#ffffff'; b.box(-w, 0, -.06, -w + t, h, .06, c).box(w - t, 0, -.06, w, h, .06, c).box(-w + t, 0, -.06, w - t, t, .06, c).box(-w + t, h - t, -.06, w - t, h, .06, c);
    if (wood) { b.box(-.33, t, -.05, -.25, h - t, .05, c).box(.25, t, -.05, .33, h - t, .05, c).box(-w + t, h * .7, -.045, -.33, h * .7 + .07, .045, c).box(.33, h * .7, -.045, w - t, h * .7 + .07, .045, c); }
    else b.box(.22, t, -.05, .33, h - t, .05, c).box(.33, t, -.05, w - t, t + .06, .05, c).box(.33, h - t - .06, -.05, w - t, h - t, .05, c); return b.geo(); };
  const fWood = frame(true), fPvc = frame(false), glassG = new THREE.BoxGeometry(WIN.w - .12, WIN.h - .12, .02).translate(0, WIN.h / 2, 0), panG = new THREE.BoxGeometry(WIN.w, WIN.h, .06).translate(0, WIN.h / 2, .1);
  const sillG = new G.Build().box(-WIN.w / 2 + .002, .002, .05, WIN.w / 2 - .002, .045, .285, '#e8e9e6').box(-WIN.w / 2 - .07, -.015, .285, WIN.w / 2 + .07, .045, .40, '#e8e9e6').box(-WIN.w / 2 + .002, .002, -.42, WIN.w / 2 - .002, .045, -.06, '#fbfaf6')
    .box(-WIN.w / 2 + .002, .002, .05, -WIN.w / 2 + .05, WIN.h - .002, .272, '#f4efe5').box(WIN.w / 2 - .05, .002, .05, WIN.w / 2 - .002, WIN.h - .002, .272, '#f4efe5').box(-WIN.w / 2 + .05, WIN.h - .05, .05, WIN.w / 2 - .05, WIN.h - .002, .272, '#f4efe5').geo();
  const glassM = clipped(new THREE.MeshStandardMaterial({ color: '#8fb0b5', roughness: .06, metalness: .1, transparent: true, opacity: .46, envMapIntensity: 1.6, depthWrite: false }));
  const panM = solid(null, { color: '#F3C266' });
  const wins = [];                                            // по этажам: списки окон и четыре набора экземпляров
  for (let f = 0; f < FLOORS; f++) {
    const L = levels[f], sh = G.polyShape(G.inset(T0 + .008)), sh2 = G.polyShape(G.inset(T0 + .008));
    if (f) for (const [a, b] of G.STAIRS) for (const s of [sh, sh2]) { const p = new THREE.Path(); p.moveTo(a + .1, 9.75); p.lineTo(a + .1, 14.42); p.lineTo(b - .1, 14.42); p.lineTo(b - .1, 9.75); p.closePath(); s.holes.push(p); }
    inside(mesh(G.plate(sh, .2, .195), conc, L)); inside(mesh(G.plate(sh2, SLAB, .025), floorM, L, false));
    const P = new G.Build(), lino = '#c9d2cb', y0 = SLAB + .001, y1 = H - .006, dy = SLAB + G.DOOR_IN.h, doors = [];
    for (const p of G.PARTS) { const X = p.ax === 'x', h = p.t / 2, B = (a, b, ya, yb) => X ? P.box(a, ya, p.at - h, b, yb, p.at + h) : P.box(p.at - h, ya, a, p.at + h, yb, b);
      let a = p.a + (X ? 0 : .13); const end = p.b - (X ? 0 : (p.b === 6 || p.b === 9 ? .13 : .001));
      for (const d of [...p.doors].sort((q, w) => q - w)) { B(a, d - .5, y0, y1); B(d - .5, d + .5, dy, y1); a = d + .5;
        const m = new M4().makeRotationY((X ? 0 : -Math.PI / 2) + (p.at === 6 || p.at === X2 + 6 ? 1.25 : -1.25)); m.setPosition(X ? d - .47 : p.at, SLAB, X ? p.at : d - .47); doors.push(m); }
      B(a, end, y0, y1); }
    inside(mesh(P.geo(), plasterIn, L));
    const S = new G.Build(); S.box(T0 + .02, SLAB, 6.13, X3 - T0 - .02, SLAB + .012, 8.87, lino); for (const x of [6.13, X2 + 6.13]) S.box(x, SLAB, 8.87, x + 2.74, SLAB + .012, Z2 - T0 - .02, lino);
    if (f < FLOORS - 1) for (const [a, b] of G.STAIRS) { const c = '#d3cfc6', n = 11, r = H / 22, m = (a + b) / 2;
      for (let i = 0; i < n; i++) { const y = SLAB + (i + 1) * r, z = 9.9 + i * .3; S.box(a + .12, y - .26, z, m - .06, y, z + .3, c).box(m + .06, y + H / 2 - .26, 13.2 - i * .3 - .3, b - .12, y + H / 2, 13.2 - i * .3, c); }
      S.box(a + .12, SLAB + H / 2 - .2, 13.2, b - .12, SLAB + H / 2, 14.4, c);
      const ang = Math.atan2(H / 2, 3.3), rail = new THREE.BoxGeometry(.05, .05, 3.7); S.add(rail, '#5d6b72', new M4().makeRotationX(-ang).setPosition(m - .1, SLAB + H / 4 + .95, 11.55)); S.add(rail, '#5d6b72', new M4().makeRotationX(ang).setPosition(m + .1, SLAB + H * .75 + .95, 11.55)); }
    inside(mesh(S.geo(), vc, L));
    const dm = [], bm = [];
    for (const r of G.ROOMS) if (r.kind === 'class') { const [a, c, b, d] = bx(r), zc = (c + d) / 2, rows = Math.min(4, Math.floor((d - c - .5) / 1.55)), cols = Math.floor((b - a - 1.9) / 1.35);
      bm.push(new M4().makeTranslation(a + .02, SLAB, zc)); dm.push(new M4().makeRotationY(Math.PI).setPosition(a + 1.05, SLAB, zc + (d - c) * .22));
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) dm.push(new M4().makeTranslation(a + 2.5 + i * 1.35, SLAB, zc + (j - (rows - 1) / 2) * 1.55)); }
    inside(inst(dG, vc, dm, L)); inside(inst(bG, vc, bm, L, false)); inside(inst(lG, vc, doors, L));
    const list = []; for (const F of G.FACADES) for (const s of F.segs) for (const h of G.holes(F, s, f)) if (!h.door) list.push({ e: byId.get(F.id + f + 'w'), m: G.segMatrix(s).multiply(new M4().makeTranslation((h.x0 + h.x1) / 2, h.y0, -.28)) });
    list.forEach(w => { w.c = new V3().setFromMatrixPosition(w.m); w.c.y += 1; });
    const z = list.map(w => w.m), W = { list, wood: inst(fWood, vc, z, L), pvc: inst(fPvc, vc, z, L), glass: inst(glassG, glassM, z, L, false), pan: inst(panG, panM, z, L), };
    for (const k of ['wood', 'pvc', 'glass']) for (let i = 0; i < list.length; i++) W[k].setColorAt(i, new THREE.Color('#fff'));
    W.glass.renderOrder = 2; inst(sillG, vc, z, L); inside(inst(rG, vc, z.map(m => m.clone().multiply(new M4().makeTranslation(0, SLAB - WIN.sill, -.42))), L)); wins.push(W);
  }
  // вход: двери, козырёк, ступени
  { const L = levels[0], D = new G.Build(), Gl = new G.Build(), cx = (X1 + X2) / 2, z = Z1 - .28, fr = '#3f4b50', w = DOOR.w / 2;
    for (let i = 0; i <= 4; i++) D.box(cx - w + i * DOOR.w / 4 - .05, SLAB, z - .06, cx - w + i * DOOR.w / 4 + .05, DOOR.top, z + .06, fr); D.box(cx - w, DOOR.top - .1, z - .05, cx + w, DOOR.top - .001, z + .05, fr).box(cx - w, 2.2, z - .05, cx + w, 2.28, z + .05, fr).box(cx - w, SLAB, z - .05, cx + w, SLAB + .1, z + .05, fr);
    for (const s of [-1, 1]) D.box(Math.min(cx + s * w, cx + s * (w - .05)) + .002 * -s, SLAB, z + .06, Math.max(cx + s * w, cx + s * (w - .05)) - .002 * s, DOOR.top - .002, Z1 - .008, '#f4efe5'); D.box(cx - w + .05, DOOR.top - .05, z + .06, cx + w - .05, DOOR.top - .002, Z1 - .008, '#f4efe5').box(cx - w + .002, SLAB + .002, z - .2, cx + w - .002, SLAB + .03, Z1 + .08, '#d8d4ca');
    for (const x of [-.12, .12]) D.box(cx + x - .015, 1.0, z + .1, cx + x + .015, 1.6, z + .14, '#d9dcdb'); Gl.box(cx - w + .05, SLAB + .1, z - .01, cx + w - .05, DOOR.top - .1, z + .01, '#fff');
    const st = '#d8d4ca'; D.box(cx - 3, -BASE + .01, Z1 + .07, cx + 3, SLAB - .05, Z1 + 1.9, st); for (let i = 1; i < 5; i++) D.box(cx - 3 - i * .32, -BASE + .01, Z1 + .07, cx + 3 + i * .32, SLAB - .05 - i * .155, Z1 + 1.9 + i * .32, st);
    D.box(cx - 3.4, 3.02, Z1 + .03, cx + 3.4, 3.2, Z1 + 2.6, '#eceae4').box(cx - 3.45, 3.2, Z1 + .03, cx + 3.45, 3.25, Z1 + 2.65, '#68757a'); for (const x of [-2.7, 2.7]) D.cyl(cx + x, SLAB - .05, Z1 + 1.65, .1, 3.02, '#e2dfd7');
    for (const x of [-2.95, 2.95]) { D.box(cx + x - .02, 1.05, Z1 + .1, cx + x + .02, 1.1, Z1 + 1.85, fr); for (const q of [.2, 1, 1.8]) D.box(cx + x - .02, SLAB - .05, Z1 + q, cx + x + .02, 1.05, Z1 + q + .04, fr); }
    mesh(D.geo(), vc, L); mesh(Gl.geo(), glassM, L, false).renderOrder = 2; }

  // ===== крыша =====
  const RL = levels[FLOORS], tops = {}, HP = .55, pt = .3;
  for (const R of G.ROOFS) {
    const g = new THREE.Group(); RL.add(g); tops[R.id] = g; const B = new G.Build(), C = new G.Build();
    for (const [a, b, c, d] of R.edges) { let x0 = Math.min(a, c), x1 = Math.max(a, c), z0 = Math.min(b, d), z1 = Math.max(b, d); const [r0, q0, r1, q1] = R.rect;
      if (x0 === x1) { if (x0 === r1) x0 -= pt; else x1 += pt; } else { if (z0 === q1) { z0 -= pt; if (R.id === 'RM') { x0 -= pt; x1 += pt; } } else z1 += pt; }
      B.box(x0, -.4, z0, x1, HP, z1, '#fff'); C.box(x0 - .05, HP, z0 - .05, x1 + .05, HP + .05, z1 + .05, '#7d898d'); }
    if (R.id === 'RM') for (const x of [24, 48]) {              // вентиляционные установки и воздуховоды
      const z = 7.2, m = '#dfe4e4', k = '#9aa6a9'; for (const q of [-2.2, 2.2]) C.box(x + q - .1, 0, z - 1.05, x + q + .1, .35, z + 1.05, '#68757a');
      C.box(x - 2.8, .35, z - 1.1, x + 2.8, 2.25, z + 1.1, m).box(x - 2.86, 2.25, z - 1.16, x + 2.86, 2.32, z + 1.16, k); for (let i = 1; i < 5; i++) C.box(x - 2.8 + i * 1.12 - .015, .38, z + 1.1, x - 2.8 + i * 1.12 + .015, 2.22, z + 1.115, k);
      for (let i = 0; i < 9; i++) C.box(x + 2.8, .6 + i * .17, z - .8, x + 2.86, .69 + i * .17, z + .8, '#5d6b72'); for (const q of [-1.3, .3]) C.cyl(x + q, 2.32, z, .55, 2.5, '#8b979b', 24).cyl(x + q, 2.5, z, .47, 2.52, '#4d5a5f', 24);
      const s = x < 36 ? -1 : 1, e = x + s * 14.5; C.box(Math.min(x + s * 2.8, e), .55, z - .4, Math.max(x + s * 2.8, e), 1.25, z + .4, '#cdd4d4'); for (let i = 1; i < 10; i++) C.box(x + s * (2.8 + i * 1.2) - .03, .52, z - .43, x + s * (2.8 + i * 1.2) + .03, 1.28, z + .43, k); C.box(e - .4, 0, z - .4, e + .4, 1.25, z + .4, '#cdd4d4'); for (let i = 1; i < 4; i++) C.box(x + s * (2.8 + i * 3.4) - .05, 0, z - .35, x + s * (2.8 + i * 3.4) + .05, .55, z + .35, '#68757a');
    }
    if (R.id === 'RM') { for (const x of [6, 14, 36, 58, 66]) C.box(x - .5, 0, 11.4, x + .5, 1.3, 12.3, '#c9b79a').box(x - .62, 1.3, 11.28, x + .62, 1.42, 12.42, '#7d898d'); C.box(30, 0, 11, 32.6, 2.2, 13.4, '#e6dcc6').box(29.9, 2.2, 10.9, 32.7, 2.3, 13.5, '#7d898d').box(30.5, .1, 13.4, 31.4, 2, 13.44, '#68757a'); }
    else { const xc = (R.rect[0] + R.rect[2]) / 2; for (const z of [20, 27, 34]) { C.box(xc - .5, 0, z - .45, xc + .5, 1.2, z + .45, '#c9b79a').box(xc - .62, 1.2, z - .57, xc + .62, 1.32, z + .57, '#7d898d'); } for (const [x, z] of [[-4, 23], [4, 31], [-4, 38]]) C.cyl(xc + x, 0, z, .16, .9, '#b9c1c2').cyl(xc + x, .9, z, .3, 1.02, '#8b979b'); C.box(xc - .3, .25, 21, xc + .3, .75, 26, '#cdd4d4').box(xc - .3, .25, 28, xc + .3, .75, 33, '#cdd4d4'); }
    mesh(B.geo(), solid('plaster', { vertexColors: true }), g); mesh(C.geo(), vc, g);
  }

  // ===== элементы =====
  const pickM = new THREE.MeshBasicMaterial();
  for (const e of elements) {
    e.tint = { c: new THREE.Color('#00887A'), k: 0, now: 0 }; e.mats = [];
    let geo;
    if (e.type === 'roof') { const [a, b, c, d] = e.roof.rect; geo = new THREE.BoxGeometry(c - a, .5, d - b).translate((a + c) / 2, .25, (b + d) / 2); e.center = new V3((a + c) / 2, .4, (b + d) / 2); e.normal = new V3(0, 1, 0); }
    else { const w = e.type === 'window', gs = [], f = e.f; let best = 0;
      for (const s of e.fac.segs) { const hs = w ? G.holes(e.fac, s, f) : [{ x0: 0, x1: s.L, y0: 0, y1: H }];
        for (const h of hs) { const pad = w ? .35 : 0, sh = new THREE.Shape(); sh.moveTo(h.x0 - pad, h.y0 - pad); sh.lineTo(h.x1 + pad, h.y0 - pad); sh.lineTo(h.x1 + pad, h.y1 + pad); sh.lineTo(h.x0 - pad, h.y1 + pad); sh.closePath(); gs.push(new THREE.ShapeGeometry(sh).translate(0, 0, w ? .3 : .06).applyMatrix4(G.segMatrix(s))); }
        if (s.L > best) { best = s.L; const [x, z] = G.toWorld(s, s.L / 2, 0); e.center = new V3(x, H / 2, z); e.normal = new V3(s.n[0], 0, s.n[1]); } }
      geo = mergeGeometries(gs); }
    const p = new THREE.Mesh(geo, pickM); p.visible = false; p.userData.e = e; levels[e.f].add(p); picks.push(p);
  }
  const worldCenter = e => e.center.clone().add(levels[e.f].getWorldPosition(new V3()));

  // Одевает элемент: from (точка) запускает растекание нового материала
  function dress(e, { from = null, extraLayers = null, view = null } = {}) {
    if (e.type === 'window') { e.view = view || e.asm; return dressWin(e, from); }
    const ls = extraLayers || layersFor(e) || UNKNOWN, parent = levels[e.f], old = e.mats;
    const geos = e.type === 'wall' ? G.wallGeos(e.fac, e.f, ls, ls !== UNKNOWN) : G.roofGeos(e.roof, ls === UNKNOWN ? [{ m: 'unknown', d: .41 }] : ls);
    e.mats.forEach(m => { if (m.dying) { m.mesh.removeFromParent(); m.mesh.geometry.dispose(); m.mat.dispose(); } });
    const core = ls.findIndex(l => l.d >= .15);
    e.mats = geos.map((g, i) => { const mat = solid(ls[i].m), ms = mesh(g, mat, parent); mat.userData.u.uT.value = e.tint.c; mat.userData.u.uTK.value = e.tint.now; return { mat, mesh: ms, lag: e.type === 'wall' ? Math.max(0, i - core) * .35 : i * .3 }; });
    const kill = () => old.forEach(m => { m.mesh.removeFromParent(); m.mesh.geometry.dispose(); m.mat.dispose(); });
    const th = ls === UNKNOWN ? .41 : ls.reduce((s, l) => s + l.d, 0);
    if (e.type === 'roof') tops[e.id].userData.to = th;
    if (!from) { kill(); if (e.type === 'roof') tops[e.id].position.y = th; return; }
    const all = [...old, ...e.mats], c = from.clone(); for (const m of all) m.mat.userData.u.uC.value.copy(c);
    old.forEach(m => { m.mat.userData.u.uInv.value = 1; m.mat.userData.u.uR.value = 0; }); e.mats.forEach(m => m.mat.userData.u.uR.value = 0);
    const box = new THREE.Box3(); e.mats.forEach(m => box.expandByObject(m.mesh)); const R = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map(i => c.distanceTo(new V3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)))) + 1;
    reveals.push({ t: 0, dur: .55 + R / 45, R, news: e.mats, old, kill, mats: e.mats });
  }
  const col = { wood2: '#a98663', pvc: '#ffffff' }, tc = new THREE.Color(), q0 = new M4(), sc = new M4();
  function winState(e, i, w, W, k) {                          // k: 0 скрыто, 1 на месте
    const known = !!e.view, wd = e.view === 'wood2', S = v => v <= 0 ? ZERO : q0.copy(w.m).multiply(sc.makeScale(1, 1, 1).makeTranslation(0, WIN.h / 2 * (1 - v), 0)).multiply(sc.makeScale(v, v, 1));
    W.wood.setMatrixAt(i, S(known && wd ? k : 0)); W.pvc.setMatrixAt(i, S(known && !wd ? k : 0)); W.glass.setMatrixAt(i, S(known ? k : 0)); W.pan.setMatrixAt(i, known ? S(1 - k) : w.m);
    for (const n of ['wood', 'pvc', 'glass', 'pan']) W[n].instanceMatrix.needsUpdate = true;
  }
  function paintWin(e) { const W = wins[e.f]; W.list.forEach((w, i) => { if (w.e !== e) return; const T = e.tint, k = T.now; W.wood.setColorAt(i, tc.set(col.wood2).lerp(T.c, k)); W.pvc.setColorAt(i, tc.set(col.pvc).lerp(T.c, k)); W.glass.setColorAt(i, tc.set(e.view === 'pvc2e' ? '#d8f0e6' : '#ffffff').lerp(T.c, k)); W.pan.setColorAt(i, tc.set('#ffffff').lerp(T.c, k)); }); for (const n of ['wood', 'pvc', 'glass', 'pan']) W[n].instanceColor.needsUpdate = true; }
  function dressWin(e, from) {
    const W = wins[e.f], L = []; W.list.forEach((w, i) => { if (w.e === e) L.push([w, i, from ? w.c.distanceTo(from.clone().sub(levels[e.f].position)) : 0]); });
    if (!from) L.forEach(([w, i]) => winState(e, i, w, W, 1)); else reveals.push({ t: 0, dur: .9 + L.length * .02, win: k => L.forEach(([w, i, d]) => { const v = Math.max(0, Math.min(1, k * (1 + 1.6) - d / 45 * 1.6)); winState(e, i, w, W, v * v * (3 - 2 * v)); }) });
    paintWin(e);
  }
  elements.forEach(e => dress(e));

  // ===== контур выделения =====
  function outline(list) {
    const pos = []; const v = (e, x, y, z) => { pos.push(x, y + levels[e.f].position.y, z); };
    for (const e of list) {
      if (e.type === 'roof') { const [a, b, c, d] = e.roof.rect, t = (tops[e.id].userData.to || .41) + .03, q = .04, P = [[a - q, b - q], [c + q, b - q], [c + q, d + q], [a - q, d + q]]; for (let i = 0; i < 4; i++) { const p = P[i], r = P[(i + 1) % 4]; for (const y of [0, t + HP + .06]) { v(e, p[0], y, p[1]); v(e, r[0], y, r[1]); } v(e, p[0], 0, p[1]); v(e, p[0], t + HP + .06, p[1]); } continue; }
      const th = e.type === 'wall' ? Math.max(0, (layersFor(e) || UNKNOWN).reduce((s, l) => s + l.d, 0) - T0) : 0, o = th + .07;
      for (const s of e.fac.segs) { const hs = e.type === 'wall' ? [{ x0: -s.cb * o, x1: s.L + s.ca * o, y0: .02, y1: H - .02 }] : G.holes(e.fac, s, e.f).map(h => ({ x0: h.x0 - .12, x1: h.x1 + .12, y0: h.y0 - .12, y1: h.y1 + .12 }));
        for (const h of hs) { const p = [[h.x0, h.y0], [h.x1, h.y0], [h.x1, h.y1], [h.x0, h.y1]]; for (let i = 0; i < 4; i++) for (const c of [p[i], p[(i + 1) % 4]]) { const [x, z] = G.toWorld(s, c[0], o); v(e, x, c[1], z); } } }
    }
    return pos;
  }
  let dirty = false;
  function tick(dt) {                                          // возвращает true, если нужно обновить тени
    let ch = false;
    for (let i = reveals.length - 1; i >= 0; i--) { const r = reveals[i]; r.t += dt; ch = true;
      if (r.win) { const k = Math.min(1, r.t / r.dur); r.win(k); if (k === 1) reveals.splice(i, 1); continue; }
      const v = t => { const k = Math.max(0, Math.min(1, t / r.dur)); return k * k * (3 - 2 * k) * r.R; };
      r.old.forEach(m => m.mat.userData.u.uR.value = v(r.t)); let done = true; r.news.forEach(m => { const x = v(r.t - m.lag); m.mat.userData.u.uR.value = x; if (x < r.R) done = false; });
      if (done) { r.kill(); r.mats.forEach(m => m.mat.userData.u.uR.value = 1e6); reveals.splice(i, 1); } }
    for (const e of elements) { const T = e.tint; if (Math.abs(T.now - T.k) > .002 || (T.to && T.now > 0 && !T.c.equals(T.to))) { T.now += (T.k - T.now) * Math.min(1, dt * 7); if (Math.abs(T.now - T.k) <= .002) T.now = T.k; if (T.to) { T.c.lerp(T.to, Math.min(1, dt * 7)); if (Math.abs(T.c.r - T.to.r) + Math.abs(T.c.g - T.to.g) + Math.abs(T.c.b - T.to.b) < .004) T.c.copy(T.to); } if (e.type === 'window') paintWin(e); else e.mats.forEach(m => m.mat.userData.u.uTK.value = T.now); } }
    for (const k in tops) { const g = tops[k], y = g.userData.to ?? g.position.y; if (Math.abs(g.position.y - y) > 1e-4) { g.position.y += (y - g.position.y) * Math.min(1, dt * 5); ch = true; } }
    return ch;
  }
  const tint = (e, color, k) => { if (color) { e.tint.to = new THREE.Color(color); if (e.tint.now < .01) e.tint.c.copy(e.tint.to); } e.tint.k = k; };
  const explode = k => { levels.forEach((l, i) => l.position.y = BASE + i * H + i * k * 5.2 + (i === FLOORS ? k * 2.4 : 0)); };
  const finish = () => { while (reveals.length) tick(9); };
  return { root, levels, byId, picks, dress, tint, outline, tick, explode, finish, worldCenter, winCount: wins.reduce((s, w) => s + w.list.length, 0) };
}
