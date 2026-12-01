import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { evaluateCurve } from '../engine/curves';
import { frameToSample } from '../engine/timeline';
import type { Cue, Curve } from '../types';
import './StripCanvas.css';

const STRIP_HEIGHT = 120; // Height for each full strip
const SUMMARY_ROW_HEIGHT = 30; // Height for thin summary rows
const TIMELINE_HEIGHT = 40; // Height for timeline under video
const PIXELS_PER_SECOND = 100; // Horizontal scale

interface StripCanvasProps {
  videoTime: number; // Current video time in seconds
}

export default function StripCanvas({ videoTime }: StripCanvasProps) {
  const { state } = useAppContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragTarget, setDragTarget] = useState<{
    layerIndex: number;
    stripType: 'waveform' | 'pitch' | 'intensity' | 'marker';
    markerType?: 'start' | 'hit' | 'end';
    pointIndex?: number;
  } | null>(null);

  const activeScene = state.project.scenes[state.project.activeSceneIndex];
  const selectedLayer = state.ui.selectedLayer;

  // Draw function called by RAF
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear canvas
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, width, height);

    // Calculate scroll offset (center playhead)
    const centerX = width / 2;
    const scrollOffset = videoTime * PIXELS_PER_SECOND;

    // Draw each layer
    let yOffset = TIMELINE_HEIGHT;
    activeScene.layers.forEach((layer, layerIndex) => {
      const isSelected = layerIndex === selectedLayer;

      if (isSelected && layer.cue) {
        // Draw full three strips for selected layer
        drawFullStrip(ctx, layer.cue, 'waveform', yOffset, width, centerX, scrollOffset);
        yOffset += STRIP_HEIGHT;
        
        drawFullStrip(ctx, layer.cue, 'pitch', yOffset, width, centerX, scrollOffset);
        yOffset += STRIP_HEIGHT;
        
        drawFullStrip(ctx, layer.cue, 'intensity', yOffset, width, centerX, scrollOffset);
        yOffset += STRIP_HEIGHT;
      } else {
        // Draw thin summary row
        drawSummaryRow(ctx, layer.cue, layerIndex, yOffset, width, centerX, scrollOffset);
        yOffset += SUMMARY_ROW_HEIGHT;
      }
    });

    // Draw fixed center playhead
    ctx.strokeStyle = '#ff4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerX, 0);
    ctx.lineTo(centerX, height);
    ctx.stroke();

    rafRef.current = requestAnimationFrame(draw);
  }, [activeScene, selectedLayer, videoTime]);

  // Start RAF loop
  useEffect(() => {
    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [draw]);

  // Helper: Draw full strip
  function drawFullStrip(
    ctx: CanvasRenderingContext2D,
    cue: Cue,
    stripType: 'waveform' | 'pitch' | 'intensity',
    y: number,
    width: number,
    centerX: number,
    scrollOffset: number
  ) {
    const height = STRIP_HEIGHT;
    
    // Background
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(0, y, width, height);

    // Strip border
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, y, width, height);

    // Get curve
    const curve = stripType === 'waveform' ? cue.waveform : stripType === 'pitch' ? cue.pitch : cue.intensity;

    // Draw curve
    if (stripType === 'waveform') {
      drawWaveformStrip(ctx, curve, cue, y, height, width, centerX, scrollOffset);
    } else {
      drawCurveStrip(ctx, curve, cue, y, height, width, centerX, scrollOffset);
    }

    // Draw markers
    drawMarkers(ctx, cue, y, height, centerX, scrollOffset);

    // Label
    ctx.fillStyle = '#aaa';
    ctx.font = '12px sans-serif';
    ctx.fillText(stripType.toUpperCase(), 5, y + 15);
  }

  // Helper: Draw waveform strip (tiled single-cycle)
  function drawWaveformStrip(
    ctx: CanvasRenderingContext2D,
    curve: Curve,
    cue: Cue,
    y: number,
    height: number,
    width: number,
    centerX: number,
    scrollOffset: number
  ) {
    const startSample = frameToSample(cue.startFrame);
    const endSample = frameToSample(cue.endFrame);
    const cueDurationSamples = endSample - startSample;
    
    // Tile the waveform across cue duration
    const cyclesPerCue = Math.max(1, Math.floor(cueDurationSamples / 2048));
    const cycleDurationSamples = cueDurationSamples / cyclesPerCue;
    
    ctx.strokeStyle = '#4CAF50';
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    let first = true;
    for (let sample = startSample; sample < endSample; sample += 100) {
      const sampleTime = sample / 48000;
      const x = centerX + (sampleTime * PIXELS_PER_SECOND) - scrollOffset;
      
      if (x < -10 || x > width + 10) continue;
      
      // Determine position within cycle
      const sampleInCue = sample - startSample;
      const phase = (sampleInCue % cycleDurationSamples) / cycleDurationSamples;
      
      // Evaluate waveform at this phase
      const value = evaluateCurve(curve, phase);
      const plotY = y + height / 2 - (value * height * 0.4);
      
      if (first) {
        ctx.moveTo(x, plotY);
        first = false;
      } else {
        ctx.lineTo(x, plotY);
      }
    }
    
    ctx.stroke();
  }

  // Helper: Draw pitch/intensity curve strip
  function drawCurveStrip(
    ctx: CanvasRenderingContext2D,
    curve: Curve,
    cue: Cue,
    y: number,
    height: number,
    width: number,
    centerX: number,
    scrollOffset: number
  ) {
    const startSample = frameToSample(cue.startFrame);
    const endSample = frameToSample(cue.endFrame);
    
    ctx.strokeStyle = '#2196F3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    let first = true;
    for (let sample = startSample; sample < endSample; sample += 100) {
      const sampleTime = sample / 48000;
      const x = centerX + (sampleTime * PIXELS_PER_SECOND) - scrollOffset;
      
      if (x < -10 || x > width + 10) continue;
      
      // Map sample to curve x (normalized 0-1)
      const sampleInCue = sample - startSample;
      const cueDuration = endSample - startSample;
      const hitSample = frameToSample(cue.hitFrame);
      const hitInCue = hitSample - startSample;
      
      let curveX: number;
      if (sampleInCue <= hitInCue) {
        // Pre-hit: map to [0, 0.5]
        curveX = (sampleInCue / hitInCue) * 0.5;
      } else {
        // Post-hit: map to [0.5, 1]
        const postHitDuration = cueDuration - hitInCue;
        const postHitSample = sampleInCue - hitInCue;
        curveX = 0.5 + (postHitSample / postHitDuration) * 0.5;
      }
      
      const value = evaluateCurve(curve, curveX);
      const plotY = y + height - (value * height * 0.8) - (height * 0.1);
      
      if (first) {
        ctx.moveTo(x, plotY);
        first = false;
      } else {
        ctx.lineTo(x, plotY);
      }
    }
    
    ctx.stroke();

    // Draw curve points
    ctx.fillStyle = '#2196F3';
    curve.points.forEach(point => {
      // Map curve x to sample position
      const hitSample = frameToSample(cue.hitFrame);
      const startSample = frameToSample(cue.startFrame);
      const endSample = frameToSample(cue.endFrame);
      
      let sample: number;
      if (point.x <= 0.5) {
        sample = startSample + (point.x / 0.5) * (hitSample - startSample);
      } else {
        sample = hitSample + ((point.x - 0.5) / 0.5) * (endSample - hitSample);
      }
      
      const sampleTime = sample / 48000;
      const x = centerX + (sampleTime * PIXELS_PER_SECOND) - scrollOffset;
      
      if (x < -10 || x > width + 10) return;
      
      const plotY = y + height - (point.y * height * 0.8) - (height * 0.1);
      
      ctx.beginPath();
      ctx.arc(x, plotY, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Helper: Draw summary row
  function drawSummaryRow(
    ctx: CanvasRenderingContext2D,
    cue: Cue | null,
    layerIndex: number,
    y: number,
    width: number,
    centerX: number,
    scrollOffset: number
  ) {
    const height = SUMMARY_ROW_HEIGHT;
    
    // Background
    ctx.fillStyle = '#222';
    ctx.fillRect(0, y, width, height);

    // Border
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, y, width, height);

    // Label
    ctx.fillStyle = '#888';
    ctx.font = '10px sans-serif';
    ctx.fillText(`Layer ${layerIndex + 1}`, 5, y + height / 2 + 3);

    if (cue) {
      // Draw simple waveform representation
      const startTime = frameToSample(cue.startFrame) / 48000;
      const endTime = frameToSample(cue.endFrame) / 48000;
      const startX = centerX + (startTime * PIXELS_PER_SECOND) - scrollOffset;
      const endX = centerX + (endTime * PIXELS_PER_SECOND) - scrollOffset;
      
      ctx.fillStyle = '#4CAF5066';
      ctx.fillRect(startX, y + 2, endX - startX, height - 4);
    }
  }

  // Helper: Draw markers
  function drawMarkers(
    ctx: CanvasRenderingContext2D,
    cue: Cue,
    y: number,
    height: number,
    centerX: number,
    scrollOffset: number
  ) {
    const markers = [
      { frame: cue.startFrame, color: '#FF9800', label: 'S' },
      { frame: cue.hitFrame, color: '#F44336', label: 'H' },
      { frame: cue.endFrame, color: '#9C27B0', label: 'E' },
    ];

    markers.forEach(marker => {
      const time = frameToSample(marker.frame) / 48000;
      const x = centerX + (time * PIXELS_PER_SECOND) - scrollOffset;
      
      // Draw marker line
      ctx.strokeStyle = marker.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + height);
      ctx.stroke();
      
      // Draw marker label
      ctx.fillStyle = marker.color;
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(marker.label, x + 3, y + 12);
    });
  }

  // Mouse interaction handlers
  const handlePointerDown = useCallback((_e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;

    // TODO: Detect which strip/marker was clicked
    // For now, just set dragging state
    setIsDragging(true);
  }, [activeScene]);

  const handlePointerMove = useCallback((_e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging || !dragTarget) return;

    // TODO: Update curve points or move markers based on drag
  }, [isDragging, dragTarget]);

  const handlePointerUp = useCallback(() => {
    if (isDragging) {
      setIsDragging(false);
      setDragTarget(null);
      
      // TODO: Trigger re-render after edit
    }
  }, [isDragging]);

  if (!activeScene) {
    return <div className="strip-canvas-placeholder">No scene loaded</div>;
  }

  return (
    <canvas
      ref={canvasRef}
      className="strip-canvas"
      width={1200}
      height={600}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    />
  );
}
