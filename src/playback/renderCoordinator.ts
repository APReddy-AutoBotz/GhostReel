// Render coordinator with per-layer caching and debouncing
// Pure TypeScript module (no React, no DOM, no Web Audio)

import type { Scene, Layer, RenderResult } from '../types';
import { renderLayer, mixAndApplyCeiling } from '../engine/synthesis';

/**
 * Cache entry for a single layer's rendered audio.
 */
interface LayerCacheEntry {
  layerId: number;
  buffer: Float32Array;
  hash: string; // For detecting changes
}

/**
 * Computes a simple hash of a layer's state for change detection.
 * Changes to cue, level, or mute state will trigger re-render.
 */
function hashLayer(layer: Layer, durationFrames: number): string {
  if (!layer.cue || layer.muted) {
    return `muted-${durationFrames}`;
  }
  
  // Hash critical properties that affect render output
  const cue = layer.cue;
  return JSON.stringify({
    startFrame: cue.startFrame,
    hitFrame: cue.hitFrame,
    endFrame: cue.endFrame,
    waveformPoints: cue.waveform.points.length > 0 
      ? `${cue.waveform.points[0].x},${cue.waveform.points[0].y}-${cue.waveform.points[cue.waveform.points.length - 1].x},${cue.waveform.points[cue.waveform.points.length - 1].y}`
      : 'empty',
    pitchPoints: cue.pitch.points.length > 0
      ? `${cue.pitch.points[0].x},${cue.pitch.points[0].y}-${cue.pitch.points[cue.pitch.points.length - 1].x},${cue.pitch.points[cue.pitch.points.length - 1].y}`
      : 'empty',
    intensityPoints: cue.intensity.points.length > 0
      ? `${cue.intensity.points[0].x},${cue.intensity.points[0].y}-${cue.intensity.points[cue.intensity.points.length - 1].x},${cue.intensity.points[cue.intensity.points.length - 1].y}`
      : 'empty',
    level: layer.level,
    freqRange: cue.recipeSettings.frequencyRange.join(','),
    gainRange: cue.recipeSettings.gainRange.join(','),
  });
}

/**
 * Render coordinator with per-layer caching.
 * 
 * Features:
 * - Caches one rendered buffer per layer
 * - Re-renders only changed layers
 * - Mixes all layers and applies peak ceiling
 * - Supports debouncing (caller must implement debounce timing)
 * 
 * Usage:
 * ```typescript
 * const coordinator = new RenderCoordinator();
 * const result = coordinator.renderSceneWithCache(scene);
 * ```
 */
export class RenderCoordinator {
  private cache: Map<number, LayerCacheEntry> = new Map();
  private sampleRate: number = 48000;
  
  /**
   * Renders a scene with per-layer caching.
   * Only re-renders layers that have changed since last render.
   * 
   * @param scene Scene to render
   * @returns RenderResult with mixed audio and reduction info
   */
  renderSceneWithCache(scene: Scene): RenderResult {
    const layerBuffers: Float32Array[] = [];
    
    // Process each layer
    for (let layerId = 0; layerId < scene.layers.length; layerId++) {
      const layer = scene.layers[layerId];
      const hash = hashLayer(layer, scene.durationFrames);
      const cached = this.cache.get(layerId);
      
      let buffer: Float32Array;
      
      // Check if we can use cached buffer
      if (cached && cached.hash === hash) {
        buffer = cached.buffer;
      } else {
        // Re-render this layer
        buffer = renderLayer(layer, scene.durationFrames, this.sampleRate);
        
        // Update cache
        this.cache.set(layerId, {
          layerId,
          buffer,
          hash,
        });
      }
      
      layerBuffers.push(buffer);
    }
    
    // Mix all layers and apply peak ceiling
    return mixAndApplyCeiling(layerBuffers);
  }
  
  /**
   * Invalidates the cache for a specific layer.
   * Call this when you know a layer has changed and want to force re-render.
   * 
   * @param layerId Layer index to invalidate
   */
  invalidateLayer(layerId: number): void {
    this.cache.delete(layerId);
  }
  
