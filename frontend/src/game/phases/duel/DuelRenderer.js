import * as THREE from "three";
import Keyboard from "../../managers/Keyboard.js";
import { getKeyboardLayout } from "../../utilities/KEYBOARD.js";
import Player from "../../models/actors/Player.js";
import ModelLoader from "../../../core/utils/ModelLoader.js";
import { DuelDecorBuilder } from "../../utilities/DuelDecorBuilder.js";

export class DuelRenderer {
    constructor(phase) {
        this.phase = phase;
        this.localKeyboardPivot = null;
        this.remoteKeyboardPivot = null;
        this.localKeyboard = null;
        this.remoteKeyboard = null;
        this.decor = null;
        this.fireballGltf = null;
    }

    /**
     * Initializes the duel renderer.
     * @param {any} scene - The scene.
     * @param {any} camera - The camera.
     * @param {any} localData - The localData.
     * @param {any} remoteData - The remoteData.
     */
    async init(scene, camera, localData, remoteData) {
        this.decor = DuelDecorBuilder.buildArena(scene);

        camera.position.set(0, 11, 13.0);
        camera.lookAt(0, 0, 6.5);

        this.localKeyboardPivot = new THREE.Group();
        this.localKeyboardPivot.position.set(0, 0, 8);
        scene.add(this.localKeyboardPivot);

        const localKeyboardGroup = new THREE.Group();
        localKeyboardGroup.position.set(-16, 0, -3.2);
        this.localKeyboardPivot.add(localKeyboardGroup);
        this.localKeyboard = Keyboard.init(localKeyboardGroup, getKeyboardLayout(), "styx");

        this.remoteKeyboardPivot = new THREE.Group();
        this.remoteKeyboardPivot.position.set(0, 0, -8);
        this.remoteKeyboardPivot.rotation.y = Math.PI;
        scene.add(this.remoteKeyboardPivot);

        const remoteKeyboardGroup = new THREE.Group();
        remoteKeyboardGroup.position.set(-16, 0, -3.2);
        this.remoteKeyboardPivot.add(remoteKeyboardGroup);
        this.remoteKeyboard = Keyboard.init(remoteKeyboardGroup, getKeyboardLayout(), "styx");

        this.fireballGltf = await ModelLoader.loadAsync("/asset/game_assets/models/fireball.glb");

        this.phase.localPlayer = new Player(
            localData.username, Infinity, 100, { x: 0, y: 0, z: 0.225 }, { width: 0.4, height: 0.4 },
            localKeyboardGroup, this.fireballGltf.scene, null, null, null
        );
        this.phase.localPlayer.offsetY = 0.225;

        this.phase.remotePlayer = new Player(
            remoteData.username, Infinity, 100, { x: 0, y: 0, z: 0.225 }, { width: 0.4, height: 0.4 },
            remoteKeyboardGroup, this.fireballGltf.scene, null, null, null
        );
        this.phase.remotePlayer.offsetY = 0.225;

        if (this.phase.localPlayer.loadPromise) await this.phase.localPlayer.loadPromise;
        if (this.phase.remotePlayer.loadPromise) await this.phase.remotePlayer.loadPromise;
    }

    /**
     * Updates the camera.
     * @param {any} camera - The camera.
     */
    updateCamera(camera) {
        camera.position.set(0, 11, 13.0);
        camera.lookAt(0, 0, 6.5);
    }

