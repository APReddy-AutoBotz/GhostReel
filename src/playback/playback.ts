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
  heardPerfTimeOf,
  heardContextTimeAt,
  videoTimeAt,
  getOutputTimestampSafe,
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
let scheduledWhen: number = 0; // Context time when source was scheduled
let scheduledOffset: number = 0; // Buffer offset where source was scheduled
let driftCheckInterval: number | null = null;
let videoElement: HTMLVideoElement | null = null;
let playbackGeneration: number = 0; // Counter to detect stops during async operations
let userSyncOffsetMs: number = 0; // User-configured sync offset in ms

// Video frame presentation tracking
let lastVideoFrameMediaTime: number = 0;
let lastVideoFrameExpectedDisplayTime: number = 0;
let videoFrameCallbackId: number | null = null;

// Drift detection state
let previousDriftExceeded: boolean = false;
let resyncCount: number = 0;

/**
 * Schedule audio source to start at specific context time.
 * Uses unified performance.now() clock for accurate sync.
 * 
 * @param source AudioBufferSourceNode to schedule
 * @param buffer AudioBuffer being played
 * @param video Video element (optional, for calculating offset)
 * @param ctx AudioContext
 * @returns true if scheduled successfully, false if unable to schedule
 */
function scheduleAudioSource(
  source: AudioBufferSourceNode,
  buffer: AudioBuffer,
  video: HTMLVideoElement | null,
  ctx: AudioContext
): boolean {
  if (!video) {
    // No video sync - start immediately
    source.start(0, 0);
    scheduledWhen = ctx.currentTime;
    scheduledOffset = 0;
    return true;
  }
  
  const perfNow = performance.now();
  const ts = getOutputTimestampSafe(ctx, perfNow);
  
  // Schedule 80ms in the future
  const when = ctx.currentTime + 0.08;
  
  // Calculate when this will be heard
  const heardAt = heardPerfTimeOf(when, ts);
  
  // Calculate video time at that moment
  const frame = {
    mediaTime: lastVideoFrameMediaTime,
    expectedDisplayTime: lastVideoFrameExpectedDisplayTime,
  };
  
  const videoTime = videoTimeAt(heardAt, frame);
  
  // Calculate buffer offset with user offset
  let offset = videoTime + userSyncOffsetMs / 1000;
  offset = Math.max(0, Math.min(offset, buffer.duration));
  
  // Schedule the source
  source.start(when, offset);
  
  // Store scheduling info
  scheduledWhen = when;
  scheduledOffset = offset;
  
  return true;
}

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
 * Uses unified performance.now() clock for accurate measurements.
 * Resyncs only when drift exceeds 40ms on two consecutive checks.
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
    const perfNow = performance.now();
    const ts = getOutputTimestampSafe(audioContext, perfNow);
    
    // Skip check until we've reached the scheduled start time
    const heardContextTime = heardContextTimeAt(perfNow, ts);
    if (heardContextTime < scheduledWhen) {
      return;
    }
    
    // Calculate what audio is being heard now
    const audioHeard = scheduledOffset + (heardContextTime - scheduledWhen) - userSyncOffsetMs / 1000;
    
    // Calculate current video time
    const frame = {
      mediaTime: lastVideoFrameMediaTime,
      expectedDisplayTime: lastVideoFrameExpectedDisplayTime,
    };
    const videoTime = videoTimeAt(perfNow, frame);
    
    // Calculate signed drift (positive = audio late, negative = audio early)
    const drift = videoTime - audioHeard;
    const driftExceeded = Math.abs(drift) > 0.040;
    
    // Resync only on two consecutive checks exceeding threshold
    if (driftExceeded && previousDriftExceeded) {
      console.log(`Drift detected: ${(drift * 1000).toFixed(1)}ms, resyncing...`);
      resyncCount++;
      
      // Fade out old source over 10ms
      const now = audioContext.currentTime;
      if (gainNode) {
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(gainNode.gain.value, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.01);
      }
      
      // Create new source with its own gain node
      const newSource = audioContext.createBufferSource();
      newSource.buffer = currentBuffer;
      
      const newGainNode = audioContext.createGain();
      newGainNode.connect(audioContext.destination);
      
      // Fade in new source over 10ms
      newGainNode.gain.setValueAtTime(0, now);
      newGainNode.gain.linearRampToValueAtTime(gainNode?.gain.value || 1, now + 0.01);
      
      newSource.connect(newGainNode);
      
      // Schedule new source
      scheduleAudioSource(newSource, currentBuffer, videoElement, audioContext);
      
      // Disconnect old source after fade
      const oldSource = currentSource;
      const oldGain = gainNode;
      setTimeout(() => {
        try {
          oldSource.stop();
        } catch (e) {
          // Already stopped
        }
        oldSource.disconnect();
        oldGain?.disconnect();
      }, 15);
      
      // Update references
      currentSource = newSource;
      gainNode = newGainNode;
      
      // Set up onended handler
      newSource.onended = () => {
        if (currentSource === newSource) {
          stopPlayback();
        }
      };
      
      previousDriftExceeded = false; // Reset after resync
    } else {
      previousDriftExceeded = driftExceeded;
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
  _startTimeSeconds: number,
  volume: number,
  sampleRate: number = 48000,
  video?: HTMLVideoElement
): Promise<void> {
  // Stop any existing playback first
  stopPlayback();
  
  // Increment generation counter after stop
  playbackGeneration++;
  const myGeneration = playbackGeneration;
  
  // Reset frame data and drift state
  lastVideoFrameMediaTime = 0;
  lastVideoFrameExpectedDisplayTime = 0;
  videoFrameCallbackId = null;
  previousDriftExceeded = false;
  resyncCount = 0;
  
  try {
    // Ensure AudioContext is created and resumed (requires user gesture)
    const ctx = ensureAudioContext();
    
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
    
    if (video) {
      // Set up requestVideoFrameCallback tracking
      const setupVideoFrameCallback = () => {
        if (!video.requestVideoFrameCallback) return;
        
        const callback = (_now: number, metadata: VideoFrameCallbackMetadata) => {
          lastVideoFrameMediaTime = metadata.mediaTime;
          lastVideoFrameExpectedDisplayTime = metadata.expectedDisplayTime;
          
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
        const startWait = lastVideoFrameExpectedDisplayTime;
        const startTime = Date.now();
        
        // Check for frame arrival
        const checkForFrame = () => {
          if (lastVideoFrameExpectedDisplayTime > startWait) {
            // Frame callback received
            resolve();
          } else {
            // No frame yet, schedule another check or timeout after 100ms total
            const elapsed = Date.now() - startTime;
            if (elapsed < 100) {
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
    }
    
    // Create and schedule source
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(newGainNode);
    
    // Schedule using new approach
    scheduleAudioSource(source, audioBuffer, video || null, ctx);
    
    // Store source and gain node
    currentSource = source;
    gainNode = newGainNode;
    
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
 * Get current sync drift and resync count for diagnostics.
 * @returns Object with drift in ms and resync count, or null if not playing with video
 */
export function getSyncDiagnostics(): { driftMs: number; resyncCount: number } | null {
  if (!audioContext || !currentSource || !videoElement || !currentBuffer) {
    return null;
  }
  
  try {
    const perfNow = performance.now();
    const ts = getOutputTimestampSafe(audioContext, perfNow);
    
    // Skip if not yet reached scheduled start time
    const heardContextTime = heardContextTimeAt(perfNow, ts);
    if (heardContextTime < scheduledWhen) {
      return { driftMs: 0, resyncCount };
    }
    
    // Calculate what audio is being heard now
    const audioHeard = scheduledOffset + (heardContextTime - scheduledWhen) - userSyncOffsetMs / 1000;
    
    // Calculate current video time
    const frame = {
      mediaTime: lastVideoFrameMediaTime,
      expectedDisplayTime: lastVideoFrameExpectedDisplayTime,
    };
    const videoTime = videoTimeAt(perfNow, frame);
    
    // Calculate signed drift (positive = audio late, negative = audio early)
    const drift = videoTime - audioHeard;
    
    return {
      driftMs: drift * 1000,
      resyncCount,
    };
  } catch (e) {
    return null;
  }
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
  scheduledWhen = 0;
  scheduledOffset = 0;
  videoElement = null;
  playbackGeneration = 0;
  userSyncOffsetMs = 0;
  lastVideoFrameMediaTime = 0;
  lastVideoFrameExpectedDisplayTime = 0;
  videoFrameCallbackId = null;
  previousDriftExceeded = false;
  resyncCount = 0;
  if (driftCheckInterval !== null) {
    clearInterval(driftCheckInterval);
    driftCheckInterval = null;
  }
}
