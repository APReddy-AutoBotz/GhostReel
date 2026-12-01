import { readFileSync, writeFileSync } from 'fs';

const filePath = '.kiro/specs/ghostreel-mvp/tasks.md';
let content = readFileSync(filePath, 'utf8');

// Tick task 53
content = content.replace(
  '- [ ] **Task 53**: Snapshot and A/B comparison',
  '- [x] **Task 53**: Snapshot and A/B comparison'
);

writeFileSync(filePath, content, 'utf8');
console.log('Ticked task 53');