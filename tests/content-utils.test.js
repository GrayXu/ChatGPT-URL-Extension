const test = require("node:test");
const assert = require("node:assert/strict");

const {
  parseToolkitHash,
  flexiblePromptDetection,
  b64EncodeUnicode,
} = require("../scripts/content-utils.js");

test("parseToolkitHash: phind-style encoding decodes to expected prompt", () => {
  const hash = "autoSubmit=false&prompt=I%2BB+%3D+C%26D";
  const result = parseToolkitHash(hash, "?home=true");

  assert.equal(result.prompt, "I+B = C&D");
  assert.equal(result.autoSubmit, false);
  assert.equal(result.pasteImage, false);
  assert.equal(result.tool, "");
  assert.equal(result.modelIntent, "keep");
});

test("parseToolkitHash: encodeURI reserved-char fix when location.search is empty", () => {
  // This matches the comment test case in scripts/content.js:
  // https://claude.ai/#autoSubmit=true&prompt=I+B%20=%20C&D
  const hash = "autoSubmit=true&prompt=I+B%20=%20C&D";
  const result = parseToolkitHash(hash, "");

  assert.equal(result.prompt, "I+B = C&D");
  assert.equal(result.autoSubmit, true);
  assert.equal(result.modelIntent, "keep");
});

test("flexiblePromptDetection: normalizes CR and collapses excessive newlines", () => {
  const hash = "autoSubmit=1&prompt=%20%20hi%0D%0A%0A%0Athere";
  const prompt = flexiblePromptDetection(hash, "?q=1");
  assert.equal(prompt, "hi\n\nthere");
});

test("parseToolkitHash: decodes Base64Unicode prompt after URI decoding", () => {
  // `isBase64Unicode` in the extension only considers strings with length >= 32.
  const original = "Hello 世界! ".repeat(10).trim();
  const base64 = b64EncodeUnicode(original);
  const hash = `autoSubmit=1&prompt=${encodeURIComponent(base64)}`;

  const result = parseToolkitHash(hash, "?x=1");
  assert.equal(result.prompt, original);
  assert.equal(result.autoSubmit, true);
  assert.equal(result.modelIntent, "keep");
});

test("parseToolkitHash: extendedthink=1 has highest priority", () => {
  const result = parseToolkitHash("think=1&extendedthink=1", "?x=1");
  assert.equal(result.think, true);
  assert.equal(result.extendedThink, true);
  assert.equal(result.modelIntent, "thinking_extended");
});

test("parseToolkitHash: think=1 forces thinking default", () => {
  const result = parseToolkitHash("think=1", "?x=1");
  assert.equal(result.think, true);
  assert.equal(result.extendedThink, false);
  assert.equal(result.modelIntent, "thinking_default");
});

test("parseToolkitHash: explicit think/extendedthink but both disabled forces instant", () => {
  const result = parseToolkitHash("think=0&extendedthink=0", "?x=1");
  assert.equal(result.thinkSpecified, true);
  assert.equal(result.extendedThinkSpecified, true);
  assert.equal(result.think, false);
  assert.equal(result.extendedThink, false);
  assert.equal(result.modelIntent, "instant");
});

test("parseToolkitHash: one explicit disabled param still forces instant", () => {
  const result = parseToolkitHash("think=false", "?x=1");
  assert.equal(result.thinkSpecified, true);
  assert.equal(result.extendedThinkSpecified, false);
  assert.equal(result.modelIntent, "instant");
});

test("parseToolkitHash: extendedthink=0 alone keeps default model", () => {
  const result = parseToolkitHash("extendedthink=0", "?x=1");
  assert.equal(result.thinkSpecified, false);
  assert.equal(result.extendedThinkSpecified, true);
  assert.equal(result.modelIntent, "keep");
});

test("parseToolkitHash: think=0 and extendedthink=1 uses extended", () => {
  const result = parseToolkitHash("think=0&extendedthink=1", "?x=1");
  assert.equal(result.think, false);
  assert.equal(result.extendedThink, true);
  assert.equal(result.modelIntent, "thinking_extended");
});

test("parseToolkitHash: debugModel=1 enables verbose model logs", () => {
  const result = parseToolkitHash("debugModel=1", "?x=1");
  assert.equal(result.debugModelSpecified, true);
  assert.equal(result.debugModel, true);
});

test("parseToolkitHash: prompt should not include trailing known params", () => {
  const result = parseToolkitHash(
    "prompt=%E4%BD%A0%E5%A5%BD&autoSubmit=1&extendedthink=1&debugModel=1",
    "?x=1"
  );
  assert.equal(result.prompt, "你好");
  assert.equal(result.autoSubmit, true);
  assert.equal(result.modelIntent, "thinking_extended");
});

test("flexiblePromptDetection: keeps split encodeURI segment before known key", () => {
  const hash = "prompt=I+B%20=%20C&D&autoSubmit=true";
  const result = parseToolkitHash(hash, "");
  assert.equal(result.prompt, "I+B = C&D");
  assert.equal(result.autoSubmit, true);
});
