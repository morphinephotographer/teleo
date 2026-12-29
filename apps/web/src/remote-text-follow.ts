type Sample = {
  offset: number;
  timestamp: number;
  state: { playing: boolean; position: number; speed?: number };
};
/** Host packets remain authoritative; bounded prediction tolerates network jitter. */
export class RemoteTextFollow {
  private current: number | null = null;
  private sample: Sample | null = null;
  private received = 0;
  /** Host clock minus local clock for the fastest packet so far. */
  private clockOrigin = -Infinity;
  private frame = 0;
  private velocity = 0;
  /** Steady playback: never step back to a late packet. */
  private forwardOnly = false;
  reset(offset: number | null = null) {
    this.current = offset;
    this.sample = null;
    this.clockOrigin = -Infinity;
    this.velocity = 0;
    this.forwardOnly = false;
    this.frame = 0;
  }
  receive(sample: Sample, now: number, predict = true) {
    const previous = this.sample;
    if (previous && sample.timestamp <= previous.timestamp) return;
    this.current ??= sample.offset;
    const elapsed = previous ? sample.timestamp - previous.timestamp : 0;
    const moved = previous
      ? sample.state.position - previous.state.position
      : 0;
    const speed = sample.state.speed;
    // Moving no faster than playback can (40 px/s at 1x): otherwise it is a seek.
    const steady =
      predict &&
      previous?.state.playing &&
      sample.state.playing &&
      elapsed <= 1000 &&
      moved > 0 &&
      (speed === undefined ||
        moved <=
          (40 * Math.max(speed, previous.state.speed ?? speed) * elapsed) /
            1000 +
            4) &&
      sample.offset >= previous.offset;
    this.forwardOnly =
      !!steady && (this.forwardOnly || this.current <= previous.offset);
    this.velocity = steady ? (sample.offset - previous.offset) / elapsed : 0;
    // A packet that travelled longer is already old when it arrives.
    const origin = sample.timestamp - now;
    this.clockOrigin = Math.max(this.clockOrigin, origin);
    this.received = now - Math.min(120, this.clockOrigin - origin);
    this.sample = sample;
    if (!previous) this.frame = now;
  }
  step(now: number, maximum = Infinity) {
    if (!this.sample || this.current === null) return null;
    const age = Math.max(0, now - this.received);
    let target = Math.min(
      maximum,
      this.sample.offset + this.velocity * Math.min(750, age),
    );
    if (this.forwardOnly)
      target = Math.min(maximum, Math.max(target, this.current));
    const elapsed = Math.max(0, Math.min(64, now - this.frame));
    this.frame = now;
    this.current += (target - this.current) * (1 - Math.exp(-elapsed / 60));
    if (Math.abs(target - this.current) < 0.25) this.current = target;
    return {
      offset: this.current,
      active:
        (this.velocity > 0 && age < 750 && target < maximum) ||
        this.current !== target,
    };
  }
}
