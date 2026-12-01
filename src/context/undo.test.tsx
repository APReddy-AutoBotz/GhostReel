import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { AppProvider, useAppContext } from './AppContext';

describe('Undo/Redo behavior', () => {
  it('restores cue after CLEAR_CUE then UNDO', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    // Initial state has starter cue on layer 0
    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;
    expect(initialCue).not.toBeNull();
    expect(result.current.state.undoStack.length).toBe(0);

    // Clear the cue
    act(() => {
      result.current.dispatch({
        type: 'CLEAR_CUE',
        sceneIndex: 0,
        layerIndex: 0,
      });
    });

    // Cue should be cleared
    expect(result.current.state.project.scenes[0].layers[0].cue).toBeNull();
    expect(result.current.state.undoStack.length).toBe(1);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    // Cue should be restored
    const restoredCue = result.current.state.project.scenes[0].layers[0].cue;
    expect(restoredCue).not.toBeNull();
    expect(restoredCue?.startFrame).toBe(initialCue.startFrame);
    expect(restoredCue?.hitFrame).toBe(initialCue.hitFrame);
    expect(restoredCue?.endFrame).toBe(initialCue.endFrame);
    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('restores cue state after UPDATE_CUE then UNDO', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;
    const originalHitFrame = initialCue.hitFrame;

    // Update the cue (move hit marker)
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: originalHitFrame + 10 },
      });
    });

    // Hit frame should be changed
    expect(result.current.state.project.scenes[0].layers[0].cue?.hitFrame).toBe(originalHitFrame + 10);
    expect(result.current.state.undoStack.length).toBe(1);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    // Hit frame should be restored
    expect(result.current.state.project.scenes[0].layers[0].cue?.hitFrame).toBe(originalHitFrame);
    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('restores level after BEGIN_LEVEL_EDIT + UPDATE_LAYER then UNDO', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialLevel = result.current.state.project.scenes[0].layers[0].level;

    // Begin level edit (pushes snapshot)
    act(() => {
      result.current.dispatch({ type: 'BEGIN_LEVEL_EDIT' });
    });

    expect(result.current.state.undoStack.length).toBe(1);

    // Update level
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_LAYER',
        sceneIndex: 0,
        layerIndex: 0,
        layer: { level: 0.5 },
      });
    });

    // Level should be changed, stack size unchanged
    expect(result.current.state.project.scenes[0].layers[0].level).toBe(0.5);
    expect(result.current.state.undoStack.length).toBe(1);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    // Level should be restored
    expect(result.current.state.project.scenes[0].layers[0].level).toBe(initialLevel);
    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('leaves undo stack unchanged after SET_ACTIVE_SCENE', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    // Switch to scene 1
    act(() => {
      result.current.dispatch({ type: 'SET_ACTIVE_SCENE', payload: 1 });
    });

    // Undo stack should remain empty
    expect(result.current.state.undoStack.length).toBe(0);
    expect(result.current.state.project.activeSceneIndex).toBe(1);
  });

  it('empties redo stack when new edit is made', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;

    // Make an edit
    act(() => {
      result.current.dispatch({
        type: 'CLEAR_CUE',
        sceneIndex: 0,
        layerIndex: 0,
      });
    });

    expect(result.current.state.undoStack.length).toBe(1);
    expect(result.current.state.redoStack.length).toBe(0);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    expect(result.current.state.undoStack.length).toBe(0);
    expect(result.current.state.redoStack.length).toBe(1);

    // Make a new edit (should clear redo stack)
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: initialCue.hitFrame + 5 },
      });
    });

    expect(result.current.state.undoStack.length).toBe(1);
    expect(result.current.state.redoStack.length).toBe(0);
  });

  it('limits undo stack to 50 entries', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;

    // Make 52 edits
    for (let i = 0; i < 52; i++) {
      act(() => {
        result.current.dispatch({
          type: 'UPDATE_CUE',
          sceneIndex: 0,
          layerIndex: 0,
          cue: { ...initialCue, hitFrame: initialCue.hitFrame + i + 1 },
        });
      });
    }

    // Stack should be capped at 50
    expect(result.current.state.undoStack.length).toBe(50);
  });

  it('restores identity shelf after ADD_IDENTITY then UNDO', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialIdentityCount = result.current.state.project.identityShelf.length;

    const newIdentity = {
      id: 'test-identity',
      name: 'Test Identity',
      waveform: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' as const },
      defaultPitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' as const },
      defaultIntensity: { points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }], interpolation: 'linear' as const },
      recipeSettings: {
        frequencyRange: [100, 1000] as [number, number],
        gainRange: [0, 1] as [number, number],
      },
    };

    // Add identity
    act(() => {
      result.current.dispatch({ type: 'ADD_IDENTITY', payload: newIdentity });
    });

    expect(result.current.state.project.identityShelf.length).toBe(initialIdentityCount + 1);
    expect(result.current.state.undoStack.length).toBe(1);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    expect(result.current.state.project.identityShelf.length).toBe(initialIdentityCount);
    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('restores identity shelf after DELETE_IDENTITY then UNDO', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    // First add a custom identity
    const newIdentity = {
      id: 'test-identity-to-delete',
      name: 'Test Identity',
      waveform: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' as const },
      defaultPitch: { points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], interpolation: 'linear' as const },
      defaultIntensity: { points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }], interpolation: 'linear' as const },
      recipeSettings: {
        frequencyRange: [100, 1000] as [number, number],
        gainRange: [0, 1] as [number, number],
      },
    };

    act(() => {
      result.current.dispatch({ type: 'ADD_IDENTITY', payload: newIdentity });
    });

    const countAfterAdd = result.current.state.project.identityShelf.length;

    // Delete the identity
    act(() => {
      result.current.dispatch({ type: 'DELETE_IDENTITY', identityId: 'test-identity-to-delete' });
    });

    expect(result.current.state.project.identityShelf.length).toBe(countAfterAdd - 1);
    expect(result.current.state.undoStack.length).toBe(2); // ADD and DELETE

    // Undo delete
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    expect(result.current.state.project.identityShelf.length).toBe(countAfterAdd);
    const restored = result.current.state.project.identityShelf.find(id => id.id === 'test-identity-to-delete');
    expect(restored).not.toBeUndefined();
  });

  it('restores snapshot after SAVE_LAYER_SNAPSHOT then UNDO', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.project.scenes[0].layers[0].snapshot).toBeNull();

    // Save snapshot
    act(() => {
      result.current.dispatch({
        type: 'SAVE_LAYER_SNAPSHOT',
        sceneIndex: 0,
        layerIndex: 0,
      });
    });

    expect(result.current.state.project.scenes[0].layers[0].snapshot).not.toBeNull();
    expect(result.current.state.undoStack.length).toBe(1);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    expect(result.current.state.project.scenes[0].layers[0].snapshot).toBeNull();
  });

  it('supports redo after undo', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;
    const originalHitFrame = initialCue.hitFrame;

    // Make an edit
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: originalHitFrame + 10 },
      });
    });

    expect(result.current.state.project.scenes[0].layers[0].cue?.hitFrame).toBe(originalHitFrame + 10);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });

    expect(result.current.state.project.scenes[0].layers[0].cue?.hitFrame).toBe(originalHitFrame);
    expect(result.current.state.redoStack.length).toBe(1);

    // Redo
    act(() => {
      result.current.dispatch({ type: 'REDO' });
    });

    expect(result.current.state.project.scenes[0].layers[0].cue?.hitFrame).toBe(originalHitFrame + 10);
    expect(result.current.state.redoStack.length).toBe(0);
  });

  it('does NOT push undo for playback actions', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_PLAYING', payload: true });
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_VOLUME', payload: 0.5 });
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_CURRENT_FRAME', payload: 100 });
    });

    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('does NOT push undo for mute', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({
        type: 'UPDATE_LAYER',
        sceneIndex: 0,
        layerIndex: 0,
        layer: { muted: true },
      });
    });

    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('does NOT push undo for comparison toggle', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_COMPARISON_ACTIVE', payload: true });
    });

    expect(result.current.state.undoStack.length).toBe(0);
  });
});
