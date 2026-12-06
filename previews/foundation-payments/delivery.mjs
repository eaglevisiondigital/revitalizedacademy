import { foundationDocument } from './documents.mjs';

// Supply a connected preview client and a synthetic Resend-compatible adapter.
export async function deliverNext(client, resend) {
  await client.query('begin');
  try {
    const { rows: [job] } = await client.query(`
      select d.kind, i.* from foundation_preview.delivery d
      join foundation_preview.invoice i on i.id = d.invoice_id
      where d.sent_at is null
      order by i.number, d.kind
      limit 1 for update of d skip locked
    `);
    if (job) {
      const { documentNumber, label, content } = foundationDocument(job, job.kind);
      const result = await resend.emails.send({
        from: 'RVA Preview <billing@example.invalid>',
        to: [job.recipient],
        subject: 'RVA synthetic preview ' + documentNumber,
        text: 'Attached is your synthetic preview ' + label.toLowerCase() + '.',
        attachments: [{ filename: documentNumber + '.pdf', content: btoa(String.fromCharCode(...content)) }],
      }, { idempotencyKey: 'rva-foundation-preview/' + documentNumber });
      if (result?.error || !result?.data?.id) throw new Error('Synthetic delivery failed');
      await client.query(`
        update foundation_preview.delivery set sent_at = now()
        where invoice_id = $1 and kind = $2
      `, [job.id, job.kind]);
    }
    await client.query('commit');
    return Boolean(job);
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

export function syntheticResend() {
  const messages = new Map();
  return {
    messages,
    emails: {
      async send(message, { idempotencyKey }) {
        if (!message.to.every(address => address.endsWith('@example.invalid'))) {
          throw new Error('A synthetic recipient is required');
        }
        const previous = messages.get(idempotencyKey);
        if (previous && JSON.stringify(previous) !== JSON.stringify(message)) {
          throw new Error('Delivery idempotency conflict');
        }
        messages.set(idempotencyKey, message);
        return { data: { id: idempotencyKey } };
      },
    },
  };
}
