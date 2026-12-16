import {worldId,worldName} from './route.js';

const medalName=['NO MEDAL','BRONZE','SILVER','GOLD'];
const rewardCredits=[0,300,600,1000];
const rewardXp=[0,120,250,450];
const number=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
const formatTime=value=>{
  const time=Math.max(0,number(value));
  const minutes=Math.floor(time/60);
  const seconds=(time-minutes*60).toFixed(1).padStart(4,'0');
  return minutes+':'+seconds;
};

export class RushMode {
  constructor(app){
    this.app=app;
    this.active=false;
    this.starting=false;
    this.finishedRun=false;
    this.result=null;
    this.score=0;
    this.combo=1;
    this.bestCombo=1;
    this.passes=0;
    this.nearMisses=0;
    this.collisions=0;
    this.recoveries=0;
    this.lastPassTime=-Infinity;
    this.lastHud=0;
    this.records=this.load();
    this.hud=this.mountHud();
  }
  get storageKey(){return 'strada-rush-hour-v1:'+worldId}
  load(){
    try{
      const raw=JSON.parse(localStorage.getItem(this.storageKey)||'{}');
      return {
        bestScore:Math.max(0,Math.floor(number(raw.bestScore))),
        bestTime:Math.max(0,number(raw.bestTime)),
        medal:clamp(Math.floor(number(raw.medal)),0,3),
        bestCombo:clamp(Math.floor(number(raw.bestCombo,1)),1,20),
        runs:Math.max(0,Math.floor(number(raw.runs)))
      };
    }catch{
      return {bestScore:0,bestTime:0,medal:0,bestCombo:1,runs:0};
    }
  }
  save(){
    try{localStorage.setItem(this.storageKey,JSON.stringify(this.records))}catch{}
  }
  mountHud(){
    const style=document.createElement('style');
    style.textContent=`
      #strada-rush-hud{position:fixed;z-index:12;top:calc(env(safe-area-inset-top,0px) + 8px);left:50%;
        transform:translateX(-50%);display:none;align-items:center;gap:12px;pointer-events:none;
        padding:7px 11px;border:1px solid #e5b95766;border-radius:7px;
        background:linear-gradient(110deg,#0b1117ed,#121a20d9);box-shadow:0 5px 18px #0006;
        color:#f5f1e8;font:600 10px/1.1 system-ui,-apple-system,sans-serif;letter-spacing:.07em;
        white-space:nowrap;backdrop-filter:blur(7px)}
      #strada-rush-hud .rush-label{color:#e8bd62;font-size:9px;letter-spacing:.15em}
      #strada-rush-hud .rush-time{font-variant-numeric:tabular-nums;font-size:14px}
      #strada-rush-hud .rush-score{color:#fff;font-variant-numeric:tabular-nums}
      #strada-rush-hud .rush-combo{color:#ffc85c}
      @media(max-width:520px){#strada-rush-hud{gap:8px;padding:6px 8px;font-size:9px}}
    `;
    const hud=document.createElement('div');
    hud.id='strada-rush-hud';
    hud.innerHTML='<span class="rush-label">RUSH HOUR</span><b class="rush-time" id="rush-time">00:00.0</b><span class="rush-score" id="rush-score">0 PTS</span><span class="rush-combo" id="rush-combo">x1</span>';
    document.head.append(style);
    document.body.append(hud);
    return hud;
  }
  summary(){return {...this.records}}
  current(){
    return {
      score:this.score,combo:this.combo,bestCombo:this.bestCombo,
      passes:this.passes,nearMisses:this.nearMisses,
      collisions:this.collisions,recoveries:this.recoveries,
      time:number(this.app.state?.timing)
    };
  }
  start(){
    const s=this.app.state;
    if(s.pair||s.racing||s.competing||this.app.career?.active){
      this.app.hud.toast('Finish your current event or private drive first.',2.5);
      return false;
    }
    this.active=true;
    this.starting=true;
    this.finishedRun=false;
    this.result=null;
    this.score=0;
    this.combo=1;
    this.bestCombo=1;
    this.passes=0;
    this.nearMisses=0;
    this.collisions=0;
    this.recoveries=0;
    this.lastPassTime=-Infinity;
    s.rushMode=true;
    this.app.restart(0,'drive');
    this.starting=false;
    this.app.hud.toast('RUSH HOUR · HEAVIER TWO-WAY TRAFFIC · 24 KM',3.5);
    return true;
  }
  beforeRestart(){
    if(!this.active||this.starting)return;
    this.active=false;
    this.finishedRun=false;
    this.result=null;
    if(this.app.state)this.app.state.rushMode=false;
  }
  abort(){
    if(!this.active)return;
    const distance=this.app.state.d;
    this.active=false;
    this.finishedRun=false;
    this.result=null;
    this.app.state.rushMode=false;
    this.app.restart(distance,'drive');
    this.app.hud.toast('Rush Hour challenge cancelled.',2.5);
  }
  exitToFreeDrive(){
    this.active=false;
    this.finishedRun=false;
    this.result=null;
    this.app.state.rushMode=false;
    this.app.restart(0,'drive');
  }
  event(type,data){
    if(!this.active)return false;
    const s=this.app.state;
    if(type==='pass'){
      this.passes++;
      this.combo=s.time-this.lastPassTime<=11?Math.min(5,this.combo+1):1;
      this.lastPassTime=s.time;
      this.bestCombo=Math.max(this.bestCombo,this.combo);
      const lateral=number(data,4);
      const near=lateral<=2.55;
      const points=(near?520:320)*this.combo;
      this.score=Math.min(999999,this.score+points);
      if(near)this.nearMisses++;
      if(this.passes%5===0)this.app.hud.toast('RUSH STREAK · '+this.passes+' clean passes · +'+points,1.7);
    }else if(type==='impact'){
      this.collisions++;
      this.score=Math.max(0,this.score-650);
      this.combo=1;
      this.lastPassTime=-Infinity;
      this.app.hud.toast('RUSH PENALTY · collision −650',1.7);
    }else if(type==='recover'){
      this.recoveries++;
      this.score=Math.max(0,this.score-1200);
      this.combo=1;
      this.lastPassTime=-Infinity;
    }else if(type==='finish'){
      this.complete();
      return true;
    }
    return false;
  }
  complete(){
    const s=this.app.state;
    const time=number(s.timing);
    const timeBonus=time<=750?3000:time<=900?1500:0;
    const total=this.score+timeBonus;
    const medal=total>=30000?3:total>=17000?2:total>=7500?1:0;
    const oldMedal=this.records.medal;
    const newRecord=total>this.records.bestScore;
    const reward=medal>oldMedal?rewardCredits[medal]-rewardCredits[oldMedal]:0;
    const xp=medal>oldMedal?rewardXp[medal]-rewardXp[oldMedal]:0;
    if(reward&&this.app.career){
      const career=this.app.career;
      career.data.credits=Math.min(999999,career.data.credits+reward);
      career.data.xp=Math.min(999999,career.data.xp+xp);
      career.save();
    }
    this.records.runs++;
    this.records.bestScore=Math.max(this.records.bestScore,total);
    this.records.bestTime=this.records.bestTime?Math.min(this.records.bestTime,time):time;
    this.records.medal=Math.max(this.records.medal,medal);
    this.records.bestCombo=Math.max(this.records.bestCombo,this.bestCombo);
    this.save();
    this.result={
      score:total,rawScore:this.score,time,timeBonus,medal,
      medalName:medalName[medal],reward,xp,
      passes:this.passes,nearMisses:this.nearMisses,
      collisions:this.collisions,recoveries:this.recoveries,
      bestCombo:this.bestCombo,newRecord
    };
    this.app.online?.submitRush(this.result);
    this.active=false;
    this.finishedRun=true;
    s.rushMode=false;
  }
  update(state,now){
    const visible=this.active&&!this.app.menu?.page&&!state.finished;
    this.hud.style.display=visible?'flex':'none';
    if(!visible||now-this.lastHud<180)return;
    this.lastHud=now;
    const time=formatTime(state.timing);
    const timeNode=this.hud.querySelector('#rush-time');
    const scoreNode=this.hud.querySelector('#rush-score');
    const comboNode=this.hud.querySelector('#rush-combo');
    if(timeNode&&timeNode.textContent!==time)timeNode.textContent=time;
    const score=Math.floor(this.score).toLocaleString()+' PTS';
    if(scoreNode&&scoreNode.textContent!==score)scoreNode.textContent=score;
    const combo='x'+this.combo;
    if(comboNode&&comboNode.textContent!==combo)comboNode.textContent=combo;
  }
}
