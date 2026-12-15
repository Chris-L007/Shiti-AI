import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { groups, fields, emptyTags, cleanList, same, conflicts, piece, verifyHints, verifiedAI } from './public/core.js'
import {cleanFigure,causes} from './public/learning.js'

export class Problem extends Error {
  constructor(message,status=400) { super(message); this.status=status }
}
export function check(ok,msg='数据格式不正确，请重新检查。',status) {
  if (!ok) throw new Problem(msg,status)
}
const dir=fileURLToPath(new URL('data/',import.meta.url))
const backupDir=path.join(dir,'backup'), db=path.join(dir,'db.json'), config=path.join(dir,'config.json')
const access=path.join(dir,'access.json')
const imageDir=path.join(dir,'images')
const fresh=()=>({nextId:1,tags:emptyTags(),items:[]})
const plain=v=>v && typeof v==='object' && !Array.isArray(v)
const strings=(v,keys)=>plain(v)&&keys.every(k=>typeof v[k]==='string')
const validList=a=>Array.isArray(a)&&same(cleanList(a),a)
const only=(v,keys)=>plain(v)&&Object.keys(v).every(k=>keys.includes(k))
const ensure=ok=>check(ok,'题库结构或摘录校验未通过，未写入。')
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
export const collectionDate=(date=new Date())=>calendar.format(date)
export function validDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false
  const d=new Date(value+'T00:00:00Z')
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value
}
const imageName=name=>typeof name==='string'&&/^[a-f0-9]{64}\.(?:png|jpg|webp)$/.test(name)
const validKept=k=>only(k,['text','images'])&&typeof k.text==='string'&&k.text.length<=20000&&
  Array.isArray(k.images)&&k.images.length<=8&&k.images.every(imageName)&&new Set(k.images).size===k.images.length
