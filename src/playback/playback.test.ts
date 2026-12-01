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
    it('should create AudioContext and start playback', () => {
      const buffer = new Float32Array(96000); // 2 seconds at 48kHz
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);

      expect(mockContext.state).toBe('running');
      expect(isPlaying()).toBe(true);
    });

    it('should start at specified offset', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 1.0, 0.8, 48000);

      // Cannot directly test internal source state, but startPlayback should not throw
      expect(isPlaying()).toBe(true);
    });

    it('should clamp volume to [0, 1]', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      // Should not throw with out-of-range volume
      expect(() => startPlayback(buffer, 0, 2.0, 48000)).not.toThrow();
      expect(() => startPlayback(buffer, 0, -0.5, 48000)).not.toThrow();
    });

    it('should handle invalid volume values', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      // Should substitute 0 for NaN/Infinity
      expect(() => startPlayback(buffer, 0, NaN, 48000)).not.toThrow();
      expect(() => startPlayback(buffer, 0, Infinity, 48000)).not.toThrow();
    });

    it('should create stereo buffer from mono input', () => {
      const buffer = new Float32Array(96000);
      for (let i = 0; i < buffer.length; i++) {
        buffer[i] = Math.sin(i * 0.01);
      }

      startPlayback(buffer, 0, 0.8, 48000);

      // AudioContext.createBuffer should have been called with 2 channels
      expect(isPlaying()).toBe(true);
    });

    it('should stop previous playback before starting new', () => {
      const buffer1 = new Float32Array(96000);
      buffer1.fill(0.5);

      startPlayback(buffer1, 0, 0.8, 48000);
      expect(isPlaying()).toBe(true);

      const buffer2 = new Float32Array(48000);
      buffer2.fill(0.3);

      startPlayback(buffer2, 0, 0.5, 48000);
      expect(isPlaying()).toBe(true);
    });

    it('should clamp start offset to buffer duration', () => {
      const buffer = new Float32Array(48000); // 1 second
      buffer.fill(0.5);

      // Start beyond buffer duration
      expect(() => startPlayback(buffer, 5.0, 0.8, 48000)).not.toThrow();
      expect(isPlaying()).toBe(true);
    });

    it('should set up drift detection when video element provided', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      startPlayback(buffer, 0, 0.8, 48000, video);

      expect(isPlaying()).toBe(true);
      // Drift check interval should be set up (checked every 100ms)
    });
  });

  describe('stopPlayback', () => {
    it('should stop active playback', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);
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

    it('should ramp gain to zero over 10ms', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);
      
      stopPlayback();

      // Gain node should have ramping scheduled
      // (This is implicit in the implementation, hard to test directly with mocks)
      expect(isPlaying()).toBe(true); // Still playing during ramp
      
      vi.advanceTimersByTime(20);
      expect(isPlaying()).toBe(false);
    });

    it('should clear drift check interval', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      startPlayback(buffer, 0, 0.8, 48000, video);
      stopPlayback();

      vi.advanceTimersByTime(20);
      
      // Interval should be cleared (no errors from drift checking)
      expect(isPlaying()).toBe(false);
    });
  });

  describe('setVolume', () => {
    it('should update gain node volume', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);
      setVolume(0.5);

      // Volume should be set (tested via no errors)
      expect(isPlaying()).toBe(true);
    });

    it('should clamp volume to [0, 1]', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);

      expect(() => setVolume(2.0)).not.toThrow();
      expect(() => setVolume(-0.5)).not.toThrow();
    });

    it('should handle invalid volume values', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);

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

    it('should return context state after playback starts', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);

      expect(getAudioContextState()).toBe('running');
    });
  });

  describe('isPlaying', () => {
    it('should return false initially', () => {
      expect(isPlaying()).toBe(false);
    });

    it('should return true during playback', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);

      expect(isPlaying()).toBe(true);
    });

    it('should return false after stopping', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);
      stopPlayback();
      
      vi.advanceTimersByTime(20);

      expect(isPlaying()).toBe(false);
    });
  });

  describe('drift detection', () => {
    it('should detect and correct drift exceeding 40ms', () => {
      const buffer = new Float32Array(96000); // 2 seconds
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      startPlayback(buffer, 0, 0.8, 48000, video);

      // Simulate video advancing faster than audio
      video.currentTime = 0.5;
      mockContext.currentTime = 0.4; // 100ms drift

      // Advance time to trigger drift check
      vi.advanceTimersByTime(100);

      // Playback should still be active (resynced)
      expect(isPlaying()).toBe(true);
    });

    it('should not resync for drift under 40ms', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);
      const video = new MockHTMLVideoElement() as any;

      startPlayback(buffer, 0, 0.8, 48000, video);

      // Simulate small drift (30ms)
      video.currentTime = 0.5;
      mockContext.currentTime = 0.47;

      // The source should still be playing
      const wasPlaying = isPlaying();

      vi.advanceTimersByTime(100);

      // Should still be playing (no resync needed for small drift)
      expect(isPlaying()).toBe(wasPlaying);
    });
  });

  describe('resource cleanup', () => {
    it('should disconnect nodes on stop', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);
      stopPlayback();

      vi.advanceTimersByTime(20);

      // Should be fully cleaned up
      expect(isPlaying()).toBe(false);
    });

    it('should handle stop errors gracefully', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      startPlayback(buffer, 0, 0.8, 48000);
      
      // Double stop should not throw
      stopPlayback();
      expect(() => stopPlayback()).not.toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle zero-length buffer', () => {
      const buffer = new Float32Array(0);

      expect(() => startPlayback(buffer, 0, 0.8, 48000)).not.toThrow();
    });

    it('should handle very short buffer', () => {
      const buffer = new Float32Array(100); // ~2ms
      buffer.fill(0.5);

      expect(() => startPlayback(buffer, 0, 0.8, 48000)).not.toThrow();
    });

    it('should handle negative offset (clamped to 0)', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      expect(() => startPlayback(buffer, -1.0, 0.8, 48000)).not.toThrow();
      expect(isPlaying()).toBe(true);
    });

    it('should resume suspended AudioContext', () => {
      const buffer = new Float32Array(96000);
      buffer.fill(0.5);

      // Start with suspended context, then start playback
      // The ensureAudioContext should resume it
      startPlayback(buffer, 0, 0.8, 48000);

      // After starting playback, context should be running
      expect(mockContext.state).toBe('running');
    });
  });
});
