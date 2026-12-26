# Contributing to SBM (Simple Bookmark Manager)

Thank you for your interest in contributing to **Simple Bookmark Manager (SBM)**! Whether you are fixing a typo, reporting a bug, improving documentation, or building a new feature, contributions of all sizes are welcome.

## Ways to Contribute

- **Report bugs** or **suggest features** by opening an issue on [GitHub Issues](https://github.com/seehase/simple-bookmark-manager/issues).
- **Improve documentation** in `README.md` or under `docs/`.
- **Submit code changes** (bug fixes, UI improvements, tests, or new features) via a Pull Request.

## Step-by-Step Pull Request Workflow

### 1. Fork the Repository

1. Open [https://github.com/seehase/simple-bookmark-manager](https://github.com/seehase/simple-bookmark-manager).
2. Click **Fork** in the top-right corner to create your own copy under your GitHub account.

### 2. Clone Your Fork Locally

```bash
git clone https://github.com/<your-username>/simple-bookmark-manager.git
cd simple-bookmark-manager
git remote add upstream https://github.com/seehase/simple-bookmark-manager.git
```

### 3. Set Up Local Development

Requires **Node.js 22+**.

```bash
cp .env.local.example .env.local
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend (Express): `http://127.0.0.1:3333`

Never commit `.env.local`, `data/`, or `data-local/` (they are already in `.gitignore`).

### 4. Create a Feature or Fix Branch

Always branch off an up-to-date `main`:

```bash
git fetch upstream
git checkout main
git merge upstream/main
git checkout -b feat/my-short-feature-name
```

Use descriptive branch prefixes such as `feat/...`, `fix/...`, or `docs/...`.

### 5. Make Your Changes & Follow Guidelines

- Keep changes focused and well-tested (minimum **80%** test coverage for lines/statements/functions and **70%** for branches).
- Follow the project's security rules in [Architecture](architecture.md) and [Implementation Guide](implementation.md):
  - Never use `dangerouslySetInnerHTML`, `innerHTML`, or `eval`.
  - Validate all user input with Zod (`@sbm/shared`) and enforce `http://`/`https://` URLs.
  - Keep outbound HTTP calls SSRF-safe via `safeFetch`.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (used by automated releases):
  - `feat: ...` — new user-facing feature (minor bump)
  - `fix: ...` — bug fix (patch bump)
  - `docs: ...` — documentation only
  - `chore: ...` — maintenance, tooling, dependencies

### 6. Run All Quality Checks Locally

Before pushing, make sure linting, formatting, builds, and coverage all pass with zero errors:

```bash
npm run lint:fix
npm run build
npm run test:coverage
```

### 7. Commit, Push & Open a Pull Request

```bash
git add -A
git commit -m "feat: describe your change clearly"
git push -u origin feat/my-short-feature-name
```

Then open your fork on GitHub and click **Compare & pull request** targeting `seehase/simple-bookmark-manager:main`:

- Provide a clear summary of **what** changed and **why**.
- Include screenshots for UI changes.
- Reference any related issue (e.g., `Fixes #12`).
- Wait for the GitHub Actions CI (`verify`) check to turn green and address any review feedback.

## Keeping Your Branch Up to Date

If `main` moves ahead while your PR is open:

```bash
git fetch upstream
git rebase upstream/main
git push --force-with-lease
```

## License

By contributing to SBM, you agree that your contributions will be licensed under the project's [MIT License](../LICENSE).
