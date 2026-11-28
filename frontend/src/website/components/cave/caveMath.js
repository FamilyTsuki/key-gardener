/**
 * Dependency-free procedural math for the homepage cave geometry and pebbles.
 * Shared between the synchronous initial low-poly pass and the background Web Worker.
 */

function srgbChannelToLinear(c) {
    return c <= 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
}

function hexToLinearRgb(hex) {
    return [
        srgbChannelToLinear(((hex >> 16) & 0xff) / 255),
        srgbChannelToLinear(((hex >> 8) & 0xff) / 255),
        srgbChannelToLinear((hex & 0xff) / 255),
    ];
}

const BASE_COLORS = {
    dirt: hexToLinearRgb(0x6b5341),
    compactDirt: hexToLinearRgb(0x3d2f25),
    stone: hexToLinearRgb(0x2a2c30),
    deep: hexToLinearRgb(0x110502),
    caveDarkness: hexToLinearRgb(0x050508),
    pebbleTop: hexToLinearRgb(0x8c7362),
    pebbleMidHigh: hexToLinearRgb(0x5a5c60),
    pebbleMidLow: hexToLinearRgb(0x4a4c50),
    pebbleBottom: hexToLinearRgb(0x2a2c30),
};

function lerpColorToArray(out, offset, c1, c2, t) {
    out[offset] = c1[0] + (c2[0] - c1[0]) * t;
    out[offset + 1] = c1[1] + (c2[1] - c1[1]) * t;
    out[offset + 2] = c1[2] + (c2[2] - c1[2]) * t;
}

/**
 * Generates deformed cave cylinder buffers (positions, normals, colors, uvs, indices).
 * @param {number} radialSegments
 * @param {number} heightSegments
 * @param {object} config - Plain serializable cave config ({ caveRadius, caveHeight, holeRadius, holePosition })
 * @param {boolean} [includeNormals=true]
 */
