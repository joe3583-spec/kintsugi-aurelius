import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
function fixture(){const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));db.exec("INSERT INTO applications VALUES ('a','example@example.invalid','Example','author','bio','portfolio','sample',1,'pending',1,1)");return db;}
test('ten categories seeded',()=>{const db=fixture();assert.equal(db.prepare('SELECT count(*) AS n FROM categories').get().n,10);db.close()});
test('pending application cannot create active creator',()=>{const db=fixture();assert.throws(()=>db.exec("INSERT INTO creators VALUES ('c','subject','a','active',1)"),/approval required/);db.close()});
test('pending creator cannot activate without approval',()=>{const db=fixture();db.exec("INSERT INTO creators VALUES ('c','subject','a','pending',1)");assert.throws(()=>db.exec("UPDATE creators SET status='active' WHERE id='c'"),/approval required/);db.exec("UPDATE applications SET status='approved' WHERE id='a'; UPDATE creators SET status='active' WHERE id='c'");assert.equal(db.prepare("SELECT status FROM creators").get().status,'active');db.close()});
test('duplicate invitation hash rejected',()=>{const db=fixture();db.exec("INSERT INTO invitations(id,token_hash,email,created_by,expires_at) VALUES ('i','hash','example@example.invalid','admin',100)");assert.throws(()=>db.exec("INSERT INTO invitations(id,token_hash,email,created_by,expires_at) VALUES ('j','hash','example@example.invalid','admin',100)"));db.close()});
