import { LanguageManager } from "../../../core/utils/LanguageManager.js";
import { el } from "../../../core/utils/DOMBuilder.js";

export class JumpWordUI {
    constructor() {
        this.uiOverlay = null;
        this.wordDisplay = null;
        this.gaugeFillEl = null;
        this.gaugeTextEl = null;
        this._wordNodes = new Map();
    }

    /**
     * Builds the u i.
     */
    buildUI() {
        this.uiOverlay = document.createElement("div");
        this.uiOverlay.classList.add("mission-overlay");

        const instructionDisplay = document.createElement("div");
        instructionDisplay.classList.add("mission-instruction");
        instructionDisplay.innerText = LanguageManager.t("game.jumpInstruction");

        const gaugeWrapper = document.createElement("div");
        gaugeWrapper.classList.add("jump-gauge-wrapper");

        const gaugeTitle = document.createElement("div");
        gaugeTitle.classList.add("jump-gauge-title");
        gaugeTitle.innerText = LanguageManager.t("game.jumpPowerTitle");

        const gaugeContainer = document.createElement("div");
        gaugeContainer.classList.add("jump-gauge-container");

        this.gaugeFillEl = document.createElement("div");
        this.gaugeFillEl.classList.add("jump-gauge-fill");

        this.gaugeTextEl = document.createElement("div");
        this.gaugeTextEl.classList.add("jump-gauge-text");
        this.gaugeTextEl.innerText = "0%";

        gaugeContainer.appendChild(this.gaugeFillEl);
        gaugeContainer.appendChild(this.gaugeTextEl);

        gaugeWrapper.appendChild(gaugeTitle);
        gaugeWrapper.appendChild(gaugeContainer);

        this.wordDisplay = document.createElement("div");
        this.wordDisplay.classList.add("mission-word-container");

        this.uiOverlay.appendChild(instructionDisplay);
        this.uiOverlay.appendChild(gaugeWrapper);
        this.uiOverlay.appendChild(this.wordDisplay);
        document.body.appendChild(this.uiOverlay);

        this.updateGaugeUI(0);
    }

    /**
     * Updates the gauge u i.
     * @param {any} percentageRaw - The percentageRaw.
     */
    updateGaugeUI(percentageRaw) {
        if (!this.gaugeFillEl || !this.gaugeTextEl) return;
        
        const percentage = Math.min(100, Math.floor(percentageRaw * 100));
        this.gaugeFillEl.style.height = percentage + "%";
        this.gaugeTextEl.innerText = `${percentage}%`;

        const hue = 120 - (percentage * 1.2); 
        this.gaugeFillEl.style.background = `hsl(${hue}, 80%, 50%)`;
        this.gaugeFillEl.style.boxShadow = `0 0 10px hsla(${hue}, 80%, 50%, 0.5)`;

        if (percentage >= 100) {
            this.gaugeFillEl.parentElement.classList.add("full");
        }
    }

    /**
     * Updates the word display.
     * @param {any} activeWords - The activeWords.
     * @param {any} currentWordId - The currentWordId.
     * @param {any} currentTyped - The currentTyped.
     */
    updateWordDisplay(activeWords, currentWordId, currentTyped) {
        if (!this.wordDisplay) return;

        const existingIds = new Set();
        for (let i = 0; i < activeWords.length; i++) {
            existingIds.add(activeWords[i].id);
        }

        for (const [id, entry] of this._wordNodes) {
            if (!existingIds.has(id)) {
                entry.el.remove();
                this._wordNodes.delete(id);
            }
        }

        for (let i = 0; i < activeWords.length; i++) {
            const ws = activeWords[i];
            let entry = this._wordNodes.get(ws.id);
            if (!entry) {
                const wordEl = document.createElement("div");
                wordEl.id = "word-" + ws.id;
                wordEl.classList.add("mission-word");
                wordEl.style.left = ws.x + "%";
                wordEl.style.top = ws.y + "%";
                this.wordDisplay.appendChild(wordEl);
                entry = { el: wordEl, lastRenderKey: null };
                this._wordNodes.set(ws.id, entry);
            }

            const wordEl = entry.el;
            const targetOpacity = ws.phase === "completed" ? ws.opacity : ws.scale;
            wordEl.style.transform = `translate3d(-50%, -50%, 0) scale(${ws.scale.toFixed(3)})`;
            wordEl.style.opacity = targetOpacity.toFixed(3);

            const isCurrent = currentWordId === ws.id;
            const renderKey = ws.phase === "completed"
                ? `c:${ws.word}`
                : isCurrent
                    ? `a:${currentTyped}:${ws.errorFlash ? 1 : 0}`
                    : `i:${ws.word}`;

            if (entry.lastRenderKey !== renderKey) {
                entry.lastRenderKey = renderKey;
                this.renderWordSpans(ws, wordEl, currentWordId, currentTyped);
            }
        }
    }

    /**
     * Renders the word spans.
     * @param {any} ws - The ws.
     * @param {any} wordEl - The wordEl.
     * @param {any} currentWordId - The currentWordId.
     * @param {any} currentTyped - The currentTyped.
     */
    renderWordSpans(ws, wordEl, currentWordId, currentTyped) {
        if (ws.phase === "completed") {
            const typedSpan = document.createElement("span");
            typedSpan.classList.add("typed");
            typedSpan.innerText = ws.word;
            wordEl.innerHTML = "";
            wordEl.appendChild(typedSpan);
        } else if (currentWordId === ws.id) {
            const typedSpan = document.createElement("span");
            typedSpan.classList.add("typed");
            typedSpan.innerText = currentTyped;

            wordEl.innerHTML = "";
            wordEl.appendChild(typedSpan);

            let remainingWord = ws.word.substring(currentTyped.length);

            if (ws.errorFlash && remainingWord.length > 0) {
                const errorSpan = document.createElement("span");
                errorSpan.classList.add("next-error");
                errorSpan.innerText = remainingWord[0];
                wordEl.appendChild(errorSpan);
                remainingWord = remainingWord.substring(1);
            }

            if (remainingWord.length > 0) {
                const restSpan = document.createElement("span");
                restSpan.innerText = remainingWord;
                wordEl.appendChild(restSpan);
            }

            wordEl.style.opacity = ws.scale;
        } else {
            wordEl.innerHTML = "";
            const span = document.createElement("span");
            span.innerText = ws.word;
            wordEl.appendChild(span);
        }
    }

    /**
     * Cleans up the jump word UI component resources.
     */
    cleanup() {
        this._wordNodes.clear();
        if (this.uiOverlay) {
            this.uiOverlay.remove();
            this.uiOverlay = null;
        }
        const style = document.getElementById("bridge-event-styles");
        if (style) style.remove();
    }
}
