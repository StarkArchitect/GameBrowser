import {curve,ranges,towns} from './route.js';

const {abs,max,min}=Math;
const PASS_LANE=-1.92;

function safeToPass(s,t,leader,gap,list,baseTarget){
  const distance=gap+34;
  const pace=min(baseTarget,t.speed+4.8);
  const gain=pace-max(0,leader.speed);
  if(gain<3.8)return false;

  const duration=distance/gain+2.2;
  if(ranges(t.d,towns,190)||ranges(t.d+distance,towns,150))return false;

  // Do not overtake through a fast bend: the return manoeuvre also needs
  // clear sight distance, not just the initial lane change.
  for(let offset=0;offset<=distance+30;offset+=14){
    if(abs(curve(t.d+offset))>.0016)return false;
  }

  for(const other of list){
    if(other===t||!other.active)continue;
    const relative=other.d-t.d;

    // A vehicle already using the passing lane blocks the manoeuvre,
    // whether it is just ahead or approaching from behind.
    if(other.sign>0&&abs(other.l-PASS_LANE)<2.45&&relative>-32&&relative<distance+42)
      return false;

    // Oncoming traffic needs room for both cars to finish the whole pass.
    if(other.sign<0&&relative>0){
      const required=distance+(max(12,t.speed)+max(12,other.speed))*duration+58;
      if(relative<required)return false;
    }
  }
  return true;
}

export function smartTrafficPass(s,t,leader,gap,list,baseTarget,currentTarget){
  if(t.aiPassLeader&&(!t.aiPassLeader.active||t.d>t.aiPassLeader.d+14)){
    t.aiPassLeader=null;
    t.aiPassCooldown=s.time+7;
  }

  if(!t.aiPassLeader&&t.sign===1&&leader&&Number.isFinite(gap)&&gap>=20&&gap<=72&&
     t.l>1.05&&t.speed>15.8&&leader.speed<t.speed-3.8&&
     s.time>=(t.aiPassCooldown||0)&&!s.pair&&!s.racing&&!s.competing&&!s.passing&&
     abs(t.d-s.d)>110&&safeToPass(s,t,leader,gap,list,baseTarget)){
    t.aiPassLeader=leader;
    t.aiPassStarted=s.time;
  }

  if(!t.aiPassLeader)return null;

  const passingLeader=t.aiPassLeader;
  const speed=min(baseTarget,max(currentTarget,min(baseTarget,
    passingLeader.speed+(passingLeader.wrecked?4.4:6.5))));
  return {lane:PASS_LANE,speed};
}
