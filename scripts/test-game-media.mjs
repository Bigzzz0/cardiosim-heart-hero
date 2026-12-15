import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';

const base='http://127.0.0.1:4193';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4193','--strictPort'],{stdio:'ignore'});
const browser=await chromium.launch({args:['--disable-webgl']});
try {
  for(let n=0;n<40;n++){
    try{if((await fetch(base)).ok)break;}catch{}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  await page.addInitScript(()=>{
    window.sounds=[];
    const Audio=window.Audio;
    window.Audio=class extends Audio {
      constructor(src){super(src);window.sounds.push(this);}
    };
  });
  await page.goto(base+'/game.html');
  await page.locator('.phaser-host canvas').waitFor();
  await page.getByRole('button',{name:'เปิดเสียง'}).click();
  await page.waitForFunction(()=>window.sounds.some(a=>a.loop&&a.currentTime>0));
  await page.locator('.hud-utilities input').press('ArrowRight');
  assert.equal(await page.evaluate(()=>window.sounds.filter(a=>!a.paused&&a.loop).length),1);
  await page.getByRole('button',{name:'พักเกม'}).click();
  await page.waitForFunction(()=>window.sounds.every(a=>a.paused));
  await page.getByRole('button',{name:'กลับไปเล่น'}).click();
  await page.waitForFunction(()=>window.sounds.some(a=>!a.paused));
  await page.getByRole('button',{name:'ปิดเสียง'}).click();
  await page.waitForFunction(()=>window.sounds.every(a=>a.paused));
  for(const file of ['af.mp4','vt.mp4','st.mp4','nsr.mp4','click.mp3','correct.mp3','retry.mp3','emergency.mp3','room.mp3']){
    const ok=await page.evaluate(async name=>{
      const player=document.createElement(name.endsWith('mp4')?'video':'audio');
      player.src='/assets/bedside-media/'+name;
      player.muted=true;
      await player.play();
      const decoded=player.duration>0&&(!('videoWidth' in player)||player.videoWidth>0);
      player.pause();
      return decoded;
    },file);
    assert(ok,file);
  }
  console.log('Four EKG clips and five audio tracks decode. Music plays, pauses, resumes and mutes.');
}finally{await browser.close();server.kill();}
