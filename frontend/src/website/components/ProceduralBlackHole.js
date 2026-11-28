import * as THREE from "/node_modules/three/build/three.module.js";

/**
 * Shared GLSL helpers: cheap 3D value noise + fBm.
 * Kept small on purpose: the disk is a single draw call covering part of the screen.
 */
const NOISE_GLSL = /* glsl */ `
    float bhHash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float bhNoise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
            mix(mix(bhHash(i + vec3(0, 0, 0)), bhHash(i + vec3(1, 0, 0)), f.x),
                mix(bhHash(i + vec3(0, 1, 0)), bhHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(bhHash(i + vec3(0, 0, 1)), bhHash(i + vec3(1, 0, 1)), f.x),
                mix(bhHash(i + vec3(0, 1, 1)), bhHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
    }

    float bhFbm(vec3 p) {
        float value = 0.0;
        float amplitude = 0.5;
        for (int i = 0; i < OCTAVES; i++) {
            value += amplitude * bhNoise(p);
            p = p * 2.03 + vec3(1.7, 9.2, 3.1);
            amplitude *= 0.5;
        }
        return value;
    }

    // Blackbody-ish ramp: deep red -> orange -> yellow-white -> blue-white
    vec3 bhTemperature(float t) {
        vec3 c = mix(vec3(0.35, 0.03, 0.01), vec3(1.0, 0.32, 0.06), smoothstep(0.0, 0.35, t));
        c = mix(c, vec3(1.0, 0.78, 0.45), smoothstep(0.35, 0.75, t));
        c = mix(c, vec3(0.92, 0.95, 1.0), smoothstep(0.75, 1.0, t));
        return c;
    }
`;

const DISK_VERTEX = /* glsl */ `
    varying vec2 vLocal;
    varying vec3 vWorldPos;
    varying vec3 vWorldTangent;

    void main() {
        vLocal = position.xy;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        // Orbital velocity direction (counter-clockwise in the disk plane)
        vec2 dir = normalize(position.xy);
        vWorldTangent = normalize(mat3(modelMatrix) * vec3(-dir.y, dir.x, 0.0));
        gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
`;

const DISK_FRAGMENT = /* glsl */ `
    uniform float uTime;
    uniform float uInner;
    uniform float uOuter;
    uniform float uIntensity;
    varying vec2 vLocal;
    varying vec3 vWorldPos;
    varying vec3 vWorldTangent;

    ${NOISE_GLSL}

    void main() {
        float r = length(vLocal);
        float rn = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
        float angle = atan(vLocal.y, vLocal.x);

        // Keplerian shear: inner gas orbits faster. Accumulating that shear forever would wind the
        // noise into ever-thinner rings, so two time phases are cross-faded (flow-map technique).
        float omega = 0.55 / (0.12 + rn * rn * 1.6);
        float spiral = angle + 2.2 * log(1.0 + rn * 6.0);
        float cycle = 6.0;
        float t1 = fract(uTime / cycle);
        float t2 = fract(uTime / cycle + 0.5);
        float w1 = 1.0 - abs(2.0 * t1 - 1.0);

        // Sample on a circle to avoid a seam at angle = PI
        float s1 = spiral + omega * t1 * cycle;
        float s2 = spiral + omega * t2 * cycle;
        float gas1 = bhFbm(vec3(cos(s1) * 2.2, sin(s1) * 2.2, rn * 9.0 + floor(uTime / cycle) * 3.7));
        float gas2 = bhFbm(vec3(cos(s2) * 2.2, sin(s2) * 2.2, rn * 9.0 + floor(uTime / cycle + 0.5) * 3.7 + 11.0));
        float gas = mix(gas2, gas1, w1);
        float streaks = mix(
            bhNoise(vec3(cos(s2) * 4.0, sin(s2) * 4.0, rn * 10.0 + 5.0)),
            bhNoise(vec3(cos(s1) * 4.0, sin(s1) * 4.0, rn * 10.0)),
            w1);
        float density = smoothstep(0.3, 0.8, gas) * (0.45 + 0.55 * streaks);

        // Bright innermost edge, long soft fade outward
        float innerEdge = smoothstep(0.0, 0.035, rn);
        float radial = innerEdge * pow(1.0 - rn, 1.6);
        float hotRim = exp(-rn * 30.0) * 0.9;

        // Relativistic Doppler beaming: approaching side brighter and bluer
        vec3 toCam = normalize(cameraPosition - vWorldPos);
        float doppler = dot(vWorldTangent, toCam);
        float beam = pow(1.0 + 0.6 * doppler, 3.0);

        float temperature = clamp(0.88 - rn * 1.25 + doppler * 0.15 + hotRim * 0.15, 0.0, 1.0);
        vec3 color = bhTemperature(temperature);

        float brightness = (radial * (0.08 + 1.1 * density) + hotRim * innerEdge) * beam * uIntensity;
        vec3 outColor = color * brightness;
        gl_FragColor = vec4(outColor, clamp(max(outColor.r, max(outColor.g, outColor.b)), 0.0, 1.0));
    }
`;

