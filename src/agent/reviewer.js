import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { askJSON, askCode } from '../lib/claude.js';

export async function reviewChanges(repoMap, plan, { onProgress } = {}) {
  if (onProgress) onProgress('Self-reviewing changes...');

  const diff = await repoMap.git.diff(['--cached']);

  if (!diff.trim()) {
    return { issues: [], clean: true };
  }

  const review = await askJSON(`Review this code diff for bugs, style issues, or incomplete changes.

## Context
This diff is a fix for: ${plan.reasoning}

## Diff
\`\`\`diff
${diff.slice(0, 10000)}
\`\`\`

Return JSON:
{
  "issues": [
    {
      "severity": "error" | "warning",
      "file": "path/to/file.js",
      "description": "What's wrong and how to fix it"
    }
  ],
  "summary": "Overall assessment"
}

Only flag real issues. Don't flag style preferences. An empty issues array means the diff looks good.`, {
    system: 'You are a senior code reviewer. Be precise and practical. Only flag issues that would cause bugs, break tests, or violate obvious conventions. Do not nitpick.',
  });

  if (!review.issues || !review.issues.length) {
    if (onProgress) onProgress('Review passed — no issues found');
    return { issues: [], clean: true, summary: review.summary };
  }

  const errors = review.issues.filter(i => i.severity === 'error');

  if (errors.length) {
    if (onProgress) onProgress(`Found ${errors.length} error(s), applying fixes...`);
    await applyReviewFixes(repoMap, errors);
    await repoMap.git.add('.');
  }

  return {
    issues: review.issues,
    clean: !errors.length,
    summary: review.summary,
  };
}

async function applyReviewFixes(repoMap, errors) {
  const fileErrors = new Map();
  for (const err of errors) {
    if (!fileErrors.has(err.file)) fileErrors.set(err.file, []);
    fileErrors.get(err.file).push(err.description);
  }

  for (const [filePath, descriptions] of fileErrors) {
    const fullPath = join(repoMap.workDir, filePath);
    let content;
    try {
      content = readFileSync(fullPath, 'utf8');
    } catch { continue; }

    const prompt = `Fix these issues in the file:

**File:** ${filePath}

**Issues:**
${descriptions.map((d, i) => `${i + 1}. ${d}`).join('\n')}

**Current content:**
\`\`\`
${content}
\`\`\`

Output the complete fixed file.`;

    const fixed = await askCode(prompt, {
      system: 'You are an expert debugger. Fix only the flagged issues. Do not change anything else.',
    });

    writeFileSync(fullPath, fixed);
  }
}
