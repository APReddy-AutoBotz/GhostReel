/**
 * Audio/Video Synchronization Timing Functions
 * 
 * Pure functions for calculating audio offsets and drift with latency compensation.
 */

/**
 * Calculate the audio buffer offset for starting playback.
 * Accounts for audio output latency to sync with video.
 * 
 * @param videoTime Current video time in seconds
 * @param latency Total audio output latency (baseLatency + outputLatency) in seconds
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
 * Get total audio output latency from AudioContext.
 * 
 * @param ctx AudioContext instance
 * @returns Total latency in seconds (baseLatency + outputLatency)
 */
export function getAudioLatency(ctx: AudioContext): number {
  return ctx.baseLatency + (ctx.outputLatency || 0);
}
