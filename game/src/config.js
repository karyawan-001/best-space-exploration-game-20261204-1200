// Lumen Drift — every tuning number, colour and world definition in one place.
// The playfield is a fixed 1280x720 logical view; the world itself is a much
// larger star map (WORLD) that the camera pans across, so no rule below depends
// on the size of the browser window.

export const FIELD = { width: 1280, height: 720 };

/** The star map the SS Lumen explores, in world units. */
export const WORLD = { width: 4200, height: 3200 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 14,
  accel: 300,
  maxSpeed: 360,
  brake: 320,
  drag: 0.1,
  fuelMax: 100,
  fuelBurn: 1.5,
  hullMax: 100,
  hullHitDamage: 8,
  invulnerable: 1.6,
  dockRange: 110,
  dockSpeed: 70,
  refuelRate: 55,
};

/** How close the ship must be to chart a body, past the body's own edge. */
export const SCAN = { range: 130, cooldown: 0.6 };

/** The five bodies the Atlas needs before the mission can be closed at Home Beacon. */
export const SURVEY_TARGET_IDS = ['aurelia', 'thessa', 'varkesh', 'kestrel', 'whisper'];

export const SURVEY_TARGET_COUNT = SURVEY_TARGET_IDS.length;

/**
 * The six planets of the Veil Reach. `anchor` is where the planet sits before the
 * seed jitters it; `survey` marks the three planets the Atlas mission needs.
 * `yield` is what a scan pulls out of the planet, `credits` what the haul is worth.
 */
export const PLANETS = [
  {
    id: 'aurelia', name: 'Aurelia', kind: 'rocky',
    anchor: [1250, 880], radius: 46,
    color: '#d9a05b', dark: '#8a5a28',
    yield: { helium3: 12 }, credits: 60, survey: true,
    flavor: 'Iron-rich ridges hum with trapped Helium-3.',
  },
  {
    id: 'thessa', name: 'Thessa', kind: 'ocean',
    anchor: [2050, 720], radius: 58,
    color: '#3fb6c9', dark: '#155e6b',
    yield: { xenocrystal: 8 }, credits: 80, survey: true,
    flavor: 'Shallow seas hide Xenocrystal reefs.',
  },
  {
    id: 'varkesh', name: 'Varkesh', kind: 'gas',
    anchor: [3250, 950], radius: 96,
    color: '#9a7bd1', dark: '#4d3579', ring: true,
    yield: { helium3: 20 }, credits: 120, survey: true,
    flavor: 'Storm bands siphon Helium-3 from the upper clouds.',
  },
  {
    id: 'ibris', name: 'Ibris', kind: 'ice',
    anchor: [3650, 2150], radius: 40,
    color: '#cfe8f5', dark: '#6d97ad',
    yield: { helium3: 6 }, credits: 40, survey: false,
    flavor: 'Glacial plains, quiet and cold.',
  },
  {
    id: 'korr', name: 'Korr', kind: 'volcanic',
    anchor: [2650, 2550], radius: 52,
    color: '#e2603c', dark: '#7c2410',
    yield: { xenocrystal: 6 }, credits: 50, survey: false,
    flavor: 'Lava flows crack the crust open.',
  },
  {
    id: 'nym', name: 'Nym', kind: 'jungle',
    anchor: [1450, 2650], radius: 54,
    color: '#57b368', dark: '#235c31',
    yield: { xenocrystal: 10 }, credits: 70, survey: false,
    flavor: 'Canopy seas breathe beneath the clouds.',
  },
];

/**
 * The named sites: Home Beacon (start, free refuel, mission close), the derelict
 * Kestrel Wreck and the Whisper Anomaly (both survey targets), and two fuel depots.
 */
export const SITES = [
  {
    id: 'home', name: 'Home Beacon', kind: 'station',
    anchor: [600, 1600], radius: 34,
    flavor: 'Survey station and home port of the SS Lumen.',
  },
  {
    id: 'kestrel', name: 'Kestrel Wreck', kind: 'wreck',
    anchor: [2400, 1600], radius: 40,
    yield: { relic: 1 }, credits: 150, survey: true,
    flavor: 'Derelict surveyor Kestrel — its vault still holds a Relic.',
  },
  {
    id: 'whisper', name: 'Whisper Anomaly', kind: 'anomaly',
    anchor: [3850, 1350], radius: 44,
    yield: { relic: 1, xenocrystal: 15 }, credits: 200, survey: true,
    flavor: 'The anomaly whispers coordinates that are on no chart.',
  },
  {
    id: 'depot-alpha', name: 'Depot Alpha', kind: 'depot',
    anchor: [1750, 1950], radius: 26,
    flavor: 'Fuel depot. Dock to refuel.',
  },
  {
    id: 'depot-beta', name: 'Depot Beta', kind: 'depot',
    anchor: [3050, 2450], radius: 26,
    flavor: 'Fuel depot. Dock to refuel.',
  },
];

export const ASTEROIDS = {
  belt: { x: 3100, y: 2000, rx: 650, ry: 320, count: 50 },
  scatter: 40,
  minRadius: 10,
  maxRadius: 26,
};

/** How many background stars, and how many nebula washes the sky holds. */
export const SKY = { stars: 240, nebulae: 8 };

export const PALETTE = {
  backdrop: '#05070f',
  sky: '#0a0e1e',
  panel: '#10182b',
  panelEdge: '#2a3a5c',
  text: '#e8eef7',
  muted: '#93a3bd',
  dim: '#5d6c88',
  accent: '#ffd166',
  fuel: '#3ddc97',
  hull: '#ff6b6b',
  helium: '#7fd4ff',
  xeno: '#c58cff',
  relic: '#ffd166',
  ship: '#e8eef7',
  flame: '#ffb347',
  scanRing: '#7fd4ff',
  danger: '#ff6b6b',
  ok: '#3ddc97',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The briefing the title screen and the opening log entries carry. */
export const BRIEFING = [
  'SS Lumen, this is Home Beacon. The Veil Reach is uncharted.',
  'Survey 5 targets — Aurelia, Thessa, Varkesh, Kestrel Wreck, Whisper Anomaly —',
  'then bring the Atlas home. Watch your fuel. Mind the rocks.',
];

export const CONTROLS_HINT = 'WASD / arrows thrust · Click autopilot · E scan · M star chart · Space brake · P pause · R restart';
