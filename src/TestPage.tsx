// Enhanced test page for GhostReel audio engine
// REQ-B1.6, REQ-G1.1, REQ-B2.1

import { useState, useRef, useEffect } from 'react';
import { getStarterRecipes } from './data/recipes';
import { renderScene } from './engine/synthesis';
import { encodeWAV } from './engine/wav';
import { getAudioLatency, getMeasuredDelay } from './playback/sync';
import { setUserSyncOffset } from './playback/playback';
import type { Scene, Cue, Curve } from './types';

function TestPage() {
  const [selectedRecipe, setSelectedRecipe] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [waveformPoints, setWaveformPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [latencyInfo, setLatencyInfo] = useState<{ baseLatency: number; outputLatency: number; total: number } | null>(null);
  const [syncOffset, setSyncOffset] = useState<number>(() => {
    const saved = localStorage.getItem('ghostreel_sync_offset');
    return saved ? parseFloat(saved) : 0;
  });
  const [detailedLatency, setDetailedLatency] = useState<{
    sampleRate: number;
    baseLatency: number;
    outputLatency: number;
    measuredDelay: number | null;
    userOffset: number;
    totalLatency: number;
  } | null>(null);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const latencyIntervalRef = useRef<number | null>(null);
  
  const recipes = getStarterRecipes();
  
  // Apply sync offset on mount and when it changes
  useEffect(() => {
    setUserSyncOffset(syncOffset);
    localStorage.setItem('ghostreel_sync_offset', syncOffset.toString());
  }, [syncOffset]);
  
  // Update detailed latency readout once per second
  useEffect(() => {
    if (!audioContextRef.current || !isPlaying) {
      if (latencyIntervalRef.current) {
        clearInterval(latencyIntervalRef.current);
        latencyIntervalRef.current = null;
      }
      return;
    }
    
    const updateLatency = () => {
      const ctx = audioContextRef.current;
      if (!ctx) return;
      
      const measuredDelay = getMeasuredDelay(ctx);
      const totalLatency = getAudioLatency(ctx, syncOffset);
      
      setDetailedLatency({
        sampleRate: ctx.sampleRate,
        baseLatency: ctx.baseLatency * 1000,
        outputLatency: (ctx.outputLatency || 0) * 1000,
        measuredDelay: measuredDelay !== null ? measuredDelay * 1000 : null,
        userOffset: syncOffset,
        totalLatency: totalLatency * 1000,
      });
    };
    
    updateLatency(); // Update immediately
    latencyIntervalRef.current = window.setInterval(updateLatency, 1000);
    
    return () => {
      if (latencyIntervalRef.current) {
        clearInterval(latencyIntervalRef.current);
        latencyIntervalRef.current = null;
      }
    };
  }, [isPlaying, syncOffset]);
  
  // Initialize waveform from first recipe
  useEffect(() => {
    if (waveformPoints.length === 0) {
      setWaveformPoints(recipes[selectedRecipe].waveform.points);
    }
  }, [recipes, selectedRecipe, waveformPoints.length]);
  
  // Draw waveform on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const width = canvas.width;
    const height = canvas.height;
    
    // Clear canvas
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, width, height);
    
    // Draw grid
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    
    // Horizontal lines
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    
    ctx.beginPath();
    ctx.moveTo(0, height / 4);
    ctx.lineTo(width, height / 4);
    ctx.moveTo(0, (3 * height) / 4);
    ctx.lineTo(width, (3 * height) / 4);
    ctx.strokeStyle = '#222';
    ctx.stroke();
    
    // Draw waveform
    if (waveformPoints.length > 0) {
      ctx.strokeStyle = '#0a84ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      for (let i = 0; i < waveformPoints.length; i++) {
        const point = waveformPoints[i];
        const x = point.x * width;
        const y = height / 2 - (point.y * height) / 2;
        
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      
      ctx.stroke();
      
      // Draw points
      ctx.fillStyle = '#0a84ff';
      for (const point of waveformPoints) {
        const x = point.x * width;
        const y = height / 2 - (point.y * height) / 2;
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [waveformPoints]);
  
  // Handle canvas click to add/update points
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / canvas.width;
    const y = -((e.clientY - rect.top - canvas.height / 2) / (canvas.height / 2));
    
    // Clamp y to [-1, 1]
    const clampedY = Math.max(-1, Math.min(1, y));
    
    // Find if clicking near existing point
    const threshold = 0.03;
    const nearbyIndex = waveformPoints.findIndex(
      p => Math.abs(p.x - x) < threshold
    );
    
    if (nearbyIndex >= 0) {
      // Update existing point
      const newPoints = [...waveformPoints];
      newPoints[nearbyIndex] = { x: waveformPoints[nearbyIndex].x, y: clampedY };
      setWaveformPoints(newPoints);
    } else {
      // Add new point and sort by x
      const newPoints = [...waveformPoints, { x, y: clampedY }];
      newPoints.sort((a, b) => a.x - b.x);
      setWaveformPoints(newPoints);
    }
  };
  
  // Load recipe
  const loadRecipe = (index: number) => {
    setSelectedRecipe(index);
    setWaveformPoints(recipes[index].waveform.points);
  };
  
  // Build test cue from current recipe and waveform
  const buildTestCue = (): Cue => {
    const recipe = recipes[selectedRecipe];
    
    const waveform: Curve = {
      points: waveformPoints,
      interpolation: 'linear',
    };
    
    return {
      identityId: recipe.id,
      startFrame: 0,
      hitFrame: 24, // 1 second at 24 fps
      endFrame: 48, // 2 seconds at 24 fps
      waveform,
      pitch: recipe.defaultPitch,
      intensity: recipe.defaultIntensity,
      recipeSettings: recipe.recipeSettings,
    };
  };
  
  // Build test scene
  const buildTestScene = (): Scene => {
    const cue = buildTestCue();
    
    return {
      videoSource: { type: 'bundled', name: 'test' },
      frameRate: 24,
      durationFrames: 72, // 3 seconds
      layers: [
        {
          cue,
          level: 1.0,
          muted: false,
          snapshot: null,
        },
      ],
    };
  };
  
  // Play audio via Web Audio
  const playAudio = async () => {
    if (isPlaying) {
      stopAudio();
      return;
    }
    
    try {
      // Create AudioContext if needed
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContext({ latencyHint: 'interactive' });
      }
      
      const audioContext = audioContextRef.current;
      
      // Resume if suspended
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      // Update latency info
      const latency = getAudioLatency(audioContext);
      setLatencyInfo({
        baseLatency: audioContext.baseLatency * 1000,
        outputLatency: (audioContext.outputLatency || 0) * 1000,
        total: latency * 1000,
      });
      
      // Build scene and render
      const scene = buildTestScene();
      const result = renderScene(scene, 48000);
      
      // Create AudioBuffer from mono samples
      const audioBuffer = audioContext.createBuffer(1, result.samples.length, 48000);
      audioBuffer.copyToChannel(result.samples, 0);
      
      // Create and start source node
      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContext.destination);
      source.onended = () => {
        setIsPlaying(false);
        sourceNodeRef.current = null;
      };
      
      source.start();
      sourceNodeRef.current = source;
      setIsPlaying(true);
      
    } catch (error) {
      console.error('Error playing audio:', error);
      alert('Failed to play audio. See console for details.');
    }
  };
  
  // Stop audio
  const stopAudio = () => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch (error) {
        // Ignore error if already stopped
      }
      sourceNodeRef.current = null;
    }
    setIsPlaying(false);
  };
  
  // Export WAV
  const exportWAV = () => {
    try {
      const scene = buildTestScene();
      const result = renderScene(scene, 48000);
      
      const blob = encodeWAV(result.samples, 48000);
      
      // Download
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ghostreel_test_${recipes[selectedRecipe].name.toLowerCase().replace(/\s+/g, '_')}.wav`;
      a.click();
      URL.revokeObjectURL(url);
      
      if (result.reductionDb !== 0) {
        alert(`WAV exported successfully!\nPeak reduction applied: ${result.reductionDb.toFixed(2)} dB`);
      } else {
        alert('WAV exported successfully!');
      }
    } catch (error) {
      console.error('Error exporting WAV:', error);
      alert('Failed to export WAV. See console for details.');
    }
  };
  
  // Clear waveform
  const clearWaveform = () => {
    setWaveformPoints([
      { x: 0.0, y: 0.0 },
      { x: 1.0, y: 0.0 },
    ]);
  };
  
  return (
    <div style={{ padding: '20px', fontFamily: 'system-ui, sans-serif', backgroundColor: '#0a0a0a', color: '#fff', minHeight: '100vh' }}>
      <h1>GhostReel Engine Test Page</h1>
      <p style={{ color: '#888' }}>Test the audio engine with the three starter recipes</p>
      
      <div style={{ marginTop: '30px' }}>
        <h2>Select Recipe</h2>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {recipes.map((recipe, index) => (
            <button
              key={recipe.id}
              onClick={() => loadRecipe(index)}
              style={{
                padding: '10px 20px',
                backgroundColor: selectedRecipe === index ? '#0a84ff' : '#333',
                color: '#fff',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontSize: '14px',
              }}
            >
              {recipe.name}
            </button>
          ))}
        </div>
        
        <div style={{ marginTop: '15px', padding: '15px', backgroundColor: '#1a1a1a', borderRadius: '4px' }}>
          <h3 style={{ marginTop: 0 }}>{recipes[selectedRecipe].name}</h3>
          <p style={{ color: '#888', fontSize: '14px' }}>
            Frequency: {recipes[selectedRecipe].recipeSettings.frequencyRange[0]}-{recipes[selectedRecipe].recipeSettings.frequencyRange[1]} Hz
            <br />
            Gain: {recipes[selectedRecipe].recipeSettings.gainRange[0]}-{recipes[selectedRecipe].recipeSettings.gainRange[1]}
          </p>
        </div>
      </div>
      
      <div style={{ marginTop: '30px' }}>
        <h2>Waveform Editor</h2>
        <p style={{ color: '#888', fontSize: '14px' }}>Click on the canvas to add or modify points</p>
        <canvas
          ref={canvasRef}
          width={800}
          height={300}
          onClick={handleCanvasClick}
          style={{
            border: '1px solid #333',
            cursor: 'crosshair',
            borderRadius: '4px',
            display: 'block',
          }}
        />
        <div style={{ marginTop: '10px', display: 'flex', gap: '10px' }}>
          <button
            onClick={clearWaveform}
            style={{
              padding: '8px 16px',
              backgroundColor: '#444',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            Clear Waveform
          </button>
          <span style={{ color: '#888', fontSize: '14px', lineHeight: '32px' }}>
            Points: {waveformPoints.length}
          </span>
        </div>
      </div>
      
      <div style={{ marginTop: '30px' }}>
        <h2>Playback</h2>
        
        {/* Sync Offset Control */}
        <div style={{ marginBottom: '15px', padding: '15px', backgroundColor: '#1a1a1a', borderRadius: '4px' }}>
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 'bold' }}>
            Preview sync offset (ms)
          </label>
          <p style={{ color: '#888', fontSize: '12px', marginTop: 0, marginBottom: '10px' }}>
            Positive values make audio earlier. Range: -300 to +300 ms. Only affects live and file-check playback, never export.
          </p>
          <input
            type="number"
            value={syncOffset}
            onChange={(e) => setSyncOffset(parseFloat(e.target.value) || 0)}
            min={-300}
            max={300}
            step={5}
            style={{
              width: '100px',
              padding: '8px',
              fontSize: '14px',
              backgroundColor: '#2a2a2a',
              color: '#fff',
              border: '1px solid #444',
              borderRadius: '4px',
            }}
          />
          <span style={{ marginLeft: '10px', color: '#888', fontSize: '14px' }}>ms</span>
        </div>
        
        {/* Detailed Latency Readout */}
        {detailedLatency && (
          <div style={{ marginBottom: '15px', padding: '15px', backgroundColor: '#1a1a1a', borderRadius: '4px', fontSize: '13px', fontFamily: 'monospace' }}>
            <div style={{ marginBottom: '5px' }}>
              <strong>Latency Monitor</strong> (updated every 1s while playing)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '200px auto', gap: '5px', marginTop: '10px' }}>
              <span style={{ color: '#888' }}>Context sample rate:</span>
              <span>{detailedLatency.sampleRate} Hz</span>
              
              <span style={{ color: '#888' }}>Base latency:</span>
              <span>{detailedLatency.baseLatency.toFixed(2)} ms</span>
              
              <span style={{ color: '#888' }}>Output latency:</span>
              <span>{detailedLatency.outputLatency.toFixed(2)} ms</span>
              
              <span style={{ color: '#888' }}>Measured delay:</span>
              <span>{detailedLatency.measuredDelay !== null ? `${detailedLatency.measuredDelay.toFixed(2)} ms` : 'N/A'}</span>
              
              <span style={{ color: '#888' }}>User offset:</span>
              <span>{detailedLatency.userOffset.toFixed(0)} ms</span>
              
              <span style={{ color: '#888' }}>Total latency used:</span>
              <span style={{ fontWeight: 'bold', color: '#0a84ff' }}>{detailedLatency.totalLatency.toFixed(2)} ms</span>
            </div>
          </div>
        )}
        
        {latencyInfo && !detailedLatency && (
          <div style={{ marginBottom: '15px', padding: '10px', backgroundColor: '#1a1a1a', borderRadius: '4px', fontSize: '14px' }}>
            <strong>Audio Latency:</strong> baseLatency = {latencyInfo.baseLatency.toFixed(2)} ms, outputLatency = {latencyInfo.outputLatency.toFixed(2)} ms, total = {latencyInfo.total.toFixed(2)} ms
          </div>
        )}
        
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={playAudio}
            style={{
              padding: '12px 24px',
              backgroundColor: isPlaying ? '#ff3b30' : '#34c759',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '16px',
              fontWeight: 'bold',
            }}
          >
            {isPlaying ? 'Stop' : 'Play'}
          </button>
          
          <button
            onClick={exportWAV}
            style={{
              padding: '12px 24px',
              backgroundColor: '#0a84ff',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '16px',
              fontWeight: 'bold',
            }}
          >
            Export WAV
          </button>
        </div>
        <p style={{ color: '#888', fontSize: '14px', marginTop: '10px' }}>
          Test duration: 3 seconds (72 frames @ 24 fps)
          <br />
          Cue: start=0, hit=24 (1s), end=48 (2s)
        </p>
      </div>
    </div>
  );
}

export default TestPage;
