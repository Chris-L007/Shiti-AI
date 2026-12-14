import {names,groups,piece,conflicts,cleanList,defaultSubjects} from './core.js'
import {esc,btn,ic,options,formula} from './view.js'
const $=s=>document.querySelector(s)
export function classification(item,tags) {
  return `<section class="part"><div class="between"><h3>分类</h3><label class="inline"><input type="checkbox" id="undecided" ${item.undecided?'checked':''}>分类待定</label></div>
  ${item.id?`<label class="collection-date">收题日期<input type="date" id="collected-on" value="${esc(item.collectedOn)}" ${item.collectedOn?'required':''}></label>`:''}
  <div class="two">${groups.map(k=>{
    const many=Array.isArray(item[k])
    return `<div><label for="meta-${k}">${names[k]}${many?'<small>可多选，逗号分隔</small>':''}</label>
      <input id="meta-${k}" placeholder="填写${names[k]}" value="${esc(many?item[k].join('，'):item[k])}" list="opt-${k}">
      <datalist id="opt-${k}">${options(k==='subject'?cleanList([...defaultSubjects,...tags[k]]):tags[k])}</datalist>
      ${k==='subject'?'<small>可直接输入新科目，保存后即可按科目筛选。</small>':''}
      ${many?`<div class="chips">${tags[k].map(t=>btn('toggleTag',esc(t),'','chip '+(item[k].includes(t)?'active':''),`data-key="${k}" data-tag="${esc(t)}"`)).join('')}</div>`:''}</div>`
  }).join('')}</div></section>`
}
export function readMeta(i) {
  if(!$('#undecided'))return
  i.undecided=$('#undecided').checked
  const date=$('#collected-on')
  if(date&&(date.value||i.collectedOn!==undefined))i.collectedOn=date.value
  for(const k of groups){
    const val=$('#meta-'+k).value
    i[k]=Array.isArray(i[k])?cleanList(val.split(/[,，、\n]/)):val.trim()
  }
}