    /**
     * Creates the stun visual.
     * @param {any} playerModel - The playerModel.
     */
    createStunVisual(playerModel) {
        const group = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, wireframe: true });
        
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.04, 8, 24), mat);
        ring1.rotation.x = Math.PI / 2;
        group.add(ring1);

        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.04, 8, 24), mat);
        ring2.rotation.y = Math.PI / 4;
        group.add(ring2);

        group.position.y = 1.0;
        playerModel.mesh.add(group);
        return group;
    }

    /**
     * Updates the stun visual.
     * @param {any} visual - The visual.
     * @param {any} deltaTime - The deltaTime.
     */
    updateStunVisual(visual, deltaTime) {
        if (!visual) return;
        visual.rotation.x += deltaTime * 10;
        visual.rotation.y += deltaTime * 15;
        const pulse = 0.9 + Math.sin(performance.now() * 0.03) * 0.15;
        visual.scale.set(pulse, pulse, pulse);
    }

    /**
     * Creates the jail visual.
     * @param {any} playerModel - The playerModel.
     */
    createJailVisual(playerModel) {
        const cageGeo = new THREE.CylinderGeometry(1.2, 1.2, 2.5, 8, 1, true);
        const cageMat = new THREE.MeshBasicMaterial({ color: 0xff8800, wireframe: true });
        const cage = new THREE.Mesh(cageGeo, cageMat);
        cage.position.y = 1.25;
        playerModel.mesh.add(cage);
        return cage;
    }

    /**
     * Updates the jail visual.
     * @param {any} visual - The visual.
     * @param {any} deltaTime - The deltaTime.
     */
    updateJailVisual(visual, deltaTime) {
        if (!visual) return;
        visual.rotation.y += deltaTime * 2;
        const pulse = 1.0 + Math.sin(performance.now() * 0.01) * 0.08;
        visual.scale.set(pulse, 1.0, pulse);
    }

    /**
     * Plaies the hit animation.
     * @param {any} model - The model.
     * @param {any} isLocal - The isLocal.
     */
    playHitAnimation(model, isLocal) {
        if (!model) return;
        if (isLocal && window.startShake) window.startShake(1.5);

        const origColorKey = "_origColorHex";
        model.mesh.traverse(child => {
            if (child.isMesh && child.material && child.material.color) {
                if (child.userData[origColorKey] === undefined) {
                    child.userData[origColorKey] = child.material.color.getHex();
                }
                child.material.color.setHex(0xff0000);
                clearTimeout(child.userData._hitTimer);
                child.userData._hitTimer = setTimeout(() => {
                    if (child.material && child.userData[origColorKey] !== undefined) {
                        child.material.color.setHex(child.userData[origColorKey]);
                    }
                }, 200);
            }
        });
    }

    /**
     * Draws the elements to the canvas or screen.
     * @param {any} localPlayer - The localPlayer.
     * @param {any} remotePlayer - The remotePlayer.
     */
    draw(localPlayer, remotePlayer) {
        if (this.localKeyboard && localPlayer) {
            const layout = this.localKeyboard.keyboardLayout;
            const target = localPlayer.targetPosition;
            for (let i = 0; i < layout.length; i++) {
                const tile = layout[i];
                if (tile.isGround) continue;
                tile.isPressed = !!(target && target.x === tile.rawPosition.x && target.y === tile.rawPosition.y);
            }
            this.localKeyboard.update();
        }

        if (this.remoteKeyboard && remotePlayer) {
            const layout = this.remoteKeyboard.keyboardLayout;
            const target = remotePlayer.targetPosition;
            for (let i = 0; i < layout.length; i++) {
                const tile = layout[i];
                if (tile.isGround) continue;
                tile.isPressed = !!(target && target.x === tile.rawPosition.x && target.y === tile.rawPosition.y);
            }
            this.remoteKeyboard.update();
        }
    }

    /**
     * Cleans up the duel renderer resources.
     * @param {any} scene - The scene.
     */
    cleanup(scene) {
        if (this.localKeyboard) {
            this.localKeyboard.dispose();
            this.localKeyboard = null;
        }
        if (this.remoteKeyboard) {
            this.remoteKeyboard.dispose();
            this.remoteKeyboard = null;
        }
        if (this.localKeyboardPivot) scene.remove(this.localKeyboardPivot);
        if (this.remoteKeyboardPivot) scene.remove(this.remoteKeyboardPivot);
        if (this.decor) this.decor.cleanup();
    }
}
