import assert from "node:assert/strict";
import { after, afterEach, describe, it } from "node:test";
import { syncConfig } from "../src/config/sync.config.mjs";
import {
  fetchGitLabCalendar,
  normalizeGitLabCalendar,
} from "../src/fetchers/gitlab.fetcher.mjs";
import {
  fetchBitbucketCommits,
  normalizeBitbucketCalendar,
} from "../src/fetchers/bitbucket.fetcher.mjs";
import {
  buildMetricsSummary,
  recordRepoContributions,
  resetMetrics,
} from "./helpers/metrics.reporter.mjs";

const configBackup = {
  gitlabUsername: syncConfig.gitlabUsername,
  bitbucketUsername: syncConfig.bitbucketUsername,
  bitbucketToken: syncConfig.bitbucketToken,
  bitbucketWorkspace: syncConfig.bitbucketWorkspace,
};

describe("fetchers", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(syncConfig, configBackup);
  });

  after((t) => {
    const summary = buildMetricsSummary();
    t.diagnostic(`Contributions by repo: ${JSON.stringify(summary.repos)}`);
    t.diagnostic(
      `Consolidated total contributions: ${summary.totalContributions}`,
    );
    resetMetrics();
  });

  it("normalizes and sorts GitLab calendar ascending", async () => {
    syncConfig.gitlabUsername = "bracodev";
    let requestedUrl = "";

    globalThis.fetch = async (url) => {
      requestedUrl = String(url);
      return {
        ok: true,
        json: async () => ({ "2026-12-20": "2", "2026-12-10": "1" }),
      };
    };

    const raw = await fetchGitLabCalendar();
    assert.equal(
      requestedUrl,
      "https://gitlab.com/users/bracodev/calendar.json",
    );

    const normalized = normalizeGitLabCalendar(raw);
    const total = normalized.reduce((acc, item) => acc + item.count, 0);
    recordRepoContributions("gitlab/bracodev", total);

    assert.deepEqual(normalized, [
      { date: "2026-12-10", count: 1 },
      { date: "2026-12-20", count: 2 },
    ]);
  });

  it("paginates Bitbucket repositories and commits while skipping invalid dates", async () => {
    syncConfig.bitbucketUsername = "user";
    syncConfig.bitbucketToken = "token";
    syncConfig.bitbucketWorkspace = "my space";

    const responses = new Map([
      [
        "https://api.bitbucket.org/2.0/repositories/my%20space?pagelen=100",
        {
          values: [{ full_name: "my space/repo a" }],
          next: null,
        },
      ],
      [
        "https://api.bitbucket.org/2.0/repositories/my%20space/repo%20a/commits?pagelen=100",
        {
          values: [
            { date: "2026-12-19T10:00:00Z" },
            { date: "2026-12-19T15:00:00Z" },
            { date: null },
          ],
          next: null,
        },
      ],
    ]);

    globalThis.fetch = async (url) => {
      const payload = responses.get(String(url));
      if (!payload) {
        return { ok: false, status: 404 };
      }
      return { ok: true, json: async () => payload };
    };

    const raw = await fetchBitbucketCommits();
    const normalized = normalizeBitbucketCalendar(raw);
    const total = normalized.reduce((acc, item) => acc + item.count, 0);
    recordRepoContributions("bitbucket/my space/repo a", total);

    assert.deepEqual(normalized, [{ date: "2026-12-19", count: 2 }]);
  });
});
