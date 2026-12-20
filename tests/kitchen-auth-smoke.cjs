const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const assert=require('node:assert/strict');
const source=readFileSync('kitchen/kitchen.js','utf8');
// Lightweight DOM and Supabase doubles: no network, real account, or customer data.
const nodes=new Map(), docEvents={},winEvents={}, storage=new Map(), calls=[];
const tabs=['kitchen','orders','customers','mail','cash','team'].map(tab=>({dataset:{tab},hidden:false,setAttribute(){},insertAdjacentHTML(){},closest(sel){return sel==='.tab'?this:null}}));
function node(id) {
  if(nodes.has(id)) return nodes.get(id);
  const n={id,hidden: id==='app'||id==='drawer'||id==='reset-form',open:false,disabled:false,value:'',innerHTML:'',textContent:'',dataset:{},selectedIndex:0,onclick:null,
    listeners:{},classList:{add(){},remove(){},toggle(){}},style:{setProperty(){}},
    addEventListener(ev,fn){this.listeners[ev]=fn},replaceChildren(){this.innerHTML='';this.textContent=''},querySelector(){return node('nested')},
    querySelectorAll(){return []},before(){},append(){},setAttribute(){},reportValidity(){return true},
    closest(){return null},close(){this.open=false},focus(){},click(){return this.listeners.click?.({target:this})}};
  nodes.set(id,n);return n;
}
const document={
  getElementById:node,createElement:tag=>node('new-'+tag),querySelector:sel=>tabs.find(t=>sel.includes(t.dataset.tab))||node('query'),
  querySelectorAll:sel=>sel==='.tab'?tabs:[],addEventListener(ev,fn){(docEvents[ev]||=[]).push(fn)},
  documentElement:{style:{setProperty(){}}},body:node('body'),visibilityState:'visible',title:''
};
const st={user:null,role:null,cb:null,fire(ev){this.cb?.(ev, this.user?{user:this.user}:null)}};
const now=new Date().toISOString(), sample={id:'o1',number:123,status:'new',mode:'Collection',created_at:now,slot_at:now,total:17,delivery_fee:0,customer_id:'c1',customers:{name:'TEST PERSON',phone:'TEST'},order_items:[]};
const data={orders:[sample],customer_summary:[{id:'c1',name:'TEST PERSON',phone:'TEST',email:'test@example.invalid',orders:1,spent:17,last_order_at:now}],kitchen_costs:[],kitchen_estimate_rates:{pennies:{}},site_settings:[{key:'delivery_enabled',value:true}],cash_ups:[],staff:[]};
const sb={auth:{
  async getUser(){calls.push('getUser');return st.user?{data:{user:st.user},error:null}:{data:{user:null},error:{message:'No session'}}},
  async signInWithPassword({email}){if(email.startsWith('bad'))return {error:{message:'Invalid'}};st.user={id:'u-'+email,email};st.role=email.split('@')[0];st.fire('SIGNED_IN');return {error:null}},
  async signUp(){return {error:null}},async resetPasswordForEmail(){return {error:null}},async updateUser(){return {error:null}},
  async signOut(){st.user=null;st.role=null;st.fire('SIGNED_OUT');return {error:null}},onAuthStateChange(cb){st.cb=cb}
},async rpc(name){calls.push(name);return {data:name==='staff_role'?st.role:name==='kitchen_tickets'?[]:null,error:null}},
from(name){calls.push('from:'+name);const q={select(){return q},gte(){return q},eq(){return q},order(){return q},limit(){return q},single(){return q},then(resolve){return Promise.resolve({data:data[name]??[],error:null}).then(resolve)}};return q},
channel(){calls.push('subscribe');return {on(){return this},subscribe(cb){cb('SUBSCRIBED');return this}}},async removeChannel(){calls.push('unsubscribe')},functions:{async invoke(){return {data:{segments:[],counts:[],campaigns:[],ready:false}}}}};
const store={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
const window={DESI:{orders:{url:'mock',key:'mock'}},supabase:{createClient:()=>sb},addEventListener(ev,fn){winEvents[ev]=fn}};
const ctx={window,document,navigator:{},location:{hash:'',origin:'https://test.invalid',pathname:'/kitchen/'},history:{replaceState(){}},localStorage:store,sessionStorage:store,
  setTimeout,clearTimeout,setInterval:()=>1,clearInterval(){},console,confirm:()=>true,Option:function(){},Blob,URL};
runInNewContext(source,ctx);
const flush=()=>new Promise(r=>setTimeout(r,20));
const click=async id=>{await node(id).listeners.click?.({target:node(id)});await flush()};
const signIn=async role=>{node('email').value=role+'@example.invalid';node('password').value='testpassword123';await node('login-form').listeners.submit({preventDefault(){}});await flush()};
const tab=t=>tabs.find(x=>x.dataset.tab===t);
async function selectTab(t){for(const fn of docEvents.click||[])await fn({target:tab(t)});await flush()}
(async()=>{
await flush();
assert.equal(node('app').hidden,true);
assert.equal(calls.some(c=>c.startsWith('from:')||c==='kitchen_tickets'),false);
console.log('PASS guest cannot start private data requests');
await signIn('bad');assert.match(node('login-msg').textContent,/Could not sign in/);
await signIn('unknown');assert.equal(node('app').hidden,true);assert.match(node('login-msg').textContent,/does not have kitchen access/);
console.log('PASS bad credentials and unknown role fail closed');
await signIn('owner');assert.equal(node('app').hidden,false);assert.equal(node('role').textContent,'Owner');for(const t of tabs)assert.equal(t.hidden,false);
await selectTab('customers');assert.match(node('c-table').innerHTML,/TEST PERSON/);
node('drawer').hidden=false;node('drawer').innerHTML='TEST PERSON';
await click('signout');assert.equal(node('app').hidden,true);assert.equal(node('drawer').hidden,true);assert.equal(node('drawer').innerHTML,'');assert.equal(node('c-table').innerHTML,'');assert.equal(node('c-table')._list.length,0);
console.log('PASS owner sees intended tabs and signout clears protected data');
await signIn('manager');assert.equal(tab('team').hidden,true);assert.equal(tab('customers').hidden,false);
await selectTab('customers');assert.match(node('c-table').innerHTML,/TEST PERSON/);
node('drawer').hidden=false;node('drawer').innerHTML='TEST PERSON';
st.role='kitchen';st.fire('TOKEN_REFRESHED');await flush();assert.equal(node('role').textContent,'Kitchen');assert.equal(tab('customers').hidden,true);assert.equal(node('c-table').innerHTML,'');assert.equal(node('drawer').hidden,true);assert.equal(calls.includes('kitchen_tickets'),true);
console.log('PASS manager downgrade erases high-privilege views');
st.role=null;st.fire('TOKEN_REFRESHED');await flush();assert.equal(node('app').hidden,true);assert.match(node('login-msg').textContent,/does not have kitchen access/);
console.log('PASS role removal locks dashboard');
for(const r of ['counter','driver','kitchen']) {await signIn(r);assert.equal(node('app').hidden,false);for(const t of tabs)if(t.dataset.tab!=='kitchen')assert.equal(t.hidden,true);st.user=null;st.role=null;st.fire('SIGNED_OUT');await flush();assert.equal(node('app').hidden,true);}
console.log('PASS restricted roles and cross-tab signout callback');
st.user={id:'u-recovery',email:'owner@example.invalid'};st.role='owner';st.fire('PASSWORD_RECOVERY');await flush();assert.equal(node('reset-form').hidden,false);assert.equal(node('app').hidden,true);
node('new-password').value=node('new-password2').value='newpassword123';await node('reset-form').listeners.submit({preventDefault(){}});await flush();assert.equal(node('app').hidden,true);assert.equal(node('reset-form').hidden,true);assert.match(node('login-msg').textContent,/Password updated/);
console.log('PASS recovery requires fresh login');
})().catch(e=>{console.error(e);process.exitCode=1});
