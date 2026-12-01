import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { appReducer, createInitialState, type AppAction } from '../context/AppContext';
import type { Cue } from '../types';

// Feature: ghostreel-mvp, Property 10: Layer Independence

/**
 * Property 10: Layer Independence
 * Validates: Requirements REQ-C2.4, REQ-C3.6
 * 
 * For any scene with multiple layers, editing one layer's cue leaves all other layers' cue data and settings unchanged.
 */

// Arbitraries
const pointArb = fc.record({
  x: fc.double({ min: 0, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x),
  y: fc.double({ min: -1, max: 1, noNaN: true }).map(y => y === -0 ? 0 : y),
});

const curveArb = fc.record({
  interpolation: fc.constant('linear' as const),
  points: fc.array(pointArb, { minLength: 2, maxLength: 100 }),
});

const recipeSettingsArb = fc.record({
  frequencyRange: fc.tuple(
    fc.integer({ min: 20, max: 1000 }),
    fc.integer({ min: 1000, max: 2000 })
  ),
  gainRange: fc.tuple(
    fc.double({ min: 0, max: 0.5, noNaN: true }).map(x => x === -0 ? 0 : x),
    fc.double({ min: 0.5, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x)
  ),
  voices: fc.option(
    fc.array(
      fc.record({
        ratio: fc.double({ min: 0.5, max: 4, noNaN: true }).map(x => x === -0 ? 0 : x),
        level: fc.double({ min: 0, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x),
      }),
      { minLength: 1, maxLength: 5 }
    ),
    { nil: undefined }
  ),
  pulse: fc.option(
    fc.record({
      startHz: fc.double({ min: 1, max: 10, noNaN: true }).map(x => x === -0 ? 0 : x),
      hitHz: fc.double({ min: 1, max: 10, noNaN: true }).map(x => x === -0 ? 0 : x),
      depth: fc.double({ min: 0, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x),
    }),
    { nil: undefined }
  ),
  vibrato: fc.option(
    fc.record({
      hz: fc.double({ min: 1, max: 10, noNaN: true }).map(x => x === -0 ? 0 : x),
      cents: fc.double({ min: 0, max: 100, noNaN: true }).map(x => x === -0 ? 0 : x),
    }),
    { nil: undefined }
  ),
});

const cueArb = fc
  .tuple(
    fc.integer({ min: 0, max: 170 }),
    fc.integer({ min: 1, max: 10 }),
    fc.integer({ min: 1, max: 10 })
  )
  .chain(([start, hitOffset, endOffset]) => {
    const hit = start + hitOffset;
    const end = hit + endOffset;
    if (end > 192) return fc.constant(null);
    
    return fc.record({
      identityId: fc.string({ minLength: 1, maxLength: 20 }),
      startFrame: fc.constant(start),
      hitFrame: fc.constant(hit),
      endFrame: fc.constant(end),
      waveform: curveArb,
      pitch: curveArb,
      intensity: curveArb,
      recipeSettings: recipeSettingsArb,
    });
  })
  .filter((cue): cue is Cue => cue !== null);

describe('Layer Independence', () => {
  it('Property 10: editing one layer leaves other layers unchanged', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 }), // Which layer to edit
        fc.oneof(
          fc.constant('UPDATE_CUE' as const),
          fc.constant('CLEAR_CUE' as const),
          fc.constant('UPDATE_LAYER' as const)
        ),
        cueArb,
        fc.double({ min: 0, max: 1, noNaN: true }).map(x => x === -0 ? 0 : x),
        (editLayerIndex, actionType, newCue, newLevel) => {
          // Start from initial state
          const initialState = createInitialState();
          const scene = initialState.project.scenes[0];
          
          // Clone other layers before edit
          const otherLayerIndices = [0, 1, 2].filter(i => i !== editLayerIndex);
          const otherLayersBefore = otherLayerIndices.map(i => JSON.stringify(scene.layers[i]));
          
          // Dispatch edit action
          let action: AppAction;
          if (actionType === 'UPDATE_CUE') {
            action = {
              type: 'UPDATE_CUE',
              sceneIndex: 0,
              layerIndex: editLayerIndex,
              cue: newCue,
            };
          } else if (actionType === 'CLEAR_CUE') {
            action = {
              type: 'CLEAR_CUE',
              sceneIndex: 0,
              layerIndex: editLayerIndex,
            };
          } else {
            action = {
              type: 'UPDATE_LAYER',
              sceneIndex: 0,
              layerIndex: editLayerIndex,
              layer: { level: newLevel },
            };
          }
          
          const newState = appReducer(initialState, action);
          const editedScene = newState.project.scenes[0];
          
          // Verify other layers unchanged
          const otherLayersAfter = otherLayerIndices.map(i => JSON.stringify(editedScene.layers[i]));
          
          for (let i = 0; i < otherLayerIndices.length; i++) {
            if (otherLayersBefore[i] !== otherLayersAfter[i]) {
              return false;
            }
          }
          
          return true;
        }
      ),
      { numRuns: 100 }
    );
  });
});
