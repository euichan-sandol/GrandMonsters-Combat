// Each row is a sequence of pixel-aligned part placements. No rotation or resampling.
const base={
  backLeg:['stand',0,0,0],backArm:['down',0,0,3],body:['normal',0,0,2],
  frontLeg:['stand',0,0,1],head:['normal',0,0,4],hammer:['rest',0,0,1.5],
  frontArm:['down',0,0,6]
};
function pose(changes={},shift=[0,0]) {
  if(changes.prone) return [{part:'body_down',variant:'normal',dx:0,dy:0,z:0}];
  return Object.entries(base).map(([part,values])=>{
    const [variant,dx,dy,z]=changes[part]??values;
    return {part,variant,dx:dx+shift[0],dy:dy+shift[1],z};
  });
}
const p=(part,variant,dx=0,dy=0,z=base[part][3])=>[variant,dx,dy,z];
const walk=(a,b,bodyY=0)=>pose({
  backLeg:p('backLeg',a,a==='step'?(b==='lift'?4:1):0,0),
  frontLeg:p('frontLeg',b,b==='step'?(a==='lift'?-6:-1):0,0),
  backArm:p('backArm',a==='lift'?'up':'down'),
  frontArm:p('frontArm','down',a==='lift'?-1:0,bodyY),
  body:p('body','normal',0,bodyY),head:p('head','normal',0,bodyY),
  hammer:p('hammer','rest',0,bodyY)
});
const breathing=(up)=>pose({head:p('head','normal',0,up),body:p('body','normal',0,up),
  backArm:p('backArm','down',0,up),frontArm:p('frontArm','down',0,up),hammer:p('hammer','rest',up,up)});
const wind=pose({head:p('head','normal',-1,-1),body:p('body','normal',-1,0),
  frontArm:p('frontArm','up',-1,0),hammer:p('hammer','rest',-1,-2),backArm:p('backArm','up')});
const strike=pose({head:p('head','normal',2,0),body:p('body','normal',2,0),
  frontArm:p('frontArm','forward',1,0),hammer:p('hammer','swing',1,0,5),backArm:p('backArm','down',1,0)});
const hurt=pose({head:p('head','hurt',-2,0),body:p('body','normal',-1,0),
  frontArm:p('frontArm','down',-1,-1),hammer:p('hammer','rest',-1,-1)});
const crouch=pose({head:p('head','normal',0,2),body:p('body','normal',0,2),
  frontArm:p('frontArm','down',0,2),backArm:p('backArm','down',0,2),hammer:p('hammer','rest',0,2)});
const kneel=pose({backLeg:p('backLeg','lift'),frontLeg:p('frontLeg','stand'),
  head:p('head','hurt',1,2),body:p('body','normal',0,2),frontArm:p('frontArm','down',1,2),
  hammer:p('hammer','rest',1,2),backArm:p('backArm','down',0,2)});
export const GOBLIN_POSES=Object.freeze([
 {name:'대기',durations:[250,250,250,250],frames:[breathing(0),breathing(-1),breathing(-1),breathing(0)]},
 {name:'걷기',durations:[100,100,100,100,100,100],frames:[
   walk('stand','stand'),walk('step','lift',-1),walk('stand','step'),walk('stand','stand'),
   walk('lift','step',-1),walk('step','stand')]},
 {name:'공격',durations:[80,50,120],frames:[wind,strike,breathing(0)]},
 {name:'피격',durations:[70,150],frames:[hurt,breathing(0)]},
 {name:'회피',durations:[70,90,70],frames:[crouch,pose({},[0,-3]),crouch]},
 {name:'쓰러짐',durations:[150,450],frames:[kneel,pose({prone:true})]}
]);

