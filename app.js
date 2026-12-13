'use strict';

const { chapters, book, original, references } = window.BANK;
const all = [...book, ...original];
const byId = Object.fromEntries(all.map(q => [q.id, q]));
const app = document.querySelector('#app');

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
const records = load('mysql-study-records-v1', {});
let session = load('mysql-study-session-v1', null);
let focusOnly = false;
const isFocus = no => no >= 4 && no <= 11;
const letters = 'ABCD';
const typeNames = { choice:'单选题',multi:'多选题',fill:'填空题',sql:'SQL 语句',run:'SQL 查询',rubric:'按点自评',review:'题面勘误' };
const encode = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const num = n => String(n).padStart(2,'0');

function route() {
  const hash = location.hash.slice(1) || 'home';
  const [screen, raw] = hash.split('/');
  const chapter = chapters[Number(raw)-1];
  document.querySelectorAll('[data-nav]').forEach(a => {
    const active = a.dataset.nav === (screen === 'session' ? session?.origin : screen === 'chapter' ? 'home' : screen);
    active ? a.setAttribute('aria-current','page') : a.removeAttribute('aria-current');
  });
  if (screen === 'chapter' && chapter) {
    const key = 'chapter-' + chapter.n;
    if (session?.key !== key) {
      const saved = load('mysql-study-' + key, null);
      const ids = book.filter(q => q.ch === chapter.n).map(q => q.id);
      session = saved?.ids?.join() === ids.join() ? saved : newSession(key, 'home', chapter.title, ids);
    }
    renderSession();
  } else if (screen === 'session' && session?.ids?.length) renderSession();
  else if (screen === 'random') renderRandom();
  else if (screen === 'review') renderReview();
  else renderHome();
  window.scrollTo(0,0);
}

