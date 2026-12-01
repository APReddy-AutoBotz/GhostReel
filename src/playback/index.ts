/**
 * Playback Module
 * 
 * Browser-only audio playback using Web Audio API.
 * Synchronizes rendered audio buffers with video playback.
 */

export {
  startPlayback,
  stopPlayback,
  setVolume,
  getAudioContextState,
  isPlaying,
} from './playback';

export {
  RenderCoordinator,
  RenderDebouncer,
  renderSceneWithCache,
  createCrossfade,
} from './renderCoordinator';
