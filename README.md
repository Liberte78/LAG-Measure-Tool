# LAG Measure Tool (Sound → Flash Latency Stopwatch) v1.18

A lightweight, browser-based input lag measurement tool that turns your smartphone into an optical + acoustic latency meter. No extra hardware, soldering, or native app installation required. Features include automatic **Screen Wake Lock**, one-click **results export to clipboard**, and social media **Share Card generator**.

---

## 🔗 Live Links

* **Main App (run on your smartphone):**  
  👉 [https://liberte78.github.io/LAG-Measure-Tool/]
* **Flash Generator (run on the PC / PS5 / TV you are testing):**  
  👉 [https://liberte78.github.io/LAG-Measure-Tool/test/]

---

## ⚙️ How It Works (Step-by-Step Guide)

### 1. What is this tool?
The **LAG Measure Tool** measures end-to-end input lag (latency) from the exact moment an action is performed (sound of a click/tap) to the moment a visual reaction appears on the screen (flash). By utilizing your smartphone's **microphone** and **camera sensor** simultaneously with high-resolution monotonic timestamps (`performance.now()`), it provides precise optical and acoustic timing without needing external hardware.

### 2. Step 1: Zero-Lag Calibration
Before measuring latency, you must calibrate the tool to eliminate your smartphone's internal camera and audio pipeline delay (typically 15–30 ms):
* **Purpose:** Measures the exact time difference between a visual flash and its accompanying sound.
* **How to perform it:**
  1. Go into a relatively dark room.
  2. Use a physical light source (such as toggling a wall light switch, using an incandescent bulb, or snapping a flashlight/torch) near your phone.
  3. Toggle the light ON/OFF or flash it with a deliberate pause of about 1 second between trials while making a distinct acoustic click (e.g., clicking the wall light switch or tapping near the phone's microphone). *Note: Do not flash too quickly; allow ~1 second between each trial.*
  4. The app captures 3 consistent trials, computes the precise offset (supporting both positive and negative values), and unlocks the testing dashboard.

### 3. Step 2: Input & Game Latency Measurement (After Calibration)
Once calibrated, you measure device and system latency by capturing the acoustic click of your input device and the resulting visual flash on screen:
* **How it works:** You make a loud click with your input device (mouse click, keyboard keypress, or gamepad button) near the phone's microphone. The app listens for the sound, starts the stopwatch, and stops when the phone camera detects the visual flash on screen.
* **Two ways to test:**
  * **Option A (In-Game Testing):** Open the app on your smartphone, place it in front of your screen, and measure real in-game actions (such as weapon muzzle flashes, explosions, or menu transitions) while clicking your mouse or controller. *(Purely optical/acoustic measurement — no game modification or hacking required).*
  * **Option B (Using the Flash Generator - More Repeatable):** Open the dedicated Flash Generator page (👉 [https://liberte78.github.io/LAG-Measure-Tool/test/]) on your PC, console(if possible), or TV browser, and click your mouse, keyboard, or controller to trigger controlled flashes and test system response time.

---

## 🎮 Real-World Use Cases

* **Cloud Streaming & Capture Card Latency:** Measure end-to-end input delay in setups routed through capture cards (USB/PCIe grabbers) or cloud gaming / remote play solutions.
* **Display Response & Game Mode:** Compare latency with Game Mode ON vs. OFF, VRR enabled, or across refresh rates (60 Hz vs. 120 Hz).
* **Input Peripherals:** Test wired vs. wireless controller or mouse polling delay.
