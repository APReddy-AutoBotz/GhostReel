import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { renderScene, renderLayer, mixAndApplyCeiling, renderCue, cueGainAtSample } from './synthesis';
import { frameToSample } from './timeline';
import type { Scene, Layer, Cue, Curve, Point } from '../types';

// Generator for valid curves with points sorted by x
const curveArb = fc.record({
  points: fc.array(
    fc.record({
      x: fc.double({ min: 0, max: 1, noNaN: true }),
      y: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
    { minLength: 2, maxLength: 10 }
  ).map(points => points.sort((a, b) => a.x - b.x)),
  interpolation: fc.constant('linear' as const),
});

// Generator for waveform curves (bipolar)
const waveformCurveArb = fc.record({
  points: fc.array(
    fc.record({
      x: fc.double({ min: 0, max: 1, noNaN: true }),
      y: fc.double({ min: -1, max: 1, noNaN: true }),
    }),
    { minLength: 2, maxLength: 10 }
  ).map(points => points.sort((a, b) => a.x - b.x)),
  interpolation: fc.constant('linear' as const),
});

// Generator for valid cues with start < hit < end (at least 1 frame margin)
// Keep cues small for faster property tests
const validCueArb = fc
  .record({
    startFrame: fc.integer({ min: 0, max: 200 }),
    hitFrame: fc.integer({ min: 1, max: 220 }),
    endFrame: fc.integer({ min: 2, max: 240 }),
  })
  .filter(
    (frames) =>
      frames.startFrame < frames.hitFrame - 1 && frames.hitFrame < frames.endFrame - 1
  )
  .chain((frames) =>
    fc.record({
      identityId: fc.string(),
      startFrame: fc.constant(frames.startFrame),
      hitFrame: fc.constant(frames.hitFrame),
      endFrame: fc.constant(frames.endFrame),
      waveform: waveformCurveArb,
      pitch: curveArb,
      intensity: curveArb,
      recipeSettings: fc.record({
        frequencyRange: fc.tuple(
          fc.double({ min: 20, max: 1000, noNaN: true }),
          fc.double({ min: 1000, max: 2000, noNaN: true })
        ) as fc.Arbitrary<[number, number]>,
        gainRange: fc.tuple(
          fc.double({ min: 0, max: 0.5, noNaN: true }),
          fc.double({ min: 0.5, max: 1, noNaN: true })
        ) as fc.Arbitrary<[number, number]>,
      }),
    })
  );

// Generator for layers
const layerArb = fc.record({
  cue: fc.oneof(fc.constant(null), validCueArb),
  level: fc.double({ min: 0, max: 1, noNaN: true }),
  muted: fc.boolean(),
  snapshot: fc.constant(null),
});

// Generator for scenes (smaller for performance)
const sceneArb = fc.record({
  videoSource: fc.constant({ type: 'bundled' as const, name: 'test.mp4' }),
  frameRate: fc.constant(24 as const),
  durationFrames: fc.integer({ min: 24, max: 240 }), // 1 second to 10 seconds (smaller for performance)
  layers: fc.array(layerArb, { minLength: 1, maxLength: 3 }),
});

describe('Peak Level Ceiling', () => {
  // Feature: ghostreel-mvp, Property 11: Peak Level Ceiling
  it('should produce buffer with peak ≤ 0.5 for any scene with valid cues', () => {
    fc.assert(
      fc.property(sceneArb, (scene) => {
        const result = renderScene(scene, 48000);
        
        // Measure peak
        let peak = 0;
        for (let i = 0; i < result.samples.length; i++) {
          const abs = Math.abs(result.samples[i]);
          if (abs > peak) {
            peak = abs;
          }
        }
        
        // Peak should be ≤ 0.5 (within tolerance)
        expect(peak).toBeLessThanOrEqual(0.5 + 1e-6);
      }),
      { numRuns: 20 } // Reduced for performance
    );
  });
});

describe('Export Duration Accuracy', () => {
  // Feature: ghostreel-mvp, Property 12: Export Duration Accuracy
  it('should return Float32Array of length exactly D × 2000 for scene with duration D frames', () => {
    fc.assert(
      fc.property(sceneArb, (scene) => {
        const result = renderScene(scene, 48000);
        const expectedLength = scene.durationFrames * 2000;
        
        expect(result.samples.length).toBe(expectedLength);
      }),
      { numRuns: 20 } // Reduced for performance
    );
  });
});

describe('Mute Excludes Layer', () => {
  // Feature: ghostreel-mvp, Property 14: Mute Excludes Layer
  it('should produce silence for scene with only muted layers', () => {
    fc.assert(
      fc.property(sceneArb, (scene) => {
        // Mute all layers
        const sceneMuted: Scene = {
          ...scene,
          layers: scene.layers.map((layer) => ({ ...layer, muted: true })),
        };
        
        const result = renderScene(sceneMuted, 48000);
        
        // All samples should be zero
        for (let i = 0; i < result.samples.length; i++) {
          expect(result.samples[i]).toBe(0);
        }
      }),
      { numRuns: 20 } // Reduced for performance
    );
  });
});

describe('Render Tests for Hit Spike Accuracy', () => {
  // Helper to create a simple curve
  function createCurve(points: Point[]): Curve {
    return { points, interpolation: 'linear' };
  }
  
  // Feature: ghostreel-mvp, Render Test 1: Intensity Spike at Hit Sample
  it('should place maximum cueGainAtSample at exactly hit sample', () => {
    // Construct cue with specific timing
    const cue: Cue = {
      identityId: 'test',
      startFrame: 10,
      hitFrame: 40,
      endFrame: 100,
      waveform: createCurve([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ]),
      pitch: createCurve([
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ]),
      // Intensity with narrow spike at x=0.5 (hit)
      intensity: createCurve([
        { x: 0, y: 0 },
        { x: 0.49, y: 0 },
        { x: 0.5, y: 1 }, // Spike at hit
        { x: 0.51, y: 0 },
        { x: 1, y: 0 },
      ]),
      recipeSettings: {
        frequencyRange: [1000, 1000], // Constant frequency
        gainRange: [0, 1],
      },
    };
    
    const startSample = frameToSample(cue.startFrame);
    const hitSample = frameToSample(cue.hitFrame);
    const endSample = frameToSample(cue.endFrame);
    
    // Find the sample with maximum gain
    let maxGain = 0;
    let maxSample = startSample;
    
    for (let sample = startSample; sample < endSample; sample++) {
      const gain = cueGainAtSample(cue, sample, 48000);
      if (gain > maxGain) {
        maxGain = gain;
        maxSample = sample;
      }
    }
    
    // Maximum should be at exactly hit sample
    expect(maxSample).toBe(hitSample);
  });
  
  // Feature: ghostreel-mvp, Render Test 2: Audio Peak Near Hit Sample
  it('should place largest absolute sample within 48 samples of hit sample', () => {
    // Construct cue with specific timing
    const cue: Cue = {
      identityId: 'test',
      startFrame: 10,
      hitFrame: 40,
      endFrame: 100,
      // Simple sine-like waveform
      waveform: createCurve([
        { x: 0, y: 0 },
        { x: 0.25, y: 1 },
        { x: 0.5, y: 0 },
        { x: 0.75, y: -1 },
        { x: 1, y: 0 },
      ]),
      // Constant pitch at 1000 Hz
      pitch: createCurve([
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ]),
      // Intensity with narrow spike at x=0.5 (hit)
      intensity: createCurve([
        { x: 0, y: 0 },
        { x: 0.49, y: 0 },
        { x: 0.5, y: 1 }, // Spike at hit
        { x: 0.51, y: 0 },
        { x: 1, y: 0 },
      ]),
      recipeSettings: {
        frequencyRange: [1000, 1000], // Constant 1000 Hz
        gainRange: [0, 1],
      },
    };
    
    const hitSample = frameToSample(cue.hitFrame);
    
    // Render the cue
    const buffer = new Float32Array(frameToSample(100));
    renderCue(cue, 48000, buffer);
    
    // Find the sample with largest absolute value
    let maxAbs = 0;
    let maxSample = 0;
    
    for (let i = 0; i < buffer.length; i++) {
      const abs = Math.abs(buffer[i]);
      if (abs > maxAbs) {
        maxAbs = abs;
        maxSample = i;
      }
    }
    
    // Peak should be within 48 samples of hit sample
    const distance = Math.abs(maxSample - hitSample);
    expect(distance).toBeLessThanOrEqual(48);
  });
});

describe('renderLayer', () => {
  it('should apply layer level to output', () => {
    const cue: Cue = {
      identityId: 'test',
      startFrame: 0,
      hitFrame: 10,
      endFrame: 20,
      waveform: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      pitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' },
      intensity: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      recipeSettings: { frequencyRange: [440, 440], gainRange: [1, 1] },
    };
    
    const layer: Layer = {
      cue,
      level: 0.5,
      muted: false,
      snapshot: null,
    };
    
    const buffer1 = renderLayer(layer, 24, 48000);
    
    // Render with level 1.0
    const layer2: Layer = { ...layer, level: 1.0 };
    const buffer2 = renderLayer(layer2, 24, 48000);
    
    // buffer1 should be approximately half of buffer2
    for (let i = frameToSample(0); i < frameToSample(20); i++) {
      if (buffer2[i] !== 0) {
        expect(Math.abs(buffer1[i] / buffer2[i] - 0.5)).toBeLessThan(0.01);
      }
    }
  });
  
  it('should return silence for muted layer', () => {
    const cue: Cue = {
      identityId: 'test',
      startFrame: 0,
      hitFrame: 10,
      endFrame: 20,
      waveform: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      pitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' },
      intensity: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      recipeSettings: { frequencyRange: [440, 440], gainRange: [1, 1] },
    };
    
    const layer: Layer = {
      cue,
      level: 1.0,
      muted: true,
      snapshot: null,
    };
    
    const buffer = renderLayer(layer, 24, 48000);
    
    // All samples should be zero
    for (let i = 0; i < buffer.length; i++) {
      expect(buffer[i]).toBe(0);
    }
  });
  
  it('should return silence for layer with no cue', () => {
    const layer: Layer = {
      cue: null,
      level: 1.0,
      muted: false,
      snapshot: null,
    };
    
    const buffer = renderLayer(layer, 24, 48000);
    
    // All samples should be zero
    for (let i = 0; i < buffer.length; i++) {
      expect(buffer[i]).toBe(0);
    }
  });
});

describe('mixAndApplyCeiling', () => {
  it('should mix multiple buffers additively', () => {
    // Use longer buffer (1 second) to avoid scene-end fade affecting test samples
    const length = 48000;
    const buffer1 = new Float32Array(length);
    const buffer2 = new Float32Array(length);
    
    // Set some mid-buffer samples (far from scene-end fade region)
    buffer1[1000] = 0.1;
    buffer1[1001] = 0.2;
    buffer2[1000] = 0.05;
    buffer2[1001] = 0.1;
    
    const result = mixAndApplyCeiling([buffer1, buffer2]);
    
    // Check that samples are summed
    expect(result.samples[1000]).toBeCloseTo(0.15, 5);
    expect(result.samples[1001]).toBeCloseTo(0.3, 5);
  });
  
  it('should apply ceiling when peak > 0.5', () => {
    // Use longer buffer to avoid scene-end fade affecting peak sample
    const length = 48000;
    const buffer = new Float32Array(length);
    buffer[1000] = 0.8; // Peak is 0.8, far from scene-end fade
    
    const result = mixAndApplyCeiling([buffer]);
    
    // Peak should be normalized to 0.5
    let peak = 0;
    for (let i = 0; i < result.samples.length; i++) {
      const abs = Math.abs(result.samples[i]);
      if (abs > peak) peak = abs;
    }
    
    expect(peak).toBeCloseTo(0.5, 5);
    expect(result.reductionDb).toBeLessThan(0); // Should have negative reduction
  });
  
  it('should not apply ceiling when peak ≤ 0.5', () => {
    const length = 48000;
    const buffer = new Float32Array(length);
    buffer[1000] = 0.3; // Peak is 0.3, well below 0.5
    
    const result = mixAndApplyCeiling([buffer]);
    
    expect(result.reductionDb).toBe(0);
  });
});

describe('cueGainAtSample', () => {
  it('should return 0 outside cue boundaries', () => {
    const cue: Cue = {
      identityId: 'test',
      startFrame: 10,
      hitFrame: 20,
      endFrame: 30,
      waveform: { points: [], interpolation: 'linear' },
      pitch: { points: [], interpolation: 'linear' },
      intensity: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      recipeSettings: { frequencyRange: [440, 440], gainRange: [0, 1] },
    };
    
    const startSample = frameToSample(10);
    const endSample = frameToSample(30);
    
    expect(cueGainAtSample(cue, startSample - 1, 48000)).toBe(0);
    expect(cueGainAtSample(cue, endSample, 48000)).toBe(0);
  });
  
  it('should apply fade-in at cue start', () => {
    const cue: Cue = {
      identityId: 'test',
      startFrame: 10,
      hitFrame: 20,
      endFrame: 30,
      waveform: { points: [], interpolation: 'linear' },
      pitch: { points: [], interpolation: 'linear' },
      intensity: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      recipeSettings: { frequencyRange: [440, 440], gainRange: [0, 1] },
    };
    
    const startSample = frameToSample(10);
    const fadeInSamples = Math.floor(0.005 * 48000); // 5ms = 240 samples
    
    // At start, gain should be 0
    expect(cueGainAtSample(cue, startSample, 48000)).toBe(0);
    
    // Halfway through fade-in, gain should be ~0.5
    const midFade = startSample + Math.floor(fadeInSamples / 2);
    const gainMid = cueGainAtSample(cue, midFade, 48000);
    expect(gainMid).toBeGreaterThan(0.4);
    expect(gainMid).toBeLessThan(0.6);
    
    // After fade-in, gain should approach 1
    const afterFade = startSample + fadeInSamples + 100;
    const gainAfter = cueGainAtSample(cue, afterFade, 48000);
    expect(gainAfter).toBeGreaterThan(0.9);
  });
});

describe('Invalid parameter handling', () => {
  it('should handle invalid frequency values', () => {
    const cue: Cue = {
      identityId: 'test',
      startFrame: 0,
      hitFrame: 10,
      endFrame: 20,
      waveform: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      pitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' },
      intensity: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      recipeSettings: { frequencyRange: [NaN, Infinity], gainRange: [0, 1] },
    };
    
    const buffer = new Float32Array(frameToSample(24));
    
    // Should not throw, should substitute 440 Hz
    expect(() => renderCue(cue, 48000, buffer)).not.toThrow();
  });
  
  it('should handle invalid gain values', () => {
    const cue: Cue = {
      identityId: 'test',
      startFrame: 0,
      hitFrame: 10,
      endFrame: 20,
      waveform: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      pitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' },
      intensity: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
      recipeSettings: { frequencyRange: [440, 440], gainRange: [NaN, Infinity] },
    };
    
    const buffer = new Float32Array(frameToSample(24));
    
    // Should not throw, should substitute 0 gain
    expect(() => renderCue(cue, 48000, buffer)).not.toThrow();
    
    // Output should be all zeros (since gain is invalid)
    for (let i = 0; i < buffer.length; i++) {
      expect(buffer[i]).toBe(0);
    }
  });
});
