import { h, icon } from '../ui.js';
import * as food from './food.js';
import * as water from './water.js';
import * as weight from './weight.js';

// One tab for everything you log: food, water and weight, switched with the control at the top.
// Opens on the part in the address (#/log?tab=water), or the last one used.
export const title = 'Log';

const PARTS = { food, water, weight };
let last = 'food';

export async function render(root) {
  const asked = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab');
  const part = PARTS[asked] ? asked : last;
  last = part;
  root.append(
    h('div', { class: 'seg wide log-seg' }, Object.keys(PARTS).map((k) =>
      h('a', { href: `#/log?tab=${k}`, class: `${k === part ? 'on' : ''} ${k}` }, icon(k, 'seg-ico'), PARTS[k].title))),
  );
  return PARTS[part].render(root);
}
