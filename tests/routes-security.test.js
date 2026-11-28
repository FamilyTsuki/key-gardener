const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");

const User = require("../backend/src/models/User");
const adminRoutes = require("../backend/src/routes/admin.routes");
const postsRoutes = require("../backend/src/routes/posts.routes");
const levelsRoutes = require("../backend/src/routes/levels.routes");
const savesRoutes = require("../backend/src/routes/saves.routes");

describe("Route authorization and route consistency", () => {
    let server;
    let baseUrl;
    const originalFindById = User.findById;
    const originalJwtSecret = process.env.JWT_SECRET;

    before(async () => {
        const app = express();
        app.use(express.json());
        app.use(cookieParser());
        app.use("/api/admin", adminRoutes);
        app.use("/api/posts", postsRoutes);
        app.use("/api/levels", levelsRoutes);
        app.use("/api/saves", savesRoutes);

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    beforeEach(() => {
        process.env.JWT_SECRET = "test-route-secret";
    });

    afterEach(() => {
        User.findById = originalFindById;
        if (originalJwtSecret !== undefined) {
            process.env.JWT_SECRET = originalJwtSecret;
        } else {
            delete process.env.JWT_SECRET;
        }
    });

    it("protects GET /api/admin/entities against unauthenticated and non-admin callers", async () => {
        const unauthRes = await fetch(`${baseUrl}/api/admin/entities`);
        assert.equal(unauthRes.status, 401);

        const userToken = jwt.sign({ id: 2 }, process.env.JWT_SECRET);
        User.findById = async () => ({ id: 2, is_admin: false });
        const userRes = await fetch(`${baseUrl}/api/admin/entities`, {
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(userRes.status, 403);

        const adminToken = jwt.sign({ id: 1 }, process.env.JWT_SECRET);
        User.findById = async () => ({ id: 1, is_admin: true });
        const adminRes = await fetch(`${baseUrl}/api/admin/entities`, {
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(adminRes.status, 200);
        const body = await adminRes.json();
        assert.ok(Array.isArray(body.phases));
        assert.ok(Array.isArray(body.events));
        assert.ok(Array.isArray(body.enemies));
    });

    it("protects admin post moderation routes with requireAdmin", async () => {
        const userToken = jwt.sign({ id: 2 }, process.env.JWT_SECRET);
        User.findById = async () => ({ id: 2, is_admin: false });

        const reportedRes = await fetch(`${baseUrl}/api/posts/admin/reported`, {
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(reportedRes.status, 403);

        const approveRes = await fetch(`${baseUrl}/api/posts/admin/1/approve`, {
            method: "POST",
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(approveRes.status, 403);
    });

    it("protects level mutation routes and validates save slots", async () => {
        const userToken = jwt.sign({ id: 2 }, process.env.JWT_SECRET);
        User.findById = async () => ({ id: 2, is_admin: false });

        const putLevelRes = await fetch(`${baseUrl}/api/levels/1`, {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${userToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ phase_type: "world", options: {} }),
        });
        assert.equal(putLevelRes.status, 403);

        const badSlotRes = await fetch(`${baseUrl}/api/saves/99`, {
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(badSlotRes.status, 400);
    });

    it("keeps /support consistent across frontend Router.js and backend server.js", () => {
        const routerSrc = fs.readFileSync(
            path.join(__dirname, "../frontend/src/core/Router.js"),
            "utf8"
        );
        const serverSrc = fs.readFileSync(
            path.join(__dirname, "../backend/server.js"),
            "utf8"
        );

        assert.match(routerSrc, /path:\s*"\/support"/);
        assert.match(serverSrc, /path:\s*"\/support"/);
        assert.match(serverSrc, /"\/support":\s*\{/);
        assert.doesNotMatch(serverSrc, /boykisser\.gif/);
        assert.match(serverSrc, /toSeoSafeGameName/);
        // Ensure raw GAME_NAME replacement runs before injecting SEO title/meta tags
        assert.ok(
            serverSrc.indexOf('.replaceAll("Key Gardener", gameName)') < serverSrc.indexOf('.replace(/<title>.*<\\/title>/'),
            "Expected window.GAME_NAME replacement before <title> injection"
        );
    });
});
