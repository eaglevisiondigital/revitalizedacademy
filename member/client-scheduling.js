(() => {
  'use strict';

  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  function localDay(date = new Date()) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2, '0')).join('-');
  }

  function control(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }

  function secureLink(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }

  function joinLink(appointment) {
    const meeting = secureLink(appointment.meeting_url);
    if (!meeting) return null;
    const join = document.createElement('a');
    join.href = meeting;
    join.target = '_blank';
    join.rel = 'noopener noreferrer';
    join.textContent = 'Join Call';
    return join;
  }

  async function showNext({ panel, client, isCurrent }) {
    const { data, error } = await client.rpc('rva_scheduling_member_workspace');
    if (!isCurrent() || error) return;
    const next = (data?.appointments || [])
      .filter(appointment => Number.isFinite(Date.parse(appointment.starts_at)) && Date.parse(appointment.starts_at) > Date.now())
      .sort((left, right) => Date.parse(left.starts_at) - Date.parse(right.starts_at))[0];
    if (!next) return;
    const title = document.createElement('strong');
    title.textContent = next.title;
    const detail = document.createElement('time');
    detail.dateTime = next.starts_at;
    detail.textContent = dateTime.format(new Date(next.starts_at));
    const host = document.createElement('p');
    host.textContent = [next.host_name, next.status === 'requested' ? 'Awaiting confirmation' : next.location]
      .filter(Boolean).join(' · ');
    panel.append(title, detail, host);
    const join = joinLink(next);
    if (join) panel.append(join);
    panel.hidden = false;
    return next;
  }

  function mount({ root, client, isCurrent }) {
    root.innerHTML = `
      <section class="rva-appointments" aria-labelledby="rva-appointment-list-heading">
        <nav aria-label="Coaching sections"><a href="/member/app/#messages">My Coach</a><span aria-current="page">Appointments</span></nav>
        <h2 id="rva-appointment-list-heading">Upcoming appointments</h2>
        <ul data-appointments></ul>
        <p data-no-appointments hidden>No upcoming appointments.</p>
        <button type="button" data-book-appointment hidden>Book an appointment</button>
        <form data-booking-form hidden>
          <h2 data-booking-title>Book an appointment</h2>
          <label>Appointment type<select data-purpose required></select></label>
          <label>Coach<select data-host required></select></label>
          <label>Show times from<input type="date" data-day required></label>
          <label>Available time<select data-slot required></select></label>
          <div data-questions></div>
          <div class="rva-appointment-actions">
            <button type="submit" disabled>Confirm booking</button>
            <button type="button" data-close-booking>Back</button>
          </div>
        </form>
        <p data-appointment-status role="status"></p>
        <button type="button" data-retry-appointments hidden>Reload appointments</button>
      </section>`;

    const element = name => root.querySelector(`[data-${name}]`);
    const appointments = element('appointments');
    const open = element('book-appointment');
    const retry = element('retry-appointments');
    const form = element('booking-form');
    const confirm = form.querySelector('button[type=submit]');
    const purposeSelect = element('purpose');
    const hostSelect = element('host');
    const slotSelect = element('slot');
    const questions = element('questions');
    const date = element('day');
    const feedback = element('appointment-status');
    let purposes = [];
    let slots = [];
    let replacing = null;
    let pending = false;
    let slotVersion = 0;

    async function call(name, args) {
      const { data, error } = await client.rpc(name, args);
      if (error) throw error;
      return data;
    }

    function closeForm() {
      slotVersion += 1;
      slots = [];
      form.hidden = true;
      replacing = null;
    }

    async function load(message = '') {
      retry.hidden = true;
      feedback.textContent = 'Loading appointments…';
      try {
        const data = await call('rva_scheduling_member_workspace');
        if (!isCurrent()) return;
        purposes = data.purposes || [];
        appointments.replaceChildren(...(data.appointments || []).map(appointmentRow));
        element('no-appointments').hidden = !!appointments.childElementCount;
        open.hidden = !purposes.length;
        feedback.textContent = message;
      } catch {
        if (!isCurrent()) return;
        appointments.replaceChildren();
        element('no-appointments').hidden = true;
        open.hidden = true;
        retry.hidden = false;
        feedback.textContent = message
          ? `${message} Reload to refresh your appointments.`
          : 'Appointments could not be loaded.';
      }
    }

    function appointmentRow(appointment) {
      const row = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = appointment.title;
      const detail = document.createElement('span');
      detail.textContent = [appointment.host_name, dateTime.format(new Date(appointment.starts_at)),
        appointment.status === 'requested' ? 'Awaiting confirmation' : appointment.location]
        .filter(Boolean).join(' · ');
      const actions = document.createElement('div');
      actions.className = 'rva-appointment-actions';
      const join = joinLink(appointment);
      if (join) actions.append(join);
      if (appointment.can_manage) {
        const canReschedule = purposes.some(purpose => purpose.id === appointment.purpose_id
          && purpose.hosts.some(host => host.user_id === appointment.host_id));
        if (canReschedule) actions.append(control('Reschedule', () => showForm(appointment)));
        actions.append(control('Cancel', () => {
          if (!pending && window.confirm('Cancel this appointment?')) void change(appointment);
        }));
      }
      row.append(title, detail, actions);
      return row;
    }

    async function showSlots() {
      const version = ++slotVersion;
      slots = [];
      slotSelect.replaceChildren(new Option('Loading times…', ''));
      confirm.disabled = true;
      if (!date.value || !date.validity.valid || !hostSelect.value) {
        slotSelect.replaceChildren(new Option('Choose a date and coach', ''));
        return;
      }
      const first = new Date(`${date.value}T00:00:00`);
      const last = new Date(first);
      last.setDate(last.getDate() + 7);
      feedback.textContent = '';
      try {
        const data = await call('rva_scheduling_list_slots', {
          p_purpose_id: purposeSelect.value, p_host_user_id: hostSelect.value,
          p_range_start: first.toISOString(), p_range_end: last.toISOString(),
        });
        if (!isCurrent() || version !== slotVersion) return;
        slots = (data || []).filter(slot => !replacing || (
          slot.booking_mode !== 'request'
          && Date.parse(slot.starts_at) !== Date.parse(replacing.starts_at)
        ));
        slotSelect.replaceChildren(new Option(slots.length ? 'Choose a time' : 'No times this week', ''),
          ...slots.map(slot => new Option(dateTime.format(new Date(slot.starts_at))
            + (slot.booking_mode === 'request' ? ' · Request' : ''), slot.starts_at)));
      } catch {
        if (!isCurrent() || version !== slotVersion) return;
        slotSelect.replaceChildren(new Option('Times unavailable', ''));
        feedback.textContent = 'Times could not be loaded. Choose another date to retry.';
      }
    }

    function showPurpose() {
      const purpose = purposes.find(row => row.id === purposeSelect.value);
      const hosts = (purpose?.hosts || []).filter(host => !replacing || host.user_id === replacing.host_id);
      hostSelect.replaceChildren(...hosts.map(host => new Option(host.display_name, host.user_id)));
      questions.replaceChildren();
      if (!replacing) {
        for (const question of purpose?.preparation_questions || []) {
          const label = document.createElement('label');
          label.textContent = question.label;
          const input = document.createElement('textarea');
          input.name = question.key;
          input.required = !!question.required;
          input.maxLength = 2000;
          input.rows = 2;
          label.append(input);
          questions.append(label);
        }
      }
      void showSlots();
    }

    function showForm(appointment = null) {
      if (pending) return;
      replacing = appointment;
      const choices = purposes.filter(purpose => !appointment || purpose.id === appointment.purpose_id);
      if (!choices.length) return;
      form.hidden = false;
      element('booking-title').textContent = appointment ? 'Reschedule appointment' : 'Book an appointment';
      purposeSelect.replaceChildren(...choices.map(purpose => new Option(purpose.title, purpose.id)));
      purposeSelect.disabled = hostSelect.disabled = !!appointment;
      date.min = date.value = localDay();
      confirm.textContent = appointment ? 'Confirm new time' : 'Confirm booking';
      form.scrollIntoView({ block: 'nearest' });
      showPurpose();
    }

    async function change(appointment, startsAt = null) {
      if (pending) return;
      pending = true;
      confirm.disabled = true;
      feedback.textContent = startsAt ? 'Rescheduling…' : 'Cancelling…';
      try {
        await call('rva_scheduling_member_change', {
          p_booking_id: appointment.id, p_starts_at: startsAt,
        });
        if (!isCurrent()) return;
        closeForm();
        await load(startsAt ? 'Appointment rescheduled.' : 'Appointment cancelled.');
      } catch {
        if (isCurrent()) feedback.textContent = startsAt
          ? 'Rescheduling could not be confirmed. Reload to check your appointments.'
          : 'Cancellation could not be confirmed. Reload and try again.';
        if (isCurrent()) retry.hidden = false;
      } finally {
        pending = false;
        if (isCurrent()) confirm.disabled = !slotSelect.value;
      }
    }

    open.addEventListener('click', () => showForm());
    retry.addEventListener('click', () => void load());
    element('close-booking').addEventListener('click', closeForm);
    purposeSelect.addEventListener('change', showPurpose);
    hostSelect.addEventListener('change', showSlots);
    date.addEventListener('change', showSlots);
    slotSelect.addEventListener('change', () => {
      confirm.disabled = !slotSelect.value || pending;
      if (!replacing) confirm.textContent = slots.find(slot => slot.starts_at === slotSelect.value)?.booking_mode === 'request'
        ? 'Request appointment' : 'Confirm booking';
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!isCurrent() || pending || !slotSelect.value) return;
      if (replacing) {
        await change(replacing, slotSelect.value);
        return;
      }

      pending = true;
      confirm.disabled = true;
      feedback.textContent = 'Submitting appointment…';
      try {
        const appointment = await call('rva_scheduling_member_book', {
          p_purpose_id: purposeSelect.value, p_host_user_id: hostSelect.value, p_starts_at: slotSelect.value,
          p_answers: Object.fromEntries([...questions.querySelectorAll('textarea')]
            .map(input => [input.name, input.value.trim()])),
        });
        if (!isCurrent()) return;
        closeForm();
        await load(appointment.status === 'requested' ? 'Appointment requested.' : 'Appointment booked.');
      } catch {
        if (!isCurrent()) return;
        await showSlots();
        if (isCurrent()) feedback.textContent = 'Booking could not be confirmed. Check your appointments before retrying.';
        if (isCurrent()) retry.hidden = false;
      } finally {
        pending = false;
        if (isCurrent()) confirm.disabled = !slotSelect.value;
      }
    });

    void load();
  }

  window.RVAClientScheduling = { mount, showNext };
})();
