import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { askCode } from '../lib/claude.js';

export async function applyChanges(plan, repoMap, { onProgress } = {}) {
  const applied = [];

  for (const file of plan.files_to_modify) {
    if (onProgress) onProgress(`Modifying ${file.path}...`);

    const fullPath = join(repoMap.workDir, file.path);
    let currentContent;
    try {
      currentContent = readFileSync(fullPath, 'utf8');
    } catch {
      if (onProgress) onProgress(`  Warning: ${file.path} not found, skipping`);
      continue;
    }

    const newContent = await generateModification(file.path, currentContent, file.change, plan.reasoning);

    writeFileSync(fullPath, newContent);
    applied.push({ path: file.path, action: 'modified' });
  }

  for (const file of plan.files_to_create) {
    if (onProgress) onProgress(`Creating ${file.path}...`);

    const fullPath = join(repoMap.workDir, file.path);
    mkdirSync(dirname(fullPath), { recursive: true });

    const content = await generateNewFile(file.path, file.description, plan.reasoning);

    writeFileSync(fullPath, content);
    applied.push({ path: file.path, action: 'created' });
  }

  await repoMap.git.add('.');

  return applied;
}

async function generateModification(filePath, currentContent, changeDescription, reasoning) {
  const prompt = `You are modifying an existing file as part of a bug fix.

**File:** ${filePath}

**Current content:**
\`\`\`
${currentContent}
\`\`\`

**Change required:** ${changeDescription}

**Context:** ${reasoning}

Output the complete modified file. Keep all existing code that shouldn't change. Only modify what the change description requires. Maintain the file's existing style (indentation, quotes, semicolons).`;

  return askCode(prompt, {
    system: 'You are an expert programmer. Output only the complete file content with the requested changes applied. No explanations.',
  });
}

async function generateNewFile(filePath, description, reasoning) {
  const prompt = `You are creating a new file as part of a bug fix.

**File path:** ${filePath}
**Purpose:** ${description}
**Context:** ${reasoning}

Output the complete file content. Follow standard conventions for the file type. Include necessary imports/requires.`;

  return askCode(prompt, {
    system: 'You are an expert programmer. Output only the complete file content. No explanations.',
  });
}
