// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin
// filled with the backdrop colour. Glowing orbs, jagged flame cinders and
// canvas text for the HUD and the panels. Text that holds a number is rebuilt
// only when the number changes, so a frame allocates nothing.
import { FIELD, FONT, LIVES, PALETTE, PLAYER } from './config.js';
import { KIND_DART, KIND_MOTE, KIND_SHARD } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, line: 36, top: 120 };
const HEART_SIZE = 22;
const HEART_GAP = 10;

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

/** A jagged flame outline: the same seed always draws the same cinder. */
function flamePath(context, x, y, radius, spikes, seed) {
  context.beginPath();
  for (let i = 0; i <= spikes; i += 1) {
    const angle = (i / spikes) * Math.PI * 2;
    const wobble = 0.72 + 0.28 * Math.abs(Math.sin(seed * 7 + i * 2.3));
    const r = radius * wobble;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const waveLabel = cachedLabel('WAVE ');
  const finalLabel = cachedLabel('FINAL SCORE ');
  const bestLabel = cachedLabel('BEST ');
  const comboLabel = cachedLabel('COMBO x');

  // A fixed starfield, seeded once, so the backdrop never shimmers.
  const stars = [];
  let seed = 1234567;
  for (let i = 0; i < 90; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    stars.push({
      x: (seed / 4294967296) * FIELD.width,
      y: ((seed * 7919) % 100000) / 100000 * FIELD.height,
      r: 0.6 + ((seed >>> 8) % 100) / 100 * 1.6,
      twinkle: ((seed >>> 16) % 100) / 100,
    });
  }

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

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? weight + ' ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawHeart(x, y, size, filled) {
    context.save();
    context.translate(x, y);
    context.scale(size / 20, size / 20);
    context.beginPath();
    context.moveTo(0, 6);
    context.bezierCurveTo(-11, -4, -6, -12, 0, -6);
    context.bezierCurveTo(6, -12, 11, -4, 0, 6);
    context.closePath();
    context.fillStyle = filled ? '#ff4d6d' : '#3a2f52';
    context.fill();
    if (!filled) {
      context.strokeStyle = '#6b5a8a';
      context.lineWidth = 1.5;
      context.stroke();
    }
    context.restore();
  }

  function drawArena(state, time) {
    context.fillStyle = PALETTE.arena;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Starfield with a slow twinkle.
    for (let i = 0; i < stars.length; i += 1) {
      const s = stars[i];
      const alpha = 0.25 + 0.55 * Math.abs(Math.sin(time * 0.7 + s.twinkle * 6));
      context.globalAlpha = alpha;
      context.fillStyle = '#cfc4f5';
      context.beginPath();
      context.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Faint grid so motion reads at a glance.
    context.strokeStyle = PALETTE.grid;
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 80; x < FIELD.width; x += 80) {
      context.moveTo(x, 0);
      context.lineTo(x, FIELD.height);
    }
    for (let y = 80; y < FIELD.height; y += 80) {
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
    }
    context.stroke();
    // Arena edge.
    context.strokeStyle = PALETTE.arenaEdge;
    context.lineWidth = 4;
    context.strokeRect(2, 2, FIELD.width - 4, FIELD.height - 4);
  }

  function drawFlare(flare, time) {
    if (!flare.active) return;
    const pulse = 1 + 0.15 * Math.sin(time * 6);
    context.save();
    context.shadowColor = PALETTE.flare;
    context.shadowBlur = 24;
    context.fillStyle = PALETTE.flare;
    context.beginPath();
    context.arc(flare.x, flare.y, 14 * pulse, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = '#0b0714';
    context.font = `bold 16px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('S', flare.x, flare.y + 1);
    context.restore();
  }

  function drawCinders(state, time) {
    for (let i = 0; i < state.cinders.length; i += 1) {
      const c = state.cinders[i];
      if (!c.active) continue;
      const color = c.kind === KIND_DART ? PALETTE.dart : c.kind === KIND_MOTE ? PALETTE.mote : c.kind === KIND_SHARD ? PALETTE.shard : PALETTE.ember;
      const flicker = 0.85 + 0.15 * Math.sin(time * 9 + c.phase);
      context.save();
      context.globalAlpha = flicker;
      context.shadowColor = color;
      context.shadowBlur = 18;
      context.fillStyle = color;
      flamePath(context, c.x, c.y, c.radius, c.kind === KIND_SHARD ? 5 : 8, c.phase);
      context.fill();
      context.shadowBlur = 0;
      // A hot core so the kind reads even when shrunk.
      context.fillStyle = '#fff3d6';
      context.beginPath();
      context.arc(c.x, c.y, c.radius * 0.32, 0, Math.PI * 2);
      context.fill();
      context.restore();
      if (c.kind === KIND_DART) {
        // Dart's telegraphed eyes: the fast one you watch for.
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(c.x - 5, c.y - 3, 2.5, 0, Math.PI * 2);
        context.arc(c.x + 5, c.y - 3, 2.5, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawPlayer(state, time) {
    const p = state.player;
    // Blink while invulnerable after a hit: hidden on every other tenth of a second.
    if (p.invulnerable > 0 && Math.floor(time * 10) % 2 === 0) return;
    const glow = 26 + 6 * Math.sin(time * 5);
    context.save();
    context.shadowColor = PALETTE.player;
    context.shadowBlur = glow;
    const grad = context.createRadialGradient(p.x, p.y, 2, p.x, p.y, PLAYER.radius + 6);
    grad.addColorStop(0, PALETTE.playerCore);
    grad.addColorStop(0.55, PALETTE.player);
    grad.addColorStop(1, 'rgba(255,122,26,0)');
    context.fillStyle = grad;
    context.beginPath();
    context.arc(p.x, p.y, PLAYER.radius + 6, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    // Facing tick so the steering direction reads.
    context.strokeStyle = '#fff3d6';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(p.x, p.y);
    context.lineTo(p.x + p.faceX * (PLAYER.radius + 8), p.y + p.faceY * (PLAYER.radius + 8));
    context.stroke();
    if (p.shield > 0) {
      context.strokeStyle = PALETTE.flare;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius + 14, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  }

  function drawParticles(state) {
    for (let i = 0; i < state.particles.length; i += 1) {
      const p = state.particles[i];
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawPopups(state) {
    for (let i = 0; i < state.popups.length; i += 1) {
      const p = state.popups[i];
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4));
      text(p.text, p.x, p.y, p.size, p.color, 'center', 'bold');
    }
    context.globalAlpha = 1;
  }

  function drawHud(state, screen) {
    // Score, top centre, always visible.
    text(scoreLabel(state.score), FIELD.width / 2, 44, 34, PALETTE.text, 'center', 'bold');
    // Lives as hearts, top-left corner.
    text('LIVES', 24, 30, 16, PALETTE.muted, 'left', 'bold');
    for (let i = 0; i < LIVES; i += 1) {
      drawHeart(40 + i * (HEART_SIZE + HEART_GAP), 52, HEART_SIZE, i < state.lives);
    }
    // Wave number, top-right corner.
    text(waveLabel(state.wave), FIELD.width - 24, 44, 28, PALETTE.text, 'right', 'bold');
    // Combo meter under the score.
    if (state.multiplier > 1 && screen === SCREEN_PLAY) {
      text(comboLabel(state.multiplier), FIELD.width / 2, 76, 20, '#ffd166', 'center', 'bold');
    }
    if (screen === SCREEN_PLAY) {
      // Dash cooldown bar, bottom centre.
      const barW = 180;
      const barX = (FIELD.width - barW) / 2;
      const ready = state.player.dashCooldown <= 0;
      context.fillStyle = '#2c1e4d';
      context.fillRect(barX, FIELD.height - 26, barW, 10);
      context.fillStyle = ready ? PALETTE.dashTrail : '#6b5a8a';
      const frac = ready ? 1 : 1 - state.player.dashCooldown / 0.9;
      context.fillRect(barX, FIELD.height - 26, barW * Math.max(0, Math.min(1, frac)), 10);
      text(ready ? 'DASH READY — SPACE / CLICK' : 'DASH…', FIELD.width / 2, FIELD.height - 36, 14, ready ? '#ffb347' : PALETTE.muted, 'center', 'bold');
      if (state.player.shield > 0) {
        text(`SHIELD ${state.player.shield.toFixed(0)}s`, FIELD.width / 2, FIELD.height - 58, 16, PALETTE.flare, 'center', 'bold');
      }
      if (state.waveBanner > 0 && state.breather > 0) {
        text(`WAVE ${state.wave} CLEAR`, FIELD.width / 2, 150, 40, '#ffd166', 'center', 'bold');
      } else if (state.waveBanner > 0) {
        text(`WAVE ${state.wave}`, FIELD.width / 2, 150, 44, PALETTE.text, 'center', 'bold');
      }
    }
  }

  function drawPanel(lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + 90;
    const x = (FIELD.width - PANEL.width) / 2;
    context.fillStyle = 'rgba(11,7,20,0.88)';
    context.fillRect(x, PANEL.top - 40, PANEL.width, height - PANEL.top + 40);
    context.strokeStyle = PALETTE.arenaEdge;
    context.lineWidth = 2;
    context.strokeRect(x, PANEL.top - 40, PANEL.width, height - PANEL.top + 40);
    let y = PANEL.top + 10;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      text(line.text, FIELD.width / 2, y, line.size, line.color, 'center', line.weight || 'bold');
      y += PANEL.line * (line.size > 40 ? 1.5 : 1);
    }
    text(prompt, FIELD.width / 2, y + 22, 20, PALETTE.muted, 'center');
  }

  function draw(state, screen, best, time) {
    resize();
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.save();
    context.translate(view.x, view.y);
    context.scale(view.scale, view.scale);
    // Screen shake after a hit.
    if (state.shake > 0) {
      const s = state.shake * 9;
      context.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    drawArena(state, time);
    drawFlare(state.flare, time);
    drawCinders(state, time);
    if (screen !== SCREEN_TITLE) drawPlayer(state, time);
    else {
      // Title screen: the spark idles in the middle, pulsing.
      const p = state.player;
      context.save();
      context.shadowColor = PALETTE.player;
      context.shadowBlur = 30;
      context.fillStyle = PALETTE.player;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius + 4 + 3 * Math.sin(time * 3), 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    drawParticles(state);
    drawPopups(state);
    drawHud(state, screen);
    // Red flash after a hit.
    if (state.flash > 0) {
      context.fillStyle = `rgba(255,59,48,${(state.flash * 0.22).toFixed(3)})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }

    if (screen === SCREEN_TITLE) {
      drawPanel([
        { text: 'EMBER DASH', size: 64, color: '#ffb347' },
        { text: 'Dash through the cinders. Never touch one.', size: 24, color: PALETTE.text },
        { text: 'WASD / arrows to steer · SPACE or CLICK to dash', size: 20, color: PALETTE.muted, weight: '' },
        { text: 'Shatter cinders to build your combo · near misses pay too', size: 20, color: PALETTE.muted, weight: '' },
        { text: best > 0 ? bestLabel(best) : 'No best score yet — set one!', size: 20, color: '#ffd166', weight: '' },
      ], 'Press SPACE or CLICK to start');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel([
        { text: 'PAUSED', size: 48, color: PALETTE.text },
        { text: scoreLabel(state.score), size: 24, color: PALETTE.muted, weight: '' },
      ], 'Press P or SPACE to keep playing');
    } else if (screen === SCREEN_OVER) {
      drawPanel([
        { text: 'GAME OVER', size: 56, color: '#ff4d6d' },
        { text: state.lastDeath || 'The cinders got you.', size: 22, color: PALETTE.text, weight: '' },
        { text: finalLabel(state.score), size: 34, color: '#ffb347' },
        { text: `WAVE ${state.wave}  ·  ${state.shattered} SHATTERED  ·  ${state.nearMisses} NEAR MISSES`, size: 20, color: PALETTE.muted, weight: '' },
        { text: bestLabel(Math.max(best, state.score)), size: 22, color: '#ffd166', weight: '' },
      ], 'Press R or CLICK to play again');
    }
    context.restore();
  }

  return { draw };
}
