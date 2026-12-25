// keepplace.js — 새로고침·자동 재기동 뒤에도 읽던 스크롤 자리를 지킨다(2026-11-05 버그 파인더).
// 내용을 늦게 그리는 보드는 새로고침 순간 문서가 짧아 브라우저 복원이 위로 밀린다. 보드는 이 파일을
// <head> 에서 <script src> 로 한 번 싣기만 하면 된다. 사람이 손대면 곧바로 물러난다. 뒤로 가기는 브라우저 몫.
(() => {
  if (globalThis.__keepplace) return;   // 보드 자체 태그와 boardmark 태그가 겹쳐도 한 번만
  globalThis.__keepplace = true;
  // 주소를 매번 읽는다 — 뜨자마자 주소를 고치는 보드(?tab=…)는 새로고침이 그 고친 주소로 온다.
  const key = () => `keepplace:${location.pathname}${location.search}${location.hash}`;
  const WAIT_MS = 5000, STABLE_MS = 600, TOUCH = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  const read = () => { try { return Number(sessionStorage.getItem(key())) || 0; } catch { return 0; } };
  // 탭 안에서만 사용한다. 주소·검색어·링크 문구를 초점 기록에 복사하지 않는다.
  const focusKey = 'keepplace:keyboard-control';
  const signature = (text) => {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  function identity(el) {
    if (!el || el.isContentEditable || el.closest('[inert],dialog,[role="dialog"]')) return null;
    let value;
    if (el.matches('a[href]:not([download])') && el.origin === location.origin && /^https?:$/.test(el.protocol)) {
      value = el.href;
    } else if (el.matches('details > summary')) {
      value = el.parentElement.id || el.getAttribute('aria-label') || el.textContent.trim();
    }
    if (!value) return null;
    return { kind: el.localName, target: signature(value), id: el.id ? signature(el.id) : null };
  }
  addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem(key(), String(Math.round(scrollY)));
      const el = document.activeElement;
      const control = el?.matches(':focus-visible') && identity(el);
      if (control) sessionStorage.setItem(focusKey, JSON.stringify({ page: signature(key()), ...control }));
      else sessionStorage.removeItem(focusKey);
    } catch {}
  });
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav?.type === 'reload') {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(focusKey));
      sessionStorage.removeItem(focusKey);
    } catch {}
    if (saved && saved.page === signature(key()) && ['a', 'summary'].includes(saved.kind)) restoreControl(saved);
  }

  function restoreControl(saved) {
    const events = new AbortController();
    const delays = [100, 300, 700, 1400, 2400];
    let timer, attempt = 0;
    const release = () => { events.abort(); clearTimeout(timer); };
    for (const name of [...TOUCH, 'focusin', 'pagehide']) {
      addEventListener(name, release, { capture: true, passive: true, signal: events.signal });
    }
    const visible = (el) => el.getClientRects().length > 0 &&
      (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : getComputedStyle(el).visibility === 'visible');
    const find = () => {
      const active = document.activeElement;
      if (saved.page !== signature(key()) || (active && active !== document.body && active !== document.documentElement) ||
          [...document.querySelectorAll('dialog[open],[aria-modal="true"]')].some(visible)) {
        release(); return;
      }
      let target;
      const candidates = saved.kind === 'a' ? document.links : document.querySelectorAll('details > summary');
      for (const el of candidates) {
        const match = identity(el);
        if (!match || match.target !== saved.target || match.id !== saved.id || el.tabIndex < 0 || !visible(el)) continue;
        if (target) { release(); return; } // 같은 목적지를 구별할 수 없으면 선택하지 않는다.
        target = el;
      }
      if (target) { release(); target.focus({ preventScroll: true }); }
      else if (attempt < delays.length) timer = setTimeout(find, delays[attempt++]);
      else release();
    };
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', find, { once: true, signal: events.signal });
    else find();
  }
  const y = read();
  if (!nav || nav.type !== 'reload' || y < 1) return;
  try { history.scrollRestoration = 'manual'; } catch {}
  let settled = 0, timer = 0, observer = null;
  const stop = () => {
    clearInterval(timer); observer?.disconnect();
    for (const name of TOUCH) removeEventListener(name, stop);
  };
  const hold = () => { if (Math.abs(scrollY - y) > 1) { settled = performance.now(); scrollTo({ top: y, behavior: 'instant' }); } };
  for (const name of TOUCH) addEventListener(name, stop, { passive: true });
  const begin = () => {
    observer = new ResizeObserver(hold); observer.observe(document.documentElement);
    settled = performance.now(); hold();
    const t0 = performance.now();
    timer = setInterval(() => {
      const now = performance.now();
      if (now - t0 > WAIT_MS || (now - settled > STABLE_MS && Math.abs(scrollY - y) <= 1)) stop();
      else hold();
    }, 100);
  };
  begin();
})();
