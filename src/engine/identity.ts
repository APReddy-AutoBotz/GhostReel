import type { Identity, Cue } from '../types';

/**
 * Create a new cue from an identity at a specific playhead frame.
 * 
 * @param identity - The identity to create a cue from
 * @param playheadFrame - The frame where the hit should occur
 * @param durationFrames - The total duration of the scene in frames
 * @returns A new cue, or null if the cue cannot fit in the scene
 */
export function cueFromIdentity(
  identity: Identity,
  playheadFrame: number,
  durationFrames: number
): Cue | null {
  const leadInDuration = 48; // frames (2 seconds at 24fps)
  const tailDuration = 48; // frames (2 seconds at 24fps)
  
  let startFrame = playheadFrame - leadInDuration;
  let hitFrame = playheadFrame;
  let endFrame = playheadFrame + tailDuration;
  
  // Adjust if out of bounds (shift to fit, keeping valid)
  if (startFrame < 0) {
    startFrame = 0;
    hitFrame = leadInDuration;
    endFrame = leadInDuration + tailDuration;
  }
  
  if (endFrame > durationFrames) {
    endFrame = durationFrames;
    hitFrame = endFrame - tailDuration;
    startFrame = hitFrame - leadInDuration;
  }
  
  // Ensure validity (edge case: scene too short)
  if (startFrame < 0 || startFrame >= hitFrame || hitFrame >= endFrame) {
    return null;
  }
  
  // Deep copy curves and settings
  return {
    identityId: identity.id,
    startFrame,
    hitFrame,
    endFrame,
    waveform: {
      interpolation: 'linear' as const,
      points: identity.waveform.points.map(p => ({ x: p.x, y: p.y })),
    },
    pitch: {
      interpolation: 'linear' as const,
      points: identity.defaultPitch.points.map(p => ({ x: p.x, y: p.y })),
    },
    intensity: {
      interpolation: 'linear' as const,
      points: identity.defaultIntensity.points.map(p => ({ x: p.x, y: p.y })),
    },
    recipeSettings: {
      frequencyRange: [identity.recipeSettings.frequencyRange[0], identity.recipeSettings.frequencyRange[1]],
      gainRange: [identity.recipeSettings.gainRange[0], identity.recipeSettings.gainRange[1]],
      voices: identity.recipeSettings.voices 
        ? identity.recipeSettings.voices.map(v => ({ ratio: v.ratio, level: v.level }))
        : undefined,
      pulse: identity.recipeSettings.pulse 
        ? { startHz: identity.recipeSettings.pulse.startHz, hitHz: identity.recipeSettings.pulse.hitHz, depth: identity.recipeSettings.pulse.depth }
        : undefined,
      vibrato: identity.recipeSettings.vibrato 
        ? { hz: identity.recipeSettings.vibrato.hz, cents: identity.recipeSettings.vibrato.cents }
        : undefined,
    },
  };
}

/**
 * Update an existing cue by applying an identity's waveform, pitch, intensity, and recipe settings.
 * Preserves the cue's timing (start, hit, end frames).
 * 
 * @param cue - The existing cue to update
 * @param identity - The identity to apply
 * @returns A new cue with identity settings applied
 */
export function applyCueIdentity(cue: Cue, identity: Identity): Cue {
  return {
    identityId: identity.id,
    startFrame: cue.startFrame,
    hitFrame: cue.hitFrame,
    endFrame: cue.endFrame,
    waveform: {
      interpolation: 'linear' as const,
      points: identity.waveform.points.map(p => ({ x: p.x, y: p.y })),
    },
    pitch: {
      interpolation: 'linear' as const,
      points: identity.defaultPitch.points.map(p => ({ x: p.x, y: p.y })),
    },
    intensity: {
      interpolation: 'linear' as const,
      points: identity.defaultIntensity.points.map(p => ({ x: p.x, y: p.y })),
    },
    recipeSettings: {
      frequencyRange: [identity.recipeSettings.frequencyRange[0], identity.recipeSettings.frequencyRange[1]],
      gainRange: [identity.recipeSettings.gainRange[0], identity.recipeSettings.gainRange[1]],
      voices: identity.recipeSettings.voices 
        ? identity.recipeSettings.voices.map(v => ({ ratio: v.ratio, level: v.level }))
        : undefined,
      pulse: identity.recipeSettings.pulse 
        ? { startHz: identity.recipeSettings.pulse.startHz, hitHz: identity.recipeSettings.pulse.hitHz, depth: identity.recipeSettings.pulse.depth }
        : undefined,
      vibrato: identity.recipeSettings.vibrato 
        ? { hz: identity.recipeSettings.vibrato.hz, cents: identity.recipeSettings.vibrato.cents }
        : undefined,
    },
  };
}

/**
 * Create a new identity from an existing cue.
 * 
 * @param cue - The cue to create an identity from
 * @param name - The name for the new identity
 * @param id - The ID for the new identity
 * @returns A new identity
 */
export function identityFromCue(cue: Cue, name: string, id: string): Identity {
  return {
    id,
    name,
    waveform: {
      interpolation: 'linear' as const,
      points: cue.waveform.points.map(p => ({ x: p.x, y: p.y })),
    },
    defaultPitch: {
      interpolation: 'linear' as const,
      points: cue.pitch.points.map(p => ({ x: p.x, y: p.y })),
    },
    defaultIntensity: {
      interpolation: 'linear' as const,
      points: cue.intensity.points.map(p => ({ x: p.x, y: p.y })),
    },
    recipeSettings: {
      frequencyRange: [cue.recipeSettings.frequencyRange[0], cue.recipeSettings.frequencyRange[1]],
      gainRange: [cue.recipeSettings.gainRange[0], cue.recipeSettings.gainRange[1]],
      voices: cue.recipeSettings.voices 
        ? cue.recipeSettings.voices.map(v => ({ ratio: v.ratio, level: v.level }))
        : undefined,
      pulse: cue.recipeSettings.pulse 
        ? { startHz: cue.recipeSettings.pulse.startHz, hitHz: cue.recipeSettings.pulse.hitHz, depth: cue.recipeSettings.pulse.depth }
        : undefined,
      vibrato: cue.recipeSettings.vibrato 
        ? { hz: cue.recipeSettings.vibrato.hz, cents: cue.recipeSettings.vibrato.cents }
        : undefined,
    },
  };
}
