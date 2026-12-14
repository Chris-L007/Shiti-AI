export const fields = ['question', 'solution', 'thought']
export const groups = ['subject', 'chapter', 'points', 'methods']
export const defaultSubjects=['线性代数','物理','微积分']
export const names = {question:'题目',solution:'解答',thought:'原文思路',subject:'科目',chapter:'章节',points:'知识点',methods:'解法'}
export const string = x => typeof x === 'string' ? x : ''
export const list = x => Array.isArray(x) ? x : []
export const has = (obj, k) => Object.hasOwn(obj,k)
export const cleanList = a => [...new Set(list(a).map(x=>string(x).trim()).filter(Boolean))]
export const emptyTags = () => Object.fromEntries(groups.map(k=>[k,[]]))
export const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)

// Positions throughout are UTF-16 offsets into the unchanged source, just like slice().
export function locate(text, quote) {
  if (!string(quote).trim()) return null
  let start = text.indexOf(quote)
  if (start >= 0) return text.indexOf(quote, start+1) < 0 ? [start,start+quote.length] : null
  const idx = [], chars = []
  for (let i=0; i<text.length; i++) {
    if (!/\s/u.test(text[i])) { idx.push(i); chars.push(text[i]) }
  }
  const stripped = chars.join(''), key = quote.replace(/\s/gu,'')
  start = stripped.indexOf(key)
  if (start < 0 || stripped.indexOf(key,start+1) >= 0) return null
  return [idx[start],idx[start + key.length-1]+1]
}

export function validRange(s, r) {
  if (!Array.isArray(r) || r.length!==2 || !r.every(Number.isInteger)) return false
  const [a,b] = r
  if (a<0 || b>s.length || b<=a || !s.slice(a,b).trim()) return false
  return !r.some(i=>/[\uDC00-\uDFFF]/.test(s[i]||'') && /[\uD800-\uDBFF]/.test(s[i-1]||''))
}
export const piece = (text,r) => r ? text.slice(...r) : ''
export function conflicts(text, ranges) {
  const issues = new Set()
  for (const k of fields) {
    const r = ranges[k]
    if (r===null) continue
    if (!validRange(text,r)) { issues.add(k); continue }
    for (const other of fields) {
      const q = ranges[other]
      if (other!==k && q && r[0]<q[1] && q[0]<r[1]) issues.add(k)
    }
  }
  return [...issues]
}

// Scan once for paired or unterminated math. Never split or render part of a formula.
export function mathBlocks(s) {
  const out=[]
  for (let i=0; i<s.length; ) {
    const two=s.slice(i,i+2)
    let close = two==='$$' ? '$$' : two==='\\(' ? '\\)' : two==='\\[' ? '\\]' : s[i]==='$' ? '$' : ''
    if (!close) { i+=s[i]==='\\'?2:1; continue }
    const begin=i, inner=i+close.length
    i=inner
    while (i<s.length && !s.startsWith(close,i)) i+=s[i]==='\\'?2:1
    const paired = i<s.length
    const end = paired ? i+close.length : s.length
    out.push({begin,end,paired,latex:s.slice(inner,i),display:close==='$$'||close==='\\]'})
    i=end
  }
  return out
}

export function steps(text) {
  if (!text) return []
  const blocks=mathBlocks(text), result=[]
  let begin=0, block=0
  const contentEnd=text.trimEnd().length
  const push = end => {
    result.push({begin,end,text:text.slice(begin,end)})
    begin=end
  }
  for (const m of text.matchAll(/(?:\r\n|\r|\n)(?:[^\S\r\n]*(?:\r\n|\r|\n))*/g)) {
    const end=m.index+m[0].length
    while (block<blocks.length && blocks[block].end<=end) block++
    if (blocks[block]?.begin<end || !text.slice(begin,end).trim()) continue
    if (end<contentEnd) push(end)
  }
  push(text.length)
  return result
}

