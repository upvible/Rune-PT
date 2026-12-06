# 타임세이버 (1단계: 수업수 정산)

구글 캘린더 .ics → 라벨링(PT/OT/서비스/노이즈/중복) → 회원별 집계 → 월말 잔여 → CSV.

- 열기: 배포 후 `https://upvible.github.io/Rune-PT/timesaver/`
- 로컬 시험: 저장소 루트에서 `python3 -m http.server 8791` 후 `http://127.0.0.1:8791/timesaver/`
- 테스트: 저장소 루트에서 `node --test timesaver/tests/`
- 결정 기록: [DECISIONS.md](DECISIONS.md) · 서버 테이블: [schema-1.sql](schema-1.sql)

## 구조
- `lib/core.mjs` .ics 파싱·반복 일정·CSV · `lib/classify.mjs` 이름 찾기·분류·별칭·중복 · `lib/settle.mjs` 정산·내보내기 표
- `lib/sensors.mjs` 센서(중복·OT·노이즈·이름 연결·회차 점검)와 시뮬레이션 · `lib/store.mjs` 저장(브라우저/서버 어댑터, 기록 파일) · `ui/calendar.mjs` 재사용 일정 표시 · `app.mjs` 화면

## 반복 일정 지원 범위
DAILY·WEEKLY(INTERVAL, BYDAY)·MONTHLY(날짜)·YEARLY, COUNT·UNTIL, 예외(EXDATE)·수정 인스턴스(RECURRENCE-ID).
미지원(경고 표시): MONTHLY의 N번째 요일, BYSETPOS·BYMONTH 등. 한 건당 5000일까지만 확장.

## 개인정보
.ics·CSV는 브라우저에서만 읽고 서버로 올리지 않는다. 저장되는 것은 규칙·별칭·월별 잔여·조정·메모·일정별 수정이다. 실제 파일은 커밋하지 않는다(.gitignore).

## 스케줄러 (2단계)

월·주·일 보기, 룬PT·워라플 가져오기, 선생님 스케줄(시간대만), "정산에 사용"으로 정산을 스케줄러 기준으로 전환. 서버 저장은 `schema-2.sql`을 Supabase SQL Editor에서 한 번 실행한 뒤 쓴다(`wlp-schema` 1~12 이후). 자세한 결정은 `DECISIONS.md` I.
