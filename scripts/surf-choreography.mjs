// Board-space animation controls in metres. +Z is the nose, +Y is above the deck.
// Left and right refer to the surfer. Hands are targeted at the wrist, feet at the ankle.
import { MathUtils } from 'three';
import { PADDLE_OUT_SECONDS, PADDLE_CYCLE_SECONDS } from '../src/sim/surf.ts';

const tau = Math.PI * 2;
// Rounded inspiration followed by a longer exhale. Drive expansion at the ribs.
const respiration=phase=>(Math.sin(phase*tau)-.18*Math.cos(phase*tau*2))/1.18;
const smooth = (t,a,b) => MathUtils.smootherstep(t,a,b);
const mix = MathUtils.lerp;
const blendVector = (a,b,t) => a.map((v,i)=>mix(v,b[i],t));

function blend(a,b,t) {
  return Object.fromEntries(Object.keys({...a,...b}).map(k=>{
    const from=a[k]??b[k].map(()=>0),to=b[k]??a[k].map(()=>0);
    return [k,blendVector(from,to,t)];
  }));
}

// Interpolate targets before solving the joints so a planted hand or foot stays planted.
function sequence(t, keys) {
  for (let i=1;i<keys.length;i++) {
    const [end,to]=keys[i];
    if(t<=end) {
      const [start,from]=keys[i-1];
      return blend(from,to,smooth(t,start,end));
    }
  }
  return keys.at(-1)[1];
}

// The hand passes through these marks with a shared velocity on either side.
// A release or a plant is the only point where its velocity goes to zero.
function reachPath(t, keys) {
  if(t<=keys[0][0])return [...keys[0][1]];
  const i=keys.findIndex(([time])=>time>=t);
  if(i<0)return [...keys.at(-1)[1]];
  const [a,from]=keys[i-1],[b,to]=keys[i];
  const prev=keys[Math.max(0,i-2)],next=keys[Math.min(keys.length-1,i+1)];
  const u=(t-a)/(b-a),v=1-u;
  return from.map((value,j)=>{
    const incoming=i===1?0:(to[j]-prev[1][j])*(b-a)/(b-prev[0]);
    const outgoing=i===keys.length-1?0:(next[1][j]-value)*(b-a)/(next[0]-a);
    return v*v*(1+2*u)*value+u*u*(3-2*u)*to[j]+u*v*(v*incoming-u*outgoing);
  });
}

export const seatedShift=.55;
const sides=['Left','Right'];
function seated(t,d) {
  const sway=Math.sin(t*tau/7), glance=Math.sin(t*tau/7-.4);
  const p={
    breath:[respiration(t/3.5)],balance:[d*.38+seatedShift*sway],
    seat:d===1?[1,0]:[0,1], hips:[-d*.096+.016*sway,.030,-.273+.004*d*sway],
    // Euler angles in YXZ order, stored as [pitch,yaw,roll].
    pelvis:[-.14+.018*d*sway,-.22*d+.025*sway,.025*d-.038*sway],
    chest:[-.055-.041*sway,.13*d*glance,-.19*d-.038*sway],
    head:[-.03-.04*sway,d*(-.17+.35*glance),.035*glance],
  };
  for(const side of sides) {
    const sign=side==='Left'?1:-1, near=sign===-d;
    p[side+'Foot']=near?[sign*.535,-.19,.165]:[sign*.105,.107,.468];
    p[side+'Sole']=[near?.45:-.79,sign*.09,0];
    p[side+'FreeAnkle']=[near?1:0];
    p[side+'Knee']=near?[sign*.7,.07,.78]:[sign*.22,1,.38];
    p[side+'Hand']=near?[sign*.274,.271+.004*sway,-.080]:[sign*(d<0?.155:.135),.061,-.403];
    p[side+'Fingers']=near?[sign*.36,-.55,.72]:[sign*.72,-.16,.68];
    p[side+'Elbow']=[sign*.7,-.38,-.70];
  }
  return p;
}

