#!/usr/bin/env bash
# 작업 사이클: start <이름> | check | finish [--yes] | status | brief
set -uo pipefail
cmd=${1:-status}; shift || true
ME=$(git rev-parse --show-toplevel) || exit 0
MYB=$(git branch --show-current)
MAIN=$(git worktree list --porcelain | awk 'NR==1{print substr($0,10)}')
PARENT=$(dirname "$MAIN")

wts() { git worktree list --porcelain | awk '/^worktree /{p=substr($0,10)} /^branch /{b=$2; sub("refs/heads/","",b); print p"|"b}'; }
dirty() { git -C "$1" status --porcelain | grep -v '\.DS_Store'; }
touched() { { git diff --name-only "origin/main...$2" 2>/dev/null; dirty "$1" | cut -c4-; } | sort -u; }
# Merge됨 = GitHub PR이 Merge됐고 origin/main에 들어가 있음 (막 만든 브랜치를 Merge됨으로 오해하지 않게)
merged() {
  [ -n "$1" ] || return 1
  git merge-base --is-ancestor "$1" origin/main 2>/dev/null || return 1
  [ "$(gh pr list --head "$1" --state merged --json number -q length 2>/dev/null || echo 0)" -gt 0 ]
}

status() {
  wts | while IFS='|' read -r p b; do
    [ "$p" = "$ME" ] && continue
    if merged "$b"; then s="Merge됨"; else s="진행중"; fi
    echo "$s | $b | 저장안함 $(dirty "$p" | wc -l | tr -d ' ')개 | $p"
  done
}

start() {
  n=${1:?"사용법: cycle.sh start <영문이름>"}
  git fetch -q origin
  git worktree add --no-track -b "feat/$n" "$PARENT/Rune-PT-$n" origin/main >/dev/null 2>&1 \
    || { echo "만들기 실패 (이름이 이미 있나요?)"; exit 1; }
  echo "만듦: $PARENT/Rune-PT-$n (브랜치 feat/$n) → 이 폴더에서 작업하세요"
  echo "진행 중인 다른 작업:"; status | grep -v '^Merge됨' || echo "없음"
}

check() {
  [ -n "$MYB" ] || { echo "브랜치 위에서 실행해 주세요"; exit 1; }
  [ -z "$(dirty "$ME")" ] || { echo "저장 안 한 변경이 있어요. 먼저 커밋해 주세요"; exit 1; }
  git fetch -q origin
  if ! git merge --no-edit origin/main >/dev/null 2>&1; then
    echo "origin/main과 충돌: $(git diff --name-only --diff-filter=U | tr '\n' ' ')"
    echo "충돌을 해결하고 커밋한 뒤 다시 실행하세요"; exit 2
  fi
  echo "origin/main 반영 완료"
  mine=$(touched "$ME" "$MYB")
  wts | while IFS='|' read -r p b; do
    [ "$p" = "$ME" ] && continue
    merged "$b" && continue
    ov=$(comm -12 <(echo "$mine") <(touched "$p" "$b") | tr '\n' ' ')
    [ -n "$ov" ] && echo "같은 파일 수정 중 [$b]: $ov"
    git merge-tree --write-tree --name-only HEAD "$b" >/dev/null 2>&1 || echo "합치면 충돌 [$b]"
  done
  echo "점검 끝"
}

finish() {
  yes=0; [ "${1:-}" = "--yes" ] && yes=1
  [ -n "$MYB" ] || { echo "브랜치 위에서 실행해 주세요"; exit 1; }
  git fetch -q origin
  merged "$MYB" || { echo "아직 Merge 안 됐어요. PR Merge 뒤에 실행하세요"; exit 1; }
  [ -z "$(dirty "$ME")" ] || { echo "저장 안 한 변경이 있어 멈춰요"; exit 1; }
  targets=$(wts | while IFS='|' read -r p b; do
    [ "$p" = "$MAIN" ] && continue
    { [ "$b" = "$MYB" ] || merged "$b"; } && [ -z "$(dirty "$p")" ] && echo "$p|$b"
  done)
  if [ -n "$targets" ]; then
    echo "정리 대상 (폴더|브랜치):"; echo "$targets"
  fi
  if [ "$yes" = 1 ]; then
    echo "$targets" | while IFS='|' read -r p b; do
      [ -n "$p" ] || continue
      git -C "$MAIN" worktree remove --force "$p"
      git -C "$MAIN" branch -D "$b" >/dev/null 2>&1
      git -C "$MAIN" push -q origin --delete "$b" >/dev/null 2>&1
    done
    git -C "$MAIN" worktree prune
    echo "정리 완료"
  else
    echo "지우지 않았어요. 목록을 확인한 뒤 --yes를 붙여 다시 실행하세요"
  fi
  echo "===== 새 세션 인계 ====="
  echo "끝난 작업: $MYB (PR Merge됨)"
  echo "다음 작업: 새 세션을 열고 '<할 일>. AGENTS.md 작업 사이클대로 start부터'라고 말해 주세요"
  echo "진행 중인 다른 작업:"; status | grep -v '^Merge됨' || echo "없음"
  echo "이 세션은 여기서 닫아 주세요"
}

brief() {
  act=$(status | grep -c '^진행중'); old=$(status | grep -c '^Merge됨')
  [ "$act" -gt 0 ] && echo "[사이클] 다른 진행 작업 ${act}개: scripts/cycle.sh status"
  [ "$old" -gt 0 ] && echo "[사이클] Merge 끝난 워크트리 ${old}개 남음: scripts/cycle.sh finish"
  merged "$MYB" && echo "[사이클] 이 브랜치는 이미 Merge됨 → 새 작업은 scripts/cycle.sh start <이름>"
  return 0
}

case "$cmd" in
  start) start "$@";; check) check;; finish) finish "$@";; status) status;; brief) brief;;
  *) echo "사용법: cycle.sh start <이름> | check | finish [--yes] | status"; exit 1;;
esac
