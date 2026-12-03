import { pathToFileURL } from 'node:url';
import { createMatch, routeTo, step } from '../dist/client/sim.js';
import {
  BLOCKS, BOUNDS, CAPSULE_SPAWN, CATWALK, CORE_SPAWN, DELIVERY_BASES, INTERIORS,
  MOVEMENT, SITES, SPAWNS, STAIR_REACH, TERMINAL, eyeHeight
} from '../dist/client/world.js';

const DT=1/60;
const roster=[{id:'runner',team:0,hero:'risco'},{id:'target',team:1,hero:'risco'}];
const point=(x,z,y=0)=>({x,z,y});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

function live(){
  const match=createMatch(roster);
  step(match,{},match.timeLeft);
  return match;
}

function traverse(match,player,target){
  const dx=target.x-player.x, dz=target.z-player.z;
  const ticks=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(MOVEMENT.walk*DT)));
  const input={yaw:0,moveX:dx/(ticks*MOVEMENT.walk*DT),moveZ:-dz/(ticks*MOVEMENT.walk*DT)};
  const groundOnly=!player.y&&!target.y;
  for(let i=0;i<ticks;i++){
    step(match,{[player.id]:input},DT);
    if(groundOnly&&player.y>.03)return null;
  }
  if(distance(player,target)>.07||Math.abs(player.y-(target.y||0))>.04)return null;
  return ticks;
}

// Each segment uses the same movement entry point as a live player. If a direct
// segment is blocked, try it again through the same cached graph used by bots.
export function measureRoute(start,points){
  const match=live(),player=match.players[0];
  let from=point(start.x,start.z,start.y), ticks=0;
  const trySegment=(a,b)=>{
    match.timeLeft=105;
    Object.assign(player,{...a,vy:0,landingLeft:0,stair:0});
    return traverse(match,player,b);
  };
  for(const target of points){
    const direct=trySegment(from,target);
    if(direct!==null){ticks+=direct;from=target;continue;}
    const path=routeTo(from,target);
    if(!path.length)return {blocked:target,at:from};
    const waypoints=[...path,target];
    let next=0;
    while(next<waypoints.length){
      let found=false;
      // Refine the grid route with straight segments checked by live collision.
      for(let index=waypoints.length-1;index>=next;index--){
        const node=waypoints[index], elapsed=trySegment(from,node);
        if(elapsed===null)continue;
        ticks+=elapsed;from=node;next=index+1;found=true;
        break;
      }
      if(!found)return {blocked:waypoints[next],at:from};
    }
  }
  return {ticks,seconds:Math.round(ticks*100/60)/100};
}

function shot(from,to){
  const match=live(),[shooter,target]=match.players;
  Object.assign(shooter,point(from.x,from.z,from.y));
  Object.assign(target,point(to.x,to.z,to.y));
  const dx=to.x-from.x,dz=to.z-from.z;
  const dy=(to.y||0)+1.23-((from.y||0)+eyeHeight(shooter));
  step(match,{runner:{yaw:-Math.atan2(dx,-dz),pitch:Math.atan2(dy,Math.hypot(dx,dz)),fire:true,aim:true}});
  return target.hp<210;
}

