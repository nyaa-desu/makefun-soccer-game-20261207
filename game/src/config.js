// Every tuning number, colour and team in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle, inside the crowd stands. Goals sit on its left and right edges. */
export const PITCH = { x: 96, y: 96, width: 1088, height: 568 };
export const PITCH_CENTRE = { x: PITCH.x + PITCH.width / 2, y: PITCH.y + PITCH.height / 2 };
/** The goal mouth's half-height, and how deep the net runs past the goal line. */
export const GOAL = { mouthHalf: 60, depth: 26, crossbar: 72 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match, in seconds of play (the clock runs only while the ball is live). */
export const MATCH_SECONDS = 120;

/** Seconds a goal celebration lasts before the next kick-off. */
export const GOAL_CELEBRATION = 2.8;
/** Seconds the kick-off countdown shows before play resumes. */
export const KICKOFF_COUNTDOWN = 1.0;

export const PLAYER = {
  radius: 13,
  walkSpeed: 235,
  sprintSpeed: 335,
  accel: 1900,
  staminaMax: 100,
  staminaDrain: 34,
  staminaRegen: 17,
  /** How close a defender must get to a ball carrier to win a tackle. */
  tackleRadius: 34,
  tackleCooldown: 0.5,
};

export const BALL = {
  radius: 8,
  /** Exponential damping per second on a free ball. */
  friction: 1.5,
  /** A player can trap the ball only while it is below this height and slower than this. */
  controlHeight: 28,
  controlSpeed: 460,
  /** Pass and shot speeds, and how much height a charged shot gets. */
  passSpeed: 540,
  shotSpeed: 520,
  shotPower: 380,
  shotLift: 330,
};

export const TEAMS = [
  {
    name: 'Harbour City FC',
    short: 'HBR',
    shirt: '#2f7fe0',
    shorts: '#f4f6f8',
    socks: '#2f7fe0',
    trim: '#ffd23e',
    attack: 1, // attacks the right-hand goal
  },
  {
    name: 'Northgate Rovers',
    short: 'NOR',
    shirt: '#e04040',
    shorts: '#1c2430',
    socks: '#e04040',
    trim: '#ffffff',
    attack: -1, // attacks the left-hand goal
  },
];

/** Formation anchors, as fractions of the pitch from a team's own goal line. */
export const FORMATION = [
  { role: 'gk', x: 0.04, y: 0.5 },
  { role: 'df', x: 0.22, y: 0.24 },
  { role: 'df', x: 0.22, y: 0.76 },
  { role: 'mf', x: 0.4, y: 0.5 },
  { role: 'fw', x: 0.55, y: 0.5 },
];

/** Shirt numbers, one per outfield slot. */
export const NUMBERS = [1, 4, 5, 8, 9];

export const PALETTE = {
  backdrop: '#0d1526',
  stand: '#16213a',
  standEdge: '#0a1220',
  grassA: '#3d9e4d',
  grassB: '#379347',
  line: 'rgba(255,255,255,0.85)',
  net: 'rgba(255,255,255,0.55)',
  ball: '#f8fafc',
  ballMark: '#1c2430',
  text: '#eef1f5',
  muted: '#9aa7bd',
  gold: '#ffd23e',
  panel: 'rgba(10, 18, 32, 0.88)',
  panelEdge: '#2b3a55',
  home: '#2f7fe0',
  away: '#e04040',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Crowd dots per stand row, and how many rows each stand holds. */
export const CROWD = { perRow: 64, rows: 3 };
