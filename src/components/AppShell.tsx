import { useAppContext } from '../context/AppContext';
import { startPlayback, stopPlayback, setVolume } from '../playback/playback';
import { renderSceneWithCache } from '../playback/renderCoordinator';
import TestPage from '../TestPage';
import VideoPlayer from './VideoPlayer';
import StripCanvas from './StripCanvas';
import './AppShell.css';
import { useRef, useEffect, useCallback } from 'react';

export default function AppShell() {
  const { state, dispatch } = useAppContext();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const currentBufferRef = useRef<Float32Array | null>(null);

  if (state.ui.showTestPage) {
    return (
      <div>
        <button
          className="back-button"
          onClick={() => dispatch({ type: 'TOGGLE_TEST_PAGE' })}
        >
          Back to Main
        </button>
        <TestPage />
      </div>
    );
  }

  const activeScene = state.project.scenes[state.project.activeSceneIndex];
  const canUndo = state.undoStack.length > 0;
  const canRedo = state.redoStack.length > 0;

  // Re-render audio whenever scene or layer data changes
  useEffect(() => {
    if (!activeScene) {
      currentBufferRef.current = null;
      return;
    }

    try {
      const renderResult = renderSceneWithCache(activeScene);
      currentBufferRef.current = renderResult.samples;
      
      // If playing, swap to new buffer
      if (state.playback.isPlaying && videoRef.current) {
        stopPlayback();
        startPlayback(
          renderResult.samples,
          videoRef.current.currentTime,
          state.playback.volume,
          48000,
          videoRef.current
        );
        dispatch({ type: 'SET_PLAYING', payload: true });
      }
    } catch (error) {
      console.error('Failed to render scene:', error);
      currentBufferRef.current = null;
    }
  }, [activeScene, state.playback.isPlaying, state.playback.volume, dispatch]);

  // Handle play/stop toggle
  const handlePlayStop = useCallback(() => {
    if (!activeScene || !currentBufferRef.current) return;

    if (state.playback.isPlaying) {
      // Stop playback
      stopPlayback();
      if (videoRef.current) {
        videoRef.current.pause();
      }
      dispatch({ type: 'SET_PLAYING', payload: false });
    } else {
      // Start playback
      if (!videoRef.current) return;
      
      try {
        startPlayback(
          currentBufferRef.current,
          videoRef.current.currentTime,
          state.playback.volume,
          48000,
          videoRef.current
        );
        videoRef.current.play();
        dispatch({ type: 'SET_PLAYING', payload: true });
      } catch (error) {
        console.error('Failed to start playback:', error);
      }
    }
  }, [activeScene, state.playback.isPlaying, state.playback.volume, dispatch]);

  // Handle volume changes
  const handleVolumeChange = useCallback((newVolume: number) => {
    dispatch({ type: 'SET_VOLUME', payload: newVolume });
    setVolume(newVolume);
  }, [dispatch]);

  // Handle identity application
  const handleApplyIdentity = useCallback((identityId: string) => {
    if (!activeScene) return;

    const identity = state.project.identityShelf.find(id => id.id === identityId);
    if (!identity) return;

    const layerIndex = state.ui.selectedLayer;
    
    // Calculate cue timing
    const playheadFrame = state.playback.currentFrame;
    const leadInDuration = 12; // frames (0.5 seconds)
    const tailDuration = 12; // frames (0.5 seconds)
    
    let startFrame = playheadFrame - leadInDuration;
    let hitFrame = playheadFrame;
    let endFrame = playheadFrame + tailDuration;
    
    // Adjust if out of bounds (shift to fit, keeping valid)
    if (startFrame < 0) {
      startFrame = 0;
      hitFrame = leadInDuration;
      endFrame = leadInDuration + tailDuration;
    }
    
    if (endFrame > activeScene.durationFrames) {
      endFrame = activeScene.durationFrames;
      hitFrame = endFrame - tailDuration;
      startFrame = hitFrame - leadInDuration;
    }
    
    // Ensure validity (edge case: scene too short)
    if (startFrame < 0 || startFrame >= hitFrame || hitFrame >= endFrame) {
      console.warn('Cannot fit cue in scene at current playhead position');
      return;
    }
    
    // Create new cue from identity
    const newCue: import('../types').Cue = {
      identityId: identity.id,
      startFrame,
      hitFrame,
      endFrame,
      waveform: { ...identity.waveform },
      pitch: { ...identity.defaultPitch },
      intensity: { ...identity.defaultIntensity },
      recipeSettings: { ...identity.recipeSettings },
    };
    
    // Update layer with new cue
    dispatch({
      type: 'UPDATE_CUE',
      sceneIndex: state.project.activeSceneIndex,
      layerIndex,
      cue: newCue,
    });
    
    // Push undo snapshot
    dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
  }, [activeScene, state.project, state.ui.selectedLayer, state.playback.currentFrame, dispatch]);

  return (
    <div className="app-shell">
      {/* Credit Note */}
      {!state.ui.creditNoteDismissed && (
        <div className="credit-note">
          <p>
            Inspired by Daphne Oram's{' '}
            <a
              href="https://collection.sciencemuseumgroup.org.uk/objects/co8188395/oramics-machine"
              target="_blank"
              rel="noopener noreferrer"
            >
              Oramics Machine
            </a>
          </p>
          <button onClick={() => dispatch({ type: 'DISMISS_CREDIT_NOTE' })}>
            Dismiss
          </button>
        </div>
      )}

      {/* Top Controls Bar */}
      <div className="top-controls">
        <div className="app-title">
          <h1>GhostReel</h1>
        </div>

        <div className="global-controls">
          {/* Transport Controls */}
          <div className="transport-controls">
            <button
              className="transport-button"
              onClick={handlePlayStop}
              disabled={!activeScene || !currentBufferRef.current}
            >
              {state.playback.isPlaying ? 'Stop' : 'Play'}
            </button>
          </div>

          {/* Volume Control */}
          <div className="volume-control">
            <label htmlFor="volume">Volume</label>
            <input
              id="volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={state.playback.volume}
              onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
            />
            <span className="volume-value">{Math.round(state.playback.volume * 100)}%</span>
          </div>

          {/* Undo/Redo */}
          <div className="undo-redo-controls">
            <button
              onClick={() => dispatch({ type: 'UNDO' })}
              disabled={!canUndo}
              title="Undo"
            >
              Undo
            </button>
            <button
              onClick={() => dispatch({ type: 'REDO' })}
              disabled={!canRedo}
              title="Redo"
            >
              Redo
            </button>
          </div>

          {/* Test Page Toggle */}
          <button
            className="test-page-button"
            onClick={() => dispatch({ type: 'TOGGLE_TEST_PAGE' })}
          >
            Engine Tests
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="main-content">
        {/* Video Display Area */}
        <div className="video-area">
          <VideoPlayer videoRef={videoRef} />
        </div>

        {/* Timeline and Strips Area */}
        <div className="timeline-strips-area">
          <div className="playhead-container">
            <div className="playhead-line" />
          </div>
          
          <StripCanvas videoTime={videoRef.current?.currentTime || 0} />
        </div>

        {/* Layer Controls */}
        <div className="layer-controls">
          <h3>Layers</h3>
          {activeScene?.layers.map((layer, index) => (
            <div
              key={index}
              className={`layer-control ${state.ui.selectedLayer === index ? 'selected' : ''}`}
              onClick={() => dispatch({ type: 'SET_SELECTED_LAYER', payload: index })}
            >
              <div className="layer-header">
                <span>Layer {index + 1}</span>
                <button
                  className="mute-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({
                      type: 'UPDATE_LAYER',
                      sceneIndex: state.project.activeSceneIndex,
                      layerIndex: index,
                      layer: { muted: !layer.muted },
                    });
                  }}
                >
                  {layer.muted ? 'Unmute' : 'Mute'}
                </button>
              </div>
              <div className="layer-level">
                <label>Level</label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={layer.level}
                  onChange={(e) => {
                    dispatch({
                      type: 'UPDATE_LAYER',
                      sceneIndex: state.project.activeSceneIndex,
                      layerIndex: index,
                      layer: { level: parseFloat(e.target.value) },
                    });
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
                <span>{Math.round(layer.level * 100)}%</span>
              </div>
              {layer.cue && (
                <div className="layer-cue-info">
                  <p>Cue: Frame {layer.cue.startFrame} → {layer.cue.hitFrame} → {layer.cue.endFrame}</p>
                  <p className="hit-position">Hit: Frame {layer.cue.hitFrame} (Sample {layer.cue.hitFrame * 2000})</p>
                </div>
              )}
              {layer.snapshot && (
                <button
                  className="comparison-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'SET_COMPARISON_ACTIVE', payload: !state.ui.comparisonActive });
                  }}
                >
                  {state.ui.comparisonActive ? 'Hide' : 'Show'} Snapshot
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Identity Shelf */}
        <div className="identity-shelf">
          <h3>Identity Shelf</h3>
          <div className="identity-list">
            {state.project.identityShelf.length === 0 ? (
              <p className="empty-message">No identities saved yet</p>
            ) : (
              state.project.identityShelf.map((identity) => (
                <div
                  key={identity.id}
                  className="identity-item"
                  onClick={() => handleApplyIdentity(identity.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <span className="identity-name">{identity.name}</span>
                  <span className="identity-range">
                    {identity.recipeSettings.frequencyRange[0]}-
                    {identity.recipeSettings.frequencyRange[1]} Hz
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
