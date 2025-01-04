#!/usr/bin/env node

// scripts/action.mjs
import { appendFileSync, mkdirSync as mkdirSync4, readFileSync as readFileSync6, realpathSync as realpathSync2, rmSync as rmSync5, writeFileSync as writeFileSync4 } from "node:fs";
import { dirname as dirname3, resolve as resolve2 } from "node:path";
import { fileURLToPath as fileURLToPath3 } from "node:url";

// node_modules/@octolab/hugs/record-core/cue.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
    const out = execFileSync("cue", ["version"], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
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
  const base = env.RUNNER_TEMP || tmpdir();
  const cache = join(base, `octolab-cue-${CUE_VERSION}-${p}`);
  const bin = join(cache, "cue");
  try {
    mkdirSync(cache, { recursive: true, mode: 448 });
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
  const own = await step(`unpacking ${name}`, () => mkdtempSync(join(ours ? cache : base, "octolab-cue-")));
  let keep = false;
  try {
    await step(`unpacking ${name}`, () => {
      const archive = join(own, name);
      writeFileSync(archive, bytes);
      execFileSync("tar", ["-xzf", archive, "-C", own, "cue"], { stdio: ["ignore", "ignore", "pipe"] });
      rmSync(archive, { force: true });
    });
    if (!ours) {
      keep = true;
      return join(own, "cue");
    }
    await step(`caching ${name}`, () => renameSync(join(own, "cue"), bin));
  } finally {
    if (!keep) rmSync(own, { recursive: true, force: true });
  }
  return bin;
}
function cueVet(cue, args, { cwd, maxBuffer = 64 << 20 } = {}) {
  try {
    execFileSync(cue, ["vet", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer });
    return [];
  } catch (err) {
    if (err.status === void 0 || err.status === null) throw new CueError(`running ${cue} vet: ${err.message}`);
    const text = `${err.stderr || ""}${err.stdout || ""}`.trim();
    return text ? text.split("\n") : [`cue vet exited with ${err.status}`];
  }
}
function schemaDirectory(caller = import.meta.url) {
  const url = true ? new URL("../schema/hugs/", caller) : new URL("../schema/", import.meta.url);
  return dirname(fileURLToPath(new URL("core.cue", url)));
}
function schemaFiles(directory2) {
  return readdirSync(directory2).filter((name) => name.endsWith(".cue")).sort().map((name) => join(directory2, name));
}
function vetFiles(cue, definition, schemas, files, options) {
  if (files.length === 0) return [];
  const positional = [...schemas, ...files].map((file2) => file2.startsWith("-") ? `./${file2}` : file2);
  return cueVet(cue, ["-c", "-d", definition, ...positional], options);
}

// scripts/vet.mjs
import { existsSync as existsSync3 } from "node:fs";
import { join as join6 } from "node:path";

// scripts/bytes.mjs
import { readdirSync as readdirSync2, readFileSync, statSync } from "node:fs";
import { join as join4, relative, sep } from "node:path";

// scripts/go.mjs
import { execFileSync as execFileSync2, spawnSync } from "node:child_process";
import { existsSync, mkdirSync as mkdirSync2, mkdtempSync as mkdtempSync2, realpathSync, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { dirname as dirname2, join as join2 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var UsageError = class extends Error {
};
var RefusedError = class extends Error {
};
var HELPER = fileURLToPath2(new URL("../scripts/packages.go", import.meta.url));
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
function exec(file2, args, options) {
  try {
    return execFileSync2(file2, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20, ...options });
  } catch (err) {
    if (err.code === "ENOENT") throw new UsageError(`${file2} is not on PATH; set it up before the action`);
    const detail = (err.stderr || err.message || "").toString().trim();
    throw new RefusedError(`${file2} ${args.join(" ")}: ${detail}`);
  }
}
var git = (cwd, args, env) => exec("git", args, { cwd, env: gitEnv(env) }).trim();
function requireTools() {
  exec("git", ["--version"], {});
  exec("go", ["version"], { env: goEnv() });
}
function checkoutRoot(dir) {
  let top;
  try {
    top = execFileSync2("git", ["rev-parse", "--show-toplevel"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: gitEnv() }).trim();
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
  const base = mkdtempSync2(join2(process.env.RUNNER_TEMP || tmpdir2(), "vanity-action-"));
  const tree = join2(base, "tree");
  try {
    mkdirSync2(tree);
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
        const dest = join2(tree, ...f.path.split("/"));
        mkdirSync2(dirname2(dest), { recursive: true });
        writeFileSync2(dest, body);
      }
    }
  } catch (err) {
    rmSync2(base, { recursive: true, force: true });
    throw err;
  }
  return { dir: tree, cleanup: () => rmSync2(base, { recursive: true, force: true }) };
}
function readBlob(repo, commit, path2) {
  const listing = exec("git", ["ls-tree", "-z", "--full-tree", commit, "--", path2], { cwd: repo, env: { ...gitEnv(), GIT_LITERAL_PATHSPECS: "1" } });
  const record = listing.split("\0").find(Boolean);
  if (!record) return null;
  const tab = record.indexOf("	");
  const [mode, type, sha] = record.slice(0, tab).split(" ");
  if (record.slice(tab + 1) !== path2 || type !== "blob" || mode !== "100644" && mode !== "100755") return null;
  return exec("git", ["cat-file", "blob", sha], { cwd: repo, env: gitEnv(), encoding: "buffer" });
}
function modulePath(dir) {
  if (!existsSync(join2(dir, "go.mod"))) {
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
  const cwd = mkdtempSync2(join2(process.env.RUNNER_TEMP || tmpdir2(), "vanity-action-go-"));
  try {
    const out = exec("go", ["run", HELPER, ...onlyMain ? ["-main"] : [], dir], { cwd, env: goEnv("off") });
    if (onlyMain) return out === "" ? [] : out.slice(0, -1).split("\n");
    return out.split("\n").filter((line, i) => line !== "" || i === 0);
  } finally {
    rmSync2(cwd, { recursive: true, force: true });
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
var catalogTag = (name, version) => `${name}--${version}`;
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
function catalogProgress(files) {
  const seeds = [];
  let total = 0;
  for (const [path2, bytes] of files) {
    const { entry, errors } = parseEntry(bytes, path2);
    if (errors.length) continue;
    total++;
    if (entry.version === null) seeds.push(entry.name);
  }
  seeds.sort();
  const text = `Self-published: ${total - seeds.length} of ${total} modules; on seeds: ${seeds.length}${seeds.length ? ` (${seeds.join(", ")})` : ""}`;
  return { published: total - seeds.length, total, seeds, text };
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
var identity = (e) => JSON.stringify([e.name, e.module, e.version, e.commit, e.scope, e.packages]);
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
function localModule(dir, { commit, scope, main: main2 = false }) {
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
    return main2 ? { module, packages, commit, mains: listMainPackages(tree.dir) } : { module, packages, commit };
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
var historyDir = (name) => `${HISTORY}/${name}`;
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

// scripts/showcase.mjs
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import { join as join5 } from "node:path";

// scripts/github.mjs
var APIError = class extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
};
var TRANSIENT = /* @__PURE__ */ new Set([500, 502, 503, 504]);
var sleep = (ms) => new Promise((resolve3) => setTimeout(resolve3, ms));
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

// scripts/showcase.mjs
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
var inHost = (module, host) => module === host || String(module).startsWith(`${host}/`);
async function readShowcase(rest, catalog) {
  const res = await rest("GET", `/repos/${catalog}/contents/${encodePath(CONFIG)}?ref=main`);
  if (!res || res.type !== "file") return { problem: `${catalog} has no ${CONFIG} on main: it is not a showcase of the Hugs contract; its owner adds ${CONFIG} with the type ${TYPE2} and the site` };
  let config;
  try {
    config = JSON.parse(Buffer.from(res.content || "", res.encoding === "utf-8" ? "utf8" : "base64").toString("utf8"));
  } catch {
    return { problem: `${catalog}: ${CONFIG} is not JSON` };
  }
  const problem = showcaseProblem(config, catalog);
  return problem ? { problem } : { config, host: hostOf(config.site) };
}
function readShowcaseDir(root) {
  const file2 = join5(root, CONFIG);
  if (!existsSync2(file2)) return { problem: `${CONFIG}: none at the root: not a showcase of the Hugs contract` };
  let config;
  try {
    config = JSON.parse(readFileSync2(file2, "utf8"));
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
  if (existsSync3(join6(root, "cards"))) return { problems: ["cards/: the cards of the previous contract; the showcase holds them in catalog/<name>/index.json now, and a publication of this action writes them there"], warnings: [], files: null };
  const files = readCatalogDir(root);
  if (!files) return { problems: [`${root}: no modules/ here: not the root of a vanity showcase`], warnings: [], files: null };
  return { problems: vetFiles2(cue, files, { host: showcase.host, newer: "problem" }), warnings: catalogWarnings(files), files };
}

// node_modules/@octolab/hugs/record-core/project.mjs
import { execFileSync as execFileSync3 } from "node:child_process";
import { constants, closeSync, fstatSync, lstatSync as lstatSync2, openSync, readSync } from "node:fs";
import { join as join7 } from "node:path";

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
function note(field, klass, code2, detail) {
  const item = { field, class: klass, code: code2 };
  if (detail !== void 0) item.detail = detail;
  return item;
}
var warning = (field, code2, detail) => note(field, "warning", code2, detail);
var formError = (field, code2, detail) => note(field, "form-error", code2, detail);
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
  const one = (axis) => {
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
  let [kind, count] = one("kind");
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
  const [theme, themes] = one("theme");
  if (themes === 0) diagnostics.push(warning("project.theme", "no-declaration"));
  const [family] = one("family");
  let [status, statuses] = one("status");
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
  const code2 = lines.map(() => false);
  const comment = lines.map(() => false);
  let i = 0;
  while (i < lines.length) {
    const fence = RE_FENCE.exec(plain2[i]);
    if (fence) {
      const mark = fence[1] ?? fence[2];
      const closing = new RegExp(`^${mark[0]}{${mark.length},}[${WS}]*$`, "u");
      code2[i++] = true;
      while (i < lines.length) {
        code2[i++] = true;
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
  return { code: code2, comment };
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
function clean(input2) {
  let text = input2.replace(RE_IMAGE, "");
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
  const { code: code2, comment } = codeAndComments(lines, plain2);
  const prose = (i) => !code2[i] && !comment[i];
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
  const parent = join7(root, ".github");
  const stat = lstatSync2(parent, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isDirectory()) refuse("expected a regular .github directory");
  const entry = lstatSync2(join7(root, file), { throwIfNoEntry: false });
  if (!entry) return;
  if (!entry.isFile() || entry.size > limit) refuse("expected a regular file up to 4096 bytes");
  const fd = openSync(join7(root, file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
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
function committedGuide(root, commit) {
  if (!oid.test(commit)) refuse("expected a commit SHA");
  const git2 = (...args) => execFileSync3("git", ["-C", root, ...args], { maxBuffer: limit });
  const parent = git2("ls-tree", commit, "--", ".github").toString();
  if (!parent) return;
  if (!parent.startsWith("040000 tree ")) refuse("expected a .github tree");
  const entry = git2("ls-tree", commit, "--", file).toString();
  if (!entry) return;
  if (!/^100(644|755) blob /.test(entry)) refuse("expected a regular file");
  const spec = `${commit}:${file}`;
  if (Number(git2("cat-file", "-s", spec)) > limit) refuse("over 4096 bytes");
  return git2("cat-file", "blob", spec);
}

// node_modules/@octolab/hugs/record-core/index.mjs
function projectCard(repo, { readme: input2, guideFile, previewGuide } = {}) {
  if (guideFile !== void 0 && previewGuide !== void 0) {
    throw new TypeError("pass either guideFile or previewGuide");
  }
  if (previewGuide !== void 0 && typeof previewGuide !== "function") {
    throw new TypeError("previewGuide must be a function");
  }
  const { diagnostics: topicNotes, ...topics } = axes(repo.topics, Boolean(repo.is_template));
  const { diagnostics: descriptionNotes, ...description } = describe(repo.description);
  const { diagnostics: siteNotes, url } = homepage(repo.homepage);
  const text = input2 == null || typeof input2 === "string" ? input2 : decodeReadme(input2);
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
  add(field, klass, code2, detail) {
    if (this.list.some((d) => d.field === field && d.class === klass)) return;
    this.list.push(detail === void 0 ? { field, class: klass, code: code2 } : { field, class: klass, code: code2, detail });
  }
  warn(field, code2, detail) {
    this.add(field, "warning", code2, detail);
  }
  error(field, code2, detail) {
    this.add(field, "form-error", code2, detail);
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
  for (const { field, class: level, code: code2, detail } of diagnostics) {
    const value = code2 === "template-without-flag" ? "template" : code2 === "too-long" ? detail?.replace(/ characters$/, "") : detail;
    diag.add(field, level, messages[field]?.[code2] ?? code2, value);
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
    const [code2, detail] = problem.split(" ");
    diag.error("thumb", code2, detail);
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
  collect({ diagnostics: diagnostics.filter(({ field, code: code2 }) => !metadata.has(field) && code2 !== "invalid-declaration") }, diag);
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
import { existsSync as existsSync4, mkdtempSync as mkdtempSync4, readFileSync as readFileSync3, rmSync as rmSync4, statSync as statSync2 } from "node:fs";
import { join as join8 } from "node:path";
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
var commitFiles = (root, commit) => ({ readme: readBlob(root, commit, README), thumb: readBlob(root, commit, THUMB_PATH), guideFile: committedGuide(root, commit) });
function workingFiles(root) {
  const read = (p) => {
    try {
      return statSync2(join8(root, p)).isFile() ? readFileSync3(join8(root, p)) : null;
    } catch {
      return null;
    }
  };
  return { readme: read(README), thumb: read(THUMB_PATH) };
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
var linkBytes = (value) => canonical(value);

// scripts/log.mjs
var escape = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (s) => escape(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var TOPIC2 = "Vanity";
var annotation = (kind, message, title = "") => `::${kind}${title ? ` title=${escapeProperty(title)}` : ""}::${escape(message)}`;
var printWarning = (log) => (m, { title = TOPIC2 } = {}) => log(annotation("warning", m, title));
var printNotice = (log) => (m) => log(annotation("notice", m));
var md = (s) => String(s).replace(/\s*[\r\n]+\s*/g, " ").replace(/[\\`*[\]<>|]/g, (c) => `\\${c}`);
function code(s) {
  const text = String(s).replace(/\s*[\r\n]+\s*/g, " ");
  const fence = "`".repeat(Math.max(0, ...(text.match(/`+/g) || []).map((x) => x.length)) + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}
function attention(warnings) {
  if (!warnings.length) return "";
  const bullets = warnings.map(({ message, title = TOPIC2, command }) => {
    const at = command ? String(message).indexOf(command) : -1;
    const text = !command ? md(message) : at < 0 ? `${md(message)} ${code(command)}` : `${md(message.slice(0, at))}${code(command)}${md(message.slice(at + command.length))}`;
    return `- **${md(title)}**: ${text}`;
  });
  return `### Needs attention

${bullets.join("\n")}

`;
}

// scripts/describe.mjs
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

// scripts/publish.mjs
import { readFileSync as readFileSync5 } from "node:fs";

// scripts/gate.mjs
var VARIABLE = "PUB_VANITY";
var FORM = '{"<repository id>": "owner/repo"}';
var ID2 = /^[1-9][0-9]*$/;
var OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
var isId2 = (key) => ID2.test(key) && Number.isSafeInteger(Number(key));
function gateOf(value) {
  let gate;
  try {
    gate = JSON.parse(value);
  } catch {
    return { error: `${VARIABLE} is not valid JSON; the gate is ${FORM}` };
  }
  if (!gate || typeof gate !== "object" || Array.isArray(gate)) return { error: `${VARIABLE} is not a JSON object; the gate is ${FORM}` };
  if (!Object.keys(gate).every(isId2)) return { error: `${VARIABLE}: a key is not a repository id; the gate is ${FORM}` };
  if (!Object.values(gate).every((v) => typeof v === "string" && OWNER_REPO.test(v))) return { error: `${VARIABLE}: a value is not an owner/repo string; the gate is ${FORM}` };
  return { gate };
}
function decide(gate, { repositoryId, repository }) {
  const key = String(repositoryId);
  if (!Object.hasOwn(gate, key)) return { admitted: false, stale: false };
  return { admitted: true, stale: gate[key].toLowerCase() !== String(repository).toLowerCase() };
}
var orgOf = (catalog) => catalog.split("/")[0];
var GUARD = 'type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string")';
var NOT_FORM = 'error("PUB_VANITY is not of the form {\\"<repository id>\\": \\"owner/repo\\"}, the earlier form perhaps; rewrite it first")';
var MERGE = `if ${GUARD} then . + {($id): $r} else ${NOT_FORM} end`;
var UNMERGE = `if ${GUARD} then del(.[$id]) else ${NOT_FORM} end`;
function registration({ catalog, repository, first = false }) {
  const org = orgOf(catalog);
  const id = `id="$(gh api repos/${repository} -q .id)"`;
  const check2 = `gh variable get ${VARIABLE} --org ${org} | jq -e --arg id "$id" '.[$id] != null'`;
  if (first) {
    return `${id} && cid="$(gh api repos/${catalog} -q .id)" && v="$(jq -cn --arg id "$id" --arg r ${repository} '{($id): $r}')" && gh api -X POST orgs/${org}/actions/variables -f name=${VARIABLE} -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" && ${check2}`;
  }
  return `${id} && v="$(gh variable get ${VARIABLE} --org ${org})" && v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r ${repository} '${MERGE}')" && gh api -X PATCH orgs/${org}/actions/variables/${VARIABLE} -f value="$v" && ${check2}`;
}
async function admitted({ rest, catalog, repository, repositoryId }) {
  let found = null;
  try {
    for (let page = 1; page <= 50 && found === null; page++) {
      const res = await rest("GET", `/repos/${catalog}/actions/organization-variables?per_page=30&page=${page}`);
      if (!res) return { status: "refused", reason: `${catalog}: the organization variables are not readable (404); install the App on it, then run the job again` };
      const vars = res.variables ?? [];
      found = vars.find((v) => v.name === VARIABLE) ?? null;
      if (!vars.length || page * 30 >= (res.total_count ?? 0)) break;
    }
  } catch (err) {
    const status = Number(err?.status ?? 0);
    if (status === 401 || status === 403) {
      return {
        status: "refused",
        reason: `${catalog}: the token cannot read the organization variables shared with it (${status}); grant the App the repository permission Variables: read and mint the token without permission-* inputs, or wait out a rate limit, then run the job again`
      };
    }
    return { status: "refused", reason: `${catalog}: the organization variables could not be read (${status || "no response"}); run the job again` };
  }
  if (!found) {
    return {
      status: "refused",
      reason: `${catalog} has no ${VARIABLE} shared with it, so it admits no repository. The owner of ${orgOf(catalog)} creates it with the first repository: ${registration({ catalog, repository, first: true })}. Then run the job again.`
    };
  }
  const parsed = gateOf(found.value);
  if (parsed.error) return { status: "refused", reason: `${catalog}: ${parsed.error}; the owner fixes the variable` };
  const command = registration({ catalog, repository });
  const d = decide(parsed.gate, { repositoryId, repository });
  if (!d.admitted) {
    return { status: "refused", reason: `${catalog} does not admit ${repository} (repository ${repositoryId}). The owner admits it: ${command}. Then run the job again.` };
  }
  return {
    status: "admitted",
    warning: d.stale ? `${catalog} admits ${repository} by its id, but the value of its key in ${VARIABLE} does not name ${repository}; the owner may bring it up to date: ${command}` : null,
    command: d.stale ? command : null
  };
}

// scripts/publish.mjs
var ATTEMPTS = 5;
var WRITER = `octomation/vanity-action@v${JSON.parse(readFileSync5(new URL("../package.json", import.meta.url), "utf8")).version}`;
var sleep2 = (ms) => new Promise((resolve3) => setTimeout(resolve3, ms));
var refuse2 = (message) => {
  throw new RefusedError(message);
};
var backoff = (attempt) => 1e3 * 2 ** (attempt - 1) + Math.floor(Math.random() * 500);
async function releaseCommit(rest, repository, tag) {
  const fix = `replace it with an annotated tag signed by a key of your GitHub account: git tag -s ${tag}`;
  const ref = await rest("GET", `/repos/${encodePath(repository)}/git/ref/tags/${encodePath(tag)}`);
  if (!ref) refuse2(`${repository}: tag ${tag} not found`);
  if (ref.object.type !== "tag") refuse2(`${tag}: a lightweight tag; release tags are annotated and signed, ${fix}`);
  const obj = await rest("GET", `/repos/${encodePath(repository)}/git/tags/${ref.object.sha}`);
  if (!obj) refuse2(`${tag}: tag object ${ref.object.sha} not found`);
  if (obj.tag !== tag) refuse2(`${tag}: the ref points at the tag object of ${JSON.stringify(obj.tag)}; ${fix}`);
  if (obj.object?.type !== "commit") refuse2(`${tag}: points at a ${obj.object?.type}, not a commit; ${fix}`);
  if (!obj.verification?.verified) {
    refuse2(`${tag}: GitHub does not verify its signature (${obj.verification?.reason || "unsigned"}); ${fix}`);
  }
  return obj.object.sha;
}
async function headOf(rest, catalog) {
  const ref = await rest("GET", `/repos/${catalog}/git/ref/heads/main`);
  if (!ref) refuse2(`${catalog}: no main branch, or the token can't read it`);
  return ref.object.sha;
}
async function catalogState(rest, catalog, blobs, name) {
  const oid2 = await headOf(rest, catalog);
  const tree = await rest("GET", `/repos/${catalog}/git/trees/${oid2}?recursive=1`);
  if (!tree) refuse2(`${catalog}@${oid2}: tree not found`);
  if (tree.truncated) refuse2(`${catalog}@${oid2}: the tree is too large to read in one request`);
  const files = /* @__PURE__ */ new Map();
  const card2 = /* @__PURE__ */ new Map();
  let ownership = null;
  const own = `${cardDir(name)}/`;
  const ownHistory = `${historyDir(name)}/`;
  const mark = `revoked/${name}.json`;
  const read = async (item) => {
    if (!blobs.has(item.sha)) {
      const blob = await rest("GET", `/repos/${catalog}/git/blobs/${item.sha}`);
      if (!blob) refuse2(`${catalog}: blob ${item.sha} of ${item.path} not found`);
      blobs.set(item.sha, Buffer.from(blob.content, blob.encoding === "utf-8" ? "utf8" : "base64"));
    }
    return blobs.get(item.sha);
  };
  for (const item of tree.tree) {
    if (item.type === "tree") continue;
    if (item.path === FILE) {
      ownership = item.type === "blob" && item.mode !== "120000" ? await read(item) : false;
      continue;
    }
    const mine = item.path.startsWith(own) && !item.path.slice(own.length).includes("/") || item.path.startsWith(ownHistory) && !item.path.slice(ownHistory.length).includes("/") || item.path === mark;
    if (mine) {
      card2.set(item.path, item.type === "blob" && item.mode !== "120000" ? await read(item) : null);
      continue;
    }
    if (!item.path.startsWith(`${MODULES}/`)) continue;
    if (item.type !== "blob" || item.mode === "120000") {
      files.set(item.path, Buffer.from(`not a regular file (${item.type} ${item.mode})`));
      continue;
    }
    files.set(item.path, await read(item));
  }
  return { oid: oid2, files, card: card2, ownership };
}
function owning(catalog, ownership, name, records, id, label) {
  if (ownership === false) refuse2(`${catalog}: ${FILE} is not a regular file; a maintainer repairs it`);
  let entries;
  try {
    entries = readOwnership(ownership, { isName });
  } catch (err) {
    if (err instanceof OwnershipError) refuse2(`${catalog}: ${err.message}`);
    throw err;
  }
  const c = claim(entries, name, id, label);
  if (c.status === "held") refuse2(heldBy(name, c.entry));
  const line = entries.get(name);
  for (const r of records) {
    if (line && String(r.id) !== line.id) refuse2(`${catalog}: ${notHolder(r.path, r.id, name, line)}`);
    if (!line && r.id !== id) refuse2(`${catalog}: ${r.path} is of repository ${r.id}, and ${FILE} has no line of ${name}; the showcase is inconsistent, a maintainer fixes it`);
  }
  return c.status === "yours" ? null : { bytes: Buffer.from(formatOwnership(c.entries)), notice: c.notice };
}
async function tagCommit2(rest, catalog, tag) {
  const ref = await rest("GET", `/repos/${catalog}/git/ref/tags/${encodePath(tag)}`);
  if (!ref) return null;
  if (ref.object.type === "commit") return ref.object.sha;
  const obj = await rest("GET", `/repos/${catalog}/git/tags/${ref.object.sha}`);
  return obj?.object?.type === "commit" ? obj.object.sha : refuse2(`${catalog}: tag ${tag} does not point at a commit`);
}
async function entryAt(rest, catalog, module, ref) {
  const res = await rest("GET", `/repos/${catalog}/contents/${encodePath(entryPath(module))}?ref=${encodeURIComponent(ref)}`);
  if (!res || res.type !== "file") return null;
  let content = res.content;
  let encoding = res.encoding;
  if (encoding !== "base64") {
    const blob = await rest("GET", `/repos/${catalog}/git/blobs/${res.sha}`);
    if (!blob) return null;
    content = blob.content;
    encoding = blob.encoding;
  }
  try {
    return JSON.parse(Buffer.from(content, encoding === "utf-8" ? "utf8" : "base64").toString("utf8"));
  } catch {
    return null;
  }
}
async function onMain(rest, catalog, sha, head) {
  if (sha === head) return true;
  const cmp = await rest("GET", `/repos/${catalog}/compare/${sha}...${head}`);
  return cmp?.status === "ahead" || cmp?.status === "identical";
}
async function publication(rest, catalog, module, version, head) {
  const path2 = encodeURIComponent(entryPath(module));
  let found = null;
  for (let page = 1; ; page++) {
    const commits = await rest("GET", `/repos/${catalog}/commits?sha=${head}&path=${path2}&per_page=100&page=${page}`);
    for (const c of commits || []) {
      const e = await entryAt(rest, catalog, module, c.sha);
      if (e?.version === version) {
        found = { sha: c.sha, entry: e, verified: !!c.commit?.verification?.verified };
      } else if (found) {
        return found;
      }
    }
    if (!commits || commits.length < 100) break;
  }
  return found;
}
async function requireVerified(rest, catalog, oid2, wait) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const c = await rest("GET", `/repos/${catalog}/commits/${oid2}`);
    if (c?.commit?.verification?.verified) return;
    if (attempt < 6) await wait(2e3 * attempt);
  }
  refuse2(`${catalog}@${oid2}: GitHub does not report the commit as verified; refusing to tag it`);
}
async function createTag(rest, catalog, tag, oid2, module, same2) {
  try {
    await rest("POST", `/repos/${catalog}/git/refs`, { ref: `refs/tags/${tag}`, sha: oid2 });
    return oid2;
  } catch (err) {
    if (err.status !== 422) throw err;
  }
  const existing = await tagCommit2(rest, catalog, tag);
  if (!existing) refuse2(`${catalog}: creating ${tag} failed, and the tag doesn't exist`);
  if (existing === oid2) return oid2;
  const published = await entryAt(rest, catalog, module, existing);
  if (!published || !same2(published) || !await onMain(rest, catalog, existing, await headOf(rest, catalog))) {
    refuse2(`${tag} was created concurrently on ${existing} with another release`);
  }
  return existing;
}
var sameRepository = (a, b) => a.toLowerCase() === b.toLowerCase();
var isStale = (err) => (err.graphql || []).some((e) => e.type === "STALE_DATA" || /expected branch to point to/i.test(e.message || ""));
var CREATE_COMMIT = `
mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url }
  }
}`;
function diff(before2, after) {
  const a = before2 ? before2.split("\n") : [];
  const b = after.split("\n");
  if (a.length * b.length > 4e6) return [...a.map((l) => `- ${l}`), ...b.map((l) => `+ ${l}`)].join("\n");
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i2 = n - 1; i2 >= 0; i2--) for (let j2 = m - 1; j2 >= 0; j2--) lcs[i2][j2] = a[i2] === b[j2] ? lcs[i2 + 1][j2 + 1] + 1 : Math.max(lcs[i2 + 1][j2], lcs[i2][j2 + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      out.push(`  ${a[i]}`);
      i++;
      j++;
    } else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) out.push(`+ ${b[j++]}`);
    else out.push(`- ${a[i++]}`);
  }
  return out.join("\n");
}
async function publish(opts, deps = {}) {
  const log = deps.log || console.log;
  const notice = deps.notice || printNotice(log);
  const warn = deps.warn || printWarning(log);
  const wait = deps.wait || sleep2;
  const cat = deps.catalogClient || client(opts.token);
  const src = deps.sourceClient || client(opts.githubToken);
  const catalog = opts.catalog;
  const tag = opts.sourceTag;
  const caller = opts.callerRepository;
  if (!caller || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(caller)) throw new UsageError(`the caller repository ${caller} is not owner/name`);
  if (!catalog) throw new UsageError("catalog-repository is required: the catalog to publish into, owner/name");
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(catalog)) throw new UsageError(`catalog-repository ${catalog} is not owner/name`);
  const v = parseVersion(tag);
  if (v?.pre.length) {
    notice(`${tag} is a prerelease: the catalog keeps stable releases only, nothing to publish`);
    return { decision: "skip", changed: false, "catalog-commit": "" };
  }
  const mark = v ? await releaseMark(src.rest, caller, tag) : null;
  if (mark) {
    notice(`the release ${tag} is marked a ${mark}: the catalog keeps stable releases only, nothing to publish`);
    return { decision: "skip", changed: false, "catalog-commit": "" };
  }
  if (opts.name) checkName(opts.name);
  if (!["auto", "all", "root"].includes(opts.packages || "auto")) throw new UsageError(`packages must be auto, all or root, not ${opts.packages}`);
  const meta = await repositoryMetadata(src.rest, caller);
  if (opts.repositoryId && Number(opts.repositoryId) !== meta.id) {
    refuse2(`${caller} has id ${meta.id}, but the workflow runs in repository ${opts.repositoryId}`);
  }
  const scope = resolveScope(opts.packages || "auto", meta.visibility);
  const root = deps.localModule ? opts.workspace : checkoutRoot(opts.workspace);
  if (!root) refuse2(`${opts.workspace}: not a git checkout; check out the repository at the workspace root first`);
  const head = deps.head || git(root, ["rev-parse", "HEAD"]);
  if (opts.sourceSha && opts.sourceSha !== head) refuse2(`source-sha ${opts.sourceSha} is not the checked out commit ${head}`);
  const local = (deps.localModule || localModule)(root, { commit: head, scope: "all", main: true });
  const skip = (message) => {
    warn(message);
    log("decision: skip");
    return { decision: "skip", changed: false, module: local.module, "entry-path": "", "catalog-commit": "", "catalog-tag": "", "card-path": "" };
  };
  const showcase = deps.showcase || await readShowcase(cat.rest, catalog);
  if (showcase.problem) refuse2(showcase.problem);
  const host = showcase.host;
  if (!inHost(local.module, host)) {
    return skip(`${local.module} is not a module of ${host}, the site of ${catalog}: nothing to publish. Remove the vanity job, or declare a ${host} module path in go.mod.`);
  }
  if (meta.template) {
    const claimed = await entryAt(cat.rest, catalog, local.module, "main");
    if (claimed && sameRepository(claimed.repository, `https://github.com/${meta.template}`) && !sameRepository(claimed.repository, `https://github.com/${caller}`)) {
      return skip(`${local.module} belongs to ${meta.template}, the template this repository was generated from: nothing to publish. Rename the module in go.mod, or remove the vanity job.`);
    }
  }
  if (!v) throw new UsageError(`tag ${tag}: release tags look like vX.Y.Z`);
  const name = checkName(opts.name || caller.split("/")[1], opts.name ? null : caller.split("/")[1]);
  const released = deps.releaseCommit ? await deps.releaseCommit(caller, tag) : await releaseCommit(src.rest, caller, tag);
  if (released !== head) refuse2(`${tag} points at ${released}, but the checkout is at ${head}; check out the tag`);
  const problem = majorProblem(local.module, tag);
  if (problem) refuse2(problem);
  const entryFor = (s) => ({
    schema: SCHEMA,
    name,
    module: local.module,
    repository: `https://github.com/${caller}`,
    branch: meta.branch,
    visibility: meta.visibility,
    scope: s,
    packages: s === "root" ? [""] : local.packages,
    topics: byteSort(new Set(meta.topics)),
    version: tag,
    commit: local.commit
  });
  const entry = entryFor(scope);
  const problems = checkEntry({ ...entry, repository: "https://github.com/o/r", branch: "main", visibility: "public", topics: [] });
  if (problems.length) refuse2(problems.join("; "));
  const sameRelease = (published) => {
    const s = opts.packages === "auto" || !opts.packages ? published.scope : scope;
    return identity(published) === identity(s === "all" || s === "root" ? entryFor(s) : entry);
  };
  const path2 = entryPath(entry.module);
  const ctag = catalogTag(name, tag);
  const base = { module: entry.module, "entry-path": path2, name, scope, packageCount: entry.packages.length, version: tag };
  log(`${entry.module} ${tag} (${name}): scope ${scope}, ${entry.packages.length} package(s), commit ${entry.commit}`);
  const owned2 = await entryAt(cat.rest, catalog, entry.module, "main");
  if (typeof owned2?.name === "string" && owned2.name !== name) {
    refuse2(`${entry.module} is published under the name ${owned2.name}, not ${name}; set the name input to ${owned2.name}, or a maintainer renames it`);
  }
  const gate = await admitted({ rest: cat.rest, catalog, repository: caller, repositoryId: meta.id });
  if (gate.status !== "admitted") refuse2(gate.reason);
  log(`${catalog} admits ${caller} (repository ${meta.id})`);
  if (gate.warning) warn(gate.warning, { title: VARIABLE, command: gate.command });
  const public_ = meta.visibility === "public";
  const neighbors = public_ ? await neighborsOf(opts.links, catalog, { cue: deps.cue, vetMany: deps.vetMany, warn, notice }) : [];
  if (!public_) log(`${caller} is ${meta.visibility}: the catalog is public, the module gets an entry and no card`);
  let built = null;
  let release_ = null;
  const cardOfRelease = async (packages) => {
    if (built && JSON.stringify(built.card.packages) === JSON.stringify(packagesOf(entry.module, packages))) return built;
    if (!release_) {
      const repo = repoOf(await src.rest("GET", `/repos/${encodePath(caller)}`));
      const release = await releaseOf(src.rest, caller, tag, { sha: head });
      const files2 = (deps.files || commitFiles)(root, head);
      const { core: core2, diagnostics } = coreOf({ repo, release, ...files2 });
      report(name, diagnostics, warn);
      release_ = { core: core2, files: files2 };
    }
    const { core, files } = release_;
    const record = card({ core, profile: "published", writtenBy: opts.writtenBy || WRITER, name, module: entry.module, mainPackages: mainPackagesOf(entry.module, local.mains || []), packages, neighbors });
    const bytes = canonical(record);
    const cue = deps.cue || await ensureCue();
    const problems2 = (deps.vet || vet)(cue, bytes, "#VanityRecord");
    if (problems2.length) refuse2(`the card does not pass #VanityRecord of the contract:
${problems2.join("\n")}`);
    built = { card: record, bytes: Buffer.from(bytes), thumb: core.thumb ? files.thumb : null };
    return built;
  };
  const blobs = /* @__PURE__ */ new Map();
  const done = (decision, fields) => {
    const out = { ...base, decision, changed: false, "catalog-commit": "", "catalog-tag": "", "card-path": "", "history-path": "", ...fields };
    log(`decision: ${decision}${opts.dryRun ? " (dry run, nothing written)" : ""}`);
    return out;
  };
  const hpath = historyPath(name, tag);
  const now = () => utcSecond((deps.now ? deps.now() : /* @__PURE__ */ new Date()).toISOString());
  const heldHistory = (state) => {
    const b = state.card.get(hpath);
    if (!b) return null;
    try {
      return JSON.parse(b.toString("utf8"));
    } catch {
      return null;
    }
  };
  const dateOf = async (sha) => {
    const c = await cat.rest("GET", `/repos/${catalog}/commits/${sha}`);
    const d = c?.commit?.committer?.date;
    return d ? utcSecond(d) : now();
  };
  for (let attempt = 1; ; attempt++) {
    const tagged = await tagCommit2(cat.rest, catalog, ctag);
    if (tagged) {
      const published = await entryAt(cat.rest, catalog, entry.module, tagged);
      if (!published || published.name !== name) {
        refuse2(`${ctag} already exists on ${tagged} for another module: the name ${name} belongs to another module, set the name input`);
      }
      if (!sameRelease(published)) {
        refuse2(`${ctag} already exists on ${tagged} with another release of ${entry.module}; a published release is frozen, ship a new version`);
      }
      if (!await onMain(cat.rest, catalog, tagged, await headOf(cat.rest, catalog))) {
        refuse2(`${ctag} points at ${tagged}, which is not on main of ${catalog}; a maintainer has to look at it`);
      }
      if (published.repository.toLowerCase() !== entry.repository.toLowerCase()) {
        warn(`${ctag} was published from ${published.repository}, not ${entry.repository}`);
      }
      log(`${ctag} is already published on ${tagged}`);
    }
    const state = await catalogState(cat.rest, catalog, blobs, name);
    const raw = state.files.get(path2);
    let current = null;
    if (raw) {
      const { entry: e, errors } = parseEntry(raw, path2);
      if (errors.length) refuse2(`${catalog}: ${errors.join("; ")}; a maintainer has to fix it`);
      current = e;
    }
    if (tagged && !current) refuse2(`${ctag} exists, but main of ${catalog} holds no ${path2}; a maintainer has to look at it`);
    if (current) {
      let renamed = false;
      if (current.repository.toLowerCase() !== entry.repository.toLowerCase()) {
        const was = /^https:\/\/github\.com\/(.+)$/.exec(current.repository)?.[1];
        const old = was ? await src.rest("GET", `/repos/${encodePath(was)}`).catch(() => null) : null;
        renamed = old?.id === meta.id;
      }
      if (renamed) log(`${entry.module}: ${current.repository} is ${entry.repository} now, the same repository ${meta.id}; the entry keeps its URL, the card follows`);
      if (!renamed && current.repository.toLowerCase() !== entry.repository.toLowerCase()) {
        if (tagged) {
          warn(`${entry.module} is claimed by ${current.repository} now; ${ctag} stays, nothing is republished from ${entry.repository}`);
          return done("unchanged", { "catalog-tag": ctag });
        }
        refuse2(`${entry.module} is claimed by ${current.repository}; a maintainer moves it to ${entry.repository}`);
      }
      if (current.name !== entry.name) {
        refuse2(`${entry.module} is published under the name ${current.name}, not ${entry.name}; set the name input to ${current.name}, or a maintainer renames it`);
      }
      if (!renamed || !current.version || compareStable(tag, current.version) <= 0) entry.repository = current.repository;
    }
    if (state.card.has(`revoked/${name}.json`)) refuse2(`${name} is revoked in ${catalog}; a maintainer lifts the revocation first`);
    const heldH = heldHistory(state);
    const order = current?.version ? compareStable(tag, current.version) : 1;
    const additions2 = [];
    const deletions = [];
    const put = (p, bytes, held) => {
      if (held && Buffer.from(held).equals(bytes)) return false;
      additions2.push({ path: p, contents: Buffer.from(bytes).toString("base64") });
      log(`${p}:
${diff(held ? Buffer.from(held).toString("utf8") : "", Buffer.from(bytes).toString("utf8"))}`);
      return true;
    };
    const records = [];
    for (const [p, b] of state.card) {
      if (!p.startsWith(`${historyDir(name)}/`) || p.slice(historyDir(name).length + 1).includes("/")) continue;
      if (!b) refuse2(`${p} is not a regular file; a maintainer repairs it`);
      let other;
      try {
        other = JSON.parse(Buffer.from(b).toString("utf8"));
      } catch {
        other = null;
      }
      if (!other || typeof other !== "object" || Array.isArray(other)) refuse2(`${p} is not a JSON object; a maintainer repairs it`);
      if (!Number.isSafeInteger(other.repository_id) || other.repository_id <= 0) refuse2(`${p} names no repository_id of a repository; a maintainer repairs it`);
      records.push({ path: p, id: other.repository_id });
    }
    if (state.card.has(cardPath(name))) {
      const b = state.card.get(cardPath(name));
      let held = null;
      try {
        held = b ? JSON.parse(Buffer.from(b).toString("utf8")) : null;
      } catch {
        held = null;
      }
      const id = held && typeof held === "object" && !Array.isArray(held) ? held.repository_id : void 0;
      if (!Number.isSafeInteger(id) || id <= 0) refuse2(`${cardPath(name)} is not a card whose repository can be read; a maintainer repairs it`);
      records.push({ path: cardPath(name), id });
    }
    const claimed = owning(catalog, state.ownership, name, records, meta.id, caller);
    const dropPrivate = () => {
      for (const p of state.card.keys()) {
        if (p.startsWith("revoked/")) continue;
        deletions.push({ path: p });
        log(`${p}: removed, the module is ${entry.visibility}; a card is public`);
      }
    };
    const historyFor = async (c, held) => {
      if (held && held.sha !== entry.commit) refuse2(`${hpath} holds ${tag} at ${held.sha}, this release is ${entry.commit}; a published release is frozen`);
      const listedAt = held ? held.listed_at ?? null : tagged ? await dateOf(tagged) : now();
      const h = historyOf(c, { listedAt });
      const bytes = Buffer.from(canonical(h));
      const problems2 = (deps.vet || vet)(deps.cue || await ensureCue(), bytes, "#VanityVersion");
      if (problems2.length) refuse2(`${hpath} does not pass #VanityVersion of the contract:
${problems2.join("\n")}`);
      return bytes;
    };
    let decision;
    if (order < 0) {
      const pub = await publication(cat.rest, catalog, entry.module, tag, state.oid);
      if (pub && !sameRelease(pub.entry)) {
        refuse2(`${entry.module} ${tag} was published on ${pub.sha} with another commit, scope or packages; a published release is frozen, ship a new version`);
      }
      if (!public_) {
        notice(`${entry.module} ${tag} is older than ${current.version}, and the module is ${meta.visibility}: no file of history`);
        return done("history", {});
      }
      if (!state.card.get(cardPath(name))) refuse2(`${cardPath(name)} is missing, so ${hpath} would have no card: publish ${current.version}, the current version, again first`);
      const card2 = await cardOfRelease(entry.packages);
      put(hpath, await historyFor({ ...card2.card, profile: "published" }, heldH), state.card.get(hpath));
      decision = "history";
    } else if (order === 0) {
      const pub = await publication(cat.rest, catalog, entry.module, tag, state.oid);
      if (!pub) refuse2(`${entry.module} ${tag} is on main, but no commit on main wrote it; a maintainer has to look at it`);
      if (!sameRelease(pub.entry)) {
        refuse2(`${entry.module} ${tag} was published on ${pub.sha} with another commit, scope or packages; a published release is frozen, ship a new version`);
      }
      if (identity(current) !== identity(pub.entry)) {
        refuse2(`${entry.module} ${tag} on main holds another commit, scope or packages than its publication ${pub.sha}; a published release is frozen, a maintainer has to look at it`);
      }
      if (current.visibility !== entry.visibility) {
        log(`${path2}: ${current.visibility} is ${entry.visibility} now; the entry follows, the artifact stays`);
        put(path2, Buffer.from(format({ ...current, visibility: entry.visibility })), raw);
      } else if (format(current) !== format(entry)) log(`${path2}: the repository metadata changed since ${tag} was published; the entry is the artifact and stays`);
      decision = "again";
    } else {
      const bytes = format(entry);
      const files = new Map(state.files);
      files.set(path2, Buffer.from(bytes));
      const errors = checkCatalog(files, host);
      if (errors.length) refuse2(`the catalog with this entry is invalid: ${errors.join("; ")}`);
      const problems2 = (deps.vet || vet)(deps.cue || await ensureCue(), bytes, "#VanityEntry");
      if (problems2.length) refuse2(`${path2} does not pass #VanityEntry of the contract:
${problems2.join("\n")}`);
      base.progress = catalogProgress(files).text;
      log(`${base.progress}${opts.dryRun ? " (with this release)" : ""}`);
      put(path2, Buffer.from(bytes), raw);
      decision = "publish";
    }
    if (order >= 0) {
      if (public_) {
        const card2 = await cardOfRelease(order > 0 ? entry.packages : current.packages);
        const cpath2 = cardPath(name);
        const ppath = picturePath(name);
        const hbytes = await historyFor(card2.card, heldH);
        put(cpath2, card2.bytes, state.card.get(cpath2));
        if (card2.thumb) {
          const picture = state.card.get(ppath);
          if (!picture || !picture.equals(card2.thumb)) additions2.push({ path: ppath, contents: card2.thumb.toString("base64") });
          log(`${ppath}: ${card2.thumb.length} bytes${picture && picture.equals(card2.thumb) ? ", unchanged" : ""}`);
        } else if (state.card.has(ppath)) {
          deletions.push({ path: ppath });
          log(`${ppath}: removed, the release has no picture that passes the check`);
        }
        put(hpath, hbytes, state.card.get(hpath));
      } else dropPrivate();
    }
    {
      const after = (p) => {
        if (deletions.some((x) => x.path === p)) return null;
        const a = additions2.findLast((x) => x.path === p);
        const b = a ? Buffer.from(a.contents, "base64") : state.card.get(p) ?? state.files.get(p);
        return b ? JSON.parse(Buffer.from(b).toString("utf8")) : null;
      };
      const c = after(cardPath(name));
      const e = after(path2);
      const h = c?.tag && c.tag === e?.version ? after(historyPath(name, c.tag)) : null;
      if (c && h) {
        const want = historyOf(c, {});
        const differ = ["profile", "repository_id", "tag", "sha", "published_at", "slogan", "links", "notes", "written_by", "module", "main_packages"].filter((k) => JSON.stringify(k === "links" ? { release: h.links?.release } : h[k]) !== JSON.stringify(want[k]));
        if (differ.length) refuse2(`${historyPath(name, c.tag)} would differ from ${cardPath(name)} in ${differ.join(", ")}; a maintainer has to look at it`);
      }
    }
    if (claimed) {
      put(FILE, claimed.bytes, state.ownership);
      if (opts.dryRun) log(`would write ${FILE}: ${claimed.notice}`);
    }
    const cpath = public_ ? cardPath(name) : "";
    const outPaths = { "card-path": order >= 0 ? cpath : "", "history-path": public_ ? hpath : "" };
    if (!additions2.length && !deletions.length) {
      log(`${entry.module} ${tag}: nothing changed`);
      return done("unchanged", { ...outPaths, "catalog-tag": tagged ? ctag : "" });
    }
    const outcome = decision === "again" ? "publish" : decision;
    if (opts.dryRun) return done(outcome, { ...outPaths, progress: base.progress });
    const packages = scope === "root" ? "root (1 package)" : `all (${entry.packages.length} packages)`;
    const verb = { publish: "publish", again: "republish", history: "add the history of" }[decision];
    let created;
    try {
      const data = await cat.graphql(CREATE_COMMIT, {
        input: {
          branch: { repositoryNameWithOwner: catalog, branchName: "main" },
          message: {
            headline: `chore(${name}): ${verb} ${tag}`,
            body: [
              `Source: ${caller}@${entry.commit} (${tag})`,
              `Module: ${entry.module}`,
              `Scope: ${packages}`,
              public_ ? order >= 0 ? `Card: ${cpath}${built?.thumb ? ` with ${picturePath(name)}` : ""}` : "Card: unchanged, an older version" : "Card: none, the module is not public",
              ...public_ ? [`History: ${hpath}`] : [],
              ...claimed ? [`Ownership: ${claimed.notice}`] : [],
              `Written-by: ${opts.writtenBy || WRITER}`
            ].join("\n")
          },
          expectedHeadOid: state.oid,
          fileChanges: deletions.length ? { additions: additions2, deletions } : { additions: additions2 }
        }
      });
      created = data.createCommitOnBranch.commit;
    } catch (err) {
      if (!isStale(err)) throw err;
      if (attempt >= ATTEMPTS) refuse2(`main of ${catalog} kept moving; ${ATTEMPTS} attempts failed, run it again`);
      log(`main moved while publishing (attempt ${attempt}); retrying`);
      await wait(backoff(attempt));
      continue;
    }
    await requireVerified(cat.rest, catalog, created.oid, wait);
    if (claimed) notice(claimed.notice);
    if (decision !== "publish") {
      log(`${decision === "history" ? "added the history in" : "published again in"} ${created.url}`);
      return done(outcome, { ...outPaths, changed: true, "catalog-commit": created.oid, "catalog-tag": decision === "again" && tagged ? ctag : "" });
    }
    const oid2 = await createTag(cat.rest, catalog, ctag, created.oid, entry.module, (e) => identity(e) === identity(entry));
    log(`published ${created.url} as ${ctag}`);
    return done("publish", { ...outPaths, changed: true, "catalog-commit": oid2, "catalog-tag": ctag, progress: base.progress });
  }
}

// scripts/action.mjs
var VERSION = JSON.parse(readFileSync6(new URL("../package.json", import.meta.url), "utf8")).version;
var input = (name, env = process.env) => (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] || "").trim();
var OUTPUTS = ["decision", "changed", "catalog-commit", "catalog-tag", "card-path", "history-path", "module", "name", "entry-path", "link"];
var FOREIGN = {
  check: ["catalog-repository", "token", "dry-run", "links", "link-file", "source-sha"],
  publish: ["event-file", "repository-file", "link-file"],
  link: ["event-file", "repository-file", "dry-run", "links", "source-sha"]
};
function writeOutputs(out, env) {
  if (!env.GITHUB_OUTPUT) return;
  const lines = OUTPUTS.filter((k) => out[k] !== void 0).map((k) => {
    const value = String(out[k]);
    if (!/[\r\n]/.test(value)) return `${k}=${value}
`;
    const eof = `EOF_${Math.random().toString(36).slice(2)}`;
    return `${k}<<${eof}
${value}
${eof}
`;
  });
  appendFileSync(env.GITHUB_OUTPUT, lines.join(""));
}
function summaryOf(out, dryRun) {
  const cell = (s) => String(s ?? "").replace(/[|\r\n<>`]/g, " ");
  const rows = [
    "| Module | Decision | Scope | Packages | Catalog tag |",
    "|:--|:--|:--|--:|:--|",
    `| \`${cell(out.module)}\` ${cell(out.version)} | ${cell(out.decision)}${dryRun ? " (dry run)" : ""} | ${cell(out.scope)} | ${cell(out.packageCount)} | ${cell(out["catalog-tag"]) || "\u2014"} |`
  ];
  const progress = out.progress ? `
${cell(out.progress)}${dryRun ? " (with this release)" : ""}
` : "";
  const card2 = out["card-path"] ? `
Card: \`${cell(out["card-path"])}\`${dryRun ? " (with this release)" : ""}
` : "";
  return `### Vanity

${rows.join("\n")}
${progress}${card2}`;
}
async function latestRelease(rest, repository) {
  let best = null;
  for (let page = 1; ; page++) {
    const releases = await rest("GET", `/repos/${repository}/releases?per_page=100&page=${page}`);
    for (const r of releases || []) {
      if (r.draft || r.prerelease || !/^v\d+\.\d+\.\d+$/.test(r.tag_name || "") || !isStable(r.tag_name)) continue;
      if (!best || compareStable(r.tag_name, best) > 0) best = r.tag_name;
    }
    if (!releases || releases.length < 100) break;
  }
  return best;
}
async function releasedTag(env, deps, command) {
  const given = input("tag", env);
  if (given) return given;
  const tag = await latestRelease((deps.sourceClient || client(input("github-token", env))).rest, env.GITHUB_REPOSITORY);
  if (!tag) throw new UsageError(`${env.GITHUB_REPOSITORY} has no stable vX.Y.Z release to ${command}`);
  console.log(`tag: ${tag}, the latest stable release`);
  return tag;
}
async function main(env = process.env, given = {}) {
  const command = input("command", env) || "publish";
  const warnings = [];
  const print = given.warn || printWarning(given.log || console.log);
  const warn = (message, how = {}) => {
    warnings.push({ ...how, message });
    print(message, how);
  };
  const deps = { ...given, warn };
  let summary = "";
  try {
    if (command === "vet") {
      const root = resolve2(env.GITHUB_WORKSPACE || ".", input("path", env) || ".");
      const out = vetDir(deps.cue || await ensureCue({ env }), root);
      for (const problem of out.problems) console.log(annotation("error", problem));
      for (const warning2 of out.warnings) warn(warning2);
      const ok = out.problems.length === 0;
      writeOutputs({ decision: ok ? "pass" : "refuse", changed: false }, env);
      if (ok) console.log(`OK ${[...out.files.keys()].filter((path2) => path2.endsWith(".json")).length} records`);
      return ok ? 0 : 1;
    }
    if (!["check", "link", "publish"].includes(command)) {
      throw new UsageError(`command must be check, link, publish or vet, not ${command}`);
    }
    const foreign = FOREIGN[command].filter((n) => input(n, env) && !(n === "dry-run" && input(n, env) === "false"));
    if (foreign.length) throw new UsageError(`${command} does not take the input(s): ${foreign.join(", ")}`);
    requireTools();
    switch (command) {
      case "publish": {
        const missing = ["token", "catalog-repository"].filter((n) => !input(n, env));
        if (missing.length) throw new UsageError(`publish needs the input(s): ${missing.join(", ")}`);
        const tag = await releasedTag(env, deps, "publish");
        if (!/^[1-9]\d*$/.test(env.GITHUB_REPOSITORY_ID || "")) throw new UsageError("GITHUB_REPOSITORY_ID is not set; publish runs in GitHub Actions");
        const dry = input("dry-run", env) || "false";
        if (!["true", "false"].includes(dry)) throw new UsageError(`dry-run must be true or false, not ${dry}`);
        const out = await publish(
          {
            workspace: env.GITHUB_WORKSPACE || process.cwd(),
            token: input("token", env),
            githubToken: input("github-token", env),
            sourceTag: tag,
            links: input("links", env),
            sourceSha: input("source-sha", env),
            callerRepository: env.GITHUB_REPOSITORY,
            repositoryId: env.GITHUB_REPOSITORY_ID,
            catalog: input("catalog-repository", env),
            name: input("name", env),
            packages: input("packages", env) || "auto",
            dryRun: dry === "true",
            writtenBy: `${env.GITHUB_ACTION_REPOSITORY || "octomation/vanity-action"}@v${VERSION}`
          },
          deps
        );
        writeOutputs(out, env);
        summary = summaryOf(out, dry === "true");
        break;
      }
      case "check": {
        let out;
        try {
          out = check(
            {
              path: env.GITHUB_WORKSPACE || process.cwd(),
              eventFile: input("event-file", env),
              repositoryFile: input("repository-file", env),
              repository: env.GITHUB_REPOSITORY || void 0,
              repositoryId: env.GITHUB_REPOSITORY_ID || void 0,
              name: input("name", env),
              packages: input("packages", env) || "auto",
              tag: input("tag", env)
            },
            deps
          );
        } catch (err) {
          if (err.out) writeOutputs({ ...err.out, changed: false }, env);
          throw err;
        }
        writeOutputs({ ...out, changed: false }, env);
        summary = summaryOf({ ...out, scope: out.entry.scope, packageCount: out.entry.packages.length, version: out.version }, false);
        break;
      }
      case "link": {
        const catalog = input("catalog-repository", env);
        if (!catalog) throw new UsageError("link needs the input catalog-repository: the showcase the channel publishes into");
        const tag = await releasedTag(env, deps, "link");
        const file2 = input("link-file", env);
        const workspace = env.GITHUB_WORKSPACE || process.cwd();
        const target = file2 ? resolve2(workspace, file2) : "";
        if (target) rmSync5(target, { force: true });
        const out = await link(
          { path: workspace, repository: env.GITHUB_REPOSITORY, name: input("name", env), tag, showcase: catalog },
          { sourceClient: deps.sourceClient || client(input("github-token", env)), ...deps }
        );
        if (!out.link) {
          console.log(annotation("notice", `no link for ${tag}: ${out.reason}`));
          writeOutputs({ decision: "none", changed: false, link: "" }, env);
          break;
        }
        const bytes = linkBytes(out.link);
        console.log(bytes.trimEnd());
        if (target) {
          mkdirSync4(dirname3(target), { recursive: true });
          writeFileSync4(target, bytes);
        }
        writeOutputs({ decision: "link", changed: false, link: JSON.stringify(out.link), module: out.module }, env);
        break;
      }
    }
    return 0;
  } catch (err) {
    if (command === "vet") writeOutputs({ decision: "refuse", changed: false }, env);
    console.log(annotation("error", err.message));
    return err instanceof UsageError || err instanceof EventInputError ? 2 : 1;
  } finally {
    const text = attention(warnings) + summary;
    if (env.GITHUB_STEP_SUMMARY && text) appendFileSync(env.GITHUB_STEP_SUMMARY, text);
  }
}
function isMain() {
  try {
    return realpathSync2(process.argv[1]) === realpathSync2(fileURLToPath3(import.meta.url));
  } catch {
    return false;
  }
}
if (isMain()) process.exitCode = await main();
export {
  VERSION,
  escape,
  latestRelease,
  main,
  nextPatch
};
