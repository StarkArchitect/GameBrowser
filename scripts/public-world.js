import {RoadPair} from './road-pair.js'
import {worldId,sections,STAGE,LENGTH,stageAt,heading} from './route.js'

const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const key32=()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
const idValue=()=>{
  try{return crypto.randomUUID()}catch{return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=crypto.getRandomValues(new Uint8Array(1))[0]&15;return(c==='x'?r:(r&3|8)).toString(16)})}
}
const row=(id,label,right='')=>'<button class="row" data-action="public-'+id+'"><span>'+label+'</span>'+(right?'<span class="end">'+right+'</span>':'')+'</button>'

function endpoint(path,query={}){
  const base=import.meta.env.VITE_STRADA_API_URL||'/api/drive'
  const url=new URL(base,location.href)
  url.pathname=path
  url.search=''
  for(const [key,value] of Object.entries(query))url.searchParams.set(key,String(value))
  if(url.protocol==='http:'&&location.protocol==='https:')url.protocol='https:'
  return url
}

export class PublicWorld {
  constructor(app,staging=false){
    this.app=app
    this.available=!staging&&location.protocol==='https:'&&!!import.meta.env.VITE_STRADA_API_URL&&typeof WebSocket==='function'
    this.playerId=this.load('strada-public-player-v1')||idValue()
    this.name=this.load('strada-public-name-v1')||'Driver-'+this.playerId.slice(0,4).toUpperCase()
    this.save('strada-public-player-v1',this.playerId)
    this.save('strada-public-name-v1',this.name)
    this.socket=null
    this.token=''
    this.shard=''
    this.connected=false
    this.busy=false
    this.wantOnline=false
    this.status=this.available?'Not connected':'Public server unavailable in this build'
    this.error=''
    this.online=0
    this.globalOnline=0
    this.globalPlayers=[]
    this.activeShards=0
    this.sectorCounts=Array(6).fill(0)
    this.players=new Map()
    this.remotes=new Map()
    this.framePair=new RoadPair(0,2)
    this.lastSend=0
    this.lastMap=0
    this.lastStats=0
    this.serverOffset=0
    this.selectedSector=null
    this.queued=false
    this.raceWait=''
    this.pendingRace=null
    this.activeRace=null
    this.raceFinishSent=false
    this.lastRaceResults=[]
    this.manualClose=false
    this.retryCount=0
    this.pill=null
    this.ensurePill()
  }

