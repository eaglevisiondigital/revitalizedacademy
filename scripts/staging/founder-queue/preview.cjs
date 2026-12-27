'use strict';
// Attach the TEST-only controls to the existing version editor. The production
// composer never imports these files. Stop on an ambiguous or missing hook.
const fs = require('node:fs');
const path = require('node:path');
module.exports = function preview(adapter) {
  function read(name) { return fs.readFileSync(path.join(__dirname, name), 'utf8'); }
  function replace(anchor, text) {
    const parts = adapter.split(anchor);
    if (parts.length !== 2) throw Error('Check the TEST Founder hook: '+anchor);
    adapter = parts.join(text);
  }
  replace('function savedField(form,f) {',
    "function savedField(form,f) {\n  if(f.path[0]==='body')return editBody(form,f);");
  replace('function validTextChanges(c,controls,form) {',
    "function validTextChanges(c,controls,form) {\n  if(controls.some(x=>x.input.valid && !x.input.valid()))return false;");
  replace(/function savedRadial\(host,scores,openCard\) \{[\s\S]+?\n\}\nfunction savedDriverCards\(/,
    read('chart.js')+'\nfunction savedDriverCards(');
  replace('savedRadial(panels.overview,','matrixChart(panels.overview,');
  replace('for(const key of savedDrivers) {','for(const key of matrixGroups.flatMap(group=>group.keys)) {');
  replace("card.append(button('View source answers'", "attachLegacyAnswers(card,key,answers);card.append(button('View source answers'");
  replace("savedParagraphs(card,cards.get(key),'h4')", "driverBody(card,cards.get(key))");
  replace("['Scores','[data-numeric-editor] h2']", "['Edit text','[data-v4-edit] h2'],['Scores','[data-numeric-editor] h2']");
  replace("root.append(style);", "root.append(style,n('style',matrixPreviewStyles));");
  return adapter+'\n'+read('edit.js')+'\nconst matrixPreviewStyles='+JSON.stringify(read('preview.css'))+
    ';\n'+read('chart-example.js');
};
