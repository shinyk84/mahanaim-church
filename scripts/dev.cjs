const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),port=Number(process.env.PORT)||8768;
const apis={'/api/verses':require('../api/verses.js'),'/api/memory-config':require('../api/memory-config.js')};
http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  res.status=function(code){this.statusCode=code;return this;};res.json=function(data){this.setHeader('Content-Type','application/json');this.end(JSON.stringify(data));return this;};
  if(apis[url.pathname]){req.query=Object.fromEntries(url.searchParams);await apis[url.pathname](req,res);return;}
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  let relative=decodeURIComponent(url.pathname);if(relative.endsWith('/'))relative+='index.html';
  const file=path.resolve(root,'.'+relative);
  if(!file.startsWith(root+path.sep)||relative.split('/').some(x=>x.startsWith('.'))){res.writeHead(403).end();return;}
  const data=await fs.promises.readFile(file);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'})[path.extname(file)]||'application/octet-stream');res.end(data);
 }catch{res.writeHead(404).end();}
}).listen(port,'127.0.0.1',()=>console.log('Local preview: http://127.0.0.1:'+port+'/#/ko/memory'));
