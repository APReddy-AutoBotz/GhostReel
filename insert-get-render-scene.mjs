import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/AppShell.tsx';
let content = readFileSync(filePath, 'utf8');

// Insert helper function before Effect 1 (after playingRef sync)
const helperFunction = `
  // Helper: Get scene with snapshot swapped if comparison active
  const getRenderScene = useCallback(() => {
    if (!activeScene) return null;
    
    // If comparison is not active, return scene as-is
    if (!state.ui.comparisonActive) return activeScene;
    
    // If comparison is active, swap the selected layer's cue with snapshot if it exists
    const selectedLayer = activeScene.layers[state.ui.selectedLayer];
    if (!selectedLayer || !selectedLayer.snapshot) return activeScene;
    
    // Create a modified scene with snapshot
    const modifiedScene = {
      ...activeScene,
      layers: activeScene.layers.map((layer, index) => {
        if (index === state.ui.selectedLayer && layer.snapshot) {
          return { ...layer, cue: layer.snapshot };
        }
        return layer;
      }),
    };
    
    return modifiedScene;
  }, [activeScene, state.ui.comparisonActive, state.ui.selectedLayer]);
`;

// Insert before "// Effect 1:"
content = content.replace(
  /(  }, \[state\.playback\.isPlaying\]\);\n\n)(  \/\/ Effect 1:)/,
  `$1${helperFunction}\n$2`
);

writeFileSync(filePath, content, 'utf8');
console.log('Inserted getRenderScene function');