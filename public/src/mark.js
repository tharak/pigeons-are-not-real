// Where your secret mission is: on the roof, and as an arrow from where you look.
import { angleDiff, dist2d, yawTo } from '../shared/math.js';

/** { far: metres, turn: clockwise from straight ahead, there: close enough to carry it out, by the rules themselves } */
export const inSight = ({ x, z, there }, me, yaw) => ({ far: dist2d(me.x, me.z, x, z), turn: -angleDiff(yaw, yawTo(me.x, me.z, x, z)), there });
