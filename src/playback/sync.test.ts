// Feature: ghostreel-mvp
// Tests for audio/video synchronization timing functions

import { describe, it, expect } from 'vitest';
import {
  calculateStartOffset,
  calculateAudioPosition,
  calculateDrift,
  getAudioLatency,
  getMeasuredDelay,
  presentedVideoTime,
  heardPerfTimeOf,
  heardContextTimeAt,
  videoTimeAt,
  getOutputTimestampSafe,
  type AudioContextOutputTimestamp,
} from './sync';

describe('sync timing functions', () => {
  describe('heardPerfTimeOf', () => {
    it('converts context time to performance time', () => {
      const ts: AudioContextOutputTimestamp = {
        contextTime: 10.0,
        performanceTime: 5000,
      };
      
      // Audio at context time 10.5 will be heard at 5000 + (10.5 - 10.0) * 1000 = 5500ms
      const result = heardPerfTimeOf(10.5, ts);
      expect(result).toBeCloseTo(5500, 10);
    });

    it('handles past context times', () => {
      const ts: AudioContextOutputTimestamp = {
        contextTime: 10.0,
        performanceTime: 5000,
      };
      
      // Audio at context time 9.5 would have been heard at 5000 + (9.5 - 10.0) * 1000 = 4500ms
      const result = heardPerfTimeOf(9.5, ts);
      expect(result).toBeCloseTo(4500, 10);
    });

    it('handles zero offset', () => {
      const ts: AudioContextOutputTimestamp = {
        contextTime: 10.0,
        performanceTime: 5000,
      };
      
      const result = heardPerfTimeOf(10.0, ts);
      expect(result).toBeCloseTo(5000, 10);
    });
  });

  describe('heardContextTimeAt', () => {
    it('converts performance time to context time', () => {
      const ts: AudioContextOutputTimestamp = {
        contextTime: 10.0,
        performanceTime: 5000,
      };
      
      // At performance time 5500ms, we're hearing context time 10.0 + (5500 - 5000) / 1000 = 10.5
      const result = heardContextTimeAt(5500, ts);
      expect(result).toBeCloseTo(10.5, 10);
    });

    it('handles past performance times', () => {
      const ts: AudioContextOutputTimestamp = {
        contextTime: 10.0,
        performanceTime: 5000,
      };
      
      const result = heardContextTimeAt(4500, ts);
      expect(result).toBeCloseTo(9.5, 10);
    });

    it('round-trips with heardPerfTimeOf', () => {
      const ts: AudioContextOutputTimestamp = {
        contextTime: 10.0,
        performanceTime: 5000,
      };
      
      const contextTime = 12.5;
      const perfTime = heardPerfTimeOf(contextTime, ts);
      const roundTrip = heardContextTimeAt(perfTime, ts);
      
      expect(roundTrip).toBeCloseTo(contextTime, 10);
    });
  });

  describe('videoTimeAt', () => {
    it('calculates video time at performance time', () => {
      const frame = {
        mediaTime: 2.0,
        expectedDisplayTime: 5000,
      };
      
      // At performance time 5100ms, video time = 2.0 + (5100 - 5000) / 1000 = 2.1
      const result = videoTimeAt(5100, frame);
      expect(result).toBeCloseTo(2.1, 10);
    });

    it('handles past performance times', () => {
      const frame = {
        mediaTime: 2.0,
        expectedDisplayTime: 5000,
      };
      
      const result = videoTimeAt(4900, frame);
      expect(result).toBeCloseTo(1.9, 10);
    });

    it('handles zero offset', () => {
      const frame = {
        mediaTime: 2.0,
        expectedDisplayTime: 5000,
      };
      
      const result = videoTimeAt(5000, frame);
      expect(result).toBeCloseTo(2.0, 10);
    });
  });

  describe('getOutputTimestampSafe', () => {
    it('returns actual timestamp when valid', () => {
      const mockCtx = {
        getOutputTimestamp: () => ({
          contextTime: 10.0,
          performanceTime: 5000,
        }),
        baseLatency: 0.010,
        outputLatency: 0.040,
        currentTime: 10.5,
      } as unknown as AudioContext;
      
      const result = getOutputTimestampSafe(mockCtx, 5500);
      expect(result.contextTime).toBeCloseTo(10.0, 10);
      expect(result.performanceTime).toBeCloseTo(5000, 10);
    });

    it('falls back when getOutputTimestamp unavailable', () => {
      const mockCtx = {
        getOutputTimestamp: undefined,
        baseLatency: 0.010,
        outputLatency: 0.040,
        currentTime: 10.5,
      } as unknown as AudioContext;
      
      const result = getOutputTimestampSafe(mockCtx, 5500);
      expect(result.performanceTime).toBeCloseTo(5500, 10);
      // contextTime = currentTime - (baseLatency + outputLatency) = 10.5 - 0.05 = 10.45
      expect(result.contextTime).toBeCloseTo(10.45, 10);
    });

    it('falls back when performanceTime is zero', () => {
      const mockCtx = {
        getOutputTimestamp: () => ({
          contextTime: 10.0,
          performanceTime: 0,
        }),
        baseLatency: 0.010,
        outputLatency: 0.040,
        currentTime: 10.5,
      } as unknown as AudioContext;
      
      const result = getOutputTimestampSafe(mockCtx, 5500);
      expect(result.performanceTime).toBeCloseTo(5500, 10);
      expect(result.contextTime).toBeCloseTo(10.45, 10);
    });
  });
  describe('calculateStartOffset', () => {
    it('adds latency to video time', () => {
      const result = calculateStartOffset(2.0, 0.160);
      expect(result).toBeCloseTo(2.160, 10);
    });

    it('clamps negative results to zero', () => {
      const result = calculateStartOffset(0.0, 0.160);
      expect(result).toBeCloseTo(0.160, 10);
    });

    it('handles zero latency', () => {
      const result = calculateStartOffset(5.5, 0.0);
      expect(result).toBeCloseTo(5.5, 10);
    });
  });

  describe('calculateAudioPosition', () => {
    it('calculates position with latency compensation', () => {
      // Started at context time 10.0, offset 2.160, latency 0.160
      // Current context time 11.5
      // Elapsed = 1.5, position = 2.160 + 1.5 - 0.160 = 3.5
      const result = calculateAudioPosition(11.5, 10.0, 2.160, 0.160);
      expect(result).toBeCloseTo(3.5, 10);
    });

    it('handles zero latency', () => {
      const result = calculateAudioPosition(11.5, 10.0, 2.0, 0.0);
      expect(result).toBeCloseTo(3.5, 10);
    });

    it('handles zero elapsed time', () => {
      const result = calculateAudioPosition(10.0, 10.0, 2.160, 0.160);
      expect(result).toBeCloseTo(2.0, 10);
    });
  });

  describe('calculateDrift', () => {
    it('returns absolute difference', () => {
      expect(calculateDrift(2.0, 1.95)).toBeCloseTo(0.05, 10);
      expect(calculateDrift(1.95, 2.0)).toBeCloseTo(0.05, 10);
    });

    it('returns zero when in sync', () => {
      expect(calculateDrift(5.0, 5.0)).toBe(0);
    });

    it('handles large differences', () => {
      expect(calculateDrift(10.0, 1.0)).toBeCloseTo(9.0, 10);
    });
  });

  describe('getMeasuredDelay', () => {
    it('returns null if getOutputTimestamp is unavailable', () => {
      const mockCtx = {
        currentTime: 10.0,
        getOutputTimestamp: undefined,
      } as unknown as AudioContext;

      expect(getMeasuredDelay(mockCtx)).toBeNull();
    });

    it('returns null if performanceTime is zero or negative', () => {
      const mockCtx = {
        currentTime: 10.0,
        getOutputTimestamp: () => ({
          contextTime: 9.9,
          performanceTime: 0,
        }),
      } as unknown as AudioContext;

      expect(getMeasuredDelay(mockCtx)).toBeNull();
    });

    it('calculates measuredDelay correctly when valid', () => {
      const mockCtx = {
        currentTime: 10.0,
        getOutputTimestamp: () => ({
          contextTime: 9.85,
          performanceTime: 5000,
        }),
      } as unknown as AudioContext;

      // Mock performance.now()
      const originalNow = performance.now;
      performance.now = () => 5100;

      // measuredDelay = 10.0 - (9.85 + (5100 - 5000) / 1000)
      //               = 10.0 - (9.85 + 0.1) = 10.0 - 9.95 = 0.05
      const result = getMeasuredDelay(mockCtx);
      expect(result).toBeCloseTo(0.05, 10);

      performance.now = originalNow;
    });

    it('returns null if measured delay is negative', () => {
      const mockCtx = {
        currentTime: 10.0,
        getOutputTimestamp: () => ({
          contextTime: 10.5,
          performanceTime: 5000,
        }),
      } as unknown as AudioContext;

      const originalNow = performance.now;
      performance.now = () => 5100;

      const result = getMeasuredDelay(mockCtx);
      expect(result).toBeNull();

      performance.now = originalNow;
    });

    it('returns null if measured delay exceeds 0.5 seconds', () => {
      const mockCtx = {
        currentTime: 10.0,
        getOutputTimestamp: () => ({
          contextTime: 9.0,
          performanceTime: 5000,
        }),
      } as unknown as AudioContext;

      const originalNow = performance.now;
      performance.now = () => 5100;

      // measuredDelay = 10.0 - (9.0 + 0.1) = 0.9 > 0.5
      const result = getMeasuredDelay(mockCtx);
      expect(result).toBeNull();

      performance.now = originalNow;
    });
  });

  describe('getAudioLatency', () => {
    it('uses reported latency when measured delay is unavailable', () => {
      const mockCtx = {
        baseLatency: 0.005,
        outputLatency: 0.010,
        getOutputTimestamp: undefined,
      } as unknown as AudioContext;

      const result = getAudioLatency(mockCtx, 0);
      expect(result).toBeCloseTo(0.015, 10);
    });

    it('uses max of reported and measured delay', () => {
      const mockCtx = {
        baseLatency: 0.005,
        outputLatency: 0.010,
        currentTime: 10.0,
        getOutputTimestamp: () => ({
          contextTime: 9.90,
          performanceTime: 5000,
        }),
      } as unknown as AudioContext;

      const originalNow = performance.now;
      performance.now = () => 5050;

      // reported = 0.015, measured = 10.0 - (9.90 + 0.05) = 0.05
      // max = 0.05
      const result = getAudioLatency(mockCtx, 0);
      expect(result).toBeCloseTo(0.05, 10);

      performance.now = originalNow;
    });

    it('applies user offset (positive makes audio earlier)', () => {
      const mockCtx = {
        baseLatency: 0.010,
        outputLatency: 0.040,
        getOutputTimestamp: undefined,
      } as unknown as AudioContext;

      // reported = 0.050, userOffset = +20ms = +0.020 to latency
      const result = getAudioLatency(mockCtx, 20);
      expect(result).toBeCloseTo(0.070, 10);
    });

    it('applies negative user offset (makes audio later)', () => {
      const mockCtx = {
        baseLatency: 0.010,
        outputLatency: 0.040,
        getOutputTimestamp: undefined,
      } as unknown as AudioContext;

      // reported = 0.050, userOffset = -20ms = -0.020 from latency
      const result = getAudioLatency(mockCtx, -20);
      expect(result).toBeCloseTo(0.030, 10);
    });

    it('with offset +100ms, start offset is 0.1s larger than with offset 0', () => {
      const mockCtx = {
        baseLatency: 0.010,
        outputLatency: 0.040,
        getOutputTimestamp: undefined,
      } as unknown as AudioContext;

      const latencyWithOffset0 = getAudioLatency(mockCtx, 0);
      const latencyWithOffset100 = getAudioLatency(mockCtx, 100);
      
      // Start offset = videoTime + latency
      // With +100ms offset, latency is 0.1s larger
      expect(latencyWithOffset100 - latencyWithOffset0).toBeCloseTo(0.1, 10);
      
      // For example, at videoTime = 2.0s:
      const videoTime = 2.0;
      const offset0 = calculateStartOffset(videoTime, latencyWithOffset0);
      const offset100 = calculateStartOffset(videoTime, latencyWithOffset100);
      
      expect(offset100 - offset0).toBeCloseTo(0.1, 10);
    });

    it('handles undefined outputLatency', () => {
      const mockCtx = {
        baseLatency: 0.005,
        outputLatency: undefined,
        getOutputTimestamp: undefined,
      } as unknown as AudioContext;

      const result = getAudioLatency(mockCtx, 0);
      expect(result).toBeCloseTo(0.005, 10);
    });

    it('handles zero latencies', () => {
      const mockCtx = {
        baseLatency: 0.0,
        outputLatency: 0.0,
        getOutputTimestamp: undefined,
      } as unknown as AudioContext;

      const result = getAudioLatency(mockCtx, 0);
      expect(result).toBe(0);
    });
  });

  describe('presentedVideoTime', () => {
    it('returns fallback when lastCallbackTime is zero', () => {
      const result = presentedVideoTime(5000, 0, 0, 0, 2.5);
      expect(result).toBe(2.5);
    });

    it('returns fallback when callback is older than 200ms', () => {
      const result = presentedVideoTime(5250, 2.0, 5000, 5000, 2.5);
      expect(result).toBe(2.5);
    });

    it('calculates presented time from recent callback', () => {
      // Last callback at performance time 5000ms, media time 2.0s, expected display 5000ms
      // Current time 5100ms (100ms later)
      // Presented time = 2.0 + (5100 - 5000) / 1000 = 2.1s
      const result = presentedVideoTime(5100, 2.0, 5000, 5000, 2.5);
      expect(result).toBeCloseTo(2.1, 10);
    });

    it('handles callback received slightly after expected display', () => {
      // Callback received at 5010ms, media time 2.0s, expected display 5000ms
      // Current time 5050ms
      // Presented time = 2.0 + (5050 - 5000) / 1000 = 2.05s
      const result = presentedVideoTime(5050, 2.0, 5000, 5010, 2.5);
      expect(result).toBeCloseTo(2.05, 10);
    });

    it('handles zero media time', () => {
      const result = presentedVideoTime(5100, 0.0, 5000, 5000, 1.0);
      expect(result).toBeCloseTo(0.1, 10);
    });
  });
});
