import { describe, it, expect } from 'vitest';
import { checkBrowserSupport } from './browserSupport';

describe('Browser Support Check', () => {
  it('returns empty array when all features are supported', () => {
    const mockGlobal = {
      AudioContext: function() {},
      requestAnimationFrame: function() {},
      Float32Array: function() {},
      OfflineAudioContext: function() {},
      document: {
        createElement: () => ({
          canPlayType: (type: string) => type === 'video/mp4' ? 'probably' : '',
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toEqual([]);
  });

  it('detects missing AudioContext', () => {
    const mockGlobal = {
      requestAnimationFrame: function() {},
      Float32Array: function() {},
      OfflineAudioContext: function() {},
      document: {
        createElement: () => ({
          canPlayType: (type: string) => type === 'video/mp4' ? 'probably' : '',
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toContain('AudioContext');
  });

  it('detects missing requestAnimationFrame', () => {
    const mockGlobal = {
      AudioContext: function() {},
      Float32Array: function() {},
      OfflineAudioContext: function() {},
      document: {
        createElement: () => ({
          canPlayType: (type: string) => type === 'video/mp4' ? 'probably' : '',
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toContain('requestAnimationFrame');
  });

  it('detects missing Float32Array', () => {
    const mockGlobal = {
      AudioContext: function() {},
      requestAnimationFrame: function() {},
      OfflineAudioContext: function() {},
      document: {
        createElement: () => ({
          canPlayType: (type: string) => type === 'video/mp4' ? 'probably' : '',
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toContain('Float32Array');
  });

  it('detects missing OfflineAudioContext', () => {
    const mockGlobal = {
      AudioContext: function() {},
      requestAnimationFrame: function() {},
      Float32Array: function() {},
      document: {
        createElement: () => ({
          canPlayType: (type: string) => type === 'video/mp4' ? 'probably' : '',
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toContain('OfflineAudioContext');
  });

  it('detects missing video MP4 support', () => {
    const mockGlobal = {
      AudioContext: function() {},
      requestAnimationFrame: function() {},
      Float32Array: function() {},
      OfflineAudioContext: function() {},
      document: {
        createElement: () => ({
          canPlayType: () => '', // Cannot play MP4
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toContain('video MP4 support');
  });

  it('supports webkit-prefixed APIs', () => {
    const mockGlobal = {
      webkitAudioContext: function() {},
      requestAnimationFrame: function() {},
      Float32Array: function() {},
      webkitOfflineAudioContext: function() {},
      document: {
        createElement: () => ({
          canPlayType: (type: string) => type === 'video/mp4' ? 'probably' : '',
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toEqual([]);
  });

  it('detects multiple missing features', () => {
    const mockGlobal = {
      Float32Array: function() {},
      document: {
        createElement: () => ({
          canPlayType: (type: string) => type === 'video/mp4' ? 'probably' : '',
        }),
      },
    };

    const missing = checkBrowserSupport(mockGlobal);
    expect(missing).toContain('AudioContext');
    expect(missing).toContain('requestAnimationFrame');
    expect(missing).toContain('OfflineAudioContext');
    expect(missing.length).toBe(3);
  });
});
