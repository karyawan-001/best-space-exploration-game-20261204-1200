// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between six screens: title, play, paused,
// star chart, mission complete and ship lost.
//
// ?seed=N fixes the Veil Reach. ?shot=start|play|map|finish (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { FIELD, STEP, WORLD } from './config.js';
import { createRandom } from './random.js';
import { createWorld, findBody } from './world.js';
import { EVENT_DESTROYED, EVENT_DOCKED, EVENT_FUEL_EMPTY, EVENT_HIT, EVENT_UNDOCKED, autopilotStep, stepShip } from './physics.js';
import { checkHomecoming, performScan, scannableBody } from './scan.js';
import { ACTION_CHART, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_SCAN, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_CHART, SCREEN_FINISHED, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

/** A click on a body in scanner range scans it; anywhere else orders the autopilot there. */
function useClick(state, point, screen) {
  if (!point || screen !== SCREEN_PLAY) return;
  audio.ensure();
  const near = scannableBody(state);
  if (near) {
    const reach = near.radius + 190;
    const dx = point.x + cameraOffset(state).x - near.x;
    const dy = point.y + cameraOffset(state).y - near.y;
    if (Math.hypot(dx, dy) < reach) {
      if (performScan(state)) audio.scanBleep();
      return;
    }
  }
  state.autopilot = { x: point.x + cameraOffset(state).x, y: point.y + cameraOffset(state).y };
}

/** The camera's top-left corner, so a click on the screen maps back to the world. */
function cameraOffset(state) {
  return {
    x: Math.max(0, Math.min(WORLD.width - FIELD.width, state.ship.x - FIELD.width / 2)),
    y: Math.max(0, Math.min(WORLD.height - FIELD.height, state.ship.y - FIELD.height / 2)),
  };
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Survey 5 targets, then return to Home Beacon.');
  }

  function endGameLost() {
    screen = SCREEN_OVER;
    announce(`Ship lost. Atlas ${world.state.surveyCount} of 5 targets. Press R to fly again.`);
  }

  function endGameWon() {
    screen = SCREEN_FINISHED;
    audio.fanfare();
    announce('Atlas complete. The Veil Reach is charted.');
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) {
        audio.ensure();
        startGame();
      }
      return;
    }
    if (screen === SCREEN_OVER || screen === SCREEN_FINISHED) {
      if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (actions & ACTION_CHART) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_CHART;
        announce('Star chart open.');
      } else if (screen === SCREEN_CHART) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_SCAN) {
      if (performScan(world.state)) audio.scanBleep();
    }
    useClick(world.state, click, screen);
  }

  function step() {
    const state = world.state;
    if (screen === SCREEN_TITLE) return;
    const thrust = input.thrustVector();
    const brake = input.brakeHeld();
    let events;
    if (state.autopilot && (thrust.x !== 0 || thrust.y !== 0 || brake)) {
      state.autopilot = null;
    }
    if (state.autopilot) {
      const flown = autopilotStep(state, state.autopilot.x, state.autopilot.y, STEP);
      events = flown.events;
      if (flown.arrived) state.autopilot = null;
    } else {
      events = stepShip(state, thrust, brake, STEP);
    }
    audio.setThrust(state.ship.thrusting);
    if (events & EVENT_HIT) {
      audio.hitThud();
      announce(`Asteroid strike. Hull ${Math.ceil(state.ship.hull)}.`);
    }
    if (events & EVENT_FUEL_EMPTY) {
      announce('Fuel empty. Drifting.');
    }
    if (events & EVENT_DOCKED) {
      audio.dockChime();
      const station = findBody(state, state.docked);
      announce(`Docked at ${station ? station.name : 'station'}. Refuelling.`);
      if (checkHomecoming(state)) endGameWon();
    }
    if (events & EVENT_UNDOCKED) announce('Undocked.');
    if (events & EVENT_DESTROYED) endGameLost();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Lumen Drift. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
