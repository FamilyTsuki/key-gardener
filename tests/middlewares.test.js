const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const User = require("../backend/src/models/User");
const verifyToken = require("../backend/src/middlewares/auth.middleware");
const requireAdmin = require("../backend/src/middlewares/admin.middleware");
const errorHandler = require("../backend/src/middlewares/error.middleware");

function createMockRes() {
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
    return res;
}

describe("Backend middlewares", () => {
    const originalFindById = User.findById;
    const originalJwtSecret = process.env.JWT_SECRET;
    const originalNodeEnv = process.env.NODE_ENV;

    beforeEach(() => {
        process.env.JWT_SECRET = "test-secret-key-for-unit-tests";
    });

    afterEach(() => {
        User.findById = originalFindById;
        if (originalJwtSecret !== undefined) {
            process.env.JWT_SECRET = originalJwtSecret;
        } else {
            delete process.env.JWT_SECRET;
        }
        if (originalNodeEnv !== undefined) {
            process.env.NODE_ENV = originalNodeEnv;
        } else {
            delete process.env.NODE_ENV;
        }
    });

    describe("errorHandler", () => {
        it("returns 400 on URIError", () => {
            const res = createMockRes();
            errorHandler(new URIError("bad uri"), {}, res, () => {});
            assert.equal(res.statusCode, 400);
            assert.deepEqual(res.body, { success: false, message: "Failed to decode URI" });
        });

        it("omits stack trace outside development", () => {
            process.env.NODE_ENV = "production";
            const res = createMockRes();
            const originalError = console.error;
            console.error = () => {};
            try {
                errorHandler(new Error("Boom"), {}, res, () => {});
            } finally {
                console.error = originalError;
            }
            assert.equal(res.statusCode, 500);
            assert.equal(res.body.success, false);
            assert.equal(res.body.message, "Boom");
            assert.equal("stack" in res.body, false);
        });
    });

    describe("verifyToken", () => {
        it("rejects missing token with 403 even if cookies object is absent", async () => {
            const res = createMockRes();
            let nextCalled = false;
            await verifyToken({ headers: {} }, res, () => {
                nextCalled = true;
            });
            assert.equal(nextCalled, false);
            assert.equal(res.statusCode, 403);
        });

        it("authenticates valid cookie token and attaches req.user", async () => {
            const token = jwt.sign({ id: 42 }, process.env.JWT_SECRET);
            User.findById = async (id) => (id === 42 ? { id: 42, username: "alice", is_admin: false } : null);

            const req = { cookies: { jwt: token }, headers: {} };
            const res = createMockRes();
            await new Promise((resolve) => {
                verifyToken(req, res, resolve);
            });
            assert.equal(req.user.id, 42);
            assert.equal(req.user.username, "alice");
        });

        it("optional middleware leaves req.user null when no token is provided", async () => {
            const req = { headers: {} };
            const res = createMockRes();
            let nextCalled = false;
            await verifyToken.optional(req, res, () => {
                nextCalled = true;
            });
            assert.equal(nextCalled, true);
            assert.equal(req.user, null);
        });
    });

    describe("requireAdmin", () => {
        it("returns 401 when no token is provided", async () => {
            const res = createMockRes();
            let nextCalled = false;
            await requireAdmin({ headers: {} }, res, () => {
                nextCalled = true;
            });
            assert.equal(nextCalled, false);
            assert.equal(res.statusCode, 401);
        });

        it("returns 403 for authenticated non-admin users", async () => {
            const token = jwt.sign({ id: 7 }, process.env.JWT_SECRET);
            User.findById = async () => ({ id: 7, is_admin: false });

            const req = { headers: { authorization: `Bearer ${token}` } };
            const res = createMockRes();
            let nextCalled = false;
            await requireAdmin(req, res, () => {
                nextCalled = true;
            });
            assert.equal(nextCalled, false);
            assert.equal(res.statusCode, 403);
        });

        it("calls next() for authenticated admin users", async () => {
            const token = jwt.sign({ id: 1 }, process.env.JWT_SECRET);
            User.findById = async () => ({ id: 1, is_admin: true });

            const req = { headers: { authorization: `Bearer ${token}` } };
            const res = createMockRes();
            let nextCalled = false;
            await requireAdmin(req, res, () => {
                nextCalled = true;
            });
            assert.equal(nextCalled, true);
            assert.equal(req.user.is_admin, true);
        });
    });
});
