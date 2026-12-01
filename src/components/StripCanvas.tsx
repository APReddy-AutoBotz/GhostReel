import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { evaluateCurve } from '../engine/curves';
import { frameToSample, timeToFrame, frameSeekTime } from '../engine/timeline';
import { moveStart, moveEnd, moveHit } from '../engine/cue';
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
} from '../engine/stripGeometry';
import type { Cue, Curve, Point } from '../types';
import './StripCanvas.css';

const STRIP_HEIGHT = 120;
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
    width: number,
    cue: Cue | null
  ) => {
    const height = TIMELINE_HEIGHT;
    
    // Background
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, width, height);

    // Draw second ticks
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#888';
    ctx.font = '10px sans-serif';
    
    const startTime = viewport.centerTime - 3;
    const endTime = viewport.centerTime + 3;
    const centerX = width / 2;
    
    for (let t = Math.floor(startTime); t <= Math.ceil(endTime); t++) {
      if (t < 0) continue;
      const x = centerX + (t - viewport.centerTime) * viewport.pixelsPerSecond;
      ctx.beginPath();
      ctx.moveTo(x, height - 10);
      ctx.lineTo(x, height);
      ctx.stroke();
      ctx.fillText(`${t}s`, x + 2, height - 2);
    }

    // Draw cue markers on timeline if selected layer has cue
    if (cue) {
      const markers = [
        { frame: cue.startFrame, color: '#FF9800', label: 'Start' },
        { frame: cue.hitFrame, color: '#F44336', label: 'Hit' },
        { frame: cue.endFrame, color: '#9C27B0', label: 'End' },
      ];

      markers.forEach(marker => {
        const time = frameToSample(marker.frame) / 48000;
        const x = centerX + (time - viewport.centerTime) * viewport.pixelsPerSecond;
        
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

  // Helper: Draw waveform strip with tiles
  const drawWaveformStrip = useCallback((
    ctx: CanvasRenderingContext2D,
    curve: Curve,
    cue: Cue,
    stripY: number,
    viewport: any,
    width: number
  ) => {
    const height = STRIP_HEIGHT;
    const centerX = width / 2;
    
    const startSample = frameToSample(cue.startFrame);
    const endSample = frameToSample(cue.endFrame);
    const startTime = startSample / 48000;
    const endTime = endSample / 48000;
    
    const tileWidthPx = 120;
    const tileWidthTime = tileWidthPx / viewport.pixelsPerSecond;
    
    ctx.strokeStyle = '#4CAF50';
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
          
          const x = centerX + (t - viewport.centerTime) * viewport.pixelsPerSecond;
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
    width: number
  ) => {
    const height = STRIP_HEIGHT;
    const centerX = width / 2;
    
    const startSample = frameToSample(cue.startFrame);
    const endSample = frameToSample(cue.endFrame);
    
    ctx.strokeStyle = '#2196F3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    let first = true;
    for (let sample = startSample; sample < endSample; sample += 100) {
      const time = sample / 48000;
      if (time < viewport.centerTime - 3 || time > viewport.centerTime + 3) continue;
      
      const curveX = timeToCurveX(time, cue, 48000);
      const value = evaluateCurve(curve, curveX);
      
      const x = centerX + (time - viewport.centerTime) * viewport.pixelsPerSecond;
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

    // Draw curve points
    ctx.fillStyle = '#2196F3';
    curve.points.forEach(point => {
      const time = timeToCurveX(point.x, cue, 48000) * (endSample - startSample) / 48000 + startSample / 48000;
      const x = centerX + (time - viewport.centerTime) * viewport.pixelsPerSecond;
      
      if (x < -10 || x > width + 10) return;
      
      const y = stripType === 'pitch'
        ? pitchValueToPixel(point.y, stripY, height)
        : intensityValueToPixel(point.y, stripY, height);
      
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }, []);

  // Helper: Draw markers on strip
  const drawMarkers = useCallback((
    ctx: CanvasRenderingContext2D,
    cue: Cue,
    layerIndex: number,
    stripY: number,
    viewport: any,
    width: number
  ) => {
    const height = STRIP_HEIGHT * 3;
    const centerX = width / 2;
    
    const markers = [
      { frame: cue.startFrame, color: '#FF9800', label: 'Start', type: 'start' as const },
      { frame: cue.hitFrame, color: '#F44336', label: 'Hit', type: 'hit' as const },
      { frame: cue.endFrame, color: '#9C27B0', label: 'End', type: 'end' as const },
    ];

    markers.forEach(marker => {
      const time = frameToSample(marker.frame) / 48000;
      const x = centerX + (time - viewport.centerTime) * viewport.pixelsPerSecond;
      
      const isHovered = hoveredMarker?.layerIndex === layerIndex && hoveredMarker?.markerType === marker.type;
      const isDragged = isDragging && dragTarget?.stripType === 'marker' && dragTarget?.markerType === marker.type;
      
      ctx.strokeStyle = marker.color;
      ctx.lineWidth = isHovered || isDragged ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(x, stripY);
      ctx.lineTo(x, stripY + height);
      ctx.stroke();
      
      ctx.fillStyle = marker.color;
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(marker.label, x + 3, stripY + 12);
      
      if (isHovered || isDragged) {
        ctx.fillStyle = '#fff';
        ctx.font = '12px sans-serif';
        ctx.fillText(`Frame ${marker.frame}`, x + 3, stripY + 26);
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

    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, width, height);

    const selectedLayerIndex = currentState.ui.selectedLayer;
    const selectedLayerCue = scene.layers[selectedLayerIndex]?.cue || null;

    drawTimeline(ctx, viewport, width, selectedLayerCue);

    let yOffset = TIMELINE_HEIGHT;
    scene.layers.forEach((layer, layerIndex) => {
      const isSelected = layerIndex === selectedLayerIndex;

      if (isSelected && layer.cue) {
        const cue = layer.cue;
        
        // Background
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(0, yOffset, width, STRIP_HEIGHT * 3);
        
        // Waveform strip
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(0, yOffset, width, STRIP_HEIGHT);
        ctx.strokeStyle = '#444';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, yOffset, width, STRIP_HEIGHT);
        ctx.fillStyle = '#aaa';
        ctx.font = '12px sans-serif';
        ctx.fillText('WAVEFORM', 5, yOffset + 15);
        
        const waveformCurve = isDragging && dragTarget?.layerIndex === layerIndex && dragTarget?.stripType === 'waveform' && dragTarget.dragCurve
          ? dragTarget.dragCurve
          : cue.waveform;
        drawWaveformStrip(ctx, waveformCurve, cue, yOffset, viewport, width);
        
        // Pitch strip
        yOffset += STRIP_HEIGHT;
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(0, yOffset, width, STRIP_HEIGHT);
        ctx.strokeRect(0, yOffset, width, STRIP_HEIGHT);
        ctx.fillStyle = '#aaa';
        ctx.fillText('PITCH', 5, yOffset + 15);
        
        const pitchCurve = isDragging && dragTarget?.layerIndex === layerIndex && dragTarget?.stripType === 'pitch' && dragTarget.dragCurve
          ? dragTarget.dragCurve
          : cue.pitch;
        drawCurveStrip(ctx, pitchCurve, cue, yOffset, 'pitch', viewport, width);
        
        // Intensity strip
        yOffset += STRIP_HEIGHT;
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(0, yOffset, width, STRIP_HEIGHT);
        ctx.strokeRect(0, yOffset, width, STRIP_HEIGHT);
        ctx.fillStyle = '#aaa';
        ctx.fillText('INTENSITY', 5, yOffset + 15);
        
        const intensityCurve = isDragging && dragTarget?.layerIndex === layerIndex && dragTarget?.stripType === 'intensity' && dragTarget.dragCurve
          ? dragTarget.dragCurve
          : cue.intensity;
        drawCurveStrip(ctx, intensityCurve, cue, yOffset, 'intensity', viewport, width);
        
        // Draw markers over all three strips
        drawMarkers(ctx, cue, layerIndex, yOffset - STRIP_HEIGHT * 2, viewport, width);
        
        yOffset += STRIP_HEIGHT;
      } else {
        // Summary row
        ctx.fillStyle = '#222';
        ctx.fillRect(0, yOffset, width, SUMMARY_ROW_HEIGHT);
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, yOffset, width, SUMMARY_ROW_HEIGHT);
        ctx.fillStyle = '#888';
        ctx.font = '10px sans-serif';
        ctx.fillText(`Layer ${layerIndex + 1}`, 5, yOffset + SUMMARY_ROW_HEIGHT / 2 + 3);
        
        if (layer.cue) {
          const startTime = frameToSample(layer.cue.startFrame) / 48000;
          const endTime = frameToSample(layer.cue.endFrame) / 48000;
          const centerX = width / 2;
          const startX = centerX + (startTime - viewport.centerTime) * viewport.pixelsPerSecond;
          const endX = centerX + (endTime - viewport.centerTime) * viewport.pixelsPerSecond;
          
          ctx.fillStyle = '#4CAF5066';
          ctx.fillRect(startX, yOffset + 2, endX - startX, SUMMARY_ROW_HEIGHT - 4);
        }
        
        yOffset += SUMMARY_ROW_HEIGHT;
      }
    });

    // Draw fixed center playhead
    ctx.strokeStyle = '#ff4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, height);
    ctx.stroke();

    rafRef.current = requestAnimationFrame(draw);
  }, [videoRef, drawTimeline, drawWaveformStrip, drawCurveStrip, drawMarkers, isDragging, dragTarget, hoveredMarker]);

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
  const getStripAtY = useCallback((y: number): {
    layerIndex: number;
    stripType: 'waveform' | 'pitch' | 'intensity';
    stripY: number;
  } | null => {
    let yOffset = TIMELINE_HEIGHT;
    
    for (let i = 0; i < activeScene.layers.length; i++) {
      const layer = activeScene.layers[i];
      const isSelected = i === selectedLayer;
      
      if (isSelected && layer.cue) {
        if (y >= yOffset && y < yOffset + STRIP_HEIGHT) {
          return { layerIndex: i, stripType: 'waveform', stripY: yOffset };
        }
        yOffset += STRIP_HEIGHT;
        
        if (y >= yOffset && y < yOffset + STRIP_HEIGHT) {
          return { layerIndex: i, stripType: 'pitch', stripY: yOffset };
        }
        yOffset += STRIP_HEIGHT;
        
        if (y >= yOffset && y < yOffset + STRIP_HEIGHT) {
          return { layerIndex: i, stripType: 'intensity', stripY: yOffset };
        }
        yOffset += STRIP_HEIGHT;
      } else {
        yOffset += SUMMARY_ROW_HEIGHT;
      }
    }
    
    return null;
  }, [activeScene, selectedLayer]);

  // Helper: Get marker at position
  const getMarkerAtPosition = useCallback((x: number, y: number, cue: Cue, stripY: number): 'start' | 'hit' | 'end' | null => {
    if (!videoRef.current) return null;
    
    const canvas = canvasRef.current;
    if (!canvas) return null;
    
    const viewport = createViewport(canvas.width, videoRef.current.currentTime);
    const centerX = canvas.width / 2;
    
    if (y < stripY || y > stripY + STRIP_HEIGHT * 3) return null;
    
    const markers = [
      { frame: cue.startFrame, type: 'start' as const },
      { frame: cue.hitFrame, type: 'hit' as const },
      { frame: cue.endFrame, type: 'end' as const },
    ];
    
    for (const marker of markers) {
      const time = frameToSample(marker.frame) / 48000;
      const markerX = centerX + (time - viewport.centerTime) * viewport.pixelsPerSecond;
      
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

    // Check timeline click
    if (y < TIMELINE_HEIGHT) {
      const viewport = createViewport(canvas.width, video.currentTime);
      const centerX = canvas.width / 2;
      const clickTime = viewport.centerTime + (x - centerX) / viewport.pixelsPerSecond;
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
    const strip = getStripAtY(y);
    if (strip && strip.layerIndex === selectedLayer) {
      const markerType = getMarkerAtPosition(x, y, layer.cue, strip.stripY - (strip.stripType === 'waveform' ? 0 : strip.stripType === 'pitch' ? STRIP_HEIGHT : STRIP_HEIGHT * 2));
      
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
      const centerX = canvas.width / 2;
      const clickTime = viewport.centerTime + (x - centerX) / viewport.pixelsPerSecond;
      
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

    if (!isDragging || !dragTarget) {
      // Hover detection
      const layer = activeScene.layers[selectedLayer];
      if (layer && layer.cue) {
        const strip = getStripAtY(y);
        if (strip && strip.layerIndex === selectedLayer) {
          const markerType = getMarkerAtPosition(x, y, layer.cue, strip.stripY - (strip.stripType === 'waveform' ? 0 : strip.stripType === 'pitch' ? STRIP_HEIGHT : STRIP_HEIGHT * 2));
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
      const centerX = canvas.width / 2;
      const clickTime = viewport.centerTime + (x - centerX) / viewport.pixelsPerSecond;
      const clickFrame = timeToFrame(clickTime);
      
      if (clickFrame >= 0 && clickFrame < activeScene.durationFrames) {
        video.currentTime = frameSeekTime(clickFrame);
        dispatch({ type: 'SET_CURRENT_FRAME', payload: clickFrame });
      }
    } else if (dragTarget.stripType === 'marker') {
      // Marker drag - no action here, handled in pointerUp
    } else if (dragTarget.dragCurve) {
      // Drawing on strip
      const strip = getStripAtY(y);
      if (!strip || strip.stripType !== dragTarget.stripType) return;

      const viewport = createViewport(canvas.width, video.currentTime);
      const centerX = canvas.width / 2;
      const clickTime = viewport.centerTime + (x - centerX) / viewport.pixelsPerSecond;
      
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
      const newPoints = dragTarget.dragCurve.points.map(p => ({...p}));
      const idx = Math.round(curveX * (pointCount - 1));
      if (idx >= 0 && idx < newPoints.length) {
        newPoints[idx] = { x: newPoints[idx].x, y: curveY };
      }
      
      setDragTarget({
        ...dragTarget,
        dragCurve: { ...dragTarget.dragCurve, points: newPoints },
      });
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
        const centerX = canvas.width / 2;
        const clickTime = viewport.centerTime + (x - centerX) / viewport.pixelsPerSecond;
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
      width={1200}
      height={600}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    />
  );
}
