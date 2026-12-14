/* WLP 운동 목록 (룬PT index.html 의 종목 카탈로그 모듈을 그대로 복사 — id 동일, 수정 금지)
   쓰는 법: WLP_EX['chest0'] → {id,name,part,...} · WLP_LIST() → 화면 목록용(활성만) · WLP_P 부위 이름 · WLP_PC 부위 색
   룬PT 카탈로그가 바뀌면 이 파일도 같은 구간을 다시 복사해요. */
(function (root) {
  'use strict';
  const PARTS = ['chest', 'back', 'leg', 'shoulder', 'arm', 'core', 'cardio'];
  const SEED = [
    {"id":"chest0","name":"벤치프레스","part":"chest","aliases":"","is_machine":false,"status":"active","sort":0,"tier":{"core":"bench"}},
    {"id":"chest1","name":"인클라인 덤벨프레스","part":"chest","aliases":"","is_machine":false,"status":"active","sort":1,"tier":{"head":"bench"}},
    {"id":"chest2","name":"체스트 플라이","part":"chest","aliases":"","is_machine":false,"status":"active","sort":2,"tier":{"core":"dbfly"}},
    {"id":"chest3","name":"푸시업","part":"chest","aliases":"","is_machine":false,"status":"active","sort":3,"tier":{"core":"pushup"}},
    {"id":"chest4","name":"케이블 크로스오버","part":"chest","aliases":"","is_machine":true,"status":"active","sort":4,"tier":{"head":"bench"}},
    {"id":"chest5","name":"딥스","part":"chest","aliases":"","is_machine":false,"status":"active","sort":5,"tier":{"head":"bench"}},
    {"id":"chest6","name":"체스트 프레스 머신","part":"chest","aliases":"머신 벤치프레스/체프","is_machine":true,"status":"active","sort":6,"tier":{"head":"bench"}},
    {"id":"chest7","name":"인클라인 체스트 프레스 머신","part":"chest","aliases":"","is_machine":true,"status":"active","sort":7,"tier":{"head":"bench"}},
    {"id":"chest8","name":"펙덱 플라이","part":"chest","aliases":"버터플라이/펙덱/팩덱","is_machine":true,"status":"active","sort":8,"tier":{"core":"chestfly"}},
    {"id":"chest9","name":"스미스 머신 벤치프레스","part":"chest","aliases":"","is_machine":true,"status":"active","sort":9,"tier":{"head":"bench"}},
    {"id":"chest10","name":"디클라인 체스트 프레스 머신","part":"chest","aliases":"","is_machine":true,"status":"active","sort":10,"tier":{"head":"bench"}},
    {"id":"back0","name":"데드리프트","part":"back","aliases":"","is_machine":false,"status":"active","sort":11,"tier":{"core":"deadlift"}},
    {"id":"back1","name":"랫풀다운","part":"back","aliases":"","is_machine":true,"status":"active","sort":12,"tier":{"core":"latpull"}},
    {"id":"back2","name":"바벨 로우","part":"back","aliases":"","is_machine":false,"status":"active","sort":13,"tier":{"core":"bbrow"}},
    {"id":"back3","name":"시티드 케이블 로우","part":"back","aliases":"","is_machine":true,"status":"active","sort":14,"tier":{"core":"cablerow"}},
    {"id":"back4","name":"풀업","part":"back","aliases":"","is_machine":false,"status":"active","sort":15,"tier":{"core":"pullup"}},
    {"id":"back5","name":"원암 덤벨 로우","part":"back","aliases":"","is_machine":false,"status":"active","sort":16,"tier":{"head":"bbrow"}},
    {"id":"back6","name":"어시스티드 풀업 머신","part":"back","aliases":"어시스트 풀업/보조 풀업","is_machine":true,"status":"active","sort":17,"tier":{"core":"pullup"}},
    {"id":"back7","name":"시티드 로우 머신","part":"back","aliases":"체스트 서포트 로우/머신 로우","is_machine":true,"status":"active","sort":18,"tier":{"head":"bbrow"}},
    {"id":"back8","name":"T바 로우 머신","part":"back","aliases":"티바 로우","is_machine":true,"status":"active","sort":19,"tier":{"head":"bbrow"}},
    {"id":"back9","name":"풀오버 머신","part":"back","aliases":"","is_machine":true,"status":"active","sort":20,"tier":{"head":"bbrow"}},
    {"id":"back10","name":"하이 로우 머신","part":"back","aliases":"","is_machine":true,"status":"active","sort":21,"tier":{"head":"bbrow"}},
    {"id":"leg0","name":"스쿼트","part":"leg","aliases":"","is_machine":false,"status":"active","sort":22,"tier":{"core":"squat"}},
    {"id":"leg1","name":"레그프레스","part":"leg","aliases":"","is_machine":true,"status":"active","sort":23,"tier":{"core":"legpress_plate"}},
    {"id":"leg2","name":"루마니안 데드리프트","part":"leg","aliases":"","is_machine":false,"status":"active","sort":24,"tier":{"head":"deadlift","kind":"barbell","quest":"trainer"}},
    {"id":"leg3","name":"런지","part":"leg","aliases":"","is_machine":false,"status":"active","sort":25,"tier":{"core":"lunge"}},
    {"id":"leg4","name":"레그 익스텐션","part":"leg","aliases":"","is_machine":true,"status":"active","sort":26,"tier":{"head":"squat"}},
    {"id":"leg5","name":"레그 컬","part":"leg","aliases":"","is_machine":true,"status":"active","sort":27,"tier":{"head":"deadlift"}},
    {"id":"leg6","name":"힙 쓰러스트","part":"leg","aliases":"","is_machine":false,"status":"active","sort":28,"tier":{"head":"deadlift"}},
    {"id":"leg7","name":"카프 레이즈","part":"leg","aliases":"","is_machine":false,"status":"active","sort":29},
    {"id":"leg8","name":"핵 스쿼트 머신","part":"leg","aliases":"핵스쿼트","is_machine":true,"status":"active","sort":30,"tier":{"head":"squat"}},
    {"id":"leg9","name":"힙 어브덕션 머신","part":"leg","aliases":"아웃타이/바깥쪽 허벅지","is_machine":true,"status":"active","sort":31},
    {"id":"leg10","name":"힙 어덕션 머신","part":"leg","aliases":"인타이/안쪽 허벅지","is_machine":true,"status":"active","sort":32},
    {"id":"leg11","name":"스미스 머신 스쿼트","part":"leg","aliases":"","is_machine":true,"status":"active","sort":33,"tier":{"head":"squat"}},
    {"id":"leg12","name":"시티드 카프 레이즈 머신","part":"leg","aliases":"","is_machine":true,"status":"active","sort":34},
    {"id":"shoulder0","name":"오버헤드 프레스","part":"shoulder","aliases":"","is_machine":false,"status":"active","sort":35,"tier":{"core":"ohp"}},
    {"id":"shoulder1","name":"사이드 레터럴 레이즈","part":"shoulder","aliases":"","is_machine":false,"status":"active","sort":36,"tier":{"head":"ohp"}},
    {"id":"shoulder2","name":"프론트 레이즈","part":"shoulder","aliases":"","is_machine":false,"status":"active","sort":37,"tier":{"head":"ohp"}},
    {"id":"shoulder3","name":"리어델트 플라이","part":"shoulder","aliases":"","is_machine":false,"status":"active","sort":38,"tier":{"head":"bbrow"}},
    {"id":"shoulder4","name":"페이스 풀","part":"shoulder","aliases":"","is_machine":true,"status":"active","sort":39,"tier":{"head":"bbrow"}},
    {"id":"shoulder5","name":"숄더 프레스 머신","part":"shoulder","aliases":"","is_machine":true,"status":"active","sort":40,"tier":{"head":"ohp"}},
    {"id":"shoulder6","name":"리버스 펙덱","part":"shoulder","aliases":"리어델트 머신/후면 어깨","is_machine":true,"status":"active","sort":41,"tier":{"core":"reardelt"}},
    {"id":"shoulder7","name":"사이드 레터럴 레이즈 머신","part":"shoulder","aliases":"옆 어깨 머신","is_machine":true,"status":"active","sort":42,"tier":{"head":"ohp"}},
    {"id":"shoulder8","name":"스미스 머신 숄더 프레스","part":"shoulder","aliases":"","is_machine":true,"status":"active","sort":43,"tier":{"head":"ohp"}},
    {"id":"shoulder9","name":"슈러그 머신","part":"shoulder","aliases":"트랩","is_machine":true,"status":"active","sort":44,"tier":{"head":"ohp"}},
    {"id":"shoulder10","name":"케이블 사이드 레터럴 레이즈","part":"shoulder","aliases":"","is_machine":true,"status":"active","sort":45,"tier":{"head":"ohp"}},
    {"id":"arm0","name":"바벨 컬","part":"arm","aliases":"","is_machine":false,"status":"active","sort":46,"tier":{"core":"bbcurl"}},
    {"id":"arm1","name":"해머 컬","part":"arm","aliases":"","is_machine":false,"status":"active","sort":47},
    {"id":"arm2","name":"프리처 컬","part":"arm","aliases":"","is_machine":false,"status":"active","sort":48},
    {"id":"arm3","name":"트라이셉스 푸시다운","part":"arm","aliases":"","is_machine":true,"status":"active","sort":49},
    {"id":"arm4","name":"라잉 트라이셉스 익스텐션","part":"arm","aliases":"스컬크러셔/라트익","is_machine":false,"status":"active","sort":50,"tier":{"core":"lyingtri"}},
    {"id":"arm5","name":"덤벨 킥백","part":"arm","aliases":"","is_machine":false,"status":"active","sort":51},
    {"id":"arm6","name":"바이셉스 컬 머신","part":"arm","aliases":"이두 머신","is_machine":true,"status":"active","sort":52},
    {"id":"arm7","name":"프리처 컬 머신","part":"arm","aliases":"","is_machine":true,"status":"active","sort":53},
    {"id":"arm8","name":"트라이셉스 익스텐션 머신","part":"arm","aliases":"삼두 머신","is_machine":true,"status":"active","sort":54},
    {"id":"arm9","name":"트라이셉스 딥 머신","part":"arm","aliases":"삼두 딥","is_machine":true,"status":"active","sort":55},
    {"id":"arm10","name":"케이블 오버헤드 트라이셉스 익스텐션","part":"arm","aliases":"","is_machine":true,"status":"active","sort":56},
    {"id":"core0","name":"플랭크","part":"core","aliases":"","is_machine":false,"status":"active","sort":57},
    {"id":"core1","name":"크런치","part":"core","aliases":"","is_machine":false,"status":"active","sort":58},
    {"id":"core2","name":"레그 레이즈","part":"core","aliases":"","is_machine":false,"status":"active","sort":59},
    {"id":"core3","name":"러시안 트위스트","part":"core","aliases":"","is_machine":false,"status":"active","sort":60},
    {"id":"core4","name":"케이블 크런치","part":"core","aliases":"","is_machine":true,"status":"active","sort":61},
    {"id":"core5","name":"행잉 니레이즈","part":"core","aliases":"","is_machine":false,"status":"active","sort":62},
    {"id":"core6","name":"어브도미널 크런치 머신","part":"core","aliases":"복근 머신/앱 크런치","is_machine":true,"status":"active","sort":63},
    {"id":"core7","name":"로터리 토르소 머신","part":"core","aliases":"옆구리 머신/토르소","is_machine":true,"status":"active","sort":64},
    {"id":"core8","name":"캡틴스 체어 레그 레이즈","part":"core","aliases":"롬안 체어","is_machine":true,"status":"active","sort":65},
    {"id":"core9","name":"케이블 우드찹","part":"core","aliases":"우드찹","is_machine":true,"status":"active","sort":66},
    {"id":"core10","name":"백 익스텐션 머신","part":"core","aliases":"허리 머신/하이퍼 익스텐션","is_machine":true,"status":"active","sort":67,"tier":{"head":"deadlift"}},
    {"id":"leg100","name":"시티드 레그프레스","part":"leg","aliases":"핀로드 레그프레스","is_machine":true,"status":"active","sort":68,"tier":{"core":"legpress_pin"}}
  ];

  /* ---- 도구(장비) 구분: barbell 바벨 · dumbbell 덤벨 · cable 케이블 · machine 머신(미구분) · plate 머신(플레이트 로드) · pin 머신(핀 로드) · smith 스미스 · body 맨몸 ---- */
  const EQ_LABEL = { barbell: '바벨', dumbbell: '덤벨', cable: '케이블', machine: '머신', plate: '머신·플레이트', pin: '머신·핀', smith: '스미스', kettlebell: '케틀벨', clubbell: '클럽벨', bulgarian: '불가리안백', body: '맨몸' };
  const EQ_ORDER = ['barbell', 'dumbbell', 'cable', 'plate', 'pin', 'machine', 'smith', 'kettlebell', 'clubbell', 'bulgarian', 'body'];
  const EQ_MACH = ['cable', 'machine', 'plate', 'pin', 'smith'];
  const EQN = { B: 'barbell', D: 'dumbbell', C: 'cable', M: 'machine', P: 'plate', N: 'pin', S: 'smith', W: 'body' };
  const EQ0 = {"chest0":"barbell","chest1":"dumbbell","chest2":"dumbbell","chest3":"body","chest4":"cable","chest5":"body","chest6":"machine","chest7":"machine","chest8":"pin","chest9":"smith","chest10":"machine","back0":"barbell","back1":"cable","back2":"barbell","back3":"cable","back4":"body","back5":"dumbbell","back6":"pin","back7":"machine","back8":"plate","back9":"machine","back10":"machine","leg0":"barbell","leg1":"plate","leg2":"barbell","leg3":"dumbbell","leg4":"pin","leg5":"pin","leg6":"barbell","leg7":"body","leg8":"plate","leg9":"pin","leg10":"pin","leg11":"smith","leg12":"machine","leg100":"pin","shoulder0":"barbell","shoulder1":"dumbbell","shoulder2":"dumbbell","shoulder3":"dumbbell","shoulder4":"cable","shoulder5":"machine","shoulder6":"pin","shoulder7":"machine","shoulder8":"smith","shoulder9":"machine","shoulder10":"cable","arm0":"barbell","arm1":"dumbbell","arm2":"barbell","arm3":"cable","arm4":"barbell","arm5":"dumbbell","arm6":"machine","arm7":"machine","arm8":"machine","arm9":"machine","arm10":"cable","core0":"body","core1":"body","core2":"body","core3":"body","core4":"cable","core5":"body","core6":"machine","core7":"machine","core8":"machine","core9":"cable","core10":"machine"};
  const AL0 = {"chest2":"덤벨 플라이/덤벨플라이/플랫 덤벨 플라이","back9":"풀오버 (머신)/머신 풀오버","back1":"랫풀다운 (케이블)/케이블 랫풀다운/랫풀","shoulder1":"덤벨 사이드 레터럴 레이즈/덤벨 레터럴/사레레","shoulder3":"벤트오버 레터럴 레이즈/덤벨 리어델트","shoulder10":"원암 케이블 레터럴 레이즈","arm2":"바벨 프리처 컬/EZ바 프리처 컬","arm3":"케이블 푸시다운/바 푸시다운/삼두 푸시다운","leg6":"바벨 힙 쓰러스트/바벨 힙쓰러스트","core9":"하이투로우 우드찹","leg3":"덤벨 런지"};
  /* 보디빌딩 대표 동작을 도구별로 추가한 종목 (id 고정: 앞으로는 뒤에만 덧붙여요) [id, 부위, 이름, 도구, 별칭, 왕룬, 종류, 코어] */
  const NEWX = [["ch201","chest","인클라인 벤치프레스 (바벨)","B","인클라인 바벨 프레스/인클 벤치/인클라인벤치","bench","barbell",""],["ch202","chest","디클라인 벤치프레스 (바벨)","B","디클라인 벤치/디클 벤치","bench","barbell",""],["ch203","chest","클로즈그립 벤치프레스 (바벨)","B","클그벤/클로즈 그립 벤치/좁은 벤치","bench","barbell",""],["ch204","chest","덤벨 벤치프레스","D","덤벨 프레스/플랫 덤벨 프레스/DB 벤치","bench","",""],["ch205","chest","디클라인 덤벨프레스","D","디클라인 덤벨","bench","",""],["ch206","chest","인클라인 덤벨 플라이","D","인클라인 플라이","bench","",""],["ch207","chest","덤벨 스퀴즈 프레스","D","스퀴즈 프레스","bench","",""],["ch208","chest","미들 케이블 플라이","C","케이블 플라이/미들 크로스오버","bench","",""],["ch209","chest","하이투로우 케이블 플라이","C","하이 로우 케이블 플라이/하부 가슴 케이블","bench","",""],["ch210","chest","로우투하이 케이블 플라이","C","인클라인 케이블 플라이/상부 가슴 케이블","bench","",""],["ch211","chest","케이블 체스트 프레스","C","스탠딩 케이블 프레스","bench","",""],["ch212","chest","원암 케이블 체스트 프레스","C","싱글암 케이블 프레스","bench","",""],["ch213","chest","아이소래터럴 체스트 프레스 (플레이트)","P","해머 체스트 프레스/아이소 체스트 프레스/플레이트 체스트 프레스","bench","",""],["ch214","chest","아이소래터럴 인클라인 프레스 (플레이트)","P","해머 인클라인 프레스/플레이트 인클라인 프레스","bench","",""],["ch215","chest","아이소래터럴 디클라인 프레스 (플레이트)","P","해머 디클라인 프레스","bench","",""],["ch216","chest","어시스티드 딥스 머신 (핀)","N","딥 어시스트/보조 딥스","bench","",""],["ch217","chest","스미스 머신 인클라인 벤치프레스","S","스미스 인클라인","bench","",""],["ch218","chest","스미스 머신 디클라인 벤치프레스","S","스미스 디클라인","bench","",""],["ch219","chest","스미스 머신 클로즈그립 벤치프레스","S","스미스 클그벤","bench","",""],["bk201","back","펜들레이 로우 (바벨)","B","펜들레이/펜들리 로우","bbrow","barbell",""],["bk202","back","언더핸드 바벨 로우","B","역수 로우/리버스그립 바벨 로우","bbrow","barbell",""],["bk203","back","랙 풀 (바벨)","B","랙풀/블록 풀","deadlift","barbell",""],["bk204","back","스모 데드리프트","B","스모 데드","deadlift","barbell",""],["bk205","back","트랩바 데드리프트","B","핵스바 데드/육각바 데드","deadlift","barbell",""],["bk206","back","풀오버 (바벨)","B","바벨 풀오버/EZ바 풀오버","bbrow","barbell",""],["bk207","back","체스트 서포트 덤벨 로우","D","덤벨 로우/인클라인 벤치 덤벨 로우/양손 덤벨 로우","bbrow","",""],["bk208","back","렌게이드 로우 (덤벨)","D","렌게이드 로우","bbrow","",""],["bk209","back","풀오버 (덤벨)","D","덤벨 풀오버/덤벨풀오버/DB 풀오버","bbrow","",""],["bk210","back","풀오버 (케이블)","C","케이블 풀오버","bbrow","",""],["bk211","back","스트레이트암 풀다운 (케이블)","C","스트레이트 암 풀다운/랫 프레스다운/암 풀다운","bbrow","",""],["bk212","back","와이드그립 랫풀다운","C","와이드 랫풀/와이드 풀다운","bbrow","",""],["bk213","back","클로즈그립 랫풀다운","C","클로즈 랫풀/V바 랫풀다운","bbrow","",""],["bk214","back","언더그립 랫풀다운","C","리버스그립 랫풀다운","bbrow","",""],["bk215","back","원암 랫풀다운 (케이블)","C","싱글암 랫풀다운","bbrow","",""],["bk216","back","원암 시티드 케이블 로우","C","싱글암 케이블 로우","bbrow","",""],["bk217","back","와이드그립 시티드 케이블 로우","C","와이드 케이블 로우","bbrow","",""],["bk218","back","랫풀다운 머신 (핀)","N","랫풀 머신/머신 랫풀다운","bbrow","",""],["bk219","back","아이소래터럴 로우 (플레이트)","P","해머 로우/아이소 로우/플레이트 로우","bbrow","",""],["bk220","back","아이소래터럴 하이로우 (플레이트)","P","하이로우 플레이트/해머 하이로우","bbrow","",""],["bk221","back","아이소래터럴 랫풀다운 (플레이트)","P","아이소 랫풀/플레이트 랫풀다운","bbrow","",""],["bk222","back","체스트 서포트 T바 로우 (플레이트)","P","체스트서포트 티바/플레이트 T바 로우","bbrow","",""],["bk223","back","스미스 머신 바벨 로우","S","스미스 로우","bbrow","",""],["bk224","back","스미스 머신 인버티드 로우","S","스미스 인버티드","bbrow","",""],["bk225","back","친업","W","언더핸드 풀업/역수 풀업/친 업","","","pullup"],["bk226","back","중립그립 풀업","W","뉴트럴 풀업/해머 풀업","","","pullup"],["bk227","back","와이드그립 풀업","W","와이드 풀업","","","pullup"],["bk228","back","인버티드 로우","W","바디웨이트 로우/호주식 풀업/TRX 로우/인버티드로우","bbrow","",""],["bk229","back","슈퍼맨","W","백 익스텐션 바닥","","",""],["lg201","leg","프론트 스쿼트 (바벨)","B","프런트 스쿼트/프론트스쿼트","squat","barbell",""],["lg202","leg","박스 스쿼트 (바벨)","B","박스스쿼트","squat","barbell",""],["lg203","leg","바벨 런지","B","바벨 워킹 런지","squat","barbell",""],["lg204","leg","스티프 레그 데드리프트","B","스티프 데드/SLDL/스티프레그","deadlift","barbell",""],["lg205","leg","굿모닝 (바벨)","B","굿모닝","deadlift","barbell",""],["lg206","leg","고블릿 스쿼트 (덤벨)","D","골블릿 스쿼트/덤벨 스쿼트/컵 스쿼트","squat","",""],["lg207","leg","불가리안 스플릿 스쿼트 (덤벨)","D","불가리안/BSS/불가리안 스쿼트","squat","",""],["lg208","leg","덤벨 워킹 런지","D","워킹 런지","squat","",""],["lg209","leg","덤벨 리버스 런지","D","리버스 런지","squat","",""],["lg210","leg","덤벨 스텝업","D","스텝업","squat","",""],["lg211","leg","덤벨 루마니안 데드리프트","D","덤벨 RDL/덤벨 루마니안","deadlift","",""],["lg212","leg","원레그 덤벨 RDL","D","싱글렉 RDL/원레그 루마니안","deadlift","",""],["lg213","leg","덤벨 힙 쓰러스트","D","덤벨 힙쓰러스트","deadlift","",""],["lg214","leg","케이블 풀스루","C","풀스루","deadlift","",""],["lg215","leg","케이블 글루트 킥백","C","케이블 킥백 힙/글루트 킥백 케이블","","",""],["lg216","leg","케이블 힙 어브덕션","C","케이블 어브덕션","","",""],["lg217","leg","케이블 힙 어덕션","C","케이블 어덕션","","",""],["lg218","leg","시티드 레그 컬 (핀)","N","시티드 햄스트링 컬/앉아서 레그 컬","deadlift","",""],["lg219","leg","라잉 레그 컬 (핀)","N","엎드려 레그 컬/라잉 햄스트링 컬","deadlift","",""],["lg220","leg","스탠딩 레그 컬 (핀)","N","스탠딩 햄 컬/싱글 레그 컬","deadlift","",""],["lg221","leg","글루트 킥백 머신 (핀)","N","힙 킥백 머신/글루트 머신","","",""],["lg222","leg","힙 쓰러스트 머신 (핀)","N","핀 힙 쓰러스트","deadlift","",""],["lg223","leg","힙 쓰러스트 머신 (플레이트)","P","플레이트 힙 쓰러스트","deadlift","",""],["lg224","leg","리버스 핵 스쿼트 (플레이트)","P","리버스 핵스쿼트","squat","",""],["lg225","leg","펜들럼 스쿼트 머신 (플레이트)","P","펜듈럼 스쿼트/펜들럼 스쿼트","squat","",""],["lg226","leg","벨트 스쿼트 머신 (플레이트)","P","벨트 스쿼트","squat","",""],["lg227","leg","스탠딩 카프 레이즈 머신 (플레이트)","P","스탠딩 카프 머신/플레이트 카프 레이즈","","",""],["lg228","leg","스탠딩 카프 레이즈 머신 (핀)","N","핀 스탠딩 카프","","",""],["lg229","leg","레그프레스 카프 레이즈","P","레그프레스 카프","","",""],["lg230","leg","리버스 하이퍼 (플레이트)","P","리버스 하이퍼익스텐션/리버스 하이퍼","deadlift","",""],["lg231","leg","스미스 머신 런지","S","스미스 런지","squat","",""],["lg232","leg","스미스 머신 힙 쓰러스트","S","스미스 힙쓰러스트","deadlift","",""],["lg233","leg","스미스 머신 루마니안 데드리프트","S","스미스 RDL","deadlift","",""],["lg234","leg","스미스 머신 카프 레이즈","S","스미스 카프","","",""],["lg235","leg","맨몸 스쿼트","W","에어 스쿼트/바디웨이트 스쿼트","squat","",""],["lg236","leg","월 싯","W","벽 스쿼트/월싯","","",""],["lg237","leg","글루트 브릿지","W","힙 브릿지/브릿지","","",""],["lg238","leg","노르딕 햄스트링 컬","W","노르딕 컬","","",""],["lg239","leg","점프 스쿼트","W","","","",""],["sh201","shoulder","시티드 바벨 숄더 프레스","B","시티드 바벨 프레스/시티드 밀리터리 프레스","ohp","barbell",""],["sh202","shoulder","푸시 프레스 (바벨)","B","푸시프레스","ohp","barbell",""],["sh203","shoulder","바벨 업라이트 로우","B","업라이트 로우","ohp","barbell",""],["sh204","shoulder","바벨 슈러그","B","슈러그/트랩 슈러그","ohp","barbell",""],["sh205","shoulder","덤벨 숄더 프레스","D","시티드 덤벨 숄더 프레스/덤벨 어깨 프레스","ohp","",""],["sh206","shoulder","스탠딩 덤벨 숄더 프레스","D","스탠딩 덤벨 프레스","ohp","",""],["sh207","shoulder","원암 덤벨 숄더 프레스","D","싱글암 덤벨 프레스","ohp","",""],["sh208","shoulder","아놀드 프레스 (덤벨)","D","아놀드 프레스/아놀드","ohp","",""],["sh209","shoulder","덤벨 슈러그","D","","ohp","",""],["sh210","shoulder","덤벨 업라이트 로우","D","","ohp","",""],["sh211","shoulder","케이블 프론트 레이즈","C","","ohp","",""],["sh212","shoulder","케이블 리어델트 플라이","C","케이블 후면 어깨 플라이/리버스 케이블 크로스오버","bbrow","",""],["sh213","shoulder","케이블 업라이트 로우","C","","ohp","",""],["sh214","shoulder","케이블 숄더 프레스","C","","ohp","",""],["sh215","shoulder","케이블 슈러그","C","","ohp","",""],["sh216","shoulder","아이소래터럴 숄더 프레스 (플레이트)","P","해머 숄더 프레스/플레이트 숄더 프레스","ohp","",""],["sh217","shoulder","사이드 레터럴 레이즈 머신 (플레이트)","P","플레이트 레터럴","ohp","",""],["sh218","shoulder","스미스 머신 업라이트 로우","S","","ohp","",""],["sh219","shoulder","스미스 머신 슈러그","S","","ohp","",""],["sh220","shoulder","파이크 푸시업","W","","ohp","",""],["ar201","arm","EZ바 컬","B","이지바 컬/EZ컬/이지 컬","","",""],["ar202","arm","리버스 바벨 컬","B","리버스 컬","","",""],["ar203","arm","바벨 리스트 컬","B","리스트 컬","","",""],["ar204","arm","바벨 리버스 리스트 컬","B","리버스 리스트 컬","","",""],["ar205","arm","덤벨 컬","D","얼터네이트 덤벨 컬/덤벨 바이셉스 컬/덤벨 이두 컬","","",""],["ar206","arm","인클라인 덤벨 컬","D","인클라인 컬","","",""],["ar207","arm","컨센트레이션 컬","D","집중 컬","","",""],["ar208","arm","스파이더 컬 (덤벨)","D","스파이더 컬","","",""],["ar209","arm","덤벨 프리처 컬","D","원암 덤벨 프리처 컬","","",""],["ar210","arm","크로스바디 해머 컬","D","크로스 해머 컬","","",""],["ar211","arm","덤벨 리스트 컬","D","","","",""],["ar212","arm","덤벨 리버스 컬","D","","","",""],["ar213","arm","덤벨 오버헤드 트라이셉스 익스텐션","D","덤벨 프렌치 프레스/오버헤드 덤벨 익스텐션","","",""],["ar214","arm","덤벨 라잉 트라이셉스 익스텐션","D","덤벨 스컬크러셔","","",""],["ar215","arm","케이블 바 컬","C","케이블 컬","","",""],["ar216","arm","케이블 로프 해머 컬","C","로프 해머 컬/케이블 해머 컬","","",""],["ar217","arm","하이 케이블 컬","C","케이블 더블 바이셉스","","",""],["ar218","arm","원암 케이블 컬","C","싱글암 케이블 컬","","",""],["ar219","arm","로프 트라이셉스 푸시다운","C","로프 푸시다운","","",""],["ar220","arm","리버스그립 푸시다운","C","언더그립 푸시다운","","",""],["ar221","arm","원암 푸시다운","C","싱글암 푸시다운","","",""],["ar222","arm","케이블 트라이셉스 킥백","C","케이블 킥백","","",""],["ar223","arm","케이블 라잉 트라이셉스 익스텐션","C","케이블 스컬크러셔","","",""],["ar224","arm","바이셉스 컬 머신 (플레이트)","P","해머 컬 머신/플레이트 컬","","",""],["ar225","arm","벤치 딥","W","체어 딥/벤치딥","","",""],["ar226","arm","다이아몬드 푸시업","W","삼두 푸시업","","",""],["ar227","arm","클로즈그립 푸시업","W","","","",""],["ar228","arm","파머스 워크 (덤벨)","D","농부 걷기/파머스 워크","","",""],["co201","core","사이드 플랭크","W","","","",""],["co202","core","데드버그","W","","","",""],["co203","core","싯업","W","윗몸일으키기/윗몸","","",""],["co204","core","V업","W","브이업","","",""],["co205","core","바이시클 크런치","W","자전거 크런치","","",""],["co206","core","마운틴 클라이머","W","","","",""],["co207","core","행잉 레그 레이즈","W","매달려 레그 레이즈/토즈 투 바","","",""],["co208","core","윈드실드 와이퍼","W","와이퍼","","",""],["co209","core","힐 터치","W","","","",""],["co210","core","에이비 롤아웃 (휠)","W","복근 휠/앱 롤아웃/롤아웃","","",""],["co211","core","할로우 홀드","W","","","",""],["co212","core","버드독","W","","","",""],["co213","core","바벨 롤아웃","B","","","",""],["co214","core","덤벨 사이드 벤드","D","사이드 벤드","","",""],["co215","core","웨이티드 싯업","D","플레이트 싯업","","",""],["co216","core","서류가방 캐리 (덤벨)","D","수트케이스 캐리","","",""],["co217","core","로우투하이 케이블 우드찹","C","","","",""],["co218","core","팔로프 프레스 (케이블)","C","팔로프/팔로프 프레스","","",""],["co219","core","케이블 사이드 벤드","C","","","",""]];
  NEWX.forEach((a) => {
    const t = {}; if (a[7]) t.core = a[7]; else { if (a[5]) t.head = a[5]; if (a[6] === 'barbell') { t.kind = 'barbell'; t.quest = 'trainer'; } }
    SEED.push({ id: a[0], name: a[2], part: a[1], aliases: a[4], is_machine: EQ_MACH.indexOf(EQN[a[3]]) >= 0, status: 'active', sort: 100 + SEED.length, tier: Object.keys(t).length ? t : null, eq: EQN[a[3]] });
  });
  /* 유산소(심폐): 거리(또는 층)·시간 기준, 승급 줄 없음 */
  [['cd1','달리기','러닝/런닝/조깅/트레드밀/런닝머신'],['cd2','천국의 계단','스텝밀/스테어마스터/계단 오르기/스텝퍼'],['cd3','자전거','사이클/실내자전거/바이크/싸이클']].forEach((a) => {
    SEED.push({ id: a[0], name: a[1], part: 'cardio', aliases: a[2], is_machine: true, status: 'active', sort: 100 + SEED.length, tier: null, eq: 'machine' });
  });
  const eqOf = (r) => r.eq || (r.meta && r.meta.eq) || EQ0[r.id] || ((r.is_machine != null ? r.is_machine : r.m) ? 'machine' : null);
  const alOf = (r) => { let a = r.aliases != null ? r.aliases : r.al || ''; const x = AL0[r.id]; if (x) x.split('/').forEach((w) => { if (a.split('/').indexOf(w) < 0 && a.indexOf(w) < 0) a = a ? a + '/' + w : w; }); return a; };

  let seq = Math.floor(Math.random() * 1000);
  const newId = () => 'n' + Date.now() + '_' + (seq++).toString(36) + Math.floor(Math.random() * 36).toString(36); // 숫자 포함 + 충돌 방지

  /* rows 를 SEED 위에 얹어 종목 목록을 만들어요. 반환: { EX(id→종목, 없는 id 는 대체 객체; hints{id:이름}이 있으면 그 이름으로), list(화면 목록용: 활성만), rows(합친 전체) } */
  function build(rows, hints) {
    const byId = {}, order = [];
    const put = (r) => { if (!byId[r.id]) order.push(r.id); byId[r.id] = Object.assign({}, byId[r.id] || {}, r); };
    SEED.forEach(put);
    (rows || []).forEach((r) => { if (r && r.id && (byId[r.id] || r.name) && PARTS.indexOf(r.part || (byId[r.id] || {}).part) >= 0) put(r); }); // 시드에 있는 id 는 일부 항목(기준표 등)만 있어도 얹어요
    const merged = order.map((id) => byId[id]);
    const EXS = {};
    const canon = (id) => { let g = 0, c = byId[id]; while (c && c.merged_into && byId[c.merged_into] && g++ < 5) c = byId[c.merged_into]; return c ? c.id : id; };
    merged.forEach((r) => {
      const a = alOf(r);
      const active = !r.status || r.status === 'active';
      EXS[r.id] = { id: r.id, name: r.name, part: r.part, al: a, m: !!(r.is_machine != null ? r.is_machine : r.m), hidden: !active, merged: r.merged_into || null, sort: r.sort == null ? 0 : r.sort, tier: r.tier || null, eq: eqOf(r) };
    });
    // 병합된 종목은 합쳐진 쪽 이름으로 보여줘요(옛 기록의 id 는 그대로 둠)
    merged.forEach((r) => { if (r.merged_into && EXS[canon(r.id)] && canon(r.id) !== r.id) { const t = EXS[canon(r.id)]; EXS[r.id] = Object.assign({}, EXS[r.id], { name: t.name, part: t.part, m: t.m, eq: t.eq }); } });
    const missing = (id) => ({ id, name: (hints && hints[id]) || '(삭제된 종목)', part: 'core', al: '', m: false, hidden: true, missing: true, sort: 9999, tier: null });
    const EX = new Proxy(EXS, { get(t, k) { if (typeof k === 'string' && !(k in t) && /\d/.test(k)) return missing(k); return t[k]; } });
    const list = () => Object.keys(EXS).map((k) => EXS[k]).filter((e) => !e.hidden).sort((a, b) => a.sort - b.sort);
    return { EX, EXS, list, canon, rows: merged };
  }

  /* 새 종목 행 만들기(+검증). 반환 { ok, row | reason } */
  function makeRow(inp, existing) {
    const name = String(inp.name || '').trim();
    if (!name) return { ok: false, reason: '이름을 입력해 주세요' };
    if (name.length > 30) return { ok: false, reason: '이름은 30자 이내로 해 주세요' };
    if (PARTS.indexOf(inp.part) < 0) return { ok: false, reason: '부위를 선택해 주세요' };
    const dup = (existing || []).find((e) => e.name === name && (e.status || 'active') === 'active' && e.id !== inp.id);
    if (dup) return { ok: false, reason: '같은 이름의 종목이 이미 있어요' };
    const tier = {};
    if (inp.head) tier.head = inp.head;
    if (inp.kind === 'barbell') { tier.kind = 'barbell'; tier.quest = 'trainer'; }
    const max = (existing || []).reduce((a, e) => Math.max(a, e.sort == null ? 0 : e.sort), 0);
    const eq = EQ_LABEL[inp.eq] ? inp.eq : null;
    const row = { id: inp.id || newId(), name, part: inp.part, aliases: String(inp.aliases || '').trim(), is_machine: eq ? EQ_MACH.indexOf(eq) >= 0 : !!inp.machine, status: 'active', sort: inp.sort != null ? inp.sort : max + 1, tier: Object.keys(tier).length ? tier : null };
    if (eq) row.meta = Object.assign({}, inp.meta || {}, { eq });
    return { ok: true, row };
  }

  root.RuneCatalog = { PARTS, SEED, newId, build, makeRow, EQ_LABEL, EQ_ORDER, EQ_MACH };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.RuneCatalog;
})(typeof window !== 'undefined' ? window : globalThis);

