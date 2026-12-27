import assert from 'node:assert';
import '../routine-core.js';
const C = globalThis.WLP_RTC;

const list = [{ name: '스미스 머신 숄더 프레스' }, { name: '숄더 프레스 머신' }, { name: '랫풀다운' }, { name: '덤벨 컬' }];
const find = q => C.search(list, q, e => e.name, () => 0).map(e => e.name);
assert.deepStrictEqual(find('머신 숄더'), ['숄더 프레스 머신', '스미스 머신 숄더 프레스']);
assert.deepStrictEqual(find('머신숄더'), find('머신 숄더'));
assert.deepStrictEqual(find('렛풀'), ['랫풀다운']);
assert.deepStrictEqual(find('렛'), ['랫풀다운']);
assert.deepStrictEqual(find('덤밸 컬'), ['덤벨 컬']);
assert.deepStrictEqual(find('없는운동'), []);

assert.strictEqual(C.cueCat('chest', '벤치프레스'), 'push');
assert.strictEqual(C.cueCat('back', '랫풀다운'), 'pull');
assert.strictEqual(C.cueCat('back', '데드리프트'), 'leg');
assert.strictEqual(C.cueCat('arm', '덤벨 컬'), 'pull');
assert.strictEqual(C.cueCat('arm', '케이블 푸시다운'), 'push');
assert.strictEqual(C.cueCat('core', '플랭크'), 'etc');

const lib = C.fix(null);
'abcdefg'.split('').forEach(t => C.add(lib, 'hw', null, t));
assert.deepStrictEqual(lib.hw, ['g', 'f', 'e', 'd', 'c', 'b']);
C.add(lib, 'hw', null, 'e'); assert.strictEqual(lib.hw[0], 'e'); assert.strictEqual(lib.hw.length, 6);
C.remove(lib, 'hw', null, 'e'); assert.strictEqual(lib.hw.length, 5);
const s = C.seed([{ cat: 'push', t: 'cue', text: '새것' }, { cat: 'push', t: 'cue', text: '옛것' }, { t: 'res', text: '40kg' }]);
assert.deepStrictEqual(s.cue.push, ['새것', '옛것']); assert.deepStrictEqual(s.ch, ['40kg']);
assert.deepStrictEqual(C.dose('3세트 15회'), { sets: 3, reps: 15 });
console.log('routine-core 통과');
