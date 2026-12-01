// Starter recipe templates for GhostReel
// REQ-B2.1: Provide three named starter recipes

import { Identity, Curve, RecipeSettings } from '../types';

/**
 * Generate a UUID v4 string
 */
function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Tension Pulse Recipe
 * Triangle-ish waveform, low pitch (60-220 Hz), peak at hit intensity
 */
export function createTensionPulseRecipe(): Identity {
  // Triangle-ish waveform with slight rounding
  const waveform: Curve = {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.25, y: 0.9 },
      { x: 0.5, y: 0.0 },
      { x: 0.75, y: -0.9 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  };

  // Low pitch range, slight rise to hit
  const defaultPitch: Curve = {
    points: [
      { x: 0.0, y: 0.1 }, // 60 + 0.1 * 160 = 76 Hz
      { x: 0.5, y: 0.6 }, // 60 + 0.6 * 160 = 156 Hz at hit
      { x: 1.0, y: 0.4 }, // 60 + 0.4 * 160 = 124 Hz at end
    ],
    interpolation: 'linear',
  };

  // Peak intensity at hit
  const defaultIntensity: Curve = {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.3, y: 0.3 },
      { x: 0.5, y: 1.0 }, // Peak at hit
      { x: 0.7, y: 0.4 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  };

  const recipeSettings: RecipeSettings = {
    frequencyRange: [60, 220],
    gainRange: [0.0, 0.6],
  };

  return {
    id: uuid(),
    name: 'Tension Pulse',
    waveform,
    defaultPitch,
    defaultIntensity,
    recipeSettings,
  };
}

/**
 * Energy Build and Release Recipe
 * Asymmetric sawtooth, rising pitch (110-880 Hz), peak at hit then decay
 */
export function createEnergyBuildRecipe(): Identity {
  // Asymmetric sawtooth (bright harmonics)
  const waveform: Curve = {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.1, y: 0.8 },
      { x: 0.5, y: 1.0 },
      { x: 0.7, y: -0.6 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  };

  // Rising pitch to hit, sustain
  const defaultPitch: Curve = {
    points: [
      { x: 0.0, y: 0.0 }, // 110 Hz
      { x: 0.4, y: 0.5 }, // 495 Hz
      { x: 0.5, y: 0.8 }, // 726 Hz at hit
      { x: 1.0, y: 0.7 }, // 649 Hz
    ],
    interpolation: 'linear',
  };

  // Build to hit, then decay
  const defaultIntensity: Curve = {
    points: [
      { x: 0.0, y: 0.1 },
      { x: 0.45, y: 0.8 },
      { x: 0.5, y: 1.0 }, // Peak at hit
      { x: 0.65, y: 0.6 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  };

  const recipeSettings: RecipeSettings = {
    frequencyRange: [110, 880],
    gainRange: [0.0, 0.7],
  };

  return {
    id: uuid(),
    name: 'Energy Build and Release',
    waveform,
    defaultPitch,
    defaultIntensity,
    recipeSettings,
  };
}

/**
 * Stylized Presence Recipe
 * Complex harmonics, mid-range pitch (110-330 Hz), sustained intensity
 */
export function createStylizedPresenceRecipe(): Identity {
  // Complex waveform with multiple harmonics
  const waveform: Curve = {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.1, y: 0.6 },
      { x: 0.2, y: 0.3 },
      { x: 0.35, y: 0.9 },
      { x: 0.5, y: 0.0 },
      { x: 0.65, y: -0.9 },
      { x: 0.8, y: -0.3 },
      { x: 0.9, y: -0.6 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  };

  // Mid-range pitch, slight modulation
  const defaultPitch: Curve = {
    points: [
      { x: 0.0, y: 0.4 }, // 198 Hz
      { x: 0.25, y: 0.6 }, // 242 Hz
      { x: 0.5, y: 0.5 }, // 220 Hz at hit
      { x: 0.75, y: 0.7 }, // 264 Hz
      { x: 1.0, y: 0.5 }, // 220 Hz
    ],
    interpolation: 'linear',
  };

  // Sustained intensity with slight dip before hit
  const defaultIntensity: Curve = {
    points: [
      { x: 0.0, y: 0.5 },
      { x: 0.3, y: 0.7 },
      { x: 0.45, y: 0.4 },
      { x: 0.5, y: 0.9 }, // Accent at hit
      { x: 0.7, y: 0.8 },
      { x: 1.0, y: 0.6 },
    ],
    interpolation: 'linear',
  };

  const recipeSettings: RecipeSettings = {
    frequencyRange: [110, 330],
    gainRange: [0.0, 0.65],
  };

  return {
    id: uuid(),
    name: 'Stylized Presence',
    waveform,
    defaultPitch,
    defaultIntensity,
    recipeSettings,
  };
}

/**
 * Get all three starter recipes
 */
export function getStarterRecipes(): Identity[] {
  return [
    createTensionPulseRecipe(),
    createEnergyBuildRecipe(),
    createStylizedPresenceRecipe(),
  ];
}
