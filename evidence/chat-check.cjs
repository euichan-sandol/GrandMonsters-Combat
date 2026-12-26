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
  async function send(sender, name, content){
   await sender.locator('#chat-input').pressSequentially(content);
   const started=Date.now();
   await sender.locator('#chat-input').press('Enter');
   await Promise.all([a,b].map(async page=>{
    const row=page.locator('#chat-log li').filter({hasText:content});
    await row.waitFor({timeout:2500});
    assert.equal(await row.locator('b').textContent(),name);
    assert.equal(await row.textContent(),name+'  '+content);
   }));
   console.log('Both windows displayed',name,content,'after',Date.now()-started,'ms');
  }
  await send(a,'망치고블린','wasd <b> hello');
  await send(b,'보라해골','hello from B');
  assert.equal(await b.locator('#chat-log li b b').count(),0);
  for(const [page,label] of [[a,'A'],[b,'B']])
   await page.screenshot({path:'evidence/chat-'+label+'.png'});
  console.log('PASS: two-way chat and server nicknames');
 }finally{
  await Promise.allSettled([first?.close(),second?.close()]);
  server.kill();
 }
})().catch(e=>{console.error(e);process.exitCode=1});

