import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node prepare-playtest.mjs <playtest-runner>');
let source = readFileSync(file, 'utf8');
const marker = '    page.setDefaultTimeout(timeout);';
if (!source.includes(marker)) throw new Error('Could not locate the skill runner page setup hook.');
if (!source.includes('window.__stradaPlaytestHookInstalled')) {
  const hook = marker + "\n    await page.addInitScript(() => {\n      window.__stradaPlaytestHookInstalled = true;\n      window.__playtest = true;\n      window.render_game_to_text = () => {\n        const app = window.app;\n        const s = window.state || app?.state;\n        const velocity = Number(s?.vel) || 0;\n        return JSON.stringify({ ready: !!s && app?.ready === true && !!app?.game, worldId: window.worldId ?? null, worldStyle: window.worldStyle ?? null, lane: s && Number.isFinite(s.l) ? Number(s.l.toFixed(2)) : null, moving: Math.abs(velocity) > 1.4, keyW: !!app?.input?.keys?.has('KeyW'), speedKmh: Math.round(Math.abs(velocity) * 3.6) });\n      };\n    });";
  source = source.replace(marker, hook);
  writeFileSync(file, source);
}
