import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { GOBLIN_PALETTE } from '../art-src/actors/palette.mjs';
import { GOBLIN_PARTS } from '../art-src/actors/goblin.parts.mjs';
import { GOBLIN_RIG,composeFrame } from '../art-src/actors/rig.mjs';
import { GOBLIN_POSES } from '../art-src/actors/goblin.poses.mjs';
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(buf) {let c=0xffffffff;for(const b of buf)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function chunk(type,data) {const name=Buffer.from(type), all=Buffer.concat([name,data]), out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);all.copy(out,4);out.writeUInt32BE(crc(all),data.length+8);return out;}
export function bakeActor(name) {
  if(name!=='goblin')throw Error('unknown actor');
  const w=384,h=288,stride=w*4+1,raw=Buffer.alloc(stride*h);
  for(const [y,row] of GOBLIN_POSES.entries()) for(const [x,pose] of row.frames.entries()) {
    const {rgba,clipped}=composeFrame(GOBLIN_PARTS,GOBLIN_PALETTE,GOBLIN_RIG,pose);
    if(clipped)throw Error('clipped '+y+':'+x);
    for(let py=0;py<48;py++) Buffer.from(rgba.buffer,rgba.byteOffset+py*48*4,48*4).copy(raw,(y*48+py)*stride+1+x*48*4);
  }
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const name=process.argv[2], data=bakeActor(name);
  const target=fileURLToPath(new URL('../client/public/assets/actors/'+name+'.png',import.meta.url));
  if(process.argv.includes('--verify')) {
    const second=bakeActor(name);
    if(!data.equals(second))throw Error('non deterministic');
    console.log(createHash('sha256').update(data).digest('hex'));
  } else {writeFileSync(target,data);console.log(target);}
}

