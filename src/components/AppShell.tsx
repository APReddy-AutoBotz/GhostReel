import { useAppContext } from '../context/AppContext';
import TestPage from '../TestPage';
import VideoPlayer from './VideoPlayer';
import './AppShell.css';

export default function AppShell() {
  const { state, dispatch } = useAppContext();

  if (state.ui.showTestPage) {
    return (
      <div>
        <button
          className="back-button"
          onClick={() => dispatch({ type: 'TOGGLE_TEST_PAGE' })}
        >
          Back to Main
        </button>
        <TestPage />
      </div>
    );
  }

  const activeScene = state.project.scenes[state.project.activeSceneIndex];
  const canUndo = state.undoStack.length > 0;
  const canRedo = state.redoStack.length > 0;

  return (
    <div className="app-shell">
      {/* Credit Note */}
      {!state.ui.creditNoteDismissed && (
        <div className="credit-note">
          <p>
            Inspired by Daphne Oram's{' '}
            <a
              href="https://collection.sciencemuseumgroup.org.uk/objects/co8188395/oramics-machine"
              target="_blank"
              rel="noopener noreferrer"
            >
              Oramics Machine
            </a>
          </p>
          <button onClick={() => dispatch({ type: 'DISMISS_CREDIT_NOTE' })}>
            Dismiss
          </button>
        </div>
      )}

      {/* Top Controls Bar */}
      <div className="top-controls">
        <div className="app-title">
          <h1>GhostReel</h1>
        </div>

        <div className="global-controls">
          {/* Transport Controls */}
          <div className="transport-controls">
            <button
              className="transport-button"
              onClick={() => dispatch({ type: 'SET_PLAYING', payload: !state.playback.isPlaying })}
              disabled={!activeScene}
            >
              {state.playback.isPlaying ? 'Stop' : 'Play'}
            </button>
          </div>

          {/* Volume Control */}
          <div className="volume-control">
            <label htmlFor="volume">Volume</label>
            <input
              id="volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={state.playback.volume}
              onChange={(e) => dispatch({ type: 'SET_VOLUME', payload: parseFloat(e.target.value) })}
            />
            <span className="volume-value">{Math.round(state.playback.volume * 100)}%</span>
          </div>

          {/* Undo/Redo */}
          <div className="undo-redo-controls">
            <button
              onClick={() => dispatch({ type: 'UNDO' })}
              disabled={!canUndo}
              title="Undo"
            >
              Undo
            </button>
            <button
              onClick={() => dispatch({ type: 'REDO' })}
              disabled={!canRedo}
              title="Redo"
            >
              Redo
            </button>
          </div>

          {/* Test Page Toggle */}
          <button
            className="test-page-button"
            onClick={() => dispatch({ type: 'TOGGLE_TEST_PAGE' })}
          >
            Engine Tests
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="main-content">
        {/* Video Display Area */}
        <div className="video-area">
          <VideoPlayer />
        </div>

        {/* Timeline and Strips Area */}
        <div className="timeline-strips-area">
          <div className="playhead-container">
            <div className="playhead-line" />
          </div>
          
          <div className="strips-placeholder">
            {activeScene ? (
              <div className="strips-info">
                <p>Strip canvas area</p>
                <p>Layers: {activeScene.layers.length} / 3</p>
                <p>Selected layer: {state.ui.selectedLayer}</p>
                {state.ui.selectedStrip && <p>Selected strip: {state.ui.selectedStrip}</p>}
              </div>
            ) : (
              <p>Load a video to see strips</p>
            )}
          </div>
        </div>

        {/* Layer Controls */}
        <div className="layer-controls">
          <h3>Layers</h3>
          {activeScene?.layers.map((layer, index) => (
            <div
              key={index}
              className={`layer-control ${state.ui.selectedLayer === index ? 'selected' : ''}`}
              onClick={() => dispatch({ type: 'SET_SELECTED_LAYER', payload: index })}
            >
              <div className="layer-header">
                <span>Layer {index + 1}</span>
                <button
                  className="mute-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({
                      type: 'UPDATE_LAYER',
                      sceneIndex: state.project.activeSceneIndex,
                      layerIndex: index,
                      layer: { muted: !layer.muted },
                    });
                  }}
                >
                  {layer.muted ? 'Unmute' : 'Mute'}
                </button>
              </div>
              <div className="layer-level">
                <label>Level</label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={layer.level}
                  onChange={(e) => {
                    dispatch({
                      type: 'UPDATE_LAYER',
                      sceneIndex: state.project.activeSceneIndex,
                      layerIndex: index,
                      layer: { level: parseFloat(e.target.value) },
                    });
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
                <span>{Math.round(layer.level * 100)}%</span>
              </div>
              {layer.cue && (
                <div className="layer-cue-info">
                  <p>Cue: Frame {layer.cue.startFrame} → {layer.cue.hitFrame} → {layer.cue.endFrame}</p>
                </div>
              )}
              {layer.snapshot && (
                <button
                  className="comparison-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'SET_COMPARISON_ACTIVE', payload: !state.ui.comparisonActive });
                  }}
                >
                  {state.ui.comparisonActive ? 'Hide' : 'Show'} Snapshot
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Identity Shelf */}
        <div className="identity-shelf">
          <h3>Identity Shelf</h3>
          <div className="identity-list">
            {state.project.identityShelf.length === 0 ? (
              <p className="empty-message">No identities saved yet</p>
            ) : (
              state.project.identityShelf.map((identity) => (
                <div key={identity.id} className="identity-item">
                  <span className="identity-name">{identity.name}</span>
                  <span className="identity-range">
                    {identity.recipeSettings.frequencyRange[0]}-
                    {identity.recipeSettings.frequencyRange[1]} Hz
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
