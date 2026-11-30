import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the shipped rider mesh has weighted thighs, calves and feet on both sides', () => {
  const glb = readFileSync(new URL('../src/art/plover-surfer.glb', import.meta.url));
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
  const bin = glb.subarray(28 + jsonLength);
  const meshNode = gltf.nodes.find((node: {skin?: number}) => node.skin !== undefined);
  const skin = gltf.skins[meshNode.skin];
  const weighted = new Set<string>();
  for (const primitive of gltf.meshes[meshNode.mesh].primitives) {
    const joints = gltf.accessors[primitive.attributes.JOINTS_0];
    const weights = gltf.accessors[primitive.attributes.WEIGHTS_0];
    const indices = gltf.bufferViews[joints.bufferView], values = gltf.bufferViews[weights.bufferView];
    assert.ok([5121,5123].includes(joints.componentType));
    assert.equal(weights.componentType,5126);
    const bytes = joints.componentType === 5121 ? 1 : 2;
    for (let vertex = 0; vertex < joints.count; vertex++) {
      const first = (indices.byteOffset ?? 0) + (joints.byteOffset ?? 0) + vertex * (indices.byteStride ?? 4*bytes);
      const strength = (values.byteOffset ?? 0) + (weights.byteOffset ?? 0) + vertex * (values.byteStride ?? 16);
      for (let i=0; i<4; i++) {
        if (bin.readFloatLE(strength + 4*i) <= 0.1) continue;
        const index = bin.readUIntLE(first + i*bytes,bytes);
        weighted.add(gltf.nodes[skin.joints[index]].name);
      }
    }
  }
  for (const side of ['Left','Right']) for (const part of ['UpLeg','Leg','Foot','ToeBase']) {
    assert.ok(weighted.has(side+part), 'Missing weighted geometry for '+side+part);
  }
});
