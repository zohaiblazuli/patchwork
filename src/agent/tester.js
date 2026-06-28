import { readFileSync } from 'fs';
import { join } from 'path';
import { execa } from 'execa';
import { askCode } from '../lib/claude.js';

export async function runTests(repoMap, plan, { maxRetries = 3, onProgress } = {}) {
  const testCmd = detectTestCommand(repoMap);

  if (!testCmd) {
    if (onProgress) onProgress('No test command detected, skipping tests');
    return { passed: true, skipped: true };
  }

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (onProgress) onProgress(`Running tests (attempt ${attempt}/${maxRetries})...`);

    const result = await executeTests(repoMap.workDir, testCmd);

    if (result.passed) {
      if (onProgress) onProgress('Tests passed');
      return { passed: true, attempt };
    }

    if (attempt < maxRetries) {
      if (onProgress) onProgress(`Tests failed, attempting fix (${attempt}/${maxRetries})...`);
      await attemptTestFix(repoMap, plan, result.output);
    }
  }

  if (onProgress) onProgress('Tests still failing after retries');
  return { passed: false, maxRetries };
}

function detectTestCommand(repoMap) {
  const pkgPath = join(repoMap.workDir, 'package.json');
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    if (pkg.scripts && pkg.scripts.test && pkg.scripts.test !== 'echo "Error: no test specified" && exit 1') {
      return { cmd: 'npm', args: ['test'], type: 'npm' };
    }
  } catch {}

  const pyprojectPath = join(repoMap.workDir, 'pyproject.toml');
  try {
    readFileSync(pyprojectPath, 'utf8');
    return { cmd: 'pytest', args: [], type: 'pytest' };
  } catch {}

  const goModPath = join(repoMap.workDir, 'go.mod');
  try {
    readFileSync(goModPath, 'utf8');
    return { cmd: 'go', args: ['test', './...'], type: 'go' };
  } catch {}

  const cargoPath = join(repoMap.workDir, 'Cargo.toml');
  try {
    readFileSync(cargoPath, 'utf8');
    return { cmd: 'cargo', args: ['test'], type: 'cargo' };
  } catch {}

  return null;
}

async function executeTests(workDir, testCmd) {
  try {
    const result = await execa(testCmd.cmd, testCmd.args, {
      cwd: workDir,
      timeout: 120000,
      reject: false,
    });

    const output = [result.stdout, result.stderr].filter(Boolean).join('\n');

    return {
      passed: result.exitCode === 0,
      output: output.slice(-5000),
    };
  } catch (err) {
    return {
      passed: false,
      output: err.message.slice(-5000),
    };
  }
}

async function attemptTestFix(repoMap, plan, testOutput) {
  for (const file of plan.files_to_modify) {
    const fullPath = join(repoMap.workDir, file.path);
    let currentContent;
    try {
      currentContent = readFileSync(fullPath, 'utf8');
    } catch { continue; }

    const prompt = `The tests are failing after a code change. Fix the code so tests pass.

**File:** ${file.path}

**Current content (after our changes):**
\`\`\`
${currentContent}
\`\`\`

**Original change intent:** ${file.change}

**Test failure output:**
\`\`\`
${testOutput}
\`\`\`

Fix the code to make the tests pass while still addressing the original issue. Output the complete corrected file.`;

    const fixed = await askCode(prompt, {
      system: 'You are an expert debugger. Fix the code to pass tests. Output only the complete file content.',
    });

    const { writeFileSync } = await import('fs');
    writeFileSync(fullPath, fixed);
  }

  await repoMap.git.add('.');
}
