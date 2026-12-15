import {ic,math} from './view.js'
import {readImage} from './kept.js'

const MB=1024*1024
export async function readClipboard(imagesOnly=false){
  if(navigator.clipboard?.read){
    const clips=await navigator.clipboard.read(),files=[]
    let text=''
    for(const clip of clips){
      if(!imagesOnly&&clip.types.includes('text/plain'))text+=await (await clip.getType('text/plain')).text()
      const type=clip.types.find(t=>t.startsWith('image/'))
      if(type&&!text)files.push(await clip.getType(type))
    }
    if(text||files.length)return {text,files:text?[]:files}
  }
  return {text:imagesOnly?'':await navigator.clipboard.readText(),files:[]}
}

// Re-encode in the browser so a phone's filename and EXIF location do not go to
// the model. Keep small screenshots lossless, scale large photos before upload.
async function prepare(file){
  if(!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type))
    throw Error('请选 JPG、PNG 或 WebP 题图。手机照片无法读取时可以改用截图。')
  if(file.size>32*MB)throw Error('照片超过 32 MB，请先裁剪到题目区域。')
  const image=await readImage(file,true)
  const w=image.naturalWidth,h=image.naturalHeight
  if(!w||!h)throw Error('无法读取图片，请换一张试试。')
  const scale=Math.min(1,4096/Math.max(w,h),Math.sqrt(6000000/(w*h)))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(w*scale))
  canvas.height=Math.max(1,Math.round(h*scale))
  try{
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error('手机内存不足，请裁剪图片后再试。')
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    let url=file.type==='image/png'?canvas.toDataURL('image/png'):''
    if(!url||url.length>8*MB)url=canvas.toDataURL('image/jpeg',0.92)
    if(!/^data:image\/(png|jpeg);base64,/.test(url)||url.length>8*MB*4/3)
      throw Error('题图太大，请裁剪后再试。')
    return url
  }finally{canvas.width=canvas.height=0}
}

