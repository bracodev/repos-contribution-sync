import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "../..");
const defaultEnvFile = path.join(projectRoot, ".env");

const envPath =
  process.env.DOTENV_CONFIG_PATH === "/dev/null"
    ? "/dev/null"
    : process.env.DOTENV_CONFIG_PATH || defaultEnvFile;

if (envPath !== "/dev/null") {
  loadEnv({ path: envPath });
}

const DEFAULT_GITLAB_BASE_URL = "https://gitlab.com/api/v4";
const DEFAULT_GITLAB_TIME_ZONE = "America/Caracas";
const DEFAULT_GITHUB_TARGET_BRANCH = "main";
const DEFAULT_MIRROR_AUTHOR_NAME = "bracodev";

const resolveFromRoot = (value, fallback) => {
  const target = value?.trim() || fallback;
  return target ? path.resolve(projectRoot, target) : "";
};

export const syncConfig = {
  projectRoot,
  mirrorRepoPath: resolveFromRoot(process.env.MIRROR_REPO_PATH, ""),
  mirrorStateDir: resolveFromRoot(
    process.env.MIRROR_STATE_DIR || process.env.STATE_DIR,
    ".state",
  ),
  mirrorAuthorEmail: process.env.MIRROR_AUTHOR_EMAIL?.trim() || "",
  mirrorAuthorName:
    process.env.MIRROR_AUTHOR_NAME?.trim() || DEFAULT_MIRROR_AUTHOR_NAME,

  githubRemoteUrl: process.env.GITHUB_REMOTE_URL?.trim() || "",
  githubTargetBranch:
    process.env.GITHUB_TARGET_BRANCH?.trim() || DEFAULT_GITHUB_TARGET_BRANCH,

  gitlabUsername: process.env.GITLAB_USERNAME?.trim() || "",
  gitlabToken: process.env.GITLAB_TOKEN?.trim() || "",
  gitlabBaseUrl: (
    process.env.GITLAB_BASE_URL?.trim() || DEFAULT_GITLAB_BASE_URL
  ).replace(/\/$/, ""),
  gitlabTimeZone:
    process.env.GITLAB_TIME_ZONE?.trim() || DEFAULT_GITLAB_TIME_ZONE,

  bitbucketUsername: process.env.BITBUCKET_USERNAME?.trim() || "",
  bitbucketToken: process.env.BITBUCKET_TOKEN?.trim() || "",
  bitbucketWorkspace: process.env.BITBUCKET_WORKSPACE?.trim() || "",
};

export function requireSyncConfig(requiredKeys) {
  const missing = requiredKeys.filter((key) => {
    const value = syncConfig[key];
    return typeof value !== "string" || value.trim().length === 0;
  });

  if (missing.length > 0) {
    throw new Error(`Missing required config: ${missing.join(", ")}`);
  }
}
