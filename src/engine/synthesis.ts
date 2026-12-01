// Pure synthesis engine (Web Audio-agnostic, testable in Node)

import FFT from 'fft.js';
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
 * Per-octave band-limited wavetable set.
 * Each octave covers fundamentals from 20 * 2^o to 20 * 2^(o+1) Hz.
 */
export interface WavetableSet {
  tables: Float32Array[];  // One table per octave
  octaveCount: number;     // Number of octaves
}

/**
 * Builds per-octave band-limited wavetables from a waveform curve.
 * 
 * Process:
 * 1. Sample curve to 2048-point base table
 * 2. Remove DC offset and normalize peak to ±1 (once only)
 * 3. Take FFT to get harmonics
 * 4. For each octave o covering [20*2^o, 20*2^(o+1)] Hz:
 *    - Keep only harmonics k where k * (20 * 2^(o+1)) < 24000 Hz
 *    - Zero the rest (including mirror bins)
 *    - Inverse FFT to get band-limited table
 * 5. Do NOT re-normalize octave tables
 * 
 * @param curve Waveform curve to sample
 * @returns WavetableSet with per-octave tables
 */
export function buildWavetables(curve: Curve): WavetableSet {
  const tableSize = 2048;
  
  // Step 1: Sample curve to base table
  const baseTable = new Float32Array(tableSize);
  for (let i = 0; i < tableSize; i++) {
    baseTable[i] = evaluateCurve(curve, i / tableSize);
  }
  
  // Step 2: Remove DC offset
  let sum = 0;
  for (let i = 0; i < tableSize; i++) {
    sum += baseTable[i];
  }
  const mean = sum / tableSize;
  for (let i = 0; i < tableSize; i++) {
    baseTable[i] -= mean;
  }
  
  // Step 2: Normalize peak to ±1 (once only)
  let peak = 0;
  for (let i = 0; i < tableSize; i++) {
    const abs = Math.abs(baseTable[i]);
    if (abs > peak) peak = abs;
  }
  if (peak > 0) {
    for (let i = 0; i < tableSize; i++) {
      baseTable[i] /= peak;
    }
  }
  
  // Step 3: Take FFT
  const fft = new FFT(tableSize);
  const complexInput = new Array(tableSize * 2);
  for (let i = 0; i < tableSize; i++) {
    complexInput[i * 2] = baseTable[i];       // Real
    complexInput[i * 2 + 1] = 0;              // Imaginary
  }
  const complexOutput = fft.createComplexArray();
  fft.transform(complexOutput, complexInput);
  
  // Step 4: Build per-octave tables
  const octaveCount = 8; // 0-7, covers 20 Hz to 2560 Hz
  const tables: Float32Array[] = [];
  
  for (let octave = 0; octave < octaveCount; octave++) {
    const octaveTopFreq = 20 * Math.pow(2, octave + 1); // Top of this octave
    
    // Copy FFT output for this octave
    const octaveSpectrum = new Array(tableSize * 2);
    for (let i = 0; i < tableSize * 2; i++) {
      octaveSpectrum[i] = complexOutput[i];
    }
    
    // Zero harmonics that would alias
    // Harmonic k at octave top: k * octaveTopFreq
    // Keep if k * octaveTopFreq < 24000
    const maxHarmonic = Math.floor(24000 / octaveTopFreq);
    
    // Clear both bin k and its mirror bin (tableSize - k), plus Nyquist
    for (let k = maxHarmonic + 1; k <= tableSize / 2; k++) {
      octaveSpectrum[k * 2] = 0;         // Real
      octaveSpectrum[k * 2 + 1] = 0;     // Imaginary
      
      // Mirror bin
      if (k < tableSize / 2) {
        const mirror = tableSize - k;
        octaveSpectrum[mirror * 2] = 0;
        octaveSpectrum[mirror * 2 + 1] = 0;
      }
    }
    
    // Inverse FFT
    const octaveTime = fft.createComplexArray();
    fft.inverseTransform(octaveTime, octaveSpectrum);
    
    // Extract real part (do NOT re-normalize)
    const octaveTable = new Float32Array(tableSize);
    for (let i = 0; i < tableSize; i++) {
      octaveTable[i] = octaveTime[i * 2];
    }
    
    tables.push(octaveTable);
  }
  
  return { tables, octaveCount };
}

