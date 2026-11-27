import { GamePhase } from "./GamePhase.js";
import * as THREE from "three";
import WorldMap from "../managers/WorldMap.js";
import { createWordlLayout } from "../utilities/WORLD_LAYOUT.js";
import Player from "../models/actors/Player.js";
import { DialogueBox } from "../ui/DialogueBox.js";
import { AudioManager } from "../managers/AudioManager.js";

const _sharedBreakTextureLoader = new THREE.TextureLoader();
let _cachedBreakTexture = null;

function getSharedBreakTexture(onLoad) {
    if (_cachedBreakTexture) {
        onLoad(_cachedBreakTexture);
        return;
    }
    _sharedBreakTextureLoader.load('/asset/game_assets/textures/break.webp', (tex) => {
        _cachedBreakTexture = tex;
        onLoad(tex);
    });
}

export class WorldPhase extends GamePhase {
    constructor(gameEngine, options = {}) {
        super(gameEngine);
        this.worldMap = null;
        this.player = null;
        this.camera = new THREE.PerspectiveCamera(
            50,
            window.innerWidth / window.innerHeight,
            0.1,
            1000
        );

        this.isTransitioning = false;
        this.isPlayingIntro = false;
        this.isStunnedAfterFall = false;
        this.stunTimer = 0;
        this.dropSpeed = 0;
        this.arrivalX = 0;
        this.arrivalZ = 0;
        this.targetY = 0;
        this.activeIntroType = null;
        this.startSkyfall = false;
        
        if (Array.isArray(options)) {
            this.options = {};
            this.events = options;
            this.introType = "random";
            this.dialogue = ["Testing the new reusable dialogue box!", "Here is a 3D model next to it."];
            this.dialogueModel = "/asset/game_assets/models/player.glb";
            this.storyEvents = [];
        } else {
            this.options = options;
            this.events = options.events || [];
            this.introType = options.introType || "random";
            this.dialogue = options.dialogue || [];
            this.dialogueModel = options.dialogueModel || null;
            this.isSilhouetted = options.isSilhouetted === "true" || options.isSilhouetted === true;
            this.storyEvents = (options.storyEvents || []).map(evt => ({ ...evt, isTriggered: false }));
        }
        
        this.elapsedTime = 0;
        this.worldAmbiance = AudioManager.playAmbiance("/asset/game_assets/sounds/cave.wav", 0.8);
        AudioManager.setCaveEcho(true);
    }

