// Lumen Drift — the program that hands this entry in for the
// best-space-exploration-game bounty (Node 22, standard library only).
//
// The game itself is the game/ folder next to this file: plain static files a
// desktop browser loads offline — game/index.html plus its ES modules, no
// library, no network request. This program copies game/ and screenshots/ into
// the output directory and writes dossier.json there with the vendored make.fun
// library, which is the summary the judge reads.
//
// Play it locally with `node serve.ts` and open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own limits: text_max_bytes is the only one that shapes the
// dossier's bytes. The rest refuse an entry the scorer would refuse — more
// than 4 screenshots, or one over 256 KiB; more than 993 files in game/, or
// 48 MiB of game files in all; or a path under game/ over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

handIn();

function handIn(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  }
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier stops at the first thing it refuses; say all of them, so a
    // local run shows everything to fix at once, and exit 1.
    console.error(formatRefusalReport(outDir, 'game', caps, err));
    process.exitCode = 1;
  }
}

// ---- listing every refusal, not just the first one ----

type Problem = string;

function prettyCount(value: number): string {
  return value.toLocaleString('en-US');
}

/** Read a directory's entries, or record that it could not be read and yield none. */
function readEntries(path: string, shown: string, problems: Problem[]) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    problems.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * The game/ (or app/) tree, checked the way buildDossier walks it: every file,
 * directory and link counts as an entry, file sizes add up, and a path over the
 * cap is named. Appends one line per problem found.
 */
function checkHandedInTree(dir: string, root: 'game' | 'app', caps: DossierCaps, problems: Problem[]): void {
  const treeRoot = join(dir, root);
  const limitFor = (kind: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (caps as unknown as Record<string, number | undefined>)[`${root}_${kind}`];
  const maxEntries = limitFor('max_files') ?? Infinity;
  const maxBytes = limitFor('max_bytes') ?? Infinity;
  const maxPath = limitFor('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDir(treeRoot)) {
    problems.push(`dossier: ${root}/ is missing or not a directory (a directory of static files, its index.html at its root)`);
    return;
  }
  const files: { path: string; bytes: number }[] = [];
  const dirs: string[] = [];
  const overlong: Problem[] = [];
  const perTopLevel = new Map<string, number>();
  let entries = 0;

  const walk = (rel: string): void => {
    const shown = rel === '' ? `${root}/` : `${root}/${rel}/`;
    for (const entry of readEntries(rel === '' ? treeRoot : join(treeRoot, rel), shown, problems)) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (Buffer.byteLength(path) > maxPath) {
        overlong.push(`dossier cap: ${root}/${path} is a path of ${prettyCount(Buffer.byteLength(path))} bytes (max ${prettyCount(maxPath)})`);
      }
      entries += 1;
      if (rel !== '') perTopLevel.set(path.split('/')[0]!, (perTopLevel.get(path.split('/')[0]!) ?? 0) + 1);
      const info = lstatSync(join(treeRoot, path));
      if (info.isDirectory()) {
        dirs.push(path);
        walk(path);
      } else if (info.isFile()) {
        files.push({ path, bytes: info.size });
      } else {
        problems.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
      }
    }
  };
  walk('');

  problems.push(...overlong.slice(0, 5));
  if (overlong.length > 5) {
    problems.push(`dossier cap: ... and ${prettyCount(overlong.length - 5)} more paths under ${root}/ over ${prettyCount(maxPath)} bytes`);
  }
  if (entries > maxEntries) {
    const biggest = [...perTopLevel.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([top, count]) => `${root}/${top}/ (${prettyCount(count)})`);
    problems.push(
      `dossier cap: ${root}/ has ${prettyCount(entries)} files and directories (max ${prettyCount(maxEntries)})` +
        (biggest.length > 0 ? `; the most in ${biggest.join(', ')}` : ''),
    );
  }
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  if (totalBytes > maxBytes) {
    const largest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((file) => `${root}/${file.path} (${prettyCount(file.bytes)} bytes)`);
    problems.push(`dossier cap: ${root}/'s files come to ${prettyCount(totalBytes)} bytes (max ${prettyCount(maxBytes)}); the largest: ${largest.join(', ')}`);
  }
  const indexPage = files.find((file) => file.path === 'index.html');
  if (dirs.includes('index.html')) problems.push(`dossier: ${root}/index.html is a directory, not the page`);
  else if (indexPage === undefined) problems.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
  else if (indexPage.bytes > INDEX_HTML_MAX_BYTES) {
    problems.push(`dossier cap: ${root}/index.html is ${prettyCount(indexPage.bytes)} bytes (max ${prettyCount(INDEX_HTML_MAX_BYTES)})`);
  }
}

/**
 * screenshots/, checked the way buildDossier reads it: plain files whose names
 * do not start with '.', in name order; each a PNG or JPEG under the cap, with
 * a name of letters, digits and . _ - . Appends one line per problem found.
 */
function checkScreenshots(dir: string, caps: DossierCaps, problems: Problem[]): void {
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    problems.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return;
  }
  const names = readEntries(shotsDir, 'screenshots/', problems)
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
  if (names.length === 0) problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (names.length > maxShots) {
    problems.push(`dossier cap: screenshots/ has ${prettyCount(names.length)} files (max ${prettyCount(maxShots)}): ${names.join(', ')}`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of names) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxShotBytes) {
      problems.push(`dossier cap: screenshots/${name} is ${prettyCount(bytes)} bytes (max ${prettyCount(maxShotBytes)})`);
    }
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
  }
}

/** Every refusal buildDossier would make of `dir` under `caps`, one line each. */
function collectAllRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): Problem[] {
  const problems: Problem[] = [];
  checkHandedInTree(dir, root, caps, problems);
  checkScreenshots(dir, caps, problems);
  return problems;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal found, then buildDossier's own words. */
function formatRefusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let problems: Problem[] = [];
  try {
    problems = collectAllRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${problems.length === 1 ? '1 reason' : `${problems.length} reasons`}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
