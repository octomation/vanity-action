#!/usr/bin/env node

// scripts/command.mjs
import { readFileSync as readFileSync6, writeFileSync as writeFileSync5 } from "node:fs";
import { resolve as resolve3 } from "node:path";

// scripts/bytes.mjs
import { readdirSync as readdirSync2, readFileSync, statSync } from "node:fs";
import { join as join4, relative, sep } from "node:path";

// scripts/go.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
var UsageError = class extends Error {
};
var RefusedError = class extends Error {
};
var HELPER = fileURLToPath(new URL("../scripts/packages.go", import.meta.url));
function goEnv(modules = "on", base = process.env) {
  const env = { ...base };
  delete env.GOOS;
  delete env.GOARCH;
  delete env.GOPATH;
  return {
    ...env,
    GOWORK: "off",
    GOENV: "off",
    GOFLAGS: "",
    GOTOOLCHAIN: "local",
    GOPROXY: "off",
    GOPRIVATE: "",
    GONOSUMDB: "",
    GONOPROXY: "",
    GOINSECURE: "",
    GO111MODULE: modules,
    CGO_ENABLED: "0"
  };
}
var gitEnv = (base = process.env) => ({ ...base, GIT_LFS_SKIP_SMUDGE: "1", GIT_TERMINAL_PROMPT: "0" });
function exec(file2, args2, options) {
  try {
    return execFileSync(file2, args2, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20, ...options });
  } catch (err) {
    if (err.code === "ENOENT") throw new UsageError(`${file2} is not on PATH; set it up before the action`);
    const detail = (err.stderr || err.message || "").toString().trim();
    throw new RefusedError(`${file2} ${args2.join(" ")}: ${detail}`);
  }
}
var git = (cwd, args2, env) => exec("git", args2, { cwd, env: gitEnv(env) }).trim();
function requireTools() {
  exec("git", ["--version"], {});
  exec("go", ["version"], { env: goEnv() });
}
function checkoutRoot(dir) {
  let top;
  try {
    top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: gitEnv() }).trim();
  } catch (err) {
    if (err.code === "ENOENT") throw new UsageError("git is not on PATH; set it up before the action");
    return null;
  }
  if (realpathSync(top) !== realpathSync(dir)) {
    throw new RefusedError(`${dir} is not the root of its repository ${top}: only a module with go.mod at the repository root can be published`);
  }
  return top;
}
function materialize(repo, commit) {
  const base = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "vanity-action-"));
  const tree = join(base, "tree");
  try {
    mkdirSync(tree);
    const listing = exec("git", ["ls-tree", "-r", "-z", "--full-tree", commit], { cwd: repo, env: gitEnv() });
    const files = [];
    for (const record of listing.split("\0")) {
      if (!record) continue;
      const tab = record.indexOf("	");
      const [mode, type, sha] = record.slice(0, tab).split(" ");
      const path2 = record.slice(tab + 1);
      if (type !== "blob" || mode !== "100644" && mode !== "100755") continue;
      const name = path2.slice(path2.lastIndexOf("/") + 1);
      if (!name.endsWith(".go") && name !== "go.mod") continue;
      if (path2.startsWith("/") || path2.split("/").some((p) => p === "" || p === "." || p === ".." || p === ".git")) continue;
      files.push({ path: path2, sha });
    }
    if (files.length) {
      const res = spawnSync("git", ["cat-file", "--batch"], {
        cwd: repo,
        env: gitEnv(),
        input: files.map((f) => f.sha).join("\n") + "\n",
        maxBuffer: 1 << 30
      });
      if (res.error) throw res.error.code === "ENOENT" ? new UsageError("git is not on PATH; set it up before the action") : res.error;
      if (res.status !== 0) throw new RefusedError(`git cat-file --batch: ${res.stderr.toString().trim()}`);
      const out = res.stdout;
      let at = 0;
      for (const f of files) {
        const nl = out.indexOf(10, at);
        const header = out.subarray(at, nl).toString();
        const [sha, type, size] = header.split(" ");
        if (sha !== f.sha || type !== "blob") throw new RefusedError(`git cat-file: unexpected ${header} for ${f.path}`);
        const body = out.subarray(nl + 1, nl + 1 + Number(size));
        at = nl + 1 + Number(size) + 1;
        const dest = join(tree, ...f.path.split("/"));
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, body);
      }
    }
  } catch (err) {
    rmSync(base, { recursive: true, force: true });
    throw err;
  }
  return { dir: tree, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}
function modulePath(dir) {
  if (!existsSync(join(dir, "go.mod"))) {
    throw new RefusedError("no go.mod at the repository root: only a module with go.mod at the repository root can be published");
  }
  const out = exec("go", ["mod", "edit", "-json"], { cwd: dir, env: goEnv() });
  const path2 = JSON.parse(out)?.Module?.Path;
  if (!path2) throw new RefusedError("go.mod declares no module path");
  return path2;
}
var HELPER_GO = [1, 17];
function goVersion(line) {
  const m = /^go version go(\d+)\.(\d+)/.exec(line.trim());
  return m ? [Number(m[1]), Number(m[2])] : null;
}
var helperGoChecked = /* @__PURE__ */ new Set();
function requireHelperGo(env = process.env) {
  const key = env.PATH ?? env.Path ?? "";
  if (helperGoChecked.has(key)) return;
  const line = exec("go", ["version"], { env: goEnv("off", env) });
  const v = goVersion(line);
  if (v && (v[0] < HELPER_GO[0] || v[0] === HELPER_GO[0] && v[1] < HELPER_GO[1])) {
    const have = /go\d+\.\d+(\.\d+)?\S*/.exec(line.trim().replace(/^go version /, ""))[0];
    throw new UsageError(`${have} is older than Go ${HELPER_GO.join(".")}, which the packages helper needs: set up a newer Go before the action, such as actions/setup-go with go-version: stable`);
  }
  helperGoChecked.add(key);
}
function listPackages(dir, { onlyMain = false } = {}) {
  requireHelperGo();
  const cwd = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "vanity-action-go-"));
  try {
    const out = exec("go", ["run", HELPER, ...onlyMain ? ["-main"] : [], dir], { cwd, env: goEnv("off") });
    if (onlyMain) return out === "" ? [] : out.slice(0, -1).split("\n");
    return out.split("\n").filter((line, i) => line !== "" || i === 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
var listMainPackages = (dir) => listPackages(dir, { onlyMain: true });

// scripts/entry.mjs
var SCHEMA = 1;
var MODULES = "modules";
var KEYS = ["schema", "name", "module", "repository", "branch", "visibility", "scope", "packages", "topics", "version", "commit"];
var MAX_PACKAGES = 5e3;
var MAX_TOPICS = 20;
var NAME = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
var MAX_NAME = 64;
var isName = (name) => typeof name === "string" && name.length <= MAX_NAME && NAME.test(name);
var MODULE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(\/[a-z0-9]([a-z0-9._-]*[a-z0-9])?)*$/;
var REPOSITORY = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
var BRANCH = /^[A-Za-z0-9._/-]+$/;
var PACKAGE = /^(\/[A-Za-z0-9._~+-]+)+$/;
var TOPIC = /^[a-z0-9][a-z0-9-]{0,49}$/;
var COMMIT = /^[0-9a-f]{40}$/;
var STABLE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
var SEMVER = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;
function format(entry) {
  const ordered = {};
  for (const k of KEYS) ordered[k] = entry[k];
  return JSON.stringify(ordered, null, 2) + "\n";
}
var entryPath = (module) => `${MODULES}/${module}.json`;
var byteSort = (list) => [...list].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
function parseVersion(v) {
  const m = SEMVER.exec(String(v));
  if (!m) return null;
  return { major: BigInt(m[1]), minor: BigInt(m[2]), patch: BigInt(m[3]), pre: m[4] ? m[4].split(".") : [] };
}
var isStable = (v) => STABLE.test(String(v));
function compareStable(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (const k of ["major", "minor", "patch"]) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  return 0;
}
function majorProblem(module, version) {
  const v = parseVersion(version);
  const bad = suffixProblem(module);
  if (bad) return bad;
  const m = /\/v([0-9.]+)$/.exec(module);
  if (m) {
    const n = BigInt(m[1]);
    if (v.major !== n) return `${version} does not match the major version suffix of ${module}; a ${module} release is v${n}.x.y`;
    return null;
  }
  if (v.major > 1n) {
    return `${version} is major version ${v.major}, but ${module} has no /v${v.major} suffix: Go requires the module path ${module}/v${v.major} for it`;
  }
  return null;
}
function suffixProblem(module) {
  const m = /\/v([0-9.]+)$/.exec(module);
  if (m && (!/^[1-9]\d*$/.test(m[1]) || BigInt(m[1]) < 2n)) return `${module}: a major version suffix must be /v2 or higher, digits only`;
  return null;
}
var isStr = (v) => typeof v === "string";
function segmentsOK(p) {
  return p.slice(1).split("/").every((s) => s !== "." && s !== ".." && s !== "testdata" && s !== "vendor" && !s.startsWith(".") && !s.startsWith("_"));
}
function checkEntry(e, path2) {
  const at = path2 || "entry";
  if (!e || typeof e !== "object" || Array.isArray(e)) return [`${at}: not an object`];
  const errors = [];
  const add = (msg) => errors.push(`${at}: ${msg}`);
  const keys = Object.keys(e);
  if (keys.length !== KEYS.length || keys.some((k, i) => k !== KEYS[i])) add(`keys must be exactly ${KEYS.join(", ")}, in this order`);
  if (e.schema !== SCHEMA) add(`schema must be ${SCHEMA}`);
  if (!isStr(e.name) || !NAME.test(e.name) || e.name.length > MAX_NAME) add(`name must be kebab-case segments (a-z, 0-9, -) joined by /, at most ${MAX_NAME} characters`);
  if (!isStr(e.module) || !MODULE.test(e.module) || e.module.includes("..")) add("module must be a Go module path: a host name with a dot, then lowercase path elements");
  else {
    if (path2 && path2 !== entryPath(e.module)) add(`module ${e.module} belongs at ${entryPath(e.module)}`);
    const bad = suffixProblem(e.module);
    if (bad) add(bad);
  }
  if (!isStr(e.repository) || !REPOSITORY.test(e.repository) || e.repository.endsWith(".git")) add("repository must be https://github.com/<owner>/<name>");
  if (!isStr(e.branch) || !BRANCH.test(e.branch) || e.branch.startsWith("-") || e.branch.startsWith("/") || e.branch.includes("..")) add("branch is not a valid branch name");
  if (!["public", "private", "internal"].includes(e.visibility)) add("visibility must be public, private or internal");
  if (!["all", "root"].includes(e.scope)) add("scope must be all or root");
  if (!Array.isArray(e.packages) || !e.packages.every(isStr)) {
    add("packages must be a list of strings");
  } else {
    const p = e.packages;
    if (p[0] !== "") add('packages must start with "" (the module root)');
    if (p.length > MAX_PACKAGES) add(`at most ${MAX_PACKAGES} packages`);
    if (new Set(p).size !== p.length) add("packages must be unique");
    if (JSON.stringify(byteSort(p)) !== JSON.stringify(p)) add("packages must be sorted");
    const bad = p.slice(1).filter((x) => !PACKAGE.test(x) || !segmentsOK(x));
    if (bad.length) add(`invalid packages: ${bad.slice(0, 5).join(", ")}`);
    if (e.scope === "root" && (p.length !== 1 || p[0] !== "")) add("scope root lists the root package only");
  }
  if (!Array.isArray(e.topics) || !e.topics.every(isStr)) {
    add("topics must be a list of strings");
  } else {
    const t = e.topics;
    if (t.length > MAX_TOPICS) add(`at most ${MAX_TOPICS} topics`);
    if (new Set(t).size !== t.length) add("topics must be unique");
    if (JSON.stringify(byteSort(t)) !== JSON.stringify(t)) add("topics must be sorted");
    const bad = t.filter((x) => !TOPIC.test(x));
    if (bad.length) add(`invalid topics: ${bad.join(", ")}`);
  }
  if (e.version !== null && !(isStr(e.version) && isStable(e.version))) add("version must be null or vX.Y.Z");
  else if (e.version !== null && isStr(e.module) && MODULE.test(e.module)) {
    const problem = majorProblem(e.module, e.version);
    if (problem) add(problem);
  }
  if (!isStr(e.commit) || !COMMIT.test(e.commit)) add("commit must be a full lowercase commit hash");
  return errors;
}
function parseEntry(bytes, path2) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString("utf8") : bytes;
  if (!/^[\x00-\x7f]*$/.test(text)) return { errors: [`${path2}: must be ASCII`] };
  let e;
  try {
    e = JSON.parse(text);
  } catch (err) {
    return { errors: [`${path2}: ${err.message}`] };
  }
  const errors = checkEntry(e, path2);
  if (!errors.length && format(e) !== text) errors.push(`${path2}: not in the canonical format (two-space JSON, keys in order, a final newline)`);
  return { entry: e, errors };
}
function rendered(e) {
  const pages = /* @__PURE__ */ new Set();
  for (let p of e.packages) {
    for (; ; ) {
      pages.add(e.module + p);
      if (!p) break;
      p = p.slice(0, p.lastIndexOf("/"));
    }
  }
  return pages;
}
function checkCatalog(files, host) {
  if (typeof host !== "string" || !MODULE.test(host) || host.includes("/")) throw new UsageError(`the host of the catalog ${JSON.stringify(host ?? null)} is not a host name`);
  const errors = [];
  const entries = [];
  for (const [path2, bytes] of files) {
    if (!path2.endsWith(".json")) {
      errors.push(`${path2}: only entries modules/<module path>.json belong under ${MODULES}/`);
      continue;
    }
    const { entry, errors: problems } = parseEntry(bytes, path2);
    errors.push(...problems);
    if (problems.length) continue;
    if (entry.module !== host && !entry.module.startsWith(`${host}/`)) errors.push(`${path2}: ${entry.module} is not a module of ${host}, the host of the site of the catalog`);
    else entries.push(entry);
  }
  if (!files.has(entryPath(host))) errors.push(`${entryPath(host)}: the root module is missing`);
  const owners = /* @__PURE__ */ new Map();
  for (const e of entries) {
    for (const p of e.packages) {
      const full = e.module + p;
      const other = owners.get(full);
      if (other) errors.push(`package ${full} is listed by both ${other} and ${e.module}`);
      else owners.set(full, e.module);
    }
  }
  for (const e of entries) {
    for (const page of [...rendered(e)].sort()) {
      const other = owners.get(page);
      if (other && other !== e.module) errors.push(`${e.module} renders ${page}, which ${other} publishes as a package`);
    }
  }
  const names2 = /* @__PURE__ */ new Map();
  for (const e of entries) {
    const other = names2.get(e.name);
    if (other) errors.push(`name ${e.name} is taken by both ${other} and ${e.module}`);
    else names2.set(e.name, e.module);
  }
  return errors;
}
function resolveScope(packages, visibility) {
  if (packages === "all" || packages === "root") return packages;
  if (packages === "auto") return visibility === "public" ? "all" : "root";
  throw new UsageError(`packages must be auto, all or root, not ${packages}`);
}
function checkName(name, repository) {
  if (!isName(name)) {
    throw new UsageError(
      `name ${JSON.stringify(name)} must be kebab-case segments (a-z, 0-9, -) joined by /, at most ${MAX_NAME} characters` + (repository ? `; the repository name ${repository} doesn't fit, set the name input` : "")
    );
  }
  return name;
}
function localModule(dir, { commit, scope, main = false }) {
  const root = checkoutRoot(dir);
  let tree;
  if (root) {
    const head = git(root, ["rev-parse", "--verify", `${commit || "HEAD"}^{commit}`]);
    if (commit && head !== commit) throw new UsageError(`commit ${commit} is not a full commit hash in ${root}`);
    commit = head;
    tree = materialize(root, commit);
  } else {
    if (!commit) throw new UsageError(`${dir} is not the root of a git checkout; pass --commit to list a plain directory`);
    tree = { dir, cleanup: () => {
    } };
  }
  try {
    const module = modulePath(tree.dir);
    const packages = scope === "root" ? [""] : normalizePackages(listPackages(tree.dir));
    return main ? { module, packages, commit, mains: listMainPackages(tree.dir) } : { module, packages, commit };
  } finally {
    tree.cleanup();
  }
}
function normalizePackages(list) {
  return byteSort(/* @__PURE__ */ new Set(["", ...list]));
}
function buildEntry({ name, module, repository, branch, visibility, scope, packages, topics, version = null, commit }) {
  const entry = {
    schema: SCHEMA,
    name,
    module,
    repository,
    branch,
    visibility,
    scope,
    packages,
    topics: byteSort(new Set(topics || [])),
    version,
    commit
  };
  const errors = checkEntry(entry);
  if (errors.length) throw new RefusedError(errors.join("; "));
  return entry;
}

// scripts/schema.mjs
import { mkdirSync as mkdirSync3, mkdtempSync as mkdtempSync3, rmSync as rmSync3, writeFileSync as writeFileSync3 } from "node:fs";
import { tmpdir as tmpdir3 } from "node:os";
import { join as join3 } from "node:path";

// node_modules/@octolab/hugs/record-core/cue.mjs
import { execFileSync as execFileSync2 } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync as mkdirSync2, mkdtempSync as mkdtempSync2, readdirSync, renameSync, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { dirname as dirname2, join as join2 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var CUE_VERSION = "v0.18.0";
var CUE_SHA256 = {
  "darwin-amd64": "d122cb6717bc6b80240882a3a85ae5d364e5483e57829c185d58214bd93206e9",
  "darwin-arm64": "9f8959a8a8bee82db08facd890b138f285c0b850b8b18125086761c0fded58a5",
  "linux-amd64": "6f763cc20c42174344fbead70737714d63a50c3fa7ec71179e67974c4f9c5f81",
  "linux-arm64": "20b99a70821f358413318d80c956d36214aa98f61307af19130d31c3490b8451"
};
var CueError = class extends Error {
};
function cuePlatform(platform = process.platform, arch = process.arch) {
  const os = { darwin: "darwin", linux: "linux" }[platform];
  const cpu = { x64: "amd64", arm64: "arm64" }[arch];
  return os && cpu ? `${os}-${cpu}` : null;
}
function onPath(env) {
  try {
    const out = execFileSync2("cue", ["version"], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.split("\n")[0].trim() === `cue version ${CUE_VERSION}` ? "cue" : null;
  } catch {
    return null;
  }
}
function trusted(path2, kind) {
  let st;
  try {
    st = lstatSync(path2);
  } catch {
    return false;
  }
  if (kind === "dir" ? !st.isDirectory() : !st.isFile()) return false;
  if (typeof process.getuid === "function" && st.uid !== process.getuid()) return false;
  return (st.mode & 18) === 0;
}
async function step(what, fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CueError) throw err;
    throw new CueError(`${what}: ${String(err.stderr || err.message).trim()}`);
  }
}
async function ensureCue({ env = process.env, fetcher = fetch, platform = process.platform, arch = process.arch } = {}) {
  if (env.CUE_BIN) return env.CUE_BIN;
  const local = onPath(env);
  if (local) return local;
  const p = cuePlatform(platform, arch);
  if (!p) throw new CueError(`cue ${CUE_VERSION} has no pinned build for ${platform}/${arch}; run the job on Linux or macOS`);
  const base = env.RUNNER_TEMP || tmpdir2();
  const cache = join2(base, `octolab-cue-${CUE_VERSION}-${p}`);
  const bin = join2(cache, "cue");
  try {
    mkdirSync2(cache, { recursive: true, mode: 448 });
  } catch {
  }
  const ours = trusted(cache, "dir");
  if (ours && trusted(bin, "file")) return bin;
  const [os, cpu] = p.split("-");
  const name = `cue_${CUE_VERSION}_${os}_${cpu}.tar.gz`;
  const res = await step(`downloading ${name}`, () => fetcher(`https://github.com/cue-lang/cue/releases/download/${CUE_VERSION}/${name}`, { signal: AbortSignal.timeout(12e4) }));
  if (!res.ok) throw new CueError(`downloading ${name}: ${res.status}`);
  const bytes = await step(`downloading ${name}`, async () => Buffer.from(await res.arrayBuffer()));
  const sum = createHash("sha256").update(bytes).digest("hex");
  if (sum !== CUE_SHA256[p]) throw new CueError(`${name}: sha256 ${sum} is not the pinned ${CUE_SHA256[p]}`);
  const own = await step(`unpacking ${name}`, () => mkdtempSync2(join2(ours ? cache : base, "octolab-cue-")));
  let keep = false;
  try {
    await step(`unpacking ${name}`, () => {
      const archive = join2(own, name);
      writeFileSync2(archive, bytes);
      execFileSync2("tar", ["-xzf", archive, "-C", own, "cue"], { stdio: ["ignore", "ignore", "pipe"] });
      rmSync2(archive, { force: true });
    });
    if (!ours) {
      keep = true;
      return join2(own, "cue");
    }
    await step(`caching ${name}`, () => renameSync(join2(own, "cue"), bin));
  } finally {
    if (!keep) rmSync2(own, { recursive: true, force: true });
  }
  return bin;
}
function cueVet(cue, args2, { cwd, maxBuffer = 64 << 20 } = {}) {
  try {
    execFileSync2(cue, ["vet", ...args2], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer });
    return [];
  } catch (err) {
    if (err.status === void 0 || err.status === null) throw new CueError(`running ${cue} vet: ${err.message}`);
    const text = `${err.stderr || ""}${err.stdout || ""}`.trim();
    return text ? text.split("\n") : [`cue vet exited with ${err.status}`];
  }
}
function schemaDirectory(caller = import.meta.url) {
  const url = true ? new URL("../schema/hugs/", caller) : new URL("../schema/", import.meta.url);
  return dirname2(fileURLToPath2(new URL("core.cue", url)));
}
function schemaFiles(directory2) {
  return readdirSync(directory2).filter((name) => name.endsWith(".cue")).sort().map((name) => join2(directory2, name));
}
function vetFiles(cue, definition, schemas, files, options) {
  if (files.length === 0) return [];
  const positional = [...schemas, ...files].map((file2) => file2.startsWith("-") ? `./${file2}` : file2);
  return cueVet(cue, ["-c", "-d", definition, ...positional], options);
}

