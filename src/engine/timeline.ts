// Timeline conversion functions
// At 24 fps and 48 kHz: 1 frame = 2000 samples

export function frameToSample(frame: number): number {
  return frame * 2000;
}

export function sampleToFrame(sample: number): number {
  return Math.floor(sample / 2000);
}

export function frameToTime(frame: number): number {
  return frame / 24.0; // start of frame
}

export function frameSeekTime(frame: number): number {
  return (frame + 0.5) / 24.0; // middle of frame, for video seeks only
}

export function timeToFrame(time: number): number {
  return Math.floor(time * 24.0 + 1e-6); // epsilon for float precision
}
