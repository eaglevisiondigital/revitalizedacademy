import { decimal } from '../../netlify/functions/_shared/payment-domain.mjs';

export function foundationDocument(invoice, kind) {
  const receipt = kind === 'receipt';
  if (!receipt && kind !== 'invoice') throw new Error('Unknown document kind');
  const number = receipt ? invoice.receipt_number : invoice.number;
  if (number == null) throw new Error('Document has not been issued');
  const label = receipt ? 'Receipt' : 'Invoice';
  const documentNumber = (receipt ? 'RVA-R-' : 'RVA-I-') + String(number).padStart(6, '0');
  const date = new Date(receipt ? invoice.paid_at : invoice.issued_at).toISOString().slice(0, 10);
  const lines = [
    'ReVitalized Academy',
    'SYNTHETIC PREVIEW',
    label + ' ' + documentNumber,
    'Date: ' + date,
    'Bill to: ' + invoice.recipient,
    'Holistic Foundations - 3-Month Commitment',
    'Market: ' + invoice.country + ' / ' + invoice.region,
    (receipt ? 'Amount paid: ' : 'Invoice total: ') + invoice.currency + ' ' + decimal(invoice.amount_cents),
  ];
  if (receipt) lines.push('Invoice: RVA-I-' + String(invoice.number).padStart(6, '0'));

  // All document fields are fixed ASCII or validated by the database.
  const escape = line => line.replace(/[\\()]/g, '\\$&');
  const stream = 'BT /F1 13 Tf 50 730 Td 24 TL\n' +
    lines.map(line => '(' + escape(line) + ') Tj T*').join('\n') + '\nET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + 'endstream',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
    return String(offset).padStart(10, '0') + ' 00000 n ';
  });
  const xref = Buffer.byteLength(pdf);
  pdf += 'xref\n0 6\n0000000000 65535 f \n' + offsets.join('\n') +
    '\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return { documentNumber, label, content: Buffer.from(pdf) };
}
