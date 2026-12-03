#!/bin/bash
# SessionStart hook: installs React Native / Expo agent skills in cloud sessions
# when the project is detected as a React Native / Expo app.
set -euo pipefail

# Only run in remote (cloud) sessions
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# Detect a React Native / Expo project: a package.json (not in node_modules)
# that depends on "expo" or "react-native"
is_rn_project() {
  find . -maxdepth 3 -name package.json -not -path '*/node_modules/*' -print0 2>/dev/null \
    | xargs -0 -r grep -l -E '"(expo|react-native)"[[:space:]]*:' >/dev/null 2>&1
}

if ! is_rn_project; then
  exit 0
fi

skills_dir="$HOME/.claude/skills"

# "<repo> <skill>" pairs; a skill is installed only if its folder is missing
SKILLS=(
  "expo/skills expo-overview"
  "expo/skills expo-native-ui"
  "expo/skills expo-animation"
  "expo/skills expo-design-system"
  "expo/skills expo-dev-client"
  "expo/skills expo-project-structure"
  "expo/skills expo-upgrade"
  "callstackincubator/agent-skills react-native-best-practices"
  "vercel-labs/agent-skills vercel-react-native-skills"
)

# Group missing skills per repo so each repo is cloned only once
declare -A missing
for entry in "${SKILLS[@]}"; do
  repo="${entry%% *}"
  skill="${entry##* }"
  if [ ! -d "$skills_dir/$skill" ]; then
    missing["$repo"]+=" --skill $skill"
  fi
done

for repo in "${!missing[@]}"; do
  # shellcheck disable=SC2086
  npx -y skills add "$repo" ${missing[$repo]} -g -a claude-code -y </dev/null \
    || echo "warning: failed to install skills from $repo" >&2
done
