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



/* CAREER + PERFORMANCE TUNING INTEGRATION */
{
  const careerSource = fs.readFileSync(new URL('./career.js', import.meta.url), 'utf8');
  write(path.join(root, 'src/career.js'), careerSource);

  {
    const { file, content } = read('src/main.js');
    let updated = content;
    const replace = (needle, replacement, label) => {
      if (!updated.includes(needle)) throw new Error('Could not patch main.js: ' + label);
      updated = updated.replace(needle, replacement);
    };
    if (!updated.includes("import {Career} from './career.js'")) {
      replace("import {AudioDirector,tracks} from './audio.js'\n",
        "import {AudioDirector,tracks} from './audio.js'\nimport {Career} from './career.js'\n", 'career import');
    }
    if (!updated.includes('this.career=new Career(this)')) {
      replace("    this.state=new Drive((type,data)=>this.event(type,data))\n",
        "    this.state=new Drive((type,data)=>this.event(type,data))\n    this.career=new Career(this)\n", 'career state');
    }
    if (!updated.includes('this.career?.onRestart()')) {
      replace("  restart(distance=0,mode=this.state.mode){\n",
        "  restart(distance=0,mode=this.state.mode){\n    this.career?.onRestart()\n", 'restart hook');
    }
    if (!updated.includes('this.career?.applyToState()')) {
      replace("    this.state.reset(distance,mode)\n",
        "    this.state.reset(distance,mode)\n    this.career?.applyToState()\n", 'tuning after reset');
    }
    if (!updated.slice(updated.indexOf('async select')).includes('this.career?.applyToState()')) {
      replace("    this.state.select(id)\n    this.prefs.car=id\n",
        "    this.state.select(id)\n    this.career?.applyToState()\n    this.prefs.car=id\n", 'tuning after car select');
    }
    if (!updated.includes('this.career?.event(type,data)')) {
      replace("    const {state:s,hud,game:g}=this\n    this.audio.cue(type,data)\n",
        "    const {state:s,hud,game:g}=this\n    this.career?.event(type,data)\n    this.audio.cue(type,data)\n", 'career event');
    }
    if (!updated.includes('this.career?.tick(s)')) {
      replace("        s.tick(input)\n",
        "        s.tick(input)\n        this.career?.tick(s)\n", 'career progress');
    }
    write(file, updated);
  }

  {
    const { file, content } = read('src/chassis.js');
    let updated = content;
    const replace = (needle, replacement, label) => {
      if (!updated.includes(needle)) throw new Error('Could not patch chassis.js: ' + label);
      updated = updated.replace(needle, replacement);
    };
    replace("  const gears=cfg.gears\n",
      "  const gears=cfg.gears\n  const gearScale=1+.025*Math.max(0,s.tuning?.gearbox||0)\n  const gearSpeed=n=>gears[n-1]*gearScale\n", 'gearbox ratios');
    replace("speed>gears[next-1]*point", "speed>gearSpeed(next)*point", 'upshift');
    replace("speed<gears[next-2]*(.585+.172*s.throttle)", "speed<gearSpeed(next-1)*(.585+.172*s.throttle)", 'downshift');
    replace("return speed/(s.gear===-1?48:gears[s.gear-1])*cfg.redline",
      "return speed/(s.gear===-1?48:gearSpeed(s.gear))*cfg.redline", 'gear speed');
    replace("  const hp=s.car.power\n  const power=hp*745.7*.893/s.car.weight\n  const coupledSpeed=cfg.gears[max(0,s.gear-1)]/3.6\n",
      "  const tune=s.tuning||{}\n  const speedFactor=1+.025*(tune.gearbox||0)\n  const hp=s.car.power*(1+.08*(tune.engine||0))\n  const mass=s.car.weight*(1-.025*(tune.weight||0))\n  const power=hp*745.7*.893/mass\n  const coupledSpeed=cfg.gears[max(0,s.gear-1)]*speedFactor/3.6\n", 'engine and weight');
    replace("smooth(s.car.speed+2,s.car.speed-5,s.kmh)",
      "smooth(s.car.speed*speedFactor+2,s.car.speed*speedFactor-5,s.kmh)", 'speed threshold');
    replace("const drag=power/(s.car.speed/3.6)**3*speed*speed*.89",
      "const drag=power/(s.car.speed*speedFactor/3.6)**3*speed*speed*.89", 'top-speed drag');
    replace("  const coefficient=car.grip*(1.274-.221*wet)*(pilot?1.065:1)\n",
      "  const coefficient=car.grip*(1+.04*(s.tuning?.tyres||0))*(1.274-.221*wet)*(pilot?1.065:1)\n", 'tyre grip');
    replace("s.vel=clamp(nextU,min(-12.1,u),max(u,car.speed/3.6))",
      "s.vel=clamp(nextU,min(-12.1,u),max(u,car.speed*(1+.025*(s.tuning?.gearbox||0))/3.6))", 'top speed clamp');
    write(file, updated);
  }

  {
    const { file, content } = read('src/menu.js');
    let updated = content;
    const replace = (needle, replacement, label) => {
      if (!updated.includes(needle)) throw new Error('Could not patch menu.js: ' + label);
      updated = updated.replace(needle, replacement);
    };
    if (!updated.includes("import {careerMissions} from './career.js'")) {
      replace("import {tracks} from './audio.js'\n",
        "import {tracks} from './audio.js'\nimport {careerMissions} from './career.js'\n", 'career missions');
    }
    replace("const labelsMap={pause:'Pause',race:'Road race',",
      "const labelsMap={pause:'Pause',career:'Career',tuning:'Performance tuning',careerFinish:'Mission result',race:'Road race',", 'page titles');
    replace("        bookmark+row('route','Route map','pin')+challenge+times+\n        row('photo','Photo mode','photo')",
      "        bookmark+row('route','Route map','pin')+challenge+times+row('career','Career & rewards','trophy')+row('tuning','Performance tuning','tune')+\n        row('photo','Photo mode','photo')", 'pause menu');
    replace("       row('workshop','Customise','tune',icon('arrow',15))+'</div>'",
      "       row('workshop','Customise','tune',icon('arrow',15))+row('tuning','Performance tuning','tune')+'</div>'", 'garage tuning');

    const pageBlock = [
      "    if(this.page==='career'){",
      "      const career=this.app.career",
      "      const missionRows=careerMissions.map((mission,i)=>{",
      "        const status=career.status(i)",
      "        const right=status==='COMPLETE'?'DONE':status==='LOCKED'?'LOCKED':status==='IN PROGRESS'?'RESUME':'+'+mission.reward+' CR'",
      "        return row('mission-'+i,mission.name,'#'+String(i+1).padStart(2,'0'),right)",
      "      }).join('')",
      "      const active=career.active?row('career-abandon','Abandon active mission','back'):''",
      "      body='<div class=stack><div class=kicker>DRIVER DEVELOPMENT &nbsp; / &nbsp; '+career.level()+' RANK</div><div class=subhead>Build your driving career</div><div class=detail>Complete road missions to earn credits and XP. Spend credits on upgrades for the car you currently have selected. Missions unlock in order.</div>'+",
      "        stats([['Driver rank','Level '+career.level()],['Credits',career.data.credits+' CR'],['Experience',career.data.xp+' XP'],['Missions',career.data.completed.length+' / '+careerMissions.length]])+",
      "        missionRows+row('tuning','Tune current car','tune')+active+'</div>'",
      "      footer=backHint",
      "    }",
      "    if(this.page==='tuning'){",
      "      const career=this.app.career",
      "      const vehicle=career.vehicleStats(s.carId)",
      "      const parts=['engine','tyres','weight','gearbox']",
      "      const upgrades=parts.map((part,i)=>{",
      "        const info=career.getPartInfo(part,s.carId)",
      "        const right=info.cost==null?'MAX':info.cost+' CR · '+info.next",
      "        return row('upgrade-'+part,info.label+' · Stage '+info.level,'#'+String(i+1).padStart(2,'0'),right)",
      "      }).join('')",
      "      body='<div class=stack><div class=kicker>WORKSHOP &nbsp; / &nbsp; '+car.name+'</div><div class=subhead>Performance tuning</div><div class=detail>Upgrades change the driving physics. Engine adds power, tyres add grip, weight reduction improves power-to-weight, and the gearbox raises the speed range. Each part has three stages.</div>'+",
      "        stats([['Engine output',vehicle.power+' hp'],['Vehicle mass',vehicle.weight+' kg'],['Tyre grip',vehicle.grip],['Top speed',vehicle.speed+' km/h'],['Available credits',career.data.credits+' CR']])+",
      "        (career.active?'<p class=detail>Finish or abandon your active career mission before buying upgrades.</p>':'')+upgrades+row('back','Back','left')+'</div>'",
      "      footer=backHint",
      "    }",
      "    if(this.page==='careerFinish'){",
      "      const result=this.app.career.lastResult||{success:false,name:'Mission',reward:0,xp:0,reason:'No result available.'}",
      "      body='<div class=stack><div class=kicker>CAREER &nbsp; / &nbsp; '+(result.success?'REWARD UNLOCKED':'ATTEMPT ENDED')+'</div><div class=subhead>'+(result.success?'Mission complete':'Mission not completed')+'</div><div class=detail>'+result.name+' · '+result.reason+'</div>'+",
      "        stats([['Credits earned','+'+result.reward+' CR'],['Experience earned','+'+result.xp+' XP'],['Total credits',this.app.career.data.credits+' CR'],['Driver level','Level '+this.app.career.level()]])+",
      "        row('career','Career map','trophy')+row('resume','Continue driving','resume')+'</div>'",
      "      footer=backHint",
      "    }"
    ].join('\n')+'\n';
    if (!updated.includes("if(this.page==='career'){")) {
      replace("    if(this.page==='settings'){\n", pageBlock + "    if(this.page==='settings'){\n", 'career and tuning pages');
    }

    const actionBlock = [
      "    if(name==='career'){this.go('career');return}",
      "    if(name==='tuning'){this.go('tuning');return}",
      "    if(name==='career-abandon'){app.career.abandon();return}",
      "    if(name.startsWith('mission-')){",
      "      const index=Number(name.slice(8))",
      "      if(!app.career.start(index)){",
      "        const status=app.career.status(index)",
      "        app.hud.toast(status==='LOCKED'?'Complete the previous mission first.':status==='COMPLETE'?'This mission is already complete.':'Finish or abandon your active mission first.',2.5)",
      "        this.build()",
      "      }",
      "      return",
      "    }",
      "    if(name.startsWith('upgrade-')){",
      "      const result=app.career.upgrade(name.slice(8))",
      "      app.hud.toast(result.reason,2.5)",
      "      this.build()",
      "      return",
      "    }"
    ].join('\n')+'\n';
    if (!updated.includes("if(name==='career'){this.go('career');return}")) {
      replace("    app.audio.cue('confirm')\n",
        "    app.audio.cue('confirm')\n" + actionBlock, 'career and tuning actions');
    }
    write(file, updated);
  }
}

console.log('Applied iPhone mobile tune-ups, career progression and performance tuning.');
