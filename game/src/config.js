// EMBER DASH — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, margin: 28 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  speed: 340,
  accel: 2600,
  dashSpeed: 980,
  dashTime: 0.16,
  dashCooldown: 0.9,
  invulnerable: 2,
};

export const LIVES = 3;

/** Cinder kinds: ember drifts at you, dart lunges in a zigzag, mote splits in two. */
export const KIND_EMBER = 0;
export const KIND_DART = 1;
export const KIND_MOTE = 2;
export const KIND_SHARD = 3;

export const CINDER = {
  emberRadius: 20,
  emberSpeed: 78,
  dartRadius: 16,
  dartSpeed: 150,
  moteRadius: 24,
  moteSpeed: 58,
  shardRadius: 11,
  shardSpeed: 190,
  /** Points for shattering one, before the combo multiplier. */
  emberPoints: 100,
  dartPoints: 150,
  motePoints: 120,
  shardPoints: 60,
  nearMissPoints: 25,
  nearMissRadius: 30,
};

/** A wave is a quota of cinders; clear them all and the next wave begins. */
export const WAVE = {
  baseCount: 6,
  perWave: 3,
  maxCount: 34,
  spawnInterval: 0.85,
  minInterval: 0.3,
  clearBonus: 250,
  /** How much faster cinders get each wave (multiplies their base speed). */
  speedPerWave: 0.07,
  maxSpeedScale: 2.1,
  dartFromWave: 2,
  moteFromWave: 3,
  /** Seconds between waves, with a banner. */
  breather: 2.2,
};

/** Combo: shatters within this window of each other raise the multiplier. */
export const COMBO = { window: 2.5, max: 8 };

/** A flare pickup: a shield that lasts this long and shatters what touches you. */
export const FLARE = { shieldSeconds: 5, interval: 16, radius: 14 };

/** How many sparks, shards and popups can exist at once; pools are allocated once, at boot. */
export const POOL = { cinders: 48, particles: 320, popups: 24 };

export const PALETTE = {
  backdrop: '#0b0714',
  arena: '#150d26',
  arenaEdge: '#2c1e4d',
  grid: '#221739',
  player: '#ffb347',
  playerCore: '#fff3d6',
  dashTrail: '#ff7a1a',
  ember: '#ff5a3c',
  dart: '#ff2e88',
  mote: '#c86bff',
  shard: '#ff8ad4',
  flare: '#4de3ff',
  text: '#f5efe6',
  muted: '#a89ec2',
  danger: '#ff3b30',
  good: '#7dffb0',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'ember-dash.best';
