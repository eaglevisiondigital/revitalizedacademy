const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const intake = path.join(root, '.staging-private', 'holistic-clarity');

function text(value, field) {
  assert(typeof value === 'string' && value.trim().length > 0, field + ' is required');
  return value;
}

function positiveInteger(value, field) {
  assert(Number.isSafeInteger(value) && value > 0, field + ' must be a positive integer');
  return value;
}

function httpsLink(value, field) {
  assert(typeof value === 'string' && URL.canParse(value) && new URL(value).protocol === 'https:', field + ' requires an HTTPS URL');
  return value;
}

function csv(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

function verifySourceIdentity(record, source) {
  assert(source, 'Source order is missing from the Basecamp inventory: ' + record.sourceOrder);
  assert.equal(record.sourceId, source.sourceId, 'Source ID does not match Basecamp at position ' + record.sourceOrder);
  assert.equal(record.filename, source.filename, 'Filename does not match Basecamp at position ' + record.sourceOrder);
  if (source.sha256) {
    assert.equal(record.sha256, source.sha256, 'Source checksum does not match the verified receipt: ' + record.filename);
  }
}

function populate(directory, output, inventory) {
  const expectedCount = inventory.length;
  const sourcesByOrder = new Map(inventory.map(source => [source.sourceOrder, source]));
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
  const records = manifest.records;
  assert(Array.isArray(records) && records.length === expectedCount, `Expected exactly ${expectedCount} source records`);
  assert(records.every(record => record && typeof record === 'object'), 'Every source record must be an object');
  assert(new Set(records.map(record => record.sourceId)).size === expectedCount, 'Duplicate source IDs');
  assert(new Set(records.map(record => record.filename)).size === expectedCount, 'Duplicate archive filenames');
  assert(new Set(records.map(record => record.sourceOrder)).size === expectedCount, 'Duplicate source order');

  fs.mkdirSync(output);
  const modules = new Map();
  const attachments = [];
  const acceptance = [];
  for (const record of records.toSorted((left, right) => left.sourceOrder - right.sourceOrder)) {
    const sourceId = text(record.sourceId, 'Source ID');
    const sourceOrder = positiveInteger(record.sourceOrder, 'Source order');
    assert(sourceOrder <= expectedCount, 'Source order exceeds source record count');
    const filename = text(record.filename, 'Filename');
    assert(path.basename(filename) === filename && filename !== '.' && filename !== '..', 'Expected a single archive filename');
    verifySourceIdentity(record, sourcesByOrder.get(sourceOrder));
    const archive = path.join(directory, 'archive', filename);
    assert(fs.lstatSync(archive).isFile(), 'Expected a regular archive file: ' + filename);
    const hash = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
    assert.equal(hash, record.sha256, 'Source checksum mismatch: ' + filename);

    const moduleOrder = positiveInteger(record.moduleOrder, 'Module order');
    const moduleTitle = text(record.moduleTitle, 'Module title');
    const lessonOrder = positiveInteger(record.lessonOrder, 'Lesson order');
    const lessonTitle = text(record.lessonTitle, 'Lesson title');
    const kind = record.kind ?? 'lesson';
    assert(kind === 'lesson' || kind === 'resource', 'Unknown source kind: ' + kind);
    const item = {
      sourceOrder, sourceId, filename, sha256: hash, state: 'structured draft',
      draftLocation: `course-draft.json#module-${moduleOrder}/lesson-${lessonOrder}`,
      lessonTitle, moduleTitle,
    };
    acceptance.push(item);
    if (kind === 'resource') {
      const resource = {
        title: text(record.resourceTitle, 'Resource title'),
        url: httpsLink(record.resourceUrl, 'Resource'),
      };
      attachments.push({ moduleOrder, lessonOrder, resource, item });
      continue;
    }
    if (!modules.has(moduleOrder)) {
      modules.set(moduleOrder, {
        module_key: 'module-' + moduleOrder,
        title: moduleTitle,
        module_order: moduleOrder,
        lessons: [],
      });
    }
    const module = modules.get(moduleOrder);
    assert.equal(module.title, moduleTitle, 'Conflicting module titles');
    assert(!module.lessons.some(lesson => lesson.lesson_order === lessonOrder), 'Duplicate lesson order');
    assert(Array.isArray(record.questions) && Array.isArray(record.resources), 'Questions and resources arrays are required');
    const questions = record.questions.map(({ id, prompt }) => ({
      id: text(id, 'Question ID'),
      prompt: text(prompt, 'Question prompt'),
    }));
    assert(new Set(questions.map(({ id }) => id)).size === questions.length, 'Duplicate question IDs');
    const resources = record.resources.map(({ title, url }) => ({
      title: text(title, 'Resource title'),
      url: httpsLink(url, 'Resource'),
    }));
    const media = record.mediaUrl === null ? null : httpsLink(record.mediaUrl, 'Media');
    module.lessons.push({
      lesson_key: 'lesson-' + lessonOrder,
      title: lessonTitle,
      lesson_order: lessonOrder,
      content_html: text(record.contentHtml, 'Verbatim lesson HTML'),
      media_url: media,
      lesson_type: media === null ? 'content' : 'video',
      status: 'draft',
      metadata: { questions },
      resources,
    });
  }
  for (const { moduleOrder, lessonOrder, resource, item } of attachments) {
    const module = modules.get(moduleOrder);
    const lesson = module?.lessons.find(lesson => lesson.lesson_order === lessonOrder);
    assert(lesson, 'Resource destination lesson is missing: ' + item.filename);
    assert.equal(module.title, item.moduleTitle, 'Conflicting resource module title');
    assert.equal(lesson.title, item.lessonTitle, 'Conflicting resource lesson title');
    let index = lesson.resources.findIndex(entry => entry.title === resource.title && entry.url === resource.url);
    if (index === -1) {
      index = lesson.resources.length;
      lesson.resources.push(resource);
    }
    item.draftLocation += `/resources/${index}`;
  }
  const orderedModules = [...modules.values()].sort((left, right) => left.module_order - right.module_order);
  for (const module of orderedModules) module.lessons.sort((left, right) => left.lesson_order - right.lesson_order);
  function writeJson(name, value) {
    fs.writeFileSync(path.join(output, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  }
  writeJson('course-draft.json', { course_key: 'holistic-clarity', title: 'Holistic Clarity', status: 'draft', modules: orderedModules });
  writeJson('population-record.json', acceptance);
  const header = 'Transport slot,Source record ID or filename,Source order,Destination lesson,State,Retrieval';
  const rows = acceptance.map(item => [
    item.sourceOrder, item.sourceId, item.sourceOrder, item.moduleTitle + ' / ' + item.lessonTitle,
    item.state, item.draftLocation,
  ].map(csv).join(','));
  fs.writeFileSync(path.join(output, 'holistic-clarity-import-ledger.csv'), [header, ...rows].join('\n') + '\n', { mode: 0o600 });
  return acceptance;
}

function verifySynthetic(directory) {
  const archive = path.join(directory, 'archive');
  fs.mkdirSync(archive);
  const source = Buffer.from('Synthetic intake mechanics verification only.');
  fs.writeFileSync(path.join(archive, 'test-record.txt'), source);
  const record = {
    sourceId: 'synthetic-r5-3', filename: 'test-record.txt', sourceOrder: 1,
    sha256: createHash('sha256').update(source).digest('hex'),
    moduleOrder: 1, moduleTitle: 'Synthetic module', lessonOrder: 1, lessonTitle: 'Synthetic lesson',
    contentHtml: '<p>' + source.toString() + '</p>', mediaUrl: null,
    questions: [{ id: 'sample-question', prompt: 'Synthetic question?' }], resources: [],
  };
  const manifest = path.join(directory, 'manifest.json');
  const attachment = {
    sourceId: 'synthetic-r7-3-resource', filename: 'worksheet.txt', sourceOrder: 2,
    sha256: createHash('sha256').update(source).digest('hex'), kind: 'resource',
    moduleOrder: 1, moduleTitle: record.moduleTitle, lessonOrder: 1, lessonTitle: record.lessonTitle,
    resourceTitle: 'Synthetic worksheet', resourceUrl: 'https://example.invalid/worksheet.txt',
  };
  fs.writeFileSync(path.join(archive, attachment.filename), source);
  fs.writeFileSync(manifest, JSON.stringify({ records: [record, attachment] }));
  const output = path.join(directory, 'drafts');
  const inventory = [{ sourceId: record.sourceId, filename: record.filename, sourceOrder: record.sourceOrder }];
  const [accepted, attached] = populate(directory, output, [...inventory, attachment]);
  const draft = JSON.parse(fs.readFileSync(path.join(output, 'course-draft.json'), 'utf8'));
  assert.equal(draft.modules[0].lessons[0].content_html, record.contentHtml);
  assert.equal(draft.modules[0].lessons[0].status, 'draft');
  assert.equal(draft.modules[0].lessons[0].metadata.questions[0].id, record.questions[0].id);
  assert.equal(draft.modules[0].lessons.length, 1);
  assert.deepEqual(draft.modules[0].lessons[0].resources, [{
    title: attachment.resourceTitle, url: attachment.resourceUrl,
  }]);
  assert.match(fs.readFileSync(path.join(output, 'holistic-clarity-import-ledger.csv'), 'utf8'), /structured draft/);
  console.log('PASS synthetic population', JSON.stringify(accepted));
  console.log('PASS attaches separate source to the same lesson', JSON.stringify(attached));
  fs.writeFileSync(manifest, JSON.stringify({ records: [record, { ...attachment, lessonOrder: 2 }] }));
  assert.throws(() => populate(directory, path.join(directory, 'wrong-destination'), [...inventory, attachment]), /Resource destination lesson is missing/);
  console.log('PASS rejects missing resource destination lesson');
  fs.writeFileSync(manifest, JSON.stringify({ records: [{ ...record, sha256: 'invalid' }] }));
  assert.throws(() => populate(directory, path.join(directory, 'rejected'), inventory), /Source checksum mismatch/);
  console.log('PASS rejects mismatched original file checksum');
  fs.writeFileSync(manifest, JSON.stringify({ records: [{ ...record, sourceId: 'wrong-record' }] }));
  assert.throws(() => populate(directory, path.join(directory, 'wrong-source'), inventory), /Source ID does not match Basecamp/);
  console.log('PASS rejects incorrect source ID for a pinned inventory position');
}

try {
  if (process.argv.length === 3 && process.argv[2] === '--dry-run') {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-holistic-clarity-'));
    try {
      verifySynthetic(directory);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  } else {
    assert.equal(process.argv.length, 2, 'Usage: node scripts/populate-holistic-clarity.cjs [--dry-run]');
    const manifest = path.join(intake, 'manifest.json');
    assert(fs.existsSync(manifest), 'Missing 44-record source manifest: ' + manifest);
    const output = path.join(intake, 'drafts');
    assert(!fs.existsSync(output), 'Drafts already exist; retain that acceptance record before another import');
    const staging = fs.mkdtempSync(path.join(intake, 'population-'));
    try {
      const pending = path.join(staging, 'drafts');
      const { records: inventory } = require('../docs/holistic-clarity-source-inventory.json');
      const records = populate(intake, pending, inventory);
      fs.renameSync(pending, output);
      console.log(`Populated ${records.length} structured drafts; see ${path.join(output, 'population-record.json')}`);
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
