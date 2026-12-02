import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationMixer } from 'three';
import { contactRig } from '../scripts/rider-contact.mjs';

test('male rider shares all surf clips and plants his supporting limbs on the deck', async () => {
  const rig = await contactRig(new URL('../src/art/male-surfer.glb', import.meta.url));
  const mixer = new AnimationMixer(rig.scene);
  assert.equal(rig.animations.length, 13);
  assert.equal(rig.mesh.skeleton.bones.length, 61);
  assert.equal(rig.mesh.morphTargetInfluences.length, 36);
  for (const [name, tags, phases] of [
    ['Trim', ['LeftFoot', 'RightFoot'], [.05, .5, .95]],
    ['CarveLeft', ['RightFoot'], [.05, .5, .85]],
    ['CarveRight', ['LeftFoot'], [.05, .5, .85]],
    ['LineupRight', ['Hips', 'LeftFoot', 'LeftHand'], [.1, .5, .9]],
    ['LineupLeft', ['Hips', 'RightFoot', 'RightHand'], [.1, .5, .9]],
    ['PopUp', ['LeftHand', 'RightHand'], [.05, .15]],
    ['Paddle', ['Hips'], [.05, .5, .95]],
  ] as const) {
    mixer.stopAllAction();
    const clip = rig.animations.find((a: {name:string}) => a.name === name)!;
    const action = mixer.clipAction(clip).play();
    action.paused = true;
    for (const phase of phases) {
      action.time = clip.duration * phase;
      mixer.update(0);
      const gaps = rig.measure();
      for (const tag of tags) {
        const gap = gaps[tag].gap;
        assert.ok(gap > -.006 && gap < .009, name + ' ' + tag + ' deck gap ' + gap);
      }
    }
  }
});
