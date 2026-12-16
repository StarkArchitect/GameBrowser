import {worldId} from './route.js';

const profileKey='strada-online-driver-v1';
const modes=['trial','sprint','rush'];
const cleanName=value=>String(value||'').normalize('NFKC').replace(/[^A-Za-z0-9 _.-]/g,'').replace(/\s+/g,' ').trim().slice(0,16);
const validCredential=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const makeId=()=>{
  try{return crypto.randomUUID().toLowerCase()}catch{
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
    return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
};
const makeCredential=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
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
    this.nameDraft=this.profile.name;
    this.nameDirty=false;
    this.profileSaved=false;
    this.savingName=false;
    this.profileError='';
    this.deviceCount=0;
    this.devices=[];
    this.devicesLoading=false;
    this.linkCode='';
    this.linkExpiresAt=0;
    this.linkDraft='';
    this.linkBusy=false;
    this.linkingDevice=false;
    this.saveProfile();
    const style=document.createElement('style');
    style.textContent='#strada-online-name{display:block;width:100%;min-height:46px;box-sizing:border-box;padding:11px 13px;margin:0 0 10px;border:1px solid #ffffff35;border-radius:7px;background:#101820;color:#fff;font:600 16px system-ui;letter-spacing:.04em}#strada-online-name:focus{outline:2px solid #e8bd62;outline-offset:2px}';
    document.head.append(style);
    this.app.menu.root.addEventListener('input',event=>{
      if(event.target?.id==='strada-online-name'){
        this.nameDraft=event.target.value;
        this.nameDirty=true;
        this.profileError='';
      }
      if(event.target?.id==='strada-link-code'){
        this.linkDraft=String(event.target.value||'').toUpperCase().replace(/[^A-F0-9-]/g,'').slice(0,39);
      }
    });
  }
  loadProfile(){
    let raw={};
    try{raw=JSON.parse(localStorage.getItem(profileKey)||'{}')}catch{}
    return {
      id:/^[a-f0-9-]{36}$/.test(raw.id||'')?raw.id:makeId(),
      deviceId:/^[a-f0-9-]{36}$/.test(raw.deviceId||'')?raw.deviceId:makeId(),
      credential:validCredential(raw.credential)?raw.credential:makeCredential(),
      name:cleanName(raw.name)||('Driver-'+Math.random().toString(36).slice(2,6).toUpperCase())
    };
  }
  saveProfile(){
    try{localStorage.setItem(profileKey,JSON.stringify(this.profile))}catch{}
  }
  async reserveName(){
    const field=this.app.menu.root.querySelector('#strada-online-name');
    const name=cleanName(field?.value??this.nameDraft);
    if(name.length<2||!/^[A-Za-z0-9][A-Za-z0-9 _.-]{1,15}$/.test(name)){
      this.profileError='Use 2–16 letters, numbers, spaces, dots, hyphens or underscores.';
      this.app.hud.toast(this.profileError,2.8);
      this.render();
      return false;
    }
    if(!this.endpoint){
      this.profileError='The online name service is not configured in this build.';
      this.render();
      return false;
    }
    this.nameDraft=name;
    this.nameDirty=true;
    this.savingName=true;
    this.profileError='Checking callsign availability…';
    this.render();
    let reserved=false;
    try{
      const response=await fetch(this.endpoint,{
        method:'POST',credentials:'omit',cache:'no-store',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({action:'profile',playerId:this.profile.id,deviceId:this.profile.deviceId,credential:this.profile.credential,name})
      });
      const data=await response.json();
      if(!response.ok||!data.ok){
        if(response.status===409||data.error==='name_taken')throw new Error('name_taken');
        if(response.status===403||data.error==='profile')throw new Error('profile');
        throw new Error(data.error||'network');
      }
      this.profile.name=cleanName(data.profile?.name)||name;
      this.nameDraft=this.profile.name;
      this.nameDirty=false;
      this.profileSaved=true;
      this.profileError='';
      this.saveProfile();
      this.app.hud.toast('CALLSIGN RESERVED · '+this.profile.name,2.6);
      reserved=true;
    }catch(error){
      this.profileError=error.message==='name_taken'
        ?'That name is already taken. Choose a different callsign.'
        :error.message==='profile'
          ?'This device profile could not be verified. Keep its saved browser data and try again.'
          :'Could not reserve the name. Check your connection and try again.';
      this.app.hud.toast(this.profileError,3.2);
    }finally{
      this.savingName=false;
      this.render();
    }
    if(reserved)await this.refresh();
    return reserved;
  }
  async createLinkCode(){
    if(!this.profileSaved||!this.endpoint)return false;
    this.linkBusy=true;
    this.profileError='';
    this.render();
    try{
      const response=await fetch(this.endpoint,{method:'POST',credentials:'omit',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action:'create_link',playerId:this.profile.id,deviceId:this.profile.deviceId,credential:this.profile.credential})});
      const data=await response.json();
      if(!response.ok||!data.ok){
        if(data.error==='device_limit')throw new Error('device_limit');
        if(data.error==='profile')throw new Error('profile');
        throw new Error(data.error||'network');
      }
      this.linkCode=String(data.code||'');
      this.linkExpiresAt=Number(data.expiresAt)||0;
      this.deviceCount=Number(data.deviceCount)||this.deviceCount;
      this.app.hud.toast('DEVICE LINK CODE CREATED · VALID 15 MINUTES',3);
    }catch(error){
      this.profileError=error.message==='device_limit'?'This driver profile already has the maximum of five linked devices.':error.message==='profile'?'This device is not authorized for this driver profile. Re-save or link the profile first.':'Could not create a device-link code. Check your connection.';
      this.app.hud.toast(this.profileError,3);
    }finally{this.linkBusy=false;this.render()}
    return !!this.linkCode;
  }
  async linkThisDevice(){
    const field=this.app.menu.root.querySelector('#strada-link-code');
    const code=String(field?.value??this.linkDraft).toUpperCase().replace(/[^A-F0-9]/g,'');
    if(!/^[A-F0-9]{32}$/.test(code)){
      this.profileError='Enter the complete 32-character device-link code.';
      this.render();
      return false;
    }
    this.linkingDevice=true;
    this.profileError='Linking this device to your driver passport…';
    this.render();
    const credential=makeCredential();
    let linked=false;
    try{
      const response=await fetch(this.endpoint,{method:'POST',credentials:'omit',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action:'link_device',code,credential,deviceId:this.profile.deviceId,currentPlayerId:this.profile.id})});
      const data=await response.json();
      if(!response.ok||!data.ok){
        if(data.error==='link_expired')throw new Error('link_expired');
        if(data.error==='device_limit')throw new Error('device_limit');
        if(data.error==='link_code')throw new Error('link_code');
        if(data.error==='same_device')throw new Error('same_device');
        throw new Error(data.error||'network');
      }
      this.profile={id:String(data.profile.playerId),deviceId:this.profile.deviceId,credential,name:cleanName(data.profile.name)||'Driver'};
      this.nameDraft=this.profile.name;
      this.nameDirty=false;
      this.profileSaved=true;
      this.deviceCount=Number(data.profile.deviceCount)||1;
      this.linkDraft='';
      this.linkCode='';
      this.linkExpiresAt=0;
      this.profileError='';
      this.saveProfile();
      this.app.hud.toast('DRIVER PASSPORT LINKED · '+this.profile.name,3);
      linked=true;
    }catch(error){
      this.profileError=error.message==='same_device'?'This device is already linked. Use the code on a different device; the code is still valid.':error.message==='link_expired'?'This device-link code has expired. Generate a new one on your linked device.':error.message==='device_limit'?'This driver profile already has the maximum of five linked devices.':error.message==='link_code'?'That code is invalid or has already been used.':'Could not link this device. Check your connection and try again.';
      this.app.hud.toast(this.profileError,3.2);
    }finally{this.linkingDevice=false;this.render()}
    if(linked)await this.refresh();
    return linked;
  }
  async refreshDevices(){
    if(!this.profileSaved||!this.endpoint){this.devices=[];return}
    this.devicesLoading=true;
    try{
      const response=await fetch(this.endpoint,{method:'POST',credentials:'omit',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action:'devices',playerId:this.profile.id,deviceId:this.profile.deviceId,credential:this.profile.credential})});
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||'devices');
      this.devices=Array.isArray(data.devices)?data.devices:[];
      this.deviceCount=Number(data.deviceCount)||this.devices.length;
    }catch{this.devices=[]}
    finally{this.devicesLoading=false}
  }
  async removeDevice(deviceId){
    if(!/^[a-f0-9-]{36}$/.test(deviceId)||deviceId===this.profile.deviceId)return false;
    const device=this.devices.find(item=>item.deviceId===deviceId);
    if(!device)return false;
    if(!confirm('Remove linked device '+device.label+'? It will no longer be able to submit scores or use this Driver Passport.'))return false;
    this.profileError='Removing linked device…';
    this.render();
    let removed=false;
    try{
      const response=await fetch(this.endpoint,{method:'POST',credentials:'omit',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action:'remove_device',playerId:this.profile.id,deviceId:this.profile.deviceId,credential:this.profile.credential,targetDeviceId:deviceId})});
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||'remove');
      this.deviceCount=Number(data.deviceCount)||Math.max(1,this.deviceCount-1);
      this.profileError='';
      this.app.hud.toast('LINKED DEVICE REMOVED',2.5);
      removed=true;
    }catch{
      this.profileError='Could not remove that device. Refresh and try again.';
      this.app.hud.toast(this.profileError,3);
    }
    if(removed)await this.refreshDevices();
    this.render();
    return removed;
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
      if(data.profile){
        this.profileSaved=!!data.profile.reserved;
        this.deviceCount=Number(data.profile.deviceCount)||0;
        if(!this.nameDirty&&typeof data.profile.name==='string'){
          this.profile.name=cleanName(data.profile.name)||this.profile.name;
          this.nameDraft=this.profile.name;
          this.saveProfile();
        }
      }else{this.profileSaved=false;this.devices=[]}
      if(this.profileSaved)await this.refreshDevices();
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
    if(!this.profileSaved){
      this.app.hud.toast('Save and reserve your driver name in Global Leaderboards first.',3.2);
      return false;
    }
    const payload={
      mode,world:worldId,sector:mode==='sprint'?sector:-1,
      playerId:this.profile.id,credential:this.profile.credential,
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
      if(response.status===403&&data.error==='profile'){
        this.profileSaved=false;
        this.profileError='Save your driver name again to verify this device profile.';
        if(this.app.menu.page==='online')this.render();
      }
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
      name:this.nameDraft,profileSaved:this.profileSaved,savingName:this.savingName,
      profileError:this.profileError,deviceCount:this.deviceCount,devices:this.devices,devicesLoading:this.devicesLoading,
      linkCode:this.linkCode,linkExpiresAt:this.linkExpiresAt,linkDraft:this.linkDraft,
      linkBusy:this.linkBusy,linkingDevice:this.linkingDevice,world:worldId
    };
  }
}