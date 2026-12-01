import React, { createContext, useContext, useReducer, ReactNode } from 'react';
import type { Project, Cue } from '../types';
import { getStarterRecipes } from '../data/recipes';

// State shape following structure.md
export interface AppState {
  project: Project;
  playback: PlaybackState;
  ui: UIState;
  undoStack: ProjectSnapshot[];
  redoStack: ProjectSnapshot[];
}

export interface PlaybackState {
  isPlaying: boolean;
  currentFrame: number;
  volume: number; // 0.0 to 1.0
  mode: 'synthesis' | 'verifyExport';
  exportedAudioBuffer?: Float32Array;
}

export interface UIState {
  selectedLayer: number; // 0-2
  selectedStrip: 'waveform' | 'pitch' | 'intensity' | null;
  comparisonActive: boolean;
  tourDismissed: boolean;
  creditNoteDismissed: boolean;
  showTestPage: boolean;
}

export interface ProjectSnapshot {
  project: Project;
  timestamp: number;
}

// Action types
export type AppAction =
  | { type: 'SET_PROJECT'; payload: Project }
  | { type: 'SET_ACTIVE_SCENE'; payload: number }
  | { type: 'BEGIN_LEVEL_EDIT' } // Push undo snapshot before level editing starts
  | { type: 'UPDATE_LAYER'; sceneIndex: number; layerIndex: number; layer: Partial<import('../types').Layer> }
  | { type: 'UPDATE_CUE'; sceneIndex: number; layerIndex: number; cue: Cue }
  | { type: 'CLEAR_CUE'; sceneIndex: number; layerIndex: number }
  | { type: 'ADD_IDENTITY'; payload: import('../types').Identity }
  | { type: 'UPDATE_IDENTITY'; identityId: string; payload: Partial<import('../types').Identity> }
  | { type: 'DELETE_IDENTITY'; identityId: string }
  | { type: 'SET_PLAYING'; payload: boolean }
  | { type: 'SET_CURRENT_FRAME'; payload: number }
  | { type: 'SET_VOLUME'; payload: number }
  | { type: 'SET_PLAYBACK_MODE'; payload: 'synthesis' | 'verifyExport' }
  | { type: 'SET_EXPORTED_AUDIO_BUFFER'; payload: Float32Array | undefined }
  | { type: 'SET_SELECTED_LAYER'; payload: number }
  | { type: 'SET_SELECTED_STRIP'; payload: 'waveform' | 'pitch' | 'intensity' | null }
  | { type: 'SET_COMPARISON_ACTIVE'; payload: boolean }
  | { type: 'SAVE_LAYER_SNAPSHOT'; sceneIndex: number; layerIndex: number }
  | { type: 'DISMISS_TOUR' }
  | { type: 'DISMISS_CREDIT_NOTE' }
  | { type: 'TOGGLE_TEST_PAGE' }
  | { type: 'UNDO' }
  | { type: 'REDO' };

const MAX_UNDO_STACK_SIZE = 50;

// Helper: Push current project onto undo stack
function pushUndoSnapshot(state: AppState): AppState {
  const snapshot: ProjectSnapshot = {
    project: JSON.parse(JSON.stringify(state.project)),
    timestamp: Date.now(),
  };
  const newUndoStack = [...state.undoStack, snapshot];
  if (newUndoStack.length > MAX_UNDO_STACK_SIZE) {
    newUndoStack.shift();
  }
  return {
    ...state,
    undoStack: newUndoStack,
    redoStack: [], // Clear redo stack on new action
  };
}

