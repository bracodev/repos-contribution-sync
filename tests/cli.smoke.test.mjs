import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createTempGitFixture } from "./helpers/temp-git.helper.mjs";

describe("CLI and bin/sync smoke tests", () => {
  let fixture;

  beforeEach(() => {
    fixture = createTempGitFixture();
  });

  afterEach(() => {
    fixture.cleanup();
  });

  it("prints usage when invoked without target", () => {
    const output = execFileSync(process.execPath, ["src/index.mjs"], {
      encoding: "utf8",
      env: {
        ...process.env,
        DOTENV_CONFIG_PATH: "/dev/null",
      },
    });
    assert.match(output, /Usage: node src\/index\.mjs <target>/);
  });

  it("skips execution when lockfile already exists", () => {
    const lockPath = path.join(fixture.stateDir, "sync.lock");
    fs.writeFileSync(lockPath, "999999", "utf8");

    const isolatedDbPath = path.join(fixture.stateDir, "sync-control.sqlite");
    const result = spawnSync("./bin/sync", ["gitlab"], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DOTENV_CONFIG_PATH: "/dev/null",
        MIRROR_REPO_PATH: fixture.mirrorDir,
        MIRROR_STATE_DIR: fixture.stateDir,
        SYNC_CONTROL_DB_PATH: isolatedDbPath,
        MIRROR_AUTHOR_EMAIL: "runner@example.com",
        GITHUB_REMOTE_URL: fixture.remoteDir,
        GITLAB_USERNAME: "bracodev",
      },
    });

    assert.equal(result.status, 1);
    assert.match(
      result.stdout,
      /SKIPPED: another sync process is already running/,
    );
  });

  it("rejects removed bitbucket target with non-zero exit code", () => {
    const isolatedDbPath = path.join(fixture.stateDir, "sync-control.sqlite");
    const result = spawnSync(
      process.execPath,
      ["src/index.mjs", "bitbucket", "--dry-run"],
      {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          DOTENV_CONFIG_PATH: "/dev/null",
          MIRROR_STATE_DIR: fixture.stateDir,
          SYNC_CONTROL_DB_PATH: isolatedDbPath,
        },
      },
    );

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Unsupported target: bitbucket/);
  });

  it("reports SQLite status without DEP0187 deprecation warnings", () => {
    const isolatedDbPath = path.join(fixture.stateDir, "sync-control.sqlite");
    const result = spawnSync(
      process.execPath,
      ["src/index.mjs", "gitlab", "--status"],
      {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          DOTENV_CONFIG_PATH: "/dev/null",
          MIRROR_STATE_DIR: fixture.stateDir,
          SYNC_CONTROL_DB_PATH: isolatedDbPath,
        },
      },
    );

    assert.equal(result.status, 0);
    assert.match(result.stdout, /Progress: 0\/0 \(0%\)/);
    assert.doesNotMatch(result.stderr, /DEP0187/);
  });
});
