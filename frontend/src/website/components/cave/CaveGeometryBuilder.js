import * as THREE from "/node_modules/three/build/three.module.js";
import { applyTriplanarMapping } from '../../../game/utilities/TextureUtils.js';
import { buildCaveGeometryData, buildPebblesData } from './caveMath.js';

export class CaveGeometryBuilder {
    constructor(scene, config) {
        this.scene = scene;
        this.config = config;
        this.caveMesh = null;
        this.starsMaterial = null;
        this.stalactiteMesh = null;
        this._worker = null;
        this._pendingTasks = new Map();
        this._nextTaskId = 1;
        this._destroyed = false;
        this._pebbleMeshes = [];
        this._pebbleGeometries = [];
        this._pebbleRevealProgress = 0;
        this._targetPebbleFraction = 0.25;
        this._isFinalized = false;
        this._waitTimer = null;
    }

    _getSerializableConfig() {
        return {
            caveRadius: this.config.caveRadius,
            caveHeight: this.config.caveHeight,
            holeRadius: this.config.holeRadius,
            holePosition: {
                x: this.config.holePosition.x,
                y: this.config.holePosition.y,
                z: this.config.holePosition.z,
            },
            mineralsRgb: this.config.colors.minerals.map(c => [c.r, c.g, c.b]),
        };
    }

