import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  pitchValueToPixel,
  pixelToPitchValue,
  intensityValueToPixel,
  pixelToIntensityValue,
  waveformValueToPixel,
  pixelToWaveformValue,
} from './stripGeometry';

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
});
