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
}
