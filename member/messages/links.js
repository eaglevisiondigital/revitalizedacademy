(() => {
  'use strict';

  // Preserve balanced parentheses and IPv6 brackets inside a URL. Leave any
  // enclosing punctuation in the message as ordinary text.
  function withoutPunctuation(token) {
    const excess = {};
    for (const [open, close] of ['()', '[]', '{}']) {
      excess[close] = token.split(close).length - token.split(open).length;
    }
    let end = token.length;
    while (end) {
      const char = token[end - 1];
      if (excess[char] > 0) excess[char]--;
      else if (!/[.,!?;:']/.test(char)) break;
      end--;
    }
    return token.slice(0, end);
  }

  window.RVAMessageText = (value, { preview = false, visibleLength } = {}) => {
    const text = String(value ?? '');
    const end = visibleLength ?? text.length;
    const result = document.createDocumentFragment();
    // A URL ending at a database preview boundary may be missing its tail.
    // Never send the reader to a guessed destination.
    const clipped = preview && [180, 220].includes(Array.from(text).length);
    let cursor = 0;
    for (const match of text.matchAll(/https?:\/\/[^\s<>"“”‘’]+/gi)) {
      const start = match.index;
      if (start >= end) break;
      if (start && !/[\s([{"'“‘<]/.test(text[start - 1])) continue;
      if (text[start - 2] === '=' && /["']/.test(text[start - 1])) continue;
      if (clipped && start + match[0].length === text.length) continue;
      const label = withoutPunctuation(match[0]);
      if (/[\x00-\x1f\\]/.test(label) || /^https?:\/\/\//i.test(label)) continue;
      let url;
      try { url = new URL(label); } catch { continue; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;

      const link = document.createElement('a');
      link.textContent = label.slice(0, end - start);
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      result.append(text.slice(cursor, start), link);
      cursor = start + label.length;
    }
    result.append(text.slice(cursor, end));
    return result;
  };

  // Recent messages and migrated accounts have the full body, unlike the
  // inbox views. Limit the excerpt, but keep the original link destination.
  window.RVAMessageExcerpt = value => {
    const visible = Array.from(value).slice(0, 180).join('');
    const result = window.RVAMessageText(value, { visibleLength: visible.length });
    if (visible.length < value.length) result.append('…');
    return result;
  };

  // Only resolve a possibly clipped final URL. Use the same participant-scoped
  // message read as the thread, and keep the inbox's original visible text.
  window.RVAMessagePreview = async (target, row, client) => {
    const visible = row.last_message_preview || '';
    target.append(window.RVAMessageText(visible, { preview: true }));
    if (!row.last_message_at || ![180, 220].includes(Array.from(visible).length) ||
        !/https?:\/\/[^\s<>"“”‘’]+$/i.test(visible)) return;
    try {
      const { data, error } = await client.from('member_messages').select('body')
        .eq('conversation_id', row.conversation_id).eq('created_at', row.last_message_at)
        .is('deleted_at', null).maybeSingle();
      if (!error && target.isConnected && data?.body?.startsWith(visible)) {
        target.replaceChildren(window.RVAMessageText(data.body, { visibleLength: visible.length }));
      }
    } catch {
      // Keep the readable preview if the complete URL is unavailable.
    }
  };
})();
