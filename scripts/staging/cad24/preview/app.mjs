import {labels,review} from './review.mjs';
const byId=id=>document.getElementById(id);
const ids=Object.keys(labels), buttons=[];
let current=0;
function show(index,scroll=false){
  if(!Number.isInteger(index)||index<0||index>=ids.length)return;
  current=index;
  const id=ids[index], calendar=['R27','R28','R29'].includes(id);
  const record=review(id,byId('anchor').value);
  byId('title').textContent=labels[id];
  byId('code').textContent=id;
  byId('kind').textContent=record?.kind??'Calendar';
  byId('dates').hidden=!calendar;
  byId('summary').textContent=record?.summary??'Enter a valid first due date.';
  byId('details').replaceChildren(...(record?.lines??[]).map(t=>{
    const line=document.createElement('li');line.textContent=t;return line;
  }));
  byId('open').textContent=record?.open??'No draft dates calculated.';
  byId('back').disabled=index===0;
  byId('next').disabled=index===ids.length-1;
  byId('counter').textContent=(index+1)+' / '+ids.length;
  buttons.forEach((b,n)=>b.setAttribute('aria-current',n===index?'true':'false'));
  if(scroll)buttons[current].scrollIntoView({block:'nearest',inline:'nearest'});
}
for(const [index,id] of ids.entries()){
  const b=document.createElement('button'),code=document.createElement('span');
  b.type='button';code.textContent=id;b.append(code,' ',labels[id]);
  b.addEventListener('click',()=>show(index));buttons.push(b);byId('items').append(b);
}
byId('back').addEventListener('click',()=>show(current-1,true));
byId('next').addEventListener('click',()=>show(current+1,true));
byId('anchor').addEventListener('input',()=>show(current));
show(0);
