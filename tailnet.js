import {execFile} from 'node:child_process'
import {join} from 'node:path'
import {promisify} from 'node:util'

export const origin='http://127.0.0.1:4311'
export const cli=join(process.env.ProgramFiles || 'C:\\Program Files','Tailscale','tailscale.exe')
const run=promisify(execFile)

export async function query(...args) {
  const {stdout}=await run(cli,[...args,'--json'],{encoding:'utf8',timeout:10000,windowsHide:true,maxBuffer:8*1024*1024})
  // Tailscale's JSON maps users by decimal ID. Avoid rounding a large ID.
  return JSON.parse(stdout,(k,v,ctx)=>k==='UserID'&&typeof v==='number'?ctx?.source??String(v):v)
}

export function identity(state) {
  if(state?.BackendState!=='Running'||state.Self?.Online===false)return null
  const host=state.Self?.DNSName?.replace(/\.$/,'').toLowerCase()
  const login=state.User?.[state.Self?.UserID]?.LoginName
  if(!host||!/^([a-z0-9-]+\.)+ts\.net$/.test(host)||!login||state.Self?.Tags?.length)return null
  return {host,login}
}

let loginCache
async function currentIdentity() {
  const now=Date.now()
  if(!loginCache || now>=loginCache.until){
    loginCache={until:now+15000,value:query('status').then(identity).catch(()=>null)}
  }
  return loginCache.value
}

// Only the loopback server and its trusted Tailscale Serve proxy are used.
// Serve sanitizes identity headers and adds the originating account itself.
export async function permitted(headers,lookup=currentIdentity) {
  if(headers['tailscale-funnel-request']!==undefined)return false
  const remote=headers['x-forwarded-host'] || headers['x-forwarded-for'] ||
    headers['tailscale-user-login'] || headers['tailscale-headers-info']
  if(!remote && /^(127\.0\.0\.1|localhost)(:4311)?$/i.test(headers.host||''))return true
  if(headers['x-forwarded-proto']!=='https'||!headers['tailscale-user-login'])return false
  const owner=await lookup()
  const host=(headers['x-forwarded-host']||headers.host||'').toLowerCase().replace(/:443$/,'')
  return !!owner && host===owner.host && headers['tailscale-user-login']===owner.login
}

export function serviceState(host,config) {
  const site=host+':443'
  if(config?.AllowFunnel?.[site])return 'public'
  const target=config?.Web?.[site]?.Handlers?.['/']?.Proxy
  if(target?.replace(/\/$/,'')===origin && config?.TCP?.['443']?.HTTPS===true)return 'ready'
  if(config?.TCP?.['443'] || config?.Web?.[site])return 'occupied'
  return 'available'
}
