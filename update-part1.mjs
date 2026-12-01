import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/StripCanvas.tsx';
let content = readFileSync(filePath, 'utf8');

// Insert film-strip background function right after the drawTimeline function
const filmStripFn = `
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
    const baseColor = isInCue && cue ? '#1a1715' : '#151312';
    const bandColor = '#0d0c0b';
    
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
    
    ctx.fillStyle = '#0a0a0a';
    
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
    ctx.strokeStyle = '#252320';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#3a3734';
    ctx.font = '9px "Courier New", monospace';
    ctx.textAlign = 'left';
    
    for (let t = Math.floor(startTime); t <= Math.ceil(endTime); t++) {
      if (t < 0) continue;
      const x = timeToX(t, viewport);
      
      ctx.beginPath();
      ctx.moveTo(x, stripY + BAND_HEIGHT);
      ctx.lineTo(x, stripY + height - BAND_HEIGHT);
      ctx.stroke();
      
      // Second number in top band
      ctx.fillText(\`\${t}s\`, x + 2, stripY + 9);
    }
  }, []);
`;

// Find the location after drawTimeline and insert film strip function
content = content.replace(
  /(  }, \[\]\);)\n\n(  \/\/ Helper: Draw waveform strip)/,
  `$1\n${filmStripFn}\n$2`
);

// Update curve colors to warm off-white
content = content.replace(/ctx\.strokeStyle = '#f4f1ed';/g, "ctx.strokeStyle = '#ede8dd';");

// Update dependency array for draw function
content = content.replace(
  /}, \[videoRef, drawTimeline, drawWaveformStrip, drawCurveStrip, drawMarkers, isDragging, dragTarget, hoveredMarker\]\);/,
  `}, [videoRef, drawTimeline, drawFilmStripBackground, drawWaveformStrip, drawCurveStrip, drawMarkers, isDragging, dragTarget, hoveredMarker]);`
);

// Update playhead to off-white
content = content.replace(
  /\/\/ Draw fixed center playhead\n    ctx\.strokeStyle = '#c41e3a';/,
  "// Draw fixed center playhead\n    ctx.strokeStyle = '#f4f1ed';"
);

writeFileSync(filePath, content, 'utf8');
console.log('Phase 1 complete: Added film-strip background function');