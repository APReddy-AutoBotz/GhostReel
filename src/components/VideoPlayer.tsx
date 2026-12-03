import React, { useRef, useEffect, useState, useCallback } from 'react';
import { useAppContext } from '../context/AppContext';
import { timeToFrame, frameSeekTime, frameToTime } from '../engine/timeline';
import { getSyncDiagnostics } from '../playback/playback';
import './VideoPlayer.css';

export default function VideoPlayer({ videoRef: externalVideoRef }: { videoRef?: React.MutableRefObject<HTMLVideoElement | null> }) {
  const { state, dispatch } = useAppContext();
  const internalVideoRef = useRef<HTMLVideoElement>(null);
  const videoRef = externalVideoRef || internalVideoRef;
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(-1);
  const userVideoUrlRef = useRef<Map<number, string>>(new Map()); // Keep object URLs per scene
  const [videoError, setVideoError] = useState<string>('');
  const [pendingVideoFile, setPendingVideoFile] = useState<{ file: File; fileName: string } | null>(null);
  const [showFrameRateConfirm, setShowFrameRateConfirm] = useState(false);
  const [syncDiagnostics, setSyncDiagnostics] = useState<{ driftMs: number; resyncCount: number } | null>(null);
  const [showSyncDiagnostics, setShowSyncDiagnostics] = useState(false);

  const activeScene = state.project.scenes[state.project.activeSceneIndex];

  // Check for ?sync=1 in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setShowSyncDiagnostics(params.get('sync') === '1');
  }, []);

  // Update sync diagnostics while playing
  useEffect(() => {
    if (!showSyncDiagnostics || !state.playback.isPlaying) {
      setSyncDiagnostics(null);
      return;
    }

    const updateDiagnostics = () => {
      const diag = getSyncDiagnostics();
      setSyncDiagnostics(diag);
    };

    updateDiagnostics();
    const interval = setInterval(updateDiagnostics, 100);

    return () => clearInterval(interval);
  }, [showSyncDiagnostics, state.playback.isPlaying]);

  // Update video source when scene changes
  useEffect(() => {
    if (!videoRef.current || !activeScene) return;

    const video = videoRef.current;
    
    if (activeScene.videoSource.type === 'bundled') {
      video.src = import.meta.env.BASE_URL + 'videos/' + activeScene.videoSource.name;
    } else {
      // User video: use the ref'd object URL for this scene if available
      const url = userVideoUrlRef.current.get(state.project.activeSceneIndex);
      if (url) {
        video.src = url;
      } else {
        // No URL yet, will be set when user loads file
        video.src = '';
      }
    }
  }, [activeScene?.videoSource, state.project.activeSceneIndex]);

  // Sync playback state with video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (state.playback.isPlaying) {
      video.play().catch(err => {
        console.error('Video playback failed:', err);
        dispatch({ type: 'SET_PLAYING', payload: false });
      });
    } else {
      video.pause();
    }
  }, [state.playback.isPlaying, dispatch]);

  // Frame update loop via requestAnimationFrame
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeScene) return;

    function updateFrame() {
      if (!video) return;
      
      const currentTime = video.currentTime;
      const frame = timeToFrame(currentTime);
      
      // Clamp to scene duration
      const clampedFrame = Math.max(0, Math.min(frame, activeScene.durationFrames - 1));
      
      // Check if we've reached the end
      if (video.ended || clampedFrame >= activeScene.durationFrames - 1) {
        dispatch({ type: 'SET_PLAYING', payload: false });
        video.pause();
        // Seek to start and ensure frame 0 is displayed
        video.currentTime = 0;
        dispatch({ type: 'SET_CURRENT_FRAME', payload: 0 });
        lastFrameRef.current = 0;
        return; // Don't schedule another RAF tick
      }
      
      // Only dispatch if frame changed
      if (clampedFrame !== lastFrameRef.current) {
        dispatch({ type: 'SET_CURRENT_FRAME', payload: clampedFrame });
        lastFrameRef.current = clampedFrame;
      }

      // Schedule next frame if still playing
      if (state.playback.isPlaying) {
        rafRef.current = requestAnimationFrame(updateFrame);
      }
    }

    if (state.playback.isPlaying) {
      rafRef.current = requestAnimationFrame(updateFrame);
    }

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [state.playback.isPlaying, activeScene, dispatch]);

  // Seek when currentFrame changes externally (e.g., user scrubbing)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeScene || state.playback.isPlaying) return;

    const targetTime = frameSeekTime(state.playback.currentFrame);
    
    // Only seek if there's a meaningful difference
    if (Math.abs(video.currentTime - targetTime) > 0.001) {
      video.currentTime = targetTime;
    }
  }, [state.playback.currentFrame, activeScene, state.playback.isPlaying]);

  // Handle video file selection
  const handleVideoSelect = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setVideoError('');
    setPendingVideoFile({ file, fileName: file.name });
    setShowFrameRateConfirm(true);
  }, []);

  // User confirms frame rate
  const handleFrameRateConfirm = useCallback(() => {
    if (!pendingVideoFile) return;

    const video = videoRef.current;
    if (!video) return;

    // Revoke old URL for this scene if one exists
    const oldUrl = userVideoUrlRef.current.get(state.project.activeSceneIndex);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
    }

    // Create object URL for the file and store in ref for this scene
    const url = URL.createObjectURL(pendingVideoFile.file);
    userVideoUrlRef.current.set(state.project.activeSceneIndex, url);
    video.src = url;

    // Wait for video metadata to load
    const handleLoadedMetadata = () => {
      const duration = video.duration;
      
      // Validate duration <= 60 seconds
      if (duration > 60) {
        setVideoError('Video duration exceeds 60 seconds. Please select a shorter video.');
        video.src = '';
        const urlToRevoke = userVideoUrlRef.current.get(state.project.activeSceneIndex);
        if (urlToRevoke) {
          URL.revokeObjectURL(urlToRevoke);
          userVideoUrlRef.current.delete(state.project.activeSceneIndex);
        }
        setPendingVideoFile(null);
        setShowFrameRateConfirm(false);
        return;
      }

      // Calculate duration in frames
      const durationFrames = Math.ceil(duration * 24);

      // Update only the video source and duration of the active scene
      const newScenes = [...state.project.scenes];
      const activeScene = newScenes[state.project.activeSceneIndex];
      
      newScenes[state.project.activeSceneIndex] = {
        ...activeScene,
        videoSource: { type: 'user', fileName: pendingVideoFile.fileName },
        durationFrames,
      };

      dispatch({
        type: 'SET_PROJECT',
        payload: {
          ...state.project,
          scenes: newScenes,
        },
      });

      // Reset playback state
      dispatch({ type: 'SET_CURRENT_FRAME', payload: 0 });
      dispatch({ type: 'SET_PLAYING', payload: false });

      setPendingVideoFile(null);
      setShowFrameRateConfirm(false);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
  }, [pendingVideoFile, state.project, dispatch]);

  // User cancels frame rate confirmation
  const handleFrameRateCancel = useCallback(() => {
    setPendingVideoFile(null);
    setShowFrameRateConfirm(false);
  }, []);

  // Handle bundled video selection (Shot 1, Shot 2)
  const handleBundledVideoSelect = useCallback((sceneIndex: number) => {
    setVideoError('');
    
    const video = videoRef.current;
    if (!video) return;

    // Stop playback
    dispatch({ type: 'SET_PLAYING', payload: false });
    
    // Switch to the selected scene
    dispatch({ type: 'SET_ACTIVE_SCENE', payload: sceneIndex });
    
    // Reset to frame 0
    dispatch({ type: 'SET_CURRENT_FRAME', payload: 0 });
  }, [dispatch]);

  const handleVideoError = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    let errorMessage = 'Failed to load video. ';
    
    if (video.error) {
      switch (video.error.code) {
        case 1: // MEDIA_ERR_ABORTED
          errorMessage += 'Video loading was aborted.';
          break;
        case 2: // MEDIA_ERR_NETWORK
          errorMessage += 'Network error occurred.';
          break;
        case 3: // MEDIA_ERR_DECODE
          errorMessage += 'Video format is not supported or file is corrupted.';
          break;
        case 4: // MEDIA_ERR_SRC_NOT_SUPPORTED
          errorMessage += 'Video format is not supported by your browser.';
          break;
        default:
          errorMessage += 'Unknown error occurred.';
      }
    }

    setVideoError(errorMessage);
  }, []);

  return (
    <div className="video-player">
      {/* Video Selection Controls */}
      <div className="video-controls">
        <div className="video-selection">
          <button
            onClick={() => handleBundledVideoSelect(0)}
            className={state.project.activeSceneIndex === 0 ? 'active' : ''}
          >
            Shot 1
          </button>
          <button
            onClick={() => handleBundledVideoSelect(1)}
            className={state.project.activeSceneIndex === 1 ? 'active' : ''}
          >
            Shot 2
          </button>
          <label className="file-select-button">
            Open your own video
            <input
              type="file"
              accept="video/*"
              onChange={handleVideoSelect}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        {/* Video Info Display */}
        {activeScene && (
          <div className="video-info">
            <span className="video-name">
              {activeScene.videoSource.type === 'bundled' 
                ? activeScene.videoSource.name 
                : activeScene.videoSource.fileName}
            </span>
            <span className="frame-display">
              Frame {state.playback.currentFrame} / {activeScene.durationFrames - 1}
            </span>
            <span className="time-display">
              {frameToTime(state.playback.currentFrame).toFixed(3)}s / {frameToTime(activeScene.durationFrames).toFixed(3)}s
            </span>
          </div>
        )}
      </div>

      {/* Video Element */}
      <div className="video-container">
        <video
          ref={videoRef}
          className="video-element"
          onError={handleVideoError}
          playsInline
        >
          Your browser does not support the video element.
        </video>
        
        {/* Sync Diagnostics (when ?sync=1) */}
        {showSyncDiagnostics && syncDiagnostics && (
          <div style={{
            position: 'absolute',
            bottom: '8px',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            color: '#fff',
            padding: '4px 12px',
            borderRadius: '4px',
            fontSize: '12px',
            fontFamily: 'monospace',
            pointerEvents: 'none',
          }}>
            Drift: {syncDiagnostics.driftMs >= 0 ? '+' : ''}{syncDiagnostics.driftMs.toFixed(1)}ms | Resyncs: {syncDiagnostics.resyncCount}
          </div>
        )}
      </div>

      {/* Error Display */}
      {videoError && (
        <div className="video-error">
          <p>{videoError}</p>
          <button onClick={() => setVideoError('')}>Dismiss</button>
        </div>
      )}

      {/* Frame Rate Confirmation Dialog */}
      {showFrameRateConfirm && pendingVideoFile && (
        <div className="frame-rate-dialog-overlay">
          <div className="frame-rate-dialog">
            <h3>Confirm Frame Rate</h3>
            <p>
              Please confirm that <strong>{pendingVideoFile.fileName}</strong> is 24 fps.
            </p>
            <p className="warning-text">
              GhostReel only supports 24 fps video in this version.
              Using video with a different frame rate will result in incorrect timing.
            </p>
            <div className="dialog-buttons">
              <button className="confirm-button" onClick={handleFrameRateConfirm}>
                Confirm 24 fps
              </button>
              <button className="cancel-button" onClick={handleFrameRateCancel}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
