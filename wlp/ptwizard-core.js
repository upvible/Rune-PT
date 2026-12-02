/* 피티 마법사 핵심: 문항 · 판정 · 트레이너 카드 · 회원 리포트. 기준값과 문구는 ptwizard-config.js.
   설문 화면(ptwizard.html)과 열람 화면(index.html)이 같이 써요. 화면에 그린 카드·리포트는 저장하지 않고 answers 로 다시 만들어요. */
(function(){
'use strict';
var C=window.PTW_CFG;
var esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
var fmt=function(s,x){return String(s).replace('{x}',x)};

var CH=[
 {n:'처음 마음',lead:'처음 시작하던 때를 잠깐 떠올려 볼게요. 정답은 없어요.'},
 {n:'여기까지 온 길',lead:'지금까지 어떤 일이 있었는지 편하게 돌아봐요.'},
 {n:'수업 사이의 시간',lead:'수업이 없는 날은 어땠나요? 잘 지켰는지 따지는 게 아니라, 어떻게 흘러가고 있는지 보는 거예요. 지키지 못한 날이 더 많아도 괜찮아요.'},
 {n:'지금 내 마음',lead:'맞고 틀린 답이 없어요. 지금 마음에 가까운 정도만 골라 주세요.'},
 {n:'내가 끌리는 것',lead:'어떤 운동이 나와 잘 맞는지 같이 찾아봐요.'},
 {n:'앞으로',lead:'마지막이에요. 앞으로의 이야기를 해 봐요.'}];
var SCL=['전혀 아니에요','아니에요','반반이에요','그래요','매우 그래요'];
var EX=['스쿼트','레그프레스','힙힌지','런지','푸시업','체스트프레스','로우','랫풀다운','플랭크','걷기'];
var START=['거울 속 내 모습','건강검진 결과','통증이 있어서','가족을 위해서','일정·행사 준비','체력이 떨어져서','나이가 느껴져서','스트레스를 풀려고','숫자·기록을 바꾸려고'];
var STYPE=['c','f','f','f','c','f','f','s','r'];
var SCENES=['계단·걷기가 편해진 순간','내 몸이 느껴지던 순간','숫자나 기록이 오른 순간','거울 속 모습이 달라 보이던 순간','잘 모르겠어요'];
var SCT=['f','s','r','c',null];
var F1T=['f','s','r','c',null];
var CS=['더 잘하고 싶어요','계속하면 해낼 수 있을 것 같아요','내가 변하면 좋은 이유가 분명해요','지금 안 하면 안 될 것 같아요'];
var US=['지금 정도면 충분해요','운동 말고도 할 일이 너무 많아요','솔직히 쉬고 싶을 때가 많아요','비용이나 시간이 부담돼요'];
var AO=[['어디에 쓰는 동작인지 알아서','f'],['몸 어디에 힘이 들어가는지 느껴져서','s'],['내 몸이 달라지는 게 보여서','c'],['얼마나 했는지 숫자로 알 수 있어서','r'],['그냥 익숙해져서','x']];
var HO=[['왜 이 운동을 하는지 잘 모르겠어서','f'],['어디에 힘을 줘야 하는지 느낌이 안 와서','s'],['제대로 하고 있는지, 몸이 달라지는지 확신이 없어서','c'],['얼마나 해야 충분한지 기준이 없어서','r'],['동작 순서가 잘 안 외워져서','x'],['다칠까 봐 걱정돼서','safe']];
var FO=['선생님이 문자나 카톡으로 한마디 보내 주기','운동하는 날을 알려 주는 알림','걸음 수·운동 기록 앱','같이 운동할 사람','운동복·가방을 눈에 보이는 곳에 두기','수업 때 한 동작을 영상이나 카드로 받기','딱히 필요 없어요'];

function roster(a){return a.rc||[]}
function grp(a,alone){var g=a.t5||{},r=[];roster(a).forEach(function(n,i){var v=g[i];if(v==null)return;if(alone?v==2:v<2)r.push(n)});return r}

var Q=[
{id:'s1',c:0,t:'multi',max:2,q:'운동을 시작하게 된 가장 큰 이유는 무엇이었나요?',h:'최대 2개까지',o:START},
{id:'s2',c:0,t:'single',q:'첫 수업 직전, 마음이 어땠나요?',o:['기대 반 걱정 반','걱정이 컸어요','별 생각 없었어요','기대가 컸어요']},
{id:'s3',c:0,t:'text',q:'처음에 기대했던 내 모습은 어땠나요?',h:'한 줄이면 충분해요'},
{id:'s4',c:0,t:'scale',q:'그때의 그 이유가 지금도 나에게 맞나요?'},
{id:'s5',c:1,t:'multi',max:99,q:'몸에서 달라진 점이 있다면요?',h:'해당되는 건 모두',o:['힘이 붙었어요','숨이 덜 차요','자세가 나아졌어요','잠을 더 잘 자요','통증이 줄었어요','통증이 아직 있어요','별 차이 없어요']},
{id:'s6',c:1,t:'text',q:'가장 와닿았던 변화의 장면 하나를 적어 주세요.'},
{id:'s7',c:1,t:'text',q:'일상에서 달라진 점이 있나요?',h:'없으면 비워 두세요'},
{id:'s8',c:1,t:'single',q:'수업 중 가장 기억에 남는 순간은 어느 쪽에 가까웠나요?',o:SCENES},
{id:'h1',c:2,t:'single',q:'지난 2주, 수업 말고 "나를 위해 일부러" 몸을 움직인 날이 며칠 있었나요?',h:'일, 출퇴근, 집안일처럼 해야 해서 움직인 날은 빼 주세요. 운동하려는 마음으로 따로 시간을 낸 날만 세면 돼요. 짧은 산책도 괜찮아요.',o:['0일','1~2일','3~4일','5일 이상']},
{id:'h2',c:2,t:'multi',max:99,q:'그렇게 일부러 시간을 낸 날, 어떤 걸 하셨나요?',h:'해당되는 건 모두',o:['걷기','계단 이용','스트레칭','집에서 맨몸운동','헬스장에서 혼자','운동 안 했어요']},
{id:'h3',c:2,t:'multi',max:2,q:'이어가기 어려웠다면 가장 큰 이유는요?',h:'최대 2개까지',o:['시간이 없어서','몸이 아파서','혼자 하면 재미가 없어서','뭘 해야 할지 몰라서','피곤해서','어려움 없었어요']},
{id:'h4',c:2,t:'single',q:'수업에서 이야기한 식습관 중 지켜 보려는 게 있나요?',o:['있어요','생각은 해봤는데 아직이에요','생각해본 적 없어요']},
{id:'h5',c:2,t:'scale',q:'지난 2주 동안 그게 얼마나 이어졌나요?',cond:function(a){return a.h4===0},L:['거의 못 했어요','가끔','반반','대체로','거의 매일']},
{id:'h6',c:2,t:'multi',max:2,q:'식습관이 흔들리는 순간은 주로 언제인가요?',h:'최대 2개까지',o:['모임·회식','스트레스 받을 때','늦은 밤','바쁜 날','주말','흔들린 적 없어요']},
{id:'h7',c:2,t:'text',q:'"이건 잘했다" 싶은 식사가 있었다면 한 줄만 적어 주세요.'},
{id:'h8',c:2,t:'text',q:'수업 없는 날에도 나를 위해 해 보고 싶은 게 하나 있다면, 무엇인가요?',h:'아주 작은 것도 좋아요. 예: 아침에 10분 걷기, 자기 전 스트레칭. 지금 하고 있는 것이어도, 아직 못 했지만 해 보고 싶은 것이어도 괜찮아요. 없으면 비워 두세요.'},
{id:'m1',c:3,t:'single',q:'지금 나와 가장 가까운 문장은?',o:['아직 운동이 낯설고 이것저것 둘러보는 중이에요','궁금해서 해보는 중이에요','운동하다가 시간 가는 줄 모르던 적이 생겼어요','운동이 일상에 자리 잡았어요','더 깊이 해보고 싶어요']}
];
[['c0',CS[0]],['u0',US[0]],['c1',CS[1]],['u1',US[1]],['c2',CS[2]],['u2',US[2]],['c3',CS[3]],['u3',US[3]]].forEach(function(m){Q.push({id:m[0],c:3,t:'scale',q:'"'+m[1]+'"'})});
Q.push({id:'t1',c:4,t:'move',max:2,q:'제일 즐거웠던 동작을 몸으로 표현한다면?',h:'최대 2개까지. 회원이 말하거나 몸짓으로 보여 주면 트레이너가 그대로 받아 적어요.',o:EX});
Q.push({id:'t2',c:4,t:'multi',max:1,q:'별로였던 운동이 있다면?',o:EX.concat(['딱히 없어요'])});
Q.push({id:'t3',c:4,t:'single',q:'운동하다가 시간 가는 줄 몰랐던 적이 있나요?',o:['한 번도 없어요','한두 번','자주','거의 매번']});
Q.push({id:'t4',c:4,t:'single',q:'요즘 수업의 난이도는 어떻게 느껴지나요?',o:['너무 쉬웠어요','딱 맞았어요','조금 어려웠어요','너무 어려웠어요']});
Q.push({id:'t5',c:4,t:'grid',cond:function(a){return roster(a).length>0},q:'최근 수업에서 한 운동 중, 혼자서도 해낼 수 있을 것 같은 건 무엇이고 아직 도움이 필요한 건 무엇인가요?',h:'운동마다 지금 마음에 가까운 걸 골라 주세요. 못 하는 게 있어도 괜찮아요.',rows:function(a){return roster(a)},L:['아직 어려워요','도움이 있으면 해요','혼자 할 수 있어요']});
Q.push({id:'t5a',c:4,t:'multi',max:2,cond:function(a){return grp(a,true).length>0},sub:function(a){return '혼자 할 수 있다고 고른 운동: '+grp(a,true).join(', ')},q:'혼자서도 할 수 있겠다고 느끼는 건, 무엇 덕분인가요?',h:'최대 2개까지',o:AO.map(function(x){return x[0]})});
Q.push({id:'t5b',c:4,t:'multi',max:2,cond:function(a){return grp(a,false).length>0},sub:function(a){return '도움이 필요하다고 고른 운동: '+grp(a,false).join(', ')},q:'혼자 하기에는 무엇이 가장 아쉬운가요?',h:'최대 2개까지. 선생님이 어떻게 도우면 좋을지 알려 주는 질문이에요.',o:HO.map(function(x){return x[0]})});
Q.push({id:'t6',c:4,t:'multi',max:2,q:'혼자 해보고 싶거나 더 배우고 싶은 운동은?',h:'최대 2개까지',o:EX.concat(['아직 없어요'])});
Q.push({id:'t7',c:4,t:'text',q:'운동하면서 "나는 이런 걸 좋아하는 사람이구나" 하고 새로 알게 된 게 있나요?',h:'운동 이야기로만 적어 주세요(식단은 앞에서 했어요). 좋아하는 운동 종류, 운동하는 방식(혼자·함께, 조용히·활기차게), 운동하며 느끼고 싶은 기분이나 몸의 변화, 어느 것이든 괜찮아요. 예: "땀 흘린 뒤 개운한 느낌이 좋더라", "숫자가 오르면 신나더라". 없으면 비워 두세요.'});
Q.push({id:'f1',c:5,t:'single',q:'3개월 뒤 내 모습에 가장 가까운 건?',o:['계단과 걷기가 훨씬 편한 모습','내 몸을 느끼며 운동을 즐기는 모습','숫자와 기록이 쌓인 모습','거울 속 모습이 달라진 모습','잘 모르겠어요']});
Q.push({id:'f2',c:5,t:'single',q:'수업이 없는 날에도 운동을 잊지 않게 해 주는 게 있나요?',h:'예: 알림, 앱, 같이 하는 사람, 눈에 띄는 곳에 둔 운동 도구처럼 작은 것도 좋아요.',o:['있어요','아직 없어요']});
Q.push({id:'f2a',c:5,t:'text',cond:function(a){return a.f2===0},q:'어떤 게 도움이 되고 있나요?',h:'예: "수업 전날 선생님 문자", "운동 가방을 현관에 두기", "걸음 수 앱", "같이 하는 친구"'});
Q.push({id:'f2b',c:5,t:'multi',max:2,cond:function(a){return a.f2===1},q:'있으면 도움이 될 것 같은 걸 골라 보세요.',h:'최대 2개까지. 정답은 없고, 선생님이 준비해 드릴 수 있는 것도 있어요.',o:FO});
Q.push({id:'f3',c:5,t:'multi',max:2,q:'선생님이 어떻게 해 주면 더 해보고 싶어질까요?',h:'최대 2개까지',o:['설명을 더 자세히','말은 줄이고 지켜봐 주기','잘한 점 많이 응원','운동 말고 일상 이야기','목표 숫자를 같이 정하기','다양한 운동 해보기']});
Q.push({id:'f4',c:5,t:'text',q:'다음 수업 때까지 "이것만은 해 보겠다" 하는 작은 일 하나를 적어 주세요.',h:'크게 잡지 않아도 돼요. "할 수 있을 것 같은 정도"가 딱 좋아요. 예: "엘리베이터 대신 계단 오르기", "자기 전 스트레칭 5분", "점심에 국물 남기기". 아직 모르겠으면 비워 두세요. 선생님과 같이 정해도 좋아요.'});

function active(a){return Q.filter(function(q){return !q.cond||q.cond(a)})}
function isEmpty(v){return v==null||(typeof v==='string'&&!v.trim())||(Array.isArray(v)&&!v.length)||(typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length)}
/* 저장·판정용 정리: 지금 보이는 문항의 답만 남기고, 빈 답은 지워요(미응답). 해당 없음으로 바꾸지 않아요. */
function prune(a){
  var keep={rc:1,t1w:1};active(a).forEach(function(q){keep[q.id]=1});
  var o={};
  Object.keys(a).forEach(function(k){
    if(!keep[k])return;var v=a[k];
    if(typeof v==='string')v=v.trim();
    if(k==='t1w'){v=(v||[]).map(function(x){return(x||'').trim()});if(!v.some(Boolean))return}
    if(!isEmpty(v))o[k]=v});
  if(!o.t1)delete o.t1w;
  return o}

function sum(a,p){var t=0;for(var i=0;i<4;i++){var v=a[p+i];t+=(v==null?0:v)}return t}
function level(x){return x>=C.level.high?'높은':x>=C.level.mid?'보통':'낮은'}
function analyze(a){
  var R={};R.chg=sum(a,'c');R.sus=sum(a,'u');R.net=R.chg-R.sus;
  R.D=[a.c0||0,a.c1||0,a.c2||0,a.c3||0];
  R.own=a.h1==null?0:a.h1;R.flow=a.t3==null?0:a.t3;
  var g=a.t5||{},k=Object.keys(g),tt=0;k.forEach(function(x){tt+=g[x]});
  R.conf=k.length?tt/k.length*C.confMult:0;
  R.alone=grp(a,true);R.help=grp(a,false);
  R.hT=(a.t5b||[]).map(function(i){return HO[i][1]});
  R.diet=a.h4;R.dl=a.h5;
  var n=R.net,T=C.talk,S=C.stage;
  R.talkKey=n<=T.keepMax?'keep':(n<=T.ambiMax?'ambi':((n>=T.actNet&&R.own>=T.actOwn)?'act':'chg'));
  R.talk=C.talkNames[R.talkKey];
  var st;
  if(n<=S.s1Max)st=1;else if(n<=S.s2Max)st=2;
  else if(R.flow>=S.flowMin&&R.conf>=S.confMin){st=R.own>=S.ownMin?((n>=S.s5.net&&R.flow>=S.s5.flow&&R.own>=S.s5.own)?5:4):3}
  else st=3;
  R.est=st;R.self=a.m1==null?null:a.m1+1;R.gap=R.self==null?null:R.self-st;
  var bal=C.T1.balance[a.t4==null?C.T1.balDefault:a.t4];
  R.T1=Math.round(100*(C.T1.wFlow*R.flow/3+C.T1.wBal*bal));
  var tw=(a.t1w||[]).filter(function(x){return(x||'').trim()}).length,n1=tw||(a.t1||[]).length,t6=(a.t6||[]).filter(function(x){return x!==10}).length;
  R.T2=Math.round(100*Math.min(1,C.T2.perItem*n1+((a.t7||'').length>=C.T2.t7MinLen?C.T2.t7W:0)+(t6?C.T2.t6W:0)));
  R.T3=Math.round(100*(C.T3.wConf*R.conf/3+C.T3.wOwn*R.own/3));
  var axes=[['flow','몰입',R.T1],['taste','취향',R.T2],['alone','혼자 해낼 힘',R.T3]],low=axes[0];
  axes.forEach(function(x){if(x[2]<low[2])low=x});
  R.low=low;R.weak=low[2]>=C.level.high?null:low[0];
  var cur=(a.s8!=null&&SCT[a.s8])||(a.f1!=null&&F1T[a.f1])||null;
  var st0=(a.s1||[]).map(function(x){return STYPE[x]});
  R.startT=st0.filter(function(v,i){return st0.indexOf(v)==i});R.curT=cur;
  R.same=!!(cur&&R.startT.indexOf(cur)>=0);
  R.safe=(a.s5||[]).indexOf(5)>=0&&((a.h3||[]).indexOf(1)>=0||R.hT.indexOf('safe')>=0);
  return R}
/* 목록용 요약 (answers 를 읽지 않고 이것만 읽어요) */
function summary(a,R){
  return {est:R.est,est_name:C.stageNames[R.est-1],self:R.self,gap:R.gap,talk:R.talkKey,talk_name:R.talk,
    chg:R.chg,sus:R.sus,net:R.net,own:R.own,flow:R.flow,conf:Math.round(R.conf*100)/100,
    T1:R.T1,T2:R.T2,T3:R.T3,weak:R.weak,safe:R.safe,start_types:R.startT,cur_type:R.curT,same:R.same,
    line:R.est+'단계 · '+R.talk}}

function pick(a,id){var q=Q.filter(function(z){return z.id==id})[0],v=a[id];if(v==null)return '';var o=q.o||q.L||SCL;return Array.isArray(v)?v.map(function(x){return o[x]}).join(', '):o[v]}
function quote(a,id){var v=(a[id]||'').trim();return v?'<div class="ptw-quote">“'+esc(v)+'”</div>':''}

/* ---------- 회원 리포트: 점수·등급·내부 용어 없음. 회원이 한 말을 그대로 모아요 ---------- */
function reportHTML(a,R){
  var h='<div class="ptw-card"><h2>나의 길 돌아보기</h2><div class="ptw-sub">점수나 등급은 없어요. 내가 한 말을 그대로 모았어요.</div></div>';
  h+='<div class="ptw-card"><h3>처음 마음</h3>'+(a.s1&&a.s1.length?'<div>시작한 이유: '+esc(pick(a,'s1'))+'</div>':'')+quote(a,'s3')+(a.s4!=null?'<div class="ptw-sub">그 이유는 지금도 '+(a.s4>=3?'나에게 맞아요':a.s4==2?'반쯤 맞아요':'조금 달라졌어요')+'.</div>':'')+'</div>';
  var mid=quote(a,'s6')+quote(a,'s7');
  h+='<div class="ptw-card"><h3>여기까지 온 길</h3>'+(a.s5&&a.s5.length?'<div>몸에서: '+esc(pick(a,'s5'))+'</div>':'')+(mid||'<div class="ptw-sub">적어 주신 장면은 없어요. 괜찮아요.</div>')+'</div>';
  var ow=['수업 밖에서 나를 위해 일부러 움직인 날은 아직 없었어요.','수업 밖에서도 나를 위해 가끔 움직이고 있어요.','수업 밖에서도 나를 위해 꾸준히 움직이고 있어요.','수업 밖에서도 나를 위해 거의 매일 움직이고 있어요.'][R.own];
  var dt='';if(R.diet===0)dt=R.dl>=C.dietOkMin?'식습관도 대체로 이어지고 있어요.':'식습관은 아직 흔들리는 날이 많아요. 흔들리는 순간을 아는 것만으로도 시작이에요.';else if(R.diet===1)dt='식습관은 마음이 생길 때 같이 이야기해요.';else if(R.diet===2)dt='식습관은 원할 때만 이야기해도 괜찮아요.';
  h+='<div class="ptw-card"><h3>수업 사이의 시간</h3><div>'+ow+'</div>'+(dt?'<div>'+dt+'</div>':'')+quote(a,'h7')+'</div>';
  var w=(a.t1w||[]).filter(function(x){return(x||'').trim()});
  h+='<div class="ptw-card"><h3>내가 끌리는 것</h3>'+(w.length?'<div>즐거웠던 동작</div>'+w.map(function(x){return '<div class="ptw-quote">“'+esc(x.trim())+'”</div>'}).join(''):(a.t1&&a.t1.length?'<div>즐거웠던 운동: '+esc(pick(a,'t1'))+'</div>':''))+quote(a,'t7')+(R.alone.length?'<div>혼자서도 할 수 있는 운동: '+esc(R.alone.join(', '))+'</div>':'')+(R.help.length?'<div>함께하면 더 좋은 운동: '+esc(R.help.join(', '))+'</div>':'')+'</div>';
  var nx=(a.f4||'').trim()||(a.h8||'').trim();
  h+='<div class="ptw-card"><h3>다음 한 걸음</h3>'+(nx?'<div class="ptw-quote">“'+esc(nx)+'”</div>':'<div class="ptw-sub">아직 정하지 않았어요. 다음 수업에서 같이 골라 봐요.</div>')+'</div>';
  return h}

/* ---------- 트레이너 카드 ---------- */
function cards(a,R){
  var K=C.cards,out=[];
  function add(c,why,todo,say,chk){out.push({tag:c.tag,title:c.title,why:why,todo:todo,say:say,chk:chk})}
  var tw=(a.t1w||[]).map(function(x){return(x||'').trim()}).filter(Boolean);
  if(R.safe)add(K.safe,K.safe.why,K.safe.todo,K.safe.say,K.safe.chk);
  var tN=['한 번도 없음','한두 번','자주','거의 매번'][R.flow],dN=a.t4==null?'':['너무 쉬웠다','딱 맞았다','조금 어려웠다','너무 어려웠다'][a.t4];
  if(R.weak==='flow'){
    add(K.flow,'시간 가는 줄 몰랐던 적: '+tN+(dN?' · 난이도 체감: '+dN:''),(a.t4===0?K.flow.up:a.t4>=2?K.flow.down:'')+(tw.length?fmt(K.flow.fav,tw[0]):K.flow.nofav),K.flow.say,K.flow.chk)}
  else if(R.weak==='taste'){
    add(K.taste,tw.length?K.taste.whyNoNew:K.taste.whyNoMove,K.taste.todo,K.taste.say,K.taste.chk)}
  else if(R.weak==='alone'){
    var hh=R.hT.filter(function(x,i){return R.hT.indexOf(x)==i}).slice(0,2).map(function(x){return C.help[x]}).join(' / ');
    add(K.alone,'혼자 할 수 있는 운동 '+R.alone.length+'개, 도움이 필요한 운동 '+R.help.length+'개'+(R.help.length?' ('+R.help.join(', ')+')':'')+'.',(hh?hh+'. ':'')+K.alone.todo,K.alone.say,K.alone.chk)}
  var uI=0,cI=0;for(var k=0;k<4;k++){if((a['u'+k]||0)>(a['u'+uI]||0))uI=k;if((a['c'+k]||0)>(a['c'+cI]||0))cI=k}
  var f4=(a.f4||'').trim();
  if(R.talkKey==='keep')add(K.keep,'가장 동의한 유지 문장: “'+US[uI]+'”',K.keep.todo,K.keep.say,K.keep.chk);
  else if(R.talkKey==='ambi')add(K.ambi,'변화 '+R.chg+' / 유지 '+R.sus+'로 비슷해요.',K.ambi.todo,K.ambi.say,K.ambi.chk);
  else if(R.talkKey==='chg')add(K.chg,'가장 동의한 변화 문장: “'+CS[cI]+'”',fmt(K.chg.todo,f4?' “'+f4+'”':''),K.chg.say,K.chg.chk);
  else add(K.act,K.act.why,K.act.todo,K.act.say,K.act.chk);
  var ownN=['0일','1~2일','3~4일','5일 이상'][R.own],h8=(a.h8||'').trim(),pr=h8||f4;
  var f2t=a.f2===0?(a.f2a?'이미 쓰는 것 “'+a.f2a.trim()+'”':''):a.f2===1?(a.f2b||[]).map(function(i){return FO[i]}).join(' · '):'';
  var dTxt=R.diet===0?(R.dl>=C.dietOkMin?K.diet.ok:K.diet.shaky):R.diet===2?K.diet.none:'';
  if(R.own<=1||(R.diet===0&&R.dl<=2))add(K.bridge,'수업 밖에서 나를 위해 움직인 날: '+ownN+(pr?' · 회원이 쓴 것: “'+pr+'”':''),(pr?fmt(K.bridge.pick,pr):K.bridge.nopick)+(f2t?fmt(K.bridge.aid,f2t):'')+dTxt,K.bridge.say,K.bridge.chk);
  else add(K.run,'수업 밖에서 나를 위해 움직인 날: '+ownN,K.run.todo+dTxt,K.run.say,K.run.chk);
  if(R.gap!=null&&R.gap!==0){var g=R.gap>0?K.gapHi:K.gapLo,sn=C.stageNames[R.self-1];
    add(g,'본인 선택 “'+sn+'”, 계산 '+C.stageNames[R.est-1]+'.',g.todo,fmt(K.gapSay,sn),K.gapChk)}
  var sg=(a.f3||[]).map(function(i){return C.style[i]}),rs=(a.t1||[]).map(function(i){return EX[i]});
  if(sg.length)add(K.way,'회원이 고른 것: '+sg.join(' / '),K.way.todo+(rs.length?' 로스터 우선: '+rs.join(', ')+'.':''),K.way.say,K.way.chk);
  if(R.curT)add(K.type,'시작할 때 '+(R.startT.map(function(x){return C.typeNames[x]}).join('·')||'-')+' → 지금 '+C.typeNames[R.curT],R.same?K.type.same:K.type.diff,K.type.say,K.type.chk);
  return out}
function headline(R){
  var T=C.talkDesc[R.talkKey];
  return '이 회원은 지금 <b>'+T+'</b>이고, 수업 중 몰입은 <b>'+level(R.T1)+'</b> 수준이에요. 스스로 느끼는 기술(혼자 해낼 힘)은 <b>'+level(R.T3)+'</b> 수준, 좋아하는 것의 구체성은 <b>'+level(R.T2)+'</b> 수준이에요. '+
    (R.weak?'세 가지 중 상대적으로 <b>'+R.low[1]+'</b>이 부족해서, <b>'+C.weakAct[R.weak]+'</b>가 필요해 보여요.':'세 가지 모두 높아서 뚜렷하게 부족한 부분은 없어요. <b>지금 흐름을 인정하고 한 단계 넓히는 대화</b>가 필요해 보여요.')}
function bar(v){return '<div class="ptw-bar"><i style="width:'+v+'%"></i></div>'}
function trainerHTML(a,R){
  var list=cards(a,R),SN=C.stageNames;
  var h='<div class="ptw-card"><h2>한 줄 진단</h2><div>'+headline(R)+'</div><div class="ptw-sub" style="margin-top:6px">계산 단계 '+R.est+'단계('+SN[R.est-1]+')'+(R.self!=null?' · 본인이 고른 단계 '+R.self+'단계('+SN[R.self-1]+')':'')+' · 기준은 검증 전이에요.</div></div>';
  list.forEach(function(c,i){h+='<div class="ptw-card"><span class="ptw-tag">'+(i+1)+' · '+esc(c.tag)+'</span><h2 style="margin-top:6px">'+esc(c.title)+'</h2><div class="ptw-sub">근거 · '+esc(c.why)+'</div><div style="margin-top:6px"><b>할 일</b> · '+esc(c.todo)+'</div><div class="ptw-quote">'+esc(c.say)+'</div><div class="ptw-sub">확인 · '+esc(c.chk)+'</div></div>'});
  var dn=['바람','자신','이유','필요'];
  h+='<details class="ptw-card"><summary>점수 자세히 보기</summary><div class="ptw-sub">변화 '+R.chg+' / 유지 '+R.sus+' / 차이 '+R.net+'</div>';
  R.D.forEach(function(v,i){h+='<div class="ptw-g"><span>'+dn[i]+'</span><span class="ptw-sub">'+v+'/4</span></div>'+bar(v*25)});
  h+='<div class="ptw-g"><span>몰입</span><span>'+R.T1+'</span></div>'+bar(R.T1)+'<div class="ptw-g"><span>취향 구체성</span><span>'+R.T2+'</span></div>'+bar(R.T2)+'<div class="ptw-g"><span>혼자 해낼 힘</span><span>'+R.T3+'</span></div>'+bar(R.T3)+'</details>';
  return h}
function logicHTML(a,R){
  return '<div class="ptw-card"><h3>이번 입력값 (규칙 버전 '+esc(C.version)+')</h3><table class="ptw-t"><tr><td>변화합</td><td>'+R.chg+'</td></tr><tr><td>유지합</td><td>'+R.sus+'</td></tr><tr><td>차이</td><td>'+R.net+'</td></tr><tr><td>수업 밖 운동 단계(0~3)</td><td>'+R.own+'</td></tr><tr><td>몰입 빈도(0~3)</td><td>'+R.flow+'</td></tr><tr><td>혼자 자신 평균(0~3)</td><td>'+R.conf.toFixed(2)+'</td></tr><tr><td>식습관 이어짐</td><td>'+(R.diet===0?(R.dl==null?'-':R.dl+'/4'):R.diet==null?'-':'약속 없음')+'</td></tr><tr><td>계산 단계 · 대화 상태</td><td>'+R.est+'단계 · '+R.talk+'</td></tr><tr><td>몰입 · 취향 · 혼자 해낼 힘</td><td>'+R.T1+' · '+R.T2+' · '+R.T3+'</td></tr></table></div>'+
   '<div class="ptw-card"><h3>저장 값 · 요약</h3><pre class="ptw-pre">'+esc(JSON.stringify(summary(a,R),null,1))+'</pre><h3>저장 값 · 답</h3><pre class="ptw-pre">'+esc(JSON.stringify(a))+'</pre></div>'}

var CSS='.ptw-card{background:#fff;border:1px solid #ece4d8;border-radius:14px;padding:14px;margin:10px 0;color:#2f2a25;line-height:1.6;font-size:15px}.ptw-card h2{font-size:17px;margin:0 0 6px}.ptw-card h3{font-size:14px;color:#a3772b;margin:0 0 6px}.ptw-sub{color:#8a8075;font-size:13px}.ptw-quote{border-left:3px solid #e8b96a;padding:2px 10px;margin:6px 0}.ptw-tag{display:inline-block;font-size:11px;border:1px solid #ece4d8;border-radius:20px;padding:1px 8px;color:#8a8075}.ptw-bar{height:8px;background:#f1ebe2;border-radius:6px;overflow:hidden}.ptw-bar i{display:block;height:100%;background:#2b2520}.ptw-g{display:grid;grid-template-columns:1fr auto;gap:6px 8px;margin-top:8px}.ptw-t{width:100%;border-collapse:collapse;font-size:13px}.ptw-t td{border-bottom:1px solid #ece4d8;padding:6px 4px}.ptw-pre{white-space:pre-wrap;font-size:11px;color:#8a8075;margin:0 0 10px;word-break:break-all}.ptw-card summary{cursor:pointer;font-weight:700}';
window.PTW={CH:CH,Q:Q,EX:EX,active:active,prune:prune,analyze:analyze,summary:summary,reportHTML:reportHTML,trainerHTML:trainerHTML,logicHTML:logicHTML,cards:cards,CSS:CSS,esc:esc,SCL:SCL,grp:grp,pick:pick};
})();