// node_modules/@octolab/hugs/record-core/contract.mjs
var CONTRACT = 1;

// scripts/schema.mjs
var SCHEMA_DIR = schemaDirectory(import.meta.url);
var packageFiles = () => schemaFiles(SCHEMA_DIR);
var DEFINITIONS = [
  [/^catalog\/.+\/index\.json$/, "#VanityRecord"],
  [/^history\/.+\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/, "#VanityVersion"],
  [/^modules\/.+\.json$/, "#VanityEntry"],
  [/^revoked\/.+\.json$/, "#VanityRevoked"]
];
var definitionOf = (path2) => DEFINITIONS.find(([re]) => re.test(path2))?.[1] ?? null;
function vet(cue, bytes, definition) {
  return vetMany(cue, [["value.json", bytes]], definition);
}
function vetMany(cue, files, definition) {
  if (!files.length) return [];
  const dir = mkdtempSync3(join3(tmpdir3(), "vanity-vet-"));
  try {
    const listed = [];
    for (const [name, bytes] of files) {
      const file2 = join3(dir, ...name.split("/"));
      mkdirSync3(join3(file2, ".."), { recursive: true });
      writeFileSync3(file2, bytes);
      listed.push(file2);
    }
    return vetFiles(cue, definition, packageFiles(), listed.map((f) => `./${f.slice(dir.length + 1)}`), { cwd: dir }).map(
      (line) => line.replace(/(?:\.\.\/)+(?:[^\s:]*\/)?(?:schema\/hugs|@octolab\/hugs\/schema)\//g, "schema/hugs/").replaceAll(SCHEMA_DIR, "schema/hugs")
    );
  } finally {
    rmSync3(dir, { recursive: true, force: true });
  }
}
function vetCatalog(cue, files) {
  const out = [];
  for (const [, definition] of DEFINITIONS) {
    const group = [...files].filter(([p]) => definitionOf(p) === definition).sort((a, b) => a[0] < b[0] ? -1 : 1);
    out.push(...vetMany(cue, group, definition));
  }
  return out;
}

// scripts/card.mjs
var CARDS = "catalog";
var CARD_FILE = "index.json";
var PICTURE_FILE = "thumb.png";
var CARD_SCHEMA = CONTRACT;
var TYPE = "vanity";
var cardDir = (name) => `${CARDS}/${name}`;
var cardPath = (name) => `${cardDir(name)}/${CARD_FILE}`;
var picturePath = (name) => `${cardDir(name)}/${PICTURE_FILE}`;
var INSIDE = /^(\/[A-Za-z0-9._~+-]+)*$/;
function mainPackagesOf(module, dirs) {
  const kept = dirs.filter((d) => d === "" || /^\/cmd\/[A-Za-z0-9~+-][A-Za-z0-9._~+-]*$/.test(d)).filter((d) => !/^\/cmd\/(testdata|vendor)$/.test(d));
  return byteSort(new Set(kept.map((d) => `${module}${d}`)));
}
function packagesOf(module, paths) {
  if (typeof module !== "string" || !module) throw new UsageError(`module ${JSON.stringify(module ?? null)}: not a module path`);
  if (!Array.isArray(paths) || paths[0] !== "") throw new UsageError(`packages of ${module}: a list that starts with "", the module root`);
  return paths.map((p) => {
    if (typeof p !== "string" || !INSIDE.test(p) || p.split("/").some((s) => s === "." || s === "..")) {
      throw new UsageError(`package ${JSON.stringify(p ?? null)} of ${module}: not a path inside the module`);
    }
    return `${module}${p}`;
  });
}
function card({ core, profile, writtenBy, name, module, mainPackages, packages, neighbors = [] }) {
  return {
    schema: CARD_SCHEMA,
    type: TYPE,
    profile,
    repository_id: core.repository_id,
    repository: core.repository,
    tag: core.tag,
    sha: core.sha,
    published_at: core.published_at,
    slogan: core.slogan,
    links: { release: core.links.release },
    written_by: writtenBy,
    project: { name, ...core.project },
    neighbors,
    thumb: core.thumb,
    module,
    main_packages: mainPackages,
    packages: packagesOf(module, packages)
  };
}
function preview({ core, name, module, mainPackages, packages }) {
  return {
    repository_id: core.repository_id,
    repository: core.repository,
    project: { name, ...core.project },
    thumb: core.thumb,
    module,
    main_packages: mainPackages,
    packages: packagesOf(module, packages)
  };
}
var canonical = (value) => JSON.stringify(value, null, 2).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`) + "\n";

// scripts/history.mjs
var HISTORY = "history";
var HISTORY_SCHEMA = CONTRACT;
var historyPath = (name, tag) => `${HISTORY}/${name}/${tag}.json`;
function notesOf(neighbors) {
  const n = (neighbors || []).find((x) => x?.type === "changelog" && typeof x.notes === "string");
  return n ? { url: n.notes, slogan: n.slogan ?? null } : null;
}
function historyOf(card2, { listedAt = null } = {}) {
  return {
    schema: HISTORY_SCHEMA,
    type: TYPE,
    profile: card2.profile,
    repository_id: card2.repository_id,
    tag: card2.tag,
    sha: card2.sha,
    published_at: card2.published_at,
    listed_at: listedAt ?? null,
    slogan: card2.slogan,
    links: { release: card2.links.release },
    notes: notesOf(card2.neighbors),
    written_by: card2.written_by,
    module: card2.module,
    main_packages: card2.main_packages
  };
}
var utcSecond = (iso) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");

// scripts/ownership.mjs
var FILE = "ownership.yml";
var LABEL = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
var ID = /^[1-9][0-9]*$/;
var LINE = /^([^:\s"'{}]+): \{"([^"]*)": "([^"]*)"\}$/;
var EXPECTED = `expected <name>: {"<repository id>": "owner/repo"}`;
var MISSING = `${FILE} is missing; every showcase holds its names in it`;
var isId = (s) => ID.test(s) && Number.isSafeInteger(Number(s));
var before = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0;
var OwnershipError = class extends Error {
};
var byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function parseOwnership(text, { isName: isName2 = () => true } = {}) {
  const entries = /* @__PURE__ */ new Map();
  if (text === "") return { entries, problems: [] };
  const lines = text.split("\n");
  const tail = lines.pop();
  if (tail !== "") lines.push(null);
  let last = null;
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const m = lines[i] === null ? null : LINE.exec(lines[i]);
    if (!m || !isName2(m[1]) || !isId(m[2]) || !LABEL.test(m[3])) return { entries, problems: [`${FILE}:${n}: ${EXPECTED}`] };
    const [, name, id, label] = m;
    if (entries.has(name)) return { entries, problems: [`${FILE}:${n}: ${name} appears twice`] };
    if (last !== null && !before(last, name)) return { entries, problems: [`${FILE}:${n}: ${name} is out of order; lines are sorted by name`] };
    entries.set(name, { id, label, line: n });
    last = name;
  }
  return { entries, problems: [] };
}
function readOwnership(bytes, opts) {
  if (bytes === null || bytes === void 0) throw new OwnershipError(MISSING);
  const { entries, problems } = parseOwnership(Buffer.isBuffer(bytes) ? bytes.toString("utf8") : bytes, opts);
  if (problems.length) throw new OwnershipError(problems[0]);
  return entries;
}
var lineOf = (name, id, label) => `${name}: {${JSON.stringify(String(id))}: ${JSON.stringify(label)}}`;
function formatOwnership(entries) {
  const names2 = [...entries.keys()].sort(byBytes);
  return names2.map((n) => `${lineOf(n, entries.get(n).id, entries.get(n).label)}
`).join("");
}
var heldBy = (name, e) => `${name} is held by ${e.label} (repository ${e.id}) in ${FILE}; choose another name, or a maintainer moves the line`;
var noLine = (name) => `${name} has records but no line in ${FILE}`;
var notHolder = (path2, id, name, e) => `${path2}: repository ${id} does not hold ${name}; ${FILE} gives it to ${e.label} (${e.id})`;
function claim(entries, name, id, label) {
  const e = entries.get(name);
  if (e && e.id !== String(id)) return { status: "held", entries, entry: e };
  if (!e) {
    const next = new Map(entries).set(name, { id: String(id), label });
    return { status: "claimed", entries: next, notice: `${name}: claimed in ${FILE} for ${label} (repository ${id})` };
  }
  if (e.label !== label) {
    const next = new Map(entries).set(name, { ...e, label });
    return { status: "relabelled", entries: next, notice: `${name}: the line of ${FILE} named ${e.label}, now ${label} (repository ${id}); rewritten` };
  }
  return { status: "yours", entries };
}
function checkRecords(entries, names2) {
  const problems = [];
  for (const name of [...names2.keys()].sort(byBytes)) {
    const e = entries.get(name);
    if (!e) {
      problems.push(noLine(name));
      continue;
    }
    for (const r of names2.get(name)) {
      if (r.id !== void 0 && String(r.id) !== e.id) problems.push(notHolder(r.path, r.id, name, e));
    }
  }
  return problems;
}
var UNCHECKED = `${FILE} is not checked: no catalog-repository`;

// scripts/bytes.mjs
var ENTRY = /^modules\/.+\.json$/;
var CARD = /^catalog\/(.+)\/index\.json$/;
var PICTURE = /^catalog\/(.+)\/thumb\.png$/;
var HISTORY2 = /^history\/(.+)\/(v[0-9]+\.[0-9]+\.[0-9]+)\.json$/;
var REVOKED = /^revoked\/(.+)\.json$/;
var parse = (raw) => {
  try {
    const v = JSON.parse(Buffer.from(raw).toString("utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};
function newer(raw) {
  const s = parse(raw)?.schema;
  return Number.isInteger(s) && s > CARD_SCHEMA;
}
function opaqueNames(files) {
  const out = /* @__PURE__ */ new Set();
  for (const [path2, raw] of files) {
    const card2 = CARD.exec(path2);
    if (card2 && newer(raw)) out.add(card2[1]);
  }
  return out;
}
function checkBytes(files, opaque = opaqueNames(files)) {
  const problems = [];
  const paths = new Set(files.keys());
  for (const [path2, raw] of files) {
    const bytes = Buffer.from(raw);
    if (!ENTRY.test(path2) && !CARD.test(path2) && !HISTORY2.test(path2) && !REVOKED.test(path2)) continue;
    if (CARD.test(path2) && opaque.has(CARD.exec(path2)[1])) continue;
    if (HISTORY2.test(path2) && opaque.has(HISTORY2.exec(path2)[1])) continue;
    if (bytes.some((b) => b >= 127)) {
      problems.push(`${path2}: not ASCII: characters from U+007F on are written as \\uXXXX`);
      continue;
    }
    let value;
    try {
      value = JSON.parse(bytes.toString("utf8"));
    } catch (err) {
      problems.push(`${path2}: not JSON: ${err.message}`);
      continue;
    }
    const want = ENTRY.test(path2) ? format(value) : canonical(value);
    if (want !== bytes.toString("utf8")) problems.push(`${path2}: not in canonical bytes: two-space JSON, keys in the order of the contract, a final newline`);
    const card2 = CARD.exec(path2);
    if (card2 && value && typeof value === "object") {
      const pic = `catalog/${card2[1]}/thumb.png`;
      if (value.thumb === "thumb.png" && !paths.has(pic)) problems.push(`${path2}: thumb is thumb.png, ${pic} is missing`);
      if (value.thumb === null && paths.has(pic)) problems.push(`${pic}: the card says thumb null`);
    }
  }
  for (const path2 of paths) {
    const pic = PICTURE.exec(path2);
    if (pic && !paths.has(`catalog/${pic[1]}/index.json`)) problems.push(`${path2}: no card next to it`);
  }
  return problems;
}
var same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var older = (a, b) => isStable(a) && isStable(b) && compareStable(a, b) < 0;
function agreement(files, opaque = opaqueNames(files)) {
  const out = [];
  const entries = /* @__PURE__ */ new Map();
  for (const [path2, raw] of files) {
    if (!ENTRY.test(path2)) continue;
    const e = parse(raw);
    if (e && typeof e.module === "string") entries.set(e.module, e);
  }
  const cards = /* @__PURE__ */ new Map();
  const byModule = /* @__PURE__ */ new Map();
  for (const [path2, raw] of files) {
    const m = CARD.exec(path2);
    if (!m || opaque.has(m[1])) continue;
    const c = parse(raw);
    if (!c) continue;
    const name = m[1];
    if (c.project?.name !== name) out.push(`${path2}: the card of ${JSON.stringify(c.project?.name ?? null)} in the folder of ${name}`);
    cards.set(name, { path: path2, card: c });
    if (byModule.has(c.module)) out.push(`${path2}: a second card of ${c.module}, after ${byModule.get(c.module)}`);
    else byModule.set(c.module, path2);
    const e = entries.get(c.module);
    if (!e) {
      out.push(`${path2}: no entry modules/${c.module}.json of its module`);
      continue;
    }
    if (e.name !== name) out.push(`${path2}: its entry modules/${c.module}.json is named ${e.name}, not ${name}`);
    if (e.visibility !== "public") out.push(`${path2}: its module is ${e.visibility}; a card is public`);
    const tag = c.tag ?? null;
    const version = e.version ?? null;
    if (tag !== null && version === null) out.push(`${path2}: the card is of ${tag}, its entry of no version`);
    if (tag !== null && version !== null && tag !== version && !older(tag, version)) out.push(`${path2}: the card is of ${tag}, newer than its entry ${version}`);
    if (tag !== null && tag === version && c.sha !== e.commit) out.push(`${path2}: sha ${c.sha} of ${tag}, its entry holds ${e.commit}`);
    if (tag === version) {
      let want = null;
      try {
        want = packagesOf(e.module, e.packages);
      } catch {
        want = null;
      }
      if (want && !same(c.packages, want)) out.push(`${path2}: packages are not the ${want.length} of its entry modules/${e.module}.json; publish ${name} again`);
    }
  }
  for (const [path2, raw] of files) {
    const m = HISTORY2.exec(path2);
    if (!m || opaque.has(m[1])) continue;
    const h = parse(raw);
    if (!h) continue;
    const [, name, tag] = m;
    const held = cards.get(name);
    if (!held) {
      out.push(`${path2}: no card catalog/${name}/index.json next to it`);
      continue;
    }
    const c = held.card;
    if (h.tag !== tag) out.push(`${path2}: the file of ${h.tag} at the path of ${tag}`);
    if (c.tag === null || c.tag === void 0) out.push(`${path2}: its card is of no version`);
    const e = entries.get(c.module);
    if (!e) continue;
    const version = e.version ?? null;
    if (version !== null && h.tag !== version && !older(h.tag, version)) out.push(`${path2}: newer than its entry ${version}`);
    if (c.tag && h.tag === c.tag && c.tag === version) {
      const differ = ["profile", "sha", "published_at", "slogan", "links", "written_by", "module", "main_packages"].filter((k) => !same(k === "links" ? { release: h.links?.release } : h[k], k === "links" ? { release: c.links?.release } : c[k]));
      if (differ.length) out.push(`${path2}: differs from ${held.path} in ${differ.join(", ")}`);
    }
  }
  for (const [path2, raw] of files) {
    const m = REVOKED.exec(path2);
    if (!m) continue;
    const r = parse(raw);
    if (!r) continue;
    if (r.name !== m[1]) out.push(`${path2}: the mark of ${JSON.stringify(r.name ?? null)} at the path of ${m[1]}`);
    const e = entries.get(r.module);
    if (!e) out.push(`${path2}: no entry modules/${r.module}.json; a revoked module keeps its entry`);
    else if (e.name !== r.name) out.push(`${path2}: its entry modules/${r.module}.json is named ${e.name}, not ${r.name}`);
    if (cards.has(r.name)) out.push(`${path2}: ${r.name} is revoked and still has its card ${cards.get(r.name).path}`);
  }
  return out;
}
function owned(files, opaque = opaqueNames(files)) {
  const names2 = /* @__PURE__ */ new Map();
  const add = (name, path2, id) => {
    if (typeof name !== "string" || !name) return;
    if (!names2.has(name)) names2.set(name, []);
    names2.get(name).push({ path: path2, id: Number.isSafeInteger(id) && id > 0 ? id : void 0 });
  };
  for (const [path2, raw2] of files) {
    if (ENTRY.test(path2)) {
      const e = parse(raw2);
      if (e) add(e.name, path2, void 0);
      continue;
    }
    const m = CARD.exec(path2) || HISTORY2.exec(path2) || REVOKED.exec(path2);
    if (m) add(m[1], path2, REVOKED.test(path2) || !opaque.has(m[1]) ? parse(raw2)?.repository_id : void 0);
  }
  const raw = files.get(FILE);
  if (raw === void 0) return [MISSING];
  const { entries, problems } = parseOwnership(Buffer.from(raw).toString("utf8"), { isName });
  if (problems.length) return problems;
  return checkRecords(entries, names2);
}
function catalogWarnings(files, opaque = opaqueNames(files)) {
  const out = [];
  for (const [path2, raw] of files) {
    const m = CARD.exec(path2);
    if (!m || opaque.has(m[1])) continue;
    const c = parse(raw);
    if (!c?.tag) continue;
    const h = files.get(`history/${m[1]}/${c.tag}.json`);
    if (!h) {
      out.push(`${path2}: the version ${c.tag} has no file history/${m[1]}/${c.tag}.json; publish it again`);
      continue;
    }
    const v = parse(h);
    if (v && !same(v.notes ?? null, notesOf(c.neighbors))) out.push(`history/${m[1]}/${c.tag}.json: notes differ from the note of the changelog neighbour of the card`);
  }
  return out.sort();
}
function readCatalogDir(root) {
  const files = /* @__PURE__ */ new Map();
  const walk = (dir) => {
    for (const e of readdirSync2(dir, { withFileTypes: true })) {
      const p = join4(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) files.set(relative(root, p).split(sep).join("/"), readFileSync(p));
    }
  };
  try {
    if (!statSync(join4(root, "modules")).isDirectory()) throw new Error();
  } catch {
    return null;
  }
  walk(join4(root, "modules"));
  try {
    const st = statSync(join4(root, FILE));
    files.set(FILE, st.isFile() ? readFileSync(join4(root, FILE)) : Buffer.from("not a regular file"));
  } catch {
  }
  for (const d of ["catalog", "history", "revoked"]) {
    try {
      walk(join4(root, d));
    } catch {
    }
  }
  return files;
}

// node_modules/@octolab/hugs/record-core/project.mjs
import { constants, closeSync, fstatSync, lstatSync as lstatSync2, openSync, readSync } from "node:fs";
import { join as join5 } from "node:path";

// node_modules/@octolab/hugs/record-core/fields.mjs
var WS = "\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
var RE_WS = new RegExp(`[${WS}]`, "u");
var RE_WS_RUN = new RegExp(`[${WS}]+`, "gu");
var RE_EDGES = new RegExp(`^[${WS}]+|[${WS}]+$`, "gu");
var RE_LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
var RE_ANY_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
var RE_CC = new RegExp("\\p{Cc}", "u");
var RE_NOT_EMOJI = /[\u0000-\u007f\p{L}\p{N}\p{Z}\p{Cc}]/u;
var RE_URL = /^https:\/\/[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::[0-9]+)?(?:[/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
var KINDS = ["cli", "app", "action", "service", "library", "research", "catalog", "template", "site"];
var THEMES = ["agents", "dev-workflow", "knowledge", "productivity", "go-toolkit", "platform"];
var FAMILIES = ["octolab", "tact", "sparkle", "hugs", "lifeos"];
var STATUSES = ["active", "experimental", "legacy"];
var AXIS_VALUE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
var DICTIONARIES = { kind: KINDS, theme: THEMES, family: FAMILIES, status: STATUSES };
var GENERIC_TITLES = ["tool", "service", "module", "library", "template", "project"];
var DESCRIPTION_MAX = 400;
var trim = (text) => text.replace(RE_EDGES, "");
var collapse = (text) => trim(text.replace(RE_WS_RUN, " "));
var isWhiteSpace = (ch) => RE_WS.test(ch) && ch.length === 1;
var isLetterOrDigit = (ch) => RE_LETTER_OR_DIGIT.test(ch);
var codePoints = (text) => [...text];
var length = (text) => codePoints(text).length;
var asciiLower = (text) => text.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
function isLine(text) {
  if (typeof text !== "string" || text === "") return false;
  if (text.includes("  ")) return false;
  for (const ch of text) if (isWhiteSpace(ch) && ch !== " " || RE_CC.test(ch)) return false;
  return !isWhiteSpace(text[0]) && !isWhiteSpace(text[text.length - 1]);
}
var isUrl = (text) => RE_URL.test(text);
function note(field, klass, code, detail) {
  const item = { field, class: klass, code };
  if (detail !== void 0) item.detail = detail;
  return item;
}
var warning = (field, code, detail) => note(field, "warning", code, detail);
var formError = (field, code, detail) => note(field, "form-error", code, detail);
function isEmoji(token) {
  const n = length(token);
  return n >= 1 && n <= 8 && !RE_NOT_EMOJI.test(token);
}
function firstToken(text) {
  const found = RE_WS.exec(text);
  return found === null ? [text, text.length] : [text.slice(0, found.index), found.index];
}
function describe(description) {
  const text = trim(description ?? "");
  if (text === "") {
    return { emoji: null, about: null, diagnostics: [warning("project.emoji", "no-emoji"), warning("project.about", "no-description")] };
  }
  const diagnostics = [];
  const [token, end] = firstToken(text);
  let emoji = null;
  let rest = text;
  if (isEmoji(token) && end < text.length) {
    emoji = token;
    rest = text.slice(end);
  } else {
    diagnostics.push(warning("project.emoji", "no-emoji"));
  }
  let about = collapse(rest);
  if (!isLine(about)) {
    about = null;
    diagnostics.push(warning("project.about", "not-a-line"));
  }
  return { emoji, about, diagnostics };
}
function homepage(value) {
  const text = trim(value ?? "");
  if (text === "") return { url: null, diagnostics: [] };
  if (isUrl(text)) return { url: text, diagnostics: [] };
  return { url: null, diagnostics: [warning("project.url", "invalid-homepage")] };
}
function licenseId(license) {
  const spdx = license?.spdx_id;
  return spdx === void 0 || spdx === null || spdx === "NOASSERTION" ? null : spdx;
}
function axes(topics, isTemplate) {
  const diagnostics = [];
  const one2 = (axis) => {
    const start = `${axis}--`;
    const values = (Array.isArray(topics) ? topics : []).filter((topic) => typeof topic === "string" && topic.startsWith(start)).map((topic) => topic.slice(start.length));
    const field = `project.${axis}`;
    if (values.length > 1) {
      diagnostics.push(formError(field, "multiple-values", values.join(", ")));
      return [null, values.length];
    }
    if (values.length === 1) {
      const value = values[0];
      if (value === "") {
        diagnostics.push(formError(field, "empty-value"));
        return [null, 1];
      }
      if (!AXIS_VALUE.test(value)) {
        diagnostics.push(formError(field, "invalid-value", value));
        return [null, 1];
      }
      if (axis === "status" && value === "archived") {
        diagnostics.push(formError(field, "archived-is-a-flag"));
        return [null, 1];
      }
    }
    return [values.length ? values[0] : null, values.length];
  };
  let [kind, count] = one2("kind");
  if (count === 0) {
    if (isTemplate) kind = "template";
    else diagnostics.push(warning("project.kind", "no-declaration"));
  } else if (kind === "template" && !isTemplate) {
    diagnostics.push(formError("project.kind", "template-without-flag"));
    kind = null;
  } else if (kind !== null && kind !== "template" && isTemplate) {
    diagnostics.push(formError("project.kind", "kind-against-template-flag", kind));
    kind = null;
  }
  const [theme, themes] = one2("theme");
  if (themes === 0) diagnostics.push(warning("project.theme", "no-declaration"));
  const [family] = one2("family");
  let [status, statuses] = one2("status");
  if (statuses === 0) status = "active";
  return { kind, theme, family, status, diagnostics };
}
var S = "[\\t\\n\\f\\r ]";
var NS = "[^\\t\\n\\f\\r ]";
function names(list, loneLower = false) {
  return list.map((name) => loneLower && name.length === 1 ? name : name.replace(/[a-z]/g, (ch) => `[${ch}${ch.toUpperCase()}]`)).join("|");
}
var RE_FENCE = /^(`{3,})[^`]*$|^(~{3,})/;
var RE_HEADING = /^#[ \t]+([^\n]*)$/;
var RE_ONLY_HASHES = /^#+$/;
var RE_CLOSING_HASHES = /[ \t]#+$/;
var RE_SCOPE_END = /^#{1,6}(?:[ \t]|$)/;
var RE_SETEXT = /^(?:=+|-+)[ \t]*$/;
var RE_IMAGE = /!\[[^\]]*\](?:\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])?/g;
var RE_FOOTNOTE = /\[\^[^\]]*\]/g;
var RE_LINK = /\[([^[\]]*)\](?:\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])/g;
var RE_LINK_ANY = new RegExp(RE_LINK.source);
var RE_AUTOLINK = /<(https?:\/\/[^\t\n\f\r <>]*)>/g;
var RE_COMMENT = /<!--[^]*?-->/g;
var REMOVED_NAMES = ["sup", "sub", "picture", "svg", "style", "script"];
var BLOCK_NAMES = [
  "address",
  "article",
  "aside",
  "blockquote",
  "center",
  "details",
  "dialog",
  "div",
  "dl",
  "fieldset",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "ul"
];
var INLINE_NAMES = [
  "a",
  "abbr",
  "b",
  "bdi",
  "bdo",
  "br",
  "cite",
  "code",
  "del",
  "dfn",
  "em",
  "font",
  "i",
  "img",
  "ins",
  "kbd",
  "mark",
  "q",
  "s",
  "samp",
  "small",
  "span",
  "strike",
  "strong",
  "tt",
  "u",
  "var",
  "wbr"
];
var RE_ELEMENT = new RegExp(`<(?:${names(REMOVED_NAMES)})(?:${S}[^>]*)?>[^]*?</(?:${names(REMOVED_NAMES)})${S}*>`, "g");
var RE_TAG = new RegExp(`</?(?:${names([...BLOCK_NAMES, ...INLINE_NAMES], true)})(?:${S}[^<>]*)?/?>`, "g");
var ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\xA0",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122"
};
var RE_ENTITY = new RegExp(`&(${Object.keys(ENTITIES).join("|")}|#[0-9]+|#[xX][0-9A-Fa-f]+);`, "g");
var RE_BLOCK_HTML = new RegExp(`^</?(?:${names(BLOCK_NAMES)})(?:${S}|[/>]|$)`);
var RE_BLOCK_LIST = /^(?:[-*+]|[0-9]{1,9}[.)])(?:[ \t]|$)/;
var RE_BLOCK_TABLE = /^[-|: \t]+$/;
var RE_BLOCK_DEFINITION = new RegExp(`^\\[[^\\]]+\\]:[ \\t]*${NS}`);
var s3 = (text) => text.replace(/^ {0,3}/, "");
var isQuote = (line) => s3(line).startsWith(">");
function unwrap(line) {
  let text = s3(line);
  if (!text.startsWith(">")) return text;
  while (text.startsWith(">")) {
    text = text.slice(1);
    if (text.startsWith(" ")) text = text.slice(1);
  }
  return s3(text);
}
var isIndented = (line) => !isQuote(line) && (line.startsWith("    ") || line.startsWith("	"));
var isEmpty = (line) => trim(line) === "";
function codeAndComments(lines, plain2) {
  const code = lines.map(() => false);
  const comment = lines.map(() => false);
  let i = 0;
  while (i < lines.length) {
    const fence = RE_FENCE.exec(plain2[i]);
    if (fence) {
      const mark = fence[1] ?? fence[2];
      const closing = new RegExp(`^${mark[0]}{${mark.length},}[${WS}]*$`, "u");
      code[i++] = true;
      while (i < lines.length) {
        code[i++] = true;
        if (closing.test(plain2[i - 1])) break;
      }
    } else if (s3(lines[i]).startsWith("<!--")) {
      while (i < lines.length) {
        comment[i++] = true;
        if (lines[i - 1].includes("-->")) break;
      }
    } else {
      i++;
    }
  }
  return { code, comment };
}
function entity(match, body) {
  if (body[0] !== "#") return ENTITIES[body];
  const hex = body[1] === "x" || body[1] === "X";
  const n = hex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
  if (!(n <= 1114111) || n >= 55296 && n <= 57343) return match;
  return String.fromCodePoint(n);
}
function emphasis(text) {
  const chars = codePoints(text);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === "*" || ch === "_") {
      const before2 = i > 0 ? chars[i - 1] : " ";
      const after = i + 1 < chars.length ? chars[i + 1] : " ";
      if (ch === "*" && (!isWhiteSpace(before2) || !isWhiteSpace(after))) continue;
      if (ch === "_" && !(isLetterOrDigit(before2) && isLetterOrDigit(after))) continue;
    }
    out += ch;
  }
  return out;
}
function clean(input) {
  let text = input.replace(RE_IMAGE, "");
  text = text.replace(RE_FOOTNOTE, "");
  while (RE_LINK_ANY.test(text)) text = text.replace(RE_LINK, "$1");
  text = text.replace(RE_AUTOLINK, "$1");
  text = text.replace(RE_COMMENT, "");
  text = text.replace(RE_ELEMENT, "");
  text = text.replace(RE_TAG, "");
  text = text.replace(RE_ENTITY, entity);
  text = text.replaceAll("`", "").replaceAll("~~", "");
  text = emphasis(text);
  return collapse(text);
}
function emphasized(glue) {
  for (const marker of ["**", "__", "*", "_"]) {
    if (glue.startsWith(marker) && glue.endsWith(marker)) {
      return length(glue) > 2 * marker.length && !glue.slice(marker.length, -marker.length).includes(marker);
    }
  }
  return false;
}
var underlined = (block) => block.slice(1).some((line) => RE_SETEXT.test(s3(line)));
function skipped(block) {
  const first = s3(block[0]);
  const glue = trim(block.join(" "));
  return isIndented(block[0]) || RE_BLOCK_HTML.test(first) || RE_BLOCK_LIST.test(first) || first.startsWith("|") || block.length > 1 && RE_BLOCK_TABLE.test(s3(block[1])) || block.every((line) => RE_BLOCK_DEFINITION.test(s3(line))) || emphasized(glue) || !RE_ANY_LETTER_OR_DIGIT.test(clean(glue));
}
function decodeReadme(data) {
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(data);
  return (text.startsWith("\uFEFF") ? text.slice(1) : text).replace(/\r\n?/g, "\n");
}
function readme(text) {
  if (text === null || text === void 0) {
    return { title: null, description: null, diagnostics: [warning("project.title", "no-readme"), warning("project.description", "no-readme")] };
  }
  const lines = text.split("\n");
  const plain2 = lines.map(unwrap);
  const { code, comment } = codeAndComments(lines, plain2);
  const prose = (i) => !code[i] && !comment[i];
  let heading = -1;
  let headingText = null;
  for (let i = 0; i < lines.length; i++) {
    const match = prose(i) ? RE_HEADING.exec(plain2[i]) : null;
    if (!match) continue;
    const candidate = trim(match[1]);
    headingText = RE_ONLY_HASHES.test(candidate) ? "" : trim(candidate.replace(RE_CLOSING_HASHES, ""));
    heading = i;
    break;
  }
  if (heading < 0) {
    return { title: null, description: null, diagnostics: [warning("project.title", "no-heading"), warning("project.description", "no-heading")] };
  }
  const diagnostics = [];
  let title = clean(headingText);
  const [token, end] = firstToken(title);
  if (isEmoji(token)) title = trim(title.slice(end));
  if (title === "") {
    title = null;
    diagnostics.push(warning("project.title", "empty-heading"));
  } else if (GENERIC_TITLES.includes(asciiLower(title))) {
    title = null;
    diagnostics.push(warning("project.title", "generic-title"));
  } else if (!isLine(title)) {
    title = null;
    diagnostics.push(warning("project.title", "not-a-line"));
  }
  const blocks = [];
  let current = [];
  for (let i = heading + 1; i < lines.length; i++) {
    if (prose(i) && RE_SCOPE_END.test(plain2[i])) break;
    if (!prose(i) || isEmpty(lines[i]) || isQuote(lines[i])) {
      if (current.length) blocks.push(current);
      current = [];
      continue;
    }
    current.push(lines[i]);
  }
  if (current.length) blocks.push(current);
  let description = null;
  let reason = warning("project.description", "no-paragraph");
  for (const block of blocks) {
    if (underlined(block)) break;
    if (skipped(block)) continue;
    description = clean(trim(block.join(" ")));
    const n = length(description);
    if (n > DESCRIPTION_MAX) {
      reason = warning("project.description", "too-long", `${n} characters`);
      description = null;
    } else if (!isLine(description)) {
      reason = warning("project.description", "not-a-line");
      description = null;
    }
    break;
  }
  if (description === null) diagnostics.push(reason);
  return { title, description, diagnostics };
}

