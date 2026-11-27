(() => {
  'use strict';

  // The already-published Works tab mirrors visible rows from the event tab in O:U.
  const csvUrl = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vR0vsq56OBCKUC-Xjpc32-SBASQVBh2FzqEAAJ-z5WtqN6C-O0qW_WbseEz6iSqBkSPhavNN8c_zxJp/pub?gid=461325405&single=true&output=csv&range=O1:U';
  const list = document.getElementById('event-list');
  const status = document.getElementById('event-status');
  const yearFilter = document.getElementById('event-year');
  const yearControls = document.getElementById('event-year-controls');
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

  function sortableDate(date) {
    const normalized = date.replace(/[\/年月]/g, '-').replace(/[-日]$/, '');
    const match = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(normalized);
    if (!match || match[1] === '0000') return '';
    const [, year, month, day] = match;
    if (!month) return year;
    if (Number(month) < 1 || Number(month) > 12) return '';
    const yearMonth = year + '-' + month.padStart(2, '0');
    if (!day) return yearMonth;
    const dateKey = yearMonth + '-' + day.padStart(2, '0');
    const parsed = new Date(dateKey + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dateKey
      ? dateKey : '';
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
      const dateKey = sortableDate(date);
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
    const hasMachineDate = event.dateKey.length >= 7;
    const date = element(hasMachineDate ? 'time' : 'div', event.date, 'event-date');
    if (hasMachineDate) date.dateTime = event.dateKey;
    if (!event.date) date.setAttribute('aria-hidden', 'true');
    const details = element('div');
    details.append(element('h3', event.name));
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

  function showEventsByYear(events) {
    const groups = new Map();
    for (const event of events) {
      const year = event.dateKey.slice(0, 4) || 'undated';
      if (!groups.has(year)) {
        const label = year === 'undated' ? '開催年未設定' : year + '年';
        const section = element('section', '', 'event-year-group');
        const heading = element('h2', label, 'event-year-heading');
        heading.id = 'events-' + year;
        section.setAttribute('aria-labelledby', heading.id);
        const cards = element('div', '', 'event-year-cards');
        section.append(heading, cards);
        groups.set(year, { section, cards });
        yearFilter.add(new Option(label, year));
      }
      groups.get(year).cards.append(eventCard(event));
    }

    list.replaceChildren(...Array.from(groups.values(), group => group.section));
    yearControls.hidden = groups.size === 0;
    yearFilter.addEventListener('change', () => {
      const selected = yearFilter.value;
      for (const [year, group] of groups) {
        group.section.hidden = Boolean(selected && year !== selected);
      }
    });
  }

  async function loadEvents() {
    const url = new URL(csvUrl);
    url.searchParams.set('_', Date.now());
    try {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Event CSV returned HTTP ' + response.status);
      const events = readEvents(await response.text());
      showEventsByYear(events);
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
