// Every tunable number of the game lives here. The server and the browser
// both import this file, so a change applies to both at once.

// The website build puts a fingerprint of the game's files here. Two browsers can only
// share a match when both run the same version.
export const VERSION = 'dev';

export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
export const SNAPSHOT_EVERY = 2; // ticks between two snapshots (15 per second)

// --- the roof
export const ROOF_X = 28; // half width
export const ROOF_Z = 20; // half depth

// --- how a pigeon moves (players and NPCs share all of this)
export const RADIUS = 0.35;
export const HEIGHT = 0.9;
export const WALK_SPEED = 2.3;
export const RUN_SPEED = 5;
export const ACCEL = 18;
export const TURN_RATE = 9;
export const GRAVITY = 18;
export const JUMP_SPEED = 5.4; // about 0.7 high: enough for ducts and pallets only
// The second hop, in the air. Shots aimed at a bird on the ground pass at most 1 m up;
// this gets even a hasty double tap over that for 0.4 s, and a well-timed one 1.7 high.
export const AIR_JUMP_SPEED = 6.4;
export const PECK_TIME = 0.55;
export const EAT_TIME = 1.5;

// --- the musket: out only while its owner aims, for everyone to see
export const AIM_SPEED = 1.2; // walking with it
export const RELOAD_TIME = 4;
export const SHOT_PLANT = 0.6; // seconds a shooter stands still, musket out, however quickly they put it away
export const MUSKET_RANGE = 36;
export const BANG_RADIUS = 10; // birds this close run from the noise
export const BANG_TIME = 1.5; // for so many seconds
// Metres per second. A walker 10 m away gets 1.1 m further meanwhile. Much faster than
// this, and connection delays leave the target of an online shot no time to dodge.
export const BALL_SPEED = 20;
export const BALL_RADIUS = 0.1;
export const AIM_RANGE = 60; // how far away the crosshair can be on something
export const START_SEEDS = 3;
export const MAX_SEEDS = 6;
export const MAX_REWIND_TICKS = 12; // the most connection delay that a shooter is compensated for

// --- points and penalties
export const PLAYER_KILL_POINTS = 100;
export const NPC_KILL_POINTS = -50;
export const MISSION_POINTS = 100; // for a secret mission, as much as for a player
export const LATE_POINTS = -50; // for one that was not done in time
export const SPOOK_TIME = 7; // seconds the flock flees from someone who shot an NPC
export const SPOOK_RADIUS = 13;

// --- secret missions, see missions.js
export const MISSION_TIME = 40; // seconds to do one: hiding for the whole match does not pay
export const MISSION_PAUSE = 8; // seconds from one to the next
export const HOPS = 6; // on a red X, within
export const X_REACH = 1.2;
export const LAPS = 2; // around a satellite dish, within
export const LAP_REACH = 3;
export const STARE_TIME = 6; // seconds of standing still, without a break, at a fuse box, within
export const FUSE_REACH = 1.2;
export const TOOL_REACH = 1.1; // from the side of a toolbox
// From one toolbox to the other: this much slower than running there in a straight line, and a moment
// to turn around. Walking takes twice as long as running, so there is no way to stroll.
export const DASH_SLACK = 1.45;
export const DASH_TURN = 1.2;

// --- the flock and its food
export const NPC_COUNT = 36;
export const FOOD_PILES = 5;
export const FOOD_REACH = 1.5;
export const COO_PAUSE = 3; // seconds before the flock can be set off cooing again

// --- a match
export const MATCH_TIME = 240;
export const RESULTS_TIME = 12;
export const RESPAWN_TIME = 3.5;
export const MAX_PLAYERS = 8;

// --- what a pigeon is doing
export const ACT_NONE = 0;
export const ACT_PECK = 1;
export const ACT_EAT = 2;

// --- what others can see of it (sent in snapshots)
export const S_IDLE = 0;
export const S_WALK = 1;
export const S_RUN = 2;
export const S_PECK = 3;
export const S_EAT = 4;
export const S_AIR = 5;
export const S_FLY = 6;
export const S_AIM = 7; // musket out

export const LOOKS = 7; // plumage variants
// Everybody wears one: a bare head would stand out. The shapes are in src/hats.js, in the same order.
export const HATS = ['Top hat', 'Party hat', 'Cowboy hat', 'Bobble hat', 'Cap', 'Crown', 'Chef\u2019s hat', 'Viking helmet', 'Tinfoil hat'];

// --- hosting from a browser
// Where the host's and a friend's browser find each other before they connect
// directly. {} is PeerJS's free public server; see peerjs.com for running your own.
export const MEETING_POINT = {};
