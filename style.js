// Your video style, read from STYLE.md before every job, and the subjects you already made videos about.
import { readFile, readdir } from 'node:fs/promises';
import { clean } from './scout.js';
import { WORKSHOP } from './paths.js';

const FILE = new URL('./STYLE.md', import.meta.url);
const WHO = { topics: 'scout', scripts: 'research', pictures: 'assets', editing: 'edit', posts: 'publish', results: 'analyse' }; // heading in STYLE.md: agent
export async function readStyle() {
  const out = { scout: [], research: [], assets: [], edit: [], publish: [], analyse: [] }; let to = null;
  try { for (const l of (await readFile(FILE, 'utf8')).split(/\r?\n/)) { const h = /^##\s+(.+?)\s*$/.exec(l), b = /^\s*[-*]\s+(.+)$/.exec(l); if (h) to = out[WHO[h[1].toLowerCase()]] || null; else if (b && to && to.length < 30) to.push(clean(b[1], 400)); } }
  catch (e) { console.error('STYLE.md could not be read:', e.message); }
  return out;
}
export const styleText = lines => lines?.length ? `\n\nThe studio's own style, taken from its finished videos. Follow it, unless an instruction from the studio owner says otherwise:\n${lines.map(l => `- ${l}`).join('\n')}` : '';

// The names of the folders in your own video workshop, if you set one, as plain subjects.
export async function madeBefore() {
  if (!WORKSHOP) return [];
  try { return (await readdir(WORKSHOP, { withFileTypes: true })).filter(e => e.isDirectory() && !/^[._]|node_modules/.test(e.name)).map(e => e.name.replace(/[-_]+/g, ' ').trim()).slice(0, 150); } catch (e) { console.error('Workshop:', e.message); return []; }
}
