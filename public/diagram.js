import {esc,math} from './view.js'
import {cleanFigure} from './learning.js'

const colors=['#116956','#275eaf','#b5530e','#8443a2','#9c354b']
const fmt=x=>Number(x.toPrecision(5)).toString()
const line=(x1,y1,x2,y2,stroke='#b6cfc3',width=1)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}"/>`
const label=(x,y,t,fill='#405e55',size=14)=>`<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" text-anchor="middle">${esc(t)}</text>`
const svg=content=>`<svg viewBox="0 0 500 266" aria-hidden="true">${content}</svg>`
function vectors({vectors,type}){
  const scale=106/Math.max(...vectors.map(v=>Math.hypot(v.x,v.y)))
  const axis=line(37,133,458,133)+line(250,14,250,256)+label(468,138,'x')+label(250,12,'y')
  const arrows=vectors.map(({x,y},j)=>{
    const dx=x*scale,dy=-y*scale
    const angle=Math.atan2(dy,dx)*180/Math.PI
    const color=colors[j],length=Math.hypot(dx,dy),head=Math.min(12,length/2)
    return `<g transform="translate(250 133) rotate(${angle})">
      ${line(0,0,length-head/2,0,color,3)}
      <path d="M${length} 0 l-${head} -5 v10z" fill="${color}"/></g>`+
      label(250+dx-13*Math.sin(angle*Math.PI/180),138+dy+13*Math.cos(angle*Math.PI/180),j+1,color,17)
  })
  const origin=type==='forces'?'<rect x="241" y="124" width="18" height="18" rx="4" fill="#344c45"/>':'<circle cx="250" cy="133" r="4" fill="#344c45"/>'
  return svg(axis+arrows.join('')+origin)+`<div class="figure-key">${vectors.map((v,j)=>`<span style="color:${colors[j]}">${j+1}. ${math(v.label)} (${v.x}, ${v.y})</span>`).join('')}</div>`
}
function curve({coefficients:c,xmin:a,xmax:b}){
  const x=i=>a+(b-a)*i/320
  const values=Array.from({length:321},(_,i)=>c.reduceRight((y,k)=>y*x(i)+k,0))
  const lo=Math.min(...values),hi=Math.max(...values),pad=(hi-lo)*.1||1
  const top=hi+pad,bottom=lo-pad
  const xpos=v=>72+(v-a)/(b-a)*402,ypos=v=>224-195*(v-bottom)/(top-bottom)
  let grid=''
  for(let i=0;i<=4;i++){
    const u=x(i*80),v=bottom+(top-bottom)*i/4
    grid+=line(xpos(u),29,xpos(u),224,'#dae7df')+label(xpos(u),245,fmt(u))+
      line(72,ypos(v),474,ypos(v),'#dae7df')+label(36,ypos(v)+4,fmt(v),'#405e55',12)
  }
  if(top>=0&&bottom<=0)grid+=line(72,ypos(0),474,ypos(0),'#6b847a',1.5)
  if(a<=0&&b>=0)grid+=line(xpos(0),29,xpos(0),224,'#6b847a',1.5)
  const polyline=values.map((v,i)=>xpos(x(i))+','+ypos(v)).join(' ')
  const expression=c.map((n,i)=>!n?'':(n<0?'-':'+')+(i&&Math.abs(n)===1?'':String(Math.abs(n)))+(i>1?'x^{'+i+'}':i?'x':'')).reverse().join('').replace(/^\+/,'')||'0'
  return svg(grid+label(72,18,'y')+label(488,229,'x')+`<polyline points="${polyline}" stroke="#09644d" stroke-width="3" fill="none"/>`)+
    `<div class="figure-key">${math('$y='+expression+'$')}</div>`
}
// Existing notebooks can illustrate numeric matrices without calling a model.
export function exampleMatrix(item){
  for(const formula of item.formulas){
    for(const source of [formula.example,formula.latex]){
      const match=source?.match(/\\begin\{([pb]?matrix)\}([^{}]+)\\end\{\1\}/)
      if(!match)continue
      const raw=match[2].trim().replace(/\\\\$/,'').split('\\\\').map(row=>row.split('&').map(s=>s.trim()))
      if(raw.length<2||raw[0].length<2||!raw.flat().every(s=>/^-?\d+(?:\.\d+)?$/.test(s)))continue
      const f=cleanFigure({type:'matrix',rows:raw.map(row=>row.map(Number)),title:'矩阵的每一列表示什么？',
        caption:'把图中的矩阵记作 $A$。用只有第 $j$ 个分量为 1、其余为 0 的列向量 $e_j$ 右乘，得到的正是第 $j$ 列。'})
      if(f)return f
    }
  }
}
function matrix({rows}){
  const column=v=>'\\begin{pmatrix}'+v.join('\\\\')+'\\end{pmatrix}'
  return `<div class="matrix-columns">${rows[0].map((_,j)=>`<div style="--column:${colors[j]}"><b>第 ${j+1} 列</b>
    ${rows.map(r=>`<span>${r[j]}</span>`).join('')}</div>`).join('')}</div>
    <div class="column-demo"><small>把这张矩阵记作 A，点列号查看乘法</small>
    <div class="row">${rows[0].map((_,j)=>`<button type="button" class="chip ${j===0?'active':''}" data-column="${j}" aria-pressed="${j===0}">第 ${j+1} 列</button>`).join('')}</div>
    ${rows[0].map((_,j)=>`<div class="column-eq" ${j?'hidden':''}>${math('$$A e_{'+(j+1)+'}=A'+column(rows[0].map((_,k)=>Number(k===j)))+'='+column(rows.map(r=>r[j]))+'$$')}</div>`).join('')}</div>`
}
export function diagram(input,local=false){
  const f=cleanFigure(input)
  if(!f)return ''
  return `<figure class="teaching-figure"><small>${local?'取自本题公式 · 本机绘制':'AI 辅助图 · 请对照题目核实'}</small><h3>${math(f.title)}</h3>
    ${f.type==='curve'?curve(f):f.type==='matrix'?matrix(f):vectors(f)}
    <figcaption>${math(f.caption)}</figcaption></figure>`
}
