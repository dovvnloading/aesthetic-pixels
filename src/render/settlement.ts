import * as THREE from 'three';

/** Original, compact surf-camp meshes. Static children can be material-batched. */
export function createSettlement(groundHeight: (x: number, z: number) => number) {
  const group = new THREE.Group();
  group.name = 'Sunwashed surf camp';
  const material = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: .93, metalness: 0, flatShading: true });
  const plaster = material('#e3c58c');
  const timber = material('#825539');
  const honey = material('#b38153');
  const darkWood = material('#493b30');
  const clay = material('#ad573d');
  const tile = material('#d27b51');
  const cream = material('#f1dcb0'); cream.side = THREE.DoubleSide;
  const teal = material('#548984'); teal.side = THREE.DoubleSide;
  const ink = material('#2b4b53');
  const leaf = material('#497356'); leaf.side = THREE.DoubleSide;
  const glass = material('#2c4953');
  glass.emissive.set('#ffcb7d'); glass.emissiveIntensity = 0;
  let signMaterial: THREE.Material = cream;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#eacb92'; ctx.fillRect(0, 0, 768, 256);
      ctx.fillStyle = '#dfbf85'; for (let y = 24; y < 256; y += 39) ctx.fillRect(0, y, 768, 3);
      ctx.strokeStyle = '#734e35'; ctx.lineWidth = 12; ctx.strokeRect(12, 12, 744, 232);
      ctx.fillStyle = '#324f4f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 150px Georgia, serif'; ctx.fillText('SURF', 384, 106);
      ctx.font = 'bold 30px sans-serif'; ctx.fillText('B O A R D S  &  B R E W S', 384, 210);
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.NearestFilter;
      signMaterial = new THREE.MeshStandardMaterial({ map: texture, roughness: .95 });
    }
  }

  function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    const result = new THREE.Mesh(geo, mat); result.position.set(x, y, z);
    result.castShadow = true; result.receiveShadow = true; parent.add(result); return result;
  }
  const box = (parent: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => mesh(new THREE.BoxGeometry(w, h, d), m, parent, x, y, z);
  function beam(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, width: number, m: THREE.Material = timber) {
    const v = b.clone().sub(a), mid = a.clone().add(b).multiplyScalar(.5);
    const result = box(parent, m, width, v.length(), width, mid.x, mid.y, mid.z);
    result.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); return result;
  }
  function panel(parent: THREE.Object3D, points: number[], m: THREE.Material) {
    const g = new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.computeVertexNormals();return mesh(g,m,parent);
  }
  function plant(parent: THREE.Object3D, x: number, y: number, z: number, size = 1) {
    mesh(new THREE.CylinderGeometry(.4 * size, .27 * size, .65 * size, 7), clay, parent, x, y + .325 * size, z);
    mesh(new THREE.CylinderGeometry(.43 * size, .43 * size, .10 * size, 7), honey, parent, x, y + .62 * size, z);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.399, len = (.7 + (i % 3) * .15) * size, dx = Math.cos(a), dz = Math.sin(a);
      panel(parent, [x,y+.62*size,z,x+dx*len-dz*.14*size,y+1.2*size,z+dz*len+dx*.14*size,x+dx*len*.77,y+1.44*size,z+dz*len*.77], leaf);
    }
  }
  function lantern(parent: THREE.Object3D, x: number, y: number, z: number, size = 1) {
    box(parent, darkWood, .53*size, .11*size, .5*size, x,y+.37*size,z);
    box(parent, glass, .35*size, .52*size, .34*size, x,y,z);
    box(parent, darkWood, .48*size, .10*size, .46*size, x,y-.31*size,z);
    for(const a of [-1,1])for(const b of [-1,1])box(parent,darkWood,.055*size,.65*size,.055*size,x+a*.20*size,y,z+b*.19*size);
    mesh(new THREE.TorusGeometry(.14*size,.025*size,4,8),darkWood,parent,x,y+.57*size,z);
  }
  function board(parent: THREE.Object3D, x: number, y: number, z: number, m: THREE.Material, lean: number, height = 3.0) {
    const g = new THREE.Group(); g.position.set(x,y,z);g.rotation.set(-.10,0,lean);parent.add(g);
    const s = new THREE.Shape();s.moveTo(0,height);s.bezierCurveTo(.38,height*.93,.47,height*.52,.31,.08);s.quadraticCurveTo(0,-.06,-.31,.08);s.bezierCurveTo(-.47,height*.52,-.38,height*.93,0,height);
    const geo = new THREE.ExtrudeGeometry(s,{depth:.12,bevelEnabled:false,curveSegments:7});mesh(geo,m,g);
    box(g,cream,.055,height*.82,.014,0,height*.48,.132);
    const fin = panel(g,[-.08,.4,.13,-.08,.72,.13,-.08,.53,.42],ink);fin.castShadow=false;
  }

  const hut = new THREE.Group();const hx=-39,hz=-10,base=groundHeight(hx,hz);
  hut.position.set(hx,base,hz);group.add(hut);
  box(hut,darkWood,8.35,.35,6.4,0,-.12,0);
  box(hut,plaster,8,3.55,6,0,1.73,0);
  for(const x of [-4.04,0,4.04])box(hut,timber,.18,3.8,.20,x,1.8,3.02);
  for(const z of [-3.03,0,3.03])box(hut,timber,.20,3.8,.18,4.03,1.8,z);
  box(hut,honey,8.15,.2,.22,0,.42,3.05);box(hut,timber,8.25,.22,.22,0,3.42,3.06);
  box(hut,timber,.22,.22,6.15,4.05,3.42,0);
  panel(hut,[-4,3.48,3.01,4,3.48,3.01,0,5.83,3.01],plaster);
  panel(hut,[4,3.48,-3.01,-4,3.48,-3.01,0,5.83,-3.01],plaster);
  beam(hut,new THREE.Vector3(-4.1,3.45,3.1),new THREE.Vector3(0,5.91,3.1),.19,timber);
  beam(hut,new THREE.Vector3(0,5.91,3.1),new THREE.Vector3(4.1,3.45,3.1),.19,timber);
  box(hut,timber,.18,2.40,.18,0,4.67,3.09);
  for(const side of [-1,1]) {
    const x1=side*4.62,y1=3.62,x2=0,y2=6.12,z0=-3.68,z1=3.74;
    const points=side<0?[x1,y1,z0,x1,y1,z1,x2,y2,z1,x1,y1,z0,x2,y2,z1,x2,y2,z0]:[x1,y1,z1,x1,y1,z0,x2,y2,z0,x1,y1,z1,x2,y2,z0,x2,y2,z1];
    panel(hut,points,clay);
    beam(hut,new THREE.Vector3(x1,y1,z0),new THREE.Vector3(x1,y1,z1),.24,timber);
    for(let row=0;row<7;row++) {
      const t=(row+.18)/7,x=x1*(1-t),y=y1+(y2-y1)*t+.06;
      box(hut,row%2?tile:clay,.20,.12,7.52,x,y,.03).rotation.z=-side*.49;
    }
    for(let n=0;n<13;n++) {
      const z=-3.5+n*.58;
      beam(hut,new THREE.Vector3(x1,y1+.09,z),new THREE.Vector3(0,y2+.07,z),.045,n%2?tile:clay);
    }
  }
  box(hut,tile,.35,.22,7.65,0,6.17,.03);
  for(let z=-3.5;z<3.6;z+=.65)box(hut,clay,.42,.14,.09,0,6.3,z);
  box(hut,darkWood,1.66,2.69,.17,-.36,1.34,3.10);
  box(hut,teal,1.32,2.40,.13,-.36,1.29,3.22);
  box(hut,glass,.91,.87,.03,-.36,1.93,3.30);
  box(hut,cream,.04,.84,.035,-.36,1.93,3.33);box(hut,cream,.88,.04,.035,-.36,1.93,3.33);
  mesh(new THREE.SphereGeometry(.065,6,4),honey,hut,.13,1.13,3.33);
  for(const x of [-2.64,2.30]) {
    box(hut,darkWood,1.59,1.51,.16,x,2.02,3.10);box(hut,glass,1.27,1.18,.04,x,2.02,3.20);
    box(hut,cream,.075,1.28,.06,x,2.02,3.24);box(hut,cream,1.35,.075,.06,x,2.02,3.24);
    box(hut,honey,1.86,.13,.45,x,1.24,3.22);
  }
  box(hut,darkWood,.12,1.48,2.20,4.09,2.05,-.15);box(hut,glass,.035,1.16,1.84,4.17,2.05,-.15);
  box(hut,cream,.04,1.25,.08,4.20,2.05,-.15);box(hut,cream,.04,.08,1.94,4.20,2.05,-.15);
  box(hut,timber,4.25,1.31,.21,0,4.31,3.20);
  mesh(new THREE.PlaneGeometry(4.0,1.13),signMaterial,hut,0,4.31,3.32);
  for(let i=0;i<11;i++)box(hut,i%3?honey:timber,8.5,.13,.29,0,.10,3.20+i*.29);
  for(const x of [-3.9,3.9]) {
    box(hut,timber,.20,3.10,.20,x,1.58,6.15);
    beam(hut,new THREE.Vector3(x,.14,6.15),new THREE.Vector3(x,.14,3.1),.15,darkWood);
    beam(hut,new THREE.Vector3(x,2.95,6.15),new THREE.Vector3(x+(x<0?.8:-.8),3.45,6.15),.12,honey);
  }
  box(hut,honey,8.15,.16,.18,0,3.13,6.15);
  for(let i=0;i<12;i++) {
    const x0=-4.15+i*8.3/12,x1=x0+8.3/12,m=i%2?cream:teal;
    panel(hut,[x0,3.67,3.0,x0,3.02,6.25,x1,3.02,6.25,x0,3.67,3.0,x1,3.02,6.25,x1,3.67,3.0],m);
    panel(hut,[x0,3.02,6.25,x0,2.77,6.25,(x0+x1)/2,2.68,6.25,x0,3.02,6.25,(x0+x1)/2,2.68,6.25,x1,2.77,6.25,x0,3.02,6.25,x1,2.77,6.25,x1,3.02,6.25],m);
  }
  const lowerGround=groundHeight(hx,hz+8.3),rise=Math.max(.65,base+.16-lowerGround);
  for(let i=0;i<6;i++)box(hut,i%2?honey:timber,2.42,.18,.46,0,.10-i*rise/6,6.50+i*.43);
  beam(hut,new THREE.Vector3(-1.26,1.02,6.4),new THREE.Vector3(-1.26,1.02-rise,8.82),.11,timber);
  beam(hut,new THREE.Vector3(1.26,1.02,6.4),new THREE.Vector3(1.26,1.02-rise,8.82),.11,timber);
  for(const x of [-1.26,1.26])for(const i of [0,5])box(hut,timber,.10,.95,.10,x,.55-i*rise/6,6.50+i*.43);
  for(const [x,m,a,h] of [[-5.0,tile,-.09,3.25],[-4.35,teal,.06,3.0],[-3.65,cream,.12,2.8]] as const)board(hut,x,.25,3.48,m,a,h);
  box(hut,timber,2.6,.14,.22,-4.36,1.18,3.61);box(hut,darkWood,2.6,.16,.22,-4.36,.22,3.61);
  plant(hut,3.25,.18,5.48,.8);plant(hut,-3.1,.18,5.43,.63);
  lantern(hut,-3.97,2.35,6.15,.82);lantern(hut,3.97,2.35,6.15,.82);
  mesh(new THREE.CylinderGeometry(.68,.68,.11,10),honey,hut,2.12,1.12,4.62);
  for(let i=0;i<3;i++)beam(hut,new THREE.Vector3(2.12+Math.cos(i*2.1)*.24,.15,4.62+Math.sin(i*2.1)*.24),new THREE.Vector3(2.12+Math.cos(i*2.1)*.45,1.08,4.62+Math.sin(i*2.1)*.45),.11,timber);
  mesh(new THREE.CylinderGeometry(.12,.10,.22,8),cream,hut,2.02,1.28,4.55);
  mesh(new THREE.CylinderGeometry(.27,.35,.10,8),teal,hut,2.35,1.23,4.77);
  for(const z of [4.22,5.1]){mesh(new THREE.CylinderGeometry(.32,.32,.12,8),honey,hut,1.0,.62,z);for(const x of [.82,1.18])box(hut,timber,.10,.54,.1,x,.31,z);}

  const gear = new THREE.Group();gear.position.set(-46.0,groundHeight(-46,-3.2),-3.2);gear.rotation.y=-.17;group.add(gear);
  box(gear,timber,3.3,2.4,2.8,0,1.2,0);
  for(let x=-1.5;x<=1.5;x+=.3)box(gear,honey,.035,2.30,.05,x,1.2,1.43);
  box(gear,darkWood,1.55,1.45,.08,.2,1.65,1.48);box(gear,teal,1.38,1.3,.05,.2,1.65,1.53);
  const littleRoof=box(gear,teal,3.9,.20,3.5,0,2.65,0);littleRoof.rotation.x=-.13;
  for(let x=-1.7;x<=1.7;x+=.56){const ridge=box(gear,cream,.045,.045,3.5,x,2.77,0);ridge.rotation.x=-.13;}
  box(gear,honey,1.55,.15,.45,.2,.91,1.68);plant(gear,-1.35,0,2.0,.68);
  for(const [x,z] of [[2.35,.9],[2.35,-.2]]) {
    box(gear,honey,1.05,.82,.91,x,.41,z);
    for(const y of [.14,.42,.70])box(gear,timber,1.11,.06,.96,x,y,z);
    const diagonal=box(gear,timber,.075,.91,.06,x,.43,z+.49);diagonal.rotation.z=-.72;
  }

  const jetty = new THREE.Group();group.add(jetty);
  for(let i=0;i<31;i++)box(jetty,i%4?honey:timber,.32,.16,2.76,-28+i*.37,1.03,5);
  for(const z of [4.0,6.0])box(jetty,darkWood,11.7,.20,.17,-22.3,.81,z);
  for(const x of [-28,-24.7,-21.4,-17.0])for(const z of [3.7,6.3]) {
    mesh(new THREE.CylinderGeometry(.14,.19,3.35,7),timber,jetty,x,.65,z);
    mesh(new THREE.CylinderGeometry(.19,.19,.10,7),honey,jetty,x,2.36,z);
    const notch=mesh(new THREE.CylinderGeometry(.166,.166,.11,7),cream,jetty,x,1.97,z);notch.castShadow=false;
  }
  for(const z of [3.7,6.3])for(const [a,b] of [[-28,-24.7],[-24.7,-21.4],[-21.4,-17]]) {
    const path=new THREE.CatmullRomCurve3([new THREE.Vector3(a,2.0,z),new THREE.Vector3((a+b)/2,1.77,z),new THREE.Vector3(b,2.0,z)]);
    mesh(new THREE.TubeGeometry(path,6,.033,3,false),cream,jetty);
    beam(jetty,new THREE.Vector3(a,-.05,z),new THREE.Vector3(b,.82,z),.12,darkWood);
  }
  for(let i=0;i<11;i++)box(jetty,i%3?honey:timber,.32,.16,4.25,-18.1+i*.34,1.03,5);
  for(const z of [2.88,7.12])for(const x of [-18.2,-14.65])mesh(new THREE.CylinderGeometry(.14,.19,2.5,7),timber,jetty,x,.16,z);
  box(jetty,timber,.15,2.9,.15,-15.1,2.06,6.95);lantern(jetty,-15.1,3.24,6.95,.80);
  for(let i=0;i<3;i++)mesh(new THREE.SphereGeometry(.23,7,5),i%2?cream:tile,jetty,-20.6+i*.52,.64,6.55);
  const coil=mesh(new THREE.TorusGeometry(.36,.055,5,12),cream,jetty,-16.0,1.17,5.45);coil.rotation.x=Math.PI/2;

  const beach = new THREE.Group();beach.position.set(-32,.62,10);beach.rotation.y=-.25;group.add(beach);
  function chair(x:number,z:number,angle:number) {
    const c=new THREE.Group();c.position.set(x,0,z);c.rotation.y=angle;beach.add(c);
    for(const side of [-1,1]) {
      beam(c,new THREE.Vector3(side*.48,.06,-.6),new THREE.Vector3(side*.48,.90,.42),.10,honey);
      beam(c,new THREE.Vector3(side*.48,.06,.65),new THREE.Vector3(side*.48,.72,-.48),.10,timber);
      beam(c,new THREE.Vector3(side*.48,.65,-.4),new THREE.Vector3(side*.48,1.70,-.85),.10,honey);
      box(c,honey,.13,.08,.93,side*.51,.95,-.04);
    }
    for(let i=0;i<5;i++) {
      const x0=-.42+i*.168,x1=x0+.168,m=i%2?cream:teal;
      panel(c,[x0,.69,-.43,x0,.69,.42,x1,.69,.42,x0,.69,-.43,x1,.69,.42,x1,.69,-.43],m);
      panel(c,[x0,.69,-.43,x1,.69,-.43,x1,1.62,-.83,x0,.69,-.43,x1,1.62,-.83,x0,1.62,-.83],m);
    }
  }
  chair(-1.5,.2,-.10);chair(1.15,.4,.17);
  const parasol=new THREE.Group();parasol.position.set(-.1,0,-1.3);beach.add(parasol);
  mesh(new THREE.CylinderGeometry(.055,.085,3.8,6),honey,parasol,0,1.9,0);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6,b=(i+1)*Math.PI/6,m=i%2?cream:tile,r=2.35;
    panel(parasol,[0,3.9,0,Math.cos(b)*r,3.12,Math.sin(b)*r,Math.cos(a)*r,3.12,Math.sin(a)*r],m);
    beam(parasol,new THREE.Vector3(0,3.85,0),new THREE.Vector3(Math.cos(a)*r,3.10,Math.sin(a)*r),.025,honey);
  }
  mesh(new THREE.CylinderGeometry(.44,.44,.10,9),cream,beach,-.10,.58,.8);box(beach,honey,.11,.55,.11,-.1,.28,.8);
  mesh(new THREE.CylinderGeometry(.10,.09,.18,7),tile,beach,-.10,.73,.8);
  const towel=box(beach,cream,1.5,.025,2.6,2.0,.024,2.4);towel.rotation.y=-.22;
  for(const z of [1.35,3.45])box(beach,teal,1.48,.027,.13,2.0,.04,z).rotation.y=-.22;
  const sandals=box(beach,tile,.18,.055,.39,2.8,.04,3.70);sandals.rotation.y=-.3;
  box(beach,tile,.18,.055,.39,3.1,.04,3.7).rotation.y=-.1;

  return {
    group,
    setLight(mode: 'day' | 'dusk' | 'moon') {
      glass.color.set(mode==='day'?'#2c4953':'#be8a4c');
      glass.emissiveIntensity=mode==='day'?0:mode==='dusk'?1.15:1.85;
    },
  };
}
