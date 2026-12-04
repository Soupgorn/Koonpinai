import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionUserId} from '../src/lib/auth/session';
test('absent sessions or users never yield an account identifier',()=>{
 for (const session of [null, undefined, {}, {user:null}, {user:{}}, {user:{id:''}}]) assert.equal(sessionUserId(session),null);
 assert.equal(sessionUserId({user:{id:'member-id'}}),'member-id');
});
