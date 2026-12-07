// Team intelligence: where each player runs, when the carrier passes or shoots, when the
// keeper comes off his line. The same carrier decisions drive the autopilot that plays the
// human's slot in the screenshot scenes, so a staged scene is a real match played forward.

import { FORMATION, GOAL, PITCH, PITCH_CENTRE, PLAYER, TEAMS } from './config.js';
import { goalOf, ownGoalOf } from './world.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function nearestOpponent(world, player) {
  let best = null;
  let bestD = Infinity;
  for (const opp of world.state.players) {
    if (opp.team === player.team) continue;
    const d = dist(opp.x, opp.y, player.x, player.y);
    if (d < bestD) {
      bestD = d;
      best = opp;
    }
  }
  return { player: best, dist: bestD };
}

/** A player's formation anchor, shifted toward the ball and up or back by possession. */
function anchorFor(world, player) {
  const form = FORMATION[player.slot];
  const dir = TEAMS[player.team].attack;
  const ball = world.state.ball;
  const baseX = dir === 1 ? PITCH.x + form.x * PITCH.width : PITCH.x + PITCH.width - form.x * PITCH.width;
  const baseY = PITCH.y + form.y * PITCH.height;
  const hasBall = world.teamHasBall(player.team);
  const shift = hasBall ? 90 : -50;
  const x = clamp(baseX + (ball.x - baseX) * (hasBall ? 0.3 : 0.22) + shift * dir, PITCH.x + 40, PITCH.x + PITCH.width - 40);
  const y = clamp(baseY + (ball.y - baseY) * 0.18, PITCH.y + 40, PITCH.y + PITCH.height - 40);
  return { x, y };
}

/** Steer `intent` toward a point, sprinting when the run is long and the legs allow it. */
function steerTo(player, x, y, sprint, sprintClose = false) {
  const dx = x - player.x;
  const dy = y - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 10) {
    player.intent.mx = 0;
    player.intent.my = 0;
  } else {
    player.intent.mx = dx / d;
    player.intent.my = dy / d;
  }
  player.intent.sprint = sprint && (sprintClose || d > 90) && player.stamina > 25;
}

/**
 * What the ball carrier does: dribble at the goal, shoot from range, pass when closed down.
 * Returns nothing; it writes the carrier's intent. `random` is the world's seeded generator.
 */
function decideCarrier(world, player, random) {
  const ball = world.state.ball;
  const goal = goalOf(player.team);
  const goalDist = dist(player.x, player.y, goal.x, goal.y);
  const press = nearestOpponent(world, player);

  if (player.decideTimer <= 0) {
    player.decideTimer = 0.28 + random() * 0.2;
    player.intent.pass = false;
    player.intent.shoot = false;
    // A shot needs a settled dribble and a clear sight of goal; otherwise the carrier
    // looks for the pass, and a wide-open team-mate beats a hopeful shot.
    if (goalDist < 280 && player.shootTimer <= 0 && player.holdTimer > 0.3 && (random() < 0.35 || press.dist < 48)) {
      player.intent.shoot = true;
      player.intent.shootPower = clamp(0.55 + (280 - goalDist) / 280 + random() * 0.25, 0.4, 1);
    } else if (press.dist < 40 && random() < 0.7 && goalDist > 420) {
      // Pressured in our own half: keep the ball moving. Near their goal the carrier
      // dribbles through the press instead of passing sideways.
      player.intent.pass = true;
    } else if (press.dist < 32 && random() < 0.6) {
      player.intent.pass = true;
    }
  }
  // Dribble at the goal with a small weave, and veer away from the nearest defender.
  const weave = Math.sin(world.state.time * 2.2 + player.slot * 1.7) * 46;
  let tx = goal.x;
  let ty = clamp(goal.y + weave, PITCH.y + 60, PITCH.y + PITCH.height - 60);
  if (press.dist < 70 && press.player !== null) {
    tx += (player.x - press.player.x) * 0.3;
    ty += (player.y - press.player.y) * 0.3;
  }
  steerTo(player, tx, ty, goalDist > 240 && press.dist > 60);
}

