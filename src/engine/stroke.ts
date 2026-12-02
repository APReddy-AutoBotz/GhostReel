// Feature: ghostreel-mvp
// Pure functions for stroke drawing on curves

import type { Point } from '../types';

/**
 * Apply a stroke segment to a curve, interpolating y values between two indices.
 * Returns a new points array with interpolated y values from fromIdx to toIdx (inclusive).
 * x values and points outside the segment are unchanged.
 * Indices are clamped to array bounds.
 * 
 * @param points - Original curve points
 * @param fromIdx - Start index (clamped to array bounds)
 * @param fromY - Y value at start index
 * @param toIdx - End index (clamped to array bounds, can be less than fromIdx)
 * @param toY - Y value at end index
 * @returns New points array with interpolated segment
 */
export function applyStrokeSegment(
  points: Point[],
  fromIdx: number,
  fromY: number,
  toIdx: number,
  toY: number
): Point[] {
  if (points.length === 0) return points;

  // Clamp indices to array bounds
  const clampedFromIdx = Math.max(0, Math.min(points.length - 1, Math.floor(fromIdx)));
  const clampedToIdx = Math.max(0, Math.min(points.length - 1, Math.floor(toIdx)));

  // Determine direction
  const minIdx = Math.min(clampedFromIdx, clampedToIdx);
  const maxIdx = Math.max(clampedFromIdx, clampedToIdx);

  // Create new array with interpolated values
  const newPoints = points.map((point, idx) => {
    if (idx < minIdx || idx > maxIdx) {
      // Outside segment, keep original
      return point;
    }

    // Inside segment, interpolate y
    const segmentLength = maxIdx - minIdx;
    if (segmentLength === 0) {
      // Same index, use toY (last value wins)
      return { x: point.x, y: toY };
    }

    // Linear interpolation based on distance from fromIdx
    const distance = Math.abs(idx - clampedFromIdx);
    const totalDistance = Math.abs(clampedToIdx - clampedFromIdx);
    const t = distance / totalDistance;
    const interpolatedY = fromY + t * (toY - fromY);

    return { x: point.x, y: interpolatedY };
  });

  return newPoints;
}
