import test from 'node:test'
import assert from 'node:assert/strict'
import {profileOf,learningContext,verifiedChecks,relatedTo,cleanFigure} from '../public/learning.js'
import {exampleMatrix,diagram} from '../public/diagram.js'
import {recognizeImages,ask} from '../deepseek.js'

const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const cfg={model:'deepseek-v4-pro',AUTH_TOKEN:'local-session-test',DEEPSEEK_API_KEY:'test-only-not-a-key'}
const result=data=>Response.json({choices:[{message:{content:JSON.stringify(data)},finish_reason:'stop'}]})
test('recognition validates images, uses Flash once, and never sends notes or retries',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push(JSON.parse(opts.body))
    return calls.length===1?result({text:'题图 $x^2$'}):new Response(null,{status:429})
  })
  for(const bad of [[],['https://example.org/a.jpg'],['data:image/png;base64,AA=='],Array(9).fill(png)])
    await assert.rejects(recognizeImages(cfg,bad))
  assert.equal(calls.length,0)
  assert.deepEqual(await recognizeImages(cfg,[png,png]),{text:'题图 $x^2$'})
  assert.equal(calls[0].model,'deepseek-flash')
  assert.equal(calls[0].messages[1].content.length,2)
  assert.equal(calls[0].messages[1].content[1].image_url.url,png)
  assert(!JSON.stringify(calls).includes(cfg.AUTH_TOKEN))
  await assert.rejects(recognizeImages(cfg,[png]),/受限/)
  assert.equal(calls.length,2)
})
test('empty and truncated recognition replies are never imported',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>result({text:''}))
  await assert.rejects(recognizeImages(cfg,[png]),/没有识别/)
  mock.mock.mockImplementation(async()=>Response.json({choices:[{finish_reason:'length'}]}))
  await assert.rejects(recognizeImages(cfg,[png]),/过长/)
})
test('a figure must be a bounded numeric diagram, not executable code',()=>{
  const curve={type:'curve',title:'例题',caption:'坐标',xmin:-3,xmax:2,coefficients:[1,-1,2]}
  assert.deepEqual(cleanFigure(curve),curve)
  assert.equal(cleanFigure({...curve,coefficients:['x']}),null)
  assert.equal(cleanFigure({...curve,type:'svg'}),null)
  assert.equal(cleanFigure({...curve,type:'vectors',vectors:[{x:0,y:0,label:'零'}]}),null)
  assert.doesNotMatch(diagram({...curve,title:'<script>alert(1)</script>'}),/<script>/)
  assert.match(diagram({...curve,type:'forces',vectors:[{x:0,y:-2,label:'重力'}]}),/<path/)
  assert.match(diagram(curve),/<polyline/)
})
test('only complete numeric matrices can be read from older notes',()=>{
  const item={formulas:[{example:'$A=\\begin{pmatrix}1&-1\\\\0&2\\end{pmatrix}$'}]}
  assert.deepEqual(exampleMatrix(item).rows,[[1,-1],[0,2]])
  assert.match(diagram(exampleMatrix(item),true),/data-column="1"/)
  item.formulas[0].example='$\\begin{pmatrix}1&3\\\\x&0\\end{pmatrix}$'
  assert.equal(exampleMatrix(item),undefined)
})
test('only quotations present in a real explanation are retained',()=>{
  const item={solution:'用换元积分法计算。',formulas:[]}
  const checks=verifiedChecks(item,'讲换元；做验算',[{quote:'换元积分法'},{quote:'已验算无误'}])
  assert.deepEqual(checks.map(c=>c.quote),['换元积分法',''])
})
test('history is opt-in, aggregated, filtered and excludes private notes',()=>{
  const items=[1,2].map(id=>({id,subject:'物理',original_text:'题'+id,methods:[],points:['动量'],mistake:{kind:'计算失误',note:'private'}}))
  const prefs=profileOf()
  assert.equal(learningContext(prefs,items).confirmed_causes,undefined)
  const context=learningContext({...prefs,memory:true},items,'物理')
  assert.deepEqual(context.confirmed_causes,[['计算失误',2]])
  assert.deepEqual(context.repeated_topics,[['动量',2]])
  assert(!JSON.stringify(context).includes('private'))
  assert.deepEqual(relatedTo(items[0],items).map(m=>m.item.id),[2])
})
test('nested protected notes are blocked before sending',async t=>{
  let sent=false
  t.mock.method(globalThis,'fetch',async()=>{sent=true;return result({})})
  await assert.rejects(ask('assist',cfg,'题目',{turns:[{answer:cfg.AUTH_TOKEN}]}),/口令/)
  assert.equal(sent,false)
})
