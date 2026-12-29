// Плавность. Шейдеры собираются в фоне: предмет, чей шейдер ещё не готов, пропускаем, а не ждём.
// Когда программа за краем экрана, она не рисует и не тратит видеокарту.
const WAIT = Symbol('шейдер ещё собирается'), pause = ms => window.__rec ? Promise.resolve() : ms || !globalThis.scheduler?.yield ? new Promise(r => setTimeout(r, ms)) : scheduler.yield();
export function smooth(renderer) {
  const gl = renderer.getContext(), ext = !window.__rec && gl.getExtension('KHR_parallel_shader_compile'); let missed = 0, block = false, warm = null, until = 0;
  renderer.debug.checkShaderErrors = false;
  if (ext) {
    const get = gl.getProgramParameter.bind(gl), draw = renderer.renderBufferDirect, done = new WeakSet();
    gl.getProgramParameter = (p, q) => { if (!block && !done.has(p)) { if (!gl.isContextLost() && get(p, ext.COMPLETION_STATUS_KHR) === false) throw WAIT; done.add(p); } return get(p, q); };
    renderer.renderBufferDirect = (...a) => {
      const key = warm && [a[4].id, a[3].id, a[3].side, renderer.getRenderTarget()?.texture.id].join();   // подготовка идёт кусками по 30 мс, готовое второй раз не рисуем
      if (key) { if (warm.has(key)) return; if (performance.now() > until) { missed++; return; } }
      try { draw(...a); if (key) warm.add(key); } catch (e) { if (e !== WAIT) throw e; missed++; }
    };
  }
  // ждём, пока видеокарта разберёт очередь, не останавливая страницу
  const idle = async () => { const f = ext && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!f) return; gl.flush(); do await pause(12); while (!gl.isContextLost() && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED); gl.deleteSync(f); };
  return {
    idle,
    now(f) { block = true; try { return f(); } finally { block = false; } },   // дождаться всего прямо сейчас
    get missed() { return missed; },
    // рисует, пока не соберутся все шейдеры; all: сцена, в которой на это время видно всё; на экран попадает одна точка
    async ready(draw, all, limit = 12000) {
      const hid = [], cull = [], t0 = performance.now(); if (ext) warm = new Set();
      const show = () => all?.traverse(o => { if (!o.visible) { hid.push(o); o.visible = true; } if (o.frustumCulled) { cull.push(o); o.frustumCulled = false; } });
      const back = () => { hid.splice(0).forEach(o => { o.visible = false; }); cull.splice(0).forEach(o => { o.frustumCulled = true; }); };
      for (;;) {
        const m = missed; until = performance.now() + 30; show(); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(!!all);
        try { draw(); } finally { renderer.setScissorTest(false); back(); }
        await idle(); if (missed === m || performance.now() - t0 > limit) { warm = null; return; }
      }
    },
    pause,
  };
}
