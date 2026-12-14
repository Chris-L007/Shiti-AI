import {btn,esc,ic,math} from './view.js'
import {defaultSubjects} from './core.js'

// Trace actual subject/chapter memberships only. A point can occur under
// several chapters, but still counts once in the subject and mastery totals.
export function pointMap(entries){
  const subjects=new Map()
  for(const {point,items} of entries)for(const item of items){
    const subject=item.subject||'未分类',chapter=item.chapter||'未分章节'
    if(!subjects.has(subject))subjects.set(subject,{points:new Set(),chapters:new Map()})
    const group=subjects.get(subject)
    group.points.add(point)
    if(!group.chapters.has(chapter))group.chapters.set(chapter,new Map())
    const counts=group.chapters.get(chapter)
    counts.set(point,(counts.get(point)||0)+1)
  }
  const leaf=([point,count])=>`<li class="map-branch">
    <button type="button" class="map-node map-leaf" data-act="mapPoint" data-point="${esc(point)}" aria-haspopup="dialog">
      <span>${math(point)}</span><small>${count} 题</small>
    </button></li>`
  const branch=([chapter,points])=>`<li class="map-branch map-chapter">
    <h4 class="map-node map-parent">${esc(chapter)}</h4>
    <ul class="map-fork">${[...points].sort((a,b)=>b[1]-a[1]).map(leaf).join('')}</ul>
  </li>`
  return `<section class="map-canvas panel" aria-label="未掌握的知识点大图">
    ${[...subjects].map(([subject,{points,chapters}])=>`<div class="map-tree tone-${defaultSubjects.indexOf(subject)+1}">
      <h3 class="map-node map-parent map-root">${esc(subject)}<small>${points.size} 个知识点</small></h3>
      <ul class="map-fork">${[...chapters].map(branch).join('')}</ul>
    </div>`).join('')}
    <small class="map-caption">知识点右侧显示它在本章关联的错题数。点开可查看当前科目范围内的相关题目。</small>
  </section>`
}

export function showMapPoint(point,items,itemLink,shared){
  const dialog=document.createElement('dialog')
  dialog.className='point-dialog'
  dialog.setAttribute('aria-labelledby','point-name')
  dialog.innerHTML=`<div class="between"><h2 id="point-name"><span>${math(point)}</span></h2>
    ${btn('closePoint','','close','quiet','aria-label="关闭"')}</div>
    <div class="between point-actions"><small>${items.length} 道相关错题${shared?' · 「我会了」会移出所有科目的同名知识点':''}</small>
      ${btn('movePoint','我会了','check','outline',`data-point="${esc(point)}"`)}
    </div>
    ${items.map(itemLink).join('')}`
  document.querySelector('main').append(dialog)
  dialog.onclose=()=>dialog.remove()
  dialog.onclick=e=>{
    if(e.target.closest('button')?.dataset.act==='closePoint'||e.target===dialog)dialog.close()
  }
  dialog.showModal()
}
