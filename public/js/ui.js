// Tiny DOM helpers so views stay readable without a framework or build step.

import { iconSvg } from './icons.js';

/** h('div', { class: 'card', onclick: fn }, 'text', childNode) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

/** <span class="ico"> holding one of the app's stroke icons. */
export const icon = (name, cls = '') => h('span', { class: `ico ${cls}`, html: iconSvg(name) });

/** Circular progress ring. Returns { el, set(fraction), ticks(fractions, passedUpTo) }. */
export function ring({ size = 240, stroke = 16, className = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const bar = svg('circle', {
    class: 'ring-bar', cx: size / 2, cy: size / 2, r,
    'stroke-width': stroke, 'stroke-dasharray': c, 'stroke-dashoffset': c,
    transform: `rotate(-90 ${size / 2} ${size / 2})`,
  });
  const el = svg('svg', { class: `ring ${className}`, viewBox: `0 0 ${size} ${size}`, width: size, height: size },
    svg('circle', { class: 'ring-track', cx: size / 2, cy: size / 2, r, 'stroke-width': stroke }),
    bar);
  const tickLayer = svg('g', { class: 'ring-ticks' });
  // Past 100%, a second lap draws over the first in a darker shade, with a shadowed round tip
  // so you can see where it ends (like a watch activity ring). Laps beyond that keep going round.
  const lap = svg('circle', {
    class: 'ring-lap', cx: size / 2, cy: size / 2, r,
    'stroke-width': stroke, 'stroke-dasharray': c, 'stroke-dashoffset': c,
    transform: `rotate(-90 ${size / 2} ${size / 2})`,
  });
  const tip = svg('circle', { class: 'ring-lap-tip', r: stroke / 2, cx: size / 2, cy: stroke / 2 });
  // The tip's shadow sits under the lap, so only the part ahead of the tip shows.
  const lapLayer = svg('g', { class: 'ring-laps', style: 'display:none' }, tip, lap);
  el.append(lapLayer, tickLayer);
  const over = (f) => {
    if (!(f > 1)) { lapLayer.style.display = 'none'; return; }
    const part = (f - 1) % 1 || 1;
    lapLayer.style.display = '';
    lap.setAttribute('stroke-dashoffset', c * (1 - part));
    const a = (part * 360 - 90) * (Math.PI / 180);
    tip.setAttribute('cx', size / 2 + r * Math.cos(a));
    tip.setAttribute('cy', size / 2 + r * Math.sin(a));
  };
  /** Small marks on the ring at the given fractions; those at or below `passed` are filled. */
  const ticks = (fracs, passed = 0) => tickLayer.replaceChildren(...fracs.filter((f) => f > 0 && f < 1).map((f) => {
    const a = (f * 360 - 90) * (Math.PI / 180);
    return svg('circle', {
      class: `ring-tick ${f <= passed ? 'passed' : ''}`,
      cx: size / 2 + r * Math.cos(a), cy: size / 2 + r * Math.sin(a), r: stroke * 0.22,
    });
  }));
  return { el, set: (f) => bar.setAttribute('stroke-dashoffset', c * (1 - Math.max(0, Math.min(1, f)))), ticks, over };
}

/**
 * Bottom sheet built on <dialog>. `fields` is a node; `actions` is a list of
 * { label, kind, onClick } where onClick may return false to keep the sheet open.
 */
export function sheet(title, body, actions = []) {
  const dlg = h('dialog', { class: 'sheet' });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.append(
    h('form', { method: 'dialog', onsubmit: (e) => e.preventDefault() },
      h('span', { class: 'sheet-grabber', 'aria-hidden': 'true', tabindex: '-1', autofocus: '' }),
      h('header', {}, h('h2', {}, title)),
      h('div', { class: 'sheet-body' }, body),
      h('footer', {}, actions.map((a) =>
        h('button', {
          type: a.kind === 'primary' ? 'submit' : 'button',
          class: `btn ${a.kind ?? ''}`,
          onclick: async (e) => {
            e.preventDefault();
            const keep = await a.onClick?.();
            if (keep !== false) close();
          },
        }, a.label))),
    ),
  );
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  swipeToClose(dlg, close);
  document.body.append(dlg);
  dlg.showModal();
  return { close };
}

/**
 * Swipe a sheet down to close it, like iOS: drag the handle or title anywhere, or the content once it
 * is scrolled to the top. Past about a third of the sheet, or a quick flick, it slides away;
 * otherwise it springs back. Tapping outside and the Escape key still close it too.
 */
export function swipeToClose(dlg, close) {
  let y0 = 0, t0 = 0, dy = 0, dragging = false, tracking = false, scroller = null;
  const skip = (el) => el.closest('input, textarea, select, [contenteditable], .no-swipe');
  const start = (y, target) => {
    if (skip(target)) return;
    tracking = true; dragging = false; y0 = y; t0 = performance.now(); dy = 0;
    scroller = target.closest('.sheet-body');
  };
  const move = (y, e) => {
    if (!tracking) return;
    dy = y - y0;
    if (!dragging) {
      if (dy < 8) { if (dy < -8) tracking = false; return; }
      if (scroller && scroller.scrollTop > 0) { tracking = false; return; }
      dragging = true; dlg.classList.add('dragging');
    }
    e.preventDefault();
    dlg.style.transform = `translateY(${Math.max(0, dy - 8)}px)`;
  };
  const end = () => {
    if (!tracking) return;
    tracking = false;
    if (!dragging) return;
    dlg.classList.remove('dragging');
    const speed = dy / Math.max(1, performance.now() - t0);
    if (dy > Math.min(140, dlg.offsetHeight / 3) || speed > 0.7) {
      dlg.style.transform = 'translateY(110%)';
      setTimeout(close, 200);
    } else {
      dlg.style.transform = '';
    }
    // The drag shouldn't also count as a tap on whatever it started on.
    const block = (e) => { e.stopPropagation(); e.preventDefault(); };
    dlg.addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => dlg.removeEventListener('click', block, { capture: true }), 50);
  };
  dlg.addEventListener('touchstart', (e) => start(e.touches[0].clientY, e.target), { passive: true });
  dlg.addEventListener('touchmove', (e) => move(e.touches[0].clientY, e), { passive: false });
  dlg.addEventListener('touchend', end);
  dlg.addEventListener('touchcancel', end);
  // Mouse, for the browser on a computer.
  dlg.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.target !== dlg) start(e.clientY, e.target); });
  dlg.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    move(e.clientY, e);
    if (dragging && !dlg.hasPointerCapture(e.pointerId)) dlg.setPointerCapture(e.pointerId);
  });
  dlg.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') end(); });
}

