import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import FFT from 'fft.js';
import { renderScene, renderLayer, mixAndApplyCeiling, renderCue, cueGainAtSample, buildWavetables } from './synthesis';
import { frameToSample } from './timeline';
import type { Scene, Layer, Cue, Curve, Point } from '../types';
import { TENSION_PULSE, ENERGY_BUILD, STYLIZED_PRESENCE } from '../data/recipes';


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

const validCueArb = fc
  .record({
    startFrame: fc.integer({ min: 0, max: 60 }),
    hitFrame: fc.integer({ min: 1, max: 65 }),
    endFrame: fc.integer({ min: 2, max: 70 }),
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
        ),
        gainRange: fc.tuple(
          fc.double({ min: 0, max: 0.5, noNaN: true }),
          fc.double({ min: 0.5, max: 1, noNaN: true })
        ),
      }),
    })
  );

const layerArb = fc.record({
  cue: fc.oneof(fc.constant(null), validCueArb),
  level: fc.double({ min: 0, max: 1, noNaN: true }),
  muted: fc.boolean(),
  snapshot: fc.constant(null),
});

const sceneArb = fc.record({
  videoSource: fc.constant({ type: 'bundled' as const, name: 'test.mp4' }),
  frameRate: fc.constant(24 as const),
  durationFrames: fc.integer({ min: 24, max: 72 }),
  layers: fc.array(layerArb, { minLength: 1, maxLength: 3 }),
});

describe('Band-Limited Table Harmonic Cutoff', () => {
  it('should have zero amplitude for harmonics that would alias', () => {
    fc.assert(
      fc.property(waveformCurveArb, (curve) => {
        const wavetables = buildWavetables(curve);
        const tableSize = 2048;
        const fft = new FFT(tableSize);
        
        for (let octave = 0; octave < wavetables.octaveCount; octave++) {
          const octaveTopFreq = 20 * Math.pow(2, octave + 1);
          const maxHarmonic = Math.floor(24000 / octaveTopFreq);
          
          const table = wavetables.tables[octave];
          const complexInput = new Array(tableSize * 2);
          for (let i = 0; i < tableSize; i++) {
            complexInput[i * 2] = table[i];
            complexInput[i * 2 + 1] = 0;
          }
          
          const complexOutput = fft.createComplexArray();
          fft.transform(complexOutput, complexInput);
          
          for (let k = maxHarmonic + 1; k <= tableSize - maxHarmonic - 1; k++) {
            const real = complexOutput[k * 2];
            const imag = complexOutput[k * 2 + 1];
            const magnitude = Math.sqrt(real * real + imag * imag);
            
            // Normalize by tableSize to avoid Float32 rounding noise in raw FFT magnitude
            const normalizedAmplitude = magnitude / tableSize;
            expect(normalizedAmplitude).toBeLessThan(1e-6);
          }
        }
      }),
      { numRuns: 100 }
    );
  });
});

describe('Sawtooth Aliasing Test', () => {
  it('should have aliasing below -40 dB for sawtooth waveforms', () => {
    const sawtooth: Curve = {
      points: [
        { x: 0, y: -1 },
        { x: 1, y: 1 }
      ],
      interpolation: 'linear'
    };
    
    const frequencies = [880, 1700];
    
    for (const freq of frequencies) {
      const cue: Cue = {
        identityId: 'sawtooth-test',
        startFrame: 0,
        hitFrame: 576,
        endFrame: 1152,
        waveform: sawtooth,
        pitch: { points: [{ x: 0, y: (freq - 20) / (2000 - 20) }, { x: 1, y: (freq - 20) / (2000 - 20) }], interpolation: 'linear' },
        intensity: { points: [{ x: 0, y: 1 }, { x: 1, y: 1 }], interpolation: 'linear' },
        recipeSettings: {
          frequencyRange: [20, 2000],
          gainRange: [1, 1]
        }
      };
      
      const buffer = new Float32Array(frameToSample(1152));
      renderCue(cue, 48000, buffer);
      
      const windowStart = frameToSample(600);
      const windowSize = 48000;
      const window = buffer.slice(windowStart, windowStart + windowSize);
      
      let totalEnergy = 0;
      for (let i = 0; i < windowSize; i++) {
        totalEnergy += window[i] * window[i];
      }
      totalEnergy /= windowSize;
      
      let trueHarmonicEnergy = 0;
      const nyquist = 24000;
      
      for (let harmonic = 1; harmonic * freq < nyquist; harmonic++) {
        const omega = 2 * Math.PI * (harmonic * freq) / 48000;
        
        let sumSin = 0;
        let sumCos = 0;
        for (let i = 0; i < windowSize; i++) {
          sumSin += window[i] * Math.sin(omega * i);
          sumCos += window[i] * Math.cos(omega * i);
        }
        
        const a = 2 * Math.sqrt(sumSin * sumSin + sumCos * sumCos) / windowSize;
        
        trueHarmonicEnergy += (a * a) / 2;
      }
      
      const aliasEnergy = totalEnergy - trueHarmonicEnergy;
      const aliasRatio = aliasEnergy / totalEnergy;
      const aliasDb = 10 * Math.log10(aliasRatio);
      
      expect(aliasDb).toBeLessThan(-40);
    }
  });
});

