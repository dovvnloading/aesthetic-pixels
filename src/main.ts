import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import { loadSurfer } from './render/surfer.ts';
import { art, loadPaintings } from './render/paint.ts';
import { crestCountdown, drawForecast } from './swell-report.ts';
import '../style.css';
import { SurfSimulation, type SurfInput, type SurfState } from './sim/surf.ts';
import { clamp } from './sim/waves.ts';
import { CoastalRenderer } from './render/renderer.ts';
import { OceanAudio } from './audio/ambience.ts';
import { SurfLab } from './qa/lab.ts';
import { PREFERENCE_KEY, readPreferences, type Light } from './preferences.ts';

const el = <T extends HTMLElement = HTMLElement>(id:string) => {
 const node=document.getElementById(id);
 if(!node) throw new Error(`Missing interface element: ${id}`);
 return node as T;
};
const icon=(id:string,symbol:string)=>document.getElementById(id)?.setAttribute('href',`#i-${symbol}`);
const isField=(t:EventTarget|null)=>t instanceof HTMLElement&&!!t.closest('input,textarea,select,[contenteditable=true]');
const formatTime=(s:number)=>`${Math.floor(s/60)}:${Math.floor(s%60).toString().padStart(2,'0')}`;
function driftInput(s:SurfState):SurfInput {
 const phase=s.rideTime, pocket=s.breaking*clamp((3.4-s.face)/2,0,1);
 const heading=s.breakDirection*(.94+.25*Math.sin(phase*.43)+.12*Math.sin(phase*.7));
 const line=4.3+.85*Math.sin(phase*.46)+pocket*1.1;
 return {paddle:true,assist:true,kickOut:false,
  steer:s.mode==='ride'?clamp((heading-s.yaw)*.88,-.6,.6):0,
  trim:s.mode==='ride'?clamp((line-s.face)*.35,-.62,.62):0};
}
async function boot(){
 for(const light of ['day','dusk','moon'] as const){
  document.documentElement.style.setProperty('--art-'+light,`url("${art[light]}")`);
 }
 let raw:string|null=null;
 try{raw=localStorage.getItem(PREFERENCE_KEY)}catch{}
 const preferences=readPreferences(raw,matchMedia('(prefers-reduced-motion: reduce)').matches);
 const params=new URLSearchParams(location.search),lab=params.get('lab')==='1';
 const canvas=el<HTMLCanvasElement>('sea'),audio=new OceanAudio();
 let renderer:CoastalRenderer;
 try{
  const [paintings,surfer] = await Promise.all([loadPaintings(),loadSurfer()]);
  renderer=new CoastalRenderer(canvas,paintings,surfer);
 }catch(error){
  console.error('The coastal renderer could not start.',error);
  el('gpu-fallback').hidden=false;el('intro').hidden=true;
  document.querySelectorAll<HTMLElement>('.hud').forEach(node=>node.hidden=true);
  el('retry').onclick=()=>location.reload();return;
 }
 let sim=new SurfSimulation(preferences.direction);
 let started=false,drifting=false,photo=false,transitioning=false;
 let sessionSeconds=0,activeDialog:HTMLDialogElement|null=null;
 let captureFrozen=false,soundEnabled=false,toastTimer=0;
 let loopFrame=0,last=performance.now(),uiTimer=0,introReturnTimer=0;
 let previousMode=sim.state.mode;
 let pointerId:number|null=null,pointerOrigin=0,pointerOriginY=0,pointerSteer=0,pointerTrim=0,pointerPaddle=false;
 let touchLeft=false,touchRight=false,touchDrop=false,touchClimb=false;
 let paddleOn=false,queuedWave=false,exitPending=false;
 let padSteer=0,padTrim=0,padButtons=0,padInUse=false;
 const paddlePresses=new Map<string,number|null>();
 const cancelHolds:(()=>void)[]=[];
 const keys=new Set<string>(),frameTimes:number[]=[];
 let surfLab:SurfLab|undefined;
 const coarse=matchMedia('(pointer: coarse)');
 const lineupButton=el<HTMLButtonElement>('lineup-action');
 const railMeter=el('rail-meter');
 const controlCaps=Array.from(el('control-hint').querySelectorAll('kbd'));
 const lowPosture=()=>['float','paddle','approach'].includes(sim.state.mode);
 const canLeaveWave=()=>['catch','popup','ride'].includes(sim.state.mode);
 const returning=()=>sim.state.mode==='kickout'||sim.state.mode==='recovery';
 const readyForSet=()=>lowPosture()&&(sim.state.awaitingNextWave||sim.state.atBoundary);
 function savePreferences(){try{localStorage.setItem(PREFERENCE_KEY,JSON.stringify(preferences))}catch{}}
 function toast(message:string){
  const node=el('toast');node.textContent=message;node.hidden=false;
  window.clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>node.hidden=true,3600);
 }
 function clearInput(){
  keys.clear();
  if(pointerId!==null&&canvas.hasPointerCapture(pointerId))canvas.releasePointerCapture(pointerId);
  pointerId=null;pointerSteer=0;pointerTrim=0;pointerPaddle=false;
  for(const cancel of cancelHolds)cancel();
  paddlePresses.clear();
  touchLeft=touchRight=touchDrop=touchClimb=exitPending=false;
  document.querySelectorAll('.is-held').forEach(b=>b.classList.remove('is-held'));
 }
 function isPaused(){return photo||!!activeDialog||document.hidden||transitioning||captureFrozen}
 function applyComfort(){
  document.body.classList.toggle('reduced-motion',preferences.reducedMotion);
  el<HTMLInputElement>('volume').value=String(Math.round(preferences.volume*100));
  el<HTMLInputElement>('assist').checked=preferences.assist;
  el<HTMLInputElement>('reduced-motion').checked=preferences.reducedMotion;
  el<HTMLInputElement>('show-hints').checked=preferences.hints;
  document.querySelectorAll<HTMLButtonElement>('[data-direction]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.direction)===preferences.direction)));
  audio.setVolume(preferences.volume);
 }
 function changeLight(light:Light,remember=true){
  preferences.light=light;renderer.setLight(light);document.body.dataset.light=light;
  icon('light-icon',light==='moon'?'moon':'sun');
  el('light-label').textContent={day:'Daylight',dusk:'Golden hour',moon:'Moonlight'}[light];
  document.querySelectorAll<HTMLButtonElement>('[data-light]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.light===light)));
  if(remember)savePreferences();
 }
 async function changeSound(enabled:boolean){
  soundEnabled=await audio.setEnabled(enabled);preferences.sound=soundEnabled;
  el('sound').setAttribute('aria-pressed',String(soundEnabled));
  el('sound').setAttribute('aria-label',soundEnabled?'Turn sound off':'Turn sound on');
  icon('sound-icon',soundEnabled?'sound':'muted');audio.pause(isPaused());savePreferences();
  if(enabled&&!soundEnabled)toast('Tap the sound button to enable audio.');
 }
 function closeDialog(){
  activeDialog?.close();activeDialog=null;clearInput();audio.pause(isPaused());last=performance.now();
  if(started&&!photo)canvas.focus({preventScroll:true});
 }
 function openDialog(id:string){
  if(photo)return;closeDialog();activeDialog=el<HTMLDialogElement>(id);
  if(id==='report-dialog'){
   el('report-direction').textContent=preferences.direction===1?'Right-hand reef':'Left-hand reef';
   el('report-crest').textContent=crestCountdown(sim.state).toFixed(1)+' seconds';
  }
  if(id==='pause-dialog'){
   el('session-time').textContent=formatTime(sessionSeconds);
   el('session-waves').textContent=String(sim.state.rides+(sim.state.mode==='ride'?1:0));
  }
  activeDialog.showModal();clearInput();audio.pause(true);
 }
 function setDrifting(value:boolean,announce=true){
  drifting=value;el('drift').setAttribute('aria-pressed',String(value));
  el('drift').setAttribute('aria-label',value?'Turn off drift mode':'Turn on drift mode');
  el('drift').classList.toggle('is-active',value);
  if(value){paddleOn=false;queuedWave=false}
  if(announce)toast(value?'Drift mode on.':'You have the board.');
 }
 function enterWater(drift=false,restoreSound=true,paddle=false){
  surfLab?.cancel(false);started=true;captureFrozen=false;sessionSeconds=0;
  sim=new SurfSimulation(preferences.direction);clearInput();paddleOn=paddle;queuedWave=false;setDrifting(drift,false);
  el('intro').hidden=true;el('play-heading').hidden=false;el('pause').hidden=false;
  document.body.classList.add('is-playing');
  if(restoreSound&&preferences.sound)void changeSound(true);
  updateUi();canvas.focus({preventScroll:true});
 }
 function returnToLineup(announce=true,paddle=false){
  if(transitioning)return;surfLab?.cancel(false);captureFrozen=false;closeDialog();clearInput();transitioning=true;
  paddleOn=paddle;queuedWave=false;el('ride-note').hidden=true;
  document.body.classList.add('is-transitioning');
  window.setTimeout(()=>{
   sim.reset(preferences.direction);
   if(!started)for(let i=0;i<384;i++)sim.step(driftInput(sim.state));
   introReturnTimer=0;previousMode=sim.state.mode;
   renderer.setZoom(1);updateUi();
   window.setTimeout(()=>{
    document.body.classList.remove('is-transitioning');transitioning=false;last=performance.now();
    if(announce)toast(paddleOn?'Paddling for the next set.':'Back in the lineup.');
   },preferences.reducedMotion?0:300);
  },preferences.reducedMotion?0:300);
 }
 function manualInput(carryStroke=true){
  if(started&&drifting){
   paddleOn=carryStroke&&lowPosture()&&!readyForSet();
   setDrifting(false);
  }
 }
 function paddleAction(){
  if(photo||activeDialog||captureFrozen)return;
  if(!started){enterWater(false,true,true);return}
  manualInput(false);
  if(transitioning)paddleOn=true;
  else if(readyForSet())returnToLineup(false,true);
  else if(returning())queuedWave=!queuedWave;
  else if(lowPosture())paddleOn=!paddleOn;
  updateUi();
 }
 function requestExit(){
  if(started&&!isPaused()&&canLeaveWave()){
   manualInput();exitPending=true;
  }
 }
 function pressPaddle(source:string){
  if(paddlePresses.has(source))return;
  const canRest=started&&!transitioning&&lowPosture()&&!readyForSet()&&paddleOn;
  const alreadyHeld=paddlePresses.size>0;
  paddlePresses.set(source,canRest&&!alreadyHeld?performance.now():null);
  if(!canRest&&!alreadyHeld)paddleAction();
 }
 function releasePaddle(source:string,cancelled=false){
  const pressed=paddlePresses.get(source);paddlePresses.delete(source);
  if(!cancelled&&pressed!=null&&performance.now()-pressed<300&&paddleOn&&lowPosture())paddleAction();
 }
 function returnToShore(){
  surfLab?.cancel(false);closeDialog();started=false;captureFrozen=false;setDrifting(false,false);
  clearInput();sim.reset(preferences.direction);document.body.classList.remove('is-playing');
  el('intro').hidden=false;el('play-heading').hidden=true;el('pause').hidden=true;
  el('ride-note').hidden=true;el('start').focus();updateUi();
 }
 function enterPhoto(){
  closeDialog();clearInput();photo=true;document.body.classList.add('is-photo');
  el('photo-panel').hidden=false;el<HTMLInputElement>('photo-zoom').value='1';
  el('save-photo').focus();audio.pause(true);
 }
 function leavePhoto(){
  photo=false;document.body.classList.remove('is-photo');el('photo-panel').hidden=true;
  renderer.setZoom(1);audio.pause(isPaused());last=performance.now();if(started)canvas.focus({preventScroll:true});else el('photo').focus();
 }
 function savePhoto(){
  try{
   const link=document.createElement('a');
   link.download=`aftertide-${preferences.light}-${new Date().toISOString().slice(0,10)}.png`;
   link.href=renderer.capture();link.click();toast('Postcard saved.');
  }catch{toast('That photograph couldn’t be saved. Please try again.')}
 }
 el<HTMLButtonElement>('start').disabled=false;
 el('start').innerHTML='Paddle out <svg aria-hidden="true"><use href="#i-arrow"/></svg>';
 el<HTMLButtonElement>('watch').disabled=false;
 el('start').onclick=()=>enterWater(false,true,true);el('watch').onclick=()=>enterWater(true);
 el('swell-report').onclick=()=>openDialog('report-dialog');
 document.querySelectorAll<HTMLElement>('[data-open]').forEach(button=>button.onclick=()=>openDialog(button.dataset.open!));
 el('home').onclick=e=>{e.preventDefault();openDialog('pause-dialog')};
 el('drift').onclick=()=>{if(!started)enterWater(true);else setDrifting(!drifting)};
 el('sound').onclick=()=>void changeSound(!soundEnabled);
 el('light').onclick=()=>openDialog('light-dialog');
 el('settings').onclick=()=>openDialog('settings-dialog');
 el('help').onclick=()=>openDialog('help-dialog');el('pause').onclick=()=>openDialog('pause-dialog');
 el('photo').onclick=enterPhoto;el('close-photo').onclick=leavePhoto;el('save-photo').onclick=savePhoto;
 el('resume').onclick=()=>{if(!started)enterWater(false,true,true);closeDialog()};el('return-lineup').onclick=()=>returnToLineup();
 el('return-shore').onclick=returnToShore;lineupButton.onclick=()=>{
  if(canLeaveWave())requestExit();else paddleAction();
  canvas.focus({preventScroll:true});
 };
 el('touch-exit').onclick=requestExit;
 el<HTMLInputElement>('photo-zoom').oninput=e=>renderer.setZoom(Number((e.target as HTMLInputElement).value));
 document.querySelectorAll<HTMLDialogElement>('dialog').forEach(dialog=>{
  dialog.querySelectorAll<HTMLElement>('[data-close]').forEach(b=>b.onclick=closeDialog);
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
  dialog.addEventListener('click',e=>{
   if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog();
  });
 });
 document.querySelectorAll<HTMLButtonElement>('[data-light]').forEach(b=>b.onclick=()=>changeLight(b.dataset.light as Light));
 document.querySelectorAll<HTMLButtonElement>('[data-direction]').forEach(b=>b.onclick=()=>{
  preferences.direction=Number(b.dataset.direction) as 1|-1;applyComfort();savePreferences();returnToLineup(false);
  toast(preferences.direction===1?'Right-hand break selected.':'Left-hand break selected.');
 });
 el<HTMLInputElement>('volume').oninput=e=>{
  preferences.volume=Number((e.target as HTMLInputElement).value)/100;audio.setVolume(preferences.volume);savePreferences();
 };
 el<HTMLInputElement>('assist').onchange=e=>{preferences.assist=(e.target as HTMLInputElement).checked;savePreferences()};
 el<HTMLInputElement>('reduced-motion').onchange=e=>{preferences.reducedMotion=(e.target as HTMLInputElement).checked;applyComfort();savePreferences()};
 el<HTMLInputElement>('show-hints').onchange=e=>{preferences.hints=(e.target as HTMLInputElement).checked;savePreferences();updateUi()};
 window.addEventListener('keydown',e=>{
  const key=e.key.toLowerCase();
  if(key==='escape'){
   e.preventDefault();if(photo)leavePhoto();else if(activeDialog)closeDialog();else if(started)openDialog('pause-dialog');return;
  }
  if(e.ctrlKey||e.metaKey||e.altKey||isField(e.target)||activeDialog)return;
  if(photo){if(key==='p'&&!e.repeat)leavePhoto();return}
  if(key===' '&&e.target instanceof Element&&e.target.closest('button,a'))return;
  if([' ','arrowleft','arrowright','arrowup','arrowdown'].includes(key))e.preventDefault();
  if(e.repeat)return;
  padInUse=false;keys.add(key);
  if(key===' '){pressPaddle('keyboard');return}
  if(key==='e'){requestExit();return}
  if(['a','d','w','s','arrowleft','arrowright','arrowup','arrowdown'].includes(key))manualInput();
  if(key==='p')photo?leavePhoto():enterPhoto();
  if(key==='m')void changeSound(!soundEnabled);
  if(key==='h')openDialog('help-dialog');
  if(key==='r'&&started&&!photo)returnToLineup();
 });
 window.addEventListener('keyup',e=>{keys.delete(e.key.toLowerCase());if(e.key===' ')releasePaddle('keyboard')});
 function loseFocus(){
  clearInput();
  if(started&&!drifting&&!photo&&!activeDialog&&!transitioning&&!captureFrozen&&!surfLab?.active)openDialog('pause-dialog');
 }
 window.addEventListener('blur',loseFocus);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)loseFocus();audio.pause(isPaused());last=performance.now()});
 canvas.addEventListener('pointerdown',e=>{
  if(!started||isPaused()||pointerId!==null||(e.pointerType==='mouse'&&e.button!==0))return;
  padInUse=false;manualInput();
  if(readyForSet()){paddleAction();return}
  pointerId=e.pointerId;pointerOrigin=e.clientX;pointerOriginY=e.clientY;pointerPaddle=true;
  canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});
 });
 canvas.addEventListener('pointermove',e=>{
  if(e.pointerId===pointerId){
   const travel=Math.min(96,Math.max(60,canvas.clientWidth*.13));
   pointerSteer=Math.max(-1,Math.min(1,(e.clientX-pointerOrigin)/travel));
   pointerTrim=Math.max(-1,Math.min(1,(e.clientY-pointerOriginY)/travel));
  }
 });
 const releasePointer=(e:PointerEvent)=>{
  if(e.pointerId===pointerId){pointerId=null;pointerSteer=0;pointerTrim=0;pointerPaddle=false}
 };
 canvas.addEventListener('pointerup',releasePointer);canvas.addEventListener('pointercancel',releasePointer);canvas.addEventListener('lostpointercapture',releasePointer);
 function bindHold(id:string,assign:(held:boolean,cancelled:boolean)=>void){
  const b=el(id);
  let owner:number|'key'|null=null;
  const start=()=>{padInUse=false;manualInput();b.classList.add('is-held');assign(true,false)};
  const release=(cancelled=false)=>{
   if(owner===null)return;
   const previous=owner;owner=null;
   if(typeof previous==='number'&&b.hasPointerCapture(previous))b.releasePointerCapture(previous);
   assign(false,cancelled);b.classList.remove('is-held');
  };
  cancelHolds.push(()=>release(true));
  b.addEventListener('pointerdown',e=>{if(owner!==null||isPaused())return;e.preventDefault();owner=e.pointerId;b.setPointerCapture(e.pointerId);start()});
  b.addEventListener('pointerup',e=>{if(owner===e.pointerId)release()});
  for(const event of ['pointercancel','lostpointercapture'] as const)b.addEventListener(event,e=>{if(owner===e.pointerId)release(true)});
  b.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();if(owner===null){owner='key';start()}}});
  b.addEventListener('keyup',e=>{if(owner==='key'&&(e.key===' '||e.key==='Enter')){e.preventDefault();release()}});
  b.addEventListener('blur',()=>{if(owner==='key')release(true)});
 }
 bindHold('touch-left',v=>touchLeft=v);bindHold('touch-right',v=>touchRight=v);bindHold('touch-climb',v=>touchClimb=v);
 bindHold('touch-paddle',(v,cancelled)=>{
  if(v&&sim.state.mode==='ride')touchDrop=true;
  else if(v)pressPaddle('touch');
  else{touchDrop=false;releasePaddle('touch',cancelled)}
 });
 window.addEventListener('resize',()=>{renderer.resize();updateUi()});
 coarse.addEventListener('change',updateUi);
 document.querySelectorAll<HTMLElement>('.ocean-dock button,.site-footer nav button').forEach(button=>button.addEventListener('click',event=>{
  if(event.detail>0&&started&&!activeDialog&&!photo)canvas.focus({preventScroll:true});
 }));
 function pollGamepad(){
  let pad:Gamepad|null|undefined;
  try{pad=Array.from(navigator.getGamepads?.()??[]).find(p=>p?.connected)}catch{/* Controller access is optional. */}
  if(!pad){padSteer=padTrim=padButtons=0;releasePaddle('gamepad',true);padInUse=false;return}
  const axis=(n:number)=>Math.sign(n)*Math.max(0,Math.min(1,(Math.abs(n)-.14)/.86));
  const button=(n:number)=>Number(Boolean(pad.buttons[n]?.pressed));
  padSteer=axis(pad.axes[0]??0)||button(15)-button(14);
  padTrim=axis(pad.axes[1]??0)||button(13)-button(12);
  const buttons=button(0)+2*button(1)+4*button(9),down=buttons&~padButtons,up=padButtons&~buttons;padButtons=buttons;
  if(down||padSteer||padTrim)padInUse=true;
  if(document.hidden)return;
  if(up&1)releasePaddle('gamepad');
  if(activeDialog||photo){
   if(photo&&(down&6))leavePhoto();
   else if(activeDialog&&((down&6)||((down&1)&&activeDialog.id==='pause-dialog')))closeDialog();
   return;
  }
  if(down&4){if(started)openDialog('pause-dialog');else enterWater(false,true,true);return}
  if(down&1)pressPaddle('gamepad');
  if(down&2)requestExit();
  if(padSteer||padTrim)manualInput();
 }
 function readInput():SurfInput{
  const s=sim.state;
  const right=keys.has('d')||keys.has('arrowright')||touchRight;
  const left=keys.has('a')||keys.has('arrowleft')||touchLeft;
  const paddle=paddleOn||keys.has('w')||keys.has('arrowup')||pointerPaddle;
  const riding=canLeaveWave();
  const trim=riding?Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup')):-(keys.has('s')||keys.has('arrowdown')?1:0);
  if(!started||drifting)return driftInput(s);
  return{steer:Math.max(-1,Math.min(1,Number(right)-Number(left)+pointerSteer+padSteer)),paddle,
   trim:Math.max(-1,Math.min(1,trim+padTrim+pointerTrim+Number(touchDrop)-Number(touchClimb))),
   kickOut:exitPending,assist:preferences.assist};
 }
 function updateUi(){
  const s=sim.state,touchLayout=coarse.matches||innerWidth<=700;
  const names={float:'In the lineup',paddle:'Paddling',approach:'Swell approaching',catch:'Wave caught',popup:'Standing up',ride:'Riding the shoulder',kickout:'Kicking out',recovery:'Back on the board'};
  el('state-label').textContent=names[s.mode];
  el('session-eyebrow').textContent=drifting?'Drift mode':preferences.direction===1?'Right-hand break':'Left-hand break';
  const caught=s.rides+Number(s.mode==='ride');
  el('footer-subtitle').textContent=`${caught} ${caught===1?'wave':'waves'} · ${formatTime(sessionSeconds)} by the sea`;
  el('control-hint').hidden=!preferences.hints;
  const riding=s.mode==='ride',canExit=canLeaveWave();
  const labels=padInUse?['◀','▶','A','▲','▼','B']:['A','D','Space','W','S','E'];
  controlCaps.forEach((cap,i)=>{if(cap.textContent!==labels[i])cap.textContent=labels[i]});
  el('paddle-hint').hidden=canExit;el('trim-hint').hidden=!riding;el('exit-hint').hidden=!canExit;
  drawForecast(el<HTMLCanvasElement>('swell-chart'),s);
  el('touch-controls').hidden=!started||!touchLayout||drifting;
  const returnReady=readyForSet(),paddleLabel=returnReady?'Next wave':returning()?(queuedWave?'Cancel next':'Next wave'):paddleOn?'Rest':'Paddle';
  el('touch-exit').hidden=!canExit;el('touch-climb').hidden=!riding;
  el('touch-paddle').hidden=canExit&&!riding;
  const touchAction=riding?'Drop':paddleLabel;
  el('touch-paddle').querySelector('span')!.textContent=touchAction;
  el('touch-paddle').setAttribute('aria-label',riding?'Drop down the face':paddleLabel);
  icon('touch-action-icon',riding?'right':'board');el('touch-paddle').classList.toggle('drop-control',riding);
  lineupButton.textContent=canExit?'Kick out':paddleLabel;lineupButton.hidden=touchLayout;
  const prompt=el('surf-prompt');
  prompt.hidden=!started||drifting||(!preferences.hints&&lineupButton.hidden);
  prompt.classList.toggle('action-only',!preferences.hints);
  const eta=Math.ceil(crestCountdown(s)),swell=eta<=2?'Swell arriving':`Next crest in ${eta} s`;
  const line=s.energy<.34?'Wave fading':s.face<2.5&&s.breaking>.45?'Foam closing · drop':
   s.face<2.8?'High line':s.face>5.9?'Low on the face':'Open face';
  el('prompt-text').textContent=returnReady?'Back outside for the next set?':({
   float:swell,paddle:swell,approach:'Keep your line · swell arriving',
   catch:'Caught it',popup:touchLayout?'Use the arrows to set your line.':padInUse?'Move the stick to set your line.':'Use A or D to set your line.',
   ride:`${line} · ${Math.round(Math.hypot(s.vx,s.vz)*3.6)} km/h`,
   kickout:queuedWave?'Next wave queued':'Leaving the wave',recovery:queuedWave?'Next wave queued':'Settling onto the board',
  }[s.mode]);
  railMeter.hidden=!riding;
  if(lab){
   const sorted=[...frameTimes].sort((a,b)=>a-b);
   el('lab-output').hidden=false;
   el('lab-output').textContent=JSON.stringify({tick:Math.round(s.time*60),mode:s.mode,x:+s.x.toFixed(2),y:+s.y.toFixed(2),z:+s.z.toFixed(2),
    vx:+s.vx.toFixed(2),yaw:+s.yaw.toFixed(3),rail:+s.railAngle.toFixed(3),steer:readInput().steer,
    speed:+Math.hypot(s.vx,s.vz).toFixed(2),face:+s.face.toFixed(2),rides:s.rides,paused:isPaused(),medianMs:+(sorted[Math.floor(sorted.length*.5)]??0).toFixed(1),p95Ms:+(sorted[Math.floor(sorted.length*.95)]??0).toFixed(1),...renderer.getStats()});
  }
 }
 function interpolate():SurfState{
  if(isPaused())return sim.state;
  const a=sim.alpha,p=sim.previous,s=sim.state;
  const yaw=p.yaw+Math.atan2(Math.sin(s.yaw-p.yaw),Math.cos(s.yaw-p.yaw))*a;
  const lerp=(from:number,to:number)=>from+(to-from)*a;
    const phase=p.mode===s.mode||a>=1?s:p;
    return {...phase,time:lerp(p.time,s.time),paddlePosture:lerp(p.paddlePosture,s.paddlePosture),
      modeTime:p.mode===s.mode?lerp(p.modeTime,s.modeTime):phase.modeTime,
      rideTime:lerp(p.rideTime,s.rideTime),
    x:lerp(p.x,s.x),y:lerp(p.y,s.y),z:lerp(p.z,s.z),yaw,
    bank:lerp(p.bank,s.bank),pitch:lerp(p.pitch,s.pitch),railAngle:lerp(p.railAngle,s.railAngle),
      hipBalance:lerp(p.hipBalance,s.hipBalance),shoulderBalance:lerp(p.shoulderBalance,s.shoulderBalance),
      armBalance:lerp(p.armBalance,s.armBalance),
    waterSpeed:lerp(p.waterSpeed,s.waterSpeed)};
 }
 function animate(now:number){
  loopFrame=requestAnimationFrame(animate);
  const elapsed=Math.max(0,now-last);last=now;
  const dt=Math.min(.1,elapsed/1000);
  pollGamepad();
  if(elapsed>0&&elapsed<500){frameTimes.push(elapsed);if(frameTimes.length>300)frameTimes.shift()}
  if(!isPaused()){
   const before=sim.state.time;
   if(surfLab?.active)surfLab.advance(dt);else sim.step(readInput(),started?dt:dt*.2);if(started)sessionSeconds+=dt;
   if(sim.state.time>before)exitPending=false;
   if(started&&!drifting&&!surfLab?.active&&readyForSet()&&(queuedWave||keys.has('w')||keys.has('arrowup')||pointerPaddle))returnToLineup(false,true);

   if((!started||drifting)&&sim.state.mode==='recovery'&&sim.state.modeTime>1.8)returnToLineup(false);
   if((!started||drifting)&&(sim.state.atBoundary||(sim.state.mode==='float'&&sim.state.z>20))){
    introReturnTimer+=dt;if(introReturnTimer>3.2)returnToLineup(false);
   }else introReturnTimer=0;
  }
  if(sim.state.mode!==previousMode){
   if(sim.state.mode==='catch'||returning())paddleOn=false;
   if(started&&sim.state.mode==='ride'){
    el('ride-note').textContent='Wave caught';el('ride-note').hidden=false;
    window.setTimeout(()=>el('ride-note').hidden=true,2400);
   }
   if(started&&previousMode==='ride'&&sim.state.lastRideDistance>0){
    el('ride-note').textContent=Math.round(sim.state.lastRideDistance)+' m down the line · '+sim.state.lastRide.toFixed(1)+' s';
    el('ride-note').hidden=false;window.setTimeout(()=>el('ride-note').hidden=true,3800);
   }
   previousMode=sim.state.mode;
  }
  renderer.render(interpolate(),dt,{intro:!started,reducedMotion:preferences.reducedMotion});
  if(started&&sim.state.mode==='ride'&&preferences.hints&&!drifting)
   railMeter.style.setProperty('--turn',String(Math.max(-1,Math.min(1,-sim.state.railAngle/.48))));
  audio.update(sim.state);audio.pause(isPaused());
  uiTimer+=dt;if(uiTimer>.2){uiTimer=0;updateUi()}
 }
 applyComfort();changeLight(preferences.light,false);
 const study=params.get('study');if(study==='a'||study==='b'||study==='c')renderer.setStudy(study);
 const requestedLight=params.get('light');if(requestedLight==='day'||requestedLight==='dusk'||requestedLight==='moon')changeLight(requestedLight,false);
 const angle=Number(params.get('camera'));if(angle>=30&&angle<=78)renderer.setCameraAngle(angle);
 const zoom=Number(params.get('zoom'));if(zoom>=.65&&zoom<=1.65)renderer.setZoom(zoom);
 const directPlay=params.get('play')==='1'||params.get('drift')==='1'||lab||params.has('tick');
 if(directPlay&&params.get('shore')!=='1')enterWater(params.get('drift')==='1',false);
 else{el('intro').hidden=false;el('pause').hidden=true}
 const tickParam=params.get('tick');
 const ticks=tickParam!==null&&Number.isFinite(Number(tickParam))?Math.max(0,Math.min(36000,Math.floor(Number(tickParam)))):started?0:420;
 for(let i=0;i<ticks;i++)sim.step(driftInput(sim.state));
 previousMode=sim.state.mode;
 if(tickParam!==null)captureFrozen=true;
 if(params.get('clean')==='1'){photo=true;document.body.classList.add('is-photo','is-capture');el('photo-panel').hidden=true}
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();transitioning=true;audio.pause(true);toast('Graphics interrupted. Reconnecting…')});
 canvas.addEventListener('webglcontextrestored',()=>location.reload());
 window.addEventListener('pagehide',()=>{cancelAnimationFrame(loopFrame);surfLab?.cancel(false);audio.pause(true)});
 window.addEventListener('pageshow',e=>{if(e.persisted){last=performance.now();loopFrame=requestAnimationFrame(animate)}});
 const restoreAudio=()=>{if(preferences.sound&&!soundEnabled)void changeSound(true)};
 window.addEventListener('pointerdown',restoreAudio,{once:true});
 window.addEventListener('keydown',restoreAudio,{once:true});
 if(lab)surfLab=new SurfLab(canvas,{
  audioTrack:()=>audio.recordingTrack(),
  begin:direction=>{
   if(photo)leavePhoto();
   document.body.classList.remove('is-capture');closeDialog();
   preferences.direction=direction;enterWater(false);applyComfort();return sim;
  },
  complete:()=>{captureFrozen=true;audio.pause(true);updateUi()},
 });
 updateUi();document.body.dataset.ready='true';loopFrame=requestAnimationFrame(animate);
}
boot();
