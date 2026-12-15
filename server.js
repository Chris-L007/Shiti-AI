import express from 'express'
import { initAccess,installAccess,requireSession,equal,mac } from './access.js'
import { fileURLToPath } from 'node:url'
import { Problem,check,load,change,init,settings,setConfig,backups,restore,collectionDate,validDate,prepareKept,keepOn,imagePath } from './store.js'
import { publicConfig,keyFor,ask,recognizeImages,extract,manualDraft,models,multiple,multiMsg } from './deepseek.js'
import { permitted } from './tailnet.js'
import {profileOf,learningContext,cleanFigure,causes,verifiedChecks,focusLines} from './public/learning.js'
import { names,groups,fields,conflicts,same,piece,metadata,verifyHints,verifiedAI,cleanList,string,list,has } from './public/core.js'

const app=express()
app.disable('x-powered-by')
const here=relative=>fileURLToPath(new URL(relative,import.meta.url))
function issue(res,err) {
  const safe=err instanceof Problem
  const message=safe?err.message:'操作失败，请检查文件和读写权限后重试。'
  if(res.headersSent) return res.end(JSON.stringify({error:message,status:safe?err.status:500})+'\n')
  res.status(safe?err.status:500).json({error:message})
}
app.use(async(req,res,next)=>{
  res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'"})
  if(req.path.startsWith('/api')) res.set('Cache-Control','no-store')
  if(!await permitted(req.headers))return res.status(403).json({error:'仅允许通过电脑本机或同一账号下的 Tailscale 私人设备访问。'})
  res.set('X-Shiti-Access','local-or-owner')
  next()
})
const normalBody=express.json({limit:'4mb'}),withImages=express.json({limit:'26mb'})
app.use('/api',(req,res,next)=>{
  if(['POST','PUT'].includes(req.method)&&/^\/(?:recognize|organize|items(?:\/\d+)?)$/.test(req.path)){
    requireSession(req)
    return withImages(req,res,next)
  }
  return normalBody(req,res,next)
})
installAccess(app)

const itemOf=(d,id)=>{
  const item=d.items.find(i=>i.id===Number(id))
  check(item,'没有找到这道题，请刷新题库。',404)
  return item
}
const version=i=>mac('version',i)
app.get('/api/items/:id/images/:name',(req,res)=>{
  const i=itemOf(load(),req.params.id)
  check(i.kept?.images.includes(req.params.name),'图片不存在。',404)
  res.set('Cross-Origin-Resource-Policy','same-origin')
  res.sendFile(imagePath(req.params.name),{cacheControl:false,dotfiles:'allow'})
})
function ensureVersion(item,body) {
  check(equal(body.version,version(item)),'题目已在别处更改，请刷新后再试。',409)
}
app.get('/api/data',(req,res)=>{
  const cfg=settings(), config=publicConfig(cfg)
  try {
    const d=load()
    res.json({config,tags:d.tags,learnedPoints:d.learnedPoints||[],items:d.items.map(i=>({...i,version:version(i),ai_thought:cfg.aiEnabled?i.ai_thought:null}))})
  } catch(e) {
    if(e instanceof Problem&&e.status===503) return res.json({config,damaged:e.message,items:[],tags:{subject:[],chapter:[],points:[],methods:[]}})
    throw e
  }
})
app.put('/api/config',(req,res)=>{
  const cfg=settings(), {model,key,aiEnabled}=req.body
  check(models.includes(model),'请选择支持 JSON 和非思考模式的 DeepSeek 模型。')
  check(typeof aiEnabled==='boolean')
  if(key!==undefined) {
    check(typeof key==='string'&&key.trim()!==cfg.AUTH_TOKEN.trim(),'这里需要 DeepSeek 的 API key，请勿填写错题本访问口令。')
    check(typeof key==='string'&&/^[!-~]{5,512}$/.test(key.trim()),'请检查 key 格式。')
    cfg.DEEPSEEK_API_KEY=key.trim()
  }
  Object.assign(cfg,{model,aiEnabled})
  setConfig(cfg)
  res.json(publicConfig(cfg))
})
app.put('/api/profile',(req,res)=>{
  const cfg=settings(),profile=profileOf(req.body.profile)
  check(same(profile,req.body.profile),'请检查偏好设置的格式和长度。')
  const values=[profile.note,...profile.subjects.flatMap(s=>[s.subject,s.note])]
  check(![cfg.AUTH_TOKEN,keyFor(cfg),cfg.DEEPSEEK_API_KEY].some(k=>k&&values.some(v=>v.includes(k))),
    '学习偏好不能包含口令或密钥。')
  setConfig({...cfg,profile})
  res.json({profile})
})

