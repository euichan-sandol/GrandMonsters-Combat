const { chromium }=require(process.env.GM_PLAYWRIGHT);
const { spawn }=require('node:child_process');
const assert=require('node:assert/strict');
(async()=>{
 const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,GM_PORT:'18788'},windowsHide:true});
 const launch=()=>chromium.launch({headless:false,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-timer-throttling']});
 let first,second;
 try{
  [first,second]=await Promise.all([launch(),launch()]);
  const [a,b]=await Promise.all([first.newPage({viewport:{width:960,height:680}}),second.newPage({viewport:{width:960,height:680}})]);
  for(const page of [a,b]) await page.goto('http://127.0.0.1:18788/');
  await Promise.all([a,b].map(p=>p.waitForFunction(()=>document.querySelectorAll('.actor').length===2)));
  for(let i=0;i<10;i++){
   await a.selectOption('#species',String(i));
   await b.waitForFunction(i=>{const img=document.querySelector('.actor:not(.mine) img');return img?.getAttribute('src')==='/sprites/'+i+'.png'&&img.complete&&img.naturalWidth>0},i);
  }
  await a.selectOption('#species','2');
  await b.selectOption('#species','4');
  const prove=async(driver,observer,key,axis)=>{
   const remote=observer.locator('.actor:not(.mine)');
   const before=await remote.evaluate((e,k)=>parseFloat(e.style[k]),axis);
   await driver.bringToFront();
   await driver.keyboard.down(key);
   try{await observer.waitForFunction(({axis,before})=>parseFloat(document.querySelector('.actor:not(.mine)').style[axis])>before+2,{axis,before},{timeout:5000});}
   finally{await driver.keyboard.up(key);}
   return [before,await remote.evaluate((e,k)=>parseFloat(e.style[k]),axis)];
  };
  console.log('A seen by B, X:',await prove(a,b,'ArrowRight','left'));
  console.log('B seen by A, Y:',await prove(b,a,'ArrowDown','top'));
  for(const [p,label] of [[a,'A'],[b,'B']]){
   assert.equal(await p.locator('.actor').count(),2);
   await p.screenshot({path:'evidence/two-browser-'+label+'.png'});
  }
  console.log('PASS: all ten sprites loaded remotely and both windows saw movement');
 }finally{
  await Promise.allSettled([first?.close(),second?.close()]);
  server.kill();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
