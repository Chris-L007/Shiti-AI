// Run from the project directory. No passwords, auth URLs or network state are logged to disk.
import {execFileSync,spawn,spawnSync} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import {cli,identity,origin,query,serviceState} from './tailnet.js'

const interactive=process.stdin.isTTY && process.stdout.isTTY
const connect=interactive && process.argv.includes('--connect')
const root=fileURLToPath(new URL('.',import.meta.url))
const windows=process.env.SystemRoot || 'C:\\Windows'

async function question(text) {
  if(!interactive)return false
  const input=createInterface({input:process.stdin,output:process.stdout})
  try{return (await input.question(text+' 输入 Y 并回车确认，直接回车跳过。 ')).trim().toLowerCase()==='y'}
  finally{input.close()}
}

async function inspect(address) {
  try{
    const res=await fetch(address,{redirect:'manual',signal:AbortSignal.timeout(address===origin?3500:15000)})
    if(!res.ok || res.headers.get('x-shiti-access')!=='local-or-owner')return 'other'
    return (await res.text()).includes('<title>拾题')?'ready':'other'
  }catch(e){return e.cause?.code==='ECONNREFUSED'?'closed':'unknown'}
}

async function ensureApp() {
  let result=await inspect(origin)
  if(result==='closed' && connect){
    console.log('正在启动本机错题本…')
    const child=spawn(process.execPath,['server.js'],{cwd:root,detached:true,windowsHide:true,stdio:'ignore'})
    child.on('error',()=>{})
    child.unref()
    for(let n=0;n<16 && result==='closed';n++){await wait(350);result=await inspect(origin)}
  }
  if(result==='other')throw Error('4311 端口对应的服务未通过错题本身份检查。请关闭旧版本，再启动当前版本。')
  if(result!=='ready')throw Error('无法访问电脑上的错题本。请运行 start.cmd 并检查启动提示。')
  console.log('电脑上的错题本正常运行。')
}

