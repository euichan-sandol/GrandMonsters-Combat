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
  await a.selectOption('#species','2');
  await b.selectOption('#species','4');
  const position=(page,selector,axis)=>page.locator(selector).evaluate((e,k)=>parseFloat(e.style[k]),axis);
  const push=async(driver,observer,key,axis,minimum,maximum)=>{
    await driver.bringToFront();
    await driver.keyboard.down(key);
    try{
      await observer.waitForFunction(({axis,minimum,maximum})=>{
        const p=parseFloat(document.querySelector('.actor:not(.mine)').style[axis]);
        return p>=minimum && p<=maximum;
      },{axis,minimum,maximum},{timeout:6000});
      const start=await position(observer,'.actor:not(.mine)',axis);
      await observer.waitForFunction(()=>!document.querySelector('.actor:not(.mine)').classList.contains('moving'),null,{timeout:4500});
      const stop=await position(observer,'.actor:not(.mine)',axis);
      assert.ok(stop>=minimum && stop<=maximum);
      assert.ok(Math.abs(stop-start)<1);
      assert.equal(stop,await position(driver,'.mine',axis));
      console.log(key,'blocked at',stop,'in both windows');
    }finally{await driver.keyboard.up(key)}
  };
  await push(a,b,'ArrowUp','top',63,64);
  await b.bringToFront();
  await b.keyboard.down('ArrowDown');
  try{
    await a.waitForFunction(()=>parseFloat(document.querySelector('.actor:not(.mine)').style.top)>=79.5);
  }finally{await b.keyboard.up('ArrowDown')}
  console.log('B walked south on path and A saw it');
  await push(b,a,'ArrowRight','left',61.5,62.3);
  for(const [p,label] of [[a,'A'],[b,'B']])
    await p.screenshot({path:'evidence/village-collision-'+label+'.png'});
  console.log('PASS: open path, solid plaza well and farm fence, matching remote positions');
 }finally{
  await Promise.allSettled([first?.close(),second?.close()]);
  server.kill();
 }
})().catch(e=>{console.error(e);process.exitCode=1});

