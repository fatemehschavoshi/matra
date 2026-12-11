// FR-11 / FR-12: display translations only, never mutate stored category names.
(function(){const pairs=Object.entries({"هوش مصنوعی":"Artificial Intelligence","پزشکی":"Medicine","آموزش":"Education","دسته قدیمی":"Legacy Category","علوم داده":"Data Science","مهندسی نرم‌افزار":"Software Engineering","روش تحقیق":"Research Methodology","علوم محیطی":"Environmental Science","روان‌شناسی":"Psychology","انرژی":"Energy"});
window.sasCategoryLabel=function(c){if(!c)return '';const p=pairs.find(p=>p.includes(c.name));return p?p[window.i18n.getLang()==='en'?1:0]:c.name;};
window.sasCategorySearch=function(c){const p=pairs.find(p=>p.includes(c.name));return p?p.join(' '):c.name;};})();
