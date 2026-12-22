/* No browser or live data needed: run node tools/test_v141_core.js */
const assert = require('assert');
const FD = require('../src/v14core.js').FDV14;
const sample = {kids:[{id:'demo',points:20,routines:[{id:'a',time:'07:30',title:'세수',min:10,doneOn:'2026-12-22'},{id:'b',time:'16:00',title:'숙제',min:20},{id:'c',time:'19:30',title:'독서',min:15}]}],settings:{scheduleMode:'auto'},family:{memo:'sample'},supplies:{demo:[{id:'s',label:'준비물',tue:'연필'}]}};
FD.upgradeState(sample);
const k=sample.kids[0];
assert.strictEqual(k.points,20);
assert.strictEqual(sample.family.memo,'sample');
assert.strictEqual(sample.supplies.demo[0].tue,'연필');
assert.deepStrictEqual(FD.synthesize(k,'2026-12-22','auto').items.map(x=>x.source),['morning','day','evening']);
assert.strictEqual(FD.synthesize(k,'2026-12-22','auto').items[0].done,true);
assert.strictEqual(FD.synthesize(k,'2026-12-23','auto').items[0].done,false);
k.plan.days.wed=[FD.newSourceItem({id:'wed',time:'15:00',title:'수영',min:30})];
assert.deepStrictEqual(FD.synthesize(k,'2026-12-23','auto').items.map(x=>x.id),['a','wed','c']);
assert.deepStrictEqual(FD.synthesize(k,'2026-12-22','auto').items.map(x=>x.id),['a','b','c']);
assert.strictEqual(FD.resolveMode('2026-12-26','auto').mode,'weekend');
for (const [hour,min,angle] of [[0,0,0],[6,0,180],[12,0,0],[18,0,180],[18,52,206]]) {
 const svg=FD.dialSVG(k,FD.synthesize(k,'2026-12-22','auto').items,new Date(2026,11,22,hour,min));
 assert(svg.includes('rotate('+angle.toFixed(2)+' 120 120)'));
 assert.strictEqual((svg.match(/class="dial-minnum"/g)||[]).length,12);
 assert.strictEqual((svg.match(/data-hr="/g)||[]).length,12);
 assert.strictEqual((svg.match(/data-min="/g)||[]).length,60);
 assert(svg.includes('>00</text>'));
 assert.deepStrictEqual([...svg.matchAll(/data-hr="(\d+)"[^>]*>(\d+)<\/text>/g)].map(x=>+x[2]),[12,1,2,3,4,5,6,7,8,9,10,11]);
 assert.strictEqual((svg.match(/class="dial-slice"/g)||[]).length,3);
}
const bak=JSON.parse(JSON.stringify(sample)); FD.upgradeState(sample);
assert.strictEqual(sample.kids[0].points,bak.kids[0].points);
assert.deepStrictEqual(sample.kids[0].completionsByDate,bak.kids[0].completionsByDate);
console.log('PASS V1.4.1 시계 각도·숫자·요일 합성·완료 이력·포인트·준비물 유지');
