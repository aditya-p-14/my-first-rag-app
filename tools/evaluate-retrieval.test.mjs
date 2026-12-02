import assert from 'node:assert/strict'
import test from 'node:test'
import {evaluateRetrieval} from './evaluate-retrieval.mjs'
const source={title:'Example fixture',page:'Page 1'}
const other={...source,page:'Page 2'}
const cases=[{id:'source',sources:[source]},{id:'negative',sources:[]}]
test('separates exact title and page rank, candidate presence and negative controls',()=>{
 const ranked=[{id:'source',candidates:[other,source]},{id:'negative',candidates:[other]}]
 const report=evaluateRetrieval(cases,ranked)
 assert.deepEqual(report.top1,{pass:0,total:1})
 assert.deepEqual(report.inCandidates,{pass:1,total:1})
 assert.deepEqual(report.negativeNoHits,{pass:0,total:1})
 assert.equal(report.rows[0].rank,2)
})
test('requires an observed result for every unique question',()=>{
 assert.throws(()=>evaluateRetrieval(cases,[{id:'source',candidates:[]}]))
 assert.throws(()=>evaluateRetrieval(cases,[{id:'source',candidates:[]},{id:'source',candidates:[]}]))
 assert.equal(evaluateRetrieval([cases[1]],[{id:'negative',candidates:[]}]).negativeNoHits.pass,1)
})
