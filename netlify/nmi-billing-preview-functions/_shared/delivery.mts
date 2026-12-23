import {isTestBillingMail} from '../../functions/_shared/billing-mail.mjs';
import {hash} from '../../functions/_shared/payment-domain.mjs';

// The TEST fixture and its confirmed Auth identity are pinned in the #350
// migration. Its notification mailbox is independently approved for delivery.
const payerHash = '71cf57f8d6ea88433e75e0bc677de92ca8e312b3130fcf559737bd9e19e0e7c0';
const mailboxHash = '369b727e15aa10e94fa4dc082f5b37b9f783b0e905b40074690d5189fd9f6b00';

export const isFixturePayer = (value: string) => hash(value) === payerHash;

// The enrolled payer must be the one independently approved proof mailbox.
// Never infer approval from a request field or alter the delivery allowlist.
export function enrollmentProofMailbox(recipients: string | undefined) {
  if (!recipients) return undefined;
  const matches = recipients.split(',').map(value => address(value.trim()))
    .filter(value => hash(value) === mailboxHash);
  return matches.length === 1 ? matches[0] : undefined;
}

function invalid(): never {
  throw Error('Invalid TEST billing delivery');
}

function address(value: unknown) {
  if (typeof value !== 'string' || !/^[^\s@,;<>*"\\]+@[^\s@,;<>*"\\]+\.[^\s@,;<>*"\\]+$/.test(value)) invalid();
  return value.toLowerCase();
}

export function billingDelivery(payer: string, destination: string, recipients: string[], transport: typeof fetch): typeof fetch {
  const from = address(payer);
  const mailbox = address(destination);
  const approved = new Set(recipients.map(address));
  if (approved.has(from) || !approved.has(mailbox)) invalid();
  function resolve(value: unknown) {
    const email = address(value);
    const target = email === from ? mailbox : email;
    if (!approved.has(target)) invalid();
    return target;
  }

  // Only rewrite outgoing delivery fields. Leave all database requests,
  // payment references, gateway evidence and signed webhook bodies intact.
  return async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin === 'https://api.resend.com') {
      if (url.href !== 'https://api.resend.com/emails' || options?.method !== 'POST' ||
          typeof options.body !== 'string') invalid();
      const message = JSON.parse(options.body);
      if (!isTestBillingMail(message) || !Array.isArray(message?.to) || message.to.length !== 1 ||
          Object.keys(message).some(k => !['from', 'to', 'subject', 'html', 'text'].includes(k))) invalid();
      message.to = [resolve(message.to[0])];
      return transport(input, {...options, body: JSON.stringify(message)});
    }
    if (url.origin === 'https://sandbox.nmi.com' && url.pathname === '/api/transact.php') {
      if (url.search || options?.method !== 'POST' || !(options.body instanceof URLSearchParams)) invalid();
      const fields = new URLSearchParams(options.body);
      if ([...fields.keys()].some(key => key.toLowerCase() === 'email' && key !== 'email')) invalid();
      if (fields.has('email')) {
        if (fields.getAll('email').length !== 1) invalid();
        fields.set('email', resolve(fields.get('email')));
        return transport(input, {...options, body: fields});
      }
    }
    return transport(input, options);
  };
}

// Called only after the preview, site, sandbox merchant and project checks.
export function acceptanceDelivery(value: string | undefined, recipients: string[]) {
  const approved = recipients.map(address);
  const destination = approved.find(email => hash(email) === mailboxHash);
  if (!value && !destination && !approved.some(email => hash(email) === payerHash)) {
    return {payers: recipients, transport: fetch};
  }
  const payer = address(value?.trim());
  if (hash(payer) !== payerHash || !destination) invalid();
  // SQL checks eligibility against the stored payer. The new mailbox alone
  // never grants a different user access to the enrollment or its payments.
  return {
    payers: approved.map(email => email === destination ? payer : email),
    transport: billingDelivery(payer, destination, approved, fetch),
  };
}