/** The keeper: hold the line between ball and goal, rush a loose ball, distribute when he holds it. */
function decideKeeper(world, player) {
  const ball = world.state.ball;
  const own = ownGoalOf(player.team);
  const dir = TEAMS[player.team].attack;
  if (ball.owner === player) {
    player.intent.mx = 0;
    player.intent.my = 0;
    player.intent.sprint = false;
    if (player.holdTimer > 0.9) player.intent.pass = true;
    return;
  }
  // A shot is already flying at his goal: dive for where it will cross the line.
  if (ball.owner === null && ball.wasShot && Math.abs(ball.vx) > 60) {
    const towards = (own.x - ball.x) * ball.vx > 0;
    if (towards) {
      const t = Math.abs((own.x - ball.x) / ball.vx);
      const crossY = clamp(ball.y + ball.vy * t, PITCH_CENTRE.y - GOAL.mouthHalf - 60, PITCH_CENTRE.y + GOAL.mouthHalf + 60);
      steerTo(player, own.x + dir * 30, crossY, true, true);
      return;
    }
  }
  const goalX = own.x + dir * 34;
  const ballToGoal = dist(ball.x, ball.y, own.x, own.y);
  const track = ballToGoal < 380 ? 0.7 : 0.45;
  const goalY = clamp(PITCH_CENTRE.y + (ball.y - PITCH_CENTRE.y) * track, PITCH_CENTRE.y - GOAL.mouthHalf - 26, PITCH_CENTRE.y + GOAL.mouthHalf + 26);
  const loose = ball.owner === null && ballToGoal < 210;
  // A carrier bearing down on the goal gets rushed: close the angle and meet him.
  const carrier = ball.owner;
  if (carrier !== null && carrier.team !== player.team && ballToGoal < 240) {
    steerTo(player, carrier.x, carrier.y, true, true);
    return;
  }
  if (loose) steerTo(player, ball.x + ball.vx * 0.2, ball.y + ball.vy * 0.2, true);
  else steerTo(player, goalX, goalY, false);
}

/**
 * Set every AI player's intent for this step. `controlled` is the human's player (or null in
 * demo mode): it is skipped, the human's input steers it instead.
 */
export function updateTeamAI(world, controlled) {
  const state = world.state;
  const ball = state.ball;
  for (const player of state.players) {
    if (player === controlled) continue;
    player.intent.pass = false;
    player.intent.shoot = false;
    player.intent.aim = null;
    if (player.role === 'gk') {
      decideKeeper(world, player);
      continue;
    }
    if (ball.owner === player) {
      decideCarrier(world, player, world.random);
      continue;
    }
    if (world.teamHasBall(player.team)) {
      // Off the ball, attacking: hold a shifted anchor, the forward pushing beyond it.
      const anchor = anchorFor(world, player);
      if (player.role === 'fw') anchor.x += TEAMS[player.team].attack * 70;
      steerTo(player, anchor.x, anchor.y, false);
      continue;
    }
    // Defending: the nearest outfielder presses the carrier, the next one contains
    // goal-side of the ball, the rest cover goal-side.
    const carrier = ball.owner;
    const pressers = state.players
      .filter((p) => p.team === player.team && p.role !== 'gk')
      .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    if (carrier !== null && pressers[0] === player) {
      steerTo(player, ball.x + ball.vx * 0.22, ball.y + ball.vy * 0.22, true, true);
    } else if (carrier !== null && pressers[1] === player) {
      const goal = ownGoalOf(player.team);
      const cx = ball.x + (goal.x - ball.x) * 0.25;
      const cy = ball.y + (goal.y - ball.y) * 0.25;
      steerTo(player, cx, cy, false);
    } else if (ball.owner === null) {
      steerTo(player, ball.x, ball.y, dist(player.x, player.y, ball.x, ball.y) > 160);
    } else {
      const anchor = anchorFor(world, player);
      steerTo(player, anchor.x, anchor.y, false);
    }
  }
}

/**
 * The autopilot: plays the human's slot the way the AI would, for the screenshot scenes and
 * the title screen's demo. Returns a control object in the same shape the keyboard builds.
 */
export function autopilotControl(world, controlled) {
  const state = world.state;
  const ball = state.ball;
    const control = { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, shootPower: 0, aim: null };
  if (controlled === null) return control;
  if (ball.owner === controlled) {
    decideCarrier(world, controlled, world.random);
    control.move = { x: controlled.intent.mx, y: controlled.intent.my };
    control.sprint = controlled.intent.sprint;
    control.pass = controlled.intent.pass;
    control.shoot = controlled.intent.shoot;
    control.shootPower = controlled.intent.shootPower;
    return control;
  }
  // Chase the ball: cut off its path when it is loose, press its carrier when it is held.
  const tx = ball.owner === null ? ball.x + ball.vx * 0.3 : ball.x;
  const ty = ball.owner === null ? ball.y + ball.vy * 0.3 : ball.y;
  const d = dist(controlled.x, controlled.y, tx, ty);
  if (d > 12) {
    control.move = { x: (tx - controlled.x) / d, y: (ty - controlled.y) / d };
    control.sprint = d > 120 && controlled.stamina > 25;
  }
  return control;
}
