// Public browser credentials only. Never return a service-role/secret key.
module.exports = function(req,res){
  res.setHeader('Cache-Control','no-store');
  const configured=require('../memory/config.json');
  const url=process.env.MEMORY_SUPABASE_URL||configured.url||'',key=process.env.MEMORY_SUPABASE_PUBLISHABLE_KEY||configured.key||'';
  let valid=false;
  try { valid=new URL(url).protocol==='https:' && (key.startsWith('sb_publishable_') || (JSON.parse(Buffer.from(key.split('.')[1]||'','base64url').toString()).role==='anon')); } catch{}
  res.status(200).json(valid?{enabled:true,url,key}:{enabled:false});
};