// Initial state
export function createInitialState(): AppState {
  const recipes = getStarterRecipes();
  const tensionPulse = recipes[0]; // TENSION_PULSE
  
  // Create starter cue with TENSION_PULSE recipe
  // Timing: startFrame=48, hitFrame=96, endFrame=144 (frames 2-6 in 8-second clip)
  const starterCue: Cue = {
    identityId: tensionPulse.id,
    startFrame: 48,
    hitFrame: 96,
    endFrame: 144,
    waveform: { ...tensionPulse.waveform },
    pitch: { ...tensionPulse.defaultPitch },
    intensity: { ...tensionPulse.defaultIntensity },
    recipeSettings: { ...tensionPulse.recipeSettings },
  };
  
  return {
    project: {
      version: '1.0',
      identityShelf: recipes, // All three starter recipes
      scenes: [
        {
          videoSource: { type: 'bundled', name: 'shot1.mp4' },
          frameRate: 24,
          durationFrames: 192, // 8 seconds at 24 fps (shot1.mp4)
          layers: [
            {
              cue: starterCue,
              level: 1.0,
              muted: false,
              snapshot: null,
            },
            {
              cue: null,
              level: 0.8,
              muted: false,
              snapshot: null,
            },
            {
              cue: null,
              level: 0.8,
              muted: false,
              snapshot: null,
            },
          ],
        },
        {
          videoSource: { type: 'bundled', name: 'shot2.mp4' },
          frameRate: 24,
          durationFrames: 288, // 12 seconds at 24 fps (shot2.mp4)
          layers: [
            {
              cue: null,
              level: 0.8,
              muted: false,
              snapshot: null,
            },
            {
              cue: null,
              level: 0.8,
              muted: false,
              snapshot: null,
            },
            {
              cue: null,
              level: 0.8,
              muted: false,
              snapshot: null,
            },
          ],
        },
      ],
      activeSceneIndex: 0,
    },
    playback: {
      isPlaying: false,
      currentFrame: 0,
      volume: 0.8,
      mode: 'synthesis',
    },
    ui: {
      selectedLayer: 0,
      selectedStrip: null,
      comparisonActive: false,
      tourDismissed: false,
      creditNoteDismissed: false,
      showTestPage: false,
    },
    undoStack: [],
    redoStack: [],
  };
}

