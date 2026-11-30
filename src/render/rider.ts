import * as THREE from 'three';
import type { SurfState } from '../sim/surf.ts';
import type { loadSurfer } from './surfer.ts';

/** The original longboard outline, with a rounded rail and a continuous nose rocker. */
function longboard() {
  const outline = new THREE.Shape();
  outline.moveTo(0,-1.98);
  outline.bezierCurveTo(.42,-1.85,.62,-.75,.50,.65);
  outline.quadraticCurveTo(.45,1.36,.29,1.62);
  outline.lineTo(-.29,1.62);
  outline.quadraticCurveTo(-.45,1.36,-.50,.65);
  outline.bezierCurveTo(-.62,-.75,-.42,-1.85,0,-1.98);
  const geometry = new THREE.ExtrudeGeometry(outline,{
    depth:.035, bevelEnabled:true, bevelSegments:4, bevelSize:.035, bevelThickness:.027, curveSegments:24,
  });
  geometry.rotateX(-Math.PI/2);
  geometry.scale(.69,1,.85);
  const vertices=geometry.getAttribute('position');
  for(let i=0;i<vertices.count;i++){
    const z=vertices.getZ(i);
    vertices.setY(i,vertices.getY(i)+.085*Math.pow(Math.abs(z/1.68),3));
  }
  geometry.computeVertexNormals();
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

export function createRider(surfer: Awaited<ReturnType<typeof loadSurfer>>) {
  const rider=new THREE.Group();
  const board=longboard();
  board.receiveShadow=true;
  surfer.body.position.y=.064;
  rider.add(board,surfer.body);
  rider.rotation.order='YXZ';
  function update(s: SurfState) {
    rider.position.set(s.x,s.y-.105,s.z);
    rider.rotation.set(-s.pitch,s.yaw,s.bank,'YXZ');
    surfer.update(s);
  }
  return {rider,update};
}
