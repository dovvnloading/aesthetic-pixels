import * as THREE from 'three';
import type { SurfState } from '../sim/surf.ts';
import { sampleWave } from '../sim/waves.ts';

type Point = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

export class SurferVisual {
  readonly group = new THREE.Group();
  readonly shadow: THREE.Mesh;
  readonly spray: THREE.InstancedMesh;
  private boardRoot = new THREE.Group();
  private bodyRoot = new THREE.Group();
  private torso: THREE.Mesh;
  private shorts: THREE.Mesh;
  private head: THREE.Group;
  private arms: THREE.Mesh[] = [];
  private legs: THREE.Mesh[] = [];
  private hands: THREE.Mesh[] = [];
  private feet: THREE.Mesh[] = [];
  private jointA = new THREE.Vector3();
  private jointB = new THREE.Vector3();
  private normal = new THREE.Vector3();
  private yawRotation = new THREE.Quaternion();
  private bankRotation = new THREE.Quaternion();
  private uprightRotation = new THREE.Quaternion();
  private inverseBodyRotation = new THREE.Quaternion();
  private footRotation = new THREE.Quaternion();
  private anchor = new THREE.Vector3();
  private dummy = new THREE.Object3D();
  private particleIndex = 0;
  private spawnAccumulator = 0;
  private lastTime = 0;
  private particles = Array.from({ length: 96 }, () => ({ x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, age: 100, maxAge: 1, size: 0.1 }));

