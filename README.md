# Iris Lab

Refocus photos, edit by depth, and match colors to a reference. Iris Lab runs in your browser and processes photos on your device.

**[Open Iris Lab](https://veeramanohar.in/iris-lab/)** · [Watch the 30-second demo](https://veeramanohar.in/iris-lab/iris-lab-demo.mp4?v=361a24d8) · [Read the guide](GUIDE.md)

## Try it

- **Tap to focus** — Tap a subject and adjust the background blur.
- **Depth** — Use curves to darken distant scenery or relight the foreground.
- **Color match** — Borrow another photo’s palette while protecting skin tones.
- **Color map** — Drag a color to change its hue, saturation, or lightness.
- **Edit Suggestions** — Preview ranked edits and apply your favorite.

## Run locally

Use Node.js 22.13+ and a browser with WebGL 2.

```sh
git clone --single-branch --branch iris-lab-source https://github.com/imveeru/imveeru.github.io.git iris-lab
cd iris-lab
npm ci
npm run dev
```

## Research use

**For noncommercial scientific research and academic development only.**

Iris Lab uses an [unofficial Depth Pro 2 S derivative](public/credits.txt). Apple Machine Learning Research Model is licensed under the [Apple Machine Learning Research Model License Agreement](public/model/APPLE_LICENSE.txt).
