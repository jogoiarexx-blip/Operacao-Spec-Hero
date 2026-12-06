// Local profile and recent opponents. No remote database or account service.
const KEY='spec-hero.p2p.v2';
export function readSocial(storage=globalThis.localStorage){
 try{const data=JSON.parse(storage.getItem(KEY)||'null');
 if(data&&typeof data.id==='string'&&/^[a-f0-9]{32}$/.test(data.id)&&Array.isArray(data.recent))return {id:data.id,recent:data.recent.filter(p=>p&&typeof p.id==='string'&&typeof p.name==='string').slice(0,30),
  friends:Array.isArray(data.friends)?data.friends.filter(p=>typeof p?.id==='string'&&typeof p.name==='string').slice(0,50):[]};
 }catch{}
 return {id:crypto.randomUUID().replaceAll('-',''),recent:[],friends:[]};
}
export function saveSocial(data,storage=globalThis.localStorage){try{storage.setItem(KEY,JSON.stringify(data));}catch{}}
export function rememberOpponent(data,p,mode,now=Date.now()){
 if(!p||!p.profileId||p.profileId===data.id||!/^[-a-zA-Z0-9]{8,64}$/.test(p.profileId))return data;
 const previous=data.recent.find(x=>x.id===p.profileId);
 const name=String(p.name||'Operador').slice(0,18);
 return {...data,friends:(data.friends||[]).map(friend=>friend.id===p.profileId?{...friend,name}:friend),recent:[{id:p.profileId,name,mode,at:now,played:(previous?.played||0)+1},...data.recent.filter(x=>x.id!==p.profileId)].slice(0,30)};
}
export function toggleFriend(data,id){
 const friends=data.friends||[];
 if(friends.some(p=>p.id===id))return {...data,friends:friends.filter(p=>p.id!==id)};
 const peer=data.recent.find(p=>p.id===id);
 return peer?{...data,friends:[{id:peer.id,name:peer.name},...friends].slice(0,50)}:data;
}
export function inviteLink(code,kind,href=location.href){
 const u=new URL(href);u.search='';u.hash='p2p-'+kind+'='+encodeURIComponent(code);return u.href;
}
export function unpackInvite(value,kind){
 const raw=String(value||'').trim();
 const marker='#p2p-'+kind+'=';
 if(raw.includes(marker)){try{return decodeURIComponent(raw.slice(raw.indexOf(marker)+marker.length));}catch{throw Error('Link inválido.');}}
 if(raw.includes('#p2p-'))throw Error('Use o link de '+(kind==='answer'?'resposta':'convite')+'.');
 return raw;
}
export function roomLabel(id){return String(id||'').slice(0,6).toUpperCase();}