function findStep(text,cards,quote) {
  const r=locate(text,quote)
  if (!r) return null
  const index=cards.findIndex(s=>s.begin<=r[0] && r[1]<=s.end)
  return index<0 ? null : {step:index+1, quote:piece(text,r)}
}
export function verifyHints(item,tags,arr) {
  const allowed = new Set([...tags.points,...tags.methods]), good=[]
  const cards={solution:steps(item.solution),thought:steps(item.thought)}
  for (const h of list(arr)) {
    if (!h || typeof h.field!=='string' || !has(cards,h.field) || !Number.isInteger(h.step) || !allowed.has(h.label)) continue
    const match=findStep(item[h.field],cards[h.field],h.highlight)
    if (match && match.step===h.step && !good.some(x=>x.field===h.field && x.step===h.step))
      good.push({field:h.field,step:h.step,label:h.label,highlight:match.quote,verified:true})
  }
  return good.sort((a,b)=>a.step-b.step)
}

// Recompute node positions when displaying. Never persist the derived step number.
export function nodeRows(solution,nodes,tags) {
  const allowed=new Set(groups.flatMap(k=>tags[k]))
  const cards=steps(solution), rows=new Map()
  for (const n of list(nodes)) {
    if (!n) continue
    const result=findStep(solution,cards,n.result), cond=findStep(solution,cards,n.condition)
    if (cond && result && cond.step!==result.step) continue
    const step=result?.step || cond?.step
    if (!step || rows.has(step)) continue
    rows.set(step,{step,condition:cond?.quote||'',method:allowed.has(n.method)?n.method:'',result:result?.quote||''})
  }
  return [...rows.values()].sort((a,b)=>a.step-b.step)
}

// One short relation, with ordered, non-overlapping quotes from this solution.
function verifyRelation(solution,value) {
  const conditions=list(value?.conditions)
  if(!conditions.length||conditions.length>2)return null
  const quotes=[]
  let end=0
  for(const part of [...conditions,value.result]){
    const quote=string(part).trim()
    if(!quote||quote.length>72||/[\r\n→⇒]/.test(quote))return null
    const range=locate(solution,quote)
    if(!range||range[0]<end)return null
    const original=piece(solution,range)
    if(/[\r\n]/.test(original)||mathBlocks(original).some(b=>!b.paired||b.display))return null
    quotes.push(original)
    end=range[1]
  }
  return {conditions:quotes.slice(0,-1),result:quotes.at(-1)}
}

export function verifiedAI(item,tags,ai,enabled) {
  if (!enabled || !item.solution || item.thought || !ai || typeof ai!=='object') return null
  const nodes=nodeRows(item.solution,ai.nodes,tags).map(({step,...row})=>row)
  let summary=string(ai.summary).trim()
  if (summary.split(/[。！？!?]+|[.](?=\s|$)/u).filter(x=>x.trim()).length>2 || /[\r\n]/.test(summary)) summary=''
  const relation=summary&&verifyRelation(item.solution,ai.relation)
  return nodes.length||summary?{summary,nodes,...(relation?{relation}:{})}:null
}

const unwrapped=s=>string(s).trim().replace(/^(?:\$\$([\s\S]+)\$\$|\$([\s\S]+)\$|\\\[([\s\S]+)\\\]|\\\(([\s\S]+)\\\))$/,'$1$2$3$4').trim()
export function metadata(obj) {
  return {
    subject:string(obj.subject).trim(), chapter:string(obj.chapter).trim(),
    points:cleanList(obj.points),methods:cleanList(obj.methods),undecided:obj.undecided===true,
    formulas:list(obj.formulas).filter(f=>string(f?.latex).trim()).map(f=>({
      latex:unwrapped(f.latex),
      note:string(f.note).trim(), condition:string(f.condition).trim(),
      ...(string(f.usage).trim()?{usage:f.usage.trim()}:{}),
      ...(string(f.example).trim()?{example:f.example.trim()}:{}),
      ...(['supplement','result'].includes(f.scope)?{scope:f.scope}:{}),
      symbols:list(f.symbols).map(x=>({symbol:unwrapped(x?.symbol),meaning:string(x?.meaning).trim()}))
    })).filter(f=>f.latex)
  }
}

