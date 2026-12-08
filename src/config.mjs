import { config as loadEnv } from 'dotenv';

loadEnv();

export const config = {
    gitlabUsername: process.env.GITLAB_USERNAME,
    bitbucketUsername: process.env.BITBUCKET_USERNAME,
    bitbucketToken: process.env.BITBUCKET_TOKEN,
    bitbucketWorkspace: process.env.BITBUCKET_WORKSPACE,
    mirrorRepoPath: process.env.MIRROR_REPO_PATH,
    authorEmail: process.env.AUTHOR_EMAIL,
    authorName: process.env.AUTHOR_NAME || 'bracodev',
    githubRemoteUrl: process.env.GITHUB_REMOTE_URL,
    stateFileGitLab: `${process.env.MIRROR_REPO_PATH}/.synced-dates.json`,
    stateFileBitbucket: `${process.env.MIRROR_REPO_PATH}/.synced-bitbucket-dates.json`,
};

export function requireConfig(keys) {
    const missing = keys.filter(key => !config[key]);
    if (missing.length > 0) {
        throw new Error(`Missing required config: ${missing.join(', ')}`);
    }
}