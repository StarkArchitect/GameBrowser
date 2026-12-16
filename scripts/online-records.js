import {worldId} from './route.js';

const profileKey='strada-online-driver-v1';
const modes=['trial','sprint','rush'];
const cleanName=value=>String(value||'').replace(/[^A-Za-z0-9 _.-]/g,'').trim().slice(0,16);
const makeId=()=>{
  try{return crypto.randomUUID().toLowerCase()}catch{
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
    return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
};
const formatTime=value=>{
  const n=Math.max(0,Number(value)||0);
  const minutes=Math.floor(n/60);
  return minutes+':'+(n-minutes*60).toFixed(2).padStart(5,'0');
};

export class OnlineRecords {
  constructor(app){
    this.app=app;
    this.endpoint=(import.meta.env.VITE_STRADA_API_URL||'').replace(/\/api\/drive\/?$/,'/api/leaderboard');
    this.mode='trial';
    this.sector=0;
    this.loading=false;
    this.entries=[];
    this.mine=null;
    this.total=0;
    this.error='';
    this.profile=this.loadProfile();
    this.saveProfile();
    const style=document.createElement('style');
    style.textContent='#strada-online-name{display:block;width:100%;min-height:46px;box-sizing:border-box;padding:11px 13px;margin:0 0 10px;border:1px solid #ffffff35;border-radius:7px;background:#101820;color:#fff;font:600 16px system-ui;letter-spacing:.04em}#strada-online-name:focus{outline:2px solid #e8bd62;outline-offset:2px}';
    document.head.append(style);
    this.app.menu.root.addEventListener('change',event=>{
      if(event.target?.id==='strada-online-name')this.setName(event.target.value);
    });
  }
  loadProfile(){
    try{
      const raw=JSON.parse(localStorage.getItem(profileKey)||'{}');
      return {
        id:/^[a-f0-9-]{36}$/.test(raw.id||'')?raw.id:makeId(),
        name:cleanName(raw.name)||('Driver-'+Math.random().toString(36).slice(2,6).toUpperCase())
      };
    }catch{
      return {id:makeId(),name:'Driver-'+Math.random().toString(36).slice(2,6).toUpperCase()};
    }
  }
  saveProfile(){
    try{localStorage.setItem(profileKey,JSON.stringify(this.profile))}catch{}
  }
  setName(value){
    const name=cleanName(value);
    if(name.length<2){
      this.app.hud.toast('Driver name must have at least 2 characters.',2.4);
      return false;
    }
    this.profile.name=name;
    this.saveProfile();
    this.app.hud.toast('Driver name saved.',1.8);
    if(this.app.menu.page==='online')this.refresh();
    return true;
  }
  selectMode(mode){
    if(!modes.includes(mode))return;
    this.mode=mode;
    this.app.menu.build();
    this.refresh();
  }
  selectSector(step){
    this.sector=(this.sector+6+(step>0?1:-1))%6;
    this.app.menu.build();
    this.refresh();
  }
  getQuery(){
    const params=new URLSearchParams({
      mode:this.mode,world:worldId,playerId:this.profile.id
    });
    if(this.mode==='sprint')params.set('sector',String(this.sector));
    return params.toString();
  }
  async refresh(){
    if(!this.endpoint){
      this.error='Online service is not configured in this build.';
      this.render();
      return;
    }
    this.loading=true;
    this.error='';
    this.render();
    try{
      const response=await fetch(this.endpoint+'?'+this.getQuery(),{
        method:'GET',credentials:'omit',cache:'no-store'
      });
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||'network');
      this.entries=Array.isArray(data.entries)?data.entries:[];
      this.mine=data.mine||null;
      this.total=Number(data.total)||0;
    }catch{
      this.error='Could not load global records. Check your connection and try again.';
    }finally{
      this.loading=false;
      this.render();
    }
  }
  render(){
    if(this.app.menu.page==='online')this.app.menu.build();
  }
  async submit(mode,{score=0,time=0,sector=-1}={}){
    if(!this.endpoint||!modes.includes(mode)||!Number.isFinite(time)||time<=0)return false;
    const payload={
      mode,world:worldId,sector:mode==='sprint'?sector:-1,
      playerId:this.profile.id,name:this.profile.name,
      score:Math.max(0,Math.floor(Number(score)||0)),
      time:Number(Number(time).toFixed(3))
    };
    try{
      const response=await fetch(this.endpoint,{
        method:'POST',credentials:'omit',cache:'no-store',
        headers:{'content-type':'application/json'},
        body:JSON.stringify(payload),keepalive:true
      });
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||'network');
      if(data.accepted){
        this.app.hud.toast('GLOBAL RECORD UPDATED · '+this.profile.name,2.5);
      }
      if(this.app.menu.page==='online'&&this.mode===mode&&(mode!=='sprint'||this.sector===sector))this.refresh();
      return !!data.accepted;
    }catch{
      if(this.app.menu.page==='online'){
        this.error='Record submission failed. You can retry from the leaderboard.';
        this.render();
      }
      return false;
    }
  }
  submitRush(result){
    return this.submit('rush',{score:result?.score,time:result?.time});
  }
  submitTrial(time){
    return this.submit('trial',{time});
  }
  submitSprint(sector,time){
    return this.submit('sprint',{sector,time});
  }
  view(){
    return {
      mode:this.mode,sector:this.sector,loading:this.loading,
      entries:this.entries,mine:this.mine,total:this.total,error:this.error,
      name:this.profile.name,world:worldId
    };
  }
}
