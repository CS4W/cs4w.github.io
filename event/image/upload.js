(() => {
  'use strict';

  const fileInput = document.getElementById('file');
  const preview = document.getElementById('preview');
  const copyButton = document.getElementById('copy');
  const manual = document.getElementById('manual');
  const imageCode = document.getElementById('image-code');
  const status = document.getElementById('status');
  const row = Number(new URLSearchParams(location.search).get('row'));

  if (Number.isSafeInteger(row) && row >= 2 && row <= 1000000) {
    const cell = 'G' + row;
    document.getElementById('destination').textContent = cell;
    const sheet = document.getElementById('sheet');
    sheet.href += '&range=' + cell;
  }

  async function resize(file) {
    if (file.size > 20 * 1024 * 1024) throw new Error('20 MB以下の画像を選んでください。');
    const source = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('画像を読み込めませんでした。JPEGまたはPNGをお試しください。'));
        image.src = source;
      });
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      let scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
      for (let attempt = 0; attempt < 7; attempt++, scale *= .8) {
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.fillStyle = '#0f0f1c';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const quality of [.88, .75, .62]) {
          const jpeg = canvas.toDataURL('image/jpeg', quality);
          if (jpeg.startsWith('data:image/jpeg;base64,/9j/') && jpeg.length <= 47000) return jpeg;
        }
      }
      throw new Error('画像を圧縮できませんでした。小さめの画像を選んでください。');
    } finally {
      URL.revokeObjectURL(source);
    }
  }

  let selection = 0;
  fileInput.addEventListener('change', async () => {
    const current = ++selection;
    const file = fileInput.files[0];
    imageCode.value = '';
    preview.hidden = copyButton.disabled = manual.hidden = true;
    status.textContent = file ? '画像を準備しています…' : '';
    if (!file) return;
    try {
      const jpeg = await resize(file);
      if (current !== selection) return;
      const payload = jpeg.slice(jpeg.indexOf(',') + 1);
      imageCode.value = 'sheet-image:' + crypto.randomUUID() + ':' + payload;
      preview.src = jpeg;
      preview.hidden = copyButton.disabled = false;
      status.textContent = '画像をコピーできます。';
    } catch (error) {
      if (current === selection) status.textContent = error.message;
    }
  });

  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(imageCode.value);
      status.textContent = 'コピーしました。シートのG列に貼り付けてください。';
    } catch (error) {
      manual.hidden = false;
      imageCode.focus();
      imageCode.select();
      status.textContent = '上に出たコードを手動でコピーしてください。';
    }
  });
})();
