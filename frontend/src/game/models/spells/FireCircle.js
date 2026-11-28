import Spell from "../Spell.js";
import * as THREE from "three";

const _tmpEnemyPos = new THREE.Vector3();

/**
 * FireCircle spell that damages enemies within a radius over time.
 * Inherits from Spell.
 */
export default class FireCircle extends Spell {
  /** @type {number} */
  #duration;
  /** @type {THREE.Scene} */
  #scene;
  /** @type {Player} */
  #player;
  /** @type {Object} */
  #enemies;

  /** @type {number} */
  #attackIntervalSec;
  /** @type {number} */
  #attackAccum;

  /** @type {THREE.Mesh|null} */
  #mesh;
  /** @type {number} */
  #timer;
  /** @type {boolean} */
  #isActive;

  /**
   * Constructs a FireCircle spell.
   * @param {any} word - The word.
   * @param {any} damage - The damage.
   * @param {any} range - The range.
   * @param {any} duration - The duration.
   * @param {any} scene - The scene.
   * @param {any} player - The player.
   * @param {any} enemies - The enemies.
   */
  constructor(word, damage, range, duration, scene, player, enemies) {
    super(word, damage, range);

    this.#duration = duration;
    this.#scene = scene;
    this.#player = player;
    this.#enemies = enemies;

    this.#attackIntervalSec = 0.04;
    this.#attackAccum = 0;

    this.#timer = 0;
    this.#isActive = false;

    this.#mesh = null;
  }

  /**
   * Activates the spell's effect.
   * @returns {boolean} True if activated, false if already active.
   */
  effect() {
    if (this.#isActive) return false;

    this.#isActive = true;
    this.#timer = 0;
    this.#attackAccum = 0;

    const geometry = new THREE.CylinderGeometry(
      this.range * 3.2,
      this.range * 3.2,
      0.5,
      24,
    );
    const material = new THREE.MeshBasicMaterial({
      color: 0xff4400,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
    });

    this.#mesh = new THREE.Mesh(geometry, material);

    this.#mesh.position.set(this.#player.position.x * 3.2, 0.1, this.#player.position.y * 3.2);
    this.#scene.add(this.#mesh);

    return true;
  }

  _applyBurnTick() {
    if (!this.#mesh || !this.#enemies) return;
    const radiusSq = (this.range * 3.2) ** 2;
    const mx = this.#mesh.position.x;
    const mz = this.#mesh.position.z;
    const list = this.#enemies.container;

    for (let i = 0; i < list.length; i++) {
      const enemy = list[i];
      if (!enemy || enemy.isDead || !enemy.mesh) continue;
      enemy.mesh.getWorldPosition(_tmpEnemyPos);

      const dx = mx - _tmpEnemyPos.x;
      const dz = mz - _tmpEnemyPos.z;
      if (dx * dx + dz * dz <= radiusSq) {
        if (enemy.takeDamage) {
          enemy.takeDamage(this.damage);
        } else {
          enemy.hp -= this.damage;
        }
      }
    }
  }

  /**
   * Updates the spell's visual effect and state over time.
   * @param {any} deltaTime - The deltaTime.
   */
  update(deltaTime) {
    if (this.#isActive && this.#mesh) {
      this.#timer += deltaTime;
      const dtSec = deltaTime > 1 ? deltaTime / 1000 : deltaTime;
      this.#attackAccum += dtSec;

      while (this.#attackAccum >= this.#attackIntervalSec) {
        this.#attackAccum -= this.#attackIntervalSec;
        this._applyBurnTick();
      }

      this.#mesh.material.opacity = 0.5 + Math.sin(this.#timer * 0.01) * 0.2;

      this.#mesh.material.color.setHSL(
        Math.sin(this.#timer * 0.005) * 0.1 + 0.08,
        1,
        0.6 + Math.sin(this.#timer * 0.003) * 0.1,
      );

      this.#mesh.position.set(this.#player.position.x * 3.2, 0.1, this.#player.position.y * 3.2);

      if (this.#timer >= this.#duration) {
        this.desactivate();
      }
    }
  }

  /**
   * Deactivates the spell and removes its visual effects.
   */
  desactivate() {
    if (this.#mesh) {
      this.#scene.remove(this.#mesh);
      this.#mesh.geometry.dispose();
      this.#mesh.material.dispose();
      this.#mesh = null;
    }

    this.#attackAccum = 0;
    this.#isActive = false;
  }
}
