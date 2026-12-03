// Pure WAV encoding and parsing (Web Audio-agnostic, testable in Node)

/**
 * Encodes a mono Float32Array to stereo 24-bit PCM WAV file.
 * Both channels carry the same signal.
 * 
 * @param samples Mono audio samples (Float32Array with values in [-1, 1])
 * @param sampleRate Sample rate in Hz (typically 48000)
 * @returns Blob containing WAV file with MIME type 'audio/wav'
 */
export function encodeWAV(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 2; // Stereo
  const bitsPerSample = 24;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = samples.length * blockAlign;
  const fileSize = 44 + dataSize; // 44-byte header + data
  
  // Create buffer for entire WAV file
  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);
  
  // Write WAV header
  let offset = 0;
  
  // "RIFF" chunk descriptor
  writeString(view, offset, 'RIFF'); offset += 4;
  view.setUint32(offset, fileSize - 8, true); offset += 4; // File size minus 8
  writeString(view, offset, 'WAVE'); offset += 4;
  
  // "fmt " sub-chunk
  writeString(view, offset, 'fmt '); offset += 4;
  view.setUint32(offset, 16, true); offset += 4; // Subchunk size (16 for PCM)
  view.setUint16(offset, 1, true); offset += 2; // Audio format (1 = PCM)
  view.setUint16(offset, numChannels, true); offset += 2; // Number of channels
  view.setUint32(offset, sampleRate, true); offset += 4; // Sample rate
  view.setUint32(offset, sampleRate * blockAlign, true); offset += 4; // Byte rate
  view.setUint16(offset, blockAlign, true); offset += 2; // Block align
  view.setUint16(offset, bitsPerSample, true); offset += 2; // Bits per sample
  
  // "data" sub-chunk
  writeString(view, offset, 'data'); offset += 4;
  view.setUint32(offset, dataSize, true); offset += 4; // Data size
  
  // Write audio data: stereo 24-bit PCM (little-endian)
  for (let i = 0; i < samples.length; i++) {
    // Clamp and convert float to 24-bit signed integer
    const floatSample = Math.max(-1, Math.min(1, samples[i]));
    const int24 = Math.round(floatSample * 0x7FFFFF); // Max 24-bit signed: 8388607
    
    // Write same sample to both channels (stereo)
    write24BitSample(view, offset, int24); offset += 3;
    write24BitSample(view, offset, int24); offset += 3;
  }
  
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Writes a string to a DataView at the specified offset.
 */
