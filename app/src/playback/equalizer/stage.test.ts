import { describe, expect, it } from 'vitest';
import { manualCurve, PRESETS } from './curve';
import { EqualizerStage } from './stage';

/** Fake nodes that record who is wired to whom. */
class FakeParam {
  value = 0;
  targets: number[] = [];
  setTargetAtTime(v: number) {
    this.targets.push(v);
    this.value = v;
  }
}
class FakeNode {
  out = new Set<FakeNode>();
  connect(to: FakeNode) {
    this.out.add(to);
    return to;
  }
  disconnect(to?: FakeNode) {
    if (to) this.out.delete(to);
    else this.out.clear();
  }
}
class FakeGain extends FakeNode { gain = new FakeParam(); }
class FakeBiquad extends FakeNode { type = ''; frequency = new FakeParam(); gain = new FakeParam(); Q = new FakeParam(); }
class FakeComp extends FakeNode { threshold = new FakeParam(); knee = new FakeParam(); ratio = new FakeParam(); attack = new FakeParam(); release = new FakeParam(); }
const fakeCtx = () => {
  const made = { gain: 0, biquad: 0 };
  const ctx = {
    currentTime: 0,
    createGain: () => (made.gain++, new FakeGain()),
    createBiquadFilter: () => (made.biquad++, new FakeBiquad()),
    createChannelSplitter: () => new FakeNode(),
    createChannelMerger: () => new FakeNode(),
    createDynamicsCompressor: () => new FakeComp(),
  };
  return { ctx: ctx as unknown as BaseAudioContext, made };
};

describe('EqualizerStage', () => {
  it('builds no nodes and wires the input straight to the output while off', () => {
    const { ctx, made } = fakeCtx();
    const input = new FakeNode(), output = new FakeNode();
    const stage = new EqualizerStage(ctx, input as unknown as AudioNode, output as unknown as AudioNode);
    stage.apply(false);
    expect([...input.out]).toEqual([output]);
    expect(made).toEqual({ gain: 0, biquad: 0 });
    expect(stage.active).toBe(false);
  });

  it('on: the input feeds the chain and no longer the output; ten filters get the curve', () => {
    const { ctx, made } = fakeCtx();
    const input = new FakeNode(), output = new FakeNode();
    const stage = new EqualizerStage(ctx, input as unknown as AudioNode, output as unknown as AudioNode);
    const curve = manualCurve(PRESETS.BASS_BOOST);
    stage.apply(true, curve, 0.5);
    expect(input.out.has(output)).toBe(false);
    expect(input.out.size).toBe(1);
    expect(made.biquad).toBe(10);
    const preamp = [...input.out][0] as FakeGain;
    expect(preamp.gain.value).toBeCloseTo(10 ** (curve.preampDb / 20));
    let node: FakeNode = preamp;
    const filters: FakeBiquad[] = [];
    for (let i = 0; i < 10; i++) {
      node = [...node.out][0]!;
      filters.push(node as FakeBiquad);
    }
    expect(filters[0]!.gain.value).toBe(6);
    expect(filters[0]!.type).toBe('lowshelf');
    expect(filters[3]!.type).toBe('peaking');
    expect(filters[6]!.type).toBe('highshelf');
    // Towards the right: the left ear is turned down and the right is left as it was.
    const [left, right] = [...[...node.out][0]!.out] as FakeGain[];
    expect(left!.gain.value).toBe(0.5);
    expect(right!.gain.value).toBe(1);
  });

  it('off again puts the straight wire back and leaves the chain unreachable', () => {
    const { ctx } = fakeCtx();
    const input = new FakeNode(), output = new FakeNode();
    const stage = new EqualizerStage(ctx, input as unknown as AudioNode, output as unknown as AudioNode);
    stage.apply(true, manualCurve(PRESETS.ROCK));
    stage.apply(false);
    expect([...input.out]).toEqual([output]);
    expect(stage.active).toBe(false);
    stage.apply(true, manualCurve(PRESETS.JAZZ));
    expect(input.out.has(output)).toBe(false);
  });
});
