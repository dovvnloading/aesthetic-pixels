import * as THREE from 'three';

import {boardSection,DECK_HEIGHT,foilHeight,nose,tail} from '../sim/board-shape.ts';
export {boardSection,DECK_HEIGHT,deckHeight} from '../sim/board-shape.ts';

export function longboardGeometry() {
  const positions: number[]=[], indices: number[]=[];
  const stations=80, facets=48;
  for(let i=1;i<stations;i++) {
    const t=(1-Math.cos(i*Math.PI/stations))*.5, z=THREE.MathUtils.lerp(tail,nose,t);
    const {halfWidth,rocker}=boardSection(z);
    for(let j=0;j<facets;j++) {
      const a=j*Math.PI*2/facets, s=Math.sin(a);
      const y=foilHeight(rocker,s);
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
