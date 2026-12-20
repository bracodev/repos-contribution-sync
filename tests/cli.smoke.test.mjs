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

    const result = spawnSync("./bin/sync", ["gitlab"], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DOTENV_CONFIG_PATH: "/dev/null",
        MIRROR_REPO_PATH: fixture.mirrorDir,
        MIRROR_STATE_DIR: fixture.stateDir,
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
});
