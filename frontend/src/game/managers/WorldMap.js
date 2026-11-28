import * as THREE from "three";
import HexTile from "../models/HexTile.js";
import { WorldMapBuilder } from "../utilities/WorldMapBuilder.js";

/**
 * Manages the data and logic of the world map.
 */
export default class WorldMap {
    #mapLayout;
    tileSize;
    group;

    /**
     * Creates a new world map instance.
     * @param {any} mapLayout - The mapLayout.
     * @param {any} tileSize - The tileSize.
     * @param {any} scene - The scene.
     * @param {any} stoneTexture - The stoneTexture.
     * @param {any} buildEnv - The buildEnv.
     */
    constructor(mapLayout, tileSize, scene, stoneTexture, buildEnv = true) {
        this.#mapLayout = mapLayout;
        this.tileSize = tileSize;
        this.stoneTexture = stoneTexture;
        this.group = new THREE.Group();
        this._lastPlayerX = null;
        this._lastPlayerY = null;
        this._lastLayoutLength = -1;
        scene.add(this.group);

        if (buildEnv) {
            WorldMapBuilder.buildEnvironment(this.group, this.stoneTexture);
        }
        WorldMapBuilder.buildHexagons(
            this.group,
            this.#mapLayout,
            this.stoneTexture
        );
    }

    /**
     * Retrieves the map layout.
     */
    get mapLayout() {
        return this.#mapLayout;
    }

    /**
     * Updates map tiles based on the player's position.
     * @param {any} playerPosition - The playerPosition.
     */
    update(playerPosition) {
        const layout = this.#mapLayout;
        if (!playerPosition) return;

        if (
            this._lastPlayerX === playerPosition.x &&
            this._lastPlayerY === playerPosition.y &&
            this._lastLayoutLength === layout.length
        ) {
            return;
        }
        this._lastPlayerX = playerPosition.x;
        this._lastPlayerY = playerPosition.y;
        this._lastLayoutLength = layout.length;

        for (let i = 0; i < layout.length; i++) {
            const tile = layout[i];
            if (!tile.mesh) continue;

            tile.mesh.position.y = tile.baseY;

            const dx = tile.rawPosition.x - playerPosition.x;
            const dy = tile.rawPosition.y - playerPosition.y;
            const distSq = dx * dx + dy * dy;

            let intensity = 1.0;
            if (distSq > 16) {
                intensity = 0.05;
            } else if (distSq > 4) {
                const dist = Math.sqrt(distSq);
                intensity = 1.0 - ((dist - 2.0) / 2.0) * 0.95;
            }

            const r = Math.floor(255 * intensity);
            if (tile._lastR === r) continue;
            tile._lastR = r;

            const hex = (r << 16) | (r << 8) | r;
            const materials = tile.mesh.material;
            materials[0].color.setHex(hex);
            materials[1].color.setHex(hex);

            if (tile.mesh.lineMaterial) {
                const lineR = Math.floor(r * 0.2);
                const lineHex = (lineR << 16) | (lineR << 8) | lineR;
                tile.mesh.lineMaterial.color.setHex(lineHex);
            }
        }
    }

