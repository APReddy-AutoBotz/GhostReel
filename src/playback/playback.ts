/**
 * Playback Engine
 * 
 * Connects rendered audio buffers to Web Audio API for synchronized playback.
 * - Starts playback at offset matching video.currentTime
 * - Detects and corrects audio/video drift (>40ms)
 * - Applies volume via GainNode
 * - Clean resource management
 */

let audioContext: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let gainNode: GainNode | null = null;
let currentBuffer: AudioBuffer | null = null;
let startTime: number = 0;
let startOffset: number = 0;
let driftCheckInterval: number | null = null;
let videoElement: HTMLVideoElement | null = null;

/**
 * Initialize or resume AudioContext.
 * Must be called from user gesture (button click, etc.)
 */
function ensureAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext({ sampleRate: 48000 });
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
  // Stop drift checking
  if (driftCheckInterval !== null) {
    clearInterval(driftCheckInterval);
    driftCheckInterval = null;
  }
  
  if (!gainNode || !currentSource || !audioContext) {
    // Clean up references even if no active playback
    currentSource = null;
    gainNode = null;
    return;
  }
  
  try {
    // Ramp gain to zero over 10ms
    const now = audioContext.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(0, now + 0.01);
    
    // Stop source after fade
    setTimeout(() => {
      if (currentSource) {
        try {
          currentSource.stop();
        } catch (e) {
          // Source may already be stopped
        }
        currentSource.disconnect();
        currentSource = null;
      }
      
      if (gainNode) {
        gainNode.disconnect();
        gainNode = null;
      }
    }, 15); // 15ms to allow for fade + margin
    
  } catch (e) {
    // Clean up even if ramping fails
    if (currentSource) {
      try {
        currentSource.stop();
      } catch (stopError) {
        // Already stopped
      }
      currentSource.disconnect();
      currentSource = null;
    }
    
    if (gainNode) {
      gainNode.disconnect();
      gainNode = null;
    }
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
  
  try {
    const videoTime = videoElement.currentTime;
    const audioTime = audioContext.currentTime - startTime + startOffset;
    const drift = Math.abs(videoTime - audioTime);
    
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
      
      // Create new source at current video position
      const newSource = audioContext.createBufferSource();
      newSource.buffer = currentBuffer;
      newSource.connect(gainNode!);
      
      const newOffset = Math.max(0, Math.min(videoTime, currentBuffer.duration));
      newSource.start(0, newOffset);
      
      currentSource = newSource;
      startTime = audioContext.currentTime;
      startOffset = newOffset;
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
 * @param startTimeSeconds Time offset to start playback (matches video.currentTime)
 * @param volume Linear gain value (0.0 to 1.0)
 * @param sampleRate Sample rate of the buffer (default 48000)
 * @param video Optional video element for drift detection
 */
export function startPlayback(
  buffer: Float32Array,
  startTimeSeconds: number,
  volume: number,
  sampleRate: number = 48000,
  video?: HTMLVideoElement
): void {
  // Stop any existing playback
  stopPlayback();
  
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
    gainNode = ctx.createGain();
    gainNode.connect(ctx.destination);
    
    // Validate and set volume
    let safeVolume = volume;
    if (!Number.isFinite(safeVolume) || Number.isNaN(safeVolume)) {
      safeVolume = 0;
    } else {
      safeVolume = Math.max(0, Math.min(1, safeVolume));
    }
    gainNode.gain.value = safeVolume;
    
    // Create and start source
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(gainNode);
    
    // Clamp start offset to buffer duration
    const offset = Math.max(0, Math.min(startTimeSeconds, audioBuffer.duration));
    source.start(0, offset);
    
    // Store references
    currentSource = source;
    currentBuffer = audioBuffer;
    startTime = ctx.currentTime;
    startOffset = offset;
    videoElement = video || null;
    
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
 * Check if playback is currently active.
 */
export function isPlaying(): boolean {
  return currentSource !== null && audioContext?.state === 'running';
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
  videoElement = null;
  if (driftCheckInterval !== null) {
    clearInterval(driftCheckInterval);
    driftCheckInterval = null;
  }
}
