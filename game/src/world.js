// The game's rules and state, with no drawing and no browser in it: the two teams, the ball,
// kick-offs, goals, restarts, the match clock and the statistics. step() advances one fixed
// step and returns what happened as bit flags, so the caller can react (whistle, cheer, banner)
// without the world knowing about screens or sound. Nothing here reads Math.random or the
// clock: every random choice comes from the seeded generator, so the same seed replays the
// same match.

import {
  BALL, FORMATION, GOAL, GOAL_CELEBRATION, KICKOFF_COUNTDOWN, MATCH_SECONDS,
  NUMBERS, PITCH, PITCH_CENTRE, PLAYER, TEAMS,
} from './config.js';

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_SHOT = 4;
export const EVENT_FULLTIME = 8;
export const EVENT_KICK = 16;
export const EVENT_TACKLE = 32;
export const EVENT_WHISTLE = 64;
export const EVENT_OUT = 128;

/** Where a team's goal stands: home attacks right, away attacks left. */
export function goalOf(team) {
  return team === 0
    ? { x: PITCH.x + PITCH.width, y: PITCH_CENTRE.y }
    : { x: PITCH.x, y: PITCH_CENTRE.y };
}

/** Where a team's own goal stands. */
export function ownGoalOf(team) {
  return goalOf(1 - team);
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random, matchSeconds = MATCH_SECONDS) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let slot = 0; slot < 5; slot += 1) {
      const form = FORMATION[slot];
      players.push({
        team, slot, role: form.role, number: NUMBERS[slot],
        x: 0, y: 0, vx: 0, vy: 0, facing: team === 0 ? 0 : Math.PI,
        stamina: PLAYER.staminaMax, tackleTimer: 0, protected: 0, shootTimer: 0,
        intent: { mx: 0, my: 0, sprint: false, pass: false, shoot: false, shootPower: 0, aim: null },
        decideTimer: random() * 0.3, passTimer: 0, holdTimer: 0,
      });
    }
  }
  const ball = { x: PITCH_CENTRE.x, y: PITCH_CENTRE.y, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0, lastTouchPlayer: null, wasShot: false, heldTime: 0 };
  const state = {
    players, ball,
    score: [0, 0],
    clock: matchSeconds,
    phase: PHASE_KICKOFF,
    phaseTime: KICKOFF_COUNTDOWN,
    kickoffTeam: 0,
    deadTime: 0,
    goalScorer: null,
    goalTeam: -1,
    time: 0,
    crowd: 0.25,
    confetti: [],
    stats: { shots: [0, 0], onTarget: [0, 0], possession: [0, 0] },
    result: '',
  };

  /** Put every player on its formation anchor; the kicking team's forward stands by the ball. */
  function placeFormation(kickoffTeam) {
    for (const player of players) {
      const form = FORMATION[player.slot];
      const dir = TEAMS[player.team].attack;
      const baseX = dir === 1 ? PITCH.x + form.x * PITCH.width : PITCH.x + PITCH.width - form.x * PITCH.width;
      const baseY = PITCH.y + form.y * PITCH.height;
      if (player.role === 'fw' && player.team === kickoffTeam) {
        player.x = PITCH_CENTRE.x - dir * 24;
        player.y = PITCH_CENTRE.y;
      } else if (player.role === 'fw') {
        player.x = PITCH_CENTRE.x + dir * 40;
        player.y = PITCH_CENTRE.y - 30;
      } else {
        player.x = baseX;
        player.y = baseY;
      }
      player.vx = 0;
      player.vy = 0;
      player.facing = dir === 1 ? 0 : Math.PI;
      player.stamina = PLAYER.staminaMax;
      player.tackleTimer = 0;
      player.protected = 0;
      player.holdTimer = 0;
      player.intent.mx = 0;
      player.intent.my = 0;
      player.intent.sprint = false;
      player.intent.pass = false;
      player.intent.shoot = false;
    }
  }

  function reset(kickoffTeam) {
    state.kickoffTeam = kickoffTeam;
    placeFormation(kickoffTeam);
    ball.x = PITCH_CENTRE.x;
    ball.y = PITCH_CENTRE.y;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.wasShot = false;
    ball.heldTime = 0;
    ball.owner = players.find((p) => p.team === kickoffTeam && p.role === 'fw') ?? null;
    ball.lastTouch = kickoffTeam;
    ball.lastTouchPlayer = ball.owner;
    // The kick-off taker gets a second to settle: no instant tackle from the press.
    if (ball.owner !== null) ball.owner.protected = 1.0;
    state.phase = PHASE_KICKOFF;
    state.phaseTime = KICKOFF_COUNTDOWN;
    state.deadTime = 0;
    state.goalScorer = null;
    state.goalTeam = -1;
    state.confetti.length = 0;
  }

  function nearestPlayer(team, x, y, excludeGk) {
    let best = null;
    let bestD = Infinity;
    for (const player of players) {
      if (player.team !== team) continue;
      if (excludeGk && player.role === 'gk') continue;
      const d = dist(player.x, player.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = player;
      }
    }
    return best;
  }

  /** The best team-mate to pass to from `from`, favouring the pass direction and open space. */
  function bestPassTarget(carrier, aim) {
    let best = null;
    let bestScore = -Infinity;
    for (const player of players) {
      if (player.team !== carrier.team || player === carrier) continue;
      const dx = player.x - carrier.x;
      const dy = player.y - carrier.y;
      const d = Math.hypot(dx, dy);
      if (d < 30 || d > 620) continue;
      let score = 0;
      if (aim !== null) {
        const ax = aim.x - carrier.x;
        const ay = aim.y - carrier.y;
        const al = Math.hypot(ax, ay) || 1;
        score += ((dx * ax + dy * ay) / (d * al)) * 120;
      }
      // Forward is what matters: a pass that moves the team up the pitch beats a safe
      // sideways one, and an open team-mate beats a marked one.
      score += (dx * TEAMS[carrier.team].attack) * 0.9;
      score -= d * 0.08;
      // Openness: how far the nearest opponent is from the target.
      let nearestOpp = Infinity;
      for (const opp of players) {
        if (opp.team === carrier.team) continue;
        nearestOpp = Math.min(nearestOpp, dist(opp.x, opp.y, player.x, player.y));
      }
      score += Math.min(nearestOpp, 160) * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = player;
      }
    }
    return best;
  }

  function kickBall(from, tx, ty, speed, lift, wasShot) {
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * speed;
    ball.vy = (dy / d) * speed;
    ball.vz = lift;
    ball.owner = null;
    ball.lastTouch = from.team;
    ball.lastTouchPlayer = from;
    ball.wasShot = wasShot;
    ball.heldTime = 0;
    return wasShot ? EVENT_KICK | EVENT_SHOT : EVENT_KICK;
  }

  function passBall(carrier, aim) {
    const target = bestPassTarget(carrier, aim);
    if (target === null) return 0;
    const lead = 0.35;
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    return kickBall(carrier, tx, ty, BALL.passSpeed, 0, false);
  }

  function shootBall(shooter, power, aim) {
    const goal = goalOf(shooter.team);
    let ty = goal.y;
    if (aim !== null) ty = Math.max(goal.y - GOAL.mouthHalf + 12, Math.min(goal.y + GOAL.mouthHalf - 12, aim.y));
    else ty = goal.y + (shooter.y > goal.y ? -26 : 26) * (0.5 + power * 0.5);
    // A rushed shot can miss: the error shrinks as the shot is charged and aimed.
    ty += (random() - 0.5) * 160 * (1.15 - power);
    state.stats.shots[shooter.team] += 1;
    shooter.shootTimer = 1.5;
    const speed = BALL.shotSpeed + BALL.shotPower * power;
    const lift = 60 + BALL.shotLift * power;
    return kickBall(shooter, goal.x, ty, speed, lift, true);
  }

  function spawnConfetti(x, y) {
    const colours = ['#ffd23e', '#2f7fe0', '#e04040', '#f8fafc', '#3d9e4d'];
    for (let index = 0; index < 90; index += 1) {
      state.confetti.push({
        x: x + (random() - 0.5) * 120,
        y: y + (random() - 0.5) * 90,
        vx: (random() - 0.5) * 260,
        vy: -40 - random() * 220,
        rot: random() * Math.PI * 2,
        spin: (random() - 0.5) * 9,
        colour: colours[Math.floor(random() * colours.length)],
        life: 1.6 + random() * 0.9,
        size: 4 + random() * 5,
      });
    }
  }

  function goalScored(team, scorer) {
    state.score[team] += 1;
    state.goalTeam = team;
    state.goalScorer = scorer;
    state.phase = PHASE_GOAL;
    state.phaseTime = GOAL_CELEBRATION;
    state.crowd = 1;
    const goal = goalOf(team);
    spawnConfetti(goal.x, goal.y);
    return EVENT_GOAL;
  }

  /** The ball left the pitch without a goal: hand it to the other side and restart. */
  function restartAfterOut() {
    const entitled = 1 - ball.lastTouch;
    const gk = players.find((p) => p.team === entitled && p.role === 'gk');
    const inGoalArea = ball.x < PITCH.x || ball.x > PITCH.x + PITCH.width;
    if (inGoalArea) {
      // A goal kick: the goalkeeper takes it from the edge of the box.
      const dir = TEAMS[entitled].attack;
      gk.x = dir === 1 ? PITCH.x + 150 : PITCH.x + PITCH.width - 150;
      gk.y = PITCH_CENTRE.y;
      ball.x = gk.x + dir * 24;
      ball.y = gk.y;
    } else {
      const cx = Math.max(PITCH.x + 30, Math.min(PITCH.x + PITCH.width - 30, ball.x));
      const cy = Math.max(PITCH.y + 30, Math.min(PITCH.y + PITCH.height - 30, ball.y));
      const taker = nearestPlayer(entitled, cx, cy, false);
      taker.x = cx;
      taker.y = cy;
      ball.x = cx;
      ball.y = cy;
    }
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.wasShot = false;
    ball.heldTime = 0;
    ball.owner = inGoalArea ? gk : nearestPlayer(entitled, ball.x, ball.y, false);
    ball.lastTouch = entitled;
    ball.lastTouchPlayer = ball.owner;
    if (ball.owner !== null) ball.owner.protected = 0.8;
    state.deadTime = 0.8;
    return EVENT_OUT | EVENT_WHISTLE;
  }

  function movePlayer(player, dt) {
    const intent = player.intent;
    // Dribbling is slower than running free: a carrier cannot simply outrun a press.
    const dribble = ball.owner === player ? 0.88 : 1;
    const speed = (intent.sprint && player.stamina > 1 ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * dribble;
    const tx = intent.mx * speed;
    const ty = intent.my * speed;
    player.vx += (tx - player.vx) * Math.min(1, (PLAYER.accel / speed) * dt);
    player.vy += (ty - player.vy) * Math.min(1, (PLAYER.accel / speed) * dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    // The pitch's edge holds a player, except inside the goal mouth, where the goal area
    // past the line is open: a player may step into the net after a loose ball.
    const inMouth = Math.abs(player.y - PITCH_CENTRE.y) < GOAL.mouthHalf;
    const xMin = inMouth ? PITCH.x - GOAL.depth - 2 : PITCH.x;
    const xMax = inMouth ? PITCH.x + PITCH.width + GOAL.depth + 2 : PITCH.x + PITCH.width;
    player.x = Math.max(xMin, Math.min(xMax, player.x));
    player.y = Math.max(PITCH.y, Math.min(PITCH.y + PITCH.height, player.y));
    if (Math.hypot(player.vx, player.vy) > 30) player.facing = Math.atan2(player.vy, player.vx);
    if (intent.sprint && Math.hypot(player.vx, player.vy) > 200) {
      player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    } else {
      player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
    }
    if (player.tackleTimer > 0) player.tackleTimer -= dt;
    if (player.protected > 0) player.protected -= dt;
    if (player.shootTimer > 0) player.shootTimer -= dt;
    if (player.decideTimer > 0) player.decideTimer -= dt;
  }

  /**
   * One fixed step. `control` steers the human's player (move, sprint, pass, shoot, aim) and is
   * ignored when it is null (demo / autopilot mode). Returns the events that happened, as flags.
   */
  function step(dt, control, controlled) {
    let events = 0;
    state.time += dt;
    state.crowd = Math.max(0.2, state.crowd - dt * 0.12);

    if (state.phase === PHASE_FULLTIME) {
      updateConfetti(dt);
      return 0;
    }
    if (state.phase === PHASE_GOAL) {
      updateConfetti(dt);
      state.phaseTime -= dt;
      if (state.phaseTime <= 0) {
        reset(1 - state.goalTeam);
        events |= EVENT_WHISTLE;
      }
      return events;
    }
    if (state.phase === PHASE_KICKOFF) {
      state.phaseTime -= dt;
      if (state.phaseTime <= 0) {
        state.phase = PHASE_PLAY;
        events |= EVENT_WHISTLE;
      }
      return events;
    }

    // PHASE_PLAY from here.
    if (state.deadTime > 0) {
      state.deadTime -= dt;
      return 0;
    }
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = PHASE_FULLTIME;
      state.result = state.score[0] > state.score[1] ? 'win' : state.score[0] < state.score[1] ? 'lose' : 'draw';
      ball.owner = null;
      return EVENT_FULLTIME | EVENT_WHISTLE;
    }

    const owner = ball.owner;
    if (owner !== null) state.stats.possession[owner.team] += dt;

    // The human's input steers the controlled player; everyone else follows their AI intent.
    // Edge flags are cleared on the control object once copied, so the frame's later fixed
    // sub-steps do not fire the same pass or shot again.
    if (controlled !== null && control !== null) {
      controlled.intent.mx = control.move.x;
      controlled.intent.my = control.move.y;
      controlled.intent.sprint = control.sprint;
      controlled.intent.pass = control.pass;
      controlled.intent.shoot = control.shoot;
      controlled.intent.shootPower = control.shootPower;
      controlled.intent.aim = control.aim;
      control.pass = false;
      control.shoot = false;
    }
    for (const player of players) movePlayer(player, dt);

    // The ball carrier's actions.
    if (ball.owner !== null) {
      const carrier = ball.owner;
      carrier.holdTimer += dt;
      ball.heldTime = carrier.holdTimer;
      if (carrier.intent.pass) {
        carrier.intent.pass = false;
        carrier.holdTimer = 0;
        events |= passBall(carrier, carrier.intent.aim);
      } else if (carrier.intent.shoot) {
        carrier.intent.shoot = false;
        carrier.holdTimer = 0;
        events |= shootBall(carrier, carrier.intent.shootPower, carrier.intent.aim);
      }
      carrier.intent.shoot = false;
      if (ball.owner !== null) {
        ball.x = carrier.x + Math.cos(carrier.facing) * 18;
        ball.y = carrier.y + Math.sin(carrier.facing) * 18;
        ball.z = 0;
      }
    }

    // Tackles: a defender closing on the carrier wins the ball (not while the carrier
    // is protected just after a kick-off or a restart, and not in the first quarter
    // second after a player first takes the ball — a fresh receiver gets one touch).
    // The challenge must come from the front or the side: a defender chasing the
    // carrier's heels cannot win it — the carrier shields the ball.
    if (ball.owner !== null && ball.owner.protected <= 0 && ball.owner.holdTimer > 0.25) {
      const carrier = ball.owner;
      const cl = Math.hypot(carrier.vx, carrier.vy);
      const fx = cl > 30 ? carrier.vx / cl : Math.cos(carrier.facing);
      const fy = cl > 30 ? carrier.vy / cl : Math.sin(carrier.facing);
      for (const player of players) {
        if (player.team === carrier.team || player.tackleTimer > 0) continue;
        const dx = player.x - carrier.x;
        const dy = player.y - carrier.y;
        const d = Math.hypot(dx, dy);
        if (d >= PLAYER.tackleRadius) continue;
        const ahead = d === 0 ? 1 : (dx * fx + dy * fy) / d;
        if (ahead <= -0.2) continue;
        ball.owner = player;
        player.tackleTimer = PLAYER.tackleCooldown;
        carrier.tackleTimer = PLAYER.tackleCooldown;
        player.holdTimer = 0;
        ball.lastTouch = player.team;
        ball.lastTouchPlayer = player;
        events |= EVENT_TACKLE;
        break;
      }
    }

    // A free ball: physics, then the nearest player traps it (or the keeper catches it).
    if (ball.owner === null) {
      ball.vx *= Math.exp(-BALL.friction * dt);
      ball.vy *= Math.exp(-BALL.friction * dt);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.z > 0 || ball.vz !== 0) {
        ball.vz -= 900 * dt;
        ball.z += ball.vz * dt;
        if (ball.z <= 0) {
          ball.z = 0;
          ball.vz = ball.vz < -160 ? -ball.vz * 0.35 : 0;
        }
      }
      const speed = Math.hypot(ball.vx, ball.vy);
      let catcher = null;
      let catcherD = Infinity;
      let parry = false;
      for (const player of players) {
        const d = dist(player.x, player.y, ball.x, ball.y);
        const reach = player.role === 'gk' ? 44 : 26;
        if (d < reach && d < catcherD) {
          if (player.role === 'gk') {
            if (d < 36 && ball.z < 50 && speed < 750) {
              catcher = player;
              catcherD = d;
              parry = false;
            } else if (ball.wasShot && ball.z < 60) {
              // Too hot to hold: the keeper gets a glove to it and parries it away.
              catcher = player;
              catcherD = d;
              parry = true;
            }
          } else if (ball.z < BALL.controlHeight && speed < BALL.controlSpeed) {
            catcher = player;
            catcherD = d;
            parry = false;
          }
        }
      }
      if (catcher !== null && parry) {
        state.stats.onTarget[ball.lastTouch] += 1;
        const dir = TEAMS[catcher.team].attack;
        ball.vx = dir * Math.abs(ball.vx) * 0.35 + (random() - 0.5) * 120;
        ball.vy = (ball.y - catcher.y) * 5 + (random() - 0.5) * 90;
        ball.vz = 130;
        ball.wasShot = false;
        events |= EVENT_SAVE;
      } else if (catcher !== null) {
        if (ball.wasShot && catcher.role === 'gk') {
          state.stats.onTarget[ball.lastTouch] += 1;
          events |= EVENT_SAVE;
        }
        ball.owner = catcher;
        catcher.holdTimer = 0;
        ball.lastTouch = catcher.team;
        ball.lastTouchPlayer = catcher;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.z = 0;
        ball.wasShot = false;
      }
    }

    // Goals and out of bounds, judged on the goal line. A ball carried over the line
    // inside the mouth is a goal too — dribbling into the net counts. A ball held just
    // past a touchline is not out: only a free ball, or one carried well out, restarts.
    {
      const inMouth = Math.abs(ball.y - PITCH_CENTRE.y) < GOAL.mouthHalf;
      const outTop = ball.owner === null ? ball.y < PITCH.y : ball.y < PITCH.y - 20;
      const outBottom = ball.owner === null ? ball.y > PITCH.y + PITCH.height : ball.y > PITCH.y + PITCH.height + 20;
      if (ball.x < PITCH.x) {
        if (inMouth && ball.z < GOAL.crossbar) {
          state.stats.onTarget[ball.lastTouch] += ball.wasShot ? 1 : 0;
          events |= goalScored(1, ball.lastTouchPlayer);
        } else if (ball.owner === null) {
          events |= restartAfterOut();
        }
      } else if (ball.x > PITCH.x + PITCH.width) {
        if (inMouth && ball.z < GOAL.crossbar) {
          state.stats.onTarget[ball.lastTouch] += ball.wasShot ? 1 : 0;
          events |= goalScored(0, ball.lastTouchPlayer);
        } else if (ball.owner === null) {
          events |= restartAfterOut();
        }
      } else if (outTop || outBottom) {
        events |= restartAfterOut();
      }
    }
    return events;
  }

  function updateConfetti(dt) {
    for (let index = state.confetti.length - 1; index >= 0; index -= 1) {
      const piece = state.confetti[index];
      piece.life -= dt;
      if (piece.life <= 0) {
        state.confetti.splice(index, 1);
        continue;
      }
      piece.vy += 320 * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.rot += piece.spin * dt;
    }
  }

  reset(0);
  return {
    state, reset, step, nearestPlayer, bestPassTarget, random,
    teamHasBall(team) {
      return ball.owner !== null && ball.owner.team === team;
    },
    ballCarrier() {
      return ball.owner;
    },
  };
}
