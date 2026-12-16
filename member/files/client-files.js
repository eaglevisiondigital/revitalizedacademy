(() => {
  'use strict';

  const fileTypes = [
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ];
  const maxBytes = 25 * 1024 * 1024;
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

  function mount({ root, client, canUpload = true, isCurrent = () => root.isConnected }) {
    let mounted = true;
    let requestId;
    let latestLoad = 0;
    const active = () => mounted && isCurrent();
    root.innerHTML = `
      <div class="rva-client-files">
        <section class="rva-client-files-card" aria-labelledby="rva-files-list-title">
          <h2 id="rva-files-list-title">Your files</h2>
          <p>Plans and documents shared with your care team.</p>
          <p data-files-status role="status">Loading your files…</p>
          <ul data-files-list></ul>
          <button type="button" data-files-retry hidden>Try again</button>
        </section>
        <section class="rva-client-files-card" aria-labelledby="rva-files-upload-title">
          <h2 id="rva-files-upload-title">Upload a file</h2>
          <form>
            <label>File<input name="file" type="file" required aria-describedby="rva-files-file-help"></label>
            <p id="rva-files-file-help">PDF, image, Word, Excel or text. Up to 25 MB.</p>
            <label>Title<input name="title" type="text" maxlength="240" required></label>
            <label>Category<select name="category"><option value="general">General</option><option value="progress">Progress</option></select></label>
            <label>Notes <span>(optional)</span><textarea name="description" maxlength="3000" rows="3"></textarea></label>
            <button type="submit">Upload file</button>
            <p data-upload-status role="status"></p>
          </form>
        </section>
      </div>`;

    const list = root.querySelector('[data-files-list]');
    const listStatus = root.querySelector('[data-files-status]');
    const retry = root.querySelector('[data-files-retry]');
    const form = root.querySelector('form');
    form.closest('section').hidden = !canUpload;
    const uploadStatus = root.querySelector('[data-upload-status]');
    const submit = form.querySelector('button[type="submit"]');
    form.elements.file.accept = fileTypes.join(',');

    function setStatus(target, message, error = false) {
      target.textContent = message;
      target.classList.toggle('rva-client-files-error', error);
    }

    async function download(row, button, status) {
      button.disabled = true;
      setStatus(status, 'Preparing download…');
      try {
        const { data, error } = await client.storage.from('client-documents').download(row.storage_path);
        if (!active()) return;
        if (error || !data) throw error || new Error('Missing file');
        const url = URL.createObjectURL(data);
        const link = document.createElement('a');
        link.href = url;
        link.download = row.original_filename || 'document';
        link.hidden = true;
        root.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus(status, 'Download started.');
      } catch {
        if (active()) setStatus(status, 'Download failed. Try again.', true);
      } finally {
        button.disabled = false;
      }
    }

    function fileRow(row) {
      const item = document.createElement('li');
      const text = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.title;
      const meta = document.createElement('small');
      meta.textContent = [row.original_filename, row.created_at && dateFormat.format(new Date(row.created_at))].filter(Boolean).join(' · ');
      text.append(title, meta);
      if (row.description) {
        const description = document.createElement('p');
        description.textContent = row.description;
        text.append(description);
      }
      const status = document.createElement('small');
      status.setAttribute('role', 'status');
      text.append(status);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Download';
      button.setAttribute('aria-label', `Download ${row.title}`);
      button.addEventListener('click', () => void download(row, button, status));
      item.append(text, button);
      return item;
    }

    async function load() {
      const generation = ++latestLoad;
      retry.hidden = true;
      setStatus(listStatus, 'Loading your files…');
      try {
        const { data, error } = await client.from('my_client_files')
          .select('id,title,description,category,original_filename,storage_path,created_at')
          .order('created_at', { ascending: false });
        if (!active() || generation !== latestLoad) return;
        if (error) throw error;
        const rows = data || [];
        list.replaceChildren(...rows.map(fileRow));
        setStatus(listStatus, rows.length ? '' : 'No files shared yet.');
      } catch {
        if (!active() || generation !== latestLoad) return;
        list.replaceChildren();
        setStatus(listStatus, 'Your files could not be loaded.', true);
        retry.hidden = false;
      }
    }

    form.addEventListener('input', () => { requestId = undefined; });
    form.addEventListener('change', () => { requestId = undefined; });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!canUpload || !active() || submit.disabled) return;
      const file = form.elements.file.files[0];
      const title = form.elements.title.value.trim();
      if (!file || !file.size || !title) {
        setStatus(uploadStatus, 'Choose a file and enter a title.', true);
        return;
      }
      if (file.size > maxBytes || !fileTypes.includes(file.type)) {
        setStatus(uploadStatus, 'Choose a supported file that is 25 MB or smaller.', true);
        return;
      }

      requestId ||= crypto.randomUUID();
      const body = new FormData(form);
      body.set('file', file);
      body.set('request_id', requestId);
      body.set('title', title);
      const controls = Array.from(form.elements);
      controls.forEach(control => { control.disabled = true; });
      setStatus(uploadStatus, 'Uploading file…');
      try {
        const { data, error } = await client.functions.invoke('client-file-upload', { body });
        if (!active()) return;
        if (error || data?.ok !== true) {
          let detail;
          try { detail = await error?.context?.json(); } catch { /* Keep the fallback message. */ }
          if (active()) setStatus(uploadStatus, detail?.error || 'Upload failed. Try again.', true);
          return;
        }
        requestId = undefined;
        form.reset();
        setStatus(uploadStatus, 'File uploaded.');
        await load();
      } catch {
        if (active()) setStatus(uploadStatus, 'Upload failed. Try again.', true);
      } finally {
        controls.forEach(control => { control.disabled = false; });
      }
    });

    retry.addEventListener('click', () => void load());
    void load();
    return () => { mounted = false; root.replaceChildren(); };
  }

  window.RvaClientFiles = { mount };
})();