export function imagePath(name){
  check(imageName(name),'图片名称无效。')
  return path.join(imageDir,name)
}
const imageHash=bytes=>createHash('sha256').update(bytes).digest('hex')
function verifyImages(d){
  for(const name of new Set(d.items.flatMap(i=>i.kept?.images||[]))){
    const file=imagePath(name)
    check(fs.existsSync(file)&&imageHash(fs.readFileSync(file))===name.slice(0,64),'备份所需的图片缺失或损坏，请检查 data/images。')
  }
}
// Incoming images are decoded once. Only store hash references in the database and its snapshots.
export function prepareKept(raw,previous){
  if(raw===undefined)return null
  check(plain(raw)&&typeof raw.text==='string'&&raw.text.length<=20000&&Array.isArray(raw.images)&&raw.images.length<=8,
    '必留内容最多 2 万字、8 张图片。')
  const files=new Map(),images=[]
  let total=0
  for(const value of raw.images){
    if(imageName(value)){
      check(previous?.images.includes(value),'请重新选择这张图片。')
      images.push(value)
      continue
    }
    const type=typeof value==='string'&&value.match(/^data:image\/(png|jpeg|webp);base64,/)
    check(type,'请选择 PNG、JPG 或 WebP 图片。')
    const data=value.slice(type[0].length)
    const bytes=Buffer.from(data,'base64')
    total+=bytes.length
    check(bytes.length<=8*1024*1024&&total<=16*1024*1024,'每张图片最多 8 MB，每次新增图片合计最多 16 MB。')
    const ext=type[1]==='jpeg'?'jpg':type[1]
    const header=bytes.subarray(0,12).toString('hex')
    const matches=ext==='png'?header==='89504e470d0a1a0a0000000d'&&bytes.toString('ascii',12,16)==='IHDR'
      :ext==='jpg'?header.startsWith('ffd8ff'):header.startsWith('52494646')&&header.endsWith('57454250')
    check(matches&&bytes.length>=24&&bytes.toString('base64')===data,'图片格式不正确，请重新选择或粘贴截图。')
    const name=imageHash(bytes)+'.'+ext
    files.set(name,bytes)
    images.push(name)
  }
  return {text:raw.text,images:[...new Set(images)],files}
}
export function keepOn(item,prepared,append=false){
  if(!prepared)return
  const old=append?item.kept:null
  let text=prepared.text
  if(old?.text)text=!text.trim()||old.text===text||old.text.endsWith('\n\n'+text)?old.text:old.text+'\n\n'+text
  const kept={text,images:[...new Set([...(old?.images||[]),...prepared.images])]}
  check(validKept(kept),'合并后必留内容超过 2 万字或 8 张图，请在原题中编辑。')
  if(prepared.files.size)fs.mkdirSync(imageDir,{recursive:true})
  for(const [name,bytes] of prepared.files){
    const file=imagePath(name)
    if(fs.existsSync(file)&&fs.readFileSync(file).equals(bytes))continue
    const tmp=file+'.'+randomUUID()+'.tmp'
    try{
      fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600,flush:true})
      fs.renameSync(tmp,file)
    }finally{try{fs.unlinkSync(tmp)}catch{}}
  }
  if(text.trim()||kept.images.length)item.kept=kept
  else delete item.kept
}
export function validate(d) {
  ensure(only(d,['items','tags','nextId','learnedPoints']) && Array.isArray(d.items) && only(d.tags,groups)
    && groups.every(k=>validList(d.tags[k])) && Number.isSafeInteger(d.nextId) && d.nextId>0)
  if(Object.hasOwn(d,'learnedPoints'))ensure(validList(d.learnedPoints)&&d.learnedPoints.every(p=>d.tags.points.includes(p)))
  const seen=new Set()
  for (const i of d.items) {
    ensure(only(i,['id','collectedOn','kept','original_text',...fields,...groups,'undecided','split_verified','ranges','ai_thought','ai_explanation','steps_visual','formulas','mistake','figure','checks'])
      && (!Object.hasOwn(i,'kept')||validKept(i.kept))
      && (!Object.hasOwn(i,'collectedOn')||validDate(i.collectedOn))
      && Number.isSafeInteger(i.id) && i.id>0 && i.id<d.nextId && !seen.has(i.id))
    seen.add(i.id)
    if(Object.hasOwn(i,'figure'))ensure(i.figure&&same(i.figure,cleanFigure(i.figure)))
    if(Object.hasOwn(i,'mistake'))ensure(only(i.mistake,['kind','note'])&&causes.includes(i.mistake.kind)&&typeof i.mistake.note==='string'&&i.mistake.note.length<=2500)
    if(Object.hasOwn(i,'checks'))ensure(Array.isArray(i.checks)&&i.checks.length<=24&&i.checks.every(c=>
      only(c,['request','quote'])&&strings(c,['request','quote'])&&c.request.length<=20000&&c.quote.length<=300))
    ensure(strings(i,['original_text',...fields,'chapter','subject'])&&i.original_text.trim()&&i.split_verified===true
      && typeof i.undecided==='boolean' && validList(i.points) && validList(i.methods))
    ensure(groups.every(k=>[i[k]].flat().every(t=>!t||d.tags[k].includes(t))))
    if(Object.hasOwn(i,'ai_explanation'))ensure(i.question&&!i.solution&&typeof i.ai_explanation==='string'&&i.ai_explanation.trim())
    ensure(only(i.ranges,fields) && !conflicts(i.original_text,i.ranges).length
      && fields.every(k=>piece(i.original_text,i.ranges[k])===i[k]) && fields.some(k=>i[k].trim()))
    ensure(Array.isArray(i.formulas) && i.formulas.every(f=>only(f,['latex','note','condition','symbols','usage','example','scope'])
      && ['usage','example'].every(k=>!Object.hasOwn(f,k)||typeof f[k]==='string')
      && (!Object.hasOwn(f,'scope')||['supplement','result'].includes(f.scope))
      && strings(f,['latex','note','condition']) && f.latex.trim() && Array.isArray(f.symbols)
      && f.symbols.every(s=>only(s,['symbol','meaning']) && strings(s,['symbol','meaning']))))
    const v=i.steps_visual
    if (v!==undefined) ensure(only(v,['enabled','hints']) && typeof v.enabled==='boolean' && Array.isArray(v.hints)
      && same(v.hints,verifyHints(i,d.tags,v.hints)))
    if (i.ai_thought!==null) ensure(same(i.ai_thought,verifiedAI(i,d.tags,i.ai_thought,true)))
  }
  return d
}
function read(file) { return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')) }
function atomic(file,data) {
  const tmp=file+'.'+randomUUID()+'.tmp'
  try {
    fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600,flush:true})
    fs.renameSync(tmp,file)
  } finally { try { fs.unlinkSync(tmp) } catch {} }
}
// Access records are private to the server and never part of a notebook backup.
export function readAccess() {
  if(!fs.existsSync(access)) saveAccess({secret:randomBytes(32).toString('base64url'),sessions:[]})
  const state=read(access)
  check(typeof state.secret==='string'&&/^[\w-]{43}$/.test(state.secret)&&Array.isArray(state.sessions)
    &&state.sessions.every(s=>typeof s?.digest==='string'&&Number.isSafeInteger(s.expires)&&typeof s.remember==='boolean'),
    '登录记录损坏，请停服检查 data/access.json。',503)
  return state
}
export function saveAccess(state) { atomic(access,state) }
function copies() {
  return fs.readdirSync(backupDir).filter(n=>/^[0-9]{16}-[a-f0-9-]{36}\.json$/.test(n)).sort().reverse()
}
function backup() {
  const counter=Math.max(Date.now()*1000,Number(copies()[0]?.slice(0,16)||0)+1)
  const name=String(counter).padStart(16,'0')+'-'+randomUUID()+'.json'
  const tmp=path.join(backupDir,name+'.tmp')
  try {
    fs.copyFileSync(db,tmp,fs.constants.COPYFILE_EXCL)
    validate(read(tmp))
    fs.renameSync(tmp,path.join(backupDir,name))
  } finally { try { fs.unlinkSync(tmp) } catch {} }
}
function trimCopies() {
  try { for(const f of copies().slice(20)) fs.unlinkSync(path.join(backupDir,f)) }
  catch { console.warn('旧备份清理失败，请检查 backup 目录的权限。') }
}
export function settings() {
  const cfg=read(config)
  check(strings(cfg,['AUTH_TOKEN','DEEPSEEK_API_KEY','model'])&&cfg.AUTH_TOKEN.trim()&&typeof cfg.aiEnabled==='boolean',
    '配置文件损坏，请停服检查 data/config.json。',503)
  return cfg
}
export function load() {
  try { return validate(read(db)) }
  catch { throw new Problem('题库损坏或缺失，写入已停用。请在设置中恢复有效备份。',503) }
}

