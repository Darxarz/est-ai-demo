// Правая панель: разметка и рисунки (карточки материалов, разрез с температурой, график по месяцам)
import { t, MON, lang } from './i18n.js';
import { MATERIALS, OPENINGS, ASSEMBLIES, GUESS, profile, COLD } from './model.js';
import { MEASURES, CITIES } from './engine.js';
import { fmt, mln } from './case.js';
import * as X from './d-text.js';
import { pat, mm } from './d-sheets.js';
import { layersFor } from './d-model.js';
const U = X.U, ic = { x: '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 4l14 14M18 4L4 18"/></svg>', go: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#7A4B00" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4l6 6-6 6"/></svg>', ok: '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="#00887A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5l5 5 9-11"/></svg>', o: '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="#8b979c" stroke-width="2.2"><circle cx="11" cy="11" r="7"/></svg>' };
const soft = s => s.replace(/керамзитобетонная/, 'керамзито\u00adбетонная').replace(/Керамзитбетон/, 'Керамзит\u00adбетон').replace(/ мм/, '\u00a0мм');
const FONT = "'Onest','Golos Text',sans-serif", th = ls => ls.reduce((s, l) => s + l.d, 0);
const dc = v => v.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace('-', '\u2212');
function fit(c) { const r = c.getBoundingClientRect(), k = Math.min(2, Math.max(1.5, devicePixelRatio)), w = Math.max(10, r.width), h = Math.max(10, r.height); c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); return [g, w, h]; }

export const customSame = (a, b) => a && b && a.length === b.length && a.every((l, i) => l.m === b[i].m && Math.abs(l.d - b[i].d) < 1e-6);
const pc = e => t(X.SRC[e.src]), open = S => S.elements.filter(e => e.src === 'none' || e.src === 'guess').length;
export function overview(S) {
  const miss = S.elements.filter(e => e.src === 'none');
  if (S.list) return `<div class="ttl"><h2>${t(U.list)}</h2></div><button class="lnk" data-act="list" data-k="list">${t(U.back)}</button><div class="list">${[...S.elements].sort((a, b) => (a.src !== 'none') - (b.src !== 'none')).map(e => `<button data-act="sel" data-id="${e.id}" data-k="${e.id}" class="${e.src === 'none' ? 'q' : ''}"><span>${t(X.nameOf(e))}</span><span>${e.src === 'none' ? t(X.T_NONE) : pc(e)}</span></button>`).join('')}</div>`;
  const gs = ['wall', 'roof', 'window'].map(k => [k, miss.filter(e => e.type === k)]).filter(g => g[1].length);
  return `${miss.length ? `<div class="askbox"><div><div class="big">${t(U.miss)}: ${t(X.els(miss.length))}</div><p class="mut" style="margin-top:.35rem;font-weight:400;font-size:1rem">${t(U.missWhy)}</p></div>${gs.map(([k, l]) => `<button class="rowb" data-act="group" data-type="${k}" data-k="g${k}"><i></i>${t(X.groupName(k, l.length))}${ic.go}</button>`).join('')}</div>`
    : `<div class="ttl" style="justify-content:flex-start;align-items:center">${ic.ok}<h2>${t(U.allDone)}</h2></div>${open(S) ? `<div class="askbox"><p>${t(X.left(open(S)))}</p></div>` : ''}`}
  <div class="tools"><button class="btn" data-act="multi" data-k="multi" aria-pressed="${S.multi}">${t(S.multi ? U.multiOn : U.multi)}</button><button class="btn" data-act="list" data-k="list">${t(U.list)}</button></div>
  <h3 style="margin-top:.3rem">${t(X.CHECK)}</h3>${known(S)}`;
}
const known = S => { const asm = {}; for (const e of S.elements) if (e.src !== 'none') { const k = (e.src === 'guess' ? '?' : '') + (e.layers ? 'custom' : e.asm); (asm[k] ??= []).push(e); }
  return `<div class="list">${Object.entries(asm).map(([q, l]) => { const g = q[0] === '?', k = g ? q.slice(1) : q; return `<button data-act="ids" data-ids="${l.map(e => e.id).join()}" data-k="k${q}" class="${g ? 'q' : ''}"><canvas data-card="${k}" style="width:4rem;height:2.1rem;margin:.15rem 0;border-radius:.35rem;flex:none"></canvas><span>${t(k === 'custom' ? U.custom : (ASSEMBLIES[k] || OPENINGS[k]).name)}</span><span>${g ? t(X.SRC.guess) + ': ' + l.length : t(X.els(l.length))}</span></button>`; }).join('')}</div>`; };

