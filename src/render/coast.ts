import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ART_DIRECTION, type ArtPalette, type LightMode } from './art-direction.ts';
import { createSettlement } from './settlement.ts';

type PaletteKey = 'sand' | 'stone' | 'grass' | 'leaf';
let seed = 719;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }

export function createCoast(palette: ArtPalette) {
  seed = ART_DIRECTION.seed;
  const group = new THREE.Group();
  group.name = 'Sunwashed surf island and beach settlement';
  const materials: THREE.MeshStandardMaterial[] = [];
  const material = (key: PaletteKey, shade = 1) => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(palette[key]).multiplyScalar(shade), roughness: 1, metalness: 0, flatShading: true });
    m.userData = { paletteKey: key, shade };
    materials.push(m);
    return m;
  };
  const sand = material('sand');
  const sandLight = material('sand', 1.07);
  const sandSide = material('sand', 0.83);
  const stone = [material('stone', 0.92), material('stone', 1.16), material('sand', 0.89)];
  const grass = [material('grass', 0.89), material('grass', 1.02), material('grass', 1.13)];
  const leaf = [material('leaf', 0.83), material('leaf'), material('grass', 0.88), material('grass', 1.06)];
  const wood = new THREE.MeshStandardMaterial({ color: '#927454', roughness: 1, flatShading: true });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#655b41', roughness: 1, flatShading: true });

  function addMesh(geometry: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  function slab(points: readonly [number, number][], top: number, bottom: number, topMaterial: THREE.Material, sideMaterial: THREE.Material) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geom = new THREE.ShapeGeometry(shape);
    geom.rotateX(-Math.PI / 2);
    addMesh(geom, topMaterial, 0, top, 0);
    const vertices: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i], [nx, nz] = points[(i + 1) % points.length];
      vertices.push(x, top, z, nx, top, nz, nx, bottom, nz, x, top, z, nx, bottom, nz, x, bottom, z);
    }
    const edge = new THREE.BufferGeometry();
    edge.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); edge.computeVertexNormals();
    addMesh(edge, sideMaterial);
  }

  slab(ART_DIRECTION.coast, 0.6, -3.2, sand, sandSide);
  const ridge: [number, number][] = ART_DIRECTION.coast.map(([x,z])=>[-43+(x+43)*.82,-3+(z+3)*.87]);
  // A broad sand cove holds the chairs, parasol and jetty below the hut.
  ridge[9]=[-35,3];ridge[10]=[-37,14];ridge[11]=[-39,20];
  slab(ridge, 2.4, 0.62, grass[0], stone[1]);
  function contains(x:number,z:number,points:readonly [number,number][]) {
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++) {
      const [a,b]=points[i],[c,d]=points[j];
      if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
    }
    return inside;
  }
  const hash=(x:number,z:number)=>{const n=Math.sin(x*127.1+z*311.7)*43758.5453;return n-Math.floor(n);};
  function noise(x:number,z:number) {
    const ix=Math.floor(x),iz=Math.floor(z);let fx=x-ix,fz=z-iz;fx=fx*fx*(3-2*fx);fz=fz*fz*(3-2*fz);
    const a=hash(ix,iz)*(1-fx)+hash(ix+1,iz)*fx,b=hash(ix,iz+1)*(1-fx)+hash(ix+1,iz+1)*fx;
    return a*(1-fz)+b*fz;
  }
  function edgeDistance(x:number,z:number) {
    let distance=100;
    for(let i=0;i<ridge.length;i++) {
      const [ax,az]=ridge[i],[bx,bz]=ridge[(i+1)%ridge.length],dx=bx-ax,dz=bz-az;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
      distance=Math.min(distance,Math.hypot(x-ax-t*dx,z-az-t*dz));
    }
    return distance;
  }
  function groundHeight(x:number,z:number) {
    if(!contains(x,z,ridge))return 0.62;
    const edge=Math.min(1,edgeDistance(x,z)/5);
    const north=4.7*Math.exp(-(((x+49)/10)**2)-(((z+29)/16)**2));
    const south=3.7*Math.exp(-(((x+48)/10)**2)-(((z-22)/13)**2));
    const hill=2.4+edge*(.7+north+south+noise(x*.13,z*.13)*.65);
    const foundation=1-Math.max(0,Math.min(1,(Math.hypot((x+39)*.85,z+10)-5)/5));
    return hill*(1-foundation)+3.15*foundation;
  }
  // A low, eroded hill field replaces the flat green plate. Broad color
  // patches describe sandy meadow, lush hollows and exposed dry shoulders.
  const landPositions:number[]=[],landColors:number[]=[];
  const groundMaterial=material('grass',1.04);groundMaterial.vertexColors=true;
  const cell=1.1;
  function landVertex(x:number,z:number) {
    landPositions.push(x,groundHeight(x,z)+0.015,z);
    const patch=noise(x*.22,z*.22), broad=noise(x*.067+8,z*.067);
    const shade=.76+patch*.21+broad*.17;
    const dry=Math.max(0,(broad-.54)*1.6);
    landColors.push(shade*(1+dry*.12),shade*(1-dry*.02),shade*(1-dry*.27));
  }
  for(let x=-64;x<-22;x+=cell)for(let z=-54;z<42;z+=cell) {
    const corners:[[number,number],[number,number],[number,number],[number,number]]=[[x,z],[x+cell,z],[x+cell,z+cell],[x,z+cell]];
    if(corners.every(([a,b])=>contains(a,b,ridge))) {
      for(const i of [0,2,1,0,3,2])landVertex(...corners[i]);
    }
  }
  const groundGeometry=new THREE.BufferGeometry();groundGeometry.setAttribute('position',new THREE.Float32BufferAttribute(landPositions,3));groundGeometry.setAttribute('color',new THREE.Float32BufferAttribute(landColors,3));groundGeometry.computeVertexNormals();
  addMesh(groundGeometry,groundMaterial);
  // Broken strata and undercut ledges at the exposed sandstone edge.
  for(let i=1;i<ridge.length-1;i++) {
    const [ax,az]=ridge[i],[bx,bz]=ridge[i+1],length=Math.hypot(bx-ax,bz-az),count=Math.max(2,Math.ceil(length/2.7));
    const nx=(bz-az)/length,nz=-(bx-ax)/length;
    for(let j=0;j<count;j++) {
      const t0=j/count,t1=(j+1)/count;
      const x0=ax+(bx-ax)*t0,z0=az+(bz-az)*t0,x1=ax+(bx-ax)*t1,z1=az+(bz-az)*t1;
      const overhang=.20+random()*.32,step=.95+random()*.30;
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute([
        x0,2.4,z0,x1,2.4,z1,x1+nx*overhang,step,z1+nz*overhang,
        x0,2.4,z0,x1+nx*overhang,step,z1+nz*overhang,x0+nx*overhang,step,z0+nz*overhang,
        x0+nx*overhang,step,z0+nz*overhang,x1+nx*overhang,step,z1+nz*overhang,x1+nx*.05,.63,z1+nz*.05,
        x0+nx*overhang,step,z0+nz*overhang,x1+nx*.05,.63,z1+nz*.05,x0+nx*.05,.63,z0+nz*.05,
      ],3));geo.computeVertexNormals();addMesh(geo,stone[(i+j)%stone.length]);
    }
  }
  const trailCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(-48,0,-42),new THREE.Vector3(-46,0,-29),new THREE.Vector3(-44,0,-21),new THREE.Vector3(-45,0,-7),new THREE.Vector3(-44,0,5),new THREE.Vector3(-45,0,17),new THREE.Vector3(-43,0,27)]);
  const trailPositions:number[]=[];
  for(let i=0;i<80;i++) {
    const points:THREE.Vector3[]=[];
    for(const t of [i/80,(i+1)/80]) {
      const p=trailCurve.getPoint(t),tangent=trailCurve.getTangent(t),w=.63+Math.sin(t*18)*.12;
      for(const side of [-1,1]) {const x=p.x+tangent.z*w*side,z=p.z-tangent.x*w*side;points.push(new THREE.Vector3(x,groundHeight(x,z)+.06,z));}
    }
    for(const n of [0,2,1,1,2,3])trailPositions.push(...points[n].toArray());
  }
  const trailGeometry=new THREE.BufferGeometry();trailGeometry.setAttribute('position',new THREE.Float32BufferAttribute(trailPositions,3));trailGeometry.computeVertexNormals();addMesh(trailGeometry,material('sand',.88));

  function rock(x: number, z: number, scale: number, y = 0.65) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const fac = 0.91 + Math.sin(px * 6.1 + pz * 4.7) * 0.11;
      pos.setXYZ(i, px * fac, py * 0.46 + Math.max(0, py) * 0.12, pz * fac);
    }
    geo.computeVertexNormals();
    const mesh = addMesh(geo, stone[Math.floor(random() * stone.length)], x, y + scale * 0.2, z);
    mesh.scale.set(scale * (0.9 + random() * 0.5), scale, scale * (0.6 + random() * 0.6));
    mesh.rotation.y = random() * Math.PI;
    mesh.rotation.z = (random() - 0.5) * 0.23;
  }
  // Distinct headland boulders, reef stacks and sandy pebbles.
  for (const [x,z,r] of [[-24,-35,2.6],[-24,-29,3.5],[-22,-24,2.5],[-24,-20,1.7],[-27,-18,2],[-18,-22,1.7],[-16,-25,1.1],[-33,13,2.2],[-33,18,2.8],[-37,24,2.4],[-39,27,1.5],[-37,-51,3.1],[-41,-47,2.6]]) rock(x,z,r);
  for(const [x,z,r] of [[-24,-29,2.3],[-22,-24,1.7],[-33,18,1.8],[-37,24,1.4]])rock(x-.25,z-.15,r,1.6);
  for (let i = 0; i < 26; i++) rock(-35 - random() * 5.5, -15 + random() * 28, 0.20 + random() * 0.5);

  function frond(length: number, width: number, lift: number, angle: number) {
    const vertices: number[] = [];
    const sections = 12;
    function vertex(t: number, side: number): [number,number,number] {
      const feather=0.83+Math.cos(t*Math.PI*sections)*0.17;
      const s = Math.sin(Math.PI * t) * width * side*feather;
      return [Math.cos(angle) * length * t - Math.sin(angle) * s, Math.sin(Math.PI * t) * lift - t * t * 1.5 + (side === 0 ? 0.12 : 0), Math.sin(angle) * length * t + Math.cos(angle) * s];
    }
    for (let i = 0; i < sections; i++) {
      const a = i / sections, b = (i + 1) / sections;
      for (const side of [-1, 1]) vertices.push(...vertex(a,0),...vertex(a,side),...vertex(b,side),...vertex(a,0),...vertex(b,side),...vertex(b,0));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geometry.computeVertexNormals();
    return geometry;
  }
  function palm(x: number, z: number, height: number, landHeight: number, bend: number) {
    if(!contains(x,z,ART_DIRECTION.coast)||(x>-47&&x<-32&&z>-16&&z<0))return;
    landHeight=groundHeight(x,z);
    const azimuth = random() * Math.PI * 2;
    const bx = Math.cos(azimuth) * bend, bz = Math.sin(azimuth) * bend;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x,landHeight,z),new THREE.Vector3(x+bx*0.17,landHeight+height*0.36,z+bz*0.17),new THREE.Vector3(x+bx*0.55,landHeight+height*0.75,z+bz*0.55),new THREE.Vector3(x+bx,landHeight+height,z+bz)]);
    addMesh(new THREE.TubeGeometry(curve, 7, 0.25 + height * 0.012, 5, false), wood);
    const count=7+Math.floor(random()*3);
    for (let n = 0; n < count; n++) {
      const a = azimuth + n * Math.PI * 2/count+(random()-.5)*.18;
      const geometry = frond(2.9 + random() * 2.2, 0.53 + random() * 0.28, 0.65 + random() * 0.85, a);
      const mesh = addMesh(geometry, leaf[n % leaf.length], x + bx, landHeight + height, z + bz);
      (mesh.material as THREE.Material).side = THREE.DoubleSide;
    }
    for (let n=0;n<3;n++) {
      const nut=addMesh(new THREE.IcosahedronGeometry(0.3,0),woodDark,x+bx+Math.cos(n*2.1)*0.35,landHeight+height-0.3,z+bz+Math.sin(n*2.1)*0.35);
      nut.scale.y=1.2;
    }
  }
  for (const [x,z,h,land,bend] of [
    [-34,-34,7.5,2.4,1.9],[-37,-29,9.2,2.4,2.1],[-40,-34,8.4,4,1.3],[-32,-25,6.8,2.4,1.5],
    [-41,-20,9.5,2.4,2.2],[-45,-26,7.4,4,1.6],[-47,-33,8.4,4,1.2],[-46,-10,8.8,2.4,2.2],
    [-48,-2,10.0,2.4,1.8],[-47,9,7.5,2.4,2.7],[-46,15,7.3,2.4,2.0],[-52,20,8.3,2.4,1.6],
    [-59,22,7.7,2.4,2.1],[-54,9,10.3,4,2.1],[-58,-5,10.5,4,2.3],[-55,-21,8.4,4,1.8],
    [-33,-48,7.5,2.4,1.3],[-38,-58,8.5,2.4,1.9],[-48,-50,9.3,4,2.0],[-58,-43,9.4,4,2.8],
    [-67,-29,9.8,4,2.0],[-67,9,8.9,4,1.7],[-71,-6,10.3,4,1.8],
  ]) palm(x,z,h,land,bend);
  for(const [x,z,h,b] of [[-49,-36,8.8,2.2],[-43,-40,7.5,1.7],[-47,26,8.2,2.1],[-39,28,7.1,1.7],[-36,15,6.8,2.5]])palm(x,z,h,groundHeight(x,z),b);

  // Lower broadleaf canopies give the grove a different shape below the palms.
  for(const [x,z,size] of [[-51,-23,2],[-45,-34,1.8],[-52,-3,2.2],[-47,9,1.8],[-49,24,2],[-40,28,1.7]]){
    const base=groundHeight(x,z);
    addMesh(new THREE.CylinderGeometry(.22,.34,size*1.7,5),wood,x,base+size*.85,z);
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7,r=size*(.35+random()*.38);
      const canopy=addMesh(new THREE.DodecahedronGeometry(1,0),leaf[i%leaf.length],x+Math.cos(a)*r,base+size*(1.5+random()*.35),z+Math.sin(a)*r);
      canopy.scale.set(size*.84,size*.61,size*.78);canopy.rotation.y=a;
    }
  }

  // Grove islands leave meadow, paths and sandy clearings between them.
  for(const [cx,cz,spread] of [[-49,-32,7],[-49,-18,5],[-52,-2,5],[-48,18,8],[-42,29,4]]) {
    for(let i=0;i<22;i++) {
      const a=random()*Math.PI*2,r=Math.sqrt(random())*spread,x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r;
      if(!contains(x,z,ridge)||Math.hypot(x+39,z+10)<7||(x>-49&&x<-43&&z>-7&&z<1))continue;
      const shrub=addMesh(new THREE.IcosahedronGeometry(1,i%4===0?1:0),leaf[i%leaf.length],x,groundHeight(x,z)+.5,z);
      const size=.65+random()*1.65;shrub.scale.set(size,.55+random()*.8,size*(.8+random()*.35));shrub.rotation.y=random()*Math.PI;
    }
  }
  // Fine dune grass silhouettes, clustered around the meadow margins.
  for(let i=0;i<170;i++) {
    const x=-30-random()*39,z=-58+random()*85;
    if(!contains(x,z,ridge)||noise(x*.12,z*.12)<.43||Math.hypot(x+39,z+10)<7||(x>-49&&x<-43&&z>-7&&z<1))continue;
    const y=groundHeight(x,z),vertices:number[]=[];
    for(let blade=0;blade<5;blade++) {
      const a=random()*Math.PI*2,h=.28+random()*.48,w=.08+random()*.06;
      const dx=Math.cos(a),dz=Math.sin(a);
      vertices.push(x-dz*w,y,z+dx*w,x+dx*.18,y+h,z+dz*.18,x+dz*w,y,z-dx*w);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();
    const m=grass[i%grass.length];m.side=THREE.DoubleSide;addMesh(geo,m);
  }
  // Tide pools cut into low sandstone shelves; tiny ledges break the beach rim.
  const poolMaterial=new THREE.MeshStandardMaterial({color:'#427f78',roughness:.32,metalness:0});
  for(const [x,z,size] of [[-23.5,-27,1.6],[-34.4,18.0,1.25],[-37.7,23.2,1.1]]) {
    const outline:[number,number][]=[[-1,-.4],[-.5,-.92],[.46,-.86],[1.1,-.12],[.6,.74],[-.5,.88],[-1.2,.25]].map(([a,b])=>[x+a*size,z+b*size]);
    slab(outline,1.03,.63,sandLight,stone[1]);
    const poolShape=new THREE.Shape(outline.map(([a,b])=>new THREE.Vector2(x+(a-x)*.61,-(z+(b-z)*.57))));
    const poolGeo=new THREE.ShapeGeometry(poolShape);poolGeo.rotateX(-Math.PI/2);addMesh(poolGeo,poolMaterial,0,1.045,0);
  }
  const settlement=createSettlement(groundHeight);
  group.add(settlement.group);

  // Consolidate static vegetation and terrain into a small, bounded draw set.
  group.updateMatrixWorld(true);
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const sourceMeshes:THREE.Mesh[]=[],originals=new Set<THREE.BufferGeometry>();
  group.traverse(o=>{if(o instanceof THREE.Mesh)sourceMeshes.push(o);});
  for (const child of sourceMeshes) {
    if (Array.isArray(child.material)) continue;
    const m=child.material as THREE.MeshStandardMaterial;
    let geo = child.geometry.clone().applyMatrix4(child.matrixWorld);
    if (geo.index) { const old = geo; geo = geo.toNonIndexed(); old.dispose(); }
    if (!m.map&&geo.hasAttribute('uv')) geo.deleteAttribute('uv');
    if (m.map&&!geo.hasAttribute('uv')) geo.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count*2),2));
    if (!m.vertexColors&&geo.hasAttribute('color'))geo.deleteAttribute('color');
    if (!geo.hasAttribute('normal')) geo.computeVertexNormals();
    const list = batches.get(child.material) ?? [];
    list.push(geo); batches.set(child.material,list);
    originals.add(child.geometry);child.removeFromParent();
  }
  originals.forEach(g=>g.dispose());
  for(const [m,geos] of batches) {
    const geo=mergeGeometries(geos,false);
    if (geo) { const mesh=new THREE.Mesh(geo,m); mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh); }
    geos.forEach(g=>g.dispose());
  }
  return {
    group,
    setLight(mode:LightMode){settlement.setLight(mode);},
    setPalette(next: ArtPalette) {
      for(const m of materials) m.color.set(next[m.userData.paletteKey as PaletteKey]).multiplyScalar(m.userData.shade as number);
    },
  };
}
