import * as THREE from "three";
import Key from "../models/Key.js";

/**
 * Manages the virtual keyboard rendering and logic.
 */
const _textTextureCache = new Map();
const _letterAtlasCache = new Map();
const _sharedTextureLoader = new THREE.TextureLoader();
const _keyDummy = new THREE.Object3D();
const _tmpKeyColor = new THREE.Color();
let _cachedStoneTexture = null;

function getSharedStoneTexture() {
    if (!_cachedStoneTexture) {
        _cachedStoneTexture = _sharedTextureLoader.load('/asset/game_assets/textures/stone.webp');
        _cachedStoneTexture.wrapS = THREE.RepeatWrapping;
        _cachedStoneTexture.wrapT = THREE.RepeatWrapping;
        _cachedStoneTexture.repeat.set(1, 1);
    }
    return _cachedStoneTexture;
}

export default class Keyboard {
    #keyboardLayout;
    #keyMap;
    tileSize;
    group;

    /**
     * Creates an instance of Keyboard.
     * @param {any} keyboardLayout - The keyboardLayout.
     * @param {any} tileSize - The tileSize.
     * @param {any} scene - The scene.
     * @param {any} theme - The theme.
     * @param {any} options - The options.
     */
    constructor(keyboardLayout, tileSize, scene, theme = "mine", options = {}) {
        this.#keyboardLayout = keyboardLayout;
        this.#keyMap = new Map();
        for (const k of keyboardLayout) {
            if (k.key) this.#keyMap.set(k.key, k);
        }
        this.tileSize = tileSize;
        this.theme = theme;
        this.options = options;
        this.group = new THREE.Group();
        this._ownedDisposables = [];
        this._activeKeys = [];
        this._ringInstanced = null;
        this._capInstanced = null;
        this._bronzeInstanced = null;
        this._letterInstanced = null;
        scene.add(this.group);

        this.loadAndCreateKeys(scene);
    }

    /**
     * Gets the keyboard layout.
     * @returns {Array<Key>} The array of key objects.
     */
    get keyboardLayout() {
        return this.#keyboardLayout;
    }

