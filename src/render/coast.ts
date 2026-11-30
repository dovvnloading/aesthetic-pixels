import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ART_DIRECTION, type ArtPalette } from './art-direction.ts';

type PaletteKey = 'sand' | 'stone' | 'grass' | 'leaf';
let seed = 719;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }

export function createCoast(palette: ArtPalette) {
  seed = ART_DIRECTION.seed;
  const group = new THREE.Group();
  group.name = 'Authored sandstone point and sheltered cove';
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
  const coral = new THREE.MeshStandardMaterial({ color: '#ce7551', roughness: 1, flatShading: true });
  const cream = new THREE.MeshStandardMaterial({ color: '#faf0c9', roughness: 1, flatShading: true });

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
  const ridge: [number, number][] = [[-85,-100],[-34,-100],[-36,-62],[-38,-51],[-33,-41],[-29,-32],[-28,-25],[-34,-18],[-41,-10],[-43,1],[-42,11],[-41,16],[-47,24],[-58,29],[-73,24],[-85,10]];
  slab(ridge, 2.4, 0.62, grass[0], stone[1]);
  const upland: [number, number][] = [[-85,-100],[-43,-100],[-44,-65],[-46,-51],[-41,-40],[-37,-30],[-41,-22],[-48,-15],[-51,0],[-52,14],[-59,20],[-75,18],[-85,5]];
  slab(upland, 4.0, 2.4, grass[1], grass[0]);

  function rock(x: number, z: number, scale: number, y = 0.65) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const fac = 0.91 + Math.sin(px * 6.1 + pz * 4.7) * 0.11;
      pos.setXYZ(i, px * fac, py * 0.7 + Math.max(0, py) * 0.22, pz * fac);
    }
    geo.computeVertexNormals();
    const mesh = addMesh(geo, stone[Math.floor(random() * stone.length)], x, y + scale * 0.2, z);
    mesh.scale.set(scale * (0.9 + random() * 0.5), scale, scale * (0.6 + random() * 0.6));
    mesh.rotation.y = random() * Math.PI;
    mesh.rotation.z = (random() - 0.5) * 0.23;
  }
  // Distinct headland boulders, reef stacks and sandy pebbles.
  for (const [x,z,r] of [[-24,-35,2.6],[-24,-29,3.5],[-22,-24,2.5],[-24,-20,1.7],[-27,-18,2],[-18,-22,1.7],[-16,-25,1.1],[-33,13,2.2],[-33,18,2.8],[-37,24,2.4],[-39,27,1.5],[-37,-51,3.1],[-41,-47,2.6]]) rock(x,z,r);
  for (let i = 0; i < 26; i++) rock(-35 - random() * 5.5, -15 + random() * 28, 0.20 + random() * 0.5);

  function frond(length: number, width: number, lift: number, angle: number) {
    const vertices: number[] = [];
    const sections = 7;
    function vertex(t: number, side: number): [number,number,number] {
      const s = Math.sin(Math.PI * t) * width * side;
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
    const azimuth = random() * Math.PI * 2;
    const bx = Math.cos(azimuth) * bend, bz = Math.sin(azimuth) * bend;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x,landHeight,z),new THREE.Vector3(x+bx*0.17,landHeight+height*0.36,z+bz*0.17),new THREE.Vector3(x+bx*0.55,landHeight+height*0.75,z+bz*0.55),new THREE.Vector3(x+bx,landHeight+height,z+bz)]);
    addMesh(new THREE.TubeGeometry(curve, 7, 0.25 + height * 0.012, 5, false), wood);
    for (let n = 0; n < 8; n++) {
      const a = azimuth + n * Math.PI * 0.25;
      const geometry = frond(3.6 + random() * 1.4, 0.57 + random() * 0.22, 0.6 + random() * 0.65, a);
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

  // Compact coastal foliage forms in irregular clusters, with exposed sand between.
  for (let i=0;i<65;i++) {
    const x=-41-random()*32, z=-63+random()*82;
    const isHigh=x<-52 || z<-22;
    const shrub=addMesh(new THREE.IcosahedronGeometry(1,0),leaf[i%leaf.length],x,(isHigh?4:2.4)+0.8,z);
    const size=1+random()*1.8; shrub.scale.set(size,0.8+random()*1.5,size*0.8); shrub.rotation.y=random()*Math.PI;
  }
  // Small beach shelter: hand-stitched coral and ivory parasol, two quiet towels.
  const umbrellaX=-36.7, umbrellaZ=-4.5;
  addMesh(new THREE.CylinderGeometry(0.075,0.1,3.1,6),wood,umbrellaX,2.14,umbrellaZ);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute([0,3.85,0,Math.cos(a)*2.2,3.0,Math.sin(a)*2.2,Math.cos(b)*2.2,3.0,Math.sin(b)*2.2],3)); geo.computeVertexNormals();
    const m=i%2?cream:coral; m.side=THREE.DoubleSide;
    addMesh(geo,m,umbrellaX,0,umbrellaZ);
  }
  const towel=addMesh(new THREE.BoxGeometry(1.2,0.045,2.2),cream,-35.4,0.64,-1.8); towel.rotation.y=-0.4;
  const towel2=addMesh(new THREE.BoxGeometry(1.1,0.05,2.0),coral,-38.0,0.64,-1.8); towel2.rotation.y=-0.25;
  const log=addMesh(new THREE.CylinderGeometry(0.22,0.3,3.8,7),woodDark,-34.8,0.85,4.3); log.rotation.set(0,0.5,Math.PI/2);

  // Consolidate static vegetation and terrain into a small, bounded draw set.
  group.updateMatrixWorld(true);
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const child of [...group.children]) {
    if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue;
    let geo = child.geometry.clone().applyMatrix4(child.matrixWorld);
    if (geo.index) { const old = geo; geo = geo.toNonIndexed(); old.dispose(); }
    if (geo.hasAttribute('uv')) geo.deleteAttribute('uv');
    if (!geo.hasAttribute('normal')) geo.computeVertexNormals();
    const list = batches.get(child.material) ?? [];
    list.push(geo); batches.set(child.material,list);
    child.geometry.dispose(); group.remove(child);
  }
  for(const [m,geos] of batches) {
    const geo=mergeGeometries(geos,false);
    if (geo) { const mesh=new THREE.Mesh(geo,m); mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh); }
    geos.forEach(g=>g.dispose());
  }
  return {
    group,
    setPalette(next: ArtPalette) {
      for(const m of materials) m.color.set(next[m.userData.paletteKey as PaletteKey]).multiplyScalar(m.userData.shade as number);
    },
  };
}
