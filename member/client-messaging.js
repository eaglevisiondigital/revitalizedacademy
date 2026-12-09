(() => {
  'use strict';

  const messageDate = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium', timeStyle: 'short',
  });

  function messageRow(message) {
    const row = document.createElement('li');
    row.className = message.is_mine ? 'rva-message rva-message-mine' : 'rva-message';

    const label = document.createElement('strong');
    label.textContent = message.is_mine ? 'You' : message.sender_display_name?.trim() || 'Your care team';
    const time = document.createElement('time');
    time.dateTime = message.created_at;
    time.textContent = messageDate.format(new Date(message.created_at));
    const body = document.createElement('p');
    body.textContent = message.body;
    const portrait = !message.is_mine && window.RVAClientShell?.portrait(message.sender_portrait_url);
    if (portrait) row.append(portrait);
    const copy = document.createElement('div');
    copy.className = 'rva-message-copy';
    copy.append(label, time, body);
    row.append(copy);
    return row;
  }

  function mount({ root, client, isCurrent }) {
    root.innerHTML = `
      <section class="rva-message-panel" aria-labelledby="rva-care-team-title">
        <div class="rva-client-pills" aria-label="Coaching sections">
          <span aria-current="page">My Coach</span><a href="/member/app/#appointments">Appointments</a>
        </div>
        <section class="rva-message-appointment" data-message-appointment aria-labelledby="rva-message-appointment-title" hidden>
          <h2 id="rva-message-appointment-title">Next Appointment</h2>
        </section>
        <header class="rva-message-header">
          <h2 id="rva-care-team-title">Recent Messages</h2>
          <button type="button" data-message-refresh>Refresh messages</button>
        </header>
        <button type="button" data-message-older hidden>Load earlier messages</button>
        <p class="rva-message-empty" data-message-empty></p>
        <ol class="rva-message-list" aria-label="Conversation" data-message-list hidden></ol>
        <form class="rva-message-form" data-message-form hidden>
          <label for="rva-message-body">Write a message</label>
          <textarea id="rva-message-body" rows="3" maxlength="8000" required></textarea>
          <button type="submit">Send message</button>
        </form>
        <p class="rva-message-status" role="status" aria-live="polite" data-message-status></p>
      </section>`;

    const appointment = root.querySelector('[data-message-appointment]');
    const nextAppointment = window.RVAClientScheduling?.showNext?.({ panel: appointment, client, isCurrent })
      .catch(() => null);

    const refresh = root.querySelector('[data-message-refresh]');
    const older = root.querySelector('[data-message-older]');
    const empty = root.querySelector('[data-message-empty]');
    const list = root.querySelector('[data-message-list]');
    const form = root.querySelector('[data-message-form]');
    const input = form.querySelector('textarea');
    const send = form.querySelector('button');
    const status = root.querySelector('[data-message-status]');
    let cursor = null;
    let pending = null;
    let sending = false;
    let loading = false;

    function renderState(notice, error = false) {
      status.textContent = notice;
      status.classList.toggle('rva-message-error', error);
    }

    async function load(earlier = false, sent = false) {
      if (!isCurrent() || loading) return;
      loading = true;
      refresh.disabled = older.disabled = send.disabled = true;
      if (!sent) renderState('Loading messages…');

      try {
        const { data, error } = await client.rpc('get_my_client_migration_messages', {
          p_before_at: earlier ? cursor?.created_at : null,
          p_before_id: earlier ? cursor?.id : null,
        });
        if (!isCurrent()) return;
        if (error) throw error;

        if (!earlier || !data.conversation_available) list.replaceChildren();
        const rows = data.messages || [];
        void nextAppointment?.then(next => {
          if (!next || !isCurrent() || appointment.querySelector('.rva-message-coach-photo')) return;
          const sender = rows.find(message => message.sender_display_name === next.host_name && message.sender_portrait_url);
          const boardAppointment = window.RVA_ENV?.environment === 'staging' &&
            next.id === '27700000-0000-4000-8000-000000000017';
          const image = boardAppointment ? '/assets/images/board-coaching-appointment.png' : sender?.sender_portrait_url;
          if (!image) return;
          const portrait = window.RVAClientShell?.portrait(image);
          if (!portrait) return;
          portrait.classList.add('rva-message-coach-photo');
          appointment.querySelector('h2').after(portrait);
        });
        list.prepend(...rows.map(messageRow));
        list.hidden = !list.childElementCount;
        cursor = data.has_older ? rows[0] : null;
        older.hidden = !cursor;
        form.hidden = !data.conversation_available;
        empty.hidden = data.conversation_available && !list.hidden;
        empty.textContent = data.conversation_available
          ? 'No messages yet.'
          : 'Your conversation will appear when your care team is assigned.';
        if (!earlier) list.scrollTop = list.scrollHeight;
        renderState(sent ? 'Message sent.' : '');
      } catch (error) {
        if (!isCurrent()) return;
        if (error?.code === '42501') {
          list.replaceChildren();
          list.hidden = form.hidden = older.hidden = true;
          empty.textContent = '';
          input.value = '';
          pending = null;
        }
        renderState(sent ? 'Message sent. Refresh to see it in the conversation.'
          : 'Messages could not be loaded. Try refreshing.', !sent);
      } finally {
        loading = false;
        if (isCurrent()) refresh.disabled = older.disabled = send.disabled = sending;
      }
    }

    refresh.addEventListener('click', () => load());
    older.addEventListener('click', () => load(true));
    input.addEventListener('input', () => {
      if (pending && pending.body !== input.value.trim()) pending = null;
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = input.value.trim();
      if (!body || form.hidden || !isCurrent() || sending || loading) return;

      pending ||= { body, id: crypto.randomUUID() };
      sending = true;
      refresh.disabled = older.disabled = send.disabled = input.disabled = true;
      renderState('Sending…');
      try {
        const { error } = await client.rpc('send_my_client_migration_message', {
          p_request_id: pending.id,
          p_body: pending.body,
        });
        if (!isCurrent()) return;
        if (error) throw error;
        input.value = '';
        pending = null;
        await load(false, true);
      } catch (error) {
        if (!isCurrent()) return;
        if (error?.code === '42501') {
          await load();
          renderState('Your conversation is no longer available.', true);
        } else {
          renderState('Message could not be sent. Try again.', true);
        }
      } finally {
        sending = false;
        if (isCurrent()) refresh.disabled = older.disabled = send.disabled = input.disabled = false;
      }
    });

    return load();
  }

  window.RvaClientMessaging = { mount };
})();
