// Everything drawn over the picture. Names come from other people, so they only
// ever go in as text.
import { PLACE_NAMES } from '../shared/missions.js';
import { MAX_SEEDS, NPC_KILL_POINTS, PLAYER_KILL_POINTS } from '../shared/config.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0');
const plain = (n) => (n < 0 ? `\u2212${-n}` : `${n}`);
const text = (e, s) => { if (e.textContent !== s) e.textContent = s; };

export class Hud {
  constructor() {
    this.tableKey = '';
    $('seeds').append(...Array.from({ length: MAX_SEEDS }, () => el('i')));
  }

  show(on) { $('hud').hidden = !on; }

  frame({ snap, you, seeds, nearFood, cool, charge, reach, short, way }) {
    const { me, phase, time } = snap;
    const left = Math.ceil(time);
    text($('clock'), phase === 'waiting' ? '\u2014' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    $('clock').classList.toggle('late', phase === 'playing' && left <= 20);

    [...$('seeds').children].forEach((s, i) => s.classList.toggle('on', i < seeds));
    $('cross').classList.toggle('empty', seeds === 0);
    $('cross').classList.toggle('cool', cool > 0);
    $('cross').classList.toggle('reach', reach);
    $('cross').style.setProperty('--charge', charge.toFixed(2));
    $('cross').hidden = $('seeds').hidden = !me.id;

    const spook = me.spook > 0 && !!me.id;
    $('spook').hidden = !spook;
    if (spook) text($('spookT'), String(Math.ceil(me.spook)));

    text($('hint'), !me.id ? '' : short ? 'Out of range. Hold longer to reach farther.' : seeds === 0 && !nearFood ? 'Out of seeds. Find crumbs and peck at them.' : nearFood && seeds < MAX_SEEDS ? 'Crumbs in reach: peck to gain a seed.' : '');

    const m = me.mission;
    $('mission').hidden = !me.id || phase === 'over';
    if (m) {
      const what = { bug: `Bug the ${PLACE_NAMES[m.at]}: peck beside it`, watch: `Keep watch: sit still on the ${PLACE_NAMES[m.at]}`, tail: 'Follow the marked pigeon' }[m.k];
      text($('missionWhat'), what);
      text($('missionHow'), way ? (way.there ? (m.k === 'bug' ? `${m.have} of ${m.need} pecks` : `${Math.max(0, Math.ceil(m.need - m.have))} s more`) : `${Math.round(way.far)} m`) : '');
    } else { text($('missionWhat'), 'Act like a pigeon'); text($('missionHow'), 'Your next mission is on its way'); }
    $('missionWay').hidden = !m || !way || way.there;
    if (way) $('missionWay').style.transform = `rotate(${way.turn.toFixed(2)}rad)`;
    $('missionBar').style.transform = `scaleX(${m ? Math.min(1, m.have / m.need).toFixed(3) : 0})`;

    $('dead').hidden = !!me.id || phase === 'over';
    if (!me.id) {
      text($('deadBy'), `${me.killedBy} saw through you`);
      text($('deadT'), `Finding you a new pigeon\u2026 ${Math.ceil(me.respawn)}`);
    }

    const key = JSON.stringify([snap.table, phase]);
    if (key === this.tableKey) return;
    this.tableKey = key;
    $('table').replaceChildren(...snap.table.map(([id, name, score]) => {
      const row = el('li', id === you ? 'you' : '');
      row.append(el('span', '', name), el('b', '', plain(score)));
      return row;
    }));
    $('over').hidden = phase !== 'over';
    if (phase === 'over') this.results(snap.table, you);
  }

  results(table, you) {
    const top = table[0][2], winners = table.filter((r) => r[2] === top);
    const mine = winners.some((r) => r[0] === you);
    text($('overTitle'), winners.length > 1 ? 'A tie on the tiles' : mine ? 'You rule the roost' : `${winners[0][1]} rules the roost`);
    $('overRows').replaceChildren(...table.map(([id, name, score, kills, innocents, missions]) => {
      const tr = el('tr', id === you ? 'you' : '');
      tr.append(el('td', '', name), el('td', '', String(missions)), el('td', '', String(kills)), el('td', '', String(innocents)), el('td', '', plain(score)));
      return tr;
    }));
  }

  /** The card at the top while there is nobody to play with yet. */
  waiting(title, note = '') {
    $('wait').hidden = !title;
    text($('waitTitle'), title);
    text($('waitText'), note);
  }

  feed(names, e, you) {
    const row = el('li', e.by === you || e.victim === you ? 'you' : '');
    row.append(el('b', '', names.get(e.by) || 'Someone'));
    if (e.victim) row.append(' shot ', el('b', '', names.get(e.victim) || 'someone'));
    else row.append(' shot an innocent pigeon');
    $('feed').append(row);
    while ($('feed').children.length > 5) $('feed').firstChild.remove();
    setTimeout(() => row.remove(), 6000);
  }

  score(points, victim) {
    const f = el('div', victim ? 'pop good' : 'pop bad');
    const p = points || (victim ? PLAYER_KILL_POINTS : NPC_KILL_POINTS);
    f.append(el('b', '', points ? signed(p) : victim ? 'Got one' : 'Oops'), el('span', '', victim ? 'That was no pigeon' : 'That was just a pigeon'));
    $('pops').replaceChildren(f);
    setTimeout(() => f.remove(), 1800);
  }

  done(points) {
    const f = el('div', 'pop good');
    f.append(el('b', '', points ? signed(points) : 'Done'), el('span', '', 'Mission complete. Your disguise slipped!'));
    $('pops').replaceChildren(f);
    setTimeout(() => f.remove(), 1800);
  }

  clear() {
    this.tableKey = '';
    for (const id of ['feed', 'pops', 'table']) $(id).replaceChildren();
    for (const id of ['over', 'dead', 'spook', 'wait']) $(id).hidden = true;
  }
}
