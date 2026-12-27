import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {transfer} from '../transfer.mjs';
import {SCHEMA} from '../lib/db.js';

test('transfer rolls back empty copies, preserves Arabic notes, history and studies, and refuses a second import',async()=>{
 const a=new PGlite(), b=new PGlite();
 try{
  for(const sql of SCHEMA)await a.query(sql);
  await assert.rejects(transfer(a,b),/No saved products/);
  await a.exec(`INSERT INTO products(id,title,category,notes,study,stage)
    SELECT 'p'||i,'Brush','Hair','سلا','{"city":"Salé"}','winner' FROM generate_series(1,102) i;
    INSERT INTO snapshots(product_id,day,price) VALUES('p1','2027-01-02',22);
    INSERT INTO settings VALUES ('login_fails','{}'),('history:1','{"items":3}');`);
  assert.deepEqual(await transfer(a,b),{stores:0,products:102,snapshots:1,settings:1,searches:0});
  await assert.rejects(transfer(a,b),/not empty/);
  assert.deepEqual((await b.query("SELECT notes,study,stage FROM products WHERE id='p1'")).rows[0],{notes:'سلا',study:{city:'Salé'},stage:'winner'});
  assert.equal((await b.query('SELECT key FROM settings')).rows[0].key,'history:1');
 }finally{await a.close();await b.close()}
});
