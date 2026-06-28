import { askJSON } from '../lib/claude.js';
import { buildTreeString, readRelevantFiles } from './mapper.js';
import { gatherContext } from './context.js';

export async function plan(issue, repoMap, { onProgress } = {}) {
  if (onProgress) onProgress('Generating fix plan...');

  const context = gatherContext(repoMap, issue);

  const treeStr = buildTreeString(repoMap.fileTree);

  const keywords = extractKeywords(issue);
  const relevantFiles = readRelevantFiles(repoMap.workDir, repoMap.fileTree, keywords);

  const fileContents = Object.entries(relevantFiles)
    .map(([path, content]) => `--- ${path} ---\n${content}`)
    .join('\n\n');

  const keyFileContents = Object.entries(repoMap.keyFiles)
    .map(([path, content]) => `--- ${path} ---\n${content}`)
    .join('\n\n');

  const issueContext = formatIssue(issue);

  const contextInfo = [
    `Language: ${context.language}`,
    context.framework ? `Framework: ${context.framework}` : null,
    context.linter ? `Linter: ${context.linter}` : null,
    `Has tests: ${context.hasTests ? 'yes (' + context.testDirs.join(', ') + ')' : 'no'}`,
  ].filter(Boolean).join('\n');

  const prompt = `You are an autonomous coding agent. Analyze this GitHub issue and the repository structure, then create a plan to fix it.

## Issue
${issueContext}

## Project Info
${contextInfo}

## Repository Structure
\`\`\`
${treeStr}
\`\`\`

## Key Config Files
${keyFileContents || 'None found.'}

## Relevant Source Files
${fileContents || 'No files matched the issue keywords. You may need to examine the file tree to identify the right files.'}

## Your Task

Create a precise fix plan. Return JSON with this structure:
{
  "reasoning": "Brief explanation of the root cause and your approach",
  "files_to_modify": [
    { "path": "src/example.js", "change": "Description of what to change and why" }
  ],
  "files_to_create": [
    { "path": "src/new-file.js", "description": "What this file should contain" }
  ],
  "test_strategy": "How to verify the fix works (which tests to run, what to check)"
}

Be specific about file paths and changes. Reference exact function names and line-level changes where possible. Only include files that actually need changes.`;

  const result = await askJSON(prompt, {
    system: 'You are an expert software engineer acting as an autonomous coding agent. You analyze codebases, understand issues, and produce precise fix plans. Be conservative — change only what is necessary.',
    maxTokens: 4096,
  });

  if (!result.files_to_modify) result.files_to_modify = [];
  if (!result.files_to_create) result.files_to_create = [];
  if (!result.reasoning) result.reasoning = '';
  if (!result.test_strategy) result.test_strategy = '';

  return result;
}

function extractKeywords(issue) {
  const text = `${issue.title} ${issue.body}`;
  const words = text
    .replace(/[^a-zA-Z0-9_./-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2)
    .filter(w => !['the', 'and', 'for', 'but', 'not', 'this', 'that', 'with', 'from', 'are', 'was', 'has', 'have', 'been', 'will', 'can', 'should', 'would', 'could'].includes(w.toLowerCase()));

  const filePatterns = text.match(/[\w./]+\.\w{1,4}/g) || [];
  const functionPatterns = text.match(/\b\w+\(\)/g) || [];

  return [...new Set([
    ...filePatterns,
    ...functionPatterns.map(f => f.replace('()', '')),
    ...words.slice(0, 20),
  ])];
}

function formatIssue(issue) {
  let text = `**${issue.title}**\n\n${issue.body}`;

  if (issue.labels.length) {
    text += `\n\nLabels: ${issue.labels.join(', ')}`;
  }

  if (issue.comments.length) {
    text += '\n\n### Comments\n';
    for (const c of issue.comments.slice(0, 5)) {
      text += `\n**@${c.user}:** ${c.body}\n`;
    }
  }

  return text;
}
