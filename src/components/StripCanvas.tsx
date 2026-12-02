import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { evaluateCurve } from '../engine/curves';
import { frameToSample, timeToFrame, frameSeekTime } from '../engine/timeline';
import { moveStart, moveEnd, moveHit } from '../engine/cue';
import { applyStrokeSegment } from '../engine/stroke';
import {
  createViewport,
  pointerToCanvas,
  timeToCurveX,
  pitchValueToPixel,
  pixelToPitchValue,
  intensityValueToPixel,
  pixelToIntensityValue,
  waveformValueToPixel,
  pixelToWaveformValue,
  timeToX,
  xToTime,
} from '../engine/stripGeometry';
import type { Cue, Curve, Point } from '../types';
import './StripCanvas.css';

// STRIP_HEIGHT is computed dynamically per frame
const SUMMARY_ROW_HEIGHT = 30;
const TIMELINE_HEIGHT = 40;
const MARKER_HIT_TOLERANCE = 10;
const WAVEFORM_POINT_COUNT = 129;
const CURVE_POINT_COUNT = 201;

interface StripCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement>;
}

export default function StripCanvas({ videoRef }: StripCanvasProps) {
  const { state, dispatch } = useAppContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  const [isDragging, setIsDragging] = useState(false);
  const [dragTarget, setDragTarget] = useState<{
    layerIndex: number;
    stripType: 'waveform' | 'pitch' | 'intensity' | 'marker' | 'timeline';
    markerType?: 'start' | 'hit' | 'end';
    dragCurve?: Curve;
    lastStrokeIdx?: number;
    lastStrokeY?: number;
  } | null>(null);
  const [hoveredMarker, setHoveredMarker] = useState<{
    layerIndex: number;
    markerType: 'start' | 'hit' | 'end';
  } | null>(null);

  // Keep state ref in sync
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const activeScene = state.project.scenes[state.project.activeSceneIndex];
  const selectedLayer = state.ui.selectedLayer;

  // Canvas sizing with ResizeObserver
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(entries => {
      const entry = entries[0];
      canvas.width = entry.contentRect.width * devicePixelRatio;
      canvas.height = entry.contentRect.height * devicePixelRatio;
    });
    
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // Helper: Resample curve to expected point count
  const resampleCurve = useCallback((curve: Curve, pointCount: number): Curve => {
    const points: Point[] = [];
    for (let i = 0; i < pointCount; i++) {
      const x = i / (pointCount - 1);
      const y = evaluateCurve(curve, x);
      points.push({ x, y });
    }
    return {
      ...curve,
      points,
    };
  }, []);

  // Helper: Draw timeline at top
  const drawTimeline = useCallback((
    ctx: CanvasRenderingContext2D,
    viewport: any,
    cue: Cue | null
  ) => {
    const height = TIMELINE_HEIGHT;
    const width = viewport.canvasWidth;
    
    // Background
    ctx.fillStyle = '#14110e';
    ctx.fillRect(0, 0, width, height);

    // Draw second ticks
    ctx.strokeStyle = '#2a2a2a';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#9a9184';
    ctx.font = '10px sans-serif';
    
    const startTime = viewport.centerTime - 3;
    const endTime = viewport.centerTime + 3;
    
    for (let t = Math.floor(startTime); t <= Math.ceil(endTime); t++) {
      if (t < 0) continue;
      const x = timeToX(t, viewport);
      ctx.beginPath();
      ctx.moveTo(x, height - 10);
      ctx.lineTo(x, height);
      ctx.stroke();
      ctx.fillText(`${t}s`, x + 2, height - 2);
    }

    // Draw cue markers on timeline if selected layer has cue
    if (cue) {
      const markers = [
        { frame: cue.startFrame, color: '#c8c5c0', label: 'Start' },
        { frame: cue.hitFrame, color: '#c41e3a', label: 'Hit' },
        { frame: cue.endFrame, color: '#c8c5c0', label: 'End' },
      ];

      markers.forEach(marker => {
        const time = frameToSample(marker.frame) / 48000;
        const x = timeToX(time, viewport);
        
        ctx.strokeStyle = marker.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
        
        ctx.fillStyle = marker.color;
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(marker.label, x + 3, 12);
      });
    }
  }, []);

  // Helper: Draw film-strip background with sprocket holes and frame lines
  const drawFilmStripBackground = useCallback((
    ctx: CanvasRenderingContext2D,
    stripY: number,
    height: number,
    cue: Cue | null,
    viewport: any,
    isInCue: boolean
  ) => {
    const width = viewport.canvasWidth;
    const BAND_HEIGHT = 12;
    
    // Film base color (warm dark)
    const baseColor = isInCue && cue ? '#2e2822' : '#26211c';
    const bandColor = '#14110e';
    
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, stripY, width, height);
    
    // Top and bottom darker bands
    ctx.fillStyle = bandColor;
    ctx.fillRect(0, stripY, width, BAND_HEIGHT);
    ctx.fillRect(0, stripY + height - BAND_HEIGHT, width, BAND_HEIGHT);
    
    // Sprocket holes - draw every 4 frames
    const HOLE_WIDTH = 9;
    const HOLE_HEIGHT = 6;
    const HOLE_RADIUS = 2;
    const FRAME_DURATION = 1 / 24; // seconds per frame
    const HOLE_INTERVAL = 4 * FRAME_DURATION; // every 4 frames
    
    ctx.fillStyle = '#cfc8ba';
    
    const startTime = viewport.centerTime - 3;
    const endTime = viewport.centerTime + 3;
    
    // Find first hole position
    let holeTime = Math.floor(startTime / HOLE_INTERVAL) * HOLE_INTERVAL;
    
    while (holeTime <= endTime) {
      const x = timeToX(holeTime, viewport);
      
      // Top band hole
      ctx.beginPath();
      ctx.roundRect(x - HOLE_WIDTH / 2, stripY + (BAND_HEIGHT - HOLE_HEIGHT) / 2, HOLE_WIDTH, HOLE_HEIGHT, HOLE_RADIUS);
      ctx.fill();
      
      // Bottom band hole
      ctx.beginPath();
      ctx.roundRect(x - HOLE_WIDTH / 2, stripY + height - BAND_HEIGHT + (BAND_HEIGHT - HOLE_HEIGHT) / 2, HOLE_WIDTH, HOLE_HEIGHT, HOLE_RADIUS);
      ctx.fill();
      
      holeTime += HOLE_INTERVAL;
    }
    
    // Faint frame lines every 24 frames (1 second) with second numbers
    ctx.strokeStyle = '#4a4239';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#9a9184';
    ctx.font = '9px "Courier New", monospace';
    ctx.textAlign = 'left';
    
    for (let t = Math.floor(startTime); t <= Math.ceil(endTime); t++) {
      if (t < 0) continue;
      const x = timeToX(t, viewport);
      
      ctx.beginPath();
      ctx.moveTo(x, stripY + BAND_HEIGHT);
      ctx.lineTo(x, stripY + height - BAND_HEIGHT);
      ctx.stroke();
    }
  }, []);

  // Helper: Draw waveform strip with tiles
  const drawWaveformStrip = useCallback((
    ctx: CanvasRenderingContext2D,
    curve: Curve,
    cue: Cue,
    stripY: number,
    viewport: any,
    stripHeight: number
  ) => {
    const height = stripHeight;
    
    const startSample = frameToSample(cue.startFrame);
    const endSample = frameToSample(cue.endFrame);
    const startTime = startSample / 48000;
    const endTime = endSample / 48000;
    
    const tileWidthPx = 120;
    const tileWidthTime = tileWidthPx / viewport.pixelsPerSecond;
    
    ctx.strokeStyle = '#ede8dd';
    ctx.lineWidth = 2;
    
    // Draw tiles
    let tileStartTime = Math.floor((viewport.centerTime - 3) / tileWidthTime) * tileWidthTime;
    while (tileStartTime < viewport.centerTime + 3) {
      if (tileStartTime + tileWidthTime >= startTime && tileStartTime <= endTime) {
        ctx.beginPath();
        let first = true;
        
        for (let i = 0; i <= 100; i++) {
          const t = tileStartTime + (i / 100) * tileWidthTime;
          if (t < startTime || t > endTime) continue;
          
          const phase = (i / 100);
          const value = evaluateCurve(curve, phase);
          
          const x = timeToX(t, viewport);
          const y = waveformValueToPixel(value, stripY, height);
          
          if (first) {
            ctx.moveTo(x, y);
            first = false;
          } else {
            ctx.lineTo(x, y);
          }
        }
        
        ctx.stroke();
      }
      
      tileStartTime += tileWidthTime;
    }
  }, []);

  // Helper: Draw pitch/intensity curve strip
  const drawCurveStrip = useCallback((
    ctx: CanvasRenderingContext2D,
    curve: Curve,
    cue: Cue,
    stripY: number,
    stripType: 'pitch' | 'intensity',
    viewport: any,
    stripHeight: number
  ) => {
    const height = stripHeight;
    
    const startSample = frameToSample(cue.startFrame);
    const endSample = frameToSample(cue.endFrame);
    
    ctx.strokeStyle = '#ede8dd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    let first = true;
    for (let sample = startSample; sample < endSample; sample += 100) {
      const time = sample / 48000;
      if (time < viewport.centerTime - 3 || time > viewport.centerTime + 3) continue;
      
      const curveX = timeToCurveX(time, cue, 48000);
      const value = evaluateCurve(curve, curveX);
      
      const x = timeToX(time, viewport);
      const y = stripType === 'pitch' 
        ? pitchValueToPixel(value, stripY, height)
        : intensityValueToPixel(value, stripY, height);
      
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    }
    
    ctx.stroke();
  }, []);

  // Helper: Draw markers on strip
  const drawMarkers = useCallback((
    ctx: CanvasRenderingContext2D,
    cue: Cue,
    layerIndex: number,
    stripY: number,
    viewport: any,
    stripHeight: number
  ) => {
    const height = stripHeight * 3;
    
    const markers = [
      { frame: cue.startFrame, color: '#c8c5c0', label: 'Start', type: 'start' as const },
      { frame: cue.hitFrame, color: '#c41e3a', label: 'Hit', type: 'hit' as const },
      { frame: cue.endFrame, color: '#c8c5c0', label: 'End', type: 'end' as const },
    ];

    markers.forEach(marker => {
      const time = frameToSample(marker.frame) / 48000;
      const x = timeToX(time, viewport);
      
      const isHovered = hoveredMarker?.layerIndex === layerIndex && hoveredMarker?.markerType === marker.type;
      const isDragged = isDragging && dragTarget?.stripType === 'marker' && dragTarget?.markerType === marker.type;
      
      ctx.strokeStyle = marker.color;
      ctx.lineWidth = isHovered || isDragged ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(x, stripY);
      ctx.lineTo(x, stripY + height);
      ctx.stroke();
      
      ctx.fillStyle = marker.color === '#c41e3a' ? '#c41e3a' : '#ede8dd';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText(marker.label, x + 3, stripY + 9);
      
      if (isHovered || isDragged) {
        ctx.fillStyle = '#ede8dd';
        ctx.font = '9px monospace';
        ctx.fillText(`F${marker.frame}`, x + 3, stripY + 20);
      }
    });
  }, [hoveredMarker, isDragging, dragTarget]);

  // Draw function called by RAF
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const currentState = stateRef.current;
    const scene = currentState.project.scenes[currentState.project.activeSceneIndex];
    if (!scene) return;

    const viewport = createViewport(width, video.currentTime);

    // Fill entire canvas with dark base color
    ctx.fillStyle = '#14110e';
    ctx.fillRect(0, 0, width, height);

    // Calculate dynamic strip height
    const canvasHeightPx = height / devicePixelRatio;
    const available = canvasHeightPx - TIMELINE_HEIGHT - 2 * SUMMARY_ROW_HEIGHT;
    const STRIP_HEIGHT = Math.max(70, Math.min(170, Math.floor(available / 3)));

    const selectedLayerIndex = currentState.ui.selectedLayer;
    const selectedLayerCue = scene.layers[selectedLayerIndex]?.cue || null;

    drawTimeline(ctx, viewport, selectedLayerCue);

    let yOffset = TIMELINE_HEIGHT;
    scene.layers.forEach((layer, layerIndex) => {
      const isSelected = layerIndex === selectedLayerIndex;

      if (isSelected) {
        // Always show three strips for selected layer
        const cue = layer.cue && (currentState.ui.comparisonActive && layer.snapshot ? layer.snapshot : layer.cue);
        
        // Waveform strip
        drawFilmStripBackground(ctx, yOffset, STRIP_HEIGHT, cue, viewport, !!cue);
        // Label with dark background plate
        const labelText = 'Wave shape';
        ctx.font = 'bold 10px sans-serif';
        const labelWidth = ctx.measureText(labelText).width + 8;
        ctx.fillStyle = '#14110e';
        ctx.fillRect(3, yOffset + 14, labelWidth, 12);
        ctx.fillStyle = '#ede8dd';
        ctx.fillText(labelText, 5, yOffset + 23);
        
        if (cue) {
          const waveformCurve = isDragging && dragTarget?.layerIndex === layerIndex && dragTarget?.stripType === 'waveform' && dragTarget.dragCurve
            ? dragTarget.dragCurve
            : cue.waveform;
          drawWaveformStrip(ctx, waveformCurve, cue, yOffset, viewport, STRIP_HEIGHT);
        }
        
        // Pitch strip
        yOffset += STRIP_HEIGHT;
        drawFilmStripBackground(ctx, yOffset, STRIP_HEIGHT, cue, viewport, !!cue);
        // Label with dark background plate
        const pitchLabelText = 'Pitch';
        ctx.font = 'bold 10px sans-serif';
        const pitchLabelWidth = ctx.measureText(pitchLabelText).width + 8;
        ctx.fillStyle = '#14110e';
        ctx.fillRect(3, yOffset + 14, pitchLabelWidth, 12);
        ctx.fillStyle = '#ede8dd';
        ctx.fillText(pitchLabelText, 5, yOffset + 23);
        
        if (cue) {
          const pitchCurve = isDragging && dragTarget?.layerIndex === layerIndex && dragTarget?.stripType === 'pitch' && dragTarget.dragCurve
            ? dragTarget.dragCurve
            : cue.pitch;
          drawCurveStrip(ctx, pitchCurve, cue, yOffset, 'pitch', viewport, STRIP_HEIGHT);
        } else {
          // Draw message in area to the right of playhead when no cue
          ctx.fillStyle = '#9a9184';
          ctx.font = '14px sans-serif';
          
          const message = 'Choose a recipe on the right to add a sound to this layer';
          const messageWidth = ctx.measureText(message).width;
          const availableWidth = (width / 2) - 24; // Right half minus 24px margin
          
          if (messageWidth > availableWidth) {
            // Split into two lines
            const line1 = 'Choose a recipe on the right to add';
            const line2 = 'a sound to this layer';
            ctx.textAlign = 'center';
            const messageX = width / 2 + (width / 4);
            ctx.fillText(line1, messageX, yOffset + STRIP_HEIGHT / 2 - 10);
            ctx.fillText(line2, messageX, yOffset + STRIP_HEIGHT / 2 + 10);
          } else {
            // Draw on one line
            ctx.textAlign = 'center';
            const messageX = width / 2 + (width / 4);
            ctx.fillText(message, messageX, yOffset + STRIP_HEIGHT / 2);
          }
          
          ctx.textAlign = 'left';
        }
        
        // Intensity strip
        yOffset += STRIP_HEIGHT;
        drawFilmStripBackground(ctx, yOffset, STRIP_HEIGHT, cue, viewport, !!cue);
        // Label with dark background plate
        const intensityLabelText = 'Loudness';
        ctx.font = 'bold 10px sans-serif';
        const intensityLabelWidth = ctx.measureText(intensityLabelText).width + 8;
        ctx.fillStyle = '#14110e';
        ctx.fillRect(3, yOffset + 14, intensityLabelWidth, 12);
        ctx.fillStyle = '#ede8dd';
        ctx.fillText(intensityLabelText, 5, yOffset + 23);
        
        if (cue) {
          const intensityCurve = isDragging && dragTarget?.layerIndex === layerIndex && dragTarget?.stripType === 'intensity' && dragTarget.dragCurve
            ? dragTarget.dragCurve
            : cue.intensity;
          drawCurveStrip(ctx, intensityCurve, cue, yOffset, 'intensity', viewport, STRIP_HEIGHT);
          
          // Draw markers over all three strips
          drawMarkers(ctx, cue, layerIndex, yOffset - STRIP_HEIGHT * 2, viewport, STRIP_HEIGHT);
        }
        
        yOffset += STRIP_HEIGHT;
      } else {
        // Summary row - thin film strip
        drawFilmStripBackground(ctx, yOffset, SUMMARY_ROW_HEIGHT, null, viewport, false);
        ctx.fillStyle = '#ede8dd';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText(`Layer ${layerIndex + 1}`, 5, yOffset + SUMMARY_ROW_HEIGHT / 2 + 3);
        
        if (layer.cue) {
          const startTime = frameToSample(layer.cue.startFrame) / 48000;
          const endTime = frameToSample(layer.cue.endFrame) / 48000;
          const startX = timeToX(startTime, viewport);
          const endX = timeToX(endTime, viewport);
          
          ctx.fillStyle = '#4CAF5066';
          ctx.fillRect(startX, yOffset + 2, endX - startX, SUMMARY_ROW_HEIGHT - 4);
        }
        
        yOffset += SUMMARY_ROW_HEIGHT;
      }
    });

    // Draw fixed center playhead
    ctx.strokeStyle = '#f4f1ed';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, height);
    ctx.stroke();

    rafRef.current = requestAnimationFrame(draw);
  }, [videoRef, drawTimeline, drawFilmStripBackground, drawWaveformStrip, drawCurveStrip, drawMarkers, isDragging, dragTarget, hoveredMarker]);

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

  // Helper: Get strip at Y position
  const getStripAtY = useCallback((y: number, stripHeight: number): {
    layerIndex: number;
    stripType: 'waveform' | 'pitch' | 'intensity';
    stripY: number;
  } | null => {
    let yOffset = TIMELINE_HEIGHT;
    
    for (let i = 0; i < activeScene.layers.length; i++) {
      const layer = activeScene.layers[i];
      const isSelected = i === selectedLayer;
      
      if (isSelected && layer.cue) {
        if (y >= yOffset && y < yOffset + stripHeight) {
          return { layerIndex: i, stripType: 'waveform', stripY: yOffset };
        }
        yOffset += stripHeight;
        
        if (y >= yOffset && y < yOffset + stripHeight) {
          return { layerIndex: i, stripType: 'pitch', stripY: yOffset };
        }
        yOffset += stripHeight;
        
        if (y >= yOffset && y < yOffset + stripHeight) {
          return { layerIndex: i, stripType: 'intensity', stripY: yOffset };
        }
        yOffset += stripHeight;
      } else {
        yOffset += SUMMARY_ROW_HEIGHT;
      }
    }
    
    return null;
  }, [activeScene, selectedLayer]);

  // Helper: Get marker at position
  const getMarkerAtPosition = useCallback((x: number, y: number, cue: Cue, stripY: number, stripHeight: number): 'start' | 'hit' | 'end' | null => {
    if (!videoRef.current) return null;
    
    const canvas = canvasRef.current;
    if (!canvas) return null;
    
    const viewport = createViewport(canvas.width, videoRef.current.currentTime);
    
    if (y < stripY || y > stripY + stripHeight * 3) return null;
    
    const markers = [
      { frame: cue.startFrame, type: 'start' as const },
      { frame: cue.hitFrame, type: 'hit' as const },
      { frame: cue.endFrame, type: 'end' as const },
    ];
    
    for (const marker of markers) {
      const time = frameToSample(marker.frame) / 48000;
      const markerX = timeToX(time, viewport);
      
      if (Math.abs(x - markerX) <= MARKER_HIT_TOLERANCE) {
        return marker.type;
      }
    }
    
    return null;
  }, [videoRef]);

  // Pointer handlers
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || !activeScene) return;

    const rect = canvas.getBoundingClientRect();
    const { x, y } = pointerToCanvas(e.clientX, e.clientY, rect, canvas);

    // Calculate dynamic strip height
    const canvasHeightPx = canvas.height / devicePixelRatio;
    const available = canvasHeightPx - TIMELINE_HEIGHT - 2 * SUMMARY_ROW_HEIGHT;
    const STRIP_HEIGHT = Math.max(70, Math.min(170, Math.floor(available / 3)));

    // Check timeline click
    if (y < TIMELINE_HEIGHT) {
      const viewport = createViewport(canvas.width, video.currentTime);
      const clickTime = xToTime(x, viewport);
      const clickFrame = timeToFrame(clickTime);
      
      if (clickFrame >= 0 && clickFrame < activeScene.durationFrames) {
        video.currentTime = frameSeekTime(clickFrame);
        dispatch({ type: 'SET_CURRENT_FRAME', payload: clickFrame });
        
        setIsDragging(true);
        setDragTarget({
          layerIndex: selectedLayer,
          stripType: 'timeline',
        });
        canvas.setPointerCapture(e.pointerId);
      }
      return;
    }

    const layer = activeScene.layers[selectedLayer];
    if (!layer || !layer.cue) return;

    // Check for marker hit
    const strip = getStripAtY(y, STRIP_HEIGHT);
    if (strip && strip.layerIndex === selectedLayer) {
      const markerType = getMarkerAtPosition(x, y, layer.cue, strip.stripY - (strip.stripType === 'waveform' ? 0 : strip.stripType === 'pitch' ? STRIP_HEIGHT : STRIP_HEIGHT * 2), STRIP_HEIGHT);
      
      if (markerType) {
        setIsDragging(true);
        setDragTarget({
          layerIndex: selectedLayer,
          stripType: 'marker',
          markerType,
        });
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      // Drawing on strip
      const pointCount = strip.stripType === 'waveform' ? WAVEFORM_POINT_COUNT : CURVE_POINT_COUNT;
      let curve = strip.stripType === 'waveform' ? layer.cue.waveform : strip.stripType === 'pitch' ? layer.cue.pitch : layer.cue.intensity;
      
      // Resample if wrong point count
      if (curve.points.length !== pointCount) {
        curve = resampleCurve(curve, pointCount);
      }

      const viewport = createViewport(canvas.width, video.currentTime);
      const clickTime = xToTime(x, viewport);
      
      let curveX: number;
      if (strip.stripType === 'waveform') {
        const startSample = frameToSample(layer.cue.startFrame);
        const endSample = frameToSample(layer.cue.endFrame);
        const cueDurationSamples = endSample - startSample;
        const cycleDurationSamples = cueDurationSamples / Math.max(1, Math.floor(cueDurationSamples / 2048));
        const clickSample = clickTime * 48000;
        const sampleInCue = clickSample - startSample;
        curveX = (sampleInCue % cycleDurationSamples) / cycleDurationSamples;
      } else {
        curveX = timeToCurveX(clickTime, layer.cue, 48000);
      }
      
      const curveY = strip.stripType === 'waveform'
        ? pixelToWaveformValue(y, strip.stripY, STRIP_HEIGHT)
        : strip.stripType === 'pitch'
          ? pixelToPitchValue(y, strip.stripY, STRIP_HEIGHT)
          : pixelToIntensityValue(y, strip.stripY, STRIP_HEIGHT);
      
      // Update curve point
      const newPoints = curve.points.map(p => ({...p}));
      const idx = Math.round(curveX * (pointCount - 1));
      if (idx >= 0 && idx < newPoints.length) {
        newPoints[idx] = { x: newPoints[idx].x, y: curveY };
      }
      
      setIsDragging(true);
      setDragTarget({
        layerIndex: selectedLayer,
        stripType: strip.stripType,
        dragCurve: { ...curve, points: newPoints },
        lastStrokeIdx: idx,
        lastStrokeY: curveY,
      });
      canvas.setPointerCapture(e.pointerId);
    }
  }, [activeScene, selectedLayer, videoRef, getStripAtY, getMarkerAtPosition, resampleCurve, dispatch]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || !activeScene) return;

    const rect = canvas.getBoundingClientRect();
    const { x, y } = pointerToCanvas(e.clientX, e.clientY, rect, canvas);

    // Calculate dynamic strip height
    const canvasHeightPx = canvas.height / devicePixelRatio;
    const available = canvasHeightPx - TIMELINE_HEIGHT - 2 * SUMMARY_ROW_HEIGHT;
    const STRIP_HEIGHT = Math.max(70, Math.min(170, Math.floor(available / 3)));

    if (!isDragging || !dragTarget) {
      // Hover detection
      const layer = activeScene.layers[selectedLayer];
      if (layer && layer.cue) {
        const strip = getStripAtY(y, STRIP_HEIGHT);
        if (strip && strip.layerIndex === selectedLayer) {
          const markerType = getMarkerAtPosition(x, y, layer.cue, strip.stripY - (strip.stripType === 'waveform' ? 0 : strip.stripType === 'pitch' ? STRIP_HEIGHT : STRIP_HEIGHT * 2), STRIP_HEIGHT);
          if (markerType) {
            setHoveredMarker({ layerIndex: selectedLayer, markerType });
          } else {
            setHoveredMarker(null);
          }
        } else {
          setHoveredMarker(null);
        }
      }
      return;
    }

    const layer = activeScene.layers[dragTarget.layerIndex];
    if (!layer || !layer.cue) return;

    if (dragTarget.stripType === 'timeline') {
      const viewport = createViewport(canvas.width, video.currentTime);
      const clickTime = xToTime(x, viewport);
      const clickFrame = timeToFrame(clickTime);
      
      if (clickFrame >= 0 && clickFrame < activeScene.durationFrames) {
        video.currentTime = frameSeekTime(clickFrame);
        dispatch({ type: 'SET_CURRENT_FRAME', payload: clickFrame });
      }
    } else if (dragTarget.stripType === 'marker') {
      // Marker drag - no action here, handled in pointerUp
    } else if (dragTarget.dragCurve) {
      // Drawing on strip
      const strip = getStripAtY(y, STRIP_HEIGHT);
      if (!strip || strip.stripType !== dragTarget.stripType) return;

      const viewport = createViewport(canvas.width, video.currentTime);
      const clickTime = xToTime(x, viewport);
      
      let curveX: number;
      if (strip.stripType === 'waveform') {
        const startSample = frameToSample(layer.cue.startFrame);
        const endSample = frameToSample(layer.cue.endFrame);
        const cueDurationSamples = endSample - startSample;
        const cycleDurationSamples = cueDurationSamples / Math.max(1, Math.floor(cueDurationSamples / 2048));
        const clickSample = clickTime * 48000;
        const sampleInCue = clickSample - startSample;
        curveX = (sampleInCue % cycleDurationSamples) / cycleDurationSamples;
      } else {
        curveX = timeToCurveX(clickTime, layer.cue, 48000);
      }
      
      const curveY = strip.stripType === 'waveform'
        ? pixelToWaveformValue(y, strip.stripY, STRIP_HEIGHT)
        : strip.stripType === 'pitch'
          ? pixelToPitchValue(y, strip.stripY, STRIP_HEIGHT)
          : pixelToIntensityValue(y, strip.stripY, STRIP_HEIGHT);
      
      const pointCount = strip.stripType === 'waveform' ? WAVEFORM_POINT_COUNT : CURVE_POINT_COUNT;
      const idx = Math.round(curveX * (pointCount - 1));
      
      if (idx >= 0 && idx < pointCount && dragTarget.lastStrokeIdx !== undefined && dragTarget.lastStrokeY !== undefined) {
        // Check for cycle jump in waveform strip
        if (strip.stripType === 'waveform') {
          const halfPoint = Math.floor(pointCount / 2);
          const jumped = Math.abs(idx - dragTarget.lastStrokeIdx) > halfPoint;
          
          if (jumped) {
            // Start new segment, don't interpolate across jump
            const newPoints = dragTarget.dragCurve.points.map(p => ({...p}));
            newPoints[idx] = { x: newPoints[idx].x, y: curveY };
            
            setDragTarget({
              ...dragTarget,
              dragCurve: { ...dragTarget.dragCurve, points: newPoints },
              lastStrokeIdx: idx,
              lastStrokeY: curveY,
            });
          } else {
            // Normal interpolation
            const newPoints = applyStrokeSegment(
              dragTarget.dragCurve.points,
              dragTarget.lastStrokeIdx,
              dragTarget.lastStrokeY,
              idx,
              curveY
            );
            
            setDragTarget({
              ...dragTarget,
              dragCurve: { ...dragTarget.dragCurve, points: newPoints },
              lastStrokeIdx: idx,
              lastStrokeY: curveY,
            });
          }
        } else {
          // Pitch and intensity strips - always interpolate
          const newPoints = applyStrokeSegment(
            dragTarget.dragCurve.points,
            dragTarget.lastStrokeIdx,
            dragTarget.lastStrokeY,
            idx,
            curveY
          );
          
          setDragTarget({
            ...dragTarget,
            dragCurve: { ...dragTarget.dragCurve, points: newPoints },
            lastStrokeIdx: idx,
            lastStrokeY: curveY,
          });
        }
      }
    }
  }, [isDragging, dragTarget, activeScene, selectedLayer, videoRef, getStripAtY, getMarkerAtPosition, dispatch]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || !activeScene) return;

    if (isDragging && dragTarget) {
      const layer = activeScene.layers[dragTarget.layerIndex];
      
      if (dragTarget.stripType === 'marker' && layer && layer.cue && dragTarget.markerType) {
        const rect = canvas.getBoundingClientRect();
        const { x } = pointerToCanvas(e.clientX, e.clientY, rect, canvas);
        
        const viewport = createViewport(canvas.width, video.currentTime);
        const clickTime = xToTime(x, viewport);
        const frame = timeToFrame(clickTime);
        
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
      } else if (dragTarget.dragCurve && layer && layer.cue) {
        // Apply curve changes
        let updatedCue = { ...layer.cue };
        if (dragTarget.stripType === 'waveform') {
          updatedCue.waveform = dragTarget.dragCurve;
        } else if (dragTarget.stripType === 'pitch') {
          updatedCue.pitch = dragTarget.dragCurve;
        } else if (dragTarget.stripType === 'intensity') {
          updatedCue.intensity = dragTarget.dragCurve;
        }
        
        dispatch({
          type: 'UPDATE_CUE',
          sceneIndex: state.project.activeSceneIndex,
          layerIndex: dragTarget.layerIndex,
          cue: updatedCue,
        });
      }
      
      canvas.releasePointerCapture(e.pointerId);
    }

    setIsDragging(false);
    setDragTarget(null);
  }, [isDragging, dragTarget, activeScene, videoRef, state.project.activeSceneIndex, dispatch]);

  if (!activeScene) {
    return <div className="strip-canvas-placeholder">No scene loaded</div>;
  }

  return (
    <canvas
      ref={canvasRef}
      className="strip-canvas"
      role="img"
      aria-label="Sound design strips showing waveform, pitch, and intensity curves with timeline and markers"
      width={1200}
      height={600}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    />
  );
}
