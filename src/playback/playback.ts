/**
 * Playback Engine
 * 
 * Connects rendered audio buffers to Web Audio API for synchronized playback.
 * - Starts playback at offset matching video.currentTime + audio latency
 * - Detects and corrects audio/video drift (>40ms)
 * - Applies volume via GainNode
 * - Clean resource management
 */

import {
  calculateStartOffset,
  calculateAudioPosition,
  calculateDrift,
  getAudioLatency,
  presentedVideoTime,
} from './sync';

// Type definition for requestVideoFrameCallback (not yet in TypeScript lib)
interface VideoFrameCallbackMetadata {
  presentationTime: number;
  expectedDisplayTime: number;
  width: number;
  height: number;
  mediaTime: number;
  presentedFrames: number;
  processingDuration?: number;
}

declare global {
  interface HTMLVideoElement {
    requestVideoFrameCallback(callback: (now: number, metadata: VideoFrameCallbackMetadata) => void): number;
    cancelVideoFrameCallback(handle: number): void;
  }
}

let audioContext: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let gainNode: GainNode | null = null;
let currentBuffer: AudioBuffer | null = null;
let startTime: number = 0;
let startOffset: number = 0;
let currentLatency: number = 0;
let driftCheckInterval: number | null = null;
let videoElement: HTMLVideoElement | null = null;
let playbackGeneration: number = 0; // Counter to detect stops during async operations
let userSyncOffsetMs: number = 0; // User-configured sync offset in ms

// Video frame presentation tracking
let lastVideoFrameMediaTime: number = 0;
let lastVideoFrameExpectedDisplayTime: number = 0;
let lastVideoFrameCallbackTime: number = 0;
let videoFrameCallbackId: number | null = null;

/**
 * Initialize or resume AudioContext.
 * Must be called from user gesture (button click, etc.)
 * Uses device's native sample rate with 'interactive' latency hint.
 */
function ensureAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext({ latencyHint: 'interactive' });
  }
  
  if (audioContext.state === 'suspended') {
    audioContext.resume();
  }
  
  return audioContext;
}

/**
 * Stop current playback and clean up resources.
 * Ramps gain to zero over 10ms before stopping.
 */
export function stopPlayback(): void {
  // Increment generation counter to invalidate any pending starts
  playbackGeneration++;
  
  // Capture current instances to avoid affecting new playback started before timeout
  const sourceToStop = currentSource;
  const gainToStop = gainNode;
  
  // Stop drift checking
  if (driftCheckInterval !== null) {
    clearInterval(driftCheckInterval);
    driftCheckInterval = null;
  }
  
  // Cancel video frame callback
  if (videoFrameCallbackId !== null && videoElement && videoElement.cancelVideoFrameCallback) {
    videoElement.cancelVideoFrameCallback(videoFrameCallbackId);
    videoFrameCallbackId = null;
  }
  
  // Clear references immediately so new playback can start
  currentSource = null;
  gainNode = null;
  
  if (!gainToStop || !sourceToStop || !audioContext) {
    return;
  }
  
  try {
    // Ramp gain to zero over 10ms
    const now = audioContext.currentTime;
    gainToStop.gain.cancelScheduledValues(now);
    gainToStop.gain.setValueAtTime(gainToStop.gain.value, now);
    gainToStop.gain.linearRampToValueAtTime(0, now + 0.01);
    
    // Stop source after fade - act only on captured instances
    setTimeout(() => {
      try {
        sourceToStop.stop();
      } catch (e) {
        // Source may already be stopped
      }
      sourceToStop.disconnect();
      gainToStop.disconnect();
    }, 15); // 15ms to allow for fade + margin
    
  } catch (e) {
    // Clean up even if ramping fails
    try {
      sourceToStop.stop();
    } catch (stopError) {
      // Already stopped
    }
    sourceToStop.disconnect();
    gainToStop.disconnect();
  }
}

/**
 * Set playback volume.
 * @param volume Linear gain value (0.0 to 1.0)
 */
export function setVolume(volume: number): void {
  if (!gainNode || !audioContext) return;
  
  // Clamp and validate
  let safeVolume = volume;
  if (!Number.isFinite(safeVolume) || Number.isNaN(safeVolume)) {
    safeVolume = 0;
  } else {
    safeVolume = Math.max(0, Math.min(1, safeVolume));
  }
  
  try {
    const now = audioContext.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(safeVolume, now);
  } catch (e) {
    // Ignore errors setting gain
  }
}

/**
 * Check for drift between audio and video.
 * If drift exceeds 40ms, restart audio playback.
 */
