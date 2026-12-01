import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { AppProvider, useAppContext } from './AppContext';

describe('AppContext', () => {
  it('provides initial state', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.project.version).toBe('1.0');
    
    // Verify bundled starter scene is loaded (REQ-A1.1)
    expect(result.current.state.project.identityShelf).toHaveLength(3); // Three starter recipes
    expect(result.current.state.project.identityShelf[0].name).toBe('Tension Pulse');
    expect(result.current.state.project.identityShelf[1].name).toBe('Energy Build and Release');
    expect(result.current.state.project.identityShelf[2].name).toBe('Stylized Presence');
    
    expect(result.current.state.project.scenes).toHaveLength(2); // Two scenes (shot1 and shot2)
    const scene = result.current.state.project.scenes[0];
    expect(scene.videoSource).toEqual({ type: 'bundled', name: 'shot1.mp4' });
    expect(scene.frameRate).toBe(24);
    expect(scene.durationFrames).toBe(192); // 8 seconds at 24 fps
    expect(scene.layers).toHaveLength(3);
    
    // Verify starter cue on layer 0
    const layer0 = scene.layers[0];
    expect(layer0.cue).not.toBeNull();
    expect(layer0.cue?.identityId).toBe('starter-tension-pulse');
    expect(layer0.cue?.startFrame).toBe(48);
    expect(layer0.cue?.hitFrame).toBe(96);
    expect(layer0.cue?.endFrame).toBe(144);
    expect(layer0.level).toBe(1.0);
    expect(layer0.muted).toBe(false);
    
    // Verify layers 1 and 2 have no cue
    expect(scene.layers[1].cue).toBeNull();
    expect(scene.layers[1].level).toBe(0.8);
    expect(scene.layers[2].cue).toBeNull();
    expect(scene.layers[2].level).toBe(0.8);
    
    expect(result.current.state.project.activeSceneIndex).toBe(0);
    expect(result.current.state.playback.isPlaying).toBe(false);
    expect(result.current.state.playback.volume).toBe(0.8);
    expect(result.current.state.ui.selectedLayer).toBe(0);
  });

  it('updates volume', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    act(() => {
      result.current.dispatch({ type: 'SET_VOLUME', payload: 0.5 });
    });

    expect(result.current.state.playback.volume).toBe(0.5);
  });

  it('clamps volume between 0 and 1', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    act(() => {
      result.current.dispatch({ type: 'SET_VOLUME', payload: 1.5 });
    });
    expect(result.current.state.playback.volume).toBe(1);

    act(() => {
      result.current.dispatch({ type: 'SET_VOLUME', payload: -0.5 });
    });
    expect(result.current.state.playback.volume).toBe(0);
  });

  it('toggles playing state', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.playback.isPlaying).toBe(false);

    act(() => {
      result.current.dispatch({ type: 'SET_PLAYING', payload: true });
    });
    expect(result.current.state.playback.isPlaying).toBe(true);

    act(() => {
      result.current.dispatch({ type: 'SET_PLAYING', payload: false });
    });
    expect(result.current.state.playback.isPlaying).toBe(false);
  });

  it('updates current frame', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    act(() => {
      result.current.dispatch({ type: 'SET_CURRENT_FRAME', payload: 100 });
    });

    expect(result.current.state.playback.currentFrame).toBe(100);
  });

  it('selects layer', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    act(() => {
      result.current.dispatch({ type: 'SET_SELECTED_LAYER', payload: 2 });
    });

    expect(result.current.state.ui.selectedLayer).toBe(2);
  });

  it('clamps selected layer between 0 and 2', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    act(() => {
      result.current.dispatch({ type: 'SET_SELECTED_LAYER', payload: 5 });
    });
    expect(result.current.state.ui.selectedLayer).toBe(2);

    act(() => {
      result.current.dispatch({ type: 'SET_SELECTED_LAYER', payload: -1 });
    });
    expect(result.current.state.ui.selectedLayer).toBe(0);
  });

  it('dismisses tour', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.ui.tourDismissed).toBe(false);

    act(() => {
      result.current.dispatch({ type: 'DISMISS_TOUR' });
    });

    expect(result.current.state.ui.tourDismissed).toBe(true);
  });

  it('dismisses credit note', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.ui.creditNoteDismissed).toBe(false);

    act(() => {
      result.current.dispatch({ type: 'DISMISS_CREDIT_NOTE' });
    });

    expect(result.current.state.ui.creditNoteDismissed).toBe(true);
  });

  it('toggles test page', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.ui.showTestPage).toBe(false);

    act(() => {
      result.current.dispatch({ type: 'TOGGLE_TEST_PAGE' });
    });
    expect(result.current.state.ui.showTestPage).toBe(true);

    act(() => {
      result.current.dispatch({ type: 'TOGGLE_TEST_PAGE' });
    });
    expect(result.current.state.ui.showTestPage).toBe(false);
  });

  it('manages undo/redo stack', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    // Initial state has empty stacks
    expect(result.current.state.undoStack.length).toBe(0);
    expect(result.current.state.redoStack.length).toBe(0);

    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;

    // Make an edit (pushes snapshot automatically)
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: initialCue.hitFrame + 5 },
      });
    });
    expect(result.current.state.undoStack.length).toBe(1);

    // Make another edit
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: initialCue.hitFrame + 10 },
      });
    });
    expect(result.current.state.undoStack.length).toBe(2);

    // Undo
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });
    expect(result.current.state.undoStack.length).toBe(1);
    expect(result.current.state.redoStack.length).toBe(1);

    // Redo
    act(() => {
      result.current.dispatch({ type: 'REDO' });
    });
    expect(result.current.state.undoStack.length).toBe(2);
    expect(result.current.state.redoStack.length).toBe(0);
  });

  it('limits undo stack to 50 entries', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;

    // Make 60 edits (each pushes a snapshot)
    act(() => {
      for (let i = 0; i < 60; i++) {
        result.current.dispatch({
          type: 'UPDATE_CUE',
          sceneIndex: 0,
          layerIndex: 0,
          cue: { ...initialCue, hitFrame: initialCue.hitFrame + i + 1 },
        });
      }
    });

    // Should only have 50 entries
    expect(result.current.state.undoStack.length).toBe(50);
  });

  it('clears redo stack on new action', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;

    // Make two edits
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: initialCue.hitFrame + 5 },
      });
    });

    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: initialCue.hitFrame + 10 },
      });
    });

    // Undo to populate redo stack
    act(() => {
      result.current.dispatch({ type: 'UNDO' });
    });
    expect(result.current.state.redoStack.length).toBe(1);

    // New action should clear redo stack
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: initialCue.hitFrame + 15 },
      });
    });
    expect(result.current.state.redoStack.length).toBe(0);
  });

  it('switches between scenes and preserves cues', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    // Initial state has scene 0 active with a starter cue on layer 0
    expect(result.current.state.project.activeSceneIndex).toBe(0);
    const scene0Layer0InitialCue = result.current.state.project.scenes[0].layers[0].cue;
    expect(scene0Layer0InitialCue).not.toBeNull();
    expect(scene0Layer0InitialCue?.hitFrame).toBe(96);

    // Switch to scene 1
    act(() => {
      result.current.dispatch({ type: 'SET_ACTIVE_SCENE', payload: 1 });
    });
    expect(result.current.state.project.activeSceneIndex).toBe(1);

    // Switch back to scene 0
    act(() => {
      result.current.dispatch({ type: 'SET_ACTIVE_SCENE', payload: 0 });
    });
    expect(result.current.state.project.activeSceneIndex).toBe(0);

    // Verify scene 0's cue is still there with the same hit frame
    const scene0Layer0FinalCue = result.current.state.project.scenes[0].layers[0].cue;
    expect(scene0Layer0FinalCue).not.toBeNull();
    expect(scene0Layer0FinalCue?.hitFrame).toBe(96);
  });
});
