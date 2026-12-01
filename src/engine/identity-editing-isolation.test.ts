import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { cueFromIdentity, identityFromCue } from './identity';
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
        fc.integer({ min: 50, max: 500 }),
        fc.integer({ min: 200, max: 1440 }),
        (identity: Identity, playheadFrame: number, durationFrames: number) => {
          // Create cue from identity
          const cue = cueFromIdentity(identity, playheadFrame, durationFrames);
          if (!cue) return true; // Skip if cue doesn't fit
          
          // Deep clone the cue
          const cueClone = JSON.parse(JSON.stringify(cue));
          
          // Mutate the identity object in place
          // Change y of every point on all three curves
          identity.waveform.points.forEach(p => { p.y = p.y * 0.5; });
          identity.defaultPitch.points.forEach(p => { p.y = p.y * 0.8; });
          identity.defaultIntensity.points.forEach(p => { p.y = p.y * 0.6; });
          
          // Push an extra point to each curve
          identity.waveform.points.push({ x: 0.99, y: 0.5 });
          identity.defaultPitch.points.push({ x: 0.99, y: 0.5 });
          identity.defaultIntensity.points.push({ x: 0.99, y: 0.5 });
          
          // Change frequencyRange[0]
          identity.recipeSettings.frequencyRange[0] = 50;
          
          // Change voices[0].ratio if voices exist
          if (identity.recipeSettings.voices && identity.recipeSettings.voices.length > 0) {
            identity.recipeSettings.voices[0].ratio = 2.5;
          }
          
          // Verify cue is unchanged (deep equality with clone)
          const cueAfter = JSON.stringify(cue);
          const cueCloneStr = JSON.stringify(cueClone);
          
          return cueAfter === cueCloneStr;
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 16b: mutating cue does not affect identity', () => {
    fc.assert(
      fc.property(
        identityArb,
        fc.integer({ min: 50, max: 500 }),
        fc.integer({ min: 200, max: 1440 }),
        (identity: Identity, playheadFrame: number, durationFrames: number) => {
          // Clone identity before creating cue
          const identityClone = JSON.parse(JSON.stringify(identity));
          
          // Create identity from cue (which internally creates a cue first)
          const cue = cueFromIdentity(identity, playheadFrame, durationFrames);
          if (!cue) return true; // Skip if doesn't fit
          
          // Mutate the cue in place
          cue.waveform.points.forEach(p => { p.y = p.y * 0.3; });
          cue.pitch.points.forEach(p => { p.y = p.y * 0.7; });
          cue.intensity.points.forEach(p => { p.y = p.y * 0.9; });
          
          cue.waveform.points.push({ x: 0.98, y: -0.5 });
          cue.pitch.points.push({ x: 0.98, y: 0.3 });
          cue.intensity.points.push({ x: 0.98, y: 0.7 });
          
          cue.recipeSettings.frequencyRange[0] = 25;
          
          if (cue.recipeSettings.voices && cue.recipeSettings.voices.length > 0) {
            cue.recipeSettings.voices[0].level = 0.123;
          }
          
          // Verify identity is unchanged
          const identityAfter = JSON.stringify(identity);
          const identityCloneStr = JSON.stringify(identityClone);
          
          return identityAfter === identityCloneStr;
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 16c: identityFromCue creates independent copy', () => {
    fc.assert(
      fc.property(
        identityArb,
        fc.integer({ min: 50, max: 500 }),
        fc.integer({ min: 200, max: 1440 }),
        (originalIdentity: Identity, playheadFrame: number, durationFrames: number) => {
          // Create cue from original identity
          const cue = cueFromIdentity(originalIdentity, playheadFrame, durationFrames);
          if (!cue) return true;
          
          // Clone cue
          const cueClone = JSON.parse(JSON.stringify(cue));
          
          // Create new identity from cue
          const newIdentity = identityFromCue(cue, 'New Identity', 'new-id');
          
          // Mutate the new identity
          newIdentity.waveform.points.forEach(p => { p.y = 0; });
          newIdentity.defaultPitch.points.forEach(p => { p.y = 1; });
          newIdentity.defaultIntensity.points.forEach(p => { p.y = 0.5; });
          
          // Verify cue is unchanged
          return JSON.stringify(cue) === JSON.stringify(cueClone);
        }
      ),
      { numRuns: 100 }
    );
  });
});