function writeString(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Writes a 24-bit signed integer to a DataView at the specified offset (little-endian).
 */
function write24BitSample(view: DataView, offset: number, value: number): void {
  // Handle negative values using two's complement
  const unsigned = value < 0 ? (1 << 24) + value : value;
  
  view.setUint8(offset, unsigned & 0xFF);         // LSB
  view.setUint8(offset + 1, (unsigned >> 8) & 0xFF);  // Middle byte
  view.setUint8(offset + 2, (unsigned >> 16) & 0xFF); // MSB
}

/**
 * Decoded WAV audio data.
 */
export interface DecodedWav {
  samples: Float32Array; // Channel 0 (mono)
  sampleRate: number;
}

/**
 * Decodes a WAV file to Float32Array samples.
 * Reads 16-bit or 24-bit PCM directly without resampling.
 * Returns channel 0 only.
 * 
 * @param data ArrayBuffer containing WAV file data
 * @returns Decoded audio data with sample rate
 * @throws Error if the file is not a valid WAV file or format is unsupported
 */
export function decodeWav(data: ArrayBuffer): DecodedWav {
  const view = new DataView(data);
  let offset = 0;
  
  // Verify "RIFF" chunk descriptor
  const riffId = readString(view, offset, 4); offset += 4;
  if (riffId !== 'RIFF') {
    throw new Error(`Invalid WAV file: expected RIFF, got ${riffId}`);
  }
  
  view.getUint32(offset, true); offset += 4; // File size (not needed)
  
  const waveId = readString(view, offset, 4); offset += 4;
  if (waveId !== 'WAVE') {
    throw new Error(`Invalid WAV file: expected WAVE, got ${waveId}`);
  }
  
  // Parse format and data chunks
  let sampleRate = 0;
  let channelCount = 0;
  let bitDepth = 0;
  let dataOffset = 0;
  let dataSize = 0;
  
  while (offset < data.byteLength) {
    const chunkId = readString(view, offset, 4); offset += 4;
    const chunkSize = view.getUint32(offset, true); offset += 4;
    
    if (chunkId === 'fmt ') {
      const audioFormat = view.getUint16(offset, true);
      if (audioFormat !== 1) {
        throw new Error(`Unsupported audio format: ${audioFormat} (only PCM is supported)`);
      }
      
      channelCount = view.getUint16(offset + 2, true);
      sampleRate = view.getUint32(offset + 4, true);
      bitDepth = view.getUint16(offset + 14, true);
      
      if (bitDepth !== 16 && bitDepth !== 24) {
        throw new Error(`Unsupported bit depth: ${bitDepth} (only 16 and 24 are supported)`);
      }
      
      offset += chunkSize;
    } else if (chunkId === 'data') {
      dataOffset = offset;
      dataSize = chunkSize;
      break;
    } else {
      // Skip unknown chunks
      offset += chunkSize;
    }
  }
  
  if (dataSize === 0) {
    throw new Error('Invalid WAV file: data chunk not found');
  }
  
  // Decode audio data: extract channel 0 only
  const bytesPerSample = bitDepth / 8;
  const totalFrames = dataSize / (channelCount * bytesPerSample);
  const samples = new Float32Array(totalFrames);
  
  offset = dataOffset;
  
  if (bitDepth === 16) {
    // 16-bit signed PCM
    for (let i = 0; i < totalFrames; i++) {
      const int16 = view.getInt16(offset, true);
      samples[i] = int16 / 32768.0; // Convert to [-1, 1]
      offset += channelCount * 2; // Skip all channels
    }
  } else {
    // 24-bit signed PCM
    for (let i = 0; i < totalFrames; i++) {
      const int24 = read24BitSample(view, offset);
      samples[i] = int24 / 8388608.0; // Convert to [-1, 1] (2^23)
      offset += channelCount * 3; // Skip all channels
    }
  }
  
  return {
    samples,
    sampleRate,
  };
}

/**
 * Reads a 24-bit signed integer from a DataView at the specified offset (little-endian).
 */
function read24BitSample(view: DataView, offset: number): number {
  const lsb = view.getUint8(offset);
  const mid = view.getUint8(offset + 1);
  const msb = view.getUint8(offset + 2);
  
  // Combine bytes
  const unsigned = lsb | (mid << 8) | (msb << 16);
  
  // Convert to signed using two's complement
  if (unsigned & 0x800000) {
    // Negative number
    return unsigned - 0x1000000;
  } else {
    return unsigned;
  }
}

/**
 * Parsed WAV header information.
 */
export interface WavHeaderInfo {
  sampleRate: number;
  channelCount: number;
  bitDepth: number;
  durationSeconds: number;
}

/**
 * Parses a WAV file header to extract metadata.
 * 
 * @param data ArrayBuffer containing WAV file data
 * @returns Parsed header information
 * @throws Error if the file is not a valid WAV file
 */
export function parseWavHeader(data: ArrayBuffer): WavHeaderInfo {
  const view = new DataView(data);
  let offset = 0;
  
  // Verify "RIFF" chunk descriptor
  const riffId = readString(view, offset, 4); offset += 4;
  if (riffId !== 'RIFF') {
    throw new Error(`Invalid WAV file: expected RIFF, got ${riffId}`);
  }
  
  view.getUint32(offset, true); offset += 4; // File size (not needed for parsing)
  
  const waveId = readString(view, offset, 4); offset += 4;
  if (waveId !== 'WAVE') {
    throw new Error(`Invalid WAV file: expected WAVE, got ${waveId}`);
  }
  
  // Find "fmt " sub-chunk
  let fmtFound = false;
  let sampleRate = 0;
  let channelCount = 0;
  let bitDepth = 0;
  let dataSize = 0;
  
  while (offset < data.byteLength) {
    const chunkId = readString(view, offset, 4); offset += 4;
    const chunkSize = view.getUint32(offset, true); offset += 4;
    
    if (chunkId === 'fmt ') {
      fmtFound = true;
      
      const audioFormat = view.getUint16(offset, true); offset += 2;
      if (audioFormat !== 1) {
        throw new Error(`Unsupported audio format: ${audioFormat} (only PCM is supported)`);
      }
      
      channelCount = view.getUint16(offset, true); offset += 2;
      sampleRate = view.getUint32(offset, true); offset += 4;
      view.getUint32(offset, true); offset += 4; // Byte rate (not needed)
      view.getUint16(offset, true); offset += 2; // Block align (not needed)
      bitDepth = view.getUint16(offset, true); offset += 2;
      
      // Skip any extra format bytes
      offset += chunkSize - 16;
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      // Don't need to read the data, just skip it
      break;
    } else {
      // Skip unknown chunks
      offset += chunkSize;
    }
  }
  
  if (!fmtFound) {
    throw new Error('Invalid WAV file: fmt chunk not found');
  }
  
  if (dataSize === 0) {
    throw new Error('Invalid WAV file: data chunk not found');
  }
  
  // Calculate duration
  const bytesPerSample = bitDepth / 8;
  const totalSamples = dataSize / (channelCount * bytesPerSample);
  const durationSeconds = totalSamples / sampleRate;
  
  return {
    sampleRate,
    channelCount,
    bitDepth,
    durationSeconds,
  };
}

/**
 * Reads a string from a DataView at the specified offset.
 */
function readString(view: DataView, offset: number, length: number): string {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += String.fromCharCode(view.getUint8(offset + i));
  }
  return result;
}
