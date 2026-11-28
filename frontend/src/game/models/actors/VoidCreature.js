import * as THREE from "three";
import ModelLoader from "../../../core/utils/ModelLoader.js";

export class VoidCreature {
    constructor(scene, playerPosition) {
        this.scene = scene;
        this.mesh = new THREE.Group();
        this.mesh.position.set(playerPosition.x, playerPosition.y + 6, playerPosition.z + 30);
        this.scene.add(this.mesh);
        
        this.floatTime = 0;
        this.particles = [];
        this.isDying = false;
    }

    /**
     * Initializes the void creature.
     */
    async init() {
        try {
            const gltf = await ModelLoader.loadAsync("/asset/game_assets/models/bug.glb");
            this.model = gltf.scene.clone();
            
            this.model.scale.set(2.8, 2.8, 2.8);
            this.model.rotation.x = 0;
            this.model.rotation.y = Math.PI;

            this._bodyMaterial = new THREE.MeshStandardMaterial({
                color: 0x220033,
                emissive: 0x8a2be2,
                emissiveIntensity: 0.8,
                roughness: 0.1,
                metalness: 0.8
            });
            this.model.traverse((child) => {
                if (child.isMesh) {
                    child.material = this._bodyMaterial;
                }
            });

            this.mesh.add(this.model);

            this.light = new THREE.PointLight(0x8a2be2, 500, 20);
            this.light.position.set(0, 0, 2);
            this.mesh.add(this.light);
            this._orbGeo = new THREE.SphereGeometry(0.2, 8, 8);
            this._orbMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
            for (let i = 0; i < 5; i++) {
                const p = new THREE.Mesh(this._orbGeo, this._orbMat);
                p.angle = (Math.PI * 2 / 5) * i;
                p.radius = 2 + Math.random();
                this.particles.push(p);
                this.mesh.add(p);
            }

        } catch (error) {
            console.error("Failed to load VoidCreature model", error);
        }
    }

    /**
     * Updates the void creature state and logic.
     * @param {any} deltaTime - The deltaTime.
     */
    update(deltaTime) {
        if (this.isDying) {
            this.mesh.scale.multiplyScalar(0.95);
            this.model.rotation.y += 20;
            if (this.mesh.scale.x < 0.01) {
                this.cleanup();
            }
            return;
        }

        this.floatTime += deltaTime;
        
        if (this.model) {
            this.model.position.z = Math.sin(this.floatTime * 2) * 0.5;
        }

        for (let index = 0; index < this.particles.length; index++) {
            const p = this.particles[index];
            p.angle += deltaTime * (1 + index * 0.2);
            p.position.x = Math.cos(p.angle) * p.radius;
            p.position.y = Math.sin(p.angle) * p.radius;
            p.position.z = Math.sin(this.floatTime * 3 + p.angle);
        }
    }

    /**
     * Handles the death logic of the entity.
     */
    die() {
        this.isDying = true;

    }

    /**
     * Cleans up the void creature resources.
     */
    cleanup() {
        if (this.mesh) {
            this.scene.remove(this.mesh);
        }
        if (this._bodyMaterial) {
            this._bodyMaterial.dispose();
            this._bodyMaterial = null;
        }
        if (this._orbGeo) {
            this._orbGeo.dispose();
            this._orbGeo = null;
        }
        if (this._orbMat) {
            this._orbMat.dispose();
            this._orbMat = null;
        }
        this.particles = [];
    }
}
