// Общие данные и геометрия для всех вариантов. Метры, градусы, тысячи тенге.
// Цифры: презентации EST Group, энергомодель института КБТУ (Алматы). Исходный расчёт сделан в рублях,
// здесь он пересчитан в тенге по официальному курсу Нацбанка РК.
export const RATE = 5.58, RATE_DATE = '24.12.2026';   // тенге за 1 рубль
const k = a => a.map(v => v * RATE);
export const CASE = {
  name: { ru: 'Институт КБТУ, Алматы', kk: 'ҚБТУ институты, Алматы' },
  // тыс. ₸ по месяцам; total, elTotal, heatTotal в тенге
  base:     { el: k([1431,1327,1450,1339,1282,1365,1464,1390,1313,1335,1424,1512]), heat: k([596,549,399,164,42,15,8,27,88,222,457,569]),
              total: 19767778*RATE, elTotal: 16632536*RATE, heatTotal: 3135242*RATE },
  proposed: { el: k([1043,980,1081,1039,1049,1108,1129,1109,1070,995,1051,1112]), heat: k([196,185,138,53,12,7,2,9,27,65,149,197]),
              total: 13805313*RATE, elTotal: 12765998*RATE, heatTotal: 1039316*RATE },
};
export const SAVING = CASE.base.total - CASE.proposed.total;       // ≈ 33,3 млн ₸ в год
export const SAVING_PCT = SAVING / CASE.base.total * 100;          // 30,2 %
export const NOTE = {
  ru: 'Демонстрация. Цифры: расчёт EST Group для института КБТУ, пересчитан из рублей по курсу Нацбанка 5,58 ₸ на 24.12.2026. Ход работы ИИ показан как сценарий.',
  kk: 'Көрсетілім. Сандар: EST Group компаниясының ҚБТУ институтына жасаған есебі, рубльден Ұлттық Банктің 24.12.2026 күнгі 5,58 ₸ бағамымен қайта есептелген. ЖИ жұмысының барысы сценарий ретінде көрсетілген.',
};
// Этапы методики EST Group, как в их презентации по энергомоделированию
export const METHOD = [
  { ru: 'Строит трёхмерную геометрию',          kk: 'Үшөлшемді геометрияны құрады' },
  { ru: 'Задаёт нагрузки и свойства стен',       kk: 'Жүктемелер мен қабырғалардың қасиеттерін енгізеді' },
  { ru: 'Считает пиковые тепловые нагрузки',     kk: 'Ең жоғары жылу жүктемелерін есептейді' },
  { ru: 'Задаёт работу инженерных систем',       kk: 'Инженерлік жүйелердің жұмыс режимін белгілейді' },
  { ru: 'Проигрывает год жизни здания',          kk: 'Ғимараттың бір жылын модельдейді' },
];
// Суммы: 110 304 201 → «110,3 млн ₸»
export const mln = n => (n / 1e6).toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '\u00a0млн\u00a0₸';
export const fmt = n => Math.round(n).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, '\u202f');

// Здание повторяет силуэт энергомодели с того же слайда: центральный корпус и четыре крыла, ступенями вниз.
export const FLOOR_H = 3.8;
const HALF = 8;
const wing = (id, pts, floors) => ({ id, pts, floors });
export const WINGS = [
  wing('w', [[-9,17],[-32,23],[-54,31],[-74,42]], [4,4,3]),
  wing('s', [[8,25],[29,47],[49,65],[66,77]],     [4,3,2]),
  wing('e', [[9,-17],[34,-23],[58,-25],[80,-22]], [4,4,2]),
  wing('n', [[-7,-26],[-25,-46],[-39,-64],[-49,-82]], [4,3,2]),
];
export const CORE = { id: 'core', poly: [[-10,-32],[10,-32],[10,32],[-10,32]], floors: 4 };

// Возвращает блоки: { id, wing, step, poly: [[x,z]x4], floors, base, height }. step: порядок сборки.
export function blocks() {
  const out = [{ id: 'core', wing: 'core', step: 0, poly: CORE.poly, floors: CORE.floors, height: CORE.floors * FLOOR_H }];
  for (const w of WINGS) {
    const n = w.pts.length, side = [];
    for (let i = 0; i < n; i++) {
      const a = w.pts[Math.max(0, i - 1)], b = w.pts[Math.min(n - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      const nx = -dz / l * HALF, nz = dx / l * HALF, p = w.pts[i];
      side.push([[p[0] + nx, p[1] + nz], [p[0] - nx, p[1] - nz]]);
    }
    for (let i = 0; i < n - 1; i++) out.push({
      id: w.id + i, wing: w.id, step: i + 1, floors: w.floors[i], height: w.floors[i] * FLOOR_H,
      poly: [side[i][1], side[i + 1][1], side[i + 1][0], side[i][0]], // обход как у CORE; рёбра 0 и 2 — длинные фасады, 1 — дальний торец, 3 — стык
    });
  }
  return out;
}
