"use strict";

const fs = require("fs");

const meta = fs.readFileSync("autoload.user.js", "utf8")
  .split("\n")
  .filter((line) => line.startsWith("//"))
  .join("\n");

const src = fs.readFileSync("ScriptKitties.js", "utf8");

const out = `${meta}
window.addEventListener("load", function() {
    var script = document.createElement('script');
    script.id = 'SK_origin';
    script.textContent = ${JSON.stringify(src)};
    document.body.appendChild(script);
}, false);
`;

fs.writeFileSync("ScriptKitties.user.js", out);
console.log("Built ScriptKitties.user.js");
