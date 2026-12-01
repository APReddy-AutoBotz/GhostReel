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

Render time grows linearly with scene duration. Latest measurements at 48 kHz sample rate:

- **10-second layer:** 96 ms
- **60-second layer:** 384 ms (budget: 250 ms, currently exceeded)
- **60-second scene with 3 layers:** 1097 ms

Per-layer caching will meet the interactive editing budget by avoiding re-rendering of unedited layers. Caching does not speed up single-layer rendering.

Test environment: Node.js with Vitest on Windows. Browser performance may differ.

## Credits

Inspired by [Daphne Oram's Oramics Machine](https://collection.sciencemuseumgroup.org.uk/objects/co8188395/oramics-machine)

## License

MIT