// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot (chase the nearest cinder and dash through it when close,
// keep clear otherwise), so the frame is what a short game really looks like
// and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 16;
const END_GOOD_SECONDS = 30;
const END_LIMIT_SECONDS = 600;
const SAMPLE = 1 / 30;

/** Steer toward the nearest cinder; dash when one is close and roughly ahead. */
function autopilot(state, canDash) {
  const player = state.player;
  let nearest = null;
  let nearestDist = Infinity;
  for (let i = 0; i < state.cinders.length; i += 1) {
    const c = state.cinders[i];
    if (!c.active) continue;
    const d = Math.hypot(c.x - player.x, c.y - player.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = c;
    }
  }
  if (nearest === null) return { steer: { x: 0, y: 0 }, dash: false };
  const dx = nearest.x - player.x;
  const dy = nearest.y - player.y;
  const len = Math.hypot(dx, dy) || 1;
  const toward = { x: dx / len, y: dy / len };
  // Too close to dash through safely and no dash ready: back away.
  if (canDash && nearestDist < 80 && player.dashCooldown > 0) {
    return { steer: { x: -toward.x, y: -toward.y }, dash: false };
  }
  // Dash through it when close and the dash is ready; otherwise close in.
  const dash = canDash && nearestDist < 150 && player.dashCooldown <= 0;
  return { steer: toward, dash };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start)
 * and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { x: 0, y: 0 }, false, null, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const canDash = name === 'play';
  for (let i = 0; i < limit / STEP; i += 1) {
    // The end scene plays well first (so the final score is a real one), then
    // stops dashing and stops dodging, so it is caught out like a tired player.
    const tired = name === 'end' && i > END_GOOD_SECONDS / STEP;
    const move = tired ? { steer: { x: 0, y: 0 }, dash: false } : autopilot(world.state, canDash || name === 'end');
    if (world.step(STEP, move.steer, move.dash, null, false) & EVENT_OVER) break;
  }
  // Let the hit flash and shake settle so the game-over frame reads cleanly.
  if (world.state.lives === 0) {
    for (let i = 0; i < 45; i += 1) world.step(STEP, { x: 0, y: 0 }, false, null, true);
  }
  const over = world.state.lives === 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
