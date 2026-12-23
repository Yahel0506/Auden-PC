import { FLAT_CURVE, LAYOUT, SLOTS, type EqCurve } from './curve';

/**
 * The equaliser as a stage between the mixer and the speakers: input -> preamp -> ten filters -> balance -> limiter -> output.
 * Off, none of those nodes is in the path at all: the input is wired straight to the output, as it is with no equaliser in
 * the app, so what plays is untouched. The nodes are built the first time it is turned on and kept.
 *
 * Web Audio's shelving filters take no Q (the phone's take 0.5 to 0.9 on the tone pad's shelves): they use their own
 * fixed slope, which is the one thing here that is not the phone's.
 */
export class EqualizerStage {
  private on = false;
  private nodes: { preamp: GainNode; filters: BiquadFilterNode[]; left: GainNode; right: GainNode; limiter: DynamicsCompressorNode } | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly input: AudioNode,
    private readonly output: AudioNode,
  ) {
    input.connect(output);
  }

  get active(): boolean {
    return this.on;
  }

  /** Switches the stage and sets its curve and balance; the filters glide to a new curve rather than jump. */
  apply(enabled: boolean, curve: EqCurve = FLAT_CURVE, balance = 0): void {
    if (!enabled) {
      if (this.on) this.route(false);
      return;
    }
    const n = (this.nodes ??= this.build());
    const t = this.ctx.currentTime;
    for (let i = 0; i < SLOTS; i++) {
      n.filters[i]!.gain.setTargetAtTime(curve.gainsDb[i]!, t, 0.02);
      n.filters[i]!.Q.setTargetAtTime(Math.max(curve.qs[i]!, 0.05), t, 0.02);
    }
    n.preamp.gain.setTargetAtTime(10 ** (curve.preampDb / 20), t, 0.02);
    // One ear is turned down, the other left as it is (the phone's trim). A panner would fold one side into the other.
    n.left.gain.setTargetAtTime(Math.min(1, Math.max(0, 1 - balance)), t, 0.02);
    n.right.gain.setTargetAtTime(Math.min(1, Math.max(0, 1 + balance)), t, 0.02);
    if (!this.on) this.route(true);
  }

  private build() {
    const c = this.ctx;
    const preamp = c.createGain();
    // Always two channels, so a mono song reaches both ears past the splitter.
    preamp.channelCount = 2;
    preamp.channelCountMode = 'explicit';
    const filters = LAYOUT.map((slot) => {
      const f = c.createBiquadFilter();
      f.type = slot.kind === 'bell' ? 'peaking' : slot.kind === 'lowShelf' ? 'lowshelf' : 'highshelf';
      f.frequency.value = slot.hz;
      f.gain.value = 0;
      return f;
    });
    const split = c.createChannelSplitter(2);
    const left = c.createGain();
    const right = c.createGain();
    const merge = c.createChannelMerger(2);
    // A safety net for the boosts the preamp does not cover: a hard-knee limiter just under full scale.
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.08;
    let prev: AudioNode = preamp;
    for (const f of filters) prev = prev.connect(f);
    prev.connect(split);
    split.connect(left, 0).connect(merge, 0, 0);
    split.connect(right, 1).connect(merge, 0, 1);
    merge.connect(limiter).connect(this.output);
    return { preamp, filters, left, right, limiter };
  }

  private route(enabled: boolean): void {
    const n = this.nodes!;
    if (enabled) {
      this.input.disconnect(this.output);
      this.input.connect(n.preamp);
    } else {
      this.input.disconnect(n.preamp);
      this.input.connect(this.output);
    }
    this.on = enabled;
  }
}
