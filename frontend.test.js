const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/public/index.html','utf8');
function app(){
 const nodes=new Map(),storage=new Map(),noop=()=>{};
 function getElementById(id){
   if(!nodes.has(id))nodes.set(id,{id,style:{setProperty:noop},dataset:{},value:'',innerHTML:'',setAttribute:noop,querySelector:()=>null,querySelectorAll:()=>[],classList:{add:noop,remove:noop,toggle:noop,contains:()=>false},getBoundingClientRect:()=>({top:0}),focus:noop});
   return nodes.get(id);
 }
 const document={addEventListener:noop,getElementById,querySelectorAll:()=>[],querySelector:()=>null,documentElement:getElementById('html'),body:getElementById('body')};
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const ctx={document,addEventListener:noop,crypto:require('crypto').webcrypto,location:{origin:'http://localhost',pathname:'/'},localStorage,sessionStorage:localStorage,BriefAudit:require('./public/audit'),requestAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,console,Intl,URL,structuredClone};
 ctx.window=ctx;
 const script=html.split('<script>').at(-1).split('</script>')[0];
 vm.runInNewContext(script.replace(/\}\)\(\);\s*$/, 'window.app={state,renderWorkspace,runAnalyzeFlow,buildClientReplyText,approvedText};})();'),ctx);
 return {...ctx.app,getElementById};
}
test('Both workspace templates render in a DOM stub',()=>{
 const {state,renderWorkspace,getElementById}=app();
 state.user.demo=true;
 for(const role of ['client','freelancer']){
   state.role=role;
   for(const page of role==='client'?['find','profile','projects','requests','messages']:['dashboard','projects','requests','messages','earnings','rate-limit']){
     state.navPage=page;getElementById('marketplaceContainer').innerHTML='';
     renderWorkspace();
     assert.ok(getElementById('marketplaceContainer').innerHTML.length>100,page);
   }
 }
});
test('Bakery question filtering, exclusion, title and versioned reply in templates',async()=>{
 const {state,renderWorkspace,runAnalyzeFlow,getElementById,buildClientReplyText,approvedText}=app();
 state.user.demo=true;
 await runAnalyzeFlow('I need a 5-page website for my bakery. Budget is ₹20,000. Delivery by 15 January 2027. No online payments. Contact form is required.');
 const b=state.brief;
 assert.match(b.title,/bakery/);
 for(const n of [1,2,3,4]){
   b.step=n;renderWorkspace();
   const view=getElementById('briefWorkspaceContainer').innerHTML;
   if(n===3)assert.doesNotMatch(view,/What is the target delivery date/);
   if(n===4){assert.match(view,/Contact form is required/);assert.match(view,/No online payments/);}
 }
 b.replyTone='executive';
 b.snapshots=[1,2].map(version=>({title:b.title,source:b.message,version,items:structuredClone(b.items)}));
 b.approvedVersion=1;
 state.role='client';renderWorkspace();
 assert.match(buildClientReplyText(),/v2 scope/);
 assert.match(approvedText(),/Approved v1/);
 assert.match(getElementById('briefWorkspaceContainer').innerHTML,/Approve v2/);
 b.snapshots=[];b.approvedVersion=0;renderWorkspace();
 assert.match(getElementById('briefWorkspaceContainer').innerHTML,/Waiting for freelancer submission/i);
});
