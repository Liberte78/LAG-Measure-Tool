# Project Guidelines & Architecture (LAG Measure Tool)

## Architecture & Code Structure
* **Modular Vanilla JavaScript:** The application logic is modularized across:
  * `core.js`: Core state object (`S`), shared helper functions (`$`, `on`, `fmt`, `getOffset`, `setOffset`, Wake Lock management, Clipboard export, Share Card generator).
  * `sensors.js`: Camera stream management (`getUserMedia`, resolution constraints, 60 FPS lock), exposure/ISO controls (`applyExposure`), and microphone continuous audio analyser (`setupContinuousAudio`).
  * `zcal.js`: Step 1 Zero-Lag Calibration workflow (rising-edge detection, audio-visual pairing within 450 ms, consistent triple filtering).
  * `main.js`: Main stopwatch loop, `requestVideoFrameCallback` rendering step (`camStep`), threshold adaptation, and measurement finish / history rendering.
* **Standalone Flash Generator:** Located in `test/index.html` for PC/PS5 browsers.

## Conventions & Workflow
* **Change Descriptions:** Always provide clear, well-structured, and detailed explanations of code modifications, architectural rationale, and verification steps.
* **Commit Messages:** Use clear, imperative commit messages detailing "why" and "what" (matching project convention like `Upgrade to v1.5: ...`).
