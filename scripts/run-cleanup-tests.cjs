const assert = require("assert/strict");
const fs = require("fs");
const Module = require("module");
const path = require("path");
const ts = require("typescript");

const sourcePath = path.join(__dirname, "..", "src", "shared", "textCleanup.ts");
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

const { cleanupTranscript, sanitizeGlossary } = mod.exports;

assert.equal(
  cleanupTranscript("tipo tipo vamos vamos revisar a API", {
    mode: "light",
    autoPunctuation: true,
    glossary: [],
  }),
  "Vamos revisar a API."
);

assert.equal(
  cleanupTranscript("abre o grop agora", {
    mode: "light",
    autoPunctuation: true,
    glossary: [{ from: "grop", to: "Groq" }],
  }),
  "Abre o Groq agora."
);

assert.equal(
  cleanupTranscript("API API deve preservar JSON", {
    mode: "light",
    autoPunctuation: true,
    glossary: [],
  }),
  "API deve preservar JSON."
);

assert.equal(
  cleanupTranscript("tipo grok", {
    mode: "off",
    autoPunctuation: true,
    glossary: [{ from: "grok", to: "Groq" }],
  }),
  "Tipo grok."
);

assert.deepEqual(
  sanitizeGlossary([
    { from: " grok ", to: " Groq " },
    { from: "grok", to: "Groq API" },
    { from: "", to: "ignored" },
  ]),
  [{ from: "grok", to: "Groq" }]
);

console.log("cleanup tests passed");
