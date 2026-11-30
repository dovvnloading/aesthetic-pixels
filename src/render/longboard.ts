import * as THREE from 'three';

// A ring at each station carries the rocker through the middle of the deck.
// The flat working area rolls into a softer rail before meeting the bottom foil.
export const DECK_HEIGHT = .064;
const tail = -1.40, nose = 1.68;
export function boardSection(z: number) {
  const t = THREE.MathUtils.clamp((z-tail)/(nose-tail),0,1);
  const halfWidth = .312 * Math.pow(Math.max(0,4*t*(1-t)),.47) * (1+.07*(t-.5));
  const rocker = .102*Math.pow(Math.max(0,z/nose),3.2)+.047*Math.pow(Math.max(0,z/tail),3.5);
  return {halfWidth,rocker};
}
export function deckHeight(x: number,z: number) {
  if(z<tail||z>nose)return -Infinity;
  const {halfWidth,rocker}=boardSection(z);
  const u=Math.abs(x)/Math.max(halfWidth,.000001);
  if(u>1)return -Infinity;
  return DECK_HEIGHT + rocker - .040*(1-Math.pow(Math.max(0,1-u*u),.35));
}
export function longboardGeometry() {
  const positions: number[]=[], indices: number[]=[];
  const stations=80, facets=48;
  for(let i=1;i<stations;i++) {
    const t=(1-Math.cos(i*Math.PI/stations))*.5, z=THREE.MathUtils.lerp(tail,nose,t);
    const {halfWidth,rocker}=boardSection(z);
    for(let j=0;j<facets;j++) {
      const a=j*Math.PI*2/facets, s=Math.sin(a);
      const y=DECK_HEIGHT+rocker-.040+(s>=0?.040*Math.pow(s,.70):-.045*Math.pow(-s,.82));
      positions.push(halfWidth*Math.cos(a),y,z);
    }
  }
  for(let i=0;i<stations-2;i++) for(let j=0;j<facets;j++) {
    const a=i*facets+j,b=i*facets+(j+1)%facets;
    indices.push(a,b,a+facets,b,b+facets,a+facets);
  }
  // Close both ends at a single vertex so no internal or zero-area faces remain.
  for(const [z,start,first] of [[tail,0,true],[nose,(stations-2)*facets,false]] as const) {
    const tip=positions.length/3;positions.push(0,DECK_HEIGHT+boardSection(z).rocker-.040,z);
    for(let j=0;j<facets;j++){
      const a=start+j,b=start+(j+1)%facets;
      if(first)indices.push(tip,b,a);else indices.push(tip,a,b);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}
