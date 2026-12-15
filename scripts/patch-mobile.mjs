import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'upstream');

function read(relativePath) {
  const file = path.join(root, relativePath);
  if (!fs.existsSync(file)) throw new Error(`Missing upstream file: ${relativePath}`);
  return { file, content: fs.readFileSync(file, 'utf8') };
}

function write(file, content) {
  fs.writeFileSync(file, content, 'utf8');
}

// First-run defaults: metric units are the expected default for this edition.
{
  const { file, content } = read('src/main.js');
  if (!content.includes('imperial:true')) {
    throw new Error('Could not find the upstream speed-unit default; refusing to patch an unexpected source version.');
  }
  write(file, content.replace('imperial:true', 'imperial:false'));
}

// Load the mobile helper before the original game starts.
{
  const { file, content } = read('src/boot.js');
  if (!content.includes("import './mobile-enhancements.js'")) {
    write(file, "import './mobile-enhancements.js'\n" + content);
  }
}

// On the GitHub Pages project path, the initial gallery image must be relative.
{
  const { file, content } = read('index.html');
  write(file, content.replaceAll('src="/plates/', 'src="./plates/'));
}

// Append a small, isolated mobile layer; the original gameplay styles remain unchanged.
{
  const { file, content } = read('src/style.css');
  const mobileCss = `

/* STRADA mobile edition: larger, safer touch targets for iPhone landscape. */
#strada-mobile-tip{
  position:fixed;z-index:10;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 18px);
  transform:translateX(-50%);display:flex;align-items:center;gap:12px;
  width:max-content;max-width:calc(100vw - 28px);padding:11px 13px 11px 15px;
  color:#f6f4ed;background:rgba(10,15,19,.88);border:1px solid rgba(255,208,105,.48);
  border-radius:9px;box-shadow:0 8px 28px #0008;backdrop-filter:blur(12px);
  font:500 12px/1.35 system-ui,-apple-system,sans-serif;letter-spacing:.02em
}
#strada-mobile-tip button{
  flex:none;min-height:34px;padding:0 11px;border:1px solid #ffffff55;border-radius:6px;
  color:#ffcf70;font:700 10px/1 system-ui,-apple-system,sans-serif;letter-spacing:.08em
}
@media (orientation:landscape){#strada-mobile-tip{display:none!important}}
@media (pointer:coarse) and (orientation:landscape){
  #touch>div{bottom:calc(env(safe-area-inset-bottom,0px) + 14px);gap:12px}
  #touch button{
    width:clamp(58px,7.6vw,88px);height:clamp(58px,11vh,78px);
    border-radius:12px;background:rgba(12,18,23,.72);border-color:#ffffffa8;
    box-shadow:0 4px 16px #0005;backdrop-filter:blur(5px);font-size:clamp(11px,1.5vh,14px)
  }
  #touch .touchSteer{left:calc(env(safe-area-inset-left,0px) + 15px)}
  #touch .touchDrive{right:calc(env(safe-area-inset-right,0px) + 15px)}
  #touch .touchDrive button:first-child{width:54px!important;height:54px!important}
  #touch .touchDrive button:last-child{
    width:clamp(78px,8.8vw,104px)!important;height:clamp(92px,16vh,128px)!important
  }
  #touch .touchShift{bottom:calc(env(safe-area-inset-bottom,0px) + 16px)}
  #touch .touchShift button{min-width:48px;min-height:48px}
}
@media (pointer:coarse) and (orientation:portrait){
  #touch>div{bottom:calc(env(safe-area-inset-bottom,0px) + 13px);gap:8px}
  #touch button{min-width:48px;min-height:54px;background:rgba(12,18,23,.76);backdrop-filter:blur(5px)}
}
`;
  if (!content.includes('STRADA mobile edition: larger, safer touch targets')) {
    write(file, content + mobileCss);
  }
}

