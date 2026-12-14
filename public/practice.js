import {btn,esc,ic,reading} from './view.js'

// Keep exercises in this tab only. Reopening a question doesn't use the API.
const sessions=new Map()
export function prunePractice(items){
  const versions=new Set(items.map(i=>i.version))
  for(const v of sessions.keys())if(!versions.has(v))sessions.delete(v)
}

export function openPractice(item,api){
  const state=sessions.get(item.version)??{exercises:[],index:0,pending:false,error:''}
  sessions.set(item.version,state)
  const dialog=document.createElement('dialog')
  dialog.className='practice-dialog'
  dialog.setAttribute('aria-labelledby','practice-title')
  document.querySelector('main').append(dialog)
  dialog.onclose=()=>{
    if(state.refresh===refresh)delete state.refresh
    dialog.remove()
  }
  const {exercises}=state
  function draw(){
    const current=exercises[state.index]
    const section=(name,value)=>`<details><summary>${name}</summary><div class="prose reading-text">${reading(value)}</div></details>`
    dialog.innerHTML=`<div class="between practice-head"><h2 id="practice-title">${ic('sparkle')}举一反三</h2>
      ${btn('close','关闭','close','quiet')}</div>
      <div class="practice-body">
      ${current?`<div class="between"><small>AI 生成 · 请核对解答</small>
        ${exercises.length>1?`<div class="row practice-pager">
          ${btn('prev','','back','quiet',`aria-label="上一题" ${state.index===0?'disabled':''}`)}
          ${state.index+1} / ${exercises.length}
          ${btn('next','','arrow','quiet',`aria-label="下一题" ${state.index===exercises.length-1?'disabled':''}`)}
        </div>`:''}</div>
        <div class="practice-question prose reading-text">${reading(current.question)}</div>
        ${section('看提示',current.hint)}${section('查看解答',current.solution)}`:''}
      <div role="status">${state.pending?'正在用 DeepSeek 生成一道同类题…':''}</div>
      ${state.error?`<div class="warning" role="alert">${esc(state.error)}</div>`:''}
      <div class="between practice-foot"><small>练习只保留到刷新页面，不计入错题。</small>
        ${state.pending?'':btn('more',state.error?'重试':'再来一题',state.error?'redo':'sparkle','primary')}
      </div></div>`
    dialog.scrollTop=0
  }
  async function generate(){
    if(state.pending)return
    state.pending=true
    state.error=''
    draw()
    try{
      const result=await api('items/'+item.id+'/practice',{version:item.version,previous:exercises.at(-1)?.question})
      if(exercises.some(e=>e.question===result.question))throw Error('生成的练习重复了，请重试。')
      state.index=exercises.push(result)-1
    }catch(e){state.error=e.message}
    finally{state.pending=false;state.refresh?.()}
  }
  const refresh=()=>{if(dialog.open)draw()}
  state.refresh=refresh
  dialog.onclick=e=>{
    const action=e.target.closest('button')?.dataset.act
    if(action==='close'||e.target===dialog)dialog.close()
    if(action==='more')generate()
    if(action==='prev'||action==='next'){
      state.index+=action==='prev'?-1:1
      draw()
    }
  }
  if(!exercises.length&&!state.pending&&!state.error)generate()
  else draw()
  dialog.showModal()
}
