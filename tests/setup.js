const fs = require("fs");
const path = require("path");

// Minimal jQuery stub
const jqStub = () => ({
  append: () => jqStub(),
  hide: () => jqStub(),
  show: () => jqStub(),
  addClass: () => jqStub(),
  removeClass: () => jqStub(),
  toggleClass: () => jqStub(),
  prop: () => jqStub(),
  val: () => jqStub(),
  trigger: () => jqStub(),
  remove: () => jqStub(),
  length: 0,
});
global.$ = jqStub;
global.$I = (key) => key;
global.LCstorage = {};

// Setting game.bld to null makes the auto-init guard (`if (game && game.bld)`)
// fail, so the script falls into the dojo.subscribe branch instead of calling
// new SK() with an incomplete stub.
global.dojo = { subscribe: () => {} };
global.game = { bld: null };

// (0, eval) is indirect eval — puts `var SK` in global scope.
const src = fs.readFileSync(
  path.join(__dirname, "..", "ScriptKitties.js"),
  "utf8"
);
(0, eval)(src);
