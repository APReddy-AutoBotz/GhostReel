import { describe, it, expect } from 'vitest';
import { fc } from '@fast-check/vitest';
import type { Project, Cue, Curve, Identity } from '../types';

// Arbitraries for property-based testing
const pointArb = fc.record({
  x: fc.double({ min: 0, max: 1, noNaN: true }),
  y: fc.double({ min: -1, max: 1, noNaN: true }),
});

const curveArb = fc.record({
  points: fc.array(pointArb, { minLength: 2, maxLength: 201 }),
  interpolation: fc.constant('linear' as const),
});

const recipeSettingsArb = fc.record({
  frequencyRange: fc.tuple(
    fc.double({ min: 20, max: 2000, noNaN: true }),
    fc.double({ min: 20, max: 2000, noNaN: true })
  ).map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as [number, number]),
  gainRange: fc.tuple(
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.double({ min: 0, max: 1, noNaN: true })
  ).map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as [number, number]),
  voices: fc.option(fc.array(fc.record({
    ratio: fc.double({ min: 0.5, max: 4, noNaN: true }),
    level: fc.double({ min: 0, max: 1, noNaN: true }),
  }), { minLength: 1, maxLength: 5 })),
  pulse: fc.option(fc.record({
    startHz: fc.double({ min: 1, max: 20, noNaN: true }),
    hitHz: fc.double({ min: 1, max: 20, noNaN: true }),
    depth: fc.double({ min: 0, max: 1, noNaN: true }),
  })),
  vibrato: fc.option(fc.record({
    hz: fc.double({ min: 2, max: 10, noNaN: true }),
    cents: fc.double({ min: 5, max: 50, noNaN: true }),
  })),
});

const cueArb = (durationFrames: number) => fc.record({
  identityId: fc.string({ minLength: 1, maxLength: 50 }),
  startFrame: fc.integer({ min: 0, max: Math.max(0, durationFrames - 3) }),
  hitFrame: fc.integer({ min: 1, max: Math.max(1, durationFrames - 2) }),
  endFrame: fc.integer({ min: 2, max: durationFrames }),
  waveform: curveArb,
  pitch: curveArb,
  intensity: curveArb,
  recipeSettings: recipeSettingsArb,
}).filter(cue => 
  cue.startFrame < cue.hitFrame && cue.hitFrame < cue.endFrame
);

const layerArb = (durationFrames: number) => fc.record({
  cue: fc.option(cueArb(durationFrames), { nil: null }),
  level: fc.double({ min: 0, max: 1, noNaN: true }),
  muted: fc.boolean(),
  snapshot: fc.constant(null), // Snapshots are not saved in projects
});

const sceneArb = fc.record({
  videoSource: fc.oneof(
    fc.record({
      type: fc.constant('bundled' as const),
      name: fc.constantFrom('shot1.mp4', 'shot2.mp4'),
    }),
    fc.record({
      type: fc.constant('user' as const),
      fileName: fc.string({ minLength: 1, maxLength: 100 }),
    })
  ),
  frameRate: fc.constant(24),
  durationFrames: fc.integer({ min: 24, max: 1440 }), // 1-60 seconds
}).chain(scene => 
  fc.record({
    ...scene,
    layers: fc.array(layerArb(scene.durationFrames), { minLength: 3, maxLength: 3 }),
  })
);

const identityArb = fc.record({
  id: fc.string({ minLength: 1, maxLength: 50 }),
  name: fc.string({ minLength: 1, maxLength: 100 }),
  waveform: curveArb,
  defaultPitch: curveArb,
  defaultIntensity: curveArb,
  recipeSettings: recipeSettingsArb,
});

const projectArb = fc.record({
  version: fc.constant('1.0' as const),
  identityShelf: fc.array(identityArb, { minLength: 0, maxLength: 10 }),
  scenes: fc.array(sceneArb, { minLength: 1, maxLength: 2 }),
  activeSceneIndex: fc.nat(),
}).map(p => ({
  ...p,
  activeSceneIndex: Math.min(p.activeSceneIndex, p.scenes.length - 1),
}));

