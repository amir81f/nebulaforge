# NebulaForge — Interactive N-Body Gravity & Spacetime Sandbox

An interactive, zero-dependency 2D orbital physics, black hole accretion, and spacetime curvature simulator built with pure HTML5 Canvas, Web Audio API, and Python 3's standard library.

> **فارسی:** نبولافورج یک شبیه‌ساز تعاملی گرانش، سیاه‌چاله و خمیدگی فضا-زمان است که بدون هیچ وابستگی خارجی (Zero Dependencies) اجرا می‌شود و امکان خروجی گرفتن از تصویر کیهان (PNG) و ذخیره/اشتراک‌گذاری سناریو (JSON) را دارد.

## Features

- **Real-Time N-Body Gravity Engine:** Symplectic Velocity-Verlet integration with softened gravity, live orbital trails, velocity vectors, and collision modes (*Merge*, *Bounce*, or *Pass-through*).
- **Live Spacetime Curvature Grid:** Visualizes gravitational wells bending the fabric of space around stars and black holes in real time.
- **Slingshot Body Launcher:** Drag anywhere in space to launch asteroids, planets, stars, or black holes with a **live predicted trajectory curve**.
- **6 Built-In Presets:**
  - *Solar System* — Star, inner/outer planets, and an orbiting moon
  - *Black Hole Accretion* — Supermassive singularity with an orbiting particle disk
  - *Binary Star Dance* — Twin orbiting stars with figure-8 planetoids
  - *Galaxy Collision* — Two rotating mini-galaxies merging dynamically
  - *Slingshot Arcade* — Stable star system ready for orbital transfer experiments
  - *Chaos Ring* — Symmetric stellar ring breaking into complex choreography
- **Ambient Web Audio Synth:** Optional procedural space drone and harmonic chimes on collisions/launches (100% synthesized in-browser).
- **Download & Share:** Export high-resolution **PNG snapshots**, save/load **JSON universe files**, or grab the pre-built release archive in `dist/`.

## Quick Start

### Option 1: Run with Python 3 (Recommended)

```bash
python3 server.py
```

Then open the URL printed in your terminal (default: `http://127.0.0.1:8765`).

Useful flags:

```bash
python3 server.py --port 9000 --no-browser
python3 server.py --build-zip   # Builds dist/nebulaforge-v1.0.0.zip
```

### Option 2: Open Directly

Open `web/index.html` in any modern browser — no build step or server required.

## Controls

| Action | Input |
| --- | --- |
| Launch new body | **Left-click & drag** (select body type in toolbar) |
| Pan camera | **Right-click & drag** or **Space + drag** |
| Zoom camera | **Mouse wheel** / trackpad pinch |
| Inspect / follow body | **Double-click** a body (or click **Reset View**) |
| Pause / Resume | **P** or **Space** |
| Toggle Spacetime Grid | **G** |
| Clear universe | **C** |

## Running Tests

```bash
python3 -m unittest discover -s tests -v
```

## License

MIT — see [LICENSE](LICENSE).