    _createBufferGeometry(data) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
        geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
        if (data.normals) {
            geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
        }
        geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
        return geometry;
    }

    _ensureWorker() {
        if (this._worker || typeof Worker === "undefined") return this._worker;
        try {
            const workerUrl = new URL('./caveMesh.worker.js', import.meta.url);
            this._worker = new Worker(workerUrl, { type: 'module' });
            this._worker.onmessage = (event) => {
                const { id, result, error } = event.data;
                const task = this._pendingTasks.get(id);
                if (!task) return;
                this._pendingTasks.delete(id);
                if (error) task.reject(new Error(error));
                else task.resolve(result);
            };
            this._worker.onerror = (err) => {
                for (const [, task] of this._pendingTasks) {
                    task.reject(err);
                }
                this._pendingTasks.clear();
            };
        } catch (e) {
            this._worker = null;
        }
        return this._worker;
    }

    _runWorkerTask(type, payload) {
        const worker = this._ensureWorker();
        if (!worker) {
            return Promise.resolve(
                type === "buildCaveMesh"
                    ? buildCaveGeometryData(payload.radialSegments, payload.heightSegments, payload.config, payload.includeNormals)
                    : buildPebblesData(payload.count, payload.config)
            );
        }

        return new Promise((resolve, reject) => {
            const id = this._nextTaskId++;
            this._pendingTasks.set(id, { resolve, reject });
            worker.postMessage({ id, type, payload });
        });
    }

    _waitMs(ms) {
        return new Promise((resolve) => {
            this._waitTimer = setTimeout(() => {
                this._waitTimer = null;
                resolve();
            }, ms);
        });
    }

    _createWireframeMaterial(tintColor = 0xffffff) {
        return new THREE.MeshBasicMaterial({
            color: tintColor,
            vertexColors: true,
            wireframe: true,
            side: THREE.DoubleSide,
        });
    }

    /**
     * Builds the initial ultra-low-poly wireframe cave, stalactites, and space synchronously.
     * @param {object} profile - Quality profile from PerformanceDetector.getCaveQualityProfile()
     */
    initInstantLowPoly(profile) {
        const [initialRadial, initialHeight] = profile.wireframeLods[0];
        const serialConfig = this._getSerializableConfig();
        const data = buildCaveGeometryData(initialRadial, initialHeight, serialConfig, false);
        const geometry = this._createBufferGeometry(data);

        // Bright wireframe tint so deep strata edges remain crisp and readable
        const wireframeMaterial = this._createWireframeMaterial(0xd8e8ff);

        this.caveMesh = new THREE.Mesh(geometry, wireframeMaterial);
        this.caveMesh.position.y = -this.config.caveHeight / 2 + 150;
        this.scene.add(this.caveMesh);

        this.createSpace();
        this.createStalactites(profile.stalactiteCount, 4, true);
        return this.caveMesh;
    }

    /**
     * Progressively upgrades wireframe polygon density (cave, stalactites, and wireframe rocks)
     * in perceptible steps, then loads textures after the black hole and upgrades everything to textured HD.
     * @param {object} profile - Quality profile from PerformanceDetector.getCaveQualityProfile()
     * @param {Promise<void>} [blackHoleReadyPromise] - Resolves once priority black hole download completes
     */
    async upgradeProgressively(profile, blackHoleReadyPromise = Promise.resolve()) {
        const serialConfig = this._getSerializableConfig();
        const stepDelay = profile.lodStepDelayMs || 220;

        // Compute pebbles + final HD mesh in the Web Worker right away (zero network cost)
        const pebblesPromise = this._runWorkerTask("buildPebbles", {
            count: profile.pebbleCount,
            config: serialConfig,
        });

        const finalMeshPromise = this._runWorkerTask("buildCaveMesh", {
            radialSegments: profile.finalSegments[0],
            heightSegments: profile.finalSegments[1],
            config: serialConfig,
            includeNormals: true,
        });

        // Start downloading soil textures once the black hole is ready (procedural, so this is immediate)
        const texturesPromise = blackHoleReadyPromise.then(() => {
            if (this._destroyed) return [null, null];
            const textureLoader = new THREE.TextureLoader();
            return Promise.all([
                textureLoader.loadAsync('/asset/game_assets/textures/soil.webp'),
                textureLoader.loadAsync('/asset/game_assets/textures/soil_normal.webp'),
            ]);
        });

        // Reveal pebbles/rocks early in ultra-low-poly WIREFRAME style as soon as worker finishes them (~5ms)
        pebblesPromise.then((pebblesData) => {
            if (this._destroyed || this._isFinalized) return;
            this._setupWireframePebbles(pebblesData);
        }).catch(() => {});

        // Pace intermediate wireframe LODs so the polygon subdivision is clearly visible and felt
        const intermediateLods = profile.wireframeLods.slice(1);
        const stalactiteSegs = [5, 7, 10];

        for (let idx = 0; idx < intermediateLods.length; idx++) {
            if (this._destroyed || this._isFinalized) break;
            const [rad, hSeg] = intermediateLods[idx];
            const stepStart = performance.now();

            try {
                const lodData = await this._runWorkerTask("buildCaveMesh", {
                    radialSegments: rad,
                    heightSegments: hSeg,
                    config: serialConfig,
                    includeNormals: false,
                });
                const elapsed = performance.now() - stepStart;
                if (elapsed < stepDelay) {
                    await this._waitMs(stepDelay - elapsed);
                }
                if (this._destroyed || this._isFinalized || !this.caveMesh) break;

                const nextGeometry = this._createBufferGeometry(lodData);
                const prevGeometry = this.caveMesh.geometry;
                this.caveMesh.geometry = nextGeometry;
                prevGeometry.dispose();

                // Escalate stalactites & pebbles wireframe detail alongside the cave mesh
                this._upgradeStalactiteWireframeGeometry(stalactiteSegs[Math.min(idx, stalactiteSegs.length - 1)]);
                this._upgradeWireframePebbleDetail(idx, intermediateLods.length);
            } catch (e) {
                console.warn("Wireframe LOD upgrade skipped:", e);
            }
        }

        try {
            const [[soilTexture, soilNormalTexture], finalMeshData, pebblesData] = await Promise.all([
                texturesPromise,
                finalMeshPromise,
                pebblesPromise,
            ]);

            if (this._destroyed || !this.caveMesh || !soilTexture || !soilNormalTexture) {
                if (soilTexture) soilTexture.dispose();
                if (soilNormalTexture) soilNormalTexture.dispose();
                return;
            }

            // Ensure the last wireframe LOD stays readable briefly before switching to solid textured HD
            await this._waitMs(140);
            if (this._destroyed || !this.caveMesh) {
                soilTexture.dispose();
                soilNormalTexture.dispose();
                return;
            }

            this._isFinalized = true;
            this.soilTexture = soilTexture;
            this.soilNormalTexture = soilNormalTexture;

            soilTexture.wrapS = THREE.RepeatWrapping;
            soilTexture.wrapT = THREE.RepeatWrapping;
            soilTexture.repeat.set(15, 60);

            soilNormalTexture.wrapS = THREE.RepeatWrapping;
            soilNormalTexture.wrapT = THREE.RepeatWrapping;
            soilNormalTexture.repeat.set(15, 60);

            const finalGeometry = this._createBufferGeometry(finalMeshData);
            const finalMaterial = new THREE.MeshStandardMaterial({
                map: soilTexture,
                normalMap: soilNormalTexture,
                normalScale: new THREE.Vector2(1.5, 1.5),
                vertexColors: true,
                roughness: 1.0,
                metalness: 0.0,
                side: THREE.DoubleSide,
                flatShading: false,
            });
            applyTriplanarMapping(finalMaterial, 0.02);

            const oldGeometry = this.caveMesh.geometry;
            const oldMaterial = this.caveMesh.material;
            this.caveMesh.geometry = finalGeometry;
            this.caveMesh.material = finalMaterial;
            oldGeometry.dispose();
            oldMaterial.dispose();

            this._finalizeStalactites();
            this._finalizePebbles(pebblesData);
        } catch (e) {
            if (!this._destroyed) {
                console.warn("Cave HD upgrade failed:", e);
            }
        } finally {
            this._terminateWorker();
        }
    }

    _setupWireframePebbles(pebblesData) {
        const lowPolyGeo = new THREE.TetrahedronGeometry(1.5, 0);
        const wireMat = new THREE.MeshBasicMaterial({
            color: 0x8fa3bf,
            wireframe: true,
        });

        this._pebbleMeshes = [];
        this._pebbleGeometries = [lowPolyGeo];
        this._pebbleRevealProgress = 0;
        this._targetPebbleFraction = 0.35;

        for (const group of [pebblesData.pebbles, pebblesData.rocks, pebblesData.minerals]) {
            if (!group || group.count === 0) continue;
            const instancedMesh = new THREE.InstancedMesh(lowPolyGeo, wireMat, group.count);
            instancedMesh.instanceMatrix.array.set(group.matrices);
            instancedMesh.instanceMatrix.needsUpdate = true;
            // Defer instanceColor binding until solid material swap so wireframe edges remain visible,
            // and construct InstancedBufferAttribute explicitly because InstancedMesh starts with instanceColor = null.
            instancedMesh.userData.finalColors = group.colors;
            instancedMesh.count = Math.max(1, Math.floor(group.count * 0.15));
            instancedMesh.userData.maxCount = group.count;
            instancedMesh.frustumCulled = false;
            instancedMesh.position.y = this.caveMesh.position.y;
            instancedMesh.matrixAutoUpdate = false;
            instancedMesh.updateMatrix();
            this.scene.add(instancedMesh);
            this._pebbleMeshes.push(instancedMesh);
        }
    }

    _upgradeWireframePebbleDetail(stepIndex, totalSteps) {
        if (this._pebbleMeshes.length === 0) return;

        // Upgrade rock polygon detail from Tetrahedron (4 faces) -> Octahedron (8 faces) -> Icosahedron (20 faces)
        const nextGeo = stepIndex === 0
            ? new THREE.OctahedronGeometry(1.5, 0)
            : new THREE.IcosahedronGeometry(1.5, 0);

        const prevGeo = this._pebbleMeshes[0].geometry;
        for (const mesh of this._pebbleMeshes) {
            mesh.geometry = nextGeo;
        }
        if (prevGeo && prevGeo !== nextGeo) {
            prevGeo.dispose();
        }

        const progressFraction = 0.35 + ((stepIndex + 1) / Math.max(1, totalSteps)) * 0.45;
        this._targetPebbleFraction = Math.min(0.85, progressFraction);
    }

    _finalizePebbles(pebblesData) {
        if (this._pebbleMeshes.length === 0) {
            this._setupWireframePebbles(pebblesData);
        }

        const finalGeo = this._createRockGeometry();
        const rockMaterial = new THREE.MeshStandardMaterial({
            roughness: 0.95,
            metalness: 0.0,
            flatShading: true,
        });

        const oldGeos = new Set();
        const oldMats = new Set();

        for (let i = 0; i < this._pebbleMeshes.length; i++) {
            const mesh = this._pebbleMeshes[i];
            if (mesh.geometry) oldGeos.add(mesh.geometry);
            if (mesh.material) oldMats.add(mesh.material);

            mesh.geometry = finalGeo;
            mesh.material = rockMaterial;

            if (mesh.userData.finalColors) {
                mesh.instanceColor = new THREE.InstancedBufferAttribute(mesh.userData.finalColors, 3);
                mesh.instanceColor.needsUpdate = true;
                delete mesh.userData.finalColors;
            }
        }

        for (const g of oldGeos) {
            if (g !== finalGeo) g.dispose();
        }
        for (const m of oldMats) m.dispose();

        this._targetPebbleFraction = 1.0;
    }

    /**
     * Builds one irregular faceted rock shared by every instance (deterministic, ~240 vertices).
     * Displacement is keyed on vertex position so duplicated vertices stay welded (no cracks).
     */
    _createRockGeometry() {
        const geometry = new THREE.IcosahedronGeometry(1.5, 1);
        const position = geometry.attributes.position;
        const vertex = new THREE.Vector3();
        for (let i = 0; i < position.count; i++) {
            vertex.fromBufferAttribute(position, i);
            const n = Math.sin(vertex.x * 3.1 + vertex.y * 1.7) * Math.cos(vertex.z * 2.3 - vertex.x * 1.3)
                + 0.5 * Math.sin(vertex.y * 5.3 + vertex.z * 4.1);
            const squash = 1 - 0.28 * Math.abs(vertex.y) / 1.5;
            vertex.multiplyScalar(1 + n * 0.16);
            vertex.y *= squash;
            position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        }
        geometry.computeVertexNormals();
        return geometry;
    }

    /**
     * Advances the progressive wave count of pebbles/rocks/minerals smoothly.
     * @param {number} deltaTime
     */
    updateWaveReveal(deltaTime) {
        if (this._pebbleMeshes.length === 0) return;

        if (this._pebbleRevealProgress < this._targetPebbleFraction) {
            this._pebbleRevealProgress = Math.min(
                this._targetPebbleFraction,
                this._pebbleRevealProgress + deltaTime * 0.9
            );
            const eased = 1 - Math.pow(1 - this._pebbleRevealProgress, 2);
            for (let i = 0; i < this._pebbleMeshes.length; i++) {
                const mesh = this._pebbleMeshes[i];
                mesh.count = Math.floor(mesh.userData.maxCount * eased);
            }
        }
    }

    /**
     * Creates the space.
     */
    createSpace() {
        const starsGeometry = new THREE.BufferGeometry();
        const count = 500;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const color = new THREE.Color();
        
        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 12000;
            positions[i * 3 + 1] = 3000 - Math.random() * 8000; 
            positions[i * 3 + 2] = -2500 + (Math.random() - 0.5) * 6000;
            
            color.setHSL(Math.random() * 0.2 + 0.5, 0.8, Math.random() * 0.5 + 0.5);
            colors[i * 3] = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;
        }
        
        starsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        starsGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        
        this.starsMaterial = new THREE.PointsMaterial({
            size: 4,
            vertexColors: true,
            transparent: true,
            opacity: 1.0,
            sizeAttenuation: false,
            fog: false
        });
        
        this.starsMaterial.userData.uniforms = {
            uTime: { value: 0 }
        };
        
        this.starsMaterial.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = this.starsMaterial.userData.uniforms.uTime;
            shader.vertexShader = shader.vertexShader.replace(
                'void main() {',
                `
                uniform float uTime;
                void main() {
                `
            ).replace(
                'gl_PointSize = size;',
                `
                float phase = sin(position.x * 0.02 + position.y * 0.03 + position.z * 0.05) * 6.28;
                float speed = 1.2 + sin(position.x * 0.1 + position.y * 0.1) * 0.5;
                gl_PointSize = size * (0.3 + 0.7 * abs(sin(uTime * speed + phase)));
                `
            );
        };
        
        const starField = new THREE.Points(starsGeometry, this.starsMaterial);
        this.scene.add(starField);
    }

    /**
     * Creates the stalactites (wireframe initially, upgraded to textured HD at the end).
     */
    createStalactites(count = 35, radialSegments = 4, wireframe = true) {
        const geometry = new THREE.CylinderGeometry(8, 2.0, 60, radialSegments);
        geometry.translate(0, -15, 0);

        const material = wireframe
            ? new THREE.MeshBasicMaterial({ color: 0x8fa3bf, wireframe: true })
            : new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.2, flatShading: true });

        const instancedMesh = new THREE.InstancedMesh(geometry, material, count);
        const dummy = new THREE.Object3D();
        const caveY = this.caveMesh.position.y;
        const caveHeight = this.config.caveHeight;
        const col = new THREE.Color(wireframe ? 0x8fa3bf : 0x2a2c30);

        for (let i = 0; i < count; i++) {
            const theta = (7 * Math.PI / 6) + Math.random() * (2 * Math.PI / 3);
            const normalizedY = 0.0 + Math.random() * 0.08;
            const yInit = (normalizedY * caveHeight) - caveHeight / 2;

            let r = 55 + 20 * normalizedY;
            if (normalizedY < 0.35) {
                const t = normalizedY / 0.35;
                r += 18 * Math.sqrt(1 - t * t);
            }

            const xInit = Math.cos(theta) * r;
            const zInit = Math.sin(theta) * r;

            const noiseX = (Math.sin(xInit * 0.05 + yInit * 0.03) * 6 + Math.sin(xInit * 0.15 - yInit * 0.12) * 1.5);
            const noiseZ = (Math.cos(xInit * 0.04 - yInit * 0.05) * 7.5 + Math.sin(xInit * 0.12 + yInit * 0.08) * 2.5);
            const noiseY = (Math.cos(xInit * 0.06 + yInit * 0.04) * 5 + Math.cos(xInit * 0.18 - yInit * 0.15) * 2);

            const nx = xInit / r;
            const nz = zInit / r;

            const xFinal = xInit + nx * noiseX - 10;
            const zFinal = zInit + nz * noiseZ - 30;

            let archOffset = 0;
            if (normalizedY < 0.25) {
                const xRatio = Math.abs(xInit) / this.config.caveRadius;
                if (xRatio < 1.0) {
                    const archFactor = 1.0 - (xRatio * xRatio);
                    archOffset = 70 * archFactor * Math.pow(1.0 - normalizedY / 0.25, 2);
                }
            }
            const yFinal = yInit + noiseY + caveY + archOffset;

            dummy.position.set(xFinal, yFinal, zFinal);
            dummy.rotation.set(
                (Math.random() - 0.5) * 0.15,
                Math.random() * Math.PI,
                (Math.random() - 0.5) * 0.15
            );

            const scaleY = 0.4 + Math.random() * 0.9;
            const scaleXZ = 0.5 + Math.random() * 0.6;
            dummy.scale.set(scaleXZ, scaleY, scaleXZ);
            dummy.updateMatrix();

            instancedMesh.setColorAt(i, col);
            instancedMesh.setMatrixAt(i, dummy.matrix);
        }

        instancedMesh.instanceMatrix.needsUpdate = true;
        if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;
        instancedMesh.frustumCulled = false;
        instancedMesh.matrixAutoUpdate = false;
        instancedMesh.updateMatrix();
        this.scene.add(instancedMesh);
        this.stalactiteMesh = instancedMesh;
    }

    _upgradeStalactiteWireframeGeometry(radialSegments) {
        if (!this.stalactiteMesh) return;
        const nextGeo = new THREE.CylinderGeometry(8, 2.0, 60, radialSegments);
        nextGeo.translate(0, -15, 0);
        const prevGeo = this.stalactiteMesh.geometry;
        this.stalactiteMesh.geometry = nextGeo;
        if (prevGeo) prevGeo.dispose();
    }

    _finalizeStalactites() {
        if (!this.stalactiteMesh) return;

        const finalGeo = new THREE.CylinderGeometry(8, 2.0, 60, 10);
        finalGeo.translate(0, -15, 0);
        const finalMat = new THREE.MeshStandardMaterial({
            roughness: 0.95,
            metalness: 0.0,
            flatShading: true,
        });

        const prevGeo = this.stalactiteMesh.geometry;
        const prevMat = this.stalactiteMesh.material;
        this.stalactiteMesh.geometry = finalGeo;
        this.stalactiteMesh.material = finalMat;

        const darkCol = new THREE.Color(0x2a2c30);
        for (let i = 0; i < this.stalactiteMesh.count; i++) {
            this.stalactiteMesh.setColorAt(i, darkCol);
        }
        if (this.stalactiteMesh.instanceColor) {
            this.stalactiteMesh.instanceColor.needsUpdate = true;
        }

        if (prevGeo) prevGeo.dispose();
        if (prevMat) prevMat.dispose();
    }

    _terminateWorker() {
        if (this._worker) {
            this._worker.terminate();
            this._worker = null;
        }
        this._pendingTasks.clear();
    }

    dispose() {
        this._destroyed = true;
        if (this._waitTimer) {
            clearTimeout(this._waitTimer);
            this._waitTimer = null;
        }
        this._terminateWorker();
        this._pebbleMeshes = [];
        this.stalactiteMesh = null;
        if (this.soilTexture) {
            this.soilTexture.dispose();
            this.soilTexture = null;
        }
        if (this.soilNormalTexture) {
            this.soilNormalTexture.dispose();
            this.soilNormalTexture = null;
        }
    }
}
