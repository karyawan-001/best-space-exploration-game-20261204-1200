// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. A camera follows the SS Lumen across the Veil Reach;
// the HUD, the discovery log, the minimap and the star chart are drawn in screen
// space, so they stay readable whatever the ship is flying past.

import { CONTROLS_HINT, FIELD, FONT, PALETTE, SHIP, SURVEY_TARGET_COUNT, WORLD } from './config.js';
import { atlasPercent, missionObjective, scannableBody } from './scan.js';
import { distanceBetween } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_CHART = 'chart';
export const SCREEN_FINISHED = 'finished';
export const SCREEN_OVER = 'over';

const NEBULA_COLORS = ['#3b2a6b', '#123a5c', '#4a1f3d'];
const MAP = { x: 200, y: 90, width: 880, height: 520 };
const MINIMAP = { x: 1036, y: 556, width: 220, height: 150 };

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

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

  function font(size, weight) {
    const key = `${weight ?? ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** Text with a dark outline, so it stays legible over bright planet discs. */
  function haloText(value, x, y, size, color, align, weight) {
    context.save();
    context.font = font(size, weight);
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.lineWidth = 4;
    context.lineJoin = 'round';
    context.strokeStyle = 'rgba(5,7,15,0.9)';
    context.strokeText(value, x, y);
    context.fillStyle = color;
    context.fillText(value, x, y);
    context.restore();
  }

  /** Word-wrap `value` into lines no wider than `maxWidth`, at the given size. */
  function wrapLines(value, maxWidth, size, weight) {
    context.font = font(size, weight);
    const words = value.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const trial = line === '' ? word : `${line} ${word}`;
      if (context.measureText(trial).width <= maxWidth || line === '') line = trial;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line !== '') lines.push(line);
    return lines;
  }

  /** The camera's top-left corner in world units, following the ship. */
  function cameraFor(state) {
    return {
      x: Math.max(0, Math.min(WORLD.width - FIELD.width, state.ship.x - FIELD.width / 2)),
      y: Math.max(0, Math.min(WORLD.height - FIELD.height, state.ship.y - FIELD.height / 2)),
    };
  }

  /** Screen-space stars with parallax: near stars drift more than far ones. */
  function drawStars(state, camera) {
    for (const star of state.stars) {
      let sx = (star.x - camera.x * star.layer) % FIELD.width;
      if (sx < 0) sx += FIELD.width;
      let sy = (star.y - camera.y * star.layer) % FIELD.height;
      if (sy < 0) sy += FIELD.height;
      context.globalAlpha = 0.45 + 0.4 * Math.sin(state.elapsed * 1.5 + star.twinkle);
      context.fillStyle = '#dfe8ff';
      context.fillRect(sx, sy, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  /** World-space nebula washes, drawn inside the camera transform. */
  function drawNebulae(state) {
    for (const nebula of state.nebulae) {
      const gradient = context.createRadialGradient(nebula.x, nebula.y, 0, nebula.x, nebula.y, nebula.radius);
      gradient.addColorStop(0, NEBULA_COLORS[nebula.hue]);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalAlpha = 0.55;
      context.fillStyle = gradient;
      context.fillRect(nebula.x - nebula.radius, nebula.y - nebula.radius, nebula.radius * 2, nebula.radius * 2);
      context.globalAlpha = 1;
    }
  }

  function drawPlanet(planet) {
    const gradient = context.createRadialGradient(
      planet.x - planet.radius * 0.35, planet.y - planet.radius * 0.35, planet.radius * 0.1,
      planet.x, planet.y, planet.radius,
    );
    gradient.addColorStop(0, planet.color);
    gradient.addColorStop(1, planet.dark);
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
    context.fill();
    if (planet.ring) {
      context.strokeStyle = 'rgba(232, 222, 255, 0.75)';
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(planet.x, planet.y, planet.radius * 1.7, planet.radius * 0.42, -0.35, 0, Math.PI * 2);
      context.stroke();
    }
    if (planet.kind === 'gas') {
      context.strokeStyle = 'rgba(255,255,255,0.22)';
      context.lineWidth = 6;
      for (const band of [-0.45, -0.1, 0.28]) {
        context.beginPath();
        context.ellipse(planet.x, planet.y + planet.radius * band, planet.radius * 0.92, planet.radius * 0.16, 0, 0, Math.PI * 2);
        context.stroke();
      }
    }
    if (planet.kind === 'ocean') {
      context.strokeStyle = 'rgba(255,255,255,0.35)';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(planet.x, planet.y, planet.radius * 0.72, Math.PI * 1.15, Math.PI * 1.7);
      context.stroke();
    }
    if (planet.kind === 'ice') {
      context.fillStyle = 'rgba(255,255,255,0.75)';
      context.beginPath();
      context.ellipse(planet.x, planet.y - planet.radius * 0.82, planet.radius * 0.5, planet.radius * 0.18, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = 'rgba(0,0,0,0.28)';
    for (const crater of planet.craters) {
      context.beginPath();
      context.arc(planet.x + crater.x, planet.y + crater.y, crater.r, 0, Math.PI * 2);
      context.fill();
    }
    if (planet.kind === 'volcanic') {
      context.fillStyle = '#ffb347';
      context.beginPath();
      context.arc(planet.x + planet.radius * 0.3, planet.y - planet.radius * 0.2, 3.5, 0, Math.PI * 2);
      context.arc(planet.x - planet.radius * 0.45, planet.y + planet.radius * 0.35, 2.5, 0, Math.PI * 2);
      context.fill();
    }
    // A scanned world wears a small gold tick; a survey target wears a gold ring.
    if (planet.scanned) {
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(planet.x, planet.y, planet.radius + 7, 0, Math.PI * 2);
      context.stroke();
    } else if (planet.survey) {
      context.strokeStyle = 'rgba(255,209,102,0.5)';
      context.setLineDash([6, 6]);
      context.lineWidth = 2;
      context.beginPath();
      context.arc(planet.x, planet.y, planet.radius + 7, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    text(planet.name, planet.x, planet.y + planet.radius + 22, 16, PALETTE.text, 'center', '600 ');
  }

  function drawSite(state, site) {
    if (site.kind === 'anomaly') {
      const pulse = 1 + 0.12 * Math.sin(state.elapsed * 2.4);
      context.strokeStyle = '#c58cff';
      context.lineWidth = 3;
      for (let ring = 0; ring < 3; ring += 1) {
        context.globalAlpha = 0.9 - ring * 0.25;
        context.beginPath();
        context.arc(site.x, site.y, (site.radius * (0.55 + ring * 0.35)) * pulse, state.elapsed * (0.6 + ring * 0.2), state.elapsed * (0.6 + ring * 0.2) + Math.PI * 1.4);
        context.stroke();
      }
      context.globalAlpha = 1;
      context.fillStyle = '#e9d5ff';
      context.beginPath();
      context.arc(site.x, site.y, 7, 0, Math.PI * 2);
      context.fill();
    } else if (site.kind === 'wreck') {
      context.fillStyle = '#4a4f5e';
      context.save();
      context.translate(site.x, site.y);
      context.rotate(0.5);
      context.fillRect(-26, -8, 52, 16);
      context.fillRect(-14, 8, 22, 10);
      context.restore();
      context.fillStyle = '#ffb347';
      context.globalAlpha = Math.sin(state.elapsed * 3) > 0 ? 1 : 0.25;
      context.beginPath();
      context.arc(site.x + 18, site.y - 12, 3.5, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    } else if (site.kind === 'depot') {
      context.fillStyle = '#2a3a5c';
      context.fillRect(site.x - 16, site.y - 16, 32, 32);
      context.strokeStyle = PALETTE.fuel;
      context.lineWidth = 2;
      context.strokeRect(site.x - 16, site.y - 16, 32, 32);
      text('F', site.x, site.y + 6, 18, PALETTE.fuel, 'center', '700 ');
    } else {
      // Home Beacon: a station hexagon, a turning ring, and a pulsing beacon light.
      context.fillStyle = '#2a3a5c';
      context.beginPath();
      for (let corner = 0; corner < 6; corner += 1) {
        const angle = (corner / 6) * Math.PI * 2 + Math.PI / 6;
        const px = site.x + Math.cos(angle) * site.radius * 0.8;
        const py = site.y + Math.sin(angle) * site.radius * 0.8;
        if (corner === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.strokeStyle = '#7fd4ff';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(site.x, site.y, site.radius + 6, state.elapsed * 0.5, state.elapsed * 0.5 + Math.PI * 1.5);
      context.stroke();
      context.fillStyle = '#ffd166';
      context.globalAlpha = 0.6 + 0.4 * Math.sin(state.elapsed * 2);
      context.beginPath();
      context.arc(site.x, site.y, 5, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    if (site.scanned) {
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(site.x, site.y, site.radius + 8, 0, Math.PI * 2);
      context.stroke();
    }
    text(site.name, site.x, site.y + site.radius + 22, 16, PALETTE.text, 'center', '600 ');
  }

  function drawAsteroid(rock) {
    context.fillStyle = '#6b7280';
    context.beginPath();
    for (let index = 0; index < rock.corners.length; index += 1) {
      const angle = (index / rock.corners.length) * Math.PI * 2;
      const reach = rock.radius * rock.corners[index];
      const px = rock.x + Math.cos(angle) * reach;
      const py = rock.y + Math.sin(angle) * reach;
      if (index === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.fillStyle = '#4b5563';
    context.beginPath();
    context.arc(rock.x - rock.radius * 0.25, rock.y - rock.radius * 0.2, rock.radius * 0.3, 0, Math.PI * 2);
    context.fill();
  }

  function drawShip(state) {
    const ship = state.ship;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      context.fillStyle = PALETTE.flame;
      context.beginPath();
      context.moveTo(-SHIP.radius * 0.8, -6);
      context.lineTo(-SHIP.radius * 1.9 - Math.random() * 6, 0);
      context.lineTo(-SHIP.radius * 0.8, 6);
      context.closePath();
      context.fill();
    }
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(SHIP.radius * 1.4, 0);
    context.lineTo(-SHIP.radius, -SHIP.radius * 0.85);
    context.lineTo(-SHIP.radius * 0.45, 0);
    context.lineTo(-SHIP.radius, SHIP.radius * 0.85);
    context.closePath();
    context.fill();
    context.fillStyle = '#7fd4ff';
    context.beginPath();
    context.arc(SHIP.radius * 0.35, 0, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
    if (ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0) {
      context.strokeStyle = 'rgba(127,212,255,0.8)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(ship.x, ship.y, SHIP.radius + 8, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawWorld(state, camera) {
    drawStars(state, camera);
    context.save();
    context.translate(-camera.x, -camera.y);
    drawNebulae(state);
    for (const rock of state.asteroids) drawAsteroid(rock);
    for (const planet of state.planets) drawPlanet(planet);
    for (const site of state.sites) drawSite(state, site);
    // The scanner's reach around the body it can chart right now.
    const target = scannableBody(state);
    if (target) {
      context.strokeStyle = PALETTE.scanRing;
      context.setLineDash([8, 6]);
      context.lineWidth = 2;
      context.beginPath();
      context.arc(target.x, target.y, target.radius + 12, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    if (state.autopilot) {
      context.strokeStyle = 'rgba(255,209,102,0.85)';
      context.setLineDash([4, 8]);
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(state.ship.x, state.ship.y);
      context.lineTo(state.autopilot.x, state.autopilot.y);
      context.stroke();
      context.setLineDash([]);
      context.beginPath();
      context.arc(state.autopilot.x, state.autopilot.y, 12, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(state.autopilot.x - 18, state.autopilot.y);
      context.lineTo(state.autopilot.x + 18, state.autopilot.y);
      context.moveTo(state.autopilot.x, state.autopilot.y - 18);
      context.lineTo(state.autopilot.x, state.autopilot.y + 18);
      context.stroke();
    }
    drawShip(state);
    context.restore();
  }

  function bar(x, y, width, height, fraction, color, label, valueText) {
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x, y, width * Math.max(0, Math.min(1, fraction)), height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x, y, width, height);
    text(label, x, y - 6, 13, PALETTE.muted, 'left', '600 ');
    text(valueText, x + width, y - 6, 13, PALETTE.text, 'right', '600 ');
  }

  function drawHud(state) {
    const ship = state.ship;
    // Top panel, three rows that never touch: row 1 labels + resource line,
    // row 2 the FUEL/HULL bars, row 3 the objective (centred) + survey/time.
    // No title here — "LUMEN DRIFT" already heads the title screen.
    context.fillStyle = 'rgba(10,16,30,0.72)';
    context.fillRect(0, 0, FIELD.width, 72);
    bar(16, 30, 220, 12, ship.fuel / SHIP.fuelMax, PALETTE.fuel, 'FUEL', `${Math.ceil(ship.fuel)}`);
    bar(260, 30, 220, 12, ship.hull / SHIP.hullMax, PALETTE.hull, 'HULL', `${Math.ceil(ship.hull)}`);
    const objective = missionObjective(state);
    text(objective, FIELD.width / 2, 60, 15, PALETTE.text, 'center');
    const atlas = atlasPercent(state);
    const resources = state.resources;
    const resourceText = `ATLAS ${atlas}%   CREDITS ${resources.credits}   He-3 ${resources.helium3}   XENO ${resources.xenocrystal}   RELIC ${resources.relic}`;
    text(resourceText, FIELD.width - 16, 24, 15, PALETTE.text, 'right');
    text(`SURVEY ${state.surveyCount}/${SURVEY_TARGET_COUNT}  ·  TIME ${formatTime(state.elapsed)}`, FIELD.width - 16, 60, 13, PALETTE.muted, 'right');
    // Status alerts live at the bottom centre, clear of the bars and the
    // objective — they used to share the top panel and cross the HULL bar.
    const statusY = FIELD.height - 120;
    if (state.docked) {
      const station = state.sites.find((site) => site.id === state.docked);
      haloText(`DOCKED — ${station ? station.name : state.docked} · refuelling… · thrust to undock`, FIELD.width / 2, statusY, 13, PALETTE.fuel, 'center');
    } else if (ship.fuel <= 0) {
      haloText('FUEL EMPTY — drifting. Press R to restart the run.', FIELD.width / 2, statusY, 13, PALETTE.danger, 'center');
    } else if (ship.fuel < 25) {
      haloText('LOW FUEL — dock at Home Beacon or a depot.', FIELD.width / 2, statusY, 13, PALETTE.danger, 'center');
    }
    drawLog(state);
    drawMinimap(state);
    text(CONTROLS_HINT, 16, FIELD.height - 14, 12, PALETTE.dim, 'left');
    const near = scannableBody(state);
    if (near && !state.docked) {
      text(`Press E or click ${near.name} to scan`, FIELD.width / 2, FIELD.height - 56, 17, PALETTE.scanRing, 'center', '600 ');
    }
    if (state.toastTimer > 0) {
      context.globalAlpha = Math.min(1, state.toastTimer);
      text(state.toast, FIELD.width / 2, FIELD.height - 84, 16, PALETTE.accent, 'center', '600 ');
      context.globalAlpha = 1;
    }
  }

  function drawLog(state) {
    const x = 1000;
    const y = 84;
    const width = 264;
    const entries = state.log.slice(-7);
    const wrapped = [];
    for (const entry of entries) {
      const lines = wrapLines(entry.text, width - 24, 13);
      wrapped.push(...lines);
    }
    const visible = wrapped.slice(-9);
    const height = 30 + visible.length * 17 + 10;
    context.fillStyle = 'rgba(10,16,30,0.78)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x, y, width, height);
    text('DISCOVERY LOG', x + 12, y + 20, 13, PALETTE.accent, 'left', '700 ');
    for (let index = 0; index < visible.length; index += 1) {
      text(visible[index], x + 12, y + 42 + index * 17, 13, PALETTE.text, 'left');
    }
  }

  function drawMinimap(state) {
    const scaleX = MINIMAP.width / WORLD.width;
    const scaleY = MINIMAP.height / WORLD.height;
    context.fillStyle = 'rgba(10,16,30,0.78)';
    context.fillRect(MINIMAP.x, MINIMAP.y, MINIMAP.width, MINIMAP.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(MINIMAP.x, MINIMAP.y, MINIMAP.width, MINIMAP.height);
    text('VEIL REACH', MINIMAP.x + 6, MINIMAP.y - 6, 11, PALETTE.muted, 'left', '700 ');
    for (const planet of state.planets) {
      context.fillStyle = planet.scanned ? PALETTE.accent : planet.color;
      context.beginPath();
      context.arc(MINIMAP.x + planet.x * scaleX, MINIMAP.y + planet.y * scaleY, planet.scanned ? 4 : 3, 0, Math.PI * 2);
      context.fill();
    }
    for (const site of state.sites) {
      context.fillStyle = site.kind === 'station' ? '#7fd4ff' : site.kind === 'anomaly' ? '#c58cff' : '#93a3bd';
      context.fillRect(MINIMAP.x + site.x * scaleX - 2, MINIMAP.y + site.y * scaleY - 2, 4, 4);
    }
    context.strokeStyle = PALETTE.text;
    context.lineWidth = 1;
    context.strokeRect(
      MINIMAP.x + (state.ship.x - FIELD.width / 2) * scaleX,
      MINIMAP.y + (state.ship.y - FIELD.height / 2) * scaleY,
      FIELD.width * scaleX,
      FIELD.height * scaleY,
    );
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(MINIMAP.x + state.ship.x * scaleX, MINIMAP.y + state.ship.y * scaleY, 3.5, 0, Math.PI * 2);
    context.fill();
  }

  function drawChart(state) {
    context.fillStyle = 'rgba(5,7,15,0.88)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('STAR CHART — VEIL REACH', FIELD.width / 2, 48, 30, PALETTE.text, 'center', '700 ');
    text('M to close · gold ring: survey target · gold tick: charted', FIELD.width / 2, 74, 15, PALETTE.muted, 'center');
    const scaleX = MAP.width / WORLD.width;
    const scaleY = MAP.height / WORLD.height;
    context.fillStyle = '#0a0e1e';
    context.fillRect(MAP.x, MAP.y, MAP.width, MAP.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(MAP.x, MAP.y, MAP.width, MAP.height);
    const toMap = (wx, wy) => ({ x: MAP.x + wx * scaleX, y: MAP.y + wy * scaleY });
    for (const rock of state.asteroids) {
      context.fillStyle = '#4b5563';
      const point = toMap(rock.x, rock.y);
      context.fillRect(point.x - 1, point.y - 1, 2, 2);
    }
    for (const planet of state.planets) {
      const point = toMap(planet.x, planet.y);
      const radius = Math.max(6, planet.radius * scaleX * 2.4);
      context.fillStyle = planet.color;
      context.beginPath();
      context.arc(point.x, point.y, radius, 0, Math.PI * 2);
      context.fill();
      // Label below the disc, centred, with a dark halo — beside the disc the
      // first letter used to hide behind the planet ("Ibris" lost its "I").
      haloText(`${planet.scanned ? '✓ ' : ''}${planet.name}`, point.x, point.y + radius + 18, 14, planet.scanned ? PALETTE.accent : PALETTE.text, 'center', planet.survey ? '700 ' : '');
    }
    for (const site of state.sites) {
      const point = toMap(site.x, site.y);
      context.fillStyle = site.kind === 'station' ? '#7fd4ff' : site.kind === 'anomaly' ? '#c58cff' : site.kind === 'wreck' ? '#ffb347' : '#3ddc97';
      context.beginPath();
      context.arc(point.x, point.y, 5, 0, Math.PI * 2);
      context.fill();
      haloText(`${site.scanned ? '✓ ' : ''}${site.name}`, point.x + 10, point.y + 5, 14, PALETTE.text, 'left');
    }
    const shipPoint = toMap(state.ship.x, state.ship.y);
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.moveTo(shipPoint.x, shipPoint.y - 8);
    context.lineTo(shipPoint.x - 6, shipPoint.y + 6);
    context.lineTo(shipPoint.x + 6, shipPoint.y + 6);
    context.closePath();
    context.fill();
    // The ship's own label sits below her, never across a planet: when she is
    // on top of a world the triangle alone marks her, and the planet's own
    // label below the disc stays readable.
    const overPlanet = state.planets.some((planet) => {
      const point = toMap(planet.x, planet.y);
      const radius = Math.max(6, planet.radius * scaleX * 2.4);
      return Math.hypot(shipPoint.x - point.x, shipPoint.y - point.y) < radius + 16;
    });
    if (!overPlanet) {
      haloText('SS LUMEN', shipPoint.x, shipPoint.y + 24, 14, '#ffffff', 'center', '700 ');
    }
    text(
      `ATLAS ${atlasPercent(state)}% · SURVEY ${state.surveyCount}/${SURVEY_TARGET_COUNT} · CREDITS ${state.resources.credits} · He-3 ${state.resources.helium3} · XENO ${state.resources.xenocrystal} · RELIC ${state.resources.relic}`,
      FIELD.width / 2, MAP.y + MAP.height + 34, 15, PALETTE.text, 'center',
    );
    text(missionObjective(state), FIELD.width / 2, MAP.y + MAP.height + 58, 15, PALETTE.accent, 'center');
    drawLog(state);
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 680;
    const height = 150 + lines.length * 26 + 70;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(10,16,30,0.92)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent ?? PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 62, 44, accent ?? PALETTE.text, 'center', '700 ');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 108 + index * 26, 18, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 18, PALETTE.accent, 'center', '600 ');
  }

  function drawTitle(state) {
    context.fillStyle = 'rgba(5,7,15,0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const width = 720;
    const height = 430;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(10,16,30,0.94)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text('LUMEN DRIFT', FIELD.width / 2, y + 78, 58, PALETTE.accent, 'center', '800 ');
    text('Chart the Veil Reach', FIELD.width / 2, y + 112, 22, PALETTE.text, 'center');
    text('Survey ship SS Lumen · Home Beacon', FIELD.width / 2, y + 150, 16, PALETTE.muted, 'center');
    const briefing = [
      'Survey 5 targets — Aurelia, Thessa, Varkesh,',
      'Kestrel Wreck, Whisper Anomaly — then bring',
      'the Atlas home to Home Beacon for 100%.',
      'Mind the asteroids. Watch your fuel.',
    ];
    for (let index = 0; index < briefing.length; index += 1) {
      text(briefing[index], FIELD.width / 2, y + 192 + index * 24, 17, PALETTE.text, 'center');
    }
    text(CONTROLS_HINT, FIELD.width / 2, y + 318, 14, PALETTE.muted, 'center');
    text('Press Space or click to launch', FIELD.width / 2, y + height - 32, 20, PALETTE.accent, 'center', '700 ');
  }

  function drawFinished(state) {
    context.fillStyle = 'rgba(5,7,15,0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const resources = state.resources;
    const lines = [
      `Atlas 100% — the Veil Reach is charted.`,
      `Time ${formatTime(state.elapsed)}  ·  Credits ${resources.credits}`,
      `Helium-3 ${resources.helium3}  ·  Xenocrystal ${resources.xenocrystal}  ·  Relic ${resources.relic}`,
      `Survey ${state.surveyCount}/${SURVEY_TARGET_COUNT} targets  ·  Hull ${Math.ceil(state.ship.hull)}%  ·  Fuel ${Math.ceil(state.ship.fuel)}%`,
    ];
    drawPanel('ATLAS COMPLETE', lines, 'Press R to fly again', PALETTE.accent);
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const camera = cameraFor(state);
    drawWorld(state, camera);
    if (screen === SCREEN_TITLE) {
      drawHud(state);
      drawTitle(state);
      return;
    }
    if (screen === SCREEN_CHART) {
      drawChart(state);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The Veil Reach will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_FINISHED) {
      drawFinished(state);
    } else if (screen === SCREEN_OVER) {
      drawPanel('SHIP LOST', ['The SS Lumen broke apart on the rocks.', `Atlas ${atlasPercent(state)}%  ·  Credits ${state.resources.credits}`], 'Press R to fly again', PALETTE.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
