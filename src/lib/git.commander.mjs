import { spawnSync } from 'node:child_process';
import { config } from '../config.mjs';

/**
 * @typedef {Object} GitCommanderOptions
 * @property {string} [commitMessage]
 * @property {string} [authorName]
 */

export class GitCommander {
    #defaultOptions = {
        commitMessage: 'chore: sync activity',
        authorName: 'bracodev',
    };

    /**
     * @param {GitCommanderOptions} [options]
     */
    constructor(options = {}) {
        this.options = { ...this.#defaultOptions, ...options };
    }

    /**
     * @param {string} date ISO date string
     * @param {number} count Number of commits to create
     * @returns {boolean} success
     */
    createEmptyCommits(date, count) {
        const isoDate = date.includes('T') ? date : `${date}T12:00:00Z`;

        for (let i = 0; i < count; i++) {
            const result = spawnSync(
                `git -c user.email="${config.authorEmail}" -c user.name="${this.options.authorName}" commit --allow-empty -m "${this.options.commitMessage}"`,
                {
                    cwd: config.mirrorRepoPath,
                    shell: '/bin/bash',
                    env: {
                        ...process.env,
                        GIT_AUTHOR_DATE: isoDate,
                        GIT_COMMITTER_DATE: isoDate,
                    },
                    stdio: 'pipe',
                }
            );

            if (result.status !== 0) {
                console.log(`  commit ${i} error:`, result.stderr?.toString());
                return false;
            }
        }
        return true;
    }

    /**
     * @param {string} stateFile Relative path to state file in repo
     */
    commitState(stateFile) {
        spawnSync(`git add ${stateFile}`, { cwd: config.mirrorRepoPath, shell: '/bin/bash' });
        spawnSync('git commit -m "chore: update sync state"', { cwd: config.mirrorRepoPath, shell: '/bin/bash' });
    }

    /**
     * @param {string} [branch]
     */
    push(branch = 'main') {
        const pushResult = spawnSync(
            `git push --force -u "${config.githubRemoteUrl}" ${branch}`,
            { cwd: config.mirrorRepoPath, shell: '/bin/bash', stdio: 'pipe' }
        );
        console.log('push stdout:', pushResult.stdout?.toString());
        console.log('push stderr:', pushResult.stderr?.toString());
        return pushResult.status === 0;
    }
}