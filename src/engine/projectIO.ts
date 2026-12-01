import type { Project } from '../types';

export function serializeProject(project: Project): string {
  return JSON.stringify(project, null, 2);
}

export function parseProject(text: string): { success: true; project: Project } | { success: false; error: string } {
  let parsed: any;
  
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { success: false, error: 'Invalid JSON' };
  }
  
  // Validate version
  if (parsed.version !== '1.0') {
    return { success: false, error: `Wrong version: ${parsed.version || 'missing'}. Expected 1.0.` };
  }
  
  // Validate required fields
  if (!parsed.identityShelf || !Array.isArray(parsed.identityShelf)) {
    return { success: false, error: 'Invalid project: missing identityShelf' };
  }
  
  if (!parsed.scenes || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    return { success: false, error: 'Invalid project: missing or empty scenes' };
  }
  
  // Validate activeSceneIndex
  if (typeof parsed.activeSceneIndex !== 'number' || parsed.activeSceneIndex < 0 || parsed.activeSceneIndex >= parsed.scenes.length) {
    parsed.activeSceneIndex = 0;
  }
  
  // Validate and clamp cues
  parsed.scenes.forEach((scene: any) => {
    if (scene.layers && Array.isArray(scene.layers)) {
      scene.layers.forEach((layer: any) => {
        if (layer.cue) {
          // Clamp frames to scene duration
          layer.cue.startFrame = Math.max(0, Math.min(layer.cue.startFrame, scene.durationFrames - 1));
          layer.cue.hitFrame = Math.max(layer.cue.startFrame + 1, Math.min(layer.cue.hitFrame, scene.durationFrames - 1));
          layer.cue.endFrame = Math.max(layer.cue.hitFrame + 1, Math.min(layer.cue.endFrame, scene.durationFrames));
          
          // Enforce cue validity
          if (layer.cue.startFrame >= layer.cue.hitFrame || layer.cue.hitFrame >= layer.cue.endFrame) {
            layer.cue = null;
          }
        }
      });
    }
  });
  
  return { success: true, project: parsed as Project };
}
