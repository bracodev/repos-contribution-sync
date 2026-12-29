import { handleGitLabBatchDryRun } from "./handler/gitlab-batch-dry-run.handler.mjs";
import { handleGitLabBatchSync } from "./handler/gitlab-batch-sync.handler.mjs";
import { handleGitLabDryRun } from "./handler/gitlab-dry-run.handler.mjs";
import { handleGitLabInspect } from "./handler/gitlab-inspect.handler.mjs";
import { handleGitLabPlan } from "./handler/gitlab-plan.handler.mjs";
import { handleGitLabStatus } from "./handler/gitlab-status.handler.mjs";

export {
  handleGitLabBatchDryRun,
  handleGitLabBatchSync,
  handleGitLabDryRun,
  handleGitLabInspect,
  handleGitLabPlan,
  handleGitLabStatus,
};

export async function runGitLabFlow(options) {
  if (options.inspect) {
    await handleGitLabInspect(options);
    return;
  }

  if (options.status) {
    handleGitLabStatus(options);
    return;
  }

  if (options.plan) {
    await handleGitLabPlan(options);
    return;
  }

  if (options.syncBatch) {
    await handleGitLabBatchSync(options);
    return;
  }

  if (options.dryRun) {
    await handleGitLabDryRun(options);
    return;
  }

  await handleGitLabBatchSync(options);
}
