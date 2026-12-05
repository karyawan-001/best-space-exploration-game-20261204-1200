// The SS Lumen's flight: thrust with visible drift, braking, fuel burn, asteroid
// hits, docking and refuel, and the autopilot that steers the ship to a point.
// No drawing and no browser in here — step functions take the world state and a
// thrust vector and return what happened as bit flags, so the caller can react
// (sound, messages, screens) without physics knowing about them.

import { SCAN, SHIP, WORLD } from './config.js';
import { distanceBetween, findBody } from './world.js';

export const EVENT_NONE = 0;
export const EVENT_HIT = 1;
export const EVENT_DOCKED = 2;
export const EVENT_UNDOCKED = 4;
export const EVENT_DESTROYED = 8;
export const EVENT_FUEL_EMPTY = 16;

function clampSpeed(ship) {
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
}

/** Keep the ship inside the Veil Reach; the map edge bounces her gently back. */
function keepInsideMap(ship) {
  if (ship.x < SHIP.radius) {
    ship.x = SHIP.radius;
    ship.vx = Math.abs(ship.vx) * 0.4;
  } else if (ship.x > WORLD.width - SHIP.radius) {
    ship.x = WORLD.width - SHIP.radius;
    ship.vx = -Math.abs(ship.vx) * 0.4;
  }
  if (ship.y < SHIP.radius) {
    ship.y = SHIP.radius;
    ship.vy = Math.abs(ship.vy) * 0.4;
  } else if (ship.y > WORLD.height - SHIP.radius) {
    ship.y = WORLD.height - SHIP.radius;
    ship.vy = -Math.abs(ship.vy) * 0.4;
  }
}

/**
 * One physics step. `thrust` is a vector in [-1, 1] on each axis (keyboard, or the
 * autopilot's steering); `brake` damps the velocity toward still. Returns events.
 */
export function stepShip(state, thrust, brake, dt) {
  const ship = state.ship;
  let events = EVENT_NONE;
  state.elapsed += dt;
  if (state.scanCooldown > 0) state.scanCooldown = Math.max(0, state.scanCooldown - dt);
  if (state.dockCooldown > 0) state.dockCooldown = Math.max(0, state.dockCooldown - dt);
  if (state.toastTimer > 0) state.toastTimer = Math.max(0, state.toastTimer - dt);
  if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

  // Docked: the ship sits still and the tanks fill. Any thrust undocks her.
  if (state.docked) {
    const station = findBody(state, state.docked);
    if (station) {
      ship.x = station.x + station.radius + 46;
      ship.y = station.y;
      ship.vx = 0;
      ship.vy = 0;
    }
    if (ship.fuel < SHIP.fuelMax) {
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + SHIP.refuelRate * dt);
    }
    if (thrust.x !== 0 || thrust.y !== 0) {
      state.docked = null;
      state.dockCooldown = 1.5;
      events |= EVENT_UNDOCKED;
    } else {
      return events;
    }
  }

  const power = Math.min(1, Math.hypot(thrust.x, thrust.y));
  const hadFuel = ship.fuel > 0;
  if (power > 0 && ship.fuel > 0) {
    ship.vx += thrust.x * SHIP.accel * dt;
    ship.vy += thrust.y * SHIP.accel * dt;
    ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * power * dt);
    ship.thrusting = true;
    if (ship.fuel === 0 && hadFuel) events |= EVENT_FUEL_EMPTY;
  } else {
    ship.thrusting = false;
  }
  if (brake) {
    const damp = Math.max(0, 1 - (SHIP.brake / SHIP.maxSpeed) * dt * 2.2);
    ship.vx *= damp;
    ship.vy *= damp;
    if (Math.hypot(ship.vx, ship.vy) < 4) {
      ship.vx = 0;
      ship.vy = 0;
    }
  }
  // A little drag, so a drifting ship settles instead of sliding forever.
  const drag = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  clampSpeed(ship);
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  keepInsideMap(ship);
  if (Math.hypot(ship.vx, ship.vy) > 8) {
    ship.angle = Math.atan2(ship.vy, ship.vx);
  }

  // Asteroid strikes: hull damage, a bounce away, and a short shield window.
  for (const rock of state.asteroids) {
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    const reach = SHIP.radius + rock.radius;
    const dist = Math.hypot(dx, dy);
    if (dist >= reach || dist === 0) continue;
    if (ship.invulnerable > 0) continue;
    ship.hull = Math.max(0, ship.hull - SHIP.hullHitDamage);
    ship.invulnerable = SHIP.invulnerable;
    const nx = dx / dist;
    const ny = dy / dist;
    ship.vx = nx * 190 + ship.vx * 0.2;
    ship.vy = ny * 190 + ship.vy * 0.2;
    events |= EVENT_HIT;
    if (ship.hull === 0) events |= EVENT_DESTROYED;
    break;
  }

  // Slow and close to a station or depot, and past the undock grace period:
  // dock, and the tanks start filling.
  if (!(events & EVENT_DESTROYED) && state.dockCooldown <= 0) {
    for (const site of state.sites) {
      if (site.kind !== 'station' && site.kind !== 'depot') continue;
      const speed = Math.hypot(ship.vx, ship.vy);
      if (distanceBetween(ship, site) < site.radius + SHIP.dockRange && speed < SHIP.dockSpeed) {
        state.docked = site.id;
        events |= EVENT_DOCKED;
        break;
      }
    }
  }
  return events;
}