function renderHome() {
  const cards = chapters.filter(c => !focusOnly || isFocus(c.n)).map(c => {
    const questions = book.filter(q => q.ch===c.n);
    const completed = questions.filter(q => records[q.id]).length;
    return `<a class="chapter" href="#chapter/${c.n}">
      <div class="chapter-top"><span class="chapter-no">第 ${num(c.n)} 章</span>${isFocus(c.n)?'<span class="badge">重点</span>':''}</div>
      <h3>${encode(c.title)}</h3><span class="small">${questions.length} 道课后题 · ${completed} 道已交卷</span>
    </a>`;
  }).join('');
  app.innerHTML = `<section class="hero">
    <div><p class="eyebrow">MySQL 版 · 微课版</p><h1>数据库原理复习</h1><p>按章做教材原题，练完对答案，再回到对应知识点。</p><a class="button" href="#random">开始随机练习</a></div>
    <div class="hero-menu"><span>重点复习范围</span><strong>第 4–11 章</strong></div>
    </section>
    <div class="stats"><div class="stat"><strong>14 章</strong><span>教材范围</span></div><div class="stat"><strong>${book.length} 题</strong><span>教材课后题</span></div><div class="stat"><strong>${original.length} 题</strong><span>原创练习</span></div></div>
    <section aria-labelledby="chapter-heading"><div class="section-head"><div><h2 id="chapter-heading">章节练习</h2><p class="sub">从第 1 章到第 14 章</p></div><div class="segments"><button data-filter="all" aria-pressed="${!focusOnly}">全部章节</button><button data-filter="focus" aria-pressed="${focusOnly}">只看重点</button></div></div><div class="grid">${cards}</div></section>`;
}
function renderRandom() {
  app.innerHTML = `<div class="narrow">
    <div class="page-head"><p class="eyebrow">原创题库</p><h1>随机刷题</h1><p class="sub">同一组内不重复。重点优先时，约七成题目来自第 4–11 章。</p></div>
    <form id="random-form" class="panel"><div class="form-grid"><label>练习范围<select name="scope"><option value="weighted">全部章节，重点优先</option><option value="focus">只练第 4–11 章</option><option value="all">全部章节，均匀抽题</option>${chapters.map(c=>`<option value="${c.n}">第 ${c.n} 章 · ${encode(c.title)}</option>`).join('')}</select></label>
    <label>题量<select name="count"><option>10</option><option>5</option><option>15</option><option>20</option><option value="all">所有可选题</option></select></label></div>
    <div class="actions"><button type="submit" class="primary">抽题并开始</button>${session?.origin==='random'?'<a class="button" href="#session">继续上次练习</a>':''}</div></form></div>`;
  const form = app.querySelector('form');
  const updateCount = () => {
    const scope = form.elements.scope.value;
    const size = pool(scope).length;
    const select = form.elements.count;
    for (const option of select.options) option.disabled = option.value !== 'all' && Number(option.value) > size;
    if (select.selectedOptions[0]?.disabled) select.value = 'all';
  };
  form.elements.scope.addEventListener('change',updateCount);
  form.addEventListener('submit',event => {
    event.preventDefault();
    const { scope, count } = Object.fromEntries(new FormData(form));
    let candidates = shuffle(pool(scope));
    const amount = count === 'all' ? candidates.length : Number(count);
    if (scope === 'weighted') {
      const priority = candidates.filter(q=>isFocus(q.ch)).slice(0,Math.round(amount*.7));
      const remaining = candidates.filter(q=>!priority.includes(q));
      const secondary = remaining.filter(q=>!isFocus(q.ch)).slice(0,amount-priority.length);
      candidates = shuffle([...priority,...secondary,...remaining.filter(q=>!secondary.includes(q)).slice(0,amount-priority.length-secondary.length)]);
    }
    session = newSession('random','random','随机练习',candidates.slice(0,amount).map(q=>q.id));
    persist();
    location.hash='session';
  });
}
function pool(scope) {
  return original.filter(q=>scope==='focus'?isFocus(q.ch):Number(scope)?q.ch===Number(scope):true);
}
function shuffle(items) {
  const result = [...items];
  for (let i=result.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
function renderReview() {
  const missed = all.filter(q=>records[q.id]?.score < records[q.id]?.total);
  app.innerHTML = `<div class="narrow"><div class="page-head"><p class="eyebrow">复盘</p><h1>错题本</h1><p class="sub">${missed.length} 道待复习题</p></div><section class="panel">
    ${missed.length?`<button class="primary" data-action="review">重做全部错题</button><div class="review-list">${missed.map(q=>`<button data-review="${q.id}">第 ${q.ch} 章 · ${encode(q.prompt.split('\n')[0].slice(0,48))}${q.prompt.length>48?'…':''}</button>`).join('')}</div>`:'<p>自动判分失分或自评未满分的题会出现在这里。</p><a class="button" href="#home">去做章节练习</a>'}
    </section></div>`;
  app.querySelector('[data-action=review]')?.addEventListener('click',()=>startReview(missed.map(q=>q.id)));
  app.querySelectorAll('[data-review]').forEach(button=>button.addEventListener('click',()=>startReview([button.dataset.review])));
}
function startReview(ids) {
  session=newSession('review','review','错题重做',ids);
  persist();
  location.hash='session';
}
function newSession(key,origin,title,ids) { return { key,origin,title,ids,index:0,results:{},drafts:{} }; }
function persist() {
  save('mysql-study-session-v1',session);
  if (session.key.startsWith('chapter-')) save('mysql-study-'+session.key,session);
}
function gradeTotals() {
  const results = Object.values(session.results).filter(r => r.total > 0);
  return results.reduce((sum,r)=>[sum[0]+r.score,sum[1]+r.total],[0,0]);
}
function currentQuestion() { return byId[session.ids[session.index]]; }
function renderSession(moveFocus=false) {
  const question = currentQuestion();
  const result = session.results[question.id];
  const draft = session.drafts[question.id] || [];
  const [points,total] = gradeTotals();
  const count = Object.keys(session.results).length;
  const scope = session.key.startsWith('chapter-') ? '第 '+question.ch+' 章 · 教材习题' : session.origin==='random'?'原创题库':'复盘';
  const reviewNames = question.id.split('-')[1];
  const tag = question.id.includes('原创')?'原创题':reviewNames ? '课后'+reviewNames : '课后题';
  const [prompt,...context] = question.prompt.split('\n\n');
  app.innerHTML = `<div class="page-head"><p class="eyebrow">${scope}</p><h1>${encode(session.title)}</h1></div>
    <div class="work"><section class="panel question"><div class="question-meta"><span class="badge">${typeNames[question.type]}</span><span class="small">第 ${session.index+1} / ${session.ids.length} 题 · ${encode(tag)}</span></div>
    <h2 tabindex="-1">${encode(prompt)}${context.length?`<span class="schema">${encode(context.join('\n\n'))}</span>`:''}</h2>
    <form id="answer-form">${renderInput(question,draft,result)}<div class="actions">
    ${!result?`<button class="primary" type="submit">${question.type==='review'?'查看勘误':'提交判分'}</button>`:'<button type="button" data-action="retry">重新作答</button>'}
    <button type="button" data-action="source">书本原文 · 第 ${question.source} 页</button></div>
    <p id="answer-message" class="message" role="status" hidden></p></form>
    ${result?renderFeedback(question,result):''}
    <div class="actions"><button data-action="previous" ${session.index===0?'disabled':''}>上一题</button><button data-action="next" ${session.index===session.ids.length-1?'disabled':''}>下一题</button></div></section>
    <aside class="panel side"><h2>练习进度</h2><p class="small">${count} / ${session.ids.length} 题已提交 · ${total?points+' / '+total+' 分':'暂无得分'}</p><progress value="${count}" max="${session.ids.length}" aria-label="提交进度"></progress>
    <div class="question-grid" aria-label="跳转到题目">${session.ids.map((id,index)=>`<button data-index="${index}" aria-label="第 ${index+1} 题${session.results[id]?'，已提交':''}" ${index===session.index?'aria-current="step"':''} class="${session.results[id]?'done':''}">${index+1}</button>`).join('')}</div>
    ${count===session.ids.length?'<p class="small" style="margin-top:12px">本组练习已提交完毕。</p>':''}
    </aside></div>`;
  bindSession(question);
  if (moveFocus) {
    app.querySelector('.question h2').focus({preventScroll:true});
    app.querySelector('.question').scrollIntoView({block:'start'});
  }
}
function renderInput(q,draft,result) {
  const locked = result?'disabled':'';
  if (q.options) return `<div class="choice-list">${q.options.map((option,i)=>{
    const letter=letters[i], chosen=draft.includes(letter), correct=result&&q.answer?.includes(letter);
    return `<label class="choice ${correct?'correct':result&&chosen?'wrong':''}"><input type="${q.type==='multi'?'checkbox':'radio'}" name="answer" value="${letter}" ${chosen?'checked':''} ${locked}><strong>${letter}.</strong><span>${encode(option)}</span></label>`;
  }).join('')}</div>`;
  if (q.type==='fill') return `<div class="fill-list">${q.answer.map((_,i)=>`<label><span class="small">第 ${i+1} 空</span><input class="fill-input" name="answer" autocomplete="off" value="${encode(draft[i])}" ${locked}></label>`).join('')}</div>`;
  const code=['sql','run'].includes(q.type);
  return `<div class="fill-list"><label><span class="small">${q.type==='run'?'查询会在浏览器内的练习库运行，支持常用 SQL。':q.type==='sql'?'自动检查常见写法，其他等价解可对照参考答案自评。':'提交后勾选答到的评分点。'}</span>
    <textarea class="${code?'sql-input':''}" name="answer" placeholder="${code?'输入 SQL 语句':'写下你的解答'}" maxlength="6000" ${code?'spellcheck="false" autocapitalize="off" autocomplete="off"':''} ${locked}>${encode(draft[0])}</textarea></label></div>`;
}
function renderFeedback(q,r) {
  const code=['run','sql'].includes(q.type);
  const shown = q.options ? q.answer?.map(letter=>letter+'．'+q.options[letters.indexOf(letter)]).join('；') : q.type==='fill'?q.answer.map(group=>group[0]).join('；'):q.answer;
  const verdict = q.type==='review'?'题面勘误 · 不计分':q.type==='rubric'&&!r.self?'等待自评':r.score===r.total?`得分 ${r.score} / ${r.total}`:`得分 ${r.score} / ${r.total}`;
  return `<section class="feedback" aria-live="polite"><div class="verdict ${r.total&&r.score<r.total?'incorrect':''}">${verdict}</div>
    ${r.message?`<p>${encode(r.message)}</p>`:''}
    ${q.type==='rubric'?`<h3 style="margin-top:10px">参考答案与评分点</h3><div class="rubric">${q.answer.map((point,i)=>`<label><input type="checkbox" data-rubric="${i}" ${r.points?.includes(i)?'checked':''}><span>${encode(point)}</span></label>`).join('')}</div><button data-action="rubric">保存自评分</button>`
    :`${shown?`<p><strong>参考答案</strong></p>${code?`<pre>${encode(shown)}</pre>`:`<p>${encode(shown)}</p>`}`:''}<p><strong>解析</strong></p><p>${encode(q.explanation)}</p>
    ${code&&r.score===0?`<div class="actions"><button data-action="equivalent">${q.type==='sql'?'我的写法等价，按自评计分':'按参考答案自评通过'}</button></div>`:''}`}
    ${q.official?`<p><a class="button" href="${encode(q.official)}" target="_blank" rel="noreferrer">查看 MySQL 官方手册</a></p>`:''}
    </section>`;
}
function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g,'').replace(/[.;。]+$/,'').replace(/[，,、]/g,',');
}
function gradeFill(q,values) {
  const pending = q.answer.map(g=>g.map(normalize));
  let score=0;
  values.map(normalize).forEach((value,index)=>{
    const i = q.ordered ? index : pending.findIndex(group=>group.includes(value));
    if (i>=0 && pending[i].includes(value)) { score++; pending[i]=[]; }
  });
  return { score, total:q.answer.length };
}
function sqlTokens(sql) {
  return (sql.replace(/[‘’]/g,"'").match(/'(?:''|[^'])*'|"(?:""|[^"])*"|`[^`]*`|[\p{L}\p{N}_]+|[^\s]/gu)||[])
    .map(token=>token.startsWith("'")?token:token.startsWith('"')?"'"+token.slice(1,-1).replace(/'/g,"''")+"'":token.toLowerCase().replace(/^`|`$/g,''))
    .join(' ').replace(/\s*;$/,'').trim();
}
function simplify(sql) {
  return sqlTokens(sql)
    .replace(/\b(create|alter|drop) schema\b/g,'$1 database')
    .replace(/^begin(?: work)?$/,'start transaction')
    .replace(/^alter table (\w+) add column /,'alter table $1 add ')
    .replace(/^alter database (\w+) (?:default )?(?:character set|charset) (?:= )?/,'alter database $1 character set ')
    .replace(/^alter table (\w+) add index (\w+) /,'create index $2 on $1 ')
    .replace(/^alter table (\w+) drop index (\w+)$/,'drop index $2 on $1')
    .replace(/(\w+) @ (\w+)/g,"'$1' @ '$2'")
    .replace(/\bif exists (?=\w)/g,'');
}
function gradeSql(q,attempt) {
  const expected = simplify(q.answer);
  const actual = simplify(attempt);
  const passed = actual===expected || (q.id==='8-填4'&&actual===expected.replace('select , update','update , select'));
  return { score:Number(passed),total:1,message:passed?'语句与参考写法匹配。':'语句和已收录写法不同。请核对解析，等价解可以自评。' };
}
function runQuery(q,attempt) {
  return new Promise(resolve=>{
    const worker = new Worker('./sql-worker.js');
    const finish = (score,message)=>{
      clearTimeout(timeout);
      worker.terminate();
      resolve({score,total:1,message});
    };
    const timeout=setTimeout(()=>finish(0,'查询超时。可以简化语句后重试。'),9000);
    worker.onmessage=({data})=>finish(Number(data.passed),data.message);
    worker.onerror=()=>finish(0,'查询引擎未能加载。可重试或对照参考答案自评。');
    worker.postMessage({attempt,expected:q.answer,order:q.order});
  });
}
function note(q,result) {
  session.results[q.id]=result;
  if (result.total>0) records[q.id]={score:result.score,total:result.total};
  save('mysql-study-records-v1',records);
  persist();
}
function bindSession(q) {
  const form=app.querySelector('#answer-form');
  const feedback=app.querySelector('#answer-message');
  const getValues=()=>[...new FormData(form).getAll('answer')];
  form.addEventListener('input',()=>{ session.drafts[q.id]=getValues(); persist(); });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const values=getValues();
    if(q.type!=='review'&&!values.some(value=>String(value).trim())){
      feedback.hidden=false;
      feedback.textContent='请先写下你的答案。';
      return;
    }
    const activeSession=session;
    session.drafts[q.id]=values;
    let result;
    if(q.type==='choice'||q.type==='multi') result={score:Number(values.join('')===q.answer.join('')),total:1};
    else if(q.type==='fill') result=gradeFill(q,values);
    else if(q.type==='sql') result=gradeSql(q,values[0]);
    else if(q.type==='run'){
      form.querySelector('[type=submit]').disabled=true;
      feedback.hidden=false;
      feedback.textContent='正在运行查询…';
      result=await runQuery(q,values[0]);
      if(session!==activeSession) return;
    } else result={score:0,total:0};
    note(q,result);
    const hash=location.hash;
    if((hash.startsWith('#chapter/')||hash==='#session')&&currentQuestion()?.id===q.id) renderSession();
  });
  const on = (action,callback)=>app.querySelector(`[data-action=${action}]`)?.addEventListener('click',callback);
  on('source',()=>showSource(q.source));
  on('retry',()=>{ delete session.results[q.id]; persist(); renderSession(); });
  on('previous',()=>go(session.index-1));
  on('next',()=>go(session.index+1));
  on('equivalent',()=>{ note(q,{score:1,total:1,self:true,message:'已保存为自评分。'}); renderSession(); });
  on('rubric',()=>{
    const points=[...app.querySelectorAll('[data-rubric]:checked')].map(box=>Number(box.dataset.rubric));
    note(q,{score:points.length,total:q.answer.length,self:true,points,message:'已保存自评分。'});
    renderSession();
  });
  app.querySelectorAll('[data-index]').forEach(button=>button.addEventListener('click',()=>go(Number(button.dataset.index))));
}
function go(index) {
  if(index<0||index>=session.ids.length) return;
  session.index=index;
  persist();
  renderSession(true);
}

