/**
 * Audio/Video Synchronization Timing Functions
 * 
 * Pure functions for calculating audio offsets and drift with latency compensation.
 * Uses unified performance.now() clock with getOutputTimestamp for accurate timing.
 */

/**
 * Convert audio context time to performance time (when it will be heard).
 * 
 * @param contextTime AudioContext time
 * @param ts Output timestamp from ctx.getOutputTimestamp()
 * @returns Performance time in milliseconds when audio at contextTime will be heard
 */
export function heardPerfTimeOf(contextTime: number, ts: AudioContextOutputTimestamp): number {
  return ts.performanceTime + (contextTime - ts.contextTime) * 1000;
}

/**
 * Convert performance time to audio context time (what audio is being heard).
 * 
 * @param perfNow Current performance.now() time
 * @param ts Output timestamp from ctx.getOutputTimestamp()
 * @returns AudioContext time being heard at perfNow
 */
export function heardContextTimeAt(perfNow: number, ts: AudioContextOutputTimestamp): number {
  return ts.contextTime + (perfNow - ts.performanceTime) / 1000;
}

/**
 * Calculate video time at a given performance time.
 * 
 * @param perfTime Performance time in milliseconds
 * @param frame Latest requestVideoFrameCallback metadata
 * @returns Video media time in seconds
 */
export function videoTimeAt(perfTime: number, frame: { mediaTime: number; expectedDisplayTime: number }): number {
  return frame.mediaTime + (perfTime - frame.expectedDisplayTime) / 1000;
}

/**
 * Get output timestamp with fallback for missing data.
 * 
 * @param ctx AudioContext
 * @param perfNow Current performance.now()
 * @returns AudioContextOutputTimestamp
 */
export function getOutputTimestampSafe(ctx: AudioContext, perfNow: number): AudioContextOutputTimestamp {
  if (ctx.getOutputTimestamp) {
    const ts = ctx.getOutputTimestamp();
    if (ts.performanceTime && ts.performanceTime > 0 && ts.contextTime !== undefined) {
      return ts as AudioContextOutputTimestamp;
    }
  }
  
  // Fallback: use current time with reported latency
  const latency = ctx.baseLatency + (ctx.outputLatency || 0);
  return {
    performanceTime: perfNow,
    contextTime: ctx.currentTime - latency,
  };
}

/**
 * AudioContext output timestamp type.
 */
export interface AudioContextOutputTimestamp {
  performanceTime: number;
  contextTime: number;
}

/**
 * Measure actual output delay using getOutputTimestamp.
 * 
 * @param ctx AudioContext instance
 * @returns Measured delay in seconds, or null if unavailable or out of range
 */
export function getMeasuredDelay(ctx: AudioContext): number | null {
  if (!ctx.getOutputTimestamp) return null;
  
  const ts = ctx.getOutputTimestamp();
  
  // Only use if performanceTime is valid
  if (!ts.performanceTime || ts.performanceTime <= 0) return null;
  if (!ts.contextTime) return null;
  
  const measuredDelay = ctx.currentTime - (ts.contextTime + (performance.now() - ts.performanceTime) / 1000);
  
  // Only use if result is reasonable (between 0 and 0.5 seconds)
  if (measuredDelay < 0 || measuredDelay > 0.5) return null;
  
  return measuredDelay;
}

/**
 * Get total audio output latency from AudioContext.
 * Uses max of reported latency and measured delay, plus user offset.
 * 
 * @param ctx AudioContext instance
 * @param userOffsetMs User-configured sync offset in milliseconds (positive = audio earlier)
 * @returns Total latency in seconds
 */
export function getAudioLatency(ctx: AudioContext, userOffsetMs: number = 0): number {
  const baseLatency = ctx.baseLatency;
  const outputLatency = ctx.outputLatency || 0;
  const reportedLatency = baseLatency + outputLatency;
  
  const measuredDelay = getMeasuredDelay(ctx);
  const effectiveLatency = measuredDelay !== null ? Math.max(reportedLatency, measuredDelay) : reportedLatency;
  
  // User offset: positive makes audio earlier (larger latency = buffer starts further ahead)
  const userOffsetSeconds = userOffsetMs / 1000;
  
  return effectiveLatency + userOffsetSeconds;
}

/**
 * Calculate the audio buffer offset for starting playback.
 * Accounts for audio output latency to sync with video.
 * 
 * @param videoTime Current video time in seconds
 * @param latency Total audio output latency in seconds
 * @returns Buffer offset in seconds
 */
export function calculateStartOffset(videoTime: number, latency: number): number {
  return Math.max(0, videoTime + latency);
}

/**
 * Calculate current audio playback position.
 * 
 * @param audioContextTime Current AudioContext.currentTime
 * @param startTime AudioContext.currentTime when playback started
 * @param startOffset Buffer offset where playback started
 * @param latency Total audio output latency in seconds
 * @returns Current audio position in seconds (video-relative)
 */
export function calculateAudioPosition(
  audioContextTime: number,
  startTime: number,
  startOffset: number,
  latency: number
): number {
  const elapsed = audioContextTime - startTime;
  return startOffset + elapsed - latency;
}

/**
 * Calculate drift between video and audio.
 * 
 * @param videoTime Current video time in seconds
 * @param audioPosition Current audio position in seconds (from calculateAudioPosition)
 * @returns Drift in seconds (absolute value)
 */
export function calculateDrift(videoTime: number, audioPosition: number): number {
  return Math.abs(videoTime - audioPosition);
}

/**
 * Get presented video time from requestVideoFrameCallback data.
 * Uses the frame on screen as the video clock for better sync accuracy.
 * 
 * @param now Current performance.now() timestamp in milliseconds
 * @param lastMediaTime Media time from last requestVideoFrameCallback
 * @param lastExpectedDisplayTime Expected display time from last callback (DOMHighResTimeStamp)
 * @param lastCallbackTime performance.now() when callback was last received
 * @param fallbackCurrentTime video.currentTime as fallback
 * @returns Presented video time in seconds
 */
export function presentedVideoTime(
  now: number,
  lastMediaTime: number,
  lastExpectedDisplayTime: number,
  lastCallbackTime: number,
  fallbackCurrentTime: number
): number {
  // Only use requestVideoFrameCallback data if recent (under 200ms old)
  const age = now - lastCallbackTime;
  if (age > 200 || lastCallbackTime === 0) {
    return fallbackCurrentTime;
  }
  
  // Calculate time since the frame was expected to be displayed
  const timeSinceDisplay = (now - lastExpectedDisplayTime) / 1000;
  
  return lastMediaTime + timeSinceDisplay;
}
