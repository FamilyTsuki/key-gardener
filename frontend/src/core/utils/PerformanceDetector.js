export class PerformanceDetector {

    /**
     * Shoulds the prefetch.
     */
    static shouldPrefetch() {
        const minLogicalCores = 4;
        const minMemoryGigabytes = 4;

        const cores = navigator.hardwareConcurrency || 4;
        const memory = navigator.deviceMemory ?? 8;

        return cores >= minLogicalCores && memory >= minMemoryGigabytes;
    }

    /**
     * Returns an adaptive quality profile for the main 3D game renderer.
     */
    static getGameQualityProfile() {
        const cores = navigator.hardwareConcurrency || 4;
        const memory = navigator.deviceMemory ?? 8;
        const isSmallViewport = typeof window !== "undefined" && window.innerWidth <= 768;
        const isMobileUA = typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
        const lowTier = isMobileUA || isSmallViewport || cores <= 4 || memory <= 4;

        return {
            tier: lowTier ? "adaptive-low" : "high",
            maxDpr: lowTier ? 1 : 1.25,
            minDpr: 0.85,
            antialias: !lowTier,
        };
    }

    /**
     * Returns an adaptive progressive quality profile for the homepage 3D cave.
     */
    static getCaveQualityProfile() {
        const cores = navigator.hardwareConcurrency || 4;
        const memory = navigator.deviceMemory ?? 8;
        const isSmallViewport = typeof window !== "undefined" && window.innerWidth <= 768;
        const isMobileUA = typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

        if (isMobileUA || isSmallViewport || cores <= 4 || memory <= 4) {
            return {
                tier: "adaptive-low",
                wireframeLods: [
                    [5, 12],
                    [10, 26],
                    [18, 60],
                    [30, 120],
                ],
                finalSegments: [44, 220],
                pebbleCount: 1200,
                stalactiteCount: 20,
                lodStepDelayMs: 220,
                maxDpr: 1,
            };
        }

        return {
            tier: "high",
            wireframeLods: [
                [5, 12],
                [10, 28],
                [20, 72],
                [38, 160],
            ],
            finalSegments: [66, 400],
            pebbleCount: 3000,
            stalactiteCount: 35,
            lodStepDelayMs: 220,
            maxDpr: 1,
        };
    }
}
