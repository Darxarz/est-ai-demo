// Модель здания из элементов. Это «договор» между ИИ и расчётом: ИИ (или человек) заполняет элементы, расчёт их читает.
// Элемент: { id, type: 'wall'|'roof'|'floor'|'window'|'door', area, asm: id сборки или null, src: 'psd'|'guess'|'human'|'none' }
import { calc, CITIES } from './engine.js';
import { UNIF } from './psd.js';
const RSI = 0.115, RSE = 0.043, W = 0.045;
// Теплопроводность для сухих условий, Вт/(м·К). Справочные значения, подтверждает инженер.
const M = (ru, kk, l, kind) => ({ name: { ru, kk }, l, kind });
export const MATERIALS = {
  brick:    M('Кирпич глиняный',        'Саз кірпіш',            0.70, 'brick'),
  silicate: M('Кирпич силикатный',      'Силикат кірпіш',        0.76, 'silicate'),
  gas:      M('Газобетон',              'Газбетон',              0.22, 'gas'),
  rc:       M('Железобетон',            'Темірбетон',            1.92, 'concrete'),
  hollow:   M('Плита с пустотами',      'Қуысты тақта',          1.375,'concrete'),
  claycon:  M('Керамзитобетон',         'Керамзитбетон',         0.50, 'claycon'),
  clay:     M('Керамзит',               'Керамзит',              0.17, 'clay'),
  wool:     M('Минеральная вата',       'Минералды мақта',       W,    'wool'),
  eps:      M('Пенополистирол',         'Пенополистирол',        0.041,'eps'),
  plaster:  M('Штукатурка',             'Сылақ',                 0.76, 'plaster'),
  screed:   M('Стяжка',                 'Тегістеу қабаты',       0.76, 'plaster'),
  wood:     M('Дерево',                 'Ағаш',                  0.14, 'wood'),
};
// Окна и двери задаются готовым значением U, Вт/(м²·К), и пропусканием солнца g
export const OPENINGS = {
  wood2:  { name: { ru: 'Деревянное, два стекла',          kk: 'Ағаш, екі әйнек' },                 U: 2.8, g: 0.75 },
  pvc1:   { name: { ru: 'Пластиковое, одна камера',        kk: 'Пластик, бір камера' },             U: 2.6, g: 0.72 },
  pvc2:   { name: { ru: 'Пластиковое, две камеры',         kk: 'Пластик, екі камера' },             U: 1.9, g: 0.65 },
  pvc2e:  { name: { ru: 'Две камеры, тёплое стекло',       kk: 'Екі камера, жылу сақтайтын әйнек' }, U: 1.4, g: 0.60 },
};
const lay = (...a) => a.map(([m, d]) => ({ m, d }));               // материал и толщина в метрах, изнутри наружу
export const ASSEMBLIES = {
  brick510:  { name: { ru: 'Кирпич 510 мм',              kk: 'Кірпіш 510 мм' },               for: 'wall', layers: lay(['plaster',.02],['brick',.51],['plaster',.02]) },
  brick380:  { name: { ru: 'Кирпич 380 мм',              kk: 'Кірпіш 380 мм' },               for: 'wall', layers: lay(['plaster',.02],['brick',.38],['plaster',.02]) },
  panel300:  { name: { ru: 'Панель керамзитобетонная',   kk: 'Керамзитбетон панель' },        for: 'wall', layers: lay(['claycon',.30],['plaster',.02]) },
  gas300:    { name: { ru: 'Газобетон 300 мм',           kk: 'Газбетон 300 мм' },             for: 'wall', layers: lay(['plaster',.02],['gas',.30],['plaster',.02]) },
  brickwool: { name: { ru: 'Кирпич с утеплителем',       kk: 'Жылулағышы бар кірпіш' },       for: 'wall', layers: lay(['plaster',.02],['brick',.38],['wool',.10],['plaster',.01]) },
  roofclay:  { name: { ru: 'Плита и керамзит',           kk: 'Тақта және керамзит' },         for: 'roof', layers: lay(['hollow',.22],['clay',.15],['screed',.04]) },
  roofwool:  { name: { ru: 'Плита и минвата',            kk: 'Тақта және минералды мақта' },  for: 'roof', layers: lay(['hollow',.22],['wool',.15],['screed',.04]) },
};
export const Rof = layers => RSI + layers.reduce((s, x) => s + x.d / MATERIALS[x.m].l, 0) + RSE;
export const Uof = layers => 1 / Rof(layers);
// Временное допущение, пока элемент не заполнен: типовая конструкция. На экране такие элементы помечены.
export const GUESS = { wall: 'brick510', roof: 'roofclay', window: 'wood2' };
export const extra = (layers, uNorm, r) => Uof(layers) <= uNorm ? 0 : Math.ceil(Math.round((1 / uNorm / r - Rof(layers)) * W * 1e6) / 1e4) / 100;
export const Unew = (layers, d, r) => d ? 1 / (r * (Rof(layers) + d / W)) : Uof(layers);
const layersOf = (e, asm) => e.layers || asm[e.asm || GUESS[e.type]].layers;
// Расчёт по элементам: потери линейны по U·A, поэтому средневзвешенный U даёт тот же результат, что и сумма по элементам
export function calcModel({ poly, floors, elements, city = 'astana', on = [], asm = ASSEMBLIES }) {
  const n = CITIES[city].norm, acc = {}, takeoff = { woolM3: 0, items: [] };
  const add = (k, A, u, u2) => { const a = acc[k] ??= { A: 0, u: 0, u2: 0 }; a.A += A; a.u += A * u; a.u2 += A * u2; };
  let g = 0;
  for (const e of elements) {
    if (e.type === 'wall' || e.type === 'roof') {
      const ls = layersOf(e, asm), un = n[e.type], r = UNIF[e.type], d = extra(ls, un, r), key = e.type;
      add(key, e.area, Uof(ls), Unew(ls, d, r));
      if (on.includes(e.type === 'wall' ? 'walls' : 'roof')) { takeoff.woolM3 += e.area * d; takeoff.items.push({ id: e.id, d, area: e.area }); }
    } else if (e.type === 'window') { const o = OPENINGS[e.asm || GUESS.window]; add('win', e.area, o.U, Math.min(o.U, n.win)); g += e.area * o.g; }
  }
  const mean = (k, f) => acc[k] ? acc[k][f] / acc[k].A : undefined;
  const env = { wall: mean('wall', 'u'), roof: mean('roof', 'u'), win: mean('win', 'u'), g: acc.win ? g / acc.win.A : undefined,
    wallNew: mean('wall', 'u2'), roofNew: mean('roof', 'u2'), winNew: mean('win', 'u2'), wallA: acc.wall?.A, winA: acc.win?.A };
  const known = elements.filter(e => e.src === 'psd' || e.src === 'human').length;
  return { ...calc({ poly, floors, city, on, env }), takeoff, filled: known, count: elements.length };
}

