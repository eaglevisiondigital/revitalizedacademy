const assert = require('node:assert/strict');
const {test} = require('node:test');

const transport = import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
const sale = {operation:'sale', transactionId:'1234', processorId:'ccprocessora', currency:'CAD',
  order:'invoice-order', original:null, amount:'3.01'};
const action = (kind, amount = sale.amount, success = '1', code = '100') =>
  `<action><action_type>${kind}</action_type><amount>${amount}</amount>
    <success>${success}</success><response_code>${code}</response_code></action>`;
function xml({processor = sale.processorId, condition = 'pendingsettlement', actions = action('sale'), extra = ''} = {}) {
  return `<nm_response><transaction><transaction_id>1234</transaction_id><order_id>invoice-order</order_id>
    <currency>CAD</currency><condition>${condition}</condition>
    ${processor ? '<processor_id>' + processor + '</processor_id>' : ''}${actions}${extra}
  </transaction></nm_response>`;
}

test('pinned CAD sale accepts only the commissioned CAD route, by alias or numeric ID', async () => {
  const {queryCondition} = await transport;
  for (const processorId of ['ccprocessora', '8548094']) {
    const expected = {...sale, processorId};
    for (const processor of ['8548094', 'ccprocessora']) {
      assert.equal(queryCondition(xml({processor}), expected), 'pendingsettlement');
      assert.equal(queryCondition(xml({processor, condition:'complete'}), expected), 'complete');
      assert.equal(queryCondition(xml({processor, condition:'complete', extra:action('settle')}), expected), 'complete');
    }
    for (const processor of ['', 'other', 'ccprocessorb', '8548095']) {
      assert.equal(queryCondition(xml({processor}), expected), null);
      assert.equal(queryCondition(xml({processor}), {...sale, processorId:processor}), null);
    }
  }
  // Existing unpinned sandbox reports need not supply a processor.
  assert.equal(queryCondition(xml({processor:''}), {...sale, processorId:undefined}), 'pendingsettlement');
});

test('pinned CAD sale requires one successful original and rejects reversals or unrelated actions', async () => {
  const {queryCondition} = await transport;
  for (const change of [{order:'another'}, {transactionId:'4321'}, {amount:'3.02'}, {currency:'USD'},
    {original:'1234'}, {order:null}, {amount:null}]) {
    assert.equal(queryCondition(xml(), {...sale, ...change}), null);
  }
  assert.equal(queryCondition(xml().replace('1234','0000'), {...sale, transactionId:'0000'}), null);
  assert.equal(queryCondition(xml().replace('3.01','0.00'), {...sale, amount:'0.00'}), null);
  for (const actions of ['', action('auth'), action('sale','3.00'), action('sale','3.01','0'),
    action('sale','3.01','1','200'), action('sale')+action('sale'), action('sale')+action('auth'),
    action('sale')+action('refund'), action('sale')+action('void'), action('sale')+action('refund','3.01','0'),
    action('sale')+action('void','3.01','0'), action('sale')+action('settle','1.00'),
    action('sale')+action('settle','3.01','0'), action('sale')+action('settle','3.01','1','300'),
    action('sale')+action('settle')+action('settle')]) {
    assert.equal(queryCondition(xml({actions,condition:'complete'}), sale), null, actions);
  }
  assert.equal(queryCondition(xml({extra:action('settle')}), sale), null);
  assert.equal(queryCondition(xml({extra:'<original_transaction_id>4321</original_transaction_id>'}), sale), null);
  assert.equal(queryCondition(xml({condition:'pendingcapture'}), sale), null);
});

test('pinned CAD sale rejects duplicate, misplaced and conflicting XML evidence', async () => {
  const {queryCondition} = await transport;
  for (const extra of ['<processor_id>8548094</processor_id>', '<other><processor_id>8548095</processor_id></other>',
    '<transaction_id>1234</transaction_id>', '<order_id>another</order_id>', '<other>'+action('void')+'</other>',
    '<error_response>unavailable</error_response>', '</transaction><transaction>']) {
    assert.throws(() => queryCondition(xml({extra}), sale), /Ambiguous/);
  }
  assert.throws(() => queryCondition(xml().replace('<transaction>', '<transaction processor_id="8548095">'), sale), /Ambiguous/);
  assert.throws(() => queryCondition(xml().replace('</action>', '<success>1</success></action>'), sale), /Ambiguous/);
});
