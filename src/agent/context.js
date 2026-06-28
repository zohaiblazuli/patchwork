import { readFileSync } from 'fs';
import { join } from 'path';

export function gatherContext(repoMap, issue) {
  const context = {
    hasTests: false,
    testDirs: [],
    language: detectLanguage(repoMap),
    framework: null,
    linter: null,
  };

  for (const f of repoMap.fileTree) {
    const lower = f.path.toLowerCase();
    if (lower.includes('test') || lower.includes('spec') || lower.includes('__tests__')) {
      context.hasTests = true;
      const dir = f.path.split('/').slice(0, -1).join('/');
      if (dir && !context.testDirs.includes(dir)) {
        context.testDirs.push(dir);
      }
    }
  }

  if (repoMap.keyFiles['package.json']) {
    try {
      const pkg = JSON.parse(repoMap.keyFiles['package.json']);
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };

      if (deps.react) context.framework = 'React';
      else if (deps.vue) context.framework = 'Vue';
      else if (deps.next) context.framework = 'Next.js';
      else if (deps.express) context.framework = 'Express';
      else if (deps.fastify) context.framework = 'Fastify';

      if (deps.eslint) context.linter = 'ESLint';
      if (deps.prettier) context.linter = (context.linter ? context.linter + ' + ' : '') + 'Prettier';
    } catch {}
  }

  return context;
}

function detectLanguage(repoMap) {
  const counts = {};
  for (const f of repoMap.fileTree) {
    const ext = f.path.split('.').pop().toLowerCase();
    counts[ext] = (counts[ext] || 0) + 1;
  }

  const langMap = {
    js: 'JavaScript', jsx: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript',
    py: 'Python', rb: 'Ruby', go: 'Go', rs: 'Rust', java: 'Java',
    cs: 'C#', cpp: 'C++', c: 'C', php: 'PHP', swift: 'Swift', kt: 'Kotlin',
  };

  let topExt = null;
  let topCount = 0;
  for (const [ext, count] of Object.entries(counts)) {
    if (langMap[ext] && count > topCount) {
      topExt = ext;
      topCount = count;
    }
  }

  return topExt ? langMap[topExt] : 'unknown';
}
