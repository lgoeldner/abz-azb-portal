# AbiZeitBetrug implementation workflow

## Product boundaries

German private portal for LMGU Jahrgang 2027. Students read their own submissions. Managers read all categories and edit assigned categories. Never introduce public uploads, production mock login.

## Agent tiers

Use bounded delegation for implementation, as requested by the owner. Coordinate at most three workers with one lead. Model assignments: GPT-6.1 Sol/high or Opus 5.5 for architecture and critical independent review; GPT-6 Luna xhigh / Sonnet 5.5 for feature implementation; GPT-6 Luna/medium / Haiku 5.5 xhigh for routine fixtures, UI work under fixed contracts, and documentation. Escalate ambiguous security or data-integrity work to the architecture tier.

Give each worker file ownership, an API contract, and acceptance tests. Do not let two workers edit the same files concurrently. The lead owns integration and changes to shared contracts. Reviewers must be independent of the code they approve.

## Contracts and validation

- Start with docs/repo-map.md: `rg -i '<topic>' docs/repo-map.md` before exploring the tree.
- Read docs/implementation-contract.md and docs/openapi.json before API work.
- docs/openapi.json is generated from the Go route table (`apiRoutes` in http.go) and the request/response types (contract.go, types.go struct tags). Change the Go side, then run `node scripts/check-contract.mjs --write` to regenerate OpenAPI and TypeScript. Never edit either generated file by hand.
- Run `make check` for every change; add the matching `make check-server`, `check-web`, `check-auth` or `check-ops` when touching that area; `make check-all` runs them all before releases. Use TEST_DATABASE_URL pointing only to a disposable PostgreSQL database for integration tests. Never run seed against production.
- New permission, lifecycle, voting, or persistence behavior requires invariant-focused tests. Assert observable guarantees; avoid implementation-mirroring tests.
- Verify migrations, backup and restore together. Never claim recovery is tested merely because a backup file exists.
- Keep credentials, identity tokens, named ballots, and private submission contents out of logs.

## Commits and completion

- Before every commit, check whether docs/repo-map.md is stale for the change (added, moved, renamed or repurposed files, routes, pages, rules) and update it in the same commit. `make check` fails on map paths that no longer exist.
- Split larger changes into sensible commits.
- Commit everything that belongs in the repository. Push at the end of the task subject to the worktree approval rule below.
- Branches: `dev` is the working branch and deploys to the test server. `main` only receives merges from `dev` (release); never commit or push work to `main` directly.
- When the user requests a worktree, finish and commit the work in that worktree, run checks, and leave the worktree and branch available for review. Wait for the user's explicit approval before merging into dev or pushing the merged work. Once approved, merge into dev, push dev, and remove the worktree. Do not push the worktree branch.
- For worktrees created on the agent's own initiative, merge into dev once the work is finished and checks pass, then push dev and remove the worktree.
- Proceed autonomously within the authorized task. Avoid unnecessary questions and permission prompts; use required approvals only when needed.
- Do not be afraid to work on the running development system
- DevOps: Prefer ergonomic, practical and minimal solution. 90% of the use with 50% of the code.
