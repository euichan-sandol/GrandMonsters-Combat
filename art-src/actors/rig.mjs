export const GOBLIN_RIG = Object.freeze({
  foot:[24,47], hip:[24,35], shoulder:[28,27], neck:[24,23],
  backLeg:[21,36], frontLeg:[27,36], backArm:[17,27],
  frontArm:[29,27], body:[24,35], head:[24,23], hammer:[35,28], body_down:[24,35]
});
// Each part's pivot is placed at its named rig anchor, then shifted by integer pixels.
export function composeFrame(parts,palette,rig,framePose) {
  const rgba=new Uint8Array(48*48*4); let clipped=0;
  const ordered=framePose.map((p,i)=>({...p,i})).sort((a,b)=>a.z-b.z||a.i-b.i);
  for(const p of ordered) {
    if(!Number.isInteger(p.dx)||!Number.isInteger(p.dy)||!Number.isFinite(p.z)) throw Error('integer offsets and finite z required');
    const v=parts[p.part]?.[p.variant], anchor=rig[p.part];
    if(!v||!anchor) throw Error('unknown part or anchor');
    const ox=anchor[0]-v.pivot[0]+p.dx, oy=anchor[1]-v.pivot[1]+p.dy;
    for(let y=0;y<v.h;y++) for(let x=0;x<v.w;x++) {
      const ch=v.rows[y][x]; if(ch==='.') continue;
      const color=palette[ch]; if(!/^#[0-9a-f]{6}$/i.test(color??'')) throw Error('unknown color '+ch);
      const px=ox+x, py=oy+y;
      if(px<0||py<0||px>=48||py>=48) {clipped++;continue;}
      const n=parseInt(color.slice(1),16), i=(py*48+px)*4;
      rgba[i]=n>>16;rgba[i+1]=(n>>8)&255;rgba[i+2]=n&255;rgba[i+3]=255;
    }
  }
  return {rgba,clipped};
}