// A stroke starts at water entry. The opposite hand is already leaving the water.
// These wrist and finger paths describe catch, pull, release, high elbow, and reach.
const strokePath=[
  [0,   [.395,.082,.77], [0,-.56,.86]],
  [.11, [.415,-.020,.67],[.04,-.91,.36]],
  [.29, [.418,-.083,.42],[.04,-.99,-.11]],
  [.47, [.415,-.025,.19],[.01,-.70,-.74]],
  [.57, [.415,.104,.16], [.06,-.23,-.98]],
  [.71, [.435,.268,.32],  [.18,-.85,-.35]],
  [.84, [.38,.29,.53],   [.12,-.44,.88]],
  [.94, [.398,.17,.73],  [.03,-.15,.99]],
  [1,   [.395,.082,.77], [0,-.56,.86]],
];
// Periodic Hermite interpolation preserves wrist velocity through the passing poses.
function strokeTarget(t,column) {
  const count=strokePath.length-1;
  const i=strokePath.findIndex((v,j)=>j>0&&v[0]>=t)-1;
  const a=strokePath[i], b=strokePath[i+1], prev=strokePath[(i+count-1)%count], next=strokePath[(i+2)%count];
  const dt=b[0]-a[0], w=(t-a[0])/dt, w2=w*w, w3=w2*w;
  const tPrev=prev[0]-(i===0?1:0), tNext=next[0]+(i+2>=count?1:0);
  return a[column].map((p,j)=>{
    const q=b[column][j];
    const m=(q-prev[column][j])*dt/(b[0]-tPrev), n=(next[column][j]-p)*dt/(tNext-a[0]);
    return (2*w3-3*w2+1)*p+(w3-2*w2+w)*m+(-2*w3+3*w2)*q+(w3-w2)*n;
  });
}
function paddle(phase) {
  const roll=Math.sin(phase*tau), p={
    breath:[.24*respiration(phase)],balance:[roll*.75],
    hips:[roll*.013,.110,-.04],pelvis:[1.45,0,.075*roll],
    chest:[-.15,.15*roll,.075*roll],head:[-.61,-.10*roll,-.08*roll],
  };
  for(const side of sides) {
    const sign=side==='Left'?1:-1, t=(phase+(sign<0?.5:0))%1;
    const wrist=strokeTarget(t,1), fingers=strokeTarget(t,2);
    p[side+'Hand']=[sign*wrist[0],wrist[1],wrist[2]];
    p[side+'Fingers']=[sign*fingers[0],fingers[1],fingers[2]];
    p[side+'Elbow']=[sign, .24+.70*Math.sin(t*Math.PI),-.26];
    const flutter=.5+.5*Math.sin(t*tau+.65);
    p[side+'Foot']=[sign*(.115+.018*flutter),.19+.105*flutter,-.685+.030*flutter];
    p[side+'Sole']=[2.20+.20*flutter,sign*.07,0];
    p[side+'FreeAnkle']=[.38];
    p[side+'Knee']=[sign*.07,-1,.1];
  }
  return p;
}

function brace() {
  const p=paddle(0);
  p.hips=[0,.117,-.035];p.pelvis=[1.39,0,0];p.chest=[-.19,0,0];p.head=[-.56,0,0];
  for(const side of sides) {
    const sign=side==='Left'?1:-1;
    p[side+'Hand']=[sign*.201,.063,.37];p[side+'Fingers']=[.12*sign,-.22,.97];
    p[side+'Elbow']=[sign*.78,.3,-.8];
    p[side+'Foot']=[sign*.118,.181,-.688];p[side+'Sole']=[2.05,sign*.08,0];
  }
  return p;
}