/**
 * Selects the appropriate octave table based on current frequency.
 * Octave o covers [20 * 2^o, 20 * 2^(o+1)] Hz.
 * 
 * @param frequency Current fundamental frequency in Hz
 * @param wavetables Wavetable set
 * @returns Index of the appropriate table
 */
function selectWavetable(frequency: number, wavetables: WavetableSet): number {
  if (frequency <= 20) return 0;
  
  // Calculate octave: log2(freq / 20)
  const octave = Math.floor(Math.log2(frequency / 20));
  return Math.min(octave, wavetables.octaveCount - 1);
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
  
  evaluate(x: number): number {
    const { points } = this.curve;
    
    if (points.length === 0) return 0;
    if (points.length === 1) return points[0].y;
    if (x <= points[0].x) return points[0].y;
    if (x >= points[points.length - 1].x) return points[points.length - 1].y;
    
    while (this.segmentIndex < points.length - 1) {
      const p0 = points[this.segmentIndex];
      const p1 = points[this.segmentIndex + 1];
      
      if (x >= p0.x && x <= p1.x) {
        const dx = p1.x - p0.x;
        if (dx === 0) return p1.y;
        
        const t = (x - p0.x) / dx;
        return p0.y + t * (p1.y - p0.y);
      }
      
      if (x > p1.x) {
        this.segmentIndex++;
      } else {
        break;
      }
    }
    
    return points[points.length - 1].y;
  }
  
  reset(): void {
    this.segmentIndex = 0;
  }
}

/**
 * Internal gain calculation with precomputed constants.
 * Used by both renderCue (with CurveWalker) and cueGainAtSample (without).
 */
