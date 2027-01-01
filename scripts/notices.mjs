// Run with Bun from the repository root after installing the frozen web lockfile.
// Include platform-specific modules even when generating the file on Linux.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const read = file => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const go = (...args) => execFileSync("go", args, { encoding: "utf8" }).trim();
const notices = new Map();

function collect(label, directory) {
  if (!directory) throw Error("Missing sources for " + label);
  const files = readdirSync(directory, { withFileTypes: true })
    .filter(file => file.isFile() && /^(?:apache-)?(?:licen[cs]e|copying|notice|patents|third.party)(?:[._-]|$)/i.test(file.name))
    .map(file => file.name).sort();
  if (!files.some(name => /licen[cs]e|copying/i.test(name))) throw Error("Missing license for " + label);
  for (const file of files) {
    const body = read(join(directory, file)).trim().replace(/[ \t]+$/gm, "");
    if (!body) throw Error("Empty notice for " + label);
    if (!notices.has(body)) notices.set(body, new Set());
    notices.get(body).add(label + " / " + file);
  }
}

collect("Go runtime and standard library", go("env", "GOROOT"));
const manifest = JSON.parse(go("mod", "edit", "-json"));
if (manifest.Replace?.length) throw Error("Review replacement module attribution before shipping");
const modules = manifest.Require.map(m => m.Path);
const rows = go("list", "-m", "-f", "{{.Path}}@{{.Version}}\t{{.Dir}}", ...modules);
for (const row of rows.split("\n")) collect(...row.split("\t"));

const visited = new Set();
function visit(name, from) {
  let root = from;
  while (!existsSync(join(root, "node_modules", name, "package.json"))) {
    if (root === dirname(root)) throw Error("Missing web package " + name);
    root = dirname(root);
  }
  const dir = realpathSync(join(root, "node_modules", name));
  if (visited.has(dir)) return;
  visited.add(dir);
  const pkg = JSON.parse(read(join(dir, "package.json")));
  if (!["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0"].includes(pkg.license)) {
    throw Error("Review the web license for " + pkg.name + " (" + pkg.license + ")");
  }
  collect(pkg.name + "@" + pkg.version, dir);
  for (const child of Object.keys(pkg.dependencies ?? {})) visit(child, dir);
}

const web = JSON.parse(read("web/package.json"));
for (const name of [...Object.keys(web.dependencies), "tailwindcss", "vite"]) visit(name, resolve("web"));

const sections = [...notices].map(([body, names]) => [...names].sort().join("\n") + "\n\n" + body);
const output = "PlanMaxx third-party notices\n\n" +
  "Includes Go modules, web dependencies and build helpers. Some entries apply only to specific targets.\n\n" +
  sections.sort().join("\n\n" + "-".repeat(72) + "\n\n") + "\n";
const file = "internal/cli/THIRD_PARTY_NOTICES.txt";
if (process.argv.includes("--check")) {
  if (read(file) !== output) throw Error("Dependency notices changed. Run bun scripts/notices.mjs and review the diff.");
} else {
  writeFileSync(file, output);
}
