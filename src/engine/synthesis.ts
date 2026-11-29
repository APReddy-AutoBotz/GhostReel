// Pure synthesis engine (Web Audio-agnostic, testable in Node)

import type { Cue, Curve, Layer, Scene, RenderResult } from '../types';
import { evaluateCurve, sampleToCurveX } from './curves';
import { frameToSample } from './timeline';

/**
 * Clamps a value to the range [min, max]
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Checks if a number is valid (not NaN, not Infinity)
 */
function isValidNumber(value: number): boolean {
  return Number.isFinite(value);
}

/**
 * Prepares a wavetable from a waveform curve.
 * Returns a 2048-sample lookup table with DC offset removed and normalized peak to ±1.
 */
function prepareWavetable(curve: Curve): Float32Array {
  const table = new Float32Array(2048);
  
  // Sample the curve at 2048 points
  for (let i = 0; i < 2048; i++) {
    table[i] = evaluateCurve(curve, i / 2048);
  }
  
  // Remove DC offset
  let sum = 0;
  for (let i = 0; i < 2048; i++) {
    sum += table[i];
  }
  const mean = sum / 2048;
  for (let i = 0; i < 2048; i++) {
    table[i] -= mean;
  }
  
  // Normalize peak to ±1
  let peak = 0;
  for (let i = 0; i < 2048; i++) {
    const abs = Math.abs(table[i]);
    if (abs > peak) peak = abs;
  }
  if (peak > 0) {
    for (let i = 0; i < 2048; i++) {
      table[i] /= peak;
    }
  }
  
  return table;
}

/**
 * Builds band-limited wavetables for different octave ranges.
 * Returns an array of wavetables indexed by octave (0-10).
 * Each table contains only harmonics below Nyquist for that octave's top frequency.
 * 
 * For the MVP, we use a simplified approach:
 * - Single wavetable for all frequencies in the supported range (20 Hz - 2 kHz)
 * - If aliasing becomes audible, we can implement full per-octave band-limiting
 */
function buildBandLimitedTables(baseTable: Float32Array, _sampleRate: number): Float32Array[] {
  // For MVP: return single table for all frequencies
  // This covers the design's supported range (20 Hz - 2 kHz at 48 kHz)
  // which is well below the Nyquist frequency (24 kHz)
  return [baseTable];
}

/**
 * Selects the appropriate band-limited wavetable based on frequency.
 * For MVP, always returns index 0 (single table).
 */
function selectWavetableIndex(_frequency: number, _tables: Float32Array[]): number {
  return 0; // MVP: single table for all frequencies
}

/**
 * Optimized curve evaluator that maintains forward-moving segment index.
 * This avoids linear search per sample for performance.
 */
class CurveWalker {
  private curve: Curve;
  private segmentIndex: number = 0;
  
  constructor(curve: Curve) {
    this.curve = curve;
  }
  
  /**
   * Evaluates the curve at x, maintaining forward-moving segment position.
   * Assumes x values are monotonically increasing (which they are in renderCue).
   */
  evaluate(x: number): number {
    const { points } = this.curve;
    
    // Handle edge cases
    if (points.length === 0) return 0;
    if (points.length === 1) return points[0].y;
    if (x <= points[0].x) return points[0].y;
    if (x >= points[points.length - 1].x) return points[points.length - 1].y;
    
    // Find the segment containing x, starting from current position
    // This is O(1) amortized because we only move forward
    while (this.segmentIndex < points.length - 1) {
      const p0 = points[this.segmentIndex];
      const p1 = points[this.segmentIndex + 1];
      
      if (x >= p0.x && x <= p1.x) {
        // Found the segment
        const dx = p1.x - p0.x;
        if (dx === 0) return p1.y; // Handle duplicate x values
        
        const t = (x - p0.x) / dx;
        return p0.y + t * (p1.y - p0.y);
      }
      
      // Move to next segment if x is beyond current segment
      if (x > p1.x) {
        this.segmentIndex++;
      } else {
        break;
      }
    }
    
    // Fallback (should not reach here in normal operation)
    return points[points.length - 1].y;
  }
  
