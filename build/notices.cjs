// Writes the licenses of the Rust crates inside VoxTidy.exe: node build/notices.cjs <file>
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const cargo = (...args) =>
  execFileSync("cargo", [...args, "--manifest-path", path.join(__dirname, "../src-tauri/Cargo.toml")], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });

const target = ["--target", "x86_64-pc-windows-msvc"];
const used = new Set(
  cargo("tree", "-e", "normal", "--prefix", "none", "-f", "{p}", ...target)
    .split("\n")
    .map((line) => line.split(" ").slice(0, 2).join(" ")),
);
const packages = JSON.parse(cargo("metadata", "--format-version", "1", "--filter-platform", target[1])).packages
  .filter((p) => p.source && used.has(`${p.name} v${p.version}`))
  .sort((a, b) => a.name.localeCompare(b.name));

// Many crates share the same text, so each one is written once.
const texts = new Map();
for (const p of packages) {
  const folder = path.dirname(p.manifest_path);
  const files = fs.readdirSync(folder).filter((f) => /^(licen[sc]e|copying|notice|unlicense)/i.test(f));
  const found = files
    .map((f) => path.join(folder, f))
    .filter((f) => fs.statSync(f).isFile())
    .map((f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n").trim());
  if (!found.length) found.push(`License: ${p.license}. Source: ${p.repository}`);
  for (const text of found) texts.set(text, [...(texts.get(text) ?? []), `${p.name} ${p.version}`]);
}

const line = "=".repeat(80);
const sections = [...texts].map(([text, names]) => `${line}\n${names.join(", ")}\n${line}\n\n${text}\n`);
fs.writeFileSync(
  process.argv[2],
  `VoxTidy includes the open source components below.\n\n${sections.join("\n")}`,
);
console.log(`${packages.length} crates, ${texts.size} license texts`);
