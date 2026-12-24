// Прокрутка по экранам: один поворот колёсика, один экран. Колёсико над демонстрацией приходит из i18n.js сообщением {wheel}.
{
  const live = document.getElementById('live'), still = matchMedia('(prefers-reduced-motion:reduce)'), top = e => e.getBoundingClientRect().top + scrollY;
  let tm = 0, goal = null, mark = null, w = innerWidth, t0 = 0, last = 0, size = 0, sum = 0, dir = 0;
  // Остановки: начало каждого раздела; что не помещается в экран, листается частями, что уже видно целиком, пропускается
  const stops = () => {
    const H = innerHeight, max = Math.max(0, document.documentElement.scrollHeight - H), S = [0], end = () => S[S.length - 1], add = y => { y = Math.min(Math.round(y), max); if (y > end() + 8) S.push(y); };
    for (const e of document.querySelectorAll('header,section,footer')) { const a = top(e), b = a + e.offsetHeight; if (b <= end() + H + 8) continue; if (e.tagName !== 'FOOTER') add(a); while (b > end() + H + 8 && end() < max - 8) add(Math.min(end() + H * .85, b - H)); }
    return S;
  };
  // прокручивает сам браузер, отдельно от 3D: плавно, даже когда видеокарта занята
  const done = () => { clearTimeout(tm); goal = null; keep(); };
  const to = y => {
    goal = Math.min(Math.max(0, Math.round(y)), document.documentElement.scrollHeight - innerHeight); clearTimeout(tm); tm = setTimeout(done, 1500);
    if (Math.abs(goal - scrollY) < 2) done(); else scrollTo({ top: goal, behavior: still.matches ? 'instant' : 'smooth' });
  };
  addEventListener('scrollend', () => { if (goal !== null && Math.abs(goal - scrollY) < 2) done(); });
  const turn = d => { const y = goal ?? scrollY, S = stops(), n = d > 0 ? S.find(s => s > y + 8) : S.findLast(s => s < y - 8); if (n !== undefined) to(n); };
  const wheel = (dy, n) => {   // n: когда повернули колёсико на самом деле, даже если страница подтормозила
    const gap = n - last, v = Math.abs(dy), s = Math.sign(dy); if (!s) return; last = n;
    if (gap > 180 || s !== dir) { sum = 0; if (s !== dir) t0 = 0; }
    // после перелистывания ждём паузу; инерция тачпада затухает и второй раз страницу не листает
    const free = !t0 || (gap > 180 && n - t0 > 260 && (v >= 50 || gap > 400)) || (n - t0 > 750 && v >= 50 && v >= size);
    dir = s; size = v; if (!free) return; sum += v; if (sum < 30) return; sum = 0; t0 = n; turn(s);
  };
  addEventListener('wheel', e => { if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault(); wheel(e.deltaY * [1, 33, innerHeight][e.deltaMode], performance.timeOrigin + e.timeStamp); }, { passive: false });
  addEventListener('message', e => { if (e.source === live.contentWindow && Number.isFinite(e.data?.wheel)) wheel(e.data.wheel, e.data.at); });
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('video,input,textarea')) return; const space = e.key === ' ' && !e.target.closest?.('button,a');
    const d = e.key === 'PageDown' || (space && !e.shiftKey) ? 1 : e.key === 'PageUp' || space ? -1 : 0; if (d) { e.preventDefault(); turn(d); }
  });
  addEventListener('click', e => { const a = e.target.closest?.('a[href^="#"]'), s = a && document.getElementById(a.hash.slice(1)); if (s) { e.preventDefault(); to(top(s)); } });
  // при смене размера окна остаёмся на том же разделе
  const keep = () => { if (goal === null && !document.fullscreenElement) mark = [...document.querySelectorAll('header,section')].find(e => Math.abs(top(e) - scrollY) < 4) ?? null; };
  addEventListener('scroll', keep, { passive: true }); keep();
  addEventListener('resize', () => { const m = mark; if (m && !document.fullscreenElement && (matchMedia('(pointer:fine)').matches || w !== innerWidth)) { goal = null; scrollTo({ top: top(m), behavior: 'instant' }); mark = m; } w = innerWidth; });
  // на весь экран колёсико снова приближает здание
  const full = () => live.contentWindow?.postMessage({ full: document.fullscreenElement === live }, '*');
  document.addEventListener('fullscreenchange', () => { full(); if (document.fullscreenElement) return; const m = mark; if (m) [0, 120, 400].forEach(t => setTimeout(() => { if (goal === null) { scrollTo({ top: top(m), behavior: 'instant' }); mark = m; } }, t)); }); live.addEventListener('load', full);
  window.goTo = e => to(top(e));
}
