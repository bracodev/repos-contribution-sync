import { config, requireConfig } from '../config.mjs';
import { spawnSync } from 'node:child_process';

/**
 * @param {string} initialUrl
 * @param {string} authHeader
 * @returns {Promise<Array<any>>}
 */
async function fetchAllPages(initialUrl, authHeader) {
    const results = [];
    let nextUrl = initialUrl;

    while (nextUrl) {
        const response = await fetch(nextUrl, {
            headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (!response.ok) {
            throw new Error(`Bitbucket API error (${response.status}): ${nextUrl}`);
        }
        const payload = await response.json();
        if (Array.isArray(payload.values)) {
            results.push(...payload.values);
        }
        nextUrl = payload.next || null;
    }

    return results;
}

/**
 * Fetch commits from all repositories in a Bitbucket workspace
 * @returns {Promise<Record<string, number>>} - Map of date -> commit count
 */
export async function fetchBitbucketCommits() {
    requireConfig(['bitbucketUsername', 'bitbucketToken', 'bitbucketWorkspace']);

    const authHeader = `Basic ${Buffer.from(`${config.bitbucketUsername}:${config.bitbucketToken}`).toString('base64')}`;

    console.log('Fetching repositories from workspace:', config.bitbucketWorkspace);
    const repositories = await fetchAllPages(
        `https://api.bitbucket.org/2.0/repositories/${config.bitbucketWorkspace}?pagelen=100`,
        authHeader
    );
    console.log('Found repositories:', repositories.length);

    /** @type {Record<string, number>} */
    const calendar = {};

    for (const repository of repositories) {
        console.log('Checking repository:', repository.full_name);
        const commits = await fetchAllPages(
            `https://api.bitbucket.org/2.0/repositories/${repository.full_name}/commits?pagelen=100`,
            authHeader
        );
        console.log('  commits:', commits.length);

        for (const commit of commits) {
            const activityDate = commit.date.slice(0, 10);
            calendar[activityDate] = (calendar[activityDate] || 0) + 1;
        }
    }

    console.log('Bitbucket calendar:', calendar);
    return calendar;
}

/**
 * Normalize Bitbucket calendar to standard format
 * @param {Record<string, number>} calendar
 * @returns {Array<{date: string, count: number}>}
 */
export function normalizeBitbucketCalendar(calendar) {
    return Object.entries(calendar).map(([date, count]) => ({
        date,
        count,
    }));
}