// Move through a supported kneel when changing between seated and prone.
function kneel(d) {
  const p=brace();
  p.hips=[0,.252,-.15];p.pelvis=[.87,d*.10,0];p.chest=[.37,0,0];p.head=[-.50,0,0];
  for(const side of sides) {
    const sign=side==='Left'?1:-1;
    p[side+'Foot']=[sign*.146,.132,-.56];
    p[side+'Knee']=[sign*.35,-.7,1];p[side+'Sole']=[2.34,sign*.12,0];
    p[side+'Hand']=[sign*.201,.061,.43];p[side+'Fingers']=[sign*.10,-.22,.97];
  }
  return p;
}

function ride(phase,rail=0) {
  const swell=Math.sin(phase*tau), follow=Math.sin(phase*tau-.65);
  const p={
    hipFit:[0,0,0,...[-1,0,1].flatMap(r=>{
      const load=Math.max(0,1-Math.abs(rail-r));
      return [load*(1-swell)*.5,load*(1+swell)*.5];
    })],
    breath:[.78*respiration(phase)],balance:[MathUtils.clamp(rail*.72+.24*follow,-1,1)],
    hips:[rail*.115+.017*follow,.629-.105*Math.abs(rail)+.044*swell,.016+.048*follow],
    pelvis:[.14+.08*Math.abs(rail)-.043*swell,-1.30+.19*rail,.11*rail],
    chest:[.10-.07*swell,.28+.37*rail,.11*rail-.042*follow],
    head:[-.13+.06*swell,.77+.22*rail,.085*rail],
    LeftFoot:[.063,.117,.374], RightFoot:[-.047,.120,-.352],
    LeftSole:[0,-.91,0],RightSole:[0,-1.55,0],LeftFreeAnkle:[0],RightFreeAnkle:[0],
    LeftKnee:[-.73,-.12,.83],RightKnee:[-.96,0,-.15],
    LeftHand:[-.045-.16*rail+.046*follow,.91+.087*swell+.18*rail,.48-.088*rail+.037*follow],
    RightHand:[.04-.21*rail-.053*swell,.86-.072*follow-.19*rail,-.426+.08*rail+.041*swell],
    LeftElbow:[.89,-.31,.26],RightElbow:[.93,-.29,-.22],
    LeftFingers:[-.18,-.48,.89],RightFingers:[-.18,-.38,-.90],
  };
  return p;
}

