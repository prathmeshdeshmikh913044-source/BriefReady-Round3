const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {fork}=require('node:child_process');
const {once}=require('node:events');
if(process.env.BR_TEST_WORKER==='yes'){
  const server=require('node:http').createServer(require('./api/handler'));
  server.listen(0,'127.0.0.1',()=>process.send(server.address().port));
  process.on('disconnect',()=>server.close());
}else test('Account session, marketplace messages and profile survive process restart',{timeout:15000},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'br-test-'));
  let worker,base;
   t.after(async () => {
    if (worker && worker.exitCode === null && worker.signalCode === null) {
      const exited = once(worker, 'exit');
      worker.kill();
      await exited;
    }
    await fs.promises.rm(dir, {
      recursive: true, force: true, maxRetries: 10, retryDelay: 100
    });
  });
  async function boot(){
    worker=fork(__filename,[],{env:{...process.env,NODE_TEST_CONTEXT:undefined,BR_TEST_WORKER:'yes',BRIEFREADY_DB:path.join(dir,'test.sqlite')}});
    const [port]=await once(worker,'message');
    base='http://127.0.0.1:'+port+'/api/';
  }
  async function call(path,cookie='',body,method=body?'POST':'GET'){
    const res=await fetch(base+path,{method,headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(res.status,200);
    return {data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
  }
  await boot();
  const signup=role=>call('auth/signup','',{role,fullName:role,email:role+'@example.org',password:'TestOnly2!'});
  const f=await signup('freelancer'),c=await signup('client');
  await call('marketplace/profile',f.cookie,{profile:{title:'Design studio'}},'PATCH');
  const inquiry=await call('marketplace/threads',c.cookie,{freelancerId:f.data.user.id});
  await call('marketplace/threads/'+inquiry.data.thread.id+'/messages',c.cookie,{text:'Website chahiye'});
  worker.disconnect();await once(worker,'exit');
  await boot();
  const {data}=await call('marketplace/state',f.cookie);
  assert.equal(data.threads[0].messages[0].text,'Website chahiye');
  assert.equal(data.users.find(u=>u.id===f.data.user.id).headline,'Design studio');
});
