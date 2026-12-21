import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeCommitTimestamp(rawDate) {
  if (!isNonEmptyString(rawDate)) {
    throw new Error("Git commit requires a valid date or ISO timestamp");
  }

  const trimmed = rawDate.trim();
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    return `${trimmed}T12:00:00Z`;
  }

  const parsedDate = new Date(trimmed);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error(`Invalid commit date value: ${trimmed}`);
  }

  return parsedDate.toISOString();
}

export class GitCommander {
  constructor(options = {}) {
    this.repoPath = isNonEmptyString(options.repoPath)
      ? path.resolve(options.repoPath.trim())
      : isNonEmptyString(syncConfig.mirrorRepoPath)
        ? path.resolve(syncConfig.mirrorRepoPath.trim())
        : "";

    this.authorEmail = isNonEmptyString(options.authorEmail)
      ? options.authorEmail.trim()
      : syncConfig.mirrorAuthorEmail;

    this.authorName = isNonEmptyString(options.authorName)
      ? options.authorName.trim()
      : syncConfig.mirrorAuthorName;

    this.remoteUrl = isNonEmptyString(options.remoteUrl)
      ? options.remoteUrl.trim()
      : syncConfig.githubRemoteUrl;

    this.remoteName = isNonEmptyString(options.remoteName)
      ? options.remoteName.trim()
      : "origin";

    this.targetBranch = isNonEmptyString(options.targetBranch)
      ? options.targetBranch.trim()
      : syncConfig.githubTargetBranch || "main";

    this.commitMessage = isNonEmptyString(options.commitMessage)
      ? options.commitMessage.trim()
      : "chore: sync activity";

    this.quiet =
      options.quiet !== undefined
        ? Boolean(options.quiet)
        : Boolean(syncConfig.gitSyncQuiet);
  }

  ensureRepoReady() {
    if (!isNonEmptyString(this.repoPath)) {
      throw new Error(
        "GitCommander requires a valid repoPath (MIRROR_REPO_PATH)",
      );
    }

    const gitDirectory = path.join(this.repoPath, ".git");
    if (!fs.existsSync(gitDirectory)) {
      throw new Error(
        `Mirror repository is not initialized at ${this.repoPath}`,
      );
    }
  }

  buildCommitEnv(isoTimestamp, authorName, authorEmail) {
    const env = { ...process.env };
    const resolvedName = isNonEmptyString(authorName)
      ? authorName.trim()
      : this.authorName;
    const resolvedEmail = isNonEmptyString(authorEmail)
      ? authorEmail.trim()
      : this.authorEmail;

    if (isNonEmptyString(resolvedName)) {
      env.GIT_AUTHOR_NAME = resolvedName;
      env.GIT_COMMITTER_NAME = resolvedName;
    }

    if (isNonEmptyString(resolvedEmail)) {
      env.GIT_AUTHOR_EMAIL = resolvedEmail;
      env.GIT_COMMITTER_EMAIL = resolvedEmail;
    }

    if (isNonEmptyString(isoTimestamp)) {
      env.GIT_AUTHOR_DATE = isoTimestamp;
      env.GIT_COMMITTER_DATE = isoTimestamp;
    }

    return env;
  }

  runGit(args, { env = process.env, allowNonZero = false } = {}) {
    this.ensureRepoReady();

    const result = spawnSync("git", args, {
      cwd: this.repoPath,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });

    if (result.error) {
      throw new Error(
        `Failed to execute git ${args[0]}: ${result.error.message}`,
      );
    }

    if (!allowNonZero && result.status !== 0) {
      const detail = (result.stderr || result.stdout || "").trim();
      throw new Error(
        `git ${args.join(" ")} failed (${result.status}): ${detail}`,
      );
    }

    return result;
  }

  getHeadSha() {
    const result = this.runGit(["rev-parse", "HEAD"]);
    return (result.stdout || "").trim();
  }

  isWorkingTreeClean() {
    const result = this.runGit(["status", "--porcelain"]);
    return (result.stdout || "").trim().length === 0;
  }

  createEmptyCommits(dateValue, count = 1) {
    const commitCount = Number.parseInt(String(count), 10);
    if (!Number.isFinite(commitCount) || commitCount <= 0) {
      throw new Error(
        "GitCommander.createEmptyCommits requires a positive count",
      );
    }

    const isoTimestamp = normalizeCommitTimestamp(dateValue);
    const commitEnv = this.buildCommitEnv(isoTimestamp);
    const args = ["commit", "--allow-empty", "-m", this.commitMessage];
    if (this.quiet) {
      args.splice(1, 0, "--quiet");
    }

    for (let index = 0; index < commitCount; index += 1) {
      this.runGit(args, { env: commitEnv });
    }

    return true;
  }

  commitFilesWithDate({
    filePaths,
    message,
    isoDate,
    authorName,
    authorEmail,
  }) {
    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      throw new Error(
        "GitCommander.commitFilesWithDate requires at least one filePath",
      );
    }

    const commitMessage = isNonEmptyString(message)
      ? message.trim()
      : this.commitMessage;
    const normalizedPaths = filePaths
      .filter((item) => isNonEmptyString(item))
      .map((item) => item.trim().replace(/\\/g, "/"));

    if (normalizedPaths.length === 0) {
      throw new Error(
        "GitCommander.commitFilesWithDate received no valid file paths",
      );
    }

    this.runGit(["add", "--", ...normalizedPaths]);

    const diffCheck = this.runGit(["diff", "--cached", "--quiet"], {
      allowNonZero: true,
    });
    if (diffCheck.status === 0) {
      return {
        committed: false,
        commitSha: this.getHeadSha(),
      };
    }

    const isoTimestamp = normalizeCommitTimestamp(isoDate);
    const commitEnv = this.buildCommitEnv(
      isoTimestamp,
      authorName,
      authorEmail,
    );
    const commitArgs = ["commit", "-m", commitMessage];
    if (this.quiet) {
      commitArgs.splice(1, 0, "--quiet");
    }

    this.runGit(commitArgs, { env: commitEnv });
    return {
      committed: true,
      commitSha: this.getHeadSha(),
    };
  }

  push(branch = this.targetBranch) {
    const resolvedBranch = isNonEmptyString(branch)
      ? branch.trim()
      : this.targetBranch;
    const args = [
      "push",
      "--force-with-lease",
      this.remoteName,
      resolvedBranch,
    ];
    if (this.quiet) {
      args.splice(1, 0, "--quiet");
    }

    this.runGit(args);
    return true;
  }

  pushFastForward(branch = this.targetBranch) {
    const resolvedBranch = isNonEmptyString(branch)
      ? branch.trim()
      : this.targetBranch;
    const args = ["push", this.remoteName, resolvedBranch];
    if (this.quiet) {
      args.splice(1, 0, "--quiet");
    }

    this.runGit(args);
    return true;
  }
}
