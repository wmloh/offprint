const test = require('node:test');
const assert = require('node:assert/strict');
const { descendants, page } = require('../support/offline-page');

test('the lazy export dialog handles folder recovery, mixed groups, cancellation and the reviewed download', async () => {
  const downloads = [];
  const blobs = new Map();
  class PreviewURL extends URL {
    static createObjectURL(blob) {
      const url = URL.createObjectURL(blob);
      blobs.set(url, blob);
      return url;
    }
  }
  const p = page({ entryProfile: 'none', globals: { URL: PreviewURL },
    download: link => downloads.push([link.download, link.href]) });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await p.start();
  const opener = descendants(p.body).find(el => el.textContent === 'Export' && el.tagName === 'BUTTON');
  assert.ok(opener);
  assert.equal(p.loads.some(path => path.includes('export-')), false);
  opener.click();
  await settle();
  const modal = p.body.children.find(el => el.tagName === 'DIALOG');
  assert.ok(modal.open);
  assert.deepEqual(p.loads.filter(path => path.includes('export-')),
    ['offprint/js/export-dialog.js', 'offprint/css/export-dialog.css']);

  const find = (tag, title) => descendants(modal).find(el => el.tagName === tag &&
    (title === undefined || el.textContent === title));
  const [docsInput] = descendants(modal).filter(el => el.type === 'file');
  const [reader, interactive] = descendants(modal).filter(el => el.type === 'radio');
  assert.equal(reader.checked, false);
  assert.equal(interactive.checked, true);
  const choose = find('BUTTON', 'Choose site folder');
  const build = find('BUTTON', 'Build preview');
  const stop = find('BUTTON', 'Cancel');
  const download = find('BUTTON', 'Download HTML');
  const status = descendants(modal).find(el => el.getAttribute('role') === 'status');
  assert.equal(p.document.activeElement, choose);
  docsInput.dispatchEvent(new Event('cancel'));
  assert.match(status.textContent, /Folder selection cancelled/);
  const leaf = (id, title, available = true) => ({ id, title, available, children: [] });
  const selected = [];
  const modes = [];
  const buildOptions = [];
  let blob;
  async function verifyDownload() {
    const previous = downloads.length;
    assert.ok(modal.textContent.includes(`${blob.size} bytes`));
    download.click();
    assert.equal(downloads.length, previous + 1);
    const [name, href] = downloads.at(-1);
    assert.equal(name, 'Book.html');
    assert.match(href, /^blob:/);
    assert.equal(blobs.get(href), blob);
    return blobs.get(href).text();
  }
  p.OP._exportPackage = {
    async prepare(files) {
      if (!files[0].webkitRelativePath.startsWith('source/')) {
        throw Object.assign(new Error('Wrong folder'), { folder: 'documents' });
      }
      return {
        active: 'home',
        tree: [{ title: 'Book', children: [leaf('home', 'Home'), {
          title: 'Part', children: [leaf('chapter', 'Chapter'), leaf('missing', 'Hidden page', false)]
        }] }],
        async build(ids, options) {
          const { signal, mode } = options;
          selected.push(Array.from(ids));
          modes.push(mode);
          buildOptions.push(Object.keys(options).sort());
          if (selected.length === 1) throw new Error('Build failed');
          if (selected.length === 2) {
            await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
            signal.throwIfAborted();
          }
          blob = new Blob(['<!doctype html>']);
          return { filename: 'Book.html', blob, bytes: blob.size,
            pages: [{ title: 'Home', interactive: true }, { title: 'Chapter', interactive: false }],
            issues: [{ title: 'Home', code: 'unavailable-link', target: 'omitted.html', message: 'Unavailable.' }] };
        }
      };
    }
  };
  const selectFolder = async (input, path) => {
    input.files = [{ webkitRelativePath: path + '/index.html' }];
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  await selectFolder(docsInput, 'wrong');
  assert.match(status.textContent, /Wrong folder/);
  assert.equal(build.hidden, true);
  assert.equal(p.document.activeElement, choose);
  await selectFolder(docsInput, 'source');
  assert.match(modal.textContent, /source/);
  const picker = descendants(modal).find(el => el.tagName === 'FIELDSET' && el.firstChild.textContent === 'Pages to export');
  const checkboxes = descendants(picker).filter(el => el.type === 'checkbox');
  const [group, home, part, chapter] = checkboxes;
  assert.ok(checkboxes.every(check => check.checked && !check.indeterminate));
  assert.match(status.textContent, /Folder ready\. 2 pages selected/);
  assert.equal(build.hidden, false);
  assert.equal(build.disabled, false);
  assert.equal(p.document.activeElement, home);
  assert.doesNotMatch(picker.textContent, /Hidden page/);
  group.checked = false;
  group.dispatchEvent(new Event('change'));
  assert.ok(checkboxes.every(check => !check.checked));
  assert.equal(build.disabled, true);
  home.checked = true;
  home.dispatchEvent(new Event('change'));
  assert.equal(group.indeterminate, true);
  assert.equal(build.disabled, false);
  group.checked = true;
  group.dispatchEvent(new Event('change'));
  assert.equal(part.checked, true);
  assert.equal(chapter.checked, true);
  assert.equal(group.indeterminate, false);
  build.click();
  await settle();
  assert.match(status.textContent, /Build failed/);
  assert.equal(build.textContent, 'Retry preview');
  build.click();
  stop.click();
  await settle();
  assert.match(status.textContent, /Export cancelled/);
  assert.equal(download.hidden, true);
  build.click();
  await settle();
  assert.deepEqual(selected, Array.from({ length: 3 }, () => ['home', 'chapter']));
  assert.deepEqual(buildOptions.at(-1), ['mode', 'onProgress', 'signal']);
  assert.equal(download.hidden, false);
  assert.match(modal.textContent, /Chapter · Reader fallback/);
  assert.doesNotMatch(modal.textContent, /Include local author scripts|Include full imported datasets|Saved reading data/);
  assert.match(modal.textContent, /1 disabled link/);
  assert.match(modal.textContent, /omitted\.html/);
  assert.match(modal.textContent, /15 bytes/);
  assert.equal(await verifyDownload(), '<!doctype html>');
  assert.deepEqual(modes, ['interactive', 'interactive', 'interactive']);
  interactive.checked = false;
  reader.checked = true;
  reader.dispatchEvent(new Event('change'));
  assert.equal(download.hidden, true);
  assert.match(status.textContent, /Export mode changed/);
  build.click();
  await settle();
  assert.equal(modes.at(-1), 'reader');
  assert.equal(download.hidden, false);
  reader.checked = false;
  interactive.checked = true;
  interactive.dispatchEvent(new Event('change'));
  assert.equal(download.hidden, true);
  assert.match(status.textContent, /Export mode changed/);
  build.click();
  await settle();
  assert.equal(modes.at(-1), 'interactive');
  assert.equal(download.hidden, false);
  assert.equal(await verifyDownload(), '<!doctype html>');
  chapter.checked = false;
  chapter.dispatchEvent(new Event('change'));
  assert.equal(download.hidden, true);
  assert.equal(group.indeterminate, true);
  await selectFolder(docsInput, 'source');
  const reloaded = descendants(picker).filter(el => el.type === 'checkbox');
  assert.equal(reloaded.length, checkboxes.length);
  assert.ok(reloaded.every(check => check.checked));
  assert.equal(build.disabled, false);
  find('BUTTON', 'Close').click();
  assert.equal(p.document.activeElement, opener);
  assert.equal(modal.isConnected, false);
});
