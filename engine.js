// Упрощённый помесячный расчёт по методу на основе ISO 13790 / EN ISO 52016-1. Считается вживую, цифры не заготовлены.
// Что делает: теплопотери через оболочку и с воздухом минус полезные теплопритоки (люди, свет, солнце) за каждый месяц.
import { WALL, ROOF, R, wool, insulated, UNIF } from './psd.js';
const DAYS = [31,28,31,30,31,30,31,31,30,31,30,31];
export const CITIES = {
  astana: { name: 'Астана', kk: 'Астана',
    // средние за 1991–2020, метеостанция WMO 35188
    T: [-14.5,-13.5,-6.0,6.6,14.5,19.6,20.7,19.2,12.6,5.2,-5.2,-12.0],
    // солнечная радиация на вертикальную поверхность, кВт·ч/м² в месяц (NASA POWER; восток, запад и север пересчитаны)
    S: [3.04,4.24,4.82,3.70,3.42,3.14,3.09,3.39,3.66,2.95,2.06,2.18].map((v,i)=>v*DAYS[i]),
    EW: [40,62,99,87,115,115,110,99,74,45,29,27], N: [26,42,70,50,67,75,71,54,34,22,19,18],
    norm: { wall: 0.30, roof: 0.20, floor: 0.23, win: 1.42 },   // СН РК 2.04-07-2022 для школ, 5497 градусо-суток
    // тенге без НДС, бюджетные организации. Тепло: с 04.2026, по сообщениям СМИ. Электроэнергия: «Астана-РЭК», с 10.2026
    heat: 8851.56, el: 59.67 },
  almaty: { name: 'Алматы', kk: 'Алматы',
    T: [-4.5,-2.4,4.3,12.1,17.1,22.1,24.5,23.3,18.0,10.5,2.9,-2.7],   // WMO 36870
    S: [3.25,3.95,3.48,3.16,3.07,2.82,2.92,3.53,4.08,3.78,2.87,2.78].map((v,i)=>v*DAYS[i]),
    EW: [40,51,71,89,114,116,119,114,91,65,38,32], N: [25,31,40,47,66,72,69,53,38,29,19,18],
    norm: { wall: 0.40, roof: 0.26, floor: 0.30, win: 1.74 },   // 3214 градусо-суток
    // тенге без НДС, бюджетные организации. Тепло: «Алматинские тепловые сети», с 01.01.2027, приказ № 162-ОД. Электроэнергия: с 09.2026
    heat: 58562.50, el: 43.43 },
};
export const FLOOR_H = 3.3, WWR = 0.25, T_IN = 20;
const LIGHT_H = 1800, FAN = 0.45;   // часов света в год; Вт·ч вентилятора на 1 м³ воздуха
// Здание «как сейчас»: типовая советская школа (допущения, инженер их подтверждает)
// Стена и крыша считаются по слоям из ПСД (psd.js)
export const OLD = { wall: 1/R(WALL), roof: 1/R(ROOF), floor: 0.6, win: 2.8, g: 0.75, inf: 0.4, vent: 0.3, hr: 0, light: 12, sys: 0.78 };
export const MEASURES = [
  { id: 'walls', name: 'Утеплить стены', kk: 'Қабырғаны жылулау',              apply: (p,c) => { p.wool = wool(WALL, c.norm.wall, UNIF.wall); p.wall = insulated(WALL, p.wool, UNIF.wall); } },
  { id: 'win',   name: 'Заменить окна', kk: 'Терезелерді ауыстыру',               apply: (p,c) => { p.win = c.norm.win; p.g = 0.6; p.inf = 0.2; } },
  { id: 'roof',  name: 'Утеплить крышу', kk: 'Шатырды жылулау',              apply: (p,c) => { p.woolRoof = wool(ROOF, c.norm.roof, UNIF.roof); p.roof = insulated(ROOF, p.woolRoof, UNIF.roof); } },
  { id: 'vent',  name: 'Возвращать тепло из вентиляции', kk: 'Желдетуден жылуды қайтару', apply: p => { p.hr = 0.75; } },
  { id: 'co2',   name: 'Датчики CO₂: воздух по потребности', kk: 'CO₂ датчиктері: ауа қажетінше', apply: p => { p.vent = 0.2; } },
  { id: 'auto',  name: 'Термоголовки и отопление по погоде', kk: 'Термобастиектер және ауа райына қарай жылыту',         apply: p => { p.sys = 0.92; } },
  { id: 'led',   name: 'Светодиодное освещение', kk: 'Жарықдиодты жарықтандыру',      apply: p => { p.light = 5; } },
];
export function area(poly) { let a = 0; poly.forEach((p,i) => { const q = poly[(i+1)%poly.length]; a += p[0]*q[1]-q[0]*p[1]; }); return a/2; }
// poly: [[x,z]] в метрах, x на восток, z на юг. on: массив id мер.
export function geometry(poly, floors) {
  const A = Math.abs(area(poly)), sgn = Math.sign(area(poly)) || 1;
  const walls = poly.map((p,i) => { const q = poly[(i+1)%poly.length], dx = q[0]-p[0], dz = q[1]-p[1], L = Math.hypot(dx,dz);
    return { L, nx: sgn*dz/(L||1), nz: -sgn*dx/(L||1), area: L*floors*FLOOR_H }; }).filter(w => w.L > 0.01);
  return { foot: A, floorArea: A*floors, volume: A*floors*FLOOR_H, wallGross: walls.reduce((s,w)=>s+w.area,0), walls };
}
export function calc({ poly, floors, city = 'astana', on = [], env }) {
  const c = CITIES[city], p = { ...OLD }, G = geometry(poly, floors);
  if (env) for (const k of ['wall','roof','win','g']) if (env[k] != null) p[k] = env[k];   // модель по элементам (model.js)
  for (const m of MEASURES) if (on.includes(m.id)) m.apply(p, c);
  if (env) { if (on.includes('walls') && env.wallNew) p.wall = env.wallNew; if (on.includes('roof') && env.roofNew) p.roof = env.roofNew; if (on.includes('win') && env.winNew) p.win = env.winNew; }
  const win = env?.winA ?? G.wallGross*WWR, wall = env?.wallA ?? G.wallGross - win;
  const H = { walls: wall*p.wall, windows: win*p.win, roof: G.foot*p.roof, floor: 0.5*G.foot*p.floor,
    air: 0.34*G.volume*(p.inf + p.vent*(1-p.hr)) };        // Вт/К; vent 0,3 1/ч — приток, усреднённый за сутки
  const Ht = Object.values(H).reduce((a,b)=>a+b,0), tau = 260*G.floorArea/3.6/Ht, a = 1 + tau/15;
  const loss = { walls:0, windows:0, roof:0, floor:0, air:0 }, months = [];
  let need = 0, fanH = 0;
  for (let m = 0; m < 12; m++) {
    const t = 24*DAYS[m]/1000, dT = T_IN - c.T[m], Qht = Math.max(0, Ht*dT*t);
    const sun = G.walls.reduce((s,w) => { const e = w.nx*w.nx, n = w.nz*w.nz;      // доли «восток–запад» и «север–юг»
      return s + w.area*(win/G.wallGross)*(e*c.EW[m] + n*(w.nz > 0 ? c.S[m] : c.N[m])); }, 0) * 0.8*0.9*p.g*0.75;
    const Qgn = (2.5 + p.light*LIGHT_H/8760)*G.floorArea*t + sun, y = Qht > 0 ? Qgn/Qht : 9;
    const eta = Math.abs(y-1) < 1e-6 ? a/(a+1) : (1-y**a)/(1-y**(a+1));
    const q = (y > 2.5 || dT <= 0) ? 0 : Math.max(0, Qht - eta*Qgn);
    if (q > 0) { fanH += 24*DAYS[m]; for (const k in H) loss[k] += H[k]*dT*t; }
    need += q; months.push(q/p.sys);
  }
  const heat = need/p.sys, light = p.light*LIGHT_H/1000*G.floorArea, gcal = heat/1163;
  const fan = p.hr > 0 ? FAN*p.vent*G.volume*fanH/1000 : 0;             // возврату тепла нужны вентиляторы
  const sum = Object.values(loss).reduce((x,y)=>x+y,0) || 1;
  for (const k in loss) loss[k] *= heat/sum;                         // доли в расходе тепла: в сумме дают heat
  // Ведомость материалов для включённых мер
  const mat = { wallArea: wall, winArea: win, roofArea: G.foot, wool: p.wool || 0, woolRoof: p.woolRoof || 0,
    woolM3: wall*(p.wool || 0) + G.foot*(p.woolRoof || 0), windows: on.includes('win') ? win : 0 };
  return { ...G, mat, H, Ht, loss, months, heat, light, fan, gcal, perM2: G.floorArea > 0 ? heat/G.floorArea : 0, cost: gcal*c.heat + (light+fan)*c.el, p };
}