  /**
   * Resets the walker to the beginning of the curve.
   */
  reset(): void {
    this.segmentIndex = 0;
  }
}

/**
 * Calculates the gain (amplitude) for a cue at a specific sample position.
 * This includes:
 * - Intensity curve evaluation
 * - Recipe gain range mapping
 * - Cue boundary fades (5ms fade-in, 20ms fade-out)
 * 
 * This is a pure function extracted for testing.
 * Layer level is NOT applied here.
 */
export function cueGainAtSample(cue: Cue, sample: number, sampleRate: number): number {
  const startSample = frameToSample(cue.startFrame);
  const endSample = frameToSample(cue.endFrame);
  
  // Outside cue boundaries
  if (sample < startSample || sample >= endSample) {
    return 0;
  }
  
  // Evaluate intensity curve
  const x = sampleToCurveX(sample, cue);
  const intensityY = clamp(evaluateCurve(cue.intensity, x), 0, 1);
  
  // Map to gain range
  const [minGain, maxGain] = cue.recipeSettings.gainRange;
  let gain = isValidNumber(minGain) && isValidNumber(maxGain)
    ? minGain + intensityY * (maxGain - minGain)
    : 0;
  
  if (!isValidNumber(gain)) {
    gain = 0;
  } else {
    gain = clamp(gain, 0, 1);
  }
  
  // Apply cue boundary fades
  const fadeInSamples = Math.floor(0.005 * sampleRate); // 5ms
  const fadeOutSamples = Math.floor(0.020 * sampleRate); // 20ms
  
  const offset = sample - startSample;
  if (offset < fadeInSamples) {
    gain *= offset / fadeInSamples;
  }
  
  const remaining = endSample - sample;
  if (remaining < fadeOutSamples) {
    gain *= remaining / fadeOutSamples;
  }
  
  return gain;
}

/**
 * Renders a single cue into an output buffer.
 * Uses phase accumulator synthesis with wavetable lookup.
 * Layer level is NOT applied here (applied in renderLayer instead).
 * 
 * @param cue The cue to render
 * @param sampleRate Sample rate (typically 48000)
 * @param output Output buffer to write into (mixed additively)
 */
export function renderCue(cue: Cue, sampleRate: number, output: Float32Array): void {
  const wavetable = prepareWavetable(cue.waveform);
  const tables = buildBandLimitedTables(wavetable, sampleRate);
  
  let phase = 0.0; // Phase in wavetable samples (0 to 2048)
  
  const startSample = frameToSample(cue.startFrame);
  const endSample = frameToSample(cue.endFrame);
  
  // Create curve walkers for optimized evaluation
  const pitchWalker = new CurveWalker(cue.pitch);
  const intensityWalker = new CurveWalker(cue.intensity);
  
  for (let sample = startSample; sample < endSample; sample++) {
    const x = sampleToCurveX(sample, cue);
    
    // Evaluate pitch curve and map to frequency
    const pitchY = clamp(pitchWalker.evaluate(x), 0, 1);
    const [minFreq, maxFreq] = cue.recipeSettings.frequencyRange;
    let freq = minFreq + pitchY * (maxFreq - minFreq);
    
    // Handle invalid frequency
    if (!isValidNumber(freq)) {
      freq = 440; // Substitute 440 Hz
    } else {
      freq = clamp(freq, 20, 20000); // Clamp to valid range
    }
    
    // Evaluate intensity curve and map to gain
    const intensityY = clamp(intensityWalker.evaluate(x), 0, 1);
    const [minGain, maxGain] = cue.recipeSettings.gainRange;
    let gain = isValidNumber(minGain) && isValidNumber(maxGain)
      ? minGain + intensityY * (maxGain - minGain)
      : 0;
    
    if (!isValidNumber(gain)) {
      gain = 0;
    } else {
      gain = clamp(gain, 0, 1);
    }
    
    // Apply cue boundary fades
    const fadeInSamples = Math.floor(0.005 * sampleRate); // 5ms
    const fadeOutSamples = Math.floor(0.020 * sampleRate); // 20ms
    
    const offset = sample - startSample;
    if (offset < fadeInSamples) {
      gain *= offset / fadeInSamples;
    }
    
    const remaining = endSample - sample;
    if (remaining < fadeOutSamples) {
      gain *= remaining / fadeOutSamples;
    }
    
    // Select band-limited table based on frequency
    const tableIndex = selectWavetableIndex(freq, tables);
    const selectedTable = tables[tableIndex];
    
    // Read wavetable with linear interpolation
    const index = phase % 2048;
    const i0 = Math.floor(index);
    const i1 = (i0 + 1) % 2048;
    const frac = index - i0;
    const waveSample = selectedTable[i0] * (1 - frac) + selectedTable[i1] * frac;
    
    // Mix into output (layer level NOT applied here)
    output[sample] += waveSample * gain;
    
    // Advance phase
    phase += (freq * 2048) / sampleRate;
  }
}

