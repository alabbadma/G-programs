'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={file:null,analysis:null};
const el={fileInput:$('#fileInput'),chooseBtn:$('#chooseBtn'),analyzeBtn:$('#analyzeBtn'),fileName:$('#fileName'),message:$('#message'),dashboard:$('#dashboard')};
const ar=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n)||0);
const norm=s=>String(s??'').trim().replace(/\s+/g,' ').replace(/[ـ\u064B-\u065F]/g,'').toLowerCase();
const truthy=v=>{const x=norm(v);return v===1||v===true||x==='1'||x==='نعم'||x==='yes'||x==='✓'||x==='صح'||(typeof v==='number'&&v>0)};
function busy(btn,on,label){btn.classList.toggle('loading',on);btn.classList.toggle('pressed',on);btn.disabled=on||(btn===el.analyzeBtn&&!state.file);btn.querySelector('.btn-label').textContent=label;}
function msg(text,type='success'){el.message.className=`message show ${type}`;el.message.textContent=text;}
function clearMsg(){el.message.className='message';el.message.textContent='';}
function pressFx(btn){btn.classList.add('pressed');setTimeout(()=>btn.classList.remove('pressed'),180)}
$$('button').forEach(b=>b.addEventListener('click',()=>pressFx(b)));
el.chooseBtn.onclick=()=>{el.fileInput.value='';el.fileInput.click()};
el.fileInput.onchange=e=>{state.file=e.target.files[0]||null;el.fileName.textContent=state.file?`${state.file.name} — ${(state.file.size/1024/1024).toFixed(2)} MB`:'لم يتم اختيار ملف بعد';el.analyzeBtn.disabled=!state.file;clearMsg()};

function findHeaderRow(rows){let best=0,score=-1;rows.slice(0,10).forEach((r,i)=>{const s=r.filter(v=>norm(v)).length+(r.some(v=>['رقم الهوية','السجل المدني'].some(a=>norm(v).includes(norm(a))))?20:0);if(s>score){score=s;best=i}});return best}
function findCol(headers,aliases){for(let i=0;i<headers.length;i++){const h=norm(headers[i]);if(aliases.some(a=>h.includes(norm(a))))return i}return -1}
function analyze(rows){
  const hi=findHeaderRow(rows), headers=rows[hi].map(v=>String(v??'').trim()), rawData=rows.slice(hi+1);
  const idx={serial:findCol(headers,['م','التسلسل','الرقم التسلسلي']),name:findCol(headers,['اسم الطالب','اسم الطالبة']),gender:findCol(headers,['الجنس']),id:findCol(headers,['رقم الهوية','السجل المدني','الهوية']),grade:findCol(headers,['الصف']),school:findCol(headers,['اسم المدرسة','المدرسة'])};
  if(idx.id<0||idx.name<0)throw new Error('لم يتم العثور على عمود اسم الطالب أو عمود السجل المدني / رقم الهوية. تأكد من بنية ورقة البيانات التفصيلية.');
  const data=rawData.filter(r=>norm(r[idx.name])||norm(r[idx.id]));
  const fixed=new Set(Object.values(idx).filter(i=>i>=0)); const totalCol=findCol(headers,['الإجمالي','الاجمالي']);if(totalCol>=0)fixed.add(totalCol);
  const programCols=headers.map((h,i)=>({name:h,index:i})).filter(x=>x.name&&!fixed.has(x.index));
  const priorityAliases=['مدارس الموهوبين','مدرسة الموهوبين','فصول موهوبين','فصول موهبة','برنامج الرعاية الصباحي','برنامج رعاية'];
  const priorityCols=programCols.filter(p=>priorityAliases.some(a=>norm(p.name).includes(norm(a))));
  const ids=new Map(),students=[];
  data.forEach((r,n)=>{
    let raw=r[idx.id]??''; let id=String(raw).trim().replace(/\.0$/,''); const digits=/^\d+$/.test(id); let issue='';
    if(!id)issue='هوية فارغة'; else if(!digits)issue='تحتوي على حروف أو رموز'; else if(id.length<10)issue='أقل من 10 أرقام'; else if(id.length>10)issue='أكثر من 10 أرقام';
    const priorities=priorityCols.filter(p=>truthy(r[p.index])).map(p=>p.name); const other=programCols.filter(p=>!priorityCols.includes(p)&&truthy(r[p.index])).map(p=>p.name);
    const excelRow=hi+rawData.indexOf(r)+2;
    const st={row:excelRow,serial:idx.serial>=0?String(r[idx.serial]??''):'',name:String(r[idx.name]??''),gender:String(r[idx.gender]??''),id,grade:String(r[idx.grade]??''),school:String(r[idx.school]??''),issue,priorities,other,raw:r}; students.push(st);
    if(id){if(!ids.has(id))ids.set(id,[]);ids.get(id).push(st)}
  });
  ids.forEach(list=>{if(list.length>1)list.forEach(s=>s.duplicate=list.length)});
  const valid=students.filter(s=>!s.issue), eligible=valid.filter(s=>!s.duplicate);
  const priorityCount=eligible.filter(s=>s.priorities.length).length, otherCount=eligible.filter(s=>!s.priorities.length&&s.other.length).length, counted=priorityCount+otherCount;
  const issues=students.filter(s=>s.issue||s.duplicate); const duplicates=[...ids.values()].filter(x=>x.length>1);
  const duplicateRows=duplicates.reduce((sum,x)=>sum+x.length,0);
  const programStats=programCols.map(p=>({name:p.name,count:students.filter(s=>truthy(s.raw[p.index])).length})).filter(x=>x.count>0).sort((a,b)=>b.count-a.count);
  const schoolsMap=new Map(); eligible.forEach(s=>{const k=s.school||'غير محدد';if(!schoolsMap.has(k))schoolsMap.set(k,{name:k,total:0,counted:0,male:0,female:0});const z=schoolsMap.get(k);z.total++;if(s.priorities.length||s.other.length)z.counted++;if(norm(s.gender).includes('ذكر')&&!norm(s.gender).includes('انث'))z.male++;else if(norm(s.gender).includes('انث'))z.female++});
  const schools=[...schoolsMap.values()].map(x=>({...x,rate:x.total?x.counted/x.total*100:0})).sort((a,b)=>b.total-a.total);
  const uncounted=Math.max(0,eligible.length-counted);
  return {headers,students,totalRows:students.length,uniqueValidCount:eligible.length,validCount:valid.length,priorityCount,otherCount,counted,uncounted,rate:eligible.length?counted/eligible.length*100:0,issues,duplicates,duplicateRows,invalid:students.filter(s=>s.issue),programStats,schools,priorityNames:priorityCols.map(x=>x.name)};
}

