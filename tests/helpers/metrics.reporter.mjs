const metricsStore = {
  byRepo: new Map(),
  remotePushes: [],
};

export function resetMetrics() {
  metricsStore.byRepo.clear();
  metricsStore.remotePushes.length = 0;
}

export function recordRepoContributions(repoKey, count) {
  const currentCount = metricsStore.byRepo.get(repoKey) ?? 0;
  metricsStore.byRepo.set(repoKey, currentCount + Number(count || 0));
}

export function recordRemotePush({ target, branch, commitsPushed, remoteSha }) {
  metricsStore.remotePushes.push({
    target,
    branch,
    commitsPushed: Number(commitsPushed || 0),
    remoteSha,
  });
}

export function buildMetricsSummary() {
  const repos = Object.fromEntries(metricsStore.byRepo.entries());
  const totalContributions = Array.from(metricsStore.byRepo.values()).reduce(
    (acc, value) => acc + value,
    0,
  );
  const totalPushedCommits = metricsStore.remotePushes.reduce(
    (acc, item) => acc + item.commitsPushed,
    0,
  );

  return {
    repos,
    totalContributions,
    remotePushes: [...metricsStore.remotePushes],
    totalPushedCommits,
  };
}
