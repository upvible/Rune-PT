# 룬PT 운영 앱 작업 규칙

운영 앱: `upvible/Rune-PT` (GitHub Pages `https://upvible.github.io/Rune-PT/`).

## 사용자는 개발 초보다

이 작업을 하는 사용자(트레이너)는 터미널, git, npm을 거의 써 보지 않았다. 지금까지 GitHub 웹 업로드로만 배포했다. 사용자가 직접 확인하고 Merge한다. 따로 리뷰해 줄 사람은 없으므로, Claude가 PR을 넘기기 전에 스스로 점검한다.

- 명령은 Claude가 직접 실행한다. 사용자에게 터미널 명령을 입력하라고 하지 않는다. 사용자가 직접 해야 하는 일은 브라우저 로그인 승인(`gh auth login`), GitHub 설정 화면 클릭, PR Merge 버튼뿐이다.
- 필요한 도구(git, gh, Node.js LTS, Google Chrome)가 없으면 무엇을 왜 설치하는지 한 문장으로 말하고, 허락을 받은 뒤 Claude가 설치한다.
- 설명은 쉬운 해요체로 짧게 한다. 전문 용어는 처음 나올 때 한 번 풀어 쓴다. 질문은 예/아니오나 보기 중 고르기로 한다.
- 작업이 끝나면 다음을 남기고 멈춘다.
  - PR 링크와, Claude가 직접 확인한 것(자동 점검 결과, 바뀐 파일 목록)·확인하지 못한 것
  - 사용자가 눌러 볼 주소와 확인할 항목 3~5개
  - 확인이 끝나면 Merge 버튼을 누르는 위치
- GitHub 설정 화면에서 할 일이 있으면, 메뉴 경로를 한 줄씩 적고 사용자가 "했어요"라고 할 때까지 기다린다.
- 사용자가 운영 앱의 다른 수정을 원하면, 웹 업로드 대신 이 저장소에서 별도 브랜치·PR로 처리한다.

## 상시 규칙

- `main`에 직접 push하지 않는다. 모든 변경은 브랜치와 PR로 올리고, PR 링크를 사용자에게 준다.
- `ui/path-a.css`, `ui/path-a.js`, `ui/muscle-viewer.js`(그리고 `draco/`, `models/`)는 `chjisceo/rune-pt`의 `apps/live`에서 만들어진 파일이다. 여기서 직접 고치지 말고, 화면 문제는 사용자에게 알린다.
- `ui/rune-local.css`, `ui/rune-local.js`는 쌤 전용 레이어다. 화면 조정은 여기서 한다. (path-a 파일 뒤에 불러와 덮어쓴다. 필요한 함수·요소가 없으면 아무것도 하지 않는다.)
- Harry님 새 화면을 다시 반영할 때마다 (1) 참고 저장소 스크립트(`scripts/`, `package.json`의 scripts·의존성) 변경을 먼저 훑어보고, (2) 쌤 전용 레이어를 켠 상태로 자동 점검을 돌리고, (3) 안 먹히는 조정이 있으면 사용자에게 알린다.
- `chjisceo/rune-pt`와 `upvible/Rune-PT`는 커밋 조상이 다르다. `git merge`, `git pull`로 합치지 않는다. 빌드 결과 파일을 복사한다.
- `service_role`·`sb_secret` 키를 어디에도 넣지 않는다. `SB_URL`, `SB_KEY`, `APP_URL` 값을 PR 본문, 커밋 메시지, 로그에 적지 않는다.
- 운영 앱의 계산·저장·로그인 코드를 고치지 않는다.
