# Tratto Studio v2

An offline handwriting editor for Tratto Display. Open the standalone HTML file in a recent desktop browser. The document menu sits beside the Tratto wordmark. Choose **New blank document** to start writing or select all and replace the example.

- Set the paper size, orientation and margins under **Style**. Text flows to new pages automatically. Use **Pages** to add or delete a sheet or insert a break at the cursor.
- Choose Everyday or Print. Shuffle generates a new hand locally using the Tratto decoder. Save a project to keep that exact seed.
- Change the point size and ink for the document or a selection. Adjust line spacing and tracking across the document. Underline and strikethrough work on selected text or on the next characters you type.
- Choose blank, ruled, grid or dotted paper. Set texture and lighting to zero for a flat sheet.
- **Draw** accepts a mouse, touch or a pressure-sensitive pen. **Erase** removes whole pen strokes. Your drawings stay on their sheet when text flows, so set up the page before annotating it.
- **Export → Appearance** lets you compare **Clean page** with **Phone camera**. Phone camera fills the frame with paper. It adds subtle changes in pen pressure, letter height and baseline, plus soft bends and shallow creases that catch the light. **Texture** controls the paper grain and ripples. **Lighting** controls the strength of the daylight. **Retake** changes the camera angle, focus and lighting while keeping the same writing and paper. Each sheet gets a slightly different view. Nothing accesses your device camera or changes your editable project.
- **Export** saves one page or all pages at 144, 216 or 300 dpi. PDFs use page images sized for printing. Multi-page PNG and JPG exports come in a ZIP file.
- The editor keeps the latest document in local browser storage where available. Use **Save project** before switching documents to keep a separate editable .tratto file. **Open project** restores text, ink, layout and handwriting.

## Shortcuts

Use Command on Mac or Control on Windows and Linux.

| Action | Shortcut |
| --- | --- |
| Save project | Ctrl / ⌘ + S |
| Export | Ctrl / ⌘ + E |
| Page break | Ctrl / ⌘ + Enter |
| Underline | Ctrl / ⌘ + U |
| Strikethrough | Ctrl / ⌘ + Shift + X |
| Undo | Ctrl / ⌘ + Z |
| Redo | Ctrl / ⌘ + Shift + Z |

## Development

From the project root, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` and visit `http://127.0.0.1:8000/v2/`. Serving the directory lets the generation worker load the decoder from the same origin.

Run `python3 native/studio.py` to generate the standalone HTML and a source archive in scratch/studio. The build uses the Python standard library. To verify the editor and its exports, install Chromium, Playwright for Python, Pillow and PyMuPDF, then run `python3 native/test_studio.py`.

The renderer uses physical points for text, guides and drawings. A WebGL fragment shader adds paper fibers, illumination and ink absorption. A Canvas 2D fallback works on systems without WebGL. The camera export develops complete text runs on their own layer, preserving ligatures and shaped marks. A height map sets the position and shading of both ink and paper under a simulated lens. Camera photos retain the original line breaks, sheet size and pixel density. If a device runs out of canvas memory, choose a lower resolution or a single page.

Credits and licenses are in docs/notices.txt and OFL.txt.
