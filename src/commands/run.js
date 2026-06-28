import chalk from 'chalk';
import ora from 'ora';
import { rmSync } from 'fs';
import { parseIssueUrl, fetchIssue, fetchRepoMeta, createPullRequest, commentOnIssue, cloneUrl } from '../lib/github.js';
import { getApiKey, getGitHubToken } from '../lib/config.js';
import { cloneAndMap } from '../agent/mapper.js';
import { plan } from '../agent/planner.js';
import { applyChanges } from '../agent/coder.js';
import { printSummary } from '../lib/progress.js';
import { runTests } from '../agent/tester.js';
import { reviewChanges } from '../agent/reviewer.js';

export async function run(issueUrl, opts) {
  const apiKey = getApiKey();
  if (!apiKey) {
    console.error(chalk.red('No Claude API key. Run: patchwork init'));
    process.exit(1);
  }

  const ghToken = getGitHubToken();
  if (!ghToken) {
    console.error(chalk.red('No GitHub token. Run: patchwork init'));
    process.exit(1);
  }

  let parsed;
  try {
    parsed = parseIssueUrl(issueUrl);
  } catch (err) {
    console.error(chalk.red(err.message));
    process.exit(1);
  }

  const { owner, repo, number } = parsed;
  const spinner = ora();

  console.log(chalk.bold(`\npatchwork — ${owner}/${repo}#${number}\n`));

  // Step 1: Fetch issue
  spinner.start('Fetching issue...');
  let issue;
  try {
    issue = await fetchIssue(owner, repo, number);
  } catch (err) {
    spinner.fail('Failed to fetch issue');
    console.error(chalk.dim(err.message));
    process.exit(1);
  }
  spinner.succeed(`Issue: ${issue.title}`);

  if (issue.state === 'closed') {
    console.log(chalk.yellow('  Warning: this issue is closed'));
  }

  // Step 2: Fetch repo metadata
  spinner.start('Fetching repo metadata...');
  let repoMeta;
  try {
    repoMeta = await fetchRepoMeta(owner, repo);
  } catch (err) {
    spinner.fail('Failed to fetch repo metadata');
    console.error(chalk.dim(err.message));
    process.exit(1);
  }
  spinner.succeed(`Repo: ${repoMeta.fullName} (${repoMeta.language || 'unknown'})`);

  // Step 3: Clone and map
  let repoMap;
  try {
    repoMap = await cloneAndMap(cloneUrl(owner, repo), {
      branch: repoMeta.defaultBranch,
      onProgress: (msg) => spinner.start(msg),
    });
  } catch (err) {
    spinner.fail('Failed to clone repository');
    console.error(chalk.dim(err.message));
    process.exit(1);
  }
  spinner.succeed(`Cloned: ${repoMap.fileTree.length} files mapped`);

  try {
    // Step 4: Plan
    let fixPlan;
    try {
      fixPlan = await plan(issue, repoMap, {
        onProgress: (msg) => spinner.start(msg),
      });
    } catch (err) {
      spinner.fail('Planning failed');
      console.error(chalk.dim(err.message));
      process.exit(1);
    }

    const totalChanges = fixPlan.files_to_modify.length + fixPlan.files_to_create.length;
    spinner.succeed(`Plan: ${totalChanges} file(s) to change`);

    if (opts.verbose) {
      console.log(chalk.dim(`\n  Reasoning: ${fixPlan.reasoning}`));
      for (const f of fixPlan.files_to_modify) {
        console.log(chalk.dim(`  Modify: ${f.path} — ${f.change}`));
      }
      for (const f of fixPlan.files_to_create) {
        console.log(chalk.dim(`  Create: ${f.path} — ${f.description}`));
      }
      console.log('');
    }

    if (!totalChanges) {
      console.log(chalk.yellow('\nNo changes needed — the AI couldn\'t determine a fix.'));
      return;
    }

    // Step 5: Apply changes
    let applied;
    try {
      applied = await applyChanges(fixPlan, repoMap, {
        onProgress: (msg) => spinner.start(msg),
      });
    } catch (err) {
      spinner.fail('Code generation failed');
      console.error(chalk.dim(err.message));
      process.exit(1);
    }
    spinner.succeed(`Applied: ${applied.length} file(s) changed`);

    // Step 6: Test (unless --no-test)
    if (opts.test !== false) {
      const testResult = await runTests(repoMap, fixPlan, {
        maxRetries: opts.maxRetries || 3,
        onProgress: (msg) => spinner.start(msg),
      });

      if (testResult.skipped) {
        spinner.info('No test suite found');
      } else if (testResult.passed) {
        spinner.succeed(`Tests passed (attempt ${testResult.attempt})`);
      } else {
        spinner.warn('Tests still failing after retries');
        if (!opts.dryRun) {
          console.log(chalk.yellow('  Proceeding anyway — review the PR carefully'));
        }
      }
    }

    // Step 7: Review
    const review = await reviewChanges(repoMap, fixPlan, {
      onProgress: (msg) => spinner.start(msg),
    });

    if (review.clean) {
      spinner.succeed('Self-review passed');
    } else {
      spinner.warn(`Self-review: ${review.issues.length} issue(s) found`);
    }

    // Dry run: show diff and exit
    if (opts.dryRun) {
      console.log(chalk.bold('\n--- Dry run: diff ---\n'));
      const diff = await repoMap.git.diff(['--cached']);
      printColoredDiff(diff);
      console.log(chalk.dim('\nDry run complete. No PR created.'));
      return;
    }

    // Step 8: Branch, commit, push, PR
    const branchName = opts.branch || `patchwork/issue-${number}`;

    spinner.start('Creating branch and committing...');
    await repoMap.git.checkoutLocalBranch(branchName);
    await repoMap.git.commit(`fix: ${issue.title} (#${number})`);
    spinner.succeed(`Committed on ${branchName}`);

    spinner.start('Pushing to remote...');
    await repoMap.git.push('origin', branchName);
    spinner.succeed('Pushed');

    spinner.start('Opening pull request...');
    const prBody = buildPRBody(issue, fixPlan, applied, review);
    const pr = await createPullRequest(owner, repo, {
      title: `fix: ${issue.title}`,
      body: prBody,
      head: branchName,
      base: repoMeta.defaultBranch,
    });
    spinner.succeed(`PR opened: ${pr.url}`);

    spinner.start('Commenting on issue...');
    await commentOnIssue(owner, repo, number,
      `🔧 Automated fix submitted: ${pr.url}\n\nGenerated by [patchwork](https://github.com/zohaiblazuli/patchwork).`
    );
    spinner.succeed('Commented on issue');

    console.log(printSummary({ issue, plan: fixPlan, applied, testResult: null, review, pr }));
    console.log(chalk.bold.green(`✓ Done! PR: ${pr.url}\n`));

  } finally {
    try {
      rmSync(repoMap.workDir, { recursive: true, force: true });
    } catch {}
  }
}

function buildPRBody(issue, plan, applied, review) {
  const lines = [
    `## Summary`,
    '',
    plan.reasoning,
    '',
    `Fixes ${issue.url}`,
    '',
    '## Changes',
    '',
  ];

  for (const f of applied) {
    lines.push(`- \`${f.path}\` — ${f.action}`);
  }

  if (review.summary) {
    lines.push('', '## Self-Review', '', review.summary);
  }

  lines.push('', '---', '*Generated by [patchwork](https://github.com/zohaiblazuli/patchwork)*');

  return lines.join('\n');
}

function printColoredDiff(diff) {
  for (const line of diff.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) {
      console.log(chalk.green(line));
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      console.log(chalk.red(line));
    } else if (line.startsWith('@@')) {
      console.log(chalk.cyan(line));
    } else {
      console.log(line);
    }
  }
}
