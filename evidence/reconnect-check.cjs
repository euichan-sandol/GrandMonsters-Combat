const {chromium}=require(process.env.GM_PLAYWRIGHT);
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const url='http://127.0.0.1:18789/';
const db=join(mkdtempSync(join(tmpdir(),'gm-reconnect-')),'test.sqlite');
const start=()=>spawn(process.execPath,['server.mjs'],{env:{...process.env,GM_PORT:'18789',GM_DB:db},windowsHide:true,stdio:'inherit'});
async function ready(){
 for(let i=0;i<50;i++){
  try{if((await fetch(url)).ok)return;}catch{}
  await new Promise(r=>setTimeout(r,50));
 }
 throw Error('Server unavailable');
}
(async()=>{
 let server=start(), first,second;
 const launch=()=>chromium.launch({headless:false,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-timer-throttling']});
 try{
  await ready();
  [first,second]=await Promise.all([launch(),launch()]);
  const context=await first.newContext({viewport:{width:960,height:710}});
  let a=await context.newPage();
  const b=await second.newPage({viewport:{width:960,height:710}});
  async function enter(page,name,species){
   await page.goto(url);
   await page.locator('#nickname').fill(name);
   await page.locator('#species').selectOption(species);
   await page.getByRole('button',{name:'입장',exact:true}).click();
   await page.locator('.mine .nameplate').getByText(name,{exact:true}).waitFor();
  }
  await enter(a,'망치고블린','2');
  await enter(b,'보라해골','4');
  await a.locator('.actor:not(.mine) .nameplate').getByText('보라해골').waitFor();
  await b.locator('.actor:not(.mine) .nameplate').getByText('망치고블린').waitFor();
  await a.bringToFront();
  await a.keyboard.down('ArrowRight');
  try{await b.waitForFunction(()=>parseFloat(document.querySelector('.actor:not(.mine)').style.left)>49)}
  finally{await a.keyboard.up('ArrowRight')}
  await a.waitForFunction(()=>!document.querySelector('.mine').classList.contains('moving'));
  const snapshot=page=>page.locator('.mine').evaluate(e=>[e.dataset.player,e.style.left,e.style.top,e.querySelector('img').getAttribute('src'),e.querySelector('b').textContent]);
  const expected=await snapshot(a);
  await a.getByRole('button',{name:'나가기',exact:true}).click();
  await b.locator('.actor:not(.mine)').waitFor({state:'detached'});
  await a.close();
  const exited=once(server,'exit');
  server.kill();
  await exited;
  server=start();
  await ready();
  a=await context.newPage();
  await a.goto(url);
  await a.locator('.mine .nameplate').getByText('망치고블린').waitFor();
  assert.deepEqual(await snapshot(a),expected);
  await b.locator('.actor:not(.mine) .nameplate').getByText('망치고블린').waitFor();
  await a.locator('.actor:not(.mine) .nameplate').getByText('보라해골').waitFor();
  await a.screenshot({path:'evidence/reconnect-A.png'});
  await b.screenshot({path:'evidence/reconnect-B.png'});
  console.log('PASS mutual nicknames, leave, server restart and restored identity/species/position:',expected.slice(1));
 }finally{
  await Promise.allSettled([first?.close(),second?.close()]);
  server.kill();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
