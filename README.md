# GhostReel

GhostReel lets independent filmmakers draw the sound of the thing that haunts their film, lock it to picture, and reuse it from shot to shot.

Inspired by Daphne Oram's Oramics machine, GhostReel revives the concept of drawing sound on parallel film strips for picture editors working on horror and genre short films.

## Live Demo

https://apreddy-autobotz.github.io/GhostReel/

## Setup

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Test

```bash
npm test
```

## Performance

Render performance measured with 60-second scenes and 300-point curves per layer:

- **One-layer render:** 406 ms (quick test), 1048-1159 ms (full test suite)
- **Three-layer scene render:** 1227 ms (quick test), 3097-3231 ms (full test suite)

The 250ms budget for one-layer rendering is currently exceeded. Per-layer caching will be implemented in the render coordinator (Task 37) to meet this target during interactive editing by:
1. Caching one rendered buffer per layer
2. Re-rendering only the edited layer when curves or markers change
3. Mixing cached buffers to produce the final output

Test environment: Node.js with Vitest on Windows. Browser performance may differ.

## Credits

Inspired by [Daphne Oram's Oramics Machine](https://collection.sciencemuseumgroup.org.uk/objects/co8188395/oramics-machine)

## License

MIT
