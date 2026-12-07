# Harbour City Strikers

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/nyaa-desu/makefun-soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/nyaa-desu/makefun-soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete five-a-side soccer game that plays offline in a desktop browser from its
own files — no build step, no network request, no assets but code. Harbour City FC
(blue, you) against Northgate Rovers (red) in a two-minute match: kick-off, goals,
a cheering crowd, and a full-time result.

## How to play

Open `game/index.html` in a desktop browser, or serve `game/` with any static server
and open it there. Press Enter or click to kick off.

- **Move** — WASD or arrow keys. You steer the blue player ringed in gold; control
  switches to the team-mate nearest the ball as play moves.
- **Sprint** — hold Shift. Sprinting drains stamina (the bar at bottom right); it
  comes back when you jog.
- **Pass** — X, or left-click: the ball goes to the best team-mate in that direction.
- **Shoot** — hold Space to charge, release to shoot at goal (harder and higher the
  longer you hold), or right-click to shoot at the mouse. A shot rises: watch its
  shadow shrink as it climbs.
- **Pause** — P or Esc.

## The match

Two-minute clock, scoreboard and both goals always on screen. Team-mates hold a
formation and make runs; opponents press the carrier, cover goal-side and tackle.
The keeper holds his line, rushes loose balls and distributes after a catch. A goal
brings confetti, a roaring crowd and a banner; the conceding side kicks off again.
Out of play restarts as a goal kick or a throw-in to the other side. At full time
you get the result, shots, shots on target and possession.

Whistles, kicks and the crowd are all synthesized live with WebAudio — there are
no audio files. `?shot=start|play|goal|end&seed=N` stages a deterministic screenshot
scene of the real match played forward by the autopilot.

## Layout

- `game/index.html` — the page.
- `game/src/config.js` — tuning, pitch, teams, palette.
- `game/src/random.js` — seeded random (mulberry32).
- `game/src/input.js` — keyboard and mouse.
- `game/src/world.js` — rules: physics, possession, passing, shooting, goals, clock.
- `game/src/ai.js` — team play, pressing, keeper, and the autopilot.
- `game/src/render.js` — pitch, stands, crowd, players, ball, HUD and screens.
- `game/src/audio.js` — synthesized whistle, kicks, cheers and crowd bed.
- `game/src/shots.js` — deterministic screenshot scenes.
- `game/src/main.js` — boot, the fixed-step loop and screen flow.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output`
  and writes `/output/dossier.json` with the vendored make.fun library.
- `screenshots/` — four renders of the game itself, the first the cover.

MIT licensed. Built for the make.fun best-soccer-game bounty.
