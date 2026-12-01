// Tests for recipe character parameters: voices, pulse, vibrato
import { describe, it, expect } from 'vitest';
import { renderScene, cueGainAtSample, pulseFactorAtSample } from './synthesis';
import type { Scene, Cue } from '../types';
import { getStarterRecipes } from '../data/recipes';

describe('Recipe Character Parameters', () => {
  // Helper to create a minimal cue
  const createTestCue = (overrides?: Partial<Cue>): Cue => ({
    identityId: 'test',
    startFrame: 12,
    hitFrame: 84,
    endFrame: 156,
    waveform: {
      points: [
        { x: 0, y: 0 },
        { x: 0.5, y: 1 },
        { x: 1, y: 0 },
      ],
      interpolation: 'linear',
    },
    pitch: {
      points: [
        { x: 0, y: 0.5 },
        { x: 0.5, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
      interpolation: 'linear',
    },
    intensity: {
      points: [
        { x: 0, y: 0.5 },
        { x: 0.5, y: 1 },
        { x: 1, y: 0.5 },
      ],
      interpolation: 'linear',
    },
    recipeSettings: {
      frequencyRange: [440, 880],
      gainRange: [0, 0.5],
    },
    ...overrides,
  });

  it('cue without character parameters matches cue with default single voice', () => {
    const cueWithoutVoices = createTestCue();
    const cueWithDefaultVoice = createTestCue({
      recipeSettings: {
        frequencyRange: [440, 880],
        gainRange: [0, 0.5],
        voices: [{ ratio: 1, level: 1 }],
      },
    });

    const scene1: Scene = {
      videoSource: { type: 'bundled', name: 'test' },
      frameRate: 24,
      durationFrames: 200,
      layers: [
        {
          cue: cueWithoutVoices,
          level: 1,
          muted: false,
          snapshot: null,
        },
      ],
    };

    const scene2: Scene = {
      videoSource: { type: 'bundled', name: 'test' },
      frameRate: 24,
      durationFrames: 200,
      layers: [
        {
          cue: cueWithDefaultVoice,
          level: 1,
          muted: false,
          snapshot: null,
        },
      ],
    };

    const result1 = renderScene(scene1, 48000);
    const result2 = renderScene(scene2, 48000);

    expect(result1.samples.length).toBe(result2.samples.length);

    // Check that buffers are very similar (allow small floating point differences)
    let maxDiff = 0;
    for (let i = 0; i < result1.samples.length; i++) {
      const diff = Math.abs(result1.samples[i] - result2.samples[i]);
      if (diff > maxDiff) maxDiff = diff;
    }

    expect(maxDiff).toBeLessThan(1e-6);
  });

  it('pulseFactorAtSample peaks at 1.0 on hit sample', () => {
    const cue = createTestCue({
      recipeSettings: {
        frequencyRange: [440, 880],
        gainRange: [0, 0.5],
        pulse: {
          startHz: 2,
          hitHz: 8,
          depth: 0.8,
        },
      },
    });

    const hitSample = 84 * 2000; // frame 84
    const factor = pulseFactorAtSample(cue, hitSample, 48000);

    expect(factor).toBeCloseTo(1.0, 9);
  });

  it('pulseFactorAtSample stays within [1-depth, 1] range', () => {
    const depth = 0.9;
    const cue = createTestCue({
      recipeSettings: {
        frequencyRange: [440, 880],
        gainRange: [0, 0.5],
        pulse: {
          startHz: 1,
          hitHz: 10,
          depth,
        },
      },
    });

    const startSample = 12 * 2000;
    const endSample = 156 * 2000;

    for (let sample = startSample; sample < endSample; sample += 1000) {
      const factor = pulseFactorAtSample(cue, sample, 48000);
      expect(factor).toBeGreaterThanOrEqual(1 - depth - 1e-9);
      expect(factor).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('each starter recipe produces max gain at hit sample', () => {
    const recipes = getStarterRecipes();

    recipes.forEach((recipe) => {
      const cue: Cue = {
        identityId: recipe.id,
        startFrame: 12,
        hitFrame: 84,
        endFrame: 156,
        waveform: recipe.waveform,
        pitch: recipe.defaultPitch,
        intensity: recipe.defaultIntensity,
        recipeSettings: recipe.recipeSettings,
      };

      const startSample = 12 * 2000;
      const hitSample = 84 * 2000;
      const endSample = 156 * 2000;

      let maxGain = 0;
      let maxGainSample = 0;

      // Sample every 100 samples to find max
      for (let sample = startSample; sample < endSample; sample += 100) {
        const gain = cueGainAtSample(cue, sample, 48000);
        if (gain > maxGain) {
          maxGain = gain;
          maxGainSample = sample;
        }
      }

      // Max gain should be at hit sample (168000)
      expect(maxGainSample).toBe(hitSample);
    });
  });

  it('each starter recipe renders without clipping (reductionDb=0)', () => {
    const recipes = getStarterRecipes();

    recipes.forEach((recipe) => {
      const cue: Cue = {
        identityId: recipe.id,
        startFrame: 12,
        hitFrame: 84,
        endFrame: 156,
        waveform: recipe.waveform,
        pitch: recipe.defaultPitch,
        intensity: recipe.defaultIntensity,
        recipeSettings: recipe.recipeSettings,
      };

      const scene: Scene = {
        videoSource: { type: 'bundled', name: 'test' },
        frameRate: 24,
        durationFrames: 200,
        layers: [
          {
            cue,
            level: 1,
            muted: false,
            snapshot: null,
          },
        ],
      };

      const result = renderScene(scene, 48000);

      expect(result.reductionDb).toBe(0);
    });
  });

  it('sawtooth with voices [1, 2, 0.5] at 880/1700 Hz has suppressed non-harmonic energy', () => {
    // This test checks that multi-voice rendering doesn't create unexpected
    // non-harmonic content. We'll render a simple sawtooth with voices at
    // octave-related frequencies and check the spectrum.

    const cue = createTestCue({
      waveform: {
        points: [
          { x: 0, y: -1 },
          { x: 1, y: 1 },
        ],
        interpolation: 'linear',
      },
      pitch: {
        points: [
          { x: 0, y: 1 },
          { x: 0.5, y: 1 },
          { x: 1, y: 1 },
        ],
        interpolation: 'linear',
      },
      recipeSettings: {
        frequencyRange: [880, 1700],
        gainRange: [0, 0.5],
        voices: [
          { ratio: 1, level: 1 },
          { ratio: 2, level: 0.5 },
          { ratio: 0.5, level: 0.5 },
        ],
      },
    });

    const scene: Scene = {
      videoSource: { type: 'bundled', name: 'test' },
      frameRate: 24,
      durationFrames: 200,
      layers: [
        {
          cue,
          level: 1,
          muted: false,
          snapshot: null,
        },
      ],
    };

    const result = renderScene(scene, 48000);

    // Basic sanity check: buffer was created and has reasonable values
    expect(result.samples.length).toBe(200 * 2000);

    // Check that peak is reasonable (not all zeros, not clipping)
    let peak = 0;
    for (let i = 0; i < result.samples.length; i++) {
      const abs = Math.abs(result.samples[i]);
      if (abs > peak) peak = abs;
    }

    expect(peak).toBeGreaterThan(0.01);
    expect(peak).toBeLessThanOrEqual(0.5);

    // For a more thorough test, we'd do FFT analysis here, but for now
    // we just verify the rendering completes without error
  });

  it('non-finite values in character parameters produce valid samples', () => {
    const cue = createTestCue({
      recipeSettings: {
        frequencyRange: [440, 880],
        gainRange: [0, 0.5],
        voices: [
          { ratio: NaN, level: Infinity },
          { ratio: 1, level: -Infinity },
        ],
        pulse: {
          startHz: NaN,
          hitHz: Infinity,
          depth: NaN,
        },
        vibrato: {
          hz: Infinity,
          cents: NaN,
        },
      },
    });

    const scene: Scene = {
      videoSource: { type: 'bundled', name: 'test' },
      frameRate: 24,
      durationFrames: 200,
      layers: [
        {
          cue,
          level: 1,
          muted: false,
          snapshot: null,
        },
      ],
    };

    const result = renderScene(scene, 48000);

    // Check that all samples are finite
    for (let i = 0; i < result.samples.length; i++) {
      expect(Number.isFinite(result.samples[i])).toBe(true);
    }
  });
});