    /**
     * Creates instances for each key procedurally to match the visual theme.
     * @param {any} scene - The scene.
     */
    loadAndCreateKeys(scene) {
        const isStyx = this.theme === "styx";
        const isGrotte = this.theme === "grotte";
        const isDungeon = this.theme === "dungeon" || isGrotte;
        const isTraining = this.theme === "training";

        const padSides = this.options && this.options.paddingSides !== undefined ? this.options.paddingSides : 3;
        const padTB = this.options && this.options.paddingTopBottom !== undefined ? this.options.paddingTopBottom : 5;
        const hasPadding = (padSides > 0 || padTB > 0);

        let stoneTexture = null;
        const dungeonFloorMats = [];
        let bronzeMat = null;
        let bronzeGeo = null;

        if (isDungeon) {
            stoneTexture = getSharedStoneTexture();

            bronzeMat = new THREE.MeshStandardMaterial({ color: 0x8c6d3b, roughness: 0.4, metalness: 0.8 });
            bronzeGeo = new THREE.CylinderGeometry(1.32, 1.32, 0.06, 8);
            this._ownedDisposables.push(bronzeMat, bronzeGeo);

            const colors = isGrotte 
                ? [0x3a332d, 0x4a413a, 0x2e2924, 0x5a5046]
                : [0x888888, 0x6e7d69, 0x918370, 0x4d4c4f];
            colors.forEach(col => {
                const mat = new THREE.MeshStandardMaterial({
                    map: stoneTexture,
                    color: col,
                    roughness: 1.0
                });
                dungeonFloorMats.push(mat);
                this._ownedDisposables.push(mat);
            });
        }

        const ringGeo = isStyx 
            ? new THREE.CylinderGeometry(1.3, 1.5, 0.4, 6)
            : isDungeon
            ? new THREE.CylinderGeometry(1.3, 1.4, 0.35, 8)
            : isTraining
            ? new THREE.BoxGeometry(2.6, 0.3, 2.6)
            : new THREE.CylinderGeometry(1.3 * Math.SQRT2, 1.4 * Math.SQRT2, 0.3, 4);
            
        const ringMat = isStyx
            ? new THREE.MeshStandardMaterial({ color: 0x7f8c8d, roughness: 0.8 })
            : isGrotte
            ? new THREE.MeshStandardMaterial({ map: stoneTexture, color: 0x3a332d, roughness: 1.0 })
            : isDungeon
            ? new THREE.MeshStandardMaterial({ map: stoneTexture, color: 0x555555, roughness: 1.0 })
            : isTraining
            ? new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.6 })
            : new THREE.MeshStandardMaterial({ color: 0xc5a059, roughness: 0.3, metalness: 0.8 });

        const capGeo = isStyx
            ? new THREE.CylinderGeometry(1.2, 1.4, 0.45, 6)
            : isDungeon
            ? new THREE.CylinderGeometry(1.1, 1.1, 0.45, 8)
            : isTraining
            ? new THREE.BoxGeometry(2.4, 0.4, 2.4)
            : new THREE.CylinderGeometry(1.0 * Math.SQRT2, 1.2 * Math.SQRT2, 0.35, 4);
            
        const capMat = isStyx
            ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
            : isGrotte
            ? new THREE.MeshStandardMaterial({ map: stoneTexture, color: 0xffffff, roughness: 0.9 })
            : isDungeon
            ? new THREE.MeshStandardMaterial({ map: stoneTexture, color: 0xffffff, roughness: 0.9 })
            : isTraining
            ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })
            : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.1 });

        const capHalfHeight = isStyx ? 0.225 : isDungeon ? 0.225 : isTraining ? 0.2 : 0.175;
        const unpressedColor = isStyx ? 0x1d2432 : isGrotte ? 0x5c5043 : isDungeon ? 0xaaaaaa : isTraining ? 0x222222 : 0x111111;
        const rotY = (!isStyx && !isDungeon && !isTraining) ? Math.PI / 4 : 0;
        const letterY = isStyx ? 0.24 : isDungeon ? 0.235 : isTraining ? 0.21 : 0.18;
        this._layoutMetrics = { capHalfHeight, rotY, letterY };

        const planeGeometry = new THREE.PlaneGeometry(1.8, 1.8);
        const sharedGroundBoxGeo = isDungeon ? new THREE.BoxGeometry(2.9, 0.4, 2.9) : null;
        const sharedGroundRingGeo = !isDungeon ? new THREE.CylinderGeometry(1.4, 1.5, 0.2, 6) : null;
        const sharedGroundCapGeo = !isDungeon ? new THREE.CylinderGeometry(1.3, 1.4, 0.25, 6) : null;
        const sharedGroundMat = !isDungeon
            ? new THREE.MeshStandardMaterial({
                color: 0x666666,
                roughness: 0.9,
                transparent: true,
                opacity: 0.4
            })
            : null;

        this._ownedDisposables.push(ringGeo, ringMat, capGeo, capMat, planeGeometry);
        if (sharedGroundBoxGeo) this._ownedDisposables.push(sharedGroundBoxGeo);
        if (sharedGroundRingGeo) this._ownedDisposables.push(sharedGroundRingGeo, sharedGroundCapGeo, sharedGroundMat);

        const textColor = isStyx ? "#00ffff" : isGrotte ? "#00ffaa" : isDungeon ? "#ff3300" : isTraining ? "#ffffff" : "#c5a059";
        const nonDungeonGroundMatrices = !isDungeon && hasPadding ? [] : null;
        const groundDummy = nonDungeonGroundMatrices ? new THREE.Object3D() : null;
        const activeKeys = [];

        this.#keyboardLayout.forEach((keyObj) => {
            if (keyObj.isGround) {
                if (!hasPadding) return;
                if (!isDungeon) {
                    keyObj.surfaceHeight = 0.05 + 0.125;
                    groundDummy.position.set(keyObj.x, 0.05, keyObj.y);
                    groundDummy.rotation.set(0, 0, 0);
                    groundDummy.scale.set(1, 1, 1);
                    groundDummy.updateMatrix();
                    nonDungeonGroundMatrices.push(groundDummy.matrix.clone());
                    return;
                }

                const keyGroup = new THREE.Group();
                const randMat = dungeonFloorMats[Math.floor(Math.random() * dungeonFloorMats.length)];
                const groundMesh = new THREE.Mesh(sharedGroundBoxGeo, randMat);

                groundMesh.rotation.y = Math.floor(Math.random() * 4) * (Math.PI / 2);
                groundMesh.rotation.x = (Math.random() - 0.5) * 0.05;
                groundMesh.rotation.z = (Math.random() - 0.5) * 0.05;
                groundMesh.scale.set(
                    0.95 + Math.random() * 0.1,
                    0.6 + Math.random() * 0.6,
                    0.95 + Math.random() * 0.1
                );
                groundMesh.position.set((Math.random() - 0.5) * 0.15, 0, (Math.random() - 0.5) * 0.15);
                groundMesh.matrixAutoUpdate = false;
                groundMesh.updateMatrix();
                keyGroup.add(groundMesh);

                const yOffset = (Math.random() - 0.5) * 0.25;
                keyGroup.position.set(keyObj.x, yOffset, keyObj.y);
                keyGroup.matrixAutoUpdate = false;
                keyGroup.updateMatrix();

                keyObj.mesh = keyGroup;
                this.group.add(keyGroup);
                return;
            }

            keyObj._instanceIdx = activeKeys.length;
            keyObj.surfaceHeight = 0.15 + capHalfHeight;
            keyObj._lastY = 0.15;
            keyObj._lastColor = unpressedColor;
            keyObj._currentColor = unpressedColor;
            activeKeys.push(keyObj);
        });

        this._activeKeys = activeKeys;
        const activeCount = activeKeys.length;
        if (activeCount > 0) {
            const uniqueLabels = [];
            const seenLabels = new Set();
            for (let i = 0; i < activeCount; i++) {
                const label = activeKeys[i].key.toUpperCase();
                if (!seenLabels.has(label)) {
                    seenLabels.add(label);
                    uniqueLabels.push(label);
                }
            }

            const { texture: atlasTex, rectMap } = getCachedLetterAtlas(uniqueLabels, textColor, 180, this.theme);
            const uvRects = new Float32Array(activeCount * 4);
            planeGeometry.setAttribute("aUvRect", new THREE.InstancedBufferAttribute(uvRects, 4));

            const planeMaterial = new THREE.MeshBasicMaterial({
                map: atlasTex,
                transparent: true,
                depthWrite: false,
                side: THREE.FrontSide,
            });
            planeMaterial.customProgramCacheKey = () => "keyboard_letter_atlas_v1";
            planeMaterial.onBeforeCompile = (shader) => {
                shader.vertexShader = `attribute vec4 aUvRect;\n${shader.vertexShader}`.replace(
                    "#include <uv_vertex>",
                    `#include <uv_vertex>
                    #ifdef USE_MAP
                        vMapUv = ( mapTransform * vec3( MAP_UV * aUvRect.zw + aUvRect.xy, 1 ) ).xy;
                    #endif`
                );
            };
            this._ownedDisposables.push(planeMaterial);

            this._ringInstanced = new THREE.InstancedMesh(ringGeo, ringMat, activeCount);
            this._capInstanced = new THREE.InstancedMesh(capGeo, capMat, activeCount);
            this._letterInstanced = new THREE.InstancedMesh(planeGeometry, planeMaterial, activeCount);
            this._bronzeInstanced = (isDungeon && !isGrotte)
                ? new THREE.InstancedMesh(bronzeGeo, bronzeMat, activeCount)
                : null;

            for (let idx = 0; idx < activeCount; idx++) {
                const keyObj = activeKeys[idx];
                const label = keyObj.key.toUpperCase();
                const rect = rectMap.get(label) || [0, 0, 1, 1];
                const rOff = idx * 4;
                uvRects[rOff] = rect[0];
                uvRects[rOff + 1] = rect[1];
                uvRects[rOff + 2] = rect[2];
                uvRects[rOff + 3] = rect[3];

                this._setKeyMatricesAt(keyObj, 0.15);
                this._capInstanced.setColorAt(idx, _tmpKeyColor.setHex(unpressedColor));
            }

            this._ringInstanced.instanceMatrix.needsUpdate = true;
            this._capInstanced.instanceMatrix.needsUpdate = true;
            if (this._capInstanced.instanceColor) this._capInstanced.instanceColor.needsUpdate = true;
            this._letterInstanced.instanceMatrix.needsUpdate = true;
            this._ringInstanced.frustumCulled = false;
            this._capInstanced.frustumCulled = false;
            this._letterInstanced.frustumCulled = false;
            this.group.add(this._ringInstanced, this._capInstanced, this._letterInstanced);

            if (this._bronzeInstanced) {
                this._bronzeInstanced.instanceMatrix.needsUpdate = true;
                this._bronzeInstanced.frustumCulled = false;
                this.group.add(this._bronzeInstanced);
            }
        }

        if (nonDungeonGroundMatrices && nonDungeonGroundMatrices.length > 0) {
            const instancedRings = new THREE.InstancedMesh(sharedGroundRingGeo, sharedGroundMat, nonDungeonGroundMatrices.length);
            const instancedCaps = new THREE.InstancedMesh(sharedGroundCapGeo, sharedGroundMat, nonDungeonGroundMatrices.length);
            for (let idx = 0; idx < nonDungeonGroundMatrices.length; idx++) {
                instancedRings.setMatrixAt(idx, nonDungeonGroundMatrices[idx]);
                instancedCaps.setMatrixAt(idx, nonDungeonGroundMatrices[idx]);
            }
            instancedRings.instanceMatrix.needsUpdate = true;
            instancedCaps.instanceMatrix.needsUpdate = true;
            instancedRings.matrixAutoUpdate = false;
            instancedCaps.matrixAutoUpdate = false;
            instancedRings.updateMatrix();
            instancedCaps.updateMatrix();
            this.group.add(instancedRings, instancedCaps);
        }

        if (isDungeon && !isGrotte && hasPadding) {
            const occupiedCoords = new Set();
            for (const k of this.#keyboardLayout) {
                occupiedCoords.add(`${Math.round(k.rawPosition.x * 2)}:${Math.round(k.rawPosition.y)}`);
            }

            const buckets = dungeonFloorMats.map(() => []);
            const dummy = new THREE.Object3D();

            for (let y = -15; y <= 15; y++) {
                const offset = (Math.abs(y % 2) === 1) ? 0.5 : 0;
                for (let i = -15; i <= 25; i++) {
                    const x = i + offset;
                    if (!occupiedCoords.has(`${Math.round(x * 2)}:${y}`)) {
                        const matIdx = Math.floor(Math.random() * dungeonFloorMats.length);
                        dummy.rotation.set(
                            (Math.random() - 0.5) * 0.05,
                            Math.floor(Math.random() * 4) * (Math.PI / 2),
                            (Math.random() - 0.5) * 0.05
                        );
                        dummy.scale.set(
                            0.95 + Math.random() * 0.1,
                            0.6 + Math.random() * 0.6,
                            0.95 + Math.random() * 0.1
                        );
                        dummy.position.set(
                            x * 3.2 + (Math.random() - 0.5) * 0.15,
                            (Math.random() - 0.5) * 0.25,
                            y * 3.2 + (Math.random() - 0.5) * 0.15
                        );
                        dummy.updateMatrix();
                        buckets[matIdx].push(dummy.matrix.clone());
                    }
                }
            }

            for (let m = 0; m < buckets.length; m++) {
                const matrices = buckets[m];
                if (matrices.length === 0) continue;
                const instancedFloor = new THREE.InstancedMesh(sharedGroundBoxGeo, dungeonFloorMats[m], matrices.length);
                for (let idx = 0; idx < matrices.length; idx++) {
                    instancedFloor.setMatrixAt(idx, matrices[idx]);
                }
                instancedFloor.instanceMatrix.needsUpdate = true;
                instancedFloor.matrixAutoUpdate = false;
                instancedFloor.updateMatrix();
                this.group.add(instancedFloor);
            }
        }
    }

    /**
     * Updates the visuals of the keys based on their state (e.g., pressed).
     * @param {any} enemiesManager - The enemiesManager.
     */
    _setKeyMatricesAt(keyObj, yOffset) {
        const idx = keyObj._instanceIdx;
        if (idx === undefined) return;
        const { rotY, letterY } = this._layoutMetrics;

        _keyDummy.position.set(keyObj.x, yOffset, keyObj.y);
        _keyDummy.rotation.set(0, rotY, 0);
        _keyDummy.scale.set(1, 1, 1);
        _keyDummy.updateMatrix();

        if (this._ringInstanced) this._ringInstanced.setMatrixAt(idx, _keyDummy.matrix);
        if (this._capInstanced) this._capInstanced.setMatrixAt(idx, _keyDummy.matrix);

        if (this._bronzeInstanced) {
            _keyDummy.position.set(keyObj.x, yOffset + 0.15, keyObj.y);
            _keyDummy.rotation.set(0, 0, 0);
            _keyDummy.updateMatrix();
            this._bronzeInstanced.setMatrixAt(idx, _keyDummy.matrix);
        }

        if (this._letterInstanced) {
            _keyDummy.position.set(keyObj.x, yOffset + letterY, keyObj.y);
            _keyDummy.rotation.set(-Math.PI / 2, 0, 0);
            _keyDummy.updateMatrix();
            this._letterInstanced.setMatrixAt(idx, _keyDummy.matrix);
        }
    }

    /**
     * Sets the visual color of an individual active key cap.
     */
    setKeyColor(keyObj, colorHex, trackAsLast = false) {
        if (!keyObj || !this._capInstanced || keyObj._instanceIdx === undefined) return;
        this._capInstanced.setColorAt(keyObj._instanceIdx, _tmpKeyColor.setHex(colorHex));
        if (this._capInstanced.instanceColor) {
            this._capInstanced.instanceColor.needsUpdate = true;
        }
        keyObj._currentColor = colorHex;
        if (trackAsLast) {
            keyObj._lastColor = colorHex;
        }
    }

    /**
     * Gets the current color hex of an active key cap.
     */
    getKeyColor(keyObj) {
        if (!keyObj) return 0x111111;
        return keyObj._currentColor !== undefined ? keyObj._currentColor : 0x111111;
    }

    /**
     * Updates the visuals of the keys based on their state (e.g., pressed).
     * @param {any} enemiesManager - The enemiesManager.
     */
    update(enemiesManager = null) {
        const isStyx = this.theme === "styx";
        const isGrotte = this.theme === "grotte";
        const isDungeon = this.theme === "dungeon" || isGrotte;
        const isTraining = this.theme === "training";

        const pressedColor = isStyx ? 0x00ffff : isGrotte ? 0x00ffaa : isDungeon ? 0xff3300 : isTraining ? 0x999999 : 0xc5a059;
        const unpressedColor = isStyx ? 0x1d2432 : isGrotte ? 0x5c5043 : isDungeon ? 0xaaaaaa : isTraining ? 0x222222 : 0x111111;
        const pressedY = isStyx ? 0.0 : isDungeon ? -0.1 : isTraining ? 0.0 : 0.05;
        const capHalfHeight = this._layoutMetrics ? this._layoutMetrics.capHalfHeight : 0.225;

        let matricesDirty = false;
        let colorsDirty = false;

        for (let i = 0; i < this._activeKeys.length; i++) {
            const keyObj = this._activeKeys[i];
            const desiredColor = keyObj.isPressed
                ? pressedColor
                : (keyObj.defaultTrainingColor !== undefined ? keyObj.defaultTrainingColor : unpressedColor);
            const desiredY = keyObj.isPressed ? pressedY : 0.15;

            if (keyObj._lastY !== desiredY) {
                keyObj._lastY = desiredY;
                keyObj.surfaceHeight = desiredY + capHalfHeight;
                this._setKeyMatricesAt(keyObj, desiredY);
                matricesDirty = true;
            }
            if (keyObj._lastColor !== desiredColor) {
                keyObj._lastColor = desiredColor;
                keyObj._currentColor = desiredColor;
                if (this._capInstanced) {
                    this._capInstanced.setColorAt(keyObj._instanceIdx, _tmpKeyColor.setHex(desiredColor));
                    colorsDirty = true;
                }
            }
        }

        if (matricesDirty) {
            if (this._ringInstanced) this._ringInstanced.instanceMatrix.needsUpdate = true;
            if (this._capInstanced) this._capInstanced.instanceMatrix.needsUpdate = true;
            if (this._bronzeInstanced) this._bronzeInstanced.instanceMatrix.needsUpdate = true;
            if (this._letterInstanced) this._letterInstanced.instanceMatrix.needsUpdate = true;
        }
        if (colorsDirty && this._capInstanced && this._capInstanced.instanceColor) {
            this._capInstanced.instanceColor.needsUpdate = true;
        }
    }

    /**
     * Finds a key by its character or identifier.
     * @param {any} keyToFind - The keyToFind.
     * @returns {Key|undefined} The matched Key object, or undefined.
     */
    find(keyToFind) {
        return this.#keyMap.get(keyToFind) || this.#keyboardLayout.find((key) => key.key === keyToFind);
    }

    /**
     * Disposes all GPU geometries/materials owned by this keyboard instance.
     */
    dispose() {
        for (const item of this._ownedDisposables) {
            if (item && typeof item.dispose === "function") {
                item.dispose();
            }
        }
        this._ownedDisposables = [];
        this._activeKeys = [];
        this._ringInstanced = null;
        this._capInstanced = null;
        this._bronzeInstanced = null;
        this._letterInstanced = null;
        if (this.group) {
            while (this.group.children.length > 0) {
                this.group.remove(this.group.children[0]);
            }
        }
    }

    /**
     * Rebuilds the keyboard layout dynamically (e.g. AZERTY to QWERTY).
     * @param {any} newLayoutRaw - The newLayoutRaw.
     * @param {any} newOptions - The newOptions.
     */
    rebuild(newLayoutRaw, newOptions = null) {
        if (newOptions) {
            this.options = { ...this.options, ...newOptions };
        }
        this.dispose();

        this.#keyboardLayout = newLayoutRaw.map(
            (keyRaw) =>
                new Key(
                    keyRaw.key,
                    keyRaw.x,
                    keyRaw.y,
                    keyRaw.isPressed,
                    this.tileSize,
                    keyRaw.isGround
                )
        );
        this.#keyMap = new Map();
        for (const k of this.#keyboardLayout) {
            if (k.key) this.#keyMap.set(k.key, k);
        }

        this.loadAndCreateKeys(null);
    }

    /**
     * Factory method to initialize the keyboard.
     * @param {any} scene - The scene.
     * @param {any} keyboardLayout - The keyboardLayout.
     * @param {any} theme - The theme.
     * @param {any} options - The options.
     * @returns {Keyboard} A new Keyboard instance.
     */
    static init(scene, keyboardLayout, theme = "mine", options = {}) {
        const initialSize = 1;
        const keys = keyboardLayout.map(
            (keyRaw) =>
                new Key(
                    keyRaw.key,
                    keyRaw.x,
                    keyRaw.y,
                    keyRaw.isPressed,
                    initialSize,
                    keyRaw.isGround
                )
        );
        return new Keyboard(keys, initialSize, scene, theme, options);
    }
}

