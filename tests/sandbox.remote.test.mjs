import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";

const shouldRunRemote = process.env.RUN_REMOTE_SANDBOX_TEST === "1";

describe("Remote sandbox verification", { skip: !shouldRunRemote }, () => {
  it("pushes verification commits to GitHub test repo and restores state", (t) => {
    const projectRoot = process.cwd();
    const envFile = path.join(projectRoot, ".env.sandbox");
    const scriptPath = path.join(projectRoot, "scripts", "remote-sandbox.sh");

    const output = execFileSync("bash", [scriptPath, envFile], {
      cwd: projectRoot,
      encoding: "utf8",
      input: "N\n",
      stdio: ["pipe", "pipe", "ignore"],
    });

    const match = output.match(
      /SUCCESS: remote branch (\S+) matches local commit ([0-9a-f]{40})/,
    );
    assert.ok(match, "Expected remote verification success line");

    t.diagnostic(
      `Remote push status: sent (${match[1]} @ ${match[2].slice(0, 8)})`,
    );
  });
});
