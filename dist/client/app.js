import { Game, MODE_NAMES, RETICLES, RETICLE_COLORS, hudOptions } from './game.js?v=cp14';
import { botDifficultyOf } from './sim.js?v=cp14';
import { makeOperatorPreviewActor } from './arena.js?v=cp14';
import { IRIS_MOTIONS, OPERATOR_MOTIONS, OPERATOR_GESTURES, mountOperatorPreview } from './iris-model.js?v=cp09';
let closeOperatorPreview=null;
import { weaponArt } from './weapon-art.js?v=cp09';
import { RoomNet } from './net.js?v=versus01';
import { DirectVersus } from './direct-versus.js?v=cp09';
import { ShortVersus, normalizeCode } from './short-versus.js?v=cp09';
import { readSocial,saveSocial,rememberOpponent,toggleFriend,inviteLink,unpackInvite,roomLabel } from './p2p-social.js?v=cp09';
import { HEROES, WEAPONS, combatOf } from './world.js?v=cp09';
import { QUALITY, qualityOf } from './look.js?v=cp11';

const $ = id => document.getElementById(id);
const paths = {
  play:'M7 4l13 8-13 8z', playfill:'M6 3l15 9-15 9z', ops:'M16 20v-2c0-3-2-5-5-5H8c-3 0-5 2-5 5v2m13-15a4 4 0 0 1 0 8m3 2c2 1 3 3 3 5M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  keys:'M2 6h20v13H2z M6 10h1m3 0h1m3 0h1m3 0h1M7 15h10',layers:'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  network:'M9 3h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 8v4M5 16v-4h14v4',pin:'M12 21s7-7 7-12a7 7 0 1 0-14 0c0 5 7 12 7 12z M14 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  volume:'M3 10h4l5-5v14l-5-5H3z M16 9c2 2 2 4 0 6m3-9c4 3 4 9 0 12',mute:'M3 10h4l5-5v14l-5-5H3z M16 9l6 6m0-6-6 6',
  rupture:'M12 2l3 5-3 5-3-5z M3 14l5-1 3 5-3 4-5-1z M16 13l5 1v7l-5 1-3-4z',flag:'M5 22V3m0 1c5-4 9 4 14 0v11c-5 4-9-4-14 0',extract:'M12 15V3m-5 5 5-5 5 5M4 13v7h16v-7',rank1:'M4 8l8 5 8-5M4 13l8 5 8-5',rank2:'M4 12l8-5 8 5M4 17l8-5 8 5',rank3:'M4 8l8-5 8 5M4 13l8-5 8 5M4 18l8-5 8 5',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',bars:'M4 21v-5h3v5z M10 21V10h3v11z M16 21V4h3v17z',book:'M12 5v16M12 5C8 2 4 3 2 4v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-2-1-6-2-10 1z',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',sliders:'M3 5h18M3 12h18M3 19h18M8 2v6M16 9v6M7 16v6',target:'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  shield:'M12 2l8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6z M12 6v11',bolt:'M13 2L5 14h6l-1 8 10-13h-7z',heal:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'
};
function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(name==='playfill'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+(paths[name]||paths.play)+'"/></svg>';}
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
const roles = {
  duna:{role:'Vanguarda',icon:'shield',tint:'#30251f',accent:'#ffc382',
    skills:['Cria uma placa de cobertura por 4 segundos.','Avança rapidamente na direção da mira.'],
    ultimate:'Levanta duas placas de cobertura destrutíveis por 6 s.'},
  risco:{role:'Ofensiva',icon:'bolt',tint:'#172b2a',accent:'#bcff76',
    skills:['Impulso lateral para sair da linha de tiro.','Projeta um holograma que desaparece após 3 segundos.'],
    ultimate:'Com um Prisma ativo, dispara uma rajada de 3 tiros no rival visível mais próximo.'},
  iris:{role:'Suporte',icon:'heal',tint:'#292439',accent:'#d1acfd',
    skills:['Cura um aliado em linha de visão.','Cria uma área que acelera os aliados.'],
    ultimate:'Emite três pulsos em 4 s que curam 70 PV dos aliados a até 7 m.'},
  nexo:{role:'Reconhecimento',icon:'pin',tint:'#182d3a',accent:'#76daff',
    skills:['Marca por 3 s a posição dos rivais visíveis em até 14 m.','Avança 2,8 m na direção da mira, respeitando a cobertura.'],
    ultimate:'Acelera aliados em até 7,5 m por 7 s.'}
};
function read(k,def){try{return JSON.parse(localStorage.getItem('spec-hero.'+k))??def;}catch{return def;}}
function save(k,v){try{localStorage.setItem('spec-hero.'+k,JSON.stringify(v));}catch{}}
let hero=read('hero','risco');if(!Object.hasOwn(roles,hero))hero='risco';
let deployment=null;
let name=String(read('name','Spec')).slice(0,18)||'Spec';
const modes = {
  ruptura: {
    name: 'Ruptura', type: 'Ataque e defesa',
    description: 'Escolte o Núcleo até um dos reatores ou impeça a instalação na Estação Maré Alta.',
    rules: [
      ['Ataque', 'Recolha o Núcleo com E. No reator A ou B, segure E por 3 segundos para instalá-lo.'],
      ['Defesa', 'O pavio dura 35 segundos. Chegue ao reator com pelo menos 5 segundos restantes e segure E para neutralizar o Núcleo.'],
      ['Vitória', 'Cada operador tem uma vida por rodada. Os lados se invertem após três rodadas. A primeira equipe a vencer quatro ganha a partida. O placar de 3 a 3 encerra em empate.']
    ]
  },
  controle: {
    name: 'Controle de Setor', type: 'Ocupação de zona',
    description: 'Ocupe o setor ativo com sua equipe. Enquanto as duas equipes estiverem na zona, o placar fica parado.',
    rules: [
      ['Setor ativo', 'Entre na zona marcada. Sua equipe ganha um ponto por segundo enquanto for a única no setor. A zona muda a cada minuto.'],
      ['Reforços', 'Operadores eliminados retornam à sua base após 5 segundos.'],
      ['Vitória', 'Chegue a 120 pontos ou lidere o placar ao fim de 5 minutos. Pontuações iguais encerram a partida em empate.']
    ]
  },
  extracao: {
    name: 'Extração', type: 'Transporte de carga',
    description: 'Dispute a cápsula no centro da estação e abra caminho para o portador voltar à base.',
    rules: [
      ['Coleta', 'Aproxime-se da cápsula e pressione E. Se o portador cair, a cápsula fica no chão e pode ser recuperada.'],
      ['Entrega', 'Conduza a cápsula até a base da sua equipe para marcar. Operadores eliminados retornam após 5 segundos.'],
      ['Vitória', 'Faça três entregas ou lidere o placar ao fim de 5 minutos. Se as equipes tiverem o mesmo número de entregas, a partida termina empatada.']
    ]
  },
  matamata: {
    name:'Mata-Mata', type:'Eliminações por equipe',
    description:'Some eliminações na Estação Maré Alta. Volte à luta após cada baixa.',
    rules:[
      ['Pontuação','Cada eliminação soma um ponto para a equipe.'],
      ['Retorno','Renascimento após 3 segundos em um ponto da sua equipe. Disparar ou usar habilidades encerra a proteção de retorno.'],
      ['Vitória','Vença com 30 eliminações ou lidere ao fim de 5 minutos. Pontuações iguais encerram a partida em empate.']
    ]
  }
};
const knownMode = value => Object.hasOwn(modes, value) ? value : 'ruptura';
const setup = {
  mode: knownMode(read('mode', 'ruptura')),
  teamSize: read('teamSize', 3) === 2 ? 2 : 3,
  botDifficulty:botDifficultyOf(read('botDifficulty','normal'))
};
const options={muted:!!read('muted',false),sensitivity:Number(read('sensitivity',1))||1,adsSensitivity:Math.max(.2,Math.min(1,Number(read('adsSensitivity',.6))||.6)),reduceMotion:!!read('reduceMotion',false),quality:qualityOf(read('quality','alto')),bindings:read('bindings',{})};
Object.assign(options,hudOptions(read('hudOptions',{})),{reduceMotion:options.reduceMotion});
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let currentDialog='',lastFocus=null,net=null,room=null,playing=false,isTraining=false,toastTimer,profileNext=null;
let social=readSocial();saveSocial(social);let seenMatch=null;
function notify(msg){if(!msg)return;$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3400);}
function paintCards(){
 $('cards').innerHTML=Object.entries(roles).map(([id,x])=>'<button type="button" data-hero="'+id+'" class="card '+(id===hero?'selected':'')+'" style="--accent:'+x.accent+';--tint:'+x.tint+'" aria-pressed="'+(id===hero)+'" aria-label="Selecionar '+HEROES[id].name+'"><img src="'+id+'.webp" alt=""><span class="role-icon">'+icon(x.icon)+'</span><strong>'+HEROES[id].name.toLocaleUpperCase('pt-BR')+'</strong><small>'+x.role+'</small>'+(id===hero?'<span class="selected-tag">✓</span>':'')+'</button>').join('');
}
function paintSelected(){
 const panel=$('agentPanel');if(!panel)return;
 const x=roles[hero],h=HEROES[hero];
 panel.style.setProperty('--agent-accent',x.accent);
 $('selectedPortrait').src=hero+'.webp';$('selectedPortrait').alt='Retrato de '+h.name;
 $('selectedName').textContent=h.name.toLocaleUpperCase('pt-BR');
 $('selectedRole').textContent=x.role;
 $('selectedHP').textContent=h.hp;
 $('selectedAmmo').textContent=deployment?.mode==='contagio'?WEAPONS.assault.ammo:WEAPONS.service.ammo;
 $('selectedWeapon').textContent='Arma inicial gratuita · compre no mercado';
 const skills=$('deploymentSkills');if(skills){skills.innerHTML=h.skills.map((sk,i)=>'<article><kbd>'+(i===0?'Shift':'Q')+'</kbd><div><strong>'+escapeHTML(sk)+'</strong><p>'+escapeHTML(x.skills[i])+' · Recarga: '+h.cooldowns[i]+' s</p></div></article>').join('')+(h.ultimate?'<article><kbd>X</kbd><div><strong>'+escapeHTML(h.ultimate)+'</strong><p>'+escapeHTML(x.ultimate||'Habilidade suprema')+'</p></div></article>':'');}
 $('confirmAgent').textContent='Jogar com '+h.name;
 $('selectedWeapon').textContent=deployment?.mode==='matamata'?'Renascimento em 3 s · mantenha seu equipamento':
   deployment?.mode==='ruptura'?'Uma vida por rodada · compre na preparação':'Compre na preparação ou antes de renascer';
 if(deployment?.mode==='contagio'){
   $('selectedWeapon').textContent='Fuzil + pistola · Uma vida. Plante no Forno 03 e volte ao abrigo.';
   if(hero==='iris'&&skills)skills.querySelector('article').innerHTML='<kbd>Shift</kbd><div><strong>Autocura</strong><p>Recupera até 66 PV em 3 segundos.</p></div>';
 }
 $('inspectAgent').hidden=false;
 $('inspectAgent').textContent='Ver animações · '+h.name;
}
function choose(id){if(!Object.hasOwn(roles,id))return;hero=id;if(!deployment)save('hero',id);paintCards();paintSelected();}
$('cards').addEventListener('click',e=>{const id=e.target.closest('[data-hero]')?.dataset.hero;if(id){choose(id);$('cards').querySelector('[data-hero='+id+']')?.focus({preventScroll:true});}});
function paintHead(){$('sound').innerHTML=icon(options.muted?'mute':'volume');$('sound').setAttribute('aria-pressed',String(!options.muted));$('profile').textContent=(Array.from(name)[0]||'S').toUpperCase();}
function toggleSound(){options.muted=!options.muted;save('muted',options.muted);paintHead();notify(options.muted?'Áudio desativado.':'Áudio ativado.');}
$('sound').onclick=toggleSound;
function dialog(key,title,html){
 closeOperatorPreview?.();closeOperatorPreview=null;
 const changing=key!==currentDialog;
 if(!currentDialog)lastFocus=document.activeElement;
 currentDialog=key;$('overlay').hidden=false;$('modalContent').innerHTML='<div class="kicker">OPERAÇÃO SPEC HERO</div><h2 id="modalTitle">'+title+'</h2>'+html;
 if(changing)$('closeDialog').focus({preventScroll:true});
}
function hide(){closeOperatorPreview?.();closeOperatorPreview=null;currentDialog='';$('overlay').hidden=true;if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});lastFocus=null;}
function dismiss(){if(currentDialog==='result'){if(net?.isHost&&room?.result&&!room?.closed){run(()=>net.rematch());return;}if(net){leaveRoom();return;}}
 if(currentDialog==='pause'){hide();game.resume();return;}if(playing&&currentDialog==='controls'){pauseMenu();return;}
 if(currentDialog==='lobby'&&net?.direct){hide();return;}if(currentDialog==='lobby'||currentDialog==='direct-pair'||currentDialog==='short-room'){leaveRoom();return;}hide();}