// Reducer
export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_PROJECT':
      return {
        ...state,
        project: action.payload,
      };

    case 'SET_ACTIVE_SCENE':
      return {
        ...state,
        project: {
          ...state.project,
          activeSceneIndex: action.payload,
        },
      };

    case 'UPDATE_LAYER': {
      const scenes = [...state.project.scenes];
      const scene = { ...scenes[action.sceneIndex] };
      const layers = [...scene.layers];
      layers[action.layerIndex] = { ...layers[action.layerIndex], ...action.layer };
      scene.layers = layers;
      scenes[action.sceneIndex] = scene;
      return {
        ...state,
        project: {
          ...state.project,
          scenes,
        },
      };
    }

    case 'BEGIN_LEVEL_EDIT': {
      // Push snapshot once at start of level editing
      return pushUndoSnapshot(state);
    }

    case 'UPDATE_CUE': {
      // Push undo snapshot BEFORE edit
      const stateWithUndo = pushUndoSnapshot(state);
      
      const scenes = [...stateWithUndo.project.scenes];
      const scene = { ...scenes[action.sceneIndex] };
      const layers = [...scene.layers];
      layers[action.layerIndex] = { ...layers[action.layerIndex], cue: action.cue };
      scene.layers = layers;
      scenes[action.sceneIndex] = scene;
      return {
        ...stateWithUndo,
        project: {
          ...stateWithUndo.project,
          scenes,
        },
      };
    }

    case 'CLEAR_CUE': {
      // Push undo snapshot BEFORE edit
      const stateWithUndo = pushUndoSnapshot(state);
      
      const scenes = [...stateWithUndo.project.scenes];
      const scene = { ...scenes[action.sceneIndex] };
      const layers = [...scene.layers];
      layers[action.layerIndex] = { ...layers[action.layerIndex], cue: null };
      scene.layers = layers;
      scenes[action.sceneIndex] = scene;
      return {
        ...stateWithUndo,
        project: {
          ...stateWithUndo.project,
          scenes,
        },
      };
    }

    case 'ADD_IDENTITY': {
      // Push undo snapshot BEFORE edit
      const stateWithUndo = pushUndoSnapshot(state);
      
      return {
        ...stateWithUndo,
        project: {
          ...stateWithUndo.project,
          identityShelf: [...stateWithUndo.project.identityShelf, action.payload],
        },
      };
    }

    case 'UPDATE_IDENTITY': {
      const index = state.project.identityShelf.findIndex(id => id.id === action.identityId);
      if (index === -1) return state;
      const identityShelf = [...state.project.identityShelf];
      identityShelf[index] = { ...identityShelf[index], ...action.payload };
      return {
        ...state,
        project: {
          ...state.project,
          identityShelf,
        },
      };
    }

    case 'DELETE_IDENTITY': {
      // Prevent deletion of starter recipes
      const identity = state.project.identityShelf.find(id => id.id === action.identityId);
      if (identity && identity.id.startsWith('starter-')) {
        console.warn('Cannot delete starter recipe');
        return state;
      }
      
      // Push undo snapshot BEFORE edit
      const stateWithUndo = pushUndoSnapshot(state);
      
      return {
        ...stateWithUndo,
        project: {
          ...stateWithUndo.project,
          identityShelf: stateWithUndo.project.identityShelf.filter(id => id.id !== action.identityId),
        },
      };
    }

    case 'SET_PLAYING':
      return {
        ...state,
        playback: {
          ...state.playback,
          isPlaying: action.payload,
        },
      };

    case 'SET_CURRENT_FRAME':
      return {
        ...state,
        playback: {
          ...state.playback,
          currentFrame: action.payload,
        },
      };

    case 'SET_VOLUME':
      return {
        ...state,
        playback: {
          ...state.playback,
          volume: Math.max(0, Math.min(1, action.payload)),
        },
      };

    case 'SET_PLAYBACK_MODE':
      return {
        ...state,
        playback: {
          ...state.playback,
          mode: action.payload,
        },
      };

    case 'SET_EXPORTED_AUDIO_BUFFER':
      return {
        ...state,
        playback: {
          ...state.playback,
          exportedAudioBuffer: action.payload,
        },
      };

    case 'SET_SELECTED_LAYER':
      return {
        ...state,
        ui: {
          ...state.ui,
          selectedLayer: Math.max(0, Math.min(2, action.payload)),
        },
      };

    case 'SET_SELECTED_STRIP':
      return {
        ...state,
        ui: {
          ...state.ui,
          selectedStrip: action.payload,
        },
      };


    case 'SAVE_LAYER_SNAPSHOT': {
      const scenes = [...state.project.scenes];
      const scene = { ...scenes[action.sceneIndex] };
      const layers = [...scene.layers];
      const layer = layers[action.layerIndex];
      
      if (layer.cue) {
        // Push undo snapshot BEFORE edit
        const stateWithUndo = pushUndoSnapshot(state);
        
        const scenesWithUndo = [...stateWithUndo.project.scenes];
        const sceneWithUndo = { ...scenesWithUndo[action.sceneIndex] };
        const layersWithUndo = [...sceneWithUndo.layers];
        layersWithUndo[action.layerIndex] = { ...layersWithUndo[action.layerIndex], snapshot: JSON.parse(JSON.stringify(layer.cue)) };
        sceneWithUndo.layers = layersWithUndo;
        scenesWithUndo[action.sceneIndex] = sceneWithUndo;
        return {
          ...stateWithUndo,
          project: {
            ...stateWithUndo.project,
            scenes: scenesWithUndo,
          },
        };
      }
      return state;
    }

    case 'SET_COMPARISON_ACTIVE':
      return {
        ...state,
        ui: {
          ...state.ui,
          comparisonActive: action.payload,
        },
      };

    case 'DISMISS_TOUR':
      return {
        ...state,
        ui: {
          ...state.ui,
          tourDismissed: true,
        },
      };

    case 'DISMISS_CREDIT_NOTE':
      return {
        ...state,
        ui: {
          ...state.ui,
          creditNoteDismissed: true,
        },
      };

    case 'TOGGLE_TEST_PAGE':
      return {
        ...state,
        ui: {
          ...state.ui,
          showTestPage: !state.ui.showTestPage,
        },
      };

    case 'UNDO': {
      if (state.undoStack.length === 0) return state;
      const previousSnapshot = state.undoStack[state.undoStack.length - 1];
      const currentSnapshot: ProjectSnapshot = {
        project: JSON.parse(JSON.stringify(state.project)),
        timestamp: Date.now(),
      };
      return {
        ...state,
        project: previousSnapshot.project,
        undoStack: state.undoStack.slice(0, -1),
        redoStack: [...state.redoStack, currentSnapshot],
      };
    }

    case 'REDO': {
      if (state.redoStack.length === 0) return state;
      const nextSnapshot = state.redoStack[state.redoStack.length - 1];
      const currentSnapshot: ProjectSnapshot = {
        project: JSON.parse(JSON.stringify(state.project)),
        timestamp: Date.now(),
      };
      return {
        ...state,
        project: nextSnapshot.project,
        undoStack: [...state.undoStack, currentSnapshot],
        redoStack: state.redoStack.slice(0, -1),
      };
    }

    default:
      return state;
  }
}

// Context
const AppContext = createContext<{
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
} | null>(null);

// Provider
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, undefined, createInitialState);

  return (
    <AppContext.Provider value={{ state, dispatch }}>
      {children}
    </AppContext.Provider>
  );
}

// Hook
export function useAppContext() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within AppProvider');
  }
  return context;
}