// One response stream carries the optional retry notification and one final result.
const withModel=fn=>async (req,res)=>{
  res.type('application/x-ndjson')
  const inform=reason=>{if(!res.destroyed)res.write(JSON.stringify({retry:reason})+'\n')}
  const data=await fn(req,inform)
  res.end(JSON.stringify({data})+'\n')
}
app.post('/api/test',withModel(async(req,inform)=>{
  await ask('test',settings(),'',{},inform)
  return {ok:true}
}))
let recognizing=false
app.post('/api/recognize',async(req,res)=>{
  check(!recognizing,'有图片正在识别，请稍后再试。',429)
  const abort=new AbortController()
  res.once('close',()=>{if(!res.writableEnded)abort.abort()})
  recognizing=true
  try{
    const result=await recognizeImages(settings(),req.body.images,abort.signal)
    requireSession(req)
    if(!res.destroyed)res.json(result)
  }finally{recognizing=false}
})
function previousItem(text,items){
  const normalized=s=>s.replace(/\r\n?/g,'\n').trim()
  const wanted=normalized(text)
  return items.find(i=>normalized(i.original_text)===wanted)
}
let restoreEpoch=0
const pendingRequests=new Map()
async function askOnce(kind,cfg,text,tags,inform,focus){
  tags={...tags,preferences:learningContext(cfg.profile,cfg.profile?.memory?load().items:[],kind==='split'||kind==='thought'?'':tags.subject)}
  const key=mac(kind,[restoreEpoch,text,tags,cfg.model,cfg.aiEnabled,keyFor(cfg),focus])
  let job=pendingRequests.get(key)
  if(!job){
    const listeners=new Set()
    const result=ask(kind,cfg,text,tags,msg=>{ for(const send of listeners)send(msg) },focus)
      .finally(()=>pendingRequests.delete(key))
    job={result,listeners}
    pendingRequests.set(key,job)
  }
  job.listeners.add(inform)
  try { return await job.result }
  finally { job.listeners.delete(inform) }
}
function verifyAfterModel(req,epoch){
  requireSession(req)
  check(epoch===restoreEpoch,'整理期间题库已恢复，未自动写入。请核对题库后重试。',409)
}
app.post('/api/organize',withModel(async(req,inform)=>{
  const text=string(req.body.original_text)
  check(text.trim(),'请先粘贴一道题解。')
  check(text.length<=100000,'题解太长，请只保留一道题。')
  check(!multiple(text),multiMsg)
  const cfg=settings(),{tags,items}=load(),epoch=restoreEpoch
  if(req.body.manual===true){
    const draft=manualDraft(text,tags)
    return {draft,seal:mac('draft',draft)}
  }
  const automatic=req.body.autoSave===true
  const prepared=prepareKept(req.body.kept)
  const existing=automatic&&previousItem(text,items)
  if(existing)return reuseItem(existing,prepared)
  const focus=req.body.useKept===true?prepared?.text||'':''
  const result=await askOnce('split',cfg,text,tags,inform,focus)
  verifyAfterModel(req,epoch)
  const draft=extract(text,result,tags,cfg.aiEnabled&&settings().aiEnabled)
  const figure=cfg.profile?.figures===false?null:cleanFigure(result.figure)
  if(figure)draft.figure=figure
  if(focus)draft.checks=verifiedChecks(draft,focus,result.checks)
  if(automatic&&!draft.pending.length&&fields.some(k=>draft[k])){
    // A second device may have submitted the same original during the API request.
    return insertItem(draft,{...draft,enabled:false},true,prepared)
  }
  return {draft,seal:mac('draft',draft)}
}))

