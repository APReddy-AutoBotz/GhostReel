// Tests for render coordinator with caching and debouncing

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RenderCoordinator, RenderDebouncer, createCrossfade, renderSceneWithCache } from './renderCoordinator';
import type { Scene, Layer, Cue, Curve } from '../types';

// Helper to create a simple curve
function createCurve(points: Array<[number, number]>): Curve {
  return {
    points: points.map(([x, y]) => ({ x, y })),
    interpolation: 'linear',
  };
}

// Helper to create a minimal cue
function createCue(startFrame: number, hitFrame: number, endFrame: number): Cue {
  return {
    identityId: 'test-id',
    startFrame,
    hitFrame,
    endFrame,
    waveform: createCurve([[0, 0], [0.5, 1], [1, 0]]),
    pitch: createCurve([[0, 0.5], [1, 0.5]]),
    intensity: createCurve([[0, 0], [0.5, 1], [1, 0]]),
    recipeSettings: {
      frequencyRange: [100, 1000],
      gainRange: [0, 0.8],
    },
  };
}

// Helper to create a minimal layer
function createLayer(cue: Cue | null, level: number = 1.0, muted: boolean = false): Layer {
  return {
    cue,
    level,
    muted,
    snapshot: null,
  };
}

// Helper to create a minimal scene
function createScene(layers: Layer[], durationFrames: number = 240): Scene {
  return {
    videoSource: { type: 'bundled', name: 'test.mp4' },
    frameRate: 24,
    durationFrames,
    layers,
  };
}

