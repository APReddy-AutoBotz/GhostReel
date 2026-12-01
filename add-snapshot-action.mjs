import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/context/AppContext.tsx';
let content = readFileSync(filePath, 'utf8');

// Add SAVE_LAYER_SNAPSHOT action type
content = content.replace(
  /\| \{ type: 'SET_COMPARISON_ACTIVE'; payload: boolean \}/,
  `| { type: 'SET_COMPARISON_ACTIVE'; payload: boolean }
  | { type: 'SAVE_LAYER_SNAPSHOT'; sceneIndex: number; layerIndex: number }`
);

// Add reducer case for SAVE_LAYER_SNAPSHOT
const saveSnapshotCase = `
    case 'SAVE_LAYER_SNAPSHOT': {
      const scenes = [...state.project.scenes];
      const scene = { ...scenes[action.sceneIndex] };
      const layers = [...scene.layers];
      const layer = layers[action.layerIndex];
      
      if (layer.cue) {
        layers[action.layerIndex] = { ...layer, snapshot: JSON.parse(JSON.stringify(layer.cue)) };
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
      return state;
    }
`;

// Find the location before SET_COMPARISON_ACTIVE case and insert
content = content.replace(
  /(    case 'SET_COMPARISON_ACTIVE':)/,
  `${saveSnapshotCase}\n$1`
);

writeFileSync(filePath, content, 'utf8');
console.log('Added SAVE_LAYER_SNAPSHOT action');