import ModelLoader from "../../core/utils/ModelLoader.js";
import * as SkeletonUtils from '/node_modules/three/examples/jsm/utils/SkeletonUtils.js';
import NodeAStar from "../utilities/NodeAStar.js";
import Boss from "../models/actors/Boss.js";
import BugBoss from "../models/actors/BugBoss.js";
import EarthBoss from "../models/actors/EarthBoss.js";
import Enemy from "../models/actors/Enemy.js";
import findBestPath from "../utilities/aStar.js";
import { ENEMY_TYPES } from "../constants/EnemyTypes.js";
import { generateUUID } from "../utilities/UUID.js";

/**
 * Manages the collection of enemies, their pathfinding, and behavior.
 */
export default class Enemies {
    #aStarGrid;
    #container;
    #boss;
    #enemyModel;
    #fireBallModel;
    #riggedModels;
    bonus = 0;

    /**
     * Creates an instance of Enemies manager.
     * @param {any} keyboardLayout - The keyboardLayout.
     * @param {any} enemyModel - The enemyModel.
     * @param {any} fireballModel - The fireballModel.
     * @param {any} riggedModels - The riggedModels.
     */
    constructor(keyboardLayout, enemyModel, fireballModel, riggedModels = new Map()) {
        this.#aStarGrid = new Map();
        this.#container = [];
        this.#enemyModel = enemyModel;
        this.#fireBallModel = fireballModel;
        this.#riggedModels = riggedModels;
        this.keyboardLayout = keyboardLayout;
        this._posKeyMap = new Map();
        this._pathCursor = 0;

        this.rebuildGrid(keyboardLayout);
    }

    /**
     * Rebuilds the A* grid based on a new keyboard layout.
     * @param {any} keyboardLayout - The keyboardLayout.
     */
    rebuildGrid(keyboardLayout) {
        this.#aStarGrid = new Map();
        this._posKeyMap = new Map();
        for (const key of keyboardLayout) {
            if (key.rawPosition) {
                this._posKeyMap.set(`${Math.round(key.rawPosition.x * 10)}:${Math.round(key.rawPosition.y * 10)}`, key);
            }
            const position = { x: key.x, y: key.y };
            this.#aStarGrid.set(
                key.key,
                new NodeAStar(
                    key.key,
                    position,
                    findNeighbours(key.key, key.rawPosition, keyboardLayout)
                )
            );
        }

