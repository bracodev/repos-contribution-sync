import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { GitLabCalendarSync } from "../src/fetchers/gitlab-calendar.sync.mjs";
import { StateManager } from "../src/lib/state.manager.mjs";

describe("GitLabCalendarSync", () => {
  const originalFetch = globalThis.fetch;
  const tempDirs = [];

  afterEach(() => {
    globalThis.fetch = originalFetch;
    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it("paginates all pages, computes dateFrom/dateTo/totalContributions, and returns only pending", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gitlab-sync-test-"));
    tempDirs.push(tempDir);

    const stateManager = new StateManager(path.join(tempDir, "gitlab.json"));
    stateManager.markSynced("2026-12-01", 2);

    const page1Url = "https://gitlab.com/api/v4/users/42/events?per_page=100";
    const page2Url =
      "https://gitlab.com/api/v4/users/42/events?per_page=100&page=2";

    globalThis.fetch = async (url) => {
      const value = String(url);
      if (value.includes("/users?username=")) {
        return {
          ok: true,
          json: async () => [{ id: 42 }],
        };
      }
      if (value === page1Url) {
        return {
          ok: true,
          headers: new Headers({
            link: `<${page2Url}>; rel="next"`,
          }),
          json: async () => [
            {
              id: 1,
              action_name: "pushed to",
              created_at: "2026-12-01T14:00:00Z",
              push_data: { commit_count: 2 },
            },
          ],
        };
      }
      if (value === page2Url) {
        return {
          ok: true,
          headers: new Headers(),
          json: async () => [
            {
              id: 2,
              action_name: "pushed new",
              created_at: "2026-12-13T19:00:00Z",
              push_data: { commit_count: 5 },
            },
          ],
        };
      }
      return { ok: false, status: 404, statusText: "Not Found" };
    };

    const syncer = new GitLabCalendarSync({
      username: "bracodev",
      token: "glpat-test",
      stateManager,
      timeZone: "UTC",
    });

    const calendar = await syncer.fetchAllContributions({
      countPushCommits: true,
    });
    const range = syncer.summarizeCalendarRange(calendar);
    const pending = syncer.getPendingContributions(calendar);

    assert.deepEqual(range, {
      dateFrom: "2026-12-01",
      dateTo: "2026-12-13",
      daysCount: 2,
      totalContributions: 7,
    });
    assert.deepEqual(pending, [
      { date: "2026-12-13", totalCount: 5, pendingCount: 5 },
    ]);
  });
});
