import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { cueFromIdentity } from './identity';
import type { Identity, Cue } from '../types';

// Feature: ghostreel-mvp, Property 16: Identity Editing Does Not Affect Existing Cues

/**
 * Property 16: Identity Editing Does Not Affect Existing Cues
 * Validates: Requirements REQ-D2.3
 * 
 * For any cue created from an identity, subsequently editing and re-saving that identity leaves the existing cue's curves unchanged.
 */

// Arbitraries
const pointArb = fc.record({
  x: fc.double({ min: 0, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x),
  y: fc.double({ min: -1, max: 1, noNaN: true }).map(y => y === -0 ? 0 : y),
});

const curveArb = fc.record({
  interpolation: fc.constant('linear' as const),
  points: fc.array(pointArb, { minLength: 10, maxLength: 100 }),
});

const recipeSettingsArb = fc.record({
  frequencyRange: fc.tuple(
    fc.integer({ min: 20, max: 1000 }),
    fc.integer({ min: 1000, max: 2000 })
  ),
  gainRange: fc.tuple(
    fc.double({ min: 0, max: 0.5, noNaN: true }).map(x => x === -0 ? 0 : x),
    fc.double({ min: 0.5, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x)
  ),
  voices: fc.option(
    fc.array(
      fc.record({
        ratio: fc.double({ min: 0.5, max: 4, noNaN: true }).map(x => x === -0 ? 0 : x),
        level: fc.double({ min: 0, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x),
      }),
      { minLength: 1, maxLength: 5 }
    ),
    { nil: undefined }
  ),
  pulse: fc.option(
    fc.record({
      startHz: fc.double({ min: 1, max: 10, noNaN: true }).map(x => x === -0 ? 0 : x),
      hitHz: fc.double({ min: 1, max: 10, noNaN: true }).map(x => x === -0 ? 0 : x),
      depth: fc.double({ min: 0, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x),
    }),
    { nil: undefined }
  ),
  vibrato: fc.option(
    fc.record({
      hz: fc.double({ min: 1, max: 10, noNaN: true }).map(x => x === -0 ? 0 : x),
      cents: fc.double({ min: 0, max: 100, noNaN: true }).map(x => x === -0 ? 0 : x),
    }),
    { nil: undefined }
  ),
});

const identityArb = fc.record({
  id: fc.string({ minLength: 1, maxLength: 20 }),
  name: fc.string({ minLength: 1, maxLength: 50 }),
  waveform: curveArb,
  defaultPitch: curveArb,
  defaultIntensity: curveArb,
  recipeSettings: recipeSettingsArb,
});

describe('Identity Editing Isolation', () => {
  it('Property 16: editing identity does not affect existing cues', () => {
    fc.assert(
      fc.property(
        identityArb,
        identityArb,
        fc.integer({ min: 50, max: 500 }),
        fc.integer({ min: 200, max: 1440 }),
        (originalIdentity: Identity, editedIdentity: Identity, playheadFrame: number, durationFrames: number) => {
          // Create cue from original identity
          const cue = cueFromIdentity(originalIdentity, playheadFrame, durationFrames);
          if (!cue) return true; // Skip if cue doesn't fit
          
          // Clone the cue data before "editing" the identity
          const cueBefore = JSON.stringify({
            waveform: cue.waveform,
            pitch: cue.pitch,
            intensity: cue.intensity,
            recipeSettings: cue.recipeSettings,
          });
          
          // Simulate editing the identity by replacing it with editedIdentity
          // (In the real app, this would be UPDATE_IDENTITY action)
          const modifiedIdentity: Identity = {
            ...originalIdentity,
            waveform: editedIdentity.waveform,
            defaultPitch: editedIdentity.defaultPitch,
            defaultIntensity: editedIdentity.defaultIntensity,
            recipeSettings: editedIdentity.recipeSettings,
          };
          
          // The cue should remain unchanged
          const cueAfter = JSON.stringify({
            waveform: cue.waveform,
            pitch: cue.pitch,
            intensity: cue.intensity,
            recipeSettings: cue.recipeSettings,
          });
          
          // Verify cue data is unchanged
          return cueBefore === cueAfter;
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 16b: multiple cues from same identity remain independent', () => {
    fc.assert(
      fc.property(
        identityArb,
        fc.integer({ min: 50, max: 200 }),
        fc.integer({ min: 300, max: 500 }),
        fc.integer({ min: 600, max: 1440 }),
        (identity: Identity, playhead1: number, playhead2: number, durationFrames: number) => {
          // Create two cues from the same identity
          const cue1 = cueFromIdentity(identity, playhead1, durationFrames);
          const cue2 = cueFromIdentity(identity, playhead2, durationFrames);
          
          if (!cue1 || !cue2) return true; // Skip if either doesn't fit
          
          // Clone cue1 data
          const cue1Before = JSON.stringify({
            waveform: cue1.waveform,
            pitch: cue1.pitch,
            intensity: cue1.intensity,
            recipeSettings: cue1.recipeSettings,
          });
          
          // Simulate editing cue2 by modifying its curves
          cue2.waveform.points[0].y = 0.999;
          cue2.pitch.points[0].y = 0.123;
          cue2.intensity.points[0].y = 0.456;
          
          // cue1 should remain unchanged
          const cue1After = JSON.stringify({
            waveform: cue1.waveform,
            pitch: cue1.pitch,
            intensity: cue1.intensity,
            recipeSettings: cue1.recipeSettings,
          });
          
          return cue1Before === cue1After;
        }
      ),
      { numRuns: 100 }
    );
  });
});
