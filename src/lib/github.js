import { Octokit } from 'octokit';
import { getGitHubToken } from './config.js';

let octokit = null;

function getOctokit() {
  if (!octokit) {
    const token = getGitHubToken();
    if (!token) {
      throw new Error(
        'No GitHub token found. Set GITHUB_TOKEN or run: patchwork init'
      );
    }
    octokit = new Octokit({ auth: token });
  }
  return octokit;
}

export function parseIssueUrl(url) {
  const match = url.match(
    /github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)/
  );
  if (!match) {
    throw new Error(`Invalid GitHub issue URL: ${url}`);
  }
  return {
    owner: match[1],
    repo: match[2],
    number: parseInt(match[3], 10),
  };
}

export async function fetchIssue(owner, repo, number) {
  const gh = getOctokit();

  const { data: issue } = await gh.rest.issues.get({
    owner,
    repo,
    issue_number: number,
  });

  const { data: comments } = await gh.rest.issues.listComments({
    owner,
    repo,
    issue_number: number,
    per_page: 20,
  });

  return {
    title: issue.title,
    body: issue.body || '',
    state: issue.state,
    labels: issue.labels.map(l => (typeof l === 'string' ? l : l.name)),
    user: issue.user.login,
    comments: comments.map(c => ({
      user: c.user.login,
      body: c.body,
    })),
    url: issue.html_url,
  };
}

export async function fetchRepoMeta(owner, repo) {
  const gh = getOctokit();

  const { data } = await gh.rest.repos.get({ owner, repo });

  return {
    defaultBranch: data.default_branch,
    language: data.language,
    private: data.private,
    cloneUrl: data.clone_url,
    fullName: data.full_name,
    description: data.description,
  };
}

export async function createPullRequest(owner, repo, { title, body, head, base }) {
  const gh = getOctokit();

  const { data: pr } = await gh.rest.pulls.create({
    owner,
    repo,
    title,
    body,
    head,
    base,
  });

  return {
    number: pr.number,
    url: pr.html_url,
  };
}

export async function commentOnIssue(owner, repo, number, body) {
  const gh = getOctokit();

  await gh.rest.issues.createComment({
    owner,
    repo,
    issue_number: number,
    body,
  });
}

export function cloneUrl(owner, repo) {
  const token = getGitHubToken();
  return `https://${token}@github.com/${owner}/${repo}.git`;
}
