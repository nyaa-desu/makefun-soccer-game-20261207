// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time, with goal
// celebrations and kick-offs inside play. The human steers the home outfield player nearest
// the ball; control switches as the ball moves.
//
// ?seed=N fixes the match. ?duration=N plays a shorter match (for testing). ?shot=start|
// play|goal|end (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.

import { MATCH_SECONDS, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_TACKLE, EVENT_WHISTLE,
  PHASE_FULLTIME,
} from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { autopilotControl, updateTeamAI } from './ai.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** How much nearer another player must be before control switches to them. */
const SWITCH_HYSTERESIS = 40;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const durationParam = Number.parseInt(params.get('duration') ?? '', 10);
const matchSeconds = Number.isInteger(durationParam) && durationParam > 0 ? durationParam : MATCH_SECONDS;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), matchSeconds);
const renderer = createRenderer(canvas);
const audio = createAudio();

/** The exposed game, for the screenshot driver and the playtest: live state, not a copy. */
const game = { world, screen: SCREEN_TITLE, controlled: null, seed };
window.__game = game;

/** The home outfield player nearest the ball. */
function nearestControlled() {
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

function runShot(name) {
  const scene = stageShot(name, world);
  game.screen = scene.screen;
  game.controlled = null;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, { controlled: null, shootCharge: 0 });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let controlled = nearestControlled();
  let accumulator = 0;
  let last = performance.now();

  // The first gesture unlocks sound; every gesture after that is already unlocked.
  const unlock = () => audio.unlock();
  window.addEventListener('keydown', unlock);
  window.addEventListener('pointerdown', unlock);

  // Screen readers (and anyone watching the page's text) hear the screen changes and goals.
  function announce(message) {
    status.textContent = message;
  }

  /** Keep control on the nearest player, switching only when another is clearly nearer. */
  function updateControlled() {
    const ball = world.state.ball;
    const next = nearestControlled();
    if (next === null) return;
    if (controlled === null) {
      controlled = next;
      return;
    }
    const currentD = Math.hypot(controlled.x - ball.x, controlled.y - ball.y);
    const nextD = Math.hypot(next.x - ball.x, next.y - ball.y);
    if (next !== controlled && nextD + SWITCH_HYSTERESIS < currentD) controlled = next;
  }

  function react(events) {
    if (events & EVENT_GOAL) {
      audio.cheer();
      audio.whistle(false);
      const team = world.state.goalTeam === 0 ? 'Harbour City' : 'Northgate';
      announce(`Goal! ${team} score. ${world.state.score[0]} - ${world.state.score[1]}.`);
    }
    if (events & EVENT_FULLTIME) {
      audio.whistle(true);
      screen = SCREEN_OVER;
      game.screen = screen;
      const result = world.state.result;
      announce(result === 'win' ? `Full time. Harbour City win ${world.state.score[0]} - ${world.state.score[1]}.` : result === 'lose' ? `Full time. Northgate win ${world.state.score[1]} - ${world.state.score[0]}.` : `Full time. Draw ${world.state.score[0]} - ${world.state.score[1]}.`);
    } else if (events & EVENT_WHISTLE) {
      audio.whistle(false);
    }
    if (events & EVENT_KICK) audio.kick(0.5);
    if (events & EVENT_TACKLE) audio.kick(0.2);
  }

  function startGame() {
    world.reset(0);
    controlled = nearestControlled();
    accumulator = 0;
    screen = SCREEN_PLAY;
    game.screen = screen;
    input.takeActions();
    input.takeShootPower();
    audio.click();
    announce('Playing. Harbour City kick off. You are the blue number 9, ringed in gold.');
  }

  function buildControl(actions) {
    const move = input.move();
    const clickPass = input.takeClickPass();
    const clickShoot = input.takeClickShoot();
    let shoot = false;
    let shootPower = 0;
    if (actions & ACTION_SHOOT) {
      shoot = true;
      shootPower = input.takeShootPower() ?? 0.3;
    }
    let aim = null;
    if (clickPass !== null || clickShoot !== null) {
      aim = renderer.toField((clickPass ?? clickShoot).x, (clickPass ?? clickShoot).y);
    } else {
      const mouse = input.mouse();
      if (mouse.x !== 0 || mouse.y !== 0) aim = renderer.toField(mouse.x, mouse.y);
    }
    return {
      move,
      sprint: input.sprint(),
      pass: Boolean(actions & ACTION_PASS) || clickPass !== null,
      shoot: shoot || clickShoot !== null,
      shootPower: clickShoot !== null ? 0.7 : shootPower,
      aim,
    };
  }

  function handleActions(actions) {
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      game.screen = screen;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      game.screen = screen;
      announce('Playing.');
    }
  }

  function step(playControl) {
    if (screen === SCREEN_TITLE) {
      // The title screen plays a demo match behind the panel.
      const control = autopilotControl(world, controlled);
      updateTeamAI(world, controlled);
      const events = world.step(STEP, control, controlled);
      void events;
      updateControlled();
      if (world.state.phase === PHASE_FULLTIME) world.reset(0);
      return;
    }
    updateControlled();
    updateTeamAI(world, controlled);
    const events = world.step(STEP, playControl, controlled);
    react(events);
    audio.setCrowd(world.state.crowd);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // Actions are taken once per frame: handleActions reads confirm/pause, buildControl
    // reads pass/shoot, and the fixed sub-steps share the one control object.
    const actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      const control = screen === SCREEN_PLAY ? buildControl(actions) : null;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(control);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    game.controlled = controlled;
    renderer.draw(world.state, screen, {
      controlled: screen === SCREEN_PLAY ? controlled : null,
      shootCharge: screen === SCREEN_PLAY ? input.shootCharge() : 0,
    });
  }

  // Leaving the tab pauses a running game rather than letting the match run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      game.screen = screen;
      announce('Paused.');
    }
  });

  announce('Harbour City Strikers. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
