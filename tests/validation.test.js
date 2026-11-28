const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { validatePassword } = require("../backend/src/utils/validation");

describe("validatePassword", () => {
    it("accepts passwords with >= 8 chars, a digit, and a special character", () => {
        assert.equal(validatePassword("SecurePass1!"), true);
        assert.equal(validatePassword("abcd123$"), true);
    });

    it("rejects passwords shorter than 8 characters", () => {
        assert.equal(validatePassword("Ab1!xyz"), false);
        assert.equal(validatePassword(""), false);
    });

    it("rejects passwords without digits", () => {
        assert.equal(validatePassword("StrongPass!"), false);
    });

    it("rejects passwords without special characters", () => {
        assert.equal(validatePassword("StrongPass123"), false);
    });
});