describe('Peak Level Ceiling', () => {
  it('should produce buffer with peak <= 0.5 for any scene with valid cues', () => {
    fc.assert(
      fc.property(sceneArb, (scene) => {
        const result = renderScene(scene, 48000);
        
        let peak = 0;
        for (let i = 0; i < result.samples.length; i++) {
          const abs = Math.abs(result.samples[i]);
          if (abs > peak) {
            peak = abs;
          }
        }
        
        expect(peak).toBeLessThanOrEqual(0.5 + 1e-6);
      }),
      { numRuns: 100 }
    );
  });
});

describe('Export Duration Accuracy', () => {
  it('should return Float32Array of length exactly D x 2000 for scene with duration D frames', () => {
    fc.assert(
      fc.property(sceneArb, (scene) => {
        const result = renderScene(scene, 48000);
        const expectedLength = scene.durationFrames * 2000;
        
        expect(result.samples.length).toBe(expectedLength);
      }),
      { numRuns: 100 }
    );
  });
});

describe('Mute Excludes Layer', () => {
  it('should produce same output as scene with that layer removed', () => {
    fc.assert(
      fc.property(sceneArb, (scene) => {
        if (scene.layers.length < 2) return true;
        
        const mutedScene: Scene = {
          ...scene,
          layers: scene.layers.map((layer, i) => i === 0 ? { ...layer, muted: true } : layer)
        };
        
        const removedScene: Scene = {
          ...scene,
          layers: scene.layers.filter((_layer, i) => i !== 0)
        };
        
        const result1 = renderScene(mutedScene, 48000);
        const result2 = renderScene(removedScene, 48000);
        
        expect(result1.samples.length).toBe(result2.samples.length);
        
        // Find largest absolute difference
        let maxDiff = 0;
        for (let i = 0; i < result1.samples.length; i++) {
          const diff = Math.abs(result1.samples[i] - result2.samples[i]);
          if (diff > maxDiff) maxDiff = diff;
        }
        
        expect(maxDiff).toBeLessThan(1e-6);
      }),
      { numRuns: 100 }
    );
  });
});

describe('Render Tests for Hit Spike Accuracy', () => {
  function createCurve(points: Point[]): Curve {
    return { points, interpolation: 'linear' };
  }
  
  it('should place maximum cueGainAtSample at exactly hit sample', () => {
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
      intensity: createCurve([
        { x: 0, y: 0 },
        { x: 0.49, y: 0 },
        { x: 0.5, y: 1 },
        { x: 0.51, y: 0 },
        { x: 1, y: 0 },
      ]),
      recipeSettings: {
        frequencyRange: [1000, 1000],
        gainRange: [0, 1],
      },
    };
    
    const startSample = frameToSample(cue.startFrame);
    const hitSample = frameToSample(cue.hitFrame);
    const endSample = frameToSample(cue.endFrame);
    
    let maxGain = 0;
    let maxSample = startSample;
    
    for (let sample = startSample; sample < endSample; sample++) {
      const gain = cueGainAtSample(cue, sample, 48000);
      if (gain > maxGain) {
        maxGain = gain;
        maxSample = sample;
      }
    }
    
    expect(maxSample).toBe(hitSample);
  });
  
  it('should place largest absolute sample within 48 samples of hit sample', () => {
    const cue: Cue = {
      identityId: 'test',
      startFrame: 10,
      hitFrame: 40,
      endFrame: 100,
      waveform: createCurve([
        { x: 0, y: 0 },
        { x: 0.25, y: 1 },
        { x: 0.5, y: 0 },
        { x: 0.75, y: -1 },
        { x: 1, y: 0 },
      ]),
      pitch: createCurve([
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ]),
      intensity: createCurve([
        { x: 0, y: 0 },
        { x: 0.49, y: 0 },
        { x: 0.5, y: 1 },
        { x: 0.51, y: 0 },
        { x: 1, y: 0 },
      ]),
      recipeSettings: {
        frequencyRange: [1000, 1000],
        gainRange: [0, 1],
      },
    };
    
    const hitSample = frameToSample(cue.hitFrame);
    
    const buffer = new Float32Array(frameToSample(100));
    renderCue(cue, 48000, buffer);
    
    let maxAbs = 0;
    let maxSample = 0;
    
    for (let i = 0; i < buffer.length; i++) {
      const abs = Math.abs(buffer[i]);
      if (abs > maxAbs) {
        maxAbs = abs;
        maxSample = i;
      }
    }
    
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
    
    const layer2: Layer = { ...layer, level: 1.0 };
    const buffer2 = renderLayer(layer2, 24, 48000);
    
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
    
    // Find max absolute value
    let maxAbs = 0;
    for (let i = 0; i < buffer.length; i++) {
      const abs = Math.abs(buffer[i]);
      if (abs > maxAbs) maxAbs = abs;
    }
    
    expect(maxAbs).toBe(0);
  });
  
  it('should return silence for layer with no cue', () => {
    const layer: Layer = {
      cue: null,
      level: 1.0,
      muted: false,
      snapshot: null,
    };
    
    const buffer = renderLayer(layer, 24, 48000);
    
    // Find max absolute value
    let maxAbs = 0;
    for (let i = 0; i < buffer.length; i++) {
      const abs = Math.abs(buffer[i]);
      if (abs > maxAbs) maxAbs = abs;
    }
    
    expect(maxAbs).toBe(0);
  });
});

