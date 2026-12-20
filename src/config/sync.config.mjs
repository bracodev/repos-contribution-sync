import path from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv();

const DEFAULT_AUTHOR_NAME = "bracodev";
const DEFAULT_BRANCH = "main";
const DEFAULT_STATE_DIR = ".state";

const mirrorRepoPath = process.env.MIRROR_REPO_PATH
  ? path.resolve(process.env.MIRROR_REPO_PATH)
  : "";
const stateDirectory = process.env.STATE_DIR
  ? path.resolve(process.env.STATE_DIR)
  : path.join(process.cwd(), DEFAULT_STATE_DIR);

export const syncConfig = {
  gitlabUsername: process.env.GITLAB_USERNAME?.trim() || "",
  bitbucketUsername: process.env.BITBUCKET_USERNAME?.trim() || "",
  bitbucketToken: process.env.BITBUCKET_TOKEN?.trim() || "",
  bitbucketWorkspace: process.env.BITBUCKET_WORKSPACE?.trim() || "",
  mirrorRepoPath,
  stateDirectory,
  authorEmail: process.env.AUTHOR_EMAIL?.trim() || "",
  authorName: process.env.AUTHOR_NAME?.trim() || DEFAULT_AUTHOR_NAME,
  githubRemoteUrl: process.env.GITHUB_REMOTE_URL?.trim() || "",
  targetBranch: process.env.TARGET_BRANCH?.trim() || DEFAULT_BRANCH,
  stateFileGitLab: path.join(stateDirectory, "gitlab-synced-dates.json"),
  stateFileBitbucket: path.join(stateDirectory, "bitbucket-synced-dates.json"),
  lockFilePath: path.join(stateDirectory, "sync.lock"),
};

export function assertRequiredConfig(keys) {
  const missingKeys = keys.filter((key) => !syncConfig[key]);

  if (missingKeys.length > 0) {
    throw new Error(`Missing required config: ${missingKeys.join(", ")}`);
  }
}

export function assertProviderConfig(target) {
  const baseKeys = ["mirrorRepoPath", "authorEmail", "githubRemoteUrl"];

  if (target === "gitlab") {
    assertRequiredConfig([...baseKeys, "gitlabUsername"]);
    return;
  }

  if (target === "bitbucket") {
    assertRequiredConfig([
      ...baseKeys,
      "bitbucketUsername",
      "bitbucketToken",
      "bitbucketWorkspace",
    ]);
    return;
  }

  if (target === "all") {
    assertRequiredConfig([
      ...baseKeys,
      "gitlabUsername",
      "bitbucketUsername",
      "bitbucketToken",
      "bitbucketWorkspace",
    ]);
  }
}
