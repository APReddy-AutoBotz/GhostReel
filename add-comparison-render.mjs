import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/AppShell.tsx';
let content = readFileSync(filePath, 'utf8');

// Add helper function to get render scene after the initial hooks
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

// Insert helper function before Effect 1 comment
content = content.replace(
  /(  \/\/ Effect 1: Re-render scene when activeScene changes)/,
  `${helperFunction}\n\n$1`
);

// Replace renderSceneWithCache(activeScene) with getRenderScene()
content = content.replace(
  /const renderResult = renderSceneWithCache\(activeScene\);/g,
  `const sceneToRender = getRenderScene();
      if (!sceneToRender) return;
      const renderResult = renderSceneWithCache(sceneToRender);`
);

writeFileSync(filePath, content, 'utf8');
console.log('Added comparison-aware rendering');