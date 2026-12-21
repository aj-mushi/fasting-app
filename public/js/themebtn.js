// Quick theme button, just left of the bell. Each press moves on to the next look:
// Dark -> Dim -> Light -> System -> Dark. Its icon plays a short animation for the one now on:
// a moon swinging in under twinkling stars (Dark), a sun setting behind the horizon (Dim),
// a sun spinning its rays out (Light), and a half-and-half disc turning over (System).
import { h, toast } from './ui.js';
import * as native from './native.js';

const ORDER = ['dark', 'dim', 'light', 'system'];
const LABEL = { dark: 'Dark', dim: 'Dim', light: 'Light', system: 'Match system' };

const ICONS = {
  dark: `<g class="ti ti-dark">
      <path class="moon" d="M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.2 6.2 0 0 0 10.1 10.1z"/>
      <path class="star s1" d="M17.5 3.2v2.6M16.2 4.5h2.6"/>
      <path class="star s2" d="M21 8.6v1.8M20.1 9.5h1.8"/>
    </g>`,
  dim: `<g class="ti ti-dim">
      <clipPath id="tb-horizon"><rect x="0" y="0" width="24" height="16"/></clipPath>
      <g class="sinking" clip-path="url(#tb-horizon)"><circle cx="12" cy="16" r="5"/>
        <path class="rays" d="M12 7.5v1.6M5.6 10.4l1.1 1.1M18.4 10.4l-1.1 1.1"/></g>
      <path d="M3 16h18M7 19.5h10"/>
    </g>`,
  light: `<g class="ti ti-light">
      <circle cx="12" cy="12" r="4.2"/>
      <path class="rays" d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>
    </g>`,
  system: `<g class="ti ti-system">
      <circle cx="12" cy="12" r="8.2"/>
      <path class="half" d="M12 3.8a8.2 8.2 0 0 1 0 16.4z" fill="currentColor"/>
    </g>`,
};

export function themeButton() {
  const theme = window.appTheme;
  const btn = h('button', { class: 'top-btn theme-btn', type: 'button' });
  const draw = (animate) => {
    const c = theme.get();
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[c]}</svg>`;
    btn.setAttribute('aria-label', `Theme: ${LABEL[c]}. Tap to change.`);
    btn.dataset.theme = c;
    if (animate) { btn.classList.remove('play'); void btn.offsetWidth; btn.classList.add('play'); }
  };
  btn.addEventListener('click', () => {
    const next = ORDER[(ORDER.indexOf(theme.get()) + 1) % ORDER.length];
    theme.set(next);
    native.send({ type: 'haptic' });
    toast(`Theme: ${LABEL[next]}`, { ms: 1400 });
  });
  addEventListener('themechange', () => draw(true));
  draw(false);
  return btn;
}