const WLP_CAT = RuneCatalog.build([], {});
const WLP_EX = WLP_CAT.EX;
/* 룬PT 에서 만든 커스텀 종목(서버 exercise_catalog)을 불러와 같은 객체 안에 채워요. 안 부르면 커스텀 종목이 '(삭제된 종목)'으로 보여요.
   성공하면 true(바뀐 게 있음). 읽지 못하면(표가 없거나 권한이 없으면) 내장 종목만 계속 써요. */
let WLP_CAT_DONE = false;
async function wlpCatLoad(client) {
  if (WLP_CAT_DONE || !client) return false;
  try {
    const a = await client.from('exercise_catalog').select('id,name,part,aliases,is_machine,status,merged_into,sort,tier,meta');
    if (a.error || !a.data) return false;
    const full = RuneCatalog.build(a.data, {});
    Object.assign(WLP_CAT.EXS, full.EXS);   // WLP_EX 가 보는 객체를 그대로 채워서, 이미 쓰는 곳도 바로 반영돼요
    WLP_CAT_DONE = true; return true;
  } catch (e) { return false }
}
const WLP_LIST = () => WLP_CAT.list();
const WLP_P = { chest: '가슴', back: '등', leg: '다리', shoulder: '어깨', arm: '팔', core: '코어', cardio: '심폐' };
const WLP_PC = { chest: '#e5604a', back: '#2aa7c0', leg: '#d9aa4e', shoulder: '#9b7bf0', arm: '#3bb56a', core: '#e0559e', cardio: '#c0504d' };
