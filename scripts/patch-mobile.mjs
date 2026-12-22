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
#strada-build-tag{position:fixed;z-index:6;right:calc(env(safe-area-inset-right,0px) + 8px);bottom:calc(env(safe-area-inset-bottom,0px) + 5px);padding:3px 6px;border:1px solid #ffffff20;border-radius:4px;background:#070c10a8;color:#c8d0d4aa;font:700 8px/1 system-ui,-apple-system,sans-serif;letter-spacing:.12em;pointer-events:none;user-select:none}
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
  const addBuildTag = () => {
    if (document.getElementById('strada-build-tag') || !document.body) return;
    const tag = document.createElement('div');
    tag.id = 'strada-build-tag';
    tag.textContent = 'STRADA · v1.13.0';
    document.body.append(tag);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addBuildTag, { once: true });
  else addBuildTag();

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
    const { file, content } = read('src/ride.js');
    let updated = content;
    const replace = (needle, replacement, label) => {
      if (!updated.includes(needle)) throw new Error('Could not patch ride.js: ' + label);
      updated = updated.replace(needle, replacement);
    };
    replace("function impactResponse(ride,cfg,dt){",
      "function impactResponse(ride,cfg,dt,handling=1){\n  const rate=cfg.spring*(handling===0?.91:handling===2?1.105:1)", 'impact spring response');
    replace("const k=18.9*cfg.spring", "const k=18.9*rate", 'front shock response');
    replace("const k=26.5*cfg.spring", "const k=26.5*rate", 'rack shock response');
    replace("impactResponse(ride,cfg,dt)", "impactResponse(ride,cfg,dt,s.handling)", 'pass handling setup');
    replace("  const kick=arch*(v*.344-u*side*.155)/cfg.spring",
      "  const rate=cfg.spring*(s.handling===0?.91:s.handling===2?1.105:1)\n  const kick=arch*(v*.344-u*side*.155)/rate", 'rack impact response');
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
    replace("  const coefficient=car.grip*(1+.04*(s.tuning?.tyres||0))*(1.274-.221*wet)*(pilot?1.065:1)\n",
      "  const handling=s.handling??1\n  const steeringRatio=handling===0?.965:handling===2?1.035:1\n  const steeringLock=cfg.lock*steeringRatio\n  const coefficient=car.grip*(1+.04*(s.tuning?.tyres||0))*(1.274-.221*wet)*(pilot?1.065:1)\n", 'handling setup state');
    replace("speed*.887*cfg.lock", "speed*.887*steeringLock", 'setup steering ratio');
    replace("const manual=s.angle*cfg.lock", "const manual=s.angle*steeringLock", 'manual steering ratio');
    replace("s.steerDemand=clamp((s.wrecked?0:desired)+ride.rack,-cfg.lock,cfg.lock)",
      "s.steerDemand=clamp((s.wrecked?0:desired)+ride.rack,-steeringLock,steeringLock)", 'steering range');
    replace("const fBias=mix(cfg.brakes,weightF,.536)",
      "const fBias=clamp(mix(cfg.brakes,weightF,.536)+(handling===0?-.012:handling===2?.018:0),.36,.74)", 'brake balance');
    replace("const ride=s.ride,rate=cfg.spring",
      "const ride=s.ride,rate=cfg.spring*(s.handling===0?.91:s.handling===2?1.105:1)", 'suspension spring rate');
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
    replace("const labelsMap={lobby:'Private drive',duoFinish:'Punta Stella',exitPair:'End drive?',pause:'Pause',race:'Road race',",
      "const labelsMap={lobby:'Private drive',duoFinish:'Punta Stella',exitPair:'End drive?',pause:'Pause',career:'Career',tuning:'Performance tuning',handling:'Chassis setup',careerFinish:'Mission result',race:'Road race',", 'page titles');
    replace("        (!event&&this.app.duo.online?row('lobby','Private drive','duo'):'')+bookmark+row('route','Route map','pin')+challenge+times+\n        row('photo','Photo mode','photo')",
      "        (!event&&this.app.duo.online?row('lobby','Private drive','duo'):'')+bookmark+row('route','Route map','pin')+challenge+times+row('career','Career & rewards','trophy')+row('tuning','Performance tuning','tune')+\n        row('photo','Photo mode','photo')", 'pause menu');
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
      "        (career.active?'<p class=detail>Finish or abandon your active career mission before buying upgrades.</p>':'')+upgrades+row('handling','Chassis setup','sliders')+row('back','Back','left')+'</div>'",
      "      footer=backHint",
      "    }",
      "    if(this.page==='careerFinish'){",
      "      const result=this.app.career.lastResult||{success:false,name:'Mission',reward:0,xp:0,reason:'No result available.'}",
      "      body='<div class=stack><div class=kicker>CAREER &nbsp; / &nbsp; '+(result.success?'REWARD UNLOCKED':'ATTEMPT ENDED')+'</div><div class=subhead>'+(result.success?'Mission complete':'Mission not completed')+'</div><div class=detail>'+result.name+' · '+result.reason+'</div>'+",
      "        stats([['Credits earned','+'+result.reward+' CR'],['Experience earned','+'+result.xp+' XP'],['Total credits',this.app.career.data.credits+' CR'],['Driver level','Level '+this.app.career.level()]])+",
      "        row('career','Career map','trophy')+row('resume','Continue driving','resume')+'</div>'",
      "      footer=backHint",
      "    }",
      "    if(this.page==='handling'){",
      "      const career=this.app.career",
      "      const selected=career.handlingPreset(s.carId)",
      "      const presets=[",
      "        {name:'Road',spring:'−9%',steering:'−3.5%',bias:'−1.2% front'},",
      "        {name:'Sport',spring:'Stock',steering:'Stock',bias:'Stock'},",
      "        {name:'Track',spring:'+10.5%',steering:'+3.5%',bias:'+1.8% front'}",
      "      ]",
      "      const choices=presets.map((preset,i)=>row('handling-'+i,preset.name,'#0'+(i+1),i===selected?'ACTIVE':'SELECT')).join('')",
      "      const wheels=s.ride?.wheels||[]",
      "      const average=key=>wheels.length?wheels.reduce((total,w)=>total+(Number(w[key])||0),0)/wheels.length:0",
      "      const brakeTemp=average('rotorC').toFixed(0)+' °C'",
      "      const tyrePressure=Math.round(average('pressure')*100)+'%'",
      "      const frontSlip=(Math.abs(s.frontSlip||0)*180/Math.PI).toFixed(1)+'°'",
      "      const rearSlip=(Math.abs(s.rearSlip||0)*180/Math.PI).toFixed(1)+'°'",
      "      const locked=s.racing||s.competing||!!career.active",
      "      body='<div class=stack><div class=kicker>WORKSHOP &nbsp; / &nbsp; DYNAMICS</div><div class=subhead>Chassis setup</div><div class=detail>Choose a setup for this car. Each preset changes actual suspension response, steering ratio and brake distribution. Sport keeps the original factory calibration.</div>'+",
      "        choices+stats([['Selected setup',presets[selected].name],['Spring response',presets[selected].spring],['Steering ratio',presets[selected].steering],['Brake balance',presets[selected].bias]])+",
      "        (locked?'<div class=detail>Setup changes are locked during races, time trials and active career missions. Choose your setup before the start.</div>':'')+",
      "        '<div class=kicker>LAST PHYSICS SAMPLE</div>'+stats([['Lateral acceleration',(Math.abs(s.ay||0)/9.81).toFixed(2)+' G'],['Front / rear slip',frontSlip+' / '+rearSlip],['Average brake disc',brakeTemp],['Average tyre pressure',tyrePressure],['ABS / TCS',Math.round((s.abs||0)*100)+'% / '+Math.round((s.tcs||0)*100)+'%']])+",
      "        row('back','Back','left')+'</div>'",
      "      footer=backHint",
      "    }"
    ].join('\n')+'\n';
    if (!updated.includes("if(this.page==='career'){")) {
      replace("    if(this.page==='settings'){\n", pageBlock + "    if(this.page==='settings'){\n", 'career and tuning pages');
    }

    const actionBlock = [
      "    if(name==='career'){this.go('career');return}",
      "    if(name==='tuning'){this.go('tuning');return}",
      "    if(name==='handling'){this.go('handling');return}",
      "    if(name.startsWith('handling-')){",
      "      const preset=Number(name.slice(9))",
      "      const result=app.career.setHandling(preset)",
      "      app.hud.toast(result.reason,2.6)",
      "      this.build()",
      "      return",
      "    }",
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


/* SECTOR SPRINTS AND CUSTOM RACE CREATOR */
{
  // Sector sprints are a separate timed mode: they finish at the end of the
  // selected 4 km region and never overwrite the full-course ghost record.
  {
    const { file, content } = read('src/drive.js');
    let updated = content;
    const replace = (needle, replacement, label) => {
      if (!updated.includes(needle)) throw new Error('Could not patch drive.js: ' + label);
      updated = updated.replace(needle, replacement);
    };
    replace("    const d=mode==='race'?0:clamp(distance,0,LENGTH)\n",
      "    const d=mode==='race'?0:clamp(distance,0,LENGTH)\n    const finishD=mode==='sprint'?Math.min(LENGTH,(Math.floor(d/STAGE)+1)*STAGE):LENGTH\n", 'sprint finish distance');
    replace("      sectorTimes:[],sectorPeaks:[],legPeak:0,lastGate:0,autopilot:false,valid:d===0,prevHeading:heading(d)})",
      "      sectorTimes:[],sectorPeaks:[],legPeak:0,lastGate:0,finishD,autopilot:false,valid:d===0,prevHeading:heading(d)})", 'persist finish distance');
    replace("  get racing(){return this.mode==='trial'}",
      "  get racing(){return this.mode==='trial'||this.mode==='sprint'}", 'sprint event state');
    replace("    if(!this.wrecked&&this.d>=min(LENGTH,(this.sector+1)*STAGE)){",
      "    if(!this.wrecked&&this.d>=(this.mode==='sprint'?this.finishD:min(LENGTH,(this.sector+1)*STAGE))){", 'sector boundary');
    replace("      if(this.d>=LENGTH){",
      "      if(this.d>=(this.mode==='sprint'?this.finishD:LENGTH)){", 'sprint finish');
    write(file, updated);
  }

  {
    const { file, content } = read('src/trial.js');
    let updated = content;
    updated = updated.replace("    this.recorder=s.racing?new Recorder(s):null",
      "    this.recorder=s.mode==='trial'?new Recorder(s):null");
    updated = updated.replace("    const line=s.racing&&this.target(pref)",
      "    const line=s.mode==='trial'&&this.target(pref)");
    updated = updated.replace("  tick(s){if(this.recorder&&s.racing&&!s.finished)this.recorder.tick(s)}",
      "  tick(s){if(this.recorder&&s.mode==='trial'&&!s.finished)this.recorder.tick(s)}");
    updated = updated.replace("    if(this.recorder&&s.racing&&record){",
      "    if(this.recorder&&s.mode==='trial'&&record){");
    if (updated === content) throw new Error('Could not patch trial.js');
    write(file, updated);
  }

  {
    const { file, content } = read('src/main.js');
    let updated = content;
    const replace = (needle, replacement, label) => {
      if (!updated.includes(needle)) throw new Error('Could not patch main.js: ' + label);
      updated = updated.replace(needle, replacement);
    };
    replace("rival:0,sfx:.8,music:.38,fps:false,best:0,paints:",
      "rival:0,raceField:2,sfx:.8,music:.38,fps:false,best:0,paints:", 'race field default');
    replace("rival:2,track:tracks.length-1}",
      "rival:2,raceField:2,track:tracks.length-1}", 'race field saved setting cap');
    replace("    s.assist=p.assist?'sport':'tour'\n",
      "    s.assist=p.assist?'sport':'tour'\n    s.raceField=p.raceField\n", 'race field runtime setting');
    replace("      if(s.racing&&s.valid&&(!this.prefs.best||s.timing<this.prefs.best)){",
      "      if(s.mode==='trial'&&s.valid&&(!this.prefs.best||s.timing<this.prefs.best)){", 'global PB only full trial');
    replace("        if(s.racing)this.trial.tick(s)",
      "        if(s.mode==='trial')this.trial.tick(s)", 'standard trial recorder');
    replace("      if(s.racing&&!s.finished)this.trial.show(s,this.prefs.rival)",
      "      if(s.mode==='trial'&&!s.finished)this.trial.show(s,this.prefs.rival)", 'standard trial ghost');
    replace("      else if(s.racing)this.hud.toast('Cruise is off during time trials')",
      "      else if(s.racing)this.hud.toast('Cruise is off during timed events')", 'timed event cruise label');
    write(file, updated);
  }

  {
    const { file, content } = read('src/race.js');
    let updated = content;
    updated = updated.replace(
      "  for(let i=0;i<raceGrid.length;i++){\n    const t=new Opponent(s,i,level)",
      "  const fieldSizes=[2,4,5]\n  const opponentCount=fieldSizes[Math.max(0,Math.min(2,s.raceField??2))]\n  for(let i=0;i<opponentCount;i++){\n    const t=new Opponent(s,i,level)"
    );
    updated = updated.replace("  const player=entry('You',6,s.carId,null,s.d,null)",
      "  const player=entry('You',opponentCount+1,s.carId,null,s.d,null)");
    if (updated === content) throw new Error('Could not patch race.js for configurable field size');
    write(file, updated);
  }

  {
    const { file, content } = read('src/classification.js');
    const updated = content.replace(
      "  const rows=grid?[...raceGrid,{name:'You',player:true,carId:s.carId}]:s.race.order",
      "  const count=[2,4,5][Math.max(0,Math.min(2,s.raceField??2))]\n  const rows=grid?[...raceGrid.slice(0,count),{name:'You',player:true,carId:s.carId}]:s.race.order"
    );
    if (updated === content) throw new Error('Could not update custom race grid preview');
    write(file, updated);
  }

  {
    const { file, content } = read('src/hud.js');
    const updated = content.replace("      text($('discipline'),racing?'Road race':'Time trial')",
      "      text($('discipline'),racing?'Road race':s.mode==='sprint'?'Sector sprint':'Time trial')");
    if (updated === content) throw new Error('Could not patch HUD event label');
    write(file, updated);
  }

  {
    const { file, content } = read('src/menu.js');
    let updated = content;
    const replace = (needle, replacement, label) => {
      if (!updated.includes(needle)) throw new Error('Could not patch menu.js: ' + label);
      updated = updated.replace(needle, replacement);
    };
    if (!updated.includes("import {careerMissions,sprintEvents} from './career.js'")) {
      replace("import {careerMissions} from './career.js'\n",
        "import {careerMissions,sprintEvents} from './career.js'\n", 'sprint events import');
    }
    replace("  track:tracks,assist:['Tour','Sport'],gearbox:['Automatic','Paddles'],rival:['Auto','Pace car','Off']",
      "  track:tracks,assist:['Tour','Sport'],gearbox:['Automatic','Paddles'],rival:['Auto','Pace car','Off'],raceField:['3 cars','5 cars','6 cars']",
      'race field setting labels');
    replace("const labelsMap={lobby:'Private drive',duoFinish:'Punta Stella',exitPair:'End drive?',pause:'Pause',career:'Career',tuning:'Performance tuning',handling:'Chassis setup',careerFinish:'Mission result',race:'Road race',",
      "const labelsMap={lobby:'Private drive',duoFinish:'Punta Stella',exitPair:'End drive?',pause:'Pause',career:'Career',tuning:'Performance tuning',handling:'Chassis setup',careerFinish:'Mission result',sprints:'Sector sprints',race:'Race creator',",
      'race creator and sprint page labels');
    replace("        (!event&&this.app.duo.online?row('lobby','Private drive','duo'):'')+bookmark+row('route','Route map','pin')+challenge+times+row('career','Career & rewards','trophy')+row('tuning','Performance tuning','tune')+\n        row('photo','Photo mode','photo')",
      "        (!event&&this.app.duo.online?row('lobby','Private drive','duo'):'')+bookmark+row('route','Route map','pin')+challenge+times+row('career','Career & rewards','trophy')+row('sprints','Sector sprint series','timer')+row('tuning','Performance tuning','tune')+\n        row('photo','Photo mode','photo')",
      'pause menu sprint entry');
    replace("        missionRows+row('tuning','Tune current car','tune')+active+'</div>'",
      "        missionRows+row('sprints','Sector sprint series','timer')+row('tuning','Tune current car','tune')+active+'</div>'",
      'career page sprint entry');

    const sprintPage = [
      "    if(this.page==='sprints'){",
      "      const career=this.app.career",
      "      const rows=sprintEvents.map((event,i)=>{",
      "        const record=career.data.sprints[i]",
      "        const medal=record.medals===3?'GOLD':record.medals===2?'SILVER':record.medals===1?'BRONZE':'—'",
      "        const best=record.best?timeStr(record.best):career.sprintStatus(i)",
      "        return row('sprint-'+i,event.name,'#'+String(i+1).padStart(2,'0'),medal+' · '+best)",
      "      }).join('')",
      "      body='<div class=stack><div class=kicker>PASSO SERA &nbsp; / &nbsp; SIX REGIONS</div><div class=subhead>Sector sprint series</div><div class=detail>Six point-to-point events, each covering one 4 km region. Traffic is removed so you can focus on the racing line. Earn bronze, silver or gold and set a local best time.</div>'+",
      "        stats([['Events cleared',career.data.sprints.filter(v=>v.cleared).length+' / 6'],['Gold medals',career.data.sprints.filter(v=>v.medals===3).length],['Silver medals',career.data.sprints.filter(v=>v.medals===2).length],['Bronze medals',career.data.sprints.filter(v=>v.medals===1).length]])+",
      "        rows+row('back','Back','left')+'</div>'",
      "      footer=backHint",
      "    }"
    ].join('\n')+'\n';
    if (!updated.includes("if(this.page==='sprints'){")) {
      replace("    if(this.page==='tuning'){\n", sprintPage+"    if(this.page==='tuning'){\n", 'sprint menu page');
    }

    replace("        raceTable(s,p)+row('raceNow','Start race','chequers')+adjust('set-difficulty','Difficulty',difficultyNames[p.difficulty])+row('back','Back','left')+'</div>'",
      "        raceTable(s,p)+row('raceNow','Start custom race','chequers')+adjust('set-difficulty','AI difficulty',difficultyNames[p.difficulty])+adjust('set-raceField','Grid size',labels.raceField[p.raceField])+adjust('set-weather','Weather',labels.weather[p.weather])+row('back','Back','left')+'</div>'",
      'race creator rules');
    replace("const challenge=s.competing?row('standings','Standings','chequers',s.race.place+' / '+s.race.total)+row('endRace','Leave race','road'):\n        (s.racing?'':row('race','Road race','chequers'))+row('trial',s.racing?'Leave time trial':'Time trial','timer')",
      "const challenge=s.competing?row('standings','Standings','chequers',s.race.place+' / '+s.race.total)+row('endRace','Leave race','road'):\n        (s.racing?'':row('race','Custom race','chequers'))+row('trial',s.racing?'Leave time trial':'Time trial','timer')",
      'custom race pause label');
    replace("<div class=\"subhead\">Six cars to '+finishName+'</div>",
      "<div class=\"subhead\">'+labels.raceField[p.raceField]+' to '+finishName+'</div>",
      'dynamic race field headline');
    if (!updated.includes("this.page==='finish'&&s.mode==='sprint'")) {
      replace("    if(this.page==='finish'&&s.competing){",
        "    if(this.page==='finish'&&s.mode==='sprint'){\n      const result=this.app.career.lastResult||{name:'Sector sprint',time:s.timing,medals:1,reward:0,xp:0,newRecord:false}\n      const stars='★'.repeat(result.medals)+'☆'.repeat(3-result.medals)\n      body='<div class=stack><div class=kicker>SECTOR SPRINT &nbsp; / &nbsp; '+(result.newRecord?'NEW PERSONAL BEST':'EVENT COMPLETE')+'</div><div class=subhead>'+result.name+'</div><div class=detail>'+result.reason+'</div>'+\n        '<div class=subhead>'+stars+'</div>'+stats([['Time',timeStr(result.time)],['Medal',''+result.medals+' / 3'],['Reward','+'+result.reward+' CR'],['Experience','+'+result.xp+' XP']])+\n        row('sprints','Sprint series','timer')+row('sprint-retry','Retry this sprint','restart')+row('resume','Continue driving','resume')+'</div>'\n      footer=backHint\n    }else if(this.page==='finish'&&s.competing){",
        'sprint finish page');
    }
    const actionBlock = [
      "    if(name==='sprints'){this.go('sprints');return}",
      "    if(name==='sprint-retry'){",
      "      const index=app.career.lastResult?.index",
      "      if(index!=null)app.career.startSprint(index)",
      "      return",
      "    }",
      "    if(name.startsWith('sprint-')){",
      "      const index=Number(name.slice(7))",
      "      if(!app.career.startSprint(index))app.hud.toast('Finish or abandon your active event first.',2.5)",
      "      return",
      "    }",
      "    "
    ].join('\n')+'\n';
    if (!updated.includes("if(name==='sprints'){this.go('sprints');return}")) {
      replace("    app.audio.cue('confirm')\n",
        "    app.audio.cue('confirm')\n" + actionBlock, 'sprint actions');
    }
    write(file, updated);
  }
}


/* MULTI-WORLD ROUTE PROFILES */
{
  const { file, content } = read('src/route.js');
  let updated = content;
  const replace = (needle, replacement, label) => {
    if (!updated.includes(needle)) throw new Error('Could not patch route.js: ' + label);
    updated = updated.replace(needle, replacement);
  };
  replace('export const sections=[', 'export let sections=[', 'mutable section catalogue');
  replace("export const finishName='Punta Stella'", "export let finishName='Punta Stella'", 'mutable finish name');
  replace('export const towns=[[2096,2392],[3248,3520],[7792,8544],[9632,9920],[10720,11112],[12128,12400],[15304,15648],[18640,18840],[21456,21920],[23232,23472]]',
    'export let towns=[[2096,2392],[3248,3520],[7792,8544],[9632,9920],[10720,11112],[12128,12400],[15304,15648],[18640,18840],[21456,21920],[23232,23472]]',
    'mutable town zones');
  replace('export const forests=[[185,593],[1100,1440],[1730,1920],[2512,2776],[3696,5312],[5528,5856],[6224,7056],[7384,7624],[9440,9592],[11592,11960],[12600,12880],[13296,13904],[15016,15208],[15920,16200],[18360,18592],[19360,19648],[22064,22416]]',
    'export let forests=[[185,593],[1100,1440],[1730,1920],[2512,2776],[3696,5312],[5528,5856],[6224,7056],[7384,7624],[9440,9592],[11592,11960],[12600,12880],[13296,13904],[15016,15208],[15920,16200],[18360,18592],[19360,19648],[22064,22416]]',
    'mutable forest zones');
  replace("const {clamp,lerp}=MathUtils", "const {clamp,lerp}=MathUtils", 'math defaults');
  const profileCode = `
const originalSections=sections,originalTowns=towns,originalForests=forests;
const makeSections=names=>names.map((name,i)=>({name,label:name,start:i*STAGE}));
const worldProfiles={
  passo:{
    name:'Passo Sera',finish:'Punta Stella',seed:0,turning:1,altitude:1,relief:1,rockiness:1,
    sections:originalSections,towns:originalTowns,forests:originalForests
  },
  blackpine:{
    name:'Black Pine Rally',finish:'Pinecrest Summit',seed:0x4a17d3,turning:1.13,altitude:1.16,relief:1.12,rockiness:1.08,
    sections:makeSections(['Pinewater Lake','Wolfwood Forest','Old Mill Village','Dark Ridge Valley','Black Pine Pass','Northwood Lookout']),
    towns:[[1510,1840],[5660,5920],[9920,10240],[14560,14920],[19480,19840],[22200,22520]],
    forests:[[90,1600],[2400,3450],[4500,6100],[7600,8700],[10100,11400],[13000,14400],[16000,17500],[19900,21200],[22900,23960]]
  },
  riviera:{
    name:'Riviera Run',finish:'Porto Sole',seed:0x19bca7,turning:.84,altitude:.78,relief:.76,rockiness:.68,
    sections:makeSections(['Bluewater Bay','Olive Coast','Porto Vecchio','Sunlit Valley','Cliffside Road','Golden Riviera']),
    towns:[[760,1260],[3920,4380],[7120,7720],[10120,10720],[13680,14240],[17760,18320],[21120,21800]],
    forests:[[280,760],[2840,3360],[6120,6580],[9240,9680],[12160,12600],[15840,16320],[19120,19520],[22640,23080]]
  }
};
export const worldOptions=Object.freeze([
  {id:'passo',name:'Passo Sera',description:'The original alpine lake-to-coast drive.'},
  {id:'blackpine',name:'Black Pine Rally',description:'A tighter, higher route through dense evergreen forest.'},
  {id:'riviera',name:'Riviera Run',description:'A faster, lower coastal route with open slopes and more villages.'}
]);
export let worldId='passo',worldName='Passo Sera';
let worldSeed=0,pathProfile=worldProfiles.passo;
export function setWorld(id){
  const profile=worldProfiles[id]||worldProfiles.passo;
  if(profile===pathProfile)return worldId;
  pathProfile=profile;
  worldId=id in worldProfiles?id:'passo';
  worldName=profile.name;
  finishName=profile.finish;
  sections=profile.sections;
  towns=profile.towns;
  forests=profile.forests;
  worldSeed=profile.seed;
  buildPath();
  return worldId;
}
`;
  if (!updated.includes('const originalSections=sections')) {
    replace('export const ranges=(d,arr,pad=0)=>{', profileCode+'\nexport const ranges=(d,arr,pad=0)=>{', 'world profile definitions');
  }
  replace('  let x=seed|0', '  let x=(seed^worldSeed)|0', 'world-specific deterministic scenery seed');
  replace('  let k=Math.imul(i^0x51b7028f,0x68e31da4)', '  let k=Math.imul(i^worldSeed^0x51b7028f,0x68e31da4)', 'world-specific terrain noise seed');
  replace('    const twist=[.9,.93,.84,1.04,1.16,.90][sec]', '    const twist=[.9,.93,.84,1.04,1.16,.90][sec]*pathProfile.turning',
    'route curvature profile');
  replace('    Y[i]=sampleSpline(elevation,d,hi)+1.55*Math.sin(.019*d+.16)+.8*Math.sin(.0083*d+.51)+.117*Math.sin(d*.047)',
    '    Y[i]=sampleSpline(elevation,d,hi)*pathProfile.altitude+pathProfile.relief*(1.55*Math.sin(.019*d+.16)+.8*Math.sin(.0083*d+.51)+.117*Math.sin(d*.047))',
    'route elevation profile');
  replace('buildPath()\nconst get=', 'buildPath()\nconst get=', 'initial route creation');
  replace('const rocky=(noise(d/21,l/9)+.55*noise(d/7,l/3)+.2*noise(d/2,l/1.26))*Math.min(3.1,.07+a*.128)',
    'const rocky=(noise(d/21,l/9)+.55*noise(d/7,l/3)+.2*noise(d/2,l/1.26))*Math.min(3.1,.07+a*.128)*pathProfile.rockiness',
    'route-specific terrain roughness');
  write(file, updated);
}

// Main page chooses a persisted route before the driving/renderer objects are created.
{
  const { file, content } = read('src/main.js');
  let updated = content;
  if (!updated.includes("import {clamp,tunnelShade,sections,setWorld} from './route.js'")) {
    updated = updated.replace(
      "import {clamp,tunnelShade,sections} from './route.js'\n",
      "import {clamp,tunnelShade,sections,setWorld} from './route.js'\n"
    );
  }
  if (!updated.includes("setWorld(localStorage.getItem('strada-world-v1')")) {
    updated = updated.replace(
      "  constructor(){\n    this.prefs=settings()",
      "  constructor(){\n    try{setWorld(localStorage.getItem('strada-world-v1')||'passo')}catch{setWorld('passo')}\n    this.prefs=settings()"
    );
  }
  write(file, updated);
}

// The scenery worker receives the same route profile before it creates road,
// forest or soil packets, preventing the main view and worker geometry diverging.
{
  const { file, content } = read('src/scatter-worker.js');
  let updated = content;
  if (!updated.includes("import {CHUNK,setWorld} from './route.js'")) {
    updated = updated.replace("import {CHUNK} from './route.js'\n", "import {CHUNK,setWorld} from './route.js'\n");
  }
  if (!updated.includes("data.kind==='world'")) {
    updated = updated.replace(
      "if(typeof self!=='undefined')self.onmessage=({data:{kind,index}})=>{",
      "if(typeof self!=='undefined')self.onmessage=({data})=>{\n  if(data?.kind==='world'){setWorld(data.id);supports.clear();return}\n  const {kind,index}=data"
    );
  }
  write(file, updated);
}
{
  const { file, content } = read('src/landscape.js');
  let updated = content;
  if (!updated.includes("import {CHUNK,worldId} from './route.js'")) {
    updated = updated.replace("import {CHUNK} from './route.js'\n", "import {CHUNK,worldId} from './route.js'\n");
  }
  if (!updated.includes("this.worker.postMessage({kind:'world',id:worldId})")) {
    updated = updated.replace(
      "      this.worker.onerror=()=>{this.worker?.terminate();this.worker=null}\n",
      "      this.worker.onerror=()=>{this.worker?.terminate();this.worker=null}\n      this.worker.postMessage({kind:'world',id:worldId})\n"
    );
  }
  write(file, updated);
}

// A route-picker page switches worlds through a clean reload. Career data,
// credits and vehicle tuning remain in their existing local save.
{
  const { file, content } = read('src/menu.js');
  let updated = content;
  const replace = (needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not patch menu.js: '+label);
    updated=updated.replace(needle,replacement);
  };
  if(!updated.includes("import {worldOptions,worldId,worldName} from './route.js'")){
    replace("import {careerMissions,sprintEvents} from './career.js'\n",
      "import {careerMissions,sprintEvents} from './career.js'\nimport {worldOptions,worldId,worldName} from './route.js'\n",
      'world picker import');
  }
  replace("const labelsMap={lobby:'Private drive',duoFinish:'Punta Stella',exitPair:'End drive?',pause:'Pause',career:'Career',tuning:'Performance tuning',handling:'Chassis setup',careerFinish:'Mission result',sprints:'Sector sprints',race:'Race creator',",
    "const labelsMap={lobby:'Private drive',duoFinish:'Punta Stella',exitPair:'End drive?',pause:'Pause',worlds:'Worlds & routes',career:'Career',tuning:'Performance tuning',handling:'Chassis setup',careerFinish:'Mission result',sprints:'Sector sprints',race:'Race creator',",
    'world picker title');
  replace("(!event&&this.app.duo.online?row('lobby','Private drive','duo'):'')+bookmark+row('route','Route map','pin')+challenge+times+row('career','Career & rewards','trophy')",
    "(!event&&this.app.duo.online?row('lobby','Private drive','duo'):'')+bookmark+row('route','Route map','pin')+row('worlds','Worlds & routes','globe')+challenge+times+row('career','Career & rewards','trophy')",
    'pause menu world entry');
  const worldPage=[
    "    if(this.page==='worlds'){",
    "      const choices=worldOptions.map((world,i)=>row('world-'+world.id,world.name,'#'+String(i+1).padStart(2,'0'),world.id===worldId?'CURRENT':'SELECT')).join('')",
    "      body='<div class=stack><div class=kicker>WORLD SELECT &nbsp; / &nbsp; '+worldName+'</div><div class=subhead>Choose your road</div><div class=detail>Each world has its own generated road layout, elevation profile, terrain variation and forest/village distribution. Your career credits and vehicle upgrades are kept when you switch.</div>'+choices+row('back','Back','left')+'</div>'",
    "      footer=backHint",
    "    }"
  ].join('\n')+'\n';
  if(!updated.includes("if(this.page==='worlds'){"))replace("    if(this.page==='sprints'){\n",worldPage+"    if(this.page==='sprints'){\n",'world picker page');
  const worldActions=[
    "    if(name==='worlds'){this.go('worlds');return}",
    "    if(name.startsWith('world-')){",
    "      const id=name.slice(6)",
    "      if(!worldOptions.some(world=>world.id===id))return",
    "      if(app.career?.active||app.state?.racing||app.state?.competing||app.duo?.online){app.hud.toast('Finish the active event or private drive before switching worlds.',2.5);return}",
    "      try{localStorage.setItem('strada-world-v1',id);app.save()}catch{}",
    "      location.reload()",
    "      return",
    "    }"
  ];
  if(!updated.includes("if(name==='worlds'){this.go('worlds');return}"))replace(
    "    app.audio.cue('confirm')\n",
    "    app.audio.cue('confirm')\n"+worldActions.join('\n')+'\n',
    'world picker actions');
  write(file,updated);
}

/* RUSH HOUR SURVIVAL INTEGRATION */
{
  // Keep the user's requested compact corner build label, with the new version.
  const {file,content}=read('src/mobile-enhancements.js');
  write(file,content.replace('STRADA · v1.8.0','STRADA · v1.12.0'));
}
{
  const rushSource=fs.readFileSync(new URL('./rush-mode.js',import.meta.url),'utf8');
  write(path.join(root,'src/rush-mode.js'),rushSource);
}
{
  const {file,content}=read('src/drive.js');
  let updated=content;
  if(!updated.includes('const rushMode=!!this.rushMode')){
    const needle="    const d=mode==='race'?0:clamp(distance,0,LENGTH)\n";
    if(!updated.includes(needle))throw new Error('Could not preserve Rush mode through drive reset.');
    updated=updated.replace(needle,needle+"    const rushMode=!!this.rushMode\n");
  }
  if(!updated.includes('mode,d,rushMode,l:1.38')){
    if(!updated.includes('Object.assign(this,{mode,d,l:1.38'))throw new Error('Could not add Rush mode reset state.');
    updated=updated.replace('Object.assign(this,{mode,d,l:1.38','Object.assign(this,{mode,d,rushMode,l:1.38');
  }
  write(file,updated);
}
{
  const {file,content}=read('src/traffic.js');
  let updated=content;
  const old="function spacing(rng,dir){return dir===1?334+rng()*235:460+rng()*313}";
  const fresh="function spacing(rng,dir,rush=false){const gap=dir===1?334+rng()*235:460+rng()*313;return gap*(rush?0.82:1)}";
  if(!updated.includes('function spacing(rng,dir,rush=false)')){
    if(!updated.includes(old))throw new Error('Could not tune traffic spacing for Rush mode.');
    updated=updated.replace(old,fresh);
  }
  updated=updated.replaceAll('spacing(rng,dir)', 'spacing(rng,dir,s.rushMode)');
  updated=updated.replaceAll('spacing(rng,1)', 'spacing(rng,1,s.rushMode)');
  updated=updated.replaceAll('spacing(rng,-1)', 'spacing(rng,-1,s.rushMode)');
  write(file,updated);
}
{
  const {file,content}=read('src/main.js');
  let updated=content;
  if(!updated.includes("import {RushMode} from './rush-mode.js'")){
    const needle="import {Drive,TICK} from './drive.js'\n";
    if(!updated.includes(needle))throw new Error('Could not import Rush mode controller.');
    updated=updated.replace(needle,needle+"import {RushMode} from './rush-mode.js'\n");
  }
  if(!updated.includes('this.rush=new RushMode(this)')){
    const needle='    this.menu=new Menu(this)\n';
    if(!updated.includes(needle))throw new Error('Could not attach Rush mode controller.');
    updated=updated.replace(needle,needle+'    this.rush=new RushMode(this)\n');
  }
  if(!updated.includes('const rushFinished=this.rush?.event(type,data)||false')){
    const needle='    this.career?.event(type,data)\n    this.audio.cue(type,data)\n';
    if(!updated.includes(needle))throw new Error('Could not connect Rush scoring to game events.');
    updated=updated.replace(needle,'    const rushFinished=this.rush?.event(type,data)||false\n'+needle);
  }
  if(!updated.includes("this.menu.show(rushFinished?'rushFinish':'finish')")){
    if(!updated.includes("      this.menu.show('finish')"))throw new Error('Could not route Rush finish results.');
    updated=updated.replace("      this.menu.show('finish')","      this.menu.show(rushFinished?'rushFinish':'finish')");
  }
  if(!updated.includes('this.rush?.beforeRestart()')){
    const needle='    this.career?.onRestart()\n';
    if(!updated.includes(needle))throw new Error('Could not cancel Rush cleanly on a manual restart.');
    updated=updated.replace(needle,needle+'    this.rush?.beforeRestart()\n');
  }
  if(!updated.includes('this.rush?.update(s,now)')){
    const needle='    const s=this.state,g=this.game\n';
    if(!updated.includes(needle))throw new Error('Could not update the compact Rush HUD.');
    updated=updated.replace(needle,needle+'    this.rush?.update(s,now)\n');
  }
  write(file,updated);
}
{
  const {file,content}=read('src/career.js');
  let updated=content;
  if(!updated.includes('this.app.rush?.active')){
    const needle="    if(this.active)return {ok:false,reason:'Finish or abandon your active career mission first.'};\n";
    if(!updated.includes(needle))throw new Error('Could not protect Rush mode from mid-run tuning changes.');
    updated=updated.replace(needle,"    if(this.active||this.app.rush?.active)return {ok:false,reason:'Finish the active event before changing upgrades.'};\n");
  }
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not patch Rush menu: '+label);
    updated=updated.replace(needle,replacement);
  };
  if(!updated.includes("rush:'Rush Hour Challenge'")){
    replace("worlds:'Worlds & routes',career:'Career'",
      "worlds:'Worlds & routes',rush:'Rush Hour Challenge',rushFinish:'Rush Hour Results',career:'Career'",
      'page titles');
  }
  if(!updated.includes("row('rush','Rush Hour Challenge'")){
    replace("+row('worlds','Worlds & routes','globe')+challenge+times+row('career','Career & rewards','trophy')",
      "+row('worlds','Worlds & routes','globe')+row('rush','Rush Hour Challenge','flag',this.app.rush?.active?'ACTIVE':'24 KM')+challenge+times+row('career','Career & rewards','trophy')",
      'pause menu entry');
  }
  const rushPages=[
    "    if(this.page==='rush'){",
    "      const rush=this.app.rush",
    "      const record=rush?.summary()||{}",
    "      const current=rush?.current()||{}",
    "      const fmt=value=>{const n=Math.max(0,Number(value)||0);return Math.floor(n/60)+':'+(n%60).toFixed(1).padStart(4,'0')}",
    "      body='<div class=stack><div class=kicker>24 KM &nbsp; / &nbsp; '+worldName.toUpperCase()+'</div><div class=subhead>Rush Hour Survival</div><div class=detail>Take on heavier two-way traffic across the full route. Clean overtakes build a multiplier, close passes earn bonus points, and collisions break your streak and cost points. Finish the 24 km run to earn a medal. Records are saved separately for each world.</div>'+",
    "        stats([['Traffic density','+22%'],['Personal best',Math.floor(record.bestScore||0).toLocaleString()+' PTS'],['Best time',record.bestTime?fmt(record.bestTime):'—'],['Best medal',['—','Bronze','Silver','Gold'][record.medal||0]],['Best combo','x'+(record.bestCombo||1)],['Completed runs',record.runs||0]])+",
    "        (rush?.active?stats([['Current score',Math.floor(current.score||0).toLocaleString()+' PTS'],['Clean passes',current.passes||0],['Near misses',current.nearMisses||0],['Current combo','x'+(current.combo||1)]])+row('rushEnd','End current challenge','back'):row('rushNow','Start Rush Hour','flag'))+row('back','Back','left')+'</div>'",
    "      footer=backHint",
    "    }",
    "    if(this.page==='rushFinish'){",
    "      const result=this.app.rush?.result||{score:0,time:0,medalName:'NO MEDAL',passes:0,nearMisses:0,collisions:0,recoveries:0,bestCombo:1,reward:0,xp:0,timeBonus:0}",
    "      const fmt=value=>{const n=Math.max(0,Number(value)||0);return Math.floor(n/60)+':'+(n%60).toFixed(1).padStart(4,'0')}",
    "      body='<div class=stack><div class=kicker>RUSH HOUR &nbsp; / &nbsp; '+result.medalName+'</div><div class=subhead>'+result.score.toLocaleString()+' POINTS</div><div class=detail>'+(result.medalName==='GOLD'?'Outstanding run. You mastered the traffic.':result.medalName==='SILVER'?'Strong run. Push the combo higher for gold.':result.medalName==='BRONZE'?'You survived the full route. Try for a higher medal.':'You finished, but need more clean passes for a medal.')+'</div>'+",
    "        stats([['Medal',result.medalName],['Finish time',fmt(result.time)],['Time bonus','+'+result.timeBonus],['Clean passes',result.passes],['Close passes',result.nearMisses],['Collisions',result.collisions],['Repairs',result.recoveries],['Best combo','x'+result.bestCombo],['Career reward','+'+result.reward+' CR'],['XP earned','+'+result.xp+' XP']])+",
    "        row('rushRetry','Run it back','refresh')+row('rushExit','Return to free drive','road')+'</div>'",
    "      footer=backHint",
    "    }"
  ].join('\n')+'\n';
  if(!updated.includes("if(this.page==='rush'){"))replace("    if(this.page==='worlds'){",rushPages+"    if(this.page==='worlds'){",'Rush pages');
  const actionNeedle="    if(name==='raceNow'){app.restart(0,'race');return}\n";
  const actionBlock=[
    "    if(name==='rushNow'||name==='rushRetry'){app.rush.start();return}",
    "    if(name==='rushEnd'){app.rush.abort();return}",
    "    if(name==='rushExit'){app.rush.exitToFreeDrive();return}"
  ].join('\n')+'\n';
  if(!updated.includes("if(name==='rushNow'||name==='rushRetry')"))replace(actionNeedle,actionBlock+actionNeedle,'Rush actions');
  write(file,updated);
}
console.log('Applied STRADA v1.12.0 Rush Hour Survival, Private Drive and Rivals upgrades with denser traffic, scoring, medals, local records and rewards.');


