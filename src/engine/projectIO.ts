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
  
  // Check that parsed is an object (not null, number, or array)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { success: false, error: 'Invalid project: expected an object' };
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
          const { startFrame, hitFrame, endFrame } = layer.cue;
          
          // Check that all frames are integers
          if (!Number.isInteger(startFrame) || !Number.isInteger(hitFrame) || !Number.isInteger(endFrame)) {
            layer.cue = null;
            return;
          }
          
          // Clamp endFrame to durationFrames
          layer.cue.endFrame = Math.min(endFrame, scene.durationFrames);
          
          // Check validity: 0 <= startFrame < hitFrame < endFrame
          if (startFrame < 0 || startFrame >= hitFrame || hitFrame >= layer.cue.endFrame) {
            layer.cue = null;
            return;
          }
          
          // Clamp startFrame and hitFrame to scene duration (already done endFrame above)
          layer.cue.startFrame = Math.max(0, Math.min(startFrame, scene.durationFrames - 1));
          layer.cue.hitFrame = Math.max(layer.cue.startFrame + 1, Math.min(hitFrame, scene.durationFrames - 1));
          
          // Final validity check after clamping
          if (layer.cue.startFrame >= layer.cue.hitFrame || layer.cue.hitFrame >= layer.cue.endFrame) {
            layer.cue = null;
          }
        }
      });
    }
  });
  
  return { success: true, project: parsed as Project };
}
