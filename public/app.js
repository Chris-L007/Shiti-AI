import {emptyTags,names,groups,fields,formulaBook,metadata,cleanList,defaultSubjects} from './core.js'
import {esc,ic,btn,brand,options,intro,empty,math,reading,formula,badge,tags,passage,overview,source} from './view.js'
import {classification,readMeta,formulaEdit,readFormulas,pick} from './editor.js'
import {emptyKept,hasKept,keptEditor,keptPanel,bindKept,showPicture} from './kept.js'
import {openPractice,prunePractice} from './practice.js'
import {pointMap,showMapPoint} from './point-map.js'
import {openRecognition,readClipboard} from './recognize.js'
import {diagram,exampleMatrix} from './diagram.js'
import {tutor,selectedPassage,profilePanel,readProfile,recordPanel,connections,checksPanel} from './tutor.js'
import {exportPDF} from './export.js'

const $=q=>document.querySelector(q), main=$('#main'),topbar=$('#top')
let db={items:[],tags:emptyTags(),config:{}},page='collect',input='',pack=null,draft=null,editing=null
let focusId=0,back='library',mode='methods',selected='',q='',busy='',problem='',retry='',timer
let studyPart='thought',backupList=[],tagKind='methods',openGroup=null,inputFault=''
let pointMode='map',pointQuery='',openPoint='',fullMap=false,pointScroll=0
let subject='',cause='',selectedText=''
let saveAfterOrganize=true
let kept=emptyKept()
let addPictures
const editorNotes=()=>editing?.kept||kept
// Carry over only the save preference. Pasting never starts a request.
try{saveAfterOrganize=(localStorage.getItem('saveAfterOrganize')??localStorage.getItem('autoPaste'))!=='off'}catch{}
const pages={collect:'收题',library:'题库',points:'知识点',formulas:'公式本',settings:'设置'}
const upgradeNote='电脑仍在运行旧版拾题。请先保存手头的内容，重新启动拾题并刷新页面，再使用图片识别、追问和学习偏好。'
const oldServer=()=>!db.config.profile
const onHost=['127.0.0.1','localhost','[::1]'].includes(location.hostname)
const active=()=>editing||(page==='collect'?draft:null)
const current=()=>active()||db.items.find(x=>x.id===focusId)
const heading=()=>`<div class="nav-inner">${brand}<nav>${Object.entries(pages).map(([k,title])=>btn('nav',title,k,page===k?'active':'',`data-page="${k}"`)).join('')}</nav>
  <span class="local">${ic('shield')}${onHost?'本机保存':'保存在电脑上'}</span></div>`
function toast(s){
  clearTimeout(timer)
  $('#toast').hidden=false;$('#toast').textContent=s
  timer=setTimeout(()=>$('#toast').hidden=true,3200)
}
function showProblem(s,act=''){
  problem=s;retry=act
  const box=$('#feedback')
  if(box){
    box.innerHTML=feedbackBody()
    if(s)box.scrollIntoView({block:'nearest'})
  }else if(s)toast(s)
}
function feedbackBody(){
  if(!problem)return ''
  const manual=retry==='organize'&&!problem.includes('多道题')&&input.trim()&&input.length<=100000
  return `<div class="warning between"><span>${esc(problem)}</span>
    ${retry?`<div class="row">${manual?btn('manual','手动选原文','edit','link'):''}${btn(retry,'重试','redo','outline')}</div>`:''}</div>`
}
const feedback=()=>`<div id="feedback" role="alert">${feedbackBody()}</div>`
function status(message) {
  busy=message
  if($('#progress'))$('#progress').textContent=message
  main.setAttribute('aria-busy',String(!!busy))
  for(const b of main.querySelectorAll('[data-model]')) b.disabled=!!busy
}
const progress=()=>`<span id="progress" class="muted" role="status">${esc(busy)}</span>`
async function api(path,body,method,signal){
  const r=await fetch('/api/'+path,{method:method||(body?'POST':'GET'),headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal})
  if(r.status===401&&(path!=='access'||method)){gate();throw Error('请重新输入访问口令。')}
  if(!r.ok){
    const detail=await r.json().catch(()=>({}))
    if(r.status===404&&(path.endsWith('/practice')||path==='recognize')&&detail.error==='接口不存在。')
      throw Error('电脑上的错题本后台仍是旧版。请重新启动错题本后再试。')
    const fault=new Error(detail.error||'未能完成操作，请检查连接后重试。')
    if(r.status===409&&path==='items')fault.duplicateOf=detail.duplicateOf
    throw fault
  }
  if(!r.headers.get('content-type')?.includes('ndjson'))return r.json()
  const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer=''
  while(true) {
    const {done,value}=await reader.read()
    if(done)throw Error('连接中断，请重试。')
    buffer+=value
    while(buffer.includes('\n')){
      const n=buffer.indexOf('\n')
      const event=JSON.parse(buffer.slice(0,n));buffer=buffer.slice(n+1)
      if(event.retry)status(event.retry+' 正在重试（第 2 次，共 2 次）…')
      else if(event.error){
        if(event.status===401)gate()
        throw Error(event.error)
      }
      else return event.data
    }
  }
}
async function model(action,path,body,title) {
  status(title)
  try{return await api(path,body)}
  catch(e){if(action==='organize')inputFault=e.message;showProblem(e.message,action);return null}
  finally{status('')}
}
function gate(){
  document.querySelector('#recognition[open]')?.close()
  prunePractice([])
  topbar.hidden=true
  document.body.classList.add('locked')
  main.innerHTML=`<section class="gate panel"><div class="gate-art">${brand}<img class="books" src="/books.svg" alt=""></div>
    <form id="access"><h1>打开我的错题本</h1><p>${onHost?'输入这台电脑上的访问口令。':'输入访问口令，打开电脑上的同一份题库。'}</p>
    <label for="pass">访问口令</label><input type="password" id="pass" required autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="请输入口令">
    <label class="inline remember"><input id="remember" type="checkbox" checked>30 天内记住我</label>
    <div class="error" role="alert" id="error"></div>
    <button class="primary wide" type="submit">进入错题本 ${ic('arrow')}</button>
    <small>在电脑的错题本文件夹中双击「手机访问.cmd」，输入 Y 并按回车，即可查看口令。</small></form></section>`
  $('#access').onsubmit=async e=>{
    e.preventDefault()
    try{await api('access',{token:$('#pass').value,remember:$('#remember').checked});await init()}
    catch(e){$('#error').textContent=e.message}
  }
}
async function reload(){
  db=await api('data')
  prunePractice(db.items)
  if(db.damaged)page='settings'
  if(!db.config.aiEnabled && draft)draft.ai_thought=null
  if(page==='settings')backupList=await api('backups')
}
async function init(){
  try{
    await reload()
    document.body.classList.remove('locked')
    topbar.hidden=false
    render()
  }catch(e){if(!$('#access')){main.innerHTML='<p class="error">'+esc(e.message)+'</p>'+btn('init','重试','redo','outline')}}
}

