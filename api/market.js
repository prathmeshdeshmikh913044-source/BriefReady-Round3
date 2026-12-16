'use strict';
const id = () => require('node:crypto').randomBytes(24).toString('hex');
const now = () => new Date().toISOString();
const streams = new Map();
function subscribe(user, res, valid) {
  res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});
  const group = streams.get(user) || new Set();
  streams.set(user,group);
  group.add(res);
  res.write('retry: 4000\n: connected\n\n');
  const timer = setInterval(()=>valid() ? res.write(': keepalive\n\n') : res.end(), 20000);
  res.on('close',()=>{ clearInterval(timer); group.delete(res); if(!group.size) streams.delete(user); });
}
function emit(user,event='marketplace_updated',data={}) {
  for(const res of streams.get(user)||[]) res.write('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n');
}
function mask(s) {
  return s.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[email hidden]')
    .replace(/(?:\+?91[ -]?)?\b[6-9](?:[ -]?\d){9}\b/g,'[phone hidden]');
}
function handle({route,method,input:x,user,get,put,db,fail,analyze}) {
  const uid=user.id, role=user.role, client=role==='client';
  const check=(ok,msg='Action unavailable.',code=400)=>{if(!ok)throw fail(code,msg);};
  const str=(v,n=2000,optional=false)=>{
    check(typeof v==='string' && v.trim().length<=n && (optional||v.trim()),'Check text and length.');
    return v.trim();
  };
  const money=(v,min=500)=>{check(Number.isSafeInteger(v)&&v>=min&&v<=1e9,'Invalid amount.');return v;};
  const m=get('market:v1')||{requests:[],projects:[],threads:[],reviews:[],notifications:[],safety:[]};
  const mine=a=>a.clientId===uid||a.freelancerId===uid;
  const peer=a=>client?a.freelancerId:a.clientId;
  const blocked=other=>m.safety.some(s=>s.type==='block'&&((s.by===uid&&s.targetId===other)||(s.targetId===uid&&s.by===other)));
  const users=db.prepare("SELECT json_extract(value,'$.id') id,json_extract(value,'$.role') role,json_extract(value,'$.name') name FROM records WHERE key LIKE 'user:%'").all();
  const profile=who=>get('profile:'+who)||{};
  function card(u) {
    const p=profile(u.id), jobs=m.projects.filter(a=>a.freelancerId===u.id);
    const completedCount=jobs.filter(a=>a.status==='Completed').length;
    const maxActiveProjects=p.maxActiveProjects||3;
    return {...u,headline:p.title||'Freelancer',skills:Array.isArray(p.skills)?p.skills:[],bio:p.bio||'',
      experience:Number(String(p.experience||'').match(/\d+/)?.[0]||0), languages:p.languages||[],
      timezone:p.city||'',rate:Number(p.rate)||1500, maxActiveProjects,completedCount,portfolio:[],
      availability:jobs.length-completedCount>=maxActiveProjects?'Busy':p.availability||'Available now',responseTime:'—'};
  }
  const visible=()=>{
    const threads=m.threads.filter(t=>mine(t)&&!blocked(peer(t))).map(t=>t.projectId? t :
      {...t,messages:t.messages.map(msg=>({...msg,text:mask(msg.text)}))});
    const contacts=new Set([...m.requests,...m.projects,...threads].filter(mine).map(peer));
    return {users:users.filter(u=>u.id===uid||contacts.has(u.id)||(client&&u.role==='freelancer'&&!blocked(u.id)&&profile(u.id).title)).map(card),
      requests:m.requests.filter(mine),projects:m.projects.filter(mine),threads,
      reviews:m.reviews.filter(r=>client||r.freelancerId===uid).map(r=>mine(r)?r:{rating:r.rating,freelancerId:r.freelancerId,text:r.text,freelancerReply:r.freelancerReply,createdAt:r.createdAt}),
      notifications:m.notifications.filter(n=>n.to===uid).slice(0,60),blockedIds:users.filter(u=>blocked(u.id)).map(u=>u.id)};
  };
  const path=route.slice('/api/marketplace/'.length);
  if(method==='GET'&&path==='state')return visible();
  if(method==='GET'&&path==='profile')return {profile:profile(uid)};
  const [kind,key,action,extra]=path.split('/');
  check(!extra && method===(['projects','profile'].includes(kind)?'PATCH':'POST'),'Invalid action.',405);
  const touched=new Set();
  function notify(a,text,page){
    const to=peer(a);
    touched.add(to);
    m.notifications.unshift({id:id(),to,role:client?'freelancer':'client',page,text,threadId:page==='messages'?a.id:undefined,time:now(),read:false});
  }
  function find(list){
    const row=list.find(a=>a.id===key&&mine(a));
    check(row,'Record unavailable.',404);return row;
  }
  function freelancer(fl){
    const u=users.find(u=>u.id===fl&&u.role==='freelancer');
    check(client&&u&&!blocked(fl)&&profile(fl).title,'Freelancer unavailable.',403);
    return card(u);
  }
  let thread;
  if(path==='profile'){
    const patch=x.profile||x, p=profile(uid);
    for(const k of ['title','bio','city','portfolio','github','phone','company','website','industry','experience','clientType']){
      if(k in patch)p[k]=str(patch[k],k==='bio'?3000:400,true);
    }
    for(const k of ['languages','skills'])if(k in patch){
      check(Array.isArray(patch[k])&&patch[k].length<=40);p[k]=patch[k].map(s=>str(s,80));
    }
    if('rate' in patch)p.rate=money(patch.rate,1);
    if('maxActiveProjects' in patch){check(Number.isInteger(patch.maxActiveProjects)&&patch.maxActiveProjects>=1&&patch.maxActiveProjects<=100);p.maxActiveProjects=patch.maxActiveProjects;}
    if('availability' in patch){check(['Available now','Busy','Not accepting requests'].includes(patch.availability));p.availability=patch.availability;}
    put('profile:'+uid,p);
    if(!client)users.filter(u=>u.role==='client').forEach(u=>touched.add(u.id));
  }else if(path==='notifications/read'){
    m.notifications.forEach(n=>{if(n.to===uid&&(!x.id||n.id===x.id))n.read=true;});
  }else if(path==='safety'){
    check(['block','report'].includes(x.type)&&x.targetId!==uid&&users.some(u=>u.id===x.targetId));
    m.safety.push({by:uid,type:x.type,targetId:x.targetId,reason:str(x.reason||'',2000,true),at:now()});touched.add(x.targetId);
  }else if(path==='threads'){
    freelancer(x.freelancerId);
    thread=m.threads.find(t=>mine(t)&&peer(t)===x.freelancerId);
    if(!thread){
      thread={id:id(),clientId:uid,freelancerId:x.freelancerId,title:'Pre-Hire Inquiry',projectId:null,messages:[]};
      m.threads.unshift(thread);touched.add(peer(thread));
    }
  }else if(kind==='threads'&&action==='messages'){
    const t=find(m.threads);
    check(!blocked(peer(t)),'Conversation unavailable.',403);
    const text=str(x.text,4000), last=t.messages.at(-1);
    if(!(last?.senderId===uid&&last.text===text&&Date.now()-Date.parse(last.timestamp)<1500)){
      t.messages.push({id:id(),senderId:uid,text,attachments:[],timestamp:now(),readBy:[uid]});
      notify(t,'New message · '+t.title,'messages');
    }
  }else if(path==='requests'){
    const fl=freelancer(x.freelancerId);
    check(fl.availability==='Available now','This freelancer is unavailable.',409);
    const budgetMin=money(x.budgetMin,0),budgetMax=money(x.budgetMax),offer=money(x.offer);
    check(budgetMin<=budgetMax,'Check your budget range.');
    const deadline=str(x.deadline,10);
    check(/^\d{4}-\d{2}-\d{2}$/.test(deadline)&&Number.isFinite(Date.parse(deadline))&&new Date(deadline).toISOString().slice(0,10)===deadline,'Invalid deadline.');
    const title=str(x.title,200),description=str(x.description,8000);
    check(!m.requests.some(a=>mine(a)&&peer(a)===fl.id&&a.title===title&&a.description===description&&['Pending','Countered'].includes(a.status)),'Request already open.',409);
    const a={id:id(),clientId:uid,freelancerId:fl.id,title,description,budgetMin,budgetMax,deadline,splitMilestones:!!x.splitMilestones,
      status:'Pending',offers:[{by:uid,role,amount:offer,note:'Initial offer',at:now()}]};
    m.requests.unshift(a);notify(a,'New request · '+title,'requests');
  }else if(kind==='requests'){
    const a=find(m.requests),last=a.offers.at(-1);
    check(['Pending','Countered'].includes(a.status),'Request already closed.',409);
    if(action==='decline')a.status=client?'Withdrawn':'Declined';
    else{
      check(!blocked(peer(a))&&last.by!==uid,'Wait for the other participant.',409);
      check(x.offerCount===a.offers.length,'Offer changed. Refresh the request.',409);
      if(action==='counter'){
        a.offers.push({by:uid,role,amount:money(x.amount),note:str(x.note||'',1000,true),at:now()});a.status='Countered';
      }else{
        check(action==='accept');
        const {clientId,freelancerId,title,deadline,description}=a;
        const fl=users.find(u=>u.id===freelancerId);
        check(fl&&card(fl).availability==='Available now','Capacity unavailable.',409);
        a.status='Accepted';
        const price=last.amount, first=Math.floor(price/2);
        const milestones=(a.splitMilestones?[['Kickoff',first],['Delivery',price-first]]:[['Delivery',price]]).map(([title,amount])=>({id:id(),title,amount,status:'In Progress'}));
        const projectId=id().toUpperCase();
        m.projects.unshift({id:projectId,clientId,freelancerId,title,deadline,rawMessage:description,agreedPrice:price,milestones,
          status:'Pending',progress:0,paymentStatus:'Pending',createdAt:now(),clientMarkedComplete:false,freelancerMarkedComplete:false});
        const t=m.threads.find(t=>t.clientId===clientId&&t.freelancerId===freelancerId&&!t.projectId);
        if(t)Object.assign(t,{title,projectId});
        else m.threads.unshift({id:id(),clientId,freelancerId,title,projectId,messages:[]});
        put('brief:'+projectId,{owner:freelancerId,number:1,bundle:{revision:1,project:{id:projectId,title,message:description,approved_version:0},
          items:analyze(description),attachments:[],snapshots:[],changeRequests:[],versions:[],activity:[]}});
      }
    }
    notify(a,a.status+' · '+a.title,a.status==='Accepted'?'projects':'requests');
  }else if(kind==='projects'){
    const a=find(m.projects);
    if(action==='pay'){check(client,'Only the client can record payment.',403);a.paymentStatus='Paid';}
    else{
      check(a.status!=='Completed','Project already complete.',409);
      if(action==='milestone'){
        const ms=a.milestones.find(s=>s.id===x.milestoneId);
        check(ms&&['Completed','In Progress'].includes(x.status));
        ms.status=x.status;
        a.clientMarkedComplete=a.freelancerMarkedComplete=false;
      }else{
        check(action==='complete');
        a[role+'MarkedComplete']=true;
        if(a.clientMarkedComplete&&a.freelancerMarkedComplete){
          a.status='Completed';a.completedAt=now();a.milestones.forEach(s=>s.status='Completed');
        }
      }
      a.progress=Math.round(100*a.milestones.filter(s=>s.status==='Completed').length/a.milestones.length);
    }
    notify(a,'Project updated · '+a.title,'projects');
  }else if(path==='reviews'){
    const a=m.projects.find(a=>a.id===x.projectId&&mine(a));
    check(client&&a?.status==='Completed'&&!m.reviews.some(r=>r.projectId===a.id),'Review unavailable.',409);
    check(Number.isInteger(x.rating)&&x.rating>=1&&x.rating<=5);
    m.reviews.unshift({id:id(),projectId:a.id,clientId:uid,freelancerId:a.freelancerId,rating:x.rating,text:str(x.text),createdAt:now(),freelancerReply:''});
    notify(a,'New review','rate-limit');
  }else if(kind==='reviews'&&action==='reply'){
    const r=find(m.reviews);check(!client&&!r.freelancerReply,'Reply unavailable.',409);
    r.freelancerReply=str(x.reply);notify(r,'Review reply','projects');
  }else throw fail(404,'Action unavailable.');
  put('market:v1',m);
  const state=visible();
  return {state,thread:thread&&state.threads.find(t=>t.id===thread.id),touched};
}
module.exports={handle,subscribe,emit};
