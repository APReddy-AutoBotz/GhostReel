// Tests for WAV encoding and parsing

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { encodeWAV, parseWavHeader, decodeWav } from './wav';

describe('WAV encoding and parsing', () => {
  // Feature: ghostreel-mvp, Property: WAV Encode-Parse Round Trip
  it('encodeWAV then parseWavHeader reports correct format and duration', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random mono audio buffer
        fc.record({
          sampleCount: fc.integer({ min: 1, max: 48000 * 60 }), // Up to 60 seconds at 48kHz
          samples: fc.float({ min: -1, max: 1, noNaN: true }),
        }),
        async ({ sampleCount, samples }) => {
          // Create buffer with repeated sample value for simplicity
          const buffer = new Float32Array(sampleCount);
          buffer.fill(samples);
          
          // Encode to WAV
          const blob = encodeWAV(buffer, 48000);
          
          // Parse header (need to convert Blob to ArrayBuffer)
          const arrayBuffer = await blob.arrayBuffer();
          const headerInfo = parseWavHeader(arrayBuffer);
          
          // Verify format
          expect(headerInfo.sampleRate).toBe(48000);
          expect(headerInfo.channelCount).toBe(2);
          expect(headerInfo.bitDepth).toBe(24);
          
          // Verify duration (within floating point tolerance)
          const expectedDuration = sampleCount / 48000;
          expect(Math.abs(headerInfo.durationSeconds - expectedDuration)).toBeLessThan(1e-6);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: ghostreel-mvp, Property: WAV Encode-Parse Round Trip (with decode verification)
  it('encodeWAV then decode returns samples within 24-bit quantization tolerance', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate random audio samples
        fc.array(fc.float({ min: -1, max: 1, noNaN: true }), { minLength: 100, maxLength: 4800 }),
        async (sampleArray) => {
          const samples = new Float32Array(sampleArray);
          
          // Encode to WAV
          const blob = encodeWAV(samples, 48000);
          const arrayBuffer = await blob.arrayBuffer();
          
          // Parse header
          const headerInfo = parseWavHeader(arrayBuffer);
          
          // Verify header info
          expect(headerInfo.sampleRate).toBe(48000);
          expect(headerInfo.channelCount).toBe(2);
          expect(headerInfo.bitDepth).toBe(24);
          
          // Decode the data manually to verify sample values
          const view = new DataView(arrayBuffer);
          
          // Skip to data chunk (44 bytes for standard WAV header)
          let offset = 0;
          
          // Find data chunk
          while (offset < arrayBuffer.byteLength - 8) {
            const chunkId = String.fromCharCode(
              view.getUint8(offset),
              view.getUint8(offset + 1),
              view.getUint8(offset + 2),
              view.getUint8(offset + 3)
            );
            offset += 4;
            const chunkSize = view.getUint32(offset, true);
            offset += 4;
            
            if (chunkId === 'data') {
              // Read and verify samples
              for (let i = 0; i < samples.length; i++) {
                // Read left channel (24-bit little-endian)
                const byte0 = view.getUint8(offset);
                const byte1 = view.getUint8(offset + 1);
                const byte2 = view.getUint8(offset + 2);
                offset += 3;
                
                // Read right channel (should be identical)
                const byte0r = view.getUint8(offset);
                const byte1r = view.getUint8(offset + 1);
                const byte2r = view.getUint8(offset + 2);
                offset += 3;
                
                // Convert 24-bit to signed integer
                let int24 = (byte2 << 16) | (byte1 << 8) | byte0;
                // Handle sign extension for negative values
                if (int24 & 0x800000) {
                  int24 |= ~0xFFFFFF; // Sign extend
                }
                
                // Convert to float
                const decoded = int24 / 0x7FFFFF;
                
                // Verify within quantization tolerance (24-bit resolution)
                // Tolerance is 1 / (2^23) ≈ 1.19e-7
                const tolerance = 1.5 / 0x7FFFFF;
                expect(Math.abs(decoded - samples[i])).toBeLessThan(tolerance);
                
                // Verify both channels are identical
                expect(byte0r).toBe(byte0);
                expect(byte1r).toBe(byte1);
                expect(byte2r).toBe(byte2);
              }
              break;
            } else {
              offset += chunkSize;
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('encodes a simple sine wave correctly', () => {
    // Create a simple test signal (10 samples)
    const samples = new Float32Array([
      0.0, 0.5, 1.0, 0.5, 0.0, -0.5, -1.0, -0.5, 0.0, 0.5
    ]);
    
    const blob = encodeWAV(samples, 48000);
    
    // Verify blob type and size
    expect(blob.type).toBe('audio/wav');
    
    // Size should be: 44-byte header + (10 samples * 2 channels * 3 bytes) = 44 + 60 = 104 bytes
    expect(blob.size).toBe(104);
  });

  it('handles edge case values correctly', async () => {
    // Test edge cases: -1, 0, 1, and values beyond range
    const samples = new Float32Array([-1.0, -0.5, 0.0, 0.5, 1.0]);
    
    const blob = encodeWAV(samples, 48000);
    const arrayBuffer = await blob.arrayBuffer();
    const headerInfo = parseWavHeader(arrayBuffer);
    
    expect(headerInfo.sampleRate).toBe(48000);
    expect(headerInfo.channelCount).toBe(2);
    expect(headerInfo.bitDepth).toBe(24);
    expect(headerInfo.durationSeconds).toBeCloseTo(5 / 48000, 10);
  });

  it('parseWavHeader throws on invalid data', () => {
    // Create invalid data (not a WAV file)
    const invalidData = new ArrayBuffer(100);
    const view = new DataView(invalidData);
    
    // Write "JUNK" instead of "RIFF"
    view.setUint8(0, 'J'.charCodeAt(0));
    view.setUint8(1, 'U'.charCodeAt(0));
    view.setUint8(2, 'N'.charCodeAt(0));
    view.setUint8(3, 'K'.charCodeAt(0));
    
    expect(() => parseWavHeader(invalidData)).toThrow('Invalid WAV file');
  });

  it('handles zero-length buffer', () => {
    const samples = new Float32Array(0);
    const blob = encodeWAV(samples, 48000);
    
    // Header only: 44 bytes
    expect(blob.size).toBe(44);
  });

  it('decodeWav round-trips with encodeWAV within 24-bit precision', async () => {
    // Create test samples with various values
    const originalSamples = new Float32Array([
      0.0, 0.1, 0.5, 0.9, 1.0, -0.1, -0.5, -0.9, -1.0
    ]);
    
    // Encode to WAV
    const blob = encodeWAV(originalSamples, 48000);
    const arrayBuffer = await blob.arrayBuffer();
    
    // Decode the WAV
    const decoded = decodeWav(arrayBuffer);
    
    // Check sample rate matches
    expect(decoded.sampleRate).toBe(48000);
    
    // Check length matches
    expect(decoded.samples.length).toBe(originalSamples.length);
    
    // Check samples match within 24-bit quantization tolerance
    // 24-bit precision: 1 / (2^23) ≈ 1.19e-7
    const tolerance = 1 / 8388608;
    
    for (let i = 0; i < originalSamples.length; i++) {
      expect(Math.abs(decoded.samples[i] - originalSamples[i])).toBeLessThanOrEqual(tolerance);
    }
  });
});
