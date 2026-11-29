import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  frameToSample,
  sampleToFrame,
  frameToTime,
  frameSeekTime,
  timeToFrame,
} from './timeline';

describe('Timeline Conversions', () => {
  // Feature: ghostreel-mvp, Property 1: Timeline Conversion Round Trip (Frame-Sample-Frame)
  it('should round-trip frame -> sample -> frame for all valid frames', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1440 }), (frame) => {
        const sample = frameToSample(frame);
        const roundTripped = sampleToFrame(sample);
        expect(roundTripped).toBe(frame);
      }),
      { numRuns: 100 }
    );
  });

  // Feature: ghostreel-mvp, Property 2: Timeline Conversion Round Trip (Frame-Time-Frame and Frame-SeekTime-Frame)
  it('should round-trip frame -> time -> frame for all valid frames', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1440 }), (frame) => {
        const time = frameToTime(frame);
        const roundTripped = timeToFrame(time);
        expect(roundTripped).toBe(frame);
      }),
      { numRuns: 100 }
    );
  });

  it('should round-trip frame -> seekTime -> frame for all valid frames', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1440 }), (frame) => {
        const seekTime = frameSeekTime(frame);
        const roundTripped = timeToFrame(seekTime);
        expect(roundTripped).toBe(frame);
      }),
      { numRuns: 100 }
    );
  });
});
