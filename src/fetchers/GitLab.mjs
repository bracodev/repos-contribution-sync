import { config, requireConfig } from '../config.mjs';

/**
 * Fetch contribution calendar from GitLab
 * @returns {Promise<Record<string, number>>} - Map of date -> contribution count
 */
export async function fetchGitLabCalendar() {
    requireConfig(['gitlabUsername']);

    const response = await fetch(`https://gitlab.com/users/${config.gitlabUsername}/calendar.json`);
    if (!response.ok) {
        throw new Error(`GitLab API error: ${response.status}`);
    }

    return response.json();
}

/**
 * Normalize GitLab calendar to standard format
 * @param {Record<string, number>} calendar
 * @returns {Array<{date: string, count: number}>}
 */
export function normalizeGitLabCalendar(calendar) {
    return Object.entries(calendar).map(([date, count]) => ({
        date,
        count,
    }));
}