// Visual poses only. Server coordinates remain the source of truth.
export const MOTION=Object.freeze({attackMs:250,walkMs:250,tilt:0.06,enterMs:240,
  hitMs:220,dodgeMs:230,perfectMs:160,downMs:150,reviveMs:140});
const durations={attack:250,hit:220,dodge:230,perfect:160,down:Infinity,revive:140,enter:240};
const clamp=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,f)=>a+(b-a)*clamp(f);
const ease=t=>1-(1-clamp(t))**2;
function hash(id){let n=2166136261;for(const c of String(id)){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}return n>>>0;}
export function createMotionState(id,t=0,facing=1){
  const period=5000+hash(id)%4001;
  return {id:String(id),moving:false,facing:facing<0?-1:1,changed:t,turn:null,event:null,
    idlePeriod:period,idleJumpAt:t+period};
}
export function updateMotion(s,{moving,facing},t){
  const f=facing<0?-1:1;
  if(f!==s.facing){s.turn={start:t,from:s.facing,to:f};s.facing=f;}
  if(!!moving!==s.moving){
    s.moving=!!moving;s.changed=t;s.idleJumpAt=t+s.idlePeriod;
  }
}
export function triggerMotion(s,kind,t,direction=1){
  if(!Object.hasOwn(durations,kind))return false;
  s.event={kind,start:t,direction:direction<0?-1:1,facing:direction};return true;
}
export function sampleMotion(s,t,{reduced=false,tilt=true,easing=ease}={}){
  const out={dx:0,dy:0,sx:1,sy:1,rot:0,flash:0,ghosts:[],facing:s.facing,kind:s.moving?'walk':'idle'};
  let e=s.event,dt=e?t-e.start:Infinity;
  if(e&&dt>=0&&dt<durations[e.kind]){
    out.kind=e.kind;const d=e.direction;
    switch(e.kind){
      case 'attack':
        out.dx=d*(dt<=80?lerp(0,-3,easing(dt/80)):dt<=130?lerp(-3,8,easing((dt-80)/50)):lerp(8,0,easing((dt-130)/120)));
        out.sx=dt<=80?lerp(1,.92,dt/80):dt<=130?lerp(.92,1.15,(dt-80)/50):lerp(1.15,1,(dt-130)/120);
        out.sy=dt<=80?lerp(1,1.08,dt/80):dt<=130?lerp(1.08,.88,(dt-80)/50):lerp(.88,1,(dt-130)/120);break;
      case 'hit':
        out.sx=dt<60?1.25:lerp(1.25,1,(dt-60)/160);
        out.sy=dt<60?.75:dt<140?lerp(.75,1.08,easing((dt-60)/80)):lerp(1.08,1,(dt-140)/80);
        out.flash=dt<80?1:0;break;
      case 'dodge':
        out.sx=dt<40?1.2:dt<180?1.15:1;
        out.sy=dt<40?.8:dt<180?.9:lerp(.9,1,(dt-180)/50);
        for(const lag of [0,45,90])if(dt>=lag&&dt-lag<150)
          out.ghosts.push({dx:Math.round(-d*(dt-lag)/150*8),dy:0,alpha:.5*(1-(dt-lag)/150),tint:0x62e2dc});
        break;
      case 'perfect':out.dy=-4*Math.sin(Math.PI*dt/160);out.flash=2;break;
      case 'down':out.sy=lerp(1,.5,easing(dt/150));out.sx=1;out.alpha=dt>150&&Math.floor((dt-150)/300)%2?0.4:1;break;
      case 'revive':out.sy=dt<=70?lerp(.5,1.2,easing(dt/70)):lerp(1.2,1,(dt-70)/70);break;
      case 'enter':out.dy=dt<180?lerp(-10,0,easing(dt/180)):0;out.sy=dt<180?1:lerp(.9,1,(dt-180)/60);break;
    }
  } else {
    if(s.moving){
      const age=Math.max(0,t-s.changed),phase=age%250;
      if(age<60){out.kind='start';out.sx=1.10;out.sy=.90;out.dy=-2*clamp(age/60);}
      else{
        out.dy=phase<60?-2*easing(phase/60):phase<125?-2*(1-easing((phase-60)/65)):0;
        if(phase>=125&&phase<175){out.sx=1.08;out.sy=.92;}
      }
      if(tilt)out.rot=s.facing*MOTION.tilt*clamp(age/80);
    } else{
      const age=Math.max(0,t-s.changed);
      if(age<140){out.kind='stop';out.sx=lerp(1.06,1,age/140);out.sy=age<70?.92:lerp(.92,1,(age-70)/70);}
      else{
        out.sy=1+.03*(1-Math.cos(age/1600*2*Math.PI))/2;
        if(t>=s.idleJumpAt){const jump=(t-s.idleJumpAt)%s.idlePeriod;
          if(jump<180){out.kind='idleJump';out.dy=-3*Math.sin(Math.PI*jump/180);}}
      }
      if(tilt&&age<100)out.rot=s.facing*MOTION.tilt*(1-age/100);
    }
    if(s.turn&&t>=s.turn.start&&t-s.turn.start<100){
      const p=t-s.turn.start;out.kind='turn';out.sx=p===50?.3:p<50?lerp(1,.3,p/50):lerp(.3,1,(p-50)/50);
      out.facing=p<50?s.turn.from:s.turn.to;
    }
  }
  out.dx=Math.round(out.dx);out.dy=Math.round(out.dy);
  if(reduced){out.dx=out.dy=out.rot=0;out.sx=out.sy=1;out.ghosts=[];out.flash=out.flash===1?1:0;out.alpha=1;}
  return out;
}

