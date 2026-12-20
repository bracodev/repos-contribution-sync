import { assertProviderConfig, syncConfig } from "./config/sync.config.mjs";
import { GitCommander } from "./lib/git.commander.mjs";
import { gitlabState, bitbucketState } from "./lib/state.manager.mjs";
import {
  fetchGitLabCalendar,
  normalizeGitLabCalendar,
} from "./fetchers/gitlab.fetcher.mjs";
import {
  fetchBitbucketCommits,
  normalizeBitbucketCalendar,
} from "./fetchers/Bitbucket.mjs";

async function syncSource(sourceName, fetcher, stateManager, gitCommander) {
  console.log(`\n=== Syncing ${sourceName} ===\n`);

  const calendar = await fetcher();
  const normalizedEntries = normalizeGitLabCalendar(calendar).sort(
    (left, right) => left.date.localeCompare(right.date),
  );
  let hasNewCommits = false;

  for (const entry of normalizedEntries) {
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
    gitCommander.push(syncConfig.targetBranch);
    console.log(`\n${sourceName} sync complete!`);
  } else {
    console.log(`\nNo new ${sourceName} commits to sync.`);
  }
}

async function runCli() {
  const [target] = process.argv.slice(2);

  if (!["gitlab", "bitbucket", "all"].includes(target)) {
    console.log(`
Usage: node src/index.mjs <target>

Targets:
  gitlab    - Sync GitLab contributions
  bitbucket - Sync Bitbucket contributions
  all       - Sync all sources
        `);
    return;
  }

  assertProviderConfig(target);

  const gitlabCommander = new GitCommander({
    commitMessage: "chore: sync gitlab activity",
    authorName: syncConfig.authorName,
  });
  const bitbucketCommander = new GitCommander({
    commitMessage: "chore: sync bitbucket activity",
    authorName: syncConfig.authorName,
  });

  if (target === "gitlab" || target === "all") {
    await syncSource(
      "GitLab",
      fetchGitLabCalendar,
      gitlabState,
      gitlabCommander,
    );
  }

  if (target === "bitbucket" || target === "all") {
    await syncSource(
      "Bitbucket",
      fetchBitbucketCommits,
      bitbucketState,
      bitbucketCommander,
    );
  }
}

runCli();
