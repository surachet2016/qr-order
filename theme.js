// Shop theme + logo. Loaded synchronously in <head> so the cached theme applies before first paint.
(() => {
  'use strict';
  const THEMES = {
    forest: 'เขียวคาเฟ่', ocean: 'น้ำเงินทะเล', terracotta: 'ส้มอิฐ',
    berry: 'ชมพูเบอร์รี', charcoal: 'ดำมินิมอล', matcha: 'เขียวมัทฉะ'
  };
  const slug = (new URLSearchParams(location.search).get('s') || 'demo').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const key = 'qrBrand:' + slug;
  const setTheme = t => {
    if (t && t !== 'forest' && THEMES[t]) document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
  };
  const drawLogo = url => {
    document.querySelectorAll('[data-brand-logo]').forEach(slot => {
      const cur = slot.querySelector('img');
      if (!url) { slot.replaceChildren(); return; }
      if (cur && cur.getAttribute('src') === url) return;
      const img = new Image(); img.className = 'brand-logo'; img.alt = 'โลโก้ร้าน'; img.decoding = 'async';
      img.onerror = () => img.remove(); img.src = url; slot.replaceChildren(img);
    });
  };
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) {}
  if (cached) setTheme(cached.theme);
  window.qrBrand = {
    themes: THEMES,
    preview: setTheme,
    apply(b) {
      b = b || {}; setTheme(b.theme);
      try { localStorage.setItem(key, JSON.stringify({ theme: b.theme || 'forest', logo_url: b.logo_url || null })); } catch (_) {}
      const run = () => drawLogo(b.logo_url || null);
      document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', run, { once: true }) : run();
    }
  };
  if (cached && cached.logo_url) document.addEventListener('DOMContentLoaded', () => drawLogo(cached.logo_url), { once: true });
})();
