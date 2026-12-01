import { useAppContext } from '../context/AppContext';
import { startPlayback, stopPlayback, setVolume } from '../playback/playback';
import { renderSceneWithCache } from '../playback/renderCoordinator';
import { renderScene } from '../engine/synthesis';
import { encodeWAV, parseWavHeader } from '../engine/wav';
import TestPage from '../TestPage';
import VideoPlayer from './VideoPlayer';
import StripCanvas from './StripCanvas';
import './AppShell.css';
import { useRef, useEffect, useCallback, useState } from 'react';

export default function AppShell() {
  const { state, dispatch } = useAppContext();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const currentBufferRef = useRef<Float32Array | null>(null);
  const playingRef = useRef(false);

  const activeScene = state.project.scenes[state.project.activeSceneIndex];
  const canUndo = state.undoStack.length > 0;
  const canRedo = state.redoStack.length > 0;
  
  const [newIdentityName, setNewIdentityName] = useState('');
  const [exportMessage, setExportMessage] = useState<string>('');
  const [snapshotSavedLayer, setSnapshotSavedLayer] = useState<number | null>(null);
  const [exportedFileInfo, setExportedFileInfo] = useState<{ sampleRate: number; channels: number; bitDepth: number; duration: number; buffer: Float32Array } | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<string>('');
  const [projectMessage, setProjectMessage] = useState<string>('');

  // Sync playingRef with state
  useEffect(() => {
    playingRef.current = state.playback.isPlaying;
  }, [state.playback.isPlaying]);


  // Helper: Get scene with snapshot swapped if comparison active
  const getRenderScene = useCallback(() => {
    if (!activeScene) return null;
    
    // If comparison is not active, return scene as-is
    if (!state.ui.comparisonActive) return activeScene;
    
    // If comparison is active, swap the selected layer's cue with snapshot if it exists
    const selectedLayer = activeScene.layers[state.ui.selectedLayer];
    if (!selectedLayer || !selectedLayer.snapshot) return activeScene;
    
    // Create a modified scene with snapshot
    const modifiedScene = {
      ...activeScene,
      layers: activeScene.layers.map((layer, index) => {
        if (index === state.ui.selectedLayer && layer.snapshot) {
          return { ...layer, cue: layer.snapshot };
        }
        return layer;
      }),
    };
    
    return modifiedScene;
  }, [activeScene, state.ui.comparisonActive, state.ui.selectedLayer]);

  // Effect 1: Re-render audio whenever scene or layer data changes
  useEffect(() => {
    if (!activeScene) {
      currentBufferRef.current = null;
      return;
    }

    try {
      const sceneToRender = getRenderScene();
      if (!sceneToRender) return;
      const renderResult = renderSceneWithCache(sceneToRender);
      currentBufferRef.current = renderResult.samples;
      
      // If playing, swap to new buffer
      if (playingRef.current && videoRef.current) {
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
  }, [activeScene, dispatch]);

  // Effect 2: Update volume when volume changes
  useEffect(() => {
    setVolume(state.playback.volume);
  }, [state.playback.volume]);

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
      
      // Use exported buffer if in verify mode
      if (state.playback.mode === 'verifyExport' && state.playback.exportedAudioBuffer) {
        buffer = state.playback.exportedAudioBuffer;
      }
      if (!buffer) {
        try {
          const sceneToRender = getRenderScene();
      if (!sceneToRender) return;
      const renderResult = renderSceneWithCache(sceneToRender);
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

  // Handle save as identity
  const handleSaveAsIdentity = useCallback(() => {
    if (!activeScene) return;
    if (!newIdentityName.trim()) return;
    
    const layerIndex = state.ui.selectedLayer;
    const layer = activeScene.layers[layerIndex];
    if (!layer.cue) return;
    
    // Create new identity from current cue
    const newIdentity: import('../types').Identity = {
      id: `identity-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      name: newIdentityName.trim(),
      waveform: {
        interpolation: 'linear' as const,
        points: Array.from(layer.cue.waveform.points.map(p => ({ x: p.x, y: p.y }))),
      },
      defaultPitch: {
        interpolation: 'linear' as const,
        points: Array.from(layer.cue.pitch.points.map(p => ({ x: p.x, y: p.y }))),
      },
      defaultIntensity: {
        interpolation: 'linear' as const,
        points: Array.from(layer.cue.intensity.points.map(p => ({ x: p.x, y: p.y }))),
      },
      recipeSettings: {
        frequencyRange: [layer.cue.recipeSettings.frequencyRange[0], layer.cue.recipeSettings.frequencyRange[1]],
        gainRange: [layer.cue.recipeSettings.gainRange[0], layer.cue.recipeSettings.gainRange[1]],
        voices: layer.cue.recipeSettings.voices ? Array.from(layer.cue.recipeSettings.voices.map(v => ({ ratio: v.ratio, level: v.level }))) : undefined,
        pulse: layer.cue.recipeSettings.pulse ? { startHz: layer.cue.recipeSettings.pulse.startHz, hitHz: layer.cue.recipeSettings.pulse.hitHz, depth: layer.cue.recipeSettings.pulse.depth } : undefined,
        vibrato: layer.cue.recipeSettings.vibrato ? { hz: layer.cue.recipeSettings.vibrato.hz, cents: layer.cue.recipeSettings.vibrato.cents } : undefined,
      },
    };
    
    dispatch({ type: 'ADD_IDENTITY', payload: newIdentity });
    setNewIdentityName('');
    dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
  }, [activeScene, state.ui.selectedLayer, newIdentityName, dispatch]);

  // Handle duplicate identity
  const handleDuplicateIdentity = useCallback((identityId: string) => {
    const identity = state.project.identityShelf.find(id => id.id === identityId);
    if (!identity) return;
    
    const duplicatedIdentity: import('../types').Identity = {
      id: `identity-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      name: `${identity.name} (copy)`,
      waveform: {
        interpolation: 'linear' as const,
        points: Array.from(identity.waveform.points.map(p => ({ x: p.x, y: p.y }))),
      },
      defaultPitch: {
        interpolation: 'linear' as const,
        points: Array.from(identity.defaultPitch.points.map(p => ({ x: p.x, y: p.y }))),
      },
      defaultIntensity: {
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
    
    dispatch({ type: 'ADD_IDENTITY', payload: duplicatedIdentity });
    dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
  }, [state.project.identityShelf, dispatch]);

  // Handle delete identity
  const handleDeleteIdentity = useCallback((identityId: string) => {
    const identity = state.project.identityShelf.find(id => id.id === identityId);
    if (!identity) return;
    
    // Prevent deletion of starter recipes
    if (identity.id.startsWith('starter-')) {
      alert('Cannot delete starter recipes');
      return;
    }
    
    dispatch({ type: 'DELETE_IDENTITY', identityId });
    dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
  }, [state.project.identityShelf, dispatch]);

  // Handle save project
  const handleSaveProject = useCallback(() => {
    try {
      const projectData = JSON.stringify(state.project, null, 2);
      const blob = new Blob([projectData], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ghostreel-project.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      setProjectMessage('Project saved');
      setTimeout(() => setProjectMessage(''), 3000);
    } catch (error) {
      console.error('Save failed:', error);
      setProjectMessage(`Save failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      setTimeout(() => setProjectMessage(''), 5000);
    }
  }, [state.project]);

  // Handle open project
  const handleOpenProject = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      
      try {
        const text = await file.text();
        const loadedProject = JSON.parse(text);
        
        // Validate version
        if (loadedProject.version !== '1.0') {
          setProjectMessage(`Wrong version: ${loadedProject.version || 'missing'}. Expected 1.0.`);
          setTimeout(() => setProjectMessage(''), 5000);
          return;
        }
        
        // Validate required fields
        if (!loadedProject.identityShelf || !Array.isArray(loadedProject.identityShelf)) {
          setProjectMessage('Invalid project: missing identityShelf');
          setTimeout(() => setProjectMessage(''), 5000);
          return;
        }
        
        if (!loadedProject.scenes || !Array.isArray(loadedProject.scenes) || loadedProject.scenes.length === 0) {
          setProjectMessage('Invalid project: missing or empty scenes');
          setTimeout(() => setProjectMessage(''), 5000);
          return;
        }
        
        // Validate activeSceneIndex
        if (typeof loadedProject.activeSceneIndex !== 'number' || loadedProject.activeSceneIndex < 0 || loadedProject.activeSceneIndex >= loadedProject.scenes.length) {
          loadedProject.activeSceneIndex = 0;
        }
        
        // Validate and clamp cues
        loadedProject.scenes.forEach((scene: any) => {
          if (scene.layers && Array.isArray(scene.layers)) {
            scene.layers.forEach((layer: any) => {
              if (layer.cue) {
                // Clamp frames to scene duration
                layer.cue.startFrame = Math.max(0, Math.min(layer.cue.startFrame, scene.durationFrames - 1));
                layer.cue.hitFrame = Math.max(layer.cue.startFrame + 1, Math.min(layer.cue.hitFrame, scene.durationFrames - 1));
                layer.cue.endFrame = Math.max(layer.cue.hitFrame + 1, Math.min(layer.cue.endFrame, scene.durationFrames));
                
                // Enforce cue validity
                if (layer.cue.startFrame >= layer.cue.hitFrame || layer.cue.hitFrame >= layer.cue.endFrame) {
                  layer.cue = null;
                }
              }
            });
          }
        });
        
        // Set the project
        dispatch({ type: 'SET_PROJECT', payload: loadedProject });
        dispatch({ type: 'SET_CURRENT_FRAME', payload: 0 });
        dispatch({ type: 'SET_PLAYING', payload: false });
        
        setProjectMessage('Project loaded');
        setTimeout(() => setProjectMessage(''), 3000);
      } catch (error) {
        console.error('Load failed:', error);
        setProjectMessage(`Load failed: ${error instanceof Error ? error.message : 'Invalid JSON'}`);
        setTimeout(() => setProjectMessage(''), 5000);
      }
    };
    
    input.click();
  }, [dispatch]);

  // Handle export audio
  const handleExportAudio = useCallback(() => {
    if (!activeScene) {
      setExportMessage('No scene loaded');
      return;
    }
    
    try {
      setExportMessage('Rendering audio...');
      
      // Render the scene
      const renderResult = renderScene(activeScene, 48000);
      
      // Check for peak reduction
      let message = 'Export successful';
      if (renderResult.reductionDb !== 0) {
        message += ` (Mix lowered by ${Math.abs(renderResult.reductionDb).toFixed(2)} dB)`;
      }
      
      // Encode to WAV
      const wavBlob = encodeWAV(renderResult.samples, 48000);
      
      // Download the file
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ghostreel-shot1.wav';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      setExportMessage(message);
      
      // Clear message after 5 seconds
      setTimeout(() => setExportMessage(''), 5000);
    } catch (error) {
      console.error('Export failed:', error);
      setExportMessage(`Export failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      
      // Clear error message after 10 seconds
      setTimeout(() => setExportMessage(''), 10000);
    }
  
}, [activeScene]);

  // Handle load exported file for verification
  const handleLoadExportedFile = useCallback(async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.wav,audio/wav';
    
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      
      try {
        setVerifyMessage('Loading file...');
        
        const arrayBuffer = await file.arrayBuffer();
        const headerInfo = parseWavHeader(arrayBuffer);
        
        // Show metadata
        let message = `Loaded: ${headerInfo.sampleRate}Hz, ${headerInfo.channelCount}ch, ${headerInfo.bitDepth}-bit, ${headerInfo.durationSeconds.toFixed(2)}s`;
        
        // Check for mismatches
        const expectedDuration = activeScene ? activeScene.durationFrames / 24 : 0;
        if (headerInfo.sampleRate !== 48000) {
          message += ' \u26a0 Expected 48000Hz';
        }
        if (headerInfo.channelCount !== 2) {
          message += ' \u26a0 Expected 2 channels';
        }
        if (Math.abs(headerInfo.durationSeconds - expectedDuration) > 0.1) {
          message += ` \u26a0 Expected ${expectedDuration.toFixed(2)}s`;
        }
        
        // Decode audio using Web Audio
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
        
        // Convert to mono Float32Array
        const channelData = audioBuffer.getChannelData(0);
        const monoBuffer = new Float32Array(channelData.length);
        for (let i = 0; i < channelData.length; i++) {
          monoBuffer[i] = channelData[i];
        }
        
        setExportedFileInfo({
          sampleRate: headerInfo.sampleRate,
          channels: headerInfo.channelCount,
          bitDepth: headerInfo.bitDepth,
          duration: headerInfo.durationSeconds,
          buffer: monoBuffer,
        });
        
        // Set to verify mode
        dispatch({ type: 'SET_PLAYBACK_MODE', payload: 'verifyExport' });
        dispatch({ type: 'SET_EXPORTED_AUDIO_BUFFER', payload: monoBuffer });
        
        setVerifyMessage(message);
        
        // Clear after 10 seconds
        setTimeout(() => setVerifyMessage(''), 10000);
      } catch (error) {
        console.error('Failed to load exported file:', error);
        setVerifyMessage(`Failed to load: ${error instanceof Error ? error.message : 'Unknown error'}`);
        setTimeout(() => setVerifyMessage(''), 10000);
      }
    };
    
    input.click();
  }, [activeScene, dispatch]);

  // Handle switch back to live mix
  const handleSwitchToLiveMix = useCallback(() => {
    dispatch({ type: 'SET_PLAYBACK_MODE', payload: 'synthesis' });
    dispatch({ type: 'SET_EXPORTED_AUDIO_BUFFER', payload: undefined });
    setExportedFileInfo(null);
    setVerifyMessage('');
  }, [dispatch]);;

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

          {/* Save/Open Project */}
          <button
            className="project-button"
            onClick={handleSaveProject}
            title="Save project to JSON file"
          >
            Save Project
          </button>
          
          <button
            className="project-button"
            onClick={handleOpenProject}
            title="Open project from JSON file"
          >
            Open Project
          </button>

          {/* Export Audio */}
          <button
            className="export-button"
            onClick={handleExportAudio}
            disabled={!activeScene}
            title="Export audio as WAV file"
          >
            Export Audio
          </button>

          {/* Export Verification */}
          <button
            className="export-button"
            onClick={handleLoadExportedFile}
            disabled={!activeScene}
            title="Load exported WAV file for verification"
          >
            Check Exported File
          </button>

          {state.playback.mode === 'verifyExport' && (
            <button
              className="switch-mix-button"
              onClick={handleSwitchToLiveMix}
              title="Switch back to live synthesis"
            >
              Switch to Live Mix
            </button>
          )}

          {/* Test Page Toggle */}
          <button
            className="test-page-button"
            onClick={() => dispatch({ type: 'TOGGLE_TEST_PAGE' })}
          >
            Engine Tests
          </button>
        </div>
      </div>

      {/* Export Message */}
      {exportMessage && (
        <div className="export-message">
          {exportMessage}
        </div>
      )}

      {/* Project Message */}
      {projectMessage && (
        <div className="export-message">
          {projectMessage}
        </div>
      )}

      {/* Verification Message */}
      {verifyMessage && (
        <div className="verify-message">
          <p>{verifyMessage}</p>
        </div>
      )}

      {/* Playback Source Label */}
      {state.playback.mode === 'verifyExport' && exportedFileInfo && (
        <div className="playback-source-label">
          <strong>Playing: Exported File</strong>
          {activeScene && activeScene.layers[state.ui.selectedLayer]?.cue && (
            <span className="hit-info">
              {' '}| Hit: Frame {activeScene.layers[state.ui.selectedLayer].cue!.hitFrame} 
              (Sample {activeScene.layers[state.ui.selectedLayer].cue!.hitFrame * 2000})
            </span>
          )}
        </div>
      )}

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
          
          <StripCanvas videoRef={videoRef} />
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
                  onPointerUp={() => {
                    dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
                <span>{Math.round(layer.level * 100)}%</span>
              </div>
              {layer.cue && (
                <div className="layer-cue-info">
                  <p>Cue: Frame {layer.cue.startFrame} {'\u2192'} {layer.cue.hitFrame} {'\u2192'} {layer.cue.endFrame}</p>
                  <p className="hit-position">Hit: Frame {layer.cue.hitFrame} (Sample {layer.cue.hitFrame * 2000})</p>
                  <button
                    className="clear-cue-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({
                        type: 'CLEAR_CUE',
                        sceneIndex: state.project.activeSceneIndex,
                        layerIndex: index,
                      });
                      dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
                    }}
                  >
                    Clear cue
                  </button>
                  <button
                    className="save-snapshot-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({
                        type: 'SAVE_LAYER_SNAPSHOT',
                        sceneIndex: state.project.activeSceneIndex,
                        layerIndex: index,
                      });
                      dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
                      setSnapshotSavedLayer(index);
                      setTimeout(() => setSnapshotSavedLayer(null), 3000);
                    }}
                  >
                    Save snapshot
                  </button>
                </div>
              )}
              {snapshotSavedLayer === index && (
                <div className="snapshot-saved-message">Snapshot saved</div>
              )}
              {layer.snapshot && (
                <div className="comparison-controls">
                  <span className="playing-label">
                    {state.ui.comparisonActive ? 'Playing: Snapshot' : 'Playing: Current'}
                  </span>
                  <button
                    className="comparison-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({ type: 'SET_COMPARISON_ACTIVE', payload: !state.ui.comparisonActive });
                    }}
                  >
                    Compare
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Identity Shelf */}
        <div className="identity-shelf">
          <h3>Identity Shelf</h3>
          
          {/* Save as Identity */}
          <div className="save-identity-section">
            <input
              type="text"
              placeholder="New identity name"
              value={newIdentityName}
              onChange={(e) => setNewIdentityName(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  handleSaveAsIdentity();
                }
              }}
            />
            <button
              onClick={handleSaveAsIdentity}
              disabled={!newIdentityName.trim() || !activeScene?.layers[state.ui.selectedLayer]?.cue}
            >
              Save as identity
            </button>
          </div>

          {/* Identity List */}
          <div className="identity-list">
            {state.project.identityShelf.length === 0 ? (
              <p className="empty-message">No identities saved yet</p>
            ) : (
              state.project.identityShelf.map((identity) => {
                const isStarter = identity.id.startsWith('starter-');
                return (
                  <div
                    key={identity.id}
                    className="identity-item"
                  >
                    <div className="identity-info" onClick={() => handleApplyIdentity(identity.id)} style={{ cursor: 'pointer', flex: 1 }}>
                      <span className="identity-name">{identity.name}</span>
                      <span className="identity-range">
                        {identity.recipeSettings.frequencyRange[0]}-
                        {identity.recipeSettings.frequencyRange[1]} Hz
                      </span>
                    </div>
                    <div className="identity-actions">
                      <button
                        className="duplicate-button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDuplicateIdentity(identity.id);
                        }}
                        title="Duplicate identity"
                      >
                        Duplicate
                      </button>
                      {!isStarter && (
                        <button
                          className="delete-button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteIdentity(identity.id);
                          }}
                          title="Delete identity"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
