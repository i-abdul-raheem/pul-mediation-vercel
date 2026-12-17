import {locales} from './locales.mjs';
const textFields={name:200,phone:50,email:254,callbackTime:200,otherName:200,otherContact:200,courtCase:200,description:1200};
const options={locale:Object.keys(locales),kind:['booking','mediation'],language:Object.keys(locales),safety:['yes','no','prefer-not'],consent:['yes'],dispute:['family','business','community','other'],otherAgreed:['yes','no','unsure'],format:['online','in-person','either'],permission:['yes']};
const base=['locale','kind','name','phone','email','language','callbackTime','safety','consent'];
const mediation=['dispute','otherAgreed','format'];
const optional=['otherName','otherContact','courtCase','description','permission'];
export function validateRequest(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {ok:false,fields:['kind']};
 const required=raw.kind==='mediation'?[...base,...mediation]:base;
 const allowed=raw.kind==='mediation'?[...required,...optional]:required;
 const fields=new Set();const data={};
 if(raw.website)fields.add('website');
 for(const key of allowed){
  const value=raw[key];
  if(value===undefined||value===''){if(required.includes(key))fields.add(key);continue;}
  if(typeof value!=='string'){fields.add(key);continue;}
  const clean=value.trim();
  if((required.includes(key)&&!clean)||(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(clean))||(options[key]&&!options[key].includes(clean))||(textFields[key]&&clean.length>textFields[key])){fields.add(key);continue;}
  data[key]=clean;
 }
 if(data.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(data.email))fields.add('email');
 if(data.phone&&(!/^[+\d\s().\-xX#]+$/u.test(data.phone)||data.phone.replace(/\D/g,'').length<7))fields.add('phone');
 if(data.permission==='yes'&&(!data.otherName||!data.otherContact)){if(!data.otherName)fields.add('otherName');if(!data.otherContact)fields.add('otherContact');}
 return fields.size?{ok:false,fields:[...fields]}:{ok:true,data:{...data,permission:data.kind==='mediation'&&data.permission==='yes'}};
}
