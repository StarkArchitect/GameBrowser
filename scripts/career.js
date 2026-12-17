import {lineup} from './motor.js';
import {setup} from './chassis.js';
import {worldId} from './route.js';

export const sprintEvents = [
  {name:'Lakeside Sprint',section:'Lago di Sera',start:0,end:4000,gold:210,silver:255},
  {name:'Forest Sprint',section:'Bosco Verde',start:4000,end:8000,gold:220,silver:265},
  {name:'Village Sprint',section:'San Luca',start:8000,end:12000,gold:230,silver:275},
  {name:'Valley Sprint',section:'Val di Rocca',start:12000,end:16000,gold:240,silver:285},
  {name:'Summit Sprint',section:'Passo delle Aquile',start:16000,end:20000,gold:245,silver:290},
  {name:'Coastal Sprint',section:'Costa d’Oro',start:20000,end:24000,gold:225,silver:270}
];

export const careerMissions = [
  {id:'first-road',name:'First Road',route:'Lago di Sera → Bosco Verde',start:0,end:4000,goal:'Complete the opening 4 km; at most one recovery is allowed.',maxRecoveries:1,reward:250,xp:120},
  {id:'traffic-flow',name:'Traffic Flow',route:'Bosco Verde → San Luca',start:4000,end:8000,goal:'Complete the 4 km sector and overtake at least 3 cars.',minPasses:3,maxRecoveries:1,reward:350,xp:180},
  {id:'rain-line',name:'Rain Line',route:'San Luca → Val di Rocca',start:8000,end:12000,goal:'Cover the sector in heavy rain. One recovery is allowed.',weather:2,maxRecoveries:1,reward:420,xp:220},
  {id:'summit-run',name:'Summit Run',route:'Val di Rocca → Passo delle Aquile',start:12000,end:16000,goal:'Reach 100 km/h at least once and finish the climb.',minPeak:100,maxRecoveries:1,reward:500,xp:260},
  {id:'coast-drive',name:'Coast Drive',route:'Passo delle Aquile → Costa d’Oro',start:16000,end:20000,goal:'Complete the coastal sector and overtake 2 cars.',minPasses:2,maxRecoveries:1,reward:600,xp:320},
  {id:'club-cup',name:'Club Cup',route:'Lago di Sera → Punta Stella',mode:'race',start:0,end:24000,goal:'Finish the road race on the podium.',reward:1000,xp:600}
];

const parts = {
  engine:{label:'Engine',effects:['+8% power','+16% power','+24% power'],cost:[150,275,425]},
  tyres:{label:'Tyres',effects:['+4% grip','+8% grip','+12% grip'],cost:[120,225,375]},
  weight:{label:'Weight reduction',effects:['−2.5% mass','−5% mass','−7.5% mass'],cost:[160,280,440]},
  gearbox:{label:'Gearbox',effects:['+2.5% top speed','+5% top speed','+7.5% top speed'],cost:[140,250,400]}
};
const emptyUpgrades=()=>({engine:0,tyres:0,weight:0,gearbox:0});
const storeKey='strada-career-v1';
const finite=(v,lo,hi)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,Math.round(v))):lo;

