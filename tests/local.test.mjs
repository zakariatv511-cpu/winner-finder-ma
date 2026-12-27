import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {backup} from '../backup.mjs';
import {due} from '../local-run.mjs';
test('Windows launcher catches up after 06 UTC once per day across New Year',()=>{
 assert.equal(due(new Date('2027-01-01T05:59Z'),'2026-12-31'),false);
 assert.equal(due(new Date('2027-01-01T06:00Z'),'2026-12-31'),true);
 assert.equal(due(new Date('2027-01-01T11:00Z'),'2027-01-01'),false);
});
test('offline copy preserves the original and rejects missing data',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'winner-test-'));
 await assert.rejects(backup(dir));
 const db=join(dir,'db');
 await mkdir(join(db,'base'),{recursive:true});
 await writeFile(join(db,'PG_VERSION'),'17');
 await writeFile(join(db,'base','1'),'sample notes');
 const copy=await backup(dir);
 for(const d of [db,copy])assert.equal(await readFile(join(d,'base','1'),'utf8'),'sample notes');
 assert.equal(JSON.parse(await readFile(copy+'.json','utf8')).length,2);
});
