'use strict';
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {Script} = require('node:vm');

// Apply to locked deploy 6b20113bcec25c0ef05dfee8 before the other member edits.
// Preserve the installed statement, trial, private-link and gateway handlers.
const inputs = {
  'member/onboarding/onboarding.js': '2742167e87d92f736b5950edb2d9fd56305e1b40e77bc0478a8869135213448a',
  'pay/payment.js': 'c1337f043bb6dedf027e59f51a7e8c7752f2e12eb15632c9108418ba73db79bf',
  'pay/index.html': '36d1ffecc5fe972c46ab5e38f49027f29080ff09b598bdb9d4dd572ebb159f10',
};

function applyEnrollmentPricing(file, locked) {
  if (!Object.hasOwn(inputs, file) || createHash('sha256').update(locked).digest('hex') !== inputs[file]) {
    throw Error('Review changed enrollment pricing input ' + file);
  }
  const source = readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  function section(text, start, end) {
    const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
    if (a < 0 || a !== text.lastIndexOf(start) || b <= a) throw Error('Review pricing section ' + start);
    return text.slice(a, b);
  }
  function splice(start, end, sourceStart = start) {
    const after = section(source, sourceStart, end);
    locked = locked.replace(section(locked, start, end), () => after);
  }
  if (file === 'pay/index.html') {
    splice('/pay/payment.js?v=', '"');
  } else if (file === 'pay/payment.js') {
    splice(' const billingInterval=', ' const monthlyEnrollment=');
    splice("  agreement.href=", '\n');
    splice('  const values=', "  $('payment-totals').replaceChildren()");
    splice("  $('payment-recurring').textContent=enrollmentMonthly?", '  renderEnrollmentTerms(r,enrollmentMonthly,due,prepaid);');
    splice("  if(!$('recurring-consent').checked)throw Error(", '\n');
  } else {
    splice('  function renderEnrollment(', 'enrollment, fullAccess,', '  // The legacy context calls');
    splice('    }else if(enrollment.amount_cents!=null', '\n    }', '    }else if(Number.isSafeInteger(enrollment.amount_cents)');
    splice("      card.append(node('h3','Payment Required'),", '\n    }', '      showPaymentAction(card,enrollment);');
  }
  if (file.endsWith('.js')) new Script(locked, {filename:file});
  return locked;
}

module.exports = {applyEnrollmentPricing};
