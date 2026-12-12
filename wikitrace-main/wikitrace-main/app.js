const $=id=>document.getElementById(id), WIKI='https://en.wikipedia.org';
function el(tag,text,cls){const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
function link(text,href){const a=el('a',text);a.href=href;a.target='_blank';a.rel='noreferrer';return a;}
function button(text,fn,cls){const b=el('button',text,cls);b.onclick=fn;return b;}
const say=t=>$('status').textContent=t;
async function api(p){const r=await fetch(WIKI+'/w/api.php?'+new URLSearchParams({format:'json',formatversion:2,origin:'*',...p}));const d=await r.json();if(d.error)throw new Error(d.error.info);return d;}

document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
 document.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-pressed',x===b));
 ['find','history','voice'].forEach(id=>$(id).hidden=id!==b.dataset.tab);say('');
});

$('go').onclick=async()=>{
 say('Finding articles...');$('work').replaceChildren();
 try{
  const d=await api({action:'query',list:'search',srnamespace:0,srlimit:6,srsearch:$('task').value+' '+$('topic').value});
  $('results').replaceChildren(...d.query.search.map(a=>{const c=el('div','','card');c.append(el('h3',a.title),button('Open article',()=>openTask(a.title),'main'));return c;}));
  say(d.query.search.length?'':'No articles found. Try another topic.');
 }catch{say('Could not reach Wikipedia. Check your internet.');}
};

async function openTask(title){
 say('Opening '+title+'...');
 try{
  const d=await api({action:'parse',page:title,prop:'text',redirects:1});
  const doc=new DOMParser().parseFromString(d.parse.text,'text/html');
  doc.querySelectorAll('style').forEach(x=>x.remove());
  const all=[...doc.querySelectorAll('.mw-parser-output > p')].filter(p=>p.textContent.trim().length>60);
  let list=all.filter(p=>p.querySelector('.Template-Fact'));
  if(!list.length)list=all.filter(p=>!p.querySelector('.reference'));
  const edit=WIKI+'/w/index.php?action=edit&title='+encodeURIComponent(d.parse.title);
  $('work').replaceChildren(el('h2',d.parse.title),link('Open editor',edit));
  list.slice(0,5).forEach(p=>$('work').append(passage(d.parse.title,p.textContent.trim())));
  if(!list.length)$('work').append(el('p','No unreferenced passage found here. Try another article.'));
  say('');$('work').scrollIntoView({behavior:'smooth'});
  loadHistory(d.parse.title);
 }catch{say('Could not open this article.');}
}

/* Find a source, read it, then attach it */
function passage(title,text){
 const card=el('div','','card'),form=el('div');form.hidden=true;
 const words=title+' '+text.replace(/\[[^\]]*\]/g,'').split(' ').slice(0,8).join(' '),q=encodeURIComponent(words);
 const field=name=>{const label=el('label',name),input=el('input');label.append(input);form.append(label);return input;};
 form.append(el('p','1. Find a source and read it.'),link('Google News','https://news.google.com/search?q='+q),link('Google Books','https://www.google.com/search?tbm=bks&q='+q),link('Google Scholar','https://scholar.google.com/scholar?q='+q),el('p','2. Paste the details of the source that supports this passage.'));
 const url=field('Source link'),head=field('Source title'),site=field('Website or publisher'),out=el('textarea');out.hidden=true;out.setAttribute('aria-label','Reference code');
 const clean=v=>v.trim().replace(/\|/g,'&#124;').replace(/[{}<>\[\]]/g,'');
 form.append(el('p'),button('Create reference',async()=>{
  if(!/^https?:\/\/\S+$/.test(url.value.trim())||!head.value.trim()){say('Add a full source link and its title.');return;}
  out.value='<ref>{{cite web |url='+url.value.trim().replace(/\|/g,'%7C')+' |title='+clean(head.value)+' |website='+clean(site.value)+' |access-date='+new Date().toISOString().slice(0,10)+'}}</ref>';
  out.hidden=false;
  try{await navigator.clipboard.writeText(out.value);say('Reference copied. Paste it after the sentence in the editor.');}catch{say('Copy the reference from the box.');}
 },'main'),out);
 card.append(el('p',text),button('Add reference',()=>form.hidden=!form.hidden),form);
 return card;
}

async function loadHistory(title){
 try{
  const d=await api({action:'query',prop:'revisions',titles:title,rvlimit:15,rvprop:'ids|user|timestamp|comment'});
  $('edits').replaceChildren(el('h2',title),...d.query.pages[0].revisions.map(r=>{const p=el('p',(r.user||'Hidden user')+', '+new Date(r.timestamp).toLocaleDateString('en-GB')+': '+(r.comment||'no edit note')+' ');p.append(link('See change',WIKI+'/w/index.php?diff='+r.revid));return p;}));
 }catch{$('edits').textContent='History did not load.';}
}

const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;let rec;
$('speak').onclick=()=>{
 if(!Speech){say('Use Chrome or Edge for voice typing.');return;}
 if(rec){rec.stop();return;}
 rec=new Speech();rec.lang='en-NG';rec.continuous=true;
 rec.onresult=e=>{const t=e.results[e.results.length-1][0].transcript.replace(/\s*full stop/gi,'.').replace(/\s*comma/gi,',').trim();$('draft').value=($('draft').value+' '+t).trim();};
 rec.onerror=e=>say('Voice stopped: '+e.error);
 rec.onend=()=>{rec=null;$('speak').textContent='Start speaking';};
 rec.start();$('speak').textContent='Stop';
};
$('copy').onclick=()=>navigator.clipboard.writeText($('draft').value).then(()=>say('Text copied.'));
