import chalk from 'chalk';

const STEPS = [
  { key: 'fetch', label: 'Fetch issue' },
  { key: 'clone', label: 'Clone & map' },
  { key: 'plan', label: 'Plan fix' },
  { key: 'code', label: 'Generate code' },
  { key: 'test', label: 'Run tests' },
  { key: 'review', label: 'Self-review' },
  { key: 'push', label: 'Push & PR' },
];

export function printProgress(currentStep) {
  const idx = STEPS.findIndex(s => s.key === currentStep);
  const parts = STEPS.map((step, i) => {
    if (i < idx) return chalk.green(`✓ ${step.label}`);
    if (i === idx) return chalk.cyan(`▸ ${step.label}`);
    return chalk.dim(`○ ${step.label}`);
  });
  return parts.join(chalk.dim(' → '));
}

export function printSummary({ issue, plan, applied, testResult, review, pr }) {
  const lines = [''];

  lines.push(chalk.bold('Summary'));
  lines.push(chalk.dim('─'.repeat(50)));

  lines.push(`Issue:    ${issue.title}`);
  lines.push(`Plan:     ${plan.files_to_modify.length} modified, ${plan.files_to_create.length} created`);

  if (testResult) {
    if (testResult.skipped) lines.push(`Tests:    ${chalk.dim('skipped (no test suite)')}`);
    else if (testResult.passed) lines.push(`Tests:    ${chalk.green('passed')}`);
    else lines.push(`Tests:    ${chalk.yellow('failing')}`);
  }

  if (review) {
    if (review.clean) lines.push(`Review:   ${chalk.green('clean')}`);
    else lines.push(`Review:   ${chalk.yellow(`${review.issues.length} issue(s)`)}`);
  }

  if (pr) {
    lines.push(`PR:       ${chalk.cyan(pr.url)}`);
  }

  lines.push('');
  return lines.join('\n');
}
