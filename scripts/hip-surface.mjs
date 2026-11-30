import { MathUtils, Matrix3, Quaternion, Vector3 } from 'three';

import {hipClearance} from './hip-clearance.mjs';
import {legSurface} from './leg-surface.mjs';
import {thighSections} from './thigh-sections.mjs';

// Fit the flexed skin to rotated bind-space edges. Shared positions at texture
// seams participate in one solve, while their separate UVs and normals survive.
export function hipSurface(vertices,triangles) {
  const points=[],welded=new Map(),lookup=[];
  for(const vertex of vertices){
    const {x,y,z}=vertex;
    const key=[x,y,z].map(n=>Math.round(n*1e6)).join(',');
    if(!welded.has(key)){
      welded.set(key,points.length);
      points.push({vertex,rest:new Vector3(x,y,z),neighbors:new Set(),indices:[]});
    }
    const index=welded.get(key);lookup.push(index);points[index].indices.push(vertex);
  }
  const faces=[];
  for(let i=0;i<triangles.length;i+=3){
    const a=lookup[triangles[i]],b=lookup[triangles[i+1]],c=lookup[triangles[i+2]];
    if(a===b||a===c||b===c)continue;
    faces.push([a,b,c]);
    for(const [p,q] of [[a,b],[b,c],[c,a]]){points[p].neighbors.add(q);points[q].neighbors.add(p);}
  }
  const restoreGirth=thighSections(points,faces),fairLegs=legSurface(points,faces);
  const supportSections=thighSections(points,faces,true),clearFold=hipClearance(points,faces);
  const affected=points.filter(({rest:p})=>p.y>.23 && p.y<1.006 && Math.abs(p.x)<.237);
  const edge=new Vector3(),other=new Vector3(),candidate=new Vector3(),cross=new Vector3();
  return function fit(skinMatrix,contact,gluteFrames,seated) {
    for(const point of points){
      const matrix=skinMatrix(point.vertex);
      point.skin=matrix.clone();
      point.source=point.rest.clone().applyMatrix4(matrix);
      point.current=point.source.clone();
      point.rotation=new Quaternion().setFromRotationMatrix(matrix.extractRotation(matrix.clone())).normalize();
      point.normal=new Vector3();point.restNormal=new Vector3();
    }
    const active=new Set(affected);
    for(const p of affected){
      p.stencil=[];p.offset=new Vector3();p.sum=0;
      for(const id of p.neighbors){
        const n=points[id],length=edge.subVectors(p.rest,n.rest).length();
        if(length<1e-6)continue;
        const weight=1/length;
        other.copy(edge).applyQuaternion(n.rotation);
        edge.applyQuaternion(p.rotation).lerp(other,.5);
        p.offset.addScaledVector(edge,weight);p.sum+=weight;p.stencil.push([n,weight]);
      }
      // Keep the waist and the lowest thigh rings attached to their controls.
      const marginal=Math.max(0,(.402-p.rest.y)/.077,(p.rest.y-.925)/.081);
      const {x,y,z}=p.rest;
      const pad=MathUtils.smootherstep(y,.81,.858)*(1-MathUtils.smootherstep(y,.938,.99))
        *(1-MathUtils.smootherstep(z,-.055,.008))*MathUtils.smootherstep(Math.abs(x),.012,.047);
      const spacing=p.stencil.length/p.sum;
      p.density=MathUtils.clamp((.020/spacing)**2,.7,5);
      p.anchor=p.sum*(.011+3*marginal**2+1.6*pad)/p.density;
    }
    for(let iteration=0;iteration<245;iteration++){
      for(const p of affected){
        if(!p.sum)continue;
        candidate.copy(p.offset).addScaledVector(p.source,p.anchor);
        for(const [n,w] of p.stencil)candidate.addScaledVector(n.current,w);
        p.current.copy(candidate.divideScalar(p.sum+p.anchor));
      }
    }
    // The front of the hip shortens as the femur flexes. Let the cloth slide
    // along that crease so the raised thigh cannot turn through the waistband.
    for(const p of affected){
      const {x,y,z}=p.rest;
      const hipCrease=MathUtils.smoothstep(z,.014,.083)*MathUtils.smoothstep(y,.68,.775)
        *(1-MathUtils.smoothstep(y,.91,.985))*MathUtils.smoothstep(Math.abs(x),.018,.065);
      const kneeCrease=(1-MathUtils.smoothstep(z,-.04,.015))*MathUtils.smoothstep(y,.35,.435)
        *(1-MathUtils.smoothstep(y,.57,.655));
      p.crease=Math.max(hipCrease,kneeCrease)*Math.min(1,p.density/4);
    }
    for(let pass=0;pass<200;pass++)for(const p of affected){
      if(!p.crease || !p.sum)continue;
      candidate.set(0,0,0);
      for(const [n,w] of p.stencil)candidate.addScaledVector(n.current,w);
      p.current.lerp(candidate.divideScalar(p.sum),.38*p.crease);
    }
    // Keep pressure fitting at the hip crease. The knee hinge and femoral
    // twist controls already carry the lower sections without loss of volume.
    for(const p of affected){
      const anterior=MathUtils.smootherstep(p.rest.z,-.015,.07);
      const lower=MathUtils.lerp(.766,.647,anterior),upper=MathUtils.lerp(.864,.738,anterior);
      p.current.lerp(p.source,1-MathUtils.smootherstep(p.rest.y,lower,upper));
    }
    restoreGirth();
    fairLegs();
    supportSections();
    // Feather the support back into the inguinal crease and popliteal hollow.
    fairLegs(.32);
    for(const p of affected){
      const {y,z}=p.rest;
      // Preserve the shallow patellar dome above the narrowing front of the tibia.
      const patella=.0035*Math.exp(-(((y-.497)/.037)**2))*MathUtils.smootherstep(z,.010,.058);
      const shin=.0028*Math.exp(-(((y-.401)/.058)**2))*MathUtils.smootherstep(z,-.005,.038);
      p.current.add(edge.set(0,0,patella-shin).applyQuaternion(p.rotation));
    }
    // The thigh fairing above crosses the gluteal fold in a deep crouch.
    // Restore the rear envelope in each moving glute's own frame. Sliding
    // along the fold stays free, and the contact solve can still load the seat.
    const inverses=gluteFrames.map(m=>m.clone().invert()),rear=[];
    for(const p of affected){
      const {x,y,z}=p.rest,u=Math.abs(x),side=x>0?1:0;
      const h=y-.018*MathUtils.smootherstep(u,.05,.15);
      const patch=MathUtils.smootherstep(h,.765,.822)*(1-MathUtils.smootherstep(y,.949,.992))
        *MathUtils.smootherstep(u,.008,.045)*(1-MathUtils.smootherstep(u,.144,.192))
        *(1-MathUtils.smootherstep(z,-.035,.007));
      if(patch<1e-6)continue;
      const local=candidate.copy(p.current).applyMatrix4(inverses[side]);
      const bearing=seated?.62+.38*MathUtils.smootherstep(h,.810,.87):1;
      local.z+=(z-local.z)*.78*patch*bearing;
      p.current.copy(local.applyMatrix4(gluteFrames[side]));
      rear.push({p,patch});
    }
    // Even the curvature around the lower attachment in both directions.
    // All UV copies share these positions and use the same area normals.
    for(let pass=0;pass<24;pass++){
      for(const {p} of rear){
        p.offset.set(0,0,0);
        for(const [n,w] of p.stencil)p.offset.addScaledVector(n.current,w);
        p.offset.divideScalar(p.sum);
      }
      for(const {p,patch} of rear)p.current.lerp(p.offset,patch*(pass%2?-.16:.55));
    }
    clearFold();
    for(const p of points)contact(p.rest,p.current);
    // Use the posed surface normal, carrying the artist's original smoothing
    // offset onto it. Invert the shader's skin matrix for the glTF normal target.
    for(const [ia,ib,ic] of faces){
      const a=points[ia],b=points[ib],c=points[ic];
      if(!active.has(a)&&!active.has(b)&&!active.has(c))continue;
      for(const [pos,normal] of [['rest','restNormal'],['current','normal']]){
        cross.crossVectors(edge.subVectors(b[pos],a[pos]),other.subVectors(c[pos],a[pos]));
        for(const p of [a,b,c])p[normal].add(cross);
      }
    }
    const inverse=new Matrix3(),bias=new Quaternion(),normal=new Vector3();
    const position=new Float32Array(vertices.length*3),normals=new Float32Array(position.length);
    for(const p of points){
      const delta=p.current.clone().sub(p.source);
      if(delta.lengthSq()<1e-14)continue;
      inverse.setFromMatrix4(p.skin).invert();delta.applyMatrix3(inverse);
      const shade=active.has(p)&&p.restNormal.lengthSq()>0 && p.normal.lengthSq()>0;
      if(shade){p.restNormal.normalize();p.normal.normalize();}
      for(const v of p.indices){
        delta.toArray(position,v.i*3);
        if(!shade)continue;
        const transported=other.copy(p.restNormal).applyQuaternion(p.rotation);
        bias.setFromUnitVectors(transported,p.normal);
        normal.copy(v.normal).applyQuaternion(p.rotation).applyQuaternion(bias).applyMatrix3(inverse).normalize().sub(v.normal).toArray(normals,v.i*3);
      }
    }
    return {position,normals};
  };
}