// node_modules/@octolab/hugs/record-core/guides.mjs
var file = ".github/hugs.json";
var limit = 4096;
var DeclarationError = class extends Error {
  constructor(field, message) {
    super(message);
    this.name = "DeclarationError";
    this.field = field;
  }
};
var refuse = (reason) => {
  throw new DeclarationError("project.guides", `${file}: ${reason}`);
};
var path = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*(\/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)*\/?$/;
var plain = (value) => value && typeof value === "object" && !Array.isArray(value);
function directory(url) {
  if (typeof url !== "string" || !isUrl(url) || !URL.canParse(url)) refuse("project.guides needs a valid project.url (HTTPS)");
  const base = new URL(url);
  base.search = base.hash = "";
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  return base;
}
function resolveGuides({ url, guides }) {
  const base = directory(url);
  if (!plain(guides) || !Object.keys(guides).length) refuse("expected human and/or agent guide paths");
  return Object.fromEntries(Object.entries(guides).map(([key, value]) => {
    if (!["human", "agent"].includes(key) || typeof value !== "string" || !path.test(value)) refuse("expected simple relative human and/or agent guide paths");
    return [key, new URL(value, base).href];
  }));
}
function additions(project, topics = [], bytes) {
  const fields = {};
  const series = (topics ?? []).filter((t) => t.startsWith("series--")).map((t) => t.slice(8));
  if (series.length) {
    if (series.length !== 1 || !AXIS_VALUE.test(series[0]) || !project.family || !AXIS_VALUE.test(project.family))
      throw new DeclarationError("project.series", "project.series needs one series--<slug> and one family--<slug> topic");
    fields.series = series[0];
  }
  if (bytes !== void 0) {
    const shared = typeof SharedArrayBuffer !== "undefined" && bytes instanceof SharedArrayBuffer;
    if (!ArrayBuffer.isView(bytes) && !(bytes instanceof ArrayBuffer) && !shared) {
      throw new TypeError("guideFile must contain bytes");
    }
    if (bytes.byteLength > limit) refuse("over 4096 bytes");
    let config;
    try {
      config = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      refuse("invalid UTF-8 JSON");
    }
    if (!plain(config) || Object.keys(config).join() !== "guides") refuse("expected only guides");
    resolveGuides({ ...project, guides: config.guides });
    fields.guides = config.guides;
  }
  return fields;
}

