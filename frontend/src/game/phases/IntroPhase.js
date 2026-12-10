import { el } from "../../core/utils/DOMBuilder.js";
import { GamePhase } from "./GamePhase.js";
import { WorldPhase } from "./WorldPhase.js";
import { AmbientBackground, GlitchEffect, createRiftElement } from "../utilities/IntroVisuals.js";
import { LanguageManager } from "../../core/utils/LanguageManager.js";
import { AudioManager } from "../managers/AudioManager.js";
import { SettingsManager } from "../../core/utils/SettingsManager.js";

/**
 * Represents the introductory cinematic phase of the game.
 */
export class IntroPhase extends GamePhase {
    static ONE_SECOND_MS = 1000;
    static GLITCH_DELAY_MS = IntroPhase.ONE_SECOND_MS * 25.2;
    static RIFT_OPENING_DELAY_MS = IntroPhase.GLITCH_DELAY_MS + IntroPhase.ONE_SECOND_MS * 3.8;
    static STATIC_STATE_DELAY_MS = IntroPhase.RIFT_OPENING_DELAY_MS + IntroPhase.ONE_SECOND_MS * 3.4;
    static DIALOGUE_DELAY_MS = IntroPhase.STATIC_STATE_DELAY_MS + IntroPhase.ONE_SECOND_MS * 0.8;
    static RIFT_TRANSITION_DELAY_MS = IntroPhase.ONE_SECOND_MS * 10;
    static IDLE_REMINDER_DELAY_MS = IntroPhase.ONE_SECOND_MS * 20;
    static MIN_AUTO_SKIP_DELAY_MS = IntroPhase.ONE_SECOND_MS * 10;

    /**
     * Creates an instance of IntroPhase.
     * @param {any} gameEngine - The gameEngine.
     */
    constructor(gameEngine) {
        super(gameEngine);
        this.camera = this.gameEngine.camera;
        this.container = null;
        this.video = null;
        this.rift = null;
        this.ambientBackground = null;
        this.glitchEffect = null;
        this.timeouts = [];
        this.onRiftClick = this.handleRiftClick.bind(this);

        this.dialogueContainer = null;
        this.dialogueText = null;
        this.dialogueStep = 0;
        this.dialogues = [1, 2, 3, 4, 5].map((n) => LanguageManager.t(`engine.introDialogue${n}`));
        this.dialogueTimeout = null;
        this.typewriterInterval = null;
        this.idleTimeout = null;
        this.isIdleDialogueActive = false;
        this.hasExited = false;
        this.skipButton = null;
    }

    /**
     * Initializes the intro phase, setting up DOM elements and starting the timeline.
     * @returns {Promise<void>}
     */
    async init() {
        AudioManager.init();
        AudioManager.preloadSound("/asset/game_assets/sounds/tic.wav");
        AudioManager.preloadSound("/asset/game_assets/sounds/rift.wav");
        AudioManager.preloadSound("/asset/game_assets/sounds/rift-clic.wav");
        AudioManager.preloadSound("/asset/game_assets/sounds/pull.wav");

        this.createCinematicDOM();
        this.ambientBackground = new AmbientBackground(this.container);
        this.ambientBackground.start();
        this.fadeInAudio();
        this.showPrologue().then(() => {
            this.startCinematicTimeline();
        });
    }

    /**
     * Fades in the video audio smoothly.
     */
    fadeInAudio() {
        if (!this.video) return;

        this.video.volume = 0;
        this.video.muted = true;

        const playPromise = this.video.play();
        if (playPromise !== undefined) {
            playPromise.then(() => {
                this.video.muted = false;
            }).catch(() => {
                this.video.muted = true;
                this.video.play().catch(e => console.warn("Video playback blocked", e));
            });
        }

        if (this.audioInterval) clearInterval(this.audioInterval);
        this.audioInterval = setInterval(() => {
            if (!this.video) {
                clearInterval(this.audioInterval);
                return;
            }
            if (this.video.volume < 0.95) {
                this.video.volume += 0.05;
            } else {
                this.video.volume = 1;
                clearInterval(this.audioInterval);
            }
        }, 250);
    }

    /**
     * Shows the prologue text on a black screen before the cinematic.
     * @returns {Promise<void>}
     */
    async showPrologue() {
        return new Promise((resolve) => {
            const prologueText = el("div", { className: "intro-prologue-text" }, this.getPrologueText());
            const prologueContainer = el("div", { className: "intro-prologue-container" }, prologueText);

            this.container.appendChild(prologueContainer);

            this.timeouts.push(setTimeout(() => {
                prologueText.classList.add("visible");
            }, 1000));

            this.timeouts.push(setTimeout(() => {
                prologueText.classList.remove("visible");
            }, 8000));

            this.timeouts.push(setTimeout(() => {
                prologueContainer.classList.add("hidden");
            }, 9500));

            this.timeouts.push(setTimeout(() => {
                if (this.container && prologueContainer.parentElement) {
                    this.container.removeChild(prologueContainer);
                }
                resolve();
            }, 11000));
        });
    }

