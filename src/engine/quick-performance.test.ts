// Quick performance test with shorter duration
// REQ-H1.4: Measure render performance

import { describe, it } from 'vitest';
import { renderLayer, renderScene } from './synthesis';
import { getStarterRecipes } from '../data/recipes';
import type { Scene, Layer, Cue, Curve } from '../types';

function generateCurve(numPoints: number, yRange: [number, number] = [0, 1]): Curve {
  const points = [];
  for (let i = 0; i < numPoints; i++) {
    const x = i / (numPoints - 1);
    const y = yRange[0] + Math.random() * (yRange[1] - yRange[0]);
    points.push({ x, y });
  }
  return { points, interpolation: 'linear' };
}

function generateTestCue(durationFrames: number, numCurvePoints: number): Cue {
  return {
    identityId: 'test',
    startFrame: 0,
    hitFrame: Math.floor(durationFrames / 2),
    endFrame: durationFrames,
    waveform: generateCurve(numCurvePoints, [-1, 1]),
    pitch: generateCurve(numCurvePoints, [0, 1]),
    intensity: generateCurve(numCurvePoints, [0, 1]),
    recipeSettings: {
      frequencyRange: [110, 880],
      gainRange: [0.0, 0.7],
    },
  };
}

function generateTestLayer(durationFrames: number, numCurvePoints: number): Layer {
  return {
    cue: generateTestCue(durationFrames, numCurvePoints),
    level: 0.8,
    muted: false,
    snapshot: null,
  };
}

function generateTestScene(numLayers: number, durationFrames: number, numCurvePoints: number): Scene {
  const layers: Layer[] = [];
  for (let i = 0; i < numLayers; i++) {
    layers.push(generateTestLayer(durationFrames, numCurvePoints));
  }
  
  return {
    videoSource: { type: 'bundled', name: 'test' },
    frameRate: 24,
    durationFrames,
    layers,
  };
}

describe('Quick Render Performance', () => {
  it('measures renderLayer for 10 seconds', () => {
    const layer = generateTestLayer(240, 300); // 10 seconds
    const startTime = performance.now();
    renderLayer(layer, 240, 48000);
    const endTime = performance.now();
    console.log(`\n10-second layer: ${(endTime - startTime).toFixed(2)} ms`);
  });
  
  it('measures renderLayer for 60 seconds', () => {
    const layer = generateTestLayer(1440, 300); // 60 seconds
    const startTime = performance.now();
    renderLayer(layer, 1440, 48000);
    const endTime = performance.now();
    const renderTime = endTime - startTime;
    
    console.log(`\n=== ONE-LAYER RENDER PERFORMANCE ===`);
    console.log(`Duration: 60 seconds (1440 frames)`);
    console.log(`Render time: ${renderTime.toFixed(2)} ms`);
    console.log(`Budget: 250 ms`);
    console.log(`Status: ${renderTime <= 250 ? 'PASS' : 'FAIL'}`);
  });
  
  it('measures renderScene for 60 seconds with 3 layers', () => {
    const scene = generateTestScene(3, 1440, 300);
    const startTime = performance.now();
    renderScene(scene, 48000);
    const endTime = performance.now();
    const renderTime = endTime - startTime;
    
    console.log(`\n=== THREE-LAYER SCENE PERFORMANCE ===`);
    console.log(`Duration: 60 seconds (1440 frames)`);
    console.log(`Render time: ${renderTime.toFixed(2)} ms`);
  });

  it('measures typical 4-second cues with starter recipes', () => {
    const recipes = getStarterRecipes();
    
    console.log(`\n=== TYPICAL 4-SECOND CUE PERFORMANCE ===`);
    
    recipes.forEach((recipe) => {
      const cue: Cue = {
        identityId: recipe.id,
        startFrame: 0,
        hitFrame: 48, // 2 seconds
        endFrame: 96, // 4 seconds total
        waveform: recipe.waveform,
        pitch: recipe.defaultPitch,
        intensity: recipe.defaultIntensity,
        recipeSettings: recipe.recipeSettings,
      };
      
      const layer: Layer = {
        cue,
        level: 0.8,
        muted: false,
        snapshot: null,
      };
      
      // Create scene with 60-second duration but only 4-second cue
      const scene: Scene = {
        videoSource: { type: 'bundled', name: 'test' },
        frameRate: 24,
        durationFrames: 1440, // 60 seconds
        layers: [layer, { cue: null, level: 0.8, muted: false, snapshot: null }, { cue: null, level: 0.8, muted: false, snapshot: null }],
      };
      
      const startTime = performance.now();
      renderScene(scene, 48000);
      const endTime = performance.now();
      const renderTime = endTime - startTime;
      
      console.log(`${recipe.name}: ${renderTime.toFixed(2)} ms`);
    });
  });
});
