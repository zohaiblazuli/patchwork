import { input, password } from '@inquirer/prompts';
import chalk from 'chalk';
import Anthropic from '@anthropic-ai/sdk';
import { Octokit } from 'octokit';
import { loadConfig, saveConfig } from '../lib/config.js';

export async function init() {
  console.log(chalk.bold('\npatchwork setup\n'));

  const config = loadConfig();

  const apiKey = await password({
    message: 'Claude API key:',
    default: config.apiKey ? '••••' + config.apiKey.slice(-8) : undefined,
  });

  if (apiKey && !apiKey.startsWith('••••')) {
    const client = new Anthropic({ apiKey });
    try {
      await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'hi' }],
      });
      console.log(chalk.green('  ✓ Claude API key valid'));
      config.apiKey = apiKey;
    } catch (err) {
      console.log(chalk.red(`  ✗ Claude API key invalid: ${err.message}`));
      return;
    }
  }

  const ghToken = await password({
    message: 'GitHub personal access token (repo scope):',
    default: config.githubToken ? '••••' + config.githubToken.slice(-8) : undefined,
  });

  if (ghToken && !ghToken.startsWith('••••')) {
    try {
      const gh = new Octokit({ auth: ghToken });
      const { data } = await gh.rest.users.getAuthenticated();
      console.log(chalk.green(`  ✓ GitHub token valid (${data.login})`));
      config.githubToken = ghToken;
    } catch (err) {
      console.log(chalk.red(`  ✗ GitHub token invalid: ${err.message}`));
      return;
    }
  }

  saveConfig(config);
  console.log(chalk.green('\n✓ Config saved. You\'re ready to go.\n'));
  console.log(chalk.dim('Usage: patchwork https://github.com/user/repo/issues/42'));
}
