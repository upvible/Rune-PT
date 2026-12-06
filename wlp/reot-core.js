/* 리오티 마법사 핵심: 문항(파트 A) · 8개 영역 테스트(파트 B) · 판정 · 트레이너 카드 · 회원과 함께 보기.
   기준값과 문구는 reot-config.js. 설문 화면(reot.html)과 열람 화면(index.html)이 같이 써요.
   화면에 그린 카드·리포트는 저장하지 않고 answers 로 매번 다시 만들어요. 모든 판정은 오늘 기준 가설이에요. */
(function(){
'use strict';
var C=window.REOT_CFG;
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var fmt=function(s,o){return String(s).replace(/\{(\w+)\}/g,function(m,k){return o&&o[k]!=null?o[k]:m})};
var AREAS=C.areas,AK={};AREAS.forEach(function(x){AK[x.k]=x});

/* ---- OT 마법사(pre.html)와 같은 상수 ---- */
var HOBBY=['노래교실·합창','춤·댄스','그림·서예','공방·만들기(도자기·목공·뜨개)','독서·글쓰기','악기 연주','사진·영상','여행·나들이','등산·산책','텃밭·원예','요리·베이킹','종교 모임·봉사','수영·목욕','손주·가족 돌보기','바둑·게임','없음'];
var HMAP=['호흡·횡격막·바른 자세 (노래할 때 숨 받쳐 주는 힘)','균형·하체·리듬','어깨·등·앉은 자세','어깨·손힘·앉은 자세','목·등 자세','어깨·손목·앉은 자세','하체·균형 (오래 서 있기)','하체·지구력 (오래 걷기)','하체·지구력·무릎','허리·쪼그려 앉았다 일어나기','손목·서 있는 자세','하체·지구력 (오래 서 있기)','어깨·호흡','바닥에서 일어나기·들어 올리기','목·등 자세',''];
var BODYX=['목소리가 갈라지거나 숨이 짧다','구부정한 자세','걸음걸이·균형','잠이 얕다','화장실이 자주 급하다','손힘이 약하다(병뚜껑·장바구니)','바닥·의자에서 일어나기가 힘들다','없음'];
var BMAP=['횡격막·호흡 (목소리 자체 개선은 약속하지 않기 · 숨 받쳐 주는 힘까지만)','등·코어·가슴 열기','하체·균형','저녁 가벼운 운동·호흡','골반저 — 회원이 먼저 꺼낼 때만 조심스럽게','악력·팔','하체·일어나기 연습',''];
var Q5=['의사에게 심장 관련 질환이나 고혈압 진단을 받은 적이 있다','운동하거나 움직일 때 가슴 통증, 심한 어지러움, 실신을 경험한 적이 있다','당뇨, 갑상선 등 관리 중인 질환이 있다','최근 1년 안에 수술을 받았다','임신 중이거나 출산한 지 1년 이내다','꾸준히 복용하는 약이 있다','건강검진에서 지적받은 수치가 있다','해당 없음'];
var Q5S=['혈압','혈당','콜레스테롤','간수치','기타'];
var PARTS=['목','어깨','팔꿈치/손목','등/허리','골반/고관절','무릎','발목/발','없음'];
var DEG=['가끔 묵직하다','특정 동작을 하면 아프다','일상에서도 자주 아프다','병원 치료를 받고 있다'];
var Q7=['잠을 6시간 미만 자는 날이 많다','아침에 개운하지 않고 오후에 쉽게 지친다','계단 2~3층만 올라도 숨이 찬다','오래 앉아 있으면 몸이 굳는다','최근 6개월 사이 체중이 5kg 이상 변했다','해당 없음'];
var SLOTS=['평일 오전','평일 점심','평일 오후','평일 저녁','평일 늦은 저녁','주말'],CNT=['주 1회','주 2회','주 3회','주 4회 이상'];
var SCL=['전혀 아니에요','아니에요','반반이에요','그래요','매우 그래요'];
var FIRSTWHY=['살·몸매','건강검진·수치','통증·자세','체력','스트레스 풀기','사람·모임','기록·실력','나이 들어서를 대비'];
var NOWWHY=['안 하면 찜찜해서','습관이라서','건강 유지','살·몸매','스트레스 풀기','사람·모임','기록·실력','나이 들어서를 대비'];
var AGES=['20대','30대','40대','50대','60대','70대 이상'];
var YEARS=['1~2년','3~5년','5~10년','10년 이상'];
var PAIRS=[['혼자 조용히','누군가와 함께'],['음악 없이 집중','음악·활기 있게'],['정해진 루틴','매번 새로운 구성'],['머신으로 안전하게','바벨·덤벨·맨몸'],['짧고 굵게','길고 편안하게']];
var MEAN=['계단·일상이 가벼워졌다고 느낄 때','근육이 일한 느낌, 개운함이 남을 때','거울·옷에서 달라진 걸 볼 때','무게나 횟수가 늘었을 때'],MT=['f','s','c','r'];
var WISH=['데드리프트','스쿼트 제대로','풀업(턱걸이)','케틀벨','러닝 자세','모빌리티·유연성','그룹 수업','없어요'];
var RROWS=[['새 휴대폰이 생기면','설명서나 영상을 먼저 본다','일단 눌러 보며 익힌다'],['병원·약국에서 생활 습관을 들으면','잘 아는 사람 말대로 한 번은 해 본다','내 상황에 맞게 골라서 쓴다'],['뭔가를 바꾸려면','믿는 사람의 한마디면 충분하다','이유와 숫자를 듣고 납득해야 한다'],['누가 내 방법을 고쳐 줄 때','바로 짚어 주는 게 편하다','내가 먼저 느끼게 기다려 주는 게 편하다'],['오래 가는 건','누가 정해 준 방법이 오래 간다','내가 찾아낸 방법이 오래 간다']];
var E3=['운동이 아직 낯설고 둘러보는 중이에요','궁금해서 이것저것 해 보는 중이에요','운동하다 시간 가는 줄 모르던 적이 생겼어요','운동이 일상에 자리 잡았어요','더 깊이 해 보고 싶어요'];

var CH=[
 {n:'몸 상태와 안전',lead:'안전하게 강도를 맞추기 위한 확인이에요. 말하기 어려운 건 "나중에 말할게요"를 눌러도 돼요.'},
 {n:'일상과 취미',lead:'운동 밖의 하루를 편하게 이야기해 봐요. 수업을 생활에 맞추는 데 써요.'},
 {n:'지금 내 운동',lead:'오래 해 온 운동을 있는 그대로 적어 봐요. 잘하고 못하고는 없어요.'},
 {n:'평소의 나',lead:'운동 이야기가 아니에요. 일상 장면에서 나한테 더 가까운 쪽을 골라 주세요. 어느 쪽도 좋은 방식이에요.'},
 {n:'왜, 그리고 무엇이 중요한가',lead:'처음 이유와 지금 이유가 같은지, 내 몸에서 무엇이 중요한지 살펴봐요.'},
 {n:'마음과 취향',lead:'맞고 틀린 답이 없어요. 지금 마음에 가까운 쪽만 골라 주세요.'}];

/* 파트 A 문항 (6장 36문항). t: single multi pain avail rows ten text scale pairs */
var QA=[
 {id:'age',c:0,t:'single',q:'나이대를 골라 주세요.',o:AGES},
 {id:'sex',c:0,t:'single',q:'성별을 골라 주세요.',h:'필드 테스트 자세를 맞추는 데만 써요.',o:['남성','여성']},
 {id:'q5',c:0,t:'multi',none:7,hold:1,q:'해당하는 것을 모두 골라 주세요.',o:Q5,sub:{i:6,id:'q5s',o:Q5S,l:'지적받은 수치 (모두)'}},
 {id:'q6',c:0,t:'pain',hold:1,q:'불편하거나 아픈 부위를 모두 고르고, 가장 불편한 곳의 정도를 골라 주세요.',parts:PARTS,deg:DEG},
 {id:'q7',c:0,t:'multi',none:5,q:'최근 2주 내 몸 상태에서 해당하는 것을 모두 골라 주세요.',o:Q7},
 {id:'q9',c:1,t:'single',q:'하루의 대부분은?',o:['주로 앉아서 일한다','서 있거나 이동이 많다','몸을 많이 쓰는 일을 한다','육아·가사가 중심이다','교대근무나 불규칙한 일정이다']},
 {id:'sl',c:1,t:'single',q:'보통 잠드는 시각은?',o:['22시 전','22~24시','0~2시','2시 이후']},
 {id:'q11',c:1,t:'avail',q:'운동할 수 있는 시간대와 현실적인 주 횟수는?',slots:SLOTS,cnt:CNT},
 {id:'q18',c:1,t:'multi',none:15,q:'요즘 즐겨 하는 취미나 모임을 모두 골라 주세요.',o:HOBBY},
 {id:'q19',c:1,t:'multi',none:15,q:'예전엔 즐겼는데, 요즘 몸 때문에 줄었거나 못 하게 된 것이 있나요?',o:HOBBY},
 {id:'q20',c:1,t:'multi',none:7,q:'운동과 상관없어 보여도, 내 몸에서 아쉬운 것을 골라 주세요.',o:BODYX},
 {id:'a1',c:2,t:'single',q:'혼자 운동한 지 얼마나 됐나요?',o:YEARS},
 {id:'a2',c:2,t:'single',q:'요즘 일주일에 몇 번 운동하나요?',o:['1~2회','3회','4회','5회 이상']},
 {id:'a3',c:2,t:'multi',etc:'예: 벤치프레스, 필라테스',q:'한 번 오면 주로 하는 것은?',h:'해당되는 건 모두',o:['러닝머신·사이클','머신 운동','바벨·덤벨','맨몸 운동','스트레칭','그룹 수업']},
 {id:'a4',c:2,t:'single',q:'지금 루틴(종목·순서)은 언제부터 거의 그대로인가요?',o:['최근 3개월 안에 바꿨어요','6개월쯤 됐어요','1~2년 됐어요','몇 년째 그대로예요']},
 {id:'a5',c:2,t:'single',q:'무게·횟수·속도 같은 기록이 마지막으로 오른 건 언제예요?',o:['이번 달','3개월 안','1년 안','기억이 잘 안 나요']},
 {id:'a6',c:2,t:'single',q:'운동이 끝나면 보통 어떤 느낌이에요?',o:['해냈다, 뿌듯하다','개운하다','숙제를 끝냈다','별 느낌 없다']},
 {id:'b5',c:2,t:'multi',none:5,etc:'예: 오른쪽 어깨 뒤가 당겨요',q:'혼자 운동하면서 "좀 이상한데" 하고 넘긴 몸의 신호가 있나요?',h:'해당되는 건 모두',o:['특정 동작에서 소리나 찌릿함','한쪽만 유독 뻐근함','몇 년째 무게가 안 늘어요','운동 뒤 피로가 오래가요','자세 지적을 받은 적 있어요','딱히 없어요']},
 {id:'r',c:3,t:'rows',q:'일상에서 나는 어느 쪽에 더 가까운가요?',rows:RROWS},
 {id:'c1',c:4,t:'multi',max:2,q:'처음 운동을 시작한 이유는요?',h:'최대 2개까지',o:FIRSTWHY},
 {id:'c2',c:4,t:'multi',max:2,q:'그럼 지금 운동하는 이유는요?',h:'최대 2개까지. 처음과 같아도, 달라도 괜찮아요.',o:NOWWHY},
 {id:'c3',c:4,t:'text',q:'5년 뒤에도 꼭 지키고 싶은 내 몸의 장면 하나는?',h:'비워 두셔도 돼요.'},
 {id:'k1',c:4,t:'multi',max:2,q:'운동할 때, 내 몸에서 가장 중요하다고 생각하는 부위는?',h:'최대 2개까지',o:C.k},
 {id:'d1',c:5,t:'ten',q:'지금보다 한 단계 더 잘하게 되는 것, 나에게 얼마나 중요해요?',L:['전혀','아주 중요']},
 {id:'d2',c:5,t:'ten',q:'마음먹는다면 해낼 자신은 얼마나 있어요?',L:['전혀','아주 많이']},
 {id:'d3',c:5,t:'text',q:'중요도를 0이 아니라 그 숫자로 고른 이유는요?',h:'비워 두셔도 돼요.'},
 {id:'u0',c:5,t:'scale',q:'"지금 하는 것만으로 충분해요"'},
 {id:'g1',c:5,t:'scale',q:'"같은 걸 해도 예전만큼 몸이 안 변해요"'},
 {id:'u1',c:5,t:'scale',q:'"괜히 바꿨다가 다칠까 봐 걱정돼요"'},
 {id:'g2',c:5,t:'scale',q:'"제대로 배우면 더 좋아질 것 같아요"'},
 {id:'e1',c:5,t:'single',q:'최근 한 달, 운동하다 시간 가는 줄 몰랐던 적이 있나요?',o:['한 번도 없어요','한두 번','자주','거의 매번']},
 {id:'e2',c:5,t:'single',q:'요즘 운동 난이도는 어떻게 느껴져요?',o:['너무 익숙해서 지루해요','편안해요','적당히 버거워서 집중돼요','벅차서 불안해요']},
 {id:'e3',c:5,t:'single',q:'지금 나와 가장 가까운 문장은?',o:E3},
 {id:'e4',c:5,t:'pairs',q:'운동은 어느 쪽이 더 끌려요?',h:'줄마다 하나씩. 반반이면 가운데를 눌러요.'},
 {id:'e5',c:5,t:'single',q:'운동 끝나고 제일 기분 좋은 순간은?',o:MEAN},
 {id:'e6',c:5,t:'multi',max:3,none:7,etc:'예: 벤치프레스, 수영',q:'혼자라서 미뤄 둔, 해 보고 싶은 운동은?',h:'최대 3개까지',o:WISH}
];
var QD={};QA.forEach(function(q){QD[q.id]=q});
var AKEYS={};QA.forEach(function(q){AKEYS[q.id]=1});AKEYS.q5_hold=1;AKEYS.q6_hold=1;

function active(){return QA}
function etcList(a,id){return String(a[id+'_etc']||'').split(/[,，、]/).map(function(x){return x.trim()}).filter(Boolean)}
function v0(a,k){return a[k]==null?0:a[k]}
function has(a,k,i){return Array.isArray(a[k])&&a[k].indexOf(i)>=0}
function hasA(a){return !a.noA&&Object.keys(a).some(function(k){return AKEYS[k]&&a[k]!=null})}

/* 저장용 정리: 빈 답은 지워요(미응답). 해당 없음으로 바꾸지 않아요. */
function prune(a){
  function p(v){
    if(v==null)return undefined;
    if(typeof v==='string'){v=v.trim();return v?v:undefined}
    if(typeof v==='boolean')return v?true:undefined;
    if(Array.isArray(v)){var l=v.map(function(x){return typeof x==='object'&&x?p(x):x}).filter(function(x){return x!==undefined&&x!==null&&x!==''});return l.length?l:undefined}
    if(typeof v==='object'){var o={},n=0;Object.keys(v).forEach(function(k){var r=p(v[k]);if(r!==undefined){o[k]=r;n++}});return n?o:undefined}
    return v}
  var o={};Object.keys(a).forEach(function(k){var r=p(a[k]);if(r!==undefined)o[k]=r});
  return o}

/* 추천: 관심 2개(k1 → 영역) + 확인용 1개 */
function recommend(a){
  var k1=a.k1||[],interest=[],i;
  for(i=0;i<k1.length&&interest.length<2;i++){var cand=C.kArea[k1[i]]||[];for(var j=0;j<cand.length;j++){if(interest.indexOf(cand[j])<0){interest.push(cand[j]);break}}}
  var lowerIn=interest.some(function(k){return AK[k].lower});
  var bp=has(a,'q5',0)||has(a,'q5',2)||(has(a,'q5',6)&&(has(a,'q5s',0)||has(a,'q5s',1)));
  var k1NoLower=!(k1.indexOf(0)>=0||k1.indexOf(5)>=0);
  var check=null;
  if(!lowerIn&&(bp||(a.age!=null&&a.age>=C.recAge)||k1NoLower))check=bp?'lstr':'bal';
  return {interest:interest,check:check,all:interest.concat(check?[check]:[])}}
/* 푸시업 권장 자세: 노약자(60대 이상 또는 어깨·팔꿈치/손목 불편) → 여성 → 남성 */
function pushPos(a){
  var parts=(a.q6&&a.q6.parts)||[];
  if((a.age!=null&&a.age>=4)||parts.indexOf(1)>=0||parts.indexOf(2)>=0)return 2;
  return a.sex===1?1:0}

function analyze(a){
  var R={hasA:hasA(a)},pick=a.pick||[];
  R.pick=pick;R.hasB=pick.length>0;
  /* 안전 표시 */
  var s=[];
  if(R.hasA){
    if(has(a,'q5',0))s.push('심장·고혈압 진단 이력이 있어요');
    if(has(a,'q5',1))s.push('운동 중 가슴 통증·심한 어지럼·실신 경험이 있어요');
    if(has(a,'q5',3))s.push('최근 1년 안에 수술을 받았어요');
    if(has(a,'q5',4))s.push('임신 중이거나 출산한 지 1년 이내예요');
    var parts=(a.q6&&a.q6.parts)||[],deg=a.q6&&a.q6.deg;
    if(parts.length&&parts.indexOf(7)<0&&deg!=null&&deg>=2)s.push('불편한 곳이 일상에서도 자주 아프거나 치료 중이에요');
    if(has(a,'b5',0))s.push('특정 동작에서 소리나 찌릿함이 있어요');
    if(a.q5_hold||a.q6_hold)s.push(C.holdSafe)}
  R.safe=s;
  /* 평소 성향 */
  var r=a.r||[];
  R.st=0;[0,1,3,4].forEach(function(i){R.st+=2-(r[i]==null?0:r[i])});
  R.stKey=R.st>=C.st.guide?'guide':R.st<=C.st.auto?'auto':'mix';
  R.basis=r[2]===2?'reason':r[2]===1?'both':'trust';
  /* 테스트 */
  R.tests=pick.map(function(k){
    var ar=AK[k],o=a['t_'+k]||{},rate=a.rate&&a.rate[k],v=o.v;
    var lvl=(v!=null&&!o.sk)?ar.lv[v]:null,rl=rate!=null?2-rate:null;
    return {k:k,name:ar.n,test:ar.t,rate:rate==null?null:rate,rl:rl,v:v==null?null:v,sk:!!o.sk,lvl:lvl,gap:(rl!=null&&lvl!=null)?rl-lvl:null,pos:o.pos,clues:a['t_'+k+'_c']||[],feel:a['h_'+k]}});
  R.done=R.tests.filter(function(t){return t.lvl!=null});
  R.over=R.tests.filter(function(t){return t.gap>0}).length;R.under=R.tests.filter(function(t){return t.gap<0}).length;R.gapN=R.over+R.under;
  var w=null;R.done.forEach(function(t){if(!w||t.lvl<w.lvl||(t.lvl===w.lvl&&(t.gap==null?-9:t.gap)>(w.gap==null?-9:w.gap)))w=t});
  R.weak=w?w.k:null;
  R.lowerWeak=R.done.some(function(t){return t.k==='lmov'?t.v!==3:(t.k==='bal'||t.k==='lstr')&&t.v<=1});
  var k1=a.k1||[],k2=a.k2||[];
  var lowK=function(l){return l.indexOf(0)>=0||l.indexOf(5)>=0};
  R.n1=(!R.hasB||a.n1==null)?null:a.n1;R.n1k=(R.n1!=null&&R.n1<AREAS.length)?AREAS[R.n1].k:null;
  R.blind=R.hasA&&R.hasB&&R.lowerWeak&&!lowK(k1);
  R.found=R.blind&&(lowK(k2)||(!!R.n1k&&AK[R.n1k].lower===1));
  R.kChange=R.hasA&&k1.length>0&&k2.length>0&&k1.slice().sort().join()!==k2.slice().sort().join();
  R.match=null;
  if(R.n1k){var nt=R.tests.filter(function(t){return t.k===R.n1k})[0];
    R.match=R.n1k===R.weak||!!(nt&&nt.lvl!=null&&(nt.lvl===0||nt.gap>0))||(AK[R.n1k].lower===1&&R.lowerWeak)}
  /* A 에서 나오는 값 */
  if(R.hasA){
    R.stag=Math.round(100*(v0(a,'a4')+v0(a,'a5')+[3,1,0,0][a.e2==null?1:a.e2]+((a.a6===2||a.a6===3)?2:0))/11);
    var c3=(a.c3||'').trim().length>=4?3:0,why=(a.c2||[]).filter(function(i){return i>1}).length*1.5;
    R.clar=Math.round(100*(c3+why)/6);
    R.net=(v0(a,'g1')+v0(a,'g2'))-(v0(a,'u0')+v0(a,'u1'));
    R.talk=R.net<=C.talk.keepMax?'keep':R.net<C.talk.growMin?'ambi':((v0(a,'d2')>=C.talk.readyD2&&a.f1!=null&&a.f1!==5&&(a.f2||'').trim())?'ready':'grow');
    R.zone=a.e2==null?1:a.e2;
    R.est=v0(a,'a2')>=1?4:3;if(v0(a,'e1')>=2&&a.e2===2&&R.net>=2)R.est=5;
    R.self=a.e3!=null?a.e3+1:null;
    R.type=a.e5!=null?MT[a.e5]:null}
  return R}

function tag(R){
  if(!R.hasB)return '';
  if(R.found)return '하체 맹점(스스로 찾음)';
  if(R.blind)return '하체 맹점(단서만)';
  return ''}
function summary(a,R,status){
  var tl=[R.hasA?'리오티':'리오티(실기만)'];
  if(R.hasA){tl.push(R.est+'단계');tl.push(C.talkNames[R.talk]);tl.push(C.zoneNames[R.zone])}
  if(tag(R))tl.push(tag(R));
  if(!R.hasB)tl.push('실기 없음');
  return {status:status||'done',est:R.hasA?R.est:null,talk:R.hasA?R.talk:null,net:R.hasA?R.net:null,stag:R.hasA?R.stag:null,clar:R.hasA?R.clar:null,
    st_key:R.hasA?R.stKey:null,st_basis:R.hasA?R.basis:null,gapN:R.gapN,over:R.over,under:R.under,weak:R.weak,n1:R.n1k,match:R.match,
    blind:R.blind,found:R.found,zone:R.hasA?R.zone:null,safe_n:R.safe.length,type:R.hasA?R.type:null,
    tests:R.tests.map(function(t){var o={k:t.k,rate:t.rate,res:t.v};if(t.k==='push'&&t.pos!=null)o.pos=t.pos;return o}),
    line:tl.join(' · ')}}

function optName(t){var ar=AK[t.k];if(t.sk)return '생략';if(t.v==null)return '-';return ar.o[t.v]+(t.k==='push'&&t.pos!=null?' · '+C.pushShort[t.pos]+' 짚고':'')}
function areaNames(l){return l.map(function(k){return AK[k].n}).join('·')}

/* ---------- 트레이너 카드 ---------- */
function cards(a,R){
  var K=C.cards,out=[];
  function add(id,c,hot,title,why,todo,say,chk){out.push({id:id,tag:c.tag,hot:!!hot,title:title,why:why,todo:todo,say:say,chk:chk})}
  var notes=a.later||[];
  if(R.hasA&&R.safe.length)add('safe',K.safe,1,K.safe.title,R.safe.join(' / '),K.safe.todo,K.safe.say,K.safe.chk);
  if(notes.length){var hl=notes.some(function(n){return C.healthWords.test(n.t)});
    add('later',K.later,hl,K.later.title,notes.map(function(n){return '“'+n.t+'”'}).join(' / '),hl?K.later.safeTodo:K.later.todo,K.later.say,K.later.chk)}
  var rec=recommend(a);
  if(R.hasA){
    var T=K.talk[R.stKey];
    add('talk',K.talk,0,K.talk.title+': '+C.stNames[R.stKey],C.basisNames[R.basis]+'. '+C.hypo+'.',T.todo,T.say,K.talk.chk)}
  if(R.hasA&&!R.hasB){
    var f=rec.interest[0]||rec.check,kn=(a.k1||[]).map(function(i){return C.k[i]}).join('·');
    add('rec',K.rec,0,K.rec.title,(rec.interest.length?'관심 있다고 한 부위: '+kn+'. ':'')+'추천: '+(rec.all.map(function(k){return AK[k].n+'('+AK[k].t+')'}).join(' / ')||'-')+(rec.check?' (마지막은 확인용)':''),K.rec.todo,
      f?(kn?kn+'에 관심 있다고 하셔서, ':'')+'다음 시간에 '+AK[f].n+' 테스트 하나만 같이 해 볼까요?':'다음 시간에 테스트 하나만 같이 해 볼까요?',K.rec.chk)}
  if(R.hasB&&R.n1!=null){
    var P=K.presc,nn=R.n1k?AK[R.n1k].n:'';
    if(R.n1k)add('presc',P,0,P.title,'회원이 고른 방향: '+nn+(R.match?' · 오늘 결과와 겹쳐요':' · 오늘 결과와 달라요'),fmt(R.match?P.yes:P.no,{x:nn}),fmt(P.say,{x:nn}),P.chk);
    else add('presc',P,0,P.title,'회원이 "잘 모르겠어요"를 골랐어요.',P.unk,P.unkSay,P.chk)}
  if(R.hasA&&R.hasB&&(R.blind||R.kChange)){
    if(R.blind){var B=K.blind;add('blind',B,1,B.title,'하체 영역 결과가 아쉬운 편이었고, 중요 부위에는 하체·종아리가 없었어요. '+(R.found?B.found:B.clue),B.todo,B.say,B.chk)}
    else{var G=K.change,k1=(a.k1||[]).map(function(i){return C.k[i]}).join('·'),k2=(a.k2||[]).map(function(i){return C.k[i]}).join('·');
      add('change',G,0,G.title,'처음 '+k1+' → 지금 '+k2,G.todo,fmt(G.say,{a:k1,b:k2}),G.chk)}}
  var gt=R.tests.filter(function(t){return t.gap!=null});
  if(R.hasB&&gt.length){var Rg=K.regard,gd=gt.filter(function(t){return t.gap!==0});
    if(gd.length){var b=gd.slice().sort(function(x,y){return Math.abs(y.gap)-Math.abs(x.gap)})[0],o=AK[b.k].o;
      add('regard',Rg,1,Rg.title,gd.map(function(t){return t.name+': 짐작 "'+C.rateNames[t.rate]+'" → 결과 "'+optName(t)+'"'}).join(' / '),Rg.diff,fmt(Rg.say,{a:C.rateNames[b.rate],b:optName(b)}),Rg.chk)}
    else add('regard',Rg,0,'짐작이 정확해요',gt.map(function(t){return t.name}).join('·')+' 모두 짐작과 결과가 같았어요.',Rg.same,Rg.sameSay,Rg.chk)}
  var clues=[];R.tests.forEach(function(t){t.clues.forEach(function(ci){clues.push({t:t,c:AK[t.k].clues[ci]})})});
  if(R.hasB&&clues.length){var S=K.seen,yes=a.x5===0,pk=clues.filter(function(x){return x.t.k===R.weak})[0]||clues[0];
    add('seen',S,0,S.title,clues.map(function(x){return x.t.name+': '+x.c}).join(' / '),yes?S.yes:S.no,yes?fmt(S.sayYes,{a:pk.t.name,b:pk.c}):S.sayNo,S.chk)}
  if(R.hasA){
    if(R.stag>=C.stag.card){var St=K.stag;add('stag',St,1,St.title,'루틴 "'+QD.a4.o[v0(a,'a4')]+'", 기록 "'+QD.a5.o[v0(a,'a5')]+'", 난이도 "'+QD.e2.o[R.zone]+'"',R.stKey==='auto'?St.todoAuto:St.todo,St.say,St.chk)}
    var V=K.conv[R.talk],d1=a.d1==null?5:a.d1,why=(a.d3||'').trim();
    add('conv',K.conv,0,V.title,'발전 − 유지 '+(R.net>0?'+':'')+R.net+(a.d1!=null?' · 중요도 '+a.d1:'')+(a.d2!=null?' · 자신감 '+a.d2:''),V.todo+(why&&R.talk==='ambi'?' 회원이 한 말: “'+why+'”.':''),fmt(V.say,{d1:d1}),K.conv.chk);
    var Fl=K.flow;add('flow',Fl,R.zone!==2,'몰입 구역: '+Fl.title[R.zone],'시간 가는 줄 몰랐던 적 "'+QD.e1.o[v0(a,'e1')]+'", 난이도 "'+QD.e2.o[R.zone]+'"',Fl.todo[R.zone],Fl.say,Fl.chk);
    var lk=[];
    (a.q19||[]).filter(function(i){return i!==15}).forEach(function(i){lk.push({k:'다시 즐기고 싶은 것 · '+HOBBY[i],v:HMAP[i],h:HOBBY[i]})});
    (a.q20||[]).filter(function(i){return i!==7}).forEach(function(i){lk.push({k:'몸에서 아쉬운 것 · '+BODYX[i],v:BMAP[i]})});
    if(a.q9===0)lk.push({k:'하루 대부분 앉아서 일해요',v:'어깨·등·엉덩이 풀기'});
    if(a.sl>=2)lk.push({k:'늦게 자요',v:'저녁 가벼운 운동·호흡'});
    if(lk.length){var L=K.life,lh=lk.filter(function(x){return x.h})[0];
      add('life',L,0,L.title,lk.map(function(x){return x.k+' → '+x.v}).join(' / '),L.todo,lh?fmt(L.say,{x:lh.h}):'"운동 말고 요즘 제일 재미있는 게 뭐예요?"',L.chk)}
    var p=a.e4||[],pk2=function(i){return p[i]==null?null:p[i]===1?'둘 다':PAIRS[i][p[i]?1:0]},Ts=K.taste,ideas=[];
    if(p[0]===2)ideas.push(Ts.ideas[0]);if(p[1]===2)ideas.push(Ts.ideas[1]);if(p[2]===2)ideas.push(Ts.ideas[2]);if(p[2]===0)ideas.push(Ts.ideas[3]);if(p[3]===2)ideas.push(Ts.ideas[4]);if(p[4]===0)ideas.push(Ts.ideas[5]);
    var wish=wishList(a);
    add('taste',Ts,0,Ts.title,PAIRS.map(function(x,i){return pk2(i)}).filter(Boolean).join(' · ')+(R.type?' · 의미 유형 '+C.typeNames[R.type]:''),(ideas.length?ideas.join(', ')+'. ':'')+(wish.length?'미뤄 둔 운동 "'+wish[0]+'"을 첫 후보로 둬요.':'좋아하는 쪽을 하나 더 찾아봐요.'),wish.length?fmt(Ts.sayWish,{x:wish[0]}):Ts.sayNo,Ts.chk)}
  if(a.f3!=null){var H=K.help;add('help',H,0,H.title,'"'+C.helpOpts[a.f3]+'"',C.helpDo[a.f3]+H.todo,H.say,H.chk)}
  return out}
function wishList(a){return (a.e6||[]).filter(function(i){return i!==7}).map(function(i){return WISH[i]}).concat(etcList(a,'e6'))}

/* ---------- 화면 조각 ---------- */
var CSS='.rt-card{background:#fff;border:1px solid #EDE6DA;border-radius:14px;padding:14px;margin:10px 0;color:#1F1A14;line-height:1.6;font-size:15px}.rt-card h2{font-size:17px;margin:0 0 6px}.rt-card h3{font-size:15px;margin:0 0 6px}.rt-head{background:#2B241D;color:#FBF3E4;border:0}.rt-head .rt-sub{color:#D9CDB8}'
+'.rt-sub{color:#6B6155;font-size:13px}.rt-tag{display:inline-block;font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;background:#EFE7DA;color:#6B6155}.rt-tag.hot{background:#FDECC8;color:#7C3D06}'
+'.rt-say{border-left:3px solid #F0B85C;background:#FBF3E4;padding:8px 10px;border-radius:0 8px 8px 0;margin:8px 0}.rt-quote{border-left:3px solid #F0B85C;padding:2px 10px;margin:6px 0}'
+'.rt-m{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.rt-m>div{background:#FBF3E4;border-radius:10px;padding:10px}.rt-m b{display:block;font-size:12px;color:#6B6155;font-weight:500}.rt-bar{height:6px;background:#EDE6DA;border-radius:4px;margin-top:6px;overflow:hidden}.rt-bar i{display:block;height:100%;background:#2B241D}'
+'.rt-coach{border:1.5px dashed #E4755C;background:#FFF3EF;border-radius:10px;padding:8px 10px;margin-top:8px;font-size:13px;color:#8A3B2A}.rt-nocoach .rt-coach{display:none}'
+'.rt-row{display:grid;grid-template-columns:5.5em minmax(0,1fr);gap:4px 10px;margin:4px 0;font-size:14px}.rt-row>b{color:#6B6155;font-weight:500}'
+'.rt-track{height:4px;background:#EDE6DA;border-radius:4px;position:relative}.rt-track i{position:absolute;top:50%;width:16px;height:16px;border-radius:50%;background:#2B241D;transform:translate(-50%,-50%);border:3px solid #fff}.rt-pair{display:grid;grid-template-columns:6em minmax(0,1fr) 6em;gap:8px;align-items:center;font-size:13px;margin:8px 0}.rt-pair span:last-child{text-align:right}'
+'.rt-note{display:flex;gap:6px;margin-top:8px}.rt-note input{flex:1;border:2px solid #EDE6DA;border-radius:10px;padding:9px 10px;font:inherit;min-width:0}.rt-note button{border:0;border-radius:10px;background:#2B241D;color:#fff;padding:0 14px;font:inherit;font-weight:700}';
function bar(v){return '<div class="rt-bar"><i style="width:'+Math.max(0,Math.min(100,v))+'%"></i></div>'}
function lv(x,h,m){return x>=h?'높음':x>=m?'보통':'낮음'}
function ymd(t){var d=new Date(t);return isNaN(d)?'':(d.getMonth()+1)+'/'+d.getDate()}

function headline(a,R){
  var p=[];
  p.push(esc((a.age!=null?AGES[a.age]+' · ':'')+'혼자 운동 '+(a.a1!=null?YEARS[a.a1]:'-')));
  p.push('오늘은 <b>'+esc(C.stNames[R.stKey])+'</b>('+esc(C.basisShort[R.basis])+')');
  p.push('대화는 <b>'+esc(C.talkNames[R.talk])+'</b>');
  p.push('몰입 구역 <b>'+esc(C.zoneNames[R.zone])+'</b>');
  if(R.hasB){p.push('짐작과 다른 곳 <b>'+R.gapN+'곳</b>'+(R.gapN?'(과신 '+R.over+' · 과소 '+R.under+')':''));
    if(R.n1!=null)p.push('회원 처방 <b>'+(R.n1k?esc(AK[R.n1k].n)+'</b>('+(R.match?'결과와 같음':'결과와 다름')+')':'잘 모르겠어요</b>'));
    if(tag(R))p.push(esc(tag(R)))}
  p.push('안전 확인 <b>'+R.safe.length+'건</b>');
  return p.join(' · ')}

function notesBox(a){
  var l=(a.later||[]).map(function(n){return '<div class="rt-quote">'+esc(n.t)+' <span class="rt-sub">'+esc(ymd(n.at))+'</span></div>'}).join('');
  return '<div class="rt-card"><h3>나중에 나온 이야기</h3>'+l+'<div class="rt-note"><input id="rt-note" maxlength="300" placeholder="예: 목디스크로 사진 취미를 그만뒀다고 하심"><button data-a="addnote">추가</button></div></div>'}

function trainerHTML(a,R){
  var h='',list=cards(a,R),SN=C.stageNames;
  if(R.hasA){
    h+='<div class="rt-card rt-head"><h2>한 줄 진단</h2><div>'+headline(a,R)+'</div><div class="rt-sub" style="margin-top:6px">계산 단계 '+R.est+'단계('+SN[R.est-1]+')'+(R.self?' · 본인이 고른 단계 '+R.self+'단계('+SN[R.self-1]+')':'')+' · '+esc(C.hypo)+'</div></div>';
    h+='<div class="rt-m"><div><b>루틴 정체</b>'+lv(R.stag,C.stag.high,C.stag.mid)+bar(R.stag)+'</div><div><b>목적 선명도</b>'+lv(R.clar,C.clar.high,C.clar.mid)+bar(R.clar)+'</div><div><b>발전 − 유지</b>'+(R.net>0?'+':'')+R.net+' · '+esc(C.talkNames[R.talk])+bar((R.net+8)/16*100)+'</div><div><b>말 거는 법</b>'+esc(C.stNames[R.stKey])+bar(R.st/8*100)+'</div></div>';
  }else h+='<div class="rt-card rt-head"><h2>실기만 한 기록</h2><div class="rt-sub">파트 A 없이 시작했어요. 건강 확인이 없으니 강도를 낮게 잡아요. '+esc(C.hypo)+'.</div></div>';
  h+=notesBox(a);
  list.forEach(function(c,i){h+='<div class="rt-card"><span class="rt-tag'+(c.hot?' hot':'')+'">'+(i+1)+' · '+esc(c.tag)+'</span><h2 style="margin-top:6px">'+esc(c.title)+'</h2><div class="rt-sub">근거 · '+esc(c.why)+'</div><div style="margin-top:6px"><b>할 일</b> · '+esc(c.todo)+'</div><div class="rt-say">'+esc(c.say)+'</div><div class="rt-sub">확인 · '+esc(c.chk)+'</div></div>'});
  return h}

function coach(t){return t?'<div class="rt-coach">'+esc(t)+'</div>':''}
function memberHTML(a,R,hideCoach){
  var h='<div class="'+(hideCoach?'rt-nocoach':'')+'">',nm=function(l){return l.map(function(i){return C.k[i]}).join(', ')};
  var rec=recommend(a);
  if(R.hasB){
    h+='<div class="rt-card"><h3>오늘 해 본 것</h3>'+R.tests.map(function(t){return '<div style="margin:8px 0"><b>'+esc(t.name)+'</b> <span class="rt-sub">'+esc(t.test)+'</span>'
      +'<div class="rt-row"><b>내 생각</b><span>'+(t.rate==null?'-':esc(C.rateNames[t.rate]))+'</span><b>오늘 결과</b><span>'+esc(optName(t))+'</span><b>내 느낌</b><span>'+(t.feel==null?'-':esc(C.feelNames[t.feel]))+'</span></div></div>'}).join('')+coach(C.coach.tests)+'</div>';
    var k1=a.k1||[],k2=a.k2||[];
    if(k1.length||k2.length)h+='<div class="rt-card"><h3>내가 중요하게 보는 몸</h3><div class="rt-row"><b>해 보기 전</b><span>'+esc(nm(k1)||'-')+'</span><b>해 본 뒤</b><span>'+esc(nm(k2)||'-')+'</span></div>'+coach(C.coach.k[R.kChange?0:1])+'</div>';
    if(R.n1!=null)h+='<div class="rt-card"><h3>지금 나에게 필요한 운동</h3><div style="font-size:18px;font-weight:700">'+(R.n1k?esc(AK[R.n1k].n):'잘 모르겠어요')+'</div><div class="rt-sub">내가 고른 답이에요</div>'+coach(R.n1k?(R.match?C.coach.n1.yes:C.coach.n1.no):C.coach.n1.unk)+'</div>'}
  else h+='<div class="rt-card"><h3>다음에 해 보면 좋을 것</h3>'+(rec.all.length?rec.all.map(function(k,i){return '<div style="margin:6px 0"><b>'+esc(AK[k].n)+'</b> <span class="rt-sub">'+esc(AK[k].t)+(k===rec.check?' · 확인용':' · 관심')+'</span></div>'}).join(''):'<div class="rt-sub">아직 고른 부위가 없어요.</div>')+coach(C.coach.next)+'</div>';
  if(R.hasA){
    var lost=(a.q19||[]).filter(function(i){return i!==15}).map(function(i){return HOBBY[i]});
    h+='<div class="rt-card"><h3>처음 이유와 지금 이유</h3><div class="rt-row"><b>처음</b><span>'+esc((a.c1||[]).map(function(i){return FIRSTWHY[i]}).join(', ')||'-')+'</span><b>지금</b><span>'+esc((a.c2||[]).map(function(i){return NOWWHY[i]}).join(', ')||'-')+'</span>'+(lost.length?'<b>되찾고 싶은 것</b><span>'+esc(lost.join(', '))+'</span>':'')+'</div>'+((a.c3||'').trim()?'<div class="rt-quote">“'+esc(a.c3.trim())+'”</div><div class="rt-sub">5년 뒤에도 지키고 싶은 장면</div>':'')+coach(C.coach.why)+'</div>';
    var wish=wishList(a);
    h+='<div class="rt-card"><h3>나의 운동 취향 지도</h3>'+PAIRS.map(function(p,i){var v=(a.e4||[])[i];return v==null?'':'<div class="rt-pair"><span>'+esc(p[0])+'</span><div class="rt-track"><i style="left:'+v*50+'%"></i></div><span>'+esc(p[1])+'</span></div>'}).join('')+(a.e5!=null?'<div>제일 기분 좋은 순간: <b>'+esc(MEAN[a.e5])+'</b></div>':'')+(wish.length?'<div>해 보고 싶은 운동: <b>'+esc(wish.join(', '))+'</b></div>':'')+coach(C.coach.taste)+'</div>'}
  var clues=[];R.tests.forEach(function(t){t.clues.forEach(function(ci){clues.push({t:t,c:AK[t.k].clues[ci]})})});
  if(R.hasB&&a.x5===0&&clues.length){var pk=clues.filter(function(x){return x.t.k===R.weak})[0]||clues[0];
    h+='<div class="rt-card"><h3>선생님이 본 것 하나</h3><div class="rt-quote">'+esc(pk.t.name)+' 할 때 “'+esc(pk.c)+'”</div>'+coach(C.coach.seen)+'</div>'}
  if(R.hasB){
    var f1=a.f1!=null&&a.f1!==5,f2=(a.f2||'').trim();
    h+='<div class="rt-card"><h3>다음 4주 실험</h3>'+(f1?'<div style="font-weight:700">'+esc(C.exp[a.f1])+'</div>':'<div class="rt-sub">아직 정하지 않았어요.</div>')+(f2?'<div class="rt-quote">“'+esc(f2)+'”</div>':'')+coach(f2?C.coach.exp[1]:C.coach.exp[0])+'</div>'}
  return h+'</div>'}

function statusLine(R){return '파트 A '+(R.hasA?'있음':'없음')+' · 실기 '+(R.hasB?'함':'안 함')+' · '+C.hypo}

window.REOT={C:C,CH:CH,QA:QA,QD:QD,AREAS:AREAS,AK:AK,PAIRS:PAIRS,RROWS:RROWS,WISH:WISH,MEAN:MEAN,E3:E3,
  active:active,prune:prune,analyze:analyze,summary:summary,recommend:recommend,pushPos:pushPos,cards:cards,
  trainerHTML:trainerHTML,memberHTML:memberHTML,statusLine:statusLine,hasA:hasA,optName:optName,etcList:etcList,
  esc:esc,SCL:SCL,CSS:CSS};
})();