    /**
     * Initializes the world phase.
     */
    async init() {
        const scene = this.gameEngine.scene;
        this.activeIntroType = this.introType === "random" ? (Math.random() > 0.5 ? "skyfall" : "staircase") : this.introType;
        const worldLayout = createWordlLayout(this.activeIntroType, this.options.worldDistance || 30);

        const cssFiles = new Set();
        for (const event of this.events) {
            if (event.cssFiles) {
                event.cssFiles.forEach(css => cssFiles.add(css));
            }
        }

        const url = new URL(import.meta.url);
        const version = url.searchParams.get("v");
        const loadStyles = Array.from(cssFiles).map((cssPath) => {
            const href = version ? `${cssPath}?v=${version}` : cssPath;
            if (document.querySelector(`link[href="${href}"]`)) {
                return Promise.resolve();
            }
            return new Promise((resolve) => {
                const linkElement = document.createElement("link");
                linkElement.rel = "stylesheet";
                linkElement.href = href;
                linkElement.setAttribute("data-dynamic-css", "true");
                
                linkElement.onload = () => resolve();
                linkElement.onerror = () => {
                    console.warn(`Failed to load event CSS: ${href}`);
                    resolve();
                };
                
                document.head.appendChild(linkElement);
            });
        });

        await Promise.all(loadStyles);

        for (const event of this.events) {
            if (event.modifyLayout) {
                event.modifyLayout(worldLayout);
            }
        }

        this.worldMap = await WorldMap.init(
            this.gameEngine.scene,
            worldLayout
        );
        this.draw_bg();

        const spawnTile = this.worldMap.mapLayout.find(t => t.role === "spawn") || this.worldMap.mapLayout[1];

        this.player = new Player(
            "Héros",
            this.options.playerHp === null ? Infinity : (this.options.playerHp || 100),
            this.options.playerHp === null ? Infinity : (this.options.playerHp || 100),
            {
                x: spawnTile.rawPosition.x,
                y: spawnTile.rawPosition.y,
                z: 5,
            },
            { width: 0.4, height: 0.4 },
            scene,
            undefined,
            undefined,
            () => this.gameEngine.loadLevel(this.gameEngine.currentLevel),
            this.gameEngine.stats,
            this.gameEngine.unlockedSpells
        );
        this.player.allowSpeedUp = false;
        this.player.spacingX = Math.sqrt(3) * 1.5;
        this.player.spacingZ = 1.5 * 1.5;
        this.player.offsetX = 12;
        this.player.offsetY = 2.0 + (spawnTile.baseY || 0);
        this.player.offsetZ = 0;

        for (const event of this.events) {
            if (event.init) {
                await event.init(this, scene);
            }
        }

        if (this.player.loadPromise) {
            await this.player.loadPromise;
        }

        this.runIntroAnimation(this.activeIntroType, spawnTile);
        await AudioManager.preloadSound("/asset/game_assets/sounds/jump.wav");
        await AudioManager.preloadSound("/asset/game_assets/sounds/fall.wav");
        await AudioManager.preloadSound("/asset/game_assets/sounds/impact.wav");
        await AudioManager.preloadSound("/asset/game_assets/sounds/long-fall.wav");
    }

    /**
     * Executes the event action.
     * @param {any} eventToTrigger - The eventToTrigger.
     */
    executeEventAction(eventToTrigger) {
        if (eventToTrigger.actionType === "heal") {
            if (this.player) {
                this.player.heal(eventToTrigger.healAmount || 50);
            }
        } else if (eventToTrigger.actionType === "spawn") {
            console.log("Spawn action triggered in WorldPhase, but not fully supported here yet.");
        }
    
    }

