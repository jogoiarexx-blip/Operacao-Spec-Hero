export const COMMAND_BUTTONS=['jump','skill1','skill2','ultimate','ping','pickup','inspect','reload'];
const AXES={moveX:1,moveZ:1,yaw:Math.PI*2,pitch:1.48};
const HELD=['aim','fire','interact','sprint','crouch','quiet'];
const MAX_SEQUENCE=Number.MAX_SAFE_INTEGER;

export function cleanInput(raw,round,{commands=true}={}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const clean={};
 if(Number.isSafeInteger(raw.seq)&&raw.seq>0&&raw.seq<=MAX_SEQUENCE-1)clean.seq=raw.seq;
 for(const [key,max] of Object.entries(AXES)){
  if(Number.isFinite(raw[key]))clean[key]=Math.max(-max,Math.min(max,raw[key]));
 }
 for(const key of commands?[...HELD,...COMMAND_BUTTONS]:HELD)if(raw[key]===true)clean[key]=true;
 if(!commands)return clean;
 if(raw.slot===1||raw.slot===2)clean.slot=raw.slot;
 if(typeof raw.hero==='string'&&['duna','risco','iris','nexo'].includes(raw.hero))clean.hero=raw.hero;
 const buy=raw.buy;
 if(buy?.round===round&&Number.isSafeInteger(buy.seq)&&buy.seq>0&&
    ['service','arc','fragment','carbine','smg','assault','marksman','heavy'].includes(buy.id))clean.buy={seq:buy.seq,round,id:buy.id};
 return clean;
}

export class PacketMeter{
 constructor(){this.reset();}
 reset(){this.seq=0;this.received=0;this.expected=0;}
 accept(seq){
  if(!Number.isSafeInteger(seq)||seq<=this.seq)return false;
  const gap=this.seq?Math.min(120,seq-this.seq):1;
  this.received=this.received*.97+1;
  this.expected=this.expected*.97+gap;
  this.seq=seq;
  return true;
 }
 get loss(){return this.expected>=4?Math.round(100*(1-this.received/this.expected)):null;}
}

export class InputRate{
 constructor(){this.tokens=40;this.at=0;}
 accept(now){
  this.tokens=Math.min(40,this.tokens+Math.max(0,now-this.at)*.09);
  this.at=now;
  if(this.tokens<1)return false;
  this.tokens--;
  return true;
 }
}

export function reliableEdges(input,last,previousBuy){
 const actions={};
 for(const key of COMMAND_BUTTONS)if(input[key]&&!last[key])actions[key]=true;
 if(input.slot&&input.slot!==last.slot)actions.slot=input.slot;
 if(input.hero&&input.hero!==last.hero)actions.hero=input.hero;
 if(input.buy&&input.buy.seq!==previousBuy)actions.buy=input.buy;
 return actions;
}
