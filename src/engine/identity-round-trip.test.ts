import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { cueFromIdentity, identityFromCue, applyCueIdentity } from './identity';
import type { Identity, Cue } from '../types';

// Feature: ghostreel-mvp, Property 9: Identity Application Round Trip

/**
 * Property 9: Identity Application Round Trip
 * Validates: Requirements REQ-D1.4, REQ-D2.1
 * 
 * For any saved identity, applying it to a cue and then saving that cue's waveform as a new identity produces equivalent curve points.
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

const cueArb = fc
  .tuple(
    fc.integer({ min: 0, max: 1420 }),
    fc.integer({ min: 1, max: 10 }),
    fc.integer({ min: 1, max: 10 })
  )
  .chain(([start, hitOffset, endOffset]) => {
    const hit = start + hitOffset;
    const end = hit + endOffset;
    if (end > 1440) return fc.constant(null);
    
    return fc.record({
      identityId: fc.string({ minLength: 1, maxLength: 20 }),
      startFrame: fc.constant(start),
      hitFrame: fc.constant(hit),
      endFrame: fc.constant(end),
      waveform: curveArb,
      pitch: curveArb,
      intensity: curveArb,
      recipeSettings: recipeSettingsArb,
    });
  })
  .filter((cue): cue is Cue => cue !== null);

describe('Identity Application Round Trip', () => {
  it('Property 9: applying identity and re-saving produces equivalent curves', () => {
    fc.assert(
      fc.property(identityArb, cueArb, (identity: Identity, existingCue: Cue) => {
        // Apply identity to existing cue (preserves timing)
        const cueWithIdentity = applyCueIdentity(existingCue, identity);
        
        // Save the cue back as a new identity
        const roundTripIdentity = identityFromCue(cueWithIdentity, 'Round Trip', 'round-trip-id');
        
        // Compare curves (deep equality)
        const originalWaveform = JSON.stringify(identity.waveform);
        const roundTripWaveform = JSON.stringify(roundTripIdentity.waveform);
        
        const originalPitch = JSON.stringify(identity.defaultPitch);
        const roundTripPitch = JSON.stringify(roundTripIdentity.defaultPitch);
        
        const originalIntensity = JSON.stringify(identity.defaultIntensity);
        const roundTripIntensity = JSON.stringify(roundTripIdentity.defaultIntensity);
        
        const originalSettings = JSON.stringify(identity.recipeSettings);
        const roundTripSettings = JSON.stringify(roundTripIdentity.recipeSettings);
        
        return (
          originalWaveform === roundTripWaveform &&
          originalPitch === roundTripPitch &&
          originalIntensity === roundTripIntensity &&
          originalSettings === roundTripSettings
        );
      }),
      { numRuns: 100 }
    );
  });

  it('Property 9b: creating cue from identity and saving back preserves curves', () => {
    fc.assert(
      fc.property(
        identityArb,
        fc.integer({ min: 50, max: 500 }),
        fc.integer({ min: 200, max: 1440 }),
        (identity: Identity, playheadFrame: number, durationFrames: number) => {
          // Create cue from identity
          const cue = cueFromIdentity(identity, playheadFrame, durationFrames);
          if (!cue) return true; // Skip if cue doesn't fit
          
          // Save cue back as identity
          const roundTripIdentity = identityFromCue(cue, 'Round Trip', 'round-trip-id');
          
          // Compare curves
          const originalWaveform = JSON.stringify(identity.waveform);
          const roundTripWaveform = JSON.stringify(roundTripIdentity.waveform);
          
          const originalPitch = JSON.stringify(identity.defaultPitch);
          const roundTripPitch = JSON.stringify(roundTripIdentity.defaultPitch);
          
          const originalIntensity = JSON.stringify(identity.defaultIntensity);
          const roundTripIntensity = JSON.stringify(roundTripIdentity.defaultIntensity);
          
          const originalSettings = JSON.stringify(identity.recipeSettings);
          const roundTripSettings = JSON.stringify(roundTripIdentity.recipeSettings);
          
          return (
            originalWaveform === roundTripWaveform &&
            originalPitch === roundTripPitch &&
            originalIntensity === roundTripIntensity &&
            originalSettings === roundTripSettings
          );
        }
      ),
      { numRuns: 100 }
    );
  });
});
