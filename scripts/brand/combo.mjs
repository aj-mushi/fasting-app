// Candle F inside a flame ring. The candle's flame sits in the ring's gap.
const C = { x: 512, y: 540, r: 330 };
const deg = Math.PI / 180;
const stemX = 440;                                   // candle centre line
const gapAt = Math.asin((stemX - C.x) / C.r) / deg;  // degrees from top (negative = left)
const ringTopY = C.y - C.r * Math.cos(gapAt * deg);
const flamePath = (cx, by, h, w) => `M${cx} ${by-h} C ${cx+w*1.05} ${by-h*0.55}, ${cx+w} ${by}, ${cx} ${by} C ${cx-w} ${by}, ${cx-w*1.05} ${by-h*0.55}, ${cx} ${by-h} Z`;
export const styles = {
  premium: { name: 'Premium dark', bg: ['#123433', '#050c0d'], radial: true, ring: 'url(#gRing)', ringStops: ['#5eead4', '#0d9488'], ringW: 46,
    candle: 'url(#gCandle)', candleStops: ['#5eead4', '#0f766e'], arms: '#e9fbf7', flame: ['#ffc46b', '#ff6a3d'], inner: '#fff1c9' },
  minimal: { name: 'Minimal light', bg: ['#ffffff', '#eef6f4'], ring: '#0d9488', ringW: 34, candle: '#0d9488', arms: '#0b3b38', flame: ['#ff7a3d', '#ff7a3d'], inner: '#ffc069' },
  bold: { name: 'Bold teal', bg: ['#19c2ad', '#0b7a70'], ring: '#ffffff', ringW: 50, candle: '#ffffff', arms: '#ffffff', flame: ['#ffd27a', '#ff6a3d'], inner: '#fff4d6' },
  line: { name: 'Monoline', bg: ['#0e1f21', '#081113'], line: true, ring: '#e9fbf7', ringW: 30, candle: '#e9fbf7', arms: '#e9fbf7', flame: ['#ffc46b', '#ff6a3d'], inner: '#fff1c9' },
  gold: { name: 'Gold luxe', bg: ['#1c1a16', '#080807'], radial: true, ring: 'url(#gRing)', ringStops: ['#f6dc9c', '#b0823a'], ringW: 40,
    candle: 'url(#gCandle)', candleStops: ['#f6dc9c', '#a87a34'], arms: '#f5efe2', flame: ['#ffd27a', '#ff7a2e'], inner: '#fff6dc' },
  progress: { name: 'Timer ring', bg: ['#123433', '#050c0d'], radial: true, ring: 'url(#gRing)', ringStops: ['#ffb347', '#14b8a6'], ringW: 46, progress: 0.68, track: '#1d3d3c',
    candle: '#e9fbf7', arms: '#e9fbf7', flame: ['#ffc46b', '#ff6a3d'], inner: '#fff1c9' },
};
function defs(s) {
  return `<defs>
  ${s.radial ? `<radialGradient id="gBg" cx="35%" cy="25%" r="90%"><stop offset="0" stop-color="${s.bg[0]}"/><stop offset="1" stop-color="${s.bg[1]}"/></radialGradient>`
             : `<linearGradient id="gBg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${s.bg[0]}"/><stop offset="1" stop-color="${s.bg[1]}"/></linearGradient>`}
  ${s.ringStops ? `<linearGradient id="gRing" gradientUnits="userSpaceOnUse" x1="200" y1="210" x2="820" y2="870"><stop offset="0" stop-color="${s.ringStops[0]}"/><stop offset="1" stop-color="${s.ringStops[1]}"/></linearGradient>` : ''}
  ${s.candleStops ? `<linearGradient id="gCandle" gradientUnits="userSpaceOnUse" x1="0" y1="330" x2="0" y2="770"><stop offset="0" stop-color="${s.candleStops[0]}"/><stop offset="1" stop-color="${s.candleStops[1]}"/></linearGradient>` : ''}
  <linearGradient id="gFlame" gradientUnits="userSpaceOnUse" x1="0" y1="95" x2="0" y2="290"><stop offset="0" stop-color="${s.flame[0]}"/><stop offset="1" stop-color="${s.flame[1]}"/></linearGradient>
  </defs>`;
}
function ring(s) {
  const circ = 2 * Math.PI * C.r, gapDeg = 46, gap = circ * gapDeg / 360;
  const start = -90 + gapAt + gapDeg / 2;             // svg angle where the arc begins (clockwise)
  const base = `cx="${C.x}" cy="${C.y}" r="${C.r}" fill="none" stroke-width="${s.ringW}" stroke-linecap="round" transform="rotate(${start} ${C.x} ${C.y})"`;
  if (s.progress) {
    const arc = circ - gap;
    return `<circle ${base} stroke="${s.track}" stroke-dasharray="${arc} ${gap}"/>
            <circle ${base} stroke="${s.ring}" stroke-dasharray="${arc * s.progress} ${circ}"/>`;
  }
  return `<circle ${base} stroke="${s.ring}" stroke-dasharray="${circ - gap} ${gap}"/>`;
}
function candleF(s) {
  const top = 335, bot = 770, sw = s.sw || 74, L = stemX - sw / 2, R = stemX + sw / 2;
  const a = s.arms;
  if (s.line) {
    const w = 28;
    return `<g fill="none" stroke="${a}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">
      <path d="M${L+14} ${bot} V${top} H${R-14} V${bot} Z"/>
      <path d="M${R} 420 H615"/><path d="M615 400 Q615 392 625 392 H640 V448 H625 Q615 448 615 440 Z"/>
      <path d="M${R} 560 H595"/><path d="M595 542 H722 Q756 548 748 572 Q745 578 735 578 H595 Z"/>
    </g><g stroke="${a}" stroke-width="11" stroke-linecap="round">${[392,410.5,429.5,448].map(y=>`<path d="M640 ${y} H740"/>`).join('')}
    </g>
    <path d="M${stemX} ${top-10} V${ringTopY+52}" stroke="${a}" stroke-width="10" stroke-linecap="round"/>`;
  }
  if (s.refined) {
    const H = (x1, x2, y, h1, h2) => `M${x1} ${y-h1/2} L${x2} ${y-h2/2} A${h2/2} ${h2/2} 0 0 1 ${x2} ${y+h2/2} L${x1} ${y+h1/2} A${h1/2} ${h1/2} 0 0 1 ${x1} ${y-h1/2} Z`;
    const fy = 419, ky = 561;
    const fork = `<path d="${H(R-4, 604, fy, 32, 18)}" fill="${a}"/>
      <path d="M598 ${fy-9} C 622 ${fy-9}, 628 ${fy-36}, 652 ${fy-36} H662 V${fy+36} H652 C 628 ${fy+36}, 622 ${fy+9}, 598 ${fy+9} Z" fill="${a}"/>
      ${[-35, -16.3, 2.3, 21].map(o => `<rect x="650" y="${fy+o-1}" width="98" height="16" rx="8" fill="${a}"/>`).join('')}`;
    const knife = `<path d="${H(R-4, 592, ky, 32, 27)}" fill="${a}"/>
      <rect x="588" y="${ky-19}" width="10" height="38" rx="4" fill="${a}"/>
      <path d="M596 ${ky-18} H690 C 737 ${ky-18}, 766 ${ky-5}, 766 ${ky+8} C 766 ${ky+16}, 759 ${ky+19}, 748 ${ky+19} H596 Z" fill="${a}"/>`;
    return `<rect x="${L}" y="${top}" width="${sw}" height="${bot-top}" rx="${Math.min(14, sw/4)}" fill="${s.candle}"/>
    <path d="M${stemX} ${top+2} V${ringTopY+52}" stroke="${a}" stroke-width="8" stroke-linecap="round" opacity=".85"/>${fork}${knife}`;
  }
  return `<rect x="${L}" y="${top}" width="${sw}" height="${bot-top}" rx="14" fill="${s.candle}"/>
    <path d="M${stemX} ${top+2} V${ringTopY+52}" stroke="${s === styles.bold ? '#0b5e56' : a}" stroke-width="9" stroke-linecap="round" opacity=".85"/>
    <rect x="${R-6}" y="402" width="150" height="34" rx="17" fill="${a}"/>
    <rect x="606" y="386" width="46" height="66" rx="20" fill="${a}"/>
    ${[386, 404.5, 423, 441.5].map(y => `<rect x="636" y="${y}" width="110" height="10.5" rx="5.25" fill="${a}"/>`).join('')}
    <rect x="${R-6}" y="544" width="130" height="34" rx="17" fill="${a}"/>
    <path d="M582 532 H724 Q768 538 758 574 Q754 586 738 586 H582 Z" fill="${a}"/>`;
}
function flame(s) {
  const by = ringTopY + 58, h = 205;
  return `<path d="${flamePath(stemX, by, h, 66)}" fill="url(#gFlame)"/>
          <path d="${flamePath(stemX, by - 8, h * 0.5, 34)}" fill="${s.inner}"/>`;
}
styles.w58 = { ...styles.premium, name: 'Candle 58', sw: 58, refined: true };
styles.w48 = { ...styles.premium, name: 'Candle 48', sw: 48, refined: true };
styles.w40 = { ...styles.premium, name: 'Candle 40', sw: 40, refined: true };
export const mark = (k) => { const s = styles[k]; return `${ring(s)}${candleF(s)}${flame(s)}`; };
export const icon = (k) => { const s = styles[k]; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${defs(s)}<rect width="1024" height="1024" fill="url(#gBg)"/><g transform="translate(512 512) scale(.84) translate(-512 -482)">${mark(k)}</g></svg>`; };
export const markSvg = (k) => { const s = styles[k]; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="150 60 730 850">${defs(s)}<g transform="translate(0 0)">${mark(k)}</g></svg>`; };