export function editor(S) {
  const es = S.sel, e = es[0], n = es.length, type = e.type, none = es.some(q => q.src === 'none' || q.src === 'guess'), like = S.similar(e).length;
  const opts = type === 'window' ? Object.keys(OPENINGS) : Object.keys(ASSEMBLIES).filter(k => ASSEMBLIES[k].for === type), g = GUESS[type]; if (none) opts.sort((a, b) => (b === g) - (a === g));
  const cur = es.every(q => q.asm === e.asm && !q.layers) ? e.asm : null, ss = [...new Set(es.map(pc))], src = ss.length > 1 && none ? t(X.SRC_MIX) : ss.join(', ');
  const head = `<div class="ttl"><div><h2>${n > 1 ? t(X.kindMany(type, n)) : t(X.nameOf(e))}</h2><p class="mut">${src}</p></div><button class="x" data-act="close" data-k="close" aria-label="${t(U.close)}">${ic.x}</button></div>`;
  const tools = `<div class="tools">${like > n ? `<button class="btn" data-act="same" data-k="same">${t(U.same)}:\u00a0${like}</button>` : ''}<button class="btn" data-act="multi" data-k="multi" aria-pressed="${S.multi}">${t(S.multi ? U.multiOn : U.multi)}</button></div>`;
  const ask = none ? `<div class="askbox inl"><p>${t(X.GUESS_TXT[type])}</p><button class="btn main" data-act="asm" data-asm="${g}" data-k="confirm">${t(U.confirm)}</button></div>` : '';
  const cards = `<div class="cards ${opts.length < 5 ? 'two' : ''}">${opts.map(k => `<button class="card ${none && k === g ? 'gs' : ''}" data-act="asm" data-asm="${k}" data-k="c${k}" aria-pressed="${cur === k}"><canvas data-card="${k}"></canvas><span>${soft(t((ASSEMBLIES[k] || OPENINGS[k]).name))}</span></button>`).join('')}</div>`;
  if (type === 'window') return head + tools + ask + cards;
  const ls = layersFor(e) || ASSEMBLIES[g].layers, tabs = `<div class="tabs" role="tablist">${[['mat', U.tabMat], ['lay', U.tabLay]].map(([k, l]) => `<button role="tab" data-act="tab" data-tab="${k}" data-k="t${k}" aria-selected="${S.tab === k}">${t(l)}</button>`).join('')}</div>`;
  const prof = `<div><canvas id="prof"></canvas><p class="fine">${t(U.cold)}</p></div>`;
  if (S.pick != null) return head + tabs + `<h3>${t(U.pickMat)}</h3><div class="sws">${Object.keys(MATERIALS).map(m => `<button class="sw" data-act="setm" data-m="${m}" data-k="m${m}"><canvas data-sw="${m}"></canvas>${t(MATERIALS[m].name)}</button>`).join('')}</div>`;
  const lay = `<div>${ls.map((l, i) => `<div class="lay"><canvas data-sw="${l.m}"></canvas><button class="nm" data-act="pick" data-i="${i}" data-k="p${i}">${t(MATERIALS[l.m].name)}</button><div class="stp"><button data-act="d" data-i="${i}" data-s="-1" data-k="a${i}" aria-label="${t(U.thin)}">−</button><output>${mm(l.d)} ${t(U.mm)}</output><button data-act="d" data-i="${i}" data-s="1" data-k="b${i}" aria-label="${t(U.thick)}">+</button></div><button class="del" data-act="rm" data-i="${i}" data-k="r${i}" aria-label="${t(U.delLay)}" ${ls.length < 2 ? 'disabled style="opacity:.3"' : ''}>${ic.x}</button></div>`).join('')}</div>${ls.length < 6 ? `<button class="btn" data-act="add" data-k="add">${t(U.addLay)}</button>` : ''}`;
  return head + (S.tab === 'mat' ? tools + ask : '') + tabs + (S.tab === 'mat' ? cards  : prof + lay);
}
export function foot(S) {
  const r = S.now, f = S.elements.filter(e => e.src !== 'none').length, c = S.elements.length;
  return `<div><small>${t(U.filled)}</small><strong>${f} ${t(U.of)} ${c}</strong></div><div class="r"><small>${t(U.heatYear)} ${open(S) ? `<span class="pre">${t(U.prelim)}</span>` : ''}</small><strong>${fmt(r.gcal)} ${t(U.gcal)}, ${mln(r.gcal * CITIES.astana.heat)}</strong></div><div class="bar"><i style="width:${f / c * 100}%"></i></div>`;
}
export function solution(S) {
  const a = S.now, b = S.after, all = S.on.length === MEASURES.length;
  return `${S.on.length ? `<div class="save"><div><span class="mut">${t(U.save)}</span><b>${mln((Math.round(a.cost / 1e5) - Math.round(b.cost / 1e5)) * 1e5)}</b></div><div class="to"><span class="pre">${t(U.prelim)}</span><strong>${dc(a.cost / 1e6)} → ${mln(b.cost)}</strong></div></div>` : `<div class="save"><div><span class="mut">${t(U.money)}</span><b style="color:var(--ink)">${mln(a.cost)}</b></div><div class="to" style="max-width:11rem">${t(U.turnOn)}</div></div>`}
  <div class="leg"><h3>${t(U.chart)}</h3><span><i style="background:#D9B9A6"></i>${t(U.today)}</span>${S.on.length ? `<span><i style="background:#00887A"></i>${t(U.after)}</span>` : ''}</div><canvas id="chart"></canvas>
  <div class="meas">${MEASURES.map(m => `<button role="switch" aria-checked="${S.on.includes(m.id)}" data-act="meas" data-id="${m.id}" data-k="${m.id}">${lang === 'kk' ? m.kk : m.name}<span class="tg"></span></button>`).join('')}</div>
  <div class="tools allb"><button class="btn" data-act="all" data-k="all">${t(all ? U.none : U.all)}</button><button class="btn main" data-act="cert" data-k="cert">${t(U.toCertB)}</button></div>`;
}
export function solFoot(S) {
  const b = S.after, k = b.takeoff.woolM3, w = b.mat.windows;
  return `<div style="grid-column:1/-1"><small>${t(U.buy)} <span class="pre">${t(U.prelim)}</span></small>${k || w ? `<div class="buy">${k ? `<span>${t(U.ins)}</span><b>${fmt(k)} м³</b>` : ''}${w ? `<span>${t(U.win)}</span><b>${fmt(w)} м²</b>` : ''}</div>` : `<div class="buy"><span class="mut">${t(U.nothing)}</span></div>`}</div>`;
}
export const cert = S => `<div class="ttl"><div><h2 style="font-size:1.7rem">${t(U.certH)}</h2><p class="mut" style="font-size:1.1rem;margin-top:.2rem">${t(U.certP)}</p></div><button class="btn" data-act="cert" data-k="cert">${t(U.toSol)}</button></div>
  <div class="cert"><div><p class="fine" style="margin-bottom:.4rem">${t(U.certB)}</p><div class="cr">${X.CREDITS.map(([id, n, l]) => `<span class="${id}">${t(l)}</span><i class="${id}" style="width:${n / 33 * 100}%"></i><b class="${id}">${n}</b>`).join('')}</div><p class="fine" style="margin-top:.5rem">${t(U.certS)}</p>
  <h3 style="margin-top:1rem">${t(U.certL)}</h3><div class="lv"><div class="ax"></div>${[40, 50, 60, 80].map(v => `<span style="left:${v / 110 * 100}%">${v}</span>`).join('')}<span style="left:100%;transform:translateX(-100%);color:var(--mid)">110</span></div></div>
  <div><h3>${t(U.have)}</h3><ul class="chk">${X.HAVE.map((h, i) => i === 1 && open(S) ? `<li>${ic.o}${t(X.haveLeft(open(S)))}</li>` : `<li>${ic.ok}${t(h)}</li>`).join('')}</ul><h3 style="margin-top:1rem">${t(U.need)}</h3><ul class="chk">${X.NEED.map(h => `<li>${ic.o}${t(h)}</li>`).join('')}</ul></div></div>
  <p class="mut" style="margin-top:auto;color:var(--ink)">${t(U.exp)}</p><p class="fine">${t(U.law)}</p>`;

