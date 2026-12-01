// EMBER DASH — the game's rules and state, with no drawing and no browser in
// it: the spark, the cinders that hunt it, the dash that shatters them, the
// combo that pays for risk, waves, lives and score. step() advances one fixed
// step and returns what happened as bit flags, so the caller can react (and
// play sounds) without the world knowing about screens or sound. Nothing here
// allocates after createWorld returns.

import {
  CINDER, COMBO, FIELD, FLARE, KIND_DART, KIND_EMBER, KIND_MOTE, KIND_SHARD,
  LIVES, PLAYER, POOL, WAVE,
} from './config.js';

export const EVENT_HIT = 1;
export const EVENT_SHATTER = 2;
export const EVENT_OVER = 4;
export const EVENT_WAVE = 8;
export const EVENT_FLARE = 16;
export const EVENT_NEAR = 32;

// The cinder kinds live in config.js; re-export them so the renderer (and the
// shot scenes) can name them from this module, the one that owns the rules.
export { KIND_DART, KIND_EMBER, KIND_MOTE, KIND_SHARD } from './config.js';

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function cinderPoints(kind) {
  if (kind === KIND_DART) return CINDER.dartPoints;
  if (kind === KIND_MOTE) return CINDER.motePoints;
  if (kind === KIND_SHARD) return CINDER.shardPoints;
  return CINDER.emberPoints;
}

function cinderRadius(kind) {
  if (kind === KIND_DART) return CINDER.dartRadius;
  if (kind === KIND_MOTE) return CINDER.moteRadius;
  if (kind === KIND_SHARD) return CINDER.shardRadius;
  return CINDER.emberRadius;
}

function cinderSpeed(kind, waveScale) {
  if (kind === KIND_DART) return CINDER.dartSpeed * waveScale;
  if (kind === KIND_MOTE) return CINDER.moteSpeed * waveScale;
  if (kind === KIND_SHARD) return CINDER.shardSpeed * waveScale;
  return CINDER.emberSpeed * waveScale;
}

