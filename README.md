# Pigeons Are Not Real

A third-person shooter for the browser where every player is a robot pigeon that looks like all the
ordinary ones on a city rooftop. Secret missions make you do what no pigeon would, so be quick about yours,
spot the others at theirs, and shoot them with your musket. Shoot an innocent bird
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
| Take out the musket and aim | hold right click, or F | Aim, and Lower to put it away |
| Fire | left click while aiming | Fire |
| Peck, or eat where there are crumbs (gains a seed) | E | Peck |
| Coo-coo: every pigeon on the roof answers | Q | Coo |
| Hop, and again in the air to clear a shot | Space, twice | Hop, twice |

## Rules

| | |
|---|---|
| Shoot a player | +100 |
| Finish a secret mission | +100 |
| Run out of time for one | −50 |
| Shoot an NPC | −50, and NPCs near you flee for 7 s |
| Musket | out only while you aim, and for 0.6 s after a shot, for everyone to see |
| Reloading | 4 s after each shot |
| Noise and smoke | birds within 10 m run from the bang for 1.5 s, and a cloud hangs over the place |
| Range and speed | 36 m at 20 m/s: aim ahead of birds on the move, and dodge what comes at you |
| Double hop | 1.7 m high; shots aimed at you on the ground pass below |
| Seeds (what it fires) | one per shot; start with 3, hold 6, eat crumbs for more |
| Match | 4 minutes, highest score wins |
| Respawn | after 3.5 s you take over an NPC already on the roof |

Players' birds look exactly like the others. Only a musket or odd behaviour gives a player away, and a
player who is shot turns out to be a robot. While you aim you face where you look and walk slowly, and a
faint line shows the path your shot would take; only you see it.

Every pigeon wears a hat. Choose yours in the menu: you take over birds that already wear it, and at least a few
others always do. NPCs wear any of the nine. If you always play in the same hat, your friends will know which birds
to watch; **Any hat** gives you a different one each time.

Each player has one secret mission at a time, at one of a few places that everyone can see on the roof. A
yellow ring and an arrow show you yours; nobody else is told about it:

| | |
|---|---|
| Red X (3 on the floor) | hop on it 6 times |
| Satellite dish (3) | walk 2 circles around it |
| Fuse box (4 on walls) | stand still in front of it for 6 s, without a break |
| Blue toolboxes (4) | fetch a memory stick at one and run it to another before it wipes itself; walking is too slow |

Ordinary pigeons hardly ever do any of that, so someone who watches those places will find you. There are
40 s for each mission, and the next one comes 8 s after it. Computer opponents carry them out as well, and hunt
by what they see: muskets, a fleeing flock, birds that run or never stop walking, and birds at work on a mission.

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
Snapshots never say which birds are players: a musket shows, but not whose it is. Your mission
is sent to you alone.
