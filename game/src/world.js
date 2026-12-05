// The world of the Veil Reach, built from a seed and nothing else: the starfield,
// the six planets, the named sites, the asteroid belt, and the SS Lumen herself.
// No drawing and no browser in here — this file only builds and holds state, so
// the same seed always builds the same world, in a browser or in a test.

import { ASTEROIDS, BRIEFING, PLANETS, SHIP, SITES, SKY, SURVEY_TARGET_IDS, WORLD } from './config.js';
import { createRandom, randomInt, randomRange } from './random.js';

/** How far a body's anchor may wander from its charted position. */
const ANCHOR_JITTER = 140;

/** Straight-line distance between two points with x and y. */
export function distanceBetween(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** A planet's craters: small seeded dimples the renderer draws on rocky worlds. */
function makeCraters(random, count, radius) {
  const craters = [];
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2;
    const reach = random() * radius * 0.55;
    craters.push({
      x: Math.cos(angle) * reach,
      y: Math.sin(angle) * reach,
      r: randomRange(random, radius * 0.08, radius * 0.2),
    });
  }
  return craters;
}

/** One asteroid: a lopsided rock with seeded corners the renderer draws as a polygon. */
function makeAsteroid(random, x, y) {
  const corners = [];
  const points = randomInt(random, 7, 10);
  for (let index = 0; index < points; index += 1) {
    corners.push(randomRange(random, 0.72, 1.18));
  }
  return {
    x, y,
    radius: randomRange(random, ASTEROIDS.minRadius, ASTEROIDS.maxRadius),
    corners,
    spin: randomRange(random, -0.25, 0.25),
    angle: random() * Math.PI * 2,
  };
}

/** A planet placed from its definition, jittered by the seeded stream. */
function placePlanet(random, definition) {
  return {
    id: definition.id,
    name: definition.name,
    kind: definition.kind,
    x: definition.anchor[0] + randomRange(random, -ANCHOR_JITTER, ANCHOR_JITTER),
    y: definition.anchor[1] + randomRange(random, -ANCHOR_JITTER, ANCHOR_JITTER),
    radius: definition.radius,
    color: definition.color,
    dark: definition.dark,
    ring: Boolean(definition.ring),
    yield: definition.yield ?? {},
    credits: definition.credits ?? 0,
    survey: Boolean(definition.survey),
    flavor: definition.flavor,
    scanned: false,
    craters: makeCraters(random, definition.kind === 'rocky' || definition.kind === 'volcanic' ? 7 : 3, definition.radius),
  };
}

/** A named site placed from its definition, jittered by the seeded stream. */
function placeSite(random, definition) {
  return {
    id: definition.id,
    name: definition.name,
    kind: definition.kind,
    x: definition.anchor[0] + randomRange(random, -ANCHOR_JITTER, ANCHOR_JITTER),
    y: definition.anchor[1] + randomRange(random, -ANCHOR_JITTER, ANCHOR_JITTER),
    radius: definition.radius,
    yield: definition.yield ?? {},
    credits: definition.credits ?? 0,
    survey: Boolean(definition.survey),
    flavor: definition.flavor,
    scanned: false,
  };
}

/** Rocks for the belt and the scattered field, kept clear of every planet and site. */
function scatterAsteroids(random, bodies) {
  const rocks = [];
  const clearOfBodies = (x, y) => bodies.every((body) => distanceBetween({ x, y }, body) > body.radius + 130);
  let placed = 0;
  let tries = 0;
  while (placed < ASTEROIDS.belt.count && tries < ASTEROIDS.belt.count * 30) {
    tries += 1;
    const angle = random() * Math.PI * 2;
    const reach = Math.sqrt(random());
    const x = ASTEROIDS.belt.x + Math.cos(angle) * reach * ASTEROIDS.belt.rx;
    const y = ASTEROIDS.belt.y + Math.sin(angle) * reach * ASTEROIDS.belt.ry;
    if (x < 60 || x > WORLD.width - 60 || y < 60 || y > WORLD.height - 60) continue;
    if (!clearOfBodies(x, y)) continue;
    rocks.push(makeAsteroid(random, x, y));
    placed += 1;
  }
  placed = 0;
  tries = 0;
  while (placed < ASTEROIDS.scatter && tries < ASTEROIDS.scatter * 40) {
    tries += 1;
    const x = randomRange(random, 80, WORLD.width - 80);
    const y = randomRange(random, 80, WORLD.height - 80);
    if (!clearOfBodies(x, y)) continue;
    rocks.push(makeAsteroid(random, x, y));
    placed += 1;
  }
  return rocks;
}

/** Build a fresh world state from a seed. Every call with the same seed matches. */
export function buildWorld(seed) {
  const random = createRandom(seed);
  const stars = [];
  for (let index = 0; index < SKY.stars; index += 1) {
    stars.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      size: randomRange(random, 0.6, 2.2),
      layer: randomPickLayer(random),
      twinkle: random() * Math.PI * 2,
    });
  }
  const nebulae = [];
  for (let index = 0; index < SKY.nebulae; index += 1) {
    nebulae.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      radius: randomRange(random, 320, 640),
      hue: randomInt(random, 0, 2),
    });
  }
  const planets = PLANETS.map((definition) => placePlanet(random, definition));
  const sites = SITES.map((definition) => placeSite(random, definition));
  const home = sites.find((site) => site.id === 'home');
  const asteroids = scatterAsteroids(random, [...planets, ...sites]);
  const state = {
    seed,
    elapsed: 0,
    ship: {
      x: home.x + 190, y: home.y + 60,
      vx: 0, vy: 0, angle: -Math.PI / 2,
      fuel: SHIP.fuelMax, hull: SHIP.hullMax,
      invulnerable: 0, thrusting: false,
    },
    planets,
    sites,
    asteroids,
    stars,
    nebulae,
    resources: { helium3: 0, xenocrystal: 0, relic: 0, credits: 0 },
    surveyed: {},
    surveyCount: 0,
    mission: 'survey',
    docked: null,
    dockCooldown: 0,
    autopilot: null,
    scanCooldown: 0,
    log: [],
    toast: '',
    toastTimer: 0,
  };
  for (const line of BRIEFING) addLogLine(state, line);
  return state;
}

/** The star's parallax layer: near stars drift more against the camera than far ones. */
function randomPickLayer(random) {
  const roll = random();
  if (roll < 0.5) return 0.35;
  if (roll < 0.85) return 0.65;
  return 1;
}

/** Find a planet or site by id, across both lists. */
export function findBody(state, id) {
  return state.planets.find((planet) => planet.id === id)
    ?? state.sites.find((site) => site.id === id)
    ?? null;
}

/** The survey targets the Atlas still needs, in mission order. */
export function remainingTargets(state) {
  return SURVEY_TARGET_IDS.filter((id) => !state.surveyed[id]);
}

/** The next survey target the pilot should fly to, or null when the survey is done. */
export function nextTarget(state) {
  const left = remainingTargets(state);
  return left.length === 0 ? null : findBody(state, left[0]);
}

/** Append a line to the discovery log, keeping the newest entries. */
export function addLogLine(state, text) {
  state.log.push({ time: state.elapsed, text });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

/** A short-lived message shown over the playfield. */
export function setToast(state, text) {
  state.toast = text;
  state.toastTimer = 3;
}

/**
 * The world a game session plays in: the state, plus reset() to rebuild the same
 * seeded world after a restart without dropping the object the renderer holds.
 */
export function createWorld(seed) {
  const state = buildWorld(seed);
  return {
    state,
    reset() {
      const fresh = buildWorld(seed);
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, fresh);
    },
  };
}
