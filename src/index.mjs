import { config, requireConfig } from './config.mjs';
import { GitCommander } from './lib/GitCommander.mjs';
import { gitlabState, bitbucketState } from './lib/StateManager.mjs';
import { fetchGitLabCalendar, normalizeGitLabCalendar } from './fetchers/GitLab.mjs';
import { fetchBitbucketCommits, normalizeBitbucketCalendar } from './fetchers/Bitbucket.mjs';

/**
 * Sync contributions from a fetcher to mirror repo
 * @param {string} sourceName - Source name for logging
 * @param {Function} fetcher - Function that returns Promise<Record<string, number>>
 * @param {Object} stateManager - StateManager instance
 * @param {Object} gitCommander - GitCommander instance
 */
async function sync(sourceName, fetcher, stateManager, gitCommander) {
    console.log(`\n=== Syncing ${sourceName} ===\n`);

    const calendar = await fetcher();
    const normalized = normalizeGitLabCalendar(calendar);
    let hasNewCommits = false;

    for (const { date, count } of normalized) {
        const pending = stateManager.getPending(date, count);

        if (pending > 0) {
            console.log(`Creating ${pending} commits for ${date}`);
            const success = gitCommander.createEmptyCommits(date, pending);

            if (success) {
                stateManager.markSynced(date, count);
                hasNewCommits = true;
            }
        }
    }

    if (hasNewCommits) {
        const stateFile = stateManager.stateFile.split('/').pop();
        gitCommander.commitState(stateFile);
        gitCommander.push();
        console.log(`\n${sourceName} sync complete!`);
    } else {
        console.log(`\nNo new ${sourceName} commits to sync.`);
    }
}

/**
 * CLI entry point
 */
async function main() {
    const args = process.argv.slice(2);
    const target = args[0];

    requireConfig(['mirrorRepoPath', 'authorEmail', 'githubRemoteUrl']);

    const gitlabCommander = new GitCommander({ commitMessage: 'chore: sync gitlab activity' });
    const bitbucketCommander = new GitCommander({ commitMessage: 'chore: sync bitbucket activity' });

    switch (target) {
        case 'gitlab':
            await sync('GitLab', fetchGitLabCalendar, gitlabState, gitlabCommander);
            break;

        case 'bitbucket':
            await sync('Bitbucket', fetchBitbucketCommits, bitbucketState, bitbucketCommander);
            break;

        case 'all':
            await sync('GitLab', fetchGitLabCalendar, gitlabState, gitlabCommander);
            await sync('Bitbucket', fetchBitbucketCommits, bitbucketState, bitbucketCommander);
            break;

        default:
            console.log(`
Usage: node src/index.mjs <target>

Targets:
  gitlab   - Sync GitLab contributions
  bitbucket - Sync Bitbucket contributions
  all      - Sync all sources

Required env vars:
  MIRROR_REPO_PATH, AUTHOR_EMAIL, GITHUB_REMOTE_URL
  For GitLab: GITLAB_USERNAME
  For Bitbucket: BITBUCKET_USERNAME, BITBUCKET_TOKEN, BITBUCKET_WORKSPACE
            `);
    }
}

main();