class MinHeap {
    constructor() {
        this.items = [];
    }

    push(key, f) {
        const items = this.items;
        items.push({ key, f });
        let i = items.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (items[p].f <= f) break;
            items[i] = items[p];
            i = p;
        }
        items[i] = { key, f };
    }

    pop() {
        const items = this.items;
        const top = items[0];
        const last = items.pop();
        if (items.length > 0) {
            let i = 0;
            const len = items.length;
            const half = len >> 1;
            while (i < half) {
                let left = (i << 1) + 1;
                let right = left + 1;
                let best = left;
                if (right < len && items[right].f < items[left].f) {
                    best = right;
                }
                if (last.f <= items[best].f) break;
                items[i] = items[best];
                i = best;
            }
            items[i] = last;
        }
        return top;
    }

    get size() {
        return this.items.length;
    }
}

/**
 * Finds the best path using a binary min-heap A* search.
 * @param {any} startKey - The startKey.
 * @param {any} goalKey - The goalKey.
 * @param {any} gridRaw - The gridRaw.
 * @param {Set<string>|null} blockedKeys - Optional blocked node keys.
 */
export default function findBestPath(startKey, goalKey, gridRaw, blockedKeys = null) {
    if (startKey === goalKey) {
        return [startKey];
    }

    const startNode = gridRaw.get(startKey);
    const goalNode = gridRaw.get(goalKey);
    if (!startNode || !goalNode) {
        return [];
    }

    const openHeap = new MinHeap();
    const closedSet = new Set();

    const gScore = new Map();
    const fScore = new Map();
    const cameFrom = new Map();

    gScore.set(startKey, 0);
    const startH = Math.hypot(goalNode.x - startNode.x, goalNode.y - startNode.y);
    fScore.set(startKey, startH);
    openHeap.push(startKey, startH);

    while (openHeap.size > 0) {
        const entry = openHeap.pop();
        const currentKey = entry.key;

        if (closedSet.has(currentKey)) continue;
        if (entry.f > (fScore.get(currentKey) ?? Infinity) + 1e-9) continue;

        if (currentKey === goalKey) {
            const path = [];
            let curr = currentKey;
            while (curr !== undefined) {
                path.push(curr);
                curr = cameFrom.get(curr);
            }
            return path.reverse();
        }

        closedSet.add(currentKey);

        const currentNode = gridRaw.get(currentKey);
        if (!currentNode) continue;

        const currentG = gScore.get(currentKey) ?? Infinity;
        const neighbours = currentNode.neighbours;

        for (let i = 0; i < neighbours.length; i++) {
            const neighbourNode = neighbours[i];
            const neighbourKey = neighbourNode.key;
            if (closedSet.has(neighbourKey)) {
                continue;
            }
            if (blockedKeys && neighbourKey !== goalKey && neighbourKey !== startKey && blockedKeys.has(neighbourKey)) {
                continue;
            }

            const dist = Math.hypot(
                neighbourNode.x - currentNode.x,
                neighbourNode.y - currentNode.y
            );
            const tentativeGScore = currentG + dist;

            if (tentativeGScore < (gScore.get(neighbourKey) ?? Infinity)) {
                cameFrom.set(neighbourKey, currentKey);
                gScore.set(neighbourKey, tentativeGScore);

                const h = Math.hypot(
                    goalNode.x - neighbourNode.x,
                    goalNode.y - neighbourNode.y
                );
                const f = tentativeGScore + h;
                fScore.set(neighbourKey, f);
                openHeap.push(neighbourKey, f);
            }
        }
    }

    return [];
}
