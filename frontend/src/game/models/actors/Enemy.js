import Actor from "../Actor.js";
import { EnemyState } from "./enemy/EnemyState.js";
import { EnemyMovement } from "./enemy/EnemyMovement.js";
import { EnemyRenderer3D } from "./enemy/EnemyRenderer3D.js";
import { EnemyUI } from "./enemy/EnemyUI.js";
import { EnemyAI } from "./enemy/EnemyAI.js";
import { generateUUID } from "../../utilities/UUID.js";
import { LanguageManager } from "../../../core/utils/LanguageManager.js";

export default class Enemy extends Actor {
    constructor(
        type,
        actualKey,
        scene,
        position,
        hp = 100,
        hpMax = 100,
        model = undefined,
        size = { width: 1, height: 1 },
        id = generateUUID(),
        scale = 1,
        projectileModel = null
    ) {
        super(id, hp, hpMax, position, position, size, model);
        this.scene = scene;
        this.size = size;
        this.projectileModel = projectileModel;

        this.state = new EnemyState(type, hp, hpMax);
        this.state.config.scale = scale;
        this.state.on("hp_changed", (data) => this.handleHpChanged(data));
        this.state.on("death", () => this.die());

        this.movement = new EnemyMovement(position, this.state.speed);
        this.movement.actualKey = actualKey;
        this.movement.setupSpawn(this.state.isWorm, position);

        this.renderer = new EnemyRenderer3D(scene, this.state);
        if (this.state.isWorm) {
            this.renderer.createSpawnZone(position);
        }

        Object.defineProperty(this, "position", {
            get: () => this.movement.position,
            configurable: true,
            enumerable: true
        });

        Object.defineProperty(this, "x", {
            get: () => this.movement.position.x,
            configurable: true,
            enumerable: true
        });

        Object.defineProperty(this, "y", {
            get: () => this.movement.position.y,
            configurable: true,
            enumerable: true
        });
        this.renderer.loadModel(model);

        this.ui = new EnemyUI();
        this.ui.updateHpBar(this.state.hp, this.state.hpMax);
        this.ui.attachToModel(this.renderer.mesh);

        this.ai = new EnemyAI(this.state, this.movement);
    }

    /**
     * Retrieves the hp.
     */
    get hp() { return this.state.hp; }

    /**
     * Sets the hp.
     * @param {any} val - The val.
     */
    set hp(val) { this.state.hp = val; }

    /**
     * Retrieves the hp max.
     */
    get hpMax() { return this.state.hpMax; }

    /**
     * Retrieves the type.
     */
    get type() { return this.state.type; }

    /**
     * Retrieves the is dead.
     */
    get isDead() { return this.state.isDead; }

    /**
     * Retrieves the is blocking.
     */
    get isBlocking() { return this.movement.isBlocking; }

    /**
     * Retrieves the actual key.
     */
    get actualKey() { return this.movement.actualKey; }

    /**
     * Sets the actual key.
     * @param {any} val - The val.
     */
    set actualKey(val) { this.movement.actualKey = val; }

    /**
     * Retrieves the targeted position.
     */
    get targetedPosition() { return this.movement.targetedPosition; }

    /**
     * Retrieves the path.
     */
    get path() { return this.movement.path; }

    /**
     * Sets the path.
     * @param {any} val - The val.
     */
    set path(val) { this.movement.setPath(val); }

    /**
     * Retrieves the mesh.
     */
    get mesh() { return this.renderer.mesh; }

    /**
     * Retrieves the is spawning.
     */
    get isSpawning() { return this.movement.isSpawning; }

    /**
     * Retrieves the spawn progress.
     */
    get spawnProgress() { return this.movement.spawnProgress; }

    /**
     * Handles the hp changed event/action.
     * @param {any} data - The data.
     */
    handleHpChanged(data) {
        if (this.renderer.mesh && this.renderer.mesh.position && data.damage) {
            this.ui.showFloatingDamage(this.renderer.mesh.position, data.damage);
        }
        if (!this.state.isDead) {
            this.ui.updateHpBar(data.hp, data.hpMax);
        }
    }

