/**
 * AmbientBackground class that handles rendering a persistent background animation.
 */
export class AmbientBackground {
    /**
     * Constructs an AmbientBackground instance.
     * @param {any} parentContainer - The parentContainer.
     */
    constructor(parentContainer) {
        this.canvas = document.createElement("canvas");
        this.canvas.className = "background-canvas-persistent";
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        parentContainer.prepend(this.canvas);
        this.context = this.canvas.getContext("2d");
        this.animationId = null;
        this.runFrame = this.runFrame.bind(this);
        this._scanlineCanvas = this._buildScanlineCanvas(this.canvas.width, this.canvas.height);
    }

    _buildScanlineCanvas(w, h) {
        const off = document.createElement("canvas");
        off.width = w;
        off.height = h;
        const octx = off.getContext("2d");
        octx.fillStyle = "rgba(0, 255, 100, 0.018)";
        for (let y = 0; y < h; y += 4) {
            octx.fillRect(0, y, w, 1);
        }
        return off;
    }

    /**
     * Starts the background animation loop.
     */
    start() {
        this.animationId = requestAnimationFrame(this.runFrame);
    }

    /**
     * Executes a single animation frame.
     */
    runFrame() {
        const ctx = this.context;
        const w = this.canvas.width;
        const h = this.canvas.height;
        const time = performance.now() / 1000;

        ctx.clearRect(0, 0, w, h);

        if (this._scanlineCanvas) {
            ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 0.7);
            ctx.drawImage(this._scanlineCanvas, 0, 0);
            ctx.globalAlpha = 1;
        }

        const pulseRadius = 180 + 40 * Math.sin(time * 1.2);
        const gradient = ctx.createRadialGradient(
            w / 2,
            h / 2,
            0,
            w / 2,
            h / 2,
            pulseRadius
        );
        gradient.addColorStop(
            0,
            `rgba(0, 180, 255, ${0.04 + 0.02 * Math.sin(time * 1.5)})`
        );
        gradient.addColorStop(
            0.5,
            `rgba(100, 0, 255, ${0.02 + 0.01 * Math.cos(time)})`
        );
        gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);

        this.animationId = requestAnimationFrame(this.runFrame);
    }

    /**
     * Destroys the canvas and stops the animation.
     */
    destroy() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
        this._scanlineCanvas = null;
        if (this.canvas) {
            this.canvas.remove();
            this.canvas = null;
            this.context = null;
        }
    }
}

/**
 * Builds the rift as an SVG tear in the picture: a jagged opening with white-hot edges,
 * a cyan glow, and a dark starfield (the void) visible through it. Generated, so no asset.
 * @param {number} [width=240]
 * @param {number} [height=576]
 * @returns {HTMLDivElement} Element carrying the `cinematic-rift` class.
 */
