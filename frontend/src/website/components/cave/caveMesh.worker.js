import { buildCaveGeometryData, buildPebblesData } from "./caveMath.js";

self.onmessage = (event) => {
    const { id, type, payload } = event.data;

    try {
        if (type === "buildCaveMesh") {
            const { radialSegments, heightSegments, config, includeNormals } = payload;
            const result = buildCaveGeometryData(radialSegments, heightSegments, config, includeNormals);
            const transfer = [
                result.positions.buffer,
                result.colors.buffer,
                result.uvs.buffer,
                result.indices.buffer,
            ];
            if (result.normals) {
                transfer.push(result.normals.buffer);
            }
            self.postMessage({ id, type, result }, transfer);
        } else if (type === "buildPebbles") {
            const { count, config } = payload;
            const result = buildPebblesData(count, config);
            const transfer = [
                result.pebbles.matrices.buffer,
                result.pebbles.colors.buffer,
                result.rocks.matrices.buffer,
                result.rocks.colors.buffer,
                result.minerals.matrices.buffer,
                result.minerals.colors.buffer,
            ];
            self.postMessage({ id, type, result }, transfer);
        }
    } catch (error) {
        self.postMessage({ id, type, error: error.message || String(error) });
    }
};
