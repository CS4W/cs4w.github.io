/**
 * @OnlyCurrentDoc
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('イベント画像')
    .addItem('選んだ行の画像を登録・差し替え', 'openEventImageUpload')
    .addToUi();
}

function openEventImageUpload() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  const range = sheet.getActiveRange();
  if (sheet.getName() !== 'event' || !range || range.getRow() < 2 ||
      range.getNumRows() !== 1 || range.getColumn() !== 8 || range.getNumColumns() !== 1) {
    ui.alert('event タブで、画像を登録したい行のH列「ここでイベント画像を挿入」を選んでください。');
    return;
  }
  const row = range.getRow();
  const values = sheet.getRange(row, 2, 1, 6).getDisplayValues()[0];
  if (!values[1].trim()) {
    ui.alert('先にイベント名を入力してください。');
    return;
  }

  const dialog = HtmlService.createHtmlOutput(eventImageDialog_({
    row: row,
    values: values
  })).setWidth(410).setHeight(325);
  ui.showModalDialog(dialog, 'イベント画像を登録');
}

function saveEventImage(target, data) {
  const chunkSize = 40000;
  const partCount = 5;
  if (!target || !Number.isInteger(target.row) || target.row < 2 ||
      !Array.isArray(target.values) || target.values.length !== 6 || !String(target.values[1]).trim()) {
    throw new Error('イベント行を選び直してください。');
  }
  if (typeof data !== 'string' || data.length > chunkSize * partCount ||
      data.length % 4 !== 0 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new Error('画像を保存できませんでした。別の画像を選んでください。');
  }

  const lock = LockService.getDocumentLock();
  lock.waitLock(10000);
  try {
    const workbook = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = workbook.getSheetByName('event');
    const assets = workbook.getSheetByName('event_images');
    const values = sheet.getRange(target.row, 2, 1, 6).getDisplayValues()[0];
    if (values.some((value, index) => value !== target.values[index])) {
      throw new Error('選んだ行の内容が変わりました。画面を閉じて行を選び直してください。');
    }
    const cells = ['sheet-image:' + Utilities.getUuid().toLowerCase()];
    for (let i = 0; i < partCount; i++) {
      const part = data.slice(chunkSize * i, chunkSize * (i + 1));
      cells.push(part ? 'p' + part : '');
    }
    assets.appendRow(cells);
    sheet.getRange(target.row, 7).setValue(cells[0]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function eventImageDialog_(target) {
  // Prevent sheet text from closing the embedded script tag.
  const selection = JSON.stringify(target).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<style>
  body{font:14px system-ui,sans-serif;color:#202124;padding:8px 14px}
  p{line-height:1.6;margin:0 0 16px}
  input{width:100%;margin-bottom:16px}
  button{font:inherit;padding:7px 15px;border:1px solid #c3c6cc;border-radius:5px;background:white}
  button[type=submit]{background:#1a73e8;color:white;border-color:#1a73e8}
  button:disabled{opacity:.5}
  #status{margin-top:14px;overflow-wrap:anywhere}
</style></head><body>
<p id="target"></p>
<p>画像はサイト用に縮小・圧縮されます。「表示」にチェックがある行の画像はWebサイトに公開されます。</p>
<form id="upload">
  <label for="file">画像ファイル</label>
  <input id="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required>
  <button type="submit">登録する</button>
  <button id="close" type="button">閉じる</button>
</form>
<p id="status" role="status"></p>
<script>
  const target = ${selection};
  const form = document.querySelector('#upload');
  const fileInput = document.querySelector('#file');
  const submit = form.querySelector('button[type=submit]');
  const close = document.querySelector('#close');
  const status = document.querySelector('#status');
  document.querySelector('#target').textContent = target.row + '行目　' + target.values[1];
  close.addEventListener('click', () => google.script.host.close());

  async function compressImage(file) {
    if (!file || !/^image\\/(jpeg|png|webp|gif)$/.test(file.type)) {
      throw new Error('JPEG、PNG、WebP、GIFの画像を選んでください。');
    }
    if (file.size > 20 * 1024 * 1024) throw new Error('20MB以下の画像を選んでください。');
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      let scale = Math.min(1, 1400 / Math.max(image.width, image.height));
      for (let attempt = 0; attempt < 4; attempt++, scale *= .8) {
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        ctx.fillStyle = '#0f0f1c';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const quality of [.9, .78, .65]) {
          const jpeg = canvas.toDataURL('image/jpeg', quality).split(',')[1];
          if (jpeg && jpeg.length <= 200000) return jpeg;
        }
      }
      throw new Error('画像を縮小してからもう一度選んでください。');
    } finally {
      image.close();
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = close.disabled = fileInput.disabled = true;
    status.textContent = '画像を処理しています…';
    const fail = error => {
      status.textContent = error.message || '画像を登録できませんでした。';
      submit.disabled = close.disabled = fileInput.disabled = false;
    };
    try {
      const data = await compressImage(fileInput.files[0]);
      google.script.run.withSuccessHandler(() => {
        status.textContent = '画像を登録しました。公開ページへの反映まで少し時間がかかることがあります。';
        close.disabled = false;
      }).withFailureHandler(fail).saveEventImage(target, data);
    } catch (error) {
      fail(error);
    }
  });
</script></body></html>`;
}
