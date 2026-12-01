// Core data types for GhostReel

export interface Project {
  version: '1.0';
  identityShelf: Identity[];
  scenes: Scene[]; // max 2
  activeSceneIndex: number;
}

export interface Scene {
  videoSource: VideoSource;
  frameRate: 24; // only 24 fps supported in MVP
  durationFrames: number;
  layers: Layer[]; // max 3
}

export type VideoSource =
  | { type: 'bundled'; name: string }
  | { type: 'user'; fileName: string };

export interface Layer {
  cue: Cue | null;
  level: number; // 0.0 to 1.0
  muted: boolean;
  snapshot: Cue | null; // for A/B comparison
}

export interface Cue {
  identityId: string; // provenance only
  startFrame: number;
  hitFrame: number;
  endFrame: number;
  waveform: Curve; // single-cycle waveform shape
  pitch: Curve; // frequency over time
  intensity: Curve; // amplitude envelope over time
  recipeSettings: RecipeSettings; // read by renderer
}

export interface Identity {
  id: string; // UUID
  name: string;
  waveform: Curve;
  defaultPitch: Curve; // normalized 0-1 range
  defaultIntensity: Curve; // normalized 0-1 range
  recipeSettings: RecipeSettings;
}

export interface RecipeSettings {
  frequencyRange: [number, number]; // Hz, min/max for pitch curve
  gainRange: [number, number]; // linear multiplier for intensity curve
  voices?: { ratio: number; level: number }[]; // max 4; default [{ratio:1, level:1}]
  pulse?: { startHz: number; hitHz: number; depth: number };
  vibrato?: { hz: number; cents: number };
}

export interface Curve {
  points: Point[];
  interpolation: 'linear'; // only linear in MVP
}

export interface Point {
  x: number; // waveform: phase 0-1; pitch/intensity: normalized time 0-1
  y: number; // waveform: -1 to 1; pitch/intensity: 0 to 1
}

export interface RenderResult {
  samples: Float32Array; // mono output
  reductionDb: number; // 0 if no limiting applied, negative if peak was reduced
}