const dialog=document.querySelector('#source-dialog');
const pdfInput=document.querySelector('#pdf-file');
const sourceText=document.querySelector('#source-text');
const sourceCanvas=document.querySelector('#source-image');
const sourceNotice=document.querySelector('#source-notice');
const previousPdf=document.querySelector('#pdf-prev');
const nextPdf=document.querySelector('#pdf-next');
let pdfDoc, printedPage, pdfSequence=0, renderTask;
function updateSource() {
  document.querySelector('#source-heading').textContent=`教材第 ${printedPage} 页 · PDF 第 ${printedPage+13} 页`;
  const reference=references[printedPage];
  sourceText.textContent=reference?.text||'可加载完整 PDF 浏览这一页。';
  sourceNotice.textContent='这里显示教材原文节选。选取 PDF 后可以查看整页，文件只在当前浏览器中读取。';
  previousPdf.hidden=nextPdf.hidden=!pdfDoc;
  previousPdf.disabled=printedPage<=1;
  nextPdf.disabled=pdfDoc?printedPage+13>=pdfDoc.numPages:true;
  sourceText.hidden=false;
  sourceCanvas.hidden=true;
  if(pdfDoc) renderPdf();
}
function showSource(page) {
  printedPage=page;
  updateSource();
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
async function renderPdf() {
  const ticket=++pdfSequence;
  const previous=renderTask;
  if(previous){ previous.cancel(); try{ await previous.promise; } catch{} }
  if(ticket!==pdfSequence) return;
  sourceNotice.textContent='正在读取教材页面…';
  try {
    const page=await pdfDoc.getPage(printedPage+13);
    if(ticket!==pdfSequence) return;
    const viewport=page.getViewport({scale:1.65});
    sourceCanvas.width=Math.ceil(viewport.width);
    sourceCanvas.height=Math.ceil(viewport.height);
    renderTask=page.render({canvas:sourceCanvas,viewport});
    await renderTask.promise;
    if(ticket!==pdfSequence) return;
    sourceText.hidden=true;
    sourceCanvas.hidden=false;
    sourceNotice.textContent='正在查看本机教材 PDF。';
  } catch {
    if(ticket===pdfSequence) sourceNotice.textContent='整页显示失败。仍可查看此页的原文节选。';
  }
}
pdfInput.addEventListener('change',async()=>{
  const file=pdfInput.files[0];
  if(!file) return;
  sourceNotice.textContent='正在读取 PDF…';
  try {
    const pdf=await import('./vendor/pdf/pdf.min.mjs');
    const base=new URL('./vendor/pdf/',location.href);
    pdf.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',base).href;
    const newDoc=await pdf.getDocument({data:await file.arrayBuffer(),cMapUrl:new URL('cmaps/',base).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',base).href,wasmUrl:new URL('wasm/',base).href,isEvalSupported:false}).promise;
    if(newDoc.numPages!==349) {
      await newDoc.destroy();
      throw new Error('page count');
    }
    if(pdfDoc) await pdfDoc.destroy();
    pdfDoc=newDoc;
    updateSource();
  } catch {
    sourceNotice.textContent='PDF 读取失败。请选择对应的 349 页教材版本。';
  }
});
previousPdf.addEventListener('click',()=>showSource(printedPage-1));
nextPdf.addEventListener('click',()=>showSource(printedPage+1));

app.addEventListener('click',event=>{
  const filter=event.target.closest('[data-filter]');
  if(filter){ focusOnly=filter.dataset.filter==='focus'; renderHome(); app.querySelector('[aria-pressed=true]')?.focus(); }
});
window.addEventListener('hashchange',route);
route();