const features=[['file','题目','保留题干与已知条件'],['bulb','大致思路','优先展示原文中的思路'],['steps','完整解答','连续阅读，保留原文和公式'],['formulas','所用公式','整理条件与符号含义'],['points','知识点','保存后自动汇入清单']]
function capture(){
  return intro('收题','AI 帮你整理，留什么由你定。补好必留内容，再点「开始整理」。')+
   `<div class="capture"><section class="panel paper">
     <div class="between input-head"><h2>${ic('file')}题解原文</h2><div class="row">${btn('paste','粘贴','clipboard','outline small')}${btn('recognize','图片识别','image','outline scan-trigger small','aria-haspopup="dialog"')}</div></div>
     <textarea id="input" spellcheck="false" maxlength="100000" aria-label="题解原文" placeholder="粘贴一道题或一段题解，也可以把题目截图粘贴或拖到这里…">${esc(input)}</textarea>
     <div class="input-count row">${btn('clear','清空','','quiet small',input?'':'hidden')}<span class="word-count" id="words">${input.length} 字</span></div>
     ${keptEditor(kept,0,true)}
     <small id="kept-hint" hidden>相同原文的必留内容会追加到已有题目。</small>
     <div class="between paper-foot">
       <label class="inline auto-save"><input id="auto-save" type="checkbox" ${saveAfterOrganize?'checked':''}>整理后自动保存</label>
       ${btn('organize','开始整理','sparkle','primary','data-model')}
     </div>
     ${progress()}${feedback()}
     <div class="privacy">${ic('shield')}<span>粘贴不会自动发送。识别题图和整理文字分别调用 DeepSeek。取消自动保存可先核对整理结果。</span></div>
   </section>
   <aside class="panel outline-card"><div class="art"><img src="/books.svg" alt=""></div>
     <h2>整理后会得到</h2>
     ${features.map(([icon,a,b],idx)=>`<div class="feature c${idx}"><span>${ic(icon)}</span><div><h4>${a}</h4><p>${b}</p></div></div>`).join('')}</aside></div>`
}
const newBtn=()=>btn('nav','去收题','plus','primary','data-page="collect"')
function itemLink(i) {
  const text=(i.question.split(/(?:^|\n)(?:中文)?翻译[：:]\s*/).at(-1)||i.question).trim()
  const preview=text.replace(/^(?:原题[：:]\s*)?>?\s*/,'').replace(/^#{1,6}\s+/gm,'').replace(/\*\*/g,'')
  return `<button type="button" class="item" data-act="detail" data-id="${i.id}"><div>${tags(i)}<div class="question">${math(preview)||'题目缺失'}</div></div>${ic('arrow')}</button>`
}
function libraryEntry(i){
  return `<article class="panel library-entry">${itemLink(i)}${studySections(i,true)}</article>`
}
const bySubject=()=>db.items.filter(i=>!subject||(i.subject||'未分类')===subject)
function subjectBar(){
  const counts=new Map(defaultSubjects.map(s=>[s,0]))
  const isPoints=page==='points',done=new Set(db.learnedPoints),allPoints=new Set(),byCourse=new Map()
  for(const i of db.items){
    const name=i.subject||'未分类'
    if(isPoints){
      if(!byCourse.has(name))byCourse.set(name,new Set())
      for(const p of i.points)if(done.has(p)===(pointMode==='learned')){
        allPoints.add(p)
        byCourse.get(name).add(p)
      }
      counts.set(name,byCourse.get(name).size)
    }else counts.set(name,(counts.get(name)||0)+1)
  }
  if(subject&&!counts.has(subject))subject=''
  return `<div class="subjects" role="group" aria-label="按科目筛选">${[['',isPoints?allPoints.size:db.items.length],...counts].map(([name,count])=>
    btn('subject',esc(name||'全部')+' <span>'+count+'</span>','','subject'+(name===subject?' active':''),`data-subject="${esc(name)}" aria-pressed="${name===subject}"`)).join('')}</div>`
}
function filtered(){
  return bySubject().filter(i=>(!cause||i.mistake?.kind===cause)&&(!selected||[i[mode]].flat().includes(selected))&&[i.original_text,i.ai_explanation,i.kept?.text,i.mistake?.kind,i.mistake?.note,i.subject,i.chapter,i.collectedOn,...i.methods,...i.points].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
}
function results(){
  const items=filtered()
  if(subject&&!bySubject().length)return empty('还没有收录'+esc(subject)+'的题目',newBtn())
  return items.length?`<div class="library-list">${items.map(libraryEntry).join('')}</div>`:empty(db.items.length?'没有找到匹配的题目':'题库还是空的',db.items.length?btn('reset','清除筛选','','outline'):newBtn())
}
function library(){
  const bar=subjectBar()
  const labels=cleanList(bySubject().flatMap(i=>i[mode]))
  if(cause&&!bySubject().some(i=>i.mistake?.kind===cause))cause=''
  return intro('题库',`已收录 ${db.items.length} 道题`,newBtn())+bar+recordPanel(bySubject(),cause)+
  `<section class="panel filters"><div class="between"><div class="tabs">${['methods','chapter'].map(k=>btn('mode','按'+names[k],'',k===mode?'active':'',`data-k="${k}"`)).join('')}</div>
   <label class="search">${ic('search')}<input id="search" placeholder="搜索题目、标签或日期" aria-label="搜索题库" value="${esc(q)}"></label></div>
    <div class="chips">${['',...labels].map(t=>btn('filter',esc(t)||'全部','','chip '+(t===selected?'active':''),`data-val="${esc(t)}"`)).join('')}${btn('printList','导出 PDF','file','link export-list')}</div></section><div id="results">${results()}</div>`
}
function pointGroups(){
  const groups=new Map(),done=new Set(db.learnedPoints)
  for(const item of bySubject())for(const point of item.points){
    if(!groups.has(point))groups.set(point,{point,done:done.has(point),items:[]})
    groups.get(point).items.push(item)
  }
  return [...groups.values()].sort((a,b)=>b.items.length-a.items.length)
}
function pointResults(groups=pointGroups()){
  const term=pointQuery.trim().toLowerCase(),learned=pointMode==='learned'
  const entries=groups.filter(g=>g.done===learned&&g.point.toLowerCase().includes(term))
  if(!entries.length){
    if(term)return empty('没找到匹配的知识点',btn('clearPointSearch','清除搜索','','outline'))
    if(learned)return empty('还没有移出的知识点')
    if(groups.length)return empty('清单已清空，可以在「已移出」中找回。')
    return empty('保存带有知识点的错题后，这里会自动汇总。',db.items.length?btn('nav','去题库补充知识点','library','outline','data-page="library"'):newBtn())
  }
  if(pointMode==='map')return pointMap(entries)
  return `<div class="panel point-list">${entries.map(({point,items})=>{
    const attr='data-point="'+esc(point)+'"',open=point===openPoint
    return `<section class="point-row"><div class="between">
      <button class="point-title" data-act="pointItems" ${attr} aria-expanded="${open}">
      <span>${math(point)}</span><small>${items.length} 道相关错题 ${ic('down')}</small></button>
      ${btn('movePoint',learned?'移回清单':'我会了',learned?'redo':'check','outline',attr)}</div>
      ${open?items.map(itemLink).join(''):''}</section>`
  }).join('')}</div>`
}
function points(){
  const bar=subjectBar()
  const groups=pointGroups(),done=groups.filter(g=>g.done).length
  const search=`<label class="search">${ic('search')}<input id="point-search" aria-label="搜索知识点" placeholder="搜索知识点" value="${esc(pointQuery)}"></label>`
  const results=`<div id="point-results">${pointResults(groups)}</div>`
  if(fullMap)return `<div class="map-tools between"><h2>${ic('tree')}知识点大图</h2>${search}
    ${btn('expandMap','退出大图','close','outline small')}</div>`+bar+results
  const tabs=[['map','大图','tree'],['list','还不会 '+(groups.length-done)],['learned','已移出 '+done]]
  return intro('不会的知识点','点知识点看原题，点「我会了」移出同名知识点。')+bar+
    `<section class="panel filters point-filters"><div class="between">
      <div class="tabs">${tabs.map(([key,title,icon])=>btn('pointTab',title,icon,pointMode===key?'active':'',`data-view="${key}" aria-pressed="${pointMode===key}"`)).join('')}</div>
      <div class="row">${search}${pointMode==='map'?btn('expandMap','放大查看','expand','link'):''}</div>
    </div></section>`+results
}
function book(){
  const bar=subjectBar(),entries=formulaBook(bySubject())
  return intro('公式本',`从题库汇总的 ${entries.length} 条公式，点击使用题数查看相关题目。`)+bar+
   (entries.length?`<div class="book-grid">${entries.map((g,n)=>`<article class="panel book-card">
    <div class="row">${g.unchecked?badge('待核对','amber'):''}${g.related?badge('疑似相关','blue'):''}</div>
    ${formula({...g.formula,example:''})}
    ${btn('related',g.ids.length+' 题用过 '+ic('down'),'','related',`data-index="${n}" aria-expanded="${openGroup===n}"`)}
    ${openGroup===n?g.ids.map(id=>itemLink(db.items.find(i=>i.id===id))).join(''):''}
    </article>`).join('')}</div>`:empty('还没有收录公式',newBtn()))
}
const parts=[['thought','思路'],['solution','解答'],['formulas','公式'],['points','知识点']]
function generatedAnswer(i){
  return `<section class="overview ai generated"><h3>${ic('sparkle')}AI 讲解 · 非原文</h3>
    <small>原题未附解答，以下内容由 AI 生成，请核对。</small>
    <div class="prose reading-text">${reading(i.ai_explanation)}</div></section>`
}
function reviewSections(i){
  return passage(i,'question',true)+(i.ai_explanation?generatedAnswer(i):'')+overview(i,true,db.config.aiEnabled)+passage(i,'solution',true)+
  `<section class="part"><div class="between"><h3>所用公式</h3>${btn('addFormula','添加公式','plus','link')}</div>
  <div class="muted fine">公式整理 · 非原文摘录</div>
  <div id="equations">${formulaList(i,true)}</div></section>`
}
function studySections(i,mini=false){
  return `<div class="study-tabs${mini?' mini':''}" role="group" aria-label="题目分栏">${parts.map(([key,name],n)=>{
    const active=!mini&&studyPart===key
    const attrs=`data-id="${i.id}" data-key="${key}"`+(mini?'':` aria-pressed="${active}" aria-controls="study-content"`)
    return btn(mini?'detail':'study',`<span>0${n+1}</span>${name}`,'',active?'active':'',attrs)
  }).join('')}</div>`
}
function studyContent(i){
  if(studyPart==='solution')return i.ai_explanation?generatedAnswer(i):passage(i,'solution',false)
  if(studyPart==='formulas')return '<div class="formula-content"><small>公式整理 · 非原文摘录</small>'+formulaList(i,false)+'</div>'
  if(studyPart==='points'){
    const items=i.points.map(p=>`<div class="point-summary">${ic('bulb')}<strong>${math(p)}</strong>${db.learnedPoints?.includes(p)?badge('已移出'):''}</div>`).join('')
    return `<section class="point-summary-list">${items||'<p class="muted">暂未提取到知识点，可在编辑中补充。</p>'}
      ${i.methods.length?`<div class="row"><small>本题解法</small>${i.methods.map(m=>badge(m)).join('')}</div>`:''}
      ${btn('nav','查看知识点清单','points','link','data-page="points"')}</section>`
  }
  if(i.ai_explanation&&!i.thought){
    const first=i.ai_explanation.trim().replace(/^#{1,6}[^\n]*\n+/,'').split(/\n\s*\n|\n(?=##)/)[0]
    return `<div class="overview ai"><small>AI 讲解 · 非原文</small><div class="prose reading-text">${reading(first)}</div></div>`
  }
  return overview(i,false,db.config.aiEnabled)||'<p class="muted">原文没有单独的思路，可以直接看解答。</p>'
}
function formulaList(i,review) {
  if(!i.formulas.length)return '<p class="muted">未收录公式</p>'
  if(review)return i.formulas.map(formulaEdit).join('')
  const cards=scope=>i.formulas.filter(f=>f.scope===scope).map(formula).join('')
  const result=cards('result'),extra=cards('supplement')
  return cards(undefined)+
    (result?`<section class="scope"><h3>本题结果</h3><small>仅适用于这道题，未收入公式本。</small>${result}</section>`:'')+
    (extra?`<section class="scope"><h3>AI 补充</h3><small>以下小问原解答未展开，请核对后使用。</small>${extra}</section>`:'')
}
function review(){
  const i=active()
  return `<div class="reading">${btn('leave',editing?'返回详情':'返回原文','back','quiet')}
    ${intro(editing?'编辑题目':'核对并保存','摘录只能从原文重新选择。分类和公式可以直接修改。')}
    ${i.pending.length?'<div class="warning">这一段没能自动切分，请自己划一下。待确认的部分有 '+i.pending.map(k=>names[k]).join('、')+'。</div>':''}
    ${source(i)}
    <div class="panel detail">${keptEditor(editorNotes(),i.id)}${diagram(i.figure)}${reviewSections(i)}${classification(i,db.tags)}</div>
    ${feedback()}
    <div class="bottom between"><span>${i.pending.length?'请先确认原文片段':'保存不会再次调用模型'}</span>${btn('save',editing?'保存修改':'保存到题库','save','primary',i.pending.length?'disabled':'')}</div></div>`
}
function detail(){
  const i=current()
  if(!i)return library()
  const figure=i.figure||(db.config.profile?.figures!==false&&exampleMatrix(i))
  return `<div class="reading"><div class="between detail-nav">${btn('back','返回'+pages[back],'back','quiet')}<div class="row">
    ${btn('printOne','导出 PDF','file','link small')}${btn('edit','编辑','edit','outline small')}${btn('delete','删除','bin','link danger')}</div></div>
   <article class="panel detail study"><div class="question-block">${tags(i)}
   <div class="between question-heading"><h3>题目</h3>
     ${i.question.trim()?btn('practice','举一反三','sparkle','practice-btn','aria-haspopup="dialog" title="点此用 DeepSeek 生成同类题，已有练习可直接查看"'):''}
   </div><div class="prose reading-text">${reading(i.question)||'缺少题目'}</div></div>
   ${studySections(i)}<div class="study-tools row">
     ${btn('ask','追问','sparkle','small link','aria-haspopup="dialog"')}
     ${btn('figure',figure?'查看配图':'辅助配图','image','small link')}
     ${btn('diagnose',i.mistake?'我的错因':'分析错因','edit','small link')}
   </div>
   ${keptPanel(i)}${checksPanel(i)}<div id="study-content">${studyContent(i)}</div>
   <div id="study-figure" ${['thought','solution'].includes(studyPart)?'':'hidden'}>${diagram(figure,!i.figure)}
     ${figure?btn('draw',i.figure?'更换或移除配图':'用 AI 生成其他配图','','link small'):''}</div>
   ${progress()}${feedback()}</article>${connections(i,db.items)}${source(i)}</div>`
}
function settings(){
  const c=db.config
  return intro('设置','管理整理方式、分类标签和本机题库。')+
    `${db.damaged?`<div class="warning">${esc(db.damaged)}</div>`:''}<div class="settings-grid">
     <div class="stack">${profilePanel(c,db.items)}
     <section class="panel set-card form-stack"><h2>${ic('sparkle')}DeepSeek</h2>
     <div><p class="fine">${c.masked?'API key 来源为'+c.source+'　'+esc(c.masked):'还没配 key，仍可浏览已保存的题目。'}</p>
      <details class="access-edit" id="key-edit" ${c.masked?'':'open'}>
      <summary>${c.source==='环境变量'?'设置备用 API key':c.masked?'更换 API key':'填写 API key'}</summary>
      <label for="key">DeepSeek API key</label><input type="password" id="key" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="请勿填写错题本访问口令">
      ${c.source==='环境变量'?'<p class="fine">环境变量优先，通常无需填写。备用 key 仅在环境变量为空时生效。</p>':''}</details></div>
     <label>模型<select id="model">${options(c.models,c.model)}</select></label>
     <div class="between"><label for="ai">AI 思路视图</label><input id="ai" type="checkbox" role="switch" ${c.aiEnabled?'checked':''}></div>
     <small>仅在有解答且缺少原文思路时生成。关闭并保存会清除题库中的 AI 思路。</small>
     <div class="row">${btn('config','保存设置','save','primary')}${btn('test','测试连接','','outline','data-model')}</div>
     <small>测试使用当前已生效的配置。图片识别使用 DeepSeek Flash，更改后请先保存。</small>${progress()}${feedback()}</section></div>
     <div class="stack">
     <section class="panel set-card form-stack">
     <div class="between"><h2>${ic('shield')}访问口令</h2>${btn('forget','退出并忘记我','','link')}</div>
     <details class="access-edit"><summary>修改访问口令</summary>
     <form id="change-access" class="form-stack">
     <small>修改后，本浏览器可以继续使用。其他设备需要重新输入口令。</small>
     <label>当前口令<input type="password" id="current-pass" required autocomplete="current-password"></label>
     <label>新口令<input type="password" id="new-pass" required autocomplete="new-password"></label>
     <label>确认新口令<input type="password" id="repeat-pass" required autocomplete="new-password"></label>
     <div class="error" role="alert"></div>
     <button class="primary" type="submit">保存新口令</button>
     </form></details></section>
     <section class="panel set-card form-stack"><h2>${ic('tag')}标签合并</h2>
     <select aria-label="标签类型" id="kind">${groups.map(k=>`<option value="${k}" ${tagKind===k?'selected':''}>${names[k]}</option>`).join('')}</select>
     <div class="two"><label>原标签<select id="from">${options(db.tags[tagKind])}</select></label>
     <label>合并到<select id="to">${options(db.tags[tagKind],db.tags[tagKind][1])}</select></label></div>
     ${db.tags[tagKind].length>1?btn('merge','查看影响并合并','','outline'):'<small>这个分类下需要至少两个标签。</small>'}</section>
     <section class="panel set-card"><h2>${ic('redo')}备份与恢复</h2>
     <p class="fine">每次更改前自动备份，最多保留 20 份，最新的在最前面。</p>
     <div class="backup-list">${backupList.map((b,n)=>`<div class="between"><span>备份 ${String(n+1).padStart(2,'0')} · ${b.count===null?'文件损坏':b.count+' 道题'}</span>${btn('restore','恢复','','link',`data-n="${n}" ${b.count===null?'disabled':''}`)}</div>`).join('')||'<p class="muted">暂无历史备份</p>'}</div>
     </section></div></div>`
}
function render(start=false){
  selectedText=''
  document.body.classList.toggle('full-map',fullMap&&page==='points'&&!focusId)
  topbar.innerHTML=heading()
  document.title=pages[page]+' · 拾题 1.1'
  main.innerHTML=active()?review():focusId?detail():({collect:capture,library,points,formulas:book,settings})[page]()
  if(oldServer()&&!fullMap){
    const note=document.createElement('div')
    note.className='warning upgrade-note'
    note.setAttribute('role','status')
    note.textContent=upgradeNote
    main.prepend(note)
    if($('#profile'))$('#profile').hidden=true
  }
  addPictures=bindKept(editorNotes(),editing?.id)
  if(page==='collect'&&!draft){
    updateInput()
    if(inputFault)showProblem(inputFault,'organize')
  }
  if(start)window.scrollTo(0,0)
}
function openItem(id,key='thought') {
  page=back
  focusId=id
  editing=null;studyPart=key
  render(true)
}
function updateInput(){
  if(!$('#input'))return
  $('#input').value=input
  $('#words').textContent=input.length+' 字'
  $('[data-act="clear"]').hidden=!input
}
function scan(files=[]){
  const field=$('#input')
  if(!field||field.readOnly||busy||$('#recognition[open]'))return
  if(oldServer())return showProblem(upgradeNote)
  if($('#kept-editor')?.dataset.loading)return toast('正在读取必留图片，请稍等。')
  openRecognition(files,api,(text,images)=>{
    if(!field.isConnected)throw Error('收题页已变化，请重新打开图片识别。')
    const next=input.trim()?input+'\n\n'+text:text
    if(next.length>field.maxLength)throw Error('合并后超过 10 万字，请缩短识别文字。')
    if(images.length)addPictures(images)
    input=next;inputFault='';showProblem('');updateInput()
    field.scrollTop=field.scrollHeight
    toast('已填入原文。核对并补充后，再点「开始整理」。')
  })
}
function sync(){
  if(active()){readMeta(active());readFormulas(active())}
}
function refreshFormula(i) {
  $('#equations').innerHTML=formulaList(i,true)
}
async function act(el){
  const {act:a,field:k,n}=el.dataset
  if(busy||el.disabled)return
  if($('#kept-editor')?.dataset.loading)return toast('正在读取图片，请稍等。')
  sync()
  problem='';retry=''
  if($('#feedback'))$('#feedback').innerHTML=''
  const i=current(),editor=el.closest('.formula-editor'),idx=Number(editor?.dataset.idx)
  const f=i?.formulas[idx]
  switch(a){
    case 'init':return init()
    case 'nav':
      if(editing&&!confirm('离开编辑页会放弃未保存的修改，确定离开？'))return
      page=el.dataset.page;editing=null;focusId=0;subject='';openGroup=null
      if(page==='library') {q='';selected='';cause=''}
      if(page==='points'){pointMode='map';fullMap=false;pointQuery='';openPoint=''}
      await reload()
      return render(true)
    case 'clear':input='';inputFault='';updateInput();$('#input').focus();return
    case 'recognize':return scan()
    case 'paste':
      try{
        const {text:str,files}=await readClipboard()
        if(files.length)return scan(files)
        if(!str)throw Error()
        if(str.length>100000)return showProblem('题解过长，请只粘贴一道题。')
        input=str;inputFault='';updateInput()
      }catch{$('#input').focus();toast('请在原文框里长按粘贴，或使用 Ctrl + V。')}
      return
    case 'manual':
    case 'organize':{
      if(!input.trim()){$('#input').focus();return showProblem('请先粘贴一道题解。')}
      $('#input').readOnly=true
      const manual=a==='manual'
      const autoSave=saveAfterOrganize&&!manual
      $('#auto-save').disabled=true
      const useKept=!manual&&!!kept.useKept&&!!kept.text.trim()
      const payload={original_text:input,manual,autoSave,useKept}
      if(autoSave&&hasKept(kept))payload.kept={text:kept.text,images:kept.images}
      else if(useKept)payload.kept={text:kept.text,images:[]}
      $('#kept-editor').disabled=true
      const r=await model('organize','organize',payload,manual?'正在读取原文…':autoSave?'正在整理，完成后自动保存…':'正在整理原文…')
      if($('#kept-editor'))$('#kept-editor').disabled=false
      if($('#input'))$('#input').readOnly=false
      if($('#auto-save'))$('#auto-save').disabled=false
      if(!r)return
      if(r.id){
        await reload()
        input='';kept=emptyKept();inputFault='';pack=null;draft=null;back='library';selected='';q='';subject=''
        openItem(r.id,db.items.find(x=>x.id===r.id)?.ai_explanation?'solution':'thought')
        return toast(r.added?'必留内容已加入原题，未重复整理':r.duplicate?'已打开题库里的原题，没有重复保存':'已整理并保存到题库')
      }
      inputFault='';pack=r;draft={...structuredClone(pack.draft),confirmed:[]}
      render(true)
      if(manual)toast('已按原文标题分段，请核对片段并填写知识点。')
      return
    }
    case 'leave':
      if(editing&&!sameNotes(editing)&&!confirm('放弃本次对必留内容的修改？'))return
      if(editing)editing=null
      else{draft=null;pack=null}
      return render(true)
    case 'raw':{
      const raw=el.getAttribute('aria-pressed')!=='true'
      el.setAttribute('aria-pressed',String(raw))
      el.textContent=raw?'看排版':'看原文'
      $('#solution-whole').classList.toggle('reading-text',!raw)
      $('#solution-whole').innerHTML=raw?esc(i.solution):reading(i.solution)
      return
    }
    case 'select':return pick(i,k,()=>{
      render()
      $('#part-'+k)?.scrollIntoView({block:'center'})
    })
    case 'toggleTag':{
      const {key,tag}=el.dataset
      i[key]=i[key].includes(tag)?i[key].filter(v=>v!==tag):[...i[key],tag]
      $('#meta-'+key).value=i[key].join('，')
      el.classList.toggle('active',i[key].includes(tag));return
    }
    case 'addFormula':
      i.formulas.push({latex:'',note:'',condition:'',symbols:[],open:true})
      refreshFormula(i);$('.formula-editor:last-of-type textarea')?.focus();return
    case 'dropFormula':i.formulas.splice(idx,1);return refreshFormula(i)
    case 'doneFormula':f.open=false;return refreshFormula(i)
    case 'symbol':f.symbols.push({symbol:'',meaning:''});return refreshFormula(i)
    case 'dropSymbol':f.symbols.splice(Number(el.closest('[data-sym]').dataset.sym),1);return refreshFormula(i)
    case 'save':{
      if(i.formulas.some(v=>!v.latex.trim()))return showProblem('请填写或移除空公式。')
      const data={...metadata(i),ranges:i.ranges,confirmed:i.confirmed,enabled:i.steps_visual?.enabled===true,version:i.version}
      const notes=editorNotes()
      data.kept={text:notes.text,images:notes.images}
      if(editing&&i.collectedOn!==undefined)data.collectedOn=i.collectedOn
      for(const key of fields)data[key]=i[key]
      let result
      $('#kept-editor').disabled=true
      try{
        if(editing)result=await api('items/'+i.id,data,'PUT')
        else {
          try{result=await api('items',{...pack,...data})}
          catch(e){
            if(!e.duplicateOf)throw e
            if(!confirm('这份原文已在题库里。确定要再保存一份吗？取消后会保留当前草稿。'))return
            result=await api('items',{...pack,...data,duplicateOf:e.duplicateOf})
          }
        }
      }finally{if($('#kept-editor'))$('#kept-editor').disabled=false}
      if(!editing){input='';kept=emptyKept();draft=null;pack=null;back='library';selected='';q=''}
      editing=null
      await reload()
      openItem(i.id||result.id);toast('题目已保存');return
    }
    case 'subject':
      subject=el.dataset.subject;selected='';cause='';openGroup=null;openPoint='';pointQuery='';q=''
      return render()
    case 'cause':cause=el.dataset.cause;render();$('.records').open=true;return
    case 'similar':return openItem(Number(el.dataset.id))
    case 'printOne':return exportPDF([i])
    case 'printList':return filtered().length?exportPDF(filtered()):toast('当前筛选下没有可导出的题目。')
    case 'preferences':{
      const hint=$('#pref-hint')
      try{
        const {profile}=await api('profile',{profile:readProfile()},'PUT')
        db.config.profile=profile
        $('#profile').outerHTML=profilePanel(db.config,db.items)
        $('#pref-hint').textContent='已保存，下一次整理和讲解时生效。'
        toast('学习偏好已保存')
      }catch(e){hint.className='error';hint.textContent=e.message}
      return
    }
    case 'figure':
    case 'draw':
    case 'diagnose':
    case 'ask':{
      if(a==='figure'&&$('#study-figure .teaching-figure')){
        $('#study-figure').hidden=false
        $('#study-figure').scrollIntoView({block:'center'})
        return
      }
      if(oldServer())return toast(upgradeNote)
      const mode=a==='draw'?'figure':a
      const selection=selectedText||selectedPassage()
      selectedText=''
      return tutor(i,mode,selection,api,async()=>{
        await reload();render()
        const figure=$('#study-figure')
        if(mode!=='diagnose'&&figure){figure.hidden=false;figure.scrollIntoView({block:'center'})}
        toast('已更新本题')
      })
    }
    case 'mode':mode=el.dataset.k;selected='';return render()
    case 'filter':selected=el.dataset.val;return render()
    case 'reset':q='';selected='';subject='';cause='';return render()
    case 'detail':
      if(page==='points')pointScroll=window.scrollY
      back=page;openItem(Number(el.dataset.id),el.dataset.key)
      if(el.dataset.key)$('.study-tabs')?.scrollIntoView({block:'start'})
      return
    case 'back':
      focusId=0;page=back;render(true)
      if(back==='points')window.scrollTo(0,pointScroll)
      return
    case 'practice':return openPractice(i,api)
    case 'study':{
      studyPart=el.dataset.key
      for(const b of document.querySelectorAll('[data-act="study"]')){
        b.classList.toggle('active',b===el)
        b.setAttribute('aria-pressed',String(b===el))
      }
      $('#study-content').innerHTML=studyContent(i)
      $('#study-figure').hidden=!['thought','solution'].includes(studyPart)
      $('.study-tabs').scrollIntoView({block:'start'})
      return
    }
    case 'pointTab':pointMode=el.dataset.view;pointQuery='';openPoint='';return render()
    case 'expandMap':fullMap=!fullMap;return render(true)
    case 'mapPoint':{
      const point=el.dataset.point,items=bySubject().filter(x=>x.points.includes(point))
      const shared=new Set(db.items.filter(i=>i.points.includes(point)).map(i=>i.subject)).size>1
      return showMapPoint(point,items,itemLink,shared)
    }
    case 'clearPointSearch':pointQuery='';return render()
    case 'pointItems':
      openPoint=openPoint===el.dataset.point?'':el.dataset.point
      $('#point-results').innerHTML=pointResults()
      return
    case 'movePoint':{
      const learned=pointMode==='learned'
      const point=el.dataset.point,ids=db.items.filter(x=>x.points.includes(point)).map(x=>x.id)
      await api('points',{point,ids,learned:!learned},'PUT')
      if(openPoint===point)openPoint=''
      await reload()
      render()
      return toast(learned?'已移回「还不会」':'已移出，可在「已移出」中移回')
    }
    case 'related':openGroup=openGroup===Number(el.dataset.index)?null:Number(el.dataset.index);return render()
    case 'edit-kept':
    case 'edit':
      editing={...structuredClone(i),kept:structuredClone(i.kept||emptyKept()),confirmed:[],pending:[],steps_visual:structuredClone(i.steps_visual||{enabled:false,hints:[]})}
      render(true)
      if(a==='edit-kept')$('#kept-text').focus()
      return
    case 'delete':
      if(!confirm('确认删除这道题及其原始输入？'))return
      await api('items/'+i.id,{confirm:true,version:i.version},'DELETE')
      focusId=0;openGroup=null;await reload();render(true);return toast('题目已删除')
    case 'regenerate':{
      const r=await model('regenerate','items/'+i.id+'/thought',{version:i.version},'正在从解答整理 AI 思路…')
      if(r){await reload();render();toast('已更新大致思路，请对照解答核实。')}
      return
    }
    case 'forget':
      if((input||draft||hasKept(kept))&&!confirm('退出会丢失未保存的收题内容，确定退出？'))return
      await api('access',{},'DELETE')
      input='';kept=emptyKept()
      return location.reload()
    case 'config':{
      const aiEnabled=$('#ai').checked
      if(!aiEnabled&&db.config.aiEnabled&&!confirm('关闭后，将清除题库内已有的 AI 思路。确认关闭？'))return
      const key=$('#key-edit').open?$('#key').value:''
      $('#key').value=''
      await api('config',{key:key||undefined,aiEnabled,model:$('#model').value},'PUT')
      await reload();render();return toast('设置已保存')
    }
    case 'test':
      if(await model('test','test',{},'正在测试连接…'))toast('连接成功，当前模型可正常输出 JSON。')
      return
    case 'merge':{
      const info={group:tagKind,from:$('#from').value,to:$('#to').value}
      const plan=await api('tags/merge',info)
      if(!confirm(`将「${info.from}」合并到「${info.to}」，影响 ${plan.count} 道题。确认合并？`))return
      await api('tags/merge',{...info,stamp:plan.stamp,confirm:true})
      selected='';await reload();render();return toast('标签已合并')
    }
    case 'restore':{
      const b=backupList[Number(n)]
      if(!confirm(`恢复备份 ${Number(n)+1} 中的 ${b.count} 道题？恢复前将保留当前题库。`))return
      await api('restore',{confirm:true,name:b.name,stamp:b.stamp})
      selected='';openGroup=null;await reload();render(true);return toast('题库已恢复')
    }
  }
}
let acting=false
main.addEventListener('pointerdown',e=>{
  if(e.target.closest('[data-act="ask"]'))selectedText=selectedPassage()
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('full-map')&&!$('dialog[open]')&&!acting&&!$('#access')){
    fullMap=false;render(true)
  }
})
main.addEventListener('submit',async e=>{
  const form=e.target
  if(form.id!=='change-access')return
  e.preventDefault()
  if(acting||busy)return
  const error=form.querySelector('.error'),nextToken=$('#new-pass').value
  if(draft){error.textContent='请先回到收题页，保存或放弃正在核对的题目。';return}
  if(nextToken!==$('#repeat-pass').value){error.textContent='两次输入的新口令不一致。';return}
  acting=true
  error.textContent=''
  try{
    await api('access',{token:$('#current-pass').value,nextToken},'PUT')
    form.reset()
    form.closest('details').open=false
    toast('口令已修改，其他设备需要重新输入。')
    await reload()
  }catch(err){
    if(form.isConnected&&form.closest('details').open)error.textContent=err.message
    else toast(err.message)
  }finally{acting=false}
})
const sameNotes=i=>JSON.stringify(i.kept)===JSON.stringify(db.items.find(x=>x.id===i.id)?.kept||emptyKept())
window.addEventListener('beforeunload',e=>{
  if(input||hasKept(kept)||(editing&&!sameNotes(editing))||$('#kept-editor')?.dataset.loading||$('#recognition[open]')){
    e.preventDefault()
    e.returnValue=true
  }
})
document.addEventListener('click',async e=>{
  const column=e.target.closest('[data-column]')
  if(column){
    const demo=column.closest('.column-demo')
    for(const button of demo.querySelectorAll('button')){
      button.classList.toggle('active',button===column)
      button.setAttribute('aria-pressed',String(button===column))
    }
    demo.querySelectorAll('.column-eq').forEach((eq,n)=>eq.hidden=n!==Number(column.dataset.column))
    return
  }
  const picture=e.target.closest('.see-picture')
  if(picture&&!acting)return showPicture(picture.querySelector('img'))
  const el=e.target.closest('button[data-act]')
  if(!el||acting)return
  const modal=el.closest('dialog')
  if(modal){
    if(!modal.matches('.point-dialog')||!['detail','movePoint'].includes(el.dataset.act))return
    modal.close()
  }
  acting=true
  try{await act(el)}catch(err){showProblem(err.message)}
  finally{acting=false}
})
main.addEventListener('dragover',e=>{
  if(e.target.id==='input'&&e.dataTransfer.types.includes('Files'))e.preventDefault()
})
main.addEventListener('drop',e=>{
  if(e.target.id!=='input'||!e.dataTransfer.files.length)return
  e.preventDefault()
  scan(Array.from(e.dataTransfer.files))
})
main.addEventListener('paste',e=>{
  if(e.target.id!=='input'||e.target.readOnly)return
  const field=e.target,pasted=e.clipboardData?.getData('text/plain')
  if(e.clipboardData?.files.length&&!pasted){
    e.preventDefault()
    return scan(Array.from(e.clipboardData.files))
  }
  if(pasted&&field.value.length-(field.selectionEnd-field.selectionStart)+pasted.length>100000){
    e.preventDefault()
    return showProblem('题解超过 10 万字，请只粘贴一道题。')
  }
})
main.addEventListener('input',e=>{
  if(e.target.id==='input'){
    input=e.target.value;inputFault='';showProblem('')
    $('#words').textContent=input.length+' 字';$('[data-act="clear"]').hidden=!input
  }
  if(e.target.id==='search'){q=e.target.value;$('#results').innerHTML=results()}
  if(e.target.id==='point-search'){pointQuery=e.target.value;$('#point-results').innerHTML=pointResults()}
  if(e.target.id.startsWith('meta-')){
    const k=e.target.id.slice(5), values=cleanList(e.target.value.split(/[,，、]/))
    for(const b of main.querySelectorAll('[data-key="'+k+'"]'))b.classList.toggle('active',values.includes(b.dataset.tag))
  }
  const ed=e.target.closest('.formula-editor')
  if(ed){
    readFormulas(active())
    const j=ed.dataset.idx
    $('#formula-'+j).innerHTML=formula(active().formulas[j])
  }
})
main.addEventListener('change',e=>{
  if(e.target.id==='auto-save'){
    saveAfterOrganize=e.target.checked
    if($('#kept-hint'))$('#kept-hint').hidden=!saveAfterOrganize||!hasKept(kept)
    try{localStorage.setItem('saveAfterOrganize',saveAfterOrganize?'on':'off')}catch{}
  }
  if(e.target.id==='kind'){
    tagKind=e.target.value
    for(const key of ['from','to'])$('#'+key).innerHTML=options(db.tags[tagKind],db.tags[tagKind][key==='to'?1:0])
    const el=$('#kind').closest('section')
    el.lastElementChild.outerHTML=db.tags[tagKind].length>1?btn('merge','查看影响并合并','','outline'):'<small>这个分类下需要至少两个标签。</small>'
  }
})
init()
