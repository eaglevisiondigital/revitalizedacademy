'use strict';

// Runs with the composed, read-only test queue in tests/founder-queue.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');

module.exports = function chartTests(portal,labels) {
  test('MK11 arcs keep each assessment number, score and link on its own Driver',async t=>{
    const values=[94,49,50,79,80,100,1,2,3,4,5,6,0];
    const {w,doc,calls,open}=await portal(t,{values});
    await open();
    const chart=doc.querySelector('[data-v4-radial]');
    assert.doesNotMatch(chart.parentNode.textContent,/Wise Budgeting is a separate planning score/i);
    assert.equal(chart.querySelector('[data-v4-overall]').textContent,'94');
    const groups=[...chart.querySelectorAll('.v4-group')];
    const arcs=[...chart.querySelectorAll('[data-v4-quadrant]')];
    assert.equal(groups.length,4);
    assert.equal(arcs.length,4);
    const expected=[
      ['Energized','Cellular Hydration',[1,2,3]],
      ['Refined','Cellular Detoxification',[7,8,9]],
      ['Athletic','Cellular Nourishment',[4,5,6]],
      ['Organized','Cellular Regeneration',[10,11,12]]
    ];
    const colors=new Set();
    for(const [i,[name,principle,numbers]] of expected.entries()) {
      const arc=arcs[i];
      assert.equal(arc.querySelector('text').textContent,name);
      colors.add(arc.querySelector('path').getAttribute('fill'));
      assert.equal(groups[i].getAttribute('aria-label'),name+', '+principle);
      const segments=[...arc.querySelectorAll('[data-v4-segment]')];
      const buttons=[...groups[i].querySelectorAll('button[data-v4-score]')];
      assert.equal(segments.length,3);
      assert.equal(buttons.length,3);
      for(const [j,num] of numbers.entries()) {
        const button=buttons[j],segment=segments[j],key=button.dataset.v4Score;
        const card=doc.querySelector('[data-v4-driver="'+key+'"]');
        const label=labels[num-1],value=values[num],id=String(num).padStart(2,'0');
        const range=value<50?'low':value<80?'mid':'high';
        assert.equal(segment.dataset.v4Segment,key);
        assert.equal(segment.dataset.v4Range,range);
        assert.equal(button.dataset.v4Range,range);
        assert.equal(segment.querySelector('text').textContent,id);
        assert.equal(button.querySelector('.v4-index').textContent,id);
        assert.equal(button.querySelector('strong').textContent,String(value));
        assert.equal(card.querySelector('summary span').textContent,label);
        assert.equal(card.querySelector('[data-v4-driver-score]').textContent,String(value));
        assert.equal(button.getAttribute('aria-label'),id+' '+label+', '+value+' out of 100. Open Driver');
        button.focus();
        assert(segment.classList.contains('v4-highlight'));
        segment.dispatchEvent(new w.MouseEvent('click'));
        assert.equal(doc.querySelector('[data-v4-panel="drivers"]').hidden,false);
        assert.equal(doc.activeElement,card.querySelector('summary'));
        assert(card.open);
        doc.querySelector('[data-v4-tab="overview"]').click();
      }
    }
    assert.equal(colors.size,4);
    assert.deepEqual(calls.map(c=>c.p_action),['authorize','list','read']);
  });

  test('Wise Budgeting uses the same low to high scale, with a red marker even at zero',async t=>{
    for(const [value,color] of [[0,'#be1935'],[49,'#be1935'],[50,'#efb029'],[80,'#047856']]){
      const values=[];
      values[12]=value;
      const {w,doc,open}=await portal(t,{values});
      await open();
      const chart=doc.querySelector('[data-v4-radial]');
      const segment=chart.querySelector('[data-v4-segment="wise_budgeting"]');
      assert(segment.querySelector('circle.v4-fill'));
      assert.equal(!!segment.querySelector('path.v4-fill'),value>0);
      const button=chart.querySelector('[data-v4-score="wise_budgeting"]');
      for(const el of [segment,button])assert.equal(w.getComputedStyle(el).getPropertyValue('--bar').trim(),color);
      assert.equal(button.querySelector('strong').textContent,String(value));
      assert.deepEqual([...chart.querySelectorAll('.v4-scale span')].map(el=>el.textContent),['Low 0–49','Mid 50–79','High 80–100']);
    }
  });
};