const known = v => !!v.trim() && !/(?:不(?:详|确定|知道|清楚)|未知|待(?:定|核对|确认)|未(?:知|提供|指定|说明|注明)|[?？]|unknown|^不明$|^(?:空|无|[—-]+|null|n\/a)$)/i.test(v.trim())
// Only combine conservative, fully described notations. Unrecognized commands
// and uncovered variables leave a formula for the owner to check.
function formulaKey(f) {
  const symbols=f.symbols.map(x=>[x.symbol.trim(),x.meaning.trim()]).sort(([a],[b])=>a<b?-1:a>b?1:0)
  if (!known(f.note)||!known(f.condition)||!symbols.length||!symbols.every(p=>p.every(known))) return null
  if (new Set(symbols.map(x=>x[0])).size!==symbols.length) return null
  // Recognize a derivative only in an explicit ratio of two differentials.
  // This is for symbol coverage only. The grouping key still uses the exact original formula.
  const notation=f.latex.replace(/\\operatorname\{(?:Im|ker|rank|dim)\}/g,' ')
    .replace(/\\frac\{d([a-zA-Z])\}\{d([a-zA-Z])\}/g,(_,a,b)=>
      [a,b].map(t=>symbols.some(([name])=>name==='d'+t)?'d'+t:t).join(' '))
  const tokens = notation.match(/(?:\\[a-zA-Z]+|\\.|\p{L})(?:_(?:\{[^{}]*\}|\\[a-zA-Z]+|[\p{L}\d]))?/gu)||[]
  const operators = /^\\(?:d?frac|tfrac|sqrt|left|right|big[g]?|Big[g]?|cdot|times|div|pm|mp|leq?|geq?|neq?|in|to|infty|approx|equiv|quad|qquad|int|iint|sum|prod|limits|lim|sin|cos|tan|ln|log|exp|mathrm|mathbf|mathit|overline|vec|partial|displaystyle|[,!;: ])$/
  const names=new Set(symbols.map(([s])=>s)), used=new Set()
  for(let n=0;n<tokens.length;n++) {
    const token=tokens[n]
    if(names.has(token)) { used.add(token);continue }
    if(token==='d' && names.has('d'+tokens[n+1]) && f.latex.includes('d'+tokens[n+1])) {
      used.add('d'+tokens[++n]);continue
    }
    const [op,sub]=token.split('_')
    if (!operators.test(op)&&!/^\\(?:cdots|ldots|iff|exists|forall)$/.test(op)) return null
    if (sub) {
      const name=sub.replace(/^\{|\}$/g,'')
      if(!/^\d+$/.test(name) && !names.has(name)) return null
      if(names.has(name))used.add(name)
    }
  }
  if (used.size!==names.size) return null
  return JSON.stringify([f.latex,f.note.trim(),f.condition.trim(),symbols])
}
export function formulaBook(items) {
  const groups=[], exact=new Map(), candidates=new Map()
  for (const item of items) for (const f of item.formulas) {
    if(f.scope)continue // A worked result or a supplement is local to its question.
    const key=formulaKey(f)
    let g=key && exact.get(key)
    if (!g) {
      g={formula:f,ids:[],unchecked:!key,related:false}
      groups.push(g)
      if (key) exact.set(key,g)
      const loose=f.latex.replace(/\s/gu,'')
      const prev=candidates.get(loose)
      if (prev) prev.related=g.related=true
      candidates.set(loose,g)
    }
    if (!g.ids.includes(item.id)) g.ids.push(item.id)
  }
  return groups
}