// Температура по толщине стены в самый холодный период и точка росы. Идея графика: теплотехнический калькулятор SmartCalc.
// to: расчётная зимняя температура; Астана −31,2 °C взята из отчёта EST Group.
export const COLD = { astana: -31.2, almaty: -20.1 };
export const dew = (t, rh) => { const g = Math.log(rh / 100) + 17.62 * t / (243.12 + t); return 243.12 * g / (17.62 - g); };   // формула Магнуса
export function profile(layers, { ti = 20, to = -31.2, rh = 50 } = {}) {
  const q = (ti - to) * Uof(layers), pts = [{ x: 0, t: ti - q * RSI }], td = dew(ti, rh);
  for (const l of layers) { const p = pts.at(-1); pts.push({ x: p.x + l.d, t: p.t - q * l.d / MATERIALS[l.m].l }); }
  // Место, где стена остывает до точки росы и до нуля (метры от внутренней поверхности) или null
  const at = T => { if (pts[0].t <= T) return 0; for (let i = 1; i < pts.length; i++) if (pts[i].t <= T) return pts[i-1].x + (pts[i-1].t - T) / (pts[i-1].t - pts[i].t) * (pts[i].x - pts[i-1].x); return null; };
  return { q, pts, dew: td, xDew: at(td), xZero: at(0), inner: pts[0].t, wet: pts[0].t <= td };
}
