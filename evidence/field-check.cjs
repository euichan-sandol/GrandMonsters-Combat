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
  async function travel(page,key,axis,target){
   const sign=key==='ArrowUp'||key==='ArrowLeft'?-1:1;
   await page.bringToFront();
   await page.keyboard.down(key);
   try{
    await page.waitForFunction(({axis,target,sign})=>sign*parseFloat(document.querySelector('.mine').style[axis])>=sign*target,{axis,target,sign},{timeout:14000});
   }finally{await page.keyboard.up(key)}
  }
  async function enterField(page){
   await travel(page,'ArrowLeft','left',40.4);
   await travel(page,'ArrowUp','top',16);
   await travel(page,'ArrowRight','left',49.3);
   await page.keyboard.down('ArrowUp');
   try{await page.locator('#world.field').waitFor({timeout:5000});}
   finally{await page.keyboard.up('ArrowUp')}
   assert.equal(await page.locator('.monster').count(),5);
  }
  await enterField(a);
  await b.locator('.actor:not(.mine)').waitFor({state:'detached'});
  await enterField(b);
  await a.locator('.actor:not(.mine) .nameplate').getByText('보라해골').waitFor();
  await b.locator('.actor:not(.mine) .nameplate').getByText('망치고블린').waitFor();
  await travel(b,'ArrowRight','left',53);
  await a.waitForFunction(()=>parseFloat(document.querySelector('.actor:not(.mine)').style.left)>=53);
  await a.screenshot({path:'evidence/field-A.png'});
  await b.screenshot({path:'evidence/field-B.png'});
  await a.bringToFront();
  await a.keyboard.down('ArrowDown');
  try{await a.locator('#world.field').waitFor({state:'detached',timeout:5000});}
  finally{await a.keyboard.up('ArrowDown')}
  await b.locator('.actor:not(.mine)').waitFor({state:'detached'});
  assert.equal(await a.locator('.monster').count(),0);
  console.log('PASS both used village gate, saw each other and movement in field, A returned to village');
 }finally{
  await Promise.allSettled([first?.close(),second?.close()]);
  server.kill();
 }
})().catch(e=>{console.error(e);process.exitCode=1});