    /**
     * Builds the prologue line with the player's real weekday and time (fourth-wall hook).
     * @returns {string}
     */
    getPrologueText() {
        const now = new Date();
        const locale = LanguageManager.getLanguage() === "fr" ? "fr-FR" : "en-US";
        const day = now.toLocaleDateString(locale, { weekday: "long" });
        const time = now.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
        return LanguageManager.t("engine.introPrologue", {
            day: day.charAt(0).toUpperCase() + day.slice(1),
            time
        });
    }

    /**
     * Creates the main DOM elements for the cinematic video and rift.
     */
    createCinematicDOM() {
        this.video = el("video", {
            className: "intro-video",
            src: "/asset/game_assets/videos/bg.mp4",
            autoplay: true,
            loop: true,
            muted: true,
            playsInline: true,
            disablePictureInPicture: true,
            controls: false,
            oncontextmenu: (e) => e.preventDefault()
        });

        this.rift = createRiftElement();

        this.container = el("div", { className: "intro-cinematic-container" }, this.video, this.rift);
        this.createDialogueDOM();

        this.skipButton = el(
            "button",
            {
                type: "button",
                className: "intro-skip-btn",
                "aria-label": LanguageManager.t("engine.introSkip"),
                onclick: () => this.skipIntro()
            },
            LanguageManager.t("engine.introSkip"),
            el("kbd", {}, "Esc")
        );
        this.container.appendChild(this.skipButton);
        document.body.appendChild(this.container);
    }

    /**
     * Creates the DOM elements for the dialogue UI.
     */
    createDialogueDOM() {
        this.dialogueText = el("span", { className: "intro-dialogue-text" });
        const skipIndicator = el("div", { className: "dialogue-skip-indicator" }, LanguageManager.t("common.skipIndicator"));
        const bubble = el("div", { className: "intro-dialogue-bubble" }, this.dialogueText, skipIndicator);
        const tail = el("div", { className: "intro-dialogue-tail" });

        this.dialogueContainer = el("div", { className: "intro-dialogue-container" }, tail, bubble);
        this.container.appendChild(this.dialogueContainer);
    }

    /**
     * Starts the timed sequence of cinematic events.
     */
    startCinematicTimeline() {
        this.timeouts.push(
            setTimeout(() => {
                this.triggerGlitches();
            }, IntroPhase.GLITCH_DELAY_MS)
        );

        this.timeouts.push(
            setTimeout(() => {
                this.triggerRiftOpening();
            }, IntroPhase.RIFT_OPENING_DELAY_MS)
        );

        this.timeouts.push(
            setTimeout(() => {
                this.triggerStaticState();
            }, IntroPhase.STATIC_STATE_DELAY_MS)
        );

        this.timeouts.push(
            setTimeout(() => {
                this.triggerDialogue();
            }, IntroPhase.DIALOGUE_DELAY_MS)
        );
    }

    /**
     * Triggers the glitch effects on the video and container.
     */
    triggerGlitches() {
        if (this.video) {
            this.video.classList.add("glitching");

            if (this.audioInterval) {
                clearInterval(this.audioInterval);
                this.audioInterval = null;
            }
        }
        // Corrupts the real video picture; also drives freezes/skips, which cut and resume the audio
        this.glitchEffect = new GlitchEffect(
            this.container,
            this.video,
            IntroPhase.RIFT_OPENING_DELAY_MS - IntroPhase.GLITCH_DELAY_MS,
            AudioManager.audioContext
                ? { context: AudioManager.audioContext, volume: SettingsManager.getVolume("environment") }
                : null
        );
        this.glitchEffect.start();
    }

    /**
     * Triggers the appearance of the rift and pauses the video.
     */
    triggerRiftOpening() {
        if (this.audioGlitchInterval) {
            clearInterval(this.audioGlitchInterval);
            this.audioGlitchInterval = null;
        }
        // The stream is dead: stop the corruption overlay so only the frozen picture remains
        if (this.glitchEffect) {
            this.glitchEffect.destroy();
            this.glitchEffect = null;
        }
        if (this.rift) {
            this.rift.classList.add("visible");
            AudioManager.playSFX("/asset/game_assets/sounds/rift.wav", "environment", 1.0);
        }
        if (this.container) {
            const flash = el("div", { className: "rift-flash" });
            flash.addEventListener("animationend", () => flash.remove(), { once: true });
            this.container.appendChild(flash);
            this.container.classList.add("rift-burst");
            this.timeouts.push(setTimeout(() => {
                if (this.container) this.container.classList.remove("rift-burst");
            }, 600));
        }
        if (this.video) {
            this.video.pause();
            this.video.playbackRate = 1.0;
            this.video.volume = 1.0;
            this.video.classList.add("glitch-paused");
        }
        if (this.container) {
            this.container.classList.add("glitch-paused");
        }
    }

