import {esc,math,reading,ic,btn,options} from './view.js'
import {profileOf,styles,causes,frequencies,relatedTo,subjectChoices,verifiedChecks} from './learning.js'
import {diagram} from './diagram.js'

export function profilePanel(config,items){
  const profile=profileOf(config.profile)
  const rows=subjectChoices(items,profile).map(subject=>{
    const p=profile.subjects.find(s=>s.subject===subject)
    return `<details class="subject-pref" data-course="${esc(subject)}"><summary>${esc(subject)} · ${esc(p?.style||'跟随通用风格')}</summary>
      <label>讲解风格<select>${options(['跟随通用风格',...styles],p?.style||'跟随通用风格')}</select></label>
      <label>本学科要求<textarea maxlength="400" rows="2" placeholder="例如，换基时写明坐标转换方向">${esc(p?.note)}</textarea></label></details>`
  }).join('')
  return `<section class="panel set-card form-stack" id="profile"><h2>${ic('bulb')}我的学习偏好</h2>
    <label>通用讲解风格<select id="pref-style">${options(styles,profile.style)}</select></label>
    <label>每次讲解都要记住<textarea id="pref-note" maxlength="600" rows="3" placeholder="例如，假设我刚高中毕业，第一次用符号先解释含义。">${esc(profile.note)}</textarea></label>
    <div><h4>按科目调整</h4>${rows}</div>
    <div><label class="inline"><input type="checkbox" id="pref-figures" ${profile.figures?'checked':''}>合适时自动配图</label>
      <label class="inline"><input type="checkbox" id="pref-memory" ${profile.memory?'checked':''}>参考我的常见错因和反复出现的知识点</label></div>
    <small>偏好在电脑和手机共用。整理与讲解会把偏好发给 DeepSeek，开启历史参考后还会发送汇总次数，不附上错因笔记。</small>
    ${btn('preferences','保存学习偏好','save','primary')}<small id="pref-hint" role="status"></small></section>`
}
export function readProfile(){
  const root=document.querySelector('#profile')
  const get=id=>root.querySelector('#pref-'+id)
  const subjects=[...root.querySelectorAll('.subject-pref')].map(row=>({subject:row.dataset.course,
    style:row.querySelector('select').value,note:row.querySelector('textarea').value}))
  if(subjects.filter(s=>s.note.trim()||styles.includes(s.style)).length>20)throw Error('最多设置 20 个科目的单独偏好。')
  return profileOf({style:get('style').value,note:get('note').value,subjects,
    figures:get('figures').checked,memory:get('memory').checked})
}
export function checksPanel(i){
  if(!i.checks?.length||!i.kept?.text)return ''
  const lines=verifiedChecks(i,i.kept.text,i.checks)
  const matched=lines.filter(c=>c.quote).length
  return `<details class="checks-panel" ${matched<lines.length?'open':''}>
    <summary>必留要求核对 · 找到 ${matched}/${lines.length} 条对应摘录</summary>
    <small>以下是 AI 标出的原句，请确认是否真正讲清。最多核对前 24 条，完整要求均保留。</small>
    ${lines.map(c=>`<div><strong>${math(c.request)}</strong>${c.quote?`<p>“${math(c.quote)}”</p>`:
      '<p class="unmatched">没有找到对应原句，可点「追问」补充讲解。</p>'}</div>`).join('')}</details>`
}
export function connections(i,items){
  const related=relatedTo(i,items)
  const mistake=i.mistake?`<aside class="panel mistake-note"><div class="between"><h3>我的错因 · ${esc(i.mistake.kind)}</h3>${btn('diagnose','修改','edit','link')}</div>
    <div class="prose">${math(i.mistake.note)}</div></aside>`:''
  return mistake+(related.length?`<section class="panel related-panel"><h3>关联错题</h3>
    ${related.map(({item,shared})=>`<button type="button" data-act="similar" data-id="${item.id}" class="related-question">
    <small>${esc(shared.slice(0,3).join(' · '))}</small><span>${math(item.question.slice(0,180))}</span></button>`).join('')}</section>`:'')
}
export function recordPanel(items,filter){
  const data=items.filter(i=>i.mistake)
  if(!data.length)return ''
  const rows=frequencies(data.map(i=>i.mistake.kind))
  const topics=frequencies(data.flatMap(i=>i.points)).slice(0,4)
  return `<details class="panel records" ${filter?'open':''}><summary>错因档案 · 已确认 ${data.length} 题${filter?' · '+esc(filter):''}</summary>
    <div class="chips">${[['',items.length],...rows].map(([cause,n])=>btn('cause',esc(cause||'全部')+' '+n,'','chip '+(filter===cause?'active':''),`data-cause="${esc(cause)}"`)).join('')}</div>
    ${topics.length?`<p>涉及知识点　${topics.map(([v,n])=>esc(v)+' × '+n).join('　')}</p>`:''}</details>`
}
export function selectedPassage(){
  const selection=window.getSelection()
  if(!selection?.rangeCount||selection.isCollapsed)return ''
  const node=selection.getRangeAt(0).commonAncestorContainer
  const el=node.nodeType===1?node:node.parentElement
  if(!el?.closest('.question-block,#study-content,.teaching-figure'))return ''
  const latex=el.closest('.katex')?.querySelector('annotation')?.textContent
  return (latex?'$'+latex+'$':selection.toString()).trim().slice(0,3000)
}