// ===== рисунки =====
function winPic(g, w, h, k) {                                 // окно и число стёкол в разрезе
  const wood = k === 'wood2', panes = { wood2: 2, pvc1: 2, pvc2: 3, pvc2e: 3 }[k], fr = wood ? '#B98350' : '#FBFBF8', ed = wood ? '#7d5530' : '#A9B3B4', H = h * .84, W = Math.min(H * 1.02, w * .5), x = w * .28 - W / 2, y = (h - H) / 2, b = H * .08;
  g.fillStyle = '#EFEADD'; g.fillRect(0, 0, w, h); g.lineWidth = 1; g.strokeStyle = ed; g.fillStyle = fr; g.fillRect(x, y, W, H); g.strokeRect(x, y, W, H);
  const pane = (a, c, p, q) => { const gr = g.createLinearGradient(a, c, a + p, c + q); gr.addColorStop(0, '#CFE0E1'); gr.addColorStop(.5, '#A9C5C8'); gr.addColorStop(1, '#C6DADB'); g.fillStyle = gr; g.fillRect(a, c, p, q); g.strokeRect(a, c, p, q); };
  if (wood) { const s = (W - 4 * b) / 3; for (let i = 0; i < 3; i++) pane(x + b + i * (s + b), y + b, s, H - 2 * b); } else { pane(x + b, y + b, W * .56, H - 2 * b); pane(x + 2.2 * b + W * .56, y + b * 1.5, W * .44 - 3.6 * b, H - 3 * b); }
  const cx = w * .76, gap = Math.min(w * .09, 15), x0 = cx - gap * (panes - 1) / 2; g.fillStyle = fr; g.fillRect(x0 - 5, h * .76, gap * (panes - 1) + 10, h * .15); g.strokeRect(x0 - 5, h * .76, gap * (panes - 1) + 10, h * .15);
  for (let i = 0; i < panes; i++) { g.fillStyle = '#86AEB3'; g.fillRect(x0 + i * gap - 1.5, h * .1, 3, h * .68); } if (k === 'pvc2e') { g.fillStyle = '#C8432B'; g.fillRect(x0 + 1.5, h * .1, 1.6, h * .66); }
}
function layPic(g, w, h, ls) {                                // объёмный кусок стены: слои сняты ступенями
  g.fillStyle = '#EFEADD'; g.fillRect(0, 0, w, h); const T = th(ls), dx = h * .2, dy = h * .15, W = w * .82 - dx, k = Math.min(W / T, W / .42), x0 = (w - T * k - dx) / 2, y1 = h * .92; let x = x0;
  ls.forEach((l, i) => { const ww = Math.max(l.d * k, 2.2), top = h * .2 + (ls.length > 1 ? i / (ls.length - 1) * h * .2 : 0), p = pat(g, l.m, h * .62);
    g.fillStyle = p; g.fillRect(x, top, ww, y1 - top); g.beginPath(); g.moveTo(x, top); g.lineTo(x + dx, top - dy); g.lineTo(x + ww + dx, top - dy); g.lineTo(x + ww, top); g.fill(); g.fillStyle = 'rgba(255,255,255,.28)'; g.fill();
    g.fillStyle = p; g.beginPath(); g.moveTo(x + ww, top); g.lineTo(x + ww + dx, top - dy); g.lineTo(x + ww + dx, y1 - dy); g.lineTo(x + ww, y1); g.fill(); g.fillStyle = 'rgba(50,30,10,.26)'; g.fill();
    g.strokeStyle = 'rgba(40,30,20,.5)'; g.lineWidth = .8; g.strokeRect(x, top, ww, y1 - top); x += ww; });
}
function profDraw(c, ls) {
  const [g, w, h] = fit(c), P = profile(ls, { to: COLD.astana }), T = th(ls), pad = 46, air = w * .13, x0 = pad + air, W = w - 2 * pad - 2 * air, k = Math.min(W / T, W / .3), xs = x0 + (W - T * k) / 2, xe = xs + T * k, top = 40, bot = h - 28, Y = v => top + (20 - v) / (20 - COLD.astana) * (bot - top);
  g.fillStyle = '#F6F2E7'; g.fillRect(0, 0, w, h); let x = xs;
  for (const l of ls) { const ww = l.d * k; g.fillStyle = pat(g, l.m, 170); g.fillRect(x, top - 10, ww, bot - top + 20); g.fillStyle = 'rgba(255,253,246,.34)'; g.fillRect(x, top - 10, ww, bot - top + 20); g.strokeStyle = 'rgba(29,42,47,.6)'; g.lineWidth = 1; g.strokeRect(x, top - 10, ww, bot - top + 20); x += ww; }
  g.font = `600 14px ${FONT}`; g.fillStyle = '#1D2A2F'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('+20 °C', 8, Y(20)); g.textAlign = 'right'; g.fillText(dc(COLD.astana) + ' °C', w - 8, Y(COLD.astana)); g.font = `400 14px ${FONT}`; g.fillStyle = '#526067'; g.textAlign = 'left'; g.fillText(t(U.inn), 8, Y(20) + 18); g.textAlign = 'right'; g.fillText(t(U.out), w - 8, Y(COLD.astana) - 18);
  const pts = [[xs - air * .5, 20], ...P.pts.map(p => [xs + p.x * k, p.t]), [xe + air * .5, COLD.astana]];
  const curve = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], Y(p[1])) : g.moveTo(p[0], Y(p[1]))); g.stroke(); }; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 7; curve(); g.strokeStyle = '#C8432B'; g.lineWidth = 3.2; curve();
  const xd = P.wet ? xs : P.xDew == null ? null : xs + P.xDew * k; if (xd != null) { g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(xd, 26); g.lineTo(xd, bot + 10); g.stroke(); g.strokeStyle = '#1F5F86'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(xd, 22); g.lineTo(xd, bot + 10); g.stroke();
    g.font = `600 14px ${FONT}`; const s = t(P.wet ? U.wet : U.dew), tw = g.measureText(s).width, tx = Math.max(6, Math.min(w - tw - 6, xd - 14)); g.fillStyle = '#1F5F86'; g.textAlign = 'left'; g.fillText(s, tx, 14); }
  g.font = `600 14px ${FONT}`; g.fillStyle = '#1D2A2F'; g.textAlign = 'center'; g.fillText(`${mm(T)} ${t(U.mm)}`, (xs + xe) / 2, h - 8);
}
let bars = null;
function chartDraw(c, S, k) {
  const [g, w, h] = fit(c), A = S.now.months.map(v => v / 1163), B = S.after.months.map(v => v / 1163), max = Math.max(...A) * 1.02; bars = bars && k < 1 ? bars.map((v, i) => v + (B[i] - v) * k) : B;
  const base = h - 24, s = w / 12, bw = s * .36; g.strokeStyle = '#DAD5C8'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, base + .5); g.lineTo(w, base + .5); g.stroke(); const mx = A.indexOf(Math.max(...A));
  for (let i = 0; i < 12; i++) { const x = i * s + s / 2 + (S.on.length ? 0 : bw / 2), a = A[i] / max * (base - 14), b = bars[i] / max * (base - 14); g.fillStyle = '#D9B9A6'; if (a > .5) { g.beginPath(); g.roundRect(x - bw - 1, base - a, bw, a, [4, 4, 0, 0]); g.fill(); } g.fillStyle = '#00887A'; if (b > .5 && S.on.length) { g.beginPath(); g.roundRect(x + 1, base - b, bw, b, [4, 4, 0, 0]); g.fill(); }
    g.fillStyle = '#526067'; g.font = `500 ${Math.min(15, s * .36)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(MON[lang][i], i * s + s / 2, h - 6);
    if (i === mx) { g.font = `600 14px ${FONT}`; g.fillStyle = '#8C4B36'; g.fillText(fmt(A[i]), Math.max(13, x - bw / 2 - 1), base - a - 5); if (S.on.length && a - b > 18) { g.fillStyle = '#004A42'; g.fillText(fmt(B[i]), x + bw / 2 + 5, base - b - 5); } } }
}
export function draw(root, S, k = 1) {
  root.querySelectorAll('[data-card]').forEach(c => { const [g, w, h] = fit(c), a = c.dataset.card; if (OPENINGS[a]) winPic(g, w, h, a); else layPic(g, w, h, a === 'custom' ? S.elements.find(e => e.layers).layers : ASSEMBLIES[a].layers); });
  root.querySelectorAll('[data-sw]').forEach(c => { const [g, w, h] = fit(c); g.fillStyle = pat(g, c.dataset.sw, w * .8); g.fillRect(0, 0, w, h); });
  const p = root.querySelector('#prof'); if (p && p.offsetParent && S.sel.length) profDraw(p, layersFor(S.sel[0]) || ASSEMBLIES[GUESS[S.sel[0].type]].layers);
  const c = root.querySelector('#chart'); if (c) chartDraw(c, S, k);
}
