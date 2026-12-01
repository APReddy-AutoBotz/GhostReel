import type { Cue } from '../types';
import { curveXToSample, sampleToCurveX } from './curves';

export interface StripViewport {
  canvasWidth: number;
  centerTime: number;
  pixelsPerSecond: number;
}

export function createViewport(canvasWidth: number, videoTime: number): StripViewport {
  return {
    canvasWidth,
    centerTime: videoTime,
    pixelsPerSecond: canvasWidth / 6, // 6 seconds visible
  };
}

export function pointerToCanvas(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  canvas: HTMLCanvasElement
): { x: number; y: number } {
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

export function timeToCurveX(time: number, cue: Cue, sampleRate: number): number {
  const sample = time * sampleRate;
  return sampleToCurveX(sample, cue);
}

export function curveXToTime(curveX: number, cue: Cue, sampleRate: number): number {
  const sample = curveXToSample(curveX, cue);
  return sample / sampleRate;
}

// Convert time to canvas x coordinate
export function timeToX(time: number, viewport: StripViewport): number {
  return (time - viewport.centerTime) * viewport.pixelsPerSecond + viewport.canvasWidth / 2;
}

// Convert canvas x coordinate to time
export function xToTime(x: number, viewport: StripViewport): number {
  return (x - viewport.canvasWidth / 2) / viewport.pixelsPerSecond + viewport.centerTime;
}

// Pitch value <-> pixel mappings
export function pitchValueToPixel(value: number, stripY: number, stripHeight: number): number {
  // value in [0, 1], bottom of strip is 0, top is 1
  return stripY + stripHeight - (value * stripHeight * 0.8) - (stripHeight * 0.1);
}

export function pixelToPitchValue(pixelY: number, stripY: number, stripHeight: number): number {
  const relativeY = pixelY - stripY;
  const normalizedY = 1 - ((relativeY - stripHeight * 0.1) / (stripHeight * 0.8));
  return Math.max(0, Math.min(1, normalizedY));
}

// Intensity value <-> pixel mappings (same as pitch)
export function intensityValueToPixel(value: number, stripY: number, stripHeight: number): number {
  return stripY + stripHeight - (value * stripHeight * 0.8) - (stripHeight * 0.1);
}

export function pixelToIntensityValue(pixelY: number, stripY: number, stripHeight: number): number {
  const relativeY = pixelY - stripY;
  const normalizedY = 1 - ((relativeY - stripHeight * 0.1) / (stripHeight * 0.8));
  return Math.max(0, Math.min(1, normalizedY));
}

// Waveform value <-> pixel mappings (-1 to +1 range)
export function waveformValueToPixel(value: number, stripY: number, stripHeight: number): number {
  // value in [-1, 1], center is 0
  return stripY + stripHeight / 2 - (value * stripHeight * 0.4);
}

export function pixelToWaveformValue(pixelY: number, stripY: number, stripHeight: number): number {
  const relativeY = pixelY - stripY;
  const value = -(relativeY - stripHeight / 2) / (stripHeight * 0.4);
  return Math.max(-1, Math.min(1, value));
}
