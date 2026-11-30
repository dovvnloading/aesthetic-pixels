// Board-space animation controls in metres. +Z is the nose, +Y is above the deck.
// Left and right refer to the surfer. Hands are targeted at the wrist, feet at the ankle.
import { MathUtils } from 'three';
import { PADDLE_OUT_SECONDS, PADDLE_CYCLE_SECONDS } from '../src/sim/surf.ts';

const tau = Math.PI * 2;
const smooth = (t,a,b) => MathUtils.smootherstep(t,a,b);
const mix = MathUtils.lerp;
const blendVector = (a,b,t) => a.map((v,i)=>mix(v,b[i],t));

function blend(a,b,t) {
  return Object.fromEntries(Object.keys({...a,...b}).map(k=>[k,blendVector(a[k]??[0,0],b[k]??[0,0],t)]));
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

const sides=['Left','Right'];
function seated(t,d) {
  const breath=Math.sin(t*tau/7), glance=Math.sin(t*tau/7-.4);
  const p={
    seat:d===1?[1,0]:[0,1], hips:[-d*.040,.101,-.273],
    // Euler angles in YXZ order, stored as [pitch,yaw,roll].
    pelvis:[-.22,.055*d,0],
    chest:[.075-.041*breath,.13*d*glance,-.016*breath],
    head:[-.03-.04*breath,d*(-.17+.35*glance),.035*glance],
  };
  for(const side of sides) {
    const sign=side==='Left'?1:-1, near=sign===-d;
    p[side+'Foot']=near?[sign*.516,-.115,-.025]:[sign*.125,.108,.365];
    p[side+'Sole']=[near?.45:-.79,sign*.09,0];
    p[side+'FreeAnkle']=[near?1:0];
    p[side+'Knee']=near?[sign, .50,-.20]:[sign*.55,.67,1];
    p[side+'Hand']=near?[sign*.231,.233+.004*breath,-.235]:[sign*.198,.079,-.407];
    p[side+'Fingers']=near?[sign*.36,-.55,.72]:[sign*.08,-.65,-.75];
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
    hips:[rail*.115+.017*follow,.629-.105*Math.abs(rail)+.044*swell,.016+.048*follow],
    pelvis:[.14+.08*Math.abs(rail)-.043*swell,-1.30+.19*rail,.11*rail],
    chest:[.10-.07*swell,.28+.37*rail,.11*rail-.042*follow],
    head:[-.13+.06*swell,.77+.22*rail,.085*rail],
    LeftFoot:[.063,.117,.374], RightFoot:[-.047,.120,-.352],
    LeftSole:[0,-.91,0],RightSole:[0,-1.55,0],LeftFreeAnkle:[0],RightFreeAnkle:[0],
    LeftKnee:[-.73,-.12,.83],RightKnee:[-.96,0,-.15],
    LeftHand:[-.085-.18*rail,.967+.102*swell+.19*rail,.544-.088*rail],
    RightHand:[.136-.22*rail,.974-.09*swell-.205*rail,-.49+.08*rail],
    LeftElbow:[.89,-.31,.26],RightElbow:[.93,-.29,-.22],
    LeftFingers:[-.18,-.48,.89],RightFingers:[-.18,-.38,-.90],
  };
  return p;
}

const prone=brace(), trim=ride(0), press=structuredClone(prone), tuck=structuredClone(trim);
press.hips=[0,.218,-.045];press.pelvis=[1.13,-.04,0];press.chest=[-.17,.05,0];press.head=[-.50,.16,0];
tuck.hips=[.012,.402,-.088];tuck.pelvis=[1.30,-.25,-.04];tuck.chest=[.08,.12,-.03];tuck.head=[-.48,.60,0];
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
land.hips=[.016,.481,.008];land.pelvis=[.55,-1.17,-.03];land.chest=[.13,.37,0];land.head=[-.39,.60,0];
land.LeftHand=[-.075,.41,.46];land.RightHand=[-.47,.47,-.20];land.RightElbow=[-.98,.05,-.55];
function pop(t) {
  const p=sequence(t,[[0,prone],[.21,press],[.47,tuck],[.66,land],[1,trim]]);
  // Sweep the leading ankle around the hip as the rear sole takes the load.
  // A straight line from tail to nose passes through the flexed knee.
  for(const side of sides) {
    const front=side==='Left',sign=front?1:-1;
    const slide=front?smooth(t,.045,.74):smooth(t,.015,.48);
    const arc=Math.sin(Math.PI*slide);
    p[side+'Foot']=blendVector(prone[side+'Foot'],trim[side+'Foot'],slide);
    p[side+'Foot'][0]+=sign*(front?.44:.11)*arc;
    p[side+'Foot'][1]+=(front?.008:.003)*arc;
    p[side+'Sole']=blendVector(prone[side+'Sole'],trim[side+'Sole'],slide);
    p[side+'Knee']=blendVector(prone[side+'Knee'],trim[side+'Knee'],slide);
    p[side+'Knee'][0]+=sign*1.26*arc;
    p[side+'Knee'][2]+=.72*arc;
  }
  const swing=smooth(t,.35,.91);
  p.RightHand[0]-=.15*Math.sin(Math.PI*swing);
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
lowered.hips=[.014,.433,-.10];lowered.chest=[.22,.19,-.06];
function exit(t) { return sequence(t,[[0,trim],[.40,finish],[1,lowered]]); }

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
  fold.hips=[d*.032,.218,-.13];fold.pelvis=[.65,d*.14,0];fold.chest=[.48,0,0];
  fold[near+'Foot']=[-d*.455,.087,-.33];fold[near+'Knee']=[-d*.85,.18,1];
  fold[far+'Foot']=[d*.14,.118,.40];fold[far+'Knee']=[d*1.5,.2,.65];
  gather.hips=[d*.035,.292,-.15];gather.pelvis=[.89,d*.12,0];gather.chest=[.35,0,0];
  gather[near+'Foot']=[-d*.19,.166,-.52];gather[far+'Foot']=[d*.51,.196,-.11];
  fold[near+'FreeAnkle']=[.92];fold[far+'FreeAnkle']=[0];
  gather[near+'FreeAnkle']=[.72];gather[far+'FreeAnkle']=[.94];
  gather[near+'Knee']=[-d*.39,-.70,1];gather[far+'Knee']=[d*.50,-.72,1];
  for (const side of sides) {
    const sign=side==='Left'?1:-1;
    fold[side+'Hand']=[sign*.195,.115,.60];gather[side+'Hand']=[sign*.18,.060,.54];
    fold[side+'Fingers']=[sign*.22,-.35,.91];gather[side+'Fingers']=[sign*.13,-.25,.96];
  }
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
    return t>0&&t<.28?liftHands(p,Math.sin(Math.PI*t/.28)**2):p;
  }
  function settle(t) {
    const p=sequence(t,[[0,lowered],[.36,kneeling],[.55,gather],[.76,fold],[1,sit]]);
    if(t<.36) {
      const arc=Math.sin(Math.PI*smooth(t,0,.36));
      p.LeftFoot[0]+=.24*arc;
      p.RightHand[0]-=.12*arc;
      p.LeftKnee[0]+=.82*arc;
      p.hips[1]+=.085*arc;
    }
    // The far hand passes above the returning toes as the rider sits back.
    const clearToes=smooth(t,.60,.71)*(1-smooth(t,.77,.89));
    p[far+'Hand'][1]+=.145*clearToes;
    p[far+'Hand'][0]+=d*.096*clearToes;
    return t>.72&&t<1?liftHands(p,Math.sin(Math.PI*(t-.72)/.28)**2):p;
  }
  choreography.push(
    {name:'Lineup'+side,seconds:7,pose:t=>seated(t*7,d)},
    {name:'PaddleOut'+side,seconds:PADDLE_OUT_SECONDS,pose:mount},
    {name:'Settle'+side,seconds:1.62,pose:settle},
  );
}
