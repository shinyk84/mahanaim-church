// Numeric IDs are permanent: never reorder or remove an existing reference.
const books={GEN:'창세기',EXO:'출애굽기',ROM:'로마서',JOH:'요한복음',EPH:'에베소서','1CO':'고린도전서',MAT:'마태복음',ACT:'사도행전',LUK:'누가복음',HEB:'히브리서',ISA:'이사야',COL:'골로새서','1JO':'요한일서',PRO:'잠언',REV:'요한계시록',MAR:'마가복음',PHI:'빌립보서',JER:'예레미야'};
const existing=[['GEN',1,27],['GEN',1,28],['GEN',2,7],['GEN',3,1,6],['ROM',3,23],['JOH',8,44],['ROM',5,8],['JOH',1,12],['JOH',14,6],['PHI',3,20]];
const key=(b,c,v,end=v)=>`${b}:${c}:${v}:${end}`;
const index=new Map(existing.map((r,i)=>[key(...r),i]));
export const EXTRA_NODES=[];
function verse(book,ch,v,end=v,theme=''){
 const k=key(book,ch,v,end);if(index.has(k))return index.get(k);
 const id=10+EXTRA_NODES.length;index.set(k,id);
 EXTRA_NODES.push({id:k,chapter:-1,book,ch,v,...(end!==v?{v2:end}:{}),name:theme,theme,ref:`${books[book]} ${ch}:${v}${end!==v?'–'+end:''}`});return id;
}
const v=(b,c,n,end=n,theme='')=>verse(b,c,n,end,theme);
const group=(title,ids)=>({title,ids});
const set2=[
 group('마귀의 자녀 신분',[v('JOH',8,44),v('EPH',2,1,1,'영적으로 죽은 상태')]),
 group('우상숭배',[v('1CO',10,20,20,'우상숭배'),v('EPH',2,2,2,'우상숭배')]),
 group('마음과 정신 문제',[v('MAT',11,28,28,'마음과 정신 문제'),v('EPH',2,3,3,'마음과 정신 문제')]),
 group('육신과 질병 문제',[v('ACT',8,4,8,'육신과 질병 문제')]),
 group('내세 문제',[v('LUK',16,19,31,'죽음과 심판'),v('HEB',9,27,27,'죽음과 심판')]),
 group('후대 문제',[v('EXO',20,4,5,'후대 문제')]),
 group('인간의 방법',[v('ACT',4,12,12,'종교'),v('ISA',64,6,6,'선행'),v('COL',2,8,8,'철학')])
];
const set3=[
 group('유일한 해결책 · 예수 그리스도',[v('ROM',5,8)]),
 group('참 선지자',[v('GEN',3,1,6),v('JOH',14,6)]),
 group('참 제사장',[v('ROM',3,23),v('ROM',8,2,2,'참 제사장')]),
 group('참 왕',[v('JOH',8,44),v('1JO',3,8,8,'참 왕')]),
 group('약속',[v('GEN',3,15,15,'그리스도의 약속'),v('EXO',3,18,18,'그리스도의 약속'),v('ISA',7,14,14,'그리스도의 약속')]),
 group('성취',[v('MAT',1,21,23,'그리스도의 성취'),v('MAT',16,16,16,'그리스도의 성취'),v('JOH',19,30,30,'그리스도의 성취')]),
 group('믿음과 영접',[v('JOH',1,12),v('ROM',10,9,10,'믿음과 영접'),v('REV',3,20,20,'믿음과 영접'),v('PRO',27,1,1,'믿음과 영접')]),
 group('은혜와 구원',[v('EPH',2,8,9,'은혜와 구원'),v('JOH',5,24,24,'은혜와 구원'),v('COL',1,13,13,'은혜와 구원')]),
 group('하나님 자녀',[v('JOH',1,12)]),
 group('성령 내주와 인도',[v('1CO',3,16,16,'성령 내주와 인도'),v('JOH',14,26,27,'성령 내주와 인도')]),
 group('성령 역사와 기도 응답',[v('JOH',14,13,14,'기도 응답'),v('JOH',16,24,24,'기도 응답')]),
 group('흑암 세력을 꺾는 권세',[v('MAR',3,13,15,'흑암 세력을 꺾는 권세'),v('LUK',10,19,19,'흑암 세력을 꺾는 권세'),v('MAT',12,28,29,'흑암 세력을 꺾는 권세')]),
 group('천사의 도움',[v('HEB',1,14,14,'천사의 도움'),v('REV',8,3,5,'천사의 도움')]),
 group('천국 시민',[v('PHI',3,20),v('JOH',5,24)]),
 group('세계복음화',[v('MAT',28,16,20,'세계복음화'),v('ACT',1,8,8,'세계복음화')])
];
const set4=[
 group('구원의 확신',[v('1JO',5,10,13,'구원의 확신')]),
 group('기도 응답의 확신',[v('JER',33,1,3,'기도 응답의 확신')]),
 group('인도의 확신',[v('PRO',3,5,6,'인도의 확신')]),
 group('사죄의 확신',[v('1JO',1,9,9,'사죄의 확신')]),
 group('승리의 확신',[v('1CO',10,13,13,'승리의 확신')]),
 group('결론',[v('MAT',28,16,20),v('MAR',16,17,18,'그리스도의 증인'),v('LUK',24,25,27,'그리스도의 증인'),v('JOH',21,15,17,'그리스도의 증인'),v('ACT',1,8)])
];
const makeSet=(id,label,title,groups)=>({id,label,title,groups,ids:[...new Set(groups.flatMap(g=>g.ids))]});
export const SETS=[
 makeSet('first','1세트','원래 인간 · 인간의 근본 문제',[group('원래 인간',[0,1,2]),group('인간의 근본 문제',[3,4,5])]),
 makeSet('problems','2세트','인간의 6가지 문제 · 인간의 방법',set2),
 makeSet('christ','3세트','유일한 해결책 · 예수 그리스도',set3.slice(0,8)),
 makeSet('blessings','4세트','하나님 자녀의 7가지 축복',set3.slice(8)),
 makeSet('assurance','5세트','5가지 확신 · 결론',set4)
];
export const CARD_COUNT=10+EXTRA_NODES.length;
