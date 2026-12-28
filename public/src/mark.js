// Where your secret mission is: on the roof, and as an arrow from where you look.
import { BUG_REACH, TAIL_REACH } from '../shared/config.js';
import { angleDiff, dist2d, yawTo } from '../shared/math.js';

/** { x, y, z: where to mark it, far: metres, turn: clockwise from straight ahead, there: close enough to carry it out } */
export function inSight(task, me, birds, yaw) {
  const o = task.k === 'tail' ? birds.get(task.bird) : null, x = o?.x ?? task.x, z = o?.z ?? task.z, far = dist2d(me.x, me.z, x, z);
  const there = task.k === 'tail' ? far < TAIL_REACH : task.k === 'watch' ? me.y > task.h - 0.1 && far < 6 : far < BUG_REACH + 1.6;
  return { x, y: o ? o.y : task.k === 'watch' ? task.h : 0, z, far, turn: -angleDiff(yaw, yawTo(me.x, me.z, x, z)), there };
}
