# patchwork

Give it a GitHub issue URL, get back a pull request. Autonomous AI agent that clones the repo, reads the codebase, plans a fix, writes the code, runs tests, self-reviews, and opens a PR — without human intervention.

## Install

```bash
git clone https://github.com/zohaiblazuli/patchwork.git
cd patchwork
npm install
```

## Setup

```bash
patchwork init
```

You'll need:
- **Claude API key** — from [console.anthropic.com](https://console.anthropic.com)
- **GitHub personal access token** — with `repo` scope, from [github.com/settings/tokens](https://github.com/settings/tokens)

Or set environment variables:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
export GITHUB_TOKEN=ghp_...
```

## Usage

```bash
# Fix an issue — clones, plans, codes, tests, and opens a PR
patchwork https://github.com/user/repo/issues/42

# See what it would do without actually pushing
patchwork https://github.com/user/repo/issues/42 --dry-run

# Watch the agent think
patchwork https://github.com/user/repo/issues/42 --verbose

# Skip tests (for repos without a test suite)
patchwork https://github.com/user/repo/issues/42 --no-test

# Custom branch name
patchwork https://github.com/user/repo/issues/42 --branch fix/login-bug

# Check if your credentials are set up
patchwork status
```

## How It Works

```
Issue URL
  │
  ▼
┌─────────────┐
│ Fetch Issue  │  ← GitHub API: title, body, comments, labels
└──────┬──────┘
       ▼
┌─────────────┐
│ Clone & Map  │  ← Shallow clone, file tree, key files
└──────┬──────┘
       ▼
┌─────────────┐
│   Plan Fix   │  ← Claude: issue + codebase → structured plan
└──────┬──────┘
       ▼
┌─────────────┐
│ Generate Code│  ← Claude: for each file, current content + change → new content
└──────┬──────┘
       ▼
┌─────────────┐
│  Run Tests   │  ← Detect test runner, execute, retry on failure (up to 3x)
└──────┬──────┘
       ▼
┌─────────────┐
│ Self-Review  │  ← Claude: review the diff for bugs, auto-fix errors
└──────┬──────┘
       ▼
┌─────────────┐
│  Push & PR   │  ← Branch, commit, push, open PR, comment on issue
└─────────────┘
```

### Agent Steps in Detail

1. **Fetch** — Grabs issue title, body, labels, and comments via GitHub API. Also fetches repo metadata (default branch, language).

2. **Clone & Map** — Shallow clones the repo into a temp directory. Walks the file tree (ignoring node_modules, .git, dist, etc.). Reads key config files (package.json, tsconfig, etc.). Identifies relevant source files by matching issue keywords against file paths.

3. **Plan** — Sends the issue details, file tree, and relevant source code to Claude. Claude returns a structured plan: which files to modify, what to change, and a test strategy.

4. **Code** — For each file in the plan, sends Claude the current content plus the change description. Claude returns the complete modified file. Writes each file to disk.

5. **Test** — Detects the test runner (npm test, pytest, go test, cargo test). Runs the suite. If tests fail, sends the failure output back to Claude for a fix. Retries up to 3 times (configurable with `--max-retries`).

6. **Review** — Generates a diff of all changes and sends it to Claude for a self-review. If Claude flags errors, auto-fixes them. One review pass only (no infinite loop).

7. **Push & PR** — Creates a branch (`patchwork/issue-N`), commits with a conventional commit message, pushes, opens a PR with a summary that links to the original issue, and comments on the issue with a link to the PR.

## Options

| Flag | Description |
|------|-------------|
| `--dry-run` | Plan + code but don't push or open PR |
| `--branch <name>` | Custom branch name (default: `patchwork/issue-N`) |
| `--no-test` | Skip test suite execution |
| `--max-retries <n>` | Max test-fix retries (default: 3) |
| `--verbose` | Show agent reasoning and plan details |

## Commands

| Command | Description |
|---------|-------------|
| `patchwork init` | Interactive setup for API keys |
| `patchwork status` | Validate credentials |
| `patchwork <url>` | Fix an issue |

## Supported Languages

patchwork works with any GitHub repo. Test detection supports:
- **JavaScript/TypeScript** — `npm test`
- **Python** — `pytest`
- **Go** — `go test ./...`
- **Rust** — `cargo test`

For other languages, use `--no-test` and verify manually.

## Requirements

- Node.js 18+
- Claude API key
- GitHub personal access token with `repo` scope

## License

MIT
