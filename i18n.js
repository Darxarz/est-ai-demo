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
// Внутри общей страницы программа стоит на паузе, пока её не видно
if (parent !== window && !window.__rec) {
  const raf = requestAnimationFrame.bind(window), held = new Set(); let seen = true;
  window.requestAnimationFrame = f => seen ? raf(f) : (held.add(f), 0);
  new IntersectionObserver(q => { seen = q[q.length - 1].intersectionRatio > .005; if (seen) { const h = [...held]; held.clear(); h.forEach(f => raf(f)); } }, { threshold: [0, .01] }).observe(document.documentElement);
}
// Внутри общей страницы колёсико листает её, а не приближает здание. Приблизить: Ctrl + колёсико, либо просто колёсико на весь экран.
if (parent !== window) {
  let full = false, own = 0;
  addEventListener('message', e => { if (e.source === parent && typeof e.data?.full === 'boolean') full = e.data.full; });
  addEventListener('wheel', e => {
    if (full || e.ctrlKey) return;
    for (let n = e.target; n instanceof Element; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) {   // список внутри демонстрации сначала прокручивается сам
      if (e.deltaY > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) { own = e.timeStamp; e.stopPropagation(); return; }
    }
    e.preventDefault(); e.stopImmediatePropagation(); if (e.timeStamp - own < 250) { own = e.timeStamp; return; }   // список только что докрутился: страницу не дёргаем
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) parent.postMessage({ at: performance.timeOrigin + e.timeStamp, wheel: e.deltaY * [1, 33, innerHeight][e.deltaMode] }, '*');
  }, { capture: true, passive: false });
}
addEventListener('hashchange', () => setLang(fromHash()));
export const MONTHS = {
  ru: ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'],
  kk: ['Қаңтар','Ақпан','Наурыз','Сәуір','Мамыр','Маусым','Шілде','Тамыз','Қыркүйек','Қазан','Қараша','Желтоқсан'],
};
export const MON = {
  ru: ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'],
  kk: ['қаң','ақп','нау','сәу','мам','мау','шіл','там','қыр','қаз','қар','жел'],
};
