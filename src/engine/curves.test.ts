import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { curveXToSample, evaluateCurve } from './curves';
import { frameToSample } from './timeline';
import type { Curve } from '../types';

// Generator for valid cues with start < hit < end
const validCueArb = fc.record({
  identityId: fc.string(),
  startFrame: fc.integer({ min: 0, max: 1400 }),
  hitFrame: fc.integer({ min: 1, max: 1420 }),
  endFrame: fc.integer({ min: 2, max: 1440 }),
  waveform: fc.constant({ points: [], interpolation: 'linear' as const }),
  pitch: fc.constant({ points: [], interpolation: 'linear' as const }),
  intensity: fc.constant({ points: [], interpolation: 'linear' as const }),
  recipeSettings: fc.constant({ frequencyRange: [100, 1000] as [number, number], gainRange: [0, 1] as [number, number] }),
}).filter((cue) => 
  cue.startFrame < cue.hitFrame && cue.hitFrame < cue.endFrame
);

describe('Curve-to-Time Mapping', () => {
  // Feature: ghostreel-mvp, Property 7: Curve X=0.5 Maps to Hit Sample
  it('should map x=0.5 to hit sample exactly', () => {
    fc.assert(
      fc.property(validCueArb, (cue) => {
        const result = curveXToSample(0.5, cue);
        const expected = frameToSample(cue.hitFrame);
        expect(result).toBe(expected);
      }),
      { numRuns: 100 }
    );
  });

  // Feature: ghostreel-mvp, Property 8: Curve Mapping is Monotonic
  it('should be monotonic: x1 < x2 => sample1 < sample2', () => {
    fc.assert(
      fc.property(
        validCueArb,
        fc.double({ min: 0, max: 0.99, noNaN: true }),
        fc.double({ min: 0.01, max: 1, noNaN: true }),
        (cue, x1, x2) => {
          if (x1 >= x2) return; // Skip if not strictly increasing
          // Skip if x values are too close (within floating-point epsilon relative to cue duration)
          const minDelta = 1e-10;
          if (x2 - x1 < minDelta) return;
          
          const sample1 = curveXToSample(x1, cue);
          const sample2 = curveXToSample(x2, cue);
          
          expect(sample2).toBeGreaterThan(sample1);
        }
      ),
      { numRuns: 100 }
    );
  });
});

// Generator for curves with random points
const curveArb = fc.record({
  points: fc.array(
    fc.record({
      x: fc.double({ min: 0, max: 1, noNaN: true }),
      y: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
    { minLength: 0, maxLength: 20 }
  ).map(points => points.sort((a, b) => a.x - b.x)), // Sort by x
  interpolation: fc.constant('linear' as const),
});

describe('Curve Evaluation', () => {
  // Feature: ghostreel-mvp, Property 13: Pitch and Intensity Curve Evaluation Range
  it('should return values in [0, 1] for pitch/intensity curves at any x in [0, 1]', () => {
    fc.assert(
      fc.property(
        curveArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (curve, x) => {
          const y = evaluateCurve(curve, x);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(1);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('should handle empty curves', () => {
    const emptyCurve: Curve = { points: [], interpolation: 'linear' };
    expect(evaluateCurve(emptyCurve, 0.5)).toBe(0);
  });

  it('should handle single-point curves', () => {
    const singlePointCurve: Curve = { 
      points: [{ x: 0.5, y: 0.7 }], 
      interpolation: 'linear' 
    };
    expect(evaluateCurve(singlePointCurve, 0.5)).toBe(0.7);
    expect(evaluateCurve(singlePointCurve, 0.0)).toBe(0.7);
    expect(evaluateCurve(singlePointCurve, 1.0)).toBe(0.7);
  });

  it('should use first point value for x before first point', () => {
    const curve: Curve = { 
      points: [
        { x: 0.3, y: 0.5 },
        { x: 0.7, y: 0.8 }
      ], 
      interpolation: 'linear' 
    };
    expect(evaluateCurve(curve, 0.1)).toBe(0.5);
  });

  it('should use last point value for x after last point', () => {
    const curve: Curve = { 
      points: [
        { x: 0.3, y: 0.5 },
        { x: 0.7, y: 0.8 }
      ], 
      interpolation: 'linear' 
    };
    expect(evaluateCurve(curve, 0.9)).toBe(0.8);
  });

  it('should linearly interpolate between points', () => {
    const curve: Curve = { 
      points: [
        { x: 0.0, y: 0.0 },
        { x: 1.0, y: 1.0 }
      ], 
      interpolation: 'linear' 
    };
    expect(evaluateCurve(curve, 0.5)).toBeCloseTo(0.5);
    expect(evaluateCurve(curve, 0.25)).toBeCloseTo(0.25);
    expect(evaluateCurve(curve, 0.75)).toBeCloseTo(0.75);
  });
});