// node_modules/@octolab/hugs/record-core/project.mjs
function workingGuide(root) {
  const parent = join5(root, ".github");
  const stat = lstatSync2(parent, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isDirectory()) refuse("expected a regular .github directory");
  const entry = lstatSync2(join5(root, file), { throwIfNoEntry: false });
  if (!entry) return;
  if (!entry.isFile() || entry.size > limit) refuse("expected a regular file up to 4096 bytes");
  const fd = openSync(join5(root, file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const actual = fstatSync(fd);
    if (!actual.isFile() || actual.ino !== entry.ino || actual.dev !== entry.dev) refuse("file changed");
    const buf = Buffer.alloc(limit + 1);
    let n = 0;
    while (n < buf.length) {
      const read = readSync(fd, buf, n, buf.length - n);
      if (!read) break;
      n += read;
    }
    return buf.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}
var oid = /^[a-f0-9]{40}$/;
async function remoteGuide(rest, repository, commit) {
  if (!oid.test(commit)) refuse("expected a commit SHA");
  const get = (suffix) => rest("GET", `/repos/${repository}/git/${suffix}`);
  let ref = commit;
  for (const name of file.split("/")) {
    const tree = await get(`trees/${ref}`);
    if (tree?.truncated !== false || !Array.isArray(tree.tree)) refuse("cannot verify tree");
    const entry = tree.tree.find((e) => e.path === name);
    if (!entry) return;
    if (!oid.test(entry.sha)) refuse("missing object ID");
    ref = entry.sha;
    if (name === ".github") {
      if (entry.mode !== "040000" || entry.type !== "tree") refuse("expected a .github tree");
    } else if (!/^100(644|755)$/.test(entry.mode) || entry.type !== "blob" || !Number.isInteger(entry.size) || entry.size < 0 || entry.size > limit) {
      refuse("expected a regular file up to 4096 bytes");
    } else {
      const blob = await get(`blobs/${ref}`);
      if (blob?.sha !== ref || blob.encoding !== "base64" || typeof blob.content !== "string") refuse("cannot verify blob");
      const bytes = Buffer.from(blob.content, "base64");
      if (bytes.length !== entry.size) refuse("wrong blob size");
      return bytes;
    }
  }
}

// node_modules/@octolab/hugs/record-core/index.mjs
function projectCard(repo, { readme: input, guideFile, previewGuide } = {}) {
  if (guideFile !== void 0 && previewGuide !== void 0) {
    throw new TypeError("pass either guideFile or previewGuide");
  }
  if (previewGuide !== void 0 && typeof previewGuide !== "function") {
    throw new TypeError("previewGuide must be a function");
  }
  const { diagnostics: topicNotes, ...topics } = axes(repo.topics, Boolean(repo.is_template));
  const { diagnostics: descriptionNotes, ...description } = describe(repo.description);
  const { diagnostics: siteNotes, url } = homepage(repo.homepage);
  const text = input == null || typeof input === "string" ? input : decodeReadme(input);
  const { diagnostics: readmeNotes, ...document } = readme(text);
  const project = { ...topics, ...description, ...document, url, license: licenseId(repo.license) };
  const diagnostics = [...topicNotes, ...descriptionNotes, ...siteNotes, ...readmeNotes];
  if (previewGuide) {
    try {
      Object.assign(project, additions(project, repo.topics, previewGuide()));
    } catch (error) {
      if (!(error instanceof DeclarationError)) throw error;
      diagnostics.push(formError(error.field, "invalid-declaration", error.message));
    }
  } else {
    Object.assign(project, additions(project, repo.topics, guideFile));
  }
  return { project, diagnostics };
}

// scripts/core.mjs
var Diagnostics = class {
  constructor() {
    this.list = [];
  }
  add(field, klass, code, detail) {
    if (this.list.some((d) => d.field === field && d.class === klass)) return;
    this.list.push(detail === void 0 ? { field, class: klass, code } : { field, class: klass, code, detail });
  }
  warn(field, code, detail) {
    this.add(field, "warning", code, detail);
  }
  error(field, code, detail) {
    this.add(field, "form-error", code, detail);
  }
};
var UNRESERVED = /[A-Za-z0-9._~\-/]/;
function releaseLink(repository, tag) {
  let out = "";
  for (const ch of tag) {
    if (UNRESERVED.test(ch)) out += ch;
    else for (const b of Buffer.from(ch, "utf8")) out += `%${b.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return `https://github.com/${repository}/releases/tag/${out}`;
}
function utcSeconds(value) {
  const t = Date.parse(value);
  if (Number.isNaN(t)) return null;
  return new Date(Math.floor(t / 1e3) * 1e3).toISOString().replace(/\.\d{3}Z$/, "Z");
}
var MAX_SLOGAN = 48;
function sloganOf(name, tag) {
  if (typeof name !== "string") return null;
  const prefix = `${tag} \u2014 `;
  const trimmed = trim(name);
  if (!trimmed.startsWith(prefix)) return null;
  let text = trimmed.slice(prefix.length);
  if (text.endsWith(".") && !text.endsWith("..")) text = text.slice(0, -1);
  return isLine(text) && length(text) <= MAX_SLOGAN ? text : null;
}
function releaseFields(repository, release, diag) {
  if (!release || !release.tag_name) return { tag: null, sha: null, published_at: null, slogan: null, links: { release: null } };
  const tag = release.tag_name;
  const sha = release.sha ?? null;
  if (!release.published_at) {
    diag.warn("published_at", "no-release");
    return { tag, sha, published_at: null, slogan: null, links: { release: null } };
  }
  const slogan = sloganOf(release.name, tag);
  if (slogan === null) diag.warn("slogan", "no-slogan");
  return { tag, sha, published_at: utcSeconds(release.published_at), slogan, links: { release: releaseLink(repository, tag) } };
}
var messages = {
  "project.about": { "no-description": "empty-description", "not-a-line": "invalid-about" },
  "project.kind": { "kind-against-template-flag": "kind-with-template-flag" },
  "project.title": { "no-readme": "no-file", "empty-heading": "empty-title", "not-a-line": "invalid-title" },
  "project.description": { "no-readme": "no-file", "not-a-line": "invalid-description" }
};
function collect({ diagnostics, ...fields }, diag) {
  for (const { field, class: level, code, detail } of diagnostics) {
    const value = code === "template-without-flag" ? "template" : code === "too-long" ? detail?.replace(/ characters$/, "") : detail;
    diag.add(field, level, messages[field]?.[code] ?? code, value);
  }
  return fields;
}
var outsideDictionary = (axes2) => Object.entries(DICTIONARIES).filter(([a, dict]) => axes2[a] !== null && axes2[a] !== void 0 && !dict.includes(axes2[a])).map(([a]) => [a, axes2[a]]);
var THUMB = "thumb.png";
var MAX_THUMB = 2097152;
var THUMB_SIZES = [
  [2400, 1260],
  [1200, 630]
];
var PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function thumbProblem(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 24 || !b.subarray(0, 8).equals(PNG)) return "not-png";
  if (b.toString("latin1", 12, 16) !== "IHDR") return "first-chunk-not-ihdr";
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  if (!THUMB_SIZES.some(([x, y]) => x === w && y === h)) return `wrong-size ${w}x${h}`;
  if (b.length > MAX_THUMB) return `too-large ${b.length}`;
  return null;
}
function thumbField(bytes, diag) {
  if (bytes === null || bytes === void 0) {
    diag.warn("thumb", "no-file");
    return null;
  }
  const problem = thumbProblem(bytes);
  if (problem) {
    const [code, detail] = problem.split(" ");
    diag.error("thumb", code, detail);
    return null;
  }
  return THUMB;
}
function coreOf(snapshot) {
  const diag = new Diagnostics();
  const repo = snapshot.repo;
  const repository = repo.full_name;
  const rel = releaseFields(repository, snapshot.release, diag);
  const { project, diagnostics } = projectCard(repo, {
    readme: snapshot.readme == null ? null : decodeReadme(snapshot.readme),
    guideFile: snapshot.guideFile,
    previewGuide: snapshot.previewGuide
  });
  const { title, about, description, emoji, url, kind, theme, family, status, series, guides } = project;
  const metadata = /* @__PURE__ */ new Set(["project.emoji", "project.about", "project.url"]);
  collect({ diagnostics: diagnostics.filter(({ field }) => metadata.has(field)) }, diag);
  collect({ diagnostics: diagnostics.filter(({ field, code }) => !metadata.has(field) && code !== "invalid-declaration") }, diag);
  const thumb = thumbField(snapshot.thumb, diag);
  const fork = Boolean(repo.fork);
  const core = {
    repository_id: repo.id,
    repository,
    tag: rel.tag,
    sha: rel.sha,
    published_at: rel.published_at,
    slogan: rel.slogan,
    links: rel.links,
    project: {
      title,
      about,
      description,
      emoji,
      url,
      kind,
      theme,
      family,
      status,
      archived: Boolean(repo.archived),
      fork,
      upstream: fork ? repo.parent?.full_name ?? null : null,
      license: typeof repo.license?.spdx_id === "string" ? project.license || null : null,
      ...series !== void 0 && { series },
      ...guides !== void 0 && { guides }
    },
    thumb
  };
  diag.list.push(...diagnostics.filter((d) => d.code === "invalid-declaration"));
  return { core, diagnostics: diag.list };
}

// scripts/snapshot.mjs
import { existsSync as existsSync2, mkdtempSync as mkdtempSync4, readFileSync as readFileSync2, rmSync as rmSync4, statSync as statSync2 } from "node:fs";
import { tmpdir as tmpdir4 } from "node:os";
import { join as join6 } from "node:path";

// scripts/github.mjs
var APIError = class extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
};
var TRANSIENT = /* @__PURE__ */ new Set([500, 502, 503, 504]);
var sleep = (ms) => new Promise((resolve4) => setTimeout(resolve4, ms));
var encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");
function client(token, { env = process.env, wait = sleep } = {}) {
  const api = (env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");
  const graphqlURL = env.GITHUB_GRAPHQL_URL || `${api}/graphql`;
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "octomation-vanity-action",
    ...token ? { Authorization: `Bearer ${token}` } : {}
  };
  const send = async (url, init) => {
    const retry = init.method === "GET";
    for (let attempt = 1; ; attempt++) {
      let res;
      try {
        res = await fetch(url, { ...init, signal: AbortSignal.timeout(6e4) });
      } catch (err) {
        if (!retry || attempt >= 3) throw new APIError(`${init.method} ${url}: ${err.message}`, 0);
        await wait(1e3 * attempt);
        continue;
      }
      if (retry && TRANSIENT.has(res.status) && attempt < 3) {
        await wait(1e3 * attempt);
        continue;
      }
      return res;
    }
  };
  const rest = async (method, path2, body) => {
    const res = await send(`${api}${path2}`, {
      method,
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      body: body ? JSON.stringify(body) : void 0
    });
    if (res.status === 404 && method === "GET") return null;
    const text = await res.text();
    if (!res.ok) throw new APIError(`${method} ${path2}: ${res.status} ${text.slice(0, 500)}`, res.status, text);
    return text ? JSON.parse(text) : null;
  };
  const graphql = async (query, variables) => {
    const res = await send(graphqlURL, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables })
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new APIError(`graphql: ${res.status} ${text.slice(0, 500)}`, res.status, text);
    }
    if (!res.ok || json.errors) {
      const err = new APIError(`graphql: ${res.status} ${JSON.stringify(json.errors || json).slice(0, 1e3)}`, res.status, text);
      err.graphql = json.errors || [];
      throw err;
    }
    return json.data;
  };
  return { rest, graphql };
}
async function repositoryMetadata(rest, repository) {
  const repo = await rest("GET", `/repos/${encodePath(repository)}`);
  if (!repo) throw new APIError(`${repository}: repository not found or not readable with the token`, 404);
  return {
    repository: repo.full_name || repository,
    // the id survives a transfer or a rename: the gate admits it
    id: repo.id,
    // the card: "<emoji> <what it is>" and an https homepage
    description: repo.description || "",
    homepage: repo.homepage || "",
    branch: repo.default_branch,
    visibility: repo.visibility || (repo.private ? "private" : "public"),
    topics: repo.topics || [],
    // owner/name of the template the repository was generated from, or null
    template: repo.template_repository?.full_name || null
  };
}

