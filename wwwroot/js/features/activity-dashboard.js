/** FR-17 / FR-39: derived analytics; optional reading-time sidecar stays separate.
 * No fabricated trend values. Calendar months compared at the same elapsed point.
 */
(function(){
 'use strict';
 const colors=['#635AFF','#24BDB9','#D96389','#D5A43C','#299B69','#A9A4E9','#429FC8'];
 const host=()=>document.getElementById('matraActivityAnalytics');
 const bi=(fa,en)=>window.i18n.getLang()==='en'?en:fa;
 const nf=(n,d=0)=>new Intl.NumberFormat(window.i18n.getLang()==='en'?'en-GB':'fa-IR',{maximumFractionDigits:d}).format(n);
 const dates=(arr,key)=>arr.map(x=>x[key]).filter(x=>x&&new Date(x)<=new Date());
 const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;};
 const series=(fa,en,arr,key,color)=>({label:bi(fa,en),dates:dates(arr,key),color});
 let span=30,charts=[],seriesGroup=0,grouping='week';
 const view=window.sasLanguageState?.takeExtra('analytics');if(view){span=[7,30,90,365].includes(view.span)?view.span:30;seriesGroup=Number(view.seriesGroup)||0;grouping=['week','month','year'].includes(view.grouping)?view.grouping:'week';}
 window.sasLanguageState?.register('analytics',()=>({span,seriesGroup,grouping}));
 function dataFor(role){
   const db=window.db,d=db.data,uid=db.getCurrentUserId(),me=db.getCurrentUser();
   if(!me?.isActive)return null;
   if(role==='admin'&&!me.roles.includes('Administrator'))return null;
   if(role==='supervisor'&&!me.roles.includes('Supervisor'))return null;
   if(role==='researcher'&&!me.roles.includes('Student'))return null;
   let articles,studies,summaries,revisions,feedback,shares,grants,events,reg=[],reading=[],notes=[],comments=[];
   if(role==='admin'){
     articles=d.articles.filter(a=>!a.isDeleted);studies=d.userStudies.filter(s=>db.studyAccessState(s)==='valid');
     summaries=d.summaries.filter(s=>studies.some(st=>st.id===s.userStudyId));revisions=d.summaryRevisions.filter(r=>summaries.some(s=>s.id===r.summaryId));
     feedback=d.summaryFeedbacks.filter(f=>!f.isRetracted);shares=d.articleShares;grants=d.studyReviewGrants;reg=d.users;events=d.auditLogs;comments=d.articleComments.filter(c=>!c.isDeleted);notes=[];
   }else if(role==='supervisor'){
     grants=db.getReviewGrantsForSupervisor(uid);const allowed=new Set(grants.filter(g=>g.canViewStatus).map(g=>g.userStudyId)), allowedSummary=new Set(grants.filter(g=>g.canViewSummary).map(g=>g.userStudyId));
     studies=d.userStudies.filter(s=>allowed.has(s.id));articles=[];summaries=d.summaries.filter(s=>allowedSummary.has(s.userStudyId));revisions=d.summaryRevisions.filter(r=>summaries.some(s=>s.id===r.summaryId));
     feedback=d.summaryFeedbacks.filter(f=>!f.isRetracted&&grants.some(g=>g.id===f.studyReviewGrantId&&g.canViewSummary));shares=[];events=d.auditLogs.filter(e=>e.actorUserId===uid&&['FeedbackSubmitted','FeedbackUpdated','FeedbackRetracted'].includes(e.action));
   }else{
     articles=d.articles.filter(a=>a.ownerUserId===uid&&!a.isDeleted);studies=d.userStudies.filter(s=>s.userId===uid&&db.studyAccessState(s)==='valid');
     const ownStudies=new Set(d.userStudies.filter(s=>s.userId===uid).map(s=>s.id));summaries=d.summaries.filter(s=>ownStudies.has(s.userStudyId));revisions=d.summaryRevisions.filter(r=>summaries.some(s=>s.id===r.summaryId));
     grants=d.studyReviewGrants.filter(g=>ownStudies.has(g.userStudyId));feedback=d.summaryFeedbacks.filter(f=>!f.isRetracted&&grants.some(g=>g.id===f.studyReviewGrantId));
     shares=d.articleShares.filter(s=>articles.some(a=>a.id===s.articleId));events=d.auditLogs.filter(e=>e.actorUserId===uid);reading=window.sasActivity.records().filter(r=>r.userId===uid);notes=d.personalNotes.filter(n=>ownStudies.has(n.userStudyId)&&!n.isDeleted);comments=d.articleComments.filter(c=>c.authorId===uid&&!c.isDeleted);
   }
   const streams=role==='supervisor'?[series('مجوزهای دریافتی','Review grants',grants,'createdAt',colors[0]),series('بازخوردهای ثبت‌شده','Feedback submitted',feedback,'createdAt',colors[2]),series('نسخه‌های قابل بررسی','Visible revisions',revisions,'savedAt',colors[1])]:[
     ...(role==='admin'?[series('ثبت‌نام','Registrations',reg,'createdAt',colors[0])]:[]),series('ثبت مقاله','Articles added',articles,'createdAt',colors[0]),series('شروع مطالعه ثبت‌شده','Recorded study starts',events.filter(e=>e.action==='StudyReading'),'timestamp',colors[1]),series('تکمیل مطالعه ثبت‌شده','Recorded study completions',events.filter(e=>e.action==='StudyCompleted'),'timestamp',colors[4]),series('تغییر وضعیت ثبت‌شده','Recorded status changes',events.filter(e=>['StudyReading','StudyCompleted','StudyQueued','StudyStatusChanged'].includes(e.action)),'timestamp',colors[6]),series('ذخیره خلاصه','Summary revisions',revisions,'savedAt',colors[2]),series('بازخورد','Feedback',feedback,'createdAt',colors[3]),series('اشتراک ایجادشده','Shares created',shares,'sharedAt',colors[5]),series('اشتراک لغوشده','Shares revoked',shares,'revokedAt',colors[6]),...(role==='researcher'?[series('یادداشت','Notes',notes,'createdAt',colors[5]),series('نظر','Comments',comments,'createdAt',colors[6])]:[])];
   return {d,articles,studies,summaries,revisions,feedback,shares,grants,events,reg,reading,streams};
 }
 function days(n){const end=new Date();return Array.from({length:n},(_,i)=>{let d=new Date(end);d.setDate(end.getDate()-n+1+i);return d;});}
 function dateKey(d){return window.sasActivity.day(d);}
 function daily(stream,ds){const counts=new Map();for(const t of stream.dates){const k=dateKey(t);counts.set(k,(counts.get(k)||0)+1);}return ds.map(d=>counts.get(dateKey(d))||0);}
 function monthBuckets(){const t=new Date();return Array.from({length:12},(_,i)=>new Date(t.getFullYear(),t.getMonth()-11+i,1));}
 function monthly(stream,ms){return ms.map(m=>stream.dates.filter(s=>{const d=new Date(s);return d.getFullYear()===m.getFullYear()&&d.getMonth()===m.getMonth();}).length);}
 function percent(n,d){return d?nf(n/d*100,1)+'%':'—';}
 function chart(parent,title,subtitle,type,labels,datasets,extra={}){
   const card=node('section','matra-analysis-card');const header=node('div','matra-analysis-head');const text=node('div');text.append(node('h3','matra-analysis-title',title),node('p','text-secondary small mb-0',subtitle));header.append(text);
   const b=node('button','btn btn-sm btn-outline-secondary',bi('ذخیره تصویر','Save image'));b.type='button';header.append(b);card.append(header);
   const wrap=node('div','matra-analysis-plot'),canvas=node('canvas');canvas.setAttribute('role','img');canvas.setAttribute('aria-label',title);wrap.append(canvas);card.append(wrap);parent.append(card);
   const T=window.sasCharts.theme(),radial=['doughnut','pie','polarArea'].includes(type);
   const c=new Chart(canvas,{type,data:{labels,datasets},options:{responsive:true,maintainAspectRatio:false,animation:window.sasChartExtras.animation(550),interaction:{mode:radial?'nearest':'index',intersect:radial},plugins:{legend:{...window.sasChartExtras.legend(),display:datasets.length>1||radial},tooltip:window.sasChartExtras.tooltip()},...(radial?{}:{scales:{x:{grid:{display:false},ticks:{color:T.tick,maxTicksLimit:9}},y:{beginAtZero:true,ticks:{precision:0,color:T.tick},grid:{color:T.grid}}}}),...extra}});charts.push(c);
   b.onclick=()=>{const a=node('a');a.download='matra-chart.png';a.href=c.toBase64Image();a.click();};
   const details=node('details','matra-analysis-data');details.append(node('summary','small text-secondary',bi('جدول داده‌ها','Chart data')));const tw=node('div','table-responsive');const table=node('table','table table-sm mb-0'),head=node('tr');head.append(node('th','',bi('بازه','Period')));datasets.forEach(s=>head.append(node('th','',s.label||title)));table.append(head);labels.forEach((label,i)=>{const row=node('tr');row.append(node('td','',label));datasets.forEach(s=>row.append(node('td','',s.data[i]==null?'—':nf(s.data[i],1))));table.append(row);});tw.append(table);details.append(tw);card.append(details);
   return c;
 }
 function render(){
   const root=host();if(!root||!window.db?.data||!window.Chart)return;
   const role=root.dataset.role,p=dataFor(role);if(!p)return;
   charts.forEach(c=>c.destroy());charts=[];root.replaceChildren();
   const header=node('div','matra-analysis-head');const title=node('div');title.append(node('h2','h5 mb-1',bi('تحلیل فعالیت‌ها','Activity analytics')),node('p','small text-secondary mb-0',bi('زمان ثبت رویدادها؛ مقایسه تا روز مشابه ماه قبل و سال قبل. وضعیت فعلی مطالعه جداگانه محاسبه می‌شود.','Recorded event dates; comparisons through the same day of the previous month and year. Current study status is calculated separately.')));header.append(title);
   const select=node('select','form-select matra-analysis-period');select.setAttribute('aria-label',bi('بازه نمودار','Chart period'));[7,30,90,365].forEach(n=>{const o=node('option','',nf(n)+' '+bi('روز','days'));o.value=n;o.selected=n===span;select.append(o);});select.onchange=()=>{span=Number(select.value);render();};header.append(select);
   const group=node('select','form-select matra-analysis-period');group.setAttribute('aria-label',bi('گروه فعالیت','Activity group'));
   for(let i=0;i<p.streams.length;i+=4){const o=node('option','',p.streams.slice(i,i+4).map(s=>s.label).join(' / '));o.value=i/4;o.selected=seriesGroup===i/4;group.append(o);}
   if(p.streams.length>4){group.onchange=()=>{seriesGroup=Number(group.value);render();};header.append(group);}root.append(header);
   const kpis=node('div','matra-analysis-kpis');
   p.streams.forEach((s,i)=>{const box=node('div','matra-analysis-kpi tone-'+i%6);const mo=window.sasActivity.compare(s.dates),yr=window.sasActivity.compare(s.dates,new Date(),12);box.append(node('span','small',s.label+' · '+bi('ماه جاری','This month')),node('strong','matra-kpi-number',nf(mo.current)));
     for(const [v,label] of [[mo,bi('ماه قبل','vs last month')],[yr,bi('سال قبل','vs last year')]]){const line=node('div','matra-kpi-compare');const change=node('span',v.growth===null?'text-secondary':v.growth>0?'matra-positive':v.growth<0?'matra-negative':'text-secondary',v.growth===null?'—':(v.growth>0?'+':'')+nf(v.growth,1)+'%');change.title=bi('مقدار مبنا: ','Baseline: ')+nf(v.previous);line.append(change,node('small','text-secondary',label));box.append(line);}kpis.append(box);});
   root.append(kpis);const grid=node('div','matra-analysis-grid');root.append(grid);
   const ds=days(span),labels=ds.map(d=>window.i18n.formatDate(d));const featured=p.streams.slice(seriesGroup*4,seriesGroup*4+4);
   chart(grid,bi('روند روزانه فعالیت','Daily activity'),bi('تعداد رویدادها در هر روز','Events per day'),'line',labels,featured.map(s=>({label:s.label,data:daily(s,ds),borderColor:s.color,backgroundColor:s.color+'22',fill:true,tension:.32,pointRadius:1.5,pointHoverRadius:5,borderWidth:2})),{});
   const aggregate=node('section','matra-analysis-aggregate');const groupSelect=node('select','form-select matra-analysis-period');groupSelect.setAttribute('aria-label',bi('گروه‌بندی زمانی','Time grouping'));for(const [v,label] of [['week',bi('هفتگی','Weekly')],['month',bi('ماهانه','Monthly')],['year',bi('سالانه','Yearly')]]){const o=node('option','',label);o.value=v;o.selected=v===grouping;groupSelect.append(o);}groupSelect.onchange=()=>{grouping=groupSelect.value;render();};
   let buckets,labels2;const now=new Date();
   if(grouping==='week'){const d=new Date(now);d.setHours(0,0,0,0);d.setDate(d.getDate()-d.getDay());buckets=Array.from({length:12},(_,i)=>{const start=new Date(d);start.setDate(start.getDate()-(11-i)*7);const end=new Date(start);end.setDate(end.getDate()+7);return {start,end};});labels2=buckets.map(b=>window.i18n.formatDate(b.start));}
   else if(grouping==='month'){buckets=monthBuckets().map(start=>({start,end:new Date(start.getFullYear(),start.getMonth()+1,1)}));labels2=buckets.map(b=>b.start.toLocaleDateString(window.i18n.getLang()==='en'?'en-GB':'fa-IR-u-ca-gregory',{month:'short',year:'numeric'}));}
   else {buckets=Array.from({length:5},(_,i)=>({start:new Date(now.getFullYear()-4+i,0,1),end:new Date(now.getFullYear()-3+i,0,1)}));labels2=buckets.map(b=>nf(b.start.getFullYear()));}
   const aggChart=chart(grid,bi('مقایسه دوره‌ها','Period comparison'),bi('رویدادها بر اساس زمان ثبت؛ سال و ماه میلادی','Events by recorded date; Gregorian months and years'),'bar',labels2,featured.map(s=>({label:s.label,data:buckets.map(b=>s.dates.filter(x=>new Date(x)>=b.start&&new Date(x)<b.end).length),backgroundColor:s.color,borderRadius:5,maxBarThickness:30})));aggChart.canvas.closest('.matra-analysis-card').querySelector('.matra-analysis-head').append(groupSelect);
   const status=['Queued','Reading','Completed'],counts=status.map(s=>p.studies.filter(x=>x.status===s).length);chart(grid,bi('وضعیت مطالعه','Study status'),bi('فقط مطالعات معتبر و مجاز','Valid, authorized studies only'),'doughnut',status.map(s=>window.i18n.t('study.status.'+s,s)),[{label:bi('تعداد','Count'),data:counts,backgroundColor:[colors[3],colors[1],colors[4]],borderWidth:0,hoverOffset:6}],{cutout:'70%'});
   const scores=[1,2,3,4,5];chart(grid,bi('توزیع امتیازها','Score distribution'),bi('بازخوردهای دارای امتیاز','Feedback with a score'),'bar',scores.map(x=>nf(x)),[{label:bi('بازخورد','Feedback'),data:scores.map(x=>p.feedback.filter(f=>f.score===x).length),backgroundColor:[colors[2],colors[3],colors[5],colors[1],colors[4]],borderRadius:7,maxBarThickness:45}]);
   if(role!=='supervisor'){
     const ids=new Set(p.articles.map(a=>a.id)),categories=p.d.categories.map(c=>({name:window.sasCategoryLabel(c),count:p.d.articleCategories.filter(ac=>ac.categoryId===c.id&&ids.has(ac.articleId)).length})).filter(c=>c.count).sort((a,b)=>b.count-a.count);
     chart(grid,bi('مقالات در دسته‌ها','Articles by category'),bi('هر ارتباط مقاله و دسته شمرده می‌شود','Each article–category relation is counted'),'bar',categories.map(c=>c.name),[{label:bi('مقاله','Article'),data:categories.map(c=>c.count),backgroundColor:categories.map((_,i)=>colors[i%colors.length]),borderRadius:6}],{indexAxis:'y',scales:{x:{beginAtZero:true,ticks:{precision:0}},y:{grid:{display:false}}}});
   }
   const rate=node('section','matra-analysis-card matra-rate-card');rate.append(node('h3','matra-analysis-title',bi('شاخص‌های عملکرد','Performance indicators')));
   const gauge=node('div','matra-gauge');const ratio=p.studies.length?100*counts[2]/p.studies.length:null;gauge.style.setProperty('--gauge-angle',(ratio??0)*3.6+'deg');gauge.setAttribute('role','img');gauge.setAttribute('aria-label',bi('نرخ تکمیل مطالعه','Study completion rate')+': '+percent(counts[2],p.studies.length));const gaugeInner=node('div','matra-gauge-inner');gaugeInner.append(node('strong','',percent(counts[2],p.studies.length)),node('span','small text-secondary',bi('نرخ تکمیل','Completion')));gauge.append(gaugeInner);rate.append(gauge);
   const summaryStudies=role==='supervisor'?[...new Set(p.grants.filter(g=>g.canViewSummary).map(g=>g.userStudyId))]:p.studies.map(st=>st.id);
   const rows=[[bi('نرخ تکمیل مطالعه','Completion rate'),counts[2],p.studies.length],[bi('مطالعات مجاز دارای خلاصه','Authorized studies with summary'),summaryStudies.filter(id=>p.summaries.some(s=>s.userStudyId===id)).length,summaryStudies.length]];
   if(role==='admin')rows.push([bi('حساب‌های فعال','Active accounts'),p.reg.filter(u=>u.isActive).length,p.reg.length]);
   if(role==='supervisor')rows.push([bi('پوشش بررسی نسخه‌ها','Revision review coverage'),p.revisions.filter(r=>p.feedback.some(f=>f.summaryRevisionId===r.id)).length,p.revisions.length]);
   for(const [label,n,d] of rows){const line=node('div','matra-rate-row');const top=node('div','d-flex justify-content-between gap-2');top.append(node('span','',label),node('strong','',percent(n,d)));const track=node('div','matra-rate-track');const fill=node('span');fill.style.width=(d?100*n/d:0)+'%';track.append(fill);line.append(top,track,node('small','text-secondary',nf(n)+' / '+nf(d)));rate.append(line);}grid.append(rate);
   if(role==='researcher'){
     const mins=ds.map(d=>p.reading.filter(r=>r.day===dateKey(d)).reduce((a,r)=>a+r.seconds,0)/60);chart(grid,bi('زمان فعال مطالعه','Active reading time'),bi('دقیقه در هر روز؛ ثبت محلی، بدون زمان بارگذاری و وقفه','Minutes per day; local recording, excludes loading and idle time'),'bar',labels,[{label:bi('زمان مطالعه','Reading time'),matraUnit:bi('دقیقه','min'),data:mins.map(v=>Math.round(v*10)/10),backgroundColor:colors[1],borderRadius:6}]);
     const byArticle=new Map();p.reading.forEach(r=>byArticle.set(r.articleId,(byArticle.get(r.articleId)||0)+r.seconds));const top=[...byArticle].sort((a,b)=>b[1]-a[1]).slice(0,8);const sec=node('section','matra-analysis-card');sec.append(node('h3','matra-analysis-title',bi('زمان مطالعه هر مقاله','Reading time by article')));if(!top.length)sec.append(node('p','text-secondary',bi('پس از مطالعه PDF، زمان اینجا نمایش داده می‌شود.','Reading time appears here after using the PDF reader.')));top.forEach(([id,seconds])=>{const row=node('div','matra-reading-row');const a=p.d.articles.find(a=>a.id===id);row.append(node('span','',a?.title||bi('مقاله','Article')),node('strong','',nf(seconds/60,1)+' '+bi('دقیقه','min')));sec.append(row);});grid.append(sec);
     const sessionCard=node('section','matra-analysis-card');sessionCard.append(node('h3','matra-analysis-title',bi('جلسه‌های مطالعه','Reading sessions')));const recent=window.sasActivity.sessions().filter(r=>r.userId===window.db.getCurrentUserId()).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0,12);if(!recent.length)sessionCard.append(node('p','text-secondary',bi('هنوز جلسه‌ای ثبت نشده است.','No reading sessions recorded.')));for(const row of recent){const line=node('div','matra-reading-row');const title=p.d.articles.find(a=>a.id===row.articleId)?.title||bi('مقاله','Article');const label=node('div');label.append(node('span','',title),node('small','d-block text-secondary',window.i18n.formatDateTime(row.recordedAt)));line.append(label,node('strong','',nf(row.seconds/60,1)+' '+bi('دقیقه','min')));sessionCard.append(line);}grid.append(sessionCard);
   }
   const events=node('section','matra-analysis-card matra-activity-calendar');events.append(node('h3','matra-analysis-title',bi('تقویم فعالیت روزانه','Daily activity calendar')),node('p','small text-secondary',bi('تعداد رویدادهای ثبت‌شده در ۹۰ روز اخیر','Recorded audit events in the last 90 days')));const heat=node('div','matra-heatmap');const countsByDay=new Map();p.events.forEach(e=>{const k=dateKey(e.timestamp);countsByDay.set(k,(countsByDay.get(k)||0)+1);});days(90).forEach(d=>{const k=dateKey(d),count=countsByDay.get(k)||0,cell=node('span','matra-heat-cell level-'+Math.min(4,count));cell.title=window.i18n.formatDate(d)+' · '+nf(count);cell.setAttribute('aria-label',cell.title);cell.tabIndex=0;heat.append(cell);});events.append(heat,node('small','text-secondary',bi('کم ← زیاد','Less → More')));
   const dailyAudit=node('details','matra-analysis-data');dailyAudit.append(node('summary','small',bi('جزئیات فعالیت‌های روزانه','Daily activity details')));const list=node('div','matra-audit-days');for(const date of days(span).reverse()){const k=dateKey(date),record=p.events.filter(e=>dateKey(e.timestamp)===k);if(!record.length)continue;const row=node('div','matra-reading-row');row.append(node('span','',window.i18n.formatDate(date)),node('strong','',nf(record.length)+' '+bi('رویداد','events')));list.append(row);}if(!list.children.length)list.append(node('p','text-secondary',bi('فعالیتی در این بازه ثبت نشده است.','No events recorded during this period.')));dailyAudit.append(list);events.append(dailyAudit);root.append(events);
 }
 document.addEventListener('DOMContentLoaded',async()=>{if(!host())return;try{await window.db.init();render();window.sasCharts.onChange(render);}catch(e){console.error('Analytics failed',e);host().textContent=bi('تحلیل فعالیت بارگذاری نشد.','Activity analytics could not load.');}});
})();
