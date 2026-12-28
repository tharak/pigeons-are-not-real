# Pigeons Are Not Real

A third-person shooter for the browser where every player is a robot pigeon, disguised among the
ordinary ones on a city rooftop. Carry out secret missions while you act like a pigeon, spot the others at
theirs, and shoot them. Shoot an innocent bird
and you lose points, and the flock runs from you for a few seconds, which shows everyone where you are.

**Play: https://tharak.github.io/pigeons-are-not-real/**

## Play with friends

One player presses **Host a game**. That copies an invite link; send it to your friends, and they
press **Join the game**. Up to 8 can play, and people can come and go during a match.

The match runs in the host's browser and the others connect straight to it, so there is no server
to install or pay for. That means:

- The host keeps the tab open. It can be in the background, behind other tabs and apps.
- When the host leaves, the match ends, but the link stays good: whoever opens it can press **Host it
  yourself** (or **Host it again**, after a reload), and the others join with the same link.
- A friend who loses the connection gets their bird and score back if it returns within half a minute.
- Everyone needs the same version of the game. The page says so when a reload is needed.
- The host needs about 0.25 Mbit/s of upload per friend.
- Some mobile and office networks block direct connections. If a friend cannot get through, try
  another network or let someone else host.
- The players' browsers learn each other's IP addresses, so host for people you know.

[PeerJS](https://peerjs.com)'s free public server introduces the browsers to each other. No game data
goes through it. To use your own, set `MEETING_POINT` in `public/shared/config.js`.

**Play now** starts a practice match against computer opponents instead.

## Run it yourself

```
npm install
npm start          # http://localhost:3000, or set PORT
npm test
npm run site       # the plain website, in site/
```

`.github/workflows/website.yml` publishes the website to GitHub Pages on each push to the default
branch. Any host for static files will do. The game's files go into a folder named after their contents,
so a browser that keeps files for a while never mixes two versions.

`npm start` is more than a file server: for pages it serves, matches run in that Node process instead
of a player's browser. Use it to play on a local network, or for a permanent server on which nobody
has the host's advantages. `MAX_ROOMS` limits the number of matches at once (100 if unset).

## Controls

| | Keyboard and mouse | Touch |
|---|---|---|
| Walk / run | WASD / hold Shift | left thumb / Run |
| Look | mouse | right thumb |
| Laser | hold left click to charge, let go to fire | hold Laser, let go |
| Peck, or eat where there are crumbs (gains a seed) | E or right click | Peck |
| Coo-coo: every pigeon on the roof answers | Q | Coo |
| Hop, and again in the air to clear a shot | Space, twice | Hop, twice |

## Rules

| | |
|---|---|
| Shoot a player | +100 |
| Finish a secret mission | +100, and for 1.4 s everyone sees that you are a robot |
| Shoot an NPC | −50, and NPCs near you flee for 7 s |
| Laser range | 6 m for a quick tap, up to 36 m after holding for 1.5 s |
| Laser speed | 20 m/s: aim ahead of birds on the move, and dodge what comes at you |
| Double hop | 1.7 m high; shots aimed at you on the ground pass below |
| Seeds (its fuel) | one per shot; start with 3, hold 6, eat crumbs for more |
| Match | 4 minutes, highest score wins |
| Respawn | after 3.5 s you take over an NPC already on the roof |

Players' birds are robots, but they look like any other pigeon. The disguise drops while the laser
charges, for a moment after a shot, and for a moment when a mission is done. Then everyone sees steel panels,
red camera eyes and an antenna, and hears a beep. The rest of the time only behaviour gives a player away.
While you charge, a faint line shows the path your shot would take; only you see it.

Each player has one secret mission at a time, which nobody else is told about:

| | |
|---|---|
| Bug something | peck 3 times beside a certain vent, chimney or air conditioner |
| Keep watch | sit still for 5 s on a certain skylight, duct, pallet or planter |
| Follow a bird | stay close to a certain pigeon for 8 s |

Ordinary pigeons peck, perch and tag along too, so any of it can be done without standing out. The next
mission comes 8 s after the last. Computer opponents carry them out as well, and hunt by what they see:
dropped disguises, shots, a fleeing flock, and birds that run or never stop walking.

NPCs walk, run, peck, eat and hop at the same speeds as players, but never shoot. All the numbers are
in `public/shared/config.js`.

## How it is put together

```
public/shared/   the game itself, used by both server and browser
  config.js        every tunable number
  map.js           the solid shapes of the roof
  physics.js       movement, ray casts, the aiming camera
  nav.js, npc.js   pathfinding and the flock's behaviour
  missions.js      what the secret missions ask, and when they are done
  hunter.js        the computer opponent
  game.js          rules: shooting, scoring, spooking, respawning
  room.js          players, match clock, snapshots
public/src/      drawing, sound, controls, HUD, prediction
server/index.js  static files and WebSocket matches, for running your own server
test/            rules, server and lag tests
scripts/         builds the website, and checks a published copy
```

One copy of the game decides everything, in the host's browser or on the server. The others send key
presses and get back positions 15 times a second. Your own bird is predicted locally, and a shot starts
out among the birds as you saw them when you fired, so a normal connection delay does not spoil your
aim. After that moment of catching up it flies in the present, where others can dodge it.
Snapshots mark a bird as a robot only while its disguise is down, and never say whose it is. Your mission
is sent to you alone.