// scripts/snapshot.mjs
var README = "README.md";
var THUMB_PATH = "docs/public/thumb.png";
function repoOf(r) {
  return {
    id: r.id,
    full_name: r.full_name,
    description: r.description ?? null,
    homepage: r.homepage ?? null,
    topics: r.topics ?? [],
    is_template: Boolean(r.is_template),
    archived: Boolean(r.archived),
    fork: Boolean(r.fork),
    parent: r.parent?.full_name ? { full_name: r.parent.full_name } : null,
    license: r.license ? { spdx_id: r.license.spdx_id ?? null } : null,
    default_branch: r.default_branch,
    private: Boolean(r.private),
    visibility: r.visibility || (r.private ? "private" : "public"),
    template: r.template_repository?.full_name ?? null
  };
}
async function repositoryById(rest, id) {
  const r = await rest("GET", `/repositories/${id}`);
  return r ? repoOf(r) : null;
}
async function repositoryByName(rest, repository) {
  const r = await rest("GET", `/repos/${encodePath(repository)}`);
  return r ? repoOf(r) : null;
}
async function tagCommit(rest, repository, tag) {
  const ref = await rest("GET", `/repos/${encodePath(repository)}/git/ref/tags/${encodePath(tag)}`);
  if (!ref) return null;
  let obj = ref.object;
  for (let depth = 0; obj && obj.type === "tag" && depth < 8; depth++) {
    const t = await rest("GET", `/repos/${encodePath(repository)}/git/tags/${obj.sha}`);
    obj = t?.object;
  }
  return obj?.type === "commit" ? obj.sha : null;
}
async function releaseOf(rest, repository, tag, { sha } = {}) {
  const commit = sha ?? await tagCommit(rest, repository, tag);
  if (!commit) return null;
  const rel = await rest("GET", `/repos/${encodePath(repository)}/releases/tags/${encodePath(tag)}`);
  if (!rel || rel.draft) return { tag_name: tag, sha: commit, published_at: null, name: null };
  return { tag_name: tag, sha: commit, published_at: rel.published_at ?? null, name: rel.name ?? null };
}
async function releaseMark(rest, repository, tag) {
  const rel = await rest("GET", `/repos/${encodePath(repository)}/releases/tags/${encodePath(tag)}`);
  if (rel) return rel.draft ? "draft" : rel.prerelease ? "prerelease" : null;
  for (let page = 1; ; page++) {
    const list = await rest("GET", `/repos/${encodePath(repository)}/releases?per_page=100&page=${page}`);
    const found = (list || []).find((r) => r.tag_name === tag);
    if (found) return found.draft ? "draft" : found.prerelease ? "prerelease" : null;
    if (!list || list.length < 100) return null;
  }
}
async function fileAt(rest, repository, path2, ref) {
  const res = await rest("GET", `/repos/${encodePath(repository)}/contents/${encodePath(path2)}?ref=${encodeURIComponent(ref)}`);
  if (!res || Array.isArray(res) || res.type !== "file") return null;
  if (res.encoding === "base64" && res.content) return Buffer.from(res.content, "base64");
  const blob = await rest("GET", `/repos/${encodePath(repository)}/git/blobs/${res.sha}`);
  if (!blob) return null;
  return Buffer.from(blob.content, blob.encoding === "utf-8" ? "utf8" : "base64");
}
async function apiSnapshot(rest, repo, tag, release) {
  const ref = tag ?? repo.default_branch;
  return {
    repo,
    release: tag ? release : null,
    readme: await fileAt(rest, repo.full_name, README, ref),
    thumb: await fileAt(rest, repo.full_name, THUMB_PATH, ref)
  };
}
function workingFiles(root) {
  const read = (p) => {
    try {
      return statSync2(join6(root, p)).isFile() ? readFileSync2(join6(root, p)) : null;
    } catch {
      return null;
    }
  };
  return { readme: read(README), thumb: read(THUMB_PATH) };
}
function cloneArtifact(repository, ref, { scope = "all" } = {}) {
  const dir = mkdtempSync4(join6(process.env.RUNNER_TEMP || tmpdir4(), "vanity-describe-"));
  try {
    git(dir, ["-c", "credential.helper=", "clone", "--quiet", "--depth", "1", "--single-branch", "--branch", ref, `https://github.com/${repository}.git`, "repo"]);
    const root = join6(dir, "repo");
    return localModule(root, { scope, main: true });
  } catch (err) {
    throw new RefusedError(`${repository}@${ref}: ${err.message}`);
  } finally {
    rmSync4(dir, { recursive: true, force: true });
  }
}
function snapshotOf(dir) {
  const read = (f) => existsSync2(join6(dir, f)) ? readFileSync2(join6(dir, f)) : null;
  return { repo: JSON.parse(read("repo.json")), release: JSON.parse(read("release.json") ?? "null"), readme: read("README.md"), thumb: read("thumb.png") };
}

// scripts/link.mjs
var CHANNEL = "vanity";
var REPOSITORY2 = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
var refOf = ({ showcase, name, tag, module, mainPackages }) => ({ type: CHANNEL, showcase, name, tag, module, main_packages: mainPackages });
async function link(opts, deps = {}) {
  const tag = opts.tag;
  if (!tag) throw new UsageError("tag is required: the released tag to link");
  const showcase = opts.showcase;
  if (!showcase) throw new UsageError("catalog-repository is required: the showcase the channel publishes into, owner/name");
  if (!REPOSITORY2.test(showcase)) throw new UsageError(`catalog-repository ${showcase} is not owner/name`);
  const v = parseVersion(tag);
  if (!v) throw new UsageError(`tag ${tag}: release tags look like vX.Y.Z`);
  if (v.pre.length || !isStable(tag)) return { link: null, reason: `${tag} is a prerelease: the catalog keeps stable releases only` };
  const mark = deps.release !== void 0 ? deps.release : deps.sourceClient ? await releaseMark(deps.sourceClient.rest, opts.repository, tag) : null;
  if (mark) return { link: null, reason: `the release ${tag} is marked a ${mark}: the catalog keeps stable releases only` };
  const repository = opts.repository;
  if (!repository || !REPOSITORY2.test(repository)) throw new UsageError(`the repository ${repository} is not owner/name`);
  const repoName = repository.split("/")[1];
  const name = checkName(opts.name || repoName, opts.name ? null : repoName);
  const repo = deps.repo || await repositoryByName(deps.sourceClient.rest, repository);
  if (!repo) throw new RefusedError(`${repository}: repository not found or not readable with the token`);
  if (repo.visibility !== "public") return { link: null, reason: `${repository} is ${repo.visibility}: nothing private goes to the neighbours` };
  const root = deps.localModule ? opts.path : checkoutRoot(opts.path);
  if (!root) throw new RefusedError(`${opts.path}: not a git checkout; check out the tag at the workspace root first`);
  const local = (deps.localModule || localModule)(root, { scope: "root", main: true });
  const ref = refOf({ showcase, name, tag, module: local.module, mainPackages: mainPackagesOf(local.module, local.mains || []) });
  const problems = (deps.vet || vet)(deps.cue || await ensureCue(), canonical(ref), "#VanityRef");
  if (problems.length) return { link: null, reason: `the link does not pass #VanityRef of the contract: ${problems.join(" ")}`, module: local.module };
  return { link: ref, reason: null, module: local.module };
}
async function neighborsOf(links, showcase, deps = {}) {
  const warn = deps.warn || (() => {
  });
  const notice = deps.notice || (() => {
  });
  if (links === void 0 || links === null || typeof links === "string" && links.trim() === "") {
    warn("links: none given; the card has no neighbors");
    return [];
  }
  let value = links;
  if (typeof links === "string") {
    try {
      value = JSON.parse(links);
    } catch {
      throw new RefusedError("links: not JSON; give the array the workflow collects with jq -s from .hub-links/*.json");
    }
  }
  if (!Array.isArray(value)) throw new RefusedError("links: not a JSON array; give the array the workflow collects with jq -s from .hub-links/*.json");
  if (!value.length) return [];
  const cue = deps.cue || await ensureCue();
  const problems = (deps.vetMany || vetMany)(
    cue,
    value.map((l, i) => [`links[${i}].json`, canonical(l)]),
    "#Neighbor"
  );
  if (problems.length) throw new RefusedError(`links: a link of a form the contract does not know:
${problems.join("\n")}`);
  const own = showcase.toLowerCase();
  const out = [];
  const seen = /* @__PURE__ */ new Map();
  value.forEach((l, i) => {
    if (l.showcase.toLowerCase() === own) {
      notice(`links[${i}]: the link to ${l.showcase} itself; dropped`);
      return;
    }
    const pair = `${l.type} ${l.showcase.toLowerCase()}`;
    if (seen.has(pair)) throw new RefusedError(`links[${i}]: a second link of type ${l.type} to ${l.showcase} (links[${seen.get(pair)}] is the first); one channel per type and showcase`);
    seen.set(pair, i);
    out.push(l);
  });
  return out;
}
function linkHub(files, showcase, notice = () => {
}) {
  if (!showcase || !REPOSITORY2.test(showcase)) throw new UsageError(`--catalog-repository ${showcase}: the showcase of the checkout, owner/name`);
  const entries = /* @__PURE__ */ new Map();
  for (const [p, b] of files) {
    if (!/^modules\/.+\.json$/.test(p)) continue;
    const e = JSON.parse(Buffer.from(b).toString("utf8"));
    entries.set(e.module, e);
  }
  const byId2 = /* @__PURE__ */ new Map();
  for (const [p, b] of files) {
    const at = /^catalog\/(.+)\/index\.json$/.exec(p);
    if (!at) continue;
    const c = JSON.parse(Buffer.from(b).toString("utf8"));
    if (c.schema !== 1) continue;
    const e = entries.get(c.module);
    if (!e || e.visibility !== "public") continue;
    if (c.project?.name !== at[1] || e.name !== at[1]) {
      notice(`${p}: the card of ${JSON.stringify(c.project?.name ?? null)} in the folder of ${at[1]}; no link`);
      continue;
    }
    const id = String(c.repository_id);
    if (!byId2.has(id)) byId2.set(id, []);
    byId2.get(id).push({ name: e.name, card: c });
  }
  const out = {};
  for (const [id, all] of byId2) {
    const main = mainOf(all);
    if (all.length > 1) notice(`${main.card.repository}: ${all.length} modules of one repository; the link is ${main.name}'s, not ${all.filter((x) => x !== main).map((x) => x.name).join(", ")}'s`);
    const c = main.card;
    out[id] = { repository: c.repository, ...refOf({ showcase, name: main.name, tag: c.tag, module: c.module, mainPackages: c.main_packages }) };
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => Number(a[0]) - Number(b[0])));
}
function mainOf(all) {
  const repoName = (c) => String(c.repository || "").split("/").pop();
  const lower = (s) => s.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
  const byName = [...all].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const named = byName.find((x) => lower(x.name) === lower(repoName(x.card)));
  if (named) return named;
  const newer2 = (a, b) => !b ? !!a : !!a && compareStable(a, b) > 0;
  let best = byName[0];
  for (const x of byName.slice(1)) if (newer2(x.card.tag, best.card.tag)) best = x;
  return best;
}
var linkBytes = (value) => canonical(value);

