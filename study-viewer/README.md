# SCALE participant circuit viewer

This static viewer uses the **actual SCALE `ClusterGraph` React component** and its
local dependency files, copied unchanged from the system implementation. Source
commit and file hashes are recorded in `native-source.json`. It runs entirely in
the browser on GitHub Pages; no API server or study login is required.

All 16 submissions remain separate entries, including identical selections.
Submission 01–16 are display identifiers, not the manuscript's participant IDs.
Published JSON retains the computational graph, selected feature membership,
selected output, and filter state. Participant names, source paths, and identifying
provenance are excluded. The viewer retains the selected semantic groups; it does
not rerun semantic hierarchy generation or topology-aware refinement. Layouts are
computed by the native renderer rather than reproducing historical screen positions.
The saved density/influence controls are included in downloads; the viewer shows
the exact saved feature membership with the renderer's 80% edge-coverage display.
Steering is available in the live system, not in this static gallery.

## Build

Use Node 22.12+ (or a compatible newer version).

```
cd study-viewer
npm ci
npm run build
```

The build writes the deployable viewer to `../user-study/`, including the public
JSON data. Serve the repository root with any static server. Vite development is
also available with `npm run dev` from this directory.
