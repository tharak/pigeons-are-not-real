// Everything drawn over the picture. Names come from other people, so they only
// ever go in as text.
import { HOPS, LAPS, MAX_SEEDS, NPC_KILL_POINTS, PLAYER_KILL_POINTS, RELOAD_TIME, STARE_TIME } from '../shared/config.js';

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

const secs = (t) => `${Math.max(0, Math.ceil(t))} s`;
/** What to do, and how far you are with it once you are there. */
const MISSIONS = {
  hop: { what: `Hop ${HOPS} times on the red X`, how: (m) => `${m.have} of ${HOPS} hops` },
  lap: { what: `Walk ${LAPS} circles around the satellite dish`, how: (m) => `${Math.min(LAPS, m.have).toFixed(1)} of ${LAPS} circles` },
  stare: { what: `Stand still at the fuse box for ${STARE_TIME} s`, how: (m) => (m.have ? `${secs(m.need - m.have)} more` : 'Stand still') },
  dash: { what: 'Fetch the memory stick at the blue toolbox', how: () => '' },
};

export class Hud {
  constructor() {
    this.tableKey = '';
    $('seeds').append(...Array.from({ length: MAX_SEEDS }, () => el('i')));
  }

  show(on) { $('hud').hidden = !on; }

  frame({ snap, you, seeds, nearFood, cool, aiming, reach, tip, way }) {
    const { me, phase, time } = snap;
    const left = Math.ceil(time);
    text($('clock'), phase === 'waiting' ? '\u2014' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    $('clock').classList.toggle('late', phase === 'playing' && left <= 20);

    [...$('seeds').children].forEach((s, i) => s.classList.toggle('on', i < seeds));
    $('cross').classList.toggle('empty', seeds === 0);
    $('cross').classList.toggle('aim', aiming);
    $('cross').classList.toggle('cool', cool > 0);
    $('cross').style.setProperty('--load', (1 - cool / RELOAD_TIME).toFixed(3));
    $('cross').classList.toggle('reach', reach);
    $('cross').hidden = $('seeds').hidden = !me.id;

    const spook = me.spook > 0 && !!me.id;
    $('spook').hidden = !spook;
    if (spook) text($('spookT'), String(Math.ceil(me.spook)));

    text($('hint'), !me.id ? '' : tip || (cool > 0 && aiming ? 'Reloading\u2026' : seeds === 0 && !nearFood ? 'Out of seeds. Find crumbs and peck at them.' : nearFood && seeds < MAX_SEEDS ? 'Crumbs in reach: peck to gain a seed.' : ''));

    const m = me.mission;
    $('mission').hidden = !me.id || phase === 'over';
    if (m) {
      const running = m.k === 'dash' && m.have > 0;
      text($('missionWhat'), running ? 'Run it to the other toolbox!' : MISSIONS[m.k].what);
      text($('missionHow'), !way ? '' : way.there ? MISSIONS[m.k].how(m) : `${Math.round(way.far)} m away`);
      text($('missionT'), secs(running ? m.run : m.t));
      $('missionT').classList.toggle('late', running || m.t < 10);
    } else { text($('missionWhat'), 'Act like a pigeon'); text($('missionHow'), 'Your next mission is on its way'); }
    $('missionT').hidden = !m;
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

  mission({ done, points }) {
    const f = el('div', done ? 'pop good' : 'pop bad');
    f.append(el('b', '', points ? signed(points) : done ? 'Done' : 'Too late'), el('span', '', done ? 'Mission complete' : 'You ran out of time for your mission'));
    $('pops').replaceChildren(f);
    setTimeout(() => f.remove(), 1800);
  }

  clear() {
    this.tableKey = '';
    for (const id of ['feed', 'pops', 'table']) $(id).replaceChildren();
    for (const id of ['over', 'dead', 'spook', 'wait']) $(id).hidden = true;
  }
}