// scripts/vet.mjs
import { existsSync as existsSync4 } from "node:fs";
import { join as join8 } from "node:path";

// scripts/showcase.mjs
import { existsSync as existsSync3, readFileSync as readFileSync3 } from "node:fs";
import { join as join7 } from "node:path";
var CONFIG = "hugs.json";
var TYPE2 = "vanity";
var SITE = /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]+)?$/;
function showcaseProblem(config, catalog) {
  if (!config || typeof config !== "object" || Array.isArray(config)) return `${catalog}: ${CONFIG} is not a JSON object`;
  if (!Number.isInteger(config.schema) || config.schema < 0) return `${catalog}: ${CONFIG} has no number of the contract in schema`;
  if (config.type !== TYPE2) return `${catalog} is a showcase of type ${JSON.stringify(config.type ?? null)}, not ${TYPE2}: name the vanity showcase in catalog-repository`;
  if (config.schema < CONTRACT) return `${catalog} accepts the contract ${config.schema}, this action writes the contract ${CONTRACT}: the showcase moves to a version of Hugs that accepts it first`;
  if (typeof config.site !== "string" || !SITE.test(config.site)) return `${catalog}: ${CONFIG} has no site of the form https://<host>`;
  if (!hostOf(config.site).includes(".")) return `${catalog}: the host of the site ${config.site} has no dot: no Go module path lives under it`;
  return null;
}
var hostOf = (site) => new URL(site).hostname;
function readShowcaseDir(root) {
  const file2 = join7(root, CONFIG);
  if (!existsSync3(file2)) return { problem: `${CONFIG}: none at the root: not a showcase of the Hugs contract` };
  let config;
  try {
    config = JSON.parse(readFileSync3(file2, "utf8"));
  } catch {
    return { problem: `${CONFIG}: not JSON` };
  }
  const problem = showcaseProblem(config, CONFIG);
  return problem ? { problem } : { config, host: hostOf(config.site) };
}

// scripts/vet.mjs
function vetFiles2(cue, files, { host, newer: newer2 = "keep", vetCatalog: shape = vetCatalog } = {}) {
  const opaque = opaqueNames(files);
  const known = new Map([...files].filter(([p]) => {
    const m = /^catalog\/(.+)\/index\.json$/.exec(p) || /^history\/(.+)\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/.exec(p);
    return !(m && opaque.has(m[1]));
  }));
  const entries = new Map([...files].filter(([p]) => p.startsWith("modules/")));
  return [
    ...shape(cue, known),
    ...checkBytes(files, opaque),
    ...checkCatalog(entries, host),
    ...agreement(files, opaque),
    ...owned(files, opaque),
    ...newer2 === "problem" ? newerProblems(files) : [],
    ...strays(files)
  ];
}
function newerProblems(files) {
  const out = [];
  for (const [path2, raw] of files) {
    if (!/^catalog\/.+\/index\.json$/.test(path2)) continue;
    let schema;
    try {
      schema = JSON.parse(raw.toString("utf8")).schema;
    } catch {
      continue;
    }
    if (Number.isInteger(schema) && schema > CONTRACT) out.push(`${path2}: schema ${schema}, not the contract ${CONTRACT} this vet reads; move the showcase's check to a version of the action that writes it`);
  }
  return out.sort();
}
function strays(files) {
  return [...files.keys()].filter((p) => p.startsWith("catalog/") && !/^catalog\/.+\/(index\.json|thumb\.png)$/.test(p) || p.startsWith("history/") && !/^history\/.+\/v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.json$/.test(p)).sort().map((p) => `${p}: no record of the contract (a card catalog/<name>/index.json, its thumb.png, a file history/<name>/vX.Y.Z.json)`);
}
function vetDir(cue, root) {
  const showcase = readShowcaseDir(root);
  if (showcase.problem) return { problems: [showcase.problem], warnings: [], files: null };
  if (existsSync4(join8(root, "cards"))) return { problems: ["cards/: the cards of the previous contract; the showcase holds them in catalog/<name>/index.json now, and a publication of this action writes them there"], warnings: [], files: null };
  const files = readCatalogDir(root);
  if (!files) return { problems: [`${root}: no modules/ here: not the root of a vanity showcase`], warnings: [], files: null };
  return { problems: vetFiles2(cue, files, { host: showcase.host, newer: "problem" }), warnings: catalogWarnings(files), files };
}

