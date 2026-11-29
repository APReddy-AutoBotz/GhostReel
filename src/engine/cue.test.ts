import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { moveStart, moveEnd, moveHit } from './cue';
import type { Curve, RecipeSettings } from '../types';

// Helper to create a valid cue arbitrary
function validCueArbitrary(sceneDurationFrames: number = 1440) {
  return fc.record({
    startFrame: fc.integer({ min: 0, max: sceneDurationFrames - 10 }),
    hitFrame: fc.integer({ min: 0, max: sceneDurationFrames - 5 }),
    endFrame: fc.integer({ min: 0, max: sceneDurationFrames }),
  }).chain(({ startFrame, hitFrame, endFrame }) => {
    const validStart = startFrame;
    const validHit = Math.max(validStart + 1, hitFrame);
    const validEnd = Math.max(validHit + 1, endFrame);
    
    return fc.record({
      identityId: fc.string(),
      startFrame: fc.constant(validStart),
      hitFrame: fc.constant(validHit),
      endFrame: fc.constant(validEnd),
      waveform: curveArbitrary(),
      pitch: curveArbitrary(),
      intensity: curveArbitrary(),
      recipeSettings: recipeSettingsArbitrary()
    });
  });
}

// Helper to create a curve arbitrary
function curveArbitrary(): fc.Arbitrary<Curve> {
  const pointArb = fc.record({
    x: fc.double({ min: 0, max: 1, noNaN: true }),
    y: fc.double({ min: 0, max: 1, noNaN: true })
  });
  
  return fc.array(pointArb, { minLength: 2, maxLength: 10 }).map((points): Curve => {
    const sorted = [...points].sort((a, b) => a.x - b.x);
    if (sorted[0].x > 0) sorted.unshift({ x: 0, y: sorted[0].y });
    if (sorted[sorted.length - 1].x < 1) sorted.push({ x: 1, y: sorted[sorted.length - 1].y });
    return { points: sorted, interpolation: 'linear' };
  });
}

// Helper to create recipe settings arbitrary
function recipeSettingsArbitrary(): fc.Arbitrary<RecipeSettings> {
  return fc.record({
    frequencyRange: fc.tuple(
      fc.double({ min: 20, max: 1000, noNaN: true }),
      fc.double({ min: 1000, max: 2000, noNaN: true })
    ),
    gainRange: fc.tuple(
      fc.double({ min: 0, max: 0.5, noNaN: true }),
      fc.double({ min: 0.5, max: 1, noNaN: true })
    )
  });
}

// Feature: ghostreel-mvp, Property 4: Move Start Preserves Hit and Curve Points
describe('Cue Editing Properties', () => {
  it('Property 4: Move Start Preserves Hit and Curve Points', () => {
    fc.assert(
      fc.property(
        validCueArbitrary(1440),
        fc.integer({ min: 0, max: 1440 }),
        (cue, newStartFrame) => {
          if (newStartFrame >= cue.hitFrame) {
            return true;
          }
          
          const result = moveStart(cue, newStartFrame, 1440);
          
          expect(result.hitFrame).toBe(cue.hitFrame);
          expect(result.endFrame).toBe(cue.endFrame);
          expect(result.waveform.points).toEqual(cue.waveform.points);
          expect(result.pitch.points).toEqual(cue.pitch.points);
          expect(result.intensity.points).toEqual(cue.intensity.points);
          expect(result.recipeSettings).toEqual(cue.recipeSettings);
          expect(result.startFrame).toBeGreaterThanOrEqual(0);
          expect(result.startFrame).toBeLessThan(result.hitFrame);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: ghostreel-mvp, Property 5: Move End Preserves Hit and Curve Points
  it('Property 5: Move End Preserves Hit and Curve Points', () => {
    fc.assert(
      fc.property(
        validCueArbitrary(1440),
        fc.integer({ min: 0, max: 1440 }),
        (cue, newEndFrame) => {
          if (newEndFrame <= cue.hitFrame) {
            return true;
          }
          
          const result = moveEnd(cue, newEndFrame, 1440);
          
          expect(result.startFrame).toBe(cue.startFrame);
          expect(result.hitFrame).toBe(cue.hitFrame);
          expect(result.waveform.points).toEqual(cue.waveform.points);
          expect(result.pitch.points).toEqual(cue.pitch.points);
          expect(result.intensity.points).toEqual(cue.intensity.points);
          expect(result.recipeSettings).toEqual(cue.recipeSettings);
          expect(result.endFrame).toBeGreaterThan(result.hitFrame);
          expect(result.endFrame).toBeLessThanOrEqual(1440);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: ghostreel-mvp, Property 6: Move Hit Preserves Segment Durations
  it('Property 6: Move Hit Preserves Segment Durations', () => {
    fc.assert(
      fc.property(
        validCueArbitrary(1440),
        fc.integer({ min: 0, max: 1440 }),
        (cue, newHitFrame) => {
          const originalLeadIn = cue.hitFrame - cue.startFrame;
          const originalTail = cue.endFrame - cue.hitFrame;
          
          const result = moveHit(cue, newHitFrame, 1440);
          
          const newLeadIn = result.hitFrame - result.startFrame;
          const newTail = result.endFrame - result.hitFrame;
          
          expect(result.waveform.points).toEqual(cue.waveform.points);
          expect(result.pitch.points).toEqual(cue.pitch.points);
          expect(result.intensity.points).toEqual(cue.intensity.points);
          expect(result.recipeSettings).toEqual(cue.recipeSettings);
          
          if (newHitFrame - originalLeadIn >= 0 && newHitFrame + originalTail <= 1440) {
            expect(newLeadIn).toBe(originalLeadIn);
            expect(newTail).toBe(originalTail);
          }
          
          expect(result.startFrame).toBeGreaterThanOrEqual(0);
          expect(result.startFrame).toBeLessThan(result.hitFrame);
          expect(result.hitFrame).toBeLessThan(result.endFrame);
          expect(result.endFrame).toBeLessThanOrEqual(1440);
        }
      ),
      { numRuns: 100 }
    );
  });
});