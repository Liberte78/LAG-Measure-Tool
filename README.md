---# LAG Measure Tool (Sound → Flash Latency Stopwatch)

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
3. **Auto-Calibration:** On start, reset, or tapping **Auto** next to either sensitivity slider, the app samples ambient room noise and display brightness fluctuations for ~450 ms and automatically sets optimal trigger thresholds.
4. **Smart Filtering & Frame-Jitter Elimination:**
   * Automatically accepts valid measurements between **5 ms and 300 ms** and resets if no flash occurs within **400 ms**.
   * **Fastest (Min):** Tracks your lowest captured latency—representing true frame-aligned hardware/display delay without camera frame-interval jitter.
   * **Top 5% Average:** Averages the fastest 5% of your runs (marked with `★` in history) for a stable, repeatable low-latency metric.
   * **Trimmed Mean (1%):** Discards extreme outliers from both ends of your dataset to show a clean overall average.
   * Includes **60 FPS Low-Res Lock (`320×240`)**, manual shutter speed control (up to `40 ms` or shortest safe `1.5 ms` exposure), high ISO boost, and focus/white-balance lock for dark-room testing.

### 2. Display Flash Generator (`/test/`)
The companion **Flash Generator** (`/test/`) provides a clean, controlled, zero-animation reference signal for baseline testing and calibration:
* Displays a pure black screen (`#000`) and flashes pure white (`#FFF`) for **100 ms** the instant you press **Left Mouse Button**, **Spacebar**, or **any button on a connected gamepad** (DualSense / Xbox via Gamepad API).
* Using this generator lets you measure your raw **system + browser + display pipeline latency** before testing actual games.

---

## 🎮 Real-World Use Cases

### Measuring Cloud Streaming & Capture Card (Grabber) Latency
Ideal for measuring end-to-end input delay in home setups where video is routed through a capture card (USB/PCIe grabber) or local/cloud streaming solutions — such as playing console-only releases (like *GTA VI*) on a PC monitor via a capture card, Remote Play, or community streaming/passthrough setups. Quickly compare:
* Direct console-to-TV/monitor latency vs. capture card / OBS preview / streaming passthrough latency.
* Different display modes (Game Mode ON/OFF, VRR, 60 Hz vs. 120 Hz).
* Wired vs. wireless controller polling latency.

### Measuring Directly Inside Actual Games
With the right setup, you can also measure real in-game input lag without the flash generator:
1. **Mute all in-game audio** (so game sound effects don't falsely trigger the stopwatch before your button press).
2. **Point your phone camera at a dark area of the screen** and press your input loudly and distinctly:
   * **Muzzle flashes / firing in a dark room:** Firing a weapon against a dark wall or night sky creates a sharp brightness spike (tune the *Flash sensitivity* slider if needed).
   * **Opening a bright Pause / Map menu:** Pressing `Esc` / `Options` to open a bright, full-screen pause menu works great—**provided the menu opens instantly without a fade-in animation**.

---

## 🚀 Quick Start Guide

1. Open the **Flash Generator** (`.../test/`) on your PC or PS5 browser and click **Enter Full Screen**.
2. Open the **Main App** on your phone and point the rear camera at the center of the screen (~15–30 cm away, ideally in a dim room).
3. Enable **Lock 60 FPS (320×240)** and set Shutter Speed to **Shortest possible (1.5 ms)** (or `4–8 ms` manual).
4. Tap **Start test** (keep quiet for ~0.5 s while Auto-Cal sets your thresholds), then click your mouse / press Space / tap X on your controller several times to build your **Fastest** and **Top 5%** metrics.

---

## ⚠️ Accuracy Note
Smartphone browsers add a small baseline audio/camera pipeline offset (~15–25 ms depending on the device and OS). Because of this, the tool is best used for **comparative A/B testing** (e.g., comparing capture card vs. direct HDMI, or Game Mode ON vs. OFF) and relying on the **Fastest (Min)** and **Top 5% Average** metrics to eliminate camera frame-interval variance.
