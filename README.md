# Stool Pigeon

A third-person shooter for the browser where every player is a pigeon, hidden in a flock of
ordinary ones on a city rooftop. Find the other players and shoot them. Shoot an innocent bird
and you lose points, and the flock runs from you for a few seconds, which shows everyone where you are.

## Run it

```
npm install
npm start          # http://localhost:3000, or set PORT
npm test
```

- **Play now** starts a practice match against computer opponents. It runs entirely in the browser.
- **Play with friends** joins a room by code (up to 8 players). The page address becomes an invite
  link. A match starts when two players are on the roof.

## Host it

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/tharak/pigeon)

`render.yaml` sets up a free Render service in Virginia, the closest region to Brazil. A free
service sleeps after 15 minutes without players and takes about a minute to wake. The game sends
about 18 MB per player and hour, and the first page load is about half a megabyte.

Any other host works if it runs **one** long-lived Node process and allows WebSockets. Rooms live in
that process's memory, so do not scale it to several instances, and a restart ends the matches in
progress. `PORT` sets the port and `MAX_ROOMS` the number of rooms (100 if unset).

## Controls

| | Keyboard and mouse | Touch |
|---|---|---|
| Walk / run | WASD / hold Shift | left thumb / Run |
| Look, shoot | mouse, left click | right thumb, Shoot |
| Peck | Q or right click | Peck |
| Eat (reloads one seed) | E, next to crumbs | Eat |
| Hop | Space | Hop |

## Rules

| | |
|---|---|
| Shoot a player | +100 |
| Shoot an NPC | −50, and NPCs near you flee for 7 s |
| Seeds (ammo) | start with 3, hold 6, eat crumbs for more |
| Match | 4 minutes, highest score wins |
| Respawn | after 3.5 s you take over an NPC already on the roof |

NPCs walk, run, peck, eat and hop at the same speeds as players and use the same animations.
They never shoot. All the numbers are in `public/shared/config.js`.

## How it is put together

```
public/shared/   the game itself, used by both server and browser
  config.js        every tunable number
  map.js           the solid shapes of the roof
  physics.js       movement, ray casts, the aiming camera
  nav.js, npc.js   pathfinding and the flock's behaviour
  hunter.js        the computer opponent
  game.js          rules: shooting, scoring, spooking, respawning
  room.js          players, match clock, snapshots
public/src/      drawing, sound, controls, HUD, prediction
server/index.js  static files and WebSocket rooms
test/            rules, server and lag tests
render.yaml      hosting on Render
```

The server decides everything: browsers send key presses and get back positions 15 times a second.
Your own bird is predicted locally, and shots are checked against what you saw when you fired.
Snapshots never say which birds are players, so a modified client cannot simply highlight them.