// scripts/log.mjs
var escape = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (s) => escape(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var TOPIC2 = "Vanity";
var annotation = (kind, message, title = "") => `::${kind}${title ? ` title=${escapeProperty(title)}` : ""}::${escape(message)}`;
var printWarning = (log) => (m, { title = TOPIC2 } = {}) => log(annotation("warning", m, title));

// scripts/describe.mjs
function seedOwnership(files) {
  const ids = /* @__PURE__ */ new Map();
  const labels = /* @__PURE__ */ new Map();
  const add = (name, id) => {
    if (!Number.isSafeInteger(id) || id <= 0) return;
    if (!ids.has(name)) ids.set(name, /* @__PURE__ */ new Set());
    ids.get(name).add(id);
  };
  const read = (bytes) => {
    try {
      const v = JSON.parse(Buffer.from(bytes).toString("utf8"));
      return v && typeof v === "object" && !Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  };
  for (const [path2, bytes] of files) {
    const v = read(bytes);
    if (!v) continue;
    if (path2.startsWith(`${MODULES}/`)) {
      const label = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(v.repository ?? "")?.[1];
      if (typeof v.name === "string" && label && !labels.has(v.name)) labels.set(v.name, label);
      continue;
    }
    const m = /^catalog\/(.+)\/index\.json$/.exec(path2) || /^history\/(.+)\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/.exec(path2) || /^revoked\/(.+)\.json$/.exec(path2);
    if (!m) continue;
    add(m[1], v.repository_id);
    if (path2.startsWith("catalog/") && typeof v.repository === "string") labels.set(m[1], v.repository);
  }
  const out = /* @__PURE__ */ new Map();
  for (const [name, set] of ids) {
    if (set.size > 1) throw new OwnershipError(`${FILE} is missing, and the records of ${name} name the repositories ${[...set].join(", ")}: a maintainer writes the line of ${name}`);
    if (labels.has(name) && isName(name)) out.set(name, { id: String([...set][0]), label: labels.get(name) });
  }
  return out;
}
function cardsByModule(files) {
  const out = /* @__PURE__ */ new Map();
  for (const [path2, bytes] of files) {
    if (!new RegExp(`^${CARDS}/.+/index\\.json$`).test(path2)) continue;
    try {
      const c = JSON.parse(bytes.toString("utf8"));
      if (typeof c?.module === "string") out.set(c.module, { path: path2, card: c });
    } catch {
    }
  }
  return out;
}
function linksFor(files, id, repository) {
  const out = [];
  for (const byId2 of files || []) {
    let l = byId2[String(id)];
    if (!l) l = Object.values(byId2).find((x) => typeof x?.repository === "string" && x.repository.toLowerCase() === String(repository).toLowerCase());
    if (!l) continue;
    const { repository: _, ...link2 } = l;
    out.push(link2);
  }
  return out;
}
async function describe2(opts, deps = {}) {
  const log = deps.log || console.log;
  const warn = deps.warn || printWarning(log);
  const error = deps.error || ((m) => log(annotation("error", m, TOPIC2)));
  const src = deps.sourceClient || deps.catalogClient;
  const artifact = deps.artifact || cloneArtifact;
  const catalog = opts.catalog;
  if (!catalog || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(catalog)) throw new UsageError(`catalog-repository ${catalog} is not owner/name`);
  if (typeof deps.state !== "function" || typeof deps.commit !== "function") throw new UsageError("describe needs the catalog: state() and commit(), as the local run gives them");
  const state = await deps.state();
  const ownedBefore = state.files.get(FILE) ?? null;
  let owners;
  try {
    owners = ownedBefore === null ? seedOwnership(state.files) : readOwnership(ownedBefore, { isName });
  } catch (err) {
    if (err instanceof OwnershipError) throw new RefusedError(`${err.message}; nothing is written`);
    throw err;
  }
  const cards = cardsByModule(state.files);
  const entries = [];
  const unreadable = [];
  for (const [path2, bytes] of state.files) {
    if (!path2.startsWith(`${MODULES}/`)) continue;
    const { entry, errors } = parseEntry(bytes, path2);
    if (errors.length) {
      error(`${path2}: ${errors.join("; ")}; a maintainer has to fix it`);
      unreadable.push(`${path2}: ${errors.join("; ")}`);
      continue;
    }
    if (opts.name && entry.name !== opts.name) continue;
    entries.push(entry);
  }
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  if (opts.name && !entries.length) throw new RefusedError(`${catalog} has no entry named ${opts.name}`);
  const files = new Map(state.files);
  const changes = [];
  const described = [];
  const skipped2 = [];
  const failed = opts.name ? [] : [...unreadable];
  for (const entry of entries) {
    const held = cards.get(entry.module);
    try {
      if (files.has(`revoked/${entry.name}.json`)) {
        skipped2.push(`${entry.name}: revoked`);
        log(`${entry.name}: skipped, revoked`);
        continue;
      }
      const fillHistory = async (entry2, card2, onlyMissing) => {
        let wrote = false;
        const versions = deps.versions ? await deps.versions(entry2) : [{ tag: card2.tag, commit: card2.sha }];
        for (const v of versions) {
          const hpath = historyPath(entry2.name, v.tag);
          const had = files.get(hpath);
          if (had && onlyMissing) continue;
          let prev = null;
          try {
            prev = had ? JSON.parse(had.toString("utf8")) : null;
          } catch {
            prev = null;
          }
          if (prev?.profile === "published") continue;
          let h;
          try {
            h = v.tag === card2.tag ? historyOf(card2, { listedAt: v.listed_at }) : await olderVersion(entry2, { card: card2 }, v, { src, artifact, writtenBy: opts.writtenBy });
          } catch (err) {
            warn(`${entry2.name} ${v.tag}: no file of history, ${err.message}`);
            continue;
          }
          if (!h) continue;
          const hb = Buffer.from(canonical(h));
          if (!had || !had.equals(hb)) {
            files.set(hpath, hb);
            changes.push({ path: hpath, bytes: hb });
            wrote = true;
          }
        }
        return wrote;
      };
      const result = await one(entry, held, { src, artifact, warn, writtenBy: opts.writtenBy, links: opts.links, catalog, cue: deps.cue });
      if (result.kept) {
        const label = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(entry.repository)?.[1];
        const c = owners.has(entry.name) || !label ? null : claim(owners, entry.name, result.kept.repository_id, label);
        if (c) owners = c.entries;
        const wrote = result.kept.tag ? await fillHistory(entry, result.kept, true) : false;
        if (wrote || c) described.push(entry.name);
        else skipped2.push(`${entry.name}: ${result.skip}`);
        log(`${entry.name}: kept, ${result.skip}${wrote ? "; its missing files of history written" : ""}`);
        if (c) log(c.notice);
        continue;
      }
      if (result.remove) {
        const own = `${HISTORY}/${entry.name}/`;
        const history = [...files.keys()].filter((p) => p.startsWith(own) && !p.slice(own.length).includes("/"));
        for (const p of [held.path, held.path.replace(/index\.json$/, "thumb.png"), ...history]) {
          if (!files.has(p)) continue;
          files.delete(p);
          changes.push({ path: p, delete: true });
        }
        described.push(entry.name);
        log(`${entry.name}: ${result.remove}`);
        continue;
      }
      if (result.skip) {
        skipped2.push(`${entry.name}: ${result.skip}`);
        log(`${entry.name}: skipped, ${result.skip}`);
        continue;
      }
      const owned2 = claim(owners, entry.name, result.card.repository_id, result.repository);
      if (owned2.status === "held") throw new RefusedError(heldBy(entry.name, owned2.entry));
      const path2 = cardPath(entry.name);
      const bytes = Buffer.from(canonical(result.card));
      const before2 = files.get(path2);
      let changed = owned2.status !== "yours";
      owners = owned2.entries;
      if (held && held.path !== path2) {
        for (const p of [held.path, held.path.replace(/index\.json$/, "thumb.png")]) {
          if (!files.has(p)) continue;
          files.delete(p);
          changes.push({ path: p, delete: true });
        }
        changed = true;
      }
      if (!before2 || !before2.equals(bytes)) {
        files.set(path2, bytes);
        changes.push({ path: path2, bytes });
        changed = true;
      }
      const ppath = picturePath(entry.name);
      if (result.thumb) {
        const pic = files.get(ppath);
        if (!pic || !pic.equals(result.thumb)) {
          files.set(ppath, result.thumb);
          changes.push({ path: ppath, bytes: result.thumb });
          changed = true;
        }
      } else if (files.has(ppath)) {
        files.delete(ppath);
        changes.push({ path: ppath, delete: true });
        changed = true;
      }
      if (result.card.tag && await fillHistory(entry, result.card, false)) changed = true;
      if (changed) described.push(entry.name);
      log(`${entry.name}: case ${result.case}, ${result.card.profile}${result.card.tag ? ` ${result.card.tag}` : ", no version"}${changed ? "" : ", unchanged"}`);
      if (owned2.notice) log(owned2.notice);
    } catch (err) {
      if (err instanceof UsageError) throw err;
      failed.push(`${entry.name}: ${err.message}`);
      error(`${entry.name}: ${err.message}`);
    }
  }
  const out = { decision: "describe", changed: false, "catalog-commit": "", described: described.join(","), skipped: skipped2.join("\n"), failed: failed.join("\n") };
  log(`described ${described.length}, unchanged ${entries.length - described.length - skipped2.length - failed.length}, skipped ${skipped2.length}, failed ${failed.length}`);
  const ownership = Buffer.from(formatOwnership(owners));
  if (!ownedBefore || !Buffer.from(ownedBefore).equals(ownership)) {
    files.set(FILE, ownership);
    changes.push({ path: FILE, bytes: ownership });
  }
  if (!changes.length) return out;
  const cue = deps.cue || await ensureCue();
  const all = vetFiles2(cue, files, { host: opts.host, ...deps.vetCatalog ? { vetCatalog: deps.vetCatalog } : {} });
  const unlined = all.filter((p) => p.endsWith(noLine("")));
  for (const p of unlined) warn(`${p}; the check of the showcase refuses it until a maintainer adds the line`);
  const problems = all.filter((p) => !unlined.includes(p));
  if (problems.length) throw new RefusedError(`the catalog with these cards does not pass vet; nothing is written:
${problems.join("\n")}`);
  if (opts.dryRun) {
    for (const c of changes) log(`would ${c.delete ? "delete" : "write"} ${c.path}`);
    return out;
  }
  const message = {
    headline: described.length === 1 ? `chore(${described[0]}): describe` : `chore: describe ${described.length} cards`,
    body: [...described.map((n) => `- ${n}`), "", `Described-by: ${opts.writtenBy}`].join("\n")
  };
  const oid2 = await deps.commit(changes, message);
  return { ...out, changed: true, "catalog-commit": oid2 || "" };
}
function transition({ previous, version, snapshot, name, module, mains = [], packages, writtenBy }) {
  if (previous && Number.isInteger(previous.schema) && previous.schema > CARD_SCHEMA) {
    return { action: "skipped", record: previous, reason: `the card has schema ${previous.schema}, newer than this action knows (${CARD_SCHEMA})` };
  }
  if (previous?.schema === CARD_SCHEMA && previous.profile === "published") return { action: "kept", record: previous };
  if (!snapshot) return { action: "untouched", record: previous, refusal: version ? `no tag ${version}` : "no snapshot" };
  const { core, diagnostics } = coreOf(snapshot);
  const record = card({ core, profile: "derived", writtenBy, name, module, mainPackages: mainPackagesOf(module, mains), packages });
  return { action: previous ? "replaced-by-derived" : "written", record, diagnostics };
}
var gone = (name) => `the repository of ${name} (by its repository_id) is not found: deleted, or private and invisible to the catalog's token; the card stays until the next publish removes it (a private module) or rewrites it, or a maintainer removes the card`;
var unnamed = (entry) => `${entry.repository}, the repository of the entry of ${entry.name}, is not found: deleted, or private and invisible to the token; no card is written`;
async function byId(rest, id, name) {
  try {
    return await repositoryById(rest, id);
  } catch (err) {
    throw new RefusedError(`the repository of ${name} (by its repository_id) could not be read: ${err.status ? `HTTP ${err.status}` : "no answer"}; the card stays`);
  }
}
async function byEntry(rest, entry) {
  const name = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(entry.repository)?.[1];
  if (!name) throw new RefusedError(`${entry.name}: the entry names ${entry.repository}, not a repository on github.com`);
  try {
    return await repositoryByName(rest, name);
  } catch (err) {
    throw new RefusedError(`${entry.repository}, the repository of the entry of ${entry.name}, could not be read: ${err.status ? `HTTP ${err.status}` : "no answer"}`);
  }
}
async function one(entry, held, { src, artifact, warn, writtenBy, links, catalog, cue }) {
  if (entry.visibility !== "public") {
    if (held?.card?.schema === CARD_SCHEMA && held.card.profile === "published") return { skip: `${entry.visibility}: the published card stays; the next publish of the module or revoke takes it away` };
    if (held && !(Number.isInteger(held.card?.schema) && held.card.schema > CARD_SCHEMA)) return { remove: `${entry.visibility}: a card is public; the derived card is removed` };
    return { skip: `${entry.visibility}: a card is public, this module gets none` };
  }
  const previous = held?.card ?? null;
  const base = { previous, version: entry.version, name: entry.name, module: entry.module, packages: entry.packages, writtenBy };
  if (previous && Number.isInteger(previous.schema) && previous.schema > CARD_SCHEMA) return { skip: transition({ ...base, snapshot: null }).reason };
  if (previous?.schema === CARD_SCHEMA && previous.profile === "published") {
    if (previous.tag !== entry.version) warn(`${entry.name}: the published card of ${previous.tag ?? "(no version)"} is behind the entry ${entry.version ?? "(no version)"}; the next publication rewrites it`);
    return { kept: previous, skip: "a published card: describe leaves it to its publisher" };
  }
  let repo;
  if (Number.isSafeInteger(previous?.repository_id)) {
    repo = await byId(src.rest, previous.repository_id, entry.name);
    if (!repo) throw new RefusedError(gone(entry.name));
  } else {
    repo = await byEntry(src.rest, entry);
    if (!repo) throw new RefusedError(unnamed(entry));
  }
  if (repo.private) return previous ? { remove: `${repo.full_name} is private now: a card is public; the card is removed` } : { skip: `${repo.full_name} is private: a card is public, this module gets none` };
  const tag = entry.version;
  let release = null;
  if (tag) {
    release = await releaseOf(src.rest, repo.full_name, tag);
    if (!release) throw new RefusedError(`${repo.full_name} has no tag ${tag}, the version of the entry`);
    if (release.sha !== entry.commit) throw new RefusedError(`${repo.full_name} ${tag} points at ${release.sha}, the entry at ${entry.commit}`);
  }
  const snapshot = await apiSnapshot(src.rest, repo, tag, release);
  const listed = await artifact(repo.full_name, tag ?? repo.default_branch, { scope: "root" });
  if (listed.module !== entry.module) warn(`${entry.name}: go.mod at ${tag ?? repo.default_branch} declares ${listed.module}, the entry ${entry.module}`);
  if (tag && listed.commit && listed.commit !== entry.commit) throw new RefusedError(`${repo.full_name} ${tag} checked out at ${listed.commit}, the entry at ${entry.commit}`);
  snapshot.guideFile = await remoteGuide(src.rest, repo.full_name, tag ? entry.commit : listed.commit);
  const t = transition({ ...base, snapshot, mains: listed.mains });
  if (links) {
    try {
      t.record.neighbors = await neighborsOf(linksFor(links, repo.id, repo.full_name), catalog, { cue });
    } catch (err) {
      warn(`${entry.name}: no neighbors, ${err.message}`);
    }
  }
  report(entry.name, t.diagnostics, warn);
  renamed(entry, repo, warn);
  return { case: 3, card: t.record, thumb: t.record.thumb ? snapshot.thumb : null, repository: repo.full_name };
}
async function olderVersion(entry, result, v, { src, artifact, writtenBy }) {
  const repository = result.card.repository;
  const release = await releaseOf(src.rest, repository, v.tag);
  if (!release) throw new RefusedError(`${repository} has no tag ${v.tag}`);
  if (v.commit && release.sha !== v.commit) throw new RefusedError(`${repository} ${v.tag} points at ${release.sha}, the catalog held ${v.commit}`);
  const listed = await artifact(repository, v.tag, { scope: "root" });
  if (listed.commit && listed.commit !== release.sha) throw new RefusedError(`${repository} ${v.tag} checked out at ${listed.commit}, the tag at ${release.sha}`);
  const { core } = coreOf({ repo: { ...REPO_STUB, id: result.card.repository_id, full_name: repository }, release, readme: null, thumb: null });
  const c = { profile: "derived", repository_id: result.card.repository_id, tag: v.tag, sha: release.sha, published_at: core.published_at, slogan: core.slogan, links: { release: core.links.release }, written_by: writtenBy, module: listed.module, main_packages: mainPackagesOf(listed.module, listed.mains || []) };
  return historyOf(c, { listedAt: v.listed_at });
}
var REPO_STUB = { description: null, homepage: null, topics: [], is_template: false, archived: false, fork: false, parent: null, license: null, default_branch: "main", private: false, visibility: "public" };
function renamed(entry, repo, warn) {
  if (entry.repository.toLowerCase() !== `https://github.com/${repo.full_name}`.toLowerCase()) {
    warn(`${entry.name}: the entry names ${entry.repository}, repository ${repo.id} is ${repo.full_name} now`);
  }
}
function report(name, diagnostics, warn) {
  for (const d of diagnostics) warn(`${name}: ${d.field}: ${d.class === "form-error" ? "form error" : "warning"} ${d.code}${d.detail ? ` (${d.detail})` : ""}`);
}

// scripts/event.mjs
import { readFileSync as readFileSync4, statSync as statSync3 } from "node:fs";
import { resolve } from "node:path";
var REPOSITORY3 = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
var VISIBILITIES = ["public", "private", "internal"];
var EventInputError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "EventInputError";
  }
};
var isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function validateRepository(repo, label = "repository", { requireVisibility = false } = {}) {
  if (!isPlainObject(repo)) throw new EventInputError(`${label}: expected a JSON object`);
  if (typeof repo.id !== "number" || !Number.isSafeInteger(repo.id) || repo.id <= 0) {
    throw new EventInputError(`${label}: id must be a positive safe integer`);
  }
  if (typeof repo.full_name !== "string" || !REPOSITORY3.test(repo.full_name)) {
    throw new EventInputError(`${label}: full_name must be owner/name`);
  }
  if (repo.topics === void 0) {
    throw new EventInputError(`${label}: topics is required and must be an array of strings`);
  }
  if (!Array.isArray(repo.topics) || !repo.topics.every((t) => typeof t === "string")) {
    throw new EventInputError(`${label}: topics must be an array of strings`);
  }
  for (const flag of ["is_template", "archived", "fork"]) {
    if (typeof repo[flag] !== "boolean") {
      throw new EventInputError(`${label}: ${flag} must be a boolean`);
    }
  }
  for (const field of ["description", "homepage", "default_branch"]) {
    if (repo[field] !== void 0 && repo[field] !== null && typeof repo[field] !== "string") {
      throw new EventInputError(`${label}: ${field} must be a string or null`);
    }
  }
  if (repo.private !== void 0 && typeof repo.private !== "boolean") {
    throw new EventInputError(`${label}: private must be a boolean`);
  }
  if (repo.visibility === void 0) {
    if (requireVisibility) {
      throw new EventInputError(`${label}: visibility is required and must be one of ${VISIBILITIES.join(", ")}`);
    }
  } else if (typeof repo.visibility !== "string" || !VISIBILITIES.includes(repo.visibility)) {
    throw new EventInputError(`${label}: visibility must be one of ${VISIBILITIES.join(", ")}`);
  }
  if (repo.license !== void 0 && repo.license !== null) {
    if (!isPlainObject(repo.license)) throw new EventInputError(`${label}: license must be an object or null`);
    if (repo.license.spdx_id !== void 0 && repo.license.spdx_id !== null && typeof repo.license.spdx_id !== "string") {
      throw new EventInputError(`${label}: license.spdx_id must be a string or null`);
    }
  }
  if (repo.parent !== void 0 && repo.parent !== null) {
    if (!isPlainObject(repo.parent)) throw new EventInputError(`${label}: parent must be an object or null`);
    if (repo.parent.full_name !== void 0 && repo.parent.full_name !== null && typeof repo.parent.full_name !== "string") {
      throw new EventInputError(`${label}: parent.full_name must be a string or null`);
    }
  }
  return repo;
}
function repositoryFromEvent(payload, label = "event-file", opts = {}) {
  if (!isPlainObject(payload)) throw new EventInputError(`${label}: expected a JSON object`);
  if (!isPlainObject(payload.repository)) {
    throw new EventInputError(`${label}: event payload has no repository object (events such as schedule omit .repository; pass repository-file instead)`);
  }
  return validateRepository(payload.repository, `${label} (.repository)`, opts);
}
function checkRepositoryIdentity(repo, { repository, repositoryId } = {}) {
  const refusals = [];
  if (repository !== void 0 && repository !== null && repository !== "") {
    if (String(repository).toLowerCase() !== repo.full_name.toLowerCase()) {
      refusals.push(`${repo.full_name} does not match repository ${repository}`);
    }
  }
  if (repositoryId !== void 0 && repositoryId !== null && repositoryId !== "") {
    const wantId = Number(repositoryId);
    if (!Number.isSafeInteger(wantId) || wantId <= 0 || wantId !== repo.id) {
      refusals.push(`${repo.full_name} has id ${repo.id}, but the workflow runs in repository ${repositoryId}`);
    }
  }
  return refusals;
}
function readJsonInput(path2, label, { cwd, allowStdin = false, stdin }) {
  let raw;
  if (allowStdin && path2 === "-") {
    try {
      raw = stdin !== void 0 ? String(stdin) : readFileSync4(0, "utf8");
    } catch (err) {
      throw new EventInputError(`${label} -: ${err.message}`);
    }
  } else {
    const resolved = resolve(cwd, path2);
    try {
      if (!statSync3(resolved).isFile()) throw new EventInputError(`${label} ${path2}: not a file`);
      raw = readFileSync4(resolved, "utf8");
    } catch (err) {
      if (err instanceof EventInputError) throw err;
      throw new EventInputError(`${label} ${path2}: ${err.code === "ENOENT" ? "no such file" : err.message}`);
    }
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new EventInputError(`${label} ${path2}: not valid JSON`);
  }
  if (!isPlainObject(parsed)) throw new EventInputError(`${label} ${path2}: expected a JSON object`);
  return parsed;
}
function loadRepository({
  eventFile = "",
  repositoryFile = "",
  cwd = process.cwd(),
  allowStdin = false,
  stdin,
  requireVisibility = false
} = {}) {
  const hasEvent = Boolean(eventFile);
  const hasRepo = Boolean(repositoryFile);
  if (hasEvent && hasRepo) throw new EventInputError("event-file and repository-file exclude each other");
  if (!hasEvent && !hasRepo) throw new EventInputError("one of event-file or repository-file is required");
  if (hasEvent) {
    const payload2 = readJsonInput(eventFile, "event-file", { cwd, allowStdin, stdin });
    return repositoryFromEvent(payload2, `event-file ${eventFile}`, { requireVisibility });
  }
  const payload = readJsonInput(repositoryFile, "repository-file", { cwd, allowStdin, stdin });
  return validateRepository(payload, `repository-file ${repositoryFile}`, { requireVisibility });
}

