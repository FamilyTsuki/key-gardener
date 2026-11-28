const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const textModerator = require("../backend/src/utils/textModerator");

describe("TextModerator", () => {
    let originalOpenAiKey;

    beforeEach(() => {
        originalOpenAiKey = process.env.OPENAI_API_KEY;
        delete process.env.OPENAI_API_KEY;
    });

    afterEach(() => {
        if (originalOpenAiKey !== undefined) {
            process.env.OPENAI_API_KEY = originalOpenAiKey;
        } else {
            delete process.env.OPENAI_API_KEY;
        }
    });

    it("normalizes accents, leetspeak, and repeated characters in squashText", () => {
        assert.equal(textModerator.squashText("M3rdé!!!"), "merde");
        assert.equal(textModerator.squashText("B0nj0urrr"), "bonjour");
        assert.equal(textModerator.squashText(""), "");
    });

    it("detects braille and repeated symbol ASCII art spam", () => {
        assert.equal(textModerator.checkAsciiArt("⠁⠂⠃⠄⠅⠆⠇⠈"), true);
        assert.equal(textModerator.checkAsciiArt("======="), true);
        assert.equal(textModerator.checkAsciiArt("Great typing run! 110 WPM."), false);
    });

    it("blocks local profanity and obfuscated variants without external API", async () => {
        assert.equal(await textModerator.hasInappropriateContent("m3rde alors"), true);
        assert.equal(await textModerator.hasInappropriateContent("GG well played!"), false);
        assert.equal(await textModerator.hasInappropriateContent(""), false);
    });
});