export function buildCaveGeometryData(radialSegments, heightSegments, config, includeNormals = true) {
    const radiusTop = config.caveRadius;
    const radiusBottom = config.caveRadius - 20;
    const height = config.caveHeight;
    const halfHeight = height / 2;
    const thetaStart = (2 * Math.PI) / 3;
    const thetaLength = (2 * Math.PI) / 3;

    const cols = radialSegments + 1;
    const rows = heightSegments + 1;
    const vertexCount = cols * rows;

    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const IndexArray = vertexCount > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(radialSegments * heightSegments * 6);

    const holeX = config.holePosition.x;
    const holeY = config.holePosition.y;
    const holeZ = config.holePosition.z;
    const holeRadius = config.holeRadius;
    const dirX = holeX / config.caveRadius;
    const dirZ = holeZ / config.caveRadius;

    let vIdx = 0;
    for (let y = 0; y <= heightSegments; y++) {
        const v = y / heightSegments;
        const baseRadius = v * (radiusBottom - radiusTop) + radiusTop;
        const rawY = -v * height + halfHeight;
        const normalizedY = (rawY + halfHeight) / height;

        for (let xSeg = 0; xSeg <= radialSegments; xSeg++) {
            const u = xSeg / radialSegments;
            const theta = u * thetaLength + thetaStart;
            const sinTheta = Math.sin(theta);
            const cosTheta = Math.cos(theta);

            let vx = baseRadius * sinTheta;
            let vy = rawY;
            let vz = baseRadius * cosTheta;

            const length = Math.hypot(vx, vz);
            const nx = length > 0 ? vx / length : 0;
            const nz = length > 0 ? vz / length : 0;

            let r = length;
            if (normalizedY < 0.35) {
                const t = normalizedY / 0.35;
                r += 18 * Math.sqrt(1 - t * t);
            }
            vx = nx * r;
            vz = nz * r;

            if (normalizedY < 0.25) {
                const xRatio = Math.abs(vx) / config.caveRadius;
                if (xRatio < 1.0) {
                    const archFactor = 1.0 - xRatio * xRatio;
                    vy += 70 * archFactor * Math.pow(1.0 - normalizedY / 0.25, 2);
                }
            }

            let deformationMultiplier = 1.0;
            if (normalizedY > 0.5) {
                deformationMultiplier += (normalizedY - 0.5) * 1.5;
            }

            const dx = vx - holeX;
            const dy = vy - holeY;
            const dz = vz - holeZ;
            const dist = Math.hypot(dx, dy, dz);

            let holeNoiseMultiplier = 1.0;
            if (dist < holeRadius + 15) {
                holeNoiseMultiplier = 0.15 + 0.85 * (dist / (holeRadius + 15));
            }

            const bottomNoiseFade = Math.min(1.0, normalizedY / 0.05);
            const noiseScale = deformationMultiplier * holeNoiseMultiplier * bottomNoiseFade;

            const noiseX = (Math.sin(vx * 0.05 + vy * 0.03) * 6 + Math.sin(vx * 0.15 - vy * 0.12) * 2.5) * noiseScale;
            const noiseZ = (Math.cos(vx * 0.04 - vy * 0.05) * 7.5 + Math.sin(vx * 0.12 + vy * 0.08) * 3.5) * noiseScale;
            const noiseY = (Math.cos(vx * 0.06 + vy * 0.04) * 5 + Math.cos(vx * 0.18 - vy * 0.15) * 2) * noiseScale;

            const pOff = vIdx * 3;
            if (normalizedY > 0.9) {
                colors[pOff] = BASE_COLORS.dirt[0];
                colors[pOff + 1] = BASE_COLORS.dirt[1];
                colors[pOff + 2] = BASE_COLORS.dirt[2];
            } else if (normalizedY > 0.8) {
                lerpColorToArray(colors, pOff, BASE_COLORS.compactDirt, BASE_COLORS.dirt, (normalizedY - 0.8) / 0.1);
            } else if (normalizedY > 0.6) {
                lerpColorToArray(colors, pOff, BASE_COLORS.stone, BASE_COLORS.compactDirt, (normalizedY - 0.6) / 0.2);
            } else if (normalizedY > 0.45) {
                colors[pOff] = BASE_COLORS.stone[0];
                colors[pOff + 1] = BASE_COLORS.stone[1];
                colors[pOff + 2] = BASE_COLORS.stone[2];
            } else {
                lerpColorToArray(colors, pOff, BASE_COLORS.deep, BASE_COLORS.stone, normalizedY / 0.45);
            }

            let caveOffsetX = 0;
            let caveOffsetY = 0;
            let caveOffsetZ = 0;
            if (dist < holeRadius) {
                const maxDepth = 500;
                const progress = dist / holeRadius;
                // Funnel profile: depth grows gradually from the rim (zero slope at the lip, so no
                // right-angle fold) and the walls converge toward the hole axis as they go deeper.
                const e = Math.min(1.0, (1.0 - progress) / 0.5);
                const cavityDepth = maxDepth * e * e;
                const narrow = 0.25 * e * e;
                caveOffsetX = dirX * cavityDepth + (holeX - vx) * narrow;
                caveOffsetY = (holeY - vy) * narrow;
                caveOffsetZ = dirZ * cavityDepth + (holeZ - vz) * narrow;

                const darkBlend = (cavityDepth / maxDepth) * 0.9;
                colors[pOff] += (BASE_COLORS.caveDarkness[0] - colors[pOff]) * darkBlend;
                colors[pOff + 1] += (BASE_COLORS.caveDarkness[1] - colors[pOff + 1]) * darkBlend;
                colors[pOff + 2] += (BASE_COLORS.caveDarkness[2] - colors[pOff + 2]) * darkBlend;
            }

            positions[pOff] = vx + nx * noiseX + caveOffsetX;
            positions[pOff + 1] = vy + noiseY + caveOffsetY;
            positions[pOff + 2] = vz + nz * noiseZ + caveOffsetZ;

            const uvOff = vIdx * 2;
            uvs[uvOff] = u;
            uvs[uvOff + 1] = 1 - v;
            vIdx++;
        }
    }

    let iOff = 0;
    for (let x = 0; x < radialSegments; x++) {
        for (let y = 0; y < heightSegments; y++) {
            const a = y * cols + x;
            const b = (y + 1) * cols + x;
            const c = (y + 1) * cols + (x + 1);
            const d = y * cols + (x + 1);

            indices[iOff++] = a;
            indices[iOff++] = b;
            indices[iOff++] = d;

            indices[iOff++] = b;
            indices[iOff++] = c;
            indices[iOff++] = d;
        }
    }

    let normals = null;
    if (includeNormals) {
        normals = new Float32Array(vertexCount * 3);
        for (let i = 0; i < indices.length; i += 3) {
            const iA = indices[i] * 3;
            const iB = indices[i + 1] * 3;
            const iC = indices[i + 2] * 3;

            const cbX = positions[iC] - positions[iB];
            const cbY = positions[iC + 1] - positions[iB + 1];
            const cbZ = positions[iC + 2] - positions[iB + 2];

            const abX = positions[iA] - positions[iB];
            const abY = positions[iA + 1] - positions[iB + 1];
            const abZ = positions[iA + 2] - positions[iB + 2];

            const crossX = cbY * abZ - cbZ * abY;
            const crossY = cbZ * abX - cbX * abZ;
            const crossZ = cbX * abY - cbY * abX;

            normals[iA] += crossX;
            normals[iA + 1] += crossY;
            normals[iA + 2] += crossZ;

            normals[iB] += crossX;
            normals[iB + 1] += crossY;
            normals[iB + 2] += crossZ;

            normals[iC] += crossX;
            normals[iC + 1] += crossY;
            normals[iC + 2] += crossZ;
        }

        for (let i = 0; i < normals.length; i += 3) {
            const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
            if (len > 0) {
                normals[i] /= len;
                normals[i + 1] /= len;
                normals[i + 2] /= len;
            }
        }
    }

    return { positions, normals, colors, uvs, indices };
}