// scripts/check.mjs
var MAX_TOPICS2 = 20;
var AXIS_PREFIXES = ["kind--", "theme--", "family--", "series--", "status--"];
function localLatestStable(dir, module = "") {
  let out;
  try {
    out = git(dir, ["tag", "--list", "v*"]);
  } catch {
    return null;
  }
  let best = null;
  for (const line of out.split("\n")) {
    const name = line.trim();
    if (!isStable(name)) continue;
    if (module && majorProblem(module, name)) continue;
    if (!best || compareStable(name, best) > 0) best = name;
  }
  return best;
}
function nextPatch(latest, module = "") {
  if (!latest) {
    const major = /\/v([2-9]|[1-9][0-9]+)$/.exec(module)?.[1];
    return major ? `v${major}.0.0` : "v0.1.0";
  }
  const v = parseVersion(latest);
  return `v${v.major}.${v.minor}.${v.patch + 1n}`;
}
function occupancy(topics, diagnostics) {
  const used = topics.length;
  const missing = diagnostics.filter((d) => d.class === "warning" && d.code === "no-declaration" && ["project.kind", "project.theme"].includes(d.field)).length;
  const short = Math.max(0, used + missing - MAX_TOPICS2);
  return { used, missing, short, text: `topics: ${used} of ${MAX_TOPICS2} taken; the declarations need ${missing} more${short ? `, ${short} short of room` : ""}` };
}
function check(opts = {}, deps = {}) {
  const log = deps.log || console.log;
  const warn = deps.warn || printWarning(log);
  const root = opts.path || process.cwd();
  if (opts.repository && !REPOSITORY3.test(opts.repository)) {
    throw new UsageError(`the repository ${opts.repository} is not owner/name`);
  }
  let repo;
  try {
    if (deps.repo !== void 0) {
      if (opts.eventFile || opts.repositoryFile) {
        throw new UsageError("repo cannot be combined with event-file or repository-file");
      }
      repo = validateRepository(deps.repo, "repository", { requireVisibility: true });
    } else {
      repo = loadRepository({
        eventFile: opts.eventFile,
        repositoryFile: opts.repositoryFile,
        cwd: root,
        allowStdin: opts.allowStdin === true,
        stdin: opts.stdin,
        requireVisibility: true
      });
    }
  } catch (err) {
    if (err instanceof EventInputError) throw new UsageError(err.message);
    throw err;
  }
  if (typeof repo.default_branch !== "string" || !repo.default_branch) {
    throw new UsageError("repository: default_branch is required and must be a non-empty string");
  }
  const repository = repo.full_name;
  const repoName = repository.split("/")[1];
  const name = checkName(opts.name || repoName, opts.name ? null : repoName);
  const scope = resolveScope(opts.packages || "auto", repo.visibility);
  let tag = opts.tag || "";
  if (tag) {
    const v = parseVersion(tag);
    if (!v || v.pre.length || !isStable(tag)) {
      throw new RefusedError(`tag ${tag}: the catalog publishes stable releases, vX.Y.Z`);
    }
  }
  checkoutRoot(root);
  const module = modulePath(root);
  if (!tag) {
    const latest = localLatestStable(root, module);
    tag = nextPatch(latest, module);
    log(latest ? `tag: ${tag}, the patch after ${latest}; before every tag run check with that tag` : `tag: ${tag}, the first release; name another one in the input tag`);
  }
  const problem = majorProblem(module, tag);
  if (problem) throw new RefusedError(problem);
  const packages = scope === "root" ? [""] : normalizePackages((deps.listPackages || listPackages)(root));
  const mains = (deps.listMainPackages || listMainPackages)(root);
  let commit = deps.commit;
  if (!commit) {
    try {
      commit = git(root, ["rev-parse", "HEAD"]);
    } catch {
      commit = "0".repeat(40);
    }
  }
  const entry = buildEntry({
    name,
    module,
    repository: `https://github.com/${repo.full_name}`,
    branch: repo.default_branch,
    visibility: repo.visibility,
    scope,
    packages,
    topics: repo.topics,
    version: tag,
    commit
  });
  const { readme: readme2, thumb } = (deps.workingFiles || workingFiles)(root);
  const previewGuide = () => repo.visibility === "public" ? workingGuide(root) : void 0;
  const { core, diagnostics } = coreOf({ repo, release: null, readme: readme2, thumb, previewGuide });
  const view = preview({ core, name, module, mainPackages: mainPackagesOf(module, mains), packages: entry.packages });
  log(`${entryPath(module)}:
${JSON.stringify(entry, null, 2)}`);
  if (repo.visibility === "public") log(`the card's preview (no profile, written_by, neighbors or release fields; the contract does not apply):
${JSON.stringify(view, null, 2)}`);
  else log(`${repository} is ${repo.visibility}: the module gets an entry and no card`);
  const card2 = repo.visibility === "public";
  if (card2) report(name, diagnostics.filter((d) => d.class === "warning"), warn);
  if (card2) {
    const p = view.project;
    log(`axes: kind ${p.kind ?? "\u2014"}, theme ${p.theme ?? "\u2014"}, family ${p.family ?? "\u2014"}${p.series ? `, series ${p.series}` : ""}, status ${p.status ?? "\u2014"}`);
    for (const [axis, value] of outsideDictionary(p)) log(`axes: ${axis} ${value} is outside the dictionary in use; carried as it is`);
    if (repo.fork && !p.upstream) {
      log("project.upstream is null: repository is a fork, but parent.full_name is not in the input; publish reads it from the GitHub API");
    }
  }
  const identityRefusals = checkRepositoryIdentity(repo, {
    repository: opts.repository,
    repositoryId: opts.repositoryId
  });
  const formRefusals = card2 ? diagnostics.filter((d) => d.class === "form-error").map((d) => `${d.field}: ${d.code}${d.detail ? ` (${d.detail})` : ""}`) : [];
  const refusals = [...identityRefusals, ...formRefusals];
  if (card2 && (repo.topics.some((t) => AXIS_PREFIXES.some((p) => t.startsWith(p))) || diagnostics.some((d) => d.field.startsWith("project.") && ["kind", "theme", "family", "series", "status"].includes(d.field.slice(8))))) {
    log(occupancy(repo.topics, diagnostics).text);
  }
  const out = { decision: refusals.length ? "refuse" : "pass", module, name, version: tag, "entry-path": entryPath(module), "card-path": repo.visibility === "public" ? cardPath(name) : "", entry, preview: view, diagnostics };
  if (refusals.length) {
    const err = new RefusedError(`check refuses ${tag}:
${refusals.map((r) => `- ${r}`).join("\n")}`);
    err.out = out;
    throw err;
  }
  log("decision: pass");
  return out;
}

// scripts/cli.mjs
import { execFileSync as execFileSync3 } from "node:child_process";
import { resolve as resolve2 } from "node:path";
var ENTRY_USAGE = `usage: vanity-action entry [--path DIR] [--name NAME] [--packages auto|all|root]
                          [--repository OWNER/NAME] [--branch B] [--visibility V]
                          [--topics a,b] [--commit SHA] [--version vX.Y.Z]`;
function originRepository(dir) {
  try {
    const url = execFileSync3("git", ["remote", "get-url", "origin"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const m = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]+\/[A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(url);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}
var FLAGS = ["path", "name", "packages", "repository", "branch", "visibility", "topics", "commit", "version"];
function parseFlags(argv, allowed = FLAGS) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    let value;
    if (!arg.startsWith("--")) throw new UsageError(`unexpected argument ${arg}
${ENTRY_USAGE}`);
    arg = arg.slice(2);
    const eq = arg.indexOf("=");
    if (eq >= 0) {
      value = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    } else {
      if (i + 1 >= argv.length) throw new UsageError(`--${arg} needs a value
${ENTRY_USAGE}`);
      value = argv[++i];
    }
    if (!allowed.includes(arg)) throw new UsageError(`unknown flag --${arg}
${ENTRY_USAGE}`);
    if (arg in opts) throw new UsageError(`--${arg} is given twice`);
    opts[arg] = value;
  }
  return opts;
}
async function entryCommand(opts, { env = process.env, rest } = {}) {
  const repository = opts.repository || env.GITHUB_REPOSITORY || originRepository(opts.path || ".");
  if (!repository || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)) {
    throw new UsageError("--repository OWNER/NAME is required outside GitHub Actions and without a GitHub origin");
  }
  if (opts.version !== void 0 && !isStable(opts.version)) throw new UsageError(`--version ${opts.version}: must be vX.Y.Z`);
  if (opts.commit !== void 0 && !/^[0-9a-f]{40}$/.test(opts.commit)) throw new UsageError(`--commit ${opts.commit}: must be a full commit hash`);
  const defaultName = repository.split("/")[1];
  const name = checkName(opts.name ?? defaultName, opts.name === void 0 ? defaultName : null);
  let meta = { branch: opts.branch, visibility: opts.visibility, topics: opts.topics === void 0 ? void 0 : opts.topics.split(",").map((t) => t.trim()).filter(Boolean) };
  if (meta.branch === void 0 || meta.visibility === void 0 || meta.topics === void 0) {
    const fetched = await repositoryMetadata(rest || client(env.GITHUB_TOKEN || env.GH_TOKEN, { env }).rest, repository);
    meta = { branch: meta.branch ?? fetched.branch, visibility: meta.visibility ?? fetched.visibility, topics: meta.topics ?? fetched.topics };
  }
  const scope = resolveScope(opts.packages || "auto", meta.visibility);
  const local = localModule(resolve2(opts.path || "."), { commit: opts.commit, scope });
  if (opts.version) {
    const problem = majorProblem(local.module, opts.version);
    if (problem) throw new RefusedError(problem);
  }
  return buildEntry({
    name,
    module: local.module,
    repository: `https://github.com/${repository}`,
    branch: meta.branch,
    visibility: meta.visibility,
    scope,
    packages: local.packages,
    topics: meta.topics,
    version: opts.version ?? null,
    commit: local.commit
  });
}

// scripts/fill.mjs
import { execFileSync as execFileSync4 } from "node:child_process";
import { mkdirSync as mkdirSync4, readFileSync as readFileSync5, rmSync as rmSync5, writeFileSync as writeFileSync4 } from "node:fs";
import { dirname as dirname3, join as join9 } from "node:path";
var git2 = (dir, args2) => execFileSync4("git", ["-C", dir, ...args2], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
function heldVersions(hub, entry) {
  const out = /* @__PURE__ */ new Map();
  let tags = [];
  try {
    tags = git2(hub, ["tag", "-l", `${entry.name}--v*`]).split("\n").filter(Boolean);
  } catch {
    tags = [];
  }
  for (const t of tags) {
    const v = t.slice(entry.name.length + 2);
    if (!isStable(v)) continue;
    let commit = null;
    try {
      commit = JSON.parse(git2(hub, ["show", `${t}:${entryPath(entry.module)}`])).commit;
    } catch {
      commit = null;
    }
    out.set(v, { tag: v, commit, listed_at: utcSecond(git2(hub, ["log", "-1", "--format=%cI", t]).trim()) });
  }
  let commits = [];
  try {
    commits = git2(hub, ["log", "--format=%H", "--", entryPath(entry.module)]).split("\n").filter(Boolean);
  } catch {
    commits = [];
  }
  for (const c of commits) {
    try {
      const e = JSON.parse(git2(hub, ["show", `${c}:${entryPath(entry.module)}`]));
      if (e.version && isStable(e.version) && !out.has(e.version)) out.set(e.version, { tag: e.version, commit: e.commit });
    } catch {
    }
  }
  if (entry.version && !out.has(entry.version)) out.set(entry.version, { tag: entry.version, commit: entry.commit });
  return [...out.values()];
}
function readLinks(paths) {
  return paths.map((p) => {
    const v = JSON.parse(readFileSync5(p, "utf8"));
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new UsageError(`--links ${p}: not a JSON object of repository id to link`);
    return v;
  });
}
async function fill(opts, deps = {}) {
  const showcase = readShowcaseDir(opts.hub);
  if (showcase.problem) throw new UsageError(`${opts.hub}: ${showcase.problem}`);
  const files = readCatalogDir(opts.hub);
  if (!files) throw new UsageError(`${opts.hub}: no modules/ here: not the root of a catalog`);
  const gh = deps.sourceClient || client(opts.token);
  const written = [];
  const out = await describe2(
    { catalog: opts.catalog, host: showcase.host, links: opts.links, name: opts.name, writtenBy: opts.writtenBy, dryRun: false },
    {
      ...deps,
      catalogClient: gh,
      sourceClient: gh,
      artifact: deps.artifact || cloneArtifact,
      versions: deps.versions || ((entry) => heldVersions(opts.hub, entry)),
      state: async () => ({ oid: "local", files }),
      commit: async (changes) => {
        const root = opts.out || opts.hub;
        if (opts.out) rmSync5(opts.out, { recursive: true, force: true });
        const deleted = [];
        for (const c of changes) {
          const f = join9(root, ...c.path.split("/"));
          if (c.delete) {
            deleted.push(c.path);
            if (!opts.out) rmSync5(f, { force: true });
            continue;
          }
          mkdirSync4(dirname3(f), { recursive: true });
          writeFileSync4(f, c.bytes);
          written.push(c.path);
        }
        if (opts.out && deleted.length) writeFileSync4(join9(root, "DELETED.txt"), `${deleted.sort().join("\n")}
`);
        return "";
      }
    }
  );
  return { ...out, written };
}

// scripts/command.mjs
var USAGE = `usage: vanity-action check (--event-file FILE|- | --repository-file FILE|-) [--tag vX.Y.Z] [--path DIR] [--name NAME] [--packages auto|all|root] [--repository OWNER/NAME]
       vanity-action link --tag vX.Y.Z --catalog-repository OWNER/NAME [--path DIR] [--name NAME] [--repository OWNER/NAME] [--link-file FILE]
       vanity-action link --hub <catalog dir> --catalog-repository OWNER/NAME
       vanity-action describe --hub <catalog dir> --catalog-repository OWNER/NAME [--links <file>]... [--out DIR] [--name NAME]
       vanity-action core <snapshot dir>...
       vanity-action vet [<catalog dir>]
${ENTRY_USAGE}`;
var [command, ...args] = process.argv.slice(2);
try {
  switch (command) {
    case "core": {
      if (!args.length) throw new UsageError(USAGE);
      const out = args.map((d) => coreOf(snapshotOf(resolve3(d))));
      process.stdout.write(`${JSON.stringify(out.length === 1 ? out[0] : out, null, 2)}
`);
      break;
    }
    case "vet": {
      if (args.length > 1) throw new UsageError(USAGE);
      if (args.some((a) => a.startsWith("-"))) throw new UsageError(USAGE);
      const root = resolve3(args[0] || ".");
      const out = vetDir(await ensureCue(), root);
      for (const p of out.problems) console.log(p);
      for (const w of out.warnings) console.log(`warning: ${w}`);
      if (out.problems.length) process.exit(1);
      console.log(`OK ${[...out.files.keys()].filter((p) => p.endsWith(".json")).length} records`);
      break;
    }
    case "check": {
      const flags = parseFlags(args, ["path", "name", "packages", "repository", "tag", "event-file", "repository-file", "catalog-repository", "token"]);
      if (flags["catalog-repository"] !== void 0) throw new UsageError("--catalog-repository: not with check; check makes no network calls and reads no showcase");
      if (flags.token !== void 0) throw new UsageError("--token: not with check; check makes no network calls");
      requireTools();
      check(
        {
          path: resolve3(flags.path || "."),
          eventFile: flags["event-file"],
          repositoryFile: flags["repository-file"],
          allowStdin: true,
          repository: flags.repository || process.env.GITHUB_REPOSITORY || void 0,
          repositoryId: process.env.GITHUB_REPOSITORY_ID || void 0,
          name: flags.name,
          packages: flags.packages,
          tag: flags.tag
        },
        { log: (m) => console.log(m), warn: (m) => console.log(`warning: ${m}`) }
      );
      break;
    }
    case "link": {
      const flags = parseFlags(args, ["path", "name", "repository", "tag", "link-file", "hub", "catalog-repository"]);
      if (!flags["catalog-repository"]) throw new UsageError(USAGE);
      if (flags.hub !== void 0) {
        if (Object.keys(flags).length > 2) throw new UsageError(USAGE);
        const root = resolve3(flags.hub);
        const files = readCatalogDir(root);
        if (!files) {
          console.error(`${root}: no modules/ here: not the root of a catalog`);
          process.exit(1);
        }
        process.stdout.write(linkBytes(linkHub(files, flags["catalog-repository"], (m) => console.error(`notice: ${m}`))));
        break;
      }
      requireTools();
      if (!flags.tag) throw new UsageError(USAGE);
      const repository = flags.repository || process.env.GITHUB_REPOSITORY || originRepository(resolve3(flags.path || "."));
      if (!repository) throw new UsageError("--repository OWNER/NAME is required outside GitHub Actions and without a GitHub origin");
      const out = await link(
        { path: resolve3(flags.path || "."), repository, name: flags.name, tag: flags.tag, showcase: flags["catalog-repository"] },
        { sourceClient: client(process.env.GITHUB_TOKEN || process.env.GH_TOKEN) }
      );
      if (!out.link) {
        console.error(`no link: ${out.reason}`);
        break;
      }
      if (flags["link-file"]) writeFileSync5(flags["link-file"], linkBytes(out.link));
      process.stdout.write(linkBytes(out.link));
      break;
    }
    case "describe": {
      requireTools();
      const links = [];
      const rest = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "--links") links.push(args[++i]);
        else if (args[i].startsWith("--links=")) links.push(args[i].slice(8));
        else rest.push(args[i]);
      }
      const flags = parseFlags(rest, ["hub", "out", "name", "catalog-repository"]);
      if (!flags.hub || !flags["catalog-repository"]) throw new UsageError(USAGE);
      const version = JSON.parse(readFileSync6(new URL("../package.json", import.meta.url), "utf8")).version;
      const out = await fill({
        hub: resolve3(flags.hub),
        catalog: flags["catalog-repository"],
        out: flags.out ? resolve3(flags.out) : "",
        links: readLinks(links),
        name: flags.name,
        writtenBy: `octomation/vanity-action@v${version}`,
        token: process.env.GITHUB_TOKEN || process.env.GH_TOKEN
      });
      console.log(`written: ${out.written.length} file(s)`);
      if (out.failed) {
        console.error(`failed:
${out.failed}`);
        process.exit(1);
      }
      break;
    }
    case "entry":
      requireTools();
      process.stdout.write(format(await entryCommand(parseFlags(args))));
      break;
    default:
      throw new UsageError(USAGE);
  }
} catch (err) {
  console.error(err.message);
  process.exit(err instanceof UsageError || err instanceof EventInputError ? 2 : 1);
}