function input(f,key,title,attrs='') {
  return `<label>${title}<input data-prop="${key}" ${attrs} value="${esc(f[key])}" autocomplete="off"></label>`
}
export function formulaEdit(f,j) {
  return `<details class="formula-editor" data-idx="${j}" ${f.open?'open':''}>
    <summary>${ic('edit')}编辑公式 ${j+1}${f.note?' · '+esc(f.note):''}</summary>
    <div class="form-stack">
    <label>公式 LaTeX（不含 $）<textarea data-prop="latex" rows="2">${esc(f.latex)}</textarea></label>
    <div class="two">${input(f,'note','名称')}<label>归类<select data-prop="scope">
      <option value="" ${!f.scope?'selected':''}>通用公式</option>
      <option value="result" ${f.scope==='result'?'selected':''}>本题结果</option>
      <option value="supplement" ${f.scope==='supplement'?'selected':''}>AI 补充</option>
    </select></label></div>
    ${input(f,'condition','适用条件') }${input(f,'usage','怎么用')}
    <label>本题怎么用（仅本题展示）<textarea data-prop="example" rows="4">${esc(f.example)}</textarea></label>
    <div class="between"><b>符号含义</b>${btn('symbol','添加符号','plus','link')}</div>
    ${f.symbols.map((s,l)=>`<div class="symbol-row" data-sym="${l}">${input(s,'symbol','符号')}${input(s,'meaning','含义')}${btn('dropSymbol','','close','quiet','aria-label="移除符号"')}</div>`).join('')}
    <div class="between">${btn('dropFormula','移除公式','bin','danger link')}${btn('doneFormula','完成','check','outline')}</div></div>
    </details><div id="formula-${j}">${f.latex?formula(f):''}</div>`
}
export function readFormulas(item) {
  document.querySelectorAll('.formula-editor').forEach(el=>{
    const f=item.formulas[el.dataset.idx]
    f.open=el.open
    for(const input of el.querySelectorAll('[data-prop]')){
      const parent=input.closest('[data-sym]')
      const data=parent?f.symbols[Number(parent.dataset.sym)]:f
      data[input.dataset.prop]=input.value
    }
  })
}
export function pick(i,k,done) {
  const modal=$('#modal')
  const text=i.original_text
  // A textarea normalizes CRLF. Map every displayed caret boundary back to source.
  const pos=[0]
  for(let n=0;n<text.length;){
    n+=text.startsWith('\r\n',n)?2:1
    pos.push(n)
  }
  modal.innerHTML=`<div class="between"><h2 id="modal-title">选择${names[k]}原文</h2>${btn('cancel','','close','quiet','aria-label="关闭"')}</div>
    <p class="muted">可直接选中文字。也可以依次点选首尾两行，再用下方按钮逐字调整。</p>
    <textarea id="pick-text" readonly spellcheck="false" aria-label="原文全文"></textarea>
    <div id="lines" aria-label="按行选择"></div>
    <div class="between adjust"><div>起点 ${btn('a1','−','','outline','aria-label="起点前移"')}${btn('a2','＋','','outline','aria-label="起点后移"')}</div>
    <div>终点 ${btn('b1','−','','outline','aria-label="终点前移"')}${btn('b2','＋','','outline','aria-label="终点后移"')}</div></div>
    <label>选中片段</label><div class="prose" id="chosen"></div><div id="pick-error" class="error"></div>
    <div class="between">${btn('missing','原文没有这一段','','link')}${btn('confirm','确认片段','check','primary')}</div>`
  const area=$('#pick-text')
  area.value=text
  const lines=[]
  for(const m of area.value.matchAll(/[^\n]+/g)) if(m[0].trim()) lines.push([m.index,m.index+m[0].length])
  $('#lines').innerHTML=lines.map(([a,b],n)=>btn('line',`<b>${n+1}</b><span>${esc(area.value.slice(a,b))}</span>`,'','',`data-line="${n}"`)).join('')
  let a=0,b=0,first=null
  const sync=()=>{
    $('#chosen').textContent=piece(text,[pos[a],pos[b]])||'尚未选择'
    for(const el of $('#lines').children){
      const [x,y]=lines[el.dataset.line]
      el.classList.toggle('active',x<b&&a<y)
    }
    $('#pick-error').textContent=''
  }
  if(i.ranges[k]) [a,b]=i.ranges[k].map(n=>pos.indexOf(n))
  function select(){area.setSelectionRange(a,b);sync()}
  function read(){if(area.selectionStart!==area.selectionEnd){a=area.selectionStart;b=area.selectionEnd;sync()}}
  area.onselect=read
  area.onkeyup=read
  area.onpointerup=()=>setTimeout(read,10)
  function apply(range) {
    const problem=conflicts(text,{...i.ranges,[k]:range})
    if(problem.length){$('#pick-error').textContent=problem.length>1?'与其他片段重叠，请调整选区。':'请先选中有效的原文。';return}
    i.ranges[k]=range
    i[k]=piece(text,range)
    i.pending=i.pending.filter(x=>x!==k)
    if(!i.confirmed.includes(k))i.confirmed.push(k)
    i.steps_visual.hints=i.steps_visual.hints.filter(h=>h.field!==k)
    if(k!=='question')i.ai_thought=null
    if(k==='question'||k==='solution')delete i.ai_explanation
    modal.close()
    done()
  }
  const move=(n,delta)=>{
    let next=Math.max(0,Math.min(area.value.length,n+delta))
    if(/[\uDC00-\uDFFF]/.test(area.value[next]||''))next+=delta
    return next
  }
  modal.onclick=e=>{
    const target=e.target.closest('button')
    if(!target)return
    switch(target.dataset.act){
      case 'cancel':modal.close();return
      case 'line':{
        const n=Number(target.dataset.line)
        if(first===null){first=n;[a,b]=lines[n]}
        else {a=lines[Math.min(n,first)][0];b=lines[Math.max(n,first)][1];first=null}
        break
      }
      case 'a1':a=move(a,-1);break
      case 'a2':a=Math.min(b,move(a,1));break
      case 'b1':b=Math.max(a,move(b,-1));break
      case 'b2':b=move(b,1);break
      case 'missing':apply(null);return
      case 'confirm':read();apply([pos[a],pos[b]]);return
    }
    select()
  }
  modal.showModal()
  select()
}
