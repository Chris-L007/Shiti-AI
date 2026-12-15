import {esc,ic,reading,math,formula} from './view.js'
import {diagram} from './diagram.js'

function pageFor(i,opts){
  const heading=[i.subject,i.chapter,i.collectedOn].filter(Boolean).join(' · ')
  const section=(name,html)=>html?`<section><h3>${name}</h3>${html}</section>`:''
  const prose=text=>text?`<div class="prose reading-text">${reading(text)}</div>`:''
  const notes=i.kept
  return `<article class="print-problem"><small>拾题 1.1　${esc(heading)}</small>
    ${section('题目',prose(i.question))}
    ${opts.explain?section('思路',prose(i.thought||i.ai_thought?.summary))+diagram(i.figure)+
      section(i.solution?'原文解答':'AI 讲解 · 请核对',prose(i.solution||i.ai_explanation)):''}
    ${opts.formulas?section('公式',i.formulas.map(formula).join(''))+section('知识点',i.points.map(v=>math(v)).join('　')):''}
    ${opts.notes&&notes?section('必留内容',prose(notes.text)+notes.images.map(name=>`<img alt="必留图片" src="/api/items/${i.id}/images/${name}">`).join('')):''}
    ${opts.notes&&i.mistake?section('错因 · '+esc(i.mistake.kind),prose(i.mistake.note)):''}
    </article>`
}

export function exportPDF(items){
  const dialog=document.createElement('dialog')
  dialog.className='tutor'
  dialog.setAttribute('aria-label','导出 PDF')
  dialog.innerHTML=`<div class="between"><h2>${ic('file')}导出 PDF</h2><button class="quiet" id="pdf-close">关闭</button></div>
    <small>每题另起一页。在系统打印窗口选择「另存为 PDF」。</small>
    <div class="print-choices">${items.map((i,n)=>`<label><input type="checkbox" value="${n}" checked>
      <span>${esc(i.subject)}　${esc(i.question.slice(0,80))}</span></label>`).join('')}</div>
    <div class="row"><button class="link" id="pdf-all">全选</button><button class="link" id="pdf-none">清空选择</button></div>
    <div><h3>除题目外，另附</h3><label class="inline"><input type="checkbox" id="pdf-explain" checked>思路、辅助图和解答</label>
      <label class="inline"><input type="checkbox" id="pdf-formulas" checked>公式和知识点</label>
      <label class="inline"><input type="checkbox" id="pdf-notes">个人笔记、必留图片和错因</label></div>
    <p class="error" role="alert"></p><button class="primary" id="pdf-go">打开打印预览</button>`
  document.querySelector('main').append(dialog)
  const get=k=>dialog.querySelector('#pdf-'+k)
  const checks=[...dialog.querySelectorAll('.print-choices input')]
  get('all').onclick=()=>checks.forEach(c=>c.checked=true)
  get('none').onclick=()=>checks.forEach(c=>c.checked=false)
  get('close').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  get('go').onclick=async()=>{
    const selected=checks.filter(c=>c.checked).map(c=>items[Number(c.value)])
    const error=dialog.querySelector('[role=alert]')
    if(!selected.length){error.textContent='请至少选一道题。';return}
    get('go').disabled=true
    error.textContent=''
    const opts=Object.fromEntries(['explain','formulas','notes'].map(k=>[k,get(k).checked]))
    document.querySelector('#print-pack')?.remove()
    const pack=document.createElement('div')
    pack.id='print-pack'
    document.body.append(pack)
    try{
      pack.innerHTML=selected.map(i=>pageFor(i,opts)).join('')
      for(const details of pack.querySelectorAll('details'))details.open=true
      await Promise.all([...pack.querySelectorAll('img')].map(img=>img.decode()))
      await document.fonts.ready
      if(!dialog.open){pack.remove();return}
      dialog.close()
      window.addEventListener('afterprint',()=>pack.remove(),{once:true})
      window.print()
    }catch{
      pack.remove()
      error.textContent='未能生成完整预览，请检查必留图片和打印功能。'
    }finally{get('go').disabled=false}
  }
  dialog.showModal()
}
