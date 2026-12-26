# Luma

[Open Luma on GitHub Pages](https://deduckproject.github.io/lava-lamp/) · Created by Iftach Yakar

Open [dist/index.html](dist/index.html) in a WebGL 2 browser. The file includes the program, all shaders, the font and its license. It works offline with no server or runtime dependencies. On systems that request reduced motion, press Play to start.

## Controls

| Action | Input |
| --- | --- |
| Stir | Drag through the wax while the lamp is running |
| Orbit | Drag outside the glass, or focus the canvas and use the arrow keys |
| Zoom | Pinch, scroll, or use + and − with the canvas focused |
| Center the camera | Double-tap outside the lamp, or press 0 on the canvas |
| Play or pause | Use the left button or press Space with the canvas focused |
| Change wax color | Select a swatch or press 1 through 5 |
| Adjust heat, speed or brightness | Open the sliders on the right of the dock |
| Hide controls | Press C. Tap anywhere to restore them |
| Fullscreen | Press F. Where fullscreen is blocked, the controls hide instead |
| Help | Press H |

Heat changes convection over time. Brightness adjusts exposure immediately. Reset lamp restores the starting wax distribution, view, palette and sliders while keeping the play state.

## Development

Use Node.js 20 or newer. Run `npm ci` and then `npm run build` to regenerate the standalone file. Run `npm run dev` for a local preview at http://127.0.0.1:5173. Reload the page to pick up changes.

`npm test` builds the project and runs the physics and browser tests. The browser tests use Playwright Chromium if installed and otherwise try Google Chrome. To install the test browser, run `npx playwright install chromium`.

## Simulation and rendering

- [physics.ts](src/physics.ts) evolves wax particles with a weakly compressible smoothed particle hydrodynamics model at 80 steps per simulation second. It combines pressure, viscosity, cohesion, heat exchange, temperature-dependent buoyancy and solid boundaries. A drag adds a damped force to the selected wax. Particle positions are interpolated between steps.
- [render.ts](src/render.ts) deposits each particle into a 64 × 128 × 64 density and temperature volume on the GPU. A separate pass estimates the changing light transmitted to the table.
- [scene.glsl](src/shaders/scene.glsl) traces camera rays against the glass and metal profiles, refracts rays into the liquid, and finds the first wax surface in the volume. Density samples toward the light and along the viewing ray estimate shadowing and translucency. A procedural studio supplies reflected light. The final passes add bloom and filmic tone mapping.
- [input.ts](src/input.ts) maps pointer positions into the bottle and handles touch, wheel and keyboard camera controls.

The model uses scaled units and starts warm. The carrier liquid is represented by drag, cooling and a prescribed convection field. A short-range force approximates the film separating drops. Light transport uses a limited number of rays and samples. The simulation is intended for visual realism and has not been calibrated against measurements from a physical lamp.

## Publishing

GitHub Pages serves the root of the `gh-pages` branch. After running `npm test` and committing the updated standalone file on `main`, push `main` and run `git subtree push --prefix dist origin gh-pages`. Only the contents of `dist` are served.

## Social media

Run `npm run build` and then `node capture.mjs` to render the Open Graph and X cards in Chromium. The cards are checked into `dist` for Pages. For the silent 8-second MP4, install FFmpeg with libx264 and run `node capture.mjs --video-only`. The local output is `media/luma.mp4`.
