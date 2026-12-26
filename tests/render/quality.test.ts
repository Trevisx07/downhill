import { describe, expect, it } from 'vitest';
import { QualityGovernor } from '../../src/render/quality';

/** Feeds frames for a while and returns how often the level changed. */
function run(governor: QualityGovernor, frameMs: number, seconds: number): number {
  let changes = 0;
  for (let time = 0; time < seconds * 1000; time += frameMs) {
    if (governor.addFrame(frameMs)) changes++;
  }
  return changes;
}

describe('QualityGovernor', () => {
  it('stays high at 60 frames per second', () => {
    const governor = new QualityGovernor();
    expect(run(governor, 16.7, 60)).toBe(0);
    expect(governor.level).toBe('high');
  });

  it('drops one level at a time, after a delay, and stops at low', () => {
    const governor = new QualityGovernor();
    expect(run(governor, 30, 1)).toBe(0);
    run(governor, 30, 1.5);
    expect(governor.level).toBe('medium');
    run(governor, 30, 20);
    expect(governor.level).toBe('low');
  });

  it('still drops when every frame is extremely slow', () => {
    const governor = new QualityGovernor();
    run(governor, 700, 20);
    expect(governor.level).toBe('low');
  });

  it('ignores a single hitch and long pauses', () => {
    const governor = new QualityGovernor();
    governor.addFrame(200);
    governor.addFrame(60_000);
    expect(run(governor, 16.7, 10)).toBe(0);
  });

  it('settles when only the lower level is fast enough', () => {
    const governor = new QualityGovernor();
    let changes = 0;
    for (let seconds = 0; seconds < 300; seconds++) {
      changes += run(governor, governor.level === 'high' ? 30 : 16.7, 1);
    }
    expect(changes).toBeLessThanOrEqual(8);
  });
});