/**
 * Builds and caches a single Texture Atlas containing all key labels for a theme.
 */
function getCachedLetterAtlas(labels, color = "black", fontSize = 180, theme = "mine") {
    const sortedKey = `${theme}:${color}:${fontSize}:${labels.slice().sort().join(",")}`;
    const cached = _letterAtlasCache.get(sortedKey);
    if (cached) return cached;

    const count = Math.max(1, labels.length);
    const cols = Math.min(8, Math.max(1, count));
    const rows = Math.ceil(count / cols);
    const cellSize = 128;

    const canvas = document.createElement("canvas");
    canvas.width = cols * cellSize;
    canvas.height = rows * cellSize;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (theme === "dungeon") {
        ctx.shadowColor = "#ff2200";
        ctx.shadowBlur = 9;
    } else if (theme === "grotte") {
        ctx.shadowColor = "#00ffaa";
        ctx.shadowBlur = 9;
    } else if (theme === "styx") {
        ctx.shadowColor = "#00ffff";
        ctx.shadowBlur = 9;
    }

    const scaledFont = Math.round((fontSize * cellSize) / 256);
    ctx.font = `bold ${scaledFont}px Arial`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const rectMap = new Map();
    const uScale = 1 / cols;
    const vScale = 1 / rows;

    for (let i = 0; i < labels.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = col * cellSize + cellSize / 2;
        const cy = row * cellSize + cellSize / 2;
        ctx.fillText(labels[i], cx, cy);

        // flipY = true puts canvas row 0 at the top of WebGL v (v = 1 - 1/rows .. 1)
        const uOffset = col * uScale;
        const vOffset = 1 - (row + 1) * vScale;
        rectMap.set(labels[i], [uOffset, vOffset, uScale, vScale]);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    const result = { texture, rectMap };
    _letterAtlasCache.set(sortedKey, result);
    return result;
}

/**
 * Creates a canvas-based texture displaying text.
 * @param {any} text - The text.
 * @param {any} color - The color.
 * @param {any} bgColor - The bgColor.
 * @param {any} 0 - The 0.
 * @param {any} 0 - The 0.
 * @param {any} 0 - The 0.
 * @returns {THREE.CanvasTexture} The generated texture.
 */
function getCachedTextTexture(
    text,
    color = "black",
    bgColor = "rgba(0,0,0,0)",
    fontSize = 90,
    theme = "mine"
) {
    const cacheKey = `${theme}:${color}:${fontSize}:${text}`;
    const cached = _textTextureCache.get(cacheKey);
    if (cached) return cached;

    const texture = createTextTexture(text, color, bgColor, fontSize, theme);
    _textTextureCache.set(cacheKey, texture);
    return texture;
}

function createTextTexture(
    text,
    color = "black",
    bgColor = "rgba(0,0,0,0)",
    fontSize = 90,
    theme = "mine"
) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    canvas.width = 256;
    canvas.height = 256;

    context.fillStyle = bgColor;
    context.fillRect(0, 0, canvas.width, canvas.height);

    if (theme === "dungeon") {
        context.shadowColor = "#ff2200";
        context.shadowBlur = 18;
        context.shadowOffsetX = 0;
        context.shadowOffsetY = 0;
    } else if (theme === "grotte") {
        context.shadowColor = "#00ffaa";
        context.shadowBlur = 18;
        context.shadowOffsetX = 0;
        context.shadowOffsetY = 0;
    } else if (theme === "styx") {
        context.shadowColor = "#00ffff";
        context.shadowBlur = 18;
        context.shadowOffsetX = 0;
        context.shadowOffsetY = 0;
    }

    context.font = `bold ${fontSize}px Arial`;
    context.fillStyle = color;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
}