function build(body,base,tags,creating) {
  const text=base.original_text,ranges=body.ranges
  check(!has(body,'original_text')||text===body.original_text,'原始输入不得更改。')
  check(ranges && fields.every(k=>has(ranges,k)) && Object.keys(ranges).length===3,'请选择原文片段。')
  const bad=conflicts(text,ranges)
  check(!bad.length,bad.map(k=>names[k]).join('、')+'的选区无效或重叠，请重新选择原文。')
  const item={original_text:text,ranges,split_verified:true,...metadata(body)}
  for(const k of fields) {
    item[k]=piece(text,ranges[k])
    check(body[k]===item[k],names[k]+'与原文不一致，请重新选择原文片段。')
    if ((creating && base.pending.includes(k)) || !same(ranges[k],base.ranges[k]))
      check(list(body.confirmed).includes(k),'这一段没能自动切分，请自己划一下（'+names[k]+'）。')
  }
  check(fields.some(k=>item[k]),'请至少确认一段有效原文。')
  const changed=k=>!same(base.ranges[k],ranges[k]) || list(body.confirmed).includes(k)
  item.steps_visual={enabled:body.enabled!==false,hints:verifyHints(item,tags,list(base.steps_visual?.hints).filter(h=>!changed(h.field)))}
  item.ai_thought=changed('solution')||changed('thought')?null:verifiedAI(item,tags,base.ai_thought,settings().aiEnabled)
  if(base.ai_explanation&&item.question&&!item.solution&&!changed('question')&&!changed('solution'))
    item.ai_explanation=base.ai_explanation
  if(base.figure&&!changed('question')&&!changed('solution'))item.figure=base.figure
  for(const k of groups) tags[k]=cleanList([...tags[k],...[item[k]].flat()])
  return item
}
// A new occurrence in another problem brings the point back. Editing unrelated fields does not.
function updatePoints(d,added=[],before=[]){
  if(!d.learnedPoints?.length)return
  const active=new Set(d.items.flatMap(i=>i.points))
  d.learnedPoints=d.learnedPoints.filter(p=>active.has(p)&&(!added.includes(p)||before.includes(p)))
}
app.put('/api/points',(req,res)=>{
  const {point,learned,ids}=req.body
  check(typeof point==='string'&&typeof learned==='boolean'&&Array.isArray(ids),'请选择已有知识点。')
  change(d=>{
    const related=d.items.filter(i=>i.points.includes(point)).map(i=>i.id)
    check(related.length&&same(related,ids),'关联错题已变动，请重新打开知识点页面。',409)
    const done=new Set(d.learnedPoints)
    if(learned)done.add(point)
    else done.delete(point)
    d.learnedPoints=[...done]
  })
  res.json({ok:true})
})
function reuseItem(previous,prepared){
  const added=!!(prepared?.text.trim()||prepared?.images.length)
  if(added)change(d=>{
    const item=itemOf(d,previous.id)
    keepOn(item,prepared,true)
    if(item.kept?.text!==previous.kept?.text)delete item.checks
  })
  return {id:previous.id,duplicate:true,added}
}
function refreshChecks(item,checks){
  const text=item.kept?.text
  if(text&&checks?.length&&same(focusLines(text),checks.map(c=>c.request)))
    item.checks=verifiedChecks(item,text,checks)
  else delete item.checks
}
function insertItem(draft,body,automatic=false,prepared=null){
  const previous=previousItem(draft.original_text,load().items)
  if(previous&&automatic)return reuseItem(previous,prepared)
  if(previous&&body.duplicateOf!==previous.id)return {id:previous.id,duplicate:true}
  return change(d=>{
    const i=build(body,draft,d.tags,true)
    keepOn(i,automatic?prepared:prepareKept(body.kept))
    refreshChecks(i,draft.checks)
    i.collectedOn=collectionDate()
    i.id=d.nextId++
    d.items.unshift(i)
    updatePoints(d,i.points)
    return {id:i.id,duplicate:false}
  })
}
app.post('/api/items',(req,res)=>{
  const {draft,seal}=req.body
  check(draft && equal(seal,mac('draft',draft)),'整理草稿无效，不能保存。请重新整理。')
  const result=insertItem(draft,req.body)
  if(result.duplicate)return res.status(409).json({duplicateOf:result.id,error:'这份原文已在题库里，尚未另存。'})
  res.json(result)
})
app.put('/api/items/:id',(req,res)=>{
  change(d=>{
    const old=itemOf(d,req.params.id)
    ensureVersion(old,req.body)
    const before=old.points
    const updated=build(req.body,old,d.tags,false)
    if(has(req.body,'collectedOn')){
      check(validDate(req.body.collectedOn)&&req.body.collectedOn<=collectionDate(),'请选择有效的收题日期，不能晚于今天。')
      updated.collectedOn=req.body.collectedOn
    }
    if(!updated.ai_explanation)delete old.ai_explanation
    if(!updated.figure)delete old.figure
    if(!same(old.ranges.question,updated.ranges.question))delete old.mistake
    keepOn(old,prepareKept(req.body.kept,old.kept))
    Object.assign(old,updated)
    refreshChecks(old,old.checks)
    updatePoints(d,old.points,before)
  })
  res.json({ok:true})
})
app.delete('/api/items/:id',(req,res)=>{
  check(req.body.confirm===true,'请先确认删除。')
  change(d=>{
    const i=itemOf(d,req.params.id)
    ensureVersion(i,req.body)
    d.items.splice(d.items.indexOf(i),1)
    updatePoints(d)
  })
  res.json({ok:true})
})
// A follow-up uses only this problem and the turns in the current dialog.
app.post('/api/items/:id/assist',withModel(async(req,inform)=>{
  const i=itemOf(load(),req.params.id),epoch=restoreEpoch
  ensureVersion(i,req.body)
  const {mode}=req.body
  const query=string(req.body.query).trim(),selection=string(req.body.selection).trim()
  check(['figure','diagnose','ask'].includes(mode)&&i.question.trim(),'请先确认题目原文。')
  check((query||mode==='figure')&&query.length<=2500&&selection.length<=3000,'请简要写下问题或自己的解法，选区最多 3000 字。')
  const turns=list(req.body.turns).slice(-3).map(t=>({question:string(t?.question).slice(0,2500),answer:string(t?.answer).slice(0,4000)}))
  const context={mode,query,selection,turns,subject:i.subject,points:i.points,
    solution:(i.solution||i.ai_explanation||'').slice(0,20000),thought:i.thought||i.ai_thought?.summary||''}
  const result=await askOnce('assist',settings(),i.question,context,inform)
  verifyAfterModel(req,epoch)
  ensureVersion(itemOf(load(),i.id),req.body)
  if(result.figure)result.seal=mac('figure',[version(i),result.figure])
  return result
}))
app.put('/api/items/:id/learning',(req,res)=>{
  change(d=>{
    const i=itemOf(d,req.params.id),b=req.body
    ensureVersion(i,b)
    if(has(b,'mistake')){
      if(b.mistake===null)delete i.mistake
      else {
        const {kind,note}=b.mistake||{}
        check(causes.includes(kind)&&typeof note==='string'&&note.length<=2500,'请选择错因，备注最多 2500 字。')
        i.mistake={kind,note:note.trim()}
      }
    }else if(b.figure===null)delete i.figure
    else{
      const figure=cleanFigure(b.figure)
      check(figure&&equal(b.seal,mac('figure',[version(i),figure])),'请重新生成本题配图。')
      i.figure=figure
    }
    refreshChecks(i,i.checks)
  })
  res.json({ok:true})
})

