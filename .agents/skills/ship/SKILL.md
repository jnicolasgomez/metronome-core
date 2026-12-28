---
name: ship
description: Bump the package version, open and merge a release PR into main, create and push the vX.Y.Z git tag, and trigger the npm publish workflow. Use when the user asks to ship, release, cut a new version, or tag a release.
---
# Ship a New Release

Use this procedure to bump the version and tag a release safely when `main` is protected by branch rulesets.

## 1. Check state and determine version bump

1. Confirm the working tree is clean (`git status`) and sync `main`:
   ```bash
   git checkout main && git pull --ff-only origin main
   ```
2. Read the current version from `package.json`.
3. Determine the bump type (`patch`, `minor`, `major`, or an explicit `X.Y.Z`). If the user did not specify one, ask before bumping.

## 2. Verify locally before releasing

```bash
npm run typecheck && npm run test:run && npm run build && npm run verify:pack
```

Stop and fix any failure before continuing.

## 3. Bump version via a release PR

Because `main` is protected (direct pushes are blocked), bump the version on a branch first:

1. Create a release branch:
   ```bash
   git checkout -b release/v<NEW_VERSION>
   ```
2. Bump `package.json` and `package-lock.json` without creating a tag yet:
   ```bash
   npm version <patch|minor|major|NEW_VERSION> --no-git-tag-version
   ```
3. Commit and push the branch:
   ```bash
   git add package.json package-lock.json
   git commit -m "chore(release): v<NEW_VERSION>"
   git push -u origin release/v<NEW_VERSION>
   ```
4. Open a pull request against `main` using `gh pr create` and wait for the required `verify` status check to pass.
5. Merge the PR (ask first if the user hasn't asked to merge it immediately).

## 4. Tag the merged commit on `main` and push the tag

Once the release PR is merged:

```bash
git checkout main
git pull --ff-only origin main
git tag -a v<NEW_VERSION> -m "v<NEW_VERSION>"
git push origin v<NEW_VERSION>
```

## 5. Confirm publish workflow

1. Check that the `Publish to npm` GitHub Actions workflow triggered for the new tag:
   ```bash
   gh run list --workflow publish.yml --limit 3
   ```
2. If the repository uses **npm staged trusted publishing**, remind the user to approve the staged version with 2FA on npmjs.com (or via `npm stage approve`) after malware scanning completes.
