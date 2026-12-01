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

  const activeScene = state.project.scenes[state.project.activeSceneIndex];
  const canUndo = state.undoStack.length > 0;
  const canRedo = state.redoStack.length > 0;

  // Effect 1: Re-render audio whenever scene or layer data changes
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
  }, [activeScene, state.playback.isPlaying, dispatch]);

  // Effect 2: Update volume when volume changes
  useEffect(() => {
    setVolume(state.playback.volume);
  }, [state.playback.volume]);

  // Effect 3: NO rendering or audio restart on isPlaying changes
  useEffect(() => {
    // This effect intentionally empty - isPlaying handled in Effect 1
  }, [state.playback.isPlaying]);

  // Handle play/stop toggle
  const handlePlayStop = useCallback(() => {
    if (!activeScene) return;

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
      
      // Render on demand if no buffer
      let buffer = currentBufferRef.current;
      if (!buffer) {
        try {
          const renderResult = renderSceneWithCache(activeScene);
          buffer = renderResult.samples;
          currentBufferRef.current = buffer;
        } catch (error) {
          console.error('Failed to render scene:', error);
          return;
        }
      }
      
      try {
        startPlayback(
          buffer,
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
    const layer = activeScene.layers[layerIndex];
    
    if (layer.cue) {
      // Layer HAS cue: preserve start/hit/end, replace waveform/pitch/intensity/recipeSettings ONLY
      const newCue: import('../types').Cue = {
        identityId: identity.id,
        startFrame: layer.cue.startFrame,
        hitFrame: layer.cue.hitFrame,
        endFrame: layer.cue.endFrame,
        waveform: {
          interpolation: 'linear' as const,
          points: Array.from(identity.waveform.points.map(p => ({ x: p.x, y: p.y }))),
        },
        pitch: {
          interpolation: 'linear' as const,
          points: Array.from(identity.defaultPitch.points.map(p => ({ x: p.x, y: p.y }))),
        },
        intensity: {
          interpolation: 'linear' as const,
          points: Array.from(identity.defaultIntensity.points.map(p => ({ x: p.x, y: p.y }))),
        },
        recipeSettings: {
          frequencyRange: [identity.recipeSettings.frequencyRange[0], identity.recipeSettings.frequencyRange[1]],
          gainRange: [identity.recipeSettings.gainRange[0], identity.recipeSettings.gainRange[1]],
          voices: identity.recipeSettings.voices ? Array.from(identity.recipeSettings.voices.map(v => ({ ratio: v.ratio, level: v.level }))) : undefined,
          pulse: identity.recipeSettings.pulse ? { startHz: identity.recipeSettings.pulse.startHz, hitHz: identity.recipeSettings.pulse.hitHz, depth: identity.recipeSettings.pulse.depth } : undefined,
          vibrato: identity.recipeSettings.vibrato ? { hz: identity.recipeSettings.vibrato.hz, cents: identity.recipeSettings.vibrato.cents } : undefined,
        },
      };
      
      dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: state.project.activeSceneIndex,
        layerIndex,
        cue: newCue,
      });
    } else {
      // EMPTY layer: create cue, 48-frame lead-in + 48-frame tail, at playhead
      const playheadFrame = state.playback.currentFrame;
      const leadInDuration = 48; // frames (2 seconds)
      const tailDuration = 48; // frames (2 seconds)
      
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
        waveform: {
          interpolation: 'linear' as const,
          points: Array.from(identity.waveform.points.map(p => ({ x: p.x, y: p.y }))),
        },
        pitch: {
          interpolation: 'linear' as const,
          points: Array.from(identity.defaultPitch.points.map(p => ({ x: p.x, y: p.y }))),
        },
        intensity: {
          interpolation: 'linear' as const,
          points: Array.from(identity.defaultIntensity.points.map(p => ({ x: p.x, y: p.y }))),
        },
        recipeSettings: {
          frequencyRange: [identity.recipeSettings.frequencyRange[0], identity.recipeSettings.frequencyRange[1]],
          gainRange: [identity.recipeSettings.gainRange[0], identity.recipeSettings.gainRange[1]],
          voices: identity.recipeSettings.voices ? Array.from(identity.recipeSettings.voices.map(v => ({ ratio: v.ratio, level: v.level }))) : undefined,
          pulse: identity.recipeSettings.pulse ? { startHz: identity.recipeSettings.pulse.startHz, hitHz: identity.recipeSettings.pulse.hitHz, depth: identity.recipeSettings.pulse.depth } : undefined,
          vibrato: identity.recipeSettings.vibrato ? { hz: identity.recipeSettings.vibrato.hz, cents: identity.recipeSettings.vibrato.cents } : undefined,
        },
      };
      
      dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: state.project.activeSceneIndex,
        layerIndex,
        cue: newCue,
      });
    }
    
    // Push undo snapshot
    dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
  }, [activeScene, state.project, state.ui.selectedLayer, state.playback.currentFrame, dispatch]);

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
              disabled={!activeScene}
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