$('closeDialog').onclick=dismiss;
$('overlay').onclick=e=>{if(e.target===$('overlay'))dismiss();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&currentDialog){e.preventDefault();e.stopImmediatePropagation();dismiss();}else if(e.key==='Tab'&&currentDialog){const items=[...$('overlay').querySelectorAll('button:not(:disabled),input,select,textarea')];if(!items.length)return;if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus();}}},true);
function btn(id,text,primary=false){return '<button class="'+(primary?'cta':'secondary')+'" id="'+id+'">'+text+'</button>';}
function setupControls(prefix,versus=false) {
  function group(field, legend, choices) {
    const symbols={mode:{ruptura:'rupture',controle:'flag',extracao:'extract',matamata:'target'},teamSize:{'3':'ops','2':'ops'},botDifficulty:{easy:'rank1',normal:'rank2',hard:'rank3',expert:'star'}};
    const titleSymbol={mode:'layers',teamSize:'ops',botDifficulty:'bars'}[field];
    const choicesHTML = choices.map(([value, label]) =>
      '<label class="match-choice"><input type="radio" data-match-field="'+field+'" name="'+prefix+'-'+field+'" value="'+value+'"'+
      (String(setup[field]) === value ? ' checked' : '')+'><span>'+(prefix==='launcher'?icon(symbols[field][value]):'')+label+'</span></label>'
    ).join('');
    return '<fieldset class="match-group" data-group="'+field+'"><legend>'+(prefix==='launcher'?icon(titleSymbol):'')+legend+'</legend><div class="match-options">'+choicesHTML+'</div></fieldset>';
  }
  return '<div class="match-settings">'+group('mode','Modo',Object.entries(modes).map(([id,m])=>[id,m.name]))+
    (versus?'<p class="smallnote">3v3 · 1 jogador + 2 bots em cada equipe · IA Normal.</p>':group('teamSize','Equipes',[['3','3v3'],['2','2v2']]))+(prefix==='launcher'?group('botDifficulty','Dificuldade do treino',[['easy','Fácil'],['normal','Normal'],['hard','Difícil'],['expert','Especialista']]):'')+'</div>';
}
function rulesHTML(mode) {
  return '<dl class="mode-rules">'+modes[mode].rules.map(([label,rule])=>'<div><dt>'+label+'</dt><dd>'+rule+'</dd></div>').join('')+'</dl>';
}
function paintSetup() {
  const mode = modes[setup.mode];
  $('modeName').textContent = mode.name.toLocaleUpperCase('pt-BR');
  $('modeTitle').classList.toggle('long-title', setup.mode === 'controle');
  $('modeMeta').textContent = mode.type;
  $('homeScreen').dataset.mode=setup.mode;
  $('modeSymbol').innerHTML=icon({ruptura:'target',controle:'flag',extracao:'extract',matamata:'target'}[setup.mode]);
  $('teamMeta').textContent = setup.teamSize+' contra '+setup.teamSize;
  $('modeDescription').textContent = mode.description;
  document.querySelectorAll('[data-match-field]').forEach(input=>{
    input.checked = input.value === String(setup[input.dataset.matchField]);
  });
  if ($('openRoom')) {
    const versus=$('openRoom').dataset.format==='versus';
    $('openRoom').textContent = versus?'Criar Treino Versus 3v3':'Criar sala '+setup.teamSize+'v'+setup.teamSize;
    $('roomSummary').textContent = (versus?'Dois jogadores reais. Quatro bots. '+mode.description:mode.description);
  }
}
document.addEventListener('change', e=>{
  const field = e.target.dataset.matchField;
  if (!['mode','teamSize','botDifficulty'].includes(field)) return;
  setup[field] = field === 'mode' ? knownMode(e.target.value) : field==='botDifficulty'?botDifficultyOf(e.target.value):Number(e.target.value);
  save(field,setup[field]);
  paintSetup();
});
$('launcherSetup').innerHTML = setupControls('launcher')+'<button type="button" class="rule-link" id="modeRules">'+icon('book')+' Regras do modo <span aria-hidden="true">↗</span></button>';
$('modeRules').onclick = ()=>{
  const mode = modes[setup.mode];
  dialog('rules',mode.name.toLocaleUpperCase('pt-BR'),rulesHTML(setup.mode)+'<div class="btnrow">'+btn('backToPlay','Voltar',true)+'</div>');
  $('backToPlay').onclick = hide;
};
function profile(next=null){profileNext=next;dialog('profile','SEU INDICATIVO','<form id="profileForm"><label for="playerName">Nome na partida</label><input id="playerName" maxlength="18" required autocomplete="off"><div class="btnrow">'+btn('saveProfile','Salvar',true)+'</div></form>');$('playerName').value=name;$('profileForm').onsubmit=e=>{e.preventDefault();name=$('playerName').value.trim().slice(0,18)||'Spec';save('name',name);paintHead();hide();profileNext?.();};}
$('profile').onclick=()=>profile();
function ops(id=hero){
 const x=roles[id],h=HEROES[id];dialog('ops','OPERADORES','<div class="oph"><img src="'+id+'.webp" alt=""><div><div class="kicker">'+x.role+'</div><h2>'+h.name.toUpperCase()+'</h2><p>'+h.hp+' PV · Armamento selecionado na partida'+'</p></div></div><ul class="abilities">'+h.skills.map((sk,i)=>'<li><kbd>'+(i===0?'Shift':'Q')+'</kbd> <b>'+sk+'</b> · '+x.skills[i]+'</li>').join('')+'</ul><div class="btnrow">'+Object.keys(roles).map(k=>'<button class="quiet" data-op="'+k+'">'+HEROES[k].name+'</button>').join('')+'</div><div class="btnrow">'+btn('equip','Voltar',true)+'</div>');
 {
   const preview=document.createElement('section');preview.style.cssText='margin:14px 0;background:radial-gradient(ellipse at center,#34405c,#121b2a 70%);border:1px solid #566474;border-radius:8px;overflow:hidden;padding:10px;';
   const motions={...IRIS_MOTIONS,...OPERATOR_MOTIONS,surge:h.ultimate};
   for(const [i,gesture] of OPERATOR_GESTURES[id].skills.entries())motions[gesture]=h.skills[i];
   preview.innerHTML='<label for="operatorMotion">Prévia 3D · animação</label><select id="operatorMotion" style="width:100%;margin:5px 0">'+Object.entries(motions).map(([action,label])=>'<option value="'+action+'">'+label+'</option>').join('')+'</select><canvas aria-label="Modelo 3D animado · '+escapeHTML(h.name)+'" style="display:block;width:100%;height:300px"></canvas><p class="smallnote" data-model-status role="status">Carregando modelo 3D...</p>';
   $('modalContent').querySelector('.oph').insertAdjacentElement('afterend',preview);
   closeOperatorPreview=mountOperatorPreview(preview,{id,reduced:options.reduceMotion,makeFallback:makeOperatorPreviewActor});
 }
 $('modalContent').querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>ops(b.dataset.op));$('equip').onclick=hide;
}
const keyList=[['Mover','W A S D'],['Correr','Segurar V'],['Agachar','Segurar C'],['Deslizar','V + W, depois C'],['Transpor barreira baixa','W + Espaço perto da barreira'],['Andar silenciosamente','Segurar Z'],['Olhar','Mouse / setas'],['Disparar','Clique esquerdo'],['Mira de precisão','Segurar botão direito'],['Pular','Espaço'],['Recarregar','R'],['Inspecionar arma','T'],['Comprar armas','B · preparação'],['Arma principal / secundária','1 / 2 · combate'],['Recolher arma caída','F · Ruptura'],['Habilidades','Shift / Q'],['Ultimate','X'],['Interagir','E'],['Marcar posição','Clique central'],['Placar detalhado','Segurar Tab'],['Menu','Esc']];
function controls(){
 const slider=(id,label,value,min,max,step)=>'<label for="'+id+'">'+label+' <output id="'+id+'Value">'+Math.round(value*100)+'%</output></label>'+
   '<input type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">';
 const pick=(id,label,choices,selected)=>'<label for="'+id+'">'+label+'</label><select id="'+id+'">'+Object.entries(choices).map(([key,text])=>
   '<option value="'+key+'"'+(key===selected?' selected':'')+'>'+text+'</option>').join('')+'</select>';
 dialog('controls','OPÇÕES','<div class="settings-grid"><fieldset><legend>Mira e controles</legend>'+
   slider('sense','Sensibilidade',options.sensitivity,.25,2.5,.05)+slider('adsSense','Sensibilidade com ADS',options.adsSensitivity,.2,1,.05)+
   pick('reticle','Formato da mira',RETICLES,options.reticle)+pick('reticleColor','Cor da mira',{white:'Branco',mint:'Verde',cyan:'Ciano',amber:'Âmbar'},options.reticleColor)+
   slider('reticleSize','Tamanho da mira',options.reticleSize,.7,1.5,.05)+'<div class="aim-preview" id="aimPreview" aria-label="Prévia da mira"><i></i></div></fieldset>'+
   '<fieldset><legend>Interface e áudio</legend>'+slider('hudScale','Escala do HUD',options.hudScale,.85,1.15,.05)+slider('volume','Volume geral',options.volume,0,1,.05)+
   '<label class="setting-check"><input type="checkbox" id="muteOption"'+(options.muted?' checked':'')+'>Silenciar áudio</label>'+
   '<label class="setting-check"><input type="checkbox" id="contrastOption"'+(options.highContrast?' checked':'')+'>Alto contraste no HUD</label>'+
   '<label class="setting-check"><input type="checkbox" id="motionOption"'+(options.reduceMotion?' checked':'')+'>Reduzir animações e tremores</label>'+
   pick('graphics','Qualidade gráfica',Object.fromEntries(Object.entries(QUALITY).map(([id,q])=>[id,q.label])),options.quality)+'</fieldset></div>'+
   '<details class="control-help"><summary>Atalhos de teclado e mouse</summary><div class="keygrid">'+keyList.map(([label,key])=>'<div><span>'+label+'</span><kbd>'+key+'</kbd></div>').join('')+'</div></details>'+
   '<div class="btnrow">'+btn('settingsBack',playing?'Voltar à pausa':'Concluir',true)+'</div>');
 function update(){
   save('hudOptions',hudOptions(options));
   document.documentElement.classList.toggle('reduce-interface-motion',options.reduceMotion);
   if(playing)game.refreshSettings();
   const preview=$('aimPreview');preview.dataset.reticle=options.reticle;
   preview.style.setProperty('--reticle-color',RETICLE_COLORS[options.reticleColor]);
   preview.style.setProperty('--reticle-scale',options.reticleSize);
 }
 for(const [id,key] of Object.entries({sense:'sensitivity',adsSense:'adsSensitivity',reticleSize:'reticleSize',hudScale:'hudScale',volume:'volume'})){
   $(id).oninput=e=>{
     options[key]=Number(e.target.value);$(id+'Value').textContent=Math.round(options[key]*100)+'%';
     if(key==='sensitivity'||key==='adsSensitivity')save(key,options[key]);
     update();
   };
 }
 for(const [id,key] of Object.entries({reticle:'reticle',reticleColor:'reticleColor',graphics:'quality'})){
   $(id).onchange=e=>{options[key]=e.target.value;if(key==='quality')save('quality',options.quality);update();};
 }
 for(const [id,key] of Object.entries({muteOption:'muted',contrastOption:'highContrast',motionOption:'reduceMotion'})){
   $(id).onchange=e=>{options[key]=e.target.checked;save(key,options[key]);paintHead();update();};
 }
 $('settingsBack').onclick=()=>playing?pauseMenu():hide();
 update();
}
function arsenal(){
 const entries=Object.entries(WEAPONS).map(([id,w])=>'<article class="arsenal-entry" style="--weapon-accent:#ff806b">'+weaponArt(id)+'<h3>'+escapeHTML(w.name)+' · '+w.price+' CR</h3><p>'+w.category+' · '+w.ammo+' munições · '+w.damage+' dano'+(w.pellets>1?' × '+w.pellets:'')+' · '+w.reload.toFixed(2).replace('.',',')+' s de recarga · '+combatOf({weaponId:id}).label+'</p></article>').join('');
 dialog('arsenal','ARSENAL TÁTICO','<p>Qualquer agente pode comprar estas armas durante a preparação. A economia e o saldo são individuais.</p><div class="arsenal-list">'+entries+'</div><div class="btnrow">'+btn('arsenalBack','Voltar',true)+'</div>');
 $('arsenalBack').onclick=hide;
}
document.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>{if(b.dataset.nav==='operators')ops();else if(b.dataset.nav==='controls')controls();else if(b.dataset.nav==='arsenal')arsenal();else{hide();cancelDeployment();window.scrollTo({top:0,behavior:'smooth'});}});
if($('agentDetails'))$('agentDetails').onclick=()=>ops(hero);$('brand').onclick=()=>{hide();cancelDeployment();window.scrollTo({top:0,behavior:'smooth'});};
const game=new Game({onMenu:exitMatch,onFinish:s=>result(s,false),onNotice:notify,onPause:pauseMenu,settings:()=>options});
function launchOnline(roster,client){
 isTraining=false;
 launch(client.room?.mode,()=>game.online(roster,client,client.id),e=>{leaveRoom();notify('Falha ao abrir a arena: '+e.message);});
}
function run(fn){return Promise.resolve().then(fn).catch(err=>{const msg=err?.message||'Não foi possível concluir a ação.';if($('formErr'))$('formErr').textContent=msg;else notify(msg);});}
let launchId=0;
function launch(mode,start,onFailure){
 const id=++launchId;
 hide();$('launcher').hidden=true;$('top').hidden=true;playing=true;
 $('loadingTitle').textContent=mode==='contagio'?'Usina Cinza':'Estação Maré Alta';
 $('loadingMode').textContent=MODE_NAMES[mode]||'Campo de tiro';
 $('loadingScreen').hidden=false;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(id!==launchId)return;
   try{start();}catch(error){onFailure(error);}
   finally{if(id===launchId)$('loadingScreen').hidden=true;}
 }));
}
function home(){launchId++;$('loadingScreen').hidden=true;game.stop();cancelDeployment();playing=false;$('game').hidden=true;$('launcher').hidden=false;$('top').hidden=false;hide();}
function exitMatch(){if(net){leaveRoom();return;}home();}
function train(mode,start){
 isTraining=true;
 launch(mode,start,e=>{home();notify('Falha ao abrir a arena: '+e.message);});
}
function training(){const match={...setup};train(match.mode,()=>game.training(hero,name,match));}
function startOutbreak(){
 deployment={mode:'contagio',teamSize:1,botDifficulty:setup.botDifficulty,previousHero:hero};
 openDeployment();
}
$('outbreak').onclick=startOutbreak;
function openDeployment(){
 if(playing)return;
 if(!$('deploymentScreen')){training();return;}
 hide();
 if(!deployment)deployment={mode:setup.mode,teamSize:setup.teamSize,botDifficulty:setup.botDifficulty,previousHero:hero};
 $('homeScreen').hidden=true;$('deploymentScreen').hidden=false;
 $('deploymentMeta').textContent=deployment.mode==='contagio'?'CONTÁGIO · SOLO · USINA CINZA':modes[deployment.mode].name.toUpperCase()+' · '+deployment.teamSize+'v'+deployment.teamSize+' · ESTAÇÃO MARÉ ALTA';
 paintCards();paintSelected();window.scrollTo({top:0,behavior:'auto'});
 $('deploymentTitle').focus({preventScroll:true});
}
function cancelDeployment(){
 if(deployment){hero=deployment.previousHero;deployment=null;paintCards();paintSelected();}
 if($('homeScreen'))$('homeScreen').hidden=false;
 if($('deploymentScreen'))$('deploymentScreen').hidden=true;
}
function confirmDeployment(){
 if(!deployment||playing)return;
 const match={mode:deployment.mode,teamSize:deployment.teamSize,botDifficulty:deployment.botDifficulty};
 save('hero',hero);deployment=null;
 train(match.mode,()=>game.training(hero,name,match));
}
$('train').onclick=openDeployment;
$('shootingRange').onclick=()=>{
 if(playing)return;
 train(null,()=>game.training(hero,name,{range:true}));
};
$('confirmAgent').onclick=confirmDeployment;
$('inspectAgent').onclick=()=>ops(hero);
if($('backToModes'))$('backToModes').onclick=()=>{cancelDeployment();$('train').focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&deployment&&!currentDialog&&!playing){e.preventDefault();cancelDeployment();$('train').focus();}});
function pauseMenu(){
 if(!playing)return;
 const mode=game.state?.range?'Campo de tiro':MODE_NAMES[game.state?.mode];
 dialog('pause',isTraining?'Pausa':'Menu da partida','<p class="pause-context">'+escapeHTML(mode)+(game.state?.outbreak?' · Usina Cinza':' · Estação Maré Alta')+'</p>'+
   (isTraining?'':'<p class="smallnote">A partida continua enquanto o menu estiver aberto.</p>')+
   '<div class="pause-actions">'+btn('resume','Retomar partida',true)+btn('keyhelp','Opções')+btn('exitMatch','Sair da partida')+'</div>');
 $('resume').onclick=()=>{hide();game.resume();};
 $('keyhelp').onclick=controls;
 $('exitMatch').onclick=exitMatch;
}
function result(state,online){
 const play=game.state,local=play?.players.find(p=>p.id===game.localId)||room?.players.find(p=>p.id===net?.id);
 const sc=state.score,hasScore=Array.isArray(sc)&&sc.length===2&&sc.every(Number.isFinite);
 const ours=local?.team===1?1:0;
 const outcome=!hasScore?'closed':sc[0]===sc[1]?'draw':sc[ours]>sc[1-ours]?'win':'loss';
 const title=state.outbreak?(state.winner===0?'Extração concluída':'Missão fracassada'):{closed:'Partida encerrada',draw:'Empate',win:'Vitória',loss:'Derrota'}[outcome];
 const summary=state.outbreak?'<p>CONTÁGIO · USINA CINZA'+(state.outbreak.wardenDown?' · VIGIA ELIMINADO':'')+'</p>':hasScore?'<div class="result-score"><div><small>SUA EQUIPE</small><strong>'+sc[ours]+'</strong></div><span>×</span><div><small>RIVAIS</small><strong>'+sc[1-ours]+'</strong></div></div>':'';
 const stats=Number.isFinite(local?.kills)?'<dl class="result-stats">'+[['Eliminações',local.kills],['Mortes',local.deaths],state.outbreak?['Bombas instaladas',local.plants]:['Assistências',local.assists],['Precisão',local.shots?Math.round(100*local.hits/local.shots)+'%':'—']]
   .map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>':'';
 home();
 dialog('result',title,'<div class="match-result '+outcome+'">'+summary+stats+'<p>'+escapeHTML(state.reason||'Partida concluída.')+'</p></div>'+
   '<div class="btnrow">'+(online?(net?.isHost&&!room?.closed?btn('again','Voltar à sala',true):''):btn('again',state.outbreak?'Jogar novamente':'Treinar novamente',true))+btn('out','Menu principal')+'</div>');
 if($('again'))$('again').onclick=online?()=>run(()=>net.rematch()):state.outbreak?startOutbreak:()=>openDeployment();
 $('out').onclick=online?leaveRoom:home;
}
function onlineMenu(invite='',format='standard') {
  const versus=format==='versus', title=versus?'TREINO VERSUS 3v3':'SALA PRIVADA';
  if(versus&&location.hostname.endsWith('.github.io')){directMenu();return;}
  if(location.hostname.endsWith('.github.io')) {
    dialog('online-unavailable',title,'<p>O modo online precisa de um servidor de salas. O GitHub Pages hospeda apenas arquivos estáticos. O campo de treino com bots está disponível nesta versão.</p><div class="btnrow">'+btn('offlineTrain','Iniciar treino',true)+btn('backOffline','Voltar')+'</div>');
    $('offlineTrain').onclick=openDeployment;$('backOffline').onclick=hide;return;
  }
  if(net?.code&&room){lobby(room);return;}
  dialog('online',title,setupControls('room',versus)+'<p id="roomSummary"></p><div class="btnrow">'+
    btn('openRoom','Criar sala',true)+'</div><hr><form id="joinForm"><label for="roomCode">Entrar por código</label>'+
    '<input id="roomCode" placeholder="Código de seis caracteres" maxlength="6" required autocomplete="off" spellcheck="false">'+
    '<div class="btnrow">'+btn('joinRoom','Entrar na sala')+'</div></form><p class="formerr" role="status" id="formErr"></p>');
  $('openRoom').dataset.format=format;
  paintSetup();
  $('roomCode').value=invite;
  $('openRoom').onclick=()=>connect(true,'',format);
  $('joinForm').onsubmit=e=>{e.preventDefault();connect(false,$('roomCode').value.trim().toUpperCase(),format);};
}
function directMenu(prefill=""){
 if(net&&!net.direct){notify('Saia da sala atual primeiro.');return;}
 const connected=net?.direct&&net.connected&&!net.closed&&room?.players.length===2;
 const peer=connected?room.players.find(p=>p.id!==net.id):null;
 const active=connected&&!room.matchId;
 const presence=id=>peer?.profileId===id?(active?'Sala aberta':'Conectado'):'Status desconhecido';
 const friends=social.friends.map(p=>'<article class="recent-player"><div><strong>'+escapeHTML(p.name)+'</strong><small>'+presence(p.id)+'</small></div>'+
   (peer?.profileId===p.id&&active?'<button type="button" id="joinFriend">Entrar na sala</button>':'')+
   '<button type="button" class="quiet" data-friend="'+escapeHTML(p.id)+'">Remover</button></article>').join('');
 const recent=social.recent.map(p=>'<article class="recent-player"><div><strong>'+escapeHTML(p.name)+'</strong><small>'+p.played+' partida(s) · '+escapeHTML(modes[knownMode(p.mode)].name)+(Number.isFinite(p.at)?' · '+new Date(p.at).toLocaleDateString('pt-BR'):'')+'</small></div>'+
   (social.friends.some(friend=>friend.id===p.id)?'':'<button type="button" class="quiet" data-friend="'+escapeHTML(p.id)+'">Adicionar amigo</button>')+'</article>').join('');
 dialog('direct-menu','CENTRAL P2P 3v3','<div class="p2p-profile"><div><small>PERFIL LOCAL · '+roomLabel(social.id)+'</small><strong>'+escapeHTML(name)+'</strong></div>'+btn('p2pProfile','Alterar nome')+'</div>'+
 '<p>Você e dois bots contra um amigo e dois bots. Sem conta externa ou servidor de salas.</p>'+
 (connected?'<section class="p2p-live"><small>CONEXÃO ATIVA · '+(net.short?escapeHTML(room.code):roomLabel(room.code))+'</small><h3>'+escapeHTML(peer.name)+'</h3><p>'+(active?'Sala disponível para jogar.':room.result?'Partida encerrada.':'Partida em andamento.')+'</p><div class="btnrow">'+(active?btn('resumeP2P','Entrar na sala',true):room.result&&net.isHost?btn('newP2PMatch','Abrir revanche',true):'')+btn('disconnectP2P','Desconectar')+'</div></section>':
 setupControls('direct',true)+'<div class="btnrow">'+btn('shortHost','Criar sala',true)+'</div><form id="shortJoin"><label for="shortCode">Código da sala</label><div class="short-join"><input id="shortCode" maxlength="7" placeholder="48T1SX3" autocomplete="off" spellcheck="false" autocapitalize="characters" required>'+btn('shortJoinBtn','Entrar',true)+'</div></form><p class="smallnote">Códigos curtos usam sinalização pública PeerJS. A partida continua P2P, sem servidor próprio.</p><details><summary>Convite manual (sem sinalização pública)</summary><div class="btnrow">'+btn('directHost','Criar link')+btn('directGuest','Receber link')+'</div></details>')+
 '<h3>Amigos locais</h3><div class="recent-list">'+(friends||'<p class="smallnote">Adicione um amigo pela lista de jogadores recentes.</p>')+'</div>'+
 '<h3>Jogadores recentes</h3><div class="recent-list">'+(recent||'<p class="smallnote">Após jogar uma partida, seus adversários aparecerão aqui.</p>')+'</div>'+
 '<p class="smallnote">Apenas conexões diretas existentes têm status em tempo real. Para reencontrar alguém desconectado, compartilhe um novo convite. Nenhuma sala remota é anunciada sem sinalização externa.</p>');
 $('p2pProfile').onclick=()=>profile(directMenu);
 $('modalContent').querySelectorAll('[data-friend]').forEach(button=>button.onclick=()=>{
   social=toggleFriend(social,button.dataset.friend);saveSocial(social);directMenu();
 });
 if($('joinFriend'))$('joinFriend').onclick=()=>lobby(room);
 if($('shortCode')&&prefill)$('shortCode').value=prefill;
 if($('shortHost'))$('shortHost').onclick=()=>shortPair(true);
 if($('shortJoin')){$('shortCode').oninput=e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,7);};$('shortJoin').onsubmit=e=>{e.preventDefault();try{shortPair(false,normalizeCode($('shortCode').value));}catch(err){notify(err.message);}};}
 if($('directHost'))$('directHost').onclick=()=>directPair(true);
 if($('directGuest'))$('directGuest').onclick=()=>directPair(false);
 if($('resumeP2P'))$('resumeP2P').onclick=()=>lobby(room);
 if($('newP2PMatch'))$('newP2PMatch').onclick=()=>run(()=>net.rematch());
 if($('disconnectP2P'))$('disconnectP2P').onclick=()=>{leaveRoom();directMenu();};
}
function rememberMatch(client,roster){
 const match=client.room?.matchId;if(!match||seenMatch===match)return;seenMatch=match;
 const opponent=roster.find(p=>p.id!==client.id);
 social=rememberOpponent(social,opponent,client.room.mode);saveSocial(social);
}
function shortPair(host,code=''){
 if(net)return;
 if(!globalThis.RTCPeerConnection){notify('Este navegador não oferece WebRTC.');return;}
 const client=new ShortVersus({
  onLobby(data){if(net!==client)return;room=data;if(!data.matchId&&!playing&&!data.closed){if(currentDialog==='direct-menu')directMenu();else if(['short-room','lobby','result'].includes(currentDialog))lobby(data);}},
  onStart(roster){if(net!==client)return;rememberMatch(client,roster);launchOnline(roster,client);},
  onInput:(id,input)=>game.receiveInput(id,input),onState:state=>game.receiveState(state),
  onCommand:(id,input)=>game.receiveCommand(id,input),onLink:healthy=>game.peerLink(healthy),onEffects:packet=>game.receiveEffects(packet),
  onStatus:msg=>notify(msg),onResult:r=>{if(net===client){room=client.room;result(r,true);}},
  onEnd:msg=>{if(net===client){leaveRoom();directMenu();notify(msg);}}
 });
 client.heroes=Object.keys(HEROES);net=client;
 const settings={name,hero,mode:setup.mode,profileId:social.id};
 dialog('short-room',host?'SALA P2P':'ENTRANDO NA SALA','<div class="short-code"><small>'+ (host?'SEU CÓDIGO':'CÓDIGO DA SALA')+'</small><strong id="shortDisplay">'+(host?'·······':escapeHTML(code))+'</strong></div><p id="shortStatus" role="status">'+(host?'Reservando código…':'Conectando ao anfitrião…')+'</p><div class="btnrow">'+(host?'<button id="copyShort" class="cta" disabled>Copiar convite</button>':'')+btn('cancelShort','Cancelar')+'</div><p class="smallnote">Mantenha o jogo aberto. Se a conexão falhar, volte e use o convite manual.</p>');
 $('cancelShort').onclick=()=>{leaveRoom();directMenu();};
 if(host)$('copyShort').onclick=async()=>{try{await navigator.clipboard.writeText(inviteLink(client.code,'code'));notify('Convite copiado.');}catch{notify('Código da sala: '+client.code);}};
 const fail=err=>{if(net!==client)return;client.close();net=null;room=null;directMenu();notify(err.message||'Não foi possível conectar.');};
 if(host)client.hostCode(settings).then(c=>{if(net!==client)return;if($('shortDisplay')){$('shortDisplay').textContent=c;$('copyShort').disabled=false;$('shortStatus').textContent='Envie o código ou copie o link de convite. Aguardando jogador…';}}).catch(fail);
 else client.joinCode(code,settings).catch(fail);
}
function directPair(host,initialCode=''){
 if(net)return;
 if(!globalThis.RTCPeerConnection){notify('Este navegador não oferece WebRTC.');return;}
 const client=new DirectVersus({
  onLobby(data){if(net!==client)return;room=data;if(!data.matchId&&!playing&&!data.closed){if(currentDialog==='direct-menu')directMenu();else if(currentDialog==='direct-pair'||currentDialog==='lobby'||currentDialog==='result')lobby(data);}},
  onStart(roster){if(net!==client)return;rememberMatch(client,roster);launchOnline(roster,client);},
  onInput:(id,input)=>game.receiveInput(id,input),onState:state=>game.receiveState(state),
  onCommand:(id,input)=>game.receiveCommand(id,input),onLink:healthy=>game.peerLink(healthy),onEffects:packet=>game.receiveEffects(packet),
  onStatus:msg=>notify(msg),onResult:r=>{if(net===client){room=client.room;result(r,true);}},
  onEnd:msg=>{if(net===client){leaveRoom();notify(msg);}}
 });
 client.heroes=Object.keys(HEROES);net=client;
 const settings={name,hero,mode:setup.mode,profileId:social.id};
 const error=err=>{if(net!==client)return;if($('formErr'))$('formErr').textContent=err.message||'Falha na conexão.';if($('pairAction'))$('pairAction').disabled=false;};
 async function copyPair(){const out=$('pairOut');if(!out?.value)return;try{await navigator.clipboard.writeText(out.value);notify('Link copiado.');}catch{out.focus();out.select();notify('Copie o link selecionado.');}}
 dialog('direct-pair',host?'CRIAR CONVITE P2P':'ENTRAR NO TREINO P2P',
  (host?'<p>1. Copie o link da sala e envie ao amigo. 2. Cole o link de resposta aqui.</p>':'<p>1. Abra ou cole o link do convite recebido. 2. Copie e envie o link de resposta ao anfitrião.</p>')+
  (host?'<label for="pairOut">Seu link de convite</label><textarea id="pairOut" rows="3" readonly placeholder="Gerando convite…"></textarea><div class="btnrow">'+btn('pairCopy','Copiar convite')+'</div>':'')+
  '<label for="pairIn">'+(host?'Resposta do amigo':'Convite recebido')+'</label><textarea id="pairIn" rows="3" spellcheck="false" autocomplete="off"></textarea><div class="btnrow">'+btn('pairAction',host?'Conectar':'Gerar resposta',true)+'</div>'+
  (!host?'<label for="pairOut">Link de resposta para enviar ao anfitrião</label><textarea id="pairOut" rows="3" readonly></textarea><div class="btnrow">'+btn('pairCopy','Copiar resposta')+'</div>':'')+
  '<p id="formErr" class="formerr" role="status"></p><p class="smallnote">Mantenha a página do anfitrião aberta. A identificação curta da sala é apenas uma referência; o link completo estabelece a conexão.</p>');
 $('pairCopy').onclick=copyPair;
 $('pairAction').onclick=async()=>{
  if(net!==client)return;
  let code;try{code=unpackInvite($('pairIn').value,host?'answer':'offer');}catch(e){error(e);return;}if(!code){error(Error('Cole o código completo.'));return;}
  $('pairAction').disabled=true;
  try{
   if(host){await client.accept(code);if(net===client&&$('formErr'))$('formErr').textContent='Conectando…';}
   else{const reply=await client.answer(code,settings);if(net===client&&$('pairOut')){$('pairOut').value=inviteLink(reply,'answer');$('formErr').textContent='Copie o link de resposta e envie ao anfitrião.';}}
  }catch(e){error(e);}
 };
 if(host){$('pairAction').disabled=true;client.offer(settings).then(code=>{if(net===client&&$('pairOut')){$('pairOut').value=inviteLink(code,'offer');$('pairAction').disabled=false;$('formErr').textContent='Sala '+roomLabel(client.code)+' aberta. Envie o link.';}}).catch(error);}
 if(!host&&initialCode){$('pairIn').value=initialCode;$('pairAction').onclick();}
}
$('online').onclick=()=>onlineMenu();
$('versus').onclick=()=>directMenu();
async function connect(create,code='',format='standard'){
 if(net)return;
 for(const b of $('modalContent').querySelectorAll('button,input'))b.disabled=true;
 const client=new RoomNet({
  onLobby(data){if(net!==client)return;room=data;if(!data.matchId&&!playing&&!data.closed)lobby(data);},
  onStart(roster){if(net!==client)return;launchOnline(roster,client);},
  onInput:(id,input)=>game.receiveInput(id,input),onState:s=>game.receiveState(s),onDisconnect:id=>game.disconnect(id),onRejoin:id=>game.rejoin(id),
  onStatus:s=>{if(s)notify(s);},onResult:r=>{if(net===client)result(r,true);},
  onEnd:s=>{if(net!==client||currentDialog==='result')return;leaveRoom();notify(s);}
 });net=client;
 try{await (create?client.create({name,hero,...setup,format,teamSize:format==='versus'?3:setup.teamSize}):client.join(code,{name,hero}));}
 catch(e){client.close();if(net===client)net=null;onlineMenu(code,format);if($('formErr'))$('formErr').textContent=e.message;}
}
function leaveRoom(){const old=net;net=null;room=null;old?.close();home();if(location.search.includes('sala='))history.replaceState(null,'',location.pathname);}
async function copyInvite(){const uri=new URL(location.href);uri.search='';uri.searchParams.set('sala',net.code);if(room?.format==='versus')uri.searchParams.set('treino','versus');try{await navigator.clipboard.writeText(uri.href);notify('Convite copiado.');}catch{$('inviteFallback').hidden=false;$('inviteFallback').value=uri.href;$('inviteFallback').select();}}
function lobby(data){
 if(!net||data.closed)return;
 const me=data.players.find(p=>p.id===net.id);if(!me)return;
 const teamSize = data.teamSize === 3 ? 3 : 2;
 const versus=data.format==='versus';
 const humanSlots=versus?1:teamSize;
 const capacity=humanSlots*2;
 const mode = modes[knownMode(data.mode)];
 const allReady = data.players.length === capacity && data.players.every(p=>p.ready);
 const waitingForNetwork = net.isHost && allReady && data.networkReady === false;
 const teams = [0,1].map(t=>{
   const members = data.players.filter(p=>p.team===t);
   const occupied = members.map(p=>'<p>'+escapeHTML(p.name)+(p.id===me.id?' (você)':'')+' · '+HEROES[p.hero].name+
     (p.ready?' <span class="ready-check" aria-label="Pronto">✓</span>':'')+'</p>').join('');
   const vacant = Array.from({length:Math.max(0,humanSlots-members.length)},()=>'<p class="smallnote">'+(versus?'Aguardando jogador':'Vaga livre')+'</p>').join('');
   const bots=versus?Array.from({length:2},()=>'<p class="smallnote">BOT · IA <span aria-label="Pronto">✓</span></p>').join(''):'';
   return '<section><h3>Equipe '+(t+1)+'</h3>'+occupied+vacant+bots+'</section>';
 }).join('');
 const heroOptions = Object.entries(HEROES).map(([id,h])=>{
   const taken = data.players.some(p=>p.team===me.team && p.id!==me.id && p.hero===id);
   return '<button type="button" data-room-agent="'+id+'" class="'+(id===me.hero?'picked':'')+'" style="--room-accent:'+roles[id].accent+'" aria-pressed="'+(id===me.hero)+'"'+(taken||me.ready?' disabled':'')+'><img src="'+id+'.webp" alt=""><b>'+h.name+'</b><small>'+escapeHTML(taken?'Em uso':roles[id].role)+'</small></button>';
 }).join('');
 const roomStatus = waitingForNetwork ? 'Conectando jogadores…' :
   (me.ready?'Sua prontidão está confirmada.':'Confirme a prontidão para iniciar.');
 dialog('lobby',versus?'TREINO VERSUS':'SALA PRIVADA','<p class="lobby-mode">'+mode.name+' <span>'+teamSize+'v'+teamSize+'</span></p>'+(versus?'<p>Duelo entre dois jogadores. Cada equipe recebe dois bots automaticamente.</p>':'')+
   (net.direct?'<p class="smallnote">Conexão P2P direta · dois jogadores conectados'+(net.short?' · Sala '+escapeHTML(data.code):'')+'</p>':'<p>Código de convite <button id="copyCode" class="roomcode">'+escapeHTML(data.code)+'</button></p>')+
   '<div class="teamlist">'+teams+'</div><p class="panel-label">SELECIONE SEU AGENTE</p><div class="room-agent-grid" role="group" aria-label="Operadores da sala">'+heroOptions+'</div>'+
   '<div class="btnrow">'+btn('ready',me.ready?'Cancelar prontidão':'Estou pronto',!me.ready)+(versus?'':btn('swap','Trocar equipe'))+
   (net.direct?btn('browseP2P','Menu P2P')+btn('leaveP2P','Sair da sala'):btn('invite','Copiar convite'))+'</div>'+(net.isHost?'<div class="btnrow"><button id="startRoom" class="cta" '+
     (allReady&&!waitingForNetwork?'':'disabled')+'>Iniciar partida</button></div>':'')+
   '<input id="inviteFallback" readonly hidden aria-label="Link de convite"><p class="smallnote">'+data.players.length+'/'+capacity+
   (versus?' jogadores reais · 4 bots · ':' jogadores · ')+(Number.isFinite(data.ping)?Math.round(data.ping)+' ms · ':'')+roomStatus+
   '</p><p class="formerr" role="status" id="formErr"></p>');
 if($('browseP2P'))$('browseP2P').onclick=directMenu;if($('leaveP2P'))$('leaveP2P').onclick=leaveRoom;if($('invite'))$('invite').onclick=copyInvite;if($('copyCode'))$('copyCode').onclick=copyInvite;$('ready').onclick=()=>run(()=>net.ready(!me.ready));if($('swap'))$('swap').onclick=()=>run(()=>net.chooseTeam(1-me.team));$('modalContent').querySelectorAll('[data-room-agent]').forEach(b=>b.onclick=()=>run(()=>net.chooseHero(b.dataset.roomAgent)));if($('startRoom'))$('startRoom').onclick=()=>run(()=>net.start());
}
document.documentElement.classList.toggle('reduce-interface-motion',options.reduceMotion);
paintHead();paintCards();paintSetup();paintSelected();
const params=new URLSearchParams(location.search),invitation=params.get('sala');
if(location.hash.startsWith('#p2p-code=')){
 const incoming=location.href;
 history.replaceState(null,'',location.pathname+location.search);
 try{directMenu(normalizeCode(unpackInvite(incoming,'code')));}catch(e){directMenu();notify(e.message);}
}
else if(location.hash.startsWith('#p2p-offer=')){const incoming=location.href;history.replaceState(null,'',location.pathname+location.search);if(name==='Spec'&&!read('name',''))profile(()=>directPair(false,incoming));else directPair(false,incoming);}
else if(location.hash.startsWith('#p2p-answer=')){dialog('direct-response','RESPOSTA P2P','<p>Copie este link e cole na tela da sala original do anfitrião. Não feche a aba em que abriu a sala.</p><textarea id="responseLink" readonly rows="4"></textarea><div class="btnrow">'+btn('copyResponse','Copiar resposta',true)+'</div>');$('responseLink').value=location.href;$('copyResponse').onclick=async()=>{try{await navigator.clipboard.writeText($('responseLink').value);notify('Resposta copiada.');}catch{$('responseLink').select();}};}
else if(invitation)onlineMenu(invitation.toUpperCase(),params.get('treino')==='versus'?'versus':'standard');
