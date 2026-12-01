import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/StripCanvas.tsx';
let content = readFileSync(filePath, 'utf8');

// Replace the line where cue is set to use snapshot when comparison is active
content = content.replace(
  /if \(isSelected && layer\.cue\) \{\n        const cue = layer\.cue;/,
  `if (isSelected && layer.cue) {
        // Use snapshot if comparison is active and snapshot exists
        const cue = currentState.ui.comparisonActive && layer.snapshot ? layer.snapshot : layer.cue;`
);

writeFileSync(filePath, content, 'utf8');
console.log('Added comparison logic to StripCanvas');