import { mark, styles } from './combo.mjs';
// Inline mark for the app header: arms follow the text colour (currentColor).
const s = { ...styles.w48, arms: 'currentColor' };
styles.inl = s;
const body = mark('inl').replace(/url\(#g/g, 'url(#fg-');
const defs = `<defs><linearGradient id="fg-Ring" gradientUnits="userSpaceOnUse" x1="200" y1="210" x2="820" y2="870"><stop offset="0" stop-color="#5eead4"/><stop offset="1" stop-color="#0d9488"/></linearGradient><linearGradient id="fg-Candle" gradientUnits="userSpaceOnUse" x1="0" y1="330" x2="0" y2="770"><stop offset="0" stop-color="#5eead4"/><stop offset="1" stop-color="#0f766e"/></linearGradient><linearGradient id="fg-Flame" gradientUnits="userSpaceOnUse" x1="0" y1="95" x2="0" y2="290"><stop offset="0" stop-color="#ffc46b"/><stop offset="1" stop-color="#ff6a3d"/></linearGradient></defs>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="150 60 730 850" aria-hidden="true">${defs}${body}</svg>`;
console.log(svg.replace(/\s+/g, ' ').replace(/(\d+\.\d{2})\d+/g, '$1'));
