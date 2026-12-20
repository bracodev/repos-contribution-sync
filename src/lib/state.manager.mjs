import fs from 'node:fs';
import { config } from '../config.mjs';

/**
 * @typedef {Object} SyncState
 * @property {Record<string, number>} counts - Map of date -> synced count
 */

export class StateManager {
    /**
     * @param {string} stateFile - Path to state file
     */
    constructor(stateFile) {
        this.stateFile = stateFile;
    }

    /** @returns {SyncState} */
    load() {
        if (!fs.existsSync(this.stateFile)) {
            return { counts: {} };
        }
        try {
            return JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
        } catch {
            return { counts: {} };
        }
    }

    /**
     * @param {SyncState} state
     */
    save(state) {
        fs.writeFileSync(this.stateFile, JSON.stringify(state, null, 2));
    }

    /**
     * @param {string} date - Date string (YYYY-MM-DD)
     * @param {number} totalCount
     * @returns {number} - Pending commits to create
     */
    getPending(date, totalCount) {
        const state = this.load();
        const alreadySynced = state.counts[date] || 0;
        return totalCount - alreadySynced;
    }

    /**
     * @param {string} date
     * @param {number} totalCount
     */
    markSynced(date, totalCount) {
        const state = this.load();
        state.counts[date] = totalCount;
        this.save(state);
    }
}

// Pre-configured instances
export const gitlabState = new StateManager(config.stateFileGitLab);
export const bitbucketState = new StateManager(config.stateFileBitbucket);