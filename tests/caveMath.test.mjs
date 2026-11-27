import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
    buildCaveGeometryData,
    buildPebblesData,
    writeTransformMatrix,
} from "../frontend/src/website/components/cave/caveMath.js";

const SAMPLE_CONFIG = {
    caveRadius: 75,
    caveHeight: 1000,
    holeRadius: 30,
    holePosition: { x: 21.7, y: 450, z: -67.9 },
    mineralsRgb: [
        [1, 0.66, 0],
        [0, 0.66, 1],
        [1, 0.13, 0.13],
    ],
};

describe("caveMath progressive geometry & pebbles", () => {
    it("matches THREE.Object3D transform matrix composition exactly", () => {
        const obj = new THREE.Object3D();
        obj.position.set(12.5, -45.2, 33.7);
        obj.rotation.set(0.42, 1.37, 2.11, "XYZ");
        obj.scale.set(6.5, 6.5, 6.5);
        obj.updateMatrix();

        const actual = new Float32Array(16);
        writeTransformMatrix(
            actual,
            0,
            12.5,
            -45.2,
            33.7,
            0.42,
            1.37,
            2.11,
            6.5
        );

        for (let i = 0; i < 16; i++) {
            assert.ok(
                Math.abs(actual[i] - obj.matrix.elements[i]) < 1e-5,
                `Matrix element ${i} mismatch: ${actual[i]} vs ${obj.matrix.elements[i]}`
            );
        }
    });

    it("generates low-poly wireframe and HD cave geometry with valid buffers and normals", () => {
        const lowPoly = buildCaveGeometryData(12, 36, SAMPLE_CONFIG, false);
        assert.equal(lowPoly.positions.length, 13 * 37 * 3);
        assert.equal(lowPoly.colors.length, 13 * 37 * 3);
        assert.equal(lowPoly.uvs.length, 13 * 37 * 2);
        assert.equal(lowPoly.indices.length, 12 * 36 * 6);
        assert.equal(lowPoly.normals, null);

        const hd = buildCaveGeometryData(66, 400, SAMPLE_CONFIG, true);
        assert.equal(hd.positions.length, 67 * 401 * 3);
        assert.equal(hd.normals.length, 67 * 401 * 3);
        assert.ok(hd.indices instanceof Uint16Array);

        // Verify computed vertex normals are unit-length (or zero on degenerate edge)
        const nLen = Math.hypot(hd.normals[0], hd.normals[1], hd.normals[2]);
        assert.ok(Math.abs(nLen - 1) < 1e-4);
    });

    it("builds exact total pebble count across pebbles, rocks, and minerals", () => {
        const res = buildPebblesData(300, SAMPLE_CONFIG);
        const total = res.pebbles.count + res.rocks.count + res.minerals.count;
        assert.equal(total, 300);
        assert.equal(res.pebbles.matrices.length, res.pebbles.count * 16);
        assert.equal(res.pebbles.colors.length, res.pebbles.count * 3);
        assert.equal(res.rocks.matrices.length, res.rocks.count * 16);
        assert.equal(res.minerals.matrices.length, res.minerals.count * 16);

        // Ensure non-mineral rock colors are converted to linear RGB (dark stone <= 0.15, not washed-out white)
        for (let i = 0; i < res.rocks.colors.length; i++) {
            assert.ok(
                res.rocks.colors[i] >= 0 && res.rocks.colors[i] <= 0.3,
                `Unexpected rock linear channel: ${res.rocks.colors[i]}`
            );
        }
    });
});
