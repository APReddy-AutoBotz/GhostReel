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

Both clips use the same locked camera and original corridor. A JavaScript ray tracer projects a 19.6-metre corridor onto a 1280 × 720 frame. Boxes form the recessed doorways, handles, tile floor and single ceiling fixture. Cylinders form the service pipes. Seeded noise supplies chipped paint, plaster stains, worn metal and film grain.

**Shot 1 (8 seconds, 192 frames):** The light cuts to near-black at frame 48 (2.000 seconds), then returns to about one sixth of its opening level.

**Shot 2 (12 seconds, 288 frames):** A shrouded silhouette appears at frame 72 (3.000 seconds) and grows as it approaches the camera.

The geometry, silhouette, textures, lighting and grain were generated from arithmetic and a fixed seed. The inputs consist entirely of source code. Node.js 24.22.1 rendered RGB frames and piped them directly to FFmpeg 9.1 for H.264 encoding.

## Fonts

All fonts are system fonts provided by the user's operating system:
- Primary: System sans-serif font stack
- Monospace: 'Courier New', Consolas, monospace

## Inspiration

GhostReel is inspired by **Daphne Oram's Oramics Machine**, housed at the Science Museum in London. The Oramics machine, developed in the 1960s, was a pioneering electronic music instrument that generated sound from drawn waveforms on film strips.

Learn more: [Science Museum Collection - Oramics Machine](https://collection.sciencemuseumgroup.org.uk/objects/co8188395/oramics-machine)

---

All library licenses are compatible with the MIT License under which GhostReel is released.
