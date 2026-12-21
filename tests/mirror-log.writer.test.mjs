import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  MirrorLogWriter,
  formatWeekFileName,
  getWeekOfMonth,
  resolveMonthTargetPath,
  summarizeMonthLayout,
} from "../src/lib/mirror-log.writer.mjs";

describe("MirrorLogWriter", () => {
  let tempDir;
  let writer;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mirror-writer-test-"));
    writer = new MirrorLogWriter({
      repoPath: tempDir,
      logsRoot: "gitlab-contributions",
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("maps dates to bounded week-of-month files and numeric month folders", () => {
    assert.equal(getWeekOfMonth("2026-12-01"), 1);
    assert.equal(getWeekOfMonth("2026-12-07"), 1);
    assert.equal(getWeekOfMonth("2026-12-08"), 2);
    assert.equal(getWeekOfMonth("2026-12-28"), 4);
    assert.equal(getWeekOfMonth("2026-12-29"), 5);
    assert.equal(getWeekOfMonth("2026-12-31"), 5);
    assert.equal(formatWeekFileName(3), "week-03.md");

    assert.equal(
      resolveMonthTargetPath({
        logsRoot: "gitlab-contributions",
        yearMonth: "2026-09",
        weekNumber: 2,
        monthTotalEntries: 120,
        monthSplitThreshold: 200,
      }),
      "gitlab-contributions/2026/09-september/README.md",
    );

    assert.equal(
      resolveMonthTargetPath({
        logsRoot: "gitlab-contributions",
        yearMonth: "2026-12",
        weekNumber: 5,
        monthTotalEntries: 201,
        monthSplitThreshold: 200,
      }),
      "gitlab-contributions/2026/12-december/week-05.md",
    );
  });

  it("appends pure markdown rows without duplicating entries and sanitizes pipe characters", () => {
    const entry1 = {
      eventId: "200",
      sequenceIndex: 1,
      sequenceTotal: 2,
      eventDate: "2026-09-05",
      eventTimestamp: "2026-09-05T11:00:00.000Z",
      yearMonth: "2026-09",
      weekNumber: 1,
      projectHash: "project-aaaa1111",
      actionName: "pushed|to",
      refName: "main",
      targetPath: "gitlab-contributions/2026/09-september/README.md",
    };

    const entry2 = {
      ...entry1,
      sequenceIndex: 2,
      eventTimestamp: "2026-09-05T11:01:00.000Z",
    };

    const firstWrite = writer.appendEntry(entry1);
    assert.equal(firstWrite.appended, true);
    assert.deepEqual(firstWrite.touchedFiles, [entry1.targetPath]);

    const secondWrite = writer.appendEntry(entry2);
    assert.equal(secondWrite.appended, true);

    const duplicateWrite = writer.appendEntry(entry1);
    assert.equal(duplicateWrite.appended, false);
    assert.deepEqual(duplicateWrite.touchedFiles, []);

    const fileContent = fs.readFileSync(firstWrite.absolutePath, "utf8");
    const lines = fileContent.trim().split("\n");
    assert.equal(lines.length, 6);
    assert.match(lines[4], /pushed\/to/);
    assert.match(lines[5], /\| 2\/2 \|$/);
  });

  it("creates monthly index README once per week file and appends subsequent rows only to the week file", () => {
    const week1First = {
      eventId: "301",
      sequenceIndex: 1,
      sequenceTotal: 1,
      eventDate: "2026-12-02",
      eventTimestamp: "2026-12-02T09:00:00.000Z",
      yearMonth: "2026-12",
      weekNumber: 1,
      projectHash: "project-bbbb2222",
      actionName: "pushed to",
      refName: "main",
      targetPath: "gitlab-contributions/2026/12-december/week-01.md",
    };

    const week1Second = {
      ...week1First,
      eventId: "302",
      eventTimestamp: "2026-12-04T09:00:00.000Z",
    };

    const week3First = {
      ...week1First,
      eventId: "303",
      eventDate: "2026-12-16",
      eventTimestamp: "2026-12-16T09:00:00.000Z",
      weekNumber: 3,
      targetPath: "gitlab-contributions/2026/12-december/week-03.md",
    };

    const res1 = writer.appendEntry(week1First);
    assert.equal(res1.indexUpdated, true);
    assert.deepEqual(res1.touchedFiles, [
      "gitlab-contributions/2026/12-december/README.md",
      "gitlab-contributions/2026/12-december/week-01.md",
    ]);

    const res2 = writer.appendEntry(week1Second);
    assert.equal(res2.indexUpdated, false);
    assert.deepEqual(res2.touchedFiles, [
      "gitlab-contributions/2026/12-december/week-01.md",
    ]);

    const res3 = writer.appendEntry(week3First);
    assert.equal(res3.indexUpdated, true);

    const indexPath = path.join(
      tempDir,
      "gitlab-contributions",
      "2026",
      "12-december",
      "README.md",
    );
    const indexContent = fs.readFileSync(indexPath, "utf8");
    const week1Matches = indexContent.match(/week-01\.md/g) ?? [];
    assert.equal(week1Matches.length, 1);
    assert.match(indexContent, /\.\/week-03\.md/);
  });

  it("summarizes single and split months accurately", () => {
    const layout = summarizeMonthLayout(
      [
        { year_month: "2026-11", week_number: 1 },
        { year_month: "2026-12", week_number: 1 },
        { year_month: "2026-12", week_number: 4 },
        { year_month: "2026-12", week_number: 4 },
      ],
      { logsRoot: "gitlab-contributions", monthSplitThreshold: 2 },
    );

    assert.deepEqual(layout, [
      {
        yearMonth: "2026-11",
        directory: "gitlab-contributions/2026/11-november",
        totalEntries: 1,
        splitByWeek: false,
        files: ["README.md"],
      },
      {
        yearMonth: "2026-12",
        directory: "gitlab-contributions/2026/12-december",
        totalEntries: 3,
        splitByWeek: true,
        files: ["README.md", "week-01.md", "week-04.md"],
      },
    ]);
  });
});