/**
 * Renders a single layer into a fresh buffer.
 * Calls renderCue if the layer has a cue and is not muted.
 * Applies layer level here and nowhere else.
 * 
 * @param layer The layer to render
 * @param durationFrames Scene duration in frames
 * @param sampleRate Sample rate (typically 48000)
 * @returns Fresh buffer containing rendered layer audio
 */
export function renderLayer(layer: Layer, durationFrames: number, sampleRate: number): Float32Array {
  const buffer = new Float32Array(frameToSample(durationFrames));
  
  if (layer.cue && !layer.muted) {
    renderCue(layer.cue, sampleRate, buffer);
    
    // Apply layer level
    const level = isValidNumber(layer.level) ? clamp(layer.level, 0, 1) : 0;
    for (let i = 0; i < buffer.length; i++) {
      buffer[i] *= level;
    }
  }
  
  return buffer;
}

/**
 * Mixes multiple buffers and applies peak ceiling.
 * Allocates output buffer, sums all input buffers, applies scene-end fade,
 * measures peak, and normalizes to 0.5 if needed.
 * 
 * @param buffers Array of input buffers to mix
 * @returns RenderResult with mixed samples and reduction in dB
 */
export function mixAndApplyCeiling(buffers: Float32Array[]): RenderResult {
  if (buffers.length === 0) {
    return { samples: new Float32Array(0), reductionDb: 0 };
  }
  
  // All buffers should have the same length
  const length = buffers[0].length;
  const output = new Float32Array(length);
  
  // Sum all buffers
  for (const buffer of buffers) {
    for (let i = 0; i < length; i++) {
      output[i] += buffer[i];
    }
  }
  
  // Apply scene-end fade (last 20ms)
  const sceneEndFade = Math.floor(0.020 * 48000); // 20ms at 48 kHz
  for (let i = Math.max(0, length - sceneEndFade); i < length; i++) {
    const remaining = length - i;
    output[i] *= remaining / sceneEndFade;
  }
  
  // Measure peak with loop (not Math.max spread)
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const abs = Math.abs(output[i]);
    if (abs > peak) {
      peak = abs;
    }
  }
  
  // Apply peak ceiling at 0.5
  let reductionDb = 0;
  if (peak > 0.5) {
    const factor = 0.5 / peak;
    for (let i = 0; i < length; i++) {
      output[i] *= factor;
    }
    reductionDb = 20 * Math.log10(factor);
  }
  
  return { samples: output, reductionDb };
}

/**
 * Renders a complete scene to mono audio buffer.
 * This is the main entry point for audio rendering, used for both preview and export.
 * 
 * @param scene Scene to render
 * @param sampleRate Sample rate (default 48000)
 * @returns RenderResult with mono samples and peak reduction info
 */
export function renderScene(scene: Scene, sampleRate: number = 48000): RenderResult {
  // Render each layer to its own buffer
  const layerBuffers = scene.layers.map(layer => 
    renderLayer(layer, scene.durationFrames, sampleRate)
  );
  
  // Mix and apply ceiling
  return mixAndApplyCeiling(layerBuffers);
}
