import * as THREE from 'three';
import type { SurfState } from '../sim/surf.ts';
import type { loadSurfer } from './surfer.ts';
import { DECK_HEIGHT, longboardGeometry } from './longboard.ts';

function longboard() {
  const geometry = longboardGeometry();
  const resin = new THREE.MeshStandardMaterial({color:'#f4dfa7',roughness:.45,metalness:0});
  // Board-local coordinates keep the stringer continuous across the raised nose.
  resin.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 deckPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n deckPoint=position;');
    shader.fragmentShader='varying vec3 deckPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float aa=max(fwidth(deckPoint.x)*.55,.001);
      float pin=1.-smoothstep(.025-aa,.025+aa,abs(deckPoint.x));
      float detail=1.-smoothstep(0.,.005+aa,abs(abs(deckPoint.x)-.055));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.38,.083,.031),pin*.91+detail*.42);
    `);
  };
  return new THREE.Mesh(geometry,resin);
}

export function createRider(surfer: Pick<Awaited<ReturnType<typeof loadSurfer>>, 'body' | 'update'>) {
  const rider=new THREE.Group();
  const board=longboard();
  board.receiveShadow=true;
  surfer.body.position.y=DECK_HEIGHT;
  rider.add(board,surfer.body);
  rider.rotation.order='YXZ';
  function update(s: SurfState) {
    rider.position.set(s.x,s.y,s.z);
    rider.rotation.set(-s.pitch,s.yaw,s.bank,'YXZ');
    surfer.update(s);
  }
  return {rider,update};
}