    /**
     * Finds a specific tile by its associated letter.
     * @param {any} letterToFind - The letterToFind.
     * @param {any} position_y_player - The position_y_player.
     * @returns {Object|null} The found tile object or null.
     */
    find(letterToFind, position_y_player) {
        let tile = null;
        let min_dist = Infinity;
        const min_y = position_y_player - 3.5;
        const max_y = position_y_player + 3.5;
        for (let i = 0; i < this.#mapLayout.length; i++) {
            if (
                this.#mapLayout[i].letter === letterToFind &&
                this.#mapLayout[i].rawPosition.y <= max_y &&
                this.#mapLayout[i].rawPosition.y >= min_y &&
                !this.#mapLayout[i].isRavine
            ) {
                const dist = Math.abs(this.#mapLayout[i].rawPosition.y - position_y_player);
                if (dist < min_dist) {
                    min_dist = dist;
                    tile = this.#mapLayout[i];
                }
            }
        }
        return tile;
    }

    /**
     * Adds new tiles dynamically to the map.
     * @param {any} newTilesRaw - The newTilesRaw.
     */
    addTiles(newTilesRaw) {
        const newTiles = newTilesRaw.map((tileRaw) => {
            const hex = new HexTile(
                tileRaw.id || tileRaw.key,
                tileRaw.x,
                tileRaw.y,
                tileRaw.isPressed || false,
                this.tileSize,
                tileRaw.letter
            );
            hex.renderMesh = tileRaw.renderMesh !== false;
            hex.role = tileRaw.role || null;
            if (tileRaw.baseY !== undefined) hex.baseY = tileRaw.baseY;
            if (tileRaw.isDoorRow) hex.isDoorRow = tileRaw.isDoorRow;
            return hex;
        });

        WorldMapBuilder.buildHexagons(this.group, newTiles, this.stoneTexture);
        this.#mapLayout = this.#mapLayout.concat(newTiles);
        return newTiles;
    }

    /**
     * Removes tiles that match a certain condition to free memory.
     * @param {any} predicate - The predicate.
     */
    _disposeTileMesh(tile) {
        if (!tile || !tile.mesh) return;
        this.group.remove(tile.mesh);
        if (tile.mesh.geometry && !tile.mesh.geometry.userData?.shared) {
            tile.mesh.geometry.dispose();
        }
        if (tile.mesh.material) {
            const mats = Array.isArray(tile.mesh.material) ? tile.mesh.material : [tile.mesh.material];
            for (const m of mats) {
                if (m.map && m.map !== this.stoneTexture && !m.map.userData?.shared) {
                    m.map.dispose();
                }
                m.dispose();
            }
        }
        if (tile.mesh.lineGeometry && !tile.mesh.lineGeometry.userData?.shared) {
            tile.mesh.lineGeometry.dispose();
        }
        if (tile.mesh.lineMaterial) tile.mesh.lineMaterial.dispose();
        if (tile.lineMesh) this.group.remove(tile.lineMesh);
        tile.mesh = null;
    }

    removeTiles(predicate) {
        const remainingTiles = [];
        for (let i = 0; i < this.#mapLayout.length; i++) {
            const tile = this.#mapLayout[i];
            if (predicate(tile)) {
                this._disposeTileMesh(tile);
            } else {
                remainingTiles.push(tile);
            }
        }
        this.#mapLayout = remainingTiles;
    }

    dispose() {
        for (let i = 0; i < this.#mapLayout.length; i++) {
            this._disposeTileMesh(this.#mapLayout[i]);
        }
        this.#mapLayout = [];
        if (this.group) {
            this.group.traverse((child) => {
                if (child.geometry && !child.geometry.userData?.shared) {
                    child.geometry.dispose();
                }
                if (child.material) {
                    const mats = Array.isArray(child.material) ? child.material : [child.material];
                    for (const m of mats) {
                        if (m.map && m.map !== this.stoneTexture && !m.map.userData?.shared) m.map.dispose();
                        m.dispose();
                    }
                }
            });
            if (this.group.parent) {
                this.group.parent.remove(this.group);
            }
        }
        if (this.stoneTexture) {
            this.stoneTexture.dispose();
            this.stoneTexture = null;
        }
    }

    /**
     * Initializes the world map asynchronously.
     * @param {any} scene - The scene.
     * @param {any} worldLayout - The worldLayout.
     * @param {any} buildEnv - The buildEnv.
     * @returns {Promise<WorldMap>} The instantiated world map.
     */
    static async init(scene, worldLayout, buildEnv = true) {
        const initialSize = 1;
        const layout = worldLayout.map((tileRaw) => {
            const hex = new HexTile(
                tileRaw.id || tileRaw.key,
                tileRaw.x,
                tileRaw.y,
                tileRaw.isPressed || false,
                initialSize,
                tileRaw.letter
            );
            hex.renderMesh = tileRaw.renderMesh !== false;
            hex.role = tileRaw.role || null;
            if (tileRaw.baseY !== undefined) hex.baseY = tileRaw.baseY;
            if (tileRaw.isDoorRow) hex.isDoorRow = tileRaw.isDoorRow;
            return hex;
        });

        const textureLoader = new THREE.TextureLoader();
        let stoneTexture = null;
        try {
            stoneTexture = await textureLoader.loadAsync(
                "/asset/game_assets/textures/stone.webp"
            );
            stoneTexture.wrapS = THREE.RepeatWrapping;
            stoneTexture.wrapT = THREE.RepeatWrapping;
        } catch (e) {
            console.error("Error loading stone texture:", e);
        }

        return new WorldMap(layout, initialSize, scene, stoneTexture, buildEnv);
    }
}
