import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { evaluateCurve } from '../engine/curves';
import { frameToSample } from '../engine/timeline';
import { moveStart, moveEnd, moveHit } from '../engine/cue';
import type { Cue, Curve, Point } from '../types';
import './StripCanvas.css';

const STRIP_HEIGHT = 120; // Height for each full strip
const SUMMARY_ROW_HEIGHT = 30; // Height for thin summary rows
const TIMELINE_HEIGHT = 40; // Height for timeline under video
const PIXELS_PER_SECOND = 100; // Horizontal scale
const MARKER_HIT_TOLERANCE = 10; // pixels
const WAVEFORM_POINT_COUNT = 129; // 0, 1/128, 2/128, ..., 1.0
const CURVE_POINT_COUNT = 201; // 0, 0.005, 0.01, ..., 1.0

interface StripCanvasProps {
  videoTime: number; // Current video time in seconds
}

export default function StripCanvas({ videoTime }: StripCanvasProps) {
  const { state, dispatch } = useAppContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragTarget, setDragTarget] = useState<{
    layerIndex: number;
    stripType: 'waveform' | 'pitch' | 'intensity' | 'marker';
    markerType?: 'start' | 'hit' | 'end';
    lastPointerX?: number;
    lastPointerY?: number;
  } | null>(null);
  const [hoveredMarker, setHoveredMarker] = useState<{
    layerIndex: number;
    markerType: 'start' | 'hit' | 'end';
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
  }, [activeScene, selectedLayer, videoTime, hoveredMarker, isDragging, dragTarget]);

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
    drawMarkers(ctx, cue, selectedLayer, y, height, centerX, scrollOffset);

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
    layerIndex: number,
    y: number,
    height: number,
    centerX: number,
    scrollOffset: number
  ) {
    const markers = [
      { frame: cue.startFrame, color: '#FF9800', label: 'S', type: 'start' as const },
      { frame: cue.hitFrame, color: '#F44336', label: 'H', type: 'hit' as const },
      { frame: cue.endFrame, color: '#9C27B0', label: 'E', type: 'end' as const },
    ];

    markers.forEach(marker => {
      const time = frameToSample(marker.frame) / 48000;
      const x = centerX + (time * PIXELS_PER_SECOND) - scrollOffset;
      
      const isHovered = hoveredMarker?.layerIndex === layerIndex && hoveredMarker?.markerType === marker.type;
      const isDragged = isDragging && dragTarget?.stripType === 'marker' && dragTarget?.markerType === marker.type;
      
      // Draw marker line
      ctx.strokeStyle = marker.color;
      ctx.lineWidth = isHovered || isDragged ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + height);
      ctx.stroke();
      
      // Draw marker label
      ctx.fillStyle = marker.color;
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(marker.label, x + 3, y + 12);
      
      // Show frame number when hovered or dragging
      if (isHovered || isDragged) {
        ctx.fillStyle = '#fff';
        ctx.font = '12px sans-serif';
        ctx.fillText(`Frame ${marker.frame}`, x + 3, y + 26);
      }
    });
  }

  // Helper: Convert canvas X to frame number
  const canvasXToFrame = useCallback((canvasX: number, centerX: number, scrollOffset: number): number => {
    const time = (canvasX - centerX + scrollOffset) / PIXELS_PER_SECOND;
    return Math.floor(time * 24); // 24 fps
  }, []);

  // Helper: Convert canvas Y to curve value
  const canvasYToCurveValue = useCallback((
    canvasY: number,
    stripY: number,
    stripHeight: number,
    min: number,
    max: number
  ): number => {
    const relativeY = canvasY - stripY;
    const normalizedY = 1 - (relativeY / stripHeight); // Flip: top = 1, bottom = 0
    const value = min + normalizedY * (max - min);
    return Math.max(min, Math.min(max, value));
  }, []);

  // Helper: Update curve points in a range
  const updateCurvePoints = useCallback((
    curve: Curve,
    fromX: number,
    toX: number,
    value: number,
    pointCount: number
  ): Curve => {
    const points: Point[] = [...curve.points];
    
    // Ensure curve has correct number of points
    if (points.length !== pointCount) {
      // Initialize with correct spacing
      points.length = 0;
      for (let i = 0; i < pointCount; i++) {
        points.push({
          x: i / (pointCount - 1),
          y: 0.5, // Default middle value
        });
      }
    }
    
    // Update points in range
    const startIdx = Math.max(0, Math.floor(fromX * (pointCount - 1)));
    const endIdx = Math.min(pointCount - 1, Math.ceil(toX * (pointCount - 1)));
    
    for (let i = startIdx; i <= endIdx; i++) {
      const x = i / (pointCount - 1);
      if (x >= fromX && x <= toX) {
        points[i] = { x, y: value };
      }
    }
    
    return {
      ...curve,
      points,
    };
  }, []);

  // Helper: Interpolate between two pointer positions and update curve
  const interpolateCurveUpdate = useCallback((
    curve: Curve,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    pointCount: number,
    isWaveform: boolean = false,
    cue?: Cue
  ): Curve => {
    const points: Point[] = [...curve.points];
    
    // Ensure curve has correct number of points
    if (points.length !== pointCount) {
      points.length = 0;
      for (let i = 0; i < pointCount; i++) {
        points.push({
          x: i / (pointCount - 1),
          y: 0.5,
        });
      }
    }
    
    if (isWaveform && cue) {
      // For waveform, convert time-based X to phase-based X
      const startSample = frameToSample(cue.startFrame);
      const endSample = frameToSample(cue.endFrame);
      const cueDurationSamples = endSample - startSample;
      const cyclesPerCue = Math.max(1, Math.floor(cueDurationSamples / 2048));
      const cycleDurationSamples = cueDurationSamples / cyclesPerCue;
      
      // Convert fromX and toX (time-based 0-1) to phase (0-1 within single cycle)
      const fromSample = startSample + fromX * cueDurationSamples;
      const toSample = startSample + toX * cueDurationSamples;
      
      const fromPhase = ((fromSample - startSample) % cycleDurationSamples) / cycleDurationSamples;
      const toPhase = ((toSample - startSample) % cycleDurationSamples) / cycleDurationSamples;
      
      // Update all points between fromPhase and toPhase
      const startPhase = Math.min(fromPhase, toPhase);
      const endPhase = Math.max(fromPhase, toPhase);
      
      const startIdx = Math.max(0, Math.floor(startPhase * (pointCount - 1)));
      const endIdx = Math.min(pointCount - 1, Math.ceil(endPhase * (pointCount - 1)));
      
      for (let i = startIdx; i <= endIdx; i++) {
        const phase = i / (pointCount - 1);
        
        // Linear interpolation between fromY and toY
        const t = fromPhase === toPhase ? 0 : (phase - fromPhase) / (toPhase - fromPhase);
        const y = fromY + t * (toY - fromY);
        
        points[i] = { x: phase, y };
      }
      
    } else {
      // For pitch/intensity, use time-based X directly
      const startX = Math.max(0, Math.min(fromX, toX));
      const endX = Math.min(1, Math.max(fromX, toX));
      
      const startIdx = Math.max(0, Math.floor(startX * (pointCount - 1)));
      const endIdx = Math.min(pointCount - 1, Math.ceil(endX * (pointCount - 1)));
      
      for (let i = startIdx; i <= endIdx; i++) {
        const x = i / (pointCount - 1);
        
        // Linear interpolation between fromY and toY
        const t = fromX === toX ? 0 : (x - fromX) / (toX - fromX);
        const y = fromY + t * (toY - fromY);
        
        points[i] = { x, y };
      }
    }
    
    return {
      ...curve,
      points,
    };
  }, []);

  // Helper: Get marker at position
  const getMarkerAtPosition = useCallback((
    x: number,
    y: number,
    cue: Cue,
    layerY: number,
    stripCount: number,
    centerX: number,
    scrollOffset: number
  ): 'start' | 'hit' | 'end' | null => {
    const stripHeight = STRIP_HEIGHT;
    const totalStripHeight = stripHeight * stripCount;
    
    // Check if Y is within strip area
    if (y < layerY || y > layerY + totalStripHeight) return null;
    
    const markers = [
      { frame: cue.startFrame, type: 'start' as const },
      { frame: cue.hitFrame, type: 'hit' as const },
      { frame: cue.endFrame, type: 'end' as const },
    ];
    
    for (const marker of markers) {
      const time = frameToSample(marker.frame) / 48000;
      const markerX = centerX + (time * PIXELS_PER_SECOND) - scrollOffset;
      
      if (Math.abs(x - markerX) <= MARKER_HIT_TOLERANCE) {
        return marker.type;
      }
    }
    
    return null;
  }, []);

  // Helper: Detect which strip was clicked
  const getStripAtPosition = useCallback((
    y: number,
    layerIndex: number
  ): { stripType: 'waveform' | 'pitch' | 'intensity'; stripY: number } | null => {
    let yOffset = TIMELINE_HEIGHT;
    
    // Calculate Y offset for this layer
    for (let i = 0; i < activeScene.layers.length; i++) {
      const layer = activeScene.layers[i];
      const isSelected = i === selectedLayer;
      
      if (isSelected && layer.cue) {
        if (i === layerIndex) {
          // This is the selected layer - check which strip
          if (y >= yOffset && y < yOffset + STRIP_HEIGHT) {
            return { stripType: 'waveform', stripY: yOffset };
          }
          yOffset += STRIP_HEIGHT;
          
          if (y >= yOffset && y < yOffset + STRIP_HEIGHT) {
            return { stripType: 'pitch', stripY: yOffset };
          }
          yOffset += STRIP_HEIGHT;
          
          if (y >= yOffset && y < yOffset + STRIP_HEIGHT) {
            return { stripType: 'intensity', stripY: yOffset };
          }
          return null;
        }
        yOffset += STRIP_HEIGHT * 3;
      } else {
        yOffset += SUMMARY_ROW_HEIGHT;
      }
    }
    
    return null;
  }, [activeScene, selectedLayer]);

  // Mouse interaction handlers
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = canvas.width / 2;
    const scrollOffset = videoTime * PIXELS_PER_SECOND;

    const layer = activeScene.layers[selectedLayer];
    if (!layer || !layer.cue) return;

    // Check for marker hit first
    const markerType = getMarkerAtPosition(x, y, layer.cue, TIMELINE_HEIGHT, 3, centerX, scrollOffset);
    
    if (markerType) {
      setIsDragging(true);
      setDragTarget({
        layerIndex: selectedLayer,
        stripType: 'marker',
        markerType,
        lastPointerX: x,
        lastPointerY: y,
      });
      return;
    }

    // Check for strip drawing
    const strip = getStripAtPosition(y, selectedLayer);
    
    if (strip) {
      setIsDragging(true);
      
      // Calculate curve X and Y at this position
      const curveX = canvasXToFrame(x, centerX, scrollOffset) / 24 / (frameToSample(activeScene.durationFrames) / 48000);
      const min = strip.stripType === 'waveform' ? -1 : 0;
      const max = strip.stripType === 'waveform' ? 1 : 1;
      const curveY = canvasYToCurveValue(y, strip.stripY, STRIP_HEIGHT, min, max);
      
      setDragTarget({
        layerIndex: selectedLayer,
        stripType: strip.stripType,
        lastPointerX: x,
        lastPointerY: y,
      });
      
      // Start drawing immediately
      const pointCount = strip.stripType === 'waveform' ? WAVEFORM_POINT_COUNT : CURVE_POINT_COUNT;
      let updatedCue = { ...layer.cue };
      
      if (strip.stripType === 'waveform') {
        updatedCue.waveform = updateCurvePoints(updatedCue.waveform, curveX, curveX, curveY, pointCount);
      } else if (strip.stripType === 'pitch') {
        updatedCue.pitch = updateCurvePoints(updatedCue.pitch, curveX, curveX, curveY, pointCount);
      } else {
        updatedCue.intensity = updateCurvePoints(updatedCue.intensity, curveX, curveX, curveY, pointCount);
      }
      
      dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: state.project.activeSceneIndex,
        layerIndex: selectedLayer,
        cue: updatedCue,
      });
    }
  }, [activeScene, selectedLayer, videoTime, canvasXToFrame, canvasYToCurveValue, updateCurvePoints, getMarkerAtPosition, getStripAtPosition, state.project.activeSceneIndex, dispatch]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = canvas.width / 2;
    const scrollOffset = videoTime * PIXELS_PER_SECOND;

    if (!isDragging || !dragTarget) {
      // Hover detection for markers
      const layer = activeScene.layers[selectedLayer];
      if (layer && layer.cue) {
        const markerType = getMarkerAtPosition(x, y, layer.cue, TIMELINE_HEIGHT, 3, centerX, scrollOffset);
        if (markerType) {
          setHoveredMarker({ layerIndex: selectedLayer, markerType });
        } else {
          setHoveredMarker(null);
        }
      }
      return;
    }

    const layer = activeScene.layers[dragTarget.layerIndex];
    if (!layer || !layer.cue) return;

    if (dragTarget.stripType === 'marker') {
      // Dragging a marker - update visual feedback
      setDragTarget({ ...dragTarget, lastPointerX: x, lastPointerY: y });
      
    } else {
      // Drawing on a strip
      const strip = getStripAtPosition(y, dragTarget.layerIndex);
      if (!strip || strip.stripType !== dragTarget.stripType) return;
      
      // Calculate curve coordinates
      const time = (x - centerX + scrollOffset) / PIXELS_PER_SECOND;
      const curveX = Math.max(0, Math.min(1, time / (frameToSample(activeScene.durationFrames) / 48000)));
      
      const min = strip.stripType === 'waveform' ? -1 : 0;
      const max = strip.stripType === 'waveform' ? 1 : 1;
      const curveY = canvasYToCurveValue(y, strip.stripY, STRIP_HEIGHT, min, max);
      
      // Get previous position for interpolation
      const lastX = dragTarget.lastPointerX || x;
      const lastY = dragTarget.lastPointerY || y;
      const lastTime = (lastX - centerX + scrollOffset) / PIXELS_PER_SECOND;
      const lastCurveX = Math.max(0, Math.min(1, lastTime / (frameToSample(activeScene.durationFrames) / 48000)));
      const lastCurveY = canvasYToCurveValue(lastY, strip.stripY, STRIP_HEIGHT, min, max);
      
      // Interpolate and update curve
      const pointCount = strip.stripType === 'waveform' ? WAVEFORM_POINT_COUNT : CURVE_POINT_COUNT;
      let updatedCue = { ...layer.cue };
      
      if (strip.stripType === 'waveform') {
        updatedCue.waveform = interpolateCurveUpdate(updatedCue.waveform, lastCurveX, lastCurveY, curveX, curveY, pointCount, true, updatedCue);
      } else if (strip.stripType === 'pitch') {
        updatedCue.pitch = interpolateCurveUpdate(updatedCue.pitch, lastCurveX, lastCurveY, curveX, curveY, pointCount, false);
      } else {
        updatedCue.intensity = interpolateCurveUpdate(updatedCue.intensity, lastCurveX, lastCurveY, curveX, curveY, pointCount, false);
      }
      
      dispatch({
        type: 'UPDATE_CUE',
        sceneIndex: state.project.activeSceneIndex,
        layerIndex: dragTarget.layerIndex,
        cue: updatedCue,
      });
      
      setDragTarget({ ...dragTarget, lastPointerX: x, lastPointerY: y });
    }
  }, [isDragging, dragTarget, activeScene, selectedLayer, videoTime, canvasXToFrame, canvasYToCurveValue, interpolateCurveUpdate, getMarkerAtPosition, getStripAtPosition, state.project.activeSceneIndex, dispatch]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging || !dragTarget) return;

    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;

    if (dragTarget.stripType === 'marker') {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const centerX = canvas.width / 2;
      const scrollOffset = videoTime * PIXELS_PER_SECOND;
      const frame = canvasXToFrame(x, centerX, scrollOffset);
      
      const layer = activeScene.layers[dragTarget.layerIndex];
      if (layer && layer.cue && dragTarget.markerType) {
        let updatedCue: Cue;
        
        if (dragTarget.markerType === 'start') {
          updatedCue = moveStart(layer.cue, frame, activeScene.durationFrames);
        } else if (dragTarget.markerType === 'end') {
          updatedCue = moveEnd(layer.cue, frame, activeScene.durationFrames);
        } else {
          updatedCue = moveHit(layer.cue, frame, activeScene.durationFrames);
        }
        
        dispatch({
          type: 'UPDATE_CUE',
          sceneIndex: state.project.activeSceneIndex,
          layerIndex: dragTarget.layerIndex,
          cue: updatedCue,
        });
      }
    }
    
    // Trigger re-render after edit
    // TODO: Call renderCoordinator here
    
    setIsDragging(false);
    setDragTarget(null);
  }, [isDragging, dragTarget, activeScene, videoTime, canvasXToFrame, state.project.activeSceneIndex, dispatch]);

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