el.analyzeBtn.onclick=async()=>{if(!state.file)return;busy(el.analyzeBtn,true,'جارٍ تحليل البيانات...');clearMsg();try{const wb=await XLSXLite.read(state.file);state.analysis=analyze(wb.rows);render(state.analysis);el.dashboard.classList.remove('hidden');msg(`تم تحليل ورقة «${wb.sheetName}» بنجاح.`);el.dashboard.scrollIntoView({behavior:'smooth',block:'start'})}catch(e){console.error(e);msg(e.message||'تعذر تحليل الملف.','error')}finally{busy(el.analyzeBtn,false,'تحليل البيانات')}};

function card(icon,label,value,hint=''){return `<article class="kpi panel-3d"><div class="icon">${icon}</div><span>${label}</span>${hint?`<small>${hint}</small>`:''}<strong>${ar(value)}</strong></article>`}
function attentionRow(label,value){return `<div class="attention-row"><span>${label}</span><strong>${ar(value)}</strong></div>`}
function render(a){
  $('#kpiGrid').innerHTML=
    card('👥','عدد الطلاب الإجمالي',a.totalRows)+
    card('◉','الطلاب المعتمدون في البرامج',a.uniqueValidCount)+
    card('✓','الطلاب المشمولون في الإحصائية',a.counted)+
    card('—','الطلاب غير المستفيدين من البرامج',a.uncounted)+
    card('◆','البرامج الأساسية',a.priorityCount,'مدارس / فصول / رعاية')+
    card('◎','البرامج الأخرى والأولمبياد العلمية',a.otherCount,'يُحتسب الطالب مرة واحدة فقط');
  $('#gaugeText').textContent=a.rate.toFixed(2)+'%';$('#gaugeValue').style.strokeDasharray=`${Math.min(a.rate,100)} 100`;$('#numerator').textContent=ar(a.counted);$('#denominator').textContent=ar(a.uniqueValidCount);
  $('#calculationBreakdown').innerHTML=attentionRow('الهويات غير الصحيحة',a.invalid.length)+attentionRow('الهويات المكررة',a.duplicateRows);
  const duplicateNotice=$('#duplicateNotice');
  if(a.duplicateRows>0){duplicateNotice.classList.remove('hidden');duplicateNotice.innerHTML=`تم إسقاط عدد <strong>${ar(a.duplicateRows)}</strong> من العدد الإجمالي للسجلات بسبب التكرار <span>(راجع تبويبة فحص السجلات لمعرفة السجلات المتكررة)</span>`}else{duplicateNotice.classList.add('hidden');duplicateNotice.textContent=''}
  $('#executiveSummary').innerHTML=`بلغ عدد الطلاب الإجمالي <strong>${ar(a.totalRows)}</strong> طالبًا، واعتمد المؤشر <strong>${ar(a.uniqueValidCount)}</strong> طالبًا بهوية صحيحة وغير مكررة. وتم احتساب <strong>${ar(a.counted)}</strong> طالبًا مرة واحدة فقط، منهم <strong>${ar(a.priorityCount)}</strong> في البرامج الأساسية و<strong>${ar(a.otherCount)}</strong> في البرامج الأخرى والأولمبياد العلمية، لتبلغ قيمة المؤشر <strong>${a.rate.toFixed(2)}%</strong>.`;
  $('#qualityKpis').innerHTML=[['الهويات الصحيحة',a.validCount],['الهويات غير الصحيحة',a.invalid.length],['السجلات ذات الهوية المكررة',a.duplicateRows],['السجلات محل المراجعة',a.issues.length]].map(x=>`<article class="mini-kpi panel-3d"><span>${x[0]}</span><strong>${ar(x[1])}</strong></article>`).join('');
  renderQuality(a.issues);renderPrograms(a.programStats);
}

