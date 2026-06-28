import chalk from 'chalk';
import { getApiKey, getGitHubToken } from '../lib/config.js';
import Anthropic from '@anthropic-ai/sdk';
import { Octokit } from 'octokit';

export async function validate() {
  console.log(chalk.bold('\npatchwork status\n'));

  let allGood = true;

  const apiKey = getApiKey();
  if (apiKey) {
    try {
      const client = new Anthropic({ apiKey });
      await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'hi' }],
      });
      console.log(chalk.green('  ✓ Claude API key valid'));
    } catch {
      console.log(chalk.red('  ✗ Claude API key invalid or expired'));
      allGood = false;
    }
  } else {
    console.log(chalk.red('  ✗ No Claude API key'));
    allGood = false;
  }

  const ghToken = getGitHubToken();
  if (ghToken) {
    try {
      const gh = new Octokit({ auth: ghToken });
      const { data } = await gh.rest.users.getAuthenticated();
      console.log(chalk.green(`  ✓ GitHub token valid (${data.login})`));

      const { data: scopes } = await gh.request('GET /user');
      console.log(chalk.dim(`    Scopes: check token permissions at github.com/settings/tokens`));
    } catch {
      console.log(chalk.red('  ✗ GitHub token invalid or expired'));
      allGood = false;
    }
  } else {
    console.log(chalk.red('  ✗ No GitHub token'));
    allGood = false;
  }

  console.log('');

  if (allGood) {
    console.log(chalk.green('Ready to go. Run: patchwork <issue-url>'));
  } else {
    console.log(chalk.yellow('Run: patchwork init to set up missing credentials'));
  }

  console.log('');
}
