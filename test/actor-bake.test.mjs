import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { OUTLINE, GOBLIN_PALETTE } from '../art-src/actors/palette.mjs';
import { GOBLIN_PARTS } from '../art-src/actors/goblin.parts.mjs';
import { GOBLIN_RIG, composeFrame } from '../art-src/actors/rig.mjs';
import { GOBLIN_POSES } from '../art-src/actors/goblin.poses.mjs';
import { bakeActor } from '../tools/bake-actors.mjs';

const rows = GOBLIN_POSES;
const countColors = rgba => {
  const colors = new Set();
  for (let i=0;i<rgba.length;i+=4) {
    assert.ok(rgba[i+3] === 0 || rgba[i+3] === 255, 'binary alpha');
    if (rgba[i+3]) colors.add([...rgba.slice(i,i+3)].join(','));
  }
  return colors.size;
};
test('palette and parts have valid, exact pixel rows', () => {
  assert.match(OUTLINE,/^#[0-9a-f]{6}$/i);
  assert.ok(Object.keys(GOBLIN_PALETTE).length <= 16);
  for (const [part, variants] of Object.entries(GOBLIN_PARTS)) {
    for (const v of Object.values(variants)) {
      assert.ok(v.name && Number.isInteger(v.w) && Number.isInteger(v.h),part);
      assert.equal(v.rows.length,v.h,part);
      assert.ok(v.pivot.length===2 && v.pivot.every(Number.isInteger),part);
      for (const row of v.rows) {
        assert.equal(row.length,v.w,part);
        for (const c of row) assert.ok(c==='.' || Object.hasOwn(GOBLIN_PALETTE,c),part+':'+c);
      }
    }
  }
});
test('six rows, 20 frames, timing and grounded feet', () => {
  assert.deepEqual(rows.map(r=>r.frames.length),[4,6,3,2,3,2]);
  assert.deepEqual(rows.map(r=>r.durations),[
    [250,250,250,250],[100,100,100,100,100,100],[80,50,120],[70,150],[70,90,70],[150,450]
  ]);
  for (const [y,row] of rows.entries()) for (const [x,pose] of row.frames.entries()) {
    const {rgba,clipped}=composeFrame(GOBLIN_PARTS,GOBLIN_PALETTE,GOBLIN_RIG,pose);
    assert.equal(rgba.length,48*48*4); assert.equal(clipped,0, 'clipped '+y+':'+x);
    assert.ok(countColors(rgba)<=16);
    let bottom=-1, top=48;
    for(let py=0;py<48;py++) for(let px=0;px<48;px++) if(rgba[(py*48+px)*4+3]) {
      bottom=Math.max(bottom,py); top=Math.min(top,py);
    }
    assert.ok(bottom>=0 && bottom-top+1>=35,'visible body '+y+':'+x);
    if(y<=3) {
      assert.equal(bottom,47,'ground '+y+':'+x);
      const xs=[]; for(let px=0;px<48;px++) if(rgba[(47*48+px)*4+3]) xs.push(px);
      assert.ok((xs[0]+xs.at(-1))/2>=23 && (xs[0]+xs.at(-1))/2<=25,'foot centre '+y+':'+x);
    }
  }
});
test('rig rejects noninteger offsets and counts clipped opaque pixels', () => {
  const pose=rows[0].frames[0];
  assert.throws(()=>composeFrame(GOBLIN_PARTS,GOBLIN_PALETTE,GOBLIN_RIG,[{...pose[0],dx:.5}]));
  const out=composeFrame(GOBLIN_PARTS,GOBLIN_PALETTE,GOBLIN_RIG,[{...pose[0],dx:100}]);
  assert.ok(out.clipped>0);
});
test('legacy GM-07 sheet is deterministic and matches its preserved backup', () => {
  const a=bakeActor('goblin'), b=bakeActor('goblin');
  assert.deepEqual(a,b);
  const png=readFileSync(new URL('../art-src/actors/legacy-gm07/goblin.png',import.meta.url));
  assert.deepEqual(a,png);
  assert.equal(png.readUInt32BE(16),384); assert.equal(png.readUInt32BE(20),288);
  let p=8, chunks=[];
  while(p<png.length) {const n=png.readUInt32BE(p), type=png.toString('ascii',p+4,p+8);
    if(type==='IDAT') chunks.push(png.subarray(p+8,p+8+n)); p+=n+12;}
  const raw=inflateSync(Buffer.concat(chunks)), stride=384*4+1;
  assert.equal(raw.length,stride*288);
  for(let y=0;y<288;y++) {assert.equal(raw[y*stride],0); for(let x=0;x<384;x++) {
    const alpha=raw[y*stride+1+x*4+3], row=Math.floor(y/48), col=Math.floor(x/48);
    assert.ok(alpha===0||alpha===255);
    if(col>=rows[row].frames.length) assert.equal(alpha,0,'unused cell');
  }}
});

