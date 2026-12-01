// Starter recipe templates for GhostReel
// REQ-B2.1: Provide three named starter recipes

import type { Identity } from '../types';

/**
 * Tension Pulse Recipe
 * Features multiple harmonic voices and accelerating pulse for building dread
 */
export const TENSION_PULSE: Identity = {
  id: 'starter-tension-pulse',
  name: 'Tension Pulse',
  waveform: {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.08, y: 1.0 },
      { x: 0.3, y: 0.35 },
      { x: 0.5, y: 0.0 },
      { x: 0.58, y: -1.0 },
      { x: 0.8, y: -0.35 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  defaultPitch: {
    points: [
      { x: 0.0, y: 0.15 },
      { x: 0.5, y: 0.55 },
      { x: 1.0, y: 0.3 },
    ],
    interpolation: 'linear',
  },
  defaultIntensity: {
    points: [
      { x: 0.0, y: 0.15 },
      { x: 0.35, y: 0.45 },
      { x: 0.5, y: 1.0 },
      { x: 0.7, y: 0.45 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  recipeSettings: {
    frequencyRange: [55, 110],
    gainRange: [0.0, 0.52],
    voices: [
      { ratio: 1.0, level: 1.0 },
      { ratio: 2.01, level: 0.5 },
      { ratio: 0.5, level: 0.6 },
    ],
    pulse: {
      startHz: 1.5,
      hitHz: 7.0,
      depth: 0.92,
    },
  },
};

/**
 * Energy Build and Release Recipe
 * Multiple detuned voices create beating richness with rising pitch
 */
export const ENERGY_BUILD: Identity = {
  id: 'starter-energy-build',
  name: 'Energy Build and Release',
  waveform: {
    points: [
      { x: 0.0, y: -1.0 },
      { x: 0.92, y: 1.0 },
      { x: 1.0, y: -1.0 },
    ],
    interpolation: 'linear',
  },
  defaultPitch: {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.35, y: 0.3 },
      { x: 0.5, y: 1.0 },
      { x: 0.56, y: 0.55 },
      { x: 1.0, y: 0.1 },
    ],
    interpolation: 'linear',
  },
  defaultIntensity: {
    points: [
      { x: 0.0, y: 0.08 },
      { x: 0.4, y: 0.55 },
      { x: 0.5, y: 1.0 },
      { x: 0.6, y: 0.5 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  recipeSettings: {
    frequencyRange: [110, 880],
    gainRange: [0.0, 0.36],
    voices: [
      { ratio: 1.0, level: 1.0 },
      { ratio: 1.009, level: 0.8 },
      { ratio: 0.991, level: 0.8 },
      { ratio: 2.004, level: 0.35 },
    ],
  },
};

/**
 * Stylized Presence Recipe
 * Harmonic complexity with vibrato and subtle pulse maintains eerie tension
 */
export const STYLIZED_PRESENCE: Identity = {
  id: 'starter-stylized-presence',
  name: 'Stylized Presence',
  waveform: {
    points: [
      { x: 0.0, y: 0.0 },
      { x: 0.12, y: 0.55 },
      { x: 0.25, y: 1.0 },
      { x: 0.4, y: 0.5 },
      { x: 0.5, y: 0.0 },
      { x: 0.62, y: -0.6 },
      { x: 0.75, y: -1.0 },
      { x: 0.9, y: -0.4 },
      { x: 1.0, y: 0.0 },
    ],
    interpolation: 'linear',
  },
  defaultPitch: {
    points: [
      { x: 0.0, y: 0.45 },
      { x: 0.3, y: 0.5 },
      { x: 0.5, y: 0.6 },
      { x: 0.75, y: 0.48 },
      { x: 1.0, y: 0.4 },
    ],
    interpolation: 'linear',
  },
  defaultIntensity: {
    points: [
      { x: 0.0, y: 0.35 },
      { x: 0.3, y: 0.6 },
      { x: 0.5, y: 1.0 },
      { x: 0.75, y: 0.7 },
      { x: 1.0, y: 0.25 },
    ],
    interpolation: 'linear',
  },
  recipeSettings: {
    frequencyRange: [140, 330],
    gainRange: [0.0, 0.42],
    voices: [
      { ratio: 1.0, level: 1.0 },
      { ratio: 1.0595, level: 0.7 },
      { ratio: 1.4142, level: 0.7 },
      { ratio: 0.5, level: 0.5 },
    ],
    vibrato: {
      hz: 4.6,
      cents: 28,
    },
    pulse: {
      startHz: 0.45,
      hitHz: 0.45,
      depth: 0.35,
    },
  },
};

/**
 * Get all three starter recipes
 */
export function getStarterRecipes(): Identity[] {
  return [TENSION_PULSE, ENERGY_BUILD, STYLIZED_PRESENCE];
}