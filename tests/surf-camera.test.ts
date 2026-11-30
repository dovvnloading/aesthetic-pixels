import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {SurfCamera} from '../src/render/surf-camera.ts';
import {SurfSimulation} from '../src/sim/surf.ts';
import {crestSurface,waterHeight} from '../src/sim/waves.ts';
import {replayInput} from '../src/qa/replay-input.ts';

test('the camera holds a clear view through two rides, a lineup reset and another passing set',()=>{
  const point=new Vector3();
  for(const direction of [1,-1] as const)for(const aspect of [390/844,1238/835,2.4]){
    for(const reducedMotion of [false,true]){
      const sim=new SurfSimulation(direction),view=new SurfCamera();
      let start=0;
      for(let tick=0;tick<4420;tick++){
        if(tick===1380||tick===3500){sim.reset();start=tick;}
        if(tick)sim.step(start===3500?undefined:replayInput(tick-start,direction));
        if(tick%3)continue;
        const s=sim.state;
        view.update(s,aspect,38,1,{reducedMotion});
        const eye=view.lens.position;
        assert.ok(eye.y>=crestSurface(eye.x,eye.z,s.time,direction)+.99,'camera entered the crest at '+tick);
        let tailX=0;
        for(const along of [-1.29,0,1.58]){
          const x=s.x+Math.sin(s.yaw)*along,z=s.z+Math.cos(s.yaw)*along,deck=s.y+along*Math.sin(s.pitch);
          point.set(x,deck+(along===0?.75:0),z).project(view.lens);
          assert.ok(Math.abs(point.x)<.94 && point.y>-.68 && point.y<.85,'board left the safe frame at '+tick);
          if(along<0)tailX=point.x;
          if(along>0 && s.mode==='recovery' && s.modeTime>.48){
            const widthInScreenHeights=.5*aspect*Math.abs(point.x-tailX);
            assert.ok(widthInScreenHeights>(aspect<.86?.17:.26),'end-on deck during the settle at '+tick);
          }
          const subject=Math.max(deck,waterHeight(x,z,s.time,direction))+(along===0?.3:.15);
          for(let j=1;j<=24;j++){
            const u=(j-.21)/24;
            const surface=waterHeight(x+(eye.x-x)*u,z+(eye.z-z)*u,s.time,direction);
            assert.ok(subject+(eye.y-subject)*u>surface+.035,'foreground water covered the rider at '+tick);
          }
        }
      }
      assert.equal(sim.state.rides,2);
    }
  }
});

test('paused photo adjustments, mirrored breaks and near-period resets frame the current board',()=>{
  const view=new SurfCamera(),sim=new SurfSimulation();
  for(let i=0;i<878;i++)sim.step(replayInput(i,1));
  view.update(sim.state,1.6,38,1,{});
  // The reset can advance the wave clock by less than a quarter of a
  // second while the rider moves tens of metres back outside.
  sim.reset(-1);
  for(const aspect of [.46,1.6,2.55])for(const angle of [30,78])for(const zoom of [.65,1.65]){
    view.update(sim.state,aspect,angle,zoom,{reducedMotion:true});
    const s=sim.state,p=new Vector3(s.x,s.y+.45,s.z).project(view.lens);
    assert.ok(Math.abs(p.x)<.5 && Math.abs(p.y)<.93);
    const before=view.lens.matrixWorld.clone();
    view.update(s,aspect,angle,zoom,{reducedMotion:true});
    assert.ok(view.lens.matrixWorld.equals(before));
    const {x,y,z,w}=view.artwork;
    assert.ok(z>=0&&w>=0&&x+z<=1.00001&&y+w<=1.00001);
  }
});

test('the nose visibly crosses the frame in a cutback and points down the shoulder again',()=>{
  for(const direction of [1,-1] as const) for(const aspect of [390/844,16/9,844/390]){
    const sim=new SurfSimulation(direction),camera=new SurfCamera(),point=new Vector3();
    for(let tick=0;tick<660;tick++){
      const steer=tick>=360&&tick<490?-direction:tick>=550?direction:0;
      sim.step({paddle:tick<270,steer,trim:0,kickOut:false,assist:false});
      const s=sim.state;
      camera.update(s,aspect,38,1,{});
      if(![359,489,548,659].includes(tick))continue;
      const screenX=(along:number)=>point.set(s.x+Math.sin(s.yaw)*along,s.y+Math.sin(s.pitch)*along,
        s.z+Math.cos(s.yaw)*along).project(camera.lens).x;
      const signedSpan=(screenX(1.68)-screenX(-1.40))*.5*aspect;
      const travel=tick===489||tick===548?-direction:direction;
      assert.ok(s.vx*travel>2 && signedSpan*travel>(aspect<1?.19:.30),'cutback silhouette at '+tick);
    }
  }
});