function calculateGainInternal(
  sample: number,
  startSample: number,
  endSample: number,
  fadeInSamples: number,
  fadeOutSamples: number,
  minGain: number,
  maxGain: number,
  intensityY: number
): number {
  // Outside cue boundaries
  if (sample < startSample || sample >= endSample) {
    return 0;
  }
  
  // Map to gain range
  let gain = isValidNumber(minGain) && isValidNumber(maxGain)
    ? minGain + intensityY * (maxGain - minGain)
    : 0;
  
  if (!isValidNumber(gain)) {
    gain = 0;
  } else {
    gain = clamp(gain, 0, 1);
  }
  
  // Apply cue boundary fades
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
 * Calculates pulse modulation factor at a specific sample position.
 * Pulse envelope peaks at exactly 1.0 on the hit sample.
 * 
 * Pre-hit: pulse frequency ramps from startHz to hitHz
 * Post-hit: pulse frequency holds at hitHz
 * 
 * Returns: 1 - depth * (1 - cosineSquared) where cosineSquared = (0.5 + 0.5*cos(2π*cycles))²
 */
export function pulseFactorAtSample(cue: Cue, sample: number, sampleRate: number): number {
  const pulse = cue.recipeSettings.pulse;
  if (!pulse) return 1;
  
  // Clamp and validate parameters
  let startHz = isValidNumber(pulse.startHz) ? clamp(pulse.startHz, 0, 40) : 0;
  let hitHz = isValidNumber(pulse.hitHz) ? clamp(pulse.hitHz, 0, 40) : 0;
  let depth = isValidNumber(pulse.depth) ? clamp(pulse.depth, 0, 1) : 0;
  
  if (depth === 0) return 1;
  
  const startSample = frameToSample(cue.startFrame);
  const hitSample = frameToSample(cue.hitFrame);
  const endSample = frameToSample(cue.endFrame);
  
  // Outside cue boundaries
  if (sample < startSample || sample >= endSample) {
    return 1;
  }
  
  let cycles = 0;
  
  if (sample <= hitSample) {
    // Pre-hit: ramping pulse frequency
    const L = hitSample - startSample;
    if (L === 0) return 1;
    
    const u = (sample - startSample) / L;
    // cycles = (L/sr) * (startHz*u + (hitHz-startHz)*u²/2) - (L/sr)*(startHz+hitHz)/2
    cycles = (L / sampleRate) * (startHz * u + (hitHz - startHz) * u * u / 2) - 
             (L / sampleRate) * (startHz + hitHz) / 2;
  } else {
    // Post-hit: constant pulse frequency
    cycles = (sample - hitSample) / sampleRate * hitHz;
  }
  
  // Modulation factor: 1 - depth * (1 - c²) where c = 0.5 + 0.5*cos(2π*cycles)
  const c = 0.5 + 0.5 * Math.cos(2 * Math.PI * cycles);
  const cosineSquared = c * c;
  const factor = 1 - depth * (1 - cosineSquared);
  
  return factor;
}

/**
 * Calculates the gain (amplitude) for a cue at a specific sample position.
 * This is a thin wrapper around calculateGainInternal for public API.
 * Layer level is NOT applied here.
 */
export function cueGainAtSample(cue: Cue, sample: number, sampleRate: number): number {
  const startSample = frameToSample(cue.startFrame);
  const endSample = frameToSample(cue.endFrame);
  const fadeInSamples = Math.floor(0.005 * sampleRate);
  const fadeOutSamples = Math.floor(0.020 * sampleRate);
  const minGain = cue.recipeSettings.gainRange[0];
  const maxGain = cue.recipeSettings.gainRange[1];
  
  // Evaluate intensity curve
  const x = sampleToCurveX(sample, cue);
  const intensityY = clamp(evaluateCurve(cue.intensity, x), 0, 1);
  
  const baseGain = calculateGainInternal(
    sample,
    startSample,
    endSample,
    fadeInSamples,
    fadeOutSamples,
    minGain,
    maxGain,
    intensityY
  );
  
  // Apply pulse modulation
  const pulseFactor = pulseFactorAtSample(cue, sample, sampleRate);
  
  return baseGain * pulseFactor;
}

/**
 * Renders a single cue into an output buffer.
 * Uses phase accumulator synthesis with wavetable lookup.
 * Layer level is NOT applied here (applied in renderLayer instead).
 */
export function renderCue(cue: Cue, sampleRate: number, output: Float32Array): void {
  const wavetables = buildWavetables(cue.waveform);
  
  // Get voices (default to single voice)
  const voices = cue.recipeSettings.voices || [{ ratio: 1, level: 1 }];
  
  // Clamp and validate voice parameters
  const validVoices = voices.slice(0, 4).map(v => ({
    ratio: isValidNumber(v.ratio) ? clamp(v.ratio, 0.25, 8) : 1,
    level: isValidNumber(v.level) ? clamp(v.level, 0, 1) : 1
  }));
  
  // Calculate normalization factor (sum of levels)
  const sumLevels = validVoices.reduce((sum, v) => sum + v.level, 0);
  const normFactor = sumLevels > 0 ? 1 / sumLevels : 1;
  
  // Get vibrato parameters
  const vibrato = cue.recipeSettings.vibrato;
  const vibratoHz = vibrato && isValidNumber(vibrato.hz) ? clamp(vibrato.hz, 0, 20) : 0;
  const vibratoCents = vibrato && isValidNumber(vibrato.cents) ? clamp(vibrato.cents, 0, 200) : 0;
  const hasVibrato = vibratoHz > 0 && vibratoCents > 0;
  
  // Initialize phase accumulators for each voice
  const phases = validVoices.map(() => 0.0);
  const currentTableIndices = validVoices.map(() => -1);
  const currentTables: (Float32Array | null)[] = validVoices.map(() => null);
  
  const startSample = frameToSample(cue.startFrame);
  const endSample = frameToSample(cue.endFrame);
  
  // Hoist constants out of the loop
  const minFreq = cue.recipeSettings.frequencyRange[0];
  const maxFreq = cue.recipeSettings.frequencyRange[1];
  const freqRange = maxFreq - minFreq;
  const minGain = cue.recipeSettings.gainRange[0];
  const maxGain = cue.recipeSettings.gainRange[1];
  const fadeInSamples = Math.floor(0.005 * sampleRate);
  const fadeOutSamples = Math.floor(0.020 * sampleRate);
  
  // Create curve walkers for optimized evaluation
  const pitchWalker = new CurveWalker(cue.pitch);
  const intensityWalker = new CurveWalker(cue.intensity);
  
  for (let sample = startSample; sample < endSample; sample++) {
    const x = sampleToCurveX(sample, cue);
    
    // Evaluate pitch curve and map to base frequency
    const pitchY = clamp(pitchWalker.evaluate(x), 0, 1);
    let baseFreq = minFreq + pitchY * freqRange;
    
    // Handle invalid frequency
    if (!isValidNumber(baseFreq)) {
      baseFreq = 440;
    } else {
      baseFreq = clamp(baseFreq, 20, 2000);
    }
    
    // Apply vibrato modulation
    if (hasVibrato) {
      const t = (sample - startSample) / sampleRate;
      const vibratoFactor = Math.exp((vibratoCents / 1200) * Math.LN2 * Math.sin(2 * Math.PI * vibratoHz * t));
      baseFreq *= vibratoFactor;
      baseFreq = clamp(baseFreq, 20, 2000);
    }
    
    // Evaluate intensity curve and calculate gain
    const intensityY = clamp(intensityWalker.evaluate(x), 0, 1);
    const baseGain = calculateGainInternal(
      sample,
      startSample,
      endSample,
      fadeInSamples,
      fadeOutSamples,
      minGain,
      maxGain,
      intensityY
    );
    
    // Apply pulse modulation
    const pulseFactor = pulseFactorAtSample(cue, sample, sampleRate);
    const gain = baseGain * pulseFactor;
    
    // Render all voices and sum
    let voiceSum = 0;
    
    for (let v = 0; v < validVoices.length; v++) {
      const voice = validVoices[v];
      const voiceFreq = clamp(baseFreq * voice.ratio, 20, 5000);
      
      // Select band-limited table (only when crossing octave boundary)
      const tableIndex = selectWavetable(voiceFreq, wavetables);
      if (tableIndex !== currentTableIndices[v]) {
        currentTableIndices[v] = tableIndex;
        currentTables[v] = wavetables.tables[tableIndex];
      }
      
      // Read wavetable with linear interpolation
      const index = phases[v] % 2048;
      const i0 = Math.floor(index);
      const i1 = (i0 + 1) % 2048;
      const frac = index - i0;
      const waveSample = currentTables[v]![i0] * (1 - frac) + currentTables[v]![i1] * frac;
      
      // Add weighted voice contribution
      voiceSum += waveSample * voice.level;
      
      // Advance phase for this voice
      phases[v] += (voiceFreq * 2048) / sampleRate;
    }
    
    // Mix normalized voice sum into output
    output[sample] += (voiceSum * normFactor) * gain;
  }
}

/**
 * Renders a single layer into a fresh buffer.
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
 */
export function mixAndApplyCeiling(buffers: Float32Array[]): RenderResult {
  if (buffers.length === 0) {
    return { samples: new Float32Array(0), reductionDb: 0 };
  }
  
  const length = buffers[0].length;
  const output = new Float32Array(length);
  
  // Sum all buffers
  for (const buffer of buffers) {
    for (let i = 0; i < length; i++) {
      output[i] += buffer[i];
    }
  }
  
  // Apply scene-end fade (last 20ms)
  const sceneEndFade = Math.floor(0.020 * 48000);
  for (let i = Math.max(0, length - sceneEndFade); i < length; i++) {
    const remaining = length - i;
    output[i] *= remaining / sceneEndFade;
  }
  
  // Measure peak with loop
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
 */
export function renderScene(scene: Scene, sampleRate: number = 48000): RenderResult {
  const layerBuffers = scene.layers.map(layer => 
    renderLayer(layer, scene.durationFrames, sampleRate)
  );
  
  return mixAndApplyCeiling(layerBuffers);
}