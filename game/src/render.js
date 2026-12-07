// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The pitch is striped and fully marked, the stands hold a crowd that bounces when
// the game excites it, and the ball casts a shadow that shrinks as a shot rises.

import { FIELD, FONT, GOAL, PALETTE, PITCH, PITCH_CENTRE, TEAMS } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_KICKOFF } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_GOAL = 'goal';

/** A deterministic jitter for the crowd dots, from the dot's index alone. */
function crowdJitter(index, salt) {
  const v = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const trail = [];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function textWidth(value, size, weight) {
    const key = `${size}:${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    return context.measureText(value).width;
  }

  /** Client pixels (a mouse event) into field pixels. */
  function toField(clientX, clientY) {
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * ratio;
    const py = (clientY - rect.top) * ratio;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function drawStands(state) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 58, FIELD.width, 38);
    context.fillRect(0, PITCH.y + PITCH.height, FIELD.width, FIELD.height - (PITCH.y + PITCH.height));
    context.fillRect(0, 58, PITCH.x, PITCH.y + PITCH.height - 58);
    context.fillRect(PITCH.x + PITCH.width, 58, FIELD.width - (PITCH.x + PITCH.width), PITCH.y + PITCH.height - 58);
    // Crowd dots, bouncing harder the more excited the crowd is.
    const excitement = state.crowd;
    const bounce = Math.sin(state.time * 7) * 3.5 * excitement;
    const rows = [
      { y: 68, count: 84 }, { y: 82, count: 84 },
      { y: 668, count: 84 }, { y: 682, count: 84 },
      { y: 120, count: 22, vertical: true }, { y: 120, count: 22, vertical: true, right: true },
    ];
    const colours = ['#f2c94c', '#e8eef7', '#7fb3e8', '#e88a8a', '#9be29b', '#d9a0e8'];
    for (let row = 0; row < rows.length; row += 1) {
      const spec = rows[row];
      for (let index = 0; index < spec.count; index += 1) {
        const j = crowdJitter(index * 7 + row, 3);
        const lift = crowdJitter(index * 13 + row, 11) < excitement ? bounce : 0;
        context.fillStyle = colours[Math.floor(crowdJitter(index + row * 31, 5) * colours.length)];
        if (spec.vertical) {
          const x = spec.right ? PITCH.x + PITCH.width + 14 + Math.floor(j * 60) : 14 + Math.floor(j * 60);
          const y = spec.y + index * 22 + Math.floor(crowdJitter(index, 7) * 8);
          context.fillRect(x, y + lift, 7, 7);
        } else {
          const x = 20 + index * 14.6 + Math.floor(j * 8);
          context.fillRect(x, spec.y + lift, 7, 7);
        }
      }
    }
  }

  function drawPitch() {
    // Mowing stripes.
    for (let stripe = 0; stripe < 12; stripe += 1) {
      context.fillStyle = stripe % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (stripe * PITCH.width) / 12, PITCH.y, PITCH.width / 12 + 1, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH_CENTRE.x, PITCH.y);
    context.lineTo(PITCH_CENTRE.x, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH_CENTRE.x, PITCH_CENTRE.y, 78, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH_CENTRE.x, PITCH_CENTRE.y, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, six-yard boxes and arcs, both ends.
    for (const dir of [1, -1]) {
      const edge = dir === 1 ? PITCH.x : PITCH.x + PITCH.width;
      const sign = dir;
      context.strokeRect(Math.min(edge, edge + sign * 150), PITCH_CENTRE.y - 150, 150, 300);
      context.strokeRect(Math.min(edge, edge + sign * 62), PITCH_CENTRE.y - 92, 62, 184);
      context.beginPath();
      context.arc(edge + sign * 150, PITCH_CENTRE.y, 92, dir === 1 ? -Math.PI / 3 : Math.PI - Math.PI / 3, dir === 1 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      context.stroke();
      context.beginPath();
      context.arc(edge, PITCH_CENTRE.y, 5, 0, Math.PI * 2);
      context.fill();
    }
    // Corner arcs.
    for (const [cx, cy, a0, a1] of [
      [PITCH.x, PITCH.y, 0, Math.PI / 2],
      [PITCH.x + PITCH.width, PITCH.y, Math.PI / 2, Math.PI],
      [PITCH.x, PITCH.y + PITCH.height, -Math.PI / 2, 0],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height, Math.PI, Math.PI * 1.5],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 16, a0, a1);
      context.stroke();
    }
  }

  function drawGoals() {
    for (const dir of [1, -1]) {
      const edge = dir === 1 ? PITCH.x : PITCH.x + PITCH.width;
      const gx = dir === 1 ? edge - GOAL.depth : edge;
      const gy = PITCH_CENTRE.y - GOAL.mouthHalf;
      context.fillStyle = 'rgba(255,255,255,0.08)';
      context.fillRect(gx, gy, GOAL.depth, GOAL.mouthHalf * 2);
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 1;
      for (let i = 0; i <= 4; i += 1) {
        context.beginPath();
        context.moveTo(gx + (i * GOAL.depth) / 4, gy);
        context.lineTo(gx + (i * GOAL.depth) / 4, gy + GOAL.mouthHalf * 2);
        context.stroke();
      }
      for (let i = 0; i <= 10; i += 1) {
        context.beginPath();
        context.moveTo(gx, gy + (i * GOAL.mouthHalf * 2) / 10);
        context.lineTo(gx + GOAL.depth, gy + (i * GOAL.mouthHalf * 2) / 10);
        context.stroke();
      }
      // Posts and crossbar.
      context.fillStyle = '#f8fafc';
      context.fillRect(edge - 3, gy - 4, 6, 8);
      context.fillRect(edge - 3, gy + GOAL.mouthHalf * 2 - 4, 6, 8);
      context.fillRect(Math.min(gx, edge) - 2, gy - 4, GOAL.depth + 4, 5);
    }
  }

  function drawPlayers(state, controlled) {
    for (const player of state.players) {
      const team = TEAMS[player.team];
      const isControlled = player === controlled;
      // Shadow.
      context.fillStyle = 'rgba(0,0,0,0.3)';
      context.beginPath();
      context.ellipse(player.x + 3, player.y + 10, 13, 5, 0, 0, Math.PI * 2);
      context.fill();
      if (isControlled) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, 21, 0, Math.PI * 2);
        context.stroke();
        // Direction tick.
        context.beginPath();
        context.moveTo(player.x + Math.cos(player.facing) * 21, player.y + Math.sin(player.facing) * 21);
        context.lineTo(player.x + Math.cos(player.facing) * 30, player.y + Math.sin(player.facing) * 30);
        context.stroke();
      }
      // Shirt.
      context.fillStyle = team.shirt;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.stroke();
      // Number.
      text(String(player.number), player.x, player.y + 4.5, 12, '#ffffff', 'center', 'bold');
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    trail.push({ x: ball.x, y: ball.y, z: ball.z, speed: Math.hypot(ball.vx, ball.vy) });
    if (trail.length > 14) trail.shift();
    // Motion trail on a fast ball.
    for (let index = 0; index < trail.length; index += 1) {
      const point = trail[index];
      if (point.speed < 420) continue;
      context.fillStyle = `rgba(248,250,252,${(index / trail.length) * 0.25})`;
      context.beginPath();
      context.arc(point.x, point.y - point.z, 7, 0, Math.PI * 2);
      context.fill();
    }
    // Shadow stays on the ground and shrinks as the ball rises.
    const shadowScale = Math.max(0.35, 1 - ball.z / 260);
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + 6, 9 * shadowScale, 4 * shadowScale, 0, 0, Math.PI * 2);
    context.fill();
    const lift = Math.min(1.35, 1 + ball.z / 320);
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, ball.y - ball.z, 8 * lift, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.ballMark;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, ball.y - ball.z, 8 * lift, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.ballMark;
    context.beginPath();
    context.arc(ball.x - 2, ball.y - ball.z - 1, 2.4 * lift, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x + 3.5, ball.y - ball.z + 3, 1.8 * lift, 0, Math.PI * 2);
    context.fill();
  }

  function drawConfetti(state) {
    for (const piece of state.confetti) {
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.rot);
      context.fillStyle = piece.colour;
      context.globalAlpha = Math.min(1, piece.life);
      context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawScoreboard(state) {
    const panelX = 400;
    const panelW = 480;
    context.fillStyle = PALETTE.panel;
    context.fillRect(panelX, 6, panelW, 48);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(panelX, 6, panelW, 48);
    const home = TEAMS[0];
    const away = TEAMS[1];
    text(home.short, panelX + 18, 36, 22, home.shirt, 'left', 'bold');
    text(away.short, panelX + panelW - 18, 36, 22, away.shirt, 'right', 'bold');
    const score = `${state.score[0]} - ${state.score[1]}`;
    text(score, FIELD.width / 2 - 52, 36, 24, PALETTE.text, 'center', 'bold');
    const clock = state.phase === PHASE_FULLTIME ? 'FULL TIME' : formatClock(state.clock);
    text(clock, FIELD.width / 2 + 62, 36, 22, state.phase === PHASE_FULLTIME ? PALETTE.gold : PALETTE.text, 'center', 'bold');
    // Team names under the shorts, small.
    text(home.name, panelX + 18, 50, 11, PALETTE.muted, 'left');
    text(away.name, panelX + panelW - 18, 50, 11, PALETTE.muted, 'right');
  }

  function drawBottomBar(state, controlled, shootCharge) {
    // Controls hint, left; stamina of the controlled player, right.
    text('WASD / arrows move · Shift sprint · X pass · hold Space to charge a shot · right-click shoots at the mouse · P pause', 24, 706, 14, PALETTE.muted, 'left');
    if (controlled !== null) {
      const label = `STAMINA ${Math.round(controlled.stamina)}`;
      const w = textWidth(label, 14, 'bold');
      text(label, FIELD.width - 24 - 170 - w - 8, 706, 14, PALETTE.muted, 'left', 'bold');
      const barX = FIELD.width - 24 - 170;
      context.fillStyle = '#2b3a55';
      context.fillRect(barX, 694, 170, 12);
      context.fillStyle = controlled.stamina > 30 ? PALETTE.gold : '#e04040';
      context.fillRect(barX, 694, 170 * (controlled.stamina / 100), 12);
      context.strokeStyle = PALETTE.text;
      context.strokeRect(barX, 694, 170, 12);
    }
    // Shot power meter while Space is held.
    if (shootCharge > 0 && state.ball.owner === controlled) {
      const mx = FIELD.width / 2 - 110;
      context.fillStyle = 'rgba(10,18,32,0.85)';
      context.fillRect(mx, 668, 220, 16);
      context.fillStyle = shootCharge > 0.66 ? '#e04040' : PALETTE.gold;
      context.fillRect(mx + 2, 670, 216 * shootCharge, 12);
      text('SHOT POWER', FIELD.width / 2, 662, 12, PALETTE.text, 'center', 'bold');
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 62, 44, accent ?? PALETTE.text, 'center', 'bold');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 108 + index * 32, 19, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 26, 20, PALETTE.gold, 'center', 'bold');
  }

  function drawGoalBanner(state) {
    const scorer = state.goalScorer;
    const team = TEAMS[state.goalTeam];
    context.fillStyle = 'rgba(255,210,62,0.10)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('GOAL!', FIELD.width / 2, 300, 92, PALETTE.gold, 'center', 'bold');
    const who = scorer !== null ? `No. ${scorer.number} scores for ${team.name}` : `${team.name} score!`;
    text(who, FIELD.width / 2, 348, 26, PALETTE.text, 'center', 'bold');
    text(`${TEAMS[0].short} ${state.score[0]}  –  ${state.score[1]} ${TEAMS[1].short}`, FIELD.width / 2, 392, 30, PALETTE.text, 'center', 'bold');
  }

  function drawKickoffNote(state) {
    const team = TEAMS[state.kickoffTeam];
    text('KICK-OFF', FIELD.width / 2, 200, 40, PALETTE.text, 'center', 'bold');
    text(`${team.name} to start`, FIELD.width / 2, 238, 20, PALETTE.muted, 'center');
  }

  /** Paint one frame: stands, pitch, goals, players, ball, HUD, then the screen's overlay. */
  function draw(state, screen, extras) {
    const controlled = extras.controlled ?? null;
    const shootCharge = extras.shootCharge ?? 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state);
    drawPitch();
    drawGoals();
    drawPlayers(state, screen === SCREEN_PLAY || screen === SCREEN_GOAL ? controlled : null);
    drawBall(state);
    drawConfetti(state);
    drawScoreboard(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('HARBOUR CITY STRIKERS', [
        'Harbour City FC vs Northgate Rovers — a two-minute match,',
        'five a side, you are the blue No. 9. Pass, sprint, shoot.',
        'WASD / arrows move · Shift sprint · X pass · Space shoot',
      ], 'Press Enter or click to kick off', PALETTE.gold);
    } else if (screen === SCREEN_GOAL || state.phase === PHASE_GOAL) {
      drawGoalBanner(state);
    } else if (screen === SCREEN_OVER) {
      const result = state.result;
      const title = result === 'win' ? 'VICTORY!' : result === 'lose' ? 'DEFEAT' : 'DRAW';
      const accent = result === 'win' ? PALETTE.gold : result === 'lose' ? '#e04040' : PALETTE.text;
      const stats = state.stats;
      const totalPoss = stats.possession[0] + stats.possession[1];
      const poss0 = totalPoss > 0 ? Math.round((stats.possession[0] / totalPoss) * 100) : 50;
      drawPanel('FULL TIME', [
        `${title} — ${TEAMS[0].name} ${state.score[0]} – ${state.score[1]} ${TEAMS[1].name}`,
        `Shots  ${stats.shots[0]} – ${stats.shots[1]}      On target  ${stats.onTarget[0]} – ${stats.onTarget[1]}`,
        `Possession  ${poss0}% – ${100 - poss0}%`,
      ], 'Press Enter or click to play again', accent);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The match waits for you.'], 'Press P to resume', PALETTE.text);
    } else if (state.phase === PHASE_KICKOFF) {
      drawKickoffNote(state);
    }
    drawBottomBar(state, screen === SCREEN_PLAY ? controlled : null, shootCharge);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