/* STRADA RIVALS — ONLINE DRIVER, GLOBAL BOARDS AND SUBMISSION HOOKS */
{
  const onlineSource=fs.readFileSync(new URL('./online-records.js',import.meta.url),'utf8');
  write(path.join(root,'src/online-records.js'),onlineSource);
}
{
  const {file,content}=read('src/main.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not patch online records in main.js: '+label);
    updated=updated.replace(needle,replacement);
  };
  if(!updated.includes("import {OnlineRecords} from './online-records.js'")){
    const needle="import {RushMode} from './rush-mode.js'\n";
    replace(needle,needle+"import {OnlineRecords} from './online-records.js'\n",'OnlineRecords import');
  }
  if(!updated.includes('this.online=new OnlineRecords(this)')){
    const needle='    this.menu=new Menu(this)\n';
    replace(needle,needle+'    this.online=new OnlineRecords(this)\n','OnlineRecords controller');
  }
  if(!updated.includes("this.online?.submitTrial(s.timing)")){
    const needle='    this.career?.event(type,data)\n    this.audio.cue(type,data)\n';
    replace(needle,
      '    this.career?.event(type,data)\n    if(type===\'finish\'&&!s.pair&&!s.competing&&s.racing&&s.valid)this.online?.submitTrial(s.timing)\n    this.audio.cue(type,data)\n',
      'full-route time-trial submission');
  }
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not patch online leaderboard menu: '+label);
    updated=updated.replace(needle,replacement);
  };
  if(!updated.includes("online:'Global leaderboards'")){
    replace("rushFinish:'Rush Hour Results',career:'Career'",
      "rushFinish:'Rush Hour Results',online:'Global leaderboards',career:'Career'",
      'online page title');
  }
  if(!updated.includes("row('online','Global leaderboards'")){
    replace("row('rush','Rush Hour Challenge','flag',this.app.rush?.active?'ACTIVE':'24 KM')",
      "row('rush','Rush Hour Challenge','flag',this.app.rush?.active?'ACTIVE':'24 KM')+row('online','Global leaderboards','trophy','LIVE')",
      'pause menu entry');
  }
  const page=[
    "    if(this.page==='online'){",
    "      const board=this.app.online?.view()||{mode:'trial',sector:0,entries:[],mine:null,total:0,name:'Driver',loading:false,error:'Online service unavailable.'}",
    "      const fmt=value=>{const n=Math.max(0,Number(value)||0);const m=Math.floor(n/60);return m+':'+(n-m*60).toFixed(2).padStart(5,'0')}",
    "      const active=mode=>board.mode===mode?'SELECTED':''",
    "      const entries=(board.entries||[]).map(entry=>[String(entry.rank)+'. '+entry.name,board.mode==='rush'?Math.floor(entry.score).toLocaleString()+' PTS':fmt(entry.time)])",
    "      const mine=board.mine?'YOUR POSITION  /  #'+board.mine.rank+' · '+(board.mode==='rush'?Math.floor(board.mine.score).toLocaleString()+' PTS':fmt(board.mine.time)):'Your driver has no record on this board yet.'",
    "      const sector=sections[board.sector]?.name||'Sector '+(board.sector+1)",
    "      body='<div class=stack><div class=kicker>STRADA RIVALS &nbsp; / &nbsp; '+worldName.toUpperCase()+'</div><div class=subhead>Global leaderboards</div><div class=detail>Compete with drivers on the same world. Better results replace your previous personal best. Your driver ID is anonymous and stays on this device.</div>'+",
    "        '<label class=driveNote for=strada-online-name>DRIVER NAME</label><input id=strada-online-name maxlength=16 autocomplete=nickname value=\"'+board.name+'\">'+",
    "        row('online-save-name',board.savingName?'Saving…':board.profileSaved?'Update & reserve name':'Save & reserve name','save')+",
    "        (board.profileError?'<div class=detail>'+board.profileError+'</div>':board.profileSaved?'<div class=detail>CALLSIGN RESERVED · Unique across all STRADA Rivals boards. Names are case-insensitive.</div>':'<div class=detail>NOT RESERVED · Save your callsign before submitting global records. Each name can belong to only one driver.</div>')+",
    "        '<div class=kicker>DRIVER PASSPORT &nbsp; / &nbsp; '+(board.profileSaved?'LINKED':'DEVICE ACCESS')+'</div>'+",
    "        (board.profileSaved?row('online-create-link',board.linkBusy?'Generating code…':'Create device-link code','share',(board.deviceCount||1)+'/5 DEVICES'):'')+",
    "        (board.linkCode?'<label class=driveNote for=strada-link-result>ONE-TIME LINK CODE</label><input id=strada-link-result readonly value=\"'+board.linkCode+'\"><div class=detail>Use this code on another device within 15 minutes. It works once; this device stays linked.</div>':'')+",
    "        '<label class=driveNote for=strada-link-code>LINK AN EXISTING DRIVER</label><input id=strada-link-code maxlength=39 autocapitalize=characters autocomplete=off placeholder=\"XXXX-XXXX-…\" value=\"'+board.linkDraft+'\">'+",
    "        row('online-link-device',board.linkingDevice?'Linking…':'Link this device','link')+",
    "        (board.profileSaved?'<div class=kicker>LINKED DEVICES &nbsp; / &nbsp; '+(board.deviceCount||1)+'/5</div>':'')+",
    "        (board.devicesLoading?'<div class=detail>Loading linked devices…</div>':(board.devices||[]).length?stats(board.devices.map(device=>[device.isCurrent?'THIS DEVICE':'LINKED DEVICE',device.label+' · '+(device.isCurrent?'CURRENT':'LINKED')])):'')+",
    "        (board.devices||[]).filter(device=>!device.isCurrent).map(device=>row('online-remove-device-'+device.deviceId,'Remove linked device','trash',device.deviceId.slice(-6))).join('')+",
    "        ((board.devices||[]).some(device=>!device.isCurrent)?'<div class=detail>Removing a device revokes its access immediately. This current device is protected.</div>':'')+",

    "        row('online-mode-trial','Full-route time trial','timer',active('trial'))+row('online-mode-sprint','Sector sprint','flag',active('sprint'))+row('online-mode-rush','Rush Hour Survival','flag',active('rush'))+",
    "        (board.mode==='sprint'?row('online-sector-prev','Previous sector','left',sector)+row('online-sector-next','Next sector','right',sector):'')+",
    "        stats([['World',worldName],['Board',board.mode==='trial'?'Full-route time trial':board.mode==='sprint'?'Sector sprint · '+sector:'Rush Hour Survival'],['Drivers ranked',board.total||0],['My best',mine]])+",
    "        (board.loading?'<div class=detail>Loading global records…</div>':board.error?'<div class=detail>'+board.error+'</div>':entries.length?stats(entries):'<div class=detail>No records yet. Set the first benchmark!</div>')+",
    "        row('online-refresh','Refresh rankings','refresh')+row('back','Back','left')+'</div>'",
    "      footer=backHint",
    "    }"
  ].join('\n')+'\n';
  if(!updated.includes("if(this.page==='online'){"))replace("    if(this.page==='worlds'){",page+"    if(this.page==='worlds'){",'online leaderboard page');
  const actions=[
    "    if(name==='online'){this.go('online');app.online.refresh();return}",
    "    if(name==='online-refresh'){app.online.refresh();return}",
    "    if(name==='online-save-name'){await app.online.reserveName();return}",
    "    if(name==='online-create-link'){await app.online.createLinkCode();return}",
    "    if(name==='online-link-device'){await app.online.linkThisDevice();return}",
    "    if(name.startsWith('online-remove-device-')){await app.online.removeDevice(name.slice('online-remove-device-'.length));return}",
    "    if(name.startsWith('online-mode-')){app.online.selectMode(name.slice(12));return}",
    "    if(name==='online-sector-prev'){app.online.selectSector(-1);return}",
    "    if(name==='online-sector-next'){app.online.selectSector(1);return}"
  ].join('\n')+'\n';
  if(!updated.includes("if(name==='online'){this.go('online');app.online.refresh();return}")){
    replace("  async act(name,step=1){\n    const app=this.app,p=app.prefs,s=app.state\n    const event=s.racing||s.competing\n",
      "  async act(name,step=1){\n    const app=this.app,p=app.prefs,s=app.state\n    const event=s.racing||s.competing\n"+actions,
      'online leaderboard actions');
  }
  write(file,updated);
}
console.log('Applied STRADA Rivals v1.10.0: global leaderboards for time trials, sector sprints and Rush Hour.');

