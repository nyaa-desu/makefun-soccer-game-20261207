// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real rules
// forward from a fresh world for a fixed stretch, steered by the autopilot, so the frame is
// what a short game really looks like and the same seed always gives the same frame. The
// goal scene plays until a goal actually happens, then catches the celebration mid-flight;
// the end scene plays a whole two-minute match to the final whistle.

import { STEP } from './config.js';
import { EVENT_FULLTIME, EVENT_GOAL, PHASE_FULLTIME, PHASE_PLAY } from './world.js';
import { autopilotControl, updateTeamAI } from './ai.js';
import { SCREEN_GOAL, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 22;
const GOAL_LIMIT_SECONDS = 240;
const END_LIMIT_SECONDS = 400;
const GOAL_HOLD_SECONDS = 1.4;

/** The home outfield player nearest the ball: the one the human would be steering. */
function pickControlled(world) {
  const ball = world.state.ball;
  let best = null;
  let bestD = Infinity;
  for (const player of world.state.players) {
    if (player.team !== 0 || player.role === 'gk') continue;
    const d = Math.hypot(player.x - ball.x, player.y - ball.y);
    if (d < bestD) {
      bestD = d;
      best = player;
    }
  }
  return best;
}

/** One fixed step of a real match, with the autopilot on the human's slot. */
function simulateStep(world) {
  const controlled = pickControlled(world);
  const control = autopilotControl(world, controlled);
  updateTeamAI(world, controlled);
  return world.step(STEP, control, controlled);
}

function simulateSeconds(world, seconds) {
  let events = 0;
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) events |= simulateStep(world);
  return events;
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is start) and
 * return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset(0);
  if (name === 'play') {
    simulateSeconds(world, PLAY_SECONDS);
    // Never catch the frame mid-celebration or mid-kick-off: play on to live action.
    let guard = 0;
    while (world.state.phase !== PHASE_PLAY && guard < 16) {
      simulateSeconds(world, 0.5);
      guard += 1;
    }
    simulateSeconds(world, 3);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    const steps = Math.round(GOAL_LIMIT_SECONDS / STEP);
    let scored = false;
    for (let index = 0; index < steps && !scored; index += 1) {
      if (simulateStep(world) & EVENT_GOAL) scored = true;
    }
    if (scored) simulateSeconds(world, GOAL_HOLD_SECONDS);
    return { screen: scored ? SCREEN_GOAL : SCREEN_PLAY };
  }
  if (name === 'end') {
    const steps = Math.round(END_LIMIT_SECONDS / STEP);
    for (let index = 0; index < steps; index += 1) {
      const events = simulateStep(world);
      if (events & EVENT_FULLTIME) break;
      if (world.state.phase === PHASE_FULLTIME) break;
    }
    return { screen: SCREEN_OVER };
  }
  // A short, calm opening: one second of kick-off, one of play — no goal can happen yet.
  simulateSeconds(world, 2);
  return { screen: SCREEN_TITLE };
}
