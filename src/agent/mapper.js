import { simpleGit } from 'simple-git';
import { readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { tmpdir } from 'os';
import { mkdtempSync } from 'fs';
import { glob } from 'glob';

const IGNORE_DIRS = [
  'node_modules', '.git', 'dist', 'build', 'coverage',
  '.next', '.nuxt', '__pycache__', '.venv', 'vendor',
  '.idea', '.vscode', '.cache',
];

const KEY_FILES = [
  'package.json', 'tsconfig.json', 'pyproject.toml',
  'Cargo.toml', 'go.mod', 'Makefile', 'Dockerfile',
  '.eslintrc*', 'jest.config.*', 'vitest.config.*',
];

const MAX_CONTEXT_BYTES = 50 * 1024;

export async function cloneAndMap(cloneUrlStr, { branch, onProgress } = {}) {
  const workDir = mkdtempSync(join(tmpdir(), 'patchwork-'));

  if (onProgress) onProgress('Cloning repository...');

  const git = simpleGit();
  await git.clone(cloneUrlStr, workDir, ['--depth', '1', '--branch', branch || 'main']);

  if (onProgress) onProgress('Mapping file tree...');

  const allFiles = await glob('**/*', {
    cwd: workDir,
    nodir: true,
    ignore: IGNORE_DIRS.map(d => `${d}/**`),
    dot: false,
  });

  const fileTree = allFiles.map(f => {
    const fullPath = join(workDir, f);
    try {
      const stat = statSync(fullPath);
      return { path: f, size: stat.size };
    } catch {
      return { path: f, size: 0 };
    }
  });

  const keyFiles = findKeyFiles(workDir, fileTree);

  return {
    workDir,
    fileTree,
    keyFiles,
    git: simpleGit(workDir),
  };
}

function findKeyFiles(workDir, fileTree) {
  const found = {};

  for (const pattern of KEY_FILES) {
    const match = fileTree.find(f =>
      f.path === pattern || f.path.match(new RegExp(pattern.replace('*', '.*')))
    );
    if (match && match.size < 10000) {
      try {
        found[match.path] = readFileSync(join(workDir, match.path), 'utf8');
      } catch {}
    }
  }

  return found;
}

export function readRelevantFiles(workDir, fileTree, keywords) {
  const relevant = {};
  let totalSize = 0;

  const scored = fileTree
    .filter(f => isTextFile(f.path) && f.size < 20000 && f.size > 0)
    .map(f => {
      let score = 0;
      const lower = f.path.toLowerCase();
      for (const kw of keywords) {
        if (lower.includes(kw.toLowerCase())) score += 10;
      }
      if (lower.includes('test')) score += 2;
      if (lower.endsWith('.md')) score -= 5;
      if (lower.includes('config')) score += 1;
      return { ...f, score };
    })
    .filter(f => f.score > 0)
    .sort((a, b) => b.score - a.score);

  for (const f of scored) {
    if (totalSize >= MAX_CONTEXT_BYTES) break;
    try {
      const content = readFileSync(join(workDir, f.path), 'utf8');
      relevant[f.path] = content;
      totalSize += content.length;
    } catch {}
  }

  return relevant;
}

function isTextFile(path) {
  const ext = path.split('.').pop().toLowerCase();
  const textExts = [
    'js', 'jsx', 'ts', 'tsx', 'py', 'rb', 'go', 'rs', 'java',
    'c', 'cpp', 'h', 'hpp', 'cs', 'php', 'swift', 'kt',
    'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'css', 'scss',
    'md', 'txt', 'sh', 'bash', 'zsh', 'fish',
    'sql', 'graphql', 'proto', 'env', 'cfg', 'ini', 'conf',
  ];
  return textExts.includes(ext);
}

export function buildTreeString(fileTree) {
  const dirs = new Map();

  for (const f of fileTree) {
    const parts = f.path.split('/');
    const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '.';
    if (!dirs.has(dir)) dirs.set(dir, []);
    dirs.get(dir).push(parts[parts.length - 1]);
  }

  const lines = [];
  for (const [dir, files] of [...dirs.entries()].sort()) {
    lines.push(`${dir}/`);
    for (const file of files.sort()) {
      lines.push(`  ${file}`);
    }
  }

  return lines.join('\n');
}