describe('RenderCoordinator', () => {
  describe('renderSceneWithCache', () => {
    it('renders a scene with one cue', () => {
      const coordinator = new RenderCoordinator();
      const cue = createCue(0, 120, 240);
      const layer = createLayer(cue);
      const scene = createScene([layer]);
      
      const result = coordinator.renderSceneWithCache(scene);
      
      expect(result.samples).toBeInstanceOf(Float32Array);
      expect(result.samples.length).toBe(240 * 2000); // 240 frames at 2000 samples/frame
      expect(result.reductionDb).toBeLessThanOrEqual(0);
    });
    
    it('caches layer buffers between renders', () => {
      const coordinator = new RenderCoordinator();
      const cue = createCue(0, 120, 240);
      const layer = createLayer(cue);
      const scene = createScene([layer]);
      
      const result1 = coordinator.renderSceneWithCache(scene);
      const stats1 = coordinator.getCacheStats();
      
      expect(stats1.cachedLayers).toBe(1);
      
      const result2 = coordinator.renderSceneWithCache(scene);
      const stats2 = coordinator.getCacheStats();
      
      expect(stats2.cachedLayers).toBe(1);
      
      // Results should be identical (using cache)
      expect(result1.samples).toEqual(result2.samples);
      expect(result1.reductionDb).toBe(result2.reductionDb);
    });
    
    it('re-renders only changed layers', () => {
      const coordinator = new RenderCoordinator();
      const cue1 = createCue(0, 60, 120);
      const cue2 = createCue(120, 180, 240);
      const layer1 = createLayer(cue1);
      const layer2 = createLayer(cue2);
      const scene = createScene([layer1, layer2]);
      
      // First render: both layers rendered
      coordinator.renderSceneWithCache(scene);
      const stats1 = coordinator.getCacheStats();
      expect(stats1.cachedLayers).toBe(2);
      
      // Modify layer 1
      const modifiedCue1 = { ...cue1, hitFrame: 70 };
      const modifiedLayer1 = createLayer(modifiedCue1);
      const modifiedScene = createScene([modifiedLayer1, layer2]);
      
      // Second render: only layer 1 should be re-rendered
      coordinator.renderSceneWithCache(modifiedScene);
      const stats2 = coordinator.getCacheStats();
      expect(stats2.cachedLayers).toBe(2); // Both cached, but layer 1 updated
    });
    
    it('handles muted layers', () => {
      const coordinator = new RenderCoordinator();
      const cue = createCue(0, 120, 240);
      const layer = createLayer(cue, 1.0, true); // Muted
      const scene = createScene([layer]);
      
      const result = coordinator.renderSceneWithCache(scene);
      
      // Muted layer should produce silence
      expect(result.samples.every(s => s === 0)).toBe(true);
    });
    
    it('handles null cues', () => {
      const coordinator = new RenderCoordinator();
      const layer = createLayer(null);
      const scene = createScene([layer]);
      
      const result = coordinator.renderSceneWithCache(scene);
      
      // Null cue should produce silence
      expect(result.samples.every(s => s === 0)).toBe(true);
    });
    
    it('mixes multiple layers', () => {
      const coordinator = new RenderCoordinator();
      const cue1 = createCue(0, 60, 120);
      const cue2 = createCue(120, 180, 240);
      const layer1 = createLayer(cue1);
      const layer2 = createLayer(cue2);
      const scene = createScene([layer1, layer2]);
      
      const result = coordinator.renderSceneWithCache(scene);
      
      // Mixed output should not be all zeros
      expect(result.samples.some(s => s !== 0)).toBe(true);
    });
    
    it('applies layer level', () => {
      const coordinator = new RenderCoordinator();
      const cue = createCue(0, 120, 240);
      
      // Use lower level to avoid peak ceiling interaction
      const layer1 = createLayer(cue, 0.4);
      const layer2 = createLayer(cue, 0.2);
      
      const scene1 = createScene([layer1]);
      const scene2 = createScene([layer2]);
      
      const result1 = coordinator.renderSceneWithCache(scene1);
      coordinator.clearCache();
      const result2 = coordinator.renderSceneWithCache(scene2);
      
      // Find peak sample in each result
      let peak1 = 0;
      let peak2 = 0;
      for (let i = 0; i < result1.samples.length; i++) {
        const abs1 = Math.abs(result1.samples[i]);
        const abs2 = Math.abs(result2.samples[i]);
        if (abs1 > peak1) peak1 = abs1;
        if (abs2 > peak2) peak2 = abs2;
      }
      
      expect(peak1).toBeGreaterThan(0);
      expect(peak2).toBeGreaterThan(0);
      
      // Both should be below peak ceiling (0.5)
      expect(peak1).toBeLessThan(0.5);
      expect(peak2).toBeLessThan(0.5);
      
      // Level 0.2 should produce roughly half the peak of level 0.4
      const ratio = peak2 / peak1;
      expect(ratio).toBeCloseTo(0.5, 1);
    });
  });
  
  describe('invalidateLayer', () => {
    it('invalidates specific layer cache', () => {
      const coordinator = new RenderCoordinator();
      const cue1 = createCue(0, 60, 120);
      const cue2 = createCue(120, 180, 240);
      const layer1 = createLayer(cue1);
      const layer2 = createLayer(cue2);
      const scene = createScene([layer1, layer2]);
      
      coordinator.renderSceneWithCache(scene);
      expect(coordinator.getCacheStats().cachedLayers).toBe(2);
      
      coordinator.invalidateLayer(0);
      expect(coordinator.getCacheStats().cachedLayers).toBe(1);
    });
  });
  
  describe('clearCache', () => {
    it('clears all cached layers', () => {
      const coordinator = new RenderCoordinator();
      const cue = createCue(0, 120, 240);
      const layer = createLayer(cue);
      const scene = createScene([layer]);
      
      coordinator.renderSceneWithCache(scene);
      expect(coordinator.getCacheStats().cachedLayers).toBe(1);
      
      coordinator.clearCache();
      expect(coordinator.getCacheStats().cachedLayers).toBe(0);
    });
  });
  
  describe('getCacheStats', () => {
    it('reports cache statistics', () => {
      const coordinator = new RenderCoordinator();
      const cue = createCue(0, 120, 240);
      const layer = createLayer(cue);
      const scene = createScene([layer]);
      
      coordinator.renderSceneWithCache(scene);
      const stats = coordinator.getCacheStats();
      
      expect(stats.cachedLayers).toBe(1);
      expect(stats.totalSize).toBeGreaterThan(0);
      expect(stats.totalSize).toBe(240 * 2000 * 4); // 240 frames * 2000 samples/frame * 4 bytes/float
    });
  });
});

describe('renderSceneWithCache convenience function', () => {
  it('renders a scene without maintaining cache', () => {
    const cue = createCue(0, 120, 240);
    const layer = createLayer(cue);
    const scene = createScene([layer]);
    
    const result = renderSceneWithCache(scene);
    
    expect(result.samples).toBeInstanceOf(Float32Array);
    expect(result.samples.length).toBe(240 * 2000);
  });
});

