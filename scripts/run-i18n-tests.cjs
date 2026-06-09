const assert = require("assert/strict");
const fs = require("fs");
const Module = require("module");
const path = require("path");
const ts = require("typescript");

const sourcePath = path.join(__dirname, "..", "src", "shared", "i18n.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const mod = new Module(sourcePath, module);
mod.filename = sourcePath;
mod.paths = Module._nodeModulePaths(path.dirname(sourcePath));
mod._compile(output, sourcePath);

const { detectSupportedLocale, resolveUiLocale, translate } = mod.exports;

assert.equal(detectSupportedLocale("pt-BR"), "pt-BR");
assert.equal(detectSupportedLocale("pt-PT"), "pt-BR");
assert.equal(detectSupportedLocale("es-MX"), "es");
assert.equal(detectSupportedLocale("fr-FR"), "en");
assert.equal(resolveUiLocale("system", "pt-BR"), "pt-BR");
assert.equal(resolveUiLocale("es", "pt-BR"), "es");
assert.equal(translate("pt-BR", "settings"), "Configurações");
assert.equal(
  translate("en", "shortcutRegistrationFailed", {
    shortcut: "Control+Space",
  }),
  'Failed to register "Control+Space"'
);

console.log("i18n tests passed");
