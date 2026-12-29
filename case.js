// Общие данные и геометрия для двух сцен. Метры, тысячи тенге.
// Цифры: презентация EST Group, энергомодель завода Wilo (Алматы, LEED Gold, март 2018). Суммы в источнике сразу в тенге.
export const CASE = {
  name: { ru: 'Завод Wilo, Алматы', kk: 'Wilo зауыты, Алматы' },
  // тыс. ₸ по месяцам; total, elTotal, heatTotal в тенге
  proposed: { el: [738,691,789,773,771,811,829,824,797,757,758,787], heat: [145,120,78,17,2,0,0,0,1,17,71,126],
              total: 9902925, elTotal: 9325840, heatTotal: 577085 },
};
{ // У базового варианта в источнике есть только годовые суммы: 10 849 и 2 726 тыс. ₸.
  // По месяцам они разложены в той же пропорции, что улучшенный вариант. Поэтому месячные числа базового варианта на экране не подписываем.
  const p = CASE.proposed, sum = a => a.reduce((x, y) => x + y, 0), to = (a, t) => a.map(v => v * t / sum(a));
  CASE.base = { el: to(p.el, 10848.6), heat: to(p.heat, 2725.7), total: 13574297, elTotal: 10848600, heatTotal: 2725700 };
}
export const SAVING = CASE.base.total - CASE.proposed.total;       // 3 671 372 ₸ в год
export const SAVING_PCT = SAVING / CASE.base.total * 100;          // 27,0 %
// Этапы методики EST Group, как в их презентации по энергомоделированию
export const METHOD = [
  { ru: 'Строит трёхмерную геометрию',          kk: 'Үшөлшемді геометрияны құрады' },
  { ru: 'Задаёт нагрузки и свойства стен',       kk: 'Жүктемелер мен қабырғалардың қасиеттерін енгізеді' },
  { ru: 'Считает пиковые тепловые нагрузки',     kk: 'Ең жоғары жылу жүктемелерін есептейді' },
  { ru: 'Задаёт работу инженерных систем',       kk: 'Инженерлік жүйелердің жұмыс режимін белгілейді' },
  { ru: 'Проигрывает год жизни здания',          kk: 'Ғимараттың бір жылын модельдейді' },
];
// Суммы: 13 574 297 → «13,6 млн ₸»
export const mln = n => (n / 1e6).toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '\u00a0млн\u00a0₸';
export const fmt = n => Math.round(n).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, '\u202f');

// Здание повторяет силуэт энергомодели с того же слайда: двухэтажный офис с козырьком впереди (z вперёд, к зрителю)
// и одноэтажный высокий цех за ним, шире офиса вправо. Размеры приблизительные, сняты с картинки.
export const FLOOR_H = 4.2;
export const OFFICE = { x0: -26, x1: 14, z0: 4, z1: 44, floors: 2, height: 8.4 };    // стеклянные фасады, вход посередине стороны z1
export const HALL   = { x0: -26, x1: 26, z0: -50, z1: 4, floors: 1, height: 12.8, ridge: 1.6 };  // конёк вдоль z, ленточные окна под крышей, ворота на стороне x1
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
// Тепловые зоны: офис 4 части × 2 этажа, цех 3 пролёта × 2 стороны конька. Всего 14.
// { id, wing: 'office'|'hall', step: порядок сборки, poly: [[x,z]x4], floors, height }
export function blocks() {
  const O = OFFICE, H = HALL, ox = (O.x0 + O.x1) / 2, oz = (O.z0 + O.z1) / 2, hx = (H.x0 + H.x1) / 2, out = [];
  for (let k = 0; k < 3; k++) for (const s of [0, 1]) {
    const L = (H.z1 - H.z0) / 3, z1 = H.z1 - L * k;
    out.push({ id: `hall${k}${s}`, wing: 'hall', step: k, floors: 1, height: H.height, poly: rect(s ? hx : H.x0, z1 - L, s ? H.x1 : hx, z1) });
  }
  for (const [i, r] of [[O.x0, O.z0, ox, oz], [ox, O.z0, O.x1, oz], [O.x0, oz, ox, O.z1], [ox, oz, O.x1, O.z1]].entries())
    out.push({ id: 'office' + i, wing: 'office', step: 3 + (i >> 1), floors: O.floors, height: O.height, poly: rect(...r) });
  return out;
}
