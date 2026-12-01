import { readFileSync, writeFileSync } from 'fs';

const filePath = '.kiro/specs/ghostreel-mvp/tasks.md';
let content = readFileSync(filePath, 'utf8');

// Tick task 50
content = content.replace(
  '- [ ] **Task 50**: Film-strip look drawn on canvas',
  '- [x] **Task 50**: Film-strip look drawn on canvas'
);

writeFileSync(filePath, content, 'utf8');
console.log('Ticked task 50');