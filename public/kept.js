import {esc,ic,math} from './view.js'

export const emptyKept=()=>({text:'',images:[]})
export const hasKept=k=>!!(k?.text.trim()||k?.images.length)
const limits='每题最多 8 张，每张最多 8 MB，每次添加合计不超过 16 MB。'
const types=['image/png','image/jpeg','image/webp']
const src=(value,id)=>value.startsWith('data:')?value:`/api/items/${id}/images/${value}`
function pictures(k,id,editable){
  return k.images.map((value,n)=>`<div class="kept-picture">
    <button type="button" class="see-picture" aria-label="查看大图 ${n+1}"><img src="${esc(src(value,id))}" alt="必留图片 ${n+1}"></button>
    ${editable?`<button type="button" class="drop-picture" data-remove="${n}" aria-label="移除图片 ${n+1}">${ic('close')}</button>`:''}
    </div>`).join('')
}
export function keptEditor(k,id,capture=false){
  return `<fieldset id="kept-editor" class="kept">
    <div class="between"><label for="kept-text">${ic('pin')}必留内容</label>
    <div class="row"><button id="paste-kept" type="button" class="link small">${ic('clipboard')}粘贴</button>
    <button id="choose-kept" type="button" class="outline small">${ic('image')}选图片</button></div></div>
    <input type="file" id="kept-files" accept="image/png,image/jpeg,image/webp" multiple hidden>
    <textarea rows="2" id="kept-text" spellcheck="false" maxlength="20000" placeholder="在这里粘贴截图或文字，写下你一定要保留的内容…" aria-describedby="kept-note">${esc(k.text)}</textarea>
    <div class="kept-grid">${pictures(k,id,true)}</div>
    <small id="kept-note">这里的文字和图片随题保留。放在这里的图片不参与识别。</small>
    ${capture?`<label class="inline" id="focus-label" ${k.text.trim()?'':'hidden'}><input type="checkbox" id="kept-focus" ${k.useKept?'checked':''}>也让 DeepSeek 参考这段文字</label>`:''}
    <small id="kept-message" role="status"></small>
  </fieldset>`
}
export function keptPanel(i){
  const k=i.kept
  if(!hasKept(k))return `<button type="button" class="link small add-kept" data-act="edit-kept">${ic('plus')}添加必留内容</button>`
  return `<aside class="kept kept-view">
    <div class="between"><h4>${ic('pin')}必留内容</h4>
    <button type="button" class="link small" data-act="edit-kept">${ic('edit')}编辑</button></div>
    ${k.text?`<div class="kept-copy">${math(k.text)}</div>`:''}
    <div class="kept-grid">${pictures(k,i.id,false)}</div>
  </aside>`
}
export function readImage(file,asImage=false){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(new Error('图片读取失败，请重新选择。'))
    reader.onload=async()=>{
      const image=new Image()
      image.src=reader.result
      try{await image.decode();resolve(asImage?image:reader.result)}
      catch{reject(new Error('这张图片无法显示，请改用 PNG、JPG 或 WebP。'))}
    }
    reader.readAsDataURL(file)
  })
}
export function bindKept(k,id){
  const box=document.querySelector('#kept-editor')
  if(!box)return
  const area=box.querySelector('textarea'),picker=box.querySelector('#kept-files')
  const grid=box.querySelector('.kept-grid'),focus=box.querySelector('#kept-focus')
  const note=box.querySelector('#kept-message')
  function message(s='',error=false){
    note.textContent=s
    note.classList.toggle('error',error)
  }
  function refresh(){
    if(focus){
      focus.closest('label').hidden=!k.text.trim()
      if(!k.text.trim())focus.checked=k.useKept=false
    }
    const hint=document.querySelector('#kept-hint')
    if(hint)hint.hidden=!hasKept(k)||!document.querySelector('#auto-save')?.checked
  }
  refresh()
  if(focus)focus.onchange=()=>{k.useKept=focus.checked}
  area.value=k.text
  area.oninput=()=>{k.text=area.value;message();refresh()}
  box.querySelector('#choose-kept').onclick=()=>picker.click()
  async function work(fn){
    if(box.disabled||box.dataset.loading)return
    box.dataset.loading='yes'
    message('正在读取…')
    try{await fn();message();refresh()}
    catch(e){message(e.message,true)}
    finally{delete box.dataset.loading}
  }
  function addPictures(urls){
    const picturesToKeep=[...new Set([...k.images,...urls])]
    const total=picturesToKeep.filter(s=>s.startsWith('data:')).reduce((n,s)=>n+Math.floor(s.split(',')[1].replace(/=+$/,'').length*3/4),0)
    if(picturesToKeep.length>8||total>16*1024*1024)throw Error('必留图片数量或大小超限。'+limits)
    k.images=picturesToKeep
    grid.innerHTML=pictures(k,id,true)
    message()
    refresh()
  }
  async function addFiles(files){
    if(!files.length)return
    if(files.some(f=>!types.includes(f.type)))throw Error('请用 PNG、JPG 或 WebP 图片。')
    const previous=k.images.filter(s=>s.startsWith('data:')).reduce((n,s)=>n+Math.floor((s.split(',')[1].replace(/=+$/,'').length*3)/4),0)
    if(k.images.length+files.length>8||files.some(f=>f.size>8*1024*1024)||files.reduce((n,f)=>n+f.size,previous)>16*1024*1024)throw Error(limits)
    const values=[]
    for(const file of files)values.push(await readImage(file))
    addPictures(values)
  }
  picker.onchange=()=>{
    const files=Array.from(picker.files)
    picker.value=''
    work(()=>addFiles(files))
  }
  grid.onclick=e=>{
    const btn=e.target.closest('[data-remove]')
    if(!btn||box.dataset.loading)return
    k.images.splice(Number(btn.dataset.remove),1)
    grid.innerHTML=pictures(k,id,true)
    message();refresh()
  }
  const pasted=e=>{
    const files=Array.from(e.clipboardData?.files||[])
    if(files.length){
      e.preventDefault()
      work(()=>addFiles(files))
    }else if(e.target===area){
      const text=e.clipboardData?.getData('text/plain')||''
      if(area.value.length+text.length-area.selectionEnd+area.selectionStart>20000){
        e.preventDefault()
        message('必留文字最多 2 万字，本次未粘贴。',true)
      }
    }
  }
  box.onpaste=pasted
  box.ondragover=e=>e.preventDefault()
  box.ondrop=e=>{
    if(!e.dataTransfer?.files.length)return
    e.preventDefault()
    work(()=>addFiles(Array.from(e.dataTransfer.files)))
  }
  box.querySelector('#paste-kept').onclick=()=>work(async()=>{
    let files=[],text=''
    try{
      if(navigator.clipboard.read){
        const clips=await navigator.clipboard.read()
        for(const clip of clips){
          const type=clip.types.find(t=>types.includes(t))
          if(type)files.push(await clip.getType(type))
          else if(clip.types.includes('text/plain'))text+=await (await clip.getType('text/plain')).text()
        }
      }else text=await navigator.clipboard.readText()
      if(!text&&!files.length)throw Error()
    }catch{
      area.focus()
      throw Error('请在必留框里按 Ctrl + V，手机上长按粘贴或点「选图片」。')
    }
    const value=[area.value,text].filter(Boolean).join('\n')
    if(value.length>20000)throw Error('必留文字最多 2 万字，本次未粘贴。')
    await addFiles(files)
    if(text)area.value=k.text=value
  })
  return addPictures
}

export function showPicture(img){
  const modal=document.querySelector('#modal')
  modal.classList.add('picture-modal')
  modal.innerHTML=`<div class="between"><h3 id="modal-title">${img.closest('#recognition')?'题图预览':'必留图片'}</h3><button type="button" class="quiet" aria-label="关闭图片">${ic('close')}</button></div>
    <div class="picture-full"><img src="${esc(img.src)}" alt="必留图片，点击切换原始大小"></div>`
  modal.onclick=e=>{
    if(e.target.tagName==='IMG')e.target.classList.toggle('original-size')
    else if(e.target.closest('button')||e.target===modal)modal.close()
  }
  modal.addEventListener('close',()=>{
    modal.onclick=null
    modal.classList.remove('picture-modal')
    modal.replaceChildren()
  },{once:true})
  modal.showModal()
}