// A tiny touch-only helper: orientation guidance and optional screen-awake support.
{
  const file = path.join(root, 'src/mobile-enhancements.js');
  const helper = `const touchDevice = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

if (touchDevice) {
  document.documentElement.classList.add('strada-mobile');

  // Keep the display awake during play on browsers that implement Screen Wake Lock.
  let wakeLock = null;
  const requestWakeLock = async () => {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || wakeLock) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; }, { once: true });
    } catch {
      // Unsupported, denied, or interrupted: gameplay continues normally.
      wakeLock = null;
    }
  };

  document.addEventListener('pointerdown', requestWakeLock, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
    else if (wakeLock) {
      const current = wakeLock;
      wakeLock = null;
      current.release().catch(() => {});
    }
  });

  const showOrientationTip = () => {
    if (innerWidth >= innerHeight) {
      document.getElementById('strada-mobile-tip')?.remove();
      return;
    }
    let dismissed = false;
    try { dismissed = sessionStorage.getItem('strada-landscape-tip') === '1'; } catch {}
    if (dismissed || document.getElementById('strada-mobile-tip')) return;

    const tip = document.createElement('div');
    tip.id = 'strada-mobile-tip';
    tip.setAttribute('role', 'status');
    const message = document.createElement('span');
    message.textContent = 'Rotate your iPhone to landscape for a wider driving view.';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'GOT IT';
    close.addEventListener('click', () => {
      try { sessionStorage.setItem('strada-landscape-tip', '1'); } catch {}
      tip.remove();
    });
    tip.append(message, close);
    document.body.append(tip);
  };

  const loader = document.getElementById('load');
  if (loader) {
    const observer = new MutationObserver(() => {
      if (loader.hidden) {
        showOrientationTip();
        observer.disconnect();
      }
    });
    observer.observe(loader, { attributes: true, attributeFilter: ['hidden'] });
    if (loader.hidden) {
      showOrientationTip();
      observer.disconnect();
    }
  } else {
    document.addEventListener('DOMContentLoaded', showOrientationTip, { once: true });
  }

  addEventListener('orientationchange', () => {
    if (innerWidth >= innerHeight) document.getElementById('strada-mobile-tip')?.remove();
  });
}
`;
  fs.writeFileSync(file, helper, 'utf8');
}


// Install the companion module and connect it to the original game's live state.
{
  const source = fs.readFileSync(new URL('./mobile-extras.js', import.meta.url), 'utf8');
  write(path.join(root, 'src/mobile-extras.js'), source);
  const { file, content } = read('src/main.js');
  let updated = content;
  const importLine = "import {AudioDirector,tracks} from './audio.js'\n";
  if (!updated.includes("import {mountMobileExtras} from './mobile-extras.js'")) {
    if (!updated.includes(importLine)) throw new Error('Could not locate the main game import section.');
    updated = updated.replace(importLine, importLine + "import {mountMobileExtras} from './mobile-extras.js'\n");
  }
  if (!updated.includes('this.mobileExtras=mountMobileExtras(this)')) {
    if (!updated.includes('    this.ready=true\n')) throw new Error('Could not locate the game-ready hook.');
    updated = updated.replace('    this.ready=true\n', '    this.ready=true\n    this.mobileExtras=mountMobileExtras(this)\n');
  }
  if (!updated.includes('this.mobileExtras?.update(now)')) {
    if (!updated.includes('    if(document.hidden||this.lost||this.saving)return\n')) throw new Error('Could not locate the animation-loop hook.');
    updated = updated.replace('    if(document.hidden||this.lost||this.saving)return\n', '    if(document.hidden||this.lost||this.saving)return\n    this.mobileExtras?.update(now)\n');
  }
  write(file, updated);
}

