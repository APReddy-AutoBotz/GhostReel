const fs = require('fs');

// Read the file
let content = fs.readFileSync('src/components/AppShell.tsx', 'utf8');

// Find and replace the mis-encoded arrow
// Looking for the pattern with any characters between the braces
const lines = content.split('\n');
let fixed = false;

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('Cue: Frame') && lines[i].includes('startFrame') && lines[i].includes('endFrame')) {
    console.log('Found line:', i);
    console.log('Before:', lines[i]);
    // Replace everything between the braces with the correct arrow
    lines[i] = lines[i].replace(
      /Cue: Frame \{layer\.cue\.startFrame\} .+ \{layer\.cue\.hitFrame\} .+ \{layer\.cue\.endFrame\}/,
      'Cue: Frame {layer.cue.startFrame} → {layer.cue.hitFrame} → {layer.cue.endFrame}'
    );
    console.log('After:', lines[i]);
    fixed = true;
  }
}

if (fixed) {
  content = lines.join('\n');
  fs.writeFileSync('src/components/AppShell.tsx', content, 'utf8');
  console.log('Fixed encoding in AppShell.tsx');
} else {
  console.log('Pattern not found');
}