export function toast(message, { action, onAction, ms = 3500 } = {}) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, message),
    action && h('button', { class: 'link', onclick: () => { onAction?.(); el.remove(); } }, action));
  document.body.append(el);
  setTimeout(() => el.remove(), ms);
}

/** Round profile picture: the photo when there is one, otherwise two-letter initials. */
export const avatar = ({ photo, initials }) =>
  h('div', { class: 'avatar', 'aria-hidden': 'true' }, photo ? h('img', { src: photo, alt: '' }) : initials);

export const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

export function confirmSheet(title, message, confirmLabel = 'Delete') {
  return new Promise((resolve) => {
    sheet(title, h('p', { class: 'muted' }, message), [
      { label: 'Cancel', onClick: () => resolve(false) },
      { label: confirmLabel, kind: 'danger', onClick: () => resolve(true) },
    ]);
  });
}

/**
 * Segmented control you can press and slide across, like the dock: the highlight follows your
 * finger and the option under it is picked when you let go. A tap works the same way.
 * `options` is [{ label, value }]; `onPick(value)` runs when a different option is chosen.
 * `haptic()` runs each time the highlight moves to another option (a light tick in the iPhone app).
 */
export function glideSeg({ options, value, onPick, haptic = () => {}, className = '' }) {
  const pill = h('span', { class: 'seg-pill', 'aria-hidden': 'true' });
  const buttons = options.map((o) => h('button', {
    type: 'button', class: o.value === value ? 'on' : '', 'aria-pressed': String(o.value === value),
    // Pointer presses are handled below; this is for keyboard users (detail 0).
    onclick: (e) => { if (e.detail === 0 && o.value !== value) onPick(o.value); },
  }, o.label));
  const el = h('div', { class: `seg wide glide ${className}`, role: 'group' }, pill, buttons);
  let glide = null;

  const place = (b) => {
    if (!b) return;
    pill.style.width = `${b.offsetWidth}px`;
    pill.style.left = `${b.offsetLeft}px`;
  };
  const at = (x) => {
    const box = el.getBoundingClientRect();
    const cx = Math.min(Math.max(x, box.left + 1), box.right - 1);
    return buttons.find((b) => { const r = b.getBoundingClientRect(); return cx >= r.left && cx < r.right; });
  };
  const hover = (b) => {
    for (const x of buttons) x.classList.toggle('hover', x === b);
    place(b);
  };
  const active = () => buttons[options.findIndex((o) => o.value === value)];
  const end = () => {
    glide = null;
    el.classList.remove('gliding');
    for (const x of buttons) x.classList.remove('hover');
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const b = at(e.clientX);
    if (!b) return;
    glide = { id: e.pointerId, b };
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('gliding');
    hover(b);
  });
  el.addEventListener('pointermove', (e) => {
    if (!glide || e.pointerId !== glide.id) return;
    const b = at(e.clientX);
    if (b && b !== glide.b) { glide.b = b; hover(b); haptic(); }
  });
  el.addEventListener('pointerup', (e) => {
    if (!glide || e.pointerId !== glide.id) return;
    const picked = options[buttons.indexOf(glide.b)].value;
    end();
    if (picked !== value) onPick(picked);
    else place(active());
  });
  const cancel = () => { if (glide) { end(); place(active()); } };
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('lostpointercapture', cancel);

  // Place the highlight once the control is on screen (sizes are known only then).
  // Until then the chosen button paints its own background, so nothing flickers.
  let tries = 0;
  const settle = () => {
    if (!el.isConnected || !active()?.offsetWidth) { if (tries++ < 60) requestAnimationFrame(settle); return; }
    place(active());
    el.classList.add('placed');
    requestAnimationFrame(() => pill.classList.add('ready'));
  };
  requestAnimationFrame(settle);
  const onResize = () => (el.isConnected ? !glide && place(active()) : removeEventListener('resize', onResize));
  addEventListener('resize', onResize);
  /** Show another option as chosen without building the control again (the pill slides there). */
  el.setValue = (v) => {
    value = v;
    buttons.forEach((b, i) => { b.classList.toggle('on', options[i].value === v); b.setAttribute('aria-pressed', String(options[i].value === v)); });
    if (!glide) place(active());
  };
  return el;
}