export function createWorld(random) {
  const player = {
    x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0,
    faceX: 1, faceY: 0, dashTime: 0, dashCooldown: 0, dashX: 1, dashY: 0,
    invulnerable: 0, shield: 0,
  };
  const cinders = [];
  for (let i = 0; i < POOL.cinders; i += 1) {
    cinders.push({
      active: false, kind: KIND_EMBER, x: 0, y: 0, vx: 0, vy: 0,
      radius: 0, speed: 0, phase: 0, prevDist: Infinity, nearCounted: false, wobble: 0,
    });
  }
  const particles = [];
  for (let i = 0; i < POOL.particles; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, color: '#fff' });
  }
  const popups = [];
  for (let i = 0; i < POOL.popups; i += 1) {
    popups.push({ active: false, x: 0, y: 0, life: 0, text: '', color: '#fff', size: 20 });
  }
  const flare = { active: false, x: 0, y: 0, timer: FLARE.interval };
  const state = {
    player, cinders, particles, popups, flare,
    score: 0, lives: LIVES, wave: 1, combo: 0, multiplier: 1, comboTimer: 0,
    spawned: 0, quota: 0, spawnTimer: 0, breather: 0, elapsed: 0,
    shake: 0, flash: 0, lastDeath: '', shattered: 0, nearMisses: 0,
    waveBanner: 0, best: 0,
  };

  function waveQuota(wave) {
    return Math.min(WAVE.maxCount, WAVE.baseCount + WAVE.perWave * (wave - 1));
  }

  function waveSpeedScale(wave) {
    return Math.min(WAVE.maxSpeedScale, 1 + WAVE.speedPerWave * (wave - 1));
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2;
    player.vx = 0;
    player.vy = 0;
    player.faceX = 1;
    player.faceY = 0;
    player.dashTime = 0;
    player.dashCooldown = 0;
    player.invulnerable = 0;
    player.shield = 0;
    for (const c of cinders) c.active = false;
    for (const p of particles) p.active = false;
    for (const p of popups) p.active = false;
    flare.active = false;
    flare.timer = FLARE.interval;
    state.score = 0;
    state.lives = LIVES;
    state.wave = 1;
    state.combo = 0;
    state.multiplier = 1;
    state.comboTimer = 0;
    state.spawned = 0;
    state.quota = waveQuota(1);
    state.spawnTimer = 0.6;
    state.breather = 0;
    state.elapsed = 0;
    state.shake = 0;
    state.flash = 0;
    state.lastDeath = '';
    state.shattered = 0;
    state.nearMisses = 0;
    state.waveBanner = 0;
  }

  function freeCinder() {
    for (let i = 0; i < cinders.length; i += 1) if (!cinders[i].active) return cinders[i];
    return null;
  }

  function spawnBurst(x, y, color, count, speed) {
    let made = 0;
    for (let i = 0; i < particles.length && made < count; i += 1) {
      const p = particles[i];
      if (p.active) continue;
      const angle = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.8);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * v;
      p.vy = Math.sin(angle) * v;
      p.maxLife = 0.4 + random() * 0.4;
      p.life = p.maxLife;
      p.size = 2 + random() * 4;
      p.color = color;
      made += 1;
    }
  }

  function addPopup(x, y, text, color, size) {
    for (let i = 0; i < popups.length; i += 1) {
      const p = popups[i];
      if (p.active) continue;
      p.active = true;
      p.x = x;
      p.y = y;
      p.life = 1;
      p.text = text;
      p.color = color;
      p.size = size;
      return;
    }
  }

  /** Pick a cinder kind for this wave: darts from wave 2, motes from wave 3. */
  function pickKind(wave) {
    const roll = random();
    if (wave >= WAVE.moteFromWave && roll < 0.2) return KIND_MOTE;
    if (wave >= WAVE.dartFromWave && roll < 0.45) return KIND_DART;
    return KIND_EMBER;
  }

  function spawnCinder(kind, x, y) {
    const c = freeCinder();
    if (c === null) return;
    const scale = waveSpeedScale(state.wave);
    c.active = true;
    c.kind = kind;
    c.x = x !== undefined ? x : 0;
    c.y = y !== undefined ? y : 0;
    if (x === undefined) {
      // Spawn on a random edge, away from the player.
      const edge = Math.floor(random() * 4);
      if (edge === 0) { c.x = random() * FIELD.width; c.y = -30; }
      else if (edge === 1) { c.x = random() * FIELD.width; c.y = FIELD.height + 30; }
      else if (edge === 2) { c.x = -30; c.y = random() * FIELD.height; }
      else { c.x = FIELD.width + 30; c.y = random() * FIELD.height; }
      if (distance(c.x, c.y, player.x, player.y) < 220) {
        c.x = FIELD.width - c.x;
        c.y = FIELD.height - c.y;
      }
    }
    c.radius = cinderRadius(kind);
    c.speed = cinderSpeed(kind, scale);
    c.phase = random() * Math.PI * 2;
    c.wobble = 2 + random() * 2;
    c.prevDist = Infinity;
    c.nearCounted = false;
    c.vx = 0;
    c.vy = 0;
  }

  /** Shatter one cinder: score it with the combo, burst it, maybe split a mote. */
  function shatterCinder(c, events) {
    c.active = false;
    state.combo += 1;
    state.comboTimer = COMBO.window;
    state.multiplier = Math.min(COMBO.max, 1 + Math.floor(state.combo / 3));
    const gained = cinderPoints(c.kind) * state.multiplier;
    state.score += gained;
    state.shattered += 1;
    const color = c.kind === KIND_DART ? '#ff2e88' : c.kind === KIND_MOTE ? '#c86bff' : c.kind === KIND_SHARD ? '#ff8ad4' : '#ff5a3c';
    spawnBurst(c.x, c.y, color, 12, 260);
    addPopup(c.x, c.y - 10, `+${gained}`, '#ffd166', 22);
    if (c.kind === KIND_MOTE) {
      spawnCinder(KIND_SHARD, c.x - 14, c.y);
      spawnCinder(KIND_SHARD, c.x + 14, c.y);
    }
    return events | EVENT_SHATTER;
  }

  function stepPlayer(dt, steer, dashRequested, pointer) {
    const px = pointer && pointer.held ? pointer.x : null;
    let mx = steer.x;
    let my = steer.y;
    if (px !== null && mx === 0 && my === 0) {
      // Mouse steering: chase the pointer (converted to field space by the caller).
      const dx = px - player.x;
      const dy = pointer.y - player.y;
      const len = Math.hypot(dx, dy);
      if (len > 12) {
        mx = dx / len;
        my = dy / len;
      }
    } else if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      mx /= len;
      my /= len;
    }
    if (mx !== 0 || my !== 0) {
      player.faceX = mx;
      player.faceY = my;
    }

    if (player.dashCooldown > 0) player.dashCooldown -= dt;
    if (player.invulnerable > 0) player.invulnerable -= dt;
    if (player.shield > 0) player.shield -= dt;

    if (dashRequested && player.dashCooldown <= 0 && player.dashTime <= 0) {
      let dx = mx;
      let dy = my;
      if (dx === 0 && dy === 0) {
        dx = player.faceX;
        dy = player.faceY;
      }
      player.dashX = dx;
      player.dashY = dy;
      player.dashTime = PLAYER.dashTime;
      player.dashCooldown = PLAYER.dashCooldown;
    }

    if (player.dashTime > 0) {
      player.dashTime -= dt;
      player.vx = player.dashX * PLAYER.dashSpeed;
      player.vy = player.dashY * PLAYER.dashSpeed;
      spawnBurst(player.x, player.y, '#ff7a1a', 1, 40);
    } else {
      player.vx += mx * PLAYER.accel * dt;
      player.vy += my * PLAYER.accel * dt;
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > PLAYER.speed) {
        player.vx = (player.vx / speed) * PLAYER.speed;
        player.vy = (player.vy / speed) * PLAYER.speed;
      }
      // Gentle friction so the spark stops when you let go.
      player.vx *= Math.pow(0.12, dt);
      player.vy *= Math.pow(0.12, dt);
    }

    player.x = Math.min(FIELD.width - PLAYER.radius, Math.max(PLAYER.radius, player.x + player.vx * dt));
    player.y = Math.min(FIELD.height - PLAYER.radius, Math.max(PLAYER.radius, player.y + player.vy * dt));
  }

  function stepCinder(c, dt) {
    const dx = player.x - c.x;
    const dy = player.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    if (c.kind === KIND_DART) {
      // Zigzag lunge: a sine wobble across its chase line, faster as it closes in.
      c.phase += dt * 6;
      const wob = Math.sin(c.phase) * c.wobble * 40;
      const px = -uy * wob;
      const py = ux * wob;
      const surge = dist < 240 ? 1.5 : 1;
      c.x += (ux * c.speed * surge + px) * dt;
      c.y += (uy * c.speed * surge + py) * dt;
    } else if (c.kind === KIND_SHARD) {
      // Shards fly straight where the mote burst, with only a slight pull.
      if (c.vx === 0 && c.vy === 0) {
        const angle = Math.atan2(dy, dx) + (random() - 0.5) * 1.2;
        c.vx = Math.cos(angle) * c.speed;
        c.vy = Math.sin(angle) * c.speed;
      }
      c.vx += ux * 60 * dt;
      c.vy += uy * 60 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
    } else {
      c.x += ux * c.speed * dt;
      c.y += uy * c.speed * dt;
    }
    // Keep cinders inside the arena (they spawn just outside and walk in).
    c.x = Math.min(FIELD.width + 40, Math.max(-40, c.x));
    c.y = Math.min(FIELD.height + 40, Math.max(-40, c.y));
  }

  /**
   * One fixed step. `steer` is {x, y} in -1..1, `pointer` is the mouse in field
   * space (or null). With `harmless` set (the title screen's backdrop) cinders
   * drift but nothing touches the player and nothing scores.
   */
  function step(dt, steer, dashRequested, pointer, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.5);
    if (state.waveBanner > 0) state.waveBanner -= dt;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        state.multiplier = 1;
      }
    }

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.05, dt);
      p.vy *= Math.pow(0.05, dt);
    }
    for (let i = 0; i < popups.length; i += 1) {
      const p = popups[i];
      if (!p.active) continue;
      p.life -= dt * 0.9;
      if (p.life <= 0) { p.active = false; continue; }
      p.y -= 42 * dt;
    }

    if (harmless) {
      // Title backdrop: a few embers wander across and off the far side.
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnCinder(KIND_EMBER);
        state.spawnTimer = 1.1;
      }
      for (let i = 0; i < cinders.length; i += 1) {
        const c = cinders[i];
        if (!c.active) continue;
        c.x += 40 * dt;
        c.y += 26 * dt;
        if (c.x > FIELD.width + 40 || c.y > FIELD.height + 40) c.active = false;
      }
      return events;
    }

    if (state.breather > 0) {
      state.breather -= dt;
      if (state.breather <= 0) {
        state.wave += 1;
        state.spawned = 0;
        state.quota = waveQuota(state.wave);
        state.spawnTimer = 0.4;
        state.waveBanner = 2;
        events |= EVENT_WAVE;
      }
      stepPlayer(dt, steer, false, pointer);
      return events;
    }

    stepPlayer(dt, steer, dashRequested, pointer);

    // Spawning for this wave.
    if (state.spawned < state.quota) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnCinder(pickKind(state.wave));
        state.spawned += 1;
        const interval = Math.max(WAVE.minInterval, WAVE.spawnInterval - state.wave * 0.05);
        state.spawnTimer = interval * (0.7 + random() * 0.6);
      }
    }

    // Flare pickup.
    flare.timer -= dt;
    if (!flare.active && flare.timer <= 0) {
      flare.active = true;
      flare.x = 80 + random() * (FIELD.width - 160);
      flare.y = 80 + random() * (FIELD.height - 160);
    }
    if (flare.active && distance(flare.x, flare.y, player.x, player.y) < PLAYER.radius + FLARE.radius + 6) {
      flare.active = false;
      flare.timer = FLARE.interval;
      player.shield = FLARE.shieldSeconds;
      state.score += 50;
      addPopup(player.x, player.y - 24, 'SHIELD!', '#4de3ff', 24);
      events |= EVENT_FLARE;
    }

    const dashing = player.dashTime > 0;
    for (let i = 0; i < cinders.length; i += 1) {
      const c = cinders[i];
      if (!c.active) continue;
      stepCinder(c, dt);
      const dist = distance(c.x, c.y, player.x, player.y);
      const touch = PLAYER.radius + c.radius;
      if (dashing && dist < touch + 8) {
        events = shatterCinder(c, events);
        continue;
      }
      if (dist < touch) {
        if (player.shield > 0) {
          events = shatterCinder(c, events);
          addPopup(c.x, c.y - 10, 'SHIELD SHATTER', '#4de3ff', 18);
          continue;
        }
        if (player.invulnerable > 0) continue;
        c.active = false;
        spawnBurst(player.x, player.y, '#ff3b30', 16, 300);
        state.lives -= 1;
        state.combo = 0;
        state.multiplier = 1;
        state.comboTimer = 0;
        player.invulnerable = PLAYER.invulnerable;
        player.vx = -player.vx * 0.4;
        player.vy = -player.vy * 0.4;
        state.shake = 1;
        state.flash = 1;
        state.lastDeath = c.kind === KIND_DART ? 'A dart lunged into you!' : c.kind === KIND_MOTE ? 'A mote caught you!' : c.kind === KIND_SHARD ? 'A shard clipped you!' : 'A cinder caught you!';
        events |= EVENT_HIT;
        if (state.lives <= 0) {
          events |= EVENT_OVER;
          return events;
        }
        continue;
      }
      // Near miss: it came within a hair, then pulled away without touching.
      if (!c.nearCounted && c.prevDist < touch + CINDER.nearMissRadius && dist > c.prevDist) {
        c.nearCounted = true;
        const gained = CINDER.nearMissPoints * state.multiplier;
        state.score += gained;
        state.nearMisses += 1;
        addPopup(player.x, player.y - 30, `CLOSE! +${gained}`, '#7dffb0', 18);
        events |= EVENT_NEAR;
      }
      c.prevDist = dist;
    }

    // Wave cleared: every cinder of the quota is gone.
    if (state.spawned >= state.quota) {
      let anyLeft = false;
      for (let i = 0; i < cinders.length; i += 1) {
        if (cinders[i].active) { anyLeft = true; break; }
      }
      if (!anyLeft) {
        const bonus = WAVE.clearBonus * state.wave;
        state.score += bonus;
        addPopup(FIELD.width / 2, FIELD.height / 2 - 60, `WAVE ${state.wave} CLEAR  +${bonus}`, '#ffd166', 30);
        state.breather = WAVE.breather;
        state.waveBanner = WAVE.breather;
        events |= EVENT_WAVE;
      }
    }
    return events;
  }

  reset();
  return { state, reset, step };
}
