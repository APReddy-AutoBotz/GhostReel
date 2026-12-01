import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/StripCanvas.tsx';
let content = readFileSync(filePath, 'utf8');

// Update marker label positioning and colors
content = content.replace(
  /ctx\.fillStyle = marker\.color;\n      ctx\.font = 'bold 10px sans-serif';\n      ctx\.fillText\(marker\.label, x \+ 3, stripY \+ 12\);/,
  `ctx.fillStyle = marker.color === '#c41e3a' ? '#c41e3a' : '#ede8dd';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText(marker.label, x + 3, stripY + 9);`
);

// Update hover frame display
content = content.replace(
  /if \(isHovered \|\| isDragged\) \{\n        ctx\.fillStyle = '#fff';\n        ctx\.font = '12px sans-serif';\n        ctx\.fillText\(\`Frame \$\{marker\.frame\}\`, x \+ 3, stripY \+ 26\);/,
  `if (isHovered || isDragged) {
        ctx.fillStyle = '#ede8dd';
        ctx.font = '9px monospace';
        ctx.fillText(\`F\${marker.frame}\`, x + 3, stripY + 20);`
);

writeFileSync(filePath, content, 'utf8');
console.log('Phase 3 complete: Updated marker labels');