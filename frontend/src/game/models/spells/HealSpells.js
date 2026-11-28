import Spell from "../Spell.js";
import * as THREE from "three";
import { AudioManager } from "../../managers/AudioManager.js";

const _sharedHealGeo = new THREE.SphereGeometry(1.5, 16, 12);

/**
 * HealSpell that restores the player's health points.
 * Inherits from Spell.
 */
export default class HealSpell extends Spell {
    constructor(word, healAmount, range = Infinity) {
        super(word, healAmount, range);
    }

    /**
     * Activates the healing effect on the player.
     * @param {any} closestEnemy - The closestEnemy.
     * @param {any} player - The player.
     * @param {any} scene - The scene.
     * @returns {boolean} True if healed, false otherwise.
     */
    effect(closestEnemy, player, scene) {
        if (player) {
            if (player.state.hp < player.state.hpMax) {
                player.heal(this.damage);
            }
            
            AudioManager.playSFX("/asset/game_assets/sounds/heal.wav", "player", 0.5);
            this.triggerVisualEffect(player);
            
            return true;
        }
        return false;
    }

    /**
     * Triggers the visual healing effect around the player.
     * @param {any} player - The player.
     */
    triggerVisualEffect(player) {
        const material = new THREE.MeshBasicMaterial({
            color: 0x00ff00,
            transparent: true,
            opacity: 0.5,
            wireframe: true,
        });

        const sphere = new THREE.Mesh(_sharedHealGeo, material);

        sphere.position.set(0, 1.5, 0);

        player.mesh.add(sphere);

        let scale = 1;
        let opacity = 0.5;

        const animateHeal = () => {
            scale += 0.05;
            opacity -= 0.02;

            sphere.scale.set(scale, scale, scale);
            material.opacity = opacity;

            if (opacity > 0 && player.mesh) {
                requestAnimationFrame(animateHeal);
            } else {
                if (player.mesh) player.mesh.remove(sphere);
                material.dispose();
            }
        };

        animateHeal();
    }
}
