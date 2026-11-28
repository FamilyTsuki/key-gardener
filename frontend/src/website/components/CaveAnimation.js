import * as THREE from "/node_modules/three/build/three.module.js";
import { CaveGeometryBuilder } from "./cave/CaveGeometryBuilder.js";
import { CaveModelLoader } from "./cave/CaveModelLoader.js";
import { CaveScrollController } from "./cave/CaveScrollController.js";
import { PerformanceDetector } from "../../core/utils/PerformanceDetector.js";
import { GLTFExporter } from '/node_modules/three/examples/jsm/exporters/GLTFExporter.js';

export class CaveAnimation {
    constructor(containerElement) {
        this.containerElement = containerElement;
        this.qualityProfile = PerformanceDetector.getCaveQualityProfile();
        this.config = this.initializeConfiguration();
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 5000);
        this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "high-performance" });
        
        this.animationFrameId = null;
        this._pendingReveals = [];
        this._lastFrameTime = performance.now();
        this._hasActiveMiniLoader = false;
        
        this.geometryBuilder = new CaveGeometryBuilder(this.scene, this.config);
        this.modelLoader = new CaveModelLoader(this.scene, this.config);
        this.scrollController = new CaveScrollController(this.camera);
        this.boundHandleResize = this.handleResize.bind(this);

        window.exportCave = () => this.exportToGLTF();
    }

    /**
     * Initializes the ialize configuration.
     */
    initializeConfiguration() {
        return {
            fogDensity: 0.0025,
            fogColor: 0x0a0a14,
            ambientLightColor: 0x505055,
            ambientLightIntensity: 3.0,
            caveHeight: 1000,
            caveRadius: 75,
            holeRadius: 40.0,
            holePosition: new THREE.Vector3(21.7, 450, -67.9),
            colors: {
                dirt: new THREE.Color(0x6b5341),
                compactDirt: new THREE.Color(0x3d2f25),
                stone: new THREE.Color(0x2a2c30),
                deep: new THREE.Color(0x110502),
                minerals: [
                    new THREE.Color(0xffaa00),
                    new THREE.Color(0x00aaff),
                    new THREE.Color(0xff2222)
                ]
            },
            pebbleCount: this.qualityProfile.pebbleCount,
            blackHoleOctaves: this.qualityProfile.tier === "high" ? 4 : 3
        };
    }

    /**
     * Initializes the cave animation immediately in low-poly wireframe,
     * then silently streams the black hole, higher-poly LODs, textures, and pebbles in the background.
     */
    async init() {
        this.setupEnvironment();
        this.setupLights();

        // Instant synchronous first frame: ultra-low-poly wireframe cave, stalactites, stars & procedural black hole
        this.geometryBuilder.initInstantLowPoly(this.qualityProfile);
        this.modelLoader.initBlackHole();

        this.setupRenderer();
        this.scrollController.setupScrollTrigger();
        this.attachEvents();
        this.startRendering();

        const canvas = this.renderer.domElement;
        if (canvas) {
            canvas.style.opacity = "1";
        }

        const queueReveal = (object, targetScale) => {
            this._pendingReveals.push({
                object,
                startScale: object.scale.x,
                targetScale,
                progress: 0,
            });
        };

        if (window.incrementLoader) {
            window.incrementLoader();
            this._hasActiveMiniLoader = true;
        }

        // 1) Black hole is procedural (no download): this resolves immediately so textures start right away
        const blackHolePromise = this.modelLoader.loadBlackHoleFirst(queueReveal);

        // 2) Start CPU/Worker polygon escalation immediately, and trigger soil textures right after black hole finishes
        const upgradePromise = this.geometryBuilder.upgradeProgressively(this.qualityProfile, blackHolePromise);

        // 3) Stream remaining models (bone, player_3, bug) right after black hole finishes downloading
        const modelsPromise = blackHolePromise.then(() => {
            if (!this.modelLoader._destroyed) {
                return this.modelLoader.loadOtherModelsStreaming(queueReveal);
            }
        });

        Promise.allSettled([blackHolePromise, upgradePromise, modelsPromise]).then(() => {
            if (this._hasActiveMiniLoader) {
                this._hasActiveMiniLoader = false;
                if (window.decrementLoader) window.decrementLoader();
            }
        });
    }

    /**
     * Initializes the environment.
     */
    setupEnvironment() {
        this.scene.fog = new THREE.FogExp2(this.config.fogColor, this.config.fogDensity);
        this.scene.add(this.camera);
        this.camera.position.set(0, 100, 0);
        this.camera.rotation.order = "YXZ";
        this.updateViewportFraming();
    }

    /**
     * Adapts the camera to the viewport shape. On portrait screens the horizontal field of view
     * gets too narrow to see the diorama in the hole (about 18 degrees to the right), so the FOV is
     * widened a little and the camera turns toward the hole. The turn fades out while descending
     * so the black hole stays centred at the bottom.
     */
    updateViewportFraming() {
        const aspect = window.innerWidth / window.innerHeight;
        this.camera.aspect = aspect;

        const baseFov = 60;
        const minHorizontalFov = 42;
        const fovForWidth = THREE.MathUtils.radToDeg(
            2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(minHorizontalFov / 2)) / aspect)
        );
        this.camera.fov = Math.min(78, Math.max(baseFov, fovForWidth));

        // 0 on landscape, 1 on a typical phone in portrait
        this._portraitFactor = THREE.MathUtils.clamp((1.1 - aspect) / 0.6, 0, 1);
        this.camera.updateProjectionMatrix();
        this._applyCameraFraming();
    }

    _applyCameraFraming() {
        const factor = this._portraitFactor || 0;
        if (factor === 0) {
            this.camera.rotation.set(0, 0, 0);
            return;
        }
        // Full framing near the hole (y >= 0), none by the time the black hole fills the view
        const descent = THREE.MathUtils.smoothstep(this.camera.position.y, -700, 0);
        const weight = factor * descent;
        // Pitch only matters on tall phones (keeps the diorama below the hero card); kept small on
        // tablets where tilting up reveals the cave's top rim
        this.camera.rotation.set(0.1 * weight * weight, -0.3 * weight, 0);
    }

    /**
     * Initializes the lights.
     */
    setupLights() {
        // Low ambient + hemisphere fill: the camera lamp now carves relief instead of flat, even lighting
        const ambientLight = new THREE.AmbientLight(this.config.ambientLightColor, this.config.ambientLightIntensity);
        this.scene.add(ambientLight);

        const hemiLight = new THREE.HemisphereLight(0x8fa8d0, 0x5a2a10, 2.5);
        this.scene.add(hemiLight);

        const flashLight = new THREE.PointLight(0xffe2c4, 17000, 1000);
        flashLight.position.set(0, 0, 0);
        this.camera.add(flashLight);

        const midLight = new THREE.PointLight(0x5577aa, 9000, 600);
        midLight.position.set(0, -400, 0);
        this.scene.add(midLight);

        // Warm glow rising from the accretion disk at the bottom of the shaft
        const abyssLight = new THREE.PointLight(0xff7a30, 60000, 1400, 1.6);
        abyssLight.position.set(0, -820, -500);
        this.scene.add(abyssLight);
    }

    /**
     * Initializes the renderer.
     */
    setupRenderer() {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.qualityProfile.maxDpr));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.05;

        const canvas = this.renderer.domElement;
        canvas.classList.add("tunnel-canvas");

        if (this.containerElement) {
            this.containerElement.appendChild(canvas);
        } else {
            document.body.appendChild(canvas);
        }
    }

    /**
     * Attaches the events.
     */
    attachEvents() {
        window.addEventListener("resize", this.boundHandleResize);
    }

    /**
     * Handles the resize event/action.
     */
    handleResize() {
        this.updateViewportFraming();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        clearTimeout(this._resizeDebounce);
        this._resizeDebounce = setTimeout(() => {
            this.scrollController.setupScrollTrigger();
        }, 150);
    }

    /**
     * Starts the rendering.
     */
    startRendering() {
        this._lastFrameTime = performance.now();
        const renderLoop = () => {
            this.animationFrameId = requestAnimationFrame(renderLoop);
            if (document.hidden) return;
            
            const now = performance.now();
            const deltaTime = Math.min(0.1, (now - this._lastFrameTime) / 1000);
            this._lastFrameTime = now;
            const time = now * 0.001;
            this._applyCameraFraming();

            if (this.geometryBuilder.starsMaterial && this.geometryBuilder.starsMaterial.userData.uniforms) {
                this.geometryBuilder.starsMaterial.userData.uniforms.uTime.value = time;
            }
            this.geometryBuilder.updateWaveReveal(deltaTime);

            for (let i = this._pendingReveals.length - 1; i >= 0; i--) {
                const reveal = this._pendingReveals[i];
                reveal.progress = Math.min(1, reveal.progress + deltaTime * 2.2);
                const eased = 1 - Math.pow(1 - reveal.progress, 3);
                const scale = reveal.startScale + (reveal.targetScale - reveal.startScale) * eased;
                reveal.object.scale.setScalar(scale);
                if (reveal.progress >= 1) {
                    this._pendingReveals.splice(i, 1);
                }
            }

            this.modelLoader.update(time);

            this.renderer.render(this.scene, this.camera);
        };
        renderLoop();
    }

    /**
     * Exports to g l t f.
     */
    exportToGLTF() {
        if (!this.geometryBuilder.caveMesh) {
            console.error("Cave mesh not found!");
            return;
        }
        const exporter = new GLTFExporter();
        exporter.parse(this.geometryBuilder.caveMesh, (gltf) => {
            const output = JSON.stringify(gltf, null, 2);
            const blob = new Blob([output], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.style.display = 'none';
            link.href = url;
            link.download = 'cave_model.gltf';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }, (error) => {
            console.error('An error happened during GLTF export:', error);
        });
    }

    /**
     * Destroys the cave animation and cleans up resources.
     */
    destroy() {
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        clearTimeout(this._resizeDebounce);

        window.removeEventListener("resize", this.boundHandleResize);
        this._pendingReveals = [];

        if (this._hasActiveMiniLoader) {
            this._hasActiveMiniLoader = false;
            if (window.decrementLoader) window.decrementLoader();
        }

        if (this.geometryBuilder) {
            this.geometryBuilder.dispose();
        }
        if (this.modelLoader) {
            this.modelLoader.dispose();
        }

        if (this.scrollController) {
            this.scrollController.cleanup();
        }

        const canvas = this.renderer.domElement;
        if (canvas && canvas.parentNode) {
            canvas.parentNode.removeChild(canvas);
        }

        this.scene.traverse((object) => {
            if (object.isMesh || object.isPoints || object.isLine) {
                if (object.geometry) {
                    object.geometry.dispose();
                }
                if (object.material) {
                    if (Array.isArray(object.material)) {
                        object.material.forEach((material) => material.dispose());
                    } else {
                        object.material.dispose();
                    }
                }
            }
        });

        if (this.renderer) {
            this.renderer.dispose();
        }

        if (window.exportCave) {
            delete window.exportCave;
        }
    }
}