    /**
     * Updates the world phase state and animations.
     * @param {any} deltaTime - The deltaTime.
     */
    update(deltaTime) {
        if (!this.player || !this.player.isAlive()) {
            return;
        }

        this.elapsedTime += deltaTime;

        if (this.isPlayingIntro && this.activeIntroType === "skyfall") {
            if (this.startSkyfall) {
                if (this.dropSpeed === 0) {
                    this.fallSoundSource = AudioManager.playSFX("/asset/game_assets/sounds/long-fall.wav", "player", 5.0);
                }
                this.dropSpeed += 25 * deltaTime;
                this.player.offsetY -= this.dropSpeed * deltaTime;

                this.camera.position.set(
                    this.arrivalX + 5,
                    this.targetY + 21,
                    this.arrivalZ + 14
                );
                this.camera.lookAt(this.arrivalX, this.player.offsetY, this.arrivalZ);

                if (this.player.offsetY <= this.targetY) {
                    if (this.fallSoundSource) {
                        try {
                            this.fallSoundSource.stop();
                        } catch (e) {
                            console.warn("Could not stop fall sound", e);
                        }
                        this.fallSoundSource = null;
                    }
                    this.player.offsetY = this.targetY;
                    this.camera.lookAt(this.arrivalX, this.targetY, this.arrivalZ);
                    
                    AudioManager.playSFX("/asset/game_assets/sounds/impact.wav", "player", 0.5);
                getSharedBreakTexture((texture) => {
                    if (!this.gameEngine || !this.gameEngine.scene) return;
                    const geometry = new THREE.PlaneGeometry(2.5, 2.5);
                    const material = new THREE.MeshBasicMaterial({ 
                        map: texture, 
                        transparent: true, 
                        depthWrite: false,
                        opacity: 0.8
                    });
                    const crackMesh = new THREE.Mesh(geometry, material);
                    crackMesh.rotation.x = -Math.PI / 2;
                    crackMesh.position.set(this.arrivalX, this.targetY + 0.01, this.arrivalZ);
                    this.gameEngine.scene.add(crackMesh);
                    this.crackMesh = crackMesh;
                    this.crackTilePos = { x: this.player.x, y: this.player.y };
                });

                this.isPlayingIntro = false;
                this.isStunnedAfterFall = true;
                this.stunTimer = 0.8;
                this.cameraShakeTime = 0.4;
            }
        }
        }

        if (this.isStunnedAfterFall) {
            this.stunTimer -= deltaTime;
            
            if (this.stunTimer <= 0) {
                this.isStunnedAfterFall = false;
                this.isTransitioning = false;
                this.player.applyCrouch(0);
                this.startIntroDialogue();
            }
        }

        if (this.storyEvents) {
            const eventToTrigger = this.storyEvents.find(evt => {
                if (evt.isTriggered) return false;
                if (evt.triggerType === "time") {
                    return this.elapsedTime >= evt.triggerValue;
                } else if (evt.triggerType === "distance") {
                    return Math.abs(this.player.y) >= evt.triggerValue;
                }
                return false;
            });

            if (eventToTrigger) {
                eventToTrigger.isTriggered = true;
                
                if (eventToTrigger.dialogue && eventToTrigger.dialogue.length > 0) {
                    this.gameEngine.isPaused = true;
                    
                    const dBox = new DialogueBox();
                    const isSilhouetted = eventToTrigger.isSilhouetted === "true" || eventToTrigger.isSilhouetted === true;
                    dBox.show(eventToTrigger.dialogue, eventToTrigger.dialogueModel || "/asset/game_assets/models/player.glb", () => {
                        dBox.destroy();
                        this.gameEngine.isPaused = false;
                        this.executeEventAction(eventToTrigger);
                    }, isSilhouetted);
                    return;
                } else {
                    this.executeEventAction(eventToTrigger);
                }
            }
        }

        const layout = (this.isPlayingIntro || this.isTransitioning) ? null : (this.worldMap ? this.worldMap.mapLayout : null);
        this.player.update(deltaTime, layout);
        if (this.player && this.player.mesh) {
            if (this.isStunnedAfterFall) {
                let percentage = 1.0;
                if (this.stunTimer <= 0.3) {
                    percentage = Math.max(0, this.stunTimer / 0.3);
                }
                this.player.applyCrouch(percentage);
            }

            const playerPos = this.player.mesh.position;

            if (!this.isPlayingIntro && (!this.isTransitioning || this.isStunnedAfterFall)) {
                let shakeX = 0;
                let shakeY = 0;
                let shakeZ = 0;
                
                if (this.cameraShakeTime > 0) {
                    this.cameraShakeTime -= deltaTime;
                    const intensity = Math.max(0, (this.cameraShakeTime / 0.4)) * 1.5; 
                    shakeX = (Math.random() - 0.5) * intensity;
                    shakeY = (Math.random() - 0.5) * intensity;
                    shakeZ = (Math.random() - 0.5) * intensity;
                }

                this.camera.position.set(
                    playerPos.x + 5 + shakeX,
                    playerPos.y + 21 + shakeY,
                    playerPos.z + 14 + shakeZ
                );
                this.camera.lookAt(playerPos.x, playerPos.y, playerPos.z);
            }

            if (this.worldMap) {
                for (const event of this.events) {
                    if (event.update) {
                        event.update(this, deltaTime);
                    }
                }
            }
        }
    }

