---

name: lint-and-format
description: Run and fix code (TypeScript/React) and Markdown linting across SBM (SimpleBookmarkManager). Use before builds, commits, or PRs, or when fixing lint/formatting errors.
---

# Lint & Format Skill (SBM)

Use this skill whenever you add or modify TypeScript, React, JSON, or Markdown files in **SBM (SimpleBookmarkManager)**.

## 1. Commands

Run from the repository root:

- **Check everything (code + markdown)**:

  ```bash
  npm run lint
  ```

- **Check code only (ESLint + Prettier check)**:

  ```bash
  npm run lint:code
  ```

- **Check Markdown only (`markdownlint-cli2`)**:

  ```bash
  npm run lint:md
  ```

- **Auto-fix safe lint & formatting issues**:

  ```bash
  npm run lint:fix
  ```

- **Type-check without emitting**:

  ```bash
  npm run typecheck
  ```

## 2. Scope & Configuration

- **Code**: `eslint.config.mjs` (ESLint flat config + `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`) and `.prettierrc` covering `server/`, `client/`, `shared/`, and `scripts/`.
- **Markdown**: `.markdownlint.jsonc` covering `README.md`, `AGENT.md`, `docs/**/*.md`, and `.github/**/*.md`.

## 3. Rules & Standards

1. **Zero warnings policy in CI**: Fix lint errors and warnings rather than disabling rules.
2. **Scoped suppressions only**: If a rule must be disabled for a legitimate reason, disable it for the single line only with a brief explanatory comment—never disable rules file-wide without justification.
3. **Markdown hygiene**:
   - Use ATX headings (`#`, `##`, `###`) with a single `#` H1 per document and no skipped heading levels.
   - Always specify a language on fenced code blocks (e.g., `bash`, `json`, `ts`, `yaml`, `text`).
   - Keep blank lines around headings, lists, tables, and fenced code blocks.
   - Ensure files end with a single trailing newline.
4. **Build Gate**: `npm run build` and `.github/workflows/ci.yml` execute `npm run lint` before compiling. Do not consider a task complete until `npm run lint` and `npm run typecheck` both exit with code `0`.