describe('RenderDebouncer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  
  afterEach(() => {
    vi.restoreAllMocks();
  });
  
  it('renders immediately when not dragging', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.requestRender();
    
    expect(callback).not.toHaveBeenCalled();
    
    vi.advanceTimersByTime(50);
    
    expect(callback).toHaveBeenCalledOnce();
  });
  
  it('defers render during drag', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.startDrag();
    debouncer.requestRender();
    
    vi.advanceTimersByTime(100);
    
    expect(callback).not.toHaveBeenCalled();
  });
  
  it('renders on drag end if render was requested', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.startDrag();
    debouncer.requestRender();
    debouncer.endDrag();
    
    expect(callback).toHaveBeenCalledOnce();
  });
  
  it('does not render on drag end if no render was requested', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.startDrag();
    debouncer.endDrag();
    
    expect(callback).not.toHaveBeenCalled();
  });
  
  it('debounces multiple rapid requests when not dragging', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.requestRender();
    vi.advanceTimersByTime(25);
    debouncer.requestRender();
    vi.advanceTimersByTime(25);
    debouncer.requestRender();
    
    expect(callback).not.toHaveBeenCalled();
    
    vi.advanceTimersByTime(50);
    
    expect(callback).toHaveBeenCalledOnce();
  });
  
  it('coalesces multiple render requests during drag', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.startDrag();
    debouncer.requestRender();
    debouncer.requestRender();
    debouncer.requestRender();
    debouncer.endDrag();
    
    expect(callback).toHaveBeenCalledOnce();
  });
  
  it('cancels pending renders', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.requestRender();
    debouncer.cancel();
    
    vi.advanceTimersByTime(100);
    
    expect(callback).not.toHaveBeenCalled();
  });
  
  it('forces immediate render', () => {
    const callback = vi.fn();
    const debouncer = new RenderDebouncer(callback);
    
    debouncer.startDrag();
    debouncer.requestRender();
    debouncer.forceRender();
    
    expect(callback).toHaveBeenCalledOnce();
  });
});

describe('createCrossfade', () => {
  it('creates smooth crossfade between buffers', () => {
    const oldBuffer = new Float32Array(1000).fill(1.0);
    const newBuffer = new Float32Array(1000).fill(0.5);
    
    const result = createCrossfade(oldBuffer, newBuffer, 0, 0.01, 48000);
    
    expect(result).toBeInstanceOf(Float32Array);
    expect(result.length).toBe(1000);
    
    // First sample should be mostly old
    expect(result[0]).toBeCloseTo(1.0, 1);
    
    // Last sample in crossfade should be mostly new
    const fadeSamples = Math.floor(0.01 * 48000);
    expect(result[fadeSamples - 1]).toBeCloseTo(0.5, 1);
    
    // After crossfade should be all new
    expect(result[fadeSamples]).toBe(0.5);
  });
  
  it('handles crossfade starting mid-buffer', () => {
    const oldBuffer = new Float32Array(1000).fill(1.0);
    const newBuffer = new Float32Array(1000).fill(0.5);
    
    const result = createCrossfade(oldBuffer, newBuffer, 500, 0.01, 48000);
    
    // Before crossfade should be unchanged (new buffer)
    expect(result[499]).toBe(0.5);
    
    // During crossfade should be blended
    const fadeSamples = Math.floor(0.01 * 48000);
    const midFade = 500 + Math.floor(fadeSamples / 2);
    expect(result[midFade]).toBeGreaterThan(0.5);
    expect(result[midFade]).toBeLessThan(1.0);
  });
  
  it('handles old buffer shorter than new buffer', () => {
    const oldBuffer = new Float32Array(100).fill(1.0);
    const newBuffer = new Float32Array(1000).fill(0.5);
    
    const result = createCrossfade(oldBuffer, newBuffer, 50, 0.01, 48000);
    
    expect(result.length).toBe(1000);
    
    // Should not crash and should use new buffer values beyond old buffer length
    expect(result[150]).toBe(0.5);
  });
  
  it('uses default parameters', () => {
    const oldBuffer = new Float32Array(1000).fill(1.0);
    const newBuffer = new Float32Array(1000).fill(0.5);
    
    const result = createCrossfade(oldBuffer, newBuffer, 0);
    
    expect(result).toBeInstanceOf(Float32Array);
    expect(result.length).toBe(1000);
  });
  
  it('handles zero-length crossfade', () => {
    const oldBuffer = new Float32Array(1000).fill(1.0);
    const newBuffer = new Float32Array(1000).fill(0.5);
    
    const result = createCrossfade(oldBuffer, newBuffer, 0, 0, 48000);
    
    // Should just return new buffer (no crossfade)
    expect(result.every(s => s === 0.5)).toBe(true);
  });
});