    /**
     * Draws the elements to the canvas or screen.
     */
    draw() {
        if (this.player && this.player.mesh && this.playerLight) {
            const pos = this.player.mesh.position;
            this.playerLight.position.set(pos.x, pos.y + 7, pos.z);
        }

        if (this.worldMap) {
            this.worldMap.update(
                this.player ? { x: this.player.x, y: this.player.y } : null
            );
        }
        
        if (this.crackMesh && this.crackTilePos && this.player) {
            const dx = this.crackTilePos.x - this.player.x;
            const dy = this.crackTilePos.y - this.player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            let intensity = 1.0;
            if (dist > 4) {
                intensity = 0.05;
            } else if (dist > 2.0) {
                intensity = 1.0 - ((dist - 2.0) / 2.0) * 0.95;
            }
            
            const r = Math.floor(255 * intensity);
            const hex = (r << 16) | (r << 8) | r;
            this.crackMesh.material.color.setHex(hex);
        }
    }

    /**
     * Draw_bgs.
     */
    draw_bg() {
        this.gameEngine.scene.background = new THREE.Color(0x0a0c10);
        this.gameEngine.scene.fog = new THREE.Fog(0x0a0c10, 40, 100);

        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.02);
        this.gameEngine.scene.add(this.ambientLight);

