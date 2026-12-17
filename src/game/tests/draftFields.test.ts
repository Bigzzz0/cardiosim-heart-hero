import test from 'node:test';
import assert from 'node:assert/strict';
import {draftFields} from '../components/draftFields';
import type {ActivityConfig} from '../types';

const fields:ActivityConfig['fields']=[
  {id:'first',type:'number',label:'A',placeholder:''},
  {id:'second',type:'select',label:'B',placeholder:'',options:['right','left']},
  {id:'last',type:'text',label:'C',placeholder:'',assessmentMode:'record-only'}
];
test('draft progress includes practice-only fields and counts zero as entered',()=>{
  assert.deepEqual(draftFields(fields,{first:'0',second:'left',last:'   '}),{count:2,total:3,next:2});
  assert.deepEqual(draftFields(fields,{first:'-1',second:'right',last:'x'}),{count:3,total:3,next:-1});
});
test('a stale restored choice points to the field without suggesting an answer',()=>{
  assert.deepEqual(draftFields(fields,{first:'0',second:'old',last:'x'}),{count:2,total:3,next:1});
  assert.deepEqual(draftFields(undefined,{}),{count:0,total:0,next:-1});
});