describe('mixAndApplyCeiling', () => {
  it('should mix multiple buffers additively', () => {
    const length = 48000;
    const buffer1 = new Float32Array(length);
    const buffer2 = new Float32Array(length);
    
    buffer1[1000] = 0.1;
    buffer1[1001] = 0.2;
    buffer2[1000] = 0.05;
    buffer2[1001] = 0.1;
    
    const result = mixAndApplyCeiling([buffer1, buffer2]);
    
    expect(result.samples[1000]).toBeCloseTo(0.15, 5);
    expect(result.samples[1001]).toBeCloseTo(0.3, 5);
  });
  
  it('should apply ceiling when peak > 0.5', () => {
    const length = 48000;
    const buffer = new Float32Array(length);
    buffer[1000] = 0.8;
    
    const result = mixAndApplyCeiling([buffer]);
    
    let peak = 0;
    for (let i = 0; i < result.samples.length; i++) {
      const abs = Math.abs(result.samples[i]);
      if (abs > peak) peak = abs;
    }
    
    expect(peak).toBeCloseTo(0.5, 5);
    expect(result.reductionDb).toBeLessThan(0);
  });
  
  it('should not apply ceiling when peak <= 0.5', () => {
    const length = 48000;
    const buffer = new Float32Array(length);
    buffer[1000] = 0.3;
    
    const result = mixAndApplyCeiling([buffer]);
    
    expect(result.reductionDb).toBe(0);
  });

describe('Starter Recipe Peak Levels', () => {
  it('should produce reductionDb=0 for each starter recipe as single layer at level 1.0', () => {
    const recipes = [TENSION_PULSE, ENERGY_BUILD, STYLIZED_PRESENCE];
    const durationFrames = 1200; // 50 seconds at 24 fps
    
    for (const recipe of recipes) {
      // Create cue from recipe (60 frame duration: start=100, hit=130, end=160)
      const cue: Cue = {
        identityId: recipe.id,
        startFrame: 100,
        hitFrame: 130,
        endFrame: 160,
        waveform: recipe.waveform,
        pitch: recipe.defaultPitch,
        intensity: recipe.defaultIntensity,
        recipeSettings: recipe.recipeSettings,
      };
      
      const scene: Scene = {
        videoSource: { type: 'bundled', name: 'test.mp4' },
        frameRate: 24,
        durationFrames,
        layers: [
          {
            cue,
            level: 1.0,
            muted: false,
            snapshot: null,
          },
        ],
      };
      
      const result = renderScene(scene, 48000);
      
      expect(result.reductionDb).toBe(0);
    }
  });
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
    const fadeInSamples = Math.floor(0.005 * 48000);
    
    expect(cueGainAtSample(cue, startSample, 48000)).toBe(0);
    
    const midFade = startSample + Math.floor(fadeInSamples / 2);
    const gainMid = cueGainAtSample(cue, midFade, 48000);
    expect(gainMid).toBeGreaterThan(0.4);
    expect(gainMid).toBeLessThan(0.6);
    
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
    
    expect(() => renderCue(cue, 48000, buffer)).not.toThrow();
    
    // Find max absolute value
    let maxAbs = 0;
    for (let i = 0; i < buffer.length; i++) {
      const abs = Math.abs(buffer[i]);
      if (abs > maxAbs) maxAbs = abs;
    }
    
    expect(maxAbs).toBe(0);
  });
});