const HALO_VERTEX = /* glsl */ `
    uniform float uSize;
    varying vec2 vUv2;

    void main() {
        vUv2 = position.xy;
        // Camera-facing billboard anchored at the object's origin
        vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        center.xy += position.xy * uSize;
        gl_Position = projectionMatrix * center;
    }
`;

const HALO_FRAGMENT = /* glsl */ `
    uniform float uTime;
    uniform float uHorizon;
    uniform float uIntensity;
    varying vec2 vUv2;

    ${NOISE_GLSL}

    void main() {
        float d = length(vUv2);
        float a = atan(vUv2.y, vUv2.x);

        // Thin photon ring hugging the shadow
        float ring = exp(-pow((d - uHorizon * 1.03) / (uHorizon * 0.018), 2.0));

        // Gravitationally lensed back side of the disk, wrapped around the shadow
        float band = smoothstep(uHorizon * 1.02, uHorizon * 1.12, d) * (1.0 - smoothstep(uHorizon * 1.15, uHorizon * 1.9, d));
        float flow = bhFbm(vec3(cos(a + uTime * 0.6) * 2.0, sin(a + uTime * 0.6) * 2.0, d * 6.0 - uTime * 0.1));
        float lensed = band * (0.25 + 0.9 * smoothstep(0.3, 0.8, flow)) * (0.55 + 0.45 * abs(sin(a)));

        // Very soft outer glow
        float glow = exp(-max(d - uHorizon, 0.0) * 3.2) * 0.22;

        float shadow = smoothstep(uHorizon * 0.98, uHorizon * 1.01, d);
        vec3 col = bhTemperature(0.85) * ring * 1.1
                 + bhTemperature(0.6) * lensed * 0.9
                 + bhTemperature(0.4) * glow;

        float edgeFade = 1.0 - smoothstep(0.75, 1.0, d);
        col *= shadow * edgeFade * uIntensity;
        gl_FragColor = vec4(col, clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0));
    }
`;

// Additive color, accumulated alpha: keeps the transparent canvas compositing correctly over the page
const ADDITIVE_BLENDING = {
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
};

/**
 * Lightweight shader-based black hole: event horizon, animated accretion disk with
 * Doppler beaming, photon ring and lensed glow. No textures and no network download.
 */
export class ProceduralBlackHole {
    /**
     * @param {object} [options]
     * @param {number} [options.radius=1000] - Outer radius of the accretion disk in world units.
     * @param {number} [options.octaves=4] - fBm octaves (lower = cheaper).
     * @param {number} [options.intensity=0.85] - Global brightness.
     */
    constructor({ radius = 1000, octaves = 4, intensity = 0.85 } = {}) {
        this.group = new THREE.Group();
        this.uniforms = { uTime: { value: 0 } };

        const horizon = radius * 0.16;
        const defines = { OCTAVES: Math.max(1, Math.min(6, octaves | 0)) };

        // Event horizon: pure black, writes depth so the far half of the disk is hidden behind it
        this.horizonMesh = new THREE.Mesh(
            new THREE.SphereGeometry(horizon, 32, 16),
            new THREE.MeshBasicMaterial({ color: 0x000000, fog: false })
        );
        this.group.add(this.horizonMesh);

        const diskGeometry = new THREE.RingGeometry(horizon * 1.35, radius, 160, 1);
        this.diskMaterial = new THREE.ShaderMaterial({
            uniforms: {
                uTime: this.uniforms.uTime,
                uInner: { value: horizon * 1.35 },
                uOuter: { value: radius },
                uIntensity: { value: intensity },
            },
            defines,
            vertexShader: DISK_VERTEX,
            fragmentShader: DISK_FRAGMENT,
            transparent: true,
            depthWrite: false,
            ...ADDITIVE_BLENDING,
            side: THREE.DoubleSide,
            fog: false,
        });
        this.diskMesh = new THREE.Mesh(diskGeometry, this.diskMaterial);
        this.diskMesh.rotation.x = -Math.PI / 2;
        this.group.add(this.diskMesh);

        const haloSize = horizon * 2.6;
        this.haloMaterial = new THREE.ShaderMaterial({
            uniforms: {
                uTime: this.uniforms.uTime,
                uSize: { value: haloSize },
                uHorizon: { value: horizon / haloSize },
                uIntensity: { value: intensity },
            },
            defines,
            vertexShader: HALO_VERTEX,
            fragmentShader: HALO_FRAGMENT,
            transparent: true,
            depthWrite: false,
            ...ADDITIVE_BLENDING,
            fog: false,
        });
        this.haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.haloMaterial);
        this.haloMesh.frustumCulled = false;
        this.haloMesh.renderOrder = 1;
        this.group.add(this.haloMesh);
    }

    /**
     * Advances the animation.
     * @param {number} time - Elapsed time in seconds.
     */
    update(time) {
        this.uniforms.uTime.value = time;
    }

    dispose() {
        this.group.traverse((child) => {
            if (child.isMesh) {
                child.geometry.dispose();
                child.material.dispose();
            }
        });
        if (this.group.parent) this.group.parent.remove(this.group);
    }
}
