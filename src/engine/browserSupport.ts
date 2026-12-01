/**
 * Check for required browser features
 * @param globalObj - The global object (window in browser, can be mocked for testing)
 * @returns Array of missing feature names
 */
export function checkBrowserSupport(globalObj: any): string[] {
  const missing: string[] = [];

  // Check AudioContext
  if (!globalObj.AudioContext && !globalObj.webkitAudioContext) {
    missing.push('AudioContext');
  }

  // Check requestAnimationFrame
  if (typeof globalObj.requestAnimationFrame !== 'function') {
    missing.push('requestAnimationFrame');
  }

  // Check Float32Array
  if (typeof globalObj.Float32Array !== 'function') {
    missing.push('Float32Array');
  }

  // Check OfflineAudioContext
  if (!globalObj.OfflineAudioContext && !globalObj.webkitOfflineAudioContext) {
    missing.push('OfflineAudioContext');
  }

  // Check video MP4 support (requires document and video element)
  if (globalObj.document) {
    const video = globalObj.document.createElement('video');
    if (!video.canPlayType || !video.canPlayType('video/mp4')) {
      missing.push('video MP4 support');
    }
  } else {
    missing.push('video MP4 support');
  }

  return missing;
}
