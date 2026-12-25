/* Builds a real .xlsx file from plain rows, with no outside library. */
const encoder = new TextEncoder();
const xml = (v) => String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1)); }
  return ~crc >>> 0;
}

function zip(files) {
  const parts = [], index = [];
  let offset = 0, indexSize = 0;
  for (const [name, text] of files) {
    const path = encoder.encode(name), data = encoder.encode(text), crc = crc32(data);
    const header = (central) => {
      const v = new DataView(new ArrayBuffer(central ? 46 : 30)), at = central ? 2 : 0;
      v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
      if (central) v.setUint16(4, 20, true);
      v.setUint16(4 + at, 20, true); v.setUint16(6 + at, 0x0800, true); v.setUint16(12 + at, 0x21, true);
      v.setUint32(14 + at, crc, true); v.setUint32(18 + at, data.length, true); v.setUint32(22 + at, data.length, true); v.setUint16(26 + at, path.length, true);
      if (central) v.setUint32(42, offset, true);
      return new Uint8Array(v.buffer);
    };
    index.push(header(true), path); indexSize += 46 + path.length;
    parts.push(header(false), path, data); offset += 30 + path.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, indexSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...index, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const cell = (v) => v === null || v === undefined || v === '' ? '<c/>'
  : typeof v === 'number' ? `<c><v>${v}</v></c>` : `<c t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
const row = (cells) => `<row>${cells.map(cell).join('')}</row>`;

/* sheets: [{ name, columns: [titles], rows: [[values]] }] */
export function workbook(sheets) {
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pack = 'http://schemas.openxmlformats.org/package/2006';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${HEAD}<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${pack}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, `${HEAD}<worksheet xmlns="${ns}"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><cols><col min="1" max="${s.columns.length}" width="20" customWidth="1"/></cols><sheetData>${row(s.columns)}${s.rows.map(row).join('')}</sheetData></worksheet>`])
  ]);
}

const KIND = { receipt: 'תקבול מלקוח', payment: 'תשלום לבעל מקצוע', expense: 'הוצאה' };
const num = (v) => v === null ? null : +v;

/* The id columns are kept so that the data can be restored exactly. */
export function backupSheets({ projects, transactions, payouts, additions }) {
  const project = new Map(projects.map((p) => [p.id, p.name])), payment = new Map(transactions.map((t) => [t.id, t]));
  return [
    { name: 'פרויקטים', columns: ['פרויקט', 'לקוח', 'טלפון', 'עלות ללקוח', 'תקציב לתשלומים', 'תקציב לקניות', 'הסתיים', 'נוצר', 'מזהה'],
      rows: projects.map((p) => [p.name, p.client_name, p.client_phone, num(p.price), num(p.budget_payments), num(p.budget_purchases), p.completed_at, p.created_at, p.id]) },
    { name: 'תנועות', columns: ['פרויקט', 'סוג', 'שם', 'תחום', 'סכום ללא מע"מ', 'תאריך', 'הערה', 'נוצר', 'מזהה', 'מזהה פרויקט'],
      rows: transactions.map((t) => [project.get(t.project_id), KIND[t.kind], t.party, t.trade, num(t.amount), t.occurred_on, t.note, t.created_at, t.id, t.project_id]) },
    { name: 'העברות', columns: ['פרויקט', 'בעל מקצוע', 'הועבר', 'תאריך', 'נוצר', 'מזהה', 'מזהה תשלום'],
      rows: payouts.map((x) => { const t = payment.get(x.transaction_id); return [project.get(t?.project_id), t?.party, num(x.amount), x.paid_on, x.created_at, x.id, x.transaction_id]; }) },
    { name: 'תוספות', columns: ['פרויקט', 'תיאור', 'כמות', 'מחיר ליחידה', 'סה״כ', 'אושרה', 'נוצר', 'מזהה', 'מזהה פרויקט'],
      rows: additions.map((a) => [project.get(a.project_id), a.description, num(a.quantity), num(a.unit_price), num(a.amount), a.approved_at, a.created_at, a.id, a.project_id]) }
  ];
}
