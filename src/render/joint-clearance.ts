import { BufferAttribute, SkinnedMesh } from 'three';

interface ClearanceField {
  bones: string[];
  poses: number[][];
  patches: number[][];
}

/** Apply the final, sparse joint corrections after the balance and IK pass. */
export function jointClearance(mesh: SkinnedMesh) {
  const field: ClearanceField | undefined = mesh.userData.jointClearance;
  if (!field) return undefined;
  const bones = field.bones.map(name => mesh.skeleton.getBoneByName(name)!);
  const descriptor = new Float64Array(bones.length * 6 + 3);
  const position = mesh.geometry.attributes.position as BufferAttribute;
  const normal = mesh.geometry.attributes.normal as BufferAttribute;
  const rest = position.clone(), restNormal = normal.clone();
  const touched: number[] = [];
  const dirty = new Uint8Array(position.count);
  const neighbors = new Int32Array(4), distance = new Float64Array(4);

  return () => {
    let k = 0;
    for (const bone of bones) {
      const { x, y, z, w } = bone.quaternion;
      // Two local axes represent rotation continuously across quaternion sign changes.
      descriptor[k++] = 1 - 2*(y*y + z*z);
      descriptor[k++] = 2*(x*y + z*w);
      descriptor[k++] = 2*(x*z - y*w);
      descriptor[k++] = 2*(x*y - z*w);
      descriptor[k++] = 1 - 2*(x*x + z*z);
      descriptor[k++] = 2*(y*z + x*w);
    }
    const hips = bones[0].position;
    descriptor[k++] = hips.x;
    descriptor[k++] = hips.y;
    descriptor[k] = hips.z;
    distance.fill(Infinity);
    for (let i = 0; i < field.poses.length; i++) {
      let d = 0;
      const pose = field.poses[i];
      for (let j = 0; j < descriptor.length && d < distance[3]; j++) {
        const delta = descriptor[j] - pose[j];
        d += delta * delta;
      }
      if (d >= distance[3]) continue;
      let slot = 3;
      while (slot > 0 && d < distance[slot-1]) {
        neighbors[slot] = neighbors[slot-1];
        distance[slot] = distance[slot-1];
        slot--;
      }
      neighbors[slot] = i;
      distance[slot] = d;
    }
    const wasDirty = touched.length > 0;
    for (const i of touched) {
      position.copyAt(i, rest, i);
      normal.copyAt(i, restNormal, i);
      dirty[i] = 0;
    }
    touched.length = 0;
    // Blend neighboring measured poses. Fade back to the base skin outside
    // the sampled motion, so a new animation cannot borrow a distant correction.
    const coverage = Math.max(0, 1 - distance[0]);
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      distance[i] = 1 / (1e-8 + distance[i]) ** 2;
      sum += distance[i];
    }
    for (let i = 0; i < 4; i++) {
      const weight = coverage * distance[i] / sum;
      if (weight < .00001) continue;
      const patch = field.patches[neighbors[i]];
      for (let j = 0; j < patch.length; j += 7) {
        const v = patch[j], p = weight / 100000, n = weight / 4096;
        if (!dirty[v]) { dirty[v] = 1; touched.push(v); }
        position.setXYZ(v, position.getX(v) + p*patch[j+1], position.getY(v) + p*patch[j+2], position.getZ(v) + p*patch[j+3]);
        normal.setXYZ(v, normal.getX(v) + n*patch[j+4], normal.getY(v) + n*patch[j+5], normal.getZ(v) + n*patch[j+6]);
      }
    }
    if (wasDirty || touched.length) {
      position.needsUpdate = true;
      normal.needsUpdate = true;
    }
  };
}
