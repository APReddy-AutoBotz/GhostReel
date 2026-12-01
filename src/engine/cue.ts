import type { Cue } from '../types';

/**
 * Moves the start frame of a cue while preserving hit and end frames.
 * Enforces cue validity: startFrame < hitFrame < endFrame with at least 1 frame margin.
 * 
 * @param cue - The cue to modify
 * @param newStartFrame - The new start frame position
 * @param sceneDurationFrames - The scene duration to enforce boundaries
 * @returns A new cue with updated start frame
 */
export function moveStart(cue: Cue, newStartFrame: number, sceneDurationFrames: number): Cue {
  // Clamp to scene boundaries
  let start = Math.max(0, Math.min(sceneDurationFrames, Math.floor(newStartFrame)));
  
  // Enforce at least 1 frame margin before hit
  const maxStart = cue.hitFrame - 1;
  start = Math.min(start, maxStart);
  
  return {
    ...cue,
    startFrame: start
  };
}

/**
 * Moves the end frame of a cue while preserving start and hit frames.
 * Enforces cue validity: startFrame < hitFrame < endFrame with at least 1 frame margin.
 * 
 * @param cue - The cue to modify
 * @param newEndFrame - The new end frame position
 * @param sceneDurationFrames - The scene duration to enforce boundaries
 * @returns A new cue with updated end frame
 */
export function moveEnd(cue: Cue, newEndFrame: number, sceneDurationFrames: number): Cue {
  // Clamp to scene boundaries
  let end = Math.min(sceneDurationFrames, Math.floor(newEndFrame));
  
  // Enforce at least 1 frame margin after hit
  const minEnd = cue.hitFrame + 1;
  end = Math.max(end, minEnd);
  
  return {
    ...cue,
    endFrame: end
  };
}

/**
 * Moves the hit frame and adjusts start and end to preserve lead-in and tail durations.
 * Preserves (hit - start) and (end - hit) segment durations in ALL cases.
 * If the move would push markers outside scene boundaries, the move is limited.
 * 
 * @param cue - The cue to modify
 * @param newHitFrame - The new hit frame position
 * @param sceneDurationFrames - The scene duration to enforce boundaries
 * @returns A new cue with all three markers moved, preserving segment durations
 */
export function moveHit(cue: Cue, newHitFrame: number, sceneDurationFrames: number): Cue {
  const hit = Math.floor(newHitFrame);
  
  // Calculate current segment durations (always preserved)
  const leadInDuration = cue.hitFrame - cue.startFrame;
  const tailDuration = cue.endFrame - cue.hitFrame;
  
  // Calculate new positions
  let newStart = hit - leadInDuration;
  let newEnd = hit + tailDuration;
  let newHit = hit;
  
  // If new start would be < 0, shift everything right
  if (newStart < 0) {
    newStart = 0;
    newHit = leadInDuration;
    newEnd = leadInDuration + tailDuration;
  }
  
  // If new end would exceed scene duration, shift everything left
  if (newEnd > sceneDurationFrames) {
    newEnd = sceneDurationFrames;
    newHit = sceneDurationFrames - tailDuration;
    newStart = newHit - leadInDuration;
  }
  
  // If still can't fit (cue longer than scene), return original unchanged
  if (newStart < 0 || newStart >= newHit || newHit >= newEnd) {
    return cue;
  }
  
  return {
    ...cue,
    startFrame: newStart,
    hitFrame: newHit,
    endFrame: newEnd
  };
}

/**
 * Validates that a cue satisfies: startFrame < hitFrame < endFrame with at least 1 frame margin.
 * Also checks that all frames are within scene boundaries.
 * 
 * @param cue - The cue to validate
 * @param sceneDurationFrames - The scene duration
 * @returns true if cue is valid, false otherwise
 */
export function isValidCue(cue: Cue, sceneDurationFrames: number): boolean {
  return (
    cue.startFrame >= 0 &&
    cue.startFrame + 1 <= cue.hitFrame &&
    cue.hitFrame + 1 <= cue.endFrame &&
    cue.endFrame <= sceneDurationFrames
  );
}