// Feature: ghostreel-mvp
// Tests for audio/video synchronization timing functions

import { describe, it, expect } from 'vitest';
import {
  calculateStartOffset,
  calculateAudioPosition,
  calculateDrift,
  getAudioLatency,
} from './sync';

describe('sync timing functions', () => {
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

  describe('getAudioLatency', () => {
    it('sums baseLatency and outputLatency', () => {
      const mockCtx = {
        baseLatency: 0.005,
        outputLatency: 0.010,
      } as AudioContext;

      const result = getAudioLatency(mockCtx);
      expect(result).toBeCloseTo(0.015, 10);
    });

    it('handles undefined outputLatency', () => {
      const mockCtx = {
        baseLatency: 0.005,
        outputLatency: undefined,
      } as unknown as AudioContext;

      const result = getAudioLatency(mockCtx);
      expect(result).toBeCloseTo(0.005, 10);
    });

    it('handles zero latencies', () => {
      const mockCtx = {
        baseLatency: 0.0,
        outputLatency: 0.0,
      } as AudioContext;

      const result = getAudioLatency(mockCtx);
      expect(result).toBe(0);
    });
  });
});
