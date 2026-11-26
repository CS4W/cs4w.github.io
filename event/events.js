(() => {
  'use strict';

  // The already-published Works tab mirrors visible rows from the event tab in O:U.
  const csvUrl = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vR0vsq56OBCKUC-Xjpc32-SBASQVBh2FzqEAAJ-z5WtqN6C-O0qW_WbseEz6iSqBkSPhavNN8c_zxJp/pub?gid=461325405&single=true&output=csv&range=O1:U';
  const list = document.getElementById('event-list');
  const status = document.getElementById('event-status');
  const sheetImageId = /^sheet-image:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
  const artworkObserver = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach(entry => {
      artworkObserver.unobserve(entry.target);
      loadSheetArtwork(entry.target);
    });
  }, { rootMargin: '250px' });

  function startBackgroundVideo() {
    const video = document.querySelector('.page-video');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function syncPlayback() {
      if (reduceMotion.matches) {
        video.pause();
        return;
      }
      if (!video.getAttribute('src')) video.src = video.dataset.src;
      video.play().catch(() => {});
    }

    reduceMotion.addEventListener('change', syncPlayback);
    window.addEventListener('pageshow', syncPlayback);
    syncPlayback();
  }

  function parseCsv(csv) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;

    for (let i = 0; i < csv.length; i++) {
      const char = csv[i];
      if (quoted) {
        if (char === '"' && csv[i + 1] === '"') {
          field += '"';
          i++;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
      } else if (char === '"' && field === '') {
        quoted = true;
      } else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\n') {
        row.push(field.replace(/\r$/, ''));
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
    if (row.length || field) rows.push([...row, field]);
    if (quoted) throw new Error('Incomplete event CSV');
    return rows;
  }

  function readEvents(csv) {
    const [header = [], ...rows] = parseCsv(csv.replace(/^\uFEFF/, ''));
    const columns = ['visible', 'date', 'name', 'venue', 'description', 'url']
      .map(label => header.indexOf('event_' + label));
    if (columns.some(index => index === -1)) throw new Error('Missing event columns');
    const imageColumn = header.indexOf('event_image_url');

    return rows.map((row, index) => {
      const [visible, date, name, venue, description, url] =
        columns.map(index => (row[index] || '').trim());
      const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
      const imageUrl = (row[imageColumn] || '').trim();
      return { visible, date, dateKey, name, venue, description, url, imageUrl, sheetRow: index + 2 };
    }).filter(event => event.visible.toLowerCase() === 'true' && event.name)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function addArtwork(card, src) {
    const artwork = element('img', '', 'event-artwork');
    artwork.alt = '';
    artwork.loading = 'lazy';
    artwork.decoding = 'async';
    artwork.addEventListener('load', () => card.classList.add('has-artwork'), { once: true });
    artwork.addEventListener('error', () => artwork.remove(), { once: true });
    artwork.src = src;
    card.prepend(artwork);
  }

  async function loadSheetArtwork(card) {
    const { imageId, sheetRow } = card.dataset;
    const url = new URL(csvUrl);
    url.searchParams.set('range', 'U' + sheetRow + ':Z' + sheetRow);
    url.searchParams.set('_', imageId);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) return;
      const [[id, ...parts] = []] = parseCsv((await response.text()).replace(/^\uFEFF/, ''));
      if (id !== imageId || parts.some(part => part && !part.startsWith('p'))) return;
      const jpeg = parts.map(part => part.slice(1)).join('');
      if (jpeg.length <= 200000 && jpeg.length % 4 === 0 && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(jpeg)) {
        addArtwork(card, 'data:image/jpeg;base64,' + jpeg);
      }
    } catch (error) {
      console.warn('[event artwork]', error);
    }
  }

  function eventCard(event) {
    const card = element('article', '', 'event-card');
    if (sheetImageId.test(event.imageUrl)) {
      card.dataset.imageId = event.imageUrl;
      card.dataset.sheetRow = event.sheetRow;
      artworkObserver.observe(card);
    } else if (URL.canParse(event.imageUrl)) {
      const url = new URL(event.imageUrl);
      if (url.protocol === 'https:') addArtwork(card, url.href);
    }
    const date = element(event.dateKey ? 'time' : 'div', event.date);
    if (event.dateKey) date.dateTime = event.dateKey;
    if (!event.date) date.setAttribute('aria-hidden', 'true');
    const details = element('div');
    details.append(element('h2', event.name));
    if (event.venue) details.append(element('p', event.venue, 'venue'));
    if (event.description) details.append(element('p', event.description));
    if (URL.canParse(event.url)) {
      const url = new URL(event.url);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        const link = element('a', 'イベント詳細', 'event-details');
        link.href = url.href;
        link.setAttribute('aria-label', event.name + 'のイベント詳細');
        details.append(link);
      }
    }
    card.append(date, details);
    return card;
  }

  async function loadEvents() {
    const url = new URL(csvUrl);
    url.searchParams.set('_', Date.now());
    try {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Event CSV returned HTTP ' + response.status);
      const events = readEvents(await response.text());
      list.replaceChildren(...events.map(eventCard));
      status.hidden = events.length > 0;
      if (!events.length) status.textContent = '掲載中のイベント出演情報はありません。';
    } catch (error) {
      console.warn('[events]', error);
      status.textContent = '出演情報を読み込めませんでした。時間をおいて再読み込みしてください。';
    }
  }

  startBackgroundVideo();
  loadEvents();
})();