function checkDrift(): void {
  if (!audioContext || !currentSource || !videoElement || !currentBuffer) {
    return;
  }
  
  // Don't check drift when video is paused or ended
  if (videoElement.paused || videoElement.ended) {
    // Stop audio playback when video ends or pauses
    stopPlayback();
    return;
  }
  
  try {
    // Update latency for this check
    currentLatency = getAudioLatency(audioContext, userSyncOffsetMs);
    
    // Use presented video time from requestVideoFrameCallback
    const now = performance.now();
    const videoTime = presentedVideoTime(
      now,
      lastVideoFrameMediaTime,
      lastVideoFrameExpectedDisplayTime,
      lastVideoFrameCallbackTime,
      videoElement.currentTime
    );
    
    const audioPosition = calculateAudioPosition(
      audioContext.currentTime,
      startTime,
      startOffset,
      currentLatency
    );
    const drift = calculateDrift(videoTime, audioPosition);
    
    // If drift exceeds 40ms, restart playback
    if (drift > 0.040) {
      console.log(`Drift detected: ${(drift * 1000).toFixed(1)}ms, resyncing...`);
      
      // Stop current source
      if (currentSource) {
        try {
          currentSource.stop();
        } catch (e) {
          // Already stopped
        }
        currentSource.disconnect();
      }
      
      // Create new source at current video position with latency compensation
      const newSource = audioContext.createBufferSource();
      newSource.buffer = currentBuffer;
      newSource.connect(gainNode!);
      
      const newOffset = calculateStartOffset(videoTime, currentLatency);
      const clampedOffset = Math.max(0, Math.min(newOffset, currentBuffer.duration));
      newSource.start(0, clampedOffset);
      
      currentSource = newSource;
      startTime = audioContext.currentTime;
      startOffset = clampedOffset;
    }
  } catch (e) {
    // Ignore drift check errors
    console.warn('Drift check error:', e);
  }
}

/**
 * Start playback of rendered audio buffer.
 * 
 * @param buffer Rendered mono audio samples (Float32Array)
 * @param startTimeSeconds Time offset to start playback (matches video.currentTime before play)
 * @param volume Linear gain value (0.0 to 1.0)
 * @param sampleRate Sample rate of the buffer (default 48000)
 * @param video Optional video element for drift detection
 */
