# Credits

## External Libraries

GhostReel is built using the following open-source libraries:

### Core Framework
- **React** (v18.3.1) - MIT License
  - A JavaScript library for building user interfaces
  - https://reactjs.org/

- **React DOM** (v18.3.1) - MIT License
  - React package for working with the DOM
  - https://reactjs.org/

### Build Tools
- **Vite** (v6.4.6) - MIT License
  - Next generation frontend tooling
  - https://vitejs.dev/

- **TypeScript** (v5.7.3) - Apache-2.0 License
  - Typed superset of JavaScript
  - https://www.typescriptlang.org/

### Testing
- **Vitest** (v2.1.9) - MIT License
  - A blazing fast unit test framework powered by Vite
  - https://vitest.dev/

- **@testing-library/react** (v16.1.0) - MIT License
  - Simple and complete React DOM testing utilities
  - https://testing-library.com/react

- **@testing-library/user-event** (v14.5.2) - MIT License
  - Fire events the same way the user does
  - https://testing-library.com/docs/user-event/intro

- **jsdom** (v25.0.1) - MIT License
  - A JavaScript implementation of web standards for Node.js
  - https://github.com/jsdom/jsdom

- **fast-check** (v3.24.4) - MIT License
  - Property based testing framework for JavaScript/TypeScript
  - https://fast-check.dev/

### Linting
- **ESLint** (v9.18.0) - MIT License
  - Pluggable linting utility for JavaScript and JSX
  - https://eslint.org/

- **@typescript-eslint/eslint-plugin** (v8.19.1) - MIT License
  - TypeScript plugin for ESLint
  - https://typescript-eslint.io/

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
