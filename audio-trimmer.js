/**
 * AudioTrimmer — standalone Vue 3 waveform trimmer component.
 *
 * Usage:
 *   <audio-trimmer :src="url" @change="fn" @trim="fn"></audio-trimmer>
 *
 * Props:
 *   src           — audio URL (String)
 *   height        — canvas height px (Number, default 72)
 *   accentColor   — selected bars, handles, borders, active button (CSS var name or direct value)
 *   mutedColor    — unselected bars, canvas border
 *   bgColor       — canvas background
 *   playheadColor — playhead line + playing-icon tint (default #facc15)
 *
 *   Color props accept EITHER a CSS variable name ("--tc-accent") OR a
 *   direct value ("#3b82f6", "rgb(59,130,252)").  When omitted the
 *   component auto-detects --tc-accent / --unitale-accent / etc.
 *
 * Emits:
 *   @ready  { duration }
 *   @change { start, end }   — throttled 500 ms during drag, final emit on release
 *   @trim   { start, end }   — pre-zoom values (seconds)
 *
 * External styling hooks (all overridable via CSS):
 *   .at-root                — root container; carries --at-accent / --at-muted / --at-bg / --at-playhead
 *   .at-canvas-wrap         — waveform container
 *   .at-canvas              — <canvas> element
 *   .at-toolbar             — left floating button bar (play / loop / trim)
 *   .at-toolbar-right       — right floating button bar (reset)
 *   .at-tool-btn            — shared button base class
 *   .at-btn-play[data-action="play"]   .at-tool-btn.playing
 *   .at-btn-loop[data-action="loop"]   .at-tool-btn.active
 *   .at-btn-trim[data-action="trim"]
 *   .at-btn-reset[data-action="reset"]
 *   .at-handle-zone         — invisible start/end handle click targets
 *   .at-info / .at-time / .at-dur / .at-status / .at-loading
 *
 * Interaction model:
 *   1. Click start/end handle → setting mode, dashed line follows cursor
 *   2. Click on waveform → sets point; if beyond opposite handle, both snap
 *   3. Click outside component → cancels, reverts
 *   4. Idle: drag within selection → moves entire region
 *   5. Trim button → zooms selected region to full width
 *   6. Reset button → restores full audio view
 *   7. Play button → plays selection once
 *   8. Loop button → plays selection on repeat
 *
 * Requires: Vue 3 global build already loaded on the page.
 */