const prone=brace(), trim=ride(0), press=structuredClone(prone), tuck=structuredClone(trim);
tuck.hipFit=[1,0,0,0,0,0,0,0,0];
press.hips=[0,.218,-.045];press.pelvis=[1.13,-.04,0];press.chest=[-.17,.05,0];press.head=[-.50,.16,0];
tuck.hips=[-.023,.421,-.105];tuck.pelvis=[.83,-.34,-.04];tuck.chest=[.32,.12,-.03];tuck.head=[-.48,.60,0];
for(const side of sides) {
  tuck[side+'Hand']=[...prone[side+'Hand']];
  tuck[side+'Fingers']=[...prone[side+'Fingers']];
  tuck[side+'Elbow']=[...prone[side+'Elbow']];
}
const glide=structuredClone(prone);
for(const side of sides) {
  const sign=side==='Left'?1:-1;
  glide[side+'Hand']=[sign*.475,.150,.435];
  glide[side+'Fingers']=[sign*.40,.06,.92];
  glide[side+'Elbow']=[sign, .53,-.20];
}
const land=structuredClone(trim);
land.hipFit=[0,0,1,0,0,0,0,0,0];
land.hips=[.016,.481,.008];land.pelvis=[.55,-1.17,-.03];land.chest=[.13,.37,0];land.head=[-.39,.60,0];
land.LeftHand=[-.075,.41,.46];land.RightHand=[-.47,.47,-.20];land.RightElbow=[-.98,.05,-.55];
function pop(t) {
  const p=sequence(t,[[0,prone],[.21,press],[.47,tuck],[.66,land],[1,trim]]);
  for(const joint of ['hips','pelvis','chest','head']){
    p[joint]=reachPath(t,[[0,prone[joint]],[.21,press[joint]],[.47,tuck[joint]],[.66,land[joint]],[1,trim[joint]]]);
  }
  // Sweep the leading ankle around the hip as the rear sole takes the load.
  // A straight line from tail to nose passes through the flexed knee.
  for(const side of sides) {
    const front=side==='Left',sign=front?1:-1;
    const slide=front?smooth(t,.045,.74):smooth(t,.065,.52);
    const arc=Math.sin(Math.PI*slide);
    p[side+'Foot']=blendVector(prone[side+'Foot'],trim[side+'Foot'],slide);
    p[side+'Foot'][0]+=sign*(front?.50:.17)*arc;
    p[side+'Foot'][1]+=(front?.008:.003)*arc;
    p[side+'Sole']=blendVector(prone[side+'Sole'],trim[side+'Sole'],slide);
    p[side+'Knee']=blendVector(prone[side+'Knee'],trim[side+'Knee'],slide);
    p[side+'Knee'][0]+=sign*1.26*arc;
    p[side+'Knee'][2]+=.72*arc;
  }
  if(t>.47 && t<.66){
    const w=smooth(t,.47,.55)*(1-smooth(t,.55,.66));
    p.hipFit=p.hipFit.map((v,i)=>i===1?w:v*(1-w));
    p.hips[1]+=.044*w;p.LeftKnee[0]+=.26*w;
  }
  // The femur crosses the front of the pelvis fastest between tuck and
  // foot plant. Fit this passing pose as well as the two ends of the arc.
  p.footPass=[smooth(t,.47,.51)*(1-smooth(t,.51,.55))];
  // Unweight the leading palm as the rear foot finds the deck. The trailing
  // palm pushes a beat longer, then sweeps around the hip on a lower arc.
  p.LeftHand=reachPath(t,[[.29,prone.LeftHand],[.43,[.23,.32,.40]],
    [.66,[.13,.58,.54]],[.83,[.045,.80,.54]],[1,trim.LeftHand]]);
  p.RightHand=reachPath(t,[[.40,prone.RightHand],[.53,[-.38,.22,.25]],
    [.66,[-.40,.46,-.015]],[.77,[-.29,.64,-.21]],[.90,[-.105,.80,-.38]],[1,trim.RightHand]]);
  p.LeftElbow=reachPath(t,[[.27,prone.LeftElbow],[.55,[.86,.04,-.20]],[1,trim.LeftElbow]]);
  p.RightElbow=reachPath(t,[[.36,prone.RightElbow],[.54,[-.68,-.15,-.73]],
    [.70,[.15,-.48,-.82]],[.84,trim.RightElbow]]);
  const release=smooth(t,.33,.96);
  p.RightFingers=blendVector(prone.RightFingers,trim.RightFingers,release);
  p.RightFingers[0]-=.68*Math.sin(Math.PI*release);
  return p;
}

const finish=ride(.25,.64);
finish.hips=[.018,.727,-.101];finish.pelvis=[.06,-1.15,-.04];
finish.chest=[.008,.30,.045];finish.head=[-.09,1.05,.04];
finish.LeftHand=[-.10,1.11,.60];finish.RightHand=[.18,.92,-.55];
const lowered=blend(land,finish,.23);
lowered.hipFit=Array(9).fill(0);
lowered.crouch=[1];
lowered.hips=[.014,.496,-.10];lowered.pelvis=[.37,-1.1,-.02];lowered.chest=[.13,.19,-.06];
function exit(t) { return sequence(t,[[0,trim],[.40,finish],[1,lowered]]); }