/**
 * Writes a column-major 4x4 transform matrix (XYZ Euler + uniform scale) directly into a Float32Array.
 */
export function writeTransformMatrix(out, offset, px, py, pz, rx, ry, rz, s) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);

    const ae = cx * cz, af = cx * sz, be = sx * cz, bf = sx * sz;

    out[offset] = cy * cz * s;
    out[offset + 1] = (af + be * sy) * s;
    out[offset + 2] = (bf - ae * sy) * s;
    out[offset + 3] = 0;

    out[offset + 4] = -cy * sz * s;
    out[offset + 5] = (ae - bf * sy) * s;
    out[offset + 6] = (be + af * sy) * s;
    out[offset + 7] = 0;

    out[offset + 8] = sy * s;
    out[offset + 9] = -sx * cy * s;
    out[offset + 10] = cx * cy * s;
    out[offset + 11] = 0;

    out[offset + 12] = px;
    out[offset + 13] = py;
    out[offset + 14] = pz;
    out[offset + 15] = 1;
}

/**
 * Generates instanced pebble, rock, and mineral transforms + colors in flat typed arrays.
 * @param {number} count
 * @param {object} config
 */
export function buildPebblesData(count, config) {
    const { caveHeight, caveRadius, holePosition, holeRadius, mineralsRgb } = config;

    const pebbleMats = [];
    const pebbleCols = [];
    const rockMats = [];
    const rockCols = [];
    const mineralMats = [];
    const mineralCols = [];
    const tmpMat = new Float32Array(16);

    for (let i = 0; i < count; i++) {
        let y, normalizedY, isMineral;
        let rCol = 0, gCol = 0, bCol = 0;
        let scale = 1.0;
        let type = "pebble";
        let vx, vy, vz, archOffset;
        let finalHoleNoiseMultiplier = 1.0;
        let finalBottomNoiseFade = 1.0;

        while (true) {
            y = (Math.random() - 0.5) * caveHeight;
            normalizedY = (y + caveHeight / 2) / caveHeight;
            if (normalizedY > 0.8) continue;

            const theta = (7 * Math.PI) / 6 + Math.random() * ((2 * Math.PI) / 3);
            let currentRadius = caveRadius * normalizedY + (caveRadius - 20) * (1 - normalizedY);
            if (normalizedY < 0.35) {
                const t = normalizedY / 0.35;
                currentRadius += 18 * Math.sqrt(1 - t * t);
            }

            vx = Math.cos(theta) * currentRadius;
            vy = y;
            vz = Math.sin(theta) * currentRadius;

            archOffset = 0;
            if (normalizedY < 0.25) {
                const xRatio = Math.abs(vx) / caveRadius;
                if (xRatio < 1.0) {
                    const archFactor = 1.0 - xRatio * xRatio;
                    archOffset = 70 * archFactor * Math.pow(1.0 - normalizedY / 0.25, 2);
                }
            }

            const dx = vx - holePosition.x;
            const dy = vy + archOffset - holePosition.y;
            const dz = vz - holePosition.z;
            const dist = Math.hypot(dx, dy, dz);

            if (dist < holeRadius + 10) continue;

            if (dist < holeRadius + 15) {
                finalHoleNoiseMultiplier = 0.15 + 0.85 * (dist / (holeRadius + 15));
            } else {
                finalHoleNoiseMultiplier = 1.0;
            }

            finalBottomNoiseFade = Math.min(1.0, normalizedY / 0.05);

            if (normalizedY > 0.6) {
                const progress = (0.8 - normalizedY) / 0.2;
                if (Math.random() > Math.pow(progress, 0.5)) continue;
            }

            isMineral = normalizedY <= 0.45 ? Math.random() < 0.008 : false;

            if (isMineral) {
                const m = mineralsRgb[Math.floor(Math.random() * mineralsRgb.length)];
                rCol = m[0];
                gCol = m[1];
                bCol = m[2];
                scale = Math.random() * 2.0 + 7.0;
                type = "mineral";
            } else {
                let c1, c2, t;
                if (normalizedY > 0.7) {
                    c1 = BASE_COLORS.pebbleMidHigh;
                    c2 = BASE_COLORS.pebbleTop;
                    t = (normalizedY - 0.7) / 0.1;
                } else if (normalizedY > 0.6) {
                    c1 = BASE_COLORS.pebbleMidLow;
                    c2 = BASE_COLORS.pebbleMidHigh;
                    t = (normalizedY - 0.6) / 0.1;
                } else if (normalizedY > 0.5) {
                    c1 = BASE_COLORS.pebbleBottom;
                    c2 = BASE_COLORS.pebbleMidLow;
                    t = (normalizedY - 0.5) / 0.1;
                } else {
                    c1 = BASE_COLORS.deep;
                    c2 = BASE_COLORS.pebbleBottom;
                    t = Math.max(0, normalizedY / 0.5);
                }
                rCol = c1[0] + (c2[0] - c1[0]) * t;
                gCol = c1[1] + (c2[1] - c1[1]) * t;
                bCol = c1[2] + (c2[2] - c1[2]) * t;

                if (normalizedY > 0.6) {
                    const progress = (0.8 - normalizedY) / 0.2;
                    scale = Math.random() * 2.0 + 1.0 + progress * 6.0;
                } else {
                    scale = Math.random() * 3.0 + 7.0;
                }
                type = scale > 4.5 ? "rock" : "pebble";
            }

            break;
        }

        let defMult = 1.0;
        if (normalizedY > 0.5) {
            defMult += (normalizedY - 0.5) * 1.5;
        }

        const lenXZ = Math.hypot(vx, vz);
        const nx = vx / lenXZ;
        const nz = vz / lenXZ;
        const yWithArch = vy + archOffset;
        const noiseScale = defMult * finalHoleNoiseMultiplier * finalBottomNoiseFade;

        const nX = (Math.sin(vx * 0.05 + yWithArch * 0.03) * 6 + Math.sin(vx * 0.15 - yWithArch * 0.12) * 2.5) * noiseScale;
        const nZ = (Math.cos(vx * 0.04 - yWithArch * 0.05) * 7.5 + Math.sin(vx * 0.12 + yWithArch * 0.08) * 3.5) * noiseScale;
        const nY = (Math.cos(vx * 0.06 + yWithArch * 0.04) * 5 + Math.cos(vx * 0.18 - yWithArch * 0.15) * 2) * noiseScale;

        const embedDepth = isMineral ? 4.5 : 0.8;
        const px = vx + nx * (nX - embedDepth);
        const py = yWithArch + nY;
        const pz = vz + nz * (nZ - embedDepth);

        writeTransformMatrix(
            tmpMat,
            0,
            px,
            py,
            pz,
            Math.random() * Math.PI,
            Math.random() * Math.PI,
            Math.random() * Math.PI,
            scale
        );

        const targetMats = type === "mineral" ? mineralMats : type === "rock" ? rockMats : pebbleMats;
        const targetCols = type === "mineral" ? mineralCols : type === "rock" ? rockCols : pebbleCols;

        for (let k = 0; k < 16; k++) targetMats.push(tmpMat[k]);
        // Per-instance shade jitter so neighbouring rocks don't read as one flat tint
        const shade = isMineral ? 1.0 : 0.55 + Math.random() * 0.4;
        targetCols.push(rCol * shade, gCol * shade, bCol * shade);
    }

    return {
        pebbles: { matrices: new Float32Array(pebbleMats), colors: new Float32Array(pebbleCols), count: pebbleCols.length / 3 },
        rocks: { matrices: new Float32Array(rockMats), colors: new Float32Array(rockCols), count: rockCols.length / 3 },
        minerals: { matrices: new Float32Array(mineralMats), colors: new Float32Array(mineralCols), count: mineralCols.length / 3 },
    };
}