export function createRiftElement(width = 240, height = 576) {
    const ns = "http://www.w3.org/2000/svg";
    const cx = width / 2;
    const maxHalfWidth = width * 0.17;
    const steps = 26;

    const centre = [];
    let drift = 0;
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const taper = Math.sin(Math.PI * t);
        drift = drift * 0.55 + (Math.random() - 0.5) * 30 * taper;
        centre.push({ x: cx + drift, y: t * height, w: maxHalfWidth * Math.pow(taper, 0.85) });
    }
    // Each edge gets its own small jitter so the opening reads as torn, not mirrored
    const left = centre.map((p) => `${(p.x - p.w * (0.75 + Math.random() * 0.5)).toFixed(1)},${p.y.toFixed(1)}`);
    const right = centre.map((p) => `${(p.x + p.w * (0.75 + Math.random() * 0.5)).toFixed(1)},${p.y.toFixed(1)}`);
    const outline = [...left, ...right.reverse()].join(" ");

    const uid = Math.random().toString(36).slice(2, 8);
    let stars = "";
    for (let i = 0; i < 40; i++) {
        const p = centre[1 + Math.floor(Math.random() * (steps - 1))];
        const x = p.x + (Math.random() - 0.5) * p.w * 1.6;
        const y = p.y + (Math.random() - 0.5) * (height / steps);
        const r = Math.random() < 0.15 ? 1.4 : 0.6 + Math.random() * 0.5;
        stars += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="#e6f6ff" opacity="${(0.4 + Math.random() * 0.6).toFixed(2)}"/>`;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "cinematic-rift";
    wrapper.setAttribute("role", "img");
    wrapper.setAttribute("aria-label", "rift");
    wrapper.innerHTML = `
<svg xmlns="${ns}" viewBox="0 0 ${width} ${height}" width="100%" height="100%" overflow="visible">
  <defs>
    <radialGradient id="rv-${uid}" cx="50%" cy="50%" r="60%">
      <stop offset="0%" stop-color="#1b2f5e"/>
      <stop offset="55%" stop-color="#070b1c"/>
      <stop offset="100%" stop-color="#000"/>
    </radialGradient>
    <filter id="rg-${uid}" x="-100%" y="-10%" width="300%" height="120%">
      <feGaussianBlur stdDeviation="9"/>
    </filter>
    <filter id="re-${uid}" x="-50%" y="-5%" width="200%" height="110%">
      <feGaussianBlur stdDeviation="1.6"/>
    </filter>
    <clipPath id="rc-${uid}"><polygon points="${outline}"/></clipPath>
  </defs>
  <polygon points="${outline}" fill="none" stroke="#3fb6ff" stroke-width="16" opacity="0.55" filter="url(#rg-${uid})"/>
  <polygon points="${outline}" fill="url(#rv-${uid})"/>
  <g clip-path="url(#rc-${uid})">${stars}</g>
  <polygon points="${outline}" fill="none" stroke="#9fe3ff" stroke-width="4" opacity="0.9" filter="url(#re-${uid})"/>
  <polygon points="${outline}" fill="none" stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round"/>
</svg>`;
    return wrapper;
}

/**
 * GlitchEffect corrupts the actual video picture instead of drawing coloured shapes over it.
 *
 * Real playback failures are bursty and get worse: short hiccups at first, then torn scanlines,
 * stale macroblocks, colour-channel misalignment and hard freezes where the sound cuts out and
 * the stream skips ahead. Between bursts the canvas is cleared so the untouched video shows.
 */
export class GlitchEffect {
    /**
     * @param {HTMLElement} parentContainer - Element the overlay canvas is appended to.
     * @param {HTMLVideoElement} [video] - Video whose frames get corrupted.
     * @param {number} [durationMs=3800] - Time until the stream "dies" (intensity reaches 1).
     * @param {{context: AudioContext, volume: number}} [audio] - When given, each visual burst gets
     *   a matching synthesized sound (digital chatter, stuck-buffer buzz) so audio and picture fail together.
     */
    constructor(parentContainer, video = null, durationMs = 3800, audio = null) {
        this.video = video;
        this.durationMs = durationMs;
        this.audio = audio && audio.context && audio.volume > 0 ? audio : null;
        this._activeSounds = [];
        this._noiseBuffer = null;
        this.canvas = document.createElement("canvas");
        this.canvas.className = "glitch-canvas-overlay";
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        parentContainer.appendChild(this.canvas);
        this.context = this.canvas.getContext("2d");

        // Stale copy of the picture, used for frozen frames and leftover macroblocks
        this.snapshot = document.createElement("canvas");
        this.snapshot.width = this.canvas.width;
        this.snapshot.height = this.canvas.height;
        this.snapshotContext = this.snapshot.getContext("2d");

        // Scratch buffers for the colour-channel split
        this.channelA = document.createElement("canvas");
        this.channelB = document.createElement("canvas");

        this.animationId = null;
        this.startTime = 0;
        this.event = null;
        this.cooldownUntil = 0;
        this.runFrame = this.runFrame.bind(this);
    }

    /**
     * Starts the corruption sequence.
     */
    start() {
        this.startTime = performance.now();
        this.cooldownUntil = this.startTime + 250;
        this.animationId = requestAnimationFrame(this.runFrame);
    }

    _videoReady() {
        return this.video && this.video.readyState >= 2 && this.video.videoWidth > 0;
    }

    /** Rectangle matching the video's `object-fit: contain` placement. */
    _videoRect() {
        const w = this.canvas.width;
        const h = this.canvas.height;
        const scale = Math.min(w / this.video.videoWidth, h / this.video.videoHeight);
        const dw = this.video.videoWidth * scale;
        const dh = this.video.videoHeight * scale;
        return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
    }

    _drawFrame(ctx) {
        const r = this._videoRect();
        ctx.drawImage(this.video, r.x, r.y, r.w, r.h);
    }

    _takeSnapshot() {
        this.snapshotContext.clearRect(0, 0, this.snapshot.width, this.snapshot.height);
        this._drawFrame(this.snapshotContext);
    }

    _intensity(now) {
        const t = Math.min(1, (now - this.startTime) / this.durationMs);
        return t * t * (3 - 2 * t);
    }

    _pickEvent(now, intensity) {
        const roll = Math.random();
        // Freezes become more likely and longer as the stream degrades
        if (roll < 0.15 + intensity * 0.3) {
            return { type: "freeze", until: now + 90 + Math.random() * 120 + intensity * 380 };
        }
        if (roll < 0.45 + intensity * 0.2) {
            return { type: "blocks", until: now + 80 + Math.random() * 160 + intensity * 200 };
        }
        if (roll < 0.86) {
            return { type: "tear", until: now + 50 + Math.random() * 110 + intensity * 120 };
        }
        return { type: "split", until: now + 40 + Math.random() * 80 };
    }

    _beginEvent(event, intensity = 0) {
        this.event = event;
        event.seed = Math.random();
        this._playEventSound(event, intensity);
        // The video's own soundtrack drops out in sync with the picture
        if (this.video && event.type !== "freeze") {
            event.restoreVolume = this.video.volume;
            this.video.volume = Math.min(event.restoreVolume, 0.15 + Math.random() * 0.4);
        }
        if (event.type === "freeze" || event.type === "blocks") {
            this._takeSnapshot();
        }
        if (event.type === "freeze" && !this.video.paused) {
            event.pausedAt = this.video.currentTime;
            event.startedAt = performance.now();
            this.video.pause();
        }
    }

    _endEvent(now) {
        const event = this.event;
        if (event && event.type === "freeze" && event.pausedAt !== undefined && this.video) {
            // The stream "catches up": it skips the time it was frozen for, like a real stall
            const lost = (now - event.startedAt) / 1000;
            this.video.currentTime = event.pausedAt + lost + Math.random() * 0.08;
            this.video.play().catch(() => {});
        }
        if (event && event.restoreVolume !== undefined && this.video) {
            this.video.volume = event.restoreVolume;
        }
        this.event = null;
    }

    _getNoiseBuffer(ctx) {
        if (!this._noiseBuffer) {
            const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
            this._noiseBuffer = buffer;
        }
        return this._noiseBuffer;
    }

    /**
     * Synthesizes a short sound matching the visual event. Everything is cut hard at the end:
     * abrupt starts/stops are what make digital failures sound real.
     */
    _playEventSound(event, intensity) {
        if (!this.audio) return;
        const ctx = this.audio.context;
        if (ctx.state !== "running") return;

        const now = ctx.currentTime;
        const duration = Math.max(0.04, (event.until - performance.now()) / 1000);
        const end = now + duration;
        const level = this.audio.volume * (0.55 + 0.45 * intensity);

        const out = ctx.createGain();
        out.gain.value = 0;
        out.connect(ctx.destination);
        const nodes = [out];
        const sources = [];

        const gate = (gainParam, peak, stepMs, density) => {
            // Random on/off chatter, like a corrupted audio buffer
            for (let t = now; t < end; t += stepMs / 1000) {
                gainParam.setValueAtTime(Math.random() < density ? peak : 0, t);
            }
            gainParam.setValueAtTime(0, end);
        };

        if (event.type === "freeze") {
            // Stuck buffer: one short slice of sound looping very fast -> harsh constant buzz
            const buzz = ctx.createOscillator();
            buzz.type = "square";
            buzz.frequency.value = 45 + Math.random() * 70;
            const grit = ctx.createOscillator();
            grit.type = "sawtooth";
            grit.frequency.value = buzz.frequency.value * (2.01 + Math.random() * 0.03);
            const filter = ctx.createBiquadFilter();
            filter.type = "lowpass";
            filter.frequency.value = 900 + intensity * 1800;
            buzz.connect(filter);
            grit.connect(filter);
            filter.connect(out);
            out.gain.setValueAtTime(0.16 * level, now);
            out.gain.setValueAtTime(0, end);
            sources.push(buzz, grit);
            nodes.push(filter);
        } else if (event.type === "tear") {
            const noise = ctx.createBufferSource();
            noise.buffer = this._getNoiseBuffer(ctx);
            noise.loop = true;
            const band = ctx.createBiquadFilter();
            band.type = "bandpass";
            band.frequency.value = 900 + Math.random() * 2600;
            band.Q.value = 1.5 + Math.random() * 3;
            noise.connect(band);
            band.connect(out);
            gate(out.gain, 0.45 * level, 18 + Math.random() * 20, 0.65);
            sources.push(noise);
            nodes.push(band);
        } else if (event.type === "blocks") {
            // Data chirps: a square wave jumping between random pitches
            const osc = ctx.createOscillator();
            osc.type = "square";
            for (let t = now; t < end; t += 0.028) {
                osc.frequency.setValueAtTime(180 + Math.random() * 1800, t);
            }
            osc.connect(out);
            gate(out.gain, 0.07 * level, 28, 0.8);
            sources.push(osc);
        } else {
            const osc = ctx.createOscillator();
            osc.type = "sine";
            osc.frequency.value = 2800 + Math.random() * 3000;
            osc.connect(out);
            gate(out.gain, 0.05 * level, 22, 0.5);
            sources.push(osc);
        }

        const entry = { sources, nodes };
        this._activeSounds.push(entry);
        for (const src of sources) {
            src.start(now);
            src.stop(end + 0.01);
        }
        sources[0].onended = () => {
            for (const n of nodes) {
                try { n.disconnect(); } catch (_) {}
            }
            this._activeSounds = this._activeSounds.filter((e) => e !== entry);
        };
    }

    _stopAllSounds() {
        for (const { sources, nodes } of this._activeSounds) {
            for (const src of sources) {
                try { src.stop(); } catch (_) {}
            }
            for (const n of nodes) {
                try { n.disconnect(); } catch (_) {}
            }
        }
        this._activeSounds = [];
    }

    _drawTear(ctx, intensity, source) {
        const w = this.canvas.width;
        const h = this.canvas.height;
        ctx.drawImage(source, 0, 0);
        const bands = 2 + Math.floor(Math.random() * (3 + intensity * 7));
        for (let i = 0; i < bands; i++) {
            const y = Math.floor(Math.random() * h);
            const bandH = 2 + Math.floor(Math.random() * (8 + intensity * 40));
            const shift = (Math.random() - 0.5) * (20 + intensity * 160);
            ctx.drawImage(source, 0, y, w, bandH, shift, y, w, bandH);
        }
    }

    _drawBlocks(ctx, intensity) {
        const block = 16 * (1 + Math.floor(Math.random() * 3));
        const r = this._videoRect();
        const cols = Math.ceil(r.w / block);
        const rows = Math.ceil(r.h / block);
        const count = Math.floor(cols * rows * (0.02 + intensity * 0.12));
        for (let i = 0; i < count; i++) {
            const bx = r.x + Math.floor(Math.random() * cols) * block;
            const by = r.y + Math.floor(Math.random() * rows) * block;
            // Stale block, sometimes smeared from a neighbouring position
            const sx = bx + (Math.random() < 0.3 ? block * (Math.random() < 0.5 ? -1 : 1) : 0);
            const runLength = Math.random() < 0.4 ? 1 + Math.floor(Math.random() * 6) : 1;
            ctx.drawImage(this.snapshot, sx, by, block * runLength, block, bx, by, block * runLength, block);
        }
    }

    _drawSplit(ctx, intensity) {
        const w = this.canvas.width;
        const h = this.canvas.height;
        for (const c of [this.channelA, this.channelB]) {
            if (c.width !== w || c.height !== h) {
                c.width = w;
                c.height = h;
            }
        }
        const a = this.channelA.getContext("2d");
        const b = this.channelB.getContext("2d");
        a.globalCompositeOperation = "source-over";
        b.globalCompositeOperation = "source-over";
        a.clearRect(0, 0, w, h);
        b.clearRect(0, 0, w, h);
        this._drawFrame(a);
        this._drawFrame(b);
        a.globalCompositeOperation = "multiply";
        a.fillStyle = "#ff0000";
        a.fillRect(0, 0, w, h);
        b.globalCompositeOperation = "multiply";
        b.fillStyle = "#00ffff";
        b.fillRect(0, 0, w, h);

        const offset = 2 + intensity * 5;
        ctx.fillStyle = "#000";
        const r = this._videoRect();
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(this.channelA, offset, 0);
        ctx.drawImage(this.channelB, -offset, 0);
        ctx.globalCompositeOperation = "source-over";
    }

    /**
     * Executes a single animation frame of the corruption sequence.
     */
    runFrame() {
        this.animationId = requestAnimationFrame(this.runFrame);
        const ctx = this.context;
        if (!ctx) return;
        const now = performance.now();
        const intensity = this._intensity(now);

        if (!this._videoReady()) {
            ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            return;
        }

        if (this.event && now >= this.event.until) {
            this._endEvent(now);
            // Gaps between bursts shrink until the stream is constantly failing
            this.cooldownUntil = now + (1 - intensity) * (250 + Math.random() * 650);
        }

        if (!this.event && now >= this.cooldownUntil) {
            this._beginEvent(this._pickEvent(now, intensity), intensity);
        }

        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        if (!this.event) return;

        switch (this.event.type) {
            case "freeze":
                // Held picture; late in the sequence, the frozen frame itself starts breaking up
                if (intensity > 0.5 && Math.random() < intensity * 0.5) {
                    this._drawTear(ctx, intensity * 0.6, this.snapshot);
                } else {
                    ctx.drawImage(this.snapshot, 0, 0);
                }
                break;
            case "blocks":
                this._drawFrame(ctx);
                this._drawBlocks(ctx, intensity);
                break;
            case "tear": {
                // Re-roll the tear every other frame so it jitters like a losing sync signal
                if (!this.event.buffer || Math.random() < 0.5) {
                    this._takeSnapshot();
                    this.event.buffer = true;
                }
                this._drawTear(ctx, intensity, this.snapshot);
                break;
            }
            case "split":
                this._drawSplit(ctx, intensity);
                break;
        }
    }

    /**
     * Stops the corruption, restores normal playback state and removes the overlay.
     */
    destroy() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
        if (this.event && this.event.restoreVolume !== undefined && this.video) {
            this.video.volume = this.event.restoreVolume;
        }
        this.event = null;
        // Hard cut to silence: the stream is dead
        this._stopAllSounds();
        this._noiseBuffer = null;
        if (this.canvas) {
            this.canvas.remove();
            this.canvas = null;
            this.context = null;
        }
        this.snapshot = null;
        this.snapshotContext = null;
        this.channelA = null;
        this.channelB = null;
        this.video = null;
    }
}
