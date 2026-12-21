import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node prepare-playtest.mjs <playtest-runner>');
let source = readFileSync(file, 'utf8');
const marker = '    page.setDefaultTimeout(timeout);';
if (!source.includes(marker)) throw new Error('Could not locate the skill runner page setup hook.');
if (!source.includes('window.render_game_to_text')) {
  const hook = marker + "\n    await page.addInitScript(() => {\n      let gameState, gameApp;\n      Object.defineProperty(window, 'state', { configurable: true, get: () => gameState, set: value => { gameState = value; } });\n      Object.defineProperty(window, 'app', { configurable: true, get: () => gameApp, set: value => { gameApp = value; } });\n      window.render_game_to_text = () => {\n        const s = gameState || gameApp?.state;\n        const velocity = Number(s?.vel) || 0;\n        return JSON.stringify({ ready: !!window.ready && !!s, lane: s && Number.isFinite(s.l) ? Number(s.l.toFixed(2)) : null, moving: Math.abs(velocity) > 1.4, speedKmh: Math.round(Math.abs(velocity) * 3.6) });\n      };\n    });";
  source = source.replace(marker, hook);
  writeFileSync(file, source);
}