export function init() {
  fs.mkdirSync(backupDir,{recursive:true})
  const first=!fs.existsSync(config)
  if (first && !fs.existsSync(db) && !copies().length) atomic(db,fresh())
  if (first) {
    const cfg={AUTH_TOKEN:randomBytes(15).toString('base64url'),DEEPSEEK_API_KEY:'',model:'deepseek-flash',aiEnabled:true}
    atomic(config,cfg)
    console.log('首次访问口令（请妥善保管）：'+cfg.AUTH_TOKEN)
  }
  settings()
  try { load() } catch(e) { console.error(e.message) }
}

// Single server process. All read-modify-validate-backup-rename operations are
// synchronous, without yielding, including the final commit after an API call.
function replace(next,allowDamaged=false) {
  validate(next)
  let valid=true
  try { load() } catch { valid=false }
  if (valid) backup()
  else {
    check(allowDamaged,'当前库已损坏，请先恢复。',503)
    if (fs.existsSync(db)) fs.copyFileSync(db,path.join(dir,'damaged-'+randomUUID()+'.json'),fs.constants.COPYFILE_EXCL)
  }
  atomic(db,next)
  trimCopies()
}
export function change(fn) {
  const d=load()
  const result=fn(d)
  replace(d)
  return result
}
export function setConfig(cfg) {
  if (!cfg.aiEnabled && settings().aiEnabled) {
    const d=load()
    if (d.items.some(i=>i.ai_thought)) {
      for (const i of d.items) i.ai_thought=null
      replace(d)
    }
  }
  atomic(config,cfg)
}
function currentRevision() {
  try { return createHash('sha256').update(fs.readFileSync(db)).digest('base64url') }
  catch(e) { if(e.code==='ENOENT')return 'missing'; throw e }
}
const restoreStamp=(revision,name,data)=>createHash('sha256').update(revision).update(name).update(JSON.stringify(data)).digest('base64url')
export function backups() {
  const revision=currentRevision()
  return copies().map(name=>{
    try {
      const d=validate(read(path.join(backupDir,name)))
      return {name,count:d.items.length,stamp:restoreStamp(revision,name,d)}
    } catch { return {name,count:null} }
  })
}
export function restore(name,stamp) {
  check(copies().includes(name),'未找到这份备份，请刷新列表。')
  const d=validate(read(path.join(backupDir,name)))
  check(stamp===restoreStamp(currentRevision(),name,d),'当前题库或备份已变化，未执行恢复。请重新打开设置，核对后再试。',409)
  verifyImages(d)
  if(!settings().aiEnabled) for(const i of d.items) i.ai_thought=null
  replace(d,true)
  return d.items.length
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [, ,command,file]=process.argv
    if (command==='check') {
      const d=validate(read(file))
      verifyImages(d)
      console.log('校验通过，题目数',d.items.length)
    }
    else if(command==='restore') console.log('恢复完成，题目数',restore(file,backups().find(b=>b.name===file)?.stamp))
    else throw new Error()
  } catch { console.error('操作失败，请检查文件路径、结构与读写权限。');process.exitCode=1 }
}
