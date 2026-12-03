import { loadSurfer } from './render/surfer.ts';
import { art, loadPaintings } from './render/paint.ts';
import { drawForecast } from './swell-report.ts';
import '../style.css';
import './print-interface.css';
import { SurfSimulation, type SurfState } from './sim/surf.ts';
import {EndlessRun,courseGate} from './sim/endless.ts';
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
const signalArt = import.meta.glob<string>('./art/interface/{sun,moon,sound,muted}.webp', { eager: true, query: '?url', import: 'default' });
function icon(id: string, symbol: 'sun' | 'moon' | 'sound' | 'muted') {
 el<HTMLImageElement>(id).src = signalArt[`./art/interface/${symbol}.webp`];
}
const isField=(t:EventTarget|null)=>t instanceof HTMLElement&&!!t.closest('input,textarea,select,[contenteditable=true]');
const formatTime=(s:number)=>`${Math.floor(s/60)}:${Math.floor(s%60).toString().padStart(2,'0')}`;
const distanceText=(metres:number)=>metres<1000?Math.floor(metres)+' m':(metres/1000).toFixed(2)+' km';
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
 let selectRider: Awaited<ReturnType<typeof loadSurfer>>['selectRider'];
 let switchingRider = false;
 try{
  const [paintings,surfer] = await Promise.all([loadPaintings(),loadSurfer()]);
  selectRider=surfer.selectRider;
  await selectRider(preferences.rider);
  renderer=new CoastalRenderer(canvas,paintings,surfer);
 }catch(error){
  console.error('The coastal renderer could not start.',error);
  el('gpu-fallback').hidden=false;el('intro').hidden=true;
  document.querySelectorAll<HTMLElement>('.hud').forEach(node=>node.hidden=true);
  el('retry').onclick=()=>location.reload();return;
 }
 let run=new EndlessRun(preferences.direction),inspection:SurfSimulation|undefined, surfLab:SurfLab|undefined;
 let started=false,drifting=false,photo=false,captureFrozen=false,soundEnabled=false;
 let activeDialog:HTMLDialogElement|null=null,loopFrame=0,last=performance.now(),uiTimer=0,toastTimer=0;
 const held=new Map<string,number>(), keys=new Set<string>();
 let pointerId:number|null=null,pointerSteer=0,padSteer=0,padButtons=0,tapSteer=0,tapUntil=0;
 const noseButton=el<HTMLButtonElement>('nose-ride');
 let nosePointer:number|null=null, accessibleHold=false, padNose=false, padNeedsRelease=false;
 function noseHeld(){return keys.has(' ')||nosePointer!==null||accessibleHold||padNose}
 const coarse=matchMedia('(pointer:coarse)');
 const telemetry=lab||params.has('telemetry'),frameTimes:number[]=[];
 let bestStreak=0;
 try{const stored=Number(localStorage.getItem('aftertide.best-gate-streak'));if(Number.isFinite(stored)&&stored>0)bestStreak=Math.floor(stored)}catch{}
 const state=()=>inspection?.state??run.state;
 function savePreferences(){try{localStorage.setItem(PREFERENCE_KEY,JSON.stringify(preferences))}catch{}}
 function toast(message:string){
  const node=el('toast');node.textContent=message;node.hidden=false;
  window.clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>node.hidden=true,3600);
 }
 function clearInput(){
  if(nosePointer!==null&&noseButton.hasPointerCapture(nosePointer))noseButton.releasePointerCapture(nosePointer);
  nosePointer=null;accessibleHold=false;padNeedsRelease=padNeedsRelease||padNose;padNose=false;
  held.clear();keys.clear();pointerSteer=tapSteer=0;tapUntil=0;
  if(pointerId!==null&&canvas.hasPointerCapture(pointerId))canvas.releasePointerCapture(pointerId);
  pointerId=null;
  for(const b of document.querySelectorAll('.is-held'))b.classList.remove('is-held');
 }
 function isPaused(){return photo||!!activeDialog||document.hidden||captureFrozen}
 const channels = ['volume','music','coast','board'] as const;
 function syncMixer(){
  for(const key of channels){
   const percent = Math.round(preferences[key]*100);
   const slider = el<HTMLInputElement>(key);
   slider.value=String(percent);
   slider.style.setProperty('--level',percent+'%');
   slider.setAttribute('aria-valuetext',percent+'%');
   el(key+'-value').textContent=percent+'%';
  }
  audio.setVolume(preferences.volume);
  audio.setMix(preferences.music,preferences.coast,preferences.board);
 }
 function pauseSound(){return document.hidden||photo||captureFrozen||Boolean(activeDialog && activeDialog.id!=='settings-dialog')}
 function applyComfort(){
  document.body.classList.toggle('reduced-motion',preferences.reducedMotion);
  syncMixer();
  el<HTMLInputElement>('assist').checked=preferences.assist;
  el<HTMLInputElement>('reduced-motion').checked=preferences.reducedMotion;
  el<HTMLInputElement>('show-hints').checked=preferences.hints;
  document.querySelectorAll<HTMLButtonElement>('[data-direction]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.direction)===preferences.direction)));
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
  el('mixer-enable').setAttribute('aria-pressed',String(soundEnabled));
  el('mixer-enable').querySelector('span')!.textContent=soundEnabled?'Mute sound':'Enable sound';
  el('sound').setAttribute('aria-pressed',String(soundEnabled));
  el('sound').setAttribute('aria-label',soundEnabled?'Turn sound off':'Turn sound on');
  icon('sound-icon',soundEnabled?'sound':'muted');audio.pause(pauseSound());savePreferences();
  if(enabled&&!soundEnabled)toast('Tap the sound button to enable audio.');
 }
 let pauseOrigin: HTMLElement | null = null;
 function closeDialog(){
  pauseOrigin=null;
  activeDialog?.close();activeDialog=null;clearInput();audio.pause(pauseSound());last=performance.now();
  if(started&&!photo)canvas.focus({preventScroll:true});
 }
 function dismissDialog(){
  const origin=pauseOrigin;
  closeDialog();
  if(origin){openDialog('pause-dialog');origin.focus({preventScroll:true})}
 }
 function openDialog(id:string){
  if(photo)return;
  const origin=activeDialog?.id==='pause-dialog' ? activeDialog.querySelector<HTMLElement>('[data-open="'+id+'"]') : null;
  closeDialog();pauseOrigin=origin;activeDialog=el<HTMLDialogElement>(id);
  if(id==='report-dialog'){
   el('report-direction').textContent=preferences.direction===1?'Right-hand reef':'Left-hand reef';
   el('report-gate').textContent=distanceText(Math.max(0,courseGate(run.gateIndex,preferences.direction).distance-run.state.rideDistance));
  }
  if(id==='pause-dialog'){
   el('session-time').textContent=formatTime(run.state.rideTime);
   el('session-distance').textContent=distanceText(run.state.rideDistance);
   el('session-best').textContent=String(bestStreak);
  }
  activeDialog.showModal();clearInput();audio.pause(pauseSound());
 }
 function setDrifting(value:boolean,announce=true){
  if(value!==drifting){
   run.streak=0;run.lastGateTime=-Infinity;
  }
  drifting=value;el('drift').setAttribute('aria-pressed',String(value));
  el('drift').setAttribute('aria-label',value?'Turn off drift mode':'Turn on drift mode');
  el('drift').classList.toggle('is-active',value);
  if(announce)toast(value?'Drift is steering.':'You have the board.');
 }
 function enterWater(drift=false,restoreSound=true){
  if(switchingRider)return;
  surfLab?.cancel(false);inspection=undefined;started=true;captureFrozen=false;
  run=new EndlessRun(preferences.direction);clearInput();setDrifting(drift,false);
  el('intro').hidden=true;el('play-heading').hidden=false;el('pause').hidden=false;
  document.body.classList.add('is-playing');
  if(restoreSound&&preferences.sound)void changeSound(true);
  last=performance.now();updateUi();canvas.focus({preventScroll:true});
 }
 function returnToShore(){
  closeDialog();surfLab?.cancel(false);started=false;inspection=undefined;captureFrozen=false;
  clearInput();setDrifting(false,false);run=new EndlessRun(preferences.direction);
  document.body.classList.remove('is-playing');
  el('intro').hidden=false;el('play-heading').hidden=true;el('pause').hidden=true;
  el('start').focus();updateUi();
 }
 function takeHelm(){if(started&&drifting)setDrifting(false)}
 function enterPhoto(){
  closeDialog();clearInput();photo=true;document.body.classList.add('is-photo');
  el('photo-panel').hidden=false;el<HTMLInputElement>('photo-zoom').value='1';el('photo-zoom').style.setProperty('--level','37.5%');el('lens-value').textContent='1.00×';
  el('save-photo').focus();audio.pause(true);
 }
 function leavePhoto(){
  photo=false;document.body.classList.remove('is-photo');el('photo-panel').hidden=true;
  renderer.setZoom(1);audio.pause(pauseSound());last=performance.now();if(started)canvas.focus({preventScroll:true});else el('photo').focus();
 }
 function savePhoto(){
  try{
   const link=document.createElement('a');
   link.download=`aftertide-${preferences.light}-${new Date().toISOString().slice(0,10)}.png`;
   link.href=renderer.capture();link.click();toast('Postcard saved.');
  }catch{toast('That photograph couldn’t be saved. Please try again.')}
 }
 const riderButtons = document.querySelectorAll<HTMLButtonElement>('[data-rider]');
 function refreshRiderChoice() {
  for (const button of riderButtons) {
   button.disabled = switchingRider;
   button.setAttribute('aria-pressed', String(button.dataset.rider === preferences.rider));
  }
 }
 refreshRiderChoice();
 for (const button of riderButtons) button.onclick = async () => {
  const choice = button.dataset.rider === 'male' ? 'male' : 'female';
  if (switchingRider || choice === preferences.rider) return;
  switchingRider = true;
  refreshRiderChoice();
  try {
   await selectRider(choice);
   preferences.rider = choice;
   savePreferences();
  } catch {
   toast('Couldn’t load that surfer. Try again.');
  } finally {
   switchingRider = false;
   refreshRiderChoice();
  }
 };
 el('launch-label').textContent='Start surfing';
 el<HTMLButtonElement>('start').disabled=false;
 el<HTMLButtonElement>('watch').disabled=false;
 el('start').onclick=()=>enterWater();el('watch').onclick=()=>enterWater(true);
 el('swell-report').onclick=()=>openDialog('report-dialog');
 document.querySelectorAll<HTMLElement>('[data-open]').forEach(button=>button.onclick=()=>openDialog(button.dataset.open!));
 el('home').onclick=e=>{e.preventDefault();openDialog(started?'pause-dialog':'report-dialog')};
 el('drift').onclick=()=>{if(!started)enterWater(true);else setDrifting(!drifting)};
 el('sound').onclick=()=>void changeSound(!soundEnabled);
 el('light').onclick=()=>openDialog('light-dialog');
 el('settings').onclick=()=>openDialog('settings-dialog');
 el('help').onclick=()=>openDialog('help-dialog');el('pause').onclick=()=>openDialog('pause-dialog');
 el('photo').onclick=enterPhoto;el('close-photo').onclick=leavePhoto;el('save-photo').onclick=savePhoto;
 el('resume').onclick=()=>{if(!started)enterWater();closeDialog()};el('new-run').onclick=()=>{closeDialog();enterWater()};
 el('return-shore').onclick=returnToShore;
 el<HTMLInputElement>('photo-zoom').oninput=e=>{
  const value=Number((e.target as HTMLInputElement).value);
  renderer.setZoom(value);el('lens-value').textContent=value.toFixed(2)+'×';el('photo-zoom').style.setProperty('--level',((value-.7)/.8*100)+'%');
 };
 document.querySelectorAll<HTMLDialogElement>('dialog').forEach(dialog=>{
  dialog.querySelectorAll<HTMLElement>('[data-close]').forEach(b=>b.onclick=dismissDialog);
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismissDialog()});
  dialog.addEventListener('click',e=>{
   if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismissDialog();
  });
 });
 document.querySelectorAll<HTMLButtonElement>('[data-light]').forEach(b=>b.onclick=()=>changeLight(b.dataset.light as Light));
 document.querySelectorAll<HTMLButtonElement>('[data-direction]').forEach(b=>b.onclick=()=>{
  preferences.direction=Number(b.dataset.direction) as 1|-1;applyComfort();savePreferences();run.setDirection(preferences.direction);dismissDialog();
  toast(preferences.direction===1?'Right-hand break selected.':'Left-hand break selected.');
 });
 el('mixer-enable').onclick=()=>void changeSound(!soundEnabled);
 for(const key of channels){
  el<HTMLInputElement>(key).oninput=e=>{
   preferences[key]=Number((e.target as HTMLInputElement).value)/100;
   syncMixer();savePreferences();
  };
 }
 const sectionButtons=document.querySelectorAll<HTMLButtonElement>('[data-section]');
 for(const button of sectionButtons){
  button.onclick=()=>{
   for(const other of sectionButtons)other.setAttribute('aria-pressed',String(other===button));
   el('mix-section').hidden=button.dataset.section!=='mix';
   el('surf-section').hidden=button.dataset.section!=='surf';
  };
 }
 el<HTMLInputElement>('assist').onchange=e=>{preferences.assist=(e.target as HTMLInputElement).checked;savePreferences()};
 el<HTMLInputElement>('reduced-motion').onchange=e=>{preferences.reducedMotion=(e.target as HTMLInputElement).checked;applyComfort();savePreferences()};
 el<HTMLInputElement>('show-hints').onchange=e=>{preferences.hints=(e.target as HTMLInputElement).checked;savePreferences();updateUi()};
 function pulse(sign:number){tapSteer=sign;tapUntil=run.state.time+.15}
 window.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  if(k==='escape'){e.preventDefault();if(photo)leavePhoto();else if(activeDialog)dismissDialog();else if(started)openDialog('pause-dialog');return}
  if(e.ctrlKey||e.altKey||e.metaKey||isField(e.target)||activeDialog)return;
  if(photo){if(k==='p'&&!e.repeat)leavePhoto();return}
  if(started&&k===' '&&(!(e.target instanceof Element)||!e.target.closest('button,a')||e.target===noseButton)){
   e.preventDefault();if(!e.repeat){keys.add(k);takeHelm()}return;
  }
  if((k===' '||k==='enter')&&e.target instanceof Element&&e.target.closest('button,a'))return;
  if([' ','arrowleft','arrowright'].includes(k))e.preventDefault();
  if(e.repeat)return;
  if(!started&&(k===' '||k==='enter')){enterWater();return}
  const sign=k==='a'||k==='arrowleft'?-1:k==='d'||k==='arrowright'?1:0;
  if(sign&&started){keys.add(k);takeHelm();pulse(sign)}
  if(k==='p')enterPhoto();if(k==='m')void changeSound(!soundEnabled);if(k==='h')openDialog('help-dialog');
 });
 window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
 function loseFocus(){clearInput();if(started&&!drifting&&!photo&&!activeDialog&&!captureFrozen&&!surfLab?.active)openDialog('pause-dialog')}
 window.addEventListener('blur',loseFocus);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)loseFocus();audio.pause(pauseSound());last=performance.now()});
 const pointerAxis=(x:number)=>clamp((x/Math.max(1,canvas.clientWidth)-.5)*3,-1,1);
 canvas.addEventListener('pointerdown',e=>{
  if(!started||isPaused()||pointerId!==null||(e.pointerType==='mouse'&&e.button!==0))return;
  takeHelm();pointerId=e.pointerId;pointerSteer=pointerAxis(e.clientX);pulse(pointerSteer);
  canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});
 });
 canvas.addEventListener('pointermove',e=>{if(e.pointerId===pointerId)pointerSteer=pointerAxis(e.clientX)});
 for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)canvas.addEventListener(type,e=>{
  if(e.pointerId===pointerId){pointerId=null;pointerSteer=0;if(type==='pointercancel')tapUntil=0}
 });
 function bindRail(id:string,sign:number){
  const b=el(id);
  b.addEventListener('pointerdown',e=>{
   if(isPaused())return;e.preventDefault();takeHelm();pulse(sign);
   held.set(String(e.pointerId),sign);b.setPointerCapture(e.pointerId);b.classList.add('is-held');
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)b.addEventListener(type,e=>{
   held.delete(String(e.pointerId));if(![...held.values()].includes(sign))b.classList.remove('is-held');if(type==='pointercancel')tapUntil=0;
  });
  b.addEventListener('click',e=>{if(e.detail===0&&!isPaused()){takeHelm();pulse(sign)}});
 }
 noseButton.addEventListener('pointerdown',e=>{
  if(!started||isPaused()||nosePointer!==null||e.button!==0)return;
  e.preventDefault();takeHelm();nosePointer=e.pointerId;noseButton.setPointerCapture(e.pointerId);
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'] as const){
  noseButton.addEventListener(type,e=>{if(e.pointerId===nosePointer)nosePointer=null});
 }
 noseButton.addEventListener('click',e=>{
  if(e.detail===0&&started&&!isPaused()){takeHelm();accessibleHold=!accessibleHold}
 });
 bindRail('touch-left',-1);bindRail('touch-right',1);
 window.addEventListener('resize',()=>{renderer.resize();updateUi()});coarse.addEventListener('change',updateUi);
 function pollGamepad(){
  let pad:Gamepad|null|undefined;
  try{pad=Array.from(navigator.getGamepads?.()??[]).find(p=>p?.connected)}catch{}
  if(!pad){padSteer=padButtons=0;padNose=padNeedsRelease=false;return}
  const pressed=(i:number)=>Number(!!pad.buttons[i]?.pressed),x=pad.axes[0]??0;
  padSteer=Math.sign(x)*clamp((Math.abs(x)-.14)/.86,0,1)||pressed(15)-pressed(14);
  const now=pressed(0)+2*pressed(1)+4*pressed(9),down=now&~padButtons;padButtons=now;
  const trigger=!!pressed(7);
  if(!trigger)padNeedsRelease=false;
  else if(!started||isPaused())padNeedsRelease=true;
  padNose=trigger&&!padNeedsRelease;
  if(document.hidden)return;
  if(activeDialog||photo){if(down&6||activeDialog?.id==='pause-dialog'&&(down&1)){if(photo)leavePhoto();else dismissDialog()}return}
  if(!started&&(down&5))enterWater();
  else if(started&&(down&4))openDialog('pause-dialog');
  if((padSteer||padNose)&&started)takeHelm();
 }
 function steer(){
  const digital=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'));
  let touch=0;for(const value of held.values())touch+=value;
  const actual=clamp(digital+touch+pointerSteer+padSteer,-1,1);
  return actual||(run.state.time<tapUntil?tapSteer:0);
 }
 function updateUi(){
  const s=state(),touch=coarse.matches||innerWidth<=700,gate=courseGate(run.gateIndex,preferences.direction,preferences.assist);
  el('state-label').textContent=inspection?s.mode:distanceText(s.rideDistance);
  el('session-eyebrow').textContent=drifting?'Drift mode':'Endless surf';
  el('gate-count').textContent=String(run.gates);
  el('streak-count').textContent=String(run.streak);
  el('touch-controls').hidden=!started||!touch||!!inspection;
  el('control-hint').hidden=!preferences.hints;
  const recent=s.time-run.lastGateTime<1.7;
  el('surf-prompt').hidden=!started||!!inspection||!preferences.hints;
  el('prompt-text').textContent=recent?(run.lastGateMade?'Through the flags · '+run.streak+' in a row':'Next pair ahead'):
   run.gateIndex===0?'Steer between the flags':'Next pair · '+Math.max(0,Math.ceil(gate.distance-s.rideDistance))+' m';
  const nose=s.nose, walking=!!nose&&(nose.walk>.01||nose.stumbled);
  const prompt=el('surf-prompt');
  noseButton.setAttribute('aria-pressed',String(started&&!drifting&&noseHeld()));
  prompt.classList.toggle('nose-trim',walking);
  const low=!!nose&&(nose.strain>.16||nose.walk/4>nose.support+.06);
  prompt.classList.toggle('nose-low',walking&&low);
  if(walking && nose){
   const next=Math.min(4,Math.floor(nose.walk)+1)/4;
   el('prompt-text').textContent=nose.stumbled?(nose.walk>.02?'Nose caught · back to the tail':'Release to reset'):
    !noseHeld()?'Stepping back':low?'Nose dipping · release':nose.walk>=3.99?'Hang five':next>nose.support?'Soft shoulder · ease back':'Steady · step through';
  }
  el('bank-needle').style.transform='rotate('+clamp(s.railAngle/.48,-1,1)*48+'deg)';
  const toGate=Math.max(0,gate.distance-s.rideDistance);
  const previousGate=run.gateIndex ? courseGate(run.gateIndex-1,preferences.direction,preferences.assist).distance : 0;
  el('gate-progress').style.transform='scaleX('+(walking&&nose?clamp(1-nose.strain,0,1):clamp(1-toGate/(gate.distance-previousGate),0,1))+')';
  el('surf-prompt').classList.toggle('clean-pass',recent&&run.lastGateMade);
  if(!started||activeDialog?.id==='report-dialog')drawForecast(el<HTMLCanvasElement>('swell-chart'),s);
  if(telemetry){
   const sorted=[...frameTimes].sort((a,b)=>a-b);
   el('lab-output').textContent=JSON.stringify({mode:s.mode,endless:!!s.endless,tick:Math.round(s.time*60),time:s.time,
    x:s.x,y:s.y,z:s.z,yaw:s.yaw,rail:s.railAngle,vx:s.vx,speed:s.waterSpeed,face:s.face,steer:steer(),distance:s.rideDistance,
    gateIndex:run.gateIndex,gates:run.gates,streak:run.streak,gateX:gate.x,gateDistance:gate.distance,gateWidth:gate.halfWidth,
    nose:s.nose,drift:drifting,rides:s.rides,paused:isPaused(),medianMs:sorted[Math.floor(sorted.length*.5)],p95Ms:sorted[Math.floor(sorted.length*.95)],...renderer.getStats()});
   el('lab-output').hidden=!lab;
  }
 }
 function interpolate():SurfState{
  const sim=inspection??run;
  if(isPaused())return sim.state;
  const a=sim.alpha,p=sim.previous,s=sim.state;
  const yaw=p.yaw+Math.atan2(Math.sin(s.yaw-p.yaw),Math.cos(s.yaw-p.yaw))*a;
  const lerp=(from:number,to:number)=>from+(to-from)*a;
  const phase=p.mode===s.mode||a>=1?s:p;
    return {...phase,nose:p.nose&&s.nose?{...s.nose,walk:lerp(p.nose.walk,s.nose.walk),strain:lerp(p.nose.strain,s.nose.strain)}:s.nose,time:lerp(p.time,s.time),paddlePosture:lerp(p.paddlePosture,s.paddlePosture),
      modeTime:p.mode===s.mode?lerp(p.modeTime,s.modeTime):phase.modeTime,
      rideTime:lerp(p.rideTime,s.rideTime),rideDistance:lerp(p.rideDistance,s.rideDistance),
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
   if(surfLab?.active)surfLab.advance(dt);
   else if(!inspection){
    run.step({steer:steer(),nose:started&&noseHeld(),drift:!started||drifting,roomy:preferences.assist},started?dt:dt*.65);
    if(started&&!drifting&&run.streak>bestStreak){
     bestStreak=run.streak;try{localStorage.setItem('aftertide.best-gate-streak',String(bestStreak))}catch{}
    }
   }
  }
  renderer.render(interpolate(),dt,{intro:!started,reducedMotion:preferences.reducedMotion,gateIndex:run.gateIndex,roomy:preferences.assist});
  audio.update(state());audio.pause(pauseSound());
  uiTimer+=dt;if(uiTimer>=.10){uiTimer=0;updateUi()}
 }
 applyComfort();changeLight(preferences.light,false);
 const study=params.get('study');if(study==='a'||study==='b'||study==='c')renderer.setStudy(study);
 const requestedLight=params.get('light');if(requestedLight==='day'||requestedLight==='dusk'||requestedLight==='moon')changeLight(requestedLight,false);
 const angle=Number(params.get('camera'));if(angle>=30&&angle<=78)renderer.setCameraAngle(angle);
 const zoom=Number(params.get('zoom'));if(zoom>=.65&&zoom<=1.65)renderer.setZoom(zoom);
 if((params.has('play')||params.has('drift')||params.has('tick')||lab)&&!params.has('shore'))enterWater(params.has('drift'),false);
 else{el('intro').hidden=false;el('pause').hidden=true}
 const ticks=Math.min(36000,Math.max(0,Number(params.get('tick'))||0));
 for(let i=0;i<ticks;i++)run.step({steer:0,drift:true,roomy:preferences.assist});
 if(params.has('tick'))captureFrozen=true;
 if(params.has('clean')){photo=true;document.body.classList.add('is-photo','is-capture');el('photo-panel').hidden=true}
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();captureFrozen=true;audio.pause(true);toast('Graphics interrupted. Reconnecting…')});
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
   enterWater(false);inspection=new SurfSimulation(direction);applyComfort();return inspection;
  },
  complete:()=>{captureFrozen=true;audio.pause(true);updateUi()},
 });
 updateUi();document.body.dataset.ready='true';loopFrame=requestAnimationFrame(animate);
}
boot();
