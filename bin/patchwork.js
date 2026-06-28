#!/usr/bin/env node

import { program } from 'commander';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));

program
  .name('patchwork')
  .description('Give it a GitHub issue, get back a pull request.')
  .version(pkg.version);

program
  .command('init')
  .description('Set up GitHub token and Claude API key')
  .action(async () => {
    const { init } = await import('../src/commands/init.js');
    await init();
  });

program
  .command('status')
  .description('Check if credentials are configured and valid')
  .action(async () => {
    const { validate } = await import('../src/commands/validate.js');
    await validate();
  });

program
  .argument('<issue-url>', 'GitHub issue URL (e.g. https://github.com/user/repo/issues/42)')
  .option('--dry-run', 'plan the fix but don\'t push or open PR')
  .option('--branch <name>', 'custom branch name')
  .option('--no-test', 'skip test suite execution')
  .option('--max-retries <n>', 'max test-fix retries', '3')
  .option('--verbose', 'show agent reasoning steps')
  .action(async (issueUrl, opts) => {
    const { run } = await import('../src/commands/run.js');
    await run(issueUrl, { ...opts, maxRetries: parseInt(opts.maxRetries, 10) });
  });

process.on('unhandledRejection', (err) => {
  console.error(`\n${err.message || err}`);
  process.exit(1);
});

program.parse();

if (!process.argv.slice(2).length) {
  program.help();
}