export class Career {
  constructor(app){
    this.app=app;
    this.active=null;
    this.previousWeather=null;
    this.starting=false;
    this.lastResult=null;
    this.data=this.load();
    this.applyToState();
  }
  load(){
    try{
      const raw=JSON.parse(localStorage.getItem(storeKey)||'{}');
      const upgrades={};
      for(let i=0;i<lineup.length;i++){
        const u=raw.upgrades?.[i]||{};
        upgrades[i]={
          engine:finite(u.engine,0,3),tyres:finite(u.tyres,0,3),
          weight:finite(u.weight,0,3),gearbox:finite(u.gearbox,0,3)
        };
      }
      const handling={},compounds={},engineering={};
      const setting=value=>Number.isInteger(value)&&value>=0&&value<=4?value:2;
      for(let i=0;i<lineup.length;i++){
        const value=raw.handling?.[i];
        handling[i]=Number.isInteger(value)&&value>=0&&value<=2?value:1;
        const compound=raw.compounds?.[i];
        compounds[i]=Number.isInteger(compound)&&compound>=0&&compound<=3?compound:1;
        const e=raw.engineering?.[i]||{};
        engineering[i]={finalDrive:setting(e.finalDrive),brakeBias:setting(e.brakeBias),steeringResponse:setting(e.steeringResponse)};
      }
      const savedWorldSprints=Array.isArray(raw.sprintsByWorld?.[worldId])?raw.sprintsByWorld[worldId]:(worldId==='passo'&&Array.isArray(raw.sprints)?raw.sprints:[]);
      return {
        credits:finite(raw.credits,0,999999),
        xp:finite(raw.xp,0,999999),
        completed:Array.isArray(raw.completed)?[...new Set(raw.completed.filter(n=>Number.isInteger(n)&&n>=0&&n<careerMissions.length))]:[],
        upgrades,
        handling,
        compounds,
        engineering,
        sprints:Array.from({length:sprintEvents.length},(_,i)=>({best:finite(savedWorldSprints[i]?.best,0,99999),medals:finite(savedWorldSprints[i]?.medals,0,3),cleared:!!savedWorldSprints[i]?.cleared})),
        sprintsByWorld:raw.sprintsByWorld&&typeof raw.sprintsByWorld==='object'?raw.sprintsByWorld:{}
      };
    }catch{
      return {credits:0,xp:0,completed:[],upgrades:Object.fromEntries(lineup.map((_,i)=>[i,emptyUpgrades()])),handling:Object.fromEntries(lineup.map((_,i)=>[i,1])),compounds:Object.fromEntries(lineup.map((_,i)=>[i,1])),engineering:Object.fromEntries(lineup.map((_,i)=>[i,{finalDrive:2,brakeBias:2,steeringResponse:2}])),sprints:Array.from({length:sprintEvents.length},()=>({best:0,medals:0,cleared:false}))};
    }
  }
  save(){
    try{
      this.data.sprintsByWorld=this.data.sprintsByWorld||{};
      this.data.sprintsByWorld[worldId]=this.data.sprints;
      localStorage.setItem(storeKey,JSON.stringify(this.data))
    }catch{}
  }
  level(){return 1+Math.floor(Math.sqrt(this.data.xp/250))}
  upgrades(car=this.app.state.carId){return this.data.upgrades[car]||emptyUpgrades()}
  applyToState(){
    if(!this.app.state)return;
    const car=this.app.state.carId;
    this.app.state.tuning={...this.upgrades(car)};
    this.app.state.handling=this.handlingPreset(car);
    this.app.state.tyreCompound=this.compound(car);
    const e=this.engineeringSetup(car);
    this.app.state.engineering={finalDrive:[.92,.96,1,1.04,1.08][e.finalDrive],brakeBias:[-.02,-.01,0,.01,.02][e.brakeBias],steeringResponse:[.94,.97,1,1.03,1.06][e.steeringResponse]};
  }
  engineeringSetup(car=this.app.state.carId){
    const value=this.data.engineering?.[car]||{};
    const safe=v=>Number.isInteger(v)&&v>=0&&v<=4?v:2;
    return {finalDrive:safe(value.finalDrive),brakeBias:safe(value.brakeBias),steeringResponse:safe(value.steeringResponse)};
  }
  engineeringLockReason(){
    const s=this.app.state;
    if(this.active)return 'Finish or abandon the active career mission before changing race engineering.';
    if(s.racing||s.competing)return 'Race engineering is locked during races and timed events.';
    if(s.pair)return 'Race engineering cannot be changed during a Private Drive.';
    if(this.app.rush?.active)return 'Finish the Rush Hour challenge before changing race engineering.';
    if(Math.abs(s.vel)>.35)return 'Bring the car to a complete stop before changing race engineering.';
    return '';
  }
  setEngineering(field,step=1){
    const fields=['finalDrive','brakeBias','steeringResponse'];
    if(!fields.includes(field))return {ok:false,reason:'Unknown race-engineering control.'};
    const locked=this.engineeringLockReason();
    if(locked)return {ok:false,reason:locked};
    const car=this.app.state.carId;
    const current=this.engineeringSetup(car);
    current[field]=(current[field]+(step<0?-1:1)+5)%5;
    this.data.engineering=this.data.engineering||Object.fromEntries(lineup.map((_,i)=>[i,{finalDrive:2,brakeBias:2,steeringResponse:2}]));
    this.data.engineering[car]=current;
    this.save();this.applyToState();this.app.invalidate();
    const names={finalDrive:['Long +8%','Long +4%','Factory','Short +4%','Short +8%'],brakeBias:['2% rearward','1% rearward','Factory','1% frontward','2% frontward'],steeringResponse:['−6%','−3%','Factory','+3%','+6%']};
    return {ok:true,reason:names[field][current[field]]+' '+(field==='finalDrive'?'final drive':field==='brakeBias'?'brake bias':'steering response')+' applied to '+lineup[car].name+'.'};
  }
  setEngineeringPreset(name){
    const presets={factory:{finalDrive:2,brakeBias:2,steeringResponse:2},sprint:{finalDrive:3,brakeBias:2,steeringResponse:3},mountain:{finalDrive:4,brakeBias:1,steeringResponse:4},highSpeed:{finalDrive:0,brakeBias:3,steeringResponse:1}};
    const preset=presets[name];
    if(!preset)return {ok:false,reason:'Unknown race-engineering preset.'};
    const locked=this.engineeringLockReason();
    if(locked)return {ok:false,reason:locked};
    const car=this.app.state.carId;
    this.data.engineering=this.data.engineering||Object.fromEntries(lineup.map((_,i)=>[i,{finalDrive:2,brakeBias:2,steeringResponse:2}]));
    this.data.engineering[car]={...preset};
    this.save();this.applyToState();this.app.invalidate();
    const labels={factory:'Factory baseline',sprint:'Sprint setup',mountain:'Mountain setup',highSpeed:'High-speed setup'};
    return {ok:true,reason:labels[name]+' applied to '+lineup[car].name+'.'};
  }
  compound(car=this.app.state.carId){
    const value=this.data.compounds?.[car];
    return Number.isInteger(value)&&value>=0&&value<=3?value:1;
  }
  setCompound(compound){
    if(!Number.isInteger(compound)||compound<0||compound>3)return {ok:false,reason:'Unknown tyre compound.'};
    if(this.active||this.app.state.racing||this.app.state.competing||this.app.state.pair||this.app.rush?.active)return {ok:false,reason:'Tyre compounds can only be changed in free drive, outside active events or private drives.'};
    const car=this.app.state.carId;
    this.data.compounds=this.data.compounds||Object.fromEntries(lineup.map((_,i)=>[i,1]));
    this.data.compounds[car]=compound;
    this.save();this.applyToState();this.app.invalidate();
    const names=['Road','Sport','Track','Wet'];
    return {ok:true,reason:names[compound]+' compound fitted to '+lineup[car].name+'.'};
  }
  handlingPreset(car=this.app.state.carId){
    const value=this.data.handling?.[car];
    return Number.isInteger(value)&&value>=0&&value<=2?value:1;
  }
  setHandling(preset){
    if(!Number.isInteger(preset)||preset<0||preset>2)return {ok:false,reason:'Unknown chassis setup.'};
    if(this.active)return {ok:false,reason:'Finish or abandon your active career mission before changing chassis setup.'};
    if(this.app.state.competing||this.app.state.racing)return {ok:false,reason:'Chassis setup is locked during races and timed events. Choose it before the start.'};
    const car=this.app.state.carId;
    this.data.handling=this.data.handling||Object.fromEntries(lineup.map((_,i)=>[i,1]));
    this.data.handling[car]=preset;
    this.save();
    this.applyToState();
    this.app.invalidate();
    const names=['Road','Sport','Track'];
    return {ok:true,reason:names[preset]+' chassis setup applied to '+lineup[car].name+'.'};
  }
  isUnlocked(index){return index===0||this.data.completed.includes(index-1)}
  status(index){
    if(this.data.completed.includes(index))return 'COMPLETE';
    if(this.active?.index===index)return 'IN PROGRESS';
    return this.isUnlocked(index)?'AVAILABLE':'LOCKED';
  }
  sprintStatus(index){
    const record=this.data.sprints[index];
    if(!record)return 'LOCKED';
    return record.cleared?(record.medals===3?'GOLD':record.medals===2?'SILVER':'BRONZE'):'AVAILABLE';
  }
  startSprint(index){
    const event=sprintEvents[index];
    if(!event||this.active)return false;
    this.active={type:'sprint',index,mode:'sprint',start:event.start,end:event.end,recoveries:0,peak:0};
    this.lastResult=null;
    this.starting=true;
    this.app.restart(event.start,'sprint');
    this.applyToState();
    this.starting=false;
    this.app.hud.toast('SECTOR SPRINT · '+event.name,3);
    return true;
  }
  finishSprint(){
    if(!this.active||this.active.type!=='sprint')return;
    const active=this.active,event=sprintEvents[active.index],state=this.app.state;
    const time=state.timing;
    const previous=this.data.sprints[active.index];
    const medals=time<=event.gold?3:time<=event.silver?2:1;
    const firstClear=!previous.cleared;
    const oldMedals=previous.medals;
    const medalUpgrade=medals>oldMedals;
    const record=!previous.best||time<previous.best;
    if(record)previous.best=time;
    previous.medals=Math.max(oldMedals,medals);
    previous.cleared=true;
    let reward=0,xp=0;
    if(firstClear){
      reward=100+medals*50;
      xp=80+medals*30;
    }else if(medalUpgrade){
      reward=(medals-oldMedals)*40;
      xp=(medals-oldMedals)*25;
      this.data.credits=Math.min(999999,this.data.credits+reward);
      this.data.xp=Math.min(999999,this.data.xp+xp);
    }
    this.lastResult={
      success:true,type:'sprint',index:active.index,name:event.name,time,medals,reward,xp,
      newRecord:record,medalUpgrade,reason:medals===3?'Gold medal — excellent pace.':medals===2?'Silver medal — strong run.':'Bronze medal — event completed.'
    };
    this.app.online?.submitSprint(active.index,time);
    this.active=null;
    this.save();
  }
  price(part,car=this.app.state.carId){
    const level=this.upgrades(car)[part];
    return level>=3?null:parts[part].cost[level];
  }
  upgrade(part){
    if(!parts[part])return {ok:false,reason:'Unknown upgrade.'};
    if(this.active)return {ok:false,reason:'Finish or abandon your active career mission first.'};
    if(this.app.state.competing||this.app.state.racing)return {ok:false,reason:'Vehicle tuning is available in free drive, not during races or time trials.'};
    const car=this.app.state.carId;
    const level=this.upgrades(car)[part];
    const cost=this.price(part,car);
    if(cost==null)return {ok:false,reason:'This upgrade is already at maximum level.'};
    if(this.data.credits<cost)return {ok:false,reason:'Not enough credits. Complete more career missions.'};
    this.data.credits-=cost;
    this.data.upgrades[car][part]++;
    this.save();
    this.applyToState();
    this.app.state.setRatio?.(true);
    this.app.invalidate();
    return {ok:true,reason:parts[part].label+' upgraded to Stage '+(level+1)+'.'};
  }
  start(index){
    const mission=careerMissions[index];
    if(!mission)return false;
    if(this.active){
      if(this.active.index===index){this.app.menu.close();return true}
      return false;
    }
    if(this.data.completed.includes(index)||!this.isUnlocked(index))return false;
    this.active={
      index,mode:mission.mode||'drive',start:mission.start,end:mission.end,
      passes:0,recoveries:0,peak:0
    };
    this.lastResult=null;
    this.previousWeather=this.app.prefs.weather;
    this.starting=true;
    if(mission.weather!=null&&this.app.prefs.weather!==mission.weather){
      this.app.prefs.weather=mission.weather;
      this.app.applyPrefs();
    }
    this.app.restart(mission.start,mission.mode==='race'?'race':'drive');
    this.applyToState();
    this.starting=false;
    this.app.hud.toast('MISSION · '+mission.name+' — '+mission.goal,4);
    return true;
  }
  restoreWeather(){
    if(this.previousWeather==null)return;
    const old=this.previousWeather;
    this.previousWeather=null;
    if(this.app.prefs.weather!==old){
      this.app.prefs.weather=old;
      this.app.applyPrefs();
    }
  }
  onRestart(){
    if(this.starting||!this.active)return;
    this.active=null;
    this.restoreWeather();
    this.app.hud.toast('Career mission cancelled',2);
  }
  event(type){
    if(!this.active)return;
    if(type==='recover')this.active.recoveries++;
    if(type==='finish'&&this.active.type==='sprint')this.finishSprint();
    if(type==='finish'&&this.active.mode==='race'){
      const place=this.app.state.race?.place||99;
      this.complete(place<=3,place<=3?'Podium finish':'Finish in the top 3 to earn the Club Cup reward.',false);
    }
  }
  tick(state){
    const active=this.active;
    if(!active||active.mode!=='drive'||state.mode!=='drive')return;
    active.peak=Math.max(active.peak,state.kmh||0);
    if(state.d<active.end)return;
    const mission=careerMissions[active.index];
    const passes=state.passes-active.passes;
    let reason='';
    let success=true;
    if(active.recoveries>(mission.maxRecoveries??99)){success=false;reason='Too many recoveries.'}
    else if(passes<(mission.minPasses||0)){success=false;reason='You needed '+mission.minPasses+' overtakes; completed '+passes+'.'}
    else if(active.peak<(mission.minPeak||0)){success=false;reason='Reach at least '+mission.minPeak+' km/h during this sector.'}
    this.complete(success,reason,true);
  }
  complete(success,reason='',showPage=true){
    const active=this.active;
    if(!active)return;
    const mission=careerMissions[active.index];
    if(success){
      if(!this.data.completed.includes(active.index))this.data.completed.push(active.index);
      this.data.credits=Math.min(999999,this.data.credits+mission.reward);
      this.data.xp=Math.min(999999,this.data.xp+mission.xp);
      this.lastResult={success:true,name:mission.name,reward:mission.reward,xp:mission.xp,reason:'Mission complete. New rewards are ready.'};
    }else{
      this.lastResult={success:false,name:mission.name,reward:0,xp:0,reason:reason||'Mission failed. Try again.'};
    }
    this.active=null;
    this.save();
    this.restoreWeather();
    if(showPage)this.app.menu.show('careerFinish');
    else if(success)this.app.hud.toast('Career complete · +'+mission.reward+' credits',3);
    else this.app.hud.toast('Career failed · '+(reason||'Try again'),3);
  }
  abandon(){
    if(!this.active)return;
    this.active=null;
    this.restoreWeather();
    this.app.menu.close();
    this.app.hud.toast('Career mission abandoned',2);
  }
  getPartInfo(part,car=this.app.state.carId){
    const level=this.upgrades(car)[part];
    const next=level<3?parts[part].effects[level]:'MAX LEVEL';
    const cost=this.price(part,car);
    return {label:parts[part].label,level,next,cost};
  }
  vehicleStats(car=this.app.state.carId){
    const u=this.upgrades(car),v=lineup[car];
    return {
      power:Math.round(v.power*(1+.08*u.engine)),
      weight:Math.round(v.weight*(1-.025*u.weight)),
      grip:(v.grip*(1+.04*u.tyres)).toFixed(2),
      speed:Math.round(v.speed*(1+.025*u.gearbox))
    };
  }
}
