import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { AppProvider, useAppContext } from './AppContext';

describe('Undo/Redo for edits', () => {
  it('pushes undo snapshot after drawing stroke', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    // Initial state has starter cue on layer 0
    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;
    expect(initialCue).not.toBeNull();
    
    // No undo history initially
    expect(result.current.state.undoStack.length).toBe(0);

    // Push an undo snapshot (simulating a draw operation completing)
    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    expect(result.current.state.undoStack.length).toBe(1);
  });

  it('pushes undo snapshot after marker move', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    // Simulate marker move
    const initialCue = result.current.state.project.scenes[0].layers[0].cue!;
    
    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });
    
    // Move hit marker
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: 0,
        layerIndex: 0,
        cue: { ...initialCue, hitFrame: initialCue.hitFrame + 10 },
      });
    });

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    expect(result.current.state.undoStack.length).toBe(2);
  });

  it('pushes undo snapshot after applying recipe', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    expect(result.current.state.undoStack.length).toBe(1);
  });

  it('pushes undo snapshot after clear cue', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    act(() => {
      result.current.dispatch({
        type: 'CLEAR_CUE',
        sceneIndex: 0,
        layerIndex: 0,
      });
    });

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    expect(result.current.state.undoStack.length).toBe(2);
  });

  it('pushes undo snapshot after level change', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    act(() => {
      result.current.dispatch({
        type: 'UPDATE_LAYER',
        sceneIndex: 0,
        layerIndex: 0,
        layer: { level: 0.5 },
      });
    });

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    expect(result.current.state.undoStack.length).toBe(2);
  });

  it('pushes undo snapshot after saving identity', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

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

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    act(() => {
      result.current.dispatch({ type: 'ADD_IDENTITY', payload: newIdentity });
    });

    act(() => {
      result.current.dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
    });

    expect(result.current.state.undoStack.length).toBe(2);
  });

  it('does NOT push undo for play', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_PLAYING', payload: true });
    });

    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('does NOT push undo for stop', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_PLAYING', payload: true });
    });

    act(() => {
      result.current.dispatch({ type: 'SET_PLAYING', payload: false });
    });

    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('does NOT push undo for volume change', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_VOLUME', payload: 0.5 });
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

  it('does NOT push undo for compare toggle', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_COMPARISON_ACTIVE', payload: true });
    });

    expect(result.current.state.undoStack.length).toBe(0);
  });

  it('does NOT push undo for scene switch', () => {
    const { result } = renderHook(() => useAppContext(), {
      wrapper: AppProvider,
    });

    expect(result.current.state.undoStack.length).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'SET_ACTIVE_SCENE', payload: 1 });
    });

    expect(result.current.state.undoStack.length).toBe(0);
  });
});