  load(key){try{return localStorage.getItem(key)||''}catch{return ''}}
  save(key,value){try{localStorage.setItem(key,value)}catch{}}
  clock(){return Date.now()+this.serverOffset}
  ensurePill(){
    if(this.pill||!document.body)return
    const pill=document.createElement('div')
    pill.id='strada-public-online'
    pill.hidden=true
    pill.setAttribute('aria-live','polite')
    Object.assign(pill.style,{
      position:'fixed',zIndex:'24',left:'50%',top:'calc(env(safe-area-inset-top, 0px) + 10px)',
      transform:'translateX(-50%)',padding:'7px 12px',border:'1px solid #ffffff28',
      borderRadius:'999px',background:'rgba(7,12,18,.82)',color:'#f5f5f5',
      font:'600 11px/1.2 system-ui, sans-serif',letterSpacing:'.11em',
      boxShadow:'0 4px 20px #0006',pointerEvents:'none',whiteSpace:'nowrap',
      backdropFilter:'blur(12px)',WebkitBackdropFilter:'blur(12px)'
    })
    document.body.appendChild(pill)
    this.pill=pill
  }
  updatePill(){
    if(!this.pill)return
    this.pill.hidden=!this.connected
    if(this.connected)this.pill.textContent='PUBLIC DRIVE  ·  '+this.online+' ONLINE'
  }
  url(path,query={}){return endpoint(path,query)}
  wsUrl(){
    const url=this.url('/api/public/socket',{room:this.shard,player:this.playerId})
    url.protocol=url.protocol==='https:'?'wss:':'ws:'
    return url.href
  }
  async open(){
    const state=this.app.state
    const inPublicRace=this.connected&&!!this.activeRace&&state.mode==='sprint'
    if(state.pair||(state.racing||state.competing)&&!inPublicRace||this.app.career?.active||this.app.rush?.active){
      this.app.hud.toast('Finish or leave the current private drive or event before opening public multiplayer.',3)
      return
    }
    this.manualClose=false
    this.selectedSector=stageAt(state.d)
    this.app.menu.go('public')
    if(this.connected){this.requestMap();this.refreshGlobalStats();return}
    await this.join()
  }
  async join(){
    if(!this.available){this.status='Public multiplayer server is not configured for this build';this.app.menu.build();return}
    if(this.busy||this.connected)return
    this.manualClose=false
    this.wantOnline=true
    this.busy=true
    this.error=''
    this.status='Finding an open public lobby…'
    this.app.menu.build()
    this.token=key32()
    try{
      const response=await fetch(this.url('/api/public/join'),{
        method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({world:worldId,playerId:this.playerId,name:this.name,token:this.token}),
        cache:'no-store'
      })
      let result={}
      try{result=await response.json()}catch{}
      if(!response.ok||!result.shard)throw new Error(result.error==='unavailable'?'Public matchmaking is temporarily unavailable.':'Could not find a public lobby.')
      this.shard=result.shard
      this.status='Connecting to public lobby…'
      await this.connectSocket()
      this.retryCount=0
      this.refreshGlobalStats()
    }catch(error){
      this.wantOnline=false
      this.error=error?.message||'Connection failed'
      this.status=this.error
      this.busy=false
      this.app.menu.build()
    }
  }
  connectSocket(){
    return new Promise((resolve,reject)=>{
      let settled=false
      const socket=new WebSocket(this.wsUrl())
      this.socket=socket
      const timeout=setTimeout(()=>{
        if(!settled){settled=true;try{socket.close()}catch{};reject(new Error('Public lobby connection timed out.'))}
      },10000)
      socket.onopen=()=>{
        socket.send(JSON.stringify({
          type:'hello',token:this.token,name:this.name,
          d:Math.round(this.app.state.d||0)
        }))
      }
      socket.onmessage=event=>{
        let message
        try{message=JSON.parse(event.data)}catch{return}
        this.handleMessage(message)
        if(!settled&&message.type==='welcome'){
          settled=true;clearTimeout(timeout);this.busy=false;resolve(true)
        }
      }
      socket.onerror=()=>{
        if(!settled){settled=true;clearTimeout(timeout);reject(new Error('Could not reach the public multiplayer server.'))}
      }
      socket.onclose=event=>{
        clearTimeout(timeout)
        if(this.socket===socket)this.socket=null
        this.connected=false
        this.queued=false
        this.pendingRace=null
        this.activeRace=null
        this.clearRemote()
        this.players.clear()
        this.app.state.publicPlayers=[]
        this.updatePill()
        if(!this.manualClose&&this.wantOnline){
          this.status='Connection lost. Reconnecting…'
          const wait=Math.min(15000,1500*Math.pow(2,this.retryCount++))
          setTimeout(()=>{if(this.wantOnline&&!this.connected&&!this.busy)this.join()},wait)
        }else if(event.code!==1000){
          this.status='Disconnected from public lobby'
        }
        if(this.app.menu.page==='public')this.app.menu.build()
      }
    })
  }
  send(data){
    if(this.socket?.readyState!==WebSocket.OPEN)return false
    try{this.socket.send(JSON.stringify(data));return true}catch{return false}
  }
  handleMessage(message){
    if(Number.isFinite(message.now))this.serverOffset=message.now-Date.now()
    if(message.type==='welcome'){
      this.connected=true
      this.busy=false
      this.wantOnline=true
      this.status='Connected · Public lobby'
      this.online=Number(message.online)||0
      this.players.clear()
      for(const player of message.players||[])this.upsertPlayer(player)
      this.updatePill()
      this.requestMap()
      this.app.menu.build()
      return
    }
    if(message.type==='joined'||message.type==='player'){
      if(message.player)this.upsertPlayer(message.player)
      if(Number.isFinite(message.online))this.online=message.online
      this.updatePill()
      if(this.app.menu.page==='public')this.app.menu.build()
      return
    }
    if(message.type==='left'){
      this.players.delete(message.playerId)
      this.removeRemote(message.playerId)
      this.online=Math.max(0,this.online-1)
      this.updatePill()
      if(this.app.menu.page==='public')this.app.menu.build()
      return
    }
    if(message.type==='map'){
      this.online=Number(message.online)||0
      this.sectorCounts=Array.isArray(message.sectors)?message.sectors.slice(0,6):this.sectorCounts
      const incoming=new Set()
      for(const player of message.players||[]){incoming.add(player.id);this.upsertPlayer(player)}
      for(const id of this.players.keys())if(!incoming.has(id)){this.players.delete(id);this.removeRemote(id)}
      this.updatePill()
      if(this.app.menu.page==='public')this.app.menu.build()
      return
    }
    if(message.type==='race-wait'){
      this.queued=true
      this.raceWait='Waiting for another driver in this sector…'
      if(this.app.menu.page==='public')this.app.menu.build()
      return
    }
    if(message.type==='race-cancelled'){
      this.queued=false
      this.raceWait=''
      if(this.app.menu.page==='public')this.app.menu.build()
      return
    }
    if(message.type==='race-start'){
      this.queued=false
      this.pendingRace=message.race
      this.activeRace=message.race
      this.raceFinishSent=false
      this.raceWait='Matched! Race begins in 7 seconds.'
      this.app.hud.toast('Public race matched · Get ready!',2.5)
      if(this.app.menu.page==='public')this.app.menu.build()
      return
    }
    if(message.type==='race-progress'||message.type==='race-results'){
      this.lastRaceResults=message.results||[]
      if(message.type==='race-results'){
        this.activeRace=null
        this.raceWait='Race complete'
        const place=this.lastRaceResults.findIndex(item=>item.playerId===this.playerId)+1
        this.app.hud.toast(place?'Public race finished · Position '+place:'Public race results received',3)
      }
      if(this.app.menu.page==='public')this.app.menu.build()
    }
  }
  upsertPlayer(player){
    if(!player?.id||player.id===this.playerId)return
    this.players.set(player.id,{...this.players.get(player.id),...player})
    if(typeof player.frame==='string')this.updateRemoteFrame(player.id,player.name,player.frame)
  }
  removeRemote(id){
    const pair=this.remotes.get(id)
    if(pair?.peer)this.app.game?.trafficPool?.delete(pair.peer)
    const model=this.app.game?.partners?.get(id)
    if(model){
      try{model.removeFromParent?.()}catch{}
      this.app.game.partners.delete(id)
    }
    this.remotes.delete(id)
  }
  clearRemote(){
    for(const id of [...this.remotes.keys()])this.removeRemote(id)
  }
  updateRemoteFrame(id,name,raw){
    let row
    try{row=JSON.parse(raw)}catch{return}
    if(!Array.isArray(row)||row.length!==27)return
    // Public traffic is cosmetic only. Strip the peer's collision impulses so
    // one stranger cannot apply forces to another player's local vehicle.
    row[25]=[]
    const safeFrame=JSON.stringify(row)
    let pair=this.remotes.get(id)
    if(!pair){pair=new RoadPair(1,2);this.remotes.set(id,pair)}
    if(pair.receive(safeFrame,this.clock())){
      pair.peer.playerId=id
      pair.peer.publicName=name
      pair.peer.remote=true
    }
  }
  requestMap(){
    this.send({type:'map'})
    this.lastMap=performance.now()
  }
  async refreshGlobalStats(){
    const now=performance.now()
    if(now-this.lastStats<5000)return
    this.lastStats=now
    try{
      const response=await fetch(this.url('/api/public/stats',{world:worldId}),{cache:'no-store'})
      if(!response.ok)return
      const result=await response.json()
      this.globalOnline=Number(result.online)||0
      this.activeShards=Number(result.activeShards)||0
      if(Array.isArray(result.sectors))this.globalSectors=result.sectors
      if(Array.isArray(result.players))this.globalPlayers=result.players
      if(this.app.menu.page==='public')this.app.menu.build()
    }catch{}
  }
  update(now,seconds){
    const state=this.app.state
    const dt=clamp(seconds||0,0,.1)
    if(!this.connected){
      state.publicPlayers=[]
      return
    }
    for(const pair of this.remotes.values())pair.step(state,dt)
    const nearby=[...this.remotes.values()].map(pair=>pair.peer)
      .filter(peer=>peer.active&&Math.abs(peer.d-state.d)<1100)
      .sort((a,b)=>Math.abs(a.d-state.d)-Math.abs(b.d-state.d))
      .slice(0,8)
    state.publicPlayers=nearby
    if(now-this.lastSend>=200){
      const frame=this.framePair.frame(state,this.app.prefs,this.clock(),!!this.app.menu.page)
      this.send({type:'frame',frame,time:Number(state.timing)||Number(state.time)||0})
      this.lastSend=now
    }
    if(this.app.menu.page==='public'&&now-this.lastMap>=15000)this.requestMap()
    if(this.app.menu.page==='public'&&now-this.lastStats>60000)this.refreshGlobalStats()
    if(this.pendingRace&&this.clock()>=this.pendingRace.startAt){
      const race=this.pendingRace
      this.pendingRace=null
      const distance=clamp(race.distance,0,LENGTH-STAGE)
      const grid=(race.grid||[]).find(slot=>slot.playerId===this.playerId)
      const row=clamp(grid?.row||0,0,3)
      const startDistance=race.sector===5?Math.max(0,distance-row*8):Math.min(LENGTH-STAGE,distance+row*8)
      this.raceWait='Race in progress'
      this.app.restart(startDistance,'sprint')
      const state=this.app.state
      state.l=worldId==='highway'?2.75:(Number.isFinite(grid?.lane)?grid.lane:1.42)
      state.cruiseLane=state.l
      state.entry=startDistance
      state.finishD=Math.min(LENGTH,startDistance+STAGE)
      state.sector=stageAt(startDistance)
      state.prevHeading=heading(startDistance)
      this.app.hud.toast('PUBLIC SPRINT · '+sections[race.sector]?.label,2.5)
      if(this.app.menu.page==='public')this.app.menu.build()
    }
  }
  async act(action,step=1){
    if(action==='join'){await this.join();return}
    if(action==='leave'){
      this.manualClose=true;this.wantOnline=false
      if(this.queued)this.send({type:'race-cancel'})
      try{this.socket?.close(1000,'Left public drive')}catch{}
      this.socket=null;this.connected=false;this.busy=false;this.queued=false
      this.players.clear();this.clearRemote();this.pendingRace=null;this.activeRace=null;this.app.state.publicPlayers=[]
      this.status='You left the public lobby'
      this.updatePill()
      this.app.menu.build()
      return
    }
    if(action==='sector-prev'||action==='sector-next'){
      const count=sections.length
      this.selectedSector=(this.selectedSector+(action==='sector-next'?1:-1)+count)%count
      this.app.menu.build();return
    }
    if(action==='race'){
      if(!this.connected)return
      this.selectedSector=clamp(this.selectedSector,0,5)
      this.queued=true
      this.raceWait='Finding racers for '+sections[this.selectedSector]?.label+'…'
      this.send({type:'race-queue',sector:this.selectedSector})
      this.app.menu.build();return
    }
    if(action==='race-cancel'){
      this.send({type:'race-cancel'});this.queued=false;this.raceWait=''
      this.app.menu.build()
    }
  }
  markup(){
    const state=this.app.state
    const current=stageAt(state.d)
    const selected=clamp(this.selectedSector==null?current:this.selectedSector,0,5)
    const players=[...this.players.values()]
    const local={id:this.playerId,name:this.name,d:state.d,l:state.l,sector:current,local:true}
    const mapPlayers=this.globalPlayers.length?this.globalPlayers:[...players]
    if(!mapPlayers.some(player=>player.id===this.playerId))mapPlayers.push(local)
    const bins=new Map()
    for(const player of mapPlayers){
      const bin=clamp(Math.floor((Number(player.d)||0)/200),0,Math.ceil(LENGTH/200)-1)
      if(!bins.has(bin))bins.set(bin,[])
      bins.get(bin).push(player)
    }
    const dots=[...bins.entries()].map(([bin,group])=>{
      const position=clamp((bin*200+100)/LENGTH*100,0,100)
      const self=group.some(player=>player.id===this.playerId)
      const names=group.slice(0,6).map(player=>player.name).join(', ')
      return '<i class="publicDot '+(self?'self':'')+'" style="left:'+position.toFixed(2)+'%" title="'+escapeHtml(names)+'">'+(group.length>1?group.length:'')+'</i>'
    }).join('')
    const sectorCards=sections.map((section,index)=>{
      const count=Number((this.globalSectors||this.sectorCounts)[index])||0
      return '<div><b>'+escapeHtml(section.label||section.name)+'</b><span>'+count+' online</span></div>'
    }).join('')
    const nearby=players.filter(player=>Math.abs((player.d||0)-state.d)<1800)
      .sort((a,b)=>Math.abs(a.d-state.d)-Math.abs(b.d-state.d)).slice(0,8)
    const nearbyRows=nearby.length?nearby.map(player=>{
      const delta=Math.round((player.d-state.d)*(this.app.prefs.imperial?.000621371:.001))
      return '<div class="publicDriver"><b>'+escapeHtml(player.name)+'</b><span>'+(delta===0?'Near you':Math.abs(delta)+(this.app.prefs.imperial?' mi':' km')+(delta>0?' ahead':' behind'))+'</span></div>'
    }).join(''):'<div class="detail">No drivers close to your current position yet. More players can join this lobby.</div>'
    const global=this.globalOnline||0
    const lobby=this.online+'/'+20
    let body='<div class="stack publicWorldPanel">'+
      '<div class="kicker">OPEN WORLD &nbsp; / &nbsp; '+escapeHtml(this.status.toUpperCase())+'</div>'+
      '<div class="publicCounters"><div><b>'+global+'</b><span>ONLINE IN WORLD</span></div><div><b>'+lobby+'</b><span>IN YOUR LOBBY</span></div><div><b>'+this.activeShards+'</b><span>ACTIVE LOBBIES</span></div></div>'+
      '<div class="subhead">'+escapeHtml(this.app.state.car.name||'Your car')+'</div>'+
      '<div class="detail">Your in-game track position is shared with this public lobby. Phone GPS and real-world location are never used.</div>'+
      '<div class="publicMap"><div class="publicMapLine"></div>'+dots+'</div>'+
      '<div class="publicSectorGrid">'+sectorCards+'</div>'+
      '<div class="kicker">NEARBY DRIVERS</div>'+nearbyRows+
      '<div class="kicker">PUBLIC 4 KM SPRINT</div>'+
      '<div class="publicRaceSelect"><button data-action="public-sector-prev">‹</button><b>'+escapeHtml(sections[selected]?.label||'Sector '+(selected+1))+'</b><button data-action="public-sector-next">›</button></div>'+
      (this.pendingRace?'<div class="detail">Race matched. Starting soon…</div>':this.raceWait?'<div class="detail">'+escapeHtml(this.raceWait)+'</div>':'')+
      (this.queued?row('race-cancel','Cancel race queue'):row('race','Find racers for this sector'))+
      (this.lastRaceResults.length?'<div class="kicker">LAST RACE RESULTS</div>'+this.lastRaceResults.map((item,index)=>'<div class="publicDriver"><b>'+(index+1)+'. '+escapeHtml(item.name)+'</b><span>'+(Number(item.time)>=3600?'DNF':Number(item.time).toFixed(2)+' s')+'</span></div>').join(''):'')+
      (this.connected?row('leave','Leave public multiplayer'):row('join','Connect to public multiplayer'))+
      '<div class="detail">Vehicles from other players are lightweight ghost cars: visible and track-positioned, but they do not collide with your car. This protects steering and frame rate in busy lobbies.</div>'+
      '</div>'
    return body
  }
}
