import { requireSyncConfig, syncConfig } from "../config/sync.config.mjs";
import { GitCommander } from "./lib/git.commander.mjs";
import { gitlabState, bitbucketState } from "./lib/state.manager.mjs";
import {
  fetchGitLabCalendar,
  normalizeGitLabCalendar,
} from "./fetchers/gitlab.fetcher.mjs";
import {
  fetchBitbucketCommits,
  normalizeBitbucketCalendar,
} from "./fetchers/bitbucket.fetcher.mjs";

async function syncSource(
  sourceName,
  fetcher,
  normalizer,
  stateManager,
  commitMessage,
) {
  console.log(`\n=== Syncing ${sourceName} ===\n`);

  const calendar = await fetcher();
  const entries = normalizer(calendar);
  const gitCommander = new GitCommander({
    commitMessage,
    authorName: syncConfig.mirrorAuthorName,
  });

  let hasNewCommits = false;

  for (const entry of entries) {
    const pendingCommits = stateManager.getPending(entry.date, entry.count);

    if (pendingCommits > 0) {
      console.log(`Creating ${pendingCommits} commits for ${entry.date}`);
      const isCreated = gitCommander.createEmptyCommits(
        entry.date,
        pendingCommits,
      );

      if (isCreated) {
        stateManager.markSynced(entry.date, entry.count);
        hasNewCommits = true;
      }
    }
  }

  if (hasNewCommits) {
    const isPushed = gitCommander.push(syncConfig.githubTargetBranch);

    if (!isPushed) {
      throw new Error(`Failed to push ${sourceName} mirror commits`);
    }

    console.log(`\n${sourceName} sync complete!`);
  } else {
    console.log(`\nNo new ${sourceName} commits to sync.`);
  }
}

async function runCli() {
  const [target] = process.argv.slice(2);
  const baseKeys = ["mirrorRepoPath", "mirrorAuthorEmail", "githubRemoteUrl"];

  switch (target) {
    case "gitlab":
      requireSyncConfig([...baseKeys, "gitlabUsername"]);
      await syncSource(
        "GitLab",
        fetchGitLabCalendar,
        normalizeGitLabCalendar,
        gitlabState,
        "chore: sync gitlab activity",
      );
      break;

    case "bitbucket":
      requireSyncConfig([
        ...baseKeys,
        "bitbucketUsername",
        "bitbucketToken",
        "bitbucketWorkspace",
      ]);
      await syncSource(
        "Bitbucket",
        fetchBitbucketCommits,
        normalizeBitbucketCalendar,
        bitbucketState,
        "chore: sync bitbucket activity",
      );
      break;

    case "all":
      requireSyncConfig([
        ...baseKeys,
        "gitlabUsername",
        "bitbucketUsername",
        "bitbucketToken",
        "bitbucketWorkspace",
      ]);
      await syncSource(
        "GitLab",
        fetchGitLabCalendar,
        normalizeGitLabCalendar,
        gitlabState,
        "chore: sync gitlab activity",
      );
      await syncSource(
        "Bitbucket",
        fetchBitbucketCommits,
        normalizeBitbucketCalendar,
        bitbucketState,
        "chore: sync bitbucket activity",
      );
      break;

    default:
      console.log(`
Usage: node src/index.mjs <target>

Targets:
  gitlab    - Sync GitLab contributions
  bitbucket - Sync Bitbucket contributions
  all       - Sync all sources
      `);
  }
}

runCli();