// Practice never writes to the notebook or changes point mastery.
app.post('/api/items/:id/practice',withModel(async(req,inform)=>{
  const i=itemOf(load(),req.params.id),epoch=restoreEpoch
  ensureVersion(i,req.body)
  check(i.question.trim(),'请先在「编辑」里选取原题，再生成练习。')
  const context={subject:i.subject,points:i.points}
  const previous=string(req.body.previous).trim()
  check(previous.length<=4000,'上一道练习过长，请刷新后再试。')
  if(previous)context.previous=previous
  const result=await askOnce('practice',settings(),i.question,context,inform)
  verifyAfterModel(req,epoch)
  ensureVersion(itemOf(load(),i.id),req.body)
  return result
}))
app.post('/api/items/:id/thought',withModel(async(req,inform)=>{
  const d=load(),i=itemOf(d,req.params.id),cfg=settings(),epoch=restoreEpoch
  ensureVersion(i,req.body)
  check(cfg.aiEnabled && i.solution && !i.thought,'这道题当前不适用 AI 思路视图。')
  const answer=await ask('thought',cfg,i.solution,d.tags,inform)
  verifyAfterModel(req,epoch)
  change(current=>{
    const item=itemOf(current,i.id)
    ensureVersion(item,req.body)
    const ai=verifiedAI(item,current.tags,answer.ai_thought,settings().aiEnabled)
    check(ai?.summary,'没有得到可显示的大致思路，请检查开关或稍后重试。')
    item.ai_thought=ai
      refreshChecks(item,item.checks)
  })
  return {ok:true}
}))