function installerBusy(){
  const ps=join(windows,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const code="if(Get-Process -Name winget,consent -ErrorAction SilentlyContinue){'busy'}else{'idle'}"
  return execFileSync(ps,['-NoProfile','-NonInteractive','-Command',code],{
    encoding:'utf8',windowsHide:true,timeout:10000,stdio:['ignore','pipe','pipe']
  }).trim()!=='idle'
}

async function ensureInstalled() {
  if(existsSync(cli))return
  if(!connect)throw Error('尚未检测到 Tailscale。请检查 Windows 安装确认，或双击「手机访问.cmd」。')
  if(installerBusy()){
    console.log('电脑上有安装程序正在等待。请在 Windows 提示中核对 Tailscale Inc. 后点「是」。')
    for(let n=0;n<120;n++){
      if(existsSync(cli))break
      if(n%5===4&&!installerBusy())break
      await wait(2000)
    }
    if(!existsSync(cli))throw Error('本次未能完成安装。处理完待确认的窗口后，重新双击「手机访问.cmd」。')
  }else{
    console.log('正在用 Windows 程序包管理器安装 Tailscale。核对发布者为 Tailscale Inc. 后点「是」。')
    const result=spawnSync('winget.exe',['install','--id','Tailscale.Tailscale','--exact','--source','winget','--silent',
      '--accept-package-agreements','--accept-source-agreements','--disable-interactivity'],{stdio:'inherit'})
    if(result.status!==0&&!existsSync(cli))throw Error('安装没有完成。可访问 https://tailscale.com/download/windows 下载安装。')
  }
  for(let n=0;n<30;n++){
    try{if((await query('status'))?.BackendState)return}catch{}
    await wait(1000)
  }
}

// Open only the official interactive authorization page in the user's browser.
// Keep the CLI output available in this local window if launching the browser fails.
function authorize(args){
  return new Promise(resolve=>{
    const child=spawn(cli,args,{stdio:['inherit','pipe','pipe'],windowsHide:true,timeout:300000})
    let opened=false
    function onText(chunk){
      const line=chunk.toString()
      process.stdout.write(line)
      const match=line.match(/https:\/\/(?:login|console)\.tailscale\.com\/[a-zA-Z0-9/_?=.&%-]+(?=\s|$)/)
      if(!opened&&match){
        opened=true
        const browser=spawn(join(windows,'explorer.exe'),[match[0]],{windowsHide:true,stdio:'ignore'})
        browser.on('error',()=>{})
        browser.unref()
      }
    }
    child.stdout.on('data',onText)
    child.stderr.on('data',onText)
    child.on('error',()=>resolve(false))
    child.on('close',code=>resolve(code===0))
  })
}

async function status(){
  try{return await query('status')}
  catch{throw Error('无法读取 Tailscale 状态。请在电脑上打开 Tailscale 并连接。')}
}

async function showConnection(){
  await ensureApp()
  await ensureInstalled()
  let state=await status()
  if(connect&&state.BackendState==='NoState'){
    // On Windows the service can still be running after the tray client exits.
    const tray=join(dirname(cli),'tailscale-ipn.exe')
    if(existsSync(tray)){
      console.log('正在启动 Tailscale 托盘程序…')
      const client=spawn(tray,[],{detached:true,windowsHide:true,stdio:'ignore'})
      client.on('error',()=>{})
      client.unref()
    }
  }
  if(connect){
    for(let i=0;i<15&&['NoState','Starting'].includes(state.BackendState);i++){
      await wait(1000)
      state=await status()
    }
  }
  if(connect&&state.BackendState==='NeedsLogin'){
    console.log('请在 Tailscale 网页用与 iPhone 相同的私人账号登录。请勿分享授权链接。')
    await authorize(['up','--hostname=shiti','--accept-routes=false','--timeout=4m'])
    state=await status()
  }
  if(state.BackendState!=='Running')throw Error('请在电脑右下角打开 Tailscale，选择 Log in 或 Connect。连接后再双击「手机访问.cmd」。')
  const owner=identity(state)
  if(!owner)throw Error('请检查 Tailscale 是否在线，使用个人账号且已启用 MagicDNS。')
  const {host}=owner
  const checkService=async()=>serviceState(host,await query('serve','status'))
  let site=await checkService()
  if(site==='public')throw Error('检测到此网址开启了公开访问，未连接。请先关闭 Funnel。')
  if(site==='occupied')throw Error('这个网址已被其他服务占用，原配置未改动。')
  if(site==='available' && connect){
    console.log('私人域名   '+host+'\n证书中的域名会出现在公开证书记录中。网页只允许电脑本机和同账号的私人设备访问。')
    if(!await question('为这个域名开启私人访问吗？'))return
    const next=identity(await status())
    if(!next||owner.host!==next.host||owner.login!==next.login||await checkService()!=='available')
      throw Error('账号或原有转发配置发生变化，请重新打开本窗口。')
    await ensureApp()
    console.log('如果弹出网页，请按提示允许 HTTPS 和 Serve。请勿启用公开的 Funnel。')
    if(!await authorize(['serve','--bg','--https=443',origin]))throw Error('没有完成 Serve 授权。请核对页面提示并重试。')
    site=await checkService()
  }
  if(site!=='ready')throw Error('尚未配置专用 HTTPS 网址。请双击「手机访问.cmd」完成设置。')
  const url='https://'+host+'/'
  console.log('\n手机网址   '+url)
  let result=await inspect(url)
  if(result==='unknown'&&connect){
    console.log('正在等待 HTTPS 证书和网络连接…')
    await wait(3500)
    result=await inspect(url)
  }
  if(result==='ready')console.log('电脑端已通过 HTTPS 访问验证。')
  else console.log('电脑端暂未验证这个 HTTPS 网址，首次签发证书可能需要等待。请稍后重试。')
  console.log('iPhone 连接同一 Tailscale 账号后，关掉 Wi-Fi，使用 5G 在 Safari 打开上面的网址。')
}

console.log('\n拾题 · 手机访问\n')
try{await showConnection()}
catch(e){console.log(e.code||e.cmd?'连接未完成，请检查 Tailscale 状态。':e.message)}
if(await question('\n需要在此窗口显示访问口令吗？')){
  try{
    const {AUTH_TOKEN}=JSON.parse(readFileSync(new URL('data/config.json',import.meta.url),'utf8').replace(/^\uFEFF/,''))
    if(!AUTH_TOKEN)throw Error()
    console.log('\n访问口令   '+AUTH_TOKEN+'\n请勿分享。输入手机后请关闭此窗口。')
  }catch{console.log('无法读取访问口令，请检查本机配置。')}
}
