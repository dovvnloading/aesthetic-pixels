import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationMixer } from 'three';
import { SurfSimulation } from '../src/sim/surf.ts';
import { replayInput } from '../src/qa/replay-input.ts';
import { riderIntersections } from '../scripts/rider-intersections.mjs';
import { contactRig } from '../scripts/rider-contact.mjs';

test('male rider plays his fitted clips and plants his supporting limbs on the deck', async () => {
  const rig = await contactRig(new URL('../src/art/male-surfer.glb', import.meta.url));
  const mixer = new AnimationMixer(rig.scene);
  assert.equal(rig.animations.length, 13);
  assert.equal(rig.mesh.skeleton.bones.length, 61);
  assert.ok(rig.mesh.morphTargetDictionary.JointFit00 !== undefined);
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

test('male skin stays clear through the 00:12 settle on either rail', async () => {
  const rig = await contactRig(new URL('../src/art/male-surfer.glb', import.meta.url));
  for (const direction of [-1, 1] as const) {
    const sim = new SurfSimulation(direction);
    rig.animator.update(sim.state);
    for (let tick = 0; tick < 720; tick++) {
      sim.step(replayInput(tick, direction), 1 / 60);
      rig.animator.update(sim.state);
    }
    rig.rider.updateMatrixWorld(true);
    const pairs = [...riderIntersections(rig.mesh)];
    assert.deepEqual(pairs, [], 'Intersecting triangles at 00:12 on break ' + direction);
  }
});

test('male left paddle-out clears the folded leg between animation keys', async () => {
  const rig = await contactRig(new URL('../src/art/male-surfer.glb', import.meta.url));
  const mixer = new AnimationMixer(rig.scene);
  const clip = rig.animations.find((clip: {name: string}) => clip.name === 'PaddleOutLeft')!;
  const action = mixer.clipAction(clip).play();
  action.paused = true;
  for (const phase of [.073, .383]) {
    action.time = phase * clip.duration;
    mixer.update(0);
    rig.animator.applyClearance?.();
    rig.rider.updateMatrixWorld(true);
    assert.deepEqual([...riderIntersections(rig.mesh)], [], 'Left paddle-out phase ' + phase);
  }
});

test('male left paddle-out stays clear as the seated pose blends into strokes', async () => {
  const rig = await contactRig(new URL('../src/art/male-surfer.glb', import.meta.url));
  const sim = new SurfSimulation(-1);
  const checkTicks = new Set([30, 36, 57, 66, 108, 147]);
  rig.animator.update(sim.state);
  for (let tick = 1; tick <= 147; tick++) {
    sim.step(tick <= 30 ? undefined : replayInput(tick - 31, -1), 1 / 60);
    rig.animator.update(sim.state);
    if (!checkTicks.has(tick)) continue;
    rig.rider.updateMatrixWorld(true);
    assert.deepEqual([...riderIntersections(rig.mesh)], [], 'Left gameplay frame ' + tick);
    for (const [joint, contact] of Object.entries(rig.measure())) {
      assert.ok(contact.gap >= -.001, joint + ' enters the deck at left gameplay frame ' + tick);
    }
  }
});