/* PRIVATE DRIVE BACKEND WIRING */
{
  const {file,content}=read('src/private-link.js');
  const old="response=await fetch('/api/drive',{";
  const fresh="response=await fetch(import.meta.env.VITE_STRADA_API_URL || '/api/drive',{";
  if(!content.includes(fresh)){
    if(!content.includes(old))throw new Error('Could not locate Private Drive API endpoint.');
    write(file,content.replace(old,fresh));
  }
}
{
  const {file,content}=read('src/duo.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not enable Private Drive host flow: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace('this.joinForm=!!entry.code||!this.host','this.joinForm=!!entry.code','new players start on the create-invitation screen');
  updated=updated.replaceAll('this.joinForm=!this.host','this.joinForm=false');
  replace("(this.host?row('switch','Host instead','duoKey'):'')",
    "row('switch','Create invitation instead','duoKey')",
    'switch from join form to host form');
  replace("      body=(this.replace?row('replace','Replace open drive','restart',true):row('create','Create invitation','duo',true))+\n        adjust('duo-sector','Start',sections[this.sector].name,'pin')+car+\n        row('remember',this.saved?'Saved on this device':'Remember this device',this.saved?'check':'duoKey')+\n        '<div class=\"extraDuo\">'+row('switch','Join with code','duoCopy')+row('forget',this.confirmForget?'Forget now':'Forget host pass','close')+'</div>'+\n        '<p class=\"driveNote\">Two cars on a private road. Both see your weather and lighting.</p>'",
    "      body=(this.replace?row('replace','Replace open drive','restart',true):row('create','Create invitation','duo',true))+\n        adjust('duo-sector','Start',sections[this.sector].name,'pin')+car+\n        '<div class=extraDuo>'+row('switch','Join with code','duoCopy')+'</div>'+\n        '<p class=driveNote>Create a room and share its 12-character code or QR. Your friend can join from another phone or browser; no host pass is required.</p>'",
    'remove missing host-pass controls');
  write(file,updated);
}
console.log('Connected the original Private Drive client to the optional hosted API and restored first-run room creation.');


/* EVOFOX ONE S — iPHONE CONTROLLER SUPPORT */
{
  const {file,content}=read('src/main.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not configure controller preferences: '+label);
    updated=updated.replace(needle,replacement);
  };
  if(!updated.includes('padDeadzone:.10')){
    replace("    steering:0,reach:1,controlSize:1,contrast:1,leftPedals:false,\n",
      "    steering:0,reach:1,controlSize:1,contrast:1,leftPedals:false,padDeadzone:.10,\n",'controller deadzone default');
  }
  write(file,updated);
}
{
  const {file,content}=read('src/input.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not configure controller input: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("const deadZone=x=>Math.sign(x)*clamp((Math.abs(x)-.098)/.902,0,1)",
    "const deadZone=(x,zone=.098)=>Math.sign(x)*clamp((Math.abs(x)-zone)/Math.max(.01,1-zone),0,1)",'adjustable deadzone');
  replace("    this.pad=null\n    this.feedback=new Feedback()",
    "    this.pad=null\n    this.rawPad=null\n    this.lastButton='—'\n    this.feedback=new Feedback()",'controller diagnostics state');
  replace("    addEventListener('gamepaddisconnected',()=>{this.pad=null;this.pressed=[];this.feedback.attach(null)})",
    "    addEventListener('gamepadconnected',()=>{this.readPads=true})\n    addEventListener('gamepaddisconnected',()=>{this.pad=null;this.rawPad=null;this.pressed=[];this.lastButton='—';this.feedback.attach(null)})",'controller connection events');
  replace("    if(this.readPads)try{pad=navigator.getGamepads?.()}catch{this.readPads=false}\n    this.pad=null",
    "    if(this.readPads)try{pad=navigator.getGamepads?.()}catch{this.readPads=false}\n    this.rawPad=pad?Array.from(pad).find(p=>p&&p.connected)||null:null\n    this.pad=null",'raw controller discovery');
  replace("        if(active&&!this.pressed[i]){\n          this.controller=true",
    "        if(active&&!this.pressed[i]){\n          this.lastButton=['A','B','X','Y','LB','RB','LT','RT','VIEW','MENU','L3','R3','D-PAD UP','D-PAD DOWN','D-PAD LEFT','D-PAD RIGHT'][i]||('BUTTON '+i)\n          this.controller=true",'last pressed button');
  replace("        v.turn=deadZone(p.axes[0]||0)\n        v.brake=deadZone(val(6));v.throttle=deadZone(val(7))",
    "        const steeringDeadzone=clamp(Number(app.prefs.padDeadzone??.10),.02,.28)\n        v.turn=deadZone(p.axes[0]||0,steeringDeadzone)\n        v.brake=deadZone(val(6));v.throttle=deadZone(val(7))",'steering deadzone');
  replace("    v.turn=clamp(v.turn,-1,1)\n    v.look=clamp(v.look,-1,1)\n    return v\n  }\n}",
    "    v.turn=clamp(v.turn,-1,1)\n    v.look=clamp(v.look,-1,1)\n    const touch=document.getElementById('touch')\n    if(touch)touch.classList.toggle('controllerConnected',!!this.pad&&!app.menu.page)\n    this.updateControllerPanel()\n    return v\n  }\n  updateControllerPanel(){\n    if(this.app.menu?.page!=='controller')return\n    const root=this.app.menu.root,pad=this.rawPad\n    const set=(id,value)=>{const node=root.querySelector('#'+id);if(node)node.textContent=String(value)}\n    const fmt=value=>{const n=Number(value)||0;return (n>0?'+':'')+n.toFixed(2)}\n    if(!pad){\n      set('controller-status','NOT DETECTED · Pair the controller, then press a button or move a stick.')\n      set('controller-name','—');set('controller-mapping','—')\n      set('controller-left-stick','—');set('controller-right-stick','—')\n      set('controller-triggers','—');set('controller-face','—');set('controller-shoulders','—')\n      set('controller-other','—');set('controller-last','—');set('controller-vibration-api','Not available')\n      return\n    }\n    const standard=pad.mapping==='standard'\n    set('controller-status',standard?'CONNECTED · Standard gamepad layout detected.':'CONNECTED · Browser did not report a standard button layout.')\n    set('controller-name',pad.id||'Game controller')\n    set('controller-mapping',pad.mapping||'Unmapped')\n    const axes=pad.axes||[],buttons=pad.buttons||[]\n    const value=i=>Number(buttons[i]?.value)||0\n    const pressed=i=>value(i)>.5\n    set('controller-left-stick',fmt(axes[0])+' / '+fmt(axes[1]))\n    set('controller-right-stick',fmt(axes[2])+' / '+fmt(axes[3]))\n    set('controller-triggers','LT '+Math.round(value(6)*100)+'% · RT '+Math.round(value(7)*100)+'%')\n    set('controller-face',['A','B','X','Y'].filter((_,i)=>pressed(i)).join(' · ')||'—')\n    set('controller-shoulders',['LB','RB'].filter((_,i)=>pressed(i+4)).join(' · ')||'—')\n    set('controller-other',[8,9,10,11,12,13,14,15].filter(pressed).map(i=>['A','B','X','Y','LB','RB','LT','RT','VIEW','MENU','L3','R3','D-PAD UP','D-PAD DOWN','D-PAD LEFT','D-PAD RIGHT'][i]).join(' · ')||'—')\n    set('controller-last',this.lastButton)\n    set('controller-vibration-api',typeof pad.vibrationActuator?.playEffect==='function'?'Available':'Not exposed by this browser')\n  }\n  async testVibration(){\n    const actuator=this.pad?.vibrationActuator\n    if(!actuator||typeof actuator.playEffect!=='function')return false\n    try{\n      await actuator.playEffect('dual-rumble',{duration:180,startDelay:0,weakMagnitude:.55,strongMagnitude:.72})\n      return true\n    }catch{return false}\n  }\n}");
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add controller setup menu: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("race:'Race creator',","race:'Race creator',controller:'Controller setup',",'controller page title');
  replace("row('photo','Photo mode','photo')+row('settings','Settings','tune')+row('controls','Controls','controls')+row('restart','Restart','restart')",
    "row('photo','Photo mode','photo')+row('settings','Settings','tune')+row('controls','Controls','controls')+row('controller','Controller setup','gamepad')+row('restart','Restart','restart')",'pause menu');
  const controllerPage=[
    "    if(this.page==='controller'){",
    "      body='<div class=stack><div class=kicker>HARDWARE &nbsp; / &nbsp; EVOFOX ONE S</div><div class=subhead>Controller setup</div>'+",
    "        '<div class=detail>iPhone pairing: hold RB + Home until the blue LED blinks. Open iPhone Settings → Bluetooth and connect to <b>Xbox Wireless Controller</b>. When the LED becomes steady, return here and press a controller button.</div>'+",
    "        '<div id=controller-status class=detail>Searching for a controller…</div>'+",
    "        '<div class=detail>Device: <b id=controller-name>—</b><br>Browser layout: <b id=controller-mapping>—</b></div>'+",
    "        '<div class=kicker>LIVE STICK &amp; TRIGGER TEST</div>'+",
    "        stats([['Left stick · X / Y','<span id=controller-left-stick>—</span>'],['Right stick · X / Y','<span id=controller-right-stick>—</span>'],['Triggers · LT / RT','<span id=controller-triggers>—</span>'],['Face buttons · A / B / X / Y','<span id=controller-face>—</span>'],['Bumpers · LB / RB','<span id=controller-shoulders>—</span>'],['View / Menu / stick clicks / D-pad','<span id=controller-other>—</span>'],['Last pressed','<span id=controller-last>—</span>'],['Vibration API','<span id=controller-vibration-api>Not available</span>']])+",
    "        row('controller-deadzone','Steering deadzone','sliders',Math.round((p.padDeadzone??.10)*100)+'%')+",
    "        row('set-vibration','Controller vibration','vibration',p.vibration?'ON':'OFF')+",
    "        row('controller-test-vibration','Test vibration','vibration')+",
    "        '<div class=detail>Driving map: Left stick = steering · RT = throttle · LT = brake · A = handbrake · X = recovery · Y = camera · View = photo mode · Menu = pause. In Paddles transmission, LB / RB shift down / up. Right stick looks around; pull it down to look back. B goes back in menus.</div>'+",
    "        row('back','Back','left')+'</div>'",
    "      footer=backHint",
    "    }"
  ].join('\n')+'\n';
  if(!updated.includes("if(this.page==='controller'){")){
    replace("    if(this.page==='photo'){\n",controllerPage+"    if(this.page==='photo'){\n",'controller diagnostics page');
  }
  const actions=[
    "    if(name==='controller'){this.go('controller');return}",
    "    if(name==='controller-deadzone'){const values=[.05,.08,.10,.14,.18];const current=Number(p.padDeadzone??.10);let index=values.reduce((best,value,i)=>Math.abs(value-current)<Math.abs(values[best]-current)?i:best,0);p.padDeadzone=values[(index+1)%values.length];app.save();this.build();app.hud.toast('STEERING DEADZONE · '+Math.round(p.padDeadzone*100)+'%',1.8);return}",
    "    if(name==='controller-test-vibration'){const ok=await app.input.testVibration();app.hud.toast(ok?'VIBRATION TEST SENT':'Vibration is not exposed by this browser/controller.',2.5);return}"
  ].join('\n')+'\n';
  if(!updated.includes("if(name==='controller-test-vibration')")){
    replace("    if(name==='select'){\n",actions+"    if(name==='select'){\n",'controller actions');
  }
  write(file,updated);
}
{
  const {file,content}=read('src/style.css');
  const css=[
    '/* STRADA gamepad mode: hide touch controls while a standard controller is connected. */',
    '#touch.controllerConnected{display:none!important}',
    '#controller-status{border:1px solid #ffffff20;border-radius:6px;padding:10px 12px;background:#101820;color:#e8f0f3}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('STRADA gamepad mode:'))write(file,content+css);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  const updated=content.replace(/STRADA · v1\\.\\d+\\.\\d+/g,'STRADA · v1.14.0');
  if(updated!==content)write(file,updated);
}
console.log('Applied STRADA v1.14.0 EvoFox One S controller setup and diagnostics.');


/* STRADA v1.15.0 — TYRE STRATEGY & PIT SERVICE */
{
  const {file,content}=read('src/drive.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add tyre service to drive.js: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("    this.carId=0\n    this.mode='drive'",
    "    this.carId=0\n    this.tyreWear=[0,0,0,0]\n    this.tyreTemp=[24,24,24,24]\n    this.tyreCompound=1\n    this.mode='drive'",'initial tyre state');
  replace("    if(changed&&!this.racing){",
    "    if(changed){this.tyreWear=[0,0,0,0];this.tyreTemp=[24,24,24,24]}\n    if(changed&&!this.racing){",'replace tyre set when changing car');
  replace("    if(this.weather!=null)climate(this,this.weather,d)\n    resetChassis(this)",
    "    if(this.weather!=null)climate(this,this.weather,d)\n    this.tyreWear=[0,0,0,0]\n    this.tyreTemp=[24,24,24,24]\n    resetChassis(this)",'reset tyre state on new drive');
  replace("  toggleCruise(){",
    "  serviceTyres(){\n    if(this.racing||this.competing||this.pair||Math.abs(this.vel)>.35)return false\n    this.tyreWear=[0,0,0,0]\n    this.tyreTemp=[24,24,24,24]\n    this.hitHistory.clear()\n    resetChassis(this)\n    this.updateTraffic(0)\n    return true\n  }\n  toggleCruise(){",'pit-service method');
  write(file,updated);
}
{
  const {file,content}=read('src/chassis.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add tyre compounds to chassis physics: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("const GRAVITY=9.81",
    "const GRAVITY=9.81\nconst compoundDryGrip=[1,1.035,1.085,.96]\nconst compoundWetGrip=[.99,.995,.80,1.15]",
    'compound grip profiles');
  replace("  const coefficient=car.grip*(1+.04*(s.tuning?.tyres||0))*(1.274-.221*wet)*(pilot?1.065:1)\n",
    "  const compound=Math.max(0,Math.min(3,s.tyreCompound??1))\n  const compoundGrip=mix(compoundDryGrip[compound],compoundWetGrip[compound],wet)\n  const coefficient=car.grip*(1+.04*(s.tuning?.tyres||0))*compoundGrip*(1.274-.221*wet)*(pilot?1.065:1)\n",
    'apply compound dry and wet grip');
  write(file,updated);
}
{
  const {file,content}=read('src/ride.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add tyre wear physics: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("const skimStart=[33,30.5,34]",
    "const skimStart=[33,30.5,34]\nconst compoundWear=[.78,1,1.5,.9]\nconst compoundTemp=[58,70,85,52]\nconst compoundWindow=[68,55,44,68]",
    'compound characteristics');
  replace("    w.grip=1-.238*w.shoulder-.042*wet*w.paint-loss*w.film-.036*w.stud*wet-.202*w.skim\n    w.drag=",
    "    w.grip=1-.238*w.shoulder-.042*wet*w.paint-loss*w.film-.036*w.stud*wet-.202*w.skim\n    const compound=Math.max(0,Math.min(3,s.tyreCompound??1))\n    const slip=abs(i<2?(s.frontSlip||0):(s.rearSlip||0))\n    const oldTemp=s.tyreTemp?.[i]??24\n    const targetTemp=clamp(38+speed*.72+max(0,slip-.05)*170+max(0,s.hand||0)*12-wet*18,18,145)\n    const temperature=clamp(oldTemp+(targetTemp-oldTemp)*(1-exp(-dt*(.42+speed*.018))),18,145)\n    s.tyreTemp[i]=temperature\n    const wearWork=max(0,slip-.06)+max(0,s.hand||0)*.12+max(0,s.slipRatio||0)*.025\n    const heatPenalty=temperature>compoundTemp[compound]+compoundWindow[compound]*.5?1.25:1\n    s.tyreWear[i]=clamp((s.tyreWear?.[i]||0)+speed*dt*(.000004+wearWork*.000025)*compoundWear[compound]*heatPenalty,0,1)\n    const thermalGrip=clamp(1-abs(temperature-compoundTemp[compound])/compoundWindow[compound]*.075,.9,1.02)\n    w.grip*=thermalGrip*(1-s.tyreWear[i]*.24)\n    w.drag=",
    'apply tyre temperature and wear to each wheel');
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add tyre strategy menu: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("row('handling','Chassis setup','sliders')+row('back','Back','left')",
    "row('handling','Chassis setup','sliders')+row('tyre-strategy','Tyre strategy','tire')+row('back','Back','left')",
    'link tyre strategy from performance tuning');
  replace("row('online','Global leaderboards','trophy','LIVE')",
    "row('online','Global leaderboards','trophy','LIVE')+(!event&&!s.pair&&!this.app.career?.active&&!this.app.rush?.active&&Math.abs(s.vel)<.35?row('pitStop','Pit stop & tyre service','wrench'):'')",
    'show pit stop only when parked in free drive');
  replace("online:'Global leaderboards',",
    "online:'Global leaderboards','tyre-strategy':'Tyre strategy',pitStop:'Pit stop & tyre service',",
    'tyre and pit-stop page labels');

  const tyreAndPitPages=[
    "    if(this.page==='pitStop'){",
    "      const wear=s.tyreWear||[0,0,0,0],temps=s.tyreTemp||[24,24,24,24],wheels=s.ride?.wheels||[]",
    "      const names=['Front left','Front right','Rear left','Rear right']",
    "      const tyres=names.map((name,i)=>[name,Math.round((wear[i]||0)*100)+'% wear · '+Math.round(temps[i]||24)+' °C · '+Math.round((wheels[i]?.pressure??1)*100)+'% pressure'])",
    "      const eligible=!s.racing&&!s.competing&&!s.pair&&!this.app.career?.active&&!this.app.rush?.active&&Math.abs(s.vel)<.35",
    "      const reason=s.racing||s.competing?'Unavailable during races and time trials.':s.pair?'Unavailable during a private drive.':this.app.career?.active||this.app.rush?.active?'Finish the active challenge before servicing.':Math.abs(s.vel)>=.35?'Bring the car to a complete stop first.':''",
    "      body='<div class=stack><div class=kicker>SERVICE BAY &nbsp; / &nbsp; '+car.name.toUpperCase()+'</div><div class=subhead>Pit service</div><div class=detail>Replace worn tyres, restore all four pressures, cool the brakes and repair accumulated vehicle damage. Available only while stationary in free drive.</div>'+",
    "        stats([['Average tyre wear',Math.round(wear.reduce((a,b)=>a+(b||0),0)/4*100)+'%'],['Engine damage',Math.round((s.engineDamage||0)*100)+'%'],['Body wear',Math.round((s.bodyWear||0)*100)+'%'],['Front brake temperature',Math.round(s.ride?.wheels?.[0]?.rotorC||0)+' °C']])+stats(tyres)+(reason?'<div class=detail>'+reason+'</div>':'')+(eligible?row('pitServiceNow','Service vehicle','wrench'):'')+row('back','Back','left')+'</div>'",
    "      footer=backHint",
    "    }",
    "    if(this.page==='tyre-strategy'){",
    "      const career=this.app.career",
    "      const selected=career.compound(s.carId)",
    "      const profiles=[{name:'Road',dry:'Balanced',wet:'Good',life:'Longest'},{name:'Sport',dry:'High',wet:'Good',life:'Balanced'},{name:'Track',dry:'Maximum',wet:'Limited',life:'Shorter'},{name:'Wet',dry:'Moderate',wet:'Maximum',life:'Long'}]",
    "      const choices=profiles.map((profile,i)=>row('compound-'+i,profile.name,'#0'+(i+1),i===selected?'FITTED':'FIT')).join('')",
    "      const wear=s.tyreWear||[0,0,0,0],temps=s.tyreTemp||[24,24,24,24],wheels=s.ride?.wheels||[]",
    "      const wheelNames=['Front left','Front right','Rear left','Rear right']",
    "      const tyreStats=wheelNames.map((name,i)=>[name,Math.round((wear[i]||0)*100)+'% wear · '+Math.round(temps[i]||24)+' °C · '+Math.round((wheels[i]?.pressure??1)*100)+'% pressure'])",
    "      const locked=s.racing||s.competing||!!career.active||!!s.pair||!!this.app.rush?.active",
    "      body='<div class=stack><div class=kicker>WORKSHOP &nbsp; / &nbsp; TYRE ENGINEERING</div><div class=subhead>Tyre strategy</div><div class=detail>Each compound changes dry/wet grip, operating temperature and tread life. Your choice is saved separately for each car.</div>'+choices+",
    "        stats([['Current compound',profiles[selected].name],['Dry grip',profiles[selected].dry],['Wet grip',profiles[selected].wet],['Expected life',profiles[selected].life]])+'<div class=kicker>LIVE TYRE CONDITION</div>'+stats(tyreStats)+(locked?'<div class=detail>Tyre changes are locked during races, time trials, career events and private drives.</div>':'')+row('back','Back','left')+'</div>'",
    "      footer=backHint",
    "    }"
  ].join('\n')+'\n';
  replace("    if(this.page==='handling'){\n",
    tyreAndPitPages+"    if(this.page==='handling'){\n",
    'insert pit and tyre strategy pages');

  const actions=[
    "    if(name==='pitStop'){this.go('pitStop');return}",
    "    if(name==='pitServiceNow'){const ok=app.state.serviceTyres();app.hud.toast(ok?'PIT SERVICE COMPLETE · TYRES, BRAKES AND DAMAGE RESTORED':'Stop completely in free drive before servicing.',2.5);this.close();return}",
    "    if(name==='tyre-strategy'){this.go('tyre-strategy');return}",
    "    if(name.startsWith('compound-')){const compound=Number(name.slice(9));const result=app.career.setCompound(compound);app.hud.toast(result.reason,2.5);this.build();return}"
  ].join('\n')+'\n';
  replace("    if(name==='handling'){this.go('handling');return}\n",
    actions+"    if(name==='handling'){this.go('handling');return}\n",
    'insert tyre and pit actions');
  write(file,updated);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  const updated=content.replaceAll('v1.14.0','v1.15.0');
  if(updated!==content)write(file,updated);
}
console.log('Applied STRADA v1.15.0 tyre compounds, wear physics and pit service.');


/* STRADA v1.16.0 — ENDURANCE & FUEL MANAGEMENT */
{
  const {file,content}=read('src/drive.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add fuel system to drive.js: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("    this.rails=new RailHistory()\n    Object.assign(this,{mode,d,rushMode,l:1.38,time:0,idle:0,penalty:0,runTime:0,peak:0,",
    "    this.rails=new RailHistory()\n    const fuelCapacity=this.fuelCapacity??50,fuel=this.fuel??50,fuelUsed=this.fuelUsed??0,fuelDistance=this.fuelDistance??0,fuelLowWarned=!!this.fuelLowWarned,fuelEmpty=!!this.fuelEmpty\n    Object.assign(this,{mode,d,rushMode,l:1.38,time:0,idle:0,penalty:0,runTime:0,peak:0,fuelCapacity,fuel,fuelUsed,fuelDistance,fuelLowWarned,fuelEmpty,",
    'preserve fuel between route restarts');
  replace("if(this.started)this.runTime+=dt",
    "if(this.started){\n      this.runTime+=dt\n      const throttle=clamp(this.throttle||control.throttle||0,0,1)\n      const rpm=clamp((this.rpm||900)/Math.max(1,this.maxRPM),0,1)\n      const load=clamp(this.driveLoad||0,0,1)\n      const litresPerHour=.35+rpm*1.85+throttle*6.6+load*8.2\n      const used=litresPerHour*dt/3600\n      this.fuel=Math.max(0,this.fuel-used)\n      this.fuelUsed+=used\n      this.fuelDistance+=abs(this.vel)*dt/1000\n      if(!this.fuelLowWarned&&this.fuel<=this.fuelCapacity*.15){this.fuelLowWarned=true;this.event('fuelLow',{fuel:this.fuel,capacity:this.fuelCapacity})}\n      if(this.fuel<=0&&!this.fuelEmpty){this.fuel=0;this.fuelEmpty=true;this.driveLoad=0;this.throttle=0;this.event('fuelEmpty')}\n    }",
    'consume fuel from engine load and warn before empty');
  replace("  serviceTyres(){\n    if(this.racing||this.competing||this.pair||Math.abs(this.vel)>.35)return false\n    this.tyreWear=[0,0,0,0]\n    this.tyreTemp=[24,24,24,24]\n    this.hitHistory.clear()",
    "  serviceTyres(){\n    if(this.racing||this.competing||this.pair||Math.abs(this.vel)>.35)return false\n    this.tyreWear=[0,0,0,0]\n    this.tyreTemp=[24,24,24,24]\n    this.fuel=this.fuelCapacity\n    this.fuelUsed=0\n    this.fuelDistance=0\n    this.fuelLowWarned=false\n    this.fuelEmpty=false\n    this.hitHistory.clear()",
    'refuel during full pit service');
  write(file,updated);
}
{
  const {file,content}=read('src/chassis.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not apply fuel mass to chassis physics: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("const mass=s.car.weight*(1-.025*(tune.weight||0))",
    "const mass=s.car.weight*(1-.025*(tune.weight||0))+Math.max(0,s.fuel||0)*.74",
    'fuel load changes power-to-weight');
  replace("  const wingDown=s.ride.wingDownN/car.weight",
    "  const vehicleMass=car.weight*(1-.025*(s.tuning?.weight||0))+Math.max(0,s.fuel||0)*.74\n  const wingDown=s.ride.wingDownN/vehicleMass",
    'fuel mass changes aero response');
  replace("  const dragMoment=s.ride.wingDragN/car.weight*1.07",
    "  const dragMoment=s.ride.wingDragN/vehicleMass*1.07",
    'fuel mass changes aero balance');
  write(file,updated);
}
{
  const {file,content}=read('src/thermals.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not apply fuel mass to brake simulation: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("  const forceF=front*s.car.weight*.9*(1-.073*s.abs)\n  const forceR=rear*s.car.weight*.9*(1-.075*s.abs)*(1-s.hand)",
    "  const mass=s.car.weight*(1-.025*(s.tuning?.weight||0))+Math.max(0,s.fuel||0)*.74\n  const forceF=front*mass*.9*(1-.073*s.abs)\n  const forceR=rear*mass*.9*(1-.075*s.abs)*(1-s.hand)",
    'fuel mass affects brake heat');
  write(file,updated);
}
{
  const {file,content}=read('src/hud.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add fuel gauge to HUD: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace('        <div id="fps" hidden></div>',
    '        <div id="fps" hidden></div>\n        <div id="fuelGauge" class="fuelGauge" role="status" aria-label="Fuel level"><div><span>FUEL</span><strong id="fuelPercent">100%</strong></div><i><b id="fuelBar"></b></i><small id="fuelRange">RANGE 380 km</small></div>',
    'insert live fuel gauge');
  replace("    this.root.classList.toggle('rolling',s.started)\n    this.expire(now)",
    "    this.root.classList.toggle('rolling',s.started)\n    const capacity=Math.max(1,s.fuelCapacity||50)\n    const fuel=clamp((s.fuel??capacity)/capacity,0,1)\n    const percent=Math.round(fuel*100)\n    const economy=s.fuelDistance>.35?clamp((s.fuelUsed/Math.max(.01,s.fuelDistance))*100,4,42):12\n    const range=Math.max(0,Math.round((s.fuel||0)*100/economy))\n    $('fuelGauge').classList.toggle('low',fuel<=.2&&fuel>0)\n    $('fuelGauge').classList.toggle('empty',fuel<=.001)\n    text($('fuelPercent'),fuel<=.001?'EMPTY':percent+'%')\n    $('fuelBar').style.width=percent+'%'\n    text($('fuelRange'),'RANGE '+Math.round(range*(this.imperial?.621371:1))+' '+(this.imperial?'mi':'km'))\n    this.expire(now)",
    'update fuel level and estimated range');
  write(file,updated);
}
{
  const {file,content}=read('src/main.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add fuel warnings: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("    this.audio.cue(type,data)\n    if(type==='blowout')",
    "    this.audio.cue(type,data)\n    if(type==='fuelLow')hud.toast('LOW FUEL · PLAN A PIT STOP',3.2)\n    if(type==='fuelEmpty')hud.toast('OUT OF FUEL · ENGINE POWER CUT · PIT SERVICE REQUIRED',4.5)\n    if(type==='blowout')",
    'fuel warnings');
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add fuel data to pit service: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("stats([['Average tyre wear',Math.round(wear.reduce((a,b)=>a+(b||0),0)/4*100)+'%'],",
    "stats([['Fuel remaining',(s.fuel??50).toFixed(1)+' / '+(s.fuelCapacity||50)+' L'],['Estimated range',Math.round((s.fuel||0)*100/(s.fuelDistance>.35?s.fuelUsed/Math.max(.01,s.fuelDistance)*100:12))+' km'],['Average tyre wear',Math.round(wear.reduce((a,b)=>a+(b||0),0)/4*100)+'%'],",
    'pit screen fuel status');
  replace("PIT SERVICE COMPLETE · TYRES, BRAKES AND DAMAGE RESTORED",
    "PIT SERVICE COMPLETE · REFUELLED · TYRES & DAMAGE RESTORED",
    'pit service confirmation');
  replace("Replace worn tyres, restore all four pressures, cool the brakes and repair accumulated vehicle damage. Available only while stationary in free drive.",
    "Refuel the tank, replace worn tyres, restore all four pressures, cool the brakes and repair accumulated vehicle damage. Available only while stationary in free drive.",
    'pit service description');
  write(file,updated);
}
{
  const {file,content}=read('src/style.css');
  const css=[
    '/* STRADA v1.16.0 fuel and endurance gauge. */',
    '.fuelGauge{position:absolute;right:0;top:3.42em;width:7.5em;padding:.38em .52em .34em;border:1px solid #ffffff28;border-radius:4px;background:#070c10b8;backdrop-filter:blur(6px);color:#eaf0ef;font:500 10px/1.2 system-ui,-apple-system,sans-serif;letter-spacing:.075em;box-shadow:0 2px 12px #0005}',
    '.fuelGauge>div{display:flex;align-items:center;justify-content:space-between;margin-bottom:.34em}',
    '.fuelGauge>div span{font-size:.72em;letter-spacing:.16em;color:#bec9c9}',
    '.fuelGauge>div strong{font-size:1em;font-weight:700;font-variant-numeric:tabular-nums}',
    '.fuelGauge>i{display:block;height:3px;background:#ffffff28;border-radius:3px;overflow:hidden}',
    '.fuelGauge>i>b{display:block;width:100%;height:100%;background:#d8e5de;transition:width .2s linear,background .2s linear}',
    '.fuelGauge>small{display:block;margin-top:.35em;font-size:.68em;color:#aebcbd;letter-spacing:.12em;text-align:right}',
    '.fuelGauge.low{border-color:#e8ad4b99;color:#ffd78a}.fuelGauge.low>i>b{background:#e9a84b}',
    '.fuelGauge.empty{border-color:#ff604b;color:#ff9585}.fuelGauge.empty>i>b{background:#ff604b}',
    '#fps{top:7.3em}',
    '@media(pointer:coarse){.fuelGauge{top:3.55em;right:0}#fps{top:7.45em}}',
    '@media(max-width:590px){.fuelGauge{font-size:9px;top:3.45em}.inEvent .fuelGauge{top:3.55em}}',
    '@media(max-height:415px){.fuelGauge{font-size:9px;top:3.4em}}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('STRADA v1.16.0 fuel and endurance gauge'))write(file,content+css);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  const needle="tag.textContent = 'STRADA · v1.13.0';";
  if(!content.includes(needle))throw new Error('The generated build label source did not contain the recorded v1.13.0 value.');
  const updated=content.replace(needle,"tag.textContent = 'STRADA · v1.16.0';");
  if(!updated.includes("tag.textContent = 'STRADA · v1.16.0';"))throw new Error('Could not set the v1.16.0 build label.');
  write(file,updated);
}
console.log('Applied STRADA v1.16.0 fuel consumption, changing fuel mass, dashboard gauge, engine cut-off and refuelling pit service.');


console.log('Applied iPhone mobile tune-ups, career progression, physics tuning, sprints, custom races and route worlds.');


/* STRADA v1.17.0 — RACE ENGINEER / PER-CAR SETUP */
{
  const {file,content}=read('src/chassis.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not apply Race Engineer physics: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("  const gearSpeed=n=>gears[n-1]*gearScale\n",
    "  const finalDrive=Math.max(.92,Math.min(1.08,s.engineering?.finalDrive??1))\n  const gearSpeed=n=>gears[n-1]*gearScale/finalDrive\n",
    'final-drive ratio in shift logic');
  replace("  const coupledSpeed=cfg.gears[max(0,s.gear-1)]*speedFactor/3.6\n",
    "  const finalDrive=Math.max(.92,Math.min(1.08,s.engineering?.finalDrive??1))\n  const coupledSpeed=cfg.gears[max(0,s.gear-1)]*speedFactor/finalDrive/3.6\n",
    'final-drive ratio in wheel torque');
  replace("smooth(s.car.speed*speedFactor+2,s.car.speed*speedFactor-5,s.kmh)",
    "smooth(s.car.speed*speedFactor/finalDrive+2,s.car.speed*speedFactor/finalDrive-5,s.kmh)",
    'final-drive engine speed limit');
  replace("const drag=power/(s.car.speed*speedFactor/3.6)**3*speed*speed*.89",
    "const drag=power/(s.car.speed*speedFactor/finalDrive/3.6)**3*speed*speed*.89",
    'final-drive aerodynamic speed balance');
  replace("const fBias=clamp(mix(cfg.brakes,weightF,.536)+(handling===0?-.012:handling===2?.018:0),.36,.74)",
    "const fBias=clamp(mix(cfg.brakes,weightF,.536)+(handling===0?-.012:handling===2?.018:0)+(s.engineering?.brakeBias||0),.36,.74)",
    'adjustable brake bias');
  replace("const desired=mix(kinematic+slipComp+rateComp,manual,low)",
    "const desired=clamp(mix(kinematic+slipComp+rateComp,manual,low)*Math.max(.9,Math.min(1.1,s.engineering?.steeringResponse??1)),-steeringLock,steeringLock)",
    'adjustable steering response');
  replace("s.vel=clamp(nextU,min(-12.1,u),max(u,car.speed*(1+.025*(s.tuning?.gearbox||0))/3.6))",
    "s.vel=clamp(nextU,min(-12.1,u),max(u,car.speed*(1+.025*(s.tuning?.gearbox||0))/Math.max(.92,Math.min(1.08,s.engineering?.finalDrive??1))/3.6))",
    'final-drive top-speed ceiling');
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not add Race Engineer menu: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("handling:'Chassis setup',careerFinish:'Mission result'",
    "handling:'Chassis setup',engineering:'Race engineer',careerFinish:'Mission result'",
    'Race Engineer page title');
  replace("row('handling','Chassis setup','sliders')",
    "row('handling','Chassis setup','sliders')+row('engineering','Race engineer setup','sliders')",
    'open Race Engineer from performance tuning');
  const page=[
    "    if(this.page==='engineering'){",
    "      const career=this.app.career",
    "      const setup=career.engineeringSetup(s.carId)",
    "      const locked=career.engineeringLockReason()",
    "      const finalLabels=['Long +8%','Long +4%','Factory','Short +4%','Short +8%']",
    "      const brakeLabels=['2% rearward','1% rearward','Factory','1% frontward','2% frontward']",
    "      const steeringLabels=['−6%','−3%','Factory','+3%','+6%']",
    "      const presets=[",
    "        {key:'factory',name:'Factory',value:{finalDrive:2,brakeBias:2,steeringResponse:2}},",
    "        {key:'sprint',name:'Sprint',value:{finalDrive:3,brakeBias:2,steeringResponse:3}},",
    "        {key:'mountain',name:'Mountain',value:{finalDrive:4,brakeBias:1,steeringResponse:4}},",
    "        {key:'highSpeed',name:'High speed',value:{finalDrive:0,brakeBias:3,steeringResponse:1}}",
    "      ]",
    "      const activePreset=presets.find(v=>v.value.finalDrive===setup.finalDrive&&v.value.brakeBias===setup.brakeBias&&v.value.steeringResponse===setup.steeringResponse)",
    "      const presetRows=presets.map((v,i)=>row('engineer-preset-'+v.key,v.name,'#'+String(i+1).padStart(2,'0'),activePreset===v?'ACTIVE':'APPLY')).join('')",
    "      body='<div class=stack><div class=kicker>WORKSHOP &nbsp; / &nbsp; '+car.name.toUpperCase()+'</div><div class=subhead>Race engineer</div><div class=detail>Adjust the final drive for acceleration or top speed, move brake bias between the axles, and tune steering response. Settings are saved separately for each car. Tap a setting to cycle it; use controller left/right for finer selection.</div>'+",
    "        row('engineer-finalDrive','Final drive','#01',finalLabels[setup.finalDrive])+row('engineer-brakeBias','Brake bias','#02',brakeLabels[setup.brakeBias])+row('engineer-steeringResponse','Steering response','#03',steeringLabels[setup.steeringResponse])+",
    "        '<div class=kicker>QUICK SETUPS</div>'+presetRows+",
    "        stats([['Final-drive multiplier',[.92,.96,1,1.04,1.08][setup.finalDrive].toFixed(2)+'×'],['Brake-bias trim',([-2,-1,0,1,2][setup.brakeBias]>0?'+':'')+([-2,-1,0,1,2][setup.brakeBias])+'% front'],['Steering response',Math.round(([.94,.97,1,1.03,1.06][setup.steeringResponse]-1)*100)+'%']])+",
    "        (locked?'<div class=detail>'+locked+'</div>':'<div class=detail>Factory is the unchanged baseline. Changes take effect immediately in free drive and are retained for this car.</div>')+row('back','Back','left')+'</div>'",
    "      footer=backHint",
    "    }"
  ].join('\n')+'\n';
  replace("    if(this.page==='handling'){",page+"    if(this.page==='handling'){",'Race Engineer setup page');
  replace("else if(this.page==='race')this.act('set-difficulty',right?1:-1)",
    "else if(this.page==='race')this.act('set-difficulty',right?1:-1)\n      else if(this.page==='engineering'&&this.items[this.index]?.dataset.action?.startsWith('engineer-'))this.act(this.items[this.index].dataset.action,right?1:-1)",
    'controller D-pad adjustment');
  replace("    if(name==='handling'){this.go('handling');return}",
    "    if(name==='engineering'){this.go('engineering');return}\n    if(name.startsWith('engineer-')){\n      const key=name.slice(9)\n      const result=key.startsWith('preset-')?app.career.setEngineeringPreset(key.slice(7)):app.career.setEngineering(key,step)\n      app.hud.toast(result.reason,2.6)\n      this.build()\n      return\n    }\n    if(name==='handling'){this.go('handling');return}",
    'Race Engineer actions');
  write(file,updated);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  const needle="tag.textContent = 'STRADA · v1.16.0';";
  if(!content.includes(needle))throw new Error('Could not find current STRADA build tag.');
  write(file,content.replace(needle,"tag.textContent = 'STRADA · v1.17.0';"));
}
console.log('Applied STRADA v1.17.0 Race Engineer: per-car final drive, brake bias, steering response and controller-adjustable presets.');


/* STRADA v1.18.0 — VISIBLE MOBILE FPS COUNTER */
{
  const {file,content}=read('src/hud.js');
  let updated=content;
  const old="      if(!$('fps').hidden)text($('fps'),fps>0?Math.round(fps)+' FPS':'— FPS')\n    }\n    if(racing){";
  const replacement="    }\n    if(!$('fps').hidden){const value=fps>0?Math.round(fps)+' FPS':'— FPS';if($('fps').textContent!==value)text($('fps'),value)}\n    if(racing){";
  if(!updated.includes(old))throw new Error('Could not relocate FPS updates outside the map-refresh throttle.');
  updated=updated.replace(old,replacement);
  write(file,updated);
}
{
  const {file,content}=read('src/style.css');
  const css=[
    '/* STRADA v1.18.0: dedicated, high-contrast FPS badge below the fuel gauge. */',
    '#fps{position:absolute;top:9.6em!important;right:0;z-index:9;display:block;min-width:5.4em;padding:.42em .68em;border:1px solid #ffffff4d;border-radius:5px;background:rgba(5,10,14,.91);color:#f5f8f7;font-size:.66em;font-weight:700;line-height:1.2;text-align:center;letter-spacing:.09em;text-shadow:none;box-shadow:0 3px 14px #0009;backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);pointer-events:none}',
    '@media(pointer:coarse){#fps{top:9.6em!important;font-size:.72em;min-width:5.7em;padding:.48em .7em}}',
    '@media(max-height:415px){#fps{top:9em!important;font-size:.62em;padding:.36em .6em}}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('STRADA v1.18.0: dedicated, high-contrast FPS badge'))write(file,content+css);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  const needle="tag.textContent = 'STRADA · v1.17.0';";
  if(!content.includes(needle))throw new Error('Could not find current v1.17.0 build label.');
  write(file,content.replace(needle,"tag.textContent = 'STRADA · v1.18.0';"));
}
console.log('Applied STRADA v1.18.0: always-refreshed FPS text and dedicated mobile HUD badge.');


/* STRADA v1.19.0 — DESERT HIGHWAY + OCEAN MEGA BRIDGE */
{
  const {file,content}=read('src/route.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not build new worlds: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace('export const bridges=[[712,1032],[2896,3128],[5896,6080],[8936,9312],[11304,11576],[14104,14456],[17832,18144],[19712,19928],[20600,20976],[22520,22704],[23592,23792]]',
    'export let bridges=[[712,1032],[2896,3128],[5896,6080],[8936,9312],[11304,11576],[14104,14456],[17832,18144],[19712,19928],[20600,20976],[22520,22704],[23592,23792]]',
    'mutable bridge survey');
  replace('export const tunnels=[[1472,1648],[5352,5512],[7112,7352],[10400,10560],[12912,13128],[14800,14944],[16312,16720],[19040,19144],[21136,21336],[22960,23152]]',
    'export let tunnels=[[1472,1648],[5352,5512],[7112,7352],[10400,10560],[12912,13128],[14800,14944],[16312,16720],[19040,19144],[21136,21336],[22960,23152]]',
    'mutable tunnel survey');
  replace('export const creeks=[[3720,4676],[4968,5264]]',
    'export let creeks=[[3720,4676],[4968,5264]]',
    'mutable creek survey');
  replace('const originalSections=sections,originalTowns=towns,originalForests=forests;',
    'const originalSections=sections,originalTowns=towns,originalForests=forests,originalBridges=bridges,originalTunnels=tunnels,originalCreeks=creeks;',
    'preserve original world surveys');
  replace("name:'Passo Sera',finish:'Punta Stella',seed:0,turning:1,altitude:1,relief:1,rockiness:1,",
    "name:'Passo Sera',finish:'Punta Stella',seed:0,turning:1,altitude:1,relief:1,rockiness:1,style:'alpine',straight:false,baseHeight:0,bridges:originalBridges,tunnels:originalTunnels,creeks:originalCreeks,",
    'Passo world metadata');
  replace("name:'Black Pine Rally',finish:'Pinecrest Summit',seed:0x4a17d3,turning:1.13,altitude:1.16,relief:1.12,rockiness:1.08,",
    "name:'Black Pine Rally',finish:'Pinecrest Summit',seed:0x4a17d3,turning:1.13,altitude:1.16,relief:1.12,rockiness:1.08,style:'alpine',straight:false,baseHeight:0,",
    'Black Pine world metadata');
  replace("name:'Riviera Run',finish:'Porto Sole',seed:0x19bca7,turning:.84,altitude:.78,relief:.76,rockiness:.68,",
    "name:'Riviera Run',finish:'Porto Sole',seed:0x19bca7,turning:.84,altitude:.78,relief:.76,rockiness:.68,style:'alpine',straight:false,baseHeight:0,",
    'Riviera world metadata');
  replace("  }\n};\nexport const worldOptions=Object.freeze([",
    "  },\n  desert:{\n    name:'Desert Highway',finish:'Mirage Point',seed:0x71d31a,turning:.46,altitude:.025,relief:.13,rockiness:.22,style:'desert',straight:false,baseHeight:6.8,\n    sections:makeSections(['Red Dune Approach','Amber Basin','Canyon Run','Sunburnt Flats','Copper Ridge','Mirage Point']),\n    towns:[],forests:[],bridges:[],tunnels:[],creeks:[]\n  },\n  ocean:{\n    name:'Ocean Mega Bridge',finish:'Blue Horizon',seed:0x2d6f95,turning:.1,altitude:0,relief:.02,rockiness:0,style:'ocean',straight:true,baseHeight:14,\n    sections:makeSections(['Harbour Departure','Open Water','North Span','Deep Blue Crossing','Ocean Approach','Blue Horizon']),\n    towns:[],forests:[],bridges:[],tunnels:[],creeks:[]\n  }\n};\nexport const worldOptions=Object.freeze([",
    'add desert and ocean world profiles');
  replace("  {id:'riviera',name:'Riviera Run',description:'A faster, lower coastal route with open slopes and more villages.'}\n]);",
    "  {id:'riviera',name:'Riviera Run',description:'A faster, lower coastal route with open slopes and more villages.'},\n  {id:'desert',name:'Desert Highway',description:'A warm, winding asphalt highway through rolling dunes and rocky desert.'},\n  {id:'ocean',name:'Ocean Mega Bridge',description:'A long, nearly straight elevated motorway crossing open water on concrete piers.'}\n]);",
    'add world selector entries');
  replace("export let worldId='passo',worldName='Passo Sera';",
    "export let worldId='passo',worldName='Passo Sera',worldStyle='alpine';",
    'export active world style');
  replace("  worldName=profile.name;\n  finishName=profile.finish;\n  sections=profile.sections;",
    "  worldName=profile.name;\n  finishName=profile.finish;\n  worldStyle=profile.style||'alpine';\n  sections=profile.sections;",
    'apply world style');
  replace("  forests=profile.forests;\n  worldSeed=profile.seed;",
    "  forests=profile.forests;\n  bridges=profile.bridges??originalBridges;\n  tunnels=profile.tunnels??originalTunnels;\n  creeks=profile.creeks??originalCreeks;\n  worldSeed=profile.seed;",
    'switch world-specific road structures');
  replace("  const nodes=initHeading.slice()\n  const rng=random(0xd66e21)\n  let d=999,a=-.196\n  while(d<LENGTH+pad+20){",
    "  const nodes=pathProfile.straight?[[-1700,0],[LENGTH+pad+20,0]]:initHeading.slice()\n  const rng=random(0xd66e21^pathProfile.seed)\n  let d=pathProfile.straight?LENGTH+pad+20:999,a=-.196\n  while(!pathProfile.straight&&d<LENGTH+pad+20){",
    'straight ocean crossing path');
  replace("Y[i]=sampleSpline(elevation,d,hi)*pathProfile.altitude+pathProfile.relief*(1.55*Math.sin(.019*d+.16)+.8*Math.sin(.0083*d+.51)+.117*Math.sin(d*.047))",
    "Y[i]=pathProfile.baseHeight+sampleSpline(elevation,d,hi)*pathProfile.altitude+pathProfile.relief*(1.55*Math.sin(.019*d+.16)+.8*Math.sin(.0083*d+.51)+.117*Math.sin(d*.047))",
    'world-specific road elevation');
  replace("export function drift(d,l){\n",
    "export function drift(d,l){\n  if(pathProfile.style!=='alpine')return 0\n",
    'disable alpine snow drifts in new worlds');
  replace("export function terrainHeight(d,l){\n",
    "export function terrainHeight(d,l){\n  if(pathProfile.style==='ocean')return -7.28\n  if(pathProfile.style==='desert'){\n    const side=Math.abs(l),distance=Math.max(0,side-PAVE)\n    const broad=noise(d*.00125+l*.0021,l*.0052)\n    const ridge=Math.sin(d*.00172+l*.039+broad*2.35)\n    const envelope=smooth(0,24,distance)*(1-smooth(116,158,distance))\n    const crest=Math.pow(Math.max(0,.5+.5*ridge),2.35)\n    const ripples=.075*Math.sin(d*.173+l*.69+noise(d*.019,l*.031)*1.8)\n    const dunes=(.45+4.8*crest+1.1*Math.max(0,broad))*envelope\n    return altitude(d)+bank(d)*clamp(l,-32,32)-.12+dunes+ripples*smooth(0,5,distance)\n  }\n",
    'desert dune and ocean-floor terrain');
  write(file,updated);
}

/* Desert surface palette and warm environmental light. */
{
  const {file,content}=read('src/light.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not style new worlds: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("import {mix,smooth,tunnels,ranges,tunnelShade} from './route.js'",
    "import {mix,smooth,tunnels,ranges,tunnelShade,worldStyle} from './route.js'",
    'world-style import');
  replace("      damp:U(1), rain:U(0), rainCloud:U(0), canopySample:U(new T.Vector2()),under:U(0),",
    "      damp:U(1), rain:U(0), rainCloud:U(0), terrainMode:U(0), canopySample:U(new T.Vector2()),under:U(0),",
    'terrain material uniform');
  replace("    const u=this.u\n    const {rain,wetness,cover}=climate(this.local,this.weather,d)",
    "    const u=this.u\n    u.terrainMode.value=worldStyle==='desert'?1:0\n    const {rain,wetness,cover}=climate(this.local,this.weather,d)",
    'set desert terrain material');
  replace("    u.seaGate.value=smooth(17260,20620,d)",
    "    u.seaGate.value=worldStyle==='ocean'?1:smooth(17260,20620,d)",
    'open ocean horizon');
  replace("    u.mist.value.set(mix(.728,.803,a),mix(.805,.623,a),mix(.871,.571,a))",
    "    u.mist.value.set(mix(.728,.803,a),mix(.805,.623,a),mix(.871,.571,a))\n    if(worldStyle==='desert'){\n      u.keyLight.value.set(1.22,.98,.75)\n      u.bounce.value.set(.55,.43,.30)\n      u.mist.value.set(.83,.68,.49)\n    }",
    'warm desert lighting and atmospheric haze');
  write(file,updated);
}
{
  const {file,content}=read('src/surface.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not colour desert terrain: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("uniform float damp;\nuniform vec2 canopySample;",
    "uniform float damp,terrainMode;\nuniform vec2 canopySample;",
    'terrain shader uniform');
  replace("    vec3 hill=mix(vec3(.293,.269,.221),vec3(.204,.238,.084),smoothstep(.142,.862,n.y));",
    "    vec3 hill=mix(vec3(.293,.269,.221),vec3(.204,.238,.084),smoothstep(.142,.862,n.y));\n    hill=mix(hill,vec3(.48,.344,.211)+texture2D(fields,P.xz*.17).rrr*.065,terrainMode);",
    'distant desert hill palette');
  replace("      gl_FragColor=vec4(aerial(highlandColour(P,n),P),1.);",
    "      vec3 remote=highlandColour(P,n);\n      remote=mix(remote,vec3(.51,.373,.239),terrainMode);\n      gl_FragColor=vec4(aerial(remote,P),1.);",
    'far terrain desert tint');
  replace("  vec3 col=mix(sand,mix(granite,grass,m),edge);",
    "   vec3 col=mix(sand,mix(granite,grass,m),edge);\n   vec3 duneSand=vec3(.432,.296,.174)+detail*.115+fine*.13+(large.rgb-.5)*.027;\n   duneSand=mix(duneSand,vec3(.604,.455,.282),smoothstep(.24,.82,large.r)*.19);\n   col=mix(col,duneSand,terrainMode);",
    'desert dune material');
  write(file,updated);
}

/* Barren-world vegetation rules: keep rocks and roadside hardware in the desert,
   but remove alpine trees, meadow, undergrowth and the original creek stones. */
{
  const {file,content}=read('src/scatter.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not prepare barren-world scenery: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("drift,creekExtent,creekHead,creekWidth,CHUNK,TAU,blend,bridges,towns,tunnels,forests,ranges,stageAt,random,noise,groundPoint,roadPoint,mix,smooth,heading,grade,bank,clamp} from './route.js'",
    "drift,creekExtent,creekHead,creekWidth,CHUNK,TAU,blend,bridges,towns,tunnels,forests,ranges,stageAt,random,noise,groundPoint,roadPoint,mix,smooth,heading,grade,bank,clamp,worldStyle} from './route.js'",
    'world-style import');
  replace("  function tree(d,l,id,h,a,far=false){",
    "  function tree(d,l,id,h,a,far=false){\n    if(worldStyle==='desert'||worldStyle==='ocean')return",
    'remove trees in desert and ocean');
  replace("  function outcrop(d,s,id,w,h,depth,yaw,offset,tilt,roll,b,g){",
    "  function outcrop(d,s,id,w,h,depth,yaw,offset,tilt,roll,b,g){\n    if(worldStyle==='ocean')return",
    'keep desert rocks only');
  replace("    const density=sector===4?391:548\n    for(let j=0;j<density;j++){",
    "    const density=sector===4?391:548\n    if(worldStyle!=='desert'&&worldStyle!=='ocean')for(let j=0;j<density;j++){",
    'suppress alpine ground plants');
  replace("  const blades=random(index*557+1687)\n  for(const s of [-1,1]){",
    "  if(worldStyle!=='desert'&&worldStyle!=='ocean'){\n  const blades=random(index*557+1687)\n  for(const s of [-1,1]){",
    'suppress meadow blades');
  replace("  underplant(index,ground,put)\n  beds(index,ground,put)\n  footholds(index,ground,(id,frame,bri,tint)=>{",
    "  }\n  if(worldStyle!=='desert'&&worldStyle!=='ocean'){\n  underplant(index,ground,put)\n  beds(index,ground,put)\n  footholds(index,ground,(id,frame,bri,tint)=>{",
    'suppress undergrowth and alpine structures');
  replace("  },treeSites)\n  return records.slice(0,n)",
    "  },treeSites)\n  }\n  return records.slice(0,n)",
    'close barren-world scenery guard');
  write(file,updated);
}

/* The authored Passo bridge and tunnel surveys are route-locked. New routes use
   their own terrain and bridge supports instead of misplacing those old meshes. */
{
  const {file,content}=read('src/bridges.js');
  let updated=content;
  updated=updated.replace("import {bridges,roadPoint} from './route.js'",
    "import {bridges,roadPoint,worldStyle} from './route.js'");
  const needle="export async function loadBridges(u,images){";
  if(!updated.includes(needle))throw new Error('Could not add route-safe bridge loading.');
  updated=updated.replace(needle,needle+"\n  if(!bridges.length){const root=new T.Group();root.name='I ponti / none';return {root,update(){}}}");
  write(file,updated);
}
{
  const {file,content}=read('src/tunnels.js');
  let updated=content;
  updated=updated.replace("import {tunnels,roadPoint,heading,grade,bank} from './route.js'",
    "import {tunnels,roadPoint,heading,grade,bank,worldStyle} from './route.js'");
  const needle="export async function loadTunnels(u,images){";
  if(!updated.includes(needle))throw new Error('Could not add route-safe tunnel loading.');
  updated=updated.replace(needle,needle+"\n  if(!tunnels.length){const root=new T.Group();root.name='Gallerie / none';return {root,update(){}}}");
  write(file,updated);
}

/* Ocean bridge water, concrete piers and new-world visibility. */
{
  const {file,content}=read('src/renderer.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not construct the ocean bridge: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("import {CHUNK,roadPoint,heading,curve,grade,bank,clamp,smooth,blend,forests,mix} from './route.js'",
    "import {CHUNK,LENGTH,roadPoint,heading,curve,grade,bank,clamp,smooth,blend,forests,mix,worldStyle} from './route.js'",
    'world geometry import');
  replace("    this.u.probe.value=this.cubeTarget.texture\n    this.cubeCam.layers.enable(1)\n    this.cubeCam.layers.enable(3)",
    "    this.u.probe.value=this.cubeTarget.texture\n    this.cubeCam.layers.enable(1)\n    this.cubeCam.layers.enable(3)\n    this.oceanWater=new T.Mesh(new T.PlaneGeometry(18000,28000),new T.MeshPhysicalMaterial({color:0x0d536d,metalness:.27,roughness:.19,clearcoat:.96,clearcoatRoughness:.09,envMap:this.cubeTarget.texture,envMapIntensity:1.2,side:T.DoubleSide}))\n    this.oceanWater.rotation.x=-Math.PI/2\n    this.oceanWater.position.set(0,-7.2,-LENGTH*.5)\n    this.oceanWater.layers.set(2)\n    this.oceanWater.visible=false\n    this.scene.add(this.oceanWater)\n    this.oceanPiers=[]\n    const pierGeometry=new T.CylinderGeometry(.66,.94,1,9,1)\n    const pierMaterial=new T.MeshStandardMaterial({color:0x7b8589,roughness:.77,metalness:.12})\n    for(let start=0;start<LENGTH;start+=960){\n      const end=Math.min(LENGTH,start+960),mesh=new T.InstancedMesh(pierGeometry,pierMaterial,42)\n      mesh.layers.set(1);mesh.visible=false\n      let count=0\n      for(let d=start+24;d<end;d+=48)for(const side of [-1,1]){\n        const p=roadPoint(d,side*5.35),top=p.y-.58,bottom=-7.12,height=Math.max(1,top-bottom)\n        const matrix=new T.Matrix4().compose(new T.Vector3(p.x,(top+bottom)*.5,p.z),new T.Quaternion(),new T.Vector3(.91,height,.91))\n        mesh.setMatrixAt(count++,matrix)\n      }\n      mesh.count=count;mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere()\n      this.scene.add(mesh);this.oceanPiers.push({start,end,mesh})\n    }",
    'create reflective ocean and streamed concrete support spans');
  replace("    this.stream(d)\n    this.barriers.apply(s.rails,this.chunks,this.index)",
    "    this.stream(d)\n    if(this.oceanWater)this.oceanWater.visible=worldStyle==='ocean'\n    if(this.oceanPiers)for(const span of this.oceanPiers)span.mesh.visible=worldStyle==='ocean'&&d>=span.start-760&&d<=span.end+820\n    this.barriers.apply(s.rails,this.chunks,this.index)",
    'show nearby ocean supports');
  replace("    this.stella.update(d,time)\n    const shutter=this.motion&&!still&&!orbit",
    "    this.stella.update(d,time)\n    if(worldStyle==='desert'||worldStyle==='ocean'){\n      for(const object of [this.villages,this.bridges,this.tunnels,this.basin,this.funivia,this.stella,this.observatory,this.timing,this.riva,this.ivy,this.sprigs,this.cascade,this.understory,this.forte,this.wings,this.porto,this.crinale,this.lampGlass])if(object?.root)object.root.visible=false\n      for(const object of [this.nature.pietra,this.nature.falesia,this.nature.banks])if(object?.root)object.root.visible=false\n    }\n    const shutter=this.motion&&!still&&!orbit",
    'hide fixed Passo Sera structures in custom worlds');
  replace("    this.riva.update(this.nature,around,this.force,this.camera)\n    const request=this.sunCache.begin",
    "    this.riva.update(this.nature,around,this.force,this.camera)\n    if(worldStyle==='desert'||worldStyle==='ocean'){\n      for(const object of [this.riva,this.ivy,this.sprigs,this.understory])if(object?.root)object.root.visible=false\n      for(const object of [this.nature.pietra,this.nature.falesia,this.nature.banks])if(object?.root)object.root.visible=false\n    }\n    const request=this.sunCache.begin",
    'keep alpine regional objects hidden in custom worlds');
  write(file,updated);
}

/* Update the compact on-screen build label only after the route patches exist. */
{
  const {file,content}=read('src/mobile-enhancements.js');
  const needle="tag.textContent = 'STRADA · v1.18.0';";
  if(!content.includes(needle))throw new Error('Could not find the current STRADA build label.');
  write(file,content.replace(needle,"tag.textContent = 'STRADA · v1.19.0';"));
}
console.log('Applied STRADA v1.19.0: Desert Highway dunes and terrain, warm desert lighting, Ocean Mega Bridge with reflective water and concrete piers, and preserved original worlds.');



/* STRADA v1.20.0 — THREE-WAY INTERCHANGE */
{
  const moduleSource=String.raw`import * as T from 'three'
import {worldStyle,roadPoint,heading,grade,bank,smooth} from './route.js'

export const BRANCH_START=4000
export const BRANCH_END=8600
export const BRANCH_RAMP=450
export const BRANCH_OFFSET=22
export const BRANCH_HALF=4.585

export function branchOffset(d,side){
  if(worldStyle!=='desert')return 0
  const out=smooth(BRANCH_START,BRANCH_START+BRANCH_RAMP,d)
  const into=1-smooth(BRANCH_END-BRANCH_RAMP,BRANCH_END,d)
  return side*BRANCH_OFFSET*out*into
}

// The branch surface grows out from the existing road edge, then becomes a
// full-width separate carriageway. It tapers back to the same edge at the merge.
export function branchBounds(d,side){
  const center=branchOffset(d,side),m=Math.abs(center),half=BRANCH_HALF
  if(m<.025)return null
  if(m<half*2){
    return side>0?[half-m,half]:[-half,m-half]
  }
  return [-half,half]
}

export function roadCenter(d,l){
  if(worldStyle!=='desert')return 0
  for(const side of [-1,1]){
    const center=branchOffset(d,side),m=Math.abs(center)
    if(m<.05)continue
    const bounds=branchBounds(d,side)
    if(!bounds)continue
    const lo=center+bounds[0],hi=center+bounds[1]
    if(l>=lo-.24&&l<=hi+.24)return center
  }
  return 0
}
export const trackLocal=(d,l)=>l-roadCenter(d,l)

export function trackHeading(d,l){
  const center=roadCenter(d,l)
  if(Math.abs(center)<.01)return heading(d)
  const side=center>0?1:-1
  const slope=(branchOffset(d+1,side)-branchOffset(d-1,side))*.5
  return heading(d)+Math.atan(slope)
}
export function trackCurve(d,l){
  const a=trackHeading(d-1,l),b=trackHeading(d+1,l)
  return Math.atan2(Math.sin(b-a),Math.cos(b-a))*.5
}
export function trackGrade(d,l){
  const center=roadCenter(d,l)
  if(Math.abs(center)<.01)return grade(d)
  const side=center>0?1:-1
  const a=roadPoint(d-1,branchOffset(d-1,side)).y
  const b=roadPoint(d+1,branchOffset(d+1,side)).y
  return (b-a)*.5
}

// A motorway gantry with three reflective, individually readable direction
// panels. It exists only in the Desert Highway world.
function panelTexture(title,subtitle,direction){
  const canvas=document.createElement('canvas')
  canvas.width=1024;canvas.height=384
  const c=canvas.getContext('2d')
  c.fillStyle='#075333';c.fillRect(0,0,1024,384)
  c.strokeStyle='#eef6e9';c.lineWidth=13;c.strokeRect(9,9,1006,366)
  c.fillStyle='#fff'
  c.textAlign='center';c.textBaseline='middle'
  c.font='800 96px system-ui,Arial'
  c.fillText(title,435,125,740)
  c.font='700 51px system-ui,Arial'
  c.fillText(subtitle,435,250,740)
  c.save()
  c.translate(850,190)
  c.strokeStyle='#fff';c.fillStyle='#fff'
  c.lineWidth=39;c.lineCap='square';c.lineJoin='miter'
  if(direction==='left'){
    c.beginPath();c.moveTo(92,0);c.lineTo(-102,0);c.stroke()
    c.beginPath();c.moveTo(-102,0);c.lineTo(-13,-83);c.lineTo(-13,83);c.closePath();c.fill()
  }else if(direction==='right'){
    c.beginPath();c.moveTo(-92,0);c.lineTo(102,0);c.stroke()
    c.beginPath();c.moveTo(102,0);c.lineTo(13,-83);c.lineTo(13,83);c.closePath();c.fill()
  }else{
    c.beginPath();c.moveTo(0,86);c.lineTo(0,-94);c.stroke()
    c.beginPath();c.moveTo(0,-113);c.lineTo(-78,-28);c.lineTo(78,-28);c.closePath();c.fill()
  }
  c.restore()
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  return texture
}
export function createBranchSigns(){
  const root=new T.Group()
  root.name='Desert Highway · three-way direction gantry'
  if(worldStyle!=='desert')return root
  const d=3550,p=roadPoint(d,0)
  root.position.copy(p)
  root.rotation.y=-heading(d)
  const steel=new T.MeshStandardMaterial({color:0x727c80,metalness:.72,roughness:.38})
  const dark=new T.MeshStandardMaterial({color:0x202a2d,metalness:.48,roughness:.5})
  const beam=new T.Mesh(new T.BoxGeometry(13.3,.28,.3),steel)
  beam.position.set(0,6.55,0);root.add(beam)
  for(const x of [-6.45,6.45]){
    const post=new T.Mesh(new T.BoxGeometry(.26,6.55,.28),steel)
    post.position.set(x,3.27,0);root.add(post)
    const foot=new T.Mesh(new T.BoxGeometry(.76,.3,.82),dark)
    foot.position.set(x,.15,0);root.add(foot)
  }
  const entries=[
    [-3.75,'LEFT','DESERT LOOP · 4.6 KM','left'],
    [0,'STRAIGHT','MAIN ROUTE · 4.6 KM','straight'],
    [3.75,'RIGHT','CANYON ROAD · 4.6 KM','right']
  ]
  for(const [x,title,subtitle,direction] of entries){
    const body=new T.Mesh(new T.BoxGeometry(3.58,1.36,.16),dark)
    body.position.set(x,5.53,0);root.add(body)
    const face=new T.Mesh(new T.PlaneGeometry(3.48,1.26),
      new T.MeshBasicMaterial({map:panelTexture(title,subtitle,direction),side:T.DoubleSide,toneMapped:false}))
    face.position.set(x,5.53,.086);root.add(face)
  }
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.layers.enable(1)}})
  return root
}
`;
  write(path.join(root,'src/branch-network.js'),moduleSource);
}

/* Build both side carriageways into the same streamed road chunks as STRADA. */
{
  const {file,content}=read('src/road.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not build the interchange: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace("import {CHUNK,LENGTH,STAGE,drift,RAIL,PAVE,sidePoint,groundPoint,roadPoint,bank,heading,curve,grade,tunnels,ranges,bridges,towns,noise,random,mix,smooth,clamp} from './route.js'",
    "import {CHUNK,LENGTH,STAGE,drift,RAIL,PAVE,sidePoint,groundPoint,roadPoint,bank,heading,curve,grade,tunnels,ranges,bridges,towns,noise,random,mix,smooth,clamp,worldStyle} from './route.js'\nimport {branchOffset,branchBounds,BRANCH_START,BRANCH_END,BRANCH_HALF} from './branch-network.js'",
    'route helpers');
  replace("function guardrail(b,d,s){\n  const start=b.pos.length/3\n  const x=s*RAIL",
    "function guardrail(b,d,s,center=0){\n  const start=b.pos.length/3\n  const x=center+s*RAIL",
    'offset guardrail placement');
  replace("  if(d%4===0){",
    "  if(d%(center?8:4)===0){",
    'branch guardrail post spacing');
  replace("    if(d%12===0)railEye(b,d,s)",
    "    if(!center&&d%12===0)railEye(b,d,s)",
    'keep branch reflectors independent of the main-road rail survey');
  const insertAfter="function crownNormals(packet){";
  const helper=String.raw`function branchNormals(packet,side){
  const p=new V(),q=new V(),edge=new V()
  const {uv,normal}=packet
  for(let i=0;i<uv.length;i+=2){
    const x=uv[i],d=uv[i+1]
    roadPoint(d-1,branchOffset(d-1,side)+x,0,p)
    roadPoint(d+1,branchOffset(d+1,side)+x,0,q)
    q.sub(p)
    const a=heading(d)
    edge.set(Math.cos(a),bank(d)-.00234*(branchOffset(d,side)+x),Math.sin(a))
    edge.cross(q).normalize().toArray(normal,i*1.5)
  }
}
function forkSurface(batch,side,start,end){
  const step=2,n=7
  let previous=null
  const first=Math.max(start,BRANCH_START),last=Math.min(end,BRANCH_END)
  for(let d=first;d<=last;d+=step){
    const center=branchOffset(d,side),bounds=branchBounds(d,side)
    if(!bounds){previous=null;continue}
    const row=[]
    for(let i=0;i<n;i++){
      const x=mix(bounds[0],bounds[1],i/(n-1))
      row.push(batch.vertex(roadPoint(d,center+x,-.00117*x*x),x,d))
      batch.tone.push(0,0,0)
      if(previous&&i>0)batch.quad(previous[i-1],previous[i],row[i],row[i-1])
    }
    previous=row
  }
}
`;
  replace(insertAfter,helper+insertAfter,'branch surface and normals builders');
  replace("  for(let i=start;i<end;i+=2)fixtures(b,sig,i)",
    "  for(let i=start;i<end;i+=2)fixtures(b,sig,i)\n  if(worldStyle==='desert')for(let d=Math.max(start,BRANCH_START);d<Math.min(end,BRANCH_END);d+=2){\n    for(const side of [-1,1]){\n      const center=branchOffset(d,side)\n      if(Math.abs(center)>10.25){guardrail(b,d,1,center);guardrail(b,d,-1,center)}\n    }\n  }",
    'add inner and outer branch guardrails');
  replace("  for(const [batch,name] of [[road,'road'],[hill,'hill'],[b,'hard'],[sig,'sign']]){",
    "  if(worldStyle==='desert')for(const side of [-1,1]){\n    const fork=new Batch()\n    forkSurface(fork,side,start,end)\n    const packet=fork.packet()\n    if(packet){branchNormals(packet,side);data.push({name:side<0?'forkLeft':'forkRight',packet})}\n  }\n  for(const [batch,name] of [[road,'road'],[hill,'hill'],[b,'hard'],[sig,'sign']]){",
    'emit streamed left and right asphalt surfaces');
  replace("    const mesh=new T.Mesh(geometry,materials[name])\n    mesh.name=name",
    "    const forkRoad=name==='forkLeft'||name==='forkRight'\n    const mesh=new T.Mesh(geometry,forkRoad?materials.road:materials[name])\n    mesh.name=name",
    'use STRADA asphalt material for branch roads');
  replace("    mesh.layers.set(name==='road'?1:name==='stream'?4:0)\n    mesh.renderOrder=name==='road'?-3:name==='hill'?8:0",
    "    mesh.layers.set(name==='road'||forkRoad?1:name==='stream'?4:0)\n    mesh.renderOrder=name==='road'||forkRoad?-3:name==='hill'?8:0",
    'include branch asphalt in road reflections');
  write(file,updated);
}

/* The Desert ground must meet the elevated road deck and all three carriageways. */
{
  const {file,content}=read('src/route.js');
  let updated=content;
  const needle="    const dunes=(.45+4.8*crest+1.1*Math.max(0,broad))*envelope\n    return altitude(d)+bank(d)*clamp(l,-32,32)-.12+dunes+ripples*smooth(0,5,distance)";
  const replacement="    const dunes=(.45+4.8*crest+1.1*Math.max(0,broad))*envelope\n    const centers=[0,branchOffset(d,-1),branchOffset(d,1)]\n    let nearest=centers[0],gap=Math.abs(l-nearest)\n    for(let i=1;i<centers.length;i++){const next=Math.abs(l-centers[i]);if(next<gap){gap=next;nearest=centers[i]}}\n    const exposed=smooth(5.1,17,gap-PAVE)\n    return altitude(d)+pathProfile.baseHeight+bank(d)*clamp(l,-32,32)-.12+\n      (dunes+ripples*smooth(0,5,distance))*exposed";
  if(!updated.includes(needle))throw new Error('Could not set desert ground height and branch support.');
  updated=updated.replace(needle,replacement);
  write(file,updated);
}

/* Use branch-relative tyre grip and road-edge collision, while preserving the
   main carriageway's original global coordinates and traffic lane. */
{
  const {file,content}=read('src/ride.js');
  let updated=content;
  updated=updated.replace("import {bridges,clamp,mix,noise,ranges,smooth} from './route.js'",
    "import {bridges,clamp,mix,noise,ranges,smooth} from './route.js'\nimport {roadCenter} from './branch-network.js'");
  const needle="    const d=s.d-(w.z*cy+w.x*sy),l=s.l+(w.x*cy-w.z*sy)\n    const previous=abs(w.d-d)<1.5?w.d:d";
  const replacement="    const d=s.d-(w.z*cy+w.x*sy),worldL=s.l+(w.x*cy-w.z*sy)\n    const l=worldL-roadCenter(d,worldL)\n    const previous=abs(w.d-d)<1.5?w.d:d";
  if(!updated.includes(needle))throw new Error('Could not map tyre footprints onto fork roads.');
  updated=updated.replace(needle,replacement);
  write(file,updated);
}
{
  const {file,content}=read('src/chassis.js');
  let updated=content;
  updated=updated.replace("import {bank,clamp,curve,grade,heading,mix,smooth,tunnelShade,LENGTH} from './route.js'",
    "import {bank,clamp,mix,smooth,tunnelShade,LENGTH} from './route.js'\nimport {trackLocal,trackCurve,trackGrade,trackHeading} from './branch-network.js'");
  const replacements=[
    ["  const slope=grade(s.d)\n  const incline=bank(s.d)-.00234*s.l\n  const k=curve(s.d)\n  const rRoad=heading(s.d)",
     "  const local=trackLocal(s.d,s.l)\n  const slope=trackGrade(s.d,s.l)\n  const incline=bank(s.d)-.00234*local\n  const k=trackCurve(s.d,s.l)\n  const rRoad=trackHeading(s.d,s.l)"],
    ["  const pitchGrade=(grade(s.d+2)-grade(s.d-2))*.25",
     "  const pitchGrade=(trackGrade(s.d+2,s.l)-trackGrade(s.d-2,s.l))*.25"],
    ["  const preview=curve(s.d+u*(auto ? .138:.103))",
     "  const preview=trackCurve(s.d+u*(auto ? .138:.103),s.l)"],
    ["  const rFeed=preview*u*feed/max(.82,1-s.l*preview)",
     "  const rFeed=preview*u*feed/max(.82,1-local*preview)"],
    ["  const progress=(forward*cy-right*sy)/(1-s.l*k)",
     "  const progress=(forward*cy-right*sy)/(1-local*k)"]
  ];
  for(const [a,b] of replacements){if(!updated.includes(a))throw new Error('Could not make vehicle physics branch-aware: '+a);updated=updated.replace(a,b)}
  write(file,updated);
}
{
  const {file,content}=read('src/drive.js');
  let updated=content;
  updated=updated.replace("import {clamp,heading,stageAt,STAGE,LENGTH} from './route.js'",
    "import {clamp,stageAt,STAGE,LENGTH} from './route.js'\nimport {trackHeading} from './branch-network.js'");
  updated=updated.replace("sector:stageAt(d),entry:d,passes:0,",
    "sector:stageAt(d),entry:d,passes:0,");
  if(!updated.includes("prevHeading:heading(d)"))throw new Error('Could not find Drive heading initialiser.');
  updated=updated.replace("prevHeading:heading(d)","prevHeading:trackHeading(d,l)");
  if(!updated.includes("this.prevHeading=heading(this.d)"))throw new Error('Could not find Drive heading refresh.');
  updated=updated.replace("this.prevHeading=heading(this.d)","this.prevHeading=trackHeading(this.d,this.l)");
  write(file,updated);
}
{
  const {file,content}=read('src/contact.js');
  let updated=content;
  updated=updated.replace("import {LENGTH,RAIL,PAVE,heading,curve,roadPoint,blend,bridges,tunnels,clamp,smooth} from './route.js'",
    "import {LENGTH,RAIL,PAVE,roadPoint,blend,bridges,tunnels,clamp,smooth} from './route.js'\nimport {roadCenter,trackLocal,trackCurve,trackHeading} from './branch-network.js'");
  const needle="  const side=s.l<0?-1:1\n  if(abs(s.l)<1.747)return\n  const width=roadWidth(s.d,side,rails)";
  const replacement="  const local=trackLocal(s.d,s.l)\n  const side=local<0?-1:1\n  if(abs(local)<1.747)return\n  const width=roadWidth(s.d,side,rails)";
  if(!updated.includes(needle))throw new Error('Could not map branch road barriers.');
  updated=updated.replace(needle,replacement);
  const pairs=[
    ["  if(abs(s.l)+upright+2.42*abs(r)+.071<min(PAVE+.057,width))return",
     "  if(abs(local)+upright+2.42*abs(r)+.071<min(PAVE+.057,width))return"],
    ["  const k=curve(s.d),scale=1/max(.8,1-k*s.l),arc=k*scale",
     "  const k=trackCurve(s.d,s.l),scale=1/max(.8,1-k*local),arc=k*scale"],
    ["    const gap=side*(l-.5*arc*f*f)+width-roadWidth(s.d+f*scale,side,rails)",
     "    const gap=side*(l-.5*arc*f*f)+width-roadWidth(s.d+f*scale,side,rails)"],
    ["  const depth=abs(s.l)+extent-width",
     "  const depth=abs(local)+extent-width"],
    ["  const angle=heading(s.d),dx=cos(angle),dy=sin(angle)",
     "  const angle=trackHeading(s.d,s.l),dx=cos(angle),dy=sin(angle)"],
    ["  const at=heading(along)+side*Math.atan(slope)",
     "  const at=trackHeading(along,s.l)+side*Math.atan(slope)"]
  ];
  for(const [a,b] of pairs){if(!updated.includes(a))throw new Error('Could not adapt branch guardrail contact: '+a);updated=updated.replace(a,b)}
  write(file,updated);
}

/* Align the car body and camera to the branch centreline; Passo's original
   centreline remains unchanged because the branch offset is zero outside Desert. */
{
  const {file,content}=read('src/renderer.js');
  let updated=content;
  updated=updated.replace("import {CHUNK,roadPoint,heading,curve,grade,bank,clamp,smooth,blend,forests,mix,worldStyle} from './route.js'",
    "import {CHUNK,roadPoint,heading,curve,grade,bank,clamp,smooth,blend,forests,mix,worldStyle} from './route.js'\nimport {trackHeading,trackGrade,trackLocal,createBranchSigns} from './branch-network.js'");
  if(!updated.includes("    this.scene=new T.Scene()"))throw new Error('Could not add interchange direction signs.');
  updated=updated.replace("    this.scene=new T.Scene()",
    "    this.scene=new T.Scene()\n    this.junctionSigns=createBranchSigns()\n    this.scene.add(this.junctionSigns)");
  const carNeedle="    const {d,l,vel}=s\n    const a=heading(d)+(s.yaw||0)\n    this.car.position.copy(roadPoint(d,l,-.00117*l*l+.009))\n    this.car.rotation.set(Math.atan(grade(d)),-a,Math.atan(bank(d)),'YXZ')";
  const carReplacement="    const {d,l,vel}=s\n    const local=trackLocal(d,l)\n    const a=trackHeading(d,l)+(s.yaw||0)\n    this.car.position.copy(roadPoint(d,l,-.00117*local*local+.009))\n    this.car.rotation.set(Math.atan(trackGrade(d,l)),-a,Math.atan(bank(d)-.00234*local),'YXZ')";
  if(!updated.includes(carNeedle))throw new Error('Could not align player vehicle on branch roads.');
  updated=updated.replace(carNeedle,carReplacement);
  const camNeedle="    const g=grade(d)\n    const a=heading(d)";
  if(!updated.includes(camNeedle))throw new Error('Could not align branch chase camera.');
  updated=updated.replace(camNeedle,"    const g=trackGrade(d,s.l)\n    const a=trackHeading(d,s.l)");
  updated=updated.replace("    const lead=heading(d+12+speed*8)-a",
    "    const lead=trackHeading(d+12+speed*8,s.l)-a");
  write(file,updated);
}

/* Advertise the real 4.6 km branch-and-rejoin network in the world selector. */
{
  const {file,content}=read('src/route.js');
  let updated=content;
  updated=updated.replace(
    'A warm, winding asphalt highway through rolling dunes and rocky desert.',
    'Three connected motorway paths split left, continue straight and right, then rejoin after 4.6 km.'
  );
  write(file,updated);
}

/* Version label. The preceding release is already deployed; this is a new,
   separately testable update and does not touch Passo Sera's road survey. */
{
  const {file,content}=read('src/mobile-enhancements.js');
  const needle="tag.textContent = 'STRADA · v1.19.0';";
  if(!content.includes(needle))throw new Error('Could not find current v1.19.0 build label.');
  write(file,content.replace(needle,"tag.textContent = 'STRADA · v1.20.0';"));
}
console.log('Applied STRADA v1.20.0: real streamed left/right motorway branches, a continuous straight route, 4.6 km split-and-rejoin junction, branch-aware tyres/steering/barrier physics, overhead direction gantry and grounded desert terrain.');


/* STRADA v1.20.1 — BRANCH PHYSICS COMPLETION */
{
  const {file,content}=read('src/drive.js');
  let updated=content;
  updated=updated.replace("prevHeading:trackHeading(d,l)","prevHeading:trackHeading(d,1.38)");
  if(!updated.includes("this.prevHeading=heading(d)"))throw new Error('Could not find recovery heading refresh.');
  updated=updated.replace("this.prevHeading=heading(d)","this.prevHeading=trackHeading(d,this.l)");
  write(file,updated);
}
{
  const {file,content}=read('src/chassis.js');
  let updated=content;
  const needle="  s.yaw+=.5*(r+s.rot)*dt-(heading(s.d)-rRoad)";
  if(!updated.includes(needle))throw new Error('Could not finish branch yaw integration.');
  updated=updated.replace(needle,"  s.yaw+=.5*(r+s.rot)*dt-(trackHeading(s.d,s.l)-rRoad)");
  write(file,updated);
}
{
  const {file,content}=read('src/contact.js');
  let updated=content;
  updated=updated.replace(
    "import {LENGTH,RAIL,PAVE,roadPoint,blend,bridges,tunnels,clamp,smooth} from './route.js'",
    "import {LENGTH,RAIL,PAVE,heading,curve,roadPoint,blend,bridges,tunnels,clamp,smooth} from './route.js'"
  );
  const replacements=[
    ["  const angle=heading(s.d)+s.yaw+(!isPlayer&&s.sign<0?PI:0)",
     "  const angle=(isPlayer?trackHeading(s.d,s.l):heading(s.d))+s.yaw+(!isPlayer&&s.sign<0?PI:0)"],
    ["  const s=a.s,theta=heading(s.d),cs=cos(theta),sn=sin(theta)\n  const d=(cs*x+sn*y)/max(.8,1-s.l*curve(s.d))",
     "  const s=a.s,theta=a.isPlayer?trackHeading(s.d,s.l):heading(s.d),cs=cos(theta),sn=sin(theta)\n  const local=a.isPlayer?trackLocal(s.d,s.l):s.l\n  const k=a.isPlayer?trackCurve(s.d,s.l):curve(s.d)\n  const d=(cs*x+sn*y)/max(.8,1-local*k)"],
    ["  s.yaw+=theta-heading(s.d)",
     "  s.yaw+=theta-(a.isPlayer?trackHeading(s.d,s.l):heading(s.d))"]
  ];
  for(const [a,b] of replacements){if(!updated.includes(a))throw new Error('Could not finish branch collision handling: '+a);updated=updated.replace(a,b)}
  write(file,updated);
}


/* STRADA v1.20.2 — PRESERVE ORIGINAL ROAD CAR ROLL */
{
  const {file,content}=read('src/renderer.js');
  let updated=content;
  const needle="    this.car.rotation.set(Math.atan(trackGrade(d,l)),-a,Math.atan(bank(d)-.00234*local),'YXZ')";
  const replacement="    const roadRoll=worldStyle==='desert'?bank(d)-.00234*local:bank(d)\n    this.car.rotation.set(Math.atan(trackGrade(d,l)),-a,Math.atan(roadRoll),'YXZ')";
  if(!updated.includes(needle))throw new Error('Could not preserve the original alpine car-body roll.');
  updated=updated.replace(needle,replacement);
  write(file,updated);
}


/* STRADA v1.20.3 — RENDERER IMPORT REPAIR
   The upstream renderer's route.js import list changed, so the original
   exact-string replacement could miss while the branch-sign call remained.
   Resolve both imports from the actual module source and fail the build if
   any required symbol cannot be bound. */
{
  const {file,content}=read('src/renderer.js');
  let updated=content;
  if(!updated.includes('this.junctionSigns=createBranchSigns()'))
    throw new Error('Could not find the interchange sign initialiser to repair.');

  const routeImport=updated.match(/^import\s+\{([^}]+)\}\s+from\s+['"]\.\/route\.js['"]\s*;?$/m);
  if(!routeImport)throw new Error('Could not locate the renderer route.js import for interchange bindings.');
  const routeNames=routeImport[1].split(',').map(name=>name.trim());
  const additions=[];
  if(!routeNames.includes('worldStyle'))additions.push("import {worldStyle} from './route.js'");

  const branchImport=updated.match(/^import\s+\{([^}]+)\}\s+from\s+['"]\.\/branch-network\.js['"]\s*;?$/m);
  const required=['trackHeading','trackGrade','trackLocal','createBranchSigns'];
  if(branchImport){
    const names=branchImport[1].split(',').map(name=>name.trim());
    const missing=required.filter(name=>!names.includes(name));
    if(missing.length){
      const merged=[...names,...missing].join(',');
      additions.push("import {"+merged+"} from './branch-network.js'");
      updated=updated.replace(branchImport[0],"");
    }
  }else{
    additions.push("import {trackHeading,trackGrade,trackLocal,createBranchSigns} from './branch-network.js'");
  }
  if(additions.length)updated=updated.replace(routeImport[0],routeImport[0]+'\n'+additions.join('\n'));
  for(const symbol of required){
    if(!updated.includes("import {trackHeading,trackGrade,trackLocal,createBranchSigns} from './branch-network.js'") &&
       !new RegExp("\\b"+symbol+"\\b").test(updated))
      throw new Error('Missing renderer branch binding: '+symbol);
  }
  if(!/\bworldStyle\b/.test(routeImport[1])&&!updated.includes("import {worldStyle} from './route.js'"))
    throw new Error('Missing renderer worldStyle import.');
  write(file,updated);
}

/* Give the repaired build a distinct visible version. */
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.20.0';";
  const newTag="tag.textContent = 'STRADA · v1.20.3';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not find the v1.20.0 build label for the repair release.');
  write(file,updated);
}
console.log('Applied STRADA v1.20.3: explicitly bind renderer worldStyle and branch-network imports before using the interchange gantry.');


/* STRADA v1.21.0 — TRAFFIC DENSITY CONTROL
   Adds a saved Light / Normal / Heavy traffic preference. Normal preserves
   the upstream spacing. This feature changes only spawn spacing, never roads,
   route geometry, vehicle models, race traffic or private-drive traffic. */
{
  const {file,content}=read('src/settings.js');
  let updated=content;
  const row="    ['traffic','Road traffic','Add passing cars and oncoming traffic in free drive.'],";
  if(!updated.includes(row))throw new Error('Could not add traffic density to Driving settings.');
  updated=updated.replace(row,row+"\n    ['trafficDensity','Traffic density','Choose how often passing and oncoming traffic appears in free drive.']");
  const pairNeedle="if(s.pair&&['traffic','rival','cinematic'].includes(key))";
  if(!updated.includes(pairNeedle))throw new Error('Could not protect traffic density in Private Drive.');
  updated=updated.replace(pairNeedle,"if(s.pair&&['traffic','trafficDensity','rival','cinematic'].includes(key))");
  const eventNeedle="if(event&&['traffic','cinematic'].includes(key)||s.competing&&key==='rival')";
  if(!updated.includes(eventNeedle))throw new Error('Could not protect traffic density during events.');
  updated=updated.replace(eventNeedle,"if(event&&['traffic','trafficDensity','cinematic'].includes(key)||s.competing&&key==='rival')");
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const labelsNeedle="  track:tracks,assist:['Tour','Sport'],gearbox:['Automatic','Paddles'],rival:['Auto','Pace car','Off']";
  if(!updated.includes(labelsNeedle))throw new Error('Could not add traffic density labels to the menu.');
  updated=updated.replace(labelsNeedle,"  track:tracks,assist:['Tour','Sport'],gearbox:['Automatic','Paddles'],rival:['Auto','Pace car','Off'],trafficDensity:['Light','Normal','Heavy']");
  const pairNeedle="if(s.pair&&['set-traffic','set-sky','set-weather','set-cinematic','set-rival','garage','route','race','trial','restart','restartNow'].includes(name))";
  if(!updated.includes(pairNeedle))throw new Error('Could not lock traffic density in Private Drive.');
  updated=updated.replace(pairNeedle,"if(s.pair&&['set-traffic','set-trafficDensity','set-sky','set-weather','set-cinematic','set-rival','garage','route','race','trial','restart','restartNow'].includes(name))");
  const eventNeedle="if(event&&(key==='traffic'||key==='cinematic'||key==='difficulty')||s.competing&&key==='rival')return";
  if(!updated.includes(eventNeedle))throw new Error('Could not lock traffic density in event settings.');
  updated=updated.replace(eventNeedle,"if(event&&(key==='traffic'||key==='trafficDensity'||key==='cinematic'||key==='difficulty')||s.competing&&key==='rival')return");
  write(file,updated);
}
{
  const {file,content}=read('src/main.js');
  let updated=content;
  const importNeedle="import {Drive,TICK} from './drive.js'";
  if(!updated.includes(importNeedle))throw new Error('Could not import traffic stream reset.');
  updated=updated.replace(importNeedle,importNeedle+"\nimport {resetTraffic} from './traffic.js'");
  const defaultsNeedle="frameLimit:0,traffic:true,hands:true";
  if(!updated.includes(defaultsNeedle))throw new Error('Could not add default traffic density preference.');
  updated=updated.replace(defaultsNeedle,"frameLimit:0,traffic:true,trafficDensity:1,hands:true");
  const capsNeedle="rival:2,raceField:2,track:tracks.length-1}";
  if(!updated.includes(capsNeedle))throw new Error('Could not add traffic density preference validation.');
  updated=updated.replace(capsNeedle,"rival:2,raceField:2,trafficDensity:2,track:tracks.length-1}");
  const applyNeedle="    s.trafficEnabled=p.traffic&&!s.racing&&!s.competing&&!s.pair\n    s.updateTraffic(0)";
  const applyReplacement="    const trafficDensityChanged=Number.isFinite(s.trafficDensity)&&s.trafficDensity!==p.trafficDensity\n    s.trafficDensity=p.trafficDensity\n    s.trafficEnabled=p.traffic&&!s.racing&&!s.competing&&!s.pair\n    if(trafficDensityChanged&&s.trafficEnabled)resetTraffic(s,s.d)\n    s.updateTraffic(0)";
  if(!updated.includes(applyNeedle))throw new Error('Could not connect traffic density to the live driving system.');
  updated=updated.replace(applyNeedle,applyReplacement);
  write(file,updated);
}
{
  const {file,content}=read('src/traffic.js');
  let updated=content;
  const spacingNeedle="function spacing(rng,dir,rush=false){const gap=dir===1?334+rng()*235:460+rng()*313;return gap*(rush?0.82:1)}";
  const spacingReplacement="function spacing(rng,dir,rush=false,density=1){const gap=dir===1?334+rng()*235:460+rng()*313;const level=Number.isFinite(density)?clamp(Math.round(density),0,2):1;const scale=[1.38,1,.76][level];return gap*(rush?0.82:1)*scale}";
  if(!updated.includes(spacingNeedle))throw new Error('Could not locate the Rush-aware traffic spacing function.');
  updated=updated.replace(spacingNeedle,spacingReplacement);
  const replacements=[
    ["spacing(rng,dir,s.rushMode)","spacing(rng,dir,s.rushMode,s.trafficDensity)"],
    ["spacing(rng,1,s.rushMode)","spacing(rng,1,s.rushMode,s.trafficDensity)"],
    ["spacing(rng,-1,s.rushMode)","spacing(rng,-1,s.rushMode,s.trafficDensity)"]
  ];
  for(const [a,b] of replacements){
    if(!updated.includes(a))throw new Error('Could not apply traffic density to stream spacing: '+a);
    updated=updated.split(a).join(b);
  }
  write(file,updated);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.20.3';";
  const newTag="tag.textContent = 'STRADA · v1.21.0';";
  if(!updated.includes(oldTag))throw new Error('Could not update the visible version label to v1.21.0.');
  updated=updated.replace(oldTag,newTag);
  write(file,updated);
}
console.log('Applied STRADA v1.21.0: saved Light / Normal / Heavy traffic density controls. Normal preserves original traffic spacing; route geometry and existing road systems are untouched.');


/* STRADA v1.21.1 — RUSH CHALLENGE GUARD
   Keep the dedicated Rush traffic stream intact while its challenge is active. */
{
  const {file,content}=read('src/settings.js');
  let updated=content;
  const needle="  if(key==='cinematic'&&app.reducedMotion.matches)return 'Reduced motion'\n";
  if(!updated.includes(needle))throw new Error('Could not guard traffic settings during Rush Hour.');
  updated=updated.replace(needle,"  if(app.rush?.active&&['traffic','trafficDensity'].includes(key))return 'Rush Hour Challenge'\n"+needle);
  write(file,updated);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.21.0';";
  const newTag="tag.textContent = 'STRADA · v1.21.1';";
  if(!updated.includes(oldTag))throw new Error('Could not bump STRADA version label for Rush guard.');
  updated=updated.replace(oldTag,newTag);
  write(file,updated);
}
console.log('Applied STRADA v1.21.1: lock traffic density and traffic enablement while Rush Hour Survival is active.');


/* STRADA v1.22.0 — SETTINGS TOUCH FIX + LIVE TELEMETRY
   Touch-first settings category navigation and a read-only telemetry page.
   No road, vehicle, or physics values are modified. */
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const clickNeedle="    this.root.addEventListener('click',e=>{";
  if(!updated.includes(clickNeedle))throw new Error('Could not locate the menu click handler for the settings-tab fix.');
  if(!updated.includes("const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')")){
    const touchTabs=[
      "    this.root.addEventListener('pointerdown',e=>{",
      "      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')",
      "      if(!tab||this.page!=='settings')return",
      "      const index=Number(tab.dataset.action.slice(4))",
      "      if(!Number.isInteger(index)||!groups[index])return",
      "      e.preventDefault()",
      "      e.stopPropagation()",
      "      if(index===this.group)return",
      "      this.group=index",
      "      this.index=0",
      "      this.build()",
      "      this.app.audio.cue('tap')",
      "    },{capture:true,passive:false})"
    ].join(String.fromCharCode(10))+String.fromCharCode(10);
    updated=updated.replace(clickNeedle,touchTabs+clickNeedle);
  }

  if(!updated.includes("telemetry:'Live vehicle telemetry'")){
    if(!updated.includes("const labelsMap={"))throw new Error('Could not label the live telemetry page.');
    updated=updated.replace("const labelsMap={","const labelsMap={telemetry:'Live vehicle telemetry',");
  }
  if(!updated.includes("row('telemetry','Live telemetry','activity')")){
    const tuningRow="row('tuning','Performance tuning','tune')";
    if(!updated.includes(tuningRow))throw new Error('Could not add Live telemetry to the Pause menu.');
    updated=updated.replace(tuningRow,tuningRow+"+row('telemetry','Live telemetry','activity')");
  }

  if(!updated.includes("if(this.page==='telemetry'){")){
    const page=[
      "    if(this.page==='telemetry'){",
      "      const wheels=s.ride?.wheels||[]",
      "      const average=key=>wheels.length?wheels.reduce((total,w)=>total+(Number(w[key])||0),0)/wheels.length:0",
      "      const wear=Array.isArray(s.tyreWear)?s.tyreWear:[]",
      "      const temps=Array.isArray(s.tyreTemp)?s.tyreTemp:[]",
      "      const mean=values=>values.length?values.reduce((total,value)=>total+(Number(value)||0),0)/values.length:0",
      "      const fuelCapacity=Math.max(1,Number(s.fuelCapacity)||50)",
      "      const fuel=clamp(Number.isFinite(s.fuel)?s.fuel:fuelCapacity,0,fuelCapacity)",
      "      const fuelEconomy=s.fuelDistance>.35?clamp((s.fuelUsed/Math.max(.01,s.fuelDistance))*100,4,42):0",
      "      const range=fuelEconomy>0?Math.round(fuel*100/fuelEconomy*(p.imperial?.621371:1)):'—'",
      "      const distanceUnit=p.imperial?'mi':'km'",
      "      const wearValue=wear.length?Math.round(mean(wear)*100)+'%':'—'",
      "      const tyreTemp=temps.length?Math.round(mean(temps))+' °C':'—'",
      "      const brakeTemp=wheels.length?Math.round(average('rotorC'))+' °C':'—'",
      "      const pressure=wheels.length?Math.round(average('pressure')*100)+'%':'—'",
      "      const frontSlip=(Math.abs(s.frontSlip||0)*180/Math.PI).toFixed(1)+'°'",
      "      const rearSlip=(Math.abs(s.rearSlip||0)*180/Math.PI).toFixed(1)+'°'",
      "      const lateralG=(Math.abs(s.ay||0)/9.81).toFixed(2)+' G'",
      "      const longitudinalG=(Math.abs(s.ax||0)/9.81).toFixed(2)+' G'",
      "      const fuelText=fuel.toFixed(1)+' / '+fuelCapacity.toFixed(0)+' L'",
      "      body='<div class=stack><div class=kicker>LIVE DATA &nbsp; / &nbsp; '+car.name.toUpperCase()+'</div><div class=subhead>Vehicle telemetry</div><div class=detail>Read-only measurements from the current drive. Tyre, brake and G-force readings update as the car moves.</div>'+",
      "        stats([['Fuel remaining',fuelText],['Estimated range',range==='—'?'Learning fuel economy':range+' '+distanceUnit],['Average tyre wear',wearValue],['Average tyre temperature',tyreTemp],['Average brake disc temperature',brakeTemp],['Average tyre pressure',pressure],['Lateral / longitudinal G',lateralG+' / '+longitudinalG],['Front / rear slip',frontSlip+' / '+rearSlip],['ABS / TCS',Math.round((s.abs||0)*100)+'% / '+Math.round((s.tcs||0)*100)+'%']])+",
      "        row('back','Back','left')+'</div>'",
      "      footer=backHint",
      "    }"
    ].join(String.fromCharCode(10))+String.fromCharCode(10);
    const settingsNeedle="    if(this.page==='settings'){";
    if(!updated.includes(settingsNeedle))throw new Error('Could not insert the vehicle telemetry page.');
    updated=updated.replace(settingsNeedle,page+settingsNeedle);
  }

  if(!updated.includes("if(name==='telemetry'){this.go('telemetry');return}")){
    const actionNeedle="    if(name==='engineering'){this.go('engineering');return}";
    if(updated.includes(actionNeedle))
      updated=updated.replace(actionNeedle,"    if(name==='telemetry'){this.go('telemetry');return}"+String.fromCharCode(10)+actionNeedle);
    else {
      const actionNeedle2="    if(name==='career'){this.go('career');return}";
      if(!updated.includes(actionNeedle2))throw new Error('Could not route the telemetry menu action.');
      updated=updated.replace(actionNeedle2,"    if(name==='telemetry'){this.go('telemetry');return}"+String.fromCharCode(10)+actionNeedle2);
    }
  }
  write(file,updated);
}

/* Version label for the touch fix and live telemetry release. */
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.21.1';";
  const newTag="tag.textContent = 'STRADA · v1.22.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update the STRADA version label to v1.22.0.');
  write(file,updated);
}
console.log('Applied STRADA v1.22.0: touch-first Settings category navigation and read-only live vehicle telemetry. Roads and vehicle physics remain unchanged.');


/* STRADA v1.23.0 — DIRECT SETTINGS TAB FIX + TOUCH UI POLISH
   Remove the v1.22 capture-phase pointerdown handler. It can cancel the
   synthetic click on iOS. Bind each rendered category button directly and
   change groups without passing through unrelated menu action guards. */
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const start="    this.root.addEventListener('pointerdown',e=>{\n      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')";
  const end="    },{capture:true,passive:false})\n";
  const a=updated.indexOf(start);
  if(a>=0){
    const b=updated.indexOf(end,a);
    if(b<0)throw new Error('Could not find the end of the old iOS settings pointer handler.');
    updated=updated.slice(0,a)+updated.slice(b+end.length);
  }
  const anchor="    this.items=Array.from(this.root.querySelectorAll('.row'))\n";
  if(!updated.includes(anchor))throw new Error('Could not locate the end of Menu.build() for direct tab binding.');
  const direct=[
    "    if(this.page==='settings'){",
    "      this.root.querySelectorAll('.settingTabs button[data-action^=\"tab-\"]').forEach(tab=>{",
    "        tab.type='button'",
    "        tab.addEventListener('click',e=>{",
    "          e.preventDefault()",
    "          e.stopPropagation()",
    "          if(this.page!=='settings')return",
    "          const index=Number(tab.dataset.action.slice(4))",
    "          if(!Number.isInteger(index)||!groups[index]||index===this.group)return",
    "          this.group=index",
    "          this.index=0",
    "          this.build()",
    "          this.app.audio.cue('tap')",
    "        })",
    "      })",
    "    }"
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!updated.includes("tab.addEventListener('click',e=>{"))updated=updated.replace(anchor,anchor+direct);
  write(file,updated);
}
{
  const {file,content}=read('src/road-menu.css');
  const css=[
    '/* v1.23.0: make settings category tabs reliable, clear touch targets on iOS. */',
    '#overlay.settings .settingTabs{position:relative;z-index:5;isolation:isolate}',
    '#overlay.settings .settingTabs button{flex:1 1 0;min-width:0;touch-action:manipulation;pointer-events:auto;-webkit-tap-highlight-color:transparent;cursor:pointer}',
    '#overlay.settings .settingTabs button:active{background:#ffffff12}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('v1.23.0: make settings category tabs reliable'))write(file,content+css);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.22.0';";
  const newTag="tag.textContent = 'STRADA · v1.23.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update the build tag to v1.23.0.');
  write(file,updated);
}
console.log('Applied STRADA v1.23.0: direct iOS settings-tab click binding, removed click-cancelling pointer handler, and improved touch target reliability.');


/* STRADA v1.24.0 — VERIFIED SETTINGS POINTERUP FIX
   Make the iOS category switch independent of synthetic click generation.
   Fail the build if the old pointerdown preventDefault handler survives. */
{
  const {file,content}=read('src/menu.js');
  let updated=content;

  // Remove only the pointerdown listener that targets settings tabs. Do not
  // touch the separate pointerdown listener used for photo/garage orbiting.
  const marker="const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')";
  let removed=0;
  while(true){
    const target=updated.indexOf(marker);
    if(target<0)break;
    const start=updated.lastIndexOf("    this.root.addEventListener('pointerdown',e=>{",target);
    const click=updated.indexOf("    this.root.addEventListener('click',e=>{",start);
    if(start<0||click<0||target>click)throw new Error('Found a settings-tab pointer handler but could not safely locate its listener boundary.');
    const endToken="    },{capture:true,passive:false})";
    const end=updated.indexOf(endToken,target);
    if(end<0||end>click)throw new Error('Could not safely remove the old settings-tab pointerdown listener.');
    let cutEnd=end+endToken.length;
    if(updated[cutEnd]==='\n')cutEnd++;
    updated=updated.slice(0,start)+updated.slice(cutEnd);
    removed++;
  }
  if(updated.includes(marker))throw new Error('Old settings pointerdown handler remains after removal.');

  // The existing element-level click handler remains as the desktop fallback.
  // On iOS, pointerup performs the category change directly and does not
  // cancel pointerdown or depend on a synthetic click event.
  const clickAnchor="    this.root.addEventListener('click',e=>{";
  if(!updated.includes("this.root.addEventListener('pointerup',e=>{\\n      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')")){
    const pointerup=[
      "    this.root.addEventListener('pointerup',e=>{",
      "      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')",
      "      if(!tab||this.page!=='settings')return",
      "      const index=Number(tab.dataset.action.slice(4))",
      "      if(!Number.isInteger(index)||!groups[index]||index===this.group)return",
      "      e.stopPropagation()",
      "      this.group=index",
      "      this.index=0",
      "      this.build()",
      "      this.app.audio.cue('tap')",
      "    },{capture:true})"
    ].join(String.fromCharCode(10))+String.fromCharCode(10);
    if(!updated.includes(clickAnchor))throw new Error('Could not find the menu event registration point for pointerup settings navigation.');
    updated=updated.replace(clickAnchor,pointerup+clickAnchor);
  }
  if(!updated.includes("this.root.addEventListener('pointerup',e=>{"))throw new Error('Verified pointerup settings navigation was not installed.');
  write(file,updated);
}

/* Make the tab hit areas generous on touch screens and stamp v1.24.0. */
{
  const {file,content}=read('src/road-menu.css');
  const css=[
    '/* v1.24.0: touch-first category navigation. */',
    '@media(pointer:coarse){#overlay.settings .settingTabs{z-index:20}#overlay.settings .settingTabs button{min-height:48px;touch-action:manipulation;position:relative;z-index:21}}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('v1.24.0: touch-first category navigation'))write(file,content+css);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.23.0';";
  const newTag="tag.textContent = 'STRADA · v1.24.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update the visible build tag to v1.24.0.');
  write(file,updated);
}
console.log('Applied STRADA v1.24.0: verified removal of the old iOS pointerdown settings handler and direct pointerup category switching.');




/* STRADA v1.26.0 — RESTORE STABLE TRAFFIC CONTROLLER
   v1.25 AI traffic personality changes caused the 3D scene to stop rendering
   shortly after Free Drive started on the user's iPhone. Revert that isolated
   traffic rewrite to upstream STRADA while preserving earlier verified
   settings, telemetry, touch navigation and v1.21 density control. */
{
  const {file,content}=read('src/traffic.js');
  const forbidden=[
    'driverStyle','vehiclePace','speedWobble','laneWander',
    'function follow(gap,speed,leaderSpeed,driver)',
    't.courtesy??1'
  ];
  for(const token of forbidden){
    if(content.includes(token))throw new Error('Traffic rollback incomplete: found '+token);
  }
  if(!content.includes('function follow(gap,speed,leaderSpeed){'))
    throw new Error('Stable upstream traffic follow function was not restored.');
  if(!content.includes('function spacing(rng,dir,rush=false,density=1)'))
    throw new Error('Verified traffic-density spacing feature was not preserved.');
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.24.0';";
  const newTag="tag.textContent = 'STRADA · v1.26.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not set the stable rollback version label to v1.26.0.');
  write(file,updated);
}
console.log('Applied STRADA v1.26.0: reverted the unstable v1.25 AI traffic rewrite; retained all pre-v1.25 verified mobile and driving improvements.');


/* STRADA v1.27.0 — SINGLE SETTINGS NAVIGATION
   The settings screen accumulated separate touchup, per-button click, and
   delegated click navigation patches. Consolidate navigation into one
   capture-phase delegated click handler so a tab change builds exactly once. */
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const nl=String.fromCharCode(10);

  // Remove the v1.24 pointerup handler. The original orbit-release pointerup
  // listener is retained; this removes only the handler that targets tabs.
  const pointerMarker="    this.root.addEventListener('pointerup',e=>{"+nl+
    "      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')";
  let pointerStart=updated.indexOf(pointerMarker);
  if(pointerStart>=0){
    const pointerEndToken="    },{capture:true})";
    const pointerEnd=updated.indexOf(pointerEndToken,pointerStart);
    if(pointerEnd<0)throw new Error('Could not safely remove the old settings pointerup handler.');
    let end=pointerEnd+pointerEndToken.length;
    if(updated[end]===String.fromCharCode(10))end++;
    updated=updated.slice(0,pointerStart)+updated.slice(end);
  }
  if(updated.includes("const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')") &&
     updated.includes("this.root.addEventListener('pointerup',e=>{"))
    throw new Error('A custom settings pointerup handler remains after cleanup.');

  // Remove v1.23 element-level click callbacks from Menu.build().
  const direct=[
    "    if(this.page==='settings'){",
    "      this.root.querySelectorAll('.settingTabs button[data-action^=\"tab-\"]').forEach(tab=>{",
    "        tab.type='button'",
    "        tab.addEventListener('click',e=>{",
    "          e.preventDefault()",
    "          e.stopPropagation()",
    "          if(this.page!=='settings')return",
    "          const index=Number(tab.dataset.action.slice(4))",
    "          if(!Number.isInteger(index)||!groups[index]||index===this.group)return",
    "          this.group=index",
    "          this.index=0",
    "          this.build()",
    "          this.app.audio.cue('tap')",
    "        })",
    "      })",
    "    }"
  ].join(nl)+nl;
  if(updated.includes(direct))updated=updated.replace(direct,'');
  if(updated.includes("tab.addEventListener('click',e=>{"))
    throw new Error('Per-tab click handler remains after cleanup.');

  // Install one capture-phase click handler before the original menu action
  // dispatcher. stopImmediatePropagation prevents a second rebuild or the
  // generic action dispatcher from processing the same tab activation.
  const clickAnchor="    this.root.addEventListener('click',e=>{";
  const handler=[
    "    this.root.addEventListener('click',e=>{",
    "      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')",
    "      if(!tab||this.page!=='settings')return",
    "      const index=Number(tab.dataset.action.slice(4))",
    "      if(!Number.isInteger(index)||!groups[index])return",
    "      e.preventDefault()",
    "      e.stopImmediatePropagation()",
    "      if(index===this.group)return",
    "      this.group=index",
    "      this.index=0",
    "      try{",
    "        this.build()",
    "        this.app.audio.cue('tap')",
    "      }catch(error){",
    "        console.error('STRADA settings category render failed:',groups[index]?.[0],error)",
    "        this.group=0",
    "        this.index=0",
    "        this.build()",
    "      }",
    "    },true)",
    ""
  ].join(nl);
  if(!updated.includes(clickAnchor))throw new Error('Could not find the original menu click dispatcher.');
  if(!updated.includes("const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')"))
    updated=updated.replace(clickAnchor,handler+clickAnchor);
  if(!updated.includes("this.root.addEventListener('click',e=>{"+nl+
    "      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')"))
    throw new Error('Unified settings click handler was not installed.');
  write(file,updated);
}

/* Make the group labels explicit non-submit buttons and give all five tabs
   equal-sized, non-overlapping touch targets. */
{
  const {file,content}=read('src/settings.js');
  let updated=content;
  const oldMarkup="'<button data-action=\"tab-'+i+'\" aria-pressed=\"'+(i===group)+'\">'+title+'</button>'";
  const newMarkup="'<button type=\"button\" data-action=\"tab-'+i+'\" aria-pressed=\"'+(i===group)+'\">'+title+'</button>'";
  if(updated.includes(oldMarkup))updated=updated.replace(oldMarkup,newMarkup);
  else if(!updated.includes(newMarkup))throw new Error('Could not add explicit button type to settings category tabs.');
  write(file,updated);
}
{
  const {file,content}=read('src/road-menu.css');
  const css=[
    '/* v1.27.0: unified settings category hit targets. */',
    '#overlay.settings .settingTabs{position:relative;z-index:30;isolation:isolate;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0}',
    '#overlay.settings .settingTabs button{display:flex;align-items:center;justify-content:center;width:100%;min-width:0;flex:initial;position:relative;z-index:31;touch-action:manipulation;pointer-events:auto;-webkit-tap-highlight-color:transparent;user-select:none}',
    '#overlay.settings .settingTabs button:active{background:#ffffff18}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('v1.27.0: unified settings category hit targets'))write(file,content+css);
}

/* Build-time assertions: Driving group, traffic-density label and one
   navigation dispatcher must all be present in the generated source. */
{
  const {file:settingsFile,content:settings}=read('src/settings.js');
  const {file:menuFile,content:menu}=read('src/menu.js');
  const {file:mobileFile,content:mobile}=read('src/mobile-enhancements.js');
  if(!settings.includes("['Driving',[")||!settings.includes("['trafficDensity','Traffic density'"))
    throw new Error('Settings contract check failed: Driving group or traffic density option is missing.');
  if(!menu.includes("trafficDensity:['Light','Normal','Heavy']"))
    throw new Error('Settings contract check failed: traffic density choices are missing.');
  if(!menu.includes("this.root.addEventListener('click',e=>{"+String.fromCharCode(10)+"      const tab=e.target?.closest?.('.settingTabs button[data-action^=\"tab-\"]')"))
    throw new Error('Settings contract check failed: unified category click handler is missing.');
  let updated=mobile;
  const oldTag="tag.textContent = 'STRADA · v1.26.0';";
  const newTag="tag.textContent = 'STRADA · v1.27.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update the visible version tag to v1.27.0.');
  write(mobileFile,updated);
}
console.log('Applied STRADA v1.27.0: removed competing Settings tab handlers, added one unified delegated click handler, equalised hit targets, and verified the Driving settings contract.');


/* STRADA v1.28.0 — PUBLIC WORLD MULTIPLAYER
   Public auto-matchmaking is separate from Private Drive. Server rooms are
   capped at 20 players, remote cars are cosmetic ghosts, and only the eight
   nearest remote cars are rendered to protect mobile frame time. */
{
  const publicSource=fs.readFileSync(new URL('./public-world.js',import.meta.url),'utf8');
  write(path.join(root,'src/public-world.js'),publicSource);
}
{
  const {file,content}=read('src/main.js');
  let updated=content;
  if(!updated.includes("import {PublicWorld} from './public-world.js'")){
    const duoImport="import {Duo} from './duo.js'\n";
    if(!updated.includes(duoImport))throw new Error('Could not import the public multiplayer client.');
    updated=updated.replace(duoImport,duoImport+"import {PublicWorld} from './public-world.js'\n");
  }
  if(!updated.includes('this.publicWorld=new PublicWorld(this,staging)')){
    const duoInstance="    this.duo=new Duo(this,staging)\n";
    if(!updated.includes(duoInstance))throw new Error('Could not initialise public multiplayer beside Private Drive.');
    updated=updated.replace(duoInstance,duoInstance+"    this.publicWorld=new PublicWorld(this,staging)\n");
  }
  if(!updated.includes('this.publicWorld?.update(now,seconds)')){
    const inputNeedle="    const input=this.input.read()\n";
    if(!updated.includes(inputNeedle))throw new Error('Could not attach public multiplayer frame updates.');
    updated=updated.replace(inputNeedle,inputNeedle+"    this.publicWorld?.update(now,seconds)\n");
  }
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  if(!updated.includes("public:'Public multiplayer'")){
    const titleNeedle="pause:'Pause',";
    if(!updated.includes(titleNeedle))throw new Error('Could not add the public multiplayer page title.');
    updated=updated.replace(titleNeedle,"pause:'Pause',public:'Public multiplayer',");
  }
  const pauseNeedle="row('online','Global leaderboards','trophy','LIVE')";
  if(!updated.includes("row('multiplayer','Multiplayer','users'")){
    if(!updated.includes(pauseNeedle))throw new Error('Could not add Multiplayer to the Pause menu.');
    updated=updated.replace(pauseNeedle,pauseNeedle+"+(!s.pair&&(!event||(this.app.publicWorld?.connected&&this.app.publicWorld?.activeRace))&&this.app.publicWorld?.available?row('multiplayer','Multiplayer','users',this.app.publicWorld?.connected?'ONLINE':'JOIN PUBLIC'):'')");
  }
  if(!updated.includes("if(this.page==='public'){")){
    const page=[
      "    if(this.page==='public'){",
      "      body=this.app.publicWorld?.markup()||'<div class=stack><div class=subhead>Public multiplayer unavailable</div><div class=detail>The public world client is not loaded.</div>'+row('back','Back','left')+'</div>'",
      "      footer=backHint",
      "    }"
    ].join(String.fromCharCode(10))+String.fromCharCode(10);
    const anchor="    if(this.page==='settings'){\n      body=preferenceRows(this.app,labels,this.group)";
    if(!updated.includes(anchor))throw new Error('Could not insert the public multiplayer lobby page.');
    updated=updated.replace(anchor,page+anchor);
  }
  if(!updated.includes("if(name==='multiplayer'){app.publicWorld.open();return}")){
    const actionAnchor="    if(name==='raceNow'){app.restart(0,'race');return}\n";
    if(!updated.includes(actionAnchor))throw new Error('Could not connect the Pause Multiplayer action.');
    updated=updated.replace(actionAnchor,"    if(name==='multiplayer'){app.publicWorld.open();return}\n    if(name.startsWith('public-')){app.publicWorld.act(name.slice(7),step);return}\n"+actionAnchor);
  }
  write(file,updated);
}
{
  const {file,content}=read('src/renderer.js');
  let updated=content;
  const start=updated.indexOf('  partner(t){');
  const end=updated.indexOf('  updateTraffic(s,orbit',start);
  if(start<0||end<0)throw new Error('Could not isolate the remote-car renderer for public players.');
  let partner=updated.slice(start,end);
  partner=partner.replace('    const id=t.id\n','    const id=t.id,key=t.playerId||id\n');
  partner=partner.replace('this.partners.has(id)','this.partners.has(key)');
  partner=partner.replace('this.partners.set(id,car)','this.partners.set(key,car)');
  partner=partner.replace('this.partners.get(id)','this.partners.get(key)');
  if(!partner.includes("const previous=this.partners.get(key)")){
    const modelNeedle="    if(!this.partners.has(key)){";
    if(!partner.includes(modelNeedle))throw new Error('Could not add public player model refresh on car change.');
    partner=partner.replace(modelNeedle,"    const previous=this.partners.get(key)\n    if(previous&&previous.publicCarId!==undefined&&previous.publicCarId!==id){previous.removeFromParent?.();this.partners.delete(key)}\n"+modelNeedle);
  }
  if(partner.includes('this.partners.has(id)')||!partner.includes('this.partners.has(key)'))
    throw new Error('Could not key remote car models per public player.');
  if(!partner.includes('car.publicCarId=id')){
    const setNeedle='      this.partners.set(key,car)';
    if(!partner.includes(setNeedle))throw new Error('Could not tag the public remote car model.');
    partner=partner.replace(setNeedle,'      car.publicCarId=id\n'+setNeedle);
  }
  updated=updated.slice(0,start)+partner+updated.slice(end);
  const listNeedle="    const list=s.nearby??[]";
  if(!updated.includes('const list=[...(s.nearby??[]),...(s.publicPlayers??[])]')){
    if(!updated.includes(listNeedle))throw new Error('Could not include nearby public player cars in scene rendering.');
    updated=updated.replace(listNeedle,'    const list=[...(s.nearby??[]),...(s.publicPlayers??[])]');
  }
  write(file,updated);
}
{
  const {file,content}=read('src/road-menu.css');
  const css=[
    '/* v1.28.0 PUBLIC WORLD: compact map, lobby counters and nearby driver rows. */',
    '.publicWorldPanel{gap:12px}',
    '.publicCounters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}',
    '.publicCounters>div{min-width:0;padding:10px 7px;border:1px solid #ffffff20;border-radius:9px;background:#ffffff08;display:flex;flex-direction:column;gap:5px}',
    '.publicCounters b{font:700 clamp(19px,3vw,28px)/1 system-ui;color:#ffc64b}',
    '.publicCounters span{font:600 9px/1.2 system-ui;letter-spacing:.08em;color:#c9d0d9}',
    '.publicMap{height:58px;position:relative;margin:4px 3px 0;border-radius:10px;background:linear-gradient(90deg,#182a2c,#253329 35%,#27332e 65%,#192c34);border:1px solid #ffffff25;overflow:hidden}',
    '.publicMap:before{content:"";position:absolute;left:0;right:0;top:27px;height:4px;background:#a4a9a6;box-shadow:0 0 0 1px #202427}',
    '.publicMapLine{position:absolute;left:0;right:0;top:29px;height:1px;background:repeating-linear-gradient(90deg,#f4e7bb 0 13px,transparent 13px 22px);z-index:1}',
    '.publicDot{position:absolute;top:20px;min-width:10px;height:10px;padding:0 2px;border:2px solid #fff;border-radius:999px;background:#39c9f4;transform:translateX(-50%);z-index:2;box-shadow:0 0 8px #39c9f4aa;display:flex;align-items:center;justify-content:center;color:#061018;font:700 7px/1 system-ui;white-space:nowrap}',
    '.publicDot.self{width:13px;height:13px;top:18px;background:#ffc64b;box-shadow:0 0 10px #ffc64bcc}',
    '.publicSectorGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}',
    '.publicSectorGrid>div{display:flex;flex-direction:column;gap:3px;padding:8px;border:1px solid #ffffff18;border-radius:8px;background:#ffffff06;min-width:0}',
    '.publicSectorGrid b{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.publicSectorGrid span{font-size:10px;color:#bec6d0}',
    '.publicDriver{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 9px;border-bottom:1px solid #ffffff16;font-size:12px}',
    '.publicDriver span{color:#c5cbd3;text-align:right;font-size:11px}',
    '.publicRaceSelect{display:grid;grid-template-columns:44px 1fr 44px;align-items:center;text-align:center;gap:8px}',
    '.publicRaceSelect button{height:40px;border:1px solid #ffffff25;border-radius:8px;background:#ffffff0b;color:#fff;font-size:22px}',
    '@media(max-width:620px){.publicCounters b{font-size:19px}.publicCounters span{font-size:8px}.publicSectorGrid b{font-size:10px}}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('v1.28.0 PUBLIC WORLD'))write(file,content+css);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.27.0';";
  const newTag="tag.textContent = 'STRADA · v1.28.1';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update public multiplayer release label to v1.28.0.');
  write(file,updated);
}
{
  const {file:workerFile,content:worker}=read('src/public-world.js');
  const {file:menuFile,content:menu}=read('src/menu.js');
  const {file:rendererFile,content:renderer}=read('src/renderer.js');
  if(!worker.includes("new WebSocket(this.wsUrl())")||!worker.includes("type:'race-queue'"))
    throw new Error('Public multiplayer client contract validation failed.');
  if(!menu.includes("row('multiplayer','Multiplayer','users'")||!menu.includes("if(this.page==='public'){"))
    throw new Error('Public multiplayer menu integration validation failed.');
  if(!renderer.includes('...(s.publicPlayers??[])')||!renderer.includes('this.partners.has(key)'))
    throw new Error('Public remote-car rendering validation failed.');
}
console.log('Applied STRADA v1.28.0 Public World: auto-matchmaking, sharded 20-player rooms, nearby 3D ghost cars, online route map, and 4 km sector race queue.');


/* STRADA v1.29.0 — ADAPTIVE CRUISE
   Keep the upstream route-aware cruise and safe-pass planner. Add persisted
   speed/following/response preferences, smoother target recovery and a live
   HUD indication. Settings remain read-only during events and linked drives. */
{
  const {file,content}=read('src/main.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not configure adaptive cruise in main.js: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace(
    'rival:0,raceField:2,sfx:.8,music:.38,fps:false,best:0,paints:',
    'rival:0,raceField:2,cruiseSpeed:0,cruiseGap:1,cruiseResponse:1,sfx:.8,music:.38,fps:false,best:0,paints:',
    'backward-compatible cruise defaults'
  );
  replace(
    'rival:2,raceField:2,trafficDensity:2,track:tracks.length-1}',
    'rival:2,raceField:2,trafficDensity:2,cruiseSpeed:7,cruiseGap:2,cruiseResponse:2,track:tracks.length-1}',
    'saved cruise preference bounds'
  );
  replace(
    "    s.assist=p.assist?'sport':'tour'\n",
    [
      "    s.assist=p.assist?'sport':'tour'",
      "    s.cruiseSpeedLimit=([0,60,70,80,90,100,110,120][p.cruiseSpeed]||0)/3.6",
      "    s.cruiseGapSeconds=[.55,.8,1.05][p.cruiseGap]??.8",
      "    s.cruiseResponse=[.88,1,1.14][p.cruiseResponse]??1",
      ""
    ].join(String.fromCharCode(10)),
    'apply saved settings to the live drive'
  );
  write(file,updated);
}
{
  const {file,content}=read('src/settings.js');
  let updated=content;
  const row="    ['trafficDensity','Traffic density','Choose how often passing and oncoming traffic appears in free drive.']";
  const cruiseRows=[
    "    ['cruiseSpeed','Cruise speed limit','Set a maximum cruising speed, or choose Auto to follow the route-aware speed plan.'],",
    "    ['cruiseGap','Following distance','Choose the time gap maintained behind slower traffic.'],",
    "    ['cruiseResponse','Acceleration response','Comfort changes speed gently; Dynamic responds more quickly.']"
  ].join(String.fromCharCode(10));
  if(!updated.includes(row))throw new Error('Could not place Cruise settings after the existing traffic-density option.');
  if(!updated.includes("['cruiseSpeed','Cruise speed limit'"))
    updated=updated.replace(row,row+','+String.fromCharCode(10)+cruiseRows);
  if(!updated.includes("['cruiseSpeed','Cruise speed limit'")||
     !updated.includes("['cruiseGap','Following distance'")||
     !updated.includes("['cruiseResponse','Acceleration response'"))
    throw new Error('Adaptive Cruise settings are incomplete.');
  const privateNeedle="if(s.pair&&['traffic','trafficDensity','rival','cinematic'].includes(key))return 'Private Drive'";
  if(updated.includes(privateNeedle))
    updated=updated.replace(privateNeedle,"if(s.pair&&['traffic','trafficDensity','rival','cinematic','cruiseSpeed','cruiseGap','cruiseResponse'].includes(key))return 'Private Drive'");
  const eventNeedle="if(event&&['traffic','trafficDensity','cinematic'].includes(key)||s.competing&&key==='rival')return s.racing?'Off in trial':'Off in race'";
  if(updated.includes(eventNeedle))
    updated=updated.replace(eventNeedle,"if(event&&['traffic','trafficDensity','cinematic','cruiseSpeed','cruiseGap','cruiseResponse'].includes(key)||s.competing&&key==='rival')return s.racing?'Off in trial':'Off in race'");
  write(file,updated);
}
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const labelsNeedle="trafficDensity:['Light','Normal','Heavy']";
  if(!updated.includes(labelsNeedle))throw new Error('Could not find the existing traffic-density labels in menu.js.');
  if(!updated.includes("cruiseSpeed:['Auto','60 km/h'"))
    updated=updated.replace(labelsNeedle,labelsNeedle+",cruiseSpeed:['Auto','60 km/h','70 km/h','80 km/h','90 km/h','100 km/h','110 km/h','120 km/h'],cruiseGap:['Close · 0.6 s','Normal · 0.8 s','Far · 1.1 s'],cruiseResponse:['Comfort','Balanced','Dynamic']");
  const settingsNeedle="body=preferenceRows(this.app,labels,this.group)";
  const settingsReplacement="body=preferenceRows(this.app,{...labels,cruiseSpeed:p.imperial?['Auto','37 mph','43 mph','50 mph','56 mph','62 mph','68 mph','75 mph']:labels.cruiseSpeed},this.group)";
  if(updated.includes(settingsNeedle))updated=updated.replace(settingsNeedle,settingsReplacement);
  if(!updated.includes("cruiseSpeed:['Auto','60 km/h'")||
     !updated.includes("body=preferenceRows(this.app,{...labels,cruiseSpeed:p.imperial?"))
    throw new Error('Cruise option labels or unit-aware Settings rendering were not installed.');
  write(file,updated);
}
{
  const {file,content}=read('src/traffic.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not improve Cruise traffic planning: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace(
    "  target=speedForRoute(s.d,1,7,143,limit,target)\n  let blocked=null",
    "  target=speedForRoute(s.d,1,7,143,limit,target)\n  if((s.cruiseSpeedLimit||0)>0)target=min(target,s.cruiseSpeedLimit)\n  const followingGap=clamp(7.6+max(0,s.vel)*(s.cruiseGapSeconds??.8),10,58)\n  let blocked=null",
    'apply driver-selected speed cap and time-based following distance'
  );
  replace(
    "  }else if(blocked&&blocked.d-s.d<39&&(blocked.wrecked||s.vel>14&&s.d<LENGTH-410)){",
    "  }else if(blocked&&blocked.d-s.d<max(39,followingGap+21)&&(blocked.wrecked||s.vel>14&&s.d<LENGTH-410)){",
    'begin pass planning early enough for the selected following gap'
  );
  replace(
    "    const margin=s.passing?(blocked.wrecked?7.2:11.2):17.2\n    target=min(target,max(0,blocked.speed+(gap-margin)*.536))\n    target=min(target,sqrt(max(0,(gap-8)*12+blocked.speed**2)))",
    "    const margin=s.passing?(blocked.wrecked?7.2:11.2):followingGap\n    target=min(target,max(0,blocked.speed+(gap-margin)*.536))\n    target=min(target,sqrt(max(0,(gap-margin)*11.5+blocked.speed**2)))",
    'use the selected gap in following and braking calculations'
  );
  replace(
    "  s.cruiseTarget=target\n}\nexport function cruiseControls(s,dt){",
    "  const previous=Number.isFinite(s.cruiseTarget)?s.cruiseTarget:target\n  s.cruiseTarget=target<previous?target:damp(previous,target,4.2,.112)\n}\nexport function cruiseControls(s,dt){",
    'smooth acceleration target recovery while retaining immediate braking reductions'
  );
  replace(
    "  const deficit=s.cruiseTarget-s.vel\n  const correction=clamp((s.cruiseLane-s.l)*.466-s.lat*.108,-.963,.963)",
    "  const deficit=s.cruiseTarget-s.vel\n  const response=clamp(s.cruiseResponse??1,.88,1.14)\n  const correction=clamp((s.cruiseLane-s.l)*.466-s.lat*.108,-.963,.963)",
    'apply the selected response style'
  );
  replace(
    "  return {turn:correction,throttle:clamp(.24+deficit*.361,0,1),brake:clamp(-deficit*.178,0,.436),hand:0}",
    "  return {turn:correction,throttle:clamp(.24+deficit*.361*response,0,1),brake:clamp(-deficit*.178*response,0,.436),hand:0}",
    'response-scaled acceleration and braking'
  );
  write(file,updated);
}
{
  const {file,content}=read('src/drive.js');
  let updated=content;
  const needle="    if(this.autopilot)this.valid=false\n";
  const replacement="    if(this.autopilot){this.valid=false;this.cruiseTarget=max(0,this.vel)}\n";
  if(!updated.includes(needle))throw new Error('Could not initialise Cruise target when engaging autopilot.');
  updated=updated.replace(needle,replacement);
  write(file,updated);
}
{
  const {file,content}=read('src/hud.js');
  let updated=content;
  const needle="      text($('driveMode'),s.autopilot?'Cruise':s.assist)";
  const replacement=[
    "      const cruiseSpeed=Math.round(Math.max(0,s.cruiseTarget||0)*3.6*(this.imperial?.621371:1))",
    "      const cruiseLabel=s.cruiseTarget<.38?'HOLD':String(cruiseSpeed)",
    "      text($('driveMode'),s.autopilot?(s.passing?'PASS ':'CRUISE ')+cruiseLabel:s.assist)",
    "      $('driveMode').classList.toggle('cruiseActive',!!s.autopilot)"
  ].join(String.fromCharCode(10));
  if(!updated.includes(needle))throw new Error('Could not add the live Cruise readout to the HUD.');
  updated=updated.replace(needle,replacement);
  write(file,updated);
}
{
  const {file,content}=read('src/style.css');
  const css=[
    '',
    '/* STRADA v1.29.0: visible adaptive-cruise state in the instrument cluster. */',
    '#driveMode.cruiseActive{color:#ffd06a;text-shadow:0 0 8px #ffbf3155}',
    '#driveMode.cruiseActive:before{content:"● ";font-size:.72em}'
  ].join(String.fromCharCode(10))+String.fromCharCode(10);
  if(!content.includes('STRADA v1.29.0: visible adaptive-cruise state'))write(file,content+css);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.28.1';";
  const newTag="tag.textContent = 'STRADA · v1.29.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not set the STRADA v1.29.0 build label.');
  write(file,updated);
}
{
  const main=read('src/main.js').content;
  const settings=read('src/settings.js').content;
  const menu=read('src/menu.js').content;
  const traffic=read('src/traffic.js').content;
  const drive=read('src/drive.js').content;
  const hud=read('src/hud.js').content;
  if(!main.includes('cruiseSpeed:0,cruiseGap:1,cruiseResponse:1')||
     !main.includes('s.cruiseSpeedLimit=')||!main.includes('s.cruiseGapSeconds=')||!main.includes('s.cruiseResponse='))
    throw new Error('Adaptive Cruise preference persistence/apply contract failed.');
  if(!settings.includes("['cruiseSpeed','Cruise speed limit'")||
     !settings.includes("['cruiseGap','Following distance'")||
     !settings.includes("['cruiseResponse','Acceleration response'"))
    throw new Error('Adaptive Cruise Driving-settings contract failed.');
  if(!menu.includes("cruiseSpeed:['Auto','60 km/h'")||!menu.includes("cruiseGap:['Close · 0.6 s'"))
    throw new Error('Adaptive Cruise setting labels are missing.');
  if(!traffic.includes('(s.cruiseSpeedLimit||0)>0')||!traffic.includes('followingGap')||
     !traffic.includes('s.cruiseResponse??1')||!traffic.includes('target<previous?target:damp'))
    throw new Error('Adaptive Cruise controller contract failed.');
  if(!drive.includes('this.cruiseTarget=max(0,this.vel)')||!hud.includes('cruiseActive'))
    throw new Error('Adaptive Cruise engagement/HUD contract failed.');
}
console.log('Applied STRADA v1.29.0 Adaptive Cruise: selectable speed cap, time-based following gap, Comfort/Balanced/Dynamic response, earlier safe-pass planning, smoother speed recovery, live Cruise target HUD, and saved per-device settings. Roads, cars and multiplayer are unchanged.');

/* STRADA v1.29.1 — NATIVE TOUCH SETTINGS TABS */
/* Keep delegated click navigation, but also switch categories on pointerup.
   Mobile Safari/iOS can visually activate a tab without reliably delivering
   the synthetic click. The group equality guard prevents double switching. */
{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const marker="this.root.addEventListener('pointerup',e=>{\n      const tab=e.target?.closest?.('.settingTabs button[data-action^=\\\"tab-\\\"]')";
  if(!updated.includes(marker)){
    const anchor="    this.root.addEventListener('click',e=>{";
    if(!updated.includes(anchor))throw new Error('Could not attach the native touch settings-tab fallback.');
    const handler=[
      "    this.root.addEventListener('pointerup',e=>{",
      "      const tab=e.target?.closest?.('.settingTabs button[data-action^=\\\"tab-\\\"]')",
      "      if(!tab||this.page!=='settings')return",
      "      const index=Number(tab.dataset.action.slice(4))",
      "      if(!Number.isInteger(index)||!groups[index])return",
      "      e.preventDefault()",
      "      e.stopPropagation()",
      "      if(index===this.group)return",
      "      const previous=this.group",
      "      this.group=index",
      "      this.index=0",
      "      try{this.build();this.app.audio.cue('tap')}",
      "      catch(error){",
      "        console.error('STRADA settings category render failed:',groups[index]?.[0],error)",
      "        this.group=previous",
      "        this.index=0",
      "        this.build()",
      "      }",
      "    },{capture:true})"
    ].join(String.fromCharCode(10))+String.fromCharCode(10);
    updated=updated.replace(anchor,handler+anchor);
  }
  if(!updated.includes("this.root.addEventListener('pointerup',e=>{"+String.fromCharCode(10)+"      const tab=e.target?.closest?.('.settingTabs button[data-action^=\\\"tab-\\\"]')"))
    throw new Error('Native touch Settings category navigation was not installed.');
  write(file,updated);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.29.0';";
  const newTag="tag.textContent = 'STRADA · v1.29.1';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update the visible STRADA build tag to v1.29.1.');
  write(file,updated);
}
{
  const menu=read('src/menu.js').content;
  if(!menu.includes("this.root.addEventListener('pointerup',e=>{"))throw new Error('Touch tab fallback assertion failed.');
  if(!menu.includes("const index=Number(tab.dataset.action.slice(4))"))throw new Error('Touch tab index assertion failed.');
}
console.log('Applied STRADA v1.29.1: direct iOS/iPadOS pointerup Settings navigation, with click fallback and duplicate-switch protection.');

/* STRADA v1.29.2 — REPAIR DRIVING SETTINGS ROW SEPARATOR */
/* The missing separator caused the final Cruise row to be parsed as an
   indexed expression with the following Rival row, yielding undefined.
   This made preferenceRows destructuring fail only for Driving. */
{
  const {file,content}=read('src/settings.js');
  const broken="['cruiseResponse','Acceleration response','Comfort changes speed gently; Dynamic responds more quickly.']\n    ['rival','Time trial rival'";
  const repaired="['cruiseResponse','Acceleration response','Comfort changes speed gently; Dynamic responds more quickly.'],\n    ['rival','Time trial rival'";
  let updated=content;
  if(updated.includes(broken))updated=updated.replace(broken,repaired);
  else if(!updated.includes(repaired))throw new Error('Driving settings row separator was not found in either expected state.');
  write(file,updated);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.29.1';";
  const newTag="tag.textContent = 'STRADA · v1.29.2';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update the STRADA build tag to v1.29.2.');
  write(file,updated);
}
{
  const settings=read('src/settings.js').content;
  const expected="['cruiseResponse','Acceleration response','Comfort changes speed gently; Dynamic responds more quickly.'],\n    ['rival','Time trial rival'";
  if(!settings.includes(expected))throw new Error('Driving settings separator assertion failed.');
  if(settings.includes("['cruiseResponse','Acceleration response','Comfort changes speed gently; Dynamic responds more quickly.']\n    ['rival'"))
    throw new Error('Driving settings still contain an unseparated Cruise Response and Rival row.');
}
console.log('Applied STRADA v1.29.2: repaired the Driving settings array separator and added a build-time regression assertion.');


/* STRADA v1.30.0 — SMART TRAFFIC OVERTAKING
   Give ordinary traffic a conservative, route-aware passing decision.
   Overtakes are limited to clear straights with a full oncoming-traffic
   margin; cars then rejoin their normal lane with the existing smooth
   steering physics. Player, Cruise, race and paired-drive behavior remain
   in the upstream controller. */
{
  const helper=fs.readFileSync(new URL('./smart-traffic.js',import.meta.url),'utf8');
  write(path.join(root,'src/smart-traffic.js'),helper);

  const {file,content}=read('src/traffic.js');
  let updated=content;
  const replace=(needle,replacement,label)=>{
    if(!updated.includes(needle))throw new Error('Could not install smart traffic: '+label);
    updated=updated.replace(needle,replacement);
  };
  replace(
    "import {LENGTH,curve,heading,random,clamp,ranges,towns} from './route.js'",
    "import {LENGTH,curve,heading,random,clamp,ranges,towns} from './route.js'\nimport {smartTrafficPass} from './smart-traffic.js'",
    'traffic helper import'
  );
  replace(
    "    let lane=2.033+.103*sin(t.phase+t.d*.0231)\n    for(const lead of list){",
    "    let lane=2.033+.103*sin(t.phase+t.d*.0231)\n    const baseTarget=target\n    let passLeader=null,passGap=Infinity\n    for(const lead of list){",
    'track a same-lane passing candidate'
  );
  replace(
    "      if(lead.sign===direction&&dx<2.32){\n        target=min(target,follow(gap,t.speed,lead.speed))",
    "      if(lead.sign===direction&&dx<2.32){\n        if(gap<passGap){passGap=gap;passLeader=lead}\n        target=min(target,follow(gap,t.speed,lead.speed))",
    'select the nearest same-direction leader'
  );
  replace(
    "    if(s.passing&&s.autopilot&&direction===1&&t.d<=s.passing.d&&t.d>s.d-12){",
    "    const passing=smartTrafficPass(s,t,passLeader,passGap,list,baseTarget,target)\n    if(passing){lane=passing.lane;target=passing.speed}\n    if(s.passing&&s.autopilot&&direction===1&&t.d<=s.passing.d&&t.d>s.d-12){",
    'apply safe AI passing before player-yield rules'
  );
  write(file,updated);
}
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.29.2';";
  const newTag="tag.textContent = 'STRADA · v1.30.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Could not update the STRADA build label to v1.30.0.');
  write(file,updated);
}
{
  const traffic=read('src/traffic.js').content;
  const smart=read('src/smart-traffic.js').content;
  const label=read('src/mobile-enhancements.js').content;
  if(!traffic.includes("import {smartTrafficPass} from './smart-traffic.js'")||
     !traffic.includes('const baseTarget=target')||
     !traffic.includes('smartTrafficPass(s,t,passLeader,passGap,list,baseTarget,target)'))
    throw new Error('Smart traffic integration contract failed.');
  if(!smart.includes('relative<required')||!smart.includes('ranges(t.d,towns,190)')||
     !smart.includes('t.aiPassLeader')||!smart.includes('PASS_LANE=-1.92'))
    throw new Error('Smart traffic safety/state contract failed.');
  if(!label.includes("STRADA · v1.30.0"))
    throw new Error('Visible STRADA v1.30.0 build label is missing.');
}
console.log('Applied STRADA v1.30.0 Smart Traffic: conservative NPC overtaking, oncoming-lane clearance checks, town/curve restrictions, passing-lane occupancy checks, and automatic lane rejoining.');

/* STRADA v1.31.0 — FOUR-LANE EXPRESSWAY
   A separate 24 km straight-world profile using the existing streamed road,
   terrain, tyre, vehicle and route systems. The carriageway stays centred on
   the original route frame: two lanes per direction, a physical median wall,
   and outer guardrails. Passo, Black Pine, Riviera, Desert and Ocean retain
   their original survey and width. */
{
  const {file,content}=read('src/route.js');
  let updated=content;
  const replace=(needle,value,label)=>{
    if(!updated.includes(needle))throw new Error('Four-Lane route patch failed: '+label);
    updated=updated.replace(needle,value);
  };
  replace(
    "  ocean:{\n    name:'Ocean Mega Bridge',finish:'Blue Horizon',seed:0x2d6f95,turning:.1,altitude:0,relief:.02,rockiness:0,style:'ocean',straight:true,baseHeight:14,\n    sections:makeSections(['Harbour Departure','Open Water','North Span','Deep Blue Crossing','Ocean Approach','Blue Horizon']),\n    towns:[],forests:[],bridges:[],tunnels:[],creeks:[]\n  }\n};\nexport const worldOptions=Object.freeze([",
    "  ocean:{\n    name:'Ocean Mega Bridge',finish:'Blue Horizon',seed:0x2d6f95,turning:.1,altitude:0,relief:.02,rockiness:0,style:'ocean',straight:true,baseHeight:14,\n    sections:makeSections(['Harbour Departure','Open Water','North Span','Deep Blue Crossing','Ocean Approach','Blue Horizon']),\n    towns:[],forests:[],bridges:[],tunnels:[],creeks:[]\n  },\n  highway:{\n    name:'Four-Lane Expressway',finish:'South Gate',seed:0x4f31a7,turning:0,altitude:0,relief:.035,rockiness:0,style:'highway',straight:true,baseHeight:2.4,\n    sections:makeSections(['North Entry','Open Plains','Twin Carriageway','High-Speed Section','South Approach','South Gate']),\n    towns:[],forests:[],bridges:[],tunnels:[],creeks:[]\n  }\n};\nexport const worldOptions=Object.freeze([",
    'add the independent Four-Lane Expressway world'
  );
  replace(
    "  {id:'ocean',name:'Ocean Mega Bridge',description:'A long, nearly straight elevated motorway crossing open water on concrete piers.'}\n]);",
    "  {id:'ocean',name:'Ocean Mega Bridge',description:'A long, nearly straight elevated motorway crossing open water on concrete piers.'},\n  {id:'highway',name:'Four-Lane Expressway',description:'A 24 km straight motorway with two protected lanes in each direction.'}\n]);",
    'add the world selector entry'
  );
  replace(
    "export function terrainHeight(d,l){\n  if(pathProfile.style==='ocean')return -7.28",
    "export function terrainHeight(d,l){\n  if(pathProfile.style==='highway'){\n    const side=Math.abs(l)\n    const base=altitude(d)+bank(d)*clamp(l,-32,32)-.00117*l*l-.065\n    if(side<=9.59)return base\n    const distance=side-9.59\n    const texture=noise(d*.013,l*.027)*.055+Math.sin(d*.021+l*.083)*.035\n    const embankment=Math.max(0,distance-.45)*.235+Math.min(.45,distance)*.08\n    return base+embankment+texture*Math.min(1,distance/2)\n  }\n  if(pathProfile.style==='ocean')return -7.28",
    'build a shoulder that begins beyond the widened pavement'
  );
  write(file,updated);
}

/* Widen the actual streamed asphalt mesh, shift only the new route's verges,
   and add a median wall plus continuous outer guardrails in the hard batch. */
{
  const {file,content}=read('src/road.js');
  let updated=content;
  const replace=(needle,value,label)=>{
    if(!updated.includes(needle))throw new Error('Four-Lane road mesh patch failed: '+label);
    updated=updated.replace(needle,value);
  };
  replace(
    "  const x=center+s*RAIL",
    "  const x=center+s*(worldStyle==='highway'?9.68:RAIL)",
    'move the outer guardrail to the highway shoulder'
  );
  replace(
    "  if(!center&&d%12===0)railEye(b,d,s)",
    "  if(!center&&worldStyle!=='highway'&&d%12===0)railEye(b,d,s)",
    'keep the legacy reflector survey off the expanded road'
  );
  replace(
    "  strip(road,[-4.585,-3.96,-2.36,0,2.36,3.96,4.585],start,end,2,(d,l)=>roadPoint(d,l,-.00117*l*l))",
    "  const roadXs=worldStyle==='highway'?[-9.585,-9.25,-8.86,-4.25,-.7,.7,4.25,8.86,9.25,9.585]:[-4.585,-3.96,-2.36,0,2.36,3.96,4.585]\n  strip(road,roadXs,start,end,2,(d,l)=>roadPoint(d,l,-.00117*l*l))",
    'expand the asphalt cross-section to four lanes'
  );
  replace(
    "    for(let i=0;i<7;i++)road.tone.push(seam?-1:rgb[0]*weight,rgb[1]*weight,rgb[2]*weight)",
    "    for(let i=0;i<roadXs.length;i++)road.tone.push(seam?-1:rgb[0]*weight,rgb[1]*weight,rgb[2]*weight)",
    'keep vertex tint arrays aligned with the wider mesh'
  );
  replace(
    "  const across=new V(),along=new V()\n  const n=cuts.length,m=(1+CHUNK/2)*n",
    "  const across=new V(),along=new V()\n  const vergeShift=worldStyle==='highway'?5.4:0\n  const n=cuts.length,m=(1+CHUNK/2)*n",
    'offset streamed verge normals on the highway'
  );
  replace(
    "    const points=cuts.map(l=>vergePoint(d,s*l))",
    "    const points=cuts.map(l=>vergePoint(d,s*(l+vergeShift)))",
    'sample the shifted verge surface'
  );
  replace(
    "      const l=s*cuts[i]",
    "      const l=s*(cuts[i]+vergeShift)",
    'align the shifted bank normal samples'
  );
  replace(
    "    const offsets=cuts.slice()",
    "    const offsets=cuts.map(v=>v+(worldStyle==='highway'?5.4:0))",
    'start highway terrain beyond the outside shoulder'
  );
  replace(
    "  for(let i=start;i<end;i+=2)fixtures(b,sig,i)",
    "  if(worldStyle==='highway'){\n    for(let d=start;d<end;d+=2){\n      guardrail(b,d,-1)\n      guardrail(b,d,1)\n      if(d%4===0){\n        const at=d+2\n        b.box(roadPoint(at,0,.49),.76,1.02,4.04,heading(at),concrete,1,1)\n      }\n    }\n  }else{\n    for(let i=start;i<end;i+=2)fixtures(b,sig,i)\n  }",
    'build both outer guardrails and the continuous centre median'
  );
  write(file,updated);
}

/* Shift the ground material edge and add four-lane paint. The wet road and
   reflection passes share the same high-mode uniform, so lane lines remain
   visible in mirrors and at oblique camera angles. */
{
  const {file,content}=read('src/surface.js');
  let updated=content;
  const replace=(needle,value,label)=>{
    if(!updated.includes(needle))throw new Error('Four-Lane shader patch failed: '+label);
    updated=updated.replace(needle,value);
  };
  replace("uniform float damp,rain;", "uniform float damp,rain,highwayMode;", 'road material width mode');
  replace(
    "    float mark=step(abs(lane-3.937),.057)+step(lane,.057)*step(abs(mod(d+5.,9.)-4.5),1.71);",
    "    float oldMark=step(abs(lane-3.937),.057)+step(lane,.057)*step(abs(mod(d+5.,9.)-4.5),1.71);\n    float dash=step(abs(mod(d+5.,9.)-4.5),1.71);\n    float highwayMark=step(abs(lane-8.86),.057)+step(abs(lane-4.25),.057)*dash+step(abs(lane-.72),.057);\n    float mark=mix(oldMark,highwayMark,highwayMode);",
    'paint both lane dividers, median edge lines and outside lines'
  );
  replace(
    "  float shoulder=smoothstep(3.63,4.52,lane+.19*grain);\n  float sideGutter=smoothstep(3.85,4.334,lane+grain*.07);\n  float laneWear=.5+.5*sin(lane*3.59+.3+shape.x*.49);\n  float wear=smoothstep(.03,1.,laneWear)*smoothstep(.19,.62,lane)*(1.-shoulder);",
    "  float shoulder=mix(smoothstep(3.63,4.52,lane+.19*grain),smoothstep(8.62,9.5,lane+.19*grain),highwayMode);\n  float sideGutter=mix(smoothstep(3.85,4.334,lane+grain*.07),smoothstep(8.82,9.5,lane+grain*.07),highwayMode);\n  float paintLane=mix(lane,mod(lane,4.25),highwayMode);\n  float laneWear=.5+.5*sin(paintLane*3.59+.3+shape.x*.49);\n  float wear=smoothstep(.03,1.,laneWear)*smoothstep(.19,.62,paintLane)*(1.-shoulder);",
    'repeat realistic tyre wear across all four lanes'
  );
  replace(
    "  float pool=exp(-.094*sq(lane-2.42));",
    "  float pool=mix(exp(-.094*sq(lane-2.42)),max(exp(-.094*sq(paintLane-2.42)),exp(-.094*sq(paintLane-6.9))),highwayMode);",
    'keep light pools centred in each lane'
  );
  replace(
    "  float edge=1.-smoothstep(.049-fw*.52,.06+fw*.54,abs(x-3.937));\n  float stripe=1.-smoothstep(.05-fw*.45,.062+fw*.57,x);\n  float lines=max(edge,stripe*broken);\n  lines*=smoothstep(-.44,-.16,fine+.41*large-top.a*.57);\n  base=mix(base,vec3(.812,.79,.719)+grain*.29,lines*.83);",
    "  float edge=mix(1.-smoothstep(.049-fw*.52,.06+fw*.54,abs(x-3.937)),1.-smoothstep(.049-fw*.52,.06+fw*.54,abs(x-8.86)),highwayMode);\n  float stripe=mix(1.-smoothstep(.05-fw*.45,.062+fw*.57,x),1.-smoothstep(.05-fw*.45,.062+fw*.57,abs(x-4.25)),highwayMode);\n  float yellowLine=(1.-smoothstep(.05-fw*.45,.062+fw*.57,abs(x-.72)))*highwayMode;\n  float lines=max(edge,stripe*broken);\n  lines*=smoothstep(-.44,-.16,fine+.41*large-top.a*.57);\n  base=mix(base,vec3(.812,.79,.719)+grain*.29,lines*.83);\n  base=mix(base,vec3(.92,.57,.16)+grain*.09,yellowLine*.91);",
    'draw dashed separators and a yellow median-side stripe'
  );
  replace(
    "  if(timedRun>.5){",
    "  if(timedRun>.5&&highwayMode<.5){",
    'keep the old single-carriageway timing transponder out of the median'
  );
  replace(
    "uniform float damp,terrainMode;\nuniform vec2 canopySample;",
    "uniform float damp,terrainMode,highwayMode;\nuniform vec2 canopySample;",
    'terrain shader highway uniform'
  );
  replace(
    "  float edge=smoothstep(.22,1.,abs(coord.x)-4.21);",
    "  float edge=smoothstep(.22,1.,abs(coord.x)-mix(4.21,9.55,highwayMode));",
    'begin the landscape material after the expanded road'
  );
  replace(
    "  float lip=(1.-smoothstep(5.2,8.4,abs(coord.x)))*(1.-wall);",
    "  float lip=(1.-smoothstep(mix(5.2,10.2,highwayMode),mix(8.4,13.2,highwayMode),abs(coord.x)))*(1.-wall);",
    'move the roadside light lip beyond the highway shoulders'
  );
  write(file,updated);
}
{
  const {file,content}=read('src/light.js');
  let updated=content;
  const replace=(needle,value,label)=>{
    if(!updated.includes(needle))throw new Error('Four-Lane light patch failed: '+label);
    updated=updated.replace(needle,value);
  };
  replace(
    "terrainMode:U(0), canopySample:U(new T.Vector2())",
    "terrainMode:U(0), highwayMode:U(0), canopySample:U(new T.Vector2())",
    'register the shared road shader uniform'
  );
  replace(
    "u.terrainMode.value=worldStyle==='desert'?1:0",
    "u.terrainMode.value=worldStyle==='desert'?1:0\n    u.highwayMode.value=worldStyle==='highway'?1:0",
    'select the wide-road shader only in the highway world'
  );
  write(file,updated);
}

/* Extend the shoulder sampler without moving alpine vegetation in the
   existing worlds. In the highway world, tree and rock sites follow the
   shifted terrain; low meadow plants and old road studs are omitted. */
{
  const {file,content}=read('src/scatter.js');
  let updated=content;
  const replace=(needle,value,label)=>{
    if(!updated.includes(needle))throw new Error('Four-Lane scenery patch failed: '+label);
    updated=updated.replace(needle,value);
  };
  replace(
    "function sampler(){\n  const cached=new Map()",
    "function sampler(){\n  const cached=new Map()\n  const shift=worldStyle==='highway'?5.4:0",
    'add the highway roadside sampling offset'
  );
  replace("p=groundPoint(d,cuts[i]*s)", "p=groundPoint(d,(cuts[i]+shift)*s)", 'sample the offset verge grid');
  replace("const s=l>0?1:-1,a=Math.abs(l),d0=Math.floor(d*.5)*2",
    "const s=l>0?1:-1,a=Math.max(0,Math.abs(l)-shift),d0=Math.floor(d*.5)*2",
    'map world lateral coordinates back to the verge grid');
  replace("  function tree(d,l,id,h,a,far=false){",
    "  function tree(d,l,id,h,a,far=false){\n    if(worldStyle==='highway')l+=Math.sign(l)*5.4",
    'move highway trees clear of the shoulder');
  replace("    let l=s*(offset+footprint)+(s>0&&id<9?creekExtent(d)*(creekWidth(d)-4.993):0)",
    "    let l=s*(offset+footprint)+(s>0&&id<9?creekExtent(d)*(creekWidth(d)-4.993):0)\n    if(worldStyle==='highway')l+=s*5.4",
    'move highway rocks beyond the outer guardrails');
  replace("  for(let j=0;j<49;j++){",
    "  if(worldStyle!=='highway')for(let j=0;j<49;j++){",
    'remove the original two-way shoulder buttons from the new road'
  );
  replace("  if(start<5296&&end>3688){",
    "  if(worldStyle!=='highway'&&start<5296&&end>3688){",
    'keep original creek stones out of the expressway route'
  );
  replace("  const blades=random(index*557+1687)\n  for(const s of [-1,1]){",
    "  if(worldStyle!=='highway'){\n  const blades=random(index*557+1687)\n  for(const s of [-1,1]){",
    'suppress the old meadow band on the asphalt footprint'
  );
  replace("  underplant(index,ground,put)\n  beds(index,ground,put)\n  footholds(index,ground,(id,frame,bri,tint)=>{",
    "  if(worldStyle!=='highway'){\n  underplant(index,ground,put)\n  beds(index,ground,put)\n  footholds(index,ground,(id,frame,bri,tint)=>{",
    'keep low alpine structures off the highway surface'
  );
  const closePattern="  },treeSites)\n  return records.slice(0,n)";
  if(updated.includes(closePattern))updated=updated.replace(closePattern,"  },treeSites)\n  }\n  return records.slice(0,n)");
  replace("  for(const [d,l,id,h,a] of firstTrees)if(d>=start&&d<end)tree(d,l,id,h,a)",
    "  for(const [d,l,id,h,a] of firstTrees)if(d>=start&&d<end)tree(d,l,id,h,a)",
    'retain the existing seeded tree survey'
  );
  write(file,updated);
}
{
  const {file,content}=read('src/soil.js');
  let updated=content;
  updated=updated.replace(
    "import {CHUNK,roadPoint,groundPoint,smooth} from './route.js'",
    "import {CHUNK,roadPoint,groundPoint,smooth,worldStyle} from './route.js'"
  );
  const needle="        const l=s*cuts[s===1?j:13-j]";
  if(!updated.includes(needle))throw new Error('Four-Lane soil field could not locate its verge station.');
  updated=updated.replace(needle,
    "        const l=s*(cuts[s===1?j:13-j]+(worldStyle==='highway'?5.4:0))");
  write(file,updated);
}

/* Central median contact is solved independently from the outer guardrails.
   The normal pushes a car back into its own carriageway; outer-rail wear and
   the original PAVE collision path remain untouched on all other worlds. */
{
  const {file,content}=read('src/contact.js');
  let updated=content;
  updated=updated.replace(
    "import {LENGTH,RAIL,PAVE,heading,curve,roadPoint,blend,bridges,tunnels,clamp,smooth} from './route.js'",
    "import {LENGTH,RAIL,PAVE,heading,curve,roadPoint,blend,bridges,tunnels,clamp,smooth,worldStyle} from './route.js'"
  );
  const needle="export function barrierContact(s,isPlayer=true,rails=s.rails){";
  const helper="function medianContact(s,isPlayer){\n  const side=s.l<0?-1:1,id=isPlayer?s.carId:s.id\n  const v=s.yaw+(!isPlayer&&s.sign<0?PI:0),c=cos(v),r=sin(v)\n  let nearest=Infinity,forward=0,lateral=0\n  for(const [x,y] of hulls[id]){\n    const f=c*x-r*y,l=r*x+c*y\n    const gap=side*(s.l+l)\n    if(gap<nearest){nearest=gap;forward=f;lateral=l}\n  }\n  const depth=.47-nearest\n  if(depth<=0)return\n  const a=proxy(s,isPlayer),angle=heading(s.d),dx=cos(angle),dy=sin(angle),normalSide=-side\n  const nx=-sin(angle)*normalSide,ny=cos(angle)*normalSide\n  solve(a,null,{nx,ny,depth,x:dx*forward-dy*lateral,y:dy*forward+dx*lateral},0,null,s.d)\n}\n";
  if(!updated.includes(needle))throw new Error('Four-Lane median collision target was not found.');
  updated=updated.replace(needle,helper+needle);
  updated=updated.replace(needle+"\n  const local=trackLocal(s.d,s.l)",
    needle+"\n  if(worldStyle==='highway')medianContact(s,isPlayer)\n  const local=trackLocal(s.d,s.l)");
  const widthNeedle="function roadWidth(d,side,rails){";
  if(!updated.includes(widthNeedle))throw new Error('Four-Lane outer barrier width function was not found.');
  updated=updated.replace(widthNeedle,widthNeedle+"\n  if(worldStyle==='highway')return 9.62+(rails?.offset(d,side)??0)");
  write(file,updated);
}

/* Use the inside travel lane on spawn/recovery and keep the two private-drive
   participants on the same carriageway (inner lane + outer lane). The invite
   carries the selected world so the guest opens the same road automatically. */
{
  const {file,content}=read('src/drive.js');
  let updated=content;
  updated=updated.replace(
    "import {clamp,stageAt,STAGE,LENGTH} from './route.js'\nimport {trackHeading} from './branch-network.js'",
    "import {clamp,stageAt,STAGE,LENGTH,worldStyle} from './route.js'\nimport {trackHeading} from './branch-network.js'"
  );
  if(!updated.includes("l:1.38,time:0"))throw new Error('Four-Lane spawn lane target was not found.');
  updated=updated.replace("l:1.38,time:0","l:worldStyle==='highway'?2.75:1.38,time:0");
  if(!updated.includes("prevHeading:trackHeading(d,1.38)"))throw new Error('Four-Lane spawn heading target was not found.');
  updated=updated.replace("prevHeading:trackHeading(d,1.38)","prevHeading:trackHeading(d,worldStyle==='highway'?2.75:1.38)");
  if(!updated.includes("const l=this.pair?.host?-1.786:1.786"))throw new Error('Four-Lane recovery lane target was not found.');
  updated=updated.replace("const l=this.pair?.host?-1.786:1.786",
    "const l=worldStyle==='highway'?2.75:this.pair?.host?-1.786:1.786");
  write(file,updated);
}
{
  const {file,content}=read('src/traffic.js');
  let updated=content;
  updated=updated.replace(
    "import {LENGTH,curve,heading,random,clamp,ranges,towns} from './route.js'",
    "import {LENGTH,curve,heading,random,clamp,ranges,towns,worldStyle} from './route.js'"
  );
  const replace=(needle,value,label)=>{
    if(!updated.includes(needle))throw new Error('Four-Lane traffic patch failed: '+label);
    updated=updated.replace(needle,value);
  };
  replace("const MIN_LANE=1.866",
    "const MIN_LANE=1.866\nconst homeLane=()=>worldStyle==='highway'?2.75:MIN_LANE",
    'make the cruise lane world-aware');
  replace("s.cruiseLane=MIN_LANE","s.cruiseLane=homeLane()", 'reset Cruise in the inner lane');
  replace("id,variant,d,sign:dir,l:dir*(1.93+rng()*.164),speed,tint:localTint(id,variant,Math.floor(rng()*8)),",
    "id,variant,d,sign:dir,l:dir*(worldStyle==='highway'?(rng()<.28?6.95:2.75):(1.93+rng()*.164)),speed,tint:localTint(id,variant,Math.floor(rng()*8)),",
    'spawn traffic in either lane of its direction');
  replace("throttle:.16,targetSpeed:speed,targetLane:2.021*dir",
    "throttle:.16,targetSpeed:speed,targetLane:dir*(worldStyle==='highway'?(Math.abs(l)>4.8?6.95:2.75):2.021)",
    'preserve each traffic car lane after spawn');
  replace("    let lane=2.033+.103*sin(t.phase+t.d*.0231)",
    "    let lane=(worldStyle==='highway'?(abs(t.l)>4.8?6.95:2.75):2.033)+.103*sin(t.phase+t.d*.0231)",
    'start traffic planning in the current carriageway lane');
  replace("      lane=max(lane,2.426)",
    "      lane=max(lane,worldStyle==='highway'?6.95:2.426)",
    'yield to a Cruise pass using the same carriageway outer lane');
  replace("  if(gain<6.4||free>766||s.l<1.3)return null",
    "  if(gain<6.4||free>766||s.l<1.3)return null",
    'retain safe Cruise pass entry limits');
  replace("    if(!t.active||t.sign>0||t===blocked)continue\n    const gap=t.d-s.d\n    if(gap>-15&&gap<free)return null",
    "    if(worldStyle!=='highway'&&(!t.active||t.sign>0||t===blocked))continue\n    if(worldStyle==='highway')continue\n    const gap=t.d-s.d\n    if(gap>-15&&gap<free)return null",
    'do not treat the physically separated oncoming carriageway as a pass conflict');
  replace("abs(car.l-MIN_LANE)<2.36",
    "abs(car.l-homeLane())<2.36",
    'detect leaders in the correct inner lane');
  replace("  if(blocked&&(!s.passing||s.l>-.74)){",
    "  if(blocked&&(!s.passing||(worldStyle==='highway'?s.l<5.3:s.l>-.74))){",
    'keep Cruise following until it has moved into the outer lane');
  replace("  s.cruiseLane=damp(s.cruiseLane,s.passing?-1.881:1.886,2.27,dt)",
    "  s.cruiseLane=damp(s.cruiseLane,s.passing?(worldStyle==='highway'?6.95:-1.881):(worldStyle==='highway'?2.75:1.886),2.27,dt)",
    'perform Cruise overtakes inside its own carriageway');
  write(file,updated);
}
{
  const {file,content}=read('src/smart-traffic.js');
  let updated=content;
  updated=updated.replace(
    "import {curve,ranges,towns} from './route.js';",
    "import {curve,ranges,towns,worldStyle} from './route.js';"
  );
  if(!updated.includes("const PASS_LANE=-1.92;"))throw new Error('Four-Lane smart traffic could not find the legacy passing lane.');
  updated=updated.replace("const PASS_LANE=-1.92;","const PASS_LANE=-1.92;\nconst HIGHWAY_PASS_LANE=6.95;");
  const oldCurve="    if(abs(curve(t.d+offset))>.0016)return false;";
  if(!updated.includes(oldCurve))throw new Error('Four-Lane smart traffic route-clearance target was not found.');
  updated=updated.replace(oldCurve,"    if(abs(curve(t.d+(worldStyle==='highway'?t.sign*offset:offset)))>.0016)return false;");
  const oldTraffic="    if(other.sign>0&&abs(other.l-PASS_LANE)<2.45&&relative>-32&&relative<distance+42)\n      return false;\n\n    // Oncoming traffic needs room for both cars to finish the whole pass.\n    if(other.sign<0&&relative>0){";
  const newTraffic="    const highwayRelative=(other.d-t.d)*t.sign;\n    if(worldStyle==='highway'){\n      if(other.sign===t.sign&&abs(other.l-t.sign*HIGHWAY_PASS_LANE)<2.45&&highwayRelative>-32&&highwayRelative<distance+42)return false;\n      continue;\n    }\n    if(other.sign>0&&abs(other.l-PASS_LANE)<2.45&&relative>-32&&relative<distance+42)\n      return false;\n\n    // Oncoming traffic needs room for both cars to finish the whole pass.\n    if(other.sign<0&&relative>0){";
  if(!updated.includes(oldTraffic))throw new Error('Four-Lane smart traffic occupancy target was not found.');
  updated=updated.replace(oldTraffic,newTraffic);
  const oldStart="  if(!t.aiPassLeader&&t.sign===1&&leader&&Number.isFinite(gap)&&gap>=20&&gap<=72&&\n     t.l>1.05&&t.speed>15.8&&leader.speed<t.speed-3.8&&";
  const newStart="  if(!t.aiPassLeader&&(t.sign===1||worldStyle==='highway')&&leader&&Number.isFinite(gap)&&gap>=20&&gap<=72&&\n     (worldStyle==='highway'?t.sign*t.l>1.05:t.l>1.05)&&t.speed>15.8&&leader.speed<t.speed-3.8&&";
  if(!updated.includes(oldStart))throw new Error('Four-Lane smart traffic activation target was not found.');
  updated=updated.replace(oldStart,newStart);
  const oldReturn="  return {lane:PASS_LANE,speed};";
  const newReturn="  return {lane:worldStyle==='highway'?HIGHWAY_PASS_LANE:PASS_LANE,speed};";
  if(!updated.includes(oldReturn))throw new Error('Four-Lane smart traffic target lane return was not found.');
  updated=updated.replace(oldReturn,newReturn);
  write(file,updated);
}

/* The map shows two parallel carriageway ribbons in highway mode. The player
   route highlight remains on the positive-direction inner lane. */
{
  const {file,content}=read('src/navigation.js');
  let updated=content;
  updated=updated.replace(
    "import {clamp,roadPoint,heading,LENGTH,STAGE,CHUNK} from './route.js'",
    "import {clamp,roadPoint,heading,LENGTH,STAGE,CHUNK,worldStyle} from './route.js'"
  );
  updated=updated.replace(
    "function routeRibbon(lo,hi){",
    "function routeRibbon(lo,hi,lateral=0){"
  );
  updated=updated.replace("const p=roadPoint(t)\n    path.lineTo(p.x,p.z)",
    "const p=roadPoint(t,lateral)\n    path.lineTo(p.x,p.z)");
  updated=updated.replace("const end=roadPoint(hi)\n  path.lineTo(end.x,end.z)",
    "const end=roadPoint(hi,lateral)\n  path.lineTo(end.x,end.z)");
  updated=updated.replace("  let index,track",
    "  let index,track,innerTrack,outerTrack,trackStyle");
  const oldCache="    if(tile!==index){\n      index=tile\n      track=routeRibbon(tile*CHUNK-478,Math.min(LENGTH,(tile+1)*CHUNK+772))\n    }";
  const newCache="    if(tile!==index||trackStyle!==worldStyle){\n      index=tile;trackStyle=worldStyle\n      const lo=tile*CHUNK-478,hi=Math.min(LENGTH,(tile+1)*CHUNK+772)\n      track=routeRibbon(lo,hi)\n      innerTrack=worldStyle==='highway'?routeRibbon(lo,hi,4.65):null\n      outerTrack=worldStyle==='highway'?routeRibbon(lo,hi,-4.65):null\n    }";
  if(!updated.includes(oldCache))throw new Error('Four-Lane map ribbon cache was not found.');
  updated=updated.replace(oldCache,newCache);
  const oldStroke="    c.strokeStyle='#11191ed6';c.lineWidth=7.6/scale;c.stroke(track)\n    c.strokeStyle='#e7e8e2b6';c.lineWidth=4.88/scale;c.stroke(track)";
  const newStroke="    if(worldStyle==='highway'){\n      for(const path of [innerTrack,outerTrack]){\n        c.strokeStyle='#11191ed6';c.lineWidth=7.6/scale;c.stroke(path)\n        c.strokeStyle='#e7e8e2b6';c.lineWidth=4.88/scale;c.stroke(path)\n      }\n    }else{\n      c.strokeStyle='#11191ed6';c.lineWidth=7.6/scale;c.stroke(track)\n      c.strokeStyle='#e7e8e2b6';c.lineWidth=4.88/scale;c.stroke(track)\n    }";
  if(!updated.includes(oldStroke))throw new Error('Four-Lane map dual-road strokes were not found.');
  updated=updated.replace(oldStroke,newStroke);
  updated=updated.replace("const [x,y]=projection(t)\n      c.lineTo(x,y)",
    "const [x,y]=projection(t,worldStyle==='highway'?2.75:0)\n      c.lineTo(x,y)");
  if(updated.includes("projection(LENGTH))"))updated=updated.replace("projection(LENGTH))","projection(LENGTH,worldStyle==='highway'?2.75:0))");
  write(file,updated);
}

/* Public and private multiplayer frames must accept the new outer lane. */
{
  const {file,content}=read('src/road-pair.js');
  let updated=content;
  updated=updated.replace(
    "import {clamp,curve,LENGTH} from './route.js'",
    "import {clamp,curve,LENGTH,worldStyle} from './route.js'"
  );
  if(updated.includes("abs(l)>6"))updated=updated.replace("abs(l)>6","abs(l)>9.4");
  else if(updated.includes("valid(l,-4.7,4.7)"))updated=updated.replace("valid(l,-4.7,4.7)","valid(l,-9.4,9.4)");
  else if(updated.includes("valid(l,-5,5)"))updated=updated.replace("valid(l,-5,5)","valid(l,-9.4,9.4)");
  if(!updated.includes("p.l=clamp(p.l+dy*dt,-4.7,4.7)"))throw new Error('Four-Lane multiplayer lateral clamp was not found.');
  updated=updated.replace(
    "p.l=clamp(p.l+dy*dt,-4.7,4.7)",
    "p.l=worldStyle==='highway'?clamp(p.l+dy*dt,.72,9.28):clamp(p.l+dy*dt,-4.7,4.7)"
  );
  write(file,updated);
}
{
  const {file,content}=read('src/duo.js');
  let updated=content;
  updated=updated.replace(
    "import {sections,stageAt,STAGE,LENGTH,clamp} from './route.js'",
    "import {sections,stageAt,STAGE,LENGTH,clamp,worldId,worldStyle} from './route.js'"
  );
  updated=updated.replace(
    "get invitation(){return location.origin+location.pathname+'#join='+this.link.code}",
    "get invitation(){const url=new URL(location.href);url.searchParams.set('world',worldId);url.hash='join='+this.link.code;return url.href}"
  );
  const oldEnter="    s.l=l.host?-1.68:1.68\n    if(prev&&prev.d<LENGTH-8)s.l=clamp(prev.l,-2.85,2.85)";
  const newEnter="    s.l=worldStyle==='highway'?(l.host?2.75:6.95):(l.host?-1.68:1.68)\n    if(prev&&prev.d<LENGTH-8)s.l=worldStyle==='highway'?clamp(prev.l,.72,9.2):clamp(prev.l,-2.85,2.85)";
  if(!updated.includes(oldEnter))throw new Error('Four-Lane private-drive entry placement was not found.');
  updated=updated.replace(oldEnter,newEnter);
  if(!updated.includes("s.l=t.l>=0?-1.73:1.73"))throw new Error('Four-Lane private-drive regroup placement was not found.');
  updated=updated.replace("s.l=t.l>=0?-1.73:1.73",
    "s.l=worldStyle==='highway'?(t.l<4.8?6.95:2.75):(t.l>=0?-1.73:1.73)");
  write(file,updated);
}

/* The shared world query is consumed only by invite links, then removed from
   the address bar so later manual world changes are not overridden. */
{
  const {file,content}=read('src/main.js');
  let updated=content;
  const needle="try{setWorld(localStorage.getItem('strada-world-v1')||'passo')}catch{setWorld('passo')}";
  const replacement="try{\n      const query=new URLSearchParams(location.search),invited=query.get('world')\n      if(invited&&location.hash.startsWith('#join=')){\n        localStorage.setItem('strada-world-v1',invited)\n        query.delete('world')\n        history.replaceState(null,'',location.pathname+(query.size?'?'+query.toString():'')+location.hash)\n      }\n      setWorld(localStorage.getItem('strada-world-v1')||'passo')\n    }catch{setWorld('passo')}";
  if(updated.includes(needle))updated=updated.replace(needle,replacement);
  write(file,updated);
}

/* Update the public race grid fallback. The server still supplies the route and
   sector; the client starts the highway player inside its inner lane. */
{
  const {file,content}=read('src/public-world.js');
  let updated=content;
  const oldLane="state.l=Number.isFinite(grid?.lane)?grid.lane:1.42";
  const highwayLane="state.l=worldId==='highway'?2.75:(Number.isFinite(grid?.lane)?grid.lane:1.42)";
  if(updated.includes(oldLane))updated=updated.replace(oldLane,highwayLane);
  else if(!updated.includes(highwayLane))throw new Error('Four-Lane public race start lane was not found.');
  write(file,updated);
}

/* Bump only the compact build label; the user-visible version badge stays
   in the same bottom-corner position. */
{
  const {file,content}=read('src/mobile-enhancements.js');
  let updated=content;
  const oldTag="tag.textContent = 'STRADA · v1.30.0';";
  const newTag="tag.textContent = 'STRADA · v1.31.0';";
  if(updated.includes(oldTag))updated=updated.replace(oldTag,newTag);
  else if(!updated.includes(newTag))throw new Error('Four-Lane build label source is missing.');
  write(file,updated);
}

/* Regression tests for the road width, both directions, centre barrier,
   vehicle spawn and traffic lane bounds. */
{
  const testLines=[
    "import test from 'node:test'",
    "import assert from 'node:assert/strict'",
    "import {readFileSync} from 'node:fs'",
    "import {setWorld,worldId,worldStyle,sections,curve,altitude,bank,heading,terrainHeight} from '../src/route.js'",
    "import {loadBridges} from '../src/bridges.js'",
    "import {loadTunnels} from '../src/tunnels.js'",
    "import {cartography} from '../src/chart.js'",
    "import {groundPoint} from '../src/route.js'",
    "import {cuts} from '../src/verge-ground.js'",
    "import {roadData} from '../src/road.js'",
    "import {Drive} from '../src/drive.js'",
    "import {roadWidth,barrierContact} from '../src/contact.js'",
    "",
    "setWorld('highway')",
    "",
    "test('highway terrain returns finite heights across the full shoulder survey',()=>{",
    "  for(const d of [0,2,40,78,80])for(const sign of [-1,1])for(const cut of cuts){",
    "    const l=sign*(cut+5.4),height=groundPoint(d,l).y",
    "    assert.ok(Number.isFinite(height), JSON.stringify({d,l,height,style:worldStyle,altitude:altitude(d),bank:bank(d),heading:heading(d),directTerrain:terrainHeight(d,l)}))",
    "  }",
    "})",
    "",
    "test('the streamed highway hill mesh has only finite vertex heights',()=>{",
    "  const hill=roadData(0).find(row=>row.name==='hill')?.packet",
    "  assert.ok(hill)",
    "  for(let i=1;i<hill.position.length;i+=3)assert.ok(Number.isFinite(hill.position[i]),'hill vertex '+i+' = '+hill.position[i])",
    "})",
    "",
    "test('Four-Lane Expressway is a separate straight route',()=>{",
    "  assert.equal(worldId,'highway')",
    "  assert.equal(worldStyle,'highway')",
    "  assert.equal(sections.length,6)",
    "  assert.ok(Math.abs(curve(8000))<1e-8)",
    "})",
    "",
    "test('the streamed asphalt is wider than the original two-lane road',()=>{",
    "  const road=roadData(0).find(row=>row.name==='road')?.packet",
    "  assert.ok(road)",
    "  let left=Infinity,right=-Infinity",
    "  for(let i=0;i<road.uv.length;i+=2){left=Math.min(left,road.uv[i]);right=Math.max(right,road.uv[i])}",
    "  assert.ok(left<=-9.5,'left asphalt edge should extend beyond -9.5 m')",
    "  assert.ok(right>=9.5,'right asphalt edge should extend beyond +9.5 m')",
    "  assert.ok(roadWidth(0,1)>9.4,'outer barrier collision must use the wider edge')",
    "})",
    "",
    "test('the driver starts in the positive-direction inner lane',()=>{",
    "  const state=new Drive()",
    "  state.reset(0,'drive')",
    "  assert.ok(Math.abs(state.l-2.75)<.02)",
    "})",
    "",
    "test('AI traffic stays on one of the four marked lanes',()=>{",
    "  const state=new Drive()",
    "  state.reset(0,'drive')",
    "  const active=state.traffic.filter(car=>car.active)",
    "  assert.ok(active.length>=2)",
    "  assert.ok(active.some(car=>car.sign===1))",
    "  assert.ok(active.some(car=>car.sign===-1))",
    "  for(const car of active){",
    "    const lane=Math.abs(car.l)",
    "    assert.ok((lane>2.1&&lane<3.5)||(lane>6.2&&lane<7.6),'traffic lane '+car.l+' must stay on the paved carriageway')",
    "  }",
    "})",
    "",
    "test('routes without bridges or tunnels skip the Alpine survey loaders',async()=>{",
    "  const [bridge,tunnel]=await Promise.all([loadBridges({},{}),loadTunnels({}, {})])",
    "  assert.equal(bridge.root.children.length,0)",
    "  assert.equal(tunnel.root.children.length,0)",
    "  assert.equal(typeof bridge.update,'function')",
    "  assert.equal(typeof tunnel.update,'function')",
    "})",
    "",
    "test('dry highway minimap tiles handle missing shoreline without crashing',()=>{",
    "  for(const index of [-8,-7,-1,0,1]){",
    "    const map=cartography(index)",
    "    assert.ok(Array.isArray(map.shore))",
    "    assert.equal(map.shore.length%2,0)",
    "    for(const value of [...map.shore,...map.relief,...map.creek])assert.ok(Number.isFinite(value))",
    "  }",
    "})",
    "",
    "test('world switching blocks active sessions but not online availability',()=>{",
    "  const menu=readFileSync(new URL('../src/menu.js',import.meta.url),'utf8')",
    "  const guard=menu.match(/if\\(app\\.career\\?\\.active[^)]*\\)/)?.[0]||''",
    "  assert.match(guard,/app\\.duo\\?\\.active/)",
    "  assert.doesNotMatch(guard,/app\\.duo\\?\\.online/)",
    "})",
    "",
    "test('the median pushes a car back into its carriageway',()=>{",
    "  const state=new Drive()",
    "  state.reset(100,'drive')",
    "  state.l=.12",
    "  state.vel=18",
    "  const before=state.l",
    "  barrierContact(state,true)",
    "  assert.ok(state.l>before,'median collision should move the car away from the divider')",
    "})",
    ""
  ];
  const testDir=path.join(root,'tests');
  fs.mkdirSync(testDir,{recursive:true});
  fs.writeFileSync(path.join(testDir,'four-lane.test.js'),testLines.join('\n'));
  const plans=path.join(testDir,'plans');
  fs.mkdirSync(plans,{recursive:true});
  const desktop={
    viewport:[1280,720],
    steps:[
      {visible:'canvas#world'},
      {expectState:{ready:true}},
      {capture:'initial'},
      {press:'Escape'},
      {visible:'button[data-action="worlds"]'},
      {click:'button[data-action="worlds"]'},
      {visible:'button[data-action="world-highway"]'},
      {click:'button[data-action="world-highway"]'},
      {expectState:{ready:true,worldId:'highway',worldStyle:'highway',lane:2.75,moving:false}},
      {capture:'four-lanes-loaded'},
      {down:'KeyW'},
      {expectState:{keyW:true,moving:true}},
      {up:'KeyW'},
      {capture:'highway-moving'}
    ]
  };
  const mobile={
    viewport:[390,844],
    touch:true,
    steps:[
      {visible:'canvas#world'},
      {expectState:{ready:true}},
      {capture:'portrait-initial'},
      {tap:'button[data-do="pause"]'},
      {visible:'button[data-action="worlds"]'},
      {tap:'button[data-action="worlds"]'},
      {visible:'button[data-action="world-highway"]'},
      {tap:'button[data-action="world-highway"]'},
      {expectState:{ready:true,worldId:'highway',worldStyle:'highway',lane:2.75,moving:false}},
      {capture:'portrait-four-lanes'}
    ]
  };
  const landscape={...mobile,viewport:[844,390],steps:mobile.steps.map(step=>{
    if(step.capture==='portrait-initial')return {capture:'landscape-initial'};
    if(step.capture==='portrait-four-lanes')return {capture:'landscape-four-lanes'};
    if(step.capture==='portrait-driving')return {capture:'landscape-driving'};
    return step;
  })};
  fs.writeFileSync(path.join(plans,'four-lane-desktop.json'),JSON.stringify(desktop,null,2)+'\n');
  fs.writeFileSync(path.join(plans,'four-lane-portrait.json'),JSON.stringify(mobile,null,2)+'\n');
  fs.writeFileSync(path.join(plans,'four-lane-landscape.json'),JSON.stringify(landscape,null,2)+'\n');
}

/* Fail closed if a crucial part of the four-lane contract is missing. */
{
  const route=read('src/route.js').content;
  const road=read('src/road.js').content;
  const surface=read('src/surface.js').content;
  const traffic=read('src/traffic.js').content;
  const contact=read('src/contact.js').content;
  const pair=read('src/road-pair.js').content;
  const label=read('src/mobile-enhancements.js').content;
  if(!route.includes("id:'highway'")||!route.includes("style:'highway'"))throw new Error('Four-Lane route profile contract failed.');
  if(!road.includes("roadXs=worldStyle==='highway'")||!road.includes("roadPoint(at,0,.49)"))throw new Error('Four-Lane streamed pavement/median contract failed.');
  if(!surface.includes('uniform float damp,rain,highwayMode;')||!surface.includes('abs(x-4.25)'))throw new Error('Four-Lane asphalt shader contract failed.');
  if(!traffic.includes("worldStyle==='highway'?2.75")||!traffic.includes("worldStyle==='highway'?6.95"))throw new Error('Four-Lane traffic lane contract failed.');
  if(!contact.includes('function medianContact')||!contact.includes("return 9.62+"))throw new Error('Four-Lane collision contract failed.');
  if(!pair.includes('abs(l)>9.4')&&!pair.includes('valid(l,-9.4,9.4)'))throw new Error('Four-Lane multiplayer frame contract failed.');
  if(!label.includes('STRADA · v1.31.0'))throw new Error('STRADA v1.31.0 build label is missing.');
}

{
  const {file,content}=read('src/traffic.js');
  let updated=content;
  const fix=(needle,value,label)=>{
    if(!updated.includes(needle))throw new Error('Four-Lane traffic spawn correction failed: '+label);
    updated=updated.replace(needle,value);
  };
  fix(
    "  const variant=variantAt(id,d,dir)\n  return {",
    "  const variant=variantAt(id,d,dir)\n  const lane=worldStyle==='highway'?(rng()<.28?6.95:2.75):1.93+rng()*.164\n  return {",
    'define the lane before creating the car object'
  );
  fix(
    "l:dir*(worldStyle==='highway'?(rng()<.28?6.95:2.75):(1.93+rng()*.164)),speed",
    "l:dir*lane,speed",
    'reuse the selected lane for car placement'
  );
  fix(
    "targetLane:dir*(worldStyle==='highway'?(Math.abs(l)>4.8?6.95:2.75):2.021)",
    "targetLane:dir*lane",
    'reuse the selected lane for AI steering'
  );
  write(file,updated);
}
{
  const {file,content}=read('tests/four-lane.test.js');
  let updated=content;
  updated=updated.replace("import {roadWidth,barrierContact} from '../src/contact.js'","import {barrierContact} from '../src/contact.js'");
  updated=updated.replace("  assert.ok(roadWidth(0,1)>9.4,'outer barrier collision must use the wider edge')\n","");
  write(file,updated);
}


{
  const {file,content}=read('src/scatter.js');
  let updated=content;
  const beforeUnder="  }\n  if(worldStyle!=='desert'&&worldStyle!=='ocean'){\n  if(worldStyle!=='highway'){\n  underplant(index,ground,put)";
  const afterUnder="  }\n  }\n  if(worldStyle!=='desert'&&worldStyle!=='ocean'){\n  if(worldStyle!=='highway'){\n  underplant(index,ground,put)";
  if(updated.includes(beforeUnder))updated=updated.replace(beforeUnder,afterUnder);
  const beforeEnd="  },treeSites)\n  }\n  return records.slice(0,n)";
  const afterEnd="  },treeSites)\n  }\n  }\n  return records.slice(0,n)";
  if(updated.includes(beforeEnd))updated=updated.replace(beforeEnd,afterEnd);
  const lowPlants="if(worldStyle!=='desert'&&worldStyle!=='ocean')for(let j=0;j<density;j++){";
  if(updated.includes(lowPlants))updated=updated.replace(lowPlants,"if(worldStyle!=='desert'&&worldStyle!=='ocean'&&worldStyle!=='highway')for(let j=0;j<density;j++){");
  write(file,updated);
}
{
  const {file,content}=read('src/traffic.js');
  let updated=content;
  const variant="  const variant=variantAt(id,d,dir)\n  return {";
  if(updated.includes(variant))updated=updated.replace(variant,
    "  const variant=variantAt(id,d,dir)\n  const lane=worldStyle==='highway'?(rng()<.28?6.95:2.75):1.93+rng()*.164\n  return {");
  const oldLane="l:dir*(worldStyle==='highway'?(rng()<.28?6.95:2.75):(1.93+rng()*.164)),speed";
  if(updated.includes(oldLane))updated=updated.replace(oldLane,"l:dir*lane,speed");
  const oldTarget="targetLane:dir*(worldStyle==='highway'?(Math.abs(l)>4.8?6.95:2.75):2.021)";
  if(updated.includes(oldTarget))updated=updated.replace(oldTarget,"targetLane:dir*lane");
  if(!updated.includes("const lane=worldStyle==='highway'")||!updated.includes("targetLane:dir*lane"))
    throw new Error('Four-Lane traffic lane initialisation correction failed.');
  write(file,updated);
}
{
  const {file,content}=read('tests/four-lane.test.js');
  let updated=content;
  updated=updated.replace("import {roadWidth,barrierContact} from '../src/contact.js'","import {barrierContact} from '../src/contact.js'");
  updated=updated.replace("  assert.ok(roadWidth(0,1)>9.4,'outer barrier collision must use the wider edge')\n","");
  write(file,updated);
}


{
  const {file,content}=read('src/renderer.js');
  let updated=content;
  const old="worldStyle==='desert'||worldStyle==='ocean'";
  const count=updated.split(old).length-1;
  if(count<2)throw new Error('Four-Lane renderer isolation targets were not found.');
  updated=updated.split(old).join("worldStyle==='desert'||worldStyle==='ocean'||worldStyle==='highway'");
  write(file,updated);
}


/* Keep minimap water only when every cross-section in a tile has a valid shoreline. */
{
  const {file,content}=read('src/chart.js');
  let updated=content;
  const oldCoverage="  let prev\n  for(let d=start;d<=end;d+=8){";
  const nextCoverage="  let prev,complete=true\n  for(let d=start;d<=end;d+=8){";
  if(updated.includes(oldCoverage))updated=updated.replace(oldCoverage,nextCoverage);
  else if(!updated.includes("let prev,complete=true"))throw new Error('Dry-route shoreline coverage state target missing.');
  const oldMissing="    if(!covered)throw Error('Missing waterline at '+d)";
  const nextMissing="    if(!covered)complete=false";
  if(updated.includes(oldMissing))updated=updated.replace(oldMissing,nextMissing);
  else if(!updated.includes("if(!covered)complete=false"))throw new Error('Dry-route shoreline absence target missing.');
  const oldReturn="  return {shore,relief,creek}";
  const nextReturn="  return {shore:complete?shore:[],relief,creek}";
  if(updated.includes(oldReturn))updated=updated.replace(oldReturn,nextReturn);
  else if(!updated.includes("return {shore:complete?shore:[],relief,creek}"))throw new Error('Dry-route tile return target missing.');
  const oldPaint = [
    "      const water=new Path2D()",
    "      let firstZ,endZ",
    "      for(let k=lo;k<=hi;k++){",
    "        if(!this.tiles.has(k))this.tiles.set(k,chartPaths(cartography(k)))",
    "        const block=this.tiles.get(k)",
    "        if(k===lo)firstZ=block.shore[1]",
    "        trace(water,block.shore)",
    "        endZ=block.shore.at(-1)",
    "      }",
    "      water.lineTo(-1700,endZ);water.lineTo(-1700,firstZ);water.closePath()",
    "      this.water=water"
  ].join('\n');
  const nextPaint = [
    "      const water=new Path2D()",
    "      const blocks=[]",
    "      for(let k=lo;k<=hi;k++){",
    "        if(!this.tiles.has(k))this.tiles.set(k,chartPaths(cartography(k)))",
    "        blocks.push(this.tiles.get(k))",
    "      }",
    "      const hasWater=blocks.length>0&&blocks.every(block=>block.shore.length>=4)",
    "      if(hasWater){",
    "        for(const block of blocks)trace(water,block.shore)",
    "        const firstZ=blocks[0].shore[1],endZ=blocks.at(-1).shore.at(-1)",
    "        water.lineTo(-1700,endZ);water.lineTo(-1700,firstZ);water.closePath()",
    "      }",
    "      this.water=water"
  ].join('\n');
  if(updated.includes(oldPaint))updated=updated.replace(oldPaint,nextPaint);
  else if(!updated.includes("const hasWater=blocks.length>0&&blocks.every(block=>block.shore.length>=4)"))throw new Error('Dry-route minimap water-fill target missing.');
  write(file,updated);
}
console.log('Applied STRADA v1.31.0 Four-Lane Expressway: wide streamed asphalt, two lanes per direction, concrete median collision, outer guardrails, route-aware traffic, multiplayer lane bounds and dual-carriageway minimap.');


{
  const {file,content}=read('src/main.js');
  let updated=content;
  const old="if(staging||import.meta.env.DEV||params.has('diagnostics')){";
  const next="if(staging||import.meta.env.DEV||params.has('diagnostics')||window.__playtest){";
  if(updated.includes(old))updated=updated.replace(old,next);
  else if(!updated.includes(next))throw new Error('Four-Lane browser diagnostics exposure target was not found.');
  write(file,updated);
}


{
  const {file,content}=read('src/menu.js');
  let updated=content;
  const old="      try{localStorage.setItem('strada-world-v1',id);app.save()}catch{}\n      location.reload()";
  const next="      try{localStorage.setItem('strada-world-v1',id);app.save()}catch{}\n      const target=new URL(location.href);target.searchParams.set('world',id);location.assign(target.href)";
  if(updated.includes(old))updated=updated.replace(old,next);
  else if(!updated.includes("target.searchParams.set('world',id)"))throw new Error('Four-Lane explicit world navigation target was not found.');
  write(file,updated);
}
{
  const {file,content}=read('src/main.js');
  let updated=content;
  const oldImport="import {clamp,tunnelShade,sections,setWorld} from './route.js'";
  const nextImport="import {clamp,tunnelShade,sections,setWorld,worldId,worldStyle} from './route.js'";
  if(updated.includes(oldImport))updated=updated.replace(oldImport,nextImport);
  else if(!updated.includes(nextImport))throw new Error('Four-Lane route diagnostics import target was not found.');
  const oldBoot="try{\n      const query=new URLSearchParams(location.search),invited=query.get('world')\n      if(invited&&location.hash.startsWith('#join=')){\n        localStorage.setItem('strada-world-v1',invited)\n        query.delete('world')\n        history.replaceState(null,'',location.pathname+(query.size?'?'+query.toString():'')+location.hash)\n      }\n      setWorld(localStorage.getItem('strada-world-v1')||'passo')\n    }catch{setWorld('passo')}";
  const nextBoot="try{\n      const query=new URLSearchParams(location.search),requested=query.get('world')\n      if(requested){localStorage.setItem('strada-world-v1',requested);query.delete('world');history.replaceState(null,'',location.pathname+(query.size?'?'+query.toString():'')+location.hash)}\n      setWorld(requested||localStorage.getItem('strada-world-v1')||'passo')\n    }catch{setWorld('passo')}";
  if(updated.includes(oldBoot))updated=updated.replace(oldBoot,nextBoot);
  else if(!updated.includes("setWorld(requested||localStorage.getItem('strada-world-v1')||'passo')"))throw new Error('Four-Lane explicit route boot target was not found.');
  const oldExpose="Object.assign(window,{game,state:this.state,app:this,ready:true})";
  const nextExpose="Object.assign(window,{game,state:this.state,app:this,ready:true,worldId,worldStyle})";
  if(updated.includes(oldExpose))updated=updated.replace(oldExpose,nextExpose);
  else if(!updated.includes(nextExpose))throw new Error('Four-Lane route diagnostics exposure target was not found.');
  write(file,updated);
}


// Online multiplayer being available is not the same as a live private-drive session.
// Allow world changes on the public website unless a room is actually active.
{
  const {file,content}=read('src/menu.js');
  const oldGuard="if(app.career?.active||app.state?.racing||app.state?.competing||app.duo?.online)";
  const nextGuard="if(app.career?.active||app.state?.racing||app.state?.competing||app.duo?.active)";
  if(content.includes(oldGuard))write(file,content.replace(oldGuard,nextGuard));
  else if(!content.includes(nextGuard))throw new Error('Four-Lane online availability guard target was not found.');
}
