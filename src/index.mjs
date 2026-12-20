import { requireSyncConfig, syncConfig } from "../config/sync.config.mjs";
import { GitCommander } from "./lib/git.commander.mjs";
import { gitlabState } from "./lib/state.manager.mjs";
import {
  fetchGitLabCalendar,
  normalizeGitLabCalendar,
} from "./fetchers/gitlab.fetcher.mjs";

async function syncGitLab() {
  console.log("\n=== Syncing GitLab ===\n");

  const calendar = await fetchGitLabCalendar();
  const entries = normalizeGitLabCalendar(calendar);
  const gitCommander = new GitCommander({
    commitMessage: "chore: sync gitlab activity",
    authorName: syncConfig.authorName,
  });

  let hasNewCommits = false;

  for (const entry of entries) {
    const pendingCommits = gitlabState.getPending(entry.date, entry.count);

    if (pendingCommits > 0) {
      console.log(`Creating ${pendingCommits} commits for ${entry.date}`);
      const isCreated = gitCommander.createEmptyCommits(
        entry.date,
        pendingCommits,
      );

      if (isCreated) {
        gitlabState.markSynced(entry.date, entry.count);
        hasNewCommits = true;
      }
    }
  }

  if (hasNewCommits) {
    const isPushed = gitCommander.push(syncConfig.targetBranch);

    if (!isPushed) {
      throw new Error("Failed to push GitLab mirror commits");
    }

    console.log("\nGitLab sync complete!");
  } else {
    console.log("\nNo new GitLab commits to sync.");
  }
}

async function runCli() {
  const [target] = process.argv.slice(2);

  if (target !== "gitlab") {
    console.log(`
Usage: node src/index.mjs gitlab

Required env vars:
  MIRROR_REPO_PATH, AUTHOR_EMAIL, GITHUB_REMOTE_URL, GITLAB_USERNAME
        `);
    return;
  }

  requireSyncConfig([
    "mirrorRepoPath",
    "authorEmail",
    "githubRemoteUrl",
    "gitlabUsername",
  ]);
  await syncGitLab();
}

runCli();
