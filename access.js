import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { check, settings, setConfig, readAccess, saveAccess } from './store.js'

const rememberFor=30*86400_000
const random=()=>randomBytes(32).toString('base64url')
let state
export function initAccess(){ state=readAccess() }
function commit(next){
  saveAccess(next)
  state=next
}
export const mac=(purpose,value,secret=state.secret)=>createHmac('sha256',secret)
  .update(purpose+'\n'+JSON.stringify(value)).digest('base64url')
export function equal(a,b){
  if(typeof a!=='string'||typeof b!=='string')return false
  const x=Buffer.from(a),y=Buffer.from(b)
  return x.length===y.length&&timingSafeEqual(x,y)
}

// Host and remote identity have already passed the Tailscale/loopback check.
function origin(req){
  return req.get('tailscale-user-login')
    ? 'https://'+(req.get('x-forwarded-host')||req.get('host')).toLowerCase().replace(/:443$/,'')
    : 'http://'+req.get('host').toLowerCase()
}
function cookieOptions(req){
  return {httpOnly:true,sameSite:'strict',secure:origin(req).startsWith('https:'),path:'/'}
}
function digest(req,ticket,secret,token=settings().AUTH_TOKEN){
  return mac('session',[origin(req),req.get('tailscale-user-login')||'',ticket,token],secret)
}
function current(req){
  const ticket=req.get('cookie')?.match(/(?:^|;\s*)notebook=([\w-]{43})(?:;|$)/)?.[1]
  if(!ticket)return
  const id=digest(req,ticket)
  return state.sessions.find(s=>s.expires>Date.now()&&equal(id,s.digest))
}
export function requireSession(req){
  const session=current(req)
  check(session,'请重新输入访问口令。',401)
  return session
}
function grant(req,res,remember,newToken){
  const secret=newToken?random():state.secret
  const previous=newToken?null:current(req)
  const sessions=newToken?[]:state.sessions.filter(s=>s!==previous&&s.expires>Date.now()).slice(-63)
  const ticket=random()
  sessions.push({digest:digest(req,ticket,secret,newToken),expires:Date.now()+rememberFor,remember})
  commit({secret,sessions})
  const options=cookieOptions(req)
  if(remember)options.maxAge=rememberFor
  res.cookie('notebook',ticket,options)
  res.json({ok:true})
}

// Only two entry points, independent of any client-supplied forwarding address.
const attempts=new Map()
function verifyPassword(req,res,cfg,changing=false){
  const channel=req.get('tailscale-user-login')?'private':'local'
  const now=Date.now()
  const recent=(attempts.get(channel)||[]).filter(t=>now-t<60000)
  if(recent.length>=5){
    const seconds=Math.ceil((recent[0]+60000-now)/1000)
    res.set('Retry-After',String(seconds))
    check(false,'口令连续输错，请在 '+seconds+' 秒后再试。',429)
  }
  if(!equal(req.body.token,cfg.AUTH_TOKEN)){
    attempts.set(channel,[...recent,now])
    check(false,changing?'当前口令不正确，请再试一次。':'访问口令不正确，请再试一次。',changing?400:401)
  }
  attempts.delete(channel)
}
export function installAccess(app){
  app.use('/api',(req,res,next)=>{
    if(!['GET','HEAD'].includes(req.method)){
      const source=req.get('origin'),site=req.get('sec-fetch-site')
      check((!source||source===origin(req))&&(!site||site==='same-origin'||site==='none'),
        '访问来源不符，请从错题本原网址打开。',403)
    }
    next()
  })
  app.post('/api/access',(req,res)=>{
    check(req.is('application/json')&&req.body,'请使用 JSON 请求。')
    verifyPassword(req,res,settings())
    grant(req,res,req.body.remember!==false)
  })
  app.use('/api',(req,res,next)=>{
    res.locals.session=requireSession(req)
    if(req.method!=='GET')check(req.is('application/json')&&req.body,'请使用 JSON 请求。')
    next()
  })
  app.put('/api/access',(req,res)=>{
    const cfg=settings(),{token,nextToken}=req.body
    verifyPassword(req,res,cfg,true)
    check(typeof nextToken==='string'&&nextToken.trim()&&nextToken===nextToken.trim()&&!/[\r\n]/.test(nextToken),
      '请输入新口令，首尾不要留空格。')
    check(nextToken!==token,'新口令和当前口令相同。')
    check(nextToken!==cfg.DEEPSEEK_API_KEY.trim()&&nextToken!==process.env.DEEPSEEK_API_KEY?.trim(),
      '请为错题本单独设置口令，避免与 API key 相同。')
    setConfig({...cfg,AUTH_TOKEN:nextToken})
    grant(req,res,res.locals.session.remember,nextToken)
  })
  app.delete('/api/access',(req,res)=>{
    commit({...state,sessions:state.sessions.filter(s=>s!==res.locals.session&&s.expires>Date.now())})
    res.clearCookie('notebook',cookieOptions(req))
    res.json({ok:true})
  })
}