/**
 * The autopilot's steering for one step: point at the target, match a speed that
 * shrinks as the ship closes in, and brake hard when nearly there. Returns the
 * thrust vector and whether the ship has arrived (close and slow).
 */
export function autopilotThrust(state, targetX, targetY) {
  const ship = state.ship;
  const dx = targetX - ship.x;
  const dy = targetY - ship.y;
  const dist = Math.hypot(dx, dy);
  const speed = Math.hypot(ship.vx, ship.vy);
  if (dist < 80 && speed < 55) return { x: 0, y: 0, arrived: true };
  const toTargetX = dx / dist;
  const toTargetY = dy / dist;

  // Rocks on the path, and the nearest rock of all: the pilot slows down in a
  // crowd so the steering has time to work, instead of ramming through at
  // full cruise speed.
  let nearestRock = Infinity;
  const onPath = [];
  for (const rock of state.asteroids) {
    const rx = rock.x - ship.x;
    const ry = rock.y - ship.y;
    const rockDist = Math.hypot(rx, ry);
    if (rockDist < nearestRock) nearestRock = rockDist;
    if (rockDist >= 220 || rockDist === 0) continue;
    const alongPath = (rx * toTargetX + ry * toTargetY) / rockDist;
    if (alongPath <= 0.1) continue;
    onPath.push({ rx, ry, rockDist });
  }
  let cruise = Math.min(SHIP.maxSpeed * 0.92, 60 + dist * 0.55);
  if (nearestRock < 260) cruise *= 0.55 + 0.45 * (nearestRock / 260);
  const wantX = toTargetX * cruise;
  const wantY = toTargetY * cruise;
  let steerX = (wantX - ship.vx) / SHIP.accel;
  let steerY = (wantY - ship.vy) / SHIP.accel;

  // Rock avoidance, measured against the line to the target rather than the
  // ship's velocity, so a slow ship wedged against a rock still sidesteps it:
  // a rock on the path pushes the steering sideways, around the rock, with a
  // small shove straight back for good measure.
  for (const rock of onPath) {
    // Near the destination the pilot accepts the last rocks rather than
    // circling them forever: avoidance fades as the target closes in.
    const nearTarget = Math.max(0.25, Math.min(1, dist / 250));
    const weight = ((220 - rock.rockDist) / 220) * nearTarget;
    const cross = toTargetX * rock.ry - toTargetY * rock.rx;
    const side = cross > 0 ? -1 : 1;
    steerX += -toTargetY * side * weight * 1.2;
    steerY += toTargetX * side * weight * 1.2;
    steerX -= (rock.rx / rock.rockDist) * weight * 0.4;
    steerY -= (rock.ry / rock.rockDist) * weight * 0.4;
  }
  const size = Math.hypot(steerX, steerY);
  if (size > 1) {
    steerX /= size;
    steerY /= size;
  }
  return { x: steerX, y: steerY, arrived: false };
}

/** Fly the ship to a point for one step; returns the step's events and arrival. */
export function autopilotStep(state, targetX, targetY, dt) {
  const steering = autopilotThrust(state, targetX, targetY);
  const events = stepShip(state, { x: steering.x, y: steering.y }, false, dt);
  return { events, arrived: steering.arrived };
}

/** Is the ship close enough to a station or depot to dock, at any speed? */
export function nearDockable(state) {
  for (const site of state.sites) {
    if (site.kind !== 'station' && site.kind !== 'depot') continue;
    if (distanceBetween(state.ship, site) < site.radius + SHIP.dockRange) return site;
  }
  return null;
}

/** The scan range around a body: its own edge plus the scanner's reach. */
export function scanReach(body) {
  return body.radius + SCAN.range;
}
