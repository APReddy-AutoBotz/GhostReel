import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/AppShell.tsx';
let content = readFileSync(filePath, 'utf8');

// Add Save Snapshot button after Clear cue button
content = content.replace(
  /(Clear cue\n                  <\/button>\n                <\/div>\n              )\}\n              \{layer\.snapshot &&/,
  `$1  <button
                    className="save-snapshot-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({
                        type: 'SAVE_LAYER_SNAPSHOT',
                        sceneIndex: state.project.activeSceneIndex,
                        layerIndex: index,
                      });
                      dispatch({ type: 'PUSH_UNDO_SNAPSHOT' });
                    }}
                  >
                    Save Snapshot
                  </button>
                </div>
              )}
              {layer.snapshot &&`
);

writeFileSync(filePath, content, 'utf8');
console.log('Added Save Snapshot button');