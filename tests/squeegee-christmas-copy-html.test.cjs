const test = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {renderBulkCampaignEmail} = require("../netlify/functions/lib/christmasCampaignEmail.js");

const script = readFileSync(path.join(__dirname, "../public/christmas-sqg-batch-upload.mjs"), "utf8");
const html = renderBulkCampaignEmail("a".repeat(64));

function setup(clipboard) {
  const button = {
    hidden: true,
    addEventListener(event, handler) {
      assert.equal(event, "click");
      this.click = handler;
    }
  };
  const field = {
    value: html,
    focus() { this.focused = true; },
    select() { this.selected = true; },
    setSelectionRange(start, end) { this.range = [start, end]; }
  };
  const status = {textContent: ""};
  const elements = {"copy-bulk-html": button, "bulk-email-html": field, "bulk-copy-status": status};
  const document = {getElementById: id => elements[id] || null};
  vm.runInNewContext(script, {document, navigator: {clipboard}});
  return {button, field, status};
}

test("Copy HTML copies the entire prepared Squeegee template only on click", async () => {
  const writes = [];
  const {button, field, status} = setup({writeText: async text => writes.push(text)});
  assert.equal(button.hidden, false);
  assert.deepEqual(writes, []);
  await button.click();
  assert.deepEqual(writes, [html]);
  assert.equal(field.value, html);
  assert.match(status.textContent, /HTML copied/i);
});

test("blocked or unavailable clipboard selects the complete HTML for manual copying", async () => {
  for (const clipboard of [undefined, {writeText: async () => { throw Error("denied"); }}]) {
    const {button, field, status} = setup(clipboard);
    await button.click();
    assert.equal(field.focused, true);
    assert.deepEqual(field.range, [0, html.length]);
    assert.match(status.textContent, /select.*copy/i);
    assert.doesNotMatch(status.textContent, /copied/i);
  }
});
