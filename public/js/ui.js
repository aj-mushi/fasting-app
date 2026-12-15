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
  el.append(tickLayer);
  /** Small marks on the ring at the given fractions; those at or below `passed` are filled. */
  const ticks = (fracs, passed = 0) => tickLayer.replaceChildren(...fracs.filter((f) => f > 0 && f < 1).map((f) => {
    const a = (f * 360 - 90) * (Math.PI / 180);
    return svg('circle', {
      class: `ring-tick ${f <= passed ? 'passed' : ''}`,
      cx: size / 2 + r * Math.cos(a), cy: size / 2 + r * Math.sin(a), r: stroke * 0.22,
    });
  }));
  return { el, set: (f) => bar.setAttribute('stroke-dashoffset', c * (1 - Math.max(0, Math.min(1, f)))), ticks };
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
      h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '✕')),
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
  document.body.append(dlg);
  dlg.showModal();
  return { close };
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
