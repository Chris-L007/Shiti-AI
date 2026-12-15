import {string,list,cleanList,defaultSubjects} from './core.js'

export const styles=['零基础','考试版','简洁版','深入推导']
export const causes=['概念不清','条件遗漏','公式误用','方法选择','计算失误','符号或单位','其他']
const short=(s,n)=>string(s).trim().slice(0,n)
export function profileOf(raw){
  const style=styles.includes(raw?.style)?raw.style:styles[0]
  const subjects=[]
  for(const item of list(raw?.subjects)){
    const subject=short(item?.subject,50)
    const note=short(item?.note,400)
    const style=styles.includes(item?.style)?item.style:''
    if(subject&&(note||style)&&!subjects.some(x=>x.subject===subject)&&subjects.length<20)
      subjects.push({subject,style,note})
  }
  return {style,note:short(raw?.note,600),subjects,figures:raw?.figures!==false,memory:raw?.memory===true}
}
export function frequencies(values){
  const counts=new Map()
  for(const value of values.filter(Boolean))counts.set(value,(counts.get(value)||0)+1)
  return [...counts].sort((a,b)=>b[1]-a[1])
}
export function learningContext(profile,items,subject=''){
  const {style,note,subjects,figures,memory}=profileOf(profile)
  const result={style,note,figures,subjects:subjects.filter(s=>!subject||s.subject===subject)}
  if(memory){
    const subset=items.filter(i=>!subject||i.subject===subject)
    result.confirmed_causes=frequencies(subset.map(i=>i.mistake?.kind)).slice(0,5)
    result.repeated_topics=frequencies(subset.flatMap(i=>i.points)).filter(([,count])=>count>1).slice(0,8)
  }
  return result
}
export const subjectChoices=(items,profile)=>cleanList([...defaultSubjects,...items.map(i=>i.subject),...profile.subjects.map(s=>s.subject)])
export function relatedTo(item,items){
  return items.filter(i=>i.id!==item.id&&i.subject===item.subject&&i.original_text.trim()!==item.original_text.trim()).map(i=>{
    const points=i.points.filter(p=>item.points.includes(p))
    const methods=i.methods.filter(m=>item.methods.includes(m))
    const chapter=i.chapter&&i.chapter===item.chapter?i.chapter:''
    return {item:i,shared:cleanList([...points,...methods,chapter]),score:points.length*4+methods.length*2+Number(!!chapter)}
  }).filter(r=>r.score).sort((a,b)=>b.score-a.score).slice(0,4)
}

// Only plain numbers and bounded labels reach the diagram renderer.
export function cleanFigure(raw){
  const title=short(raw?.title,56),caption=short(raw?.caption,400)
  if(!title||!caption)return null
  const number=v=>Number.isFinite(v)&&Math.abs(v)<=10000
  const type=raw.type
  if(type==='curve'){
    const {coefficients,xmin,xmax}=raw
    if(!number(xmin)||!number(xmax)||xmax-xmin<0.001||!Array.isArray(coefficients)||
      !coefficients.length||coefficients.length>5||!coefficients.every(number))return null
    return {type,title,caption,coefficients,xmin,xmax}
  }
  if(type==='vectors'||type==='forces'){
    const vectors=list(raw.vectors).map(v=>({label:short(v?.label,20),x:v?.x,y:v?.y}))
    if(vectors.length<1||vectors.length>5||vectors.some(v=>!v.label||!number(v.x)||!number(v.y)||Math.hypot(v.x,v.y)<0.0001))return null
    return {type,title,caption,vectors}
  }
  if(type==='matrix'){
    const rows=list(raw.rows)
    if(!rows.length||rows.length>5||!Array.isArray(rows[0])||!rows[0].length||rows[0].length>5||
      !rows.every(r=>Array.isArray(r)&&r.length===rows[0].length&&r.every(number)))return null
    return {type,title,caption,rows}
  }
  return null
}
export const focusLines=text=>cleanList(string(text).split(/[\n；;。]+/)).slice(0,24)
export function verifiedChecks(item,focus,proposals){
  const evidence=[item.solution,item.ai_explanation,item.thought,item.ai_thought?.summary,
    ...item.formulas.flatMap(f=>[f.note,f.latex,f.usage,f.example,f.condition]),item.figure?.caption].filter(Boolean)
  return focusLines(focus).map((request,n)=>{
    const quote=short(list(proposals)[n]?.quote,300)
    return {request,quote:quote.length>=4&&evidence.some(s=>s.includes(quote))?quote:''}
  })
}