        for (const key of this.#aStarGrid.values()) {
            for (let i = 0; i < key.neighbours.length; i++) {
                key.neighbours[i] = this.#aStarGrid.get(key.neighbours[i]);
            }
        }
    }

    /**
     * Gets the A* pathfinding grid.
     * @returns {Map<string, NodeAStar>} The grid map.
     */
    get grid() {
        return this.#aStarGrid;
    }
    /**
     * Gets the list of active enemies.
     * @returns {Array<Enemy>} The array of enemies.
     */
    get container() {
        return this.#container;
    }
    /**
     * Gets the boss instance, if any.
     * @returns {Boss} The boss enemy.
     */
    get boss() {
        return this.#boss;
    }

    /**
     * Adds an enemy at the given position.
     * @param {any} position - The position.
     */
    add(position) {
        this.#container.push(new Enemy(position, 50, 50, this.#enemyModel));
    }
    /**
     * Removes dead enemies from the container and grants bonuses.
     * @returns {number} The bonus awarded.
     */
    _disposeEnemyInstance(enemy) {
        if (!enemy) return;
        if (typeof enemy.destroy === "function") {
            enemy.destroy();
        }
        if (enemy.ui && typeof enemy.ui.dispose === "function") {
            enemy.ui.dispose();
        }
        if (enemy.renderer && typeof enemy.renderer.destroy === "function") {
            enemy.renderer.destroy();
        } else if (enemy.mesh && enemy.mesh.parent) {
            enemy.mesh.parent.remove(enemy.mesh);
        }
    }

    clearDead() {
        let deadCount = 0;
        const alive = [];
        for (let i = 0; i < this.#container.length; i++) {
            const enemy = this.#container[i];
            if (enemy.isDead) {
                this.bonus = 100;
                deadCount++;
                this._disposeEnemyInstance(enemy);
            } else {
                alive.push(enemy);
            }
        }

        this.#container = alive;
        return deadCount;
    }

    /**
     * Updates all enemies and the boss.
     * @param {any} playerPos - The playerPos.
     * @param {any} projectiles - The projectiles.
     * @param {any} bonks - The bonks.
     * @param {any} player - The player.
     * @param {any} deltaTime - The deltaTime.
     */
    update(playerPos, projectiles, bonks, player, deltaTime) {
        for (let i = this.#container.length - 1; i >= 0; i--) {
            const enemy = this.#container[i];
            if (enemy.isDead) {
                this._disposeEnemyInstance(enemy);
                this.#container.splice(i, 1);
                continue;
            }
            if (enemy !== this.#boss) {
                enemy.update(player, deltaTime, this.keyboardLayout, projectiles);
            }
        }
        
        if (this.#boss) {
            this.#boss.update(deltaTime * 1000, playerPos, projectiles, bonks, player);
        }
    }

    /**
     * Triggers movement for all enemies.
     */
    move() {
        for (const enemy of this.#container) {
            enemy.move();
        }
    }

    /**
     * Updates pathfinding for enemies to reach the target key.
     * @param {any} playerKey - The playerKey.
     * @param {any} keyboard - The keyboard.
     */
    updatePath(playerKey, keyboard, maxCount = Infinity) {
        const len = this.#container.length;
        if (len === 0) return;

        const allOccupied = new Set();
        for (let i = 0; i < len; i++) {
            const other = this.#container[i];
            if (!other || other.isDead || other.name === "Octopus" || other.name === "GiantBug") continue;
            if (other.actualKey) allOccupied.add(other.actualKey);
            if (other.targetedPosition) {
                const keyAtTarget = this._posKeyMap.get(
                    `${Math.round(other.targetedPosition.x * 10)}:${Math.round(other.targetedPosition.y * 10)}`
                );
                if (keyAtTarget) allOccupied.add(keyAtTarget.key);
            }
            if (other.path && other.path.length > 0) {
                allOccupied.add(other.path[0].key);
            }
        }

        const budget = Math.min(len, maxCount);
        let processed = 0;
        let steps = 0;
        while (steps < len && processed < budget) {
            const idx = (this._pathCursor + steps) % len;
            steps++;
            const enemy = this.#container[idx];
            if (!enemy || enemy.isDead || enemy.name === "Octopus" || enemy.name === "GiantBug" || enemy.type === "sniper" || enemy.type === "blocker_worm" || enemy.type === "hazard_worm") {
                continue;
            }
            processed++;

            const pathKeys = findBestPath(
                enemy.actualKey,
                playerKey,
                this.#aStarGrid,
                allOccupied
            );

            const path = [];
            for (let i = 0; i < pathKeys.length; i++) {
                const keyObj = keyboard.find(pathKeys[i]);
                if (keyObj) path.push(keyObj);
            }

            if (path.length > 1 && path[0].key === enemy.actualKey) {
                path.shift();
            }

            if (path.length > 0) {
                enemy.path = path;
                enemy.move();
            }
        }
        this._pathCursor = (this._pathCursor + steps) % len;
    }

    /**
     * Finds the closest enemy to the player.
     * @param {any} playerPos - The playerPos.
     * @returns {Object|boolean} An object with the closest enemy and distance, or false if no enemies.
     */
    findClosestEnemy(playerPos) {
        if (this.#container.length > 0) {
            let closestEnemy = null;
            let minDist = Infinity;

            for (let i = 0; i < this.#container.length; i++) {
                const enemy = this.#container[i];
                if (enemy.isSpawning || (!enemy.model && !enemy.mesh)) continue;

                const dist = Math.sqrt(
                    (playerPos.x - enemy.x) ** 2 + (playerPos.y - enemy.y) ** 2
                );

                if (dist < minDist) {
                    minDist = dist;
                    closestEnemy = { instance: enemy, dist };
                }
            }

            return closestEnemy || false;
        }

        return false;
    }

    /**
     * Spawns an enemy at a specific key.
     * @param {any} keyObject - The keyObject.
     * @param {any} scene - The scene.
     * @param {any} type - The type.
     * @param {any} options - The options.
     * @returns {Enemy} The spawned enemy instance.
     */
    spawnAt(keyObject, scene, type = "basic", options = {}) {
        if (!keyObject || !keyObject.rawPosition) {
            console.error(
                "Invalid key provided to spawnAt",
                keyObject
            );
            return;
        }
        const config = ENEMY_TYPES[type] || ENEMY_TYPES.basic;
        const hp = config.baseHp * (options.difficulty || 1);
        
        let position = keyObject.rawPosition;

        const riggedGltf = this.#riggedModels.get(type);
        let modelToUse;
        if (riggedGltf) {
            const clonedScene = SkeletonUtils.clone(riggedGltf.scene);
            modelToUse = { scene: clonedScene, animations: riggedGltf.animations || [] };
        } else {
            modelToUse = this.#enemyModel.clone();
        }

        const enemy = new Enemy(
            type,
            keyObject.key,
            scene,
            position,
            hp,
            hp,
            modelToUse,
            { width: 1, height: 1 },
            generateUUID(),
            options.scale || 1,
            this.#fireBallModel
        );

        this.#container.push(enemy);
        return enemy;
    }

    /**
     * Loads and spawns the boss.
     * @param {any} scene - The scene.
     * @returns {Promise<void>}
     */
    async spawnBoss(scene) {
        this.isSpawningBoss = true;
        const bossRawPosition = { x: 5, y: -2 };

        const bossModel = await ModelLoader.loadAsync("/asset/game_assets/models/yameter.glb");

        this.#boss = new Boss(
            "Octopus",
            500,
            bossRawPosition,
            {
                x: bossRawPosition.x,
                y: bossRawPosition.y,
                z: bossRawPosition.z,
            },
            { width: 1, height: 1 },
            scene,
            this.#fireBallModel,
            bossModel
        );
        this.#container.push(this.#boss);

        this.boss.mesh.position.set(this.boss.x * 3.2, 0, this.boss.y * 3.2);
        this.isSpawningBoss = false;
    }

    /**
     * Spawns the bug boss.
     * @param {any} scene - The scene.
     * @param {any} level - The level.
     */
    async spawnBugBoss(scene, level = 1) {
        this.isSpawningBoss = true;
        const bossRawPosition = { x: 5, y: -4.2 };

        this.#boss = new BugBoss(
            "GiantBug",
            400,
            bossRawPosition,
            {
                x: bossRawPosition.x,
                y: bossRawPosition.y,
                z: bossRawPosition.z,
            },
            { width: 1, height: 1 },
            scene,
            this.#fireBallModel,
            level
        );
        this.#container.push(this.#boss);
        this.boss.mesh.position.set(this.boss.x * 3.2, 0, this.boss.y * 3.2);
        this.isSpawningBoss = false;
    }

    /**
     * Spawns the earth boss.
     * @param {any} scene - The scene.
     */
    async spawnEarthBoss(scene) {
        this.isSpawningBoss = true;
        const bossRawPosition = { x: 5, y: -4.0 };
        const bossModel = await ModelLoader.loadAsync("/asset/game_assets/models/earth-boss.glb");

        this.#boss = new EarthBoss(
            "EarthCore",
            600,
            bossRawPosition,
            {
                x: bossRawPosition.x,
                y: bossRawPosition.y,
                z: bossRawPosition.z,
            },
            { width: 1.5, height: 1.5 },
            scene,
            this.#fireBallModel,
            bossModel
        );
        this.#container.push(this.#boss);
        this.isSpawningBoss = false;
    }
}

/**
 * Finds valid neighbour keys for pathfinding.
 * @param {any} keyTargetedName - The keyTargetedName.
 * @param {any} position - The position.
 * @param {any} keyboardLayout - The keyboardLayout.
 * @returns {Array<string>} An array of neighbour key identifiers.
 */
function findNeighbours(keyTargetedName, position, keyboardLayout) {
    const neighbours = [];

    for (const key of keyboardLayout) {
        if (keyTargetedName !== key.key) {
            if (
                position.x - 1 <= key.rawPosition.x &&
                key.rawPosition.x <= position.x + 1
            ) {
                if (
                    position.y - 1 <= key.rawPosition.y &&
                    key.rawPosition.y <= position.y + 1
                ) {
                    neighbours.push(key.key);
                }
            }
        }
    }

    return neighbours;
}
