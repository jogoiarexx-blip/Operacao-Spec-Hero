import { performance } from 'node:perf_hooks';
import { BOT_DIFFICULTIES, createMatch, step } from '../dist/client/sim.js';

const modes=['ruptura','controle','extracao','matamata'];
const cases=[];
for(const mode of modes){
  for(const teamSize of [2,3]){
    for(const botDifficulty of Object.keys(BOT_DIFFICULTIES))cases.push({mode,teamSize,botDifficulty});
  }
}

for(const options of cases){
  const match=createMatch([], {training:true,...options});
  const start=performance.now();
  for(let i=0;i<43000&&match.phase!=='finished';i++)step(match);
  const valid=match.phase==='finished'&&match.players.every(p=>
    [p.x,p.y,p.z,p.hp].every(Number.isFinite));
  if(!valid)process.exitCode=1;
  const sum=field=>match.players.reduce((total,p)=>total+p[field],0);
  console.log(JSON.stringify({...options,valid,phase:match.phase,tick:match.tick,score:match.score,
    ms:Math.round(performance.now()-start),plants:sum('plants'),defuses:sum('defuses'),deliveries:sum('deliveries')
  }));
}
