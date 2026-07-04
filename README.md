# AudioTrimmer

Standalone Vue 3 waveform audio trimmer component — no build step, no dependencies beyond Vue 3.

## Features

- Waveform rendering via Web Audio API decode
- Click-to-set start/end handles (no dragging handles — click handle, then click waveform)
- Region drag: grab the selected area and move it
- Setting-mode dashed line follows cursor with live preview
- Click outside cancels setting mode
- **Trim** — zoom selected region to full width (nested trims supported)
- **Play** — play selection once with yellow playhead line
- **Loop** — play selection on repeat
- Throttled `@change` (500ms during drag, final emit on release)
- All colors parameterizable via props or CSS variables

## Install

```html
<script src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script>
<script src="./audio-trimmer.js"></script>
```

## Usage

```javascript
var app = Vue.createApp({ /* ... */ });
app.component('AudioTrimmer', window.AudioTrimmer);
app.mount('#app');
```

```html
<audio-trimmer
    :src="audioUrl"
    :height="72"
    accent-color="#3b82f6"
    muted-color="#475569"
    bg-color="#1e293b"
    playhead-color="#facc15"
    @ready="onReady"
    @change="onChange"
    @trim="onTrim">
</audio-trimmer>
```

## Props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `src` | String | `''` | Audio URL |
| `height` | Number | `72` | Canvas height in px |
| `accentColor` | String | `''` | Selected bars, handles, borders, active button. Accepts CSS var (`--tc-accent`) or direct value (`#3b82f6`) |
| `mutedColor` | String | `''` | Unselected bars, canvas border |
| `bgColor` | String | `''` | Canvas background |
| `playheadColor` | String | `''` | Playhead line + playing-icon tint (default `#facc15`) |

When color props are omitted, the component auto-detects from CSS variables:
- `--tc-accent` → `--unitale-accent` → `#3b82f6`
- `--tc-line` → `--unitale-border` → `#475569`
- `--tc-panel-soft` → `--unitale-bg-inset` → `#1e293b`

## Events

| Event | Payload | Description |
|-------|---------|-------------|
| `@ready` | `{ duration }` | Audio decoded |
| `@change` | `{ start, end }` | Selection changed (throttled 500ms, final emit on release). Times in seconds. |
| `@trim` | `{ start, end }` | Trim button clicked. Pre-zoom values in seconds. |

## Interaction Model

1. **Click start/end handle** → enters setting mode, handle disappears, dashed line follows cursor
2. **Click on waveform** → sets point; if beyond opposite handle, both snap to that position
3. **Click outside component** → cancels, reverts to previous selection
4. **Drag within selection (idle mode)** → moves entire region left/right
5. **Trim button** → zooms selected region to full canvas width
6. **Reset button** → restores full audio view
7. **Play button** → plays selection once
8. **Loop button** → plays selection on repeat

## CSS Hooks

All elements carry identifiable classes and `data-action` attributes:

```css
.at-root               /* root container, carries --at-accent/--at-muted/--at-bg/--at-playhead */
.at-canvas-wrap        /* waveform container */
.at-canvas             /* <canvas> */
.at-toolbar            /* left floating button bar */
.at-toolbar-right      /* right floating button bar */
.at-tool-btn           /* shared button base */
.at-btn-play[data-action="play"]    /* play/pause toggle */
.at-btn-loop[data-action="loop"]    /* loop toggle */
.at-btn-trim[data-action="trim"]    /* trim button */
.at-btn-reset[data-action="reset"]  /* reset-view button */
.at-tool-btn.active    /* button pressed (loop on) */
.at-tool-btn.playing   /* button while playing */
.at-handle-zone        /* invisible handle click targets */
.at-info .at-time .at-dur .at-status .at-loading
```

## License

MIT
