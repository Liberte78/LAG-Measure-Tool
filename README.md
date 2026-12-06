# LAG Measure Tool (Sound → Flash Latency Stopwatch) v1.4

A lightweight, browser-based input lag measurement tool that turns your smartphone into an optical + acoustic latency meter. No extra hardware, soldering, or native app installation required.

---

## 🔗 Live Links

* **Main Measurement App (run on your smartphone):**  
  👉 [https://liberte78.github.io/LAG-Measure-Tool/]
* **Display Flash Generator (run on the PC / PS5 / TV you are testing):**  
  👉 [https://liberte78.github.io/LAG-Measure-Tool/test/]

---

## ⚙️ How It Works

### 1. Main App (Smartphone)
The main stopwatch uses your phone's **microphone** and **camera sensor** simultaneously:
1. **Acoustic Trigger (Start):** Continuous sample-by-sample audio monitoring listens for the physical *click* of your mouse button, keyboard switch, or controller button.
2. **Optical Trigger (Stop):** The camera averages the brightness of the center area of your display and measures the exact frame timestamp when a sudden brightness jump (flash) occurs.
3. **Zero-Lag Calibration (Step 1):** 
   * Click **Calibration start** to calibrate your camera/audio pipeline delay. Supports both short light flashes (flash generator pulses) and light toggles.
   * Allows both **positive and negative offset values**. Typing or adjusting an offset manually instantly unlocks the app and test controls, leaving a **Repeat calibration** button available.
4. **Smart Filtering & Frame-Jitter Elimination:**
   * Automatically accepts valid measurements between **5 ms and 300 ms** and resets if no flash occurs within **400 ms**.
   * **Fastest (Min):** Tracks your lowest captured latency—representing true frame-aligned hardware/display delay without camera frame-interval jitter.
   * **Top 5% Average:** Averages the fastest 5% of your runs (marked with `★` in history) for a stable, repeatable low-latency metric.
   * **Trimmed Mean (1%):** Discards extreme outliers from both ends of your dataset to show a clean overall average.
   * **High Performance on Start:** Automatically requests maximum possible frame rate (120/60 FPS), high resolution, maximum ISO, and shortest shutter speed (1.5 ms) right from the start, with camera options fully unlocked even during calibration.

### 2. Display Flash Generator (`/test/`)
The companion **Flash Generator** (`/test/`) provides a clean, controlled, zero-animation reference signal for baseline testing and calibration:
* Displays a pure black screen (`#000`) and flashes pure white (`#FFF`) for **100 ms** the instant you press **Left Mouse Button**, **Spacebar**, or **any button on a connected gamepad** (DualSense / Xbox via Gamepad API).
* Using this generator lets you measure your raw **system + browser + display pipeline latency** before testing actual games.

---

## 🎮 Real-World Use Cases

### Measuring Cloud Streaming & Capture Card (Grabber) Latency
Ideal for measuring end-to-end input delay in home setups where video is routed through a capture card (USB/PCIe grabber) or local/cloud streaming solutions. Quickly compare:
* Direct console-to-TV/monitor latency vs. capture card / OBS preview / streaming passthrough latency.
* Different display modes (Game Mode ON/OFF, VRR, 60 Hz vs. 120 Hz).
* Wired vs. wireless controller polling latency.

### Measuring Directly Inside Actual Games
With the right setup, you can also measure real in-game input lag without the flash generator:
1. **Mute all in-game audio** (so game sound effects don't falsely trigger the stopwatch before your button press).
2. **Point your phone camera at a dark area of the screen** and press your input loudly and distinctly.

---

## 🚀 Quick Start Guide

1. Open the **Flash Generator** (`.../test/`) on your PC or PS5 browser and click **Enter Full Screen**.
2. Open the **Main App** on your phone and point the rear camera at the center of the screen (~15–30 cm away).
3. Click **Calibration start** and flash/toggle light (or use manual offset), then click **Start test** to build your **Fastest** and **Top 5%** metrics.
