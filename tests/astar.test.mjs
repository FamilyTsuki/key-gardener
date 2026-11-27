import { describe, it } from "node:test";
import assert from "node:assert/strict";
import findBestPath from "../frontend/src/game/utilities/aStar.js";

function makeGrid() {
    const a = { key: "A", x: 0, y: 0, neighbours: [] };
    const b = { key: "B", x: 1, y: 0, neighbours: [] };
    const c = { key: "C", x: 2, y: 0, neighbours: [] };
    const d = { key: "D", x: 1, y: 1, neighbours: [] };

    a.neighbours = [b, d];
    b.neighbours = [a, c, d];
    c.neighbours = [b, d];
    d.neighbours = [a, b, c];

    return new Map([
        ["A", a],
        ["B", b],
        ["C", c],
        ["D", d],
    ]);
}

describe("findBestPath (A*)", () => {
    it("returns [startKey] when start equals goal", () => {
        const grid = makeGrid();
        assert.deepEqual(findBestPath("A", "A", grid), ["A"]);
    });

    it("finds the direct shortest path when unblocked", () => {
        const grid = makeGrid();
        assert.deepEqual(findBestPath("A", "C", grid), ["A", "B", "C"]);
    });

    it("routes around blockedKeys while allowing startKey and goalKey", () => {
        const grid = makeGrid();
        const blocked = new Set(["A", "B", "C"]);
        assert.deepEqual(findBestPath("A", "C", grid, blocked), ["A", "D", "C"]);
    });

    it("returns empty array when all routes to goal are blocked", () => {
        const grid = makeGrid();
        const blocked = new Set(["B", "D"]);
        assert.deepEqual(findBestPath("A", "C", grid, blocked), []);
    });
});