(function () {
    'use strict';

    /* ── SVG icons ── */
    var ICON_PLAY  = '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M4 3l8 5-8 5V3z"/></svg>';
    var ICON_PAUSE = '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><rect x="4" y="3" width="2.5" height="10" rx="0.5"/><rect x="9.5" y="3" width="2.5" height="10" rx="0.5"/></svg>';
    var ICON_LOOP  = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
    var ICON_TRIM  = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>';
    var ICON_RESET = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';

    /* ── CSS injection (once) ── */
    if (!document.getElementById('at-styles')) {
        var st = document.createElement('style');
        st.id = 'at-styles';
        st.textContent = [
            '/* ===== AudioTrimmer base styles — override freely ===== */',
            '.at-root{width:100%;font-family:inherit;font-size:0.8rem;color:inherit;',
            '  --at-accent:#3b82f6;--at-muted:#475569;--at-bg:#1e293b;--at-playhead:#facc15;}',
            '',
            '/* ── Canvas wrap ── */',
            '.at-canvas-wrap{position:relative;width:100%;border-radius:8px;overflow:hidden;',
            '  border:1px solid var(--at-muted);background:var(--at-bg);}',
            '.at-canvas{display:block;width:100%;height:100%;}',
            '',
            '/* ── Toolbar (floating on waveform) ── */',
            '.at-toolbar{position:absolute;top:6px;left:6px;display:flex;gap:2px;z-index:20;',
            '  background:rgba(0,0,0,0.4);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);',
            '  border-radius:7px;padding:3px;}',
            '.at-toolbar-right{position:absolute;top:6px;right:6px;z-index:20;',
            '  background:rgba(0,0,0,0.4);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);',
            '  border-radius:7px;padding:3px;}',
            '',
            '/* ── Buttons ── */',
            '.at-tool-btn{width:26px;height:26px;border-radius:5px;border:none;background:transparent;',
            '  color:rgba(255,255,255,0.75);cursor:pointer;display:flex;align-items:center;justify-content:center;',
            '  transition:background .15s,color .15s,transform .1s;padding:0;}',
            '.at-tool-btn:hover{background:rgba(255,255,255,0.15);color:#fff;}',
            '.at-tool-btn:active{transform:scale(0.92);}',
            '.at-tool-btn.active{background:var(--at-accent);color:#fff;}',
            '.at-tool-btn.playing{color:var(--at-playhead);}',
            '.at-tool-btn.playing:hover{filter:brightness(1.2);}',
            '',
            '/* ── Handle click zones (invisible, capture clicks) ── */',
            '.at-handle-zone{position:absolute;top:0;width:24px;height:100%;z-index:15;cursor:pointer;}',
            '.at-handle-zone:hover{background:rgba(255,255,255,0.04);}',
            '',
            '/* ── Info bar ── */',
            '.at-info{display:flex;align-items:center;gap:10px;margin-top:6px;flex-wrap:wrap;}',
            '.at-time{font-weight:600;}',
            '.at-dur{opacity:0.6;}',
            '.at-status{color:#f59e0b;font-size:0.72rem;}',
            '.at-loading{display:flex;align-items:center;justify-content:center;opacity:0.5;}',
            ''
        ].join('\n');
        document.head.appendChild(st);
    }

    var AudioTrimmer = {
        name: 'AudioTrimmer',
        props: {
            src:           { type: String, default: '' },
            height:        { type: Number, default: 72 },
            accentColor:   { type: String, default: '' },
            mutedColor:    { type: String, default: '' },
            bgColor:       { type: String, default: '' },
            playheadColor: { type: String, default: '' }
        },
        emits: ['change', 'trim', 'ready'],
        setup: function (props, ctx) {
            var emit = ctx.emit;
            var V = Vue;
            var ref = V.ref, computed = V.computed, watch = V.watch, onMounted = V.onMounted, onBeforeUnmount = V.onBeforeUnmount, nextTick = V.nextTick;

            /* ── State ── */
            var duration  = ref(0);
            var peaks     = [];
            var isLoading = ref(false);
            var viewStart = ref(0);
            var viewEnd   = ref(1);
            var selStart  = ref(0);
            var selEnd    = ref(1);
            var mode      = ref('idle');
            var hoverPx   = ref(-1);

            /* playback */
            var isPlaying  = ref(false);
            var isLooping  = ref(false);
            var playheadPx = ref(-1);
            var rafId      = null;

            /* throttle */
            var lastChangeT = 0;
            var snapStart = 0, snapEnd = 1;
            var dragAnchor = 0, dragOrigS = 0, dragOrigE = 0;

            /* ── Refs ── */
            var rootEl   = ref(null);
            var canvasEl = ref(null);
            var audioEl  = ref(null);

            /* ═══════════════════════════════════════════════
             *  Color resolution
             *  Priority: prop → prop-as-CSS-var → fallback CSS vars → hard default
             * ═══════════════════════════════════════════════ */
            function readVar(varName) {
                var el = rootEl.value || document.documentElement;
                var v = getComputedStyle(el).getPropertyValue(varName);
                if (!v || !v.trim()) v = getComputedStyle(document.documentElement).getPropertyValue(varName);
                return v && v.trim();
            }

            function resolveClr(propVal, fallbackVars, hardFallback) {
                if (propVal) {
                    propVal = propVal.trim();
                    if (propVal.indexOf('--') === 0) {
                        var r = readVar(propVal);
                        if (r) return r;
                    } else {
                        return propVal;
                    }
                }
                for (var i = 0; i < fallbackVars.length; i++) {
                    var r2 = readVar(fallbackVars[i]);
                    if (r2) return r2;
                }
                return hardFallback;
            }

            /* Resolved colors — also set as CSS custom properties on .at-root */
            var resolved = {
                accent:   function () { return resolveClr(props.accentColor,   ['--tc-accent', '--unitale-accent'], '#3b82f6'); },
                muted:    function () { return resolveClr(props.mutedColor,    ['--tc-line', '--unitale-border'], '#475569'); },
                bg:       function () { return resolveClr(props.bgColor,       ['--tc-panel-soft', '--unitale-bg-inset'], '#1e293b'); },
                playhead: function () { return resolveClr(props.playheadColor, [], '#facc15'); }
            };

            var rootStyle = computed(function () {
                return {
                    '--at-accent':   resolved.accent(),
                    '--at-muted':    resolved.muted(),
                    '--at-bg':       resolved.bg(),
                    '--at-playhead': resolved.playhead()
                };
            });

            /* ═══════════════════════════════════════════════
             *  Computed
             * ═══════════════════════════════════════════════ */
            function toVPct(abs) { return (abs - viewStart.value) / (viewEnd.value - viewStart.value); }

            var selStartVP  = computed(function () { return Math.max(0, Math.min(100, toVPct(selStart.value) * 100)); });
            var selEndVP    = computed(function () { return Math.max(0, Math.min(100, toVPct(selEnd.value) * 100)); });
            var selStartSec = computed(function () { return +(selStart.value * duration.value).toFixed(2); });
            var selEndSec   = computed(function () { return +(selEnd.value   * duration.value).toFixed(2); });
            var selLenSec   = computed(function () { return +(selEndSec.value - selStartSec.value).toFixed(2); });
            var isZoomed    = computed(function () { return viewStart.value > 0.001 || viewEnd.value < 0.999; });
            var canvasH     = computed(function () { return props.height; });
            var playIcon    = computed(function () { return (isPlaying.value || isLooping.value) ? ICON_PAUSE : ICON_PLAY; });

            /* ── Coordinate helpers ── */
            function pctFromEvent(e) {
                var c = canvasEl.value; if (!c) return 0;
                var r = c.getBoundingClientRect();
                var x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
                return viewStart.value + x * (viewEnd.value - viewStart.value);
            }
            function pxFromPct(pct) {
                var c = canvasEl.value; if (!c) return 0;
                return toVPct(pct) * c.offsetWidth;
            }

            /* ═══════════════════════════════════════════════
             *  Drawing
             * ═══════════════════════════════════════════════ */
            function draw() {
                var canvas = canvasEl.value; if (!canvas) return;
                var dpr = window.devicePixelRatio || 1;
                var w = canvas.offsetWidth;
                var h = props.height;
                if (w === 0) { nextTick(draw); return; }
                canvas.width = w * dpr;
                canvas.height = h * dpr;
                var ctx = canvas.getContext('2d');
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, w, h);

                var accent   = resolved.accent();
                var muted    = resolved.muted();
                var bg       = resolved.bg();
                var playhead = resolved.playhead();

                ctx.fillStyle = bg;
                ctx.fillRect(0, 0, w, h);

                /* Effective selection (preview in setting mode) */
                var eS = selStart.value, eE = selEnd.value;
                if (mode.value === 'setting-start' && hoverPx.value >= 0) {
                    var hp = viewStart.value + (hoverPx.value / w) * (viewEnd.value - viewStart.value);
                    if (hp >= selEnd.value) { eS = hp; eE = hp; } else { eS = hp; eE = selEnd.value; }
                } else if (mode.value === 'setting-end' && hoverPx.value >= 0) {
                    var hp2 = viewStart.value + (hoverPx.value / w) * (viewEnd.value - viewStart.value);
                    if (hp2 <= selStart.value) { eS = hp2; eE = hp2; } else { eS = selStart.value; eE = hp2; }
                }
                var sx = pxFromPct(eS), ex = pxFromPct(eE);

                /* Waveform bars */
                var barCount = Math.min(Math.floor(w / 3), 200);
                var barW = w / barCount;
                var pLen = peaks.length;
                var vs = viewStart.value, ve = viewEnd.value;

                for (var i = 0; i < barCount; i++) {
                    var bcx = i * barW + barW / 2;
                    var selected = bcx >= sx && bcx <= ex;

                    var pA = vs + (i / barCount) * (ve - vs);
                    var pB = vs + ((i + 1) / barCount) * (ve - vs);
                    var iA = Math.floor(pA * pLen);
                    var iB = Math.max(iA + 1, Math.ceil(pB * pLen));
                    var amp = 0;
                    if (pLen > 0) {
                        for (var j = iA; j < iB && j < pLen; j++) { if (peaks[j] > amp) amp = peaks[j]; }
                    } else {
                        amp = Math.abs(Math.sin(i * 0.35 + 1.2)) * 0.4 + 0.15;
                    }
                    var bh = Math.max(2, amp * h * 0.8);
                    ctx.fillStyle = selected ? accent : muted;
                    ctx.fillRect(i * barW + 1, (h - bh) / 2, Math.max(1, barW - 2), bh);
                }

                /* Selection overlay */
                if (ex > sx) {
                    ctx.globalAlpha = 0.07;
                    ctx.fillStyle = accent;
                    ctx.fillRect(sx, 0, ex - sx, h);
                    ctx.globalAlpha = 1;
                }

                /* Selection border lines */
                ctx.strokeStyle = accent;
                ctx.lineWidth = 1;
                ctx.globalAlpha = 0.35;
                if (mode.value !== 'setting-start') { ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke(); }
                if (mode.value !== 'setting-end')   { ctx.beginPath(); ctx.moveTo(ex, 0); ctx.lineTo(ex, h); ctx.stroke(); }
                ctx.globalAlpha = 1;

                /* Handles */
                if (mode.value === 'idle' || mode.value === 'dragging') {
                    drawHandle(ctx, sx, h, accent);
                    drawHandle(ctx, ex, h, accent);
                }

                /* Setting-mode dashed line */
                if ((mode.value === 'setting-start' || mode.value === 'setting-end') && hoverPx.value >= 0) {
                    ctx.strokeStyle = accent;
                    ctx.lineWidth = 2;
                    ctx.setLineDash([5, 4]);
                    ctx.beginPath();
                    ctx.moveTo(hoverPx.value, 0);
                    ctx.lineTo(hoverPx.value, h);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.fillStyle = accent;
                    ctx.beginPath();
                    ctx.moveTo(hoverPx.value - 6, 0);
                    ctx.lineTo(hoverPx.value + 6, 0);
                    ctx.lineTo(hoverPx.value, 7);
                    ctx.closePath();
                    ctx.fill();
                }

                /* Playhead */
                if (playheadPx.value >= 0) {
                    ctx.strokeStyle = playhead;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(playheadPx.value, 0);
                    ctx.lineTo(playheadPx.value, h);
                    ctx.stroke();
                }
            }

            function drawHandle(ctx, x, h, c) {
                ctx.fillStyle = c;
                ctx.fillRect(x - 1, 0, 2, h);
                ctx.fillRect(x - 6, 0, 12, 5);
                ctx.fillRect(x - 6, h - 5, 12, 5);
            }

            /* ═══════════════════════════════════════════════
             *  Audio decode
             * ═══════════════════════════════════════════════ */
            function decode() {
                if (!props.src) { nextTick(draw); return; }
                isLoading.value = true;
                try {
                    var ac = new (window.AudioContext || window.webkitAudioContext)();
                    fetch(props.src).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
                        return ac.decodeAudioData(buf);
                    }).then(function (ab) {
                        duration.value = ab.duration || 0;
                        var ch = ab.getChannelData(0);
                        var N = Math.min(ch.length, 8000);
                        var step = Math.floor(ch.length / N) || 1;
                        peaks = [];
                        for (var i = 0; i < N; i++) {
                            var p = 0;
                            for (var j = 0; j < step; j++) {
                                var v = Math.abs(ch[i * step + j] || 0);
                                if (v > p) p = v;
                            }
                            peaks.push(p);
                        }
                        isLoading.value = false;
                        emit('ready', { duration: duration.value });
                        nextTick(draw);
                    }).catch(function () { isLoading.value = false; nextTick(draw); });
                } catch (e) { isLoading.value = false; nextTick(draw); }
            }

            /* ═══════════════════════════════════════════════
             *  Handle click → setting mode
             * ═══════════════════════════════════════════════ */
            function clickStartHandle() {
                if (mode.value !== 'idle') return;
                snapStart = selStart.value; snapEnd = selEnd.value;
                mode.value = 'setting-start';
                hoverPx.value = pxFromPct(selStart.value);
                draw();
            }
            function clickEndHandle() {
                if (mode.value !== 'idle') return;
                snapStart = selStart.value; snapEnd = selEnd.value;
                mode.value = 'setting-end';
                hoverPx.value = pxFromPct(selEnd.value);
                draw();
            }

            /* ═══════════════════════════════════════════════
             *  Canvas mouse events
             * ═══════════════════════════════════════════════ */
            function onCanvasDown(e) {
                if (mode.value === 'setting-start') {
                    var p = pctFromEvent(e);
                    if (p >= selEnd.value) { selStart.value = p; selEnd.value = p; } else { selStart.value = p; }
                    mode.value = 'idle'; hoverPx.value = -1;
                    fireChange(true); draw();
                } else if (mode.value === 'setting-end') {
                    var p2 = pctFromEvent(e);
                    if (p2 <= selStart.value) { selStart.value = p2; selEnd.value = p2; } else { selEnd.value = p2; }
                    mode.value = 'idle'; hoverPx.value = -1;
                    fireChange(true); draw();
                } else if (mode.value === 'idle') {
                    var p3 = pctFromEvent(e);
                    if (p3 >= selStart.value && p3 <= selEnd.value) {
                        mode.value = 'dragging';
                        dragAnchor = p3; dragOrigS = selStart.value; dragOrigE = selEnd.value;
                        document.addEventListener('mousemove', onDocMove);
                        document.addEventListener('mouseup', onDocUp);
                        draw();
                    }
                }
            }

            function onCanvasMove(e) {
                if (mode.value === 'setting-start' || mode.value === 'setting-end') {
                    var c = canvasEl.value; if (!c) return;
                    var r = c.getBoundingClientRect();
                    hoverPx.value = Math.max(0, Math.min(r.width, e.clientX - r.left));
                    draw();
                }
            }

            function onCanvasLeave() {
                if (mode.value === 'setting-start' || mode.value === 'setting-end') {
                    hoverPx.value = -1;
                    draw();
                }
            }

            /* ═══════════════════════════════════════════════
             *  Document handlers (region drag + cancel)
             * ═══════════════════════════════════════════════ */
            function onDocMove(e) {
                if (mode.value !== 'dragging') return;
                var p = pctFromEvent(e);
                var delta = p - dragAnchor;
                var width = dragOrigE - dragOrigS;
                var ns = dragOrigS + delta;
                var vw = viewEnd.value - viewStart.value;
                if (width >= vw) { ns = viewStart.value; width = vw; }
                if (ns < viewStart.value) ns = viewStart.value;
                if (ns + width > viewEnd.value) ns = viewEnd.value - width;
                selStart.value = ns;
                selEnd.value = ns + width;
                draw();
                fireChange(false);
            }

            function onDocUp() {
                if (mode.value === 'dragging') {
                    mode.value = 'idle';
                    document.removeEventListener('mousemove', onDocMove);
                    document.removeEventListener('mouseup', onDocUp);
                    draw();
                    fireChange(true);
                }
            }

            function onDocDown(e) {
                if (mode.value === 'setting-start' || mode.value === 'setting-end') {
                    if (rootEl.value && !rootEl.value.contains(e.target)) {
                        selStart.value = snapStart;
                        selEnd.value = snapEnd;
                        mode.value = 'idle';
                        hoverPx.value = -1;
                        draw();
                    }
                }
            }

            /* ═══════════════════════════════════════════════
             *  Trim / Reset
             * ═══════════════════════════════════════════════ */
            function doTrim() {
                var payload = { start: selStartSec.value, end: selEndSec.value };
                emit('trim', payload);
                viewStart.value = selStart.value;
                viewEnd.value = selEnd.value;
                selStart.value = viewStart.value;
                selEnd.value = viewEnd.value;
                draw();
            }

            function resetView() {
                viewStart.value = 0; viewEnd.value = 1;
                selStart.value = 0; selEnd.value = 1;
                fireChange(true);
                draw();
            }

            /* ═══════════════════════════════════════════════
             *  Playback (play / loop)
             * ═══════════════════════════════════════════════ */
            function togglePlay() {
                var a = audioEl.value; if (!a || !duration.value) return;
                if (isPlaying.value || isLooping.value) { stopPlayback(); return; }
                isLooping.value = false;
                isPlaying.value = true;
                a.currentTime = selStartSec.value;
                a.play().catch(function () {});
                startRAF();
            }

            function toggleLoop() {
                var a = audioEl.value; if (!a || !duration.value) return;
                if (isLooping.value) { stopPlayback(); return; }
                isPlaying.value = false;
                isLooping.value = true;
                a.currentTime = selStartSec.value;
                a.play().catch(function () {});
                startRAF();
            }

            function stopPlayback() {
                if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
                var a = audioEl.value;
                if (a) a.pause();
                isPlaying.value = false;
                isLooping.value = false;
                playheadPx.value = -1;
                draw();
            }

            function startRAF() {
                if (rafId) cancelAnimationFrame(rafId);
                function tick() {
                    var a = audioEl.value;
                    if (!a || (!isPlaying.value && !isLooping.value)) { rafId = null; return; }
                    var t = a.currentTime;
                    var absPct = duration.value > 0 ? t / duration.value : 0;
                    var vp = (absPct - viewStart.value) / (viewEnd.value - viewStart.value);
                    playheadPx.value = Math.max(0, Math.min(1, vp)) * (canvasEl.value ? canvasEl.value.offsetWidth : 0);
                    if (t >= selEndSec.value) {
                        if (isLooping.value) {
                            a.currentTime = selStartSec.value;
                        } else {
                            a.pause();
                            isPlaying.value = false;
                            playheadPx.value = -1;
                            draw();
                            rafId = null;
                            return;
                        }
                    }
                    draw();
                    rafId = requestAnimationFrame(tick);
                }
                rafId = requestAnimationFrame(tick);
            }

            /* ═══════════════════════════════════════════════
             *  Throttled change emit
             * ═══════════════════════════════════════════════ */
            function fireChange(force) {
                var now = Date.now();
                if (force || now - lastChangeT >= 500) {
                    lastChangeT = now;
                    emit('change', { start: selStartSec.value, end: selEndSec.value });
                }
            }

            /* ═══════════════════════════════════════════════
             *  Lifecycle
             * ═══════════════════════════════════════════════ */
            watch(function () { return props.src; }, function (val) {
                stopPlayback();
                viewStart.value = 0; viewEnd.value = 1;
                selStart.value = 0; selEnd.value = 1;
                mode.value = 'idle'; hoverPx.value = -1;
                peaks = []; duration.value = 0;
                if (val) nextTick(decode); else nextTick(draw);
            });

            onMounted(function () {
                document.addEventListener('mousedown', onDocDown, true);
                window.addEventListener('resize', draw);
                if (props.src) decode();
                else nextTick(draw);
            });

            onBeforeUnmount(function () {
                if (rafId) cancelAnimationFrame(rafId);
                document.removeEventListener('mousedown', onDocDown, true);
                window.removeEventListener('resize', draw);
                document.removeEventListener('mousemove', onDocMove);
                document.removeEventListener('mouseup', onDocUp);
            });

            return {
                rootEl: rootEl, canvasEl: canvasEl, audioEl: audioEl,
                rootStyle: rootStyle,
                canvasH: canvasH, mode: mode, isLoading: isLoading,
                selStartVP: selStartVP, selEndVP: selEndVP,
                selStartSec: selStartSec, selEndSec: selEndSec, selLenSec: selLenSec,
                isZoomed: isZoomed,
                isPlaying: isPlaying, isLooping: isLooping,
                playIcon: playIcon,
                ICON_LOOP: ICON_LOOP, ICON_TRIM: ICON_TRIM, ICON_RESET: ICON_RESET,
                clickStartHandle: clickStartHandle, clickEndHandle: clickEndHandle,
                onCanvasDown: onCanvasDown, onCanvasMove: onCanvasMove, onCanvasLeave: onCanvasLeave,
                togglePlay: togglePlay, toggleLoop: toggleLoop,
                doTrim: doTrim, resetView: resetView
            };
        },
        template: [
            '<div ref="rootEl" class="at-root" :style="rootStyle">',
            '  <audio ref="audioEl" :src="src" preload="metadata" style="display:none"></audio>',
            '',
            '  <div v-if="isLoading" class="at-loading" :style="{ height: canvasH + \'px\' }">解码音频中…</div>',
            '  <div v-else class="at-canvas-wrap" :style="{ height: canvasH + \'px\' }">',
            '    <canvas ref="canvasEl" class="at-canvas"',
            '      @mousedown="onCanvasDown" @mousemove="onCanvasMove" @mouseleave="onCanvasLeave"',
            '      :style="{ cursor: mode === \'setting-start\' || mode === \'setting-end\' ? \'crosshair\' : (mode === \'dragging\' ? \'grabbing\' : \'default\') }"></canvas>',
            '',
            '    <!-- Toolbar: play / loop / trim -->',
            '    <div class="at-toolbar">',
            '      <button class="at-tool-btn at-btn-play" data-action="play"',
            '        :class="{ playing: isPlaying || isLooping }"',
            '        :title="(isPlaying || isLooping) ? \'暂停\' : \'播放选段\'"',
            '        @click="togglePlay" v-html="playIcon"></button>',
            '      <button class="at-tool-btn at-btn-loop" data-action="loop"',
            '        :class="{ active: isLooping }"',
            '        :title="isLooping ? \'停止循环\' : \'循环播放选段\'"',
            '        @click="toggleLoop" v-html="ICON_LOOP"></button>',
            '      <button class="at-tool-btn at-btn-trim" data-action="trim"',
            '        title="裁剪选段（放大到全宽）"',
            '        @click="doTrim" v-html="ICON_TRIM"></button>',
            '    </div>',
            '',
            '    <!-- Reset (only when zoomed) -->',
            '    <div v-if="isZoomed" class="at-toolbar-right">',
            '      <button class="at-tool-btn at-btn-reset" data-action="reset"',
            '        title="重置视图"',
            '        @click="resetView" v-html="ICON_RESET"></button>',
            '    </div>',
            '',
            '    <!-- Handle click zones -->',
            '    <div v-show="mode === \'idle\'" class="at-handle-zone"',
            '      :style="{ left: selStartVP + \'%\', transform: \'translateX(-50%)\' }"',
            '      @mousedown.stop="clickStartHandle" title="点击设置起点"></div>',
            '    <div v-show="mode === \'idle\'" class="at-handle-zone"',
            '      :style="{ left: selEndVP + \'%\', transform: \'translateX(-50%)\' }"',
            '      @mousedown.stop="clickEndHandle" title="点击设置终点"></div>',
            '  </div>',
            '',
            '  <!-- Info bar -->',
            '  <div class="at-info">',
            '    <span class="at-time">{{ selStartSec.toFixed(1) }}s – {{ selEndSec.toFixed(1) }}s</span>',
            '    <span class="at-dur">({{ selLenSec.toFixed(1) }}s)</span>',
            '    <span v-if="mode === \'setting-start\'" class="at-status">▸ 点击波形设置起点，控件外点击取消</span>',
            '    <span v-if="mode === \'setting-end\'" class="at-status">▸ 点击波形设置终点，控件外点击取消</span>',
            '    <span v-if="mode === \'dragging\'" class="at-status">▸ 拖拽中…</span>',
            '  </div>',
            '</div>'
        ].join('\n')
    };

    /* ── Export ── */
    if (typeof window !== 'undefined') {
        window.AudioTrimmer = AudioTrimmer;
    }
})();