function renderQuality(list){$('#qualityBody').innerHTML=list.length?list.map((s,i)=>`<tr><td>${ar(i+1)}</td><td>${ar(s.row)}</td><td>${esc(s.serial||'—')}</td><td>${esc(s.name)}</td><td>${esc(s.id||'—')}</td><td><span class="status-pill ${s.duplicate?'warn':'bad'}">${s.duplicate?`مكرر ${s.duplicate} مرات`:esc(s.issue)}</span></td><td>${esc(s.school)}</td><td>${esc(s.grade)}</td></tr>`).join(''):'<tr><td colspan="8" style="text-align:center;padding:35px">لا توجد مشكلات في أرقام الهوية.</td></tr>'}
function renderPrograms(list){$('#programBars').innerHTML=list.map(x=>`<div class="program-item"><div class="top"><span>${esc(x.name)}</span><strong>${ar(x.count)}</strong></div></div>`).join('')}
function renderSchools(list){$('#schoolsBody').innerHTML=list.map((x,i)=>`<tr><td>${ar(i+1)}</td><td>${esc(x.name)}</td><td>${ar(x.total)}</td><td>${ar(x.counted)}</td><td>${x.rate.toFixed(2)}%</td><td>${ar(x.male)}</td><td>${ar(x.female)}</td></tr>`).join('')}
function esc(s){return String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}

$$('.tab').forEach(t=>t.onclick=()=>{$$('.tab').forEach(x=>x.classList.remove('active'));$$('.tab-pane').forEach(x=>x.classList.remove('active'));t.classList.add('active');$('#'+t.dataset.tab).classList.add('active')});
$('#qualitySearch').oninput=e=>{const q=norm(e.target.value);renderQuality(state.analysis.issues.filter(s=>[s.name,s.id,s.school,s.grade,s.issue].some(v=>norm(v).includes(q))))};
$('#programSearch').oninput=e=>{const q=norm(e.target.value);renderPrograms(state.analysis.programStats.filter(x=>norm(x.name).includes(q)))};
function csv(name,rows){const bom='\ufeff',text=bom+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
$$('.report-card').forEach(b=>b.onclick=()=>{if(!state.analysis)return;const a=state.analysis;b.classList.add('pressed');setTimeout(()=>b.classList.remove('pressed'),180);if(b.dataset.report==='summary')window.print();if(b.dataset.report==='quality')csv('تقرير_جودة_الهويات.csv',[['صف الإكسل','رقم السجل','الاسم','رقم الهوية','الحالة','المدرسة','الصف'],...a.issues.map(s=>[s.row,s.serial,s.name,s.id,s.duplicate?`مكرر ${s.duplicate} مرات`:s.issue,s.school,s.grade])]);if(b.dataset.report==='programs')csv('تقرير_البرامج.csv',[['البرنامج','عدد التسجيلات الخام'],...a.programStats.map(x=>[x.name,x.count])]);});
window.addEventListener('keydown',e=>{if(e.key==='Enter'&&document.activeElement===document.body){if(state.file&&!el.analyzeBtn.disabled)el.analyzeBtn.click();else el.chooseBtn.click()}});
