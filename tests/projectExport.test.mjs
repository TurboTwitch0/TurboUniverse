import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectExport } from '../src/projectExport.ts';

const context = { sourceOrigin: 'https://turbouniverse.vercel.app', exportedAt: '2026-11-30T12:00:00.000Z' };
const project = Object.freeze({
  id: 'link-world', title: 'A linked world', type: 'website', url: 'https://example.com/world',
  description: 'Owner-written copy', category: 'Creative', year: 2026, featured: false,
  createdAt: '2026-10-01T12:00:00.000Z',
});
const upload = Object.freeze({
  ...project, id: 'file-world', title: 'My uploaded app', type: 'app', url: '',
  fileUrl: '/uploads/original.zip', fileName: 'Original project.zip', coverUrl: '/uploads/cover.png',
});
const attached = Object.freeze({
  ...project, id: 'linked-attachment', title: 'Linked project with source', status: 'setup-pending',
  fileUrl: '/uploads/source.zip', fileName: 'Source.zip',
});
const covered = Object.freeze({ ...project, id: 'covered-link', coverUrl: '/uploads/link-cover.webp' });

test('mixed exports keep importable links separate from file-only project references', () => {
  const result = createProjectExport([project, upload], context);
  assert.equal(result.includesFiles, false);
  assert.equal(result.sourceOrigin, context.sourceOrigin);
  assert.equal(result.exportedAt, context.exportedAt);
  assert.deepEqual(result.projects.map(item => item.url), [project.url]);
  assert.deepEqual(result.uploadedProjectReferences, [{
    id: upload.id, title: upload.title, type: upload.type, url: '', description: upload.description,
    category: upload.category, year: upload.year, featured: upload.featured, status: undefined,
    fileUrl: upload.fileUrl, fileName: upload.fileName, coverUrl: upload.coverUrl,
  }]);
  assert.equal(result.projects.some(item => item.url.startsWith('/uploads/')), false);
});

test('all-upload exports preserve every project reference without inventing import URLs', () => {
  const anotherUpload = { ...upload, id: 'another-file', title: 'Another file', fileUrl: '/uploads/other.pdf', fileName: 'Other.pdf' };
  const result = createProjectExport([upload, anotherUpload], context);
  assert.deepEqual(result.projects, []);
  assert.deepEqual(result.uploadedProjectReferences.map(item => item.id), [upload.id, anotherUpload.id]);
  assert.ok(result.uploadedProjectReferences.every(item => item.url === ''));
  assert.equal(JSON.parse(JSON.stringify(result)).includesFiles, false);
});

test('linked attachments and covers remain referenced alongside their importable metadata', () => {
  const result = createProjectExport([attached, covered], context);
  assert.equal(result.projects.length, 2);
  assert.equal(result.uploadedProjectReferences.length, 2);
  assert.equal(result.projects[0].status, 'setup-pending');
  assert.equal(result.uploadedProjectReferences[0].fileName, attached.fileName);
  assert.equal(result.uploadedProjectReferences[1].coverUrl, covered.coverUrl);
  assert.ok(result.projects.every(item => !('fileUrl' in item) && !('coverUrl' in item)));
});

test('exporting leaves source records and attachments unchanged and returns detached metadata', () => {
  const source = Object.freeze([project, upload, attached, covered]);
  const before = JSON.stringify(source);
  const result = createProjectExport(source, context);
  result.projects[0].title = 'Edited export';
  result.uploadedProjectReferences[0].fileName = 'Edited reference.zip';
  assert.equal(JSON.stringify(source), before);
  assert.equal(upload.fileName, 'Original project.zip');
  assert.equal(result.uploadedProjectReferences[0].fileUrl, upload.fileUrl);
});
