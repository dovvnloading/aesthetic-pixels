import * as THREE from 'three';

/** Small silhouettes drift independently of the camera and break. */
export function createGulls() {
  const geometry=new THREE.BufferGeometry();
  const vertices: number[]=[];
  function triangle(...p:number[]) { vertices.push(...p); }
  for (const s of [-1,1]) {
    triangle(0,0,0,s*.44,.09,.04,s*.20,.045,.17);
    triangle(s*.44,.09,.04,s*.20,.045,.17,s*.83,.01,.14);
    triangle(s*.44,.09,.04,s*.83,.01,.14,s*1.05,-.08,.28);
  }
  triangle(-.10,0,0,.10,0,0,0,-.03,-.20);
  triangle(-.07,0,.02,.07,0,.02,0,-.01,.34);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const birds=Array.from({length:6},(_,i)=>{
    const mat=new THREE.ShaderMaterial({
      side:THREE.DoubleSide,
      uniforms:{t:{value:0},color:{value:new THREE.Vector3(.35,.39,.41)}},
      vertexShader:`uniform float t; void main(){ vec3 p=position;
        p.y+=pow(abs(p.x),1.3)*(sin(t*4.)*.22+.11)*(.35+.65*pow(max(0.,sin(t*.61)),2.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader:`uniform vec3 color; void main(){gl_FragColor=vec4(color,1.);}`,
    });
    const bird=new THREE.Mesh(geometry,mat);
    bird.scale.setScalar(.52+i*.072);
    return bird;
  });
  function update(time:number,night:number,camera:THREE.PerspectiveCamera,frame:THREE.Vector4) {
    birds.forEach((bird,i)=>{
      const t=time*.093+i*.78;
      const u=.37+.19*Math.sin(time*.041)+i*.024+.014*Math.sin(t+i);
      const v=.28+i*.009+Math.sin(t*.57+i*.6)*.016;
      const sx=(u-frame.z)/frame.x, sy=(v-frame.w)/frame.y;
      bird.position.set(sx*2-1,1-sy*2,.996).unproject(camera);
      bird.scale.setScalar((.48+i*.067)*camera.zoom);
      bird.rotation.y=camera.rotation.y+.45+Math.cos(t*.44)*.72;
      bird.rotation.x=.48;
      bird.rotation.z=Math.sin(t*.6)*.14;
      bird.material.uniforms.t.value=time+i*1.7;
      bird.material.uniforms.color.value.set(.39-night*.26,.42-night*.23,.43-night*.20);
    });
  }
  return { birds, update };
}