export function auditMap(){
  const routes={};
  for(const [index,site] of SITES.entries()){
    const side=index===0?-1:1;
    const hall=INTERIORS.find(b=>Math.sign(b.x)===side&&b.theme);
    routes['ataque-interno-'+site.id]=measureRoute(SPAWNS[0][index],[point(side*8,26),point(side*12,-10),site]);
    routes['ataque-flanco-'+site.id]=measureRoute(SPAWNS[0][index],[point(hall.x,hall.z+hall.d/2+1),point(hall.x,hall.z-hall.d/2-1),site]);
    routes['ataque-passarela-'+site.id]=measureRoute(SPAWNS[0][index],[
      point(0,CATWALK.z+STAIR_REACH+1),CATWALK,point(0,CATWALK.z-STAIR_REACH-.6),
      point(side*12,-10),site
    ]);
    routes['defesa-'+site.id]=measureRoute(SPAWNS[1][index],[site]);
    routes['extracao-'+site.id]=measureRoute(CAPSULE_SPAWN,[DELIVERY_BASES[index]]);
    routes['nucleo-'+site.id]=measureRoute(SPAWNS[0][index],[CORE_SPAWN]);
  }
  for(const [side,name] of [[-1,'O'],[1,'L']]){
    routes['extracao-norte-'+name]=measureRoute(CAPSULE_SPAWN,[
      point(side*1.94,-.85),point(side*2.05,-4.75),point(side*2.05,-7.45),
      point(side*3.2,-15.75),point(side*6,-16.15),point(side*6,-37.3),DELIVERY_BASES[1]
    ]);
    routes['manutencao-'+name+'-norte']=measureRoute(point(side*6,-27),[point(side*6,-38)]);
    routes['manutencao-'+name+'-sul']=measureRoute(point(side*6,-38),[point(side*6,-27)]);
  }
  for(const hall of INTERIORS){
    const south=point(hall.x,hall.z+hall.d/2+.8),north=point(hall.x,hall.z-hall.d/2-.8);
    routes[hall.code+'-sul-norte']=measureRoute(south,[point(hall.x,hall.z),north]);
    routes[hall.code+'-norte-sul']=measureRoute(north,[point(hall.x,hall.z),south]);
  }
  const [a,b]=SITES;
  const front=[a,point(-10.8,-22),point(-10.8,-15.96),point(10.8,-15.96),point(10.8,-22),b];
  const north=[a,point(-15,-38.7),point(12,-38.7),point(12,-22),b];
  for(const [name,points] of [['frente',front],['norte',north]]){
    routes['rotacao-'+name+'-AB']=measureRoute(points[0],points.slice(1));
    const reverse=[...points].reverse();
    routes['rotacao-'+name+'-BA']=measureRoute(reverse[0],reverse.slice(1));
  }
  routes['sob-passarela-OL']=measureRoute(point(-3,CATWALK.z),[point(3,CATWALK.z)]);
  routes['sob-passarela-LO']=measureRoute(point(3,CATWALK.z),[point(-3,CATWALK.z)]);
  // Paths ending at the shared terminal cover the third Control zone.
  for(const [index,spawns] of SPAWNS.entries()){
    routes['controle-central-'+index]=measureRoute(spawns[2],[CAPSULE_SPAWN]);
  }
  const sight={
    reatorAB:shot(a,b),reatorBA:shot(b,a),
    passarelaCentral:shot(CATWALK,point(0,13))
  };
  for(const [side,name] of [[-1,'O'],[1,'L']]){
    sight['passarela-patio-'+name]=shot(point(0,27.6,CATWALK.y),point(side*14,28));
    sight['passarela-saida-'+name]=shot(point(0,22.1,CATWALK.y),point(side*14,16));
    sight['passarela-cobertura-'+name]=shot(CATWALK,point(side*8,16));
  }
  const anchors=[...SPAWNS.flat(),...SITES,...DELIVERY_BASES,CORE_SPAWN,CAPSULE_SPAWN,TERMINAL];
  const obstructed=anchors.filter(a=>{
    const r=a.radius||.36;
    return Math.abs(a.x)+r>BOUNDS.x||Math.abs(a.z)+r>BOUNDS.z||BLOCKS.some(b=>{
      const dx=Math.max(0,Math.abs(a.x-b.x)-b.w/2),dz=Math.max(0,Math.abs(a.z-b.z)-b.d/2);
      return Math.hypot(dx,dz)<r;
    });
  });
  return {routes,sight,obstructed};
}

export function validateMap({routes,sight,obstructed}){
  const errors=[];
  for(const [name,result] of Object.entries(routes)){
    if(!('ticks' in result))errors.push('Rota bloqueada: '+name);
  }
  const compare=(a,b,maxTicks)=>{
    if(Math.abs(routes[a].ticks-routes[b].ticks)>maxTicks)errors.push('Diferença de tempo: '+a+' / '+b);
  };
  for(const route of ['ataque-interno','ataque-flanco','ataque-passarela','defesa']){
    compare(route+'-A',route+'-B',39);
  }
  for(const route of ['frente','norte'])compare('rotacao-'+route+'-AB','rotacao-'+route+'-BA',6);
  compare('extracao-norte-O','extracao-norte-L',18);
  for(const name of Object.keys(sight)){
    if(sight[name] !== (name==='passarelaCentral'))errors.push('Linha de tiro inesperada: '+name);
  }
  if(obstructed.length)errors.push('Posições de objetivo ou nascimento obstruídas: '+JSON.stringify(obstructed));
  return errors;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=auditMap(), errors=validateMap(report);
  console.log(JSON.stringify({...report,errors},null,2));
  if(errors.length)process.exitCode=1;
}
