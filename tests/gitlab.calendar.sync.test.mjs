import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { GitLabCalendarSync } from "../src/fetchers/gitlab-calendar.sync.mjs";
import { StateManager } from "../src/lib/state.manager.mjs";

/**
 * Construye una URL base limpia para aislar los mocks de API en pruebas.
 *
 * @returns {string} URL base de GitLab API v4.
 */
function getMockBaseUrl() {
  return "https://gitlab.com/api/v4";
}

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

    const baseUrl = getMockBaseUrl();
    const page1Url = `${baseUrl}/users/42/events?per_page=100`;
    const page2Url = `${baseUrl}/users/42/events?per_page=100&page=2`;

    const mockFetch = async (url) => {
      const value = String(url);
      if (value.startsWith(`${baseUrl}/users?username=`)) {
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
      baseUrl,
      cacheFile: path.join(tempDir, "gitlab-events-cache.json"),
      stateManager,
      timeZone: "UTC",
      fetchImpl: mockFetch,
    });

    // Fuerza consulta al mock para no depender de caché previo en disco.
    const calendar = await syncer.fetchAllContributions({
      countPushCommits: true,
      refresh: true,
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

  it("caches sanitized Option A events to disk and refetches only when refresh is true", async () => {
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "gitlab-cache-test-"),
    );
    tempDirs.push(tempDir);

    const baseUrl = getMockBaseUrl();
    const cacheFile = path.join(tempDir, "gitlab-events-cache.json");
    let apiCalls = 0;

    const mockFetch = async (url) => {
      apiCalls += 1;
      const value = String(url);
      if (value.startsWith(`${baseUrl}/users?username=`)) {
        return {
          ok: true,
          json: async () => [{ id: 77 }],
        };
      }
      if (value.startsWith(`${baseUrl}/users/77/events`)) {
        return {
          ok: true,
          headers: new Headers(),
          json: async () => [
            {
              id: 501,
              project_id: 98765,
              action_name: "pushed to",
              created_at: "2026-12-10T15:30:00Z",
              repo: "private-client/secret-app",
              push_data: {
                commit_count: 3,
                ref: "refs/heads/client-secret-branch",
                commit_title: "Top secret client fix",
              },
            },
          ],
        };
      }
      return { ok: false, status: 404, statusText: "Not Found" };
    };

    const syncer = new GitLabCalendarSync({
      username: "bracodev",
      token: "glpat-test",
      baseUrl,
      timeZone: "UTC",
      cacheFile,
      fetchImpl: mockFetch,
    });

    const firstLoad = await syncer.loadEvents({ refresh: false });
    assert.equal(firstLoad.fromCache, false);
    assert.equal(apiCalls, 2);
    assert.equal(firstLoad.events.length, 1);

    const diskContent = fs.readFileSync(cacheFile, "utf8");
    assert.doesNotMatch(diskContent, /client-secret-branch/);
    assert.doesNotMatch(diskContent, /Top secret client fix/);
    assert.doesNotMatch(diskContent, /private-client/);
    assert.doesNotMatch(diskContent, /98765/);
    assert.match(diskContent, /"project-[0-9a-f]{8}"/);
    assert.match(diskContent, /"ref-[0-9a-f]{4}"/);

    const cachedLoad = await syncer.loadEvents({ refresh: false });
    assert.equal(cachedLoad.fromCache, true);
    assert.equal(apiCalls, 2);

    const refreshedLoad = await syncer.loadEvents({ refresh: true });
    assert.equal(refreshedLoad.fromCache, false);
    assert.equal(apiCalls, 4);
  });

  it("expands events into sequential entries and chooses weekly files when month exceeds threshold", () => {
    const syncer = new GitLabCalendarSync({
      username: "bracodev",
      baseUrl: getMockBaseUrl(),
      timeZone: "UTC",
      logsRoot: "gitlab-contributions",
      monthSplitThreshold: 3,
    });

    const entries = syncer.expandEventsToSyncEntries([
      {
        eventId: "100",
        eventDate: "2026-11-10",
        eventTimestamp: "2026-11-10T10:00:00.000Z",
        yearMonth: "2026-11",
        weekNumber: 2,
        projectHash: "project-aaaaaaaa",
        actionName: "pushed to",
        refName: "main",
        weight: 2,
      },
      {
        eventId: "101",
        eventDate: "2026-12-03",
        eventTimestamp: "2026-12-03T10:00:00.000Z",
        yearMonth: "2026-12",
        weekNumber: 1,
        projectHash: "project-bbbbbbbb",
        actionName: "pushed to",
        refName: "develop",
        weight: 3,
      },
      {
        eventId: "102",
        eventDate: "2026-12-15",
        eventTimestamp: "2026-12-15T10:00:00.000Z",
        yearMonth: "2026-12",
        weekNumber: 3,
        projectHash: "project-cccccccc",
        actionName: "commented on",
        refName: "",
        weight: 1,
      },
    ]);

    assert.equal(entries.length, 6);
    assert.equal(entries[0].entryKey, "100:1");
    assert.equal(
      entries[0].targetPath,
      "gitlab-contributions/2026/11-november/README.md",
    );
    assert.equal(entries[1].entryKey, "100:2");
    assert.equal(entries[2].entryKey, "101:1");
    assert.equal(
      entries[2].targetPath,
      "gitlab-contributions/2026/12-december/week-01.md",
    );
    assert.equal(entries[4].entryKey, "101:3");
    assert.equal(entries[5].entryKey, "102:1");
    assert.equal(
      entries[5].targetPath,
      "gitlab-contributions/2026/12-december/week-03.md",
    );
  });
});