// Append the companion overlay styling without changing the original HUD.
{
  const { file, content } = read('src/style.css');
  const extraCss = "\n\n/* STRADA+ dashboard: low-cost HTML telemetry and challenge overlay. */\n#strada-mobile-plus{position:fixed;z-index:8;top:calc(env(safe-area-inset-top,0px) + 7px);left:50%;transform:translateX(-50%);pointer-events:none;font-family:Bahnschrift,\"Segoe UI\",Arial,sans-serif;color:#f7f6ef}\n#strada-plus-toggle{pointer-events:auto;display:flex;align-items:center;gap:7px;min-height:29px;padding:0 12px;border:1px solid #ffffff5c;border-radius:20px;background:rgba(8,13,17,.82);box-shadow:0 3px 14px #0007;backdrop-filter:blur(10px);font-size:10px;font-weight:700;letter-spacing:.13em;touch-action:manipulation}\n#strada-plus-toggle b{color:#ffcb62;font-size:14px}\n#strada-plus-panel{pointer-events:auto;position:absolute;top:37px;left:50%;transform:translateX(-50%);width:min(390px,calc(100vw - 20px));max-height:min(68vh,590px);overflow-y:auto;overscroll-behavior:contain;padding:13px 14px 10px;border:1px solid #ffffff35;border-radius:13px;background:rgba(7,12,16,.94);box-shadow:0 12px 38px #000b;backdrop-filter:blur(18px);touch-action:pan-y;font-size:12px}\n.splus-head{display:flex;justify-content:space-between;align-items:center;padding-bottom:9px;border-bottom:1px solid #ffffff23}\n.splus-head div{display:grid;gap:2px}.splus-head small{font-size:8px;letter-spacing:.2em;color:#aab4bb}.splus-head strong{font-size:15px;letter-spacing:.15em}\n.splus-head button{width:30px;height:30px;border:1px solid #ffffff35;border-radius:50%;font-size:22px;line-height:1}\n.splus-speed{display:flex;justify-content:space-between;align-items:center;padding:10px 2px 8px}\n.splus-speed div:first-child{display:grid;grid-template-columns:auto auto;column-gap:7px;align-items:baseline}\n.splus-speed span,.splus-gear span,.splus-rpm span,.splus-grid small,.splus-drift span,.splus-limit label{font-size:8px;letter-spacing:.14em;color:#aeb8be}\n.splus-speed div:first-child>span{grid-column:1/-1}\n.splus-speed strong{font-size:43px;font-weight:500;line-height:1;font-variant-numeric:tabular-nums}\n.splus-speed small{font-size:9px;color:#ffcf70;letter-spacing:.1em}\n.splus-gear{display:grid;justify-items:end;gap:2px;padding-right:8px}\n.splus-gear strong{font-size:30px;font-weight:400;color:#ffcf70}\n.splus-rpm{padding:0 2px 10px}.splus-rpm>div{display:flex;justify-content:space-between;margin-bottom:5px}.splus-rpm b{font-size:10px;font-variant-numeric:tabular-nums}\n.splus-rpm i{display:block;height:5px;border-radius:8px;background:#ffffff20;overflow:hidden}.splus-rpm i span{display:block;width:0;height:100%;background:linear-gradient(90deg,#8fd7bd 0%,#ffca5c 72%,#ff675b 100%);transition:width .15s linear}\n.splus-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;padding:9px 0;border-top:1px solid #ffffff20;border-bottom:1px solid #ffffff20}\n.splus-grid div{display:grid;gap:3px;min-width:0}.splus-grid b{font-size:11px;font-weight:550;white-space:nowrap}\n.splus-drift{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px;padding:10px 2px}\n.splus-drift>div{display:grid;gap:3px}.splus-drift strong{font-size:22px;color:#ffce70;font-weight:550;font-variant-numeric:tabular-nums}.splus-drift>div:nth-child(2){text-align:right}.splus-drift b{font-size:12px;font-weight:500}.splus-drift>small{grid-column:1/-1;color:#9ce0c3;font-size:8px;letter-spacing:.13em}\n.splus-limit{display:flex;align-items:center;gap:8px;padding:8px 2px;border-top:1px solid #ffffff20}\n.splus-limit select{min-height:29px;padding:0 6px;border:1px solid #ffffff35;border-radius:5px;background:#171f24;color:#f7f6ef;font:600 10px system-ui,sans-serif;touch-action:manipulation}\n.splus-limit b{margin-left:auto;font-size:9px;letter-spacing:.08em;color:#9ce0c3}\n.splus-limit b.over{color:#ff766b}\n.splus-actions{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;margin-top:8px}\n.splus-actions button{min-height:34px;border:1px solid #ffffff32;border-radius:6px;background:#ffffff0b;font-size:8px;font-weight:700;letter-spacing:.06em;touch-action:manipulation}\n.splus-actions button.active{border-color:#ffcf70;color:#ffcf70;background:#ffcf7018}\n#splus-footer{padding-top:8px;color:#89949a;font-size:8px;text-align:center;letter-spacing:.07em}\n@media(max-width:590px) and (orientation:portrait){\n  #strada-mobile-plus{top:calc(env(safe-area-inset-top,0px) + 7px)}\n  #strada-plus-panel{max-height:57vh;width:min(390px,calc(100vw - 18px))}\n  .splus-grid{grid-template-columns:repeat(2,minmax(0,1fr))}\n  .splus-actions{grid-template-columns:repeat(3,minmax(0,1fr))}\n}\n";
  if (!content.includes('STRADA+ dashboard: low-cost HTML telemetry')) write(file, content + extraCss);
}

console.log('Applied iPhone mobile tune-ups and STRADA+ companion features.');
