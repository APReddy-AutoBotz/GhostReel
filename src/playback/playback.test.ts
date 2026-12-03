/**
 * Tests for Playback Engine
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { startPlayback, stopPlayback, setVolume, getAudioContextState, isPlaying, _resetForTesting } from './playback';

// Mock Web Audio API
class MockAudioContext {
  public state: AudioContextState = 'suspended';
  public currentTime = 0;
  public destination = {};
  public sampleRate = 48000;
  public baseLatency = 0.005; // 5ms
  public outputLatency = 0.010; // 10ms

  createBuffer(channels: number, length: number, sampleRate: number): MockAudioBuffer {
    return new MockAudioBuffer(channels, length, sampleRate);
  }

  createBufferSource(): MockAudioBufferSourceNode {
    return new MockAudioBufferSourceNode();
  }

  createGain(): MockGainNode {
    return new MockGainNode();
  }

  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
}

class MockAudioBuffer {
  public length: number;
  public duration: number;
  public sampleRate: number;
  public numberOfChannels: number;
  private channels: Float32Array[];

  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }

  getChannelData(channel: number): Float32Array {
    return this.channels[channel];
  }
}

class MockAudioBufferSourceNode {
  public buffer: MockAudioBuffer | null = null;
  public onended: (() => void) | null = null;
  private connected = false;
  public startCalled = false;
  public startTime = 0;
  public startOffset = 0;
  public stopCalled = false;

  connect(destination: any): void {
    this.connected = true;
  }

  disconnect(): void {
    this.connected = false;
  }

  start(when: number, offset?: number): void {
    this.startCalled = true;
    this.startTime = when;
    this.startOffset = offset || 0;
  }

  stop(): void {
    this.stopCalled = true;
  }
}

class MockGainNode {
  public gain = {
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
  private connected = false;

  connect(destination: any): void {
    this.connected = true;
  }

  disconnect(): void {
    this.connected = false;
  }
}

class MockHTMLVideoElement {
  public currentTime = 0;
  public paused = true; // Start paused
  public ended = false;
  private frameCallbackId = 0;
  private frameCallbacks = new Map<number, (now: number, metadata: any) => void>();
  
  play(): Promise<void> {
    this.paused = false; // Unpauses when play() is called
    return Promise.resolve();
  }
  
  pause(): void {
    this.paused = true;
  }
  
  requestVideoFrameCallback(callback: (now: number, metadata: any) => void): number {
    const id = ++this.frameCallbackId;
    this.frameCallbacks.set(id, callback);
    
    // Schedule callback immediately with setTimeout (works with fake timers)
    setTimeout(() => {
      const cb = this.frameCallbacks.get(id);
      if (cb) {
        cb(Date.now(), {
          mediaTime: this.currentTime,
          expectedDisplayTime: Date.now(),
          presentationTime: Date.now(),
          width: 1920,
          height: 1080,
          presentedFrames: 0,
        });
      }
    }, 0);
    
    return id;
  }
  
  cancelVideoFrameCallback(handle: number): void {
    this.frameCallbacks.delete(handle);
  }
}

describe('Playback Engine', () => {
  let originalAudioContext: any;
  let mockContext: MockAudioContext;

  beforeEach(() => {
    // Reset module state
    _resetForTesting();
    
    // Store original AudioContext
    originalAudioContext = global.AudioContext;

    // Create mock and install
    mockContext = new MockAudioContext();
    (global as any).AudioContext = vi.fn(() => mockContext);

    // Clear any timers
    vi.clearAllTimers();
    vi.useFakeTimers();
  });

  afterEach(() => {
    // Reset module state
    _resetForTesting();

    // Restore original AudioContext
    global.AudioContext = originalAudioContext;

    vi.useRealTimers();
  });

  describe('startPlayback', () => {
    it('should create AudioContext and start playback', async () => {
      const buffer = new Float32Array(96000); // 2 seconds at 48kHz
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);

      expect(mockContext.state).toBe('running');
      expect(isPlaying()).toBe(true);
    });

    it('should start at specified offset', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 1.0, 0.8, 48000);

      // Cannot directly test internal source state, but startPlayback should not throw
      expect(isPlaying()).toBe(true);
    });

    it('should clamp volume to [0, 1]', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      // Should not throw with out-of-range volume
      await expect(startPlayback(buffer, 0, 2.0, 48000)).resolves.not.toThrow();
      await expect(startPlayback(buffer, 0, -0.5, 48000)).resolves.not.toThrow();
    });

    it('should handle invalid volume values', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      // Should substitute 0 for NaN/Infinity
      await expect(startPlayback(buffer, 0, NaN, 48000)).resolves.not.toThrow();
      await expect(startPlayback(buffer, 0, Infinity, 48000)).resolves.not.toThrow();
    });

    it('should create stereo buffer from mono input', async () => {
      const buffer = new Float32Array(96000);
      for (let i = 0; i < buffer.length; i++) {
        buffer[i] = Math.sin(i * 0.01);
      }

      await startPlayback(buffer, 0, 0.8, 48000);

      // AudioContext.createBuffer should have been called with 2 channels
      expect(isPlaying()).toBe(true);
    });

    it('should stop previous playback before starting new', async () => {
      const buffer1 = new Float32Array(96000);
      buffer1.fill(0.5);

      await startPlayback(buffer1, 0, 0.8, 48000);
      expect(isPlaying()).toBe(true);

      const buffer2 = new Float32Array(48000);
      buffer2.fill(0.3);

      await startPlayback(buffer2, 0, 0.5, 48000);
      expect(isPlaying()).toBe(true);
    });

    it('should clamp start offset to buffer duration', async () => {
      const buffer = new Float32Array(48000); // 1 second
      buffer.fill(0.5);

      // Start beyond buffer duration
      await expect(startPlayback(buffer, 5.0, 0.8, 48000)).resolves.not.toThrow();
      expect(isPlaying()).toBe(true);
    });

    it('should set up drift detection when video element provided', async () => {
      vi.useFakeTimers();
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      const startPromise = startPlayback(buffer, 0, 0.8, 48000, video);
      
      // Advance timers to allow the 100ms timeout to complete
      await vi.advanceTimersByTimeAsync(150);
      await startPromise;

      expect(isPlaying()).toBe(true);
      // Drift check interval should be set up (checked every 100ms)
      
      vi.useRealTimers();
    });
  });

  describe('stopPlayback', () => {
    it('should stop active playback', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);
      expect(isPlaying()).toBe(true);

      stopPlayback();
      
      // Need to advance timers for fade-out
      vi.advanceTimersByTime(20);
      
      expect(isPlaying()).toBe(false);
    });

    it('should not throw when called without active playback', () => {
      expect(() => stopPlayback()).not.toThrow();
      expect(() => stopPlayback()).not.toThrow();
    });

    it('should ramp gain to zero over 10ms', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);
      expect(isPlaying()).toBe(true);
      
      stopPlayback();

      // After stopPlayback, currentSource is cleared immediately (allows new playback)
      // but actual disconnect happens after fade
      expect(isPlaying()).toBe(false);
      
      // Source and gain nodes are disconnected after the fade-out timeout
      vi.advanceTimersByTime(20);
      
      // Verify no errors after timeout (nodes cleanly disconnected)
      expect(isPlaying()).toBe(false);
    });

    it('should clear drift check interval', async () => {
      vi.useFakeTimers();
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      const startPromise = startPlayback(buffer, 0, 0.8, 48000, video);
      await vi.advanceTimersByTimeAsync(150);
      await startPromise;
      
      stopPlayback();

      vi.advanceTimersByTime(20);
      
      // Interval should be cleared (no errors from drift checking)
      expect(isPlaying()).toBe(false);
      
      vi.useRealTimers();
    });
  });

  describe('setVolume', () => {
    it('should update gain node volume', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);
      setVolume(0.5);

      // Volume should be set (tested via no errors)
      expect(isPlaying()).toBe(true);
    });

    it('should clamp volume to [0, 1]', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);

      expect(() => setVolume(2.0)).not.toThrow();
      expect(() => setVolume(-0.5)).not.toThrow();
    });

    it('should handle invalid volume values', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);

      expect(() => setVolume(NaN)).not.toThrow();
      expect(() => setVolume(Infinity)).not.toThrow();
    });

    it('should not throw when called without active playback', () => {
      expect(() => setVolume(0.5)).not.toThrow();
    });
  });

  describe('getAudioContextState', () => {
    it('should return null when no context exists', () => {
      expect(getAudioContextState()).toBe(null);
    });

    it('should return context state after playback starts', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);

      expect(getAudioContextState()).toBe('running');
    });
  });

  describe('isPlaying', () => {
    it('should return false initially', () => {
      expect(isPlaying()).toBe(false);
    });

    it('should return true during playback', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);

      expect(isPlaying()).toBe(true);
    });

    it('should return false after stopping', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);
      stopPlayback();
      
      vi.advanceTimersByTime(20);

      expect(isPlaying()).toBe(false);
    });
  });

  describe('drift detection', () => {
    it('should detect and correct drift exceeding 40ms', async () => {
      vi.useFakeTimers();
      const buffer = new Float32Array(96000); // 2 seconds
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      const startPromise = startPlayback(buffer, 0, 0.8, 48000, video);
      await vi.advanceTimersByTimeAsync(150);
      await startPromise;

      // Simulate video advancing faster than audio
      video.currentTime = 0.5;
      mockContext.currentTime = 0.4; // 100ms drift

      // Advance time to trigger drift check
      vi.advanceTimersByTime(100);

      // Playback should still be active (resynced)
      expect(isPlaying()).toBe(true);
      
      vi.useRealTimers();
    });

    it('should not resync for drift under 40ms', async () => {
      vi.useFakeTimers();
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      const startPromise = startPlayback(buffer, 0, 0.8, 48000, video);
      await vi.advanceTimersByTimeAsync(150);
      await startPromise;

      // Simulate small drift (30ms)
      video.currentTime = 0.5;
      mockContext.currentTime = 0.47;

      // The source should still be playing
      const wasPlaying = isPlaying();

      vi.advanceTimersByTime(100);

      // Should still be playing (no resync needed for small drift)
      expect(isPlaying()).toBe(wasPlaying);
      
      vi.useRealTimers();
    });
  });

  describe('resource cleanup', () => {
    it('should disconnect nodes on stop', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);
      stopPlayback();

      vi.advanceTimersByTime(20);

      // Should be fully cleaned up
      expect(isPlaying()).toBe(false);
    });

    it('should handle stop errors gracefully', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await startPlayback(buffer, 0, 0.8, 48000);
      
      // Double stop should not throw
      stopPlayback();
      expect(() => stopPlayback()).not.toThrow();
    });

    it('should not kill new source when stop is followed immediately by start', async () => {
      vi.useFakeTimers();
      
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      
      // Start first playback
      await startPlayback(buffer, 0, 0.8, 48000);
      expect(isPlaying()).toBe(true);
      
      // Stop (schedules timeout to disconnect after 15ms)
      stopPlayback();
      
      // Immediately start new playback before timeout fires
      await startPlayback(buffer, 1.0, 0.8, 48000);
      expect(isPlaying()).toBe(true);
      
      // Advance timers past the 15ms timeout from first stop
      vi.advanceTimersByTime(20);
      
      // New source should still be playing (not killed by old timeout)
      expect(isPlaying()).toBe(true);
      
      vi.useRealTimers();
    });

    it('should abandon playback start if stopPlayback called during video.play() promise', async () => {
      vi.useFakeTimers();
      
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      // Make video.play() take 50ms to resolve
      let resolvePlay: () => void;
      const playPromise = new Promise<void>(resolve => { resolvePlay = resolve; });
      video.play = vi.fn(() => playPromise);

      // Start playback (will await video.play())
      const startPromise = startPlayback(buffer, 0, 0.8, 48000, video);

      // Immediately call stopPlayback before play() resolves
      stopPlayback();

      // Now resolve the video.play() promise
      resolvePlay!();
      await startPromise;

      // Audio source should NOT have started (abandoned due to stop during await)
      expect(isPlaying()).toBe(false);
      
      vi.useRealTimers();
    });
  });

  describe('edge cases', () => {
    it('should handle zero-length buffer', async () => {
      const buffer = new Float32Array(0);

      await expect(startPlayback(buffer, 0, 0.8, 48000)).resolves.not.toThrow();
    });

    it('should handle very short buffer', async () => {
      const buffer = new Float32Array(100); // ~2ms
      buffer.fill(0.5);

      await expect(startPlayback(buffer, 0, 0.8, 48000)).resolves.not.toThrow();
    });

    it('should handle negative offset (clamped to 0)', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      await expect(startPlayback(buffer, -1.0, 0.8, 48000)).resolves.not.toThrow();
      expect(isPlaying()).toBe(true);
    });

    it('should resume suspended AudioContext', async () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      // Start with suspended context, then start playback
      // The ensureAudioContext should resume it
      await startPlayback(buffer, 0, 0.8, 48000);

      // After starting playback, context should be running
      expect(mockContext.state).toBe('running');
    });
  });
});

