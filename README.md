# LAG Measure Tool (Sound → Flash Latency Stopwatch) v1.5

A lightweight, browser-based input lag measurement tool that turns your smartphone into an optical + acoustic latency meter. No extra hardware, soldering, or native app installation required. Features include automatic Screen Wake Lock to prevent phone screen timeout during tests, and one-click results export to clipboard.

---

## 🔗 Live Links

* **Main Measurement App (run on your smartphone):**  
  👉 [https://liberte78.github.io/LAG-Measure-Tool/]
* **Display Flash Generator (run on the PC / PS5 / TV you are testing):**  
  👉 [https://liberte78.github.io/LAG-Measure-Tool/test/]

---

## ⚙️ How It Works & Architecture

### 1. Main App (Smartphone) & Audio/Video Sync
The stopwatch utilizes your phone's **microphone** and **camera sensor** simultaneously:
* **Why separate tracks?** In browser Web APIs (`getUserMedia`), audio and video are captured by separate hardware media tracks (`MediaStreamTrack`). Browsers process them independently through native OS media pipelines. To align them without drift, the app uses a shared high-resolution monotonic clock (`performance.now()`) across both the audio worklet/script processor and video frame callbacks (`requestVideoFrameCallback`).
* **Frame Rate & Performance (60 / 120 FPS):** The app requests maximum possible frame rates (ideal 120 / 60 FPS) and highest resolution with short shutter speeds (1.5 ms). DOM updates are heavily optimized and throttled to prevent layout reflow bottlenecks, ensuring smooth high-FPS operation.

### 2. Step 1: Zero-Lag Calibration Guide
To eliminate smartphone audio/camera pipeline delay (typically 15–30 ms):
1. **Environment:** Go into a relatively **dark room**.
2. **Light Source:** Use a snappy light source such as an **analog incandescent bulb (tungsten/halogen)** or a **simple LED flashlight / torch** pointed near your phone.
3. **Action:** Click **Calibration start**. Toggle the light ON/OFF or flash it quickly near the phone while making a distinct click or tapping a key near the microphone. 
4. **Successful Trials:** The app captures 3 consistent flash/toggle-to-audio trials, computes the precise offset (supporting both **positive and negative values**), and unlocks the test controls.
5. **Manual Entry & Recalibration:** You can also type an offset manually or adjust it with `−1`/`+1`. If an offset is set too high and results in negative latencies during testing (`< -10 ms`), the app will display a warning and suggest recalibration.

---

## 🎮 Real-World Use Cases

### Measuring Cloud Streaming & Capture Card (Grabber) Latency
Ideal for measuring end-to-end input delay in home setups where video is routed through a capture card (USB/PCIe grabber) or local/cloud streaming solutions (e.g. cloud gaming via streaming apps, remote desktop, or game streaming):
* Direct console-to-TV/monitor latency vs. capture card / OBS preview / streaming passthrough latency.
* Different display modes (Game Mode ON/OFF, VRR, 60 Hz vs. 120 Hz).
* Wired vs. wireless controller polling latency.

### Standalone In-Game Testing (Without Companion App)
You can also use the app directly inside any game without opening the PC flash generator:
1. Position your smartphone in a relatively dark room pointing at your monitor or TV.
2. Mute your speakers or position the phone so it captures the physical acoustic click of your mouse, keyboard, or controller.
3. Trigger an in-game action that produces an immediate high-contrast visual flash (such as a weapon muzzle flash, explosion, or menu transition) while clicking or pressing a button.
4. The app measures acoustic-to-optical latency under real gameplay and streaming conditions (ideal for testing PC games via cloud streaming, remote play, or frame-generation technologies).

---

## 🚀 Quick Start Guide

1. Open the **Flash Generator** (`.../test/`) on your PC or PS5 browser and click **Enter Full Screen**.
2. Open the **Main App** on your phone and point the rear camera at the center of the screen (~15–30 cm away).
3. Click **Calibration start**, flash/toggle your light (or enter offset), then click **Start test** to build your **Fastest** and **Top 5%** metrics.
