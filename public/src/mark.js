// Where your secret mission is: on the roof, and as an arrow from where you look.
import { angleDiff, dist2d, yawTo } from '../shared/math.js';

/** { x, y, z: where to mark it, far: metres, turn: clockwise from straight ahead, there: close enough to carry it out, by the rules themselves } */
export function inSight(task, me, birds, yaw) {
  const o = task.k === 'tail' ? birds.get(task.bird) : null, x = o?.x ?? task.x, z = o?.z ?? task.z;
  return { x, y: o ? o.y : task.k === 'watch' ? task.h : 0, z, far: dist2d(me.x, me.z, x, z), turn: -angleDiff(yaw, yawTo(me.x, me.z, x, z)), there: task.there };
}
