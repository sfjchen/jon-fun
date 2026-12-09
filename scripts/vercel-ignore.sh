#!/bin/sh
# Vercel's ignored build step for sfjc.dev: exit 0 skips the build, exit 1 runs it.
# Skips a commit that changes only docs, tests or agent notes since the last good deploy, and a production commit
# that main has already moved past, since the build for the newer tip ships it too. Workers push many small commits
# in a row, so this keeps 1 build per burst and stops old builds from filling the team's deployment storage. Any
# failed check builds, so a GitHub outage never blocks a deploy.

git diff --quiet "${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}" HEAD -- . ':(exclude)docs' ':(exclude)tests' ':(exclude)e2e' \
  ':(exclude).github' ':(exclude)supabase' ':(exclude)AGENTS.md' ':(exclude)CLAUDE.md' ':(exclude)README.md' && exit 0

if [ "$VERCEL_ENV" = production ]; then
  tip=$(curl -fsS --max-time 5 -H 'Accept: application/vnd.github.sha' \
    https://api.github.com/repos/sfjchen/jon-fun/commits/main) || exit 1
  if [ -n "$tip" ] && [ "$tip" != "$VERCEL_GIT_COMMIT_SHA" ]; then
    echo "main is at $tip, so this build is superseded"
    exit 0
  fi
fi
exit 1