    /**
     * Transitions the video state to a static broken look.
     */
    triggerStaticState() {
        if (this.video && this.rift) {
            this.video.classList.remove("glitching");
            this.video.classList.remove("glitch-paused");
            this.video.classList.add("static-broken");
        }
        if (this.container) {
            this.container.classList.remove("glitch-paused");
        }
    }

    /**
     * Shows the dialogue container and starts the dialogue sequence.
     */
    triggerDialogue() {
        if (!this.dialogueContainer) return;
        this.dialogueContainer.classList.add("visible");
        this.showNextDialogue();
    }

    /**
     * Displays the next piece of dialogue with a typewriter effect.
     */
    showNextDialogue() {
        if (this.dialogueTimeout) {
            clearTimeout(this.dialogueTimeout);
            this.dialogueTimeout = null;
        }
        if (this.typewriterInterval) {
            clearInterval(this.typewriterInterval);
            this.typewriterInterval = null;
        }

        if (this.dialogueStep < this.dialogues.length) {
            const fullText = this.dialogues[this.dialogueStep];
            this.dialogueText.textContent = "";
            this.dialogueStep++;
            let charIndex = 0;

            this.typewriterInterval = setInterval(() => {
                const char = fullText[charIndex];
                this.dialogueText.textContent += char;
                if (char !== ' ') {
                    AudioManager.playSFX("/asset/game_assets/sounds/tic.wav", "ui", 0.4);
                }
                charIndex++;
                if (charIndex >= fullText.length) {
                    clearInterval(this.typewriterInterval);
                    this.typewriterInterval = null;
                    
                    const autoSkipDelay = Math.max(IntroPhase.MIN_AUTO_SKIP_DELAY_MS, fullText.length * 80);
                    this.dialogueTimeout = setTimeout(() => {
                        this.advanceDialogue();
                    }, autoSkipDelay);
                }
            }, 50);
        } else {
            this.endDialogue();
        }
    }

    /**
     * Advances the dialogue instantly if it's currently typing out.
     */
    advanceDialogue() {
        if (this.typewriterInterval) {
            clearInterval(this.typewriterInterval);
            this.typewriterInterval = null;
            const fullText = this.dialogues[this.dialogueStep - 1];
            this.dialogueText.textContent = fullText;

            if (this.dialogueTimeout) clearTimeout(this.dialogueTimeout);
            const autoSkipDelay = Math.max(IntroPhase.MIN_AUTO_SKIP_DELAY_MS, (fullText || '').length * 80);
            this.dialogueTimeout = setTimeout(() => {
                this.advanceDialogue();
            }, autoSkipDelay);
        } else {
            this.showNextDialogue();
        }
    }

    /**
     * Ends the dialogue sequence and makes the rift clickable.
     */
    endDialogue() {
        if (this.dialogueContainer) {
            this.dialogueContainer.classList.remove("visible");
        }
        if (this.rift) {
            this.rift.classList.add("clickable");
            this.rift.addEventListener("click", this.onRiftClick);
        }
        this.idleTimeout = setTimeout(() => {
            this.triggerIdleDialogue();
        }, IntroPhase.IDLE_REMINDER_DELAY_MS);
    }

    /**
     * Triggers the idle reminder dialogue after 10 seconds of inaction.
     */
    triggerIdleDialogue() {
        this.isIdleDialogueActive = true;
        if (this.dialogueContainer) {
            this.dialogueContainer.classList.add("visible");
        }
        const fullText = LanguageManager.t("engine.introDialogueIdle");
        this.dialogueText.textContent = "";
        let charIndex = 0;

        this.typewriterInterval = setInterval(() => {
            const char = fullText[charIndex];
            this.dialogueText.textContent += char;
            if (char !== ' ') {
                AudioManager.playSFX("/asset/game_assets/sounds/tic.wav", "ui", 0.4);
            }
            charIndex++;
            if (charIndex >= fullText.length) {
                clearInterval(this.typewriterInterval);
                this.typewriterInterval = null;
            }
        }, 50);
    }

    /**
     * Instantly finishes typing or starts the game if the idle text is fully typed.
     */
    advanceIdleDialogue() {
        if (this.typewriterInterval) {
            clearInterval(this.typewriterInterval);
            this.typewriterInterval = null;
            this.dialogueText.textContent = LanguageManager.t("engine.introDialogueIdle");
        } else {
            this.handleRiftClick();
        }
    }