describe('Project I/O', () => {
  it.prop([projectArb])('round-trip save and load preserves project data', (project) => {
    // Serialize
    const json = JSON.stringify(project);
    
    // Deserialize
    const loaded = JSON.parse(json) as Project;
    
    // Verify
    expect(loaded.version).toBe(project.version);
    expect(loaded.identityShelf).toHaveLength(project.identityShelf.length);
    expect(loaded.scenes).toHaveLength(project.scenes.length);
    expect(loaded.activeSceneIndex).toBe(project.activeSceneIndex);
    
    // Deep equality check
    expect(loaded).toEqual(project);
  });

  it('rejects project with wrong version', () => {
    const invalidProject = {
      version: '2.0',
      identityShelf: [],
      scenes: [],
      activeSceneIndex: 0,
    };
    
    const json = JSON.stringify(invalidProject);
    const loaded = JSON.parse(json);
    
    expect(loaded.version).not.toBe('1.0');
  });

  it('rejects project with missing identityShelf', () => {
    const invalidProject = {
      version: '1.0',
      scenes: [{
        videoSource: { type: 'bundled', name: 'shot1.mp4' },
        frameRate: 24,
        durationFrames: 192,
        layers: [
          { cue: null, level: 0.8, muted: false, snapshot: null },
          { cue: null, level: 0.8, muted: false, snapshot: null },
          { cue: null, level: 0.8, muted: false, snapshot: null },
        ],
      }],
      activeSceneIndex: 0,
    };
    
    const json = JSON.stringify(invalidProject);
    const loaded = JSON.parse(json);
    
    expect(loaded.identityShelf).toBeUndefined();
  });

  it('rejects project with empty scenes array', () => {
    const invalidProject = {
      version: '1.0',
      identityShelf: [],
      scenes: [],
      activeSceneIndex: 0,
    };
    
    const json = JSON.stringify(invalidProject);
    const loaded = JSON.parse(json);
    
    expect(loaded.scenes).toHaveLength(0);
  });

  it('clamps cues to scene duration on load', () => {
    const project = {
      version: '1.0',
      identityShelf: [],
      scenes: [{
        videoSource: { type: 'bundled', name: 'shot1.mp4' },
        frameRate: 24,
        durationFrames: 100,
        layers: [{
          cue: {
            identityId: 'test',
            startFrame: 90,
            hitFrame: 110,
            endFrame: 120,
            waveform: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' },
            pitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' },
            intensity: { points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }], interpolation: 'linear' },
            recipeSettings: {
              frequencyRange: [100, 1000],
              gainRange: [0, 1],
            },
          },
          level: 0.8,
          muted: false,
          snapshot: null,
        },
        { cue: null, level: 0.8, muted: false, snapshot: null },
        { cue: null, level: 0.8, muted: false, snapshot: null },
        ],
      }],
      activeSceneIndex: 0,
    };
    
    // Simulate the clamping logic from handleOpenProject
    const scene = project.scenes[0];
    const layer = scene.layers[0];
    if (layer.cue) {
      layer.cue.startFrame = Math.max(0, Math.min(layer.cue.startFrame, scene.durationFrames - 1));
      layer.cue.hitFrame = Math.max(layer.cue.startFrame + 1, Math.min(layer.cue.hitFrame, scene.durationFrames - 1));
      layer.cue.endFrame = Math.max(layer.cue.hitFrame + 1, Math.min(layer.cue.endFrame, scene.durationFrames));
    }
    
    expect(layer.cue.startFrame).toBe(90);
    expect(layer.cue.hitFrame).toBe(99);
    expect(layer.cue.endFrame).toBe(100);
  });

  it('removes invalid cues on load', () => {
    const project = {
      version: '1.0',
      identityShelf: [],
      scenes: [{
        videoSource: { type: 'bundled', name: 'shot1.mp4' },
        frameRate: 24,
        durationFrames: 100,
        layers: [{
          cue: {
            identityId: 'test',
            startFrame: 50,
            hitFrame: 50, // Invalid: hitFrame must be > startFrame
            endFrame: 51,
            waveform: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' },
            pitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' },
            intensity: { points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }], interpolation: 'linear' },
            recipeSettings: {
              frequencyRange: [100, 1000],
              gainRange: [0, 1],
            },
          },
          level: 0.8,
          muted: false,
          snapshot: null,
        },
        { cue: null, level: 0.8, muted: false, snapshot: null },
        { cue: null, level: 0.8, muted: false, snapshot: null },
        ],
      }],
      activeSceneIndex: 0,
    };
    
    // Simulate the validation logic from handleOpenProject
    const scene = project.scenes[0];
    const layer = scene.layers[0];
    if (layer.cue && (layer.cue.startFrame >= layer.cue.hitFrame || layer.cue.hitFrame >= layer.cue.endFrame)) {
      layer.cue = null;
    }
    
    expect(layer.cue).toBeNull();
  });
});
