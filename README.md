# GhostReel

**GhostReel** is a browser-based sound design tool for picture editors working on horror and genre short films. Create designed sound cues by drawing waveforms, pitch, and loudness curves, synchronize them to specific picture frames, and export audio that lines up with your edit from the first frame.

## Live Demo

**[https://apreddy-autobotz.github.io/GhostReel/](https://apreddy-autobotz.github.io/GhostReel/)**

## Who It's For

Independent picture editors who handle sound on short films where the director requests and approves creative changes. An experienced sound designer can review output quality. Horror is the first audience because designed, non-realistic sound carries the genre: a presence, a machine, or a threat needs a signature that the audience learns and then dreads.

## The Oramics Machine

GhostReel resurrects the meaningful relationship between drawn marks and generated sound pioneered by Daphne Oram's Oramics machine. Oram's 1960s invention generated sound from painted waveforms and controlled parameters using marks on parallel film strips. GhostReel preserves this direct connection: user-editable waveforms actually shape the generated audio, and pitch and intensity curves directly control behavior through time.

Learn more about the original Oramics machine at the [Science Museum](https://collection.sciencemuseumgroup.org.uk/objects/co8188395/oramics-machine).

## How to Use It

1. **Load a picture:** The app opens with a demo shot loaded. You can use your own 24 fps video or work with the provided examples.

2. **Draw on the strips:** Each sound is three drawn strips - wave shape, pitch, and loudness. Click and drag on any strip to change the sound. The waveform strip tiles a single cycle; editing any tile edits the whole cycle.

3. **Place the Hit marker:** Drag the red Hit line to the picture frame where the sound should land. When you drag Start or End, the Hit stays on its frame.

4. **Save and reuse identities:** When you've designed a sound you like, save it as an identity. Click that identity to apply it to a different layer or scene with its own timing.

5. **Export audio:** Click "Export Audio" to download a 48 kHz, 24-bit stereo WAV file that lines up with your picture from the first frame. The export includes automatic peak limiting if the mix exceeds 0.5 peak.

## How It Was Built

GhostReel was built with **Kiro**, an AI-powered development environment. The complete specification lives in `.kiro/specs/ghostreel-mvp/`, which Kiro used to generate the entire codebase.

### Specification-Driven Development

- **Requirements:** `.kiro/specs/ghostreel-mvp/requirements.md` defines every functional and non-functional requirement with traceable IDs
- **Tasks:** `.kiro/specs/ghostreel-mvp/tasks.md` breaks the work into 67 sequential tasks, each referencing specific requirements
- **User rules:** Four steering files in `.kiro/steering/` guide architectural decisions:
  - `audio-timing.md` - Timeline conversions, curve-to-time mapping, fade envelopes
  - `product.md` - Target user, job to be done, MVP boundaries
  - `structure.md` - Component architecture, data model, state management
  - `tech.md` - Stack choices, audio architecture, performance budgets

### Property-Based Testing

GhostReel includes 29 property-based tests using **fast-check** that validate universal correctness properties across randomized inputs:
- Timeline conversions are reversible and consistent
- The mixed output never exceeds a peak of 0.5
- Cue validity is enforced across all operations
- Layer independence is preserved
- Identity application round-trips preserve curves
- Project serialization round-trips preserve data

Run the full test suite with `npm test`. All 227 tests must pass before any commit.

## How Audio Stays In Sync

GhostReel uses a single, deterministic render path for both playback and export:

- **1 frame = 2000 samples** at 24 fps and 48 kHz
- One pure function (`renderScene`) produces Float32Array output, testable in Node without Web Audio
- Playback uses `AudioBufferSourceNode` starting at an offset matching `video.currentTime`
- Drift detection and resync when audio/video diverge by more than 40ms
- Export writes the same buffer that plays back - no separate export path means no sync bugs

## Performance

Render time depends on the length of the cue, not the scene. Only the edited layer is re-rendered when you make changes.

Measured on Windows 10.0.26300, Node.js 24.22.1:

**Typical 4-second cues in a 60-second scene:**
- Tension Pulse: 156 ms
- Energy Build and Release: 126 ms  
- Stylized Presence: 184 ms

**Worst-case full 60-second cues:**
- 60-second scene, 1 layer: 671 ms (exceeds 250 ms budget)
- 60-second scene, 3 layers: 1956 ms

A cue filling the full 60 seconds exceeds the 250 ms budget with 671 ms render time. Typical 4-second cues render in under 200 ms.

## System Limits

- **Maximum scene duration:** 60 seconds
- **Frame rate:** 24 fps only (constant frame rate, confirmed by user)
- **Maximum layers:** 3
- **Platform:** Desktop browser (Chrome on Windows and macOS)
- **Export format:** 48 kHz, 24-bit PCM, stereo WAV
- **Preview sync:** Live preview is within about one frame of the picture on built-in or wired sound output. Bluetooth devices add their own delay. Use "Preview sync offset" on the Engine Tests page to correct it. The exported WAV is exact regardless.

## Requirements Not Implemented

All functional requirements from `requirements.md` are implemented in the final build. The following known limitations exist:

- **Performance (REQ-H1.6):** Cues filling the full 60-second scene take 671 ms to render, exceeding the 250 ms target. Typical 4-second cues render in under 200 ms. This does not block the MVP but affects user experience when editing very long cues.
- **User video support (REQ-B1.4):** The app supports loading user videos but does not persist them in saved projects. Projects with user videos must re-select the file on load.
- **Accessibility (REQ-B2.3):** While keyboard navigation, aria-labels, and focus outlines are implemented, full WCAG compliance requires manual testing with assistive technologies and expert review.

## Credits

See [CREDITS.md](CREDITS.md) for a full list of external libraries and assets used in this project.

## Development

### Setup
```bash
npm install
npm run dev
```

### Build
```bash
npm run build
```

### Test
```bash
npm test
```

## License

MIT License - see LICENSE file for details.

---

**Built with Kiro** | Specification-driven development with property-based testing
