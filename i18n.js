// Два языка интерфейса: қазақша и русский. Язык по умолчанию меняется здесь.
export const DEFAULT_LANG = 'ru';
export const LANGS = [['kk', 'Қазақша'], ['ru', 'Русский']];
const ok = l => l === 'kk' || l === 'ru', subs = new Set();
const saved = () => { try { return localStorage.getItem('est-lang'); } catch { return null; } };
const fromHash = () => location.hash.slice(1);
export let lang = [fromHash(), saved(), DEFAULT_LANG].find(ok);
// t({ru:'…', kk:'…'}) возвращает строку на текущем языке
export const t = o => typeof o === 'string' ? o : (o[lang] ?? o.ru);
// Элементы с data-ru и data-kk переводятся сами; data-ru-label / data-kk-label ставят aria-label
export function apply(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-ru]').forEach(e => { e.textContent = e.dataset[lang] ?? e.dataset.ru; });
  root.querySelectorAll('[data-ru-label]').forEach(e => e.setAttribute('aria-label', e.dataset[lang + 'Label'] ?? e.dataset.ruLabel));
}
export function setLang(l) {
  if (!ok(l) || l === lang) return;
  lang = l; try { localStorage.setItem('est-lang', l); } catch {}
  apply(); subs.forEach(f => f(l));
}
export const onLang = f => { subs.add(f); return () => subs.delete(f); };
addEventListener('message', e => { if (e.source === parent && e.data && ok(e.data.lang)) setLang(e.data.lang); });
addEventListener('hashchange', () => setLang(fromHash()));
export const MONTHS = {
  ru: ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'],
  kk: ['Қаңтар','Ақпан','Наурыз','Сәуір','Мамыр','Маусым','Шілде','Тамыз','Қыркүйек','Қазан','Қараша','Желтоқсан'],
};
export const MON = {
  ru: ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'],
  kk: ['қаң','ақп','нау','сәу','мам','мау','шіл','там','қыр','қаз','қар','жел'],
};