export async function startPlayback(
  buffer: Float32Array,
  startTimeSeconds: number,
  volume: number,
  sampleRate: number = 48000,
  video?: HTMLVideoElement
): Promise<void> {
  // Stop any existing playback first
  stopPlayback();
  
  // Increment generation counter after stop
  playbackGeneration++;
  const myGeneration = playbackGeneration;
  
  try {
    // Ensure AudioContext is created and resumed (requires user gesture)
    const ctx = ensureAudioContext();
    
    // Get current audio latency
    currentLatency = getAudioLatency(ctx);
    
    // Create AudioBuffer from Float32Array
    // The input is mono, but we'll create a stereo buffer for consistency
    const audioBuffer = ctx.createBuffer(2, buffer.length, sampleRate);
    
    // Copy mono data to both channels
    const leftChannel = audioBuffer.getChannelData(0);
    const rightChannel = audioBuffer.getChannelData(1);
    for (let i = 0; i < buffer.length; i++) {
      leftChannel[i] = buffer[i];
      rightChannel[i] = buffer[i];
    }
    
    // Create gain node
    const newGainNode = ctx.createGain();
    newGainNode.connect(ctx.destination);
    
    // Validate and set volume
    let safeVolume = volume;
    if (!Number.isFinite(safeVolume) || Number.isNaN(safeVolume)) {
      safeVolume = 0;
    } else {
      safeVolume = Math.max(0, Math.min(1, safeVolume));
    }
    newGainNode.gain.value = safeVolume;
    
    // Store references before starting video
    currentBuffer = audioBuffer;
    videoElement = video || null;
    
    // Calculate offset based on whether video is provided
    let offset: number;
    
    if (video) {
      // Set up requestVideoFrameCallback tracking
      const setupVideoFrameCallback = () => {
        if (!video.requestVideoFrameCallback) return;
        
        const callback = (_now: number, metadata: VideoFrameCallbackMetadata) => {
          lastVideoFrameMediaTime = metadata.mediaTime;
          lastVideoFrameExpectedDisplayTime = metadata.expectedDisplayTime;
          lastVideoFrameCallbackTime = performance.now();
          
          // Schedule next callback while this video is active and generation hasn't changed
          if (videoElement === video && playbackGeneration === myGeneration) {
            videoFrameCallbackId = video.requestVideoFrameCallback(callback);
          }
        };
        
        videoFrameCallbackId = video.requestVideoFrameCallback(callback);
      };
      
      setupVideoFrameCallback();
      
      // Start video and wait for play promise
      await video.play();
      
      // Check if stopped during await
      if (playbackGeneration !== myGeneration) {
        // Another start or stop happened, abandon this attempt
        if (videoFrameCallbackId !== null && video.cancelVideoFrameCallback) {
          video.cancelVideoFrameCallback(videoFrameCallbackId);
          videoFrameCallbackId = null;
        }
        newGainNode.disconnect();
        return;
      }
      
      // Wait for first video frame callback or 100ms timeout
      await new Promise<void>((resolve) => {
        const startWait = lastVideoFrameCallbackTime;
        
        // Check for frame arrival
        const checkForFrame = () => {
          if (lastVideoFrameCallbackTime > startWait) {
            // Frame callback received
            resolve();
          } else {
            // No frame yet, schedule another check or timeout after 100ms total
            if (performance.now() - startWait < 100) {
              setTimeout(checkForFrame, 10);
            } else {
              // Timeout after 100ms
              resolve();
            }
          }
        };
        
        // Start checking after a small delay to allow callback to fire
        setTimeout(checkForFrame, 10);
      });
      
      // Check generation again after wait
      if (playbackGeneration !== myGeneration) {
        if (videoFrameCallbackId !== null && video.cancelVideoFrameCallback) {
          video.cancelVideoFrameCallback(videoFrameCallbackId);
          videoFrameCallbackId = null;
        }
        newGainNode.disconnect();
        return;
      }
      
      // Update latency after warmup
      currentLatency = getAudioLatency(ctx, userSyncOffsetMs);
      
      // Use presented video time for start offset
      const now = performance.now();
      const videoTime = presentedVideoTime(
        now,
        lastVideoFrameMediaTime,
        lastVideoFrameExpectedDisplayTime,
        lastVideoFrameCallbackTime,
        video.currentTime
      );
      
      offset = calculateStartOffset(videoTime, currentLatency);
    } else {
      // No video - use the provided start time
      currentLatency = getAudioLatency(ctx, userSyncOffsetMs);
      offset = calculateStartOffset(startTimeSeconds, currentLatency);
    }
    
    const clampedOffset = Math.max(0, Math.min(offset, audioBuffer.duration));
    
    // Create and start source after video has started
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(newGainNode);
    source.start(0, clampedOffset);
    
    // Store source and gain node
    currentSource = source;
    gainNode = newGainNode;
    startTime = ctx.currentTime;
    startOffset = clampedOffset;
    
    // Set up drift detection if video element provided
    if (video) {
      driftCheckInterval = window.setInterval(checkDrift, 100);
    }
    
    // Handle source ending naturally
    source.onended = () => {
      if (currentSource === source) {
        stopPlayback();
      }
    };
    
  } catch (e) {
    console.error('Failed to start playback:', e);
    stopPlayback();
    throw e;
  }
}

/**
 * Get the current AudioContext state.
 * Useful for debugging and UI state.
 */
export function getAudioContextState(): AudioContextState | null {
  return audioContext?.state || null;
}

/**
 * Get audio latency information for debugging.
 * Returns baseLatency and outputLatency in milliseconds.
 */
export function getLatencyInfo(): { baseLatency: number; outputLatency: number } | null {
  if (!audioContext) return null;
  return {
    baseLatency: audioContext.baseLatency * 1000,
    outputLatency: (audioContext.outputLatency || 0) * 1000,
  };
}

/**
 * Check if playback is currently active.
 */
export function isPlaying(): boolean {
  return currentSource !== null && audioContext?.state === 'running';
}

/**
 * Warm up AudioContext on first user interaction.
 * Creates and resumes the context so latency figures have settled before first play.
 */
export function warmupAudioContext(): void {
  ensureAudioContext();
}

/**
 * Set user-configured sync offset.
 * Positive values make audio earlier (reduce latency).
 * 
 * @param offsetMs Offset in milliseconds, range -300 to 300
 */
export function setUserSyncOffset(offsetMs: number): void {
  userSyncOffsetMs = Math.max(-300, Math.min(300, offsetMs));
}

/**
 * Get current user sync offset.
 * @returns Offset in milliseconds
 */
export function getUserSyncOffset(): number {
  return userSyncOffsetMs;
}

/**
 * Reset module state for testing.
 * @internal
 */
export function _resetForTesting(): void {
  stopPlayback();
  audioContext = null;
  currentSource = null;
  gainNode = null;
  currentBuffer = null;
  startTime = 0;
  startOffset = 0;
  currentLatency = 0;
  videoElement = null;
  playbackGeneration = 0;
  userSyncOffsetMs = 0;
  lastVideoFrameMediaTime = 0;
  lastVideoFrameExpectedDisplayTime = 0;
  lastVideoFrameCallbackTime = 0;
  videoFrameCallbackId = null;
  if (driftCheckInterval !== null) {
    clearInterval(driftCheckInterval);
    driftCheckInterval = null;
  }
}
