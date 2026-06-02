/**
 * git-api-push.js — Push commits to GitHub via the REST API.
 *
 * Bypasses SSH / HTTPS git transport entirely. Useful when git port is blocked
 * but the GitHub API is reachable (e.g. DPI-filtered networks).
 *
 * Usage:
 *   node git-api-push.js "commit message" [file1 file2 ...]
 *
 * If no files given, stages all tracked changes (git diff --name-only).
 * Reads token from GITHUB_TOKEN env var or ~/.git-credentials.
 */

const https = require("https");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

// ── config ────────────────────────────────────────────────────────────────
const OWNER = "SamsonVacity";
const REPO = "chaodao-zhilian";
const BRANCH = "dev/deepseek-main";
const API_HOST = "api.github.com";

const COMMIT_MSG = process.argv[2];
const FILE_ARGS = process.argv.slice(3);

if (!COMMIT_MSG) {
  console.error("Usage: node git-api-push.js \"commit message\" [file1 ...]");
  process.exit(1);
}

// ── helpers ────────────────────────────────────────────────────────────────

function getToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const credFile = path.join(process.env.USERPROFILE || "~", ".git-credentials");
  if (fs.existsSync(credFile)) {
    const content = fs.readFileSync(credFile, "utf8");
    const m = content.match(/https:\/\/[^:]+:([^@]+)@github\.com/);
    if (m) return m[1];
  }
  throw new Error("No token found. Set GITHUB_TOKEN or configure ~/.git-credentials");
}

function apiRequest(method, apiPath, body = null) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: API_HOST,
      path: apiPath,
      method,
      headers: {
        "User-Agent": "CodeWhale/git-api-push",
        Authorization: "token " + TOKEN,
        Accept: "application/vnd.github+json",
      },
    };

    if (body) {
      const json = JSON.stringify(body);
      opts.headers["Content-Type"] = "application/json";
      opts.headers["Content-Length"] = Buffer.byteLength(json);
    }

    const req = https.request(opts, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data ? JSON.parse(data) : null);
        } else {
          reject(new Error(`API ${method} ${apiPath} → ${res.statusCode}: ${data}`));
        }
      });
    });

    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("timeout")); });
    req.setTimeout(30000);

    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// ── main ───────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n🚀 git-api-push → ${OWNER}/${REPO}:${BRANCH}\n`);

  // 1. determine files to commit
  let files;
  if (FILE_ARGS.length > 0) {
    files = FILE_ARGS;
  } else {
    try {
      const out = execSync("git diff --name-only HEAD", { encoding: "utf8", cwd: __dirname });
      files = out.trim().split("\n").filter(Boolean);
      if (files.length === 0) {
        const staged = execSync("git diff --name-only --cached", { encoding: "utf8", cwd: __dirname });
        files = staged.trim().split("\n").filter(Boolean);
      }
      if (files.length === 0) {
        const untracked = execSync("git ls-files --others --exclude-standard", { encoding: "utf8", cwd: __dirname });
        files = untracked.trim().split("\n").filter(Boolean);
      }
    } catch {
      console.log("⚠️  Could not detect changed files via git. Use explicit file paths.");
      process.exit(1);
    }
  }

  if (files.length === 0) {
    console.log("Nothing to commit.");
    process.exit(0);
  }

  console.log(`Files to commit (${files.length}):`);
  files.forEach((f) => console.log(`  📄 ${f}`));
  console.log();

  // 2. get current HEAD SHA
  console.log("Fetching current HEAD...");
  const ref = await apiRequest("GET", `/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
  const baseSha = ref.object.sha;
  console.log(`  HEAD: ${baseSha.substring(0, 7)}\n`);

  // 3. get base tree SHA
  const baseCommit = await apiRequest("GET", `/repos/${OWNER}/${REPO}/git/commits/${baseSha}`);
  const baseTreeSha = baseCommit.tree.sha;

  // 4. create blobs & build tree
  console.log("Creating blobs...");
  const treeItems = [];

  for (const file of files) {
    const filePath = path.resolve(__dirname, file);
    if (!fs.existsSync(filePath)) {
      console.log(`  ⚠️  ${file} — not found, skipping`);
      continue;
    }
    const content = fs.readFileSync(filePath, "utf8");
    const blob = await apiRequest("POST", `/repos/${OWNER}/${REPO}/git/blobs`, {
      content,
      encoding: "utf-8",
    });
    const normPath = file.replace(/\\/g, "/");
    treeItems.push({
      path: normPath,
      mode: "100644",
      type: "blob",
      sha: blob.sha,
    });
    console.log(`  ● ${normPath}  (${blob.sha.substring(0, 7)})`);
  }

  if (treeItems.length === 0) {
    console.log("No valid files to commit.");
    process.exit(0);
  }

  // 5. create tree
  console.log("\nCreating tree...");
  const tree = await apiRequest("POST", `/repos/${OWNER}/${REPO}/git/trees`, {
    base_tree: baseTreeSha,
    tree: treeItems,
  });
  console.log(`  tree: ${tree.sha.substring(0, 7)}`);

  // 6. create commit
  console.log("\nCreating commit...");
  const commit = await apiRequest("POST", `/repos/${OWNER}/${REPO}/git/commits`, {
    message: COMMIT_MSG,
    tree: tree.sha,
    parents: [baseSha],
  });
  console.log(`  commit: ${commit.sha.substring(0, 7)}`);

  // 7. update ref (push)
  console.log("\nUpdating ref (push)...");
  await apiRequest("PATCH", `/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, {
    sha: commit.sha,
    force: false,
  });

  console.log(`\n✅ Pushed to ${BRANCH}: ${commit.sha}`);
  console.log(`   https://github.com/${OWNER}/${REPO}/commit/${commit.sha}\n`);
}

// ── run ────────────────────────────────────────────────────────────────────

const TOKEN = getToken();
main().catch((err) => {
  console.error(`\n❌ ${err.message}`);
  process.exit(1);
});
