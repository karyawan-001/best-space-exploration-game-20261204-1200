// Scanning and the Atlas: what the ship's scanner finds, what it is worth, the
// discovery log, and the mission's progress from first scan to Atlas complete.
// Pure rules over the world state — no drawing, no browser — so the same scan
// always pays the same haul.

import { SCAN, SURVEY_TARGET_COUNT } from './config.js';
import { addLogLine, distanceBetween, setToast } from './world.js';
import { scanReach } from './physics.js';

/** The nearest body the scanner can reach that has not been charted yet, if any. */
export function scannableBody(state) {
  const ship = state.ship;
  let best = null;
  let bestDist = Infinity;
  const bodies = [...state.planets, ...state.sites];
  for (const body of bodies) {
    if (body.scanned) continue;
    if (body.kind === 'station' || body.kind === 'depot') continue;
    const dist = distanceBetween(ship, body);
    if (dist < scanReach(body) && dist < bestDist) {
      best = body;
      bestDist = dist;
    }
  }
  return best;
}

/** The Atlas percentage: the share of the five survey targets already charted. */
export function atlasPercent(state) {
  return Math.round((state.surveyCount / SURVEY_TARGET_COUNT) * 100);
}

/** One-line summary of the mission's phase, for the HUD's objective line. */
export function missionObjective(state) {
  if (state.mission === 'done') return 'Atlas complete — mission accomplished.';
  if (state.mission === 'return') return 'Survey complete — return to Home Beacon to close the Atlas.';
  const left = SURVEY_TARGET_COUNT - state.surveyCount;
  return `Survey ${left} more target${left === 1 ? '' : 's'} — then return to Home Beacon.`;
}

/**
 * Run the scanner on the nearest reachable uncharted body. Pays out its yield and
 * credits, writes the discovery log, and moves the mission on. Returns the body
 * charted, or null when nothing is in range or the scanner is still cooling down.
 */
export function performScan(state) {
  if (state.scanCooldown > 0) return null;
  const body = scannableBody(state);
  if (!body) return null;
  state.scanCooldown = SCAN.cooldown;
  body.scanned = true;
  const haul = [];
  for (const [resource, amount] of Object.entries(body.yield)) {
    state.resources[resource] = (state.resources[resource] ?? 0) + amount;
    haul.push(`+${amount} ${resourceLabel(resource)}`);
  }
  if (body.credits > 0) {
    state.resources.credits += body.credits;
    haul.push(`+${body.credits} credits`);
  }
  addLogLine(state, `Charted ${body.name} — ${body.flavor}`);
  if (haul.length > 0) addLogLine(state, `  ${body.name}: ${haul.join(', ')}.`);
  if (body.survey) {
    state.surveyed[body.id] = true;
    state.surveyCount += 1;
    addLogLine(state, `  Survey ${state.surveyCount}/${SURVEY_TARGET_COUNT} logged to the Atlas.`);
    if (state.surveyCount >= SURVEY_TARGET_COUNT) {
      state.mission = 'return';
      addLogLine(state, 'All survey targets charted. Bring the Atlas home to Home Beacon.');
    }
  }
  setToast(state, `Scanned ${body.name}${haul.length > 0 ? ` — ${haul.join(', ')}` : ''}`);
  return body;
}

/** The display name of a resource key. */
export function resourceLabel(resource) {
  if (resource === 'helium3') return 'Helium-3';
  if (resource === 'xenocrystal') return 'Xenocrystal';
  if (resource === 'relic') return 'Relic';
  return resource;
}

/**
 * The homecoming: when the survey is done and the ship is docked at Home Beacon,
 * the Atlas closes at 100% and the mission is complete. Returns true on completion.
 */
export function checkHomecoming(state) {
  if (state.mission !== 'return') return false;
  if (state.docked !== 'home') return false;
  state.mission = 'done';
  addLogLine(state, 'Atlas delivered at Home Beacon. The Veil Reach is charted — 100%.');
  setToast(state, 'Atlas complete — 100%!');
  return true;
}
