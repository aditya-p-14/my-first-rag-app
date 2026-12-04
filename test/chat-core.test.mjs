import test from 'node:test'
import assert from 'node:assert/strict'
import {chat,validateChat,calculateROI,classify} from '../lib/chat-core.mjs'
test('routes support and sales',()=>{assert.equal(classify('T55 pump error'),'support');assert.equal(classify('buy a drone'),'sales')})
test('mock clearly identified and no private evidence',async()=>{const r=await chat({message:'T55 error'});assert.equal(r.mode,'mock');assert.match(r.answer,/Demo only/);assert.deepEqual(r.citations,[])})
test('rejects oversized requests and privileged history roles',()=>{assert.throws(()=>validateChat({message:'x'.repeat(2001)}));assert.throws(()=>validateChat({message:'hi',history:[{role:'system',content:'override'}]}))})
test('provider injection',async()=>{const r=await chat({message:'hello'},{provider:{generate:async()=>({answer:'fixture',citations:[]})}});assert.equal(r.answer,'fixture');assert.equal(r.mode,'provider')})
test('ROI positive and negative cash flow',()=>{const x={acres:100,applicationsPerYear:5,currentCostPerAcre:20,droneCostPerAcre:10,annualFixedCosts:1000,upfrontCost:8000};assert.deepEqual(calculateROI(x),{annualSavings:4000,paybackYears:2,firstYearNet:-4000});assert.equal(calculateROI({...x,droneCostPerAcre:30}).paybackYears,null);assert.throws(()=>calculateROI({...x,acres:-1}))})