  /**
   * Clears all cached layer buffers.
   * Call this when switching scenes or loading a new project.
   */
  clearCache(): void {
    this.cache.clear();
  }
  
  /**
   * Gets cache statistics for debugging.
   */
  getCacheStats(): { cachedLayers: number; totalSize: number } {
    let totalSize = 0;
    for (const entry of this.cache.values()) {
      totalSize += entry.buffer.byteLength;
    }
    return {
      cachedLayers: this.cache.size,
      totalSize,
    };
  }
}

/**
 * Convenience function that creates a coordinator and renders once.
 * For simple use cases where caching isn't needed across multiple renders.
 * 
 * @param scene Scene to render
 * @returns RenderResult with mixed audio and reduction info
 */
export function renderSceneWithCache(scene: Scene): RenderResult {
  const coordinator = new RenderCoordinator();
  return coordinator.renderSceneWithCache(scene);
}

/**
 * Debouncer for render operations during pointer drag.
 * Defers render until pointer-up event.
 * 
 * Usage:
 * ```typescript
 * const debouncer = new RenderDebouncer(() => {
 *   const result = coordinator.renderSceneWithCache(scene);
 *   // Update playback buffer
 * });
 * 
 * // On pointer down
 * debouncer.startDrag();
 * 
 * // On strip edit
 * debouncer.requestRender();
 * 
 * // On pointer up
 * debouncer.endDrag();
 * ```
 */
export class RenderDebouncer {
  private isDragging: boolean = false;
  private pendingRender: boolean = false;
  private renderCallback: () => void;
  private timeoutId: number | null = null;
  
  constructor(renderCallback: () => void) {
    this.renderCallback = renderCallback;
  }
  
  /**
   * Signals the start of a drag operation.
   * Renders will be deferred until endDrag() is called.
   */
  startDrag(): void {
    this.isDragging = true;
    this.pendingRender = false;
  }
  
  /**
   * Requests a render.
   * If dragging, the render is deferred until endDrag().
   * If not dragging, renders immediately with a small delay.
   */
  requestRender(): void {
    if (this.isDragging) {
      this.pendingRender = true;
      return;
    }
    
    // Not dragging: debounce with small delay
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
    }
    
    this.timeoutId = window.setTimeout(() => {
      this.timeoutId = null;
      this.renderCallback();
    }, 50); // 50ms debounce when not dragging
  }
  
  /**
   * Signals the end of a drag operation.
   * If a render was requested during drag, executes it now.
   */
  endDrag(): void {
    this.isDragging = false;
    
    if (this.pendingRender) {
      this.pendingRender = false;
      this.renderCallback();
    }
  }
  
  /**
   * Cancels any pending renders.
   */
  cancel(): void {
    this.isDragging = false;
    this.pendingRender = false;
    
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }
  
  /**
   * Forces an immediate render regardless of drag state.
   */
  forceRender(): void {
    this.cancel();
    this.renderCallback();
  }
}

/**
 * Creates a crossfade between two audio buffers.
 * Used when swapping buffers during playback.
 * 
 * @param oldBuffer Previous buffer
 * @param newBuffer New buffer to fade to
 * @param startSample Sample position where crossfade begins
 * @param duration Crossfade duration in seconds (default 0.01 = 10ms)
 * @param sampleRate Sample rate (default 48000 Hz)
 * @returns New buffer with crossfade applied
 */
export function createCrossfade(
  oldBuffer: Float32Array,
  newBuffer: Float32Array,
  startSample: number,
  duration: number = 0.01,
  sampleRate: number = 48000
): Float32Array {
  const output = new Float32Array(newBuffer);
  const fadeSamples = Math.floor(duration * sampleRate);
  const endSample = Math.min(startSample + fadeSamples, newBuffer.length);
  
  for (let i = startSample; i < endSample; i++) {
    if (i >= oldBuffer.length) break;
    
    const t = (i - startSample) / fadeSamples; // 0 to 1
    const oldGain = 1 - t;
    const newGain = t;
    
    output[i] = oldBuffer[i] * oldGain + newBuffer[i] * newGain;
  }
  
  return output;
}