function mergePlan(d,{group:k,from,to}) {
  check(groups.includes(k)&&from!==to&&d.tags[k].includes(from)&&d.tags[k].includes(to),'请选择两个不同的同类标签。')
  const remove=d.tags[k].filter(t=>t!==from)
  const refs=i=>[i[k]].flat().includes(from) ||
    (['methods','points'].includes(k)&&i.steps_visual?.hints.some(h=>h.label===from)) ||
    i.ai_thought?.nodes.some(n=>n.method===from)
  const affected=d.items.filter(refs)
  return {count:affected.length,stamp:mac('merge',[k,from,to,affected,k==='points'?d.learnedPoints:null]),remove}
}
app.post('/api/tags/merge',(req,res)=>{
  const b=req.body
  if(!b.confirm) {
    const {count,stamp}=mergePlan(load(),b)
    return res.json({count,stamp})
  }
  change(d=>{
    const {stamp,remove}=mergePlan(d,b)
    check(equal(stamp,b.stamp),'关联题目已改变，请重新确认。',409)
    const {group:k,from,to}=b, map=t=>t===from?to:t
    if(k==='points'&&d.learnedPoints?.length){
      const pending=[from,to].some(p=>!d.learnedPoints.includes(p)&&d.items.some(i=>i.points.includes(p)))
      d.learnedPoints=cleanList(d.learnedPoints.map(map)).filter(p=>p!==to||!pending)
    }
    d.tags[k]=remove
    for (const i of d.items) {
      i[k]=Array.isArray(i[k])?cleanList(i[k].map(map)):map(i[k])
      if(['methods','points'].includes(k)) for(const h of i.steps_visual?.hints||[]) h.label=map(h.label)
      for (const n of i.ai_thought?.nodes||[]) n.method=map(n.method)
    }
  })
  res.json({ok:true})
})
app.get('/api/backups',(req,res)=>res.json(backups()))
app.post('/api/restore',(req,res)=>{
  check(req.body.confirm===true,'请先确认恢复。')
  const count=restore(req.body.name,req.body.stamp)
  restoreEpoch++
  res.json({count})
})
app.use('/api',(req,res)=>res.status(404).json({error:'接口不存在。'}))
app.use('/katex',express.static(here('node_modules/katex/dist/'),{index:false}))
app.use(express.static(here('public/'),{index:'index.html'}))
app.use((req,res)=>res.sendStatus(404))
app.use((err,req,res,next)=>issue(res,err.type==='entity.parse.failed'||err.type==='entity.too.large'
  ?new Problem('请求格式有误或内容过长。'):err))

const server=app.listen(4311,'127.0.0.1',()=>{
  try { init(); initAccess(); console.log('拾题已启动  http://127.0.0.1:4311  （按 Ctrl+C 停止）') }
  catch { console.error('启动失败，请检查 data 目录权限和配置文件。'); server.close(); process.exitCode=1 }
})
server.on('error',()=>{console.error('无法监听 127.0.0.1:4311，请检查端口是否已占用。');process.exitCode=1})