        this.playerLight = new THREE.PointLight(0xffddaa, 500, 120);
        this.playerLight.position.set(0, 7, 0);
        this.gameEngine.scene.add(this.playerLight);
    }

    /**
     * Starts the intro dialogue.
     */
    startIntroDialogue() {
        if (this.dialogue && this.dialogue.length > 0) {
            this.gameEngine.isPaused = true;
            this.dBox = new DialogueBox();
            this.dBox.show(
                this.dialogue, 
                this.dialogueModel, 
                () => {
                    if (this.dBox) {
                        this.dBox.destroy();
                        this.dBox = null;
                    }
                    this.gameEngine.isPaused = false;
                },
                this.isSilhouetted
            );
        }
    }

    /**
     * Waits for loader.
     */
    waitForLoader() {
        return new Promise(resolve => {
            const loader = document.getElementById("global-loader");
            const overlay = document.getElementById("page-transition");
            const checkHidden = setInterval(() => {
                const isLoaderHidden = !loader || loader.classList.contains("hidden");
                const isOverlayHidden = !overlay || 
                    (!overlay.classList.contains("fade-in") && parseFloat(window.getComputedStyle(overlay).opacity) <= 0.05);

                if (isLoaderHidden && isOverlayHidden) {
                    clearInterval(checkHidden);
                    setTimeout(resolve, 100);
                }
            }, 50);
        });
    }

    /**
     * Runs the intro animation.
     * @param {any} introType - The introType.
     * @param {any} spawnTile - The spawnTile.
     */
    async runIntroAnimation(introType, spawnTile) {
        this.isPlayingIntro = true;
        this.isTransitioning = true;

        let arrivalTile = spawnTile;
        if (introType === "staircase") {
            const normalTiles = this.worldMap.mapLayout.filter(t => t.role !== "stairs" && t.rawPosition.y <= 0);
            const firstNormalTile = normalTiles[1] || normalTiles[0];
            if (firstNormalTile) {
                arrivalTile = firstNormalTile;
            }
        }

        const arrivalX = arrivalTile.rawPosition.x * Math.sqrt(3) * 1.5 + 12;
        const arrivalZ = arrivalTile.rawPosition.y * 1.5 * 1.5;
        const arrivalY = 2.0 + (arrivalTile.baseY || 0);

        this.arrivalX = arrivalX;
        this.arrivalZ = arrivalZ;
        this.targetY = arrivalY;

        this.camera.position.set(
            arrivalX + 5,
            arrivalY + 21,
            arrivalZ + 14
        );

        if (introType === "skyfall") {
            this.player.offsetY = arrivalY + 40;
            this.camera.lookAt(arrivalX, this.player.offsetY, arrivalZ);
            
            this.player.update();
            this.draw();
            
            await this.waitForLoader();
            this.dropSpeed = 0;
            this.startSkyfall = true;
        } else if (introType === "staircase") {
            this.camera.lookAt(arrivalX, arrivalY, arrivalZ);
            const stairsTiles = this.worldMap.mapLayout.filter(t => t.role === "stairs").sort((a, b) => b.baseY - a.baseY);
            
            this.player.update();
            this.draw();

            const stepDown = async (index) => {
                if (index >= stairsTiles.length) {
                    const normalTiles = this.worldMap.mapLayout.filter(t => t.role !== "stairs" && t.rawPosition.y <= 0);
                    const firstNormalTile = normalTiles[1] || normalTiles[0];
                    if (firstNormalTile) {
                        this.player.move({
                            x: firstNormalTile.rawPosition.x,
                            y: firstNormalTile.rawPosition.y,
                            offsetY: 2.0 + (firstNormalTile.baseY || 0)
                        }, this.worldMap ? this.worldMap.mapLayout : null);
                        await new Promise(r => setTimeout(r, this.player.movementDuration * 16.6));
                    }
                    this.isPlayingIntro = false;
                    this.isTransitioning = false;
                    this.startIntroDialogue();
                    return;
                }
                
                const nextTile = stairsTiles[index];
                this.player.move({
                    x: nextTile.rawPosition.x,
                    y: nextTile.rawPosition.y,
                    offsetY: 2.0 + (nextTile.baseY || 0)
                }, this.worldMap ? this.worldMap.mapLayout : null);
                
                await new Promise(r => setTimeout(r, this.player.movementDuration * 16.6));
                await stepDown(index + 1);
            };
            
            await this.waitForLoader();
            await stepDown(1);
        }
    }

    /**
     * Handles the key down event/action.
     * @param {any} event - The event.
     */
    handleKeyDown(event) {
        if (this.isPlayingIntro) return;

        for (const evt of this.events) {
            if (evt.handleKeyDown) {
                const intercepted = evt.handleKeyDown(this, event);
                if (intercepted) return;
            }
        }

        if (this.isTransitioning) return;
        if (this.isStunnedAfterFall) return;

        const keyName = event.key.toUpperCase();

        let target = null;
        if (this.worldMap) {
            target = this.worldMap.find(keyName, this.player.y);
        }
        if (!target) {
            return;
        }

        target.isPressed = true;

        if (this.player) {
            this.player.move({
                x: target.rawPosition.x,
                y: target.rawPosition.y,
                offsetY: 2.0 + (target.baseY || 0),
            }, this.worldMap ? this.worldMap.mapLayout : null);
        }
    }

    /**
     * Cleans up the world phase resources and listeners.
     */
    resize() {
        if (this.camera) {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
        }
    }

    /**
     * Cleans up the world phase resources and listeners.
     */
    cleanup() {
        if (this.worldAmbiance) {
            this.worldAmbiance.stop();
            this.worldAmbiance = null;
        }
        if (this.fallSoundSource) {
            try { this.fallSoundSource.stop(); } catch (_) {}
            this.fallSoundSource = null;
        }
        if (this.dialogueTimeout) {
            clearTimeout(this.dialogueTimeout);
            this.dialogueTimeout = null;
        }
        if (this.dBox) {
            this.dBox.destroy();
            this.dBox = null;
        }

        for (const event of this.events) {
            if (event.cleanup) {
                event.cleanup(this);
            }
        }

        if (this.player && this.player.mesh) {
            this.gameEngine.scene.remove(this.player.mesh);
        }

        if (this.worldMap) {
            this.worldMap.dispose();
            this.worldMap = null;
        }

        if (this.ambientLight) {
            this.gameEngine.scene.remove(this.ambientLight);
            this.ambientLight.dispose && this.ambientLight.dispose();
        }

        if (this.playerLight) {
            this.gameEngine.scene.remove(this.playerLight);
            this.playerLight.dispose && this.playerLight.dispose();
        }
        
        if (this.crackMesh) {
            this.gameEngine.scene.remove(this.crackMesh);
            this.crackMesh.material.dispose();
            this.crackMesh.geometry.dispose();
            this.crackMesh = null;
        }
    }
}
