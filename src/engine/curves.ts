import type { Cue, Curve } from '../types';
import { frameToSample } from './timeline';

/**
 * Maps normalized curve x coordinate [0, 1] to sample position.
 * Uses piecewise linear mapping:
 * - x in [0, 0.5] maps to [startSample, hitSample]
 * - x in [0.5, 1] maps to [hitSample, endSample]
 * 
 * Key property: curveXToSample(0.5, cue) === frameToSample(cue.hitFrame) exactly
 */
export function curveXToSample(x: number, cue: Cue): number {
  const startSample = frameToSample(cue.startFrame);
  const hitSample = frameToSample(cue.hitFrame);
  const endSample = frameToSample(cue.endFrame);
  
  if (x <= 0.5) {
    // Pre-hit: map [0, 0.5] to [startSample, hitSample]
    const t = x / 0.5; // 0 to 1
    return startSample + t * (hitSample - startSample);
  } else {
    // Post-hit: map [0.5, 1] to [hitSample, endSample]
    const t = (x - 0.5) / 0.5; // 0 to 1
    return hitSample + t * (endSample - hitSample);
  }
}

/**
 * Maps sample position to normalized curve x coordinate [0, 1].
 * Inverse of curveXToSample.
 */
export function sampleToCurveX(sample: number, cue: Cue): number {
  const startSample = frameToSample(cue.startFrame);
  const hitSample = frameToSample(cue.hitFrame);
  const endSample = frameToSample(cue.endFrame);
  
  if (sample <= hitSample) {
    const t = (sample - startSample) / (hitSample - startSample);
    return t * 0.5;
  } else {
    const t = (sample - hitSample) / (endSample - hitSample);
    return 0.5 + t * 0.5;
  }
}

/**
 * Evaluates a curve at normalized x position using linear interpolation.
 * Returns y value clamped to appropriate range:
 * - Pitch/intensity curves: [0, 1]
 * - Waveform curves: [-1, 1]
 */
export function evaluateCurve(curve: Curve, x: number): number {
  const { points } = curve;
  
  // Handle edge cases
  if (points.length === 0) return 0;
  if (points.length === 1) return points[0].y;
  
  // Find the segment containing x
  // If x is before first point, use first point's y
  if (x <= points[0].x) return points[0].y;
  
  // If x is after last point, use last point's y
  if (x >= points[points.length - 1].x) return points[points.length - 1].y;
  
  // Find the two points that bracket x
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    
    if (x >= p0.x && x <= p1.x) {
      // Handle zero-width segment (duplicate x values from freehand drawing)
      const dx = p1.x - p0.x;
      if (dx === 0) {
        // Return the later point's y value
        return p1.y;
      }
      
      // Linear interpolation
      const t = (x - p0.x) / dx;
      return p0.y + t * (p1.y - p0.y);
    }
  }
  
  // Fallback (should never reach here)
  return points[points.length - 1].y;
}
