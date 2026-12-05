// The screenshot scenes behind ?shot=start|play|map|finish. Each one flies the
// real rules forward from a fresh world for a fixed number of steps, steered by
// the autopilot — fly to a body, scan it, fly on — so the frame is what a short
// game really looks like, and the same seed always gives the same frame.

import { STEP, SURVEY_TARGET_IDS } from './config.js';
import { autopilotStep, EVENT_DESTROYED, stepShip } from './physics.js';
import { checkHomecoming, performScan } from './scan.js';
import { findBody, nextTarget } from './world.js';
import { SCREEN_CHART, SCREEN_FINISHED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** The most steps a staged scene may run before it gives up. */
const STEP_LIMIT = 60 * 420;
/** Refuel when the tank falls this low: the long leg home needs a full tank. */
const REFUEL_BELOW = 55;

/**
 * Fly to a body and scan it: autopilot in, wait for arrival, scan, and report
 * whether the scan landed. The ship starts each leg from wherever it is.
 */
function flyToAndScan(world, body, stepsLeft) {
  const state = world.state;
  let steps = 0;
  while (steps < stepsLeft) {
    const { arrived, events } = autopilotStep(state, body.x, body.y, STEP);
    steps += 1;
    if (events & EVENT_DESTROYED) return { scanned: false, steps };
    if (arrived) {
      performScan(state);
      return { scanned: body.scanned, steps };
    }
  }
  return { scanned: body.scanned, steps };
}

/**
 * Fly to a station or depot and sit on it until the tanks are nearly full.
 * Returns false when the ship could not get there in the steps left.
 */
function flyToAndRefuel(world, station, stepsLeft) {
  const state = world.state;
  let steps = 0;
  while (steps < stepsLeft) {
    if (state.docked === station.id && state.ship.fuel >= 95) return { refuelled: true, steps };
    // Once docked, hold still so the tanks fill; the autopilot would undock her.
    if (state.docked === station.id) {
      stepShip(state, { x: 0, y: 0 }, false, STEP);
    } else {
      const { events } = autopilotStep(state, station.x, station.y, STEP);
      if (events & EVENT_DESTROYED) return { refuelled: false, steps };
    }
    steps += 1;
  }
  return { refuelled: state.ship.fuel >= 95, steps };
}

/** The nearest depot to the ship, for a fuel stop on a long leg. */
function nearestDepot(state) {
  const depots = state.sites.filter((site) => site.kind === 'depot');
  let best = depots[0];
  for (const depot of depots) {
    const here = Math.hypot(state.ship.x - depot.x, state.ship.y - depot.y);
    const bestDist = Math.hypot(state.ship.x - best.x, state.ship.y - best.y);
    if (here < bestDist) best = depot;
  }
  return best;
}

/**
 * Play the whole mission with the autopilot: every survey target in order, a fuel
 * stop whenever the tank runs low, then home to close the Atlas. The same steps
 * the play and map scenes take, carried through to the end.
 */
function flyFullMission(world) {
  const state = world.state;
  let steps = 0;
  for (const targetId of SURVEY_TARGET_IDS) {
    if (state.ship.fuel < REFUEL_BELOW) {
      const stop = flyToAndRefuel(world, nearestDepot(state), STEP_LIMIT - steps);
      steps += stop.steps;
      if (!stop.refuelled) return steps;
    }
    const body = findBody(state, targetId);
    const leg = flyToAndScan(world, body, STEP_LIMIT - steps);
    steps += leg.steps;
    if (!leg.scanned) return steps;
  }
  if (state.ship.fuel < REFUEL_BELOW) {
    const stop = flyToAndRefuel(world, nearestDepot(state), STEP_LIMIT - steps);
    steps += stop.steps;
    if (!stop.refuelled) return steps;
  }
  const home = findBody(state, 'home');
  let homeSteps = 0;
  while (homeSteps < STEP_LIMIT - steps) {
    const { arrived, events } = autopilotStep(state, home.x, home.y, STEP);
    steps += 1;
    homeSteps += 1;
    if (events & EVENT_DESTROYED) return steps;
    if (arrived || state.docked === 'home') break;
  }
  checkHomecoming(state);
  return steps;
}

/**
 * Fly the opening of the mission: the first two survey targets, then hold near
 * the third, so the frame shows a ship mid-flight with a filled discovery log.
 */
function flyOpening(world) {
  const state = world.state;
  let steps = 0;
  const first = nextTarget(state);
  if (first) {
    const leg = flyToAndScan(world, first, STEP_LIMIT - steps);
    steps += leg.steps;
  }
  const second = nextTarget(state);
  if (second) {
    const leg = flyToAndScan(world, second, STEP_LIMIT - steps);
    steps += leg.steps;
  }
  // Hold near the third target without scanning it: mid-flight, HUD full.
  const third = nextTarget(state);
  if (third) {
    let held = 0;
    while (held < 60 * 8) {
      const { arrived } = autopilotStep(state, third.x, third.y, STEP);
      held += 1;
      if (arrived) break;
    }
    steps += held;
  }
  return steps;
}

/**
 * Set `world` to the named scene (start, play, map or finish; any other name is
 * start) and return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'play' || name === 'map') {
    flyOpening(world);
    return { screen: name === 'map' ? SCREEN_CHART : SCREEN_PLAY };
  }
  if (name === 'finish') {
    flyFullMission(world);
    return { screen: SCREEN_FINISHED };
  }
  state.elapsed = 2;
  return { screen: SCREEN_TITLE };
}
