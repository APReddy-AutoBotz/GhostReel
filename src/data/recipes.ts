// Starter recipe templates for GhostReel
// REQ-B2.1: Provide three named starter recipes

import type { Identity } from '../types';

/**
 * Tension Pulse Recipe
 * Triangle-ish waveform, low pitch (60-220 Hz), peak at hit intensity
 */
export const TENSION_PULSE: Identity = {
  id: 'starter-tension-pulse',
  name: 'Tension Pulse',
  waveform: {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.25, y: 0.9 },
      { x: 0.5, y: 0.0 },
      { x: 0.75, y: -0.9 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  defaultPitch: {
    points: [
      { x: 0.0, y: 0.1 },
      { x: 0.5, y: 0.6 },
      { x: 1.0, y: 0.4 },
    ],
    interpolation: 'linear',
  },
  defaultIntensity: {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.3, y: 0.3 },
      { x: 0.5, y: 1.0 },
      { x: 0.7, y: 0.4 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  recipeSettings: {
    frequencyRange: [60, 220],
    gainRange: [0.0, 0.5],
  },
};

/**
 * Energy Build and Release Recipe
 * Asymmetric sawtooth, rising pitch (110-880 Hz), peak at hit then decay
 */
export const ENERGY_BUILD: Identity = {
  id: 'starter-energy-build',
  name: 'Energy Build and Release',
  waveform: {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.1, y: 0.8 },
      { x: 0.5, y: 1.0 },
      { x: 0.7, y: -0.6 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  defaultPitch: {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.4, y: 0.5 },
      { x: 0.5, y: 0.8 },
      { x: 1.0, y: 0.7 },
    ],
    interpolation: 'linear',
  },
  defaultIntensity: {
    points: [
      { x: 0.0, y: 0.1 },
      { x: 0.45, y: 0.8 },
      { x: 0.5, y: 1.0 },
      { x: 0.65, y: 0.6 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  recipeSettings: {
    frequencyRange: [110, 880],
    gainRange: [0.0, 0.5],
  },
};

/**
 * Stylized Presence Recipe
 * Complex harmonics, mid-range pitch (110-330 Hz), sustained intensity
 */
export const STYLIZED_PRESENCE: Identity = {
  id: 'starter-stylized-presence',
  name: 'Stylized Presence',
  waveform: {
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
  },
  defaultPitch: {
    points: [
      { x: 0.0, y: 0.4 },
      { x: 0.25, y: 0.6 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.7 },
      { x: 1.0, y: 0.5 },
    ],
    interpolation: 'linear',
  },
  defaultIntensity: {
    points: [
      { x: 0.0, y: 0.5 },
      { x: 0.3, y: 0.7 },
      { x: 0.45, y: 0.4 },
      { x: 0.5, y: 0.9 },
      { x: 0.7, y: 0.8 },
      { x: 1.0, y: 0.6 },
    ],
    interpolation: 'linear',
  },
  recipeSettings: {
    frequencyRange: [110, 330],
    gainRange: [0.0, 0.5],
  },
};

/**
 * Get all three starter recipes
 */
export function getStarterRecipes(): Identity[] {
  return [TENSION_PULSE, ENERGY_BUILD, STYLIZED_PRESENCE];
}