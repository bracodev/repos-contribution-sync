import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";
import { gitlabState } from "../lib/state.manager.mjs";

export class GitLabCalendarSync {
  #username;
  #token;
  #baseUrl;
  #timeZone;
  #stateManager;

  constructor({
    username = syncConfig.gitlabUsername,
    token = syncConfig.gitlabToken || process.env.GITLAB_TOKEN,
    stateManager = gitlabState,
    baseUrl = syncConfig.gitlabBaseUrl || "https://gitlab.com/api/v4",
    timeZone = syncConfig.gitlabTimeZone || "America/Caracas",
  } = {}) {
    if (!username) {
      throw new Error("El nombre de usuario de GitLab es obligatorio.");
    }
    if (!token) {
      throw new Error("El token de GitLab (read_api) es obligatorio.");
    }

    this.#username = username;
    this.#token = token;
    this.#stateManager = stateManager;
    this.#baseUrl = baseUrl.replace(/\/$/, "");
    this.#timeZone = timeZone;
  }

  get #headers() {
    return {
      "PRIVATE-TOKEN": this.#token,
      Accept: "application/json",
    };
  }

  async #getUserId() {
    const url = `${this.#baseUrl}/users?username=${encodeURIComponent(this.#username)}`;
    const response = await fetch(url, { headers: this.#headers });

    if (!response.ok) {
      throw new Error(
        `Error al buscar usuario (${response.status}): ${response.statusText}`,
      );
    }

    const users = await response.json();
    if (!Array.isArray(users) || !users.length) {
      throw new Error(`Usuario "${this.#username}" no encontrado en GitLab.`);
    }

    return users[0].id;
  }

  #getNextPageUrl(linkHeader) {
    if (!linkHeader) {
      return null;
    }

    const nextPart = linkHeader
      .split(",")
      .find((part) => part.includes('rel="next"'));

    if (!nextPart) {
      return null;
    }

    const match = nextPart.match(/<([^>]+)>/);
    return match ? match[1] : null;
  }

  #formatDate(isoDate) {
    return new Date(isoDate).toLocaleDateString("en-CA", {
      timeZone: this.#timeZone,
    });
  }

  #resolveEventWeight(event, countPushCommits) {
    const isPush =
      typeof event?.action_name === "string" &&
      event.action_name.startsWith("pushed");

    if (countPushCommits && isPush) {
      const commitCount = Number(event.push_data?.commit_count);
      return Number.isFinite(commitCount) && commitCount > 0 ? commitCount : 1;
    }

    return 1;
  }

  async fetchAllContributions({ countPushCommits = true } = {}) {
    const userId = await this.#getUserId();
    const counts = {};
    let nextUrl = `${this.#baseUrl}/users/${userId}/events?per_page=100`;

    while (nextUrl) {
      const response = await fetch(nextUrl, { headers: this.#headers });

      if (!response.ok) {
        throw new Error(
          `Error al consultar eventos (${response.status}): ${response.statusText}`,
        );
      }

      const events = await response.json();

      for (const event of events) {
        if (!event?.created_at) {
          continue;
        }
        const date = this.#formatDate(event.created_at);
        const weight = this.#resolveEventWeight(event, countPushCommits);
        counts[date] = (counts[date] || 0) + weight;
      }

      nextUrl = this.#getNextPageUrl(response.headers.get("link"));
    }

    return Object.keys(counts)
      .sort()
      .reduce((accumulator, date) => {
        accumulator[date] = counts[date];
        return accumulator;
      }, {});
  }

  getPendingContributions(counts) {
    const pendingList = [];

    for (const [date, totalCount] of Object.entries(counts)) {
      const pendingCount = this.#stateManager.getPending(date, totalCount);
      if (pendingCount > 0) {
        pendingList.push({ date, totalCount, pendingCount });
      }
    }

    return pendingList;
  }

  summarizeCalendarRange(counts) {
    const dates = Object.keys(counts).sort();
    const totalContributions = dates.reduce(
      (sum, date) => sum + Number(counts[date] || 0),
      0,
    );

    return {
      dateFrom: dates[0] ?? null,
      dateTo: dates[dates.length - 1] ?? null,
      daysCount: dates.length,
      totalContributions,
    };
  }

  exportCalendar(outputPath, counts) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(
      outputPath,
      `${JSON.stringify(counts, null, 2)}\n`,
      "utf8",
    );
  }

  async inspectEvents({ countPushCommits = true, limitSample = 10 } = {}) {
    const userId = await this.#getUserId();
    const counts = {};
    const sample = [];
    let totalEvents = 0;
    let pages = 0;
    let nextUrl = `${this.#baseUrl}/users/${userId}/events?per_page=100`;

    while (nextUrl) {
      const response = await fetch(nextUrl, { headers: this.#headers });

      if (!response.ok) {
        throw new Error(
          `Error al consultar eventos (${response.status}): ${response.statusText}`,
        );
      }

      const events = await response.json();
      pages += 1;

      for (const event of events) {
        if (!event?.created_at) {
          continue;
        }
        totalEvents += 1;
        const date = this.#formatDate(event.created_at);
        const weight = this.#resolveEventWeight(event, countPushCommits);
        counts[date] = (counts[date] || 0) + weight;

        if (sample.length < limitSample) {
          sample.push({
            id: event.id,
            action_name: event.action_name,
            target_type: event.target_type,
            created_at: event.created_at,
            date,
            commit_count: event.push_data?.commit_count ?? null,
            weight,
          });
        }
      }

      nextUrl = this.#getNextPageUrl(response.headers.get("link"));
    }

    const calendar = Object.keys(counts)
      .sort()
      .reduce((accumulator, date) => {
        accumulator[date] = counts[date];
        return accumulator;
      }, {});

    const pending = this.getPendingContributions(calendar);
    const range = this.summarizeCalendarRange(calendar);
    const pendingTotal = pending.reduce(
      (sum, item) => sum + item.pendingCount,
      0,
    );

    return {
      userId,
      pages,
      totalEvents,
      ...range,
      pendingTotal,
      calendar,
      pending,
      sample,
    };
  }
}
