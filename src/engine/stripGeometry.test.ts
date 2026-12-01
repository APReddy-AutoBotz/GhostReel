import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  pitchValueToPixel,
  pixelToPitchValue,
  intensityValueToPixel,
  pixelToIntensityValue,
  waveformValueToPixel,
  pixelToWaveformValue,
  timeToX,
  xToTime,
  createViewport,
  timeToCurveX,
  curveXToTime,
} from './stripGeometry';
import type { Cue } from '../types';

describe('stripGeometry', () => {
  it('pitch value->pixel->value round trip within ±1px tolerance', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 50, max: 200 }),
        fc.integer({ min: 0, max: 500 }),
        (value, stripHeight, stripY) => {
          const pixel = pitchValueToPixel(value, stripY, stripHeight);
          const roundTrip = pixelToPitchValue(pixel, stripY, stripHeight);
          expect(Math.abs(value - roundTrip)).toBeLessThanOrEqual(0.01);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('intensity value->pixel->value round trip within ±1px tolerance', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 50, max: 200 }),
        fc.integer({ min: 0, max: 500 }),
        (value, stripHeight, stripY) => {
          const pixel = intensityValueToPixel(value, stripY, stripHeight);
          const roundTrip = pixelToIntensityValue(pixel, stripY, stripHeight);
          expect(Math.abs(value - roundTrip)).toBeLessThanOrEqual(0.01);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('waveform value->pixel->value round trip within ±1px tolerance', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.integer({ min: 50, max: 200 }),
        fc.integer({ min: 0, max: 500 }),
        (value, stripHeight, stripY) => {
          const pixel = waveformValueToPixel(value, stripY, stripHeight);
          const roundTrip = pixelToWaveformValue(pixel, stripY, stripHeight);
          expect(Math.abs(value - roundTrip)).toBeLessThanOrEqual(0.02);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('x->time->curveX->time->x round trip within ±1px for canvas x inside cue', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 100 }),      // startFrame
        fc.integer({ min: 2, max: 50 }),        // margin to hit
        fc.integer({ min: 2, max: 50 }),        // margin from hit to end
        fc.integer({ min: 800, max: 1920 }),    // canvasWidth
        fc.double({ min: 0, max: 10, noNaN: true }), // videoTime (viewport center)
        fc.double({ min: 0, max: 1, noNaN: true }),  // position within cue (0=start, 0.5=hit, 1=end)
        (startFrame, marginToHit, marginFromHit, canvasWidth, videoTime, cuePosition) => {
          // Build valid cue with guaranteed margins
          const hitFrame = startFrame + marginToHit;
          const endFrame = hitFrame + marginFromHit;
          
          const cue: Cue = {
            identityId: 'test',
            startFrame,
            hitFrame,
            endFrame,
            waveform: { interpolation: 'linear', points: [] },
            pitch: { interpolation: 'linear', points: [] },
            intensity: { interpolation: 'linear', points: [] },
            recipeSettings: {
              frequencyRange: [100, 1000],
              gainRange: [0, 1],
            },
          };

          const viewport = createViewport(canvasWidth, videoTime);
          
          // Pick a time inside the cue based on cuePosition
          const startTime = (startFrame * 2000) / 48000;
          const endTime = (endFrame * 2000) / 48000;
          const testTime = startTime + cuePosition * (endTime - startTime);
          
          // Convert time to canvas x
          const x = timeToX(testTime, viewport);
          
          // Skip if x is off-canvas (outside visible area)
          if (x < 0 || x > canvasWidth) {
            return true; // discard this test case
          }
          
          // Full round trip: x -> time -> curveX -> time -> x
          const time1 = xToTime(x, viewport);
          const curveX = timeToCurveX(time1, cue, 48000);
          const time2 = curveXToTime(curveX, cue, 48000);
          const x2 = timeToX(time2, viewport);
          
          // Allow ±1 pixel tolerance for the round trip
          expect(Math.abs(x - x2)).toBeLessThanOrEqual(1);
        }
      ),
      { numRuns: 100 }
    );
  });
});
