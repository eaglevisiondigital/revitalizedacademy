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
      sourceOrder, sourceId, filename, sha256: hash, populated: true,
      state: moduleOrder === 1 ? 'complete draft' : 'structured draft',
      sourceUrl: sourcesByOrder.get(sourceOrder).sourceUrl,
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
  assert(modules.has(1), 'Module 1 must contain an original lesson');
  const orderedModules = [...modules.values()].sort((left, right) => left.module_order - right.module_order);
  for (const module of orderedModules) module.lessons.sort((left, right) => left.lesson_order - right.lesson_order);
  function writeJson(name, value) {
    fs.writeFileSync(path.join(output, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  }
  writeJson('course-draft.json', { course_key: 'holistic-clarity', title: 'Holistic Clarity', status: 'draft', modules: orderedModules });
  writeJson('population-record.json', acceptance);
  const header = 'Transport slot,Source record ID or filename,Source order,Destination lesson,State,Retrieval,Draft location';
  const rows = acceptance.map(item => [
    item.sourceOrder, item.sourceId + ' / ' + item.filename, item.sourceOrder,
    item.moduleTitle + ' / ' + item.lessonTitle, item.state, item.sourceUrl, item.draftLocation,
  ].map(csv).join(','));
  fs.writeFileSync(path.join(output, 'holistic-clarity-import-ledger.csv'), [header, ...rows].join('\n') + '\n', { mode: 0o600 });
  return acceptance;
}

function publishDrafts(directory, inventory) {
  const output = path.join(directory, 'drafts');
  assert(!fs.existsSync(output), 'Drafts already exist; retain that acceptance record before another import');
  const staging = fs.mkdtempSync(path.join(directory, 'population-'));
  try {
    const pending = path.join(staging, 'drafts');
    const records = populate(directory, pending, inventory);
    fs.renameSync(pending, output);
    return records;
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

function verifySynthetic(directory) {
  const archive = path.join(directory, 'archive');
  fs.mkdirSync(archive);
  const source = Buffer.from('Synthetic intake mechanics verification only.');
  const record = {
    sourceId: 'synthetic-video', filename: 'video.txt', sourceOrder: 1,
    sha256: createHash('sha256').update(source).digest('hex'),
    moduleOrder: 1, moduleTitle: 'Synthetic Module 1', lessonOrder: 2, lessonTitle: 'Synthetic video lesson',
    contentHtml: '<p>' + source.toString() + '</p>',
    mediaUrl: 'https://youtu.be/G2g3MhR7z2w',
    questions: [{ id: 'sample-question', prompt: 'Synthetic question?' }], resources: [],
  };
  const written = {
    ...record, sourceId: 'synthetic-written', filename: 'written.txt', sourceOrder: 3,
    lessonOrder: 1, lessonTitle: 'Synthetic written lesson', mediaUrl: null,
  };
  const manifest = path.join(directory, 'manifest.json');
  const attachment = {
    sourceId: 'synthetic-resource', filename: 'worksheet.txt', sourceOrder: 2,
    sha256: createHash('sha256').update(source).digest('hex'), kind: 'resource',
    moduleOrder: 1, moduleTitle: record.moduleTitle, lessonOrder: record.lessonOrder, lessonTitle: record.lessonTitle,
    resourceTitle: 'Synthetic worksheet', resourceUrl: 'https://example.invalid/worksheet.txt',
  };
  const later = Array.from({ length: 41 }, (_, index) => ({
    ...record, sourceId: 'synthetic-later-' + (index + 1), filename: `later-${index + 1}.txt`,
    sourceOrder: index + 4, moduleOrder: 2, moduleTitle: 'Synthetic Module 2', lessonOrder: index + 1,
    lessonTitle: 'Synthetic later lesson ' + (index + 1), mediaUrl: 'https://example.mightynetworks.com/posts/synthetic',
  }));
  const records = [...later.toReversed(), written, attachment, record];
  for (const item of records) fs.writeFileSync(path.join(archive, item.filename), source);
  const inventory = records.map(({ sourceId, filename, sourceOrder, sha256 }) => ({
    sourceId, filename, sourceOrder, sha256, sourceUrl: `https://example.invalid/records/${sourceOrder}`,
  }));
  const output = path.join(directory, 'drafts');
  fs.writeFileSync(manifest, JSON.stringify({
    records: records.map(item => item === attachment ? { ...item, lessonOrder: 3 } : item),
  }));
  assert.throws(() => publishDrafts(directory, inventory), /Resource destination lesson is missing/);
  assert(!fs.existsSync(output), 'Rejected intake must leave the final output absent');
  console.log('PASS rejects missing resource destination without leaving partial drafts');

  fs.writeFileSync(manifest, JSON.stringify({
    records: records.map(item => item === record ? { ...item, sourceId: 'wrong-record' } : item),
  }));
  assert.throws(() => publishDrafts(directory, inventory), /Source ID does not match Basecamp/);
  console.log('PASS rejects incorrect source ID for a pinned inventory position');

  fs.writeFileSync(manifest, JSON.stringify({ records }));
  const videoArchive = path.join(archive, record.filename);
  fs.writeFileSync(videoArchive, 'mismatched original bytes');
  assert.throws(() => publishDrafts(directory, inventory), /Source checksum mismatch/);
  fs.writeFileSync(videoArchive, source);
  console.log('PASS rejects mismatched original file checksum');

  const acceptance = publishDrafts(directory, inventory);
  const draft = JSON.parse(fs.readFileSync(path.join(output, 'course-draft.json'), 'utf8'));
  const [writtenLesson, videoLesson] = draft.modules[0].lessons;
  assert.equal(writtenLesson.title, written.lessonTitle);
  assert.equal(writtenLesson.content_html, written.contentHtml);
  assert.equal(writtenLesson.media_url, null);
  assert.equal(videoLesson.title, record.lessonTitle);
  assert.equal(videoLesson.media_url, record.mediaUrl);
  assert.equal(videoLesson.status, 'draft');
  assert.deepEqual(videoLesson.metadata.questions, record.questions);
  assert.deepEqual(videoLesson.resources, [{
    title: attachment.resourceTitle, url: attachment.resourceUrl,
  }]);
  assert.equal(draft.modules[1].lessons.length, later.length);
  assert.equal(draft.modules[1].lessons[0].media_url, later[0].mediaUrl);
  console.log('PASS preserves lesson order, authored questions, written content, recording URLs and resource placement');

  const saved = JSON.parse(fs.readFileSync(path.join(output, 'population-record.json'), 'utf8'));
  assert.deepEqual(saved, acceptance);
  assert(acceptance.every(item => item.populated));
  assert.equal(acceptance.length, 44);
  assert.equal(acceptance[1].draftLocation, 'course-draft.json#module-1/lesson-2/resources/0');
  assert.equal(acceptance.filter(item => item.state === 'complete draft').length, 3);
  assert.equal(acceptance.filter(item => item.state === 'structured draft').length, 41);
  const ledger = fs.readFileSync(path.join(output, 'holistic-clarity-import-ledger.csv'), 'utf8');
  assert.equal(ledger.trimEnd().split('\n').length, 45);
  assert.match(ledger, /"synthetic-video \/ video.txt".*"complete draft".*"https:\/\/example.invalid\/records\/1"/);
  assert.match(ledger, /"synthetic-later-1 \/ later-1.txt".*"structured draft"/);
  console.log('PASS 44/44 synthetic records populated: 3 complete-draft rows, 41 structured-draft rows, 44 ledger and evidence rows');
  assert.throws(() => publishDrafts(directory, inventory), /Drafts already exist/);
  console.log('PASS retry protects the existing draft and acceptance record');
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
    const { records: inventory } = require('../docs/holistic-clarity-source-inventory.json');
    const records = publishDrafts(intake, inventory);
    const complete = records.filter(record => record.state === 'complete draft').length;
    console.log(`Populated ${records.length} source records: ${complete} complete-draft rows and ${records.length - complete} structured-draft rows; see ${path.join(intake, 'drafts', 'population-record.json')}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