export const correctivePoses=[];
// These fits are made against the solved femurs, including the sweeping foot
// path during the tuck. Their influences travel with the authored pose blends.
export const ridingHipFits=[
  ['TuckFit',pop(.47)],['LeadFootFit',pop(.55)],['LandingFit',pop(.66)],...[-1,0,1].flatMap((rail,i)=>[.75,.25].map((phase,j)=>[
    ['LeftCarve','Trim','RightCarve'][i]+(j?'Extended':'Loaded'),ride(phase,rail)])),
  ['PassingWaist',pop(.51)],
];
export const choreography=[
  {name:'Paddle',seconds:PADDLE_CYCLE_SECONDS,pose:t=>paddle(t%1)},
  {name:'Catch',seconds:.20,pose:t=>blend(glide,prone,smooth(t,0,1))},
  {name:'PopUp',seconds:.8,pose:pop},
  {name:'Trim',seconds:3.2,pose:t=>ride(t)},
  {name:'CarveLeft',seconds:3.2,pose:t=>ride(t,-1)},
  {name:'CarveRight',seconds:3.2,pose:t=>ride(t,1)},
  {name:'KickOut',seconds:1.3,pose:exit},
];
for(const d of [1,-1]) {
  const side=d===1?'Right':'Left', sit=seated(0,d), kneeling=kneel(d);
  const fold=blend(sit,kneeling,.38), gather=blend(sit,kneeling,.78);
  const near=d===1?'Right':'Left', far=d===1?'Left':'Right';
  fold.hips=[-d*.075,.299,-.22];fold.pelvis=[.06,-d*.13,0];fold.chest=[.77,0,0];
  fold[near+'Foot']=[-d*.52,.087,-.38];fold[near+'Knee']=[-d*.85,.18,1];
  fold[far+'Foot']=[d*.272,.116,.461];fold[far+'Knee']=[d*.65,.08,1];
  gather.hips=[-d*.065,.355,-.135];gather.pelvis=[.48,d*.08,0];gather.chest=[.35,0,0];
  gather[near+'Foot']=[-d*.24,.142,-.664];gather[far+'Foot']=[d*.61,.124,-.18];
  fold[near+'FreeAnkle']=[.92];fold[far+'FreeAnkle']=[0];
  gather[near+'FreeAnkle']=[.72];gather[far+'FreeAnkle']=[.94];
  gather[near+'Knee']=[-d*.39,-.70,1];gather[far+'Knee']=[d*.50,-.72,1];
  for (const side of sides) {
    const sign=side==='Left'?1:-1;
    fold[side+'Hand']=[sign*.219,.115,.57];gather[side+'Hand']=[sign*.18,.060,.54];
    fold[side+'Fingers']=[sign*.22,-.35,.91];gather[side+'Fingers']=[sign*.13,-.25,.96];
  }
  const weights=d===1?[1,0]:[0,1];
  fold.seat=[0,0];gather.seat=[0,0];fold.fold=weights;gather.gather=weights;
  function liftHands(p,amount) {
    for(const side of sides) {
      const sign=side==='Left'?1:-1;
      p[side+'Hand'][1]+=.16*amount;
      p[side+'Hand'][0]+=sign*.17*amount;
      p[side+'Elbow']=blendVector(p[side+'Elbow'],[sign,-.10,-.60],amount);
    }
    return p;
  }
  function mount(t) {
    const p=sequence(t,[[0,sit],[.22,fold],[.45,gather],[.60,kneeling],[.81,prone],[1,glide]]);
    const sweep=smooth(t,.22,.45);
    // Make room between the lifted thigh and the front of the waist as the
    // far foot passes the rail. The planted hand carries the short transfer.
    const clearHip=Math.sin(Math.PI*smooth(t,.224,.351))**2;
    p.hips[1]+=.029*clearHip;
    p[far+'Knee'][0]+=d*.10*clearHip;
    p[far+'Foot'][0]+=d*.165*Math.sin(sweep*Math.PI);
    p[near+'Foot'][2]-=.062*Math.sin(sweep*Math.PI);
    p[near+'Foot'][0]-=d*.034*Math.sin(sweep*Math.PI);
    // Sweep the far heel aft before bringing it under the body. A diagonal
    // shortcut here closes the calf hard against the back of the thigh.
    const aft=Math.sin(Math.PI*smooth(t,.45,.60));
    p[far+'Foot'][2]-=.128*aft;p[far+'Foot'][0]+=d*.052*aft;
    p[far+'Foot'][1]+=.067*Math.sin(sweep*Math.PI);
    if(t<.32){
      liftHands(p,Math.sin(Math.PI*Math.min(t/.28,1))**2);
      p[far+'Hand'][0]+=d*.080*Math.sin(Math.PI*Math.min(t/.32,1))**2;
      // Reach with the outside hand first. It bears on the flat of the
      // deck while the inside foot clears the rail and swings aft.
      p[near+'Hand']=reachPath(t,[[0,sit[near+'Hand']],[.08,[-d*.245,.24,.14]],
        [.17,[-d*.192,.063,.245]],[.25,[-d*.188,.062,.31]],[.32,blend(fold,gather,smooth(.32,.22,.45))[near+'Hand']]]);
    }
    const pass=smooth(t,.22,.305)*(1-smooth(t,.305,.45));
    p.fold=p.fold?.map(w=>w*(1-pass));p.gather=p.gather?.map(w=>w*(1-pass));
    p.pass=weights.map(w=>w*pass);
    return p;
  }
  // Leave the wave in the riding stance. Transfer the load to the lead foot
  // while the trailing leg swings past the rail, then sit back onto the deck.
  // On the opposite break the rear foot travels around the far rail to the nose.
  const stepOut=blend(lowered,sit,.36),perch=blend(lowered,sit,.78);
  stepOut.crouch=[0];perch.crouch=[0];
  stepOut.seat=[0,0];stepOut.step=[1];
  stepOut.hips=[-.035,.477,-.15];stepOut.pelvis=[.32,-.82,-.035];stepOut.chest=[.06,.13,0];
  stepOut.LeftFoot=[.069,.119,.38];stepOut.RightFoot=[-.405,.115,-.29];
  stepOut.LeftKnee=[-.22,.52,.85];stepOut.RightKnee=[-.94,.02,.50];
  stepOut.LeftHand=[.267,.51,.20];stepOut.RightHand=[-.54,.62,-.13];
  perch.hips=[-d*.086,.133,-.236];perch.pelvis=[-.01,-.37*d,.025*d];perch.chest=[.075,.04*d,0];
  perch[near+'Foot']=[-d*.51,-.105,.07];
  perch[far+'Foot']=d===1?[.104,.11,.449]:[-.14,.109,.452];
  perch[near+'Knee']=[-d*.65,.14,.8];perch[far+'Knee']=[d*.42,.75,.75];
  perch[near+'Hand']=[-d*.402,.441,.005];perch[far+'Hand']=[d*.233,.213,-.319];
  perch[far+'Fingers']=[d*.69,-.43,.58];
  perch.seat=[0,0];perch.perch=weights;
  function settle(time) {
    const t=Math.min(time+.14*smooth(time,.67,.86),1);
    const p=sequence(t,[[0,lowered],[.33,stepOut],[.67,perch],[1,sit]]);
    for(const joint of ['hips','pelvis','chest','head']){
      p[joint]=reachPath(t,[[0,lowered[joint]],[.33,stepOut[joint]],[.67,perch[joint]],[1,sit[joint]]]);
    }
    p.hips[1]+=.075*Math.sin(Math.PI*smooth(t,.33,.67))**2;
    // The supporting hand reaches behind the seat before contact. The free
    // arm opens over the rail and draws back to the thigh after the pelvis lands.
    p[far+'Hand']=reachPath(time,[[0,lowered[far+'Hand']],[.31,stepOut[far+'Hand']],
      [.55,[d*.32,.406,-.22]],[.68,[d*.246,.213,-.35]],[.835,sit[far+'Hand']]]);
    p[near+'Hand']=reachPath(time,[[0,lowered[near+'Hand']],[.29,stepOut[near+'Hand']],
      [.55,[-d*.58,.605,-.20]],[.78,[-d*.57,.445,-.25]],
      [.96,[-d*.48,.35,-.20]],[1.20,sit[near+'Hand']]]);
    p[near+'Elbow']=reachPath(time,[[0,lowered[near+'Elbow']],
      [.55,[-d*.46,-.44,-.58]],[.85,[-d*.44,-.45,-.43]],[1.20,sit[near+'Elbow']]]);
    p[near+'Fingers']=reachPath(time,[[0,lowered[near+'Fingers']],
      [.55,[-d*.74,-.28,-.23]],[.85,[-d*.82,-.31,.18]],[1.20,sit[near+'Fingers']]]);
    p[near+'RelaxedWrist']=[.75*smooth(time,.27,.55)*(1-smooth(time,.90,1.20))];
    if(d<0){
      // In regular stance the lead foot becomes the dangling leg on this
      // break. Keep it under load until the other sole is back on the nose.
      p.pelvis[0]-=.18*smooth(t,.10,.20)*(1-smooth(t,.30,.40));
      p.RightFoot=reachPath(t,[[0,lowered.RightFoot],[.19,[-.347,.15,-.24]],
        [.30,[-.398,.175,.08]],[.425,[-.165,.105,.35]],[.67,perch.RightFoot],[1,sit.RightFoot]]);
      p.LeftFoot[0]+=.18*Math.sin(smooth(t,.33,.67)*Math.PI);
      const openKnee=smooth(t,.29,.40)*(1-smooth(t,.47,.62));
      p.LeftKnee[0]+=1.05*openKnee;p.LeftKnee[1]-=.64*openKnee;
      p.hips[1]+=.070*smooth(t,.27,.40)*(1-smooth(t,.45,.669));
    }
    if(t>.33 && t<.67){
      const w=smooth(t,.33,.50)*(1-smooth(t,.50,.67));
      p.step=[(p.step?.[0]??0)*(1-w)];
      p.perch=p.perch.map(value=>value*(1-w));
      p.transfer=weights.map(value=>value*w);
    }
    // Plant the hips first. The sternum and head travel over the supporting
    // hand and return upright a beat later, giving the tissue time to rebound.
    const catchWeight=smooth(time,.65,.83)*(1-smooth(time,.84,.975));
    p.pelvis[2]+=.045*d*catchWeight*(1-t);
    p.chest[0]+=.13*catchWeight;p.chest[2]+=.17*d*catchWeight;
    p.head[0]-=.06*catchWeight;p.head[2]-=.075*d*catchWeight;
    // Breath and gaze continue through the hand's follow-through and arrive
    // at the beginning of the seated loop with the loop's own velocity.
    const breathing=seated((time-1.20)*1.62,d),rest=smooth(time,.85,1.11);
    for(const key of ['hips','pelvis','chest','head','breath','balance']){
      p[key]=blendVector(p[key],breathing[key],rest);
    }
    return p;
  }
  correctivePoses.push({side,sit,pass:mount(.305),lowSeat:seated(5.25,d),highSeat:seated(1.75,d),
    halfLow:seated(7-7/12,d),halfHigh:seated(7/12,d),deepLow:seated(6,d),deepHigh:seated(1,d),fold,gather,perch,stepOut,lowered,transfer:settle(.50)});
  choreography.push(
    {name:'Lineup'+side,seconds:7,pose:t=>seated(t*7,d)},
    {name:'PaddleOut'+side,seconds:PADDLE_OUT_SECONDS,pose:mount},
    {name:'Settle'+side,seconds:1.62*1.20,pose:t=>settle(t*1.20)},
  );
}
