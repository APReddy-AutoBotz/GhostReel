# Credits

## External Libraries

GhostReel is built using the following open-source libraries:

### Core Framework
- **React** (18.3.1) - MIT License
  - A JavaScript library for building user interfaces
  - https://reactjs.org/

- **React DOM** (18.3.1) - MIT License
  - React package for working with the DOM
  - https://reactjs.org/

### Build Tools
- **Vite** (6.0.1) - MIT License
  - Next generation frontend tooling
  - https://vitejs.dev/

- **TypeScript** (5.6.2) - Apache-2.0 License
  - Typed superset of JavaScript
  - https://www.typescriptlang.org/

- **@vitejs/plugin-react** (4.3.4) - MIT License
  - Official Vite plugin for React
  - https://github.com/vitejs/vite-plugin-react

### Audio Processing
- **fft.js** (4.0.4) - MIT License
  - Fast Fourier Transform library for JavaScript
  - https://github.com/indutny/fft.js

### Testing
- **Vitest** (2.1.5) - MIT License
  - A blazing fast unit test framework powered by Vite
  - https://vitest.dev/

- **@testing-library/react** (16.3.3) - MIT License
  - Simple and complete React DOM testing utilities
  - https://testing-library.com/react

- **@testing-library/jest-dom** (6.9.1) - MIT License
  - Custom jest matchers to test the state of the DOM
  - https://github.com/testing-library/jest-dom

- **jsdom** (31.0.1) - MIT License
  - A JavaScript implementation of web standards for Node.js
  - https://github.com/jsdom/jsdom

- **fast-check** (3.23.1) - MIT License
  - Property based testing framework for JavaScript/TypeScript
  - https://fast-check.dev/

### Linting
- **ESLint** (9.15.0) - MIT License
  - Pluggable linting utility for JavaScript and JSX
  - https://eslint.org/

- **@typescript-eslint/eslint-plugin** (8.15.0) - MIT License
  - TypeScript plugin for ESLint
  - https://typescript-eslint.io/

- **@typescript-eslint/parser** (8.15.0) - MIT License
  - TypeScript parser for ESLint
  - https://typescript-eslint.io/

- **eslint-plugin-react-hooks** (5.0.0) - MIT License
  - ESLint rules for React Hooks
  - https://reactjs.org/docs/hooks-rules.html

- **eslint-plugin-react-refresh** (0.4.14) - MIT License
  - Validate that your components can safely be updated with Fast Refresh
  - https://github.com/ArnaudBarre/eslint-plugin-react-refresh

### Type Definitions
- **@types/react** (18.3.12) - MIT License
  - TypeScript definitions for React
  - https://www.npmjs.com/package/@types/react

- **@types/react-dom** (18.3.1) - MIT License
  - TypeScript definitions for React DOM
  - https://www.npmjs.com/package/@types/react-dom

## Assets

### Bundled Videos
- **shot1.mp4** and **shot2.mp4** are ffmpeg test patterns generated specifically for this project
  - Created using: `ffmpeg -f lavfi -i testsrc2=size=1920x1080:rate=24 -t [duration] -c:v libx264 -pix_fmt yuv420p [output].mp4`
  - No external video content is used
  - Generated test patterns are in the public domain

## Fonts

All fonts are system fonts provided by the user's operating system:
- Primary: System sans-serif font stack
- Monospace: 'Courier New', Consolas, monospace

## Inspiration

GhostReel is inspired by **Daphne Oram's Oramics Machine**, housed at the Science Museum in London. The Oramics machine, developed in the 1960s, was a pioneering electronic music instrument that generated sound from drawn waveforms on film strips.

Learn more: [Science Museum Collection - Oramics Machine](https://collection.sciencemuseumgroup.org.uk/objects/co8188395/oramics-machine)

---

All library licenses are compatible with the MIT License under which GhostReel is released.
