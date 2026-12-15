import {mathBlocks,names} from './core.js'
const paths={
  tree:'M3 10h6v4H3zM15 3h6v5h-6zM15 16h6v5h-6zM9 12h3M15 5.5h-3v13h3',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  pin:'m15 3 6 6-4 1-4 5v4l-8-8h4l5-4 1-4ZM9 15l-6 6',
  image:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 14 5-5 4 4 3-3 6 6M15 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3',
  collect:'M6 4h12a2 2 0 0 1 2 2v14H4V6a2 2 0 0 1 2-2ZM8 12h8m-4-4v8',
  library:'M4 4v16m4-16v16m4-15v15m4-15 5 14',
  points:'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8Zm1 4h4M12 17v-5m-2-2 2 2 2-2',
  formulas:'M19 5c-3-3-6-1-7 3l-2 9q-1 5-5 3M6 10h10m0 5 5 5m0-5-5 5',
  settings:'M4 6h4m4 0h8M4 12h10m4 0h2M4 18h3m4 0h9M8 4h4v4H8zM14 10h4v4h-4zM7 16h4v4H7z',
  file:'M6 3h8l5 5v13H5V3Zm8 0v6h5M9 13h6m-6 4h4',
  clipboard:'M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6m-6 4h4',
  sparkle:'M11 3q0 9-9 10 9 0 9 9 1-9 9-9-8-1-9-10ZM19 2v6m-3-3h6',
  bulb:'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8Zm1 4h4',
  lock:'M6 10V8a6 6 0 0 1 12 0v2M4 10h16v11H4zM12 14v3',
  shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 12l2.5 2.5 5-5',
  check:'m5 12 4 4L19 6',plus:'M5 12h14M12 5v14',edit:'m4 16-1 5 5-1L21 7l-4-4Zm10-10 4 4',
  arrow:'M4 12h16m-6-6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',close:'m6 6 12 12M6 18 18 6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  steps:'M4 5h3m4 0h9M4 12h3m4 0h9M4 19h3m4 0h9',
  bin:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  tag:'M3 3h9l9 9-9 9-9-9ZM8 8h.01',
  eye:'M2 12q10-15 20 0-10 15-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  down:'M6 9l6 6 6-6',redo:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  save:'M3 3h14l4 4v14H3ZM8 3v6h8V3M8 21v-7h8v7'
}
export const ic=k=>`<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`
export const esc=x=>String(x??'').replace(/[&<>"'\r]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','\r':'&#13;'}[c]))
export const btn=(act,text,icon='',cls='',attrs='')=>`<button type="button" data-act="${act}" class="${cls}" ${attrs}>${icon?ic(icon):''}${text}</button>`
export const brand=`<div class="brand"><img alt="" src="/mark.svg" width="36" height="36">拾题<span>错题本 1.1</span></div>`
export const badge=(s,kind='')=>`<span class="badge ${kind}">${esc(s)}</span>`
export const options=(arr,value)=>arr.map(s=>`<option ${s===value?'selected':''}>${esc(s)}</option>`).join('')
export const tags=i=>'<div class="tags">'+[i.subject,i.chapter].filter(Boolean).map(t=>badge(t)).join('')+(i.undecided?badge('分类待定','amber'):'')+(i.kept?badge('含必留内容','blue'):'')+
  (i.collectedOn?`<time class="collected" datetime="${esc(i.collectedOn)}">收题于 ${esc(i.collectedOn)}</time>`:'')+'</div>'
export const intro=(name,desc,extra='')=>`<div class="intro between"><div><h1>${name}</h1><p>${desc}</p></div>${extra}</div>`
export const empty=(message,action='')=>`<div class="panel empty"><img src="/books.svg" alt=""><h3>${message}</h3>${action}</div>`
export function latex(source,display=false) {
  try {
    return `<span class="tex ${display?'display':''}">${window.katex.renderToString(source,{displayMode:display,throwOnError:true,trust:false,strict:'ignore',maxSize:20,maxExpand:1000})}</span>`
  } catch {return `<span class="bad-tex">${esc(source)}</span>`}
}
// A phrase quoted from inside a formula can lose its outer delimiters.
// Recognize bare TeX for display only, never when saving or locating the original.
function* displayBlocks(text,notation=false){
  let pos=0
  const blocks=mathBlocks(text)
  for(const block of [...blocks,null]){
    const chunk=text.slice(pos,block?.begin)
    for(const match of chunk.matchAll(/[a-zA-Z0-9_{}()[\]<>\\;, .:'|^!=+*/~\t\-∈∉≤≥≠∞]+/g)){
      const expr=match[0].trim().replace(/[.,;:]+$/,'')
      if(!expr||expr.length>500)continue
      const bare=/[a-zA-Z0-9)\]}][_^](?:\{[^{}]+\}|[a-zA-Z0-9])/.test(expr)
      const symbol=notation&&/^(?:(?:Im|Ker|ker|dim|rank)\s+)?[a-zA-Z](?:\([a-zA-Z]\))?['′]*$/.test(expr)
      if(!/\\[a-zA-Z]{2,}/.test(expr)&&!bare&&!symbol)continue
      if(/[a-zA-Z]{4,}/.test(expr.replace(/\\(?:operatorname|text|mathrm|mathcal|mathbf)\{[^{}]*\}|\\[a-zA-Z]+/g,'')))continue
      const begin=pos+match.index+match[0].indexOf(expr)
      const source=symbol?expr.replace(/^(Im|Ker|ker|dim|rank)\s+/,'\\operatorname{$1} '):expr
      yield {begin,end:begin+expr.length,latex:source,display:false,paired:true}
    }
    if(block){yield block;pos=block.end}
  }
}
export function math(text,notation=false) {
  let result='',pos=0
  for(const b of displayBlocks(text,notation)) {
    result+=esc(text.slice(pos,b.begin))
    result+=b.paired?latex(b.latex,b.display):esc(text.slice(b.begin,b.end))
    pos=b.end
  }
  return result+esc(text.slice(pos))
}
export const formula=f=>`<article class="equation">
  <h4>${math(f.note)||'公式名称待核对'}</h4>
  <div class="formula-box">${latex(f.latex,true)}</div>
  <div class="meaning">
    <b>${f.scope==='result'?'适用范围':'什么时候用'}</b><div>${math(f.condition,true)||'待核对'}</div>
    ${f.usage?`<b>怎么用</b><div>${math(f.usage)}</div>`:''}
  </div>
  ${f.example?`<div class="worked"><strong>本题怎么用</strong><div class="reading-text">${reading(f.example)}</div></div>`:''}
  ${f.symbols.length?`<details class="notation"><summary>符号说明</summary><dl class="symbols">${f.symbols.map(s=>
    `<dt>${s.symbol?latex(s.symbol):'待核对'}</dt><dd>${math(s.meaning,true)||'待核对'}</dd>`).join('')}</dl></details>`:'<small>符号含义待核对</small>'}
</article>`

// Treat each complete formula as a single token while formatting the surrounding prose.
function headingText(line){
  const value=line.replace(/^\*\*(.*)\*\*$/,'$1').trim()
  return value.replace(/^(?:(?:[一二三四五六七八九十百零〇]+[、．.]|\d+[、.．]\s+|第\s*[一二三四五六七八九十百零〇\d]+\s*步\s*[：:、.．\-—]?|Step\s*\d+\b\s*[:.\-]?)[ \t]*)+/i,'').trim()
}
export function reading(text){
  const formulas=[]
  let marker='\uE000',pos=0,plain=''
  while(text.includes(marker))marker+='\uE001'
  for(const b of displayBlocks(text)){
    plain+=text.slice(pos,b.begin)+marker+formulas.length+marker
    formulas.push(b.paired?latex(b.latex,b.display):esc(text.slice(b.begin,b.end)))
    pos=b.end
  }
  const lines=(plain+text.slice(pos)).split(/\r?\n/)
  const token=new RegExp(marker+'(\\d+)'+marker,'g')
  const inline=s=>esc(s).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(token,(_,n)=>formulas[n])
  const cells=s=>s.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim())
  const html=[]
  for(let j=0;j<lines.length;j++){
    const line=lines[j].trim()
    if(!line)continue
    const heading=line.match(/^(#{1,6})\s+(.+)$/)
    const titled=/^(?:\*\*)?(?:[一二三四五六七八九十百]+[、．]|第\s*[一二三四五六七八九十\d]+\s*步\s*[：:]|Step\s+\d+\s*[:.])/i.test(line)
    if(heading||titled){
      const tag=heading?.[1].length>2?'h4':'h3'
      const title=headingText(heading?heading[2]:line)
      if(title)html.push('<'+tag+'>'+inline(title)+'</'+tag+'>')
    }else if(/^(?:---+|\*\*\*+|___+)$/.test(line))html.push('<hr>')
    else if(line.includes('|')&&lines[j+1]?.includes('|')&&cells(lines[j+1]).every(c=>/^:?-{3,}:?$/.test(c))){
      const row=(s,t)=>'<tr>'+cells(s).map(v=>'<'+t+'>'+inline(v)+'</'+t+'>').join('')+'</tr>'
      let table='<div class="table-scroll"><table><thead>'+row(line,'th')+'</thead><tbody>'
      j++
      while(lines[j+1]?.includes('|'))table+=row(lines[++j],'td')
      html.push(table+'</tbody></table></div>')
    }else if(/^>\s?/.test(line)){
      const quote=[inline(line.replace(/^>\s?/,''))]
      while(/^\s*>/.test(lines[j+1]||''))quote.push(inline(lines[++j].replace(/^\s*>\s?/,'')))
      html.push('<blockquote>'+quote.join('<br>')+'</blockquote>')
    }else if(/^\d+[.、]\s+/.test(line))html.push('<p>'+inline(line)+'</p>')
    else if(/^[-*]\s+/.test(line)){
      const bullets=[inline(line.slice(2))]
      while(/^[-*]\s+/.test(lines[j+1]?.trim()||''))bullets.push(inline(lines[++j].trim().slice(2)))
      html.push('<ul><li>'+bullets.join('</li><li>')+'</li></ul>')
    }else html.push('<p>'+inline(line)+'</p>')
  }
  return html.join('')
}

function explicitRelation(text){
  const conditional=text.match(/(?:^|\n)\s*如果[：:]\s*\\\[\s*([^\\\r\n]{1,60})\s*\\\]\s*那么[，,]?\s*([^\r\n。]{2,48})[。]?/)
  if(conditional)return {conditions:['$'+conditional[1].trim()+'$'],result:conditional[2].trim()}
  for(const line of text.split(/[\n。；]/)){
    const pair=line.trim().match(/^(.{1,100}?)\s*⇒\s*(.{1,48})$/)
    const reason=line.trim().match(/^(?:因为|由于)(.{1,100}?)[，,]\s*(?:所以|因此|故)(.{1,48})$/)
    if(!pair&&!reason)continue
    const [,left,right]=pair||reason
    const conditions=left.split(pair?/\s+[+＋]\s+/:/[，,]?(?:并且|而且|且(?!仅当))/).map(s=>s.trim())
    if(conditions.length>2||[...conditions,right].some(s=>!s||/⇒|→/.test(s)||mathBlocks(s).some(b=>!b.paired||b.display)))continue
    return {conditions,result:right.trim()}
  }
}
function relationLine(r){
  if(!r)return ''
  const given=r.conditions.map((s,n)=>'<div class="premise">'+(n?'<b>+</b>':'')+'<span class="given">'+math(s)+'</span></div>').join('')
  return '<div class="relation"><div class="givens">'+given+'</div><div class="outcome"><b>⇒</b><strong>'+math(r.result)+'</strong></div></div>'
}

function selectLink(i,k){
  return btn('select',i[k]?'重选原文':'选原文','edit','link',`data-field="${k}"`)
}
export function passage(i,k,review){
  const text=i[k],title=k==='solution'?'原文解答':names[k]
  const body=i.pending?.includes(k)?'<div class="warning">这一段没能自动切分，请自己划一下。</div>':
    text?`<div id="${k}-whole" class="prose reading-text">${reading(text)}</div>`:
    `<p class="muted">缺少${names[k]}，请核对原文。</p>`
  const raw=text&&k==='solution'?btn('raw','看原文','','link','aria-pressed="false"'):''
  return `<section class="part" id="part-${k}"><div class="between"><h3>${title}</h3>
    <div class="row">${raw}${review?selectLink(i,k):''}</div></div>${body}</section>`
}
export function overview(i,review,enabled){
  const pending=i.pending?.includes('thought')
  const ai=enabled&&i.solution&&!i.thought&&!pending?i.ai_thought?.summary:''
  const caption=i.thought?'原文思路':ai?'AI 从解答里整理，非原文':''
  const plain=i.thought||ai
  const relation=i.thought?explicitRelation(i.thought)||explicitRelation(i.solution):ai&&(i.ai_thought.relation||explicitRelation(i.solution))
  const missing=pending?'请从原文中选择思路，或确认原文没有这一段。':'原文没有单独列出思路。'
  if(!review&&!plain&&(!enabled||!i.solution))return ''
  return `<section class="overview${ai?' ai':''}" id="part-thought">
    <div class="between"><h3>${ic('bulb')}大致思路</h3>${review?selectLink(i,'thought'):''}</div>
    ${caption?`<small>${caption}</small>`:''}
    ${plain?`<div class="prose reading-text" id="thought-whole">${reading(plain)}</div>${relationLine(relation)}`:`<p class="muted">${missing}</p>`}
    ${!review&&enabled&&i.solution&&!i.thought?`<div class="regen">${btn('regenerate',ai?'重新生成 AI 思路':'生成 AI 思路','redo','link','data-model')}<small>仅发送解答和已有标签给 DeepSeek</small></div>`:''}
  </section>`
}
export function source(i) {
  return `<details class="source" ${i.pending?.length?'open':''}><summary>${ic('file')}原文对照</summary><div class="prose">${esc(i.original_text)}</div></details>`
}
