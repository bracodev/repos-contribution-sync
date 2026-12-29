import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function createTempGitFixture() {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-fixture-"));
  const remoteDir = path.join(rootDir, "remote.git");
  const mirrorDir = path.join(rootDir, "mirror");
  const stateDir = path.join(rootDir, ".state");

  fs.mkdirSync(remoteDir, { recursive: true });
  fs.mkdirSync(mirrorDir, { recursive: true });
  fs.mkdirSync(stateDir, { recursive: true });

  execFileSync("git", ["init", "--bare", remoteDir]);
  execFileSync("git", ["init"], { cwd: mirrorDir });
  execFileSync("git", ["config", "user.name", "Test Runner"], {
    cwd: mirrorDir,
  });
  execFileSync("git", ["config", "user.email", "runner@example.com"], {
    cwd: mirrorDir,
  });
  execFileSync("git", ["config", "core.hooksPath", "/dev/null"], {
    cwd: mirrorDir,
  });
  fs.writeFileSync(path.join(mirrorDir, "README.md"), "# Mirror\n", "utf8");
  execFileSync("git", ["add", "README.md"], { cwd: mirrorDir });
  execFileSync("git", ["commit", "-m", "chore: init"], { cwd: mirrorDir });
  execFileSync("git", ["branch", "-M", "main"], { cwd: mirrorDir });
  execFileSync("git", ["remote", "add", "origin", remoteDir], {
    cwd: mirrorDir,
  });
  execFileSync("git", ["push", "-u", "origin", "main"], { cwd: mirrorDir });
  execFileSync("git", ["fetch", "origin"], { cwd: mirrorDir });

  return {
    rootDir,
    remoteDir,
    mirrorDir,
    stateDir,
    cleanup() {
      fs.rmSync(rootDir, { recursive: true, force: true });
    },
  };
}
