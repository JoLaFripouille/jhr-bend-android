// Une écriture atomique par affaire. Chaque tôle est un dessin JSON autonome.
(()=>{
  'use strict';
  const prefix='jhr.bend.projet.1.';
  const newId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
  const copy=d=>JSON.parse(JSON.stringify(d));
  const norm=s=>String(s??'').trim().normalize('NFC').toLocaleUpperCase('fr');
  const read=id=>{
    const data=localStorage.getItem(prefix+id);
    if(!data)return null;
    const project=JSON.parse(data);
    if(project?.info?.id!==id||!Array.isArray(project.parts))throw Error('Projet local illisible.');
    return project;
  };
  function resolve(d){
    const next=copy(d);
    try{
      const saved=d.project?.id&&read(d.project.id);
      if(saved)next.project=copy(saved.info);
    }catch{} // Un fichier autonome doit rester accessible sans stockage local.
    return next;
  }
  function inherit(current,next){
    const result=copy(next);
    if(current.project?.id)result.project=resolve(current).project;
    return result;
  }
  function open(d,apply){
    const projects=[];
    let damaged=false;
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix))continue;
      try{projects.push(read(key.slice(prefix.length)))}catch{damaged=true}
    }
    projects.sort((a,b)=>a.info.name.localeCompare(b.info.name,'fr',{numeric:true}));
    const el=(parent,tag,text='',cls='')=>{
      const node=document.createElement(tag);node.textContent=text;
      if(cls)node.className=cls;
      parent.append(node);return node;
    };
    const dialog=el(document.body,'dialog','','bp-project');
    dialog.setAttribute('aria-label','Paramètres projet');
    dialog.onclose=()=>dialog.remove();
    const close=()=>{dialog.close();dialog.remove()};
    function button(parent,title,fn,cls=''){
      const b=el(parent,'button',title,cls);b.type='button';b.onclick=fn;return b;
    }
    const head=el(dialog,'div','','bp-row');
    el(head,'h3','Paramètres projet');
    button(head,'Fermer',close);
    if(damaged)el(dialog,'small','Un projet local illisible a été ignoré.');
    const choice=el(dialog,'select');choice.setAttribute('aria-label','Projet local');
    choice.add(new Option('＋ Nouveau projet',''));
    for(const {info} of projects)choice.add(new Option([info.number,info.name].filter(Boolean).join(' · '),info.id));
    const form=el(dialog,'form');
    const fields={};
    function field(parent,key,label,value){
      const entry=el(el(parent,'label',label),'input');
      entry.name=key;entry.autocomplete='off';entry.value=value??'';
      fields[key]=entry;return entry;
    }
    field(form,'name','Affaire');
    const common=el(form,'div','','bp-pair');
    field(common,'number','N° d’affaire');field(common,'designer','Dessiné par');
    const list=el(form,'div','','bp-list');
    el(form,'b','Tôle en cours');
    const part=el(form,'div','','bp-pair');
    field(part,'rep','Repère',d.rep);
    field(part,'revision','Indice',d.print_layout?.revision||'A');
    field(form,'designation','Désignation',d.designation);
    const details=el(form,'div','','bp-pair');
    field(details,'profile','Profil',d.profile);
    field(details,'quantity','Quantité',d.quantity??1).inputMode='numeric';
    field(form,'finish','Finition',d.finish);
    const error=el(form,'div','','bp-error');error.setAttribute('role','alert');
    const actions=el(form,'div','','bp-actions');
    el(actions,'button','Enregistrer la tôle','accent').type='submit';
    el(actions,'small','Sur ce téléphone · Export JSON pour une copie externe.');
    function run(action){
      try{action()}catch(e){
        error.textContent=e.name==='QuotaExceededError'?'Stockage plein. Exportez la tôle en JSON.':e.message;
        error.scrollIntoView({block:'nearest'});
      }
    }
    function confirmAction(question,title,action){
      const check=el(dialog,'dialog','','bp-project bp-confirm');
      el(check,'p',question);
      const buttons=el(check,'div','','bp-row');
      const dismiss=()=>{check.close();check.remove()};
      button(buttons,'Annuler',dismiss);
      button(buttons,title,()=>{dismiss();run(action)},'accent');
      check.onclose=()=>check.remove();check.showModal();
    }
    let selected;
    function select(initial=false){
      selected=projects.find(p=>p.info.id===choice.value);
      const info=selected?.info||(initial?d.project:null);
      for(const key of ['name','number','designer'])fields[key].value=info?.[key]??'';
      list.replaceChildren();error.textContent='';
      if(!selected)return;
      const parts=selected.parts;
      const group=el(list,'details');
      el(group,'summary','Tôles du projet ('+parts.length+')');
      group.open=parts.length<=3;
      for(const p of parts){
        const row=el(group,'div','','bp-row');
        el(row,'span',[p.rep,p.print_layout?.revision,p.designation].filter(Boolean).join(' · '));
        button(row,'Ouvrir',()=>confirmAction('Ouvrir '+p.rep+' ? Les modifications non enregistrées de la tôle en cours seront perdues.','Ouvrir',()=>{
          apply(resolve(p));close();
        }));
      }
    }
    choice.value=projects.some(p=>p.info.id===d.project?.id)?d.project.id:'';
    choice.onchange=()=>select();select(true);
    form.onsubmit=e=>{
      e.preventDefault();error.textContent='';
      run(()=>{
        const value=k=>fields[k].value.trim();
        const info={id:selected?.info.id||newId(),name:value('name'),number:value('number'),designer:value('designer')};
        if(!info.name||!value('rep'))throw Error('Renseignez l’affaire et le repère.');
        if(projects.some(p=>p!==selected&&norm(p.info.name)===norm(info.name)&&norm(p.info.number)===norm(info.number)))
          throw Error('Cette affaire existe déjà. Sélectionnez-la dans la liste.');
        const quantity=value('quantity')===''?'':Number(value('quantity'));
        if(quantity!==''&&(!Number.isSafeInteger(quantity)||quantity<1))throw Error('Quantité entière positive requise.');
        const next={...copy(d),project:info,rep:value('rep'),finish:value('finish'),profile:value('profile'),
          designation:value('designation'),quantity,print_layout:{...d.print_layout,revision:norm(value('revision'))||'A'}};
        const parts=(selected?.parts||[]).map(p=>({...p,project:info}));
        const index=parts.findIndex(p=>norm(p.rep)===norm(next.rep));
        const save=()=>{
          if(index>=0)parts[index]=next;else parts.push(next);
          const json=JSON.stringify({info,parts});
          if(localStorage.getItem(prefix+info.id)!==json)localStorage.setItem(prefix+info.id,json);
          apply(copy(next));close();
        };
        if(index>=0)confirmAction('Le repère '+parts[index].rep+' existe déjà dans '+info.name+'. Remplacer cette tôle et sa mise en page ?','Remplacer',save);
        else save();
      });
    };
    dialog.showModal();
  }
  window.BendProject={open,inherit,resolve};
})();
