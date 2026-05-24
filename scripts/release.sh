#!/usr/bin/env bash
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "Usage: $0 <version>"
  echo "  e.g. $0 0.2.0"
  exit 1
fi

VERSION="$1"
BRANCH=$(git branch --show-current)

if [ "$BRANCH" != "main" ]; then
  echo "Must be on main branch (currently: $BRANCH)"
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is dirty. Commit or stash first."
  exit 1
fi

echo "→ Bumping package.json to $VERSION"
npm version "$VERSION" --no-git-tag-version

echo "→ Bumping Cargo.toml to $VERSION"
sed -i '' "s/^version = \".*\"/version = \"$VERSION\"/" src-tauri/Cargo.toml

echo "→ Bumping tauri.conf.json to $VERSION"
sed -i '' "s/\"version\": \".*\"/\"version\": \"$VERSION\"/" src-tauri/tauri.conf.json

echo "→ Committing version bump"
git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/tauri.conf.json
git commit -m "release: bump to v$VERSION"

echo "→ Tagging v$VERSION"
git tag "v$VERSION"

echo "→ Pushing tag (triggers release workflow)"
git push origin "v$VERSION"

echo "✓ Release v$VERSION pushed. Monitor: https://github.com/$(git remote get-url origin 2>/dev/null | sed 's/.*:\(.*\)\.git/\1/')/actions"
