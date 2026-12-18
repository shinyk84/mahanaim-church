// Local-only integration fixture. Never deployed as an API.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'..');
async function start(){
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`);
 for(const file of fs.readdirSync(path.join(root,'supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',file),'utf8'));
 const users=new Map();let serial=Promise.resolve();
 function token(id){const t=Math.floor(Date.now()/1000),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return b({alg:'HS256',typ:'JWT'})+'.'+b({sub:id,aud:'authenticated',role:'authenticated',iat:t,exp:t+3600})+'.'+Buffer.from('local-test-only').toString('base64url');}
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1:8777');let text='';for await(const chunk of req)text+=chunk;
  const json=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
  try{
   if(u.pathname==='/api/memory-config')return json({enabled:true,url:'http://127.0.0.1:8777',key:'local-test-key'});
   if(u.pathname==='/auth/v1/signup'){
    const id=randomUUID();await (serial=serial.then(()=>db.query('insert into auth.users values($1)',[id])));const user={id,aud:'authenticated',role:'authenticated',is_anonymous:true,created_at:new Date().toISOString(),app_metadata:{},user_metadata:{}};users.set(id,user);
    return json({access_token:token(id),refresh_token:randomUUID(),expires_in:3600,token_type:'bearer',user});
   }
   if(u.pathname==='/auth/v1/user'){const id=JSON.parse(Buffer.from((req.headers.authorization||'').split('.')[1],'base64url')).sub;return json(users.get(id));}
   if(u.pathname.startsWith('/rest/v1/rpc/')){
    const name=u.pathname.split('/').pop();if(!/^memory_[a-z_]+$/.test(name))return json({},404);
    const id=JSON.parse(Buffer.from((req.headers.authorization||'').split('.')[1],'base64url')).sub;
    const args=JSON.parse(text||'{}'),keys=Object.keys(args),vals=Object.values(args).map(x=>x!==null&&typeof x==='object'?JSON.stringify(x):x);
    const task=async()=>{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');try{return (await db.query('select public.'+name+'('+keys.map((k,i)=>{if(!/^[a-z_]+$/.test(k))throw Error('bad key');return k+'=> $'+(i+1);}).join(',')+') as data',vals)).rows[0].data;}finally{await db.exec('reset role');}};
    const response=serial.then(task);serial=response.catch(()=>{});return json(await response);
   }
   if(u.pathname==='/api/verses'){
    const start=+u.searchParams.get('v1'),end=+u.searchParams.get('v2');return json({translation:'개역개정',verses:Array.from({length:end-start+1},(_,i)=>({v:start+i,text:'하나님이 자기 형상 곧 하나님의 형상대로 사람을 창조하시되 남자와 여자를 창조하시고'}))});
   }
   const target=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   if(!target.startsWith(root+path.sep))return json({},403);
   res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(target)]||'application/octet-stream');res.end(fs.readFileSync(target));
  }catch(e){json({message:e.message,code:e.code||'TEST_ERROR'},400);}
 });
 server.listen(8777,'127.0.0.1',()=>process.stdout.write('memory fixture ready\n'));
}
start().catch(e=>{console.error(e);process.exit(1);});