export function openRecognition(initial,api,insert){
  const dialog=document.createElement('dialog')
  dialog.id='recognition'
  dialog.setAttribute('aria-labelledby','scan-title')
  dialog.innerHTML=`<div class="between scan-head">
    <h2 id="scan-title">${ic('image')}图片识别</h2>
    <button type="button" class="quiet" id="scan-close" aria-label="关闭图片识别">${ic('close')}</button></div>
    <div class="scan-body">
      <p id="scan-hint">按顺序添加同一道题的截图或照片，最多 8 张。</p>
      <fieldset id="scan-picker">
        <input hidden id="scan-files" type="file" multiple accept="image/*">
        <input hidden id="scan-camera" type="file" accept="image/*" capture="environment">
        <div class="row">
          <button type="button" class="outline" id="scan-choose">${ic('image')}选图片</button>
          <button type="button" class="outline" id="scan-photo">拍照</button>
          <button type="button" class="link" id="scan-paste">${ic('clipboard')}粘贴图片</button>
        </div>
      </fieldset>
      <div class="scan-panes">
        <div id="scan-gallery"></div>
        <div id="scan-result" hidden>
          <div class="between"><label for="scan-text">识别结果</label>
            <button type="button" class="link" id="scan-switch" aria-pressed="false">${ic('eye')}预览公式</button></div>
          <textarea id="scan-text" maxlength="100000" spellcheck="false" rows="9"></textarea>
          <div hidden id="scan-preview" class="prose"></div>
        </div>
      </div>
      <div id="scan-status" role="status"></div>
      <p id="scan-notice">${ic('shield')}<span>点「识别图片」才会将上方题图发给 DeepSeek Flash，消耗 API 额度。请先遮住隐私信息。必留区的附件不参与识别。</span></p>
    </div>
    <div class="scan-foot between">
      <label class="inline"><input type="checkbox" id="scan-keep" checked>题图副本加入必留内容</label>
      <button type="button" class="primary" id="scan-run" disabled>${ic('sparkle')}识别图片</button>
      <button type="button" class="primary" id="scan-insert" hidden>${ic('check')}填入原文</button>
    </div>`
  document.body.append(dialog)
  const get=id=>dialog.querySelector('#scan-'+id)
  const picker=get('picker'),gallery=get('gallery'),run=get('run'),apply=get('insert')
  const area=get('text'),preview=get('preview'),note=get('status')
  const controller=new AbortController()
  let images=[],working=false,review=false
  function message(msg='',error=false){
    note.textContent=msg
    note.classList.toggle('error',error)
    if(error)note.scrollIntoView({block:'nearest'})
  }
  function lock(value){
    working=value
    run.disabled=value||!images.length
    picker.disabled=value
    dialog.setAttribute('aria-busy',String(value))
    for(const b of gallery.querySelectorAll('[data-drop]'))b.disabled=value
  }
  function paint(){
    gallery.innerHTML=images.map((url,i)=>`<div class="scan-frame">
      <button type="button" class="see-picture" aria-label="放大题图 ${i+1}"><img src="${url}" alt="题图 ${i+1}"></button>
      <span>${i+1}</span>
      ${review?'':`<button type="button" class="drop-picture" data-drop="${i}" aria-label="移除题图 ${i+1}">${ic('close')}</button>`}
    </div>`).join('')
    gallery.hidden=!images.length
  }
  async function add(source){
    if(working||review)return
    lock(true);message('正在本机读取题图…')
    try{
      const files=await source()
      if(!files.length)throw Error('请在此处按 Ctrl + V，或点「选图片」从相册添加。')
      if(files.length+images.length>8)throw Error('一次最多添加 8 张题图。')
      const next=new Set(images)
      for(const file of files){
        if(!dialog.open)return
        next.add(await prepare(file))
        if([...next].reduce((n,u)=>n+u.length,0)>16*MB*4/3)
          throw Error('所选图片合计超过 16 MB，请分次识别，结果可以追加到原文。')
      }
      message(next.size===images.length?'已忽略相同的图片。':'')
      images=[...next]
      paint()
    }catch(e){message(e.message,true)}
    finally{lock(false)}
  }
  const addFiles=files=>add(()=>files)
  for(const [control,id] of [['choose','files'],['photo','camera']]){
    const field=get(id)
    get(control).onclick=()=>field.click()
    field.onchange=()=>{
      const files=Array.from(field.files)
      field.value=''
      if(files.length)addFiles(files)
    }
  }
  get('paste').onclick=()=>add(async()=>{
    try{return (await readClipboard(true)).files}catch{return []}
  })
  dialog.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()}
  dialog.ondrop=e=>{
    if(!e.dataTransfer.files.length)return
    e.preventDefault()
    addFiles(Array.from(e.dataTransfer.files))
  }
  dialog.onpaste=e=>{
    if(!e.clipboardData?.files.length||review)return
    e.preventDefault()
    addFiles(Array.from(e.clipboardData.files))
  }
  gallery.onclick=e=>{
    const drop=e.target.closest('[data-drop]')
    if(!drop||working||review)return
    images.splice(Number(drop.dataset.drop),1)
    message();paint();lock(false)
  }
  run.onclick=async()=>{
    if(!images.length||working||review)return
    lock(true);message('正在识别文字和公式，请稍候…')
    try{
      const result=await api('recognize',{images},'POST',controller.signal)
      if(!dialog.open)return
      if(!result?.text?.trim())throw Error('未识别到文字，请换一张清晰的题图。')
      area.value=result.text
      review=true
      dialog.classList.add('scan-review')
      get('title').textContent='核对识别结果'
      get('hint').textContent='点击题图可放大。请核对数字、正负号、上下标和矩阵，再填入原文。'
      get('notice').textContent=document.querySelector('#input').value.trim()
        ?'识别文字会追加到已有原文后面，不会自动整理。':'填入后还可以补充要求，点「开始整理」才会处理。'
      picker.hidden=run.hidden=true
      apply.hidden=get('result').hidden=false
      message();paint()
      dialog.scrollTop=0
    }catch(e){message(e.message||'识别失败，请稍后重试。',true)}
    finally{lock(false)}
  }
  get('switch').onclick=()=>{
    const show=preview.hidden
    if(show)preview.innerHTML=math(area.value)
    preview.hidden=!show;area.hidden=show
    get('switch').setAttribute('aria-pressed',String(show))
    get('switch').textContent=show?'编辑文字':'预览公式'
  }
  apply.onclick=()=>{
    try{
      const text=area.value.trim()
      if(!text)throw Error('请先填写识别文字。')
      insert(text,get('keep').checked?images:[])
      dialog.close()
    }catch(e){message(e.message,true)}
  }
  function cancel(){
    if(review&&!confirm('放弃这次识别结果？原来的题解和必留内容不会改变。'))return
    dialog.close()
  }
  get('close').onclick=cancel
  dialog.oncancel=e=>{e.preventDefault();cancel()}
  dialog.onclose=()=>{controller.abort();dialog.remove()}
  paint()
  dialog.showModal()
  if(initial.length)addFiles(initial)
}