    /**
     * Handles clicking on the rift, transitioning to the next phase.
     */
    handleRiftClick() {
        if (this.idleTimeout) {
            clearTimeout(this.idleTimeout);
            this.idleTimeout = null;
        }
        if (this.dialogueContainer) {
            this.dialogueContainer.classList.remove("visible");
        }
        this.rift.removeEventListener("click", this.onRiftClick);
        this.rift.classList.remove("clickable");
        this.container.classList.add("transitioning");
        
        AudioManager.playSFX("/asset/game_assets/sounds/rift-clic.wav", "environment", 1.0);
        
        this.timeouts.push(setTimeout(() => {
            AudioManager.playSFX("/asset/game_assets/sounds/pull.wav", "environment", 1.0);
        }, 300));

        this.timeouts.push(setTimeout(() => {
            this.exitToGame();
        }, IntroPhase.RIFT_TRANSITION_DELAY_MS));
    }

    /**
     * Skips the whole intro (prologue, cinematic, dialogue or the post-rift wait).
     */
    skipIntro() {
        if (this.hasExited || !this.container) return;

        // Stop everything still scheduled or playing, then fade out quickly
        this.timeouts.forEach((id) => clearTimeout(id));
        this.timeouts = [];
        [this.dialogueTimeout, this.idleTimeout].forEach((id) => id && clearTimeout(id));
        [this.typewriterInterval, this.audioInterval, this.audioGlitchInterval].forEach((id) => id && clearInterval(id));
        this.dialogueTimeout = this.idleTimeout = null;
        this.typewriterInterval = this.audioInterval = this.audioGlitchInterval = null;
        if (this.glitchEffect) {
            this.glitchEffect.destroy();
            this.glitchEffect = null;
        }
        if (this.video) this.video.pause();
        if (this.dialogueContainer) this.dialogueContainer.classList.remove("visible");
        if (this.rift) this.rift.classList.remove("clickable");

        this.container.classList.add("skipping");
        this.timeouts.push(setTimeout(() => this.exitToGame(), 450));
    }

    /**
     * Leaves the intro and loads the first level (only once).
     */
    exitToGame() {
        if (this.hasExited) return;
        this.hasExited = true;
        this.gameEngine.loadLevel(this.gameEngine.currentLevel || 1);
    }

    /**
     * Updates the logic for this phase.
     * @param {any} _deltaTime - The _deltaTime.
     */
    update(_deltaTime) {}

    /**
     * Draws the elements of this phase.
     */
    draw() {}

    /**
     * Handles keyboard interactions during the intro.
     * @param {any} _event - The _event.
     */
    handleKeyDown(_event) {
        if (_event.code === "Escape") {
            _event.preventDefault();
            this.skipIntro();
            return;
        }
        if (
            this.dialogueContainer &&
            this.dialogueContainer.classList.contains("visible")
        ) {
            if (_event.code === "Space" || _event.code === "Enter") {
                _event.preventDefault();
                if (this.isIdleDialogueActive) {
                    this.advanceIdleDialogue();
                } else {
                    this.advanceDialogue();
                }
            }
        } else if (this.rift && this.rift.classList.contains("clickable")) {
            if (_event.code === "Space" || _event.code === "Enter") {
                _event.preventDefault();
                this.handleRiftClick();
            }
        }
    }

    /**
     * Cleans up all DOM elements and timeouts.
     */
    cleanup() {
        if (this.video) {
            try {
                this.video.pause();
                this.video.src = "";
                this.video.load();
            } catch (e) {
                console.warn(e);
            }
            this.video = null;
        }
        if (this.glitchSoundNode) {
            try { this.glitchSoundNode.stop(); } catch (e) {}
            this.glitchSoundNode = null;
        }
        if (this.glitchEffect) {
            this.glitchEffect.destroy();
            this.glitchEffect = null;
        }
        if (this.ambientBackground) {
            this.ambientBackground.destroy();
            this.ambientBackground = null;
        }
        this.timeouts.forEach((id) => clearTimeout(id));
        this.timeouts = [];
        if (this.dialogueTimeout) {
            clearTimeout(this.dialogueTimeout);
            this.dialogueTimeout = null;
        }
        if (this.idleTimeout) {
            clearTimeout(this.idleTimeout);
            this.idleTimeout = null;
        }
        if (this.audioInterval) {
            clearInterval(this.audioInterval);
            this.audioInterval = null;
        }
        if (this.audioGlitchInterval) {
            clearInterval(this.audioGlitchInterval);
            this.audioGlitchInterval = null;
        }
        if (this.typewriterInterval) {
            clearInterval(this.typewriterInterval);
            this.typewriterInterval = null;
        }
        if (this.rift) {
            this.rift.removeEventListener("click", this.onRiftClick);
        }
        if (this.container) {
            this.container.remove();
            this.container = null;
        }
    }
}
