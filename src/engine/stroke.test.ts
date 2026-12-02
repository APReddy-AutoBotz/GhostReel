// Feature: ghostreel-mvp
// Tests for stroke drawing functions

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { applyStrokeSegment } from './stroke';
import type { Point } from '../types';

describe('applyStrokeSegment', () => {
  it('interpolates y values from index 10 to 20', () => {
    // Create a curve with 50 points, all at y=0
    const points: Point[] = Array.from({ length: 50 }, (_, i) => ({
      x: i / 49,
      y: 0,
    }));

    // Apply segment from index 10 (y=0.2) to index 20 (y=0.8)
    const result = applyStrokeSegment(points, 10, 0.2, 20, 0.8);

    // Check that all 11 points (10 through 20 inclusive) are on a straight line
    for (let i = 10; i <= 20; i++) {
      const expectedY = 0.2 + ((i - 10) / 10) * (0.8 - 0.2);
      expect(result[i].y).toBeCloseTo(expectedY, 10);
    }

    // Check points outside segment are unchanged
    expect(result[9].y).toBe(0);
    expect(result[21].y).toBe(0);

    // Check x values are unchanged
    for (let i = 0; i < 50; i++) {
      expect(result[i].x).toBe(points[i].x);
    }
  });

  it('gives same result in reverse direction', () => {
    const points: Point[] = Array.from({ length: 50 }, (_, i) => ({
      x: i / 49,
      y: 0,
    }));

    const forward = applyStrokeSegment(points, 10, 0.2, 20, 0.8);
    const reverse = applyStrokeSegment(points, 20, 0.8, 10, 0.2);

    // Both should produce the same interpolated line
    for (let i = 10; i <= 20; i++) {
      expect(forward[i].y).toBeCloseTo(reverse[i].y, 10);
    }
  });

  it('leaves points outside segment unchanged', () => {
    const points: Point[] = Array.from({ length: 50 }, (_, i) => ({
      x: i / 49,
      y: i * 0.01, // Each point has distinct y
    }));

    const result = applyStrokeSegment(points, 10, 0.5, 20, 0.9);

    // Points before segment
    for (let i = 0; i < 10; i++) {
      expect(result[i].y).toBe(points[i].y);
    }

    // Points after segment
    for (let i = 21; i < 50; i++) {
      expect(result[i].y).toBe(points[i].y);
    }

    // All x values unchanged
    for (let i = 0; i < 50; i++) {
      expect(result[i].x).toBe(points[i].x);
    }
  });

  it('property: every index between ends equals linear interpolation', () => {
    // Feature: ghostreel-mvp, Property: Stroke segment linear interpolation
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 100 }), // point count
        fc.integer({ min: 0, max: 99 }), // fromIdx (will be clamped)
        fc.integer({ min: 0, max: 99 }), // toIdx (will be clamped)
        fc.double({ min: -1, max: 1, noNaN: true }), // fromY
        fc.double({ min: -1, max: 1, noNaN: true }), // toY
        (pointCount, fromIdx, toIdx, fromY, toY) => {
          // Create points
          const points: Point[] = Array.from({ length: pointCount }, (_, i) => ({
            x: i / (pointCount - 1),
            y: 0,
          }));

          const result = applyStrokeSegment(points, fromIdx, fromY, toIdx, toY);

          // Clamp indices
          const clampedFromIdx = Math.max(0, Math.min(pointCount - 1, Math.floor(fromIdx)));
          const clampedToIdx = Math.max(0, Math.min(pointCount - 1, Math.floor(toIdx)));
          const minIdx = Math.min(clampedFromIdx, clampedToIdx);
          const maxIdx = Math.max(clampedFromIdx, clampedToIdx);

          // Check every index in segment
          for (let i = minIdx; i <= maxIdx; i++) {
            const distance = Math.abs(i - clampedFromIdx);
            const totalDistance = Math.abs(clampedToIdx - clampedFromIdx);
            
            let expectedY: number;
            if (totalDistance === 0) {
              // Same index - use toY (last value wins)
              expectedY = toY;
            } else {
              const t = distance / totalDistance;
              expectedY = fromY + t * (toY - fromY);
            }

            expect(result[i].y).toBeCloseTo(expectedY, 8);
          }

          // Check x values unchanged
          for (let i = 0; i < pointCount; i++) {
            expect(result[i].x).toBe(points[i].x);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('handles empty array', () => {
    const result = applyStrokeSegment([], 0, 0.5, 10, 0.8);
    expect(result).toEqual([]);
  });

  it('clamps indices to array bounds', () => {
    const points: Point[] = Array.from({ length: 10 }, (_, i) => ({
      x: i / 9,
      y: 0,
    }));

    // Try indices outside bounds
    const result = applyStrokeSegment(points, -5, 0.2, 100, 0.8);

    // Should clamp to [0, 9] and interpolate entire array
    for (let i = 0; i < 10; i++) {
      const expectedY = 0.2 + (i / 9) * (0.8 - 0.2);
      expect(result[i].y).toBeCloseTo(expectedY, 10);
    }
  });
});