    /**
     * Takes the damage.
     * @param {any} amount - The amount.
     */
    takeDamage(amount) {
        this.state.takeDamage(amount);
    }

    /**
     * Triggers the attack action.
     * @param {any} player - The player.
     */
    attack(player) {
        if (!player) throw new Error("No player to attack!");
            player.damage(this.state.damage, LanguageManager.t("game.deathDevoured"));
    }

    /**
     * Updates the movement of the entity.
     */
    move() {
        this.movement.startJump();
    }

    /**
     * Updates the enemy state and logic.
     * @param {any} player - The player.
     * @param {any} deltaTime - The deltaTime.
     * @param {any} keyboardLayout - The keyboardLayout.
     * @param {any} projectiles - The projectiles.
     */
    update(player, deltaTime = 0.016, keyboardLayout = null, projectiles = null) {
        this.renderer.updateAnimations(deltaTime);

        if (this.handleSpawn(deltaTime, keyboardLayout)) return;

        this.ai.updateSniperLogic(deltaTime, player, projectiles, this.projectileModel, this.scene);

        if (this.movement.isJumping || this.movement.jumpDelayTimer > 0) {
            const progression = this.movement.updateJump(deltaTime);
            this.renderer.renderMovement(this.movement, progression, keyboardLayout);
        }

        this.updateLookingDirection(player);
        this.handlePlayerCollision(player);
    }

    /**
     * Handles the spawn event/action.
     * @param {any} deltaTime - The deltaTime.
     * @param {any} keyboardLayout - The keyboardLayout.
     */
    handleSpawn(deltaTime, keyboardLayout) {
        if (!this.movement.isSpawning) return false;

        const finished = this.movement.updateSpawn(deltaTime);
        if (finished) {
            this.renderer.finalizeSpawn(this.movement, keyboardLayout);
            this.ui.setVisible(true);
        } else {
            this.renderer.renderSpawnAnimation(this.movement, keyboardLayout);
            this.updateWormSpawnLookingDirection();
            this.ui.setVisible(false);
        }
        return true;
    }

    /**
     * Updates the looking direction.
     * @param {any} player - The player.
     */
    updateLookingDirection(player) {
        if (!this.movement.isJumping) {
            if ((this.state.isSniper || this.state.isWorm) && !this.state.isDead) {
                this.renderer.lookAtTarget(player.position.x, player.position.y);
            }
        } else if (this.movement.targetedPosition) {
            this.renderer.lookAtTarget(this.movement.targetedPosition.x, this.movement.targetedPosition.y);
        }
    }

    /**
     * Updates the worm spawn looking direction.
     */
    updateWormSpawnLookingDirection() {
        if (this.state.isWorm && this.renderer.mesh.parent) {

        }
    }

    /**
     * Handles the player collision event/action.
     * @param {any} player - The player.
     */
    handlePlayerCollision(player) {
        if (this.ai.checkPlayerCollision(player, this.size)) {
            this.state.hp = -1;
            player.damage(50, LanguageManager.t("game.deathCrushed"));
            this.die();
        }
    }

    /**
     * Handles the death logic of the entity.
     */
    die() {
        this.renderer.destroy();
        this.ui.setVisible(false);
    }

    /**
     * Releases GPU and UI resources held by this enemy instance.
     */
    destroy() {
        if (this.ui && typeof this.ui.dispose === "function") {
            this.ui.dispose();
        }
        if (this.renderer && typeof this.renderer.destroy === "function") {
            this.renderer.destroy();
        }
    }

    /**
     * Get the tile surface height.
     * @param {any} keyObj - The keyObj.
     */
    getTileSurfaceHeight(keyObj) {
        return this.renderer.getTileSurfaceHeight(keyObj);
    }
}
