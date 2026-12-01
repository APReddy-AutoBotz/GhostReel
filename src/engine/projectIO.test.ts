import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { serializeProject, parseProject } from './projectIO';
import type { Project } from '../types';

// Arbitraries for property-based testing
const pointArb = fc.record({
  x: fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
  y: fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
}).map(p => ({ x: p.x, y: p.y === -0 ? 0 : p.y })); // Normalize -0 to 0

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
  snapshot: fc.constant(null),
});

const sceneArb = fc.integer({ min: 24, max: 1440 }).chain(durationFrames =>
  fc.record({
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
    durationFrames: fc.constant(durationFrames),
    layers: fc.array(layerArb(durationFrames), { minLength: 3, maxLength: 3 }),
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
  it('round-trip save and load preserves project data', () => {
    fc.assert(
      fc.property(projectArb, (project) => {
        // Serialize
        const json = serializeProject(project);
        
        // Deserialize
        const result = parseProject(json);
        
        // Verify
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.project.version).toBe(project.version);
          expect(result.project.identityShelf).toHaveLength(project.identityShelf.length);
          expect(result.project.scenes).toHaveLength(project.scenes.length);
          expect(result.project.activeSceneIndex).toBe(project.activeSceneIndex);
          
          // Deep equality check
          expect(result.project).toEqual(project);
        }
      }),
      { numRuns: 100 }
    );
  });

  it('rejects project with corrupt JSON', () => {
    const result = parseProject('{ invalid json }');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Invalid JSON');
    }
  });

  it('rejects project with wrong version', () => {
    const invalidProject = {
      version: '2.0',
      identityShelf: [],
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
    const result = parseProject(json);
    
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('Wrong version');
    }
  });

  it('removes cue with startFrame past scene end', () => {
    const project = {
      version: '1.0',
      identityShelf: [],
      scenes: [{
        videoSource: { type: 'bundled', name: 'shot1.mp4' },
        frameRate: 24,
        durationFrames: 50,
        layers: [{
          cue: {
            identityId: 'test',
            startFrame: 100, // Past scene end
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
    
    const json = JSON.stringify(project);
    const result = parseProject(json);
    
    expect(result.success).toBe(true);
    if (result.success) {
      // After clamping startFrame to 49, hitFrame to 49+1=50, but that violates hitFrame < endFrame
      expect(result.project.scenes[0].layers[0].cue).toBeNull();
    }
  });

  it('removes cue with no hitFrame', () => {
    const project = {
      version: '1.0',
      identityShelf: [],
      scenes: [{
        videoSource: { type: 'bundled', name: 'shot1.mp4' },
        frameRate: 24,
        durationFrames: 192,
        layers: [{
          cue: {
            identityId: 'test',
            startFrame: 10,
            // hitFrame missing
            endFrame: 50,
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
    
    const json = JSON.stringify(project);
    const result = parseProject(json);
    
    expect(result.success).toBe(true);
    if (result.success) {
      // hitFrame undefined is not an integer, so cue should be removed
      expect(result.project.scenes[0].layers[0].cue).toBeNull();
    }
  });

  it('keeps cue with endFrame clamped to durationFrames', () => {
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
            startFrame: 10,
            hitFrame: 50,
            endFrame: 200, // Beyond scene end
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
    
    const json = JSON.stringify(project);
    const result = parseProject(json);
    
    expect(result.success).toBe(true);
    if (result.success) {
      const cue = result.project.scenes[0].layers[0].cue;
      expect(cue).not.toBeNull();
      if (cue) {
        expect(cue.startFrame).toBe(10);
        expect(cue.hitFrame).toBe(50);
        expect(cue.endFrame).toBe(100); // Clamped to durationFrames
      }
    }
  });

  it('rejects parseProject with null', () => {
    const result = parseProject('null');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Invalid project: expected an object');
    }
  });

  it('rejects parseProject with array', () => {
    const result = parseProject('[]');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Invalid project: expected an object');
    }
  });
});
