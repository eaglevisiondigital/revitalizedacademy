// MK11 display order. Keep all scoring, answers and calculations keyed to
// their original names. Chart numbers show clockwise positions only.
const matrixGroups = [
  {name:'Cellular Hydration', focus:'Energized', color:'#fff598', keys:['cellular_hydration','systemic_detoxification','electrobiology_rhythms']},
  {name:'Cellular Detoxification', focus:'Refined', color:'#f6b4b8', keys:['gastrointestinal_renovation','hormone_balancing','neural_repatterning']},
  {name:'Cellular Nourishment', focus:'Athletic', color:'#a7e4f6', keys:['the_living_diet','functional_training','holistic_recovery']},
  {name:'Cellular Regeneration', focus:'Organized', color:'#d9bce2', keys:['momentum_regimens','mentality_realignment','wise_budgeting']},
];
// Continuous display scale, independent of the Matrix colors and never used
// for clinical thresholds, scoring, priorities or approval.
function scoreColor(value) {
  const stops = [[189,31,52],[225,80,38],[207,151,24],[70,143,80],[2,94,71]];
  const i = Math.min(3,Math.floor(value/25));
  return 'rgb('+stops[i].map((channel,c) =>
    Math.round(channel + (stops[i+1][c]-channel) * (value/25-i))).join(',')+')';
}
function matrixChart(host,scores,openCard) {
  const chart = n('div',undefined,'v4-chart');
  chart.dataset.v4Radial = '';
  const figure = n('div'), wheel = n('div',undefined,'v4-wheel');
  const list = n('div',undefined,'v4-scores');
  function svg(tag,attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    return el;
  }
  const graphic = svg('svg',{viewBox:'-210 -210 420 420','aria-hidden':'true',focusable:'false'});
  const point = (angle,r) => [Math.sin(angle)*r,-Math.cos(angle)*r].join(',');
  function segment(a,b,inner,outer,fill) {
    return svg('path',{d:'M'+point(a,inner)+' L'+point(a,outer)+' A'+outer+' '+outer+
      ' 0 0 1 '+point(b,outer)+' L'+point(b,inner)+' A'+inner+' '+inner+' 0 0 0 '+point(a,inner)+' Z',fill});
  }
  const center = n('div',undefined,'v4-center'), total = n('strong',scores[labels.overall]);
  total.dataset.v4Overall = '';
  center.append(n('span','Overall health'),total,n('span','out of 100'));
  wheel.append(graphic,center);
  matrixGroups.forEach(({name,color,focus,keys},index) => {
    const origin = index*Math.PI/2;
    const arc = Math.PI/4-.022;
    graphic.append(segment(origin-arc,origin+arc,174,207,color));
    const reverse = index === 2;
    const direction = reverse ? -1 : 1;
    const r = reverse ? 196 : 185;
    const path = svg('path',{id:'mk11-'+index,fill:'none',d:'M'+point(origin-direction*arc,r)+
      ' A'+r+' '+r+' 0 0 '+(reverse?'0':'1')+' '+point(origin+direction*arc,r)});
    const title = svg('text',{fill:'#17372a','font-size':17,'font-weight':700,'text-anchor':'middle'});
    const text = svg('textPath',{href:'#'+path.id,startOffset:'50%'});
    text.textContent = name;
    title.append(text);
    graphic.append(path,title);
    const group = n('section');
    group.dataset.v4Principle = name;
    const heading = n('h4',(index+1)+' · '+name);
    heading.style.backgroundColor = color;
    heading.append(n('span',focus));
    group.append(heading);
    list.append(group);
    keys.forEach((key,i) => {
      const label = labels[key], value = scores[label], id = String(index*3+i+1).padStart(2,'0');
      const angle = origin + (i-1)*Math.PI/6, a = angle-.246, b = angle+.246;
      const part = svg('g',{'data-v4-segment':key});
      const fill = scoreColor(value);
      part.append(segment(a,b,77,144,'#e9efeb'));
      if (value) part.append(segment(a,b,77,77+.67*value,fill));
      const number = svg('text',{x:Math.sin(angle)*158,y:-Math.cos(angle)*158+5,
        'text-anchor':'middle',fill:'#154734','font-size':16});
      number.textContent = id;
      part.append(number);
      graphic.append(part);
      const item = button('',()=>openCard(key));
      item.dataset.v4Score = key;
      item.setAttribute('aria-label',label+', '+value+' out of 100. Open Driver');
      const badge = n('strong',value);
      badge.style.borderColor = fill;
      if (value < 26) badge.style.color = '#a01d2d';
      item.append(n('span',id,'v4-index'), n('span',label), badge);
      const highlight = on => {
        part.classList.toggle('v4-highlight',on);
        item.classList.toggle('v4-highlight',on);
      };
      item.onfocus = part.onmouseenter = item.onmouseenter = () => highlight(true);
      item.onblur = part.onmouseleave = item.onmouseleave = () => highlight(false);
      part.onclick = () => item.click();
      group.append(item);
    });
  });
  const scale = n('div',undefined,'v4-scale');
  scale.append(n('span','Low · 0'),n('span','50'),n('span','100 · High'));
  figure.append(wheel,scale);
  chart.append(figure,list);
  host.append(n('h3','Scores by Driver'),n('p','Choose a Driver to read its section. Scores run from 0 to 100.'),chart);
}

// Current reports contain the submitted answers twice. The Overview already
// uses disclosures. Show the copy on the Driver card only on request too.
function driverBody(card,lines) {
  const at = lines.findIndex(line => /^Your answers\s*$/i.test(line.trim()));
  if (at < 0) return savedParagraphs(card,lines,'h4');
  savedParagraphs(card,lines.slice(0,at),'h4');
  const answers = n('details',undefined,'v4-answers');
  answers.dataset.v4Answers = card.dataset.v4Driver;
  answers.append(n('summary','Source answers'),n('h4','Your answers'));
  for (const line of lines.slice(at+1)) if (line.trim()) answers.append(n('p',line.trim()));
  card.append(answers);
}
function attachLegacyAnswers(card,key,answers) {
  if (card.querySelector('[data-v4-answers]')) return;
  const details = n('details',undefined,'v4-answers');
  details.dataset.v4Answers = key;
  details.append(n('summary','Source answers'));
  for (const line of answers) if (line.trim()) details.append(n('p',line.trim()));
  card.append(details);
}
