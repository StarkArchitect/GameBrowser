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


console.log('Applied iPhone/mobile tune-ups only; no extra dashboard overlay.');
