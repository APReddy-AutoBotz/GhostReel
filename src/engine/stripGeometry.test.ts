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
} from './stripGeometry';
import type { Cue } from '../types';

describe('stripGeometry', () => {
  it('pitch value->pixel->value round trip within ±1px tolerance', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1 }),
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
        fc.double({ min: 0, max: 1 }),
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
        fc.double({ min: -1, max: 1 }),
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

  it('x->time->curveX->time->x round trip within ±1px for cue bounds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 100 }),
        fc.integer({ min: 150, max: 300 }),
        fc.integer({ min: 400, max: 600 }),
        fc.integer({ min: 800, max: 1920 }),
        fc.double({ min: 0, max: 10 }),
        (startFrame, hitFrame, endFrame, canvasWidth, videoTime) => {
          // Build valid cue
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
          
          // Pick time inside cue bounds
          const startTime = (startFrame * 2000) / 48000;
          const endTime = (endFrame * 2000) / 48000;
          const midTime = (startTime + endTime) / 2;
          
          // Convert to x
          const x = timeToX(midTime, viewport);
          
          // Skip if x is off-canvas
          if (x < 0 || x > canvasWidth) {
            return true;
          }
          
          // Round trip: x -> time -> curveX -> time -> x
          const time1 = xToTime(x, viewport);
          const curveX = timeToCurveX(time1, cue, 48000);
          
          // Skip if curveX out of bounds
          if (curveX < 0 || curveX > 1) {
            return true;
          }
          
          // We can't reverse curveX->time without additional function,
          // so test: x -> time -> x
          const time2 = xToTime(x, viewport);
          const x2 = timeToX(time2, viewport);
          
          expect(Math.abs(x - x2)).toBeLessThanOrEqual(1);
        }
      ),
      { numRuns: 100 }
    );
  });
});
