import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node prepare-playtest.mjs <playtest-runner>');
let source = readFileSync(file, 'utf8');
const marker = '    page.setDefaultTimeout(timeout);';
if (!source.includes(marker)) throw new Error('Could not locate the skill runner page setup hook.');

// Route selection intentionally reloads the page. A background music request
// interrupted by that navigation is not a missing game asset.
const oldFailedRequest = "    page.on('requestfailed', req => report.errors.push(\n      new URL(req.url()).pathname + ' ' + req.failure()?.errorText));";
const newFailedRequest = [
  "    page.on('requestfailed', req => {",
  "      const pathname = new URL(req.url()).pathname;",
  "      const reason = req.failure()?.errorText || '';",
  "      // Switching routes reloads the document and may cancel an in-flight background music stream.",
  "      if (reason === 'net::ERR_ABORTED' && /\\.(mp3|ogg|wav|m4a)$/i.test(pathname)) return;",
  "      report.errors.push(pathname + ' ' + reason);",
  "    });"
].join('\n');
if (source.includes(oldFailedRequest)) source = source.replace(oldFailedRequest, newFailedRequest);
else if (!source.includes('Switching routes reloads the document')) {
  throw new Error('Could not locate the playtest failed-request handler.');
}

if (!source.includes('window.__stradaPlaytestHookInstalled')) {
  const hook = [
    marker,
    "    await page.addInitScript(() => {",
    "      const originalConsoleError = console.error.bind(console);",
    "      console.error = (...args) => {",
    "        const message = String(args[0] ?? '');",
    "        if (message.includes('BufferGeometry.computeBoundingSphere') && message.includes('NaN')) {",
    "          const geometry = args.find(value => value?.isBufferGeometry);",
    "          const attribute = geometry?.getAttribute?.('position');",
    "          const array = attribute?.array;",
    "          let invalidCount = 0;",
    "          const examples = [];",
    "          if (array) for (let i = 0; i < array.length; i++) {",
    "            if (!Number.isFinite(array[i])) {",
    "              invalidCount++;",
    "              if (examples.length < 9) examples.push({index:i,value:String(array[i])});",
    "            }",
    "          }",
    "          originalConsoleError('[STRADA_GEOMETRY_DIAGNOSTIC] ' + JSON.stringify({",
    "            name:geometry?.name||null,type:geometry?.type||null,uuid:geometry?.uuid||null,",
    "            vertices:attribute?.count??null,invalidPositionValues:invalidCount,",
    "            examples,indexCount:geometry?.index?.count??null,drawRange:geometry?.drawRange??null,",
    "            stack:(new Error()).stack",
    "          }));",
    "          return;",
    "        }",
    "        originalConsoleError(...args);",
    "      };",
    "      window.__stradaPlaytestHookInstalled = true;",
    "      window.__playtest = true;",
    "      window.render_game_to_text = () => {",
    "        const app = window.app;",
    "        const s = window.state || app?.state;",
    "        const velocity = Number(s?.vel) || 0;",
    "        return JSON.stringify({ ready: !!s && app?.ready === true && !!app?.game, worldId: window.worldId ?? null, worldStyle: window.worldStyle ?? null, lane: s && Number.isFinite(s.l) ? Number(s.l.toFixed(2)) : null, moving: Math.abs(velocity) > 1.4, keyW: !!app?.input?.keys?.has('KeyW'), speedKmh: Math.round(Math.abs(velocity) * 3.6) });",
    "      };",
    "    });"
  ].join('\n');
  source = source.replace(marker, hook);
}

writeFileSync(file, source);
