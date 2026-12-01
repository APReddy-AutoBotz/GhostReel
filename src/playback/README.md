# Playback Module

This module contains the render coordinator and playback-related utilities for GhostReel.

## RenderCoordinator

The `RenderCoordinator` class provides efficient scene rendering with per-layer caching.

### Features

- **Per-layer caching**: Only re-renders layers that have changed
- **Change detection**: Automatically detects when layer curves, markers, or settings change
- **Performance optimization**: Meets 250ms re-render budget for single-layer edits
- **Memory management**: Provides cache statistics and manual invalidation

### Basic Usage

```typescript
import { RenderCoordinator } from './playback/renderCoordinator';

// Create a coordinator instance
const coordinator = new RenderCoordinator();

// Render a scene (caches all layers)
const result = coordinator.renderSceneWithCache(scene);

// Use the rendered audio
const { samples, reductionDb } = result;
```

### Cache Management

```typescript
// Get cache statistics
const stats = coordinator.getCacheStats();
console.log(`Cached layers: ${stats.cachedLayers}`);
console.log(`Total size: ${stats.totalSize} bytes`);

// Invalidate a specific layer (force re-render on next call)
coordinator.invalidateLayer(0);

// Clear all caches (e.g., when switching scenes)
coordinator.clearCache();
```

## RenderDebouncer

The `RenderDebouncer` class handles debouncing of render operations during user interactions.

### Features

- **Drag detection**: Defers renders during pointer drag
- **Coalescing**: Multiple render requests during drag execute only once
- **Immediate mode**: When not dragging, renders with small delay
- **Force render**: Override debouncing when needed

### Usage Example

```typescript
import { RenderDebouncer } from './playback/renderCoordinator';

const debouncer = new RenderDebouncer(() => {
  // This callback executes when render is actually needed
  const result = coordinator.renderSceneWithCache(scene);
  updatePlaybackBuffer(result.samples);
});

// On pointer down (start dragging a strip)
function handlePointerDown(e: PointerEvent) {
  debouncer.startDrag();
}

// On strip edit (draw or move point)
function handleStripEdit() {
  // Request render, but it's deferred until pointer up
  debouncer.requestRender();
}

// On pointer up (finish dragging)
function handlePointerUp(e: PointerEvent) {
  // This will execute the deferred render
  debouncer.endDrag();
}
```

## Crossfade Utility

The `createCrossfade` function creates smooth transitions between audio buffers.

### Usage

```typescript
import { createCrossfade } from './playback/renderCoordinator';

// When swapping buffers during playback
const oldBuffer = currentAudioBuffer;
const newBuffer = coordinator.renderSceneWithCache(scene).samples;
const currentSample = Math.floor(currentTime * sampleRate);

// Create crossfaded buffer starting at current position
const crossfaded = createCrossfade(
  oldBuffer,
  newBuffer,
  currentSample,
  0.01, // 10ms crossfade
  48000
);

// Use crossfaded buffer for playback
playbackEngine.setBuffer(crossfaded, currentSample);
```

## Integration with App Context

Typical integration pattern in React:

```typescript
import { useRef, useCallback } from 'react';
import { RenderCoordinator, RenderDebouncer } from '../playback/renderCoordinator';

function useAudioRenderer(scene: Scene) {
  const coordinatorRef = useRef(new RenderCoordinator());
  const debouncerRef = useRef<RenderDebouncer | null>(null);
  
  // Initialize debouncer
  if (!debouncerRef.current) {
    debouncerRef.current = new RenderDebouncer(() => {
      const result = coordinatorRef.current.renderSceneWithCache(scene);
      // Update playback buffer here
    });
  }
  
  // Clear cache when scene changes
  useEffect(() => {
    coordinatorRef.current.clearCache();
  }, [scene]);
  
  return {
    coordinator: coordinatorRef.current,
    debouncer: debouncerRef.current,
  };
}
```

## Performance Considerations

- **Cache hit rate**: Monitor `getCacheStats()` to verify caching is working
- **Memory usage**: Each cached layer uses `durationFrames * 2000 * 4` bytes (Float32Array)
- **Re-render timing**: Single-layer re-render should complete in < 250ms for 60-second scenes
- **Debounce tuning**: 50ms delay for non-drag edits, immediate on pointer-up during drag

## Testing

See `renderCoordinator.test.ts` for comprehensive test coverage:

- Layer caching and change detection
- Muting and level application
- Multi-layer mixing
- Debouncing behavior
- Crossfade transitions
