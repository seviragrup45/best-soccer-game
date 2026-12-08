// Kampung Kickoff: every tuning number, colour and pitch measurement in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window, so no
// rule below depends on the screen size. No audio, no network, no outside assets: everything is
// drawn with canvas primitives.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A match lasts this many real seconds; the clock shows it as a 90-minute game. */
export const MATCH_SECONDS = 120;
export const CLOCK_MINUTES = 90;

/** The pitch rectangle, inside the crowd stands. Goals sit on its left and right edges. */
export const PITCH = { x: 80, y: 100, width: 1120, height: 560 };
export const GOAL = { mouth: 150, depth: 26, postRadius: 5 };
export const BOX = { depth: 150, height: 320 };
export const AREA = { depth: 62, height: 200 };
export const SPOT_DISTANCE = 112;
export const CENTRE_RADIUS = 82;
export const CORNER_RADIUS = 22;

export const PLAYER = {
  radius: 13,
  walkSpeed: 205,
  sprintSpeed: 300,
  /** How fast a sprint drains stamina, and how fast it comes back while not sprinting. */
  staminaDrain: 22,
  staminaRegen: 18,
  /** Below this stamina a player cannot sprint. */
  staminaFloor: 15,
  /** A tired player walks this fraction of full speed at zero stamina. */
  tiredFactor: 0.85,
  /** How close a player must be to trap a loose ball. */
  trapRadius: 17,
  /** How close a tackler must be to the carrier to win the ball. */
  tackleRadius: 32,
  /** Seconds a player waits between tackles. */
  tackleCooldown: 0.9,
  /** Seconds after gaining the ball during which a carrier cannot be tackled. */
  protectTime: 0.6,
  /** Seconds a player waits between AI decisions (pass / shoot / dribble). */
  decideCooldown: 0.25,
};

export const BALL = {
  radius: 9,
  /** Rolling friction: velocity decays by exp(-friction * dt). */
  friction: 0.85,
  stopSpeed: 8,
  passSpeed: 700,
  shootSpeed: 900,
  /** How bouncy the futsal walls are. */
  wallBounce: 0.55,
  /** A shot lifts the ball: how high it can rise, in pixels of shadow offset. */
  liftHeight: 26,
};

export const AI = {
  /** Inside this distance from the goal the carrier thinks about shooting. */
  shootRange: 380,
  /** Inside this distance an opponent is "pressing" the carrier. */
  pressRange: 58,
  /** A goalkeeper dives when a shot is this close to the goal. */
  diveRange: 200,
  goalkeeperSpeed: 300,
  /** A goalkeeper beaten this often lets a close shot through. */
  saveChance: 0.72,
  /** How far off-ball players shift toward the ball from their formation spot. */
  shiftTowardBall: 0.16,
};

export const TEAMS = [
  {
    id: 'home',
    name: 'KAMPUNG FC',
    short: 'KPG',
    shirt: '#e0393e',
    shorts: '#ffffff',
    trim: '#8f1d20',
    attack: 1,
    goalX: 80,
  },
  {
    id: 'away',
    name: 'SAWAH UTD',
    short: 'SWH',
    shirt: '#2f6fe0',
    shorts: '#ffffff',
    trim: '#173f8f',
    attack: -1,
    goalX: 1200,
  },
];

/** Formation spots as fractions of the pitch, from a team's own goal outward. */
export const FORMATION = [
  { role: 'GK', number: 1, x: 0.05, y: 0.5 },
  { role: 'DF', number: 2, x: 0.27, y: 0.26 },
  { role: 'DF', number: 3, x: 0.27, y: 0.74 },
  { role: 'FW', number: 9, x: 0.55, y: 0.3 },
  { role: 'FW', number: 10, x: 0.55, y: 0.7 },
];

export const PALETTE = {
  backdrop: '#101d12',
  grassA: '#3f9e4d',
  grassB: '#379144',
  line: 'rgba(255,255,255,0.92)',
  net: 'rgba(255,255,255,0.85)',
  stand: '#1d2b1f',
  text: '#f4f7f4',
  muted: '#c8d6c9',
  panel: '#0c1a0e',
  panelEdge: '#e8c33a',
  gold: '#e8c33a',
  ball: '#f8f8f2',
  shadow: 'rgba(0,0,0,0.28)',
  controlRing: '#ffd23e',
  stamina: '#37d67a',
  staminaLow: '#ff5a4e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the last result is kept between visits (this browser only). */
export const LAST_KEY = 'kampung-kickoff.last';
