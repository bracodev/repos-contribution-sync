import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const projectRoot = process.cwd();
const envFile = path.join(projectRoot, ".env.sandbox");
const createScript = path.join(projectRoot, "scripts", "create-sandbox.sh");
const destroyScript = path.join(projectRoot, "scripts", "destroy-sandbox.sh");

function parseEnvFile(filePath) {
  const result = {};
  const content = fs.readFileSync(filePath, "utf8");

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }
    const key = line.slice(0, separatorIndex).trim();
    const value = line
      .slice(separatorIndex + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    result[key] = value;
  }

  return result;
}

describe("Sandbox lifecycle via shell scripts", () => {
  let sandboxEnv;

  before(() => {
    sandboxEnv = parseEnvFile(envFile);
    execFileSync("bash", [createScript, envFile], {
      cwd: projectRoot,
      stdio: ["ignore", "pipe", "pipe"],
    });
  });

  after(() => {
    execFileSync("bash", [destroyScript, envFile], {
      cwd: projectRoot,
      stdio: ["ignore", "pipe", "pipe"],
    });
  });

  it("creates mirror, bare remote, and state directory from .env.sandbox", (t) => {
    assert.equal(
      fs.existsSync(path.join(sandboxEnv.MIRROR_REPO_PATH, ".git")),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(sandboxEnv.SANDBOX_BARE_REMOTE, "HEAD")),
      true,
    );
    assert.equal(fs.existsSync(sandboxEnv.MIRROR_STATE_DIR), true);

    t.diagnostic(`Sandbox root: ${sandboxEnv.SANDBOX_ROOT}`);
  });

  it("executes CLI usage check with isolated sandbox env", (t) => {
    const targetBranch = sandboxEnv.GITHUB_TARGET_BRANCH || "main";
    const sandboxRemote = sandboxEnv.SANDBOX_BARE_REMOTE;
    const result = spawnSync(
      process.execPath,
      [path.join(projectRoot, "src", "index.mjs")],
      {
        cwd: projectRoot,
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          DOTENV_CONFIG_PATH: "/dev/null",
          GIT_SYNC_QUIET: "1",
          MIRROR_REPO_PATH: sandboxEnv.MIRROR_REPO_PATH,
          MIRROR_STATE_DIR: sandboxEnv.MIRROR_STATE_DIR,
          MIRROR_AUTHOR_EMAIL: sandboxEnv.MIRROR_AUTHOR_EMAIL,
          MIRROR_AUTHOR_NAME: sandboxEnv.MIRROR_AUTHOR_NAME,
          GITHUB_REMOTE_URL: sandboxRemote,
          GITHUB_TARGET_BRANCH: targetBranch,
          GITLAB_USERNAME: sandboxEnv.GITLAB_USERNAME || "",
          BITBUCKET_USERNAME: sandboxEnv.BITBUCKET_USERNAME || "",
          BITBUCKET_WORKSPACE: sandboxEnv.BITBUCKET_WORKSPACE || "",
          BITBUCKET_TOKEN: sandboxEnv.BITBUCKET_TOKEN || "",
        },
      },
    );

    assert.equal(result.status, 0);
    assert.match(result.stdout, /Usage: node src\/index\.mjs <target>/);
    assert.notEqual(sandboxRemote, sandboxEnv.GITHUB_REMOTE_URL);
    t.diagnostic(
      `Sandbox target branch: ${targetBranch} (isolated bare remote)`,
    );
  });
});