  constructor() {
    this.group.name = 'Articulated surfer and longboard';
    this.group.add(this.boardRoot,this.bodyRoot);
    const skin = new THREE.MeshStandardMaterial({ color: '#ce956c', roughness: 1, flatShading: true });
    const shirt = new THREE.MeshStandardMaterial({ color: '#263e4a', roughness: 1, flatShading: true });
    const shorts = new THREE.MeshStandardMaterial({ color: '#3b6b68', roughness: 1, flatShading: true });
    const hair = new THREE.MeshStandardMaterial({ color: '#3e362d', roughness: 1, flatShading: true });
    const orange = new THREE.MeshStandardMaterial({ color: '#e7ac6b', roughness: 0.75, flatShading: true });
    const rail = new THREE.MeshStandardMaterial({ color: '#f9dfab', roughness: 0.8, flatShading: true });
    const stripe = new THREE.MeshStandardMaterial({ color: '#ad503c', roughness: 0.9 });
    const shape = new THREE.Shape();
    shape.moveTo(0,-1.98); shape.bezierCurveTo(0.42,-1.85,0.62,-0.75,0.5,0.65);
    shape.quadraticCurveTo(0.45,1.36,0.29,1.62); shape.lineTo(-0.29,1.62);
    shape.quadraticCurveTo(-0.45,1.36,-0.5,0.65); shape.bezierCurveTo(-0.62,-0.75,-0.42,-1.85,0,-1.98);
    const boardGeometry = new THREE.ExtrudeGeometry(shape,{ depth: 0.13, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.055, bevelThickness: 0.045, steps: 1, curveSegments: 8 });
    boardGeometry.rotateX(-Math.PI/2);
    const board = new THREE.Mesh(boardGeometry,[orange,rail]); board.castShadow=true; board.receiveShadow=true; this.boardRoot.add(board);
    const boardStripe = new THREE.Mesh(new THREE.BoxGeometry(0.12,0.015,3.25),stripe);
    boardStripe.position.set(0,0.185,0.10); this.boardRoot.add(boardStripe);
    const railPin = new THREE.Mesh(new THREE.BoxGeometry(0.017,0.016,2.4),rail); railPin.position.set(0.32,0.186,0.0); this.boardRoot.add(railPin);
    const deckpad = new THREE.Mesh(new THREE.BoxGeometry(0.49,0.02,0.43),rail); deckpad.position.set(0,0.187,-1.02);this.boardRoot.add(deckpad);
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.66,0.76,0.39),shirt); this.bodyRoot.add(this.torso);
    this.shorts = new THREE.Mesh(new THREE.BoxGeometry(0.53,0.27,0.36),shorts);this.bodyRoot.add(this.shorts);
    this.head=new THREE.Group();
    const face=new THREE.Mesh(new THREE.SphereGeometry(0.285,7,5),skin);face.scale.set(0.89,1.05,0.95);this.head.add(face);
    const hairCap=new THREE.Mesh(new THREE.SphereGeometry(0.29,7,4,0,Math.PI*2,0,Math.PI*0.64),hair);hairCap.position.y=0.065;this.head.add(hairCap);
    const nose=new THREE.Mesh(new THREE.BoxGeometry(0.085,0.09,0.09),skin);nose.position.set(0,-0.01,0.23);this.head.add(nose);
    this.bodyRoot.add(this.head);
    for(let i=0;i<4;i++) {
      const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.075,0.085,1,5),skin);this.arms.push(arm);this.bodyRoot.add(arm);
      const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.10,0.12,1,5),skin);this.legs.push(leg);this.bodyRoot.add(leg);
    }
    for(let i=0;i<2;i++) {
      const hand=new THREE.Mesh(new THREE.IcosahedronGeometry(0.11,0),skin);this.hands.push(hand);this.bodyRoot.add(hand);
      const foot=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.11,0.39),skin);this.feet.push(foot);this.bodyRoot.add(foot);
    }
    this.group.scale.setScalar(1.35);
    this.group.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=false;o.receiveShadow=true;}});
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1,18),new THREE.MeshBasicMaterial({ color:'#174e53',transparent:true,opacity:0.28,depthWrite:false,side:THREE.DoubleSide }));
    this.shadow.geometry.rotateX(-Math.PI/2); this.shadow.renderOrder=1;
    this.spray=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.15,0),new THREE.MeshBasicMaterial({color:'#f5edcd',transparent:true,opacity:0.78,depthWrite:false}),this.particles.length);
    this.spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.spray.frustumCulled=false;
    for(let i=0;i<this.particles.length;i++){this.dummy.scale.setScalar(0);this.dummy.updateMatrix();this.spray.setMatrixAt(i,this.dummy.matrix);}
  }

  private limb(mesh: THREE.Mesh, a: Point, b: Point) {
    this.jointA.set(...a);this.jointB.set(...b);
    mesh.position.copy(this.jointA).add(this.jointB).multiplyScalar(0.5);
    this.jointB.sub(this.jointA);mesh.scale.y=this.jointB.length();mesh.quaternion.setFromUnitVectors(UP,this.jointB.normalize());
  }

  update(s: SurfState, dt: number) {
    if(s.time<this.lastTime){for(const p of this.particles)p.age=100;this.spawnAccumulator=0;}
    this.lastTime=s.time;
    const water=sampleWave(s.x,s.z,s.time,s.breakDirection);
    this.group.position.set(s.x,s.y,s.z);
    this.normal.set(-water.dx,1,-water.dz).normalize();
    this.boardRoot.quaternion.setFromUnitVectors(UP,this.normal);
    this.yawRotation.setFromAxisAngle(UP,s.yaw);this.boardRoot.quaternion.multiply(this.yawRotation);
    this.bankRotation.setFromAxisAngle(new THREE.Vector3(0,0,1),s.bank*0.55);this.boardRoot.quaternion.multiply(this.bankRotation);
    const standing = s.mode==='ride' ? 1 : s.mode==='popup' ? Math.min(1,s.modeTime/0.82) : s.mode==='kickout' ? Math.max(0,1-s.modeTime/0.8) : 0;
    const k=standing*standing*(3-2*standing), inverse=1-k;
    // A standing human balances against gravity; it is not rigidly attached
    // to the board normal. On the face that normal pointed toward the camera,
    // collapsing head, torso and knees into the same pixels in the first pass.
    this.uprightRotation.copy(this.yawRotation);
    this.bankRotation.setFromAxisAngle(new THREE.Vector3(0,0,1),s.bank*0.18);
    this.uprightRotation.multiply(this.bankRotation);
    this.bodyRoot.quaternion.copy(this.boardRoot.quaternion).slerp(this.uprightRotation,k);
    this.inverseBodyRotation.copy(this.bodyRoot.quaternion).invert();
    const bend=0.10+Math.min(0.18,Math.abs(s.bank)*0.25);
    const sway=Math.sin(s.time*1.8)*0.025;
    this.torso.position.set(s.bank*0.15*k,0.47*inverse+(1.47-bend)*k,0.20*inverse+0.04*k);
    this.torso.rotation.set(Math.PI/2*inverse+0.10*k,0.38*k,-s.bank*0.12*k);
    this.shorts.position.set(-0.04*k,0.43*inverse+(1.03-bend)*k,-0.18*inverse-0.04*k);
    this.shorts.rotation.set(Math.PI/2*inverse,0.35*k,0);
    this.head.position.set(s.bank*0.19*k,0.62*inverse+(2.06-bend+sway)*k,0.81*inverse+0.12*k);
    this.head.rotation.set(-0.12*inverse,0.40*k,0);
    const mix=(a:Point,b:Point):Point=>[a[0]*inverse+b[0]*k,a[1]*inverse+b[1]*k,a[2]*inverse+b[2]*k];
    for(let i=0;i<2;i++) {
      const side=i?1:-1;
      const stroke=Math.sin(s.time*5.7+i*Math.PI)*(s.mode==='paddle'||s.mode==='approach'||s.mode==='catch'?1:0.13);
      const shoulder=mix([side*0.30,0.49,0.50],[side*0.32+s.bank*0.15,1.68-bend,0.02]);
      const elbow=mix([side*(0.55+stroke*0.10),0.25+Math.max(0,-stroke)*0.14,0.43+stroke*0.43],[side*0.72+s.bank*0.10,1.42-bend,side*0.39]);
      const wrist=mix([side*(0.67+stroke*0.08),0.18,0.08+stroke*0.79],[side*1.02+s.bank*0.1,1.48-bend+(side<0?0.13:0),side*0.63+0.14]);
      this.limb(this.arms[i*2],shoulder,elbow);this.limb(this.arms[i*2+1],elbow,wrist);this.hands[i].position.set(...wrist);
      const hip=mix([side*0.16,0.43,-0.28],[side*0.19,1.02-bend,-0.04]);
      this.anchor.set(side*0.25,0.29,side*0.63).applyQuaternion(this.boardRoot.quaternion).applyQuaternion(this.inverseBodyRotation);
      const knee=mix([side*0.17,0.29,-0.77],[side*0.40,0.64-bend*0.35+(this.anchor.y-.29)*.35,side*0.37+0.10]);
      const ankle=mix([side*0.16,0.27,-1.22],[this.anchor.x,this.anchor.y,this.anchor.z]);
      this.limb(this.legs[i*2],hip,knee);this.limb(this.legs[i*2+1],knee,ankle);
      this.feet[i].position.set(...ankle);
      this.footRotation.setFromAxisAngle(UP,(side<0?0.65:0.85)*k);
      this.feet[i].quaternion.copy(this.inverseBodyRotation).multiply(this.boardRoot.quaternion).multiply(this.footRotation);
    }
    this.shadow.position.set(s.x+0.32,water.height+0.028,s.z+0.16);
    this.shadow.quaternion.setFromUnitVectors(UP,this.normal).multiply(this.yawRotation);this.shadow.scale.set(0.85,1,2.6);
    this.updateSpray(s,dt);
  }

  private updateSpray(s: SurfState,dt: number) {
    const speed=Math.hypot(s.vx,s.vz);
    const riding=s.mode==='ride'||s.mode==='popup';
    this.spawnAccumulator+=dt*(riding?16+Math.abs(s.bank)*62:s.mode==='paddle'?8:0);
    while(this.spawnAccumulator>=1) {
      this.spawnAccumulator--;
      const p=this.particles[this.particleIndex++%this.particles.length];
      const side=(this.particleIndex%2?1:-1), bankSide=s.bank===0?side:-Math.sign(s.bank);
      const angle=s.time*43.12+this.particleIndex*2.3;
      p.x=s.x-Math.sin(s.yaw)*1.65+Math.cos(s.yaw)*side*0.48;
      p.z=s.z-Math.cos(s.yaw)*1.65-Math.sin(s.yaw)*side*0.48;
      p.y=0.05;p.age=0;p.maxAge=0.7+(Math.sin(angle)*0.5+0.5)*1.3;p.size=0.45+Math.min(speed,8)*0.075;
      const spray=riding?Math.abs(s.bank)*3:0.5;
      p.vx=Math.cos(s.yaw)*bankSide*spray-Math.sin(s.yaw)*0.4;p.vz=-Math.sin(s.yaw)*bankSide*spray-Math.cos(s.yaw)*0.4;p.vy=spray*0.48+0.22;
    }
    for(let i=0;i<this.particles.length;i++) {
      const p=this.particles[i];p.age+=dt;
      if(p.age>=p.maxAge){this.dummy.scale.setScalar(0);}else{
        p.x+=p.vx*dt;p.z+=p.vz*dt;p.vy-=dt*2.6;p.y=Math.max(0.035,p.y+p.vy*dt);
        const h=sampleWave(p.x,p.z,s.time,s.breakDirection).height;
        this.dummy.position.set(p.x,h+p.y,p.z);const life=1-p.age/p.maxAge;
        this.dummy.scale.set(p.size*(1+p.age),p.y>0.10?p.size*life:0.14*life,p.size*(1+p.age)*life);
        this.dummy.rotation.y=p.age;
      }
      this.dummy.updateMatrix();this.spray.setMatrixAt(i,this.dummy.matrix);
    }
    this.spray.instanceMatrix.needsUpdate=true;
  }
}