export function tutor(i,mode,selection,api,saved){
  const diagnose=mode==='diagnose',drawing=mode==='figure'
  const title=diagnose?'记录错因':drawing?'辅助配图':'追问这一步'
  const modal=document.createElement('dialog')
  modal.className='tutor'
  modal.setAttribute('aria-labelledby','tutor-title')
  modal.innerHTML=`<div class="between"><h2 id="tutor-title">${ic(diagnose?'edit':drawing?'image':'sparkle')}${title}</h2>
    <button type="button" class="quiet" id="tutor-close" aria-label="关闭">${ic('close')}</button></div>
    <p class="fine">${diagnose?'可直接记录。只有点「分析错因」才会把你的做法发给 DeepSeek。':drawing?'适合展示函数、矩阵、向量或受力关系。数据不足时会用文字解释。':'先选中题目或解答中的一句话，再打开追问，也可以直接在这里提问。'}</p>
    ${!diagnose&&!drawing?`<label>想弄懂的片段（可选）<textarea id="tutor-selection" rows="2" maxlength="3000" placeholder="粘贴公式或某一步推导">${esc(selection)}</textarea></label>`:''}
    <div id="tutor-log" aria-live="polite"></div>
    <label>${diagnose?'我的做法或错因笔记':drawing?'想看什么图（可选）':'我的问题'}
      <textarea id="tutor-query" rows="3" maxlength="2500" placeholder="${diagnose?'写出你当时是怎么算的，卡在哪一步。':drawing?'例如，用不同颜色标明矩阵的每一列。':'例如，为什么这里要按列排列？'}">${diagnose?esc(i.mistake?.note):''}</textarea></label>
    <div class="between"><small>发送本题和输入内容给 DeepSeek，消耗额度。</small>
      <button class="outline" id="tutor-send">${ic('sparkle')}${diagnose?'分析错因':drawing?'生成配图':'发送追问'}</button></div>
    <div role="status" id="tutor-status"></div>
    ${diagnose?`<label>确认错因<select id="tutor-kind"><option value="">请选择</option>${options(causes,i.mistake?.kind)}</select></label>
      <div class="between">${i.mistake?'<button class="link danger" id="tutor-remove">移除记录</button>':''}<button class="primary" id="tutor-save">保存到错因档案</button></div>`:''}
    ${drawing&&i.figure?'<button class="link danger" id="tutor-clear">移除本题配图</button>':''}
    <small>追问记录仅在本次窗口内保留。${diagnose?'可把分析复制到上面的笔记中保存。':''}</small>`
  document.querySelector('main').append(modal)
  const get=id=>modal.querySelector('#tutor-'+id),query=get('query'),status=get('status'),log=get('log')
  const controller=new AbortController(),turns=[]
  let pending=false
  function wait(value){
    pending=value
    for(const el of modal.querySelectorAll('button:not(#tutor-close),textarea,select'))el.disabled=value
  }
  function tell(s,error=false){
    status.textContent=s;status.classList.toggle('error',error)
    if(s)status.scrollIntoView({block:'nearest'})
  }
  async function save(data){
    if(pending)return
    wait(true)
    try{
      await api('items/'+i.id+'/learning',{...data,version:i.version},'PUT')
      modal.close()
      await saved()
    }catch(e){tell(e.message,true)}
    finally{wait(false)}
  }
  get('close').onclick=()=>modal.close()
  modal.onclose=()=>{controller.abort();modal.remove()}
  if(get('remove'))get('remove').onclick=()=>save({mistake:null})
  if(get('clear'))get('clear').onclick=()=>save({figure:null})
  if(diagnose)get('save').onclick=()=>{
    const kind=get('kind').value
    if(!kind)return tell('请先选择一种错因。',true)
    save({mistake:{kind,note:query.value.trim()}})
  }
  get('send').onclick=async()=>{
    if(pending)return
    const prompt=query.value.trim()
    if(!drawing&&!prompt)return tell(diagnose?'请先写出你的做法，方便判断错在哪里。':'请先输入问题。',true)
    wait(true);tell('正在生成，请稍候…')
    try{
      const data=await api('items/'+i.id+'/assist',{mode,version:i.version,selection:get('selection')?.value||'',
        query:prompt,turns:turns.slice(-3)},'POST',controller.signal)
      if(!modal.open)return
      const turn=document.createElement('article')
      turn.innerHTML=`<strong>${esc(prompt||'辅助配图')}</strong><small>AI 讲解 · 请核对</small><div class="prose reading-text">${reading(data.answer)}</div>${diagram(data.figure)}`
      if(data.figure){
        const button=document.createElement('button')
        button.className='outline small';button.textContent=i.figure?'替换本题配图':'保存为本题配图'
        button.onclick=()=>save({figure:data.figure,seal:data.seal})
        turn.append(button)
      }
      if(diagnose&&data.kind){
        get('kind').value=data.kind
        const tip=document.createElement('p')
        tip.textContent='建议归为「'+data.kind+'」，请确认后保存。'
        turn.append(tip)
      }
      if(!diagnose)query.value=''
      turns.push({question:prompt,answer:data.answer})
      log.append(turn)
      tell('')
      turn.scrollIntoView({block:'nearest'})
    }catch(e){tell(e.message,true)}
    finally{wait(false)}
  }
  modal.showModal()
}
