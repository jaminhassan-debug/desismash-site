import {createClient} from 'npm:@supabase/supabase-js@2.49.8'
const env=k=>Deno.env.get(k), url=env('SUPABASE_URL'), site='https://www.desismash.co.uk/'
const db=createClient(url,env('SUPABASE_SERVICE_ROLE_KEY'))
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'}
const reply=x=>Response.json(x,{headers})
const check=async q=>{const {data,error}=await q;if(error)throw Error('Database operation failed');return data}
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const segments=['Everyone','Repeat buyers','Away 30+ days','First order']
const matches=(c,s)=>[true,c.purchases>=2,c.last_seen && Date.parse(c.last_seen)<Date.now()-2592000000,c.purchases===1][segments.indexOf(s)]
async function audience(){
 const rows=await check(db.rpc('mail_audience'))
 if(rows.length>=1000) throw Error('Audience limit')
 return rows
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers})
 if(req.method!=='POST')return new Response('POST required',{status:405})
 try{
 const token=new URL(req.url).searchParams.get('stop')
 if(token){
 const r=await db.rpc('stop_mail',{k:token})
 return new Response(r.error?'This link could not be processed. Contact DesiSmash.':'You have unsubscribed from DesiSmash emails.',{status:r.error?400:200})
 }
 const auth=req.headers.get('Authorization')||''
 const user=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}})
 const {data:{user:me}}=await user.auth.getUser(auth.replace(/^Bearer /,''))
 if(!me || !me.email || !(await check(user.rpc('kitchen_management'))))return reply({error:'Management access required'})
 const p=await req.json(), campaigns=()=>db.from('mail_campaigns')
 const key=env('RESEND_API_KEY'), from=env('MARKETING_FROM'), ready=!!(key&&from)
 if(p.action==='list'){
 const rows=await audience()
 return reply({ready,segments,counts:segments.map(s=>rows.filter(c=>matches(c,s)).length),campaigns:await check(campaigns().select('*').order('updated',{ascending:false}).limit(100))})
 }
 if(p.action==='save'){
 const {subject,body,segment}=p
 if(!segments.includes(segment)||typeof subject!=='string'||typeof body!=='string'||!subject.trim()||!body.trim()||subject.length>120||body.length>4000||/[\r\n]/.test(subject))return reply({error:'Check the subject and message'})
 const values={subject,body,segment,updated:new Date().toISOString()}
 const q=p.id?campaigns().update(values).eq('id',p.id).eq('updated',p.updated).eq('state','draft'):campaigns().insert(values)
 return reply({campaign:await check(q.select().single())})
 }
 if(!ready||!['send','test'].includes(p.action))return reply({error:'Configure the sender first'})
 const c=await check(campaigns().select().eq('id',p.id).eq('updated',p.updated).eq('state','draft').single())
 const test=p.action==='test'
 const recipients=test?[{email:me.email}]:(await audience()).filter(r=>matches(r,c.segment))
 if(!test && (!recipients.length||p.confirm!==recipients.length||recipients.length>25))return reply({error:'Refresh the audience. Maximum 25 recipients per send.'})
 if(!test)await check(campaigns().update({state:'sending'}).eq('id',c.id).eq('updated',c.updated).eq('state','draft').select().single())
 let accepted=0,failed=0
 for(const r of recipients){
 try{
 let footer='Test preview · unsubscribe disabled', extra={}
 if(!test){
 const contact=await check(db.from('mail_contacts').upsert({email:r.email},{onConflict:'email',defaultToNull:false}).select().single())
 if(contact.stopped||!(await check(db.rpc('mail_audience').eq('email',r.email))).length){failed++;continue}
 const stop=url+'/functions/v1/kitchen-mail?stop='+contact.token
 extra={headers:{'List-Unsubscribe':'<'+stop+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}}
 footer='You opted in to DesiSmash emails. <a href="'+site+'kitchen/unsubscribe.html#'+contact.token+'">Unsubscribe</a>'
 }
 const html='<div style="max-width:540px;margin:auto;background:#fff5e9;color:#241913;font:17px/1.5 Arial;padding:28px"><b style="color:#b63904">DESISMASH</b><h1>'+escape(c.subject)+'</h1><p>'+escape(c.body).replaceAll('\n','<br>')+'</p><p><a style="display:inline-block;padding:12px 22px;background:#ff820e;color:#19120e;border-radius:26px" href="'+site+'">View the menu</a></p><small>DesiSmash by Chef Hass · '+footer+'</small></div>'
 const res=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(4000),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...test?{}:{'Idempotency-Key':c.id+'-'+recipients.indexOf(r)}},body:JSON.stringify({from,to:[r.email],subject:(test?'[Test] ':'')+c.subject,html,...extra})})
 if(res.ok)accepted++;else failed++
 }catch{failed++}
 if(!test){
 await check(campaigns().update({accepted,failed}).eq('id',c.id))
 await new Promise(resolve=>setTimeout(resolve,550))
 }
 }
 if(!test)await check(campaigns().update({state:failed?'review':'sent',updated:new Date().toISOString()}).eq('id',c.id))
 return reply({accepted,failed})
 }catch{return reply({error:'Could not complete this action. Refresh to check campaign status before retrying.'})}
})