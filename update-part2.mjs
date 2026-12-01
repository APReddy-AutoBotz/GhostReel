import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/StripCanvas.tsx';
let content = readFileSync(filePath, 'utf8');

// Replace the old background drawing with film strip background for selected layer
content = content.replace(
  /if \(isSelected && layer\.cue\) \{\n        const cue = layer\.cue;\n        \n        \/\/ Background\n        ctx\.fillStyle = '#121212';\n        ctx\.fillRect\(0, yOffset, width, STRIP_HEIGHT \* 3\);/,
  `if (isSelected && layer.cue) {
        const cue = layer.cue;
        
        // No explicit background - will be drawn by film strip function per strip`
);

// Replace waveform strip background
content = content.replace(
  /\/\/ Waveform strip\n        ctx\.fillStyle = '#121212';\n        ctx\.fillRect\(0, yOffset, width, STRIP_HEIGHT\);\n        ctx\.strokeStyle = '#2a2a2a';\n        ctx\.lineWidth = 1;\n        ctx\.strokeRect\(0, yOffset, width, STRIP_HEIGHT\);\n        ctx\.fillStyle = '#ede8dd';\n        ctx\.font = '12px sans-serif';\n        ctx\.fillText\('Wave shape', 5, yOffset \+ 15\);/,
  `// Waveform strip
        drawFilmStripBackground(ctx, yOffset, STRIP_HEIGHT, cue, viewport, true);
        ctx.fillStyle = '#ede8dd';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText('Wave shape', 5, yOffset + 9);`
);

// Replace pitch strip background
content = content.replace(
  /\/\/ Pitch strip\n        yOffset \+= STRIP_HEIGHT;\n        ctx\.fillStyle = '#121212';\n        ctx\.fillRect\(0, yOffset, width, STRIP_HEIGHT\);\n        ctx\.strokeRect\(0, yOffset, width, STRIP_HEIGHT\);\n        ctx\.fillStyle = '#ede8dd';\n        ctx\.fillText\('Pitch', 5, yOffset \+ 15\);/,
  `// Pitch strip
        yOffset += STRIP_HEIGHT;
        drawFilmStripBackground(ctx, yOffset, STRIP_HEIGHT, cue, viewport, true);
        ctx.fillStyle = '#ede8dd';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText('Pitch', 5, yOffset + 9);`
);

// Replace intensity strip background
content = content.replace(
  /\/\/ Intensity strip\n        yOffset \+= STRIP_HEIGHT;\n        ctx\.fillStyle = '#121212';\n        ctx\.fillRect\(0, yOffset, width, STRIP_HEIGHT\);\n        ctx\.strokeRect\(0, yOffset, width, STRIP_HEIGHT\);\n        ctx\.fillStyle = '#ede8dd';\n        ctx\.fillText\('Loudness', 5, yOffset \+ 15\);/,
  `// Intensity strip
        yOffset += STRIP_HEIGHT;
        drawFilmStripBackground(ctx, yOffset, STRIP_HEIGHT, cue, viewport, true);
        ctx.fillStyle = '#ede8dd';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText('Loudness', 5, yOffset + 9);`
);

// Replace summary row background
content = content.replace(
  /\/\/ Summary row\n        ctx\.fillStyle = '#0f0f0f';\n        ctx\.fillRect\(0, yOffset, width, SUMMARY_ROW_HEIGHT\);\n        ctx\.strokeStyle = '#1a1a1a';\n        ctx\.lineWidth = 1;\n        ctx\.strokeRect\(0, yOffset, width, SUMMARY_ROW_HEIGHT\);\n        ctx\.fillStyle = '#c8c5c0';\n        ctx\.font = '10px sans-serif';\n        ctx\.fillText\(\`Layer \$\{layerIndex \+ 1\}\`, 5, yOffset \+ SUMMARY_ROW_HEIGHT \/ 2 \+ 3\);/,
  `// Summary row - thin film strip
        drawFilmStripBackground(ctx, yOffset, SUMMARY_ROW_HEIGHT, null, viewport, false);
        ctx.fillStyle = '#ede8dd';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText(\`Layer \${layerIndex + 1}\`, 5, yOffset + SUMMARY_ROW_HEIGHT / 2 + 3);`
);

writeFileSync(filePath, content, 'utf8');
console.log('Phase 2 complete: Replaced backgrounds with film-strip');