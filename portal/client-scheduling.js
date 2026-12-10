(() => {
  'use strict';

  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const dayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
  const timeLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const daysShown = 5;
  const timesShown = 9;

  function addDays(date, count) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);
  }

  function localDay(date) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2, '0')).join('-');
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function control(label, action, className) {
    const button = element('button', label, className);
    button.type = 'button';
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

  function mount({ root, client, isCurrent }) {
    root.innerHTML = `
      <section class="rva-appointments" aria-labelledby="rva-appointments-heading">
        <h1 id="rva-appointments-heading">Booking &amp; Appointments</h1>
        <div class="rva-appointment-tabs" role="group" aria-label="Appointment views">
          <button type="button" aria-pressed="true" aria-controls="rva-upcoming" data-upcoming-tab>Upcoming</button>
          <button type="button" aria-pressed="false" aria-controls="rva-booking" data-book-tab disabled>Book Now</button>
        </div>
        <div id="rva-upcoming" data-upcoming>
          <ul class="rva-appointment-list" aria-label="Upcoming appointments" data-appointments></ul>
          <p class="rva-appointment-card" data-no-appointments hidden>No upcoming appointments.</p>
        </div>
        <form id="rva-booking" data-booking-form hidden>
          <h2 data-booking-title tabindex="-1" hidden>Reschedule appointment</h2>
          <section class="rva-appointment-card rva-booking-host" aria-label="Booking details">
            <div class="rva-booking-identity">
              <span aria-hidden="true" data-host-initials></span>
              <div><strong data-host-name></strong><span data-host-role></span></div>
            </div>
            <p data-host-help>Choose an open block for instant booking or request a time outside open hours.</p>
            <div class="rva-booking-selectors">
              <label>Appointment type<select data-purpose required></select></label>
              <label data-host-field>Host<select data-host required></select></label>
            </div>
          </section>
          <section class="rva-appointment-card" aria-labelledby="rva-select-date">
            <div class="rva-booking-date-heading">
              <h2 id="rva-select-date">Select a Date</h2>
              <div class="rva-booking-date-header">
                <button type="button" aria-label="Previous five days" data-prev-days>‹</button>
                <span data-date-range></span>
                <button type="button" aria-label="Next five days" data-next-days>›</button>
              </div>
            </div>
            <div class="rva-booking-dates" role="group" aria-label="Appointment date" data-days></div>
            <div class="rva-booking-times">
              <h2 id="rva-select-time">Available Times</h2>
              <div class="rva-booking-slots" role="group" aria-labelledby="rva-select-time" data-slots></div>
              <p class="rva-booking-slot-state" role="status" data-slot-status></p>
              <button class="rva-booking-secondary" type="button" data-more-times hidden>Show more times</button>
            </div>
            <div data-questions></div>
          </section>
          <ul class="rva-appointment-list" aria-label="Pending requests" data-pending-appointments hidden></ul>
          <p class="rva-booking-policy" data-booking-policy>Unapproved requests auto-decline after 45 minutes.</p>
          <div class="rva-appointment-actions">
            <button class="rva-booking-confirm" type="submit" disabled>Confirm Booking</button>
          </div>
        </form>
        <p class="rva-booking-feedback" role="status" data-appointment-status></p>
        <button class="rva-booking-secondary" type="button" data-retry-appointments hidden>Reload appointments</button>
      </section>`;

    const part = name => root.querySelector(`[data-${name}]`);
    const appointments = part('appointments');
    const pendingAppointments = part('pending-appointments');
    const upcomingTab = part('upcoming-tab');
    const bookTab = part('book-tab');
    const retry = part('retry-appointments');
    const form = part('booking-form');
    const confirm = form.querySelector('button[type=submit]');
    const purposeSelect = part('purpose');
    const hostSelect = part('host');
    const questions = part('questions');
    const slotStatus = part('slot-status');
    const slotList = part('slots');
    const feedback = part('appointment-status');
    const days = part('days');
    const params = new URLSearchParams(window.location.search);
    let openFromLink = params.get('open') === '1' ? { purposeId: params.get('purpose'), hostId: params.get('host') } : null;
    let openOnly = false;
    let purposes = [];
    let slots = [];
    let replacing = null;
    let submitting = false;
    let slotVersion = 0;
    let loadVersion = 0;
    let snapshot = '';
    let windowStart = addDays(new Date(), 0);
    let selectedDay = windowStart;
    let selectedSlot = null;
    let allTimes = false;

    async function call(name, args) {
      const { data, error } = await client.rpc(`rva_scheduling_member_${name}`, args);
      if (error) throw error;
      return data;
    }

    function closeForm() {
      slotVersion += 1;
      slots = [];
      selectedSlot = null;
      form.hidden = true;
      part('upcoming').hidden = false;
      upcomingTab.setAttribute('aria-pressed', 'true');
      bookTab.setAttribute('aria-pressed', 'false');
      replacing = null;
    }

    async function load({ message = '', background = false } = {}) {
      const version = ++loadVersion;
      if (!background) {
        retry.hidden = true;
        feedback.textContent = 'Loading appointments…';
      }
      try {
        const data = await call('workspace', { p_include_three_way: true });
        if (!isCurrent() || version !== loadVersion) return;
        purposes = data.purposes || [];
        const rows = data.appointments || [];
        const result = JSON.stringify(data);
        if (snapshot !== result) {
          appointments.replaceChildren(...rows.map(row => appointmentRow(row, true)));
          const requests = rows.filter(row => row.status === 'requested');
          pendingAppointments.replaceChildren(...requests.map(row => appointmentRow(row, false)));
          pendingAppointments.hidden = !requests.length;
          part('no-appointments').hidden = Boolean(rows.length);
          bookTab.disabled = !purposes.length;
          snapshot = result;
        }
        if (openFromLink && purposes.length) {
          showForm(null, openFromLink);
          openFromLink = null;
        }
        if (!background) feedback.textContent = message;
      } catch {
        if (!isCurrent() || version !== loadVersion || background) return;
        if (!snapshot) bookTab.disabled = true;
        retry.hidden = false;
        feedback.textContent = message
          ? `${message} Reload to refresh your appointments.`
          : 'Appointments could not be loaded.';
      }
    }

    function appointmentRow(appointment, manage) {
      const row = element('li', '', 'rva-appointment-card rva-booked-appointment');
      const isPending = appointment.status === 'requested';
      const heading = element('div', '', 'rva-booked-appointment-heading');
      const title = element('h2', isPending ? 'Pending Request' : appointment.title);
      heading.append(title);
      if (isPending) heading.append(element('span', 'Pending', 'rva-booking-pending-badge'));
      row.append(heading);
      const start = element('time', dateTime.format(new Date(appointment.starts_at)));
      start.dateTime = appointment.starts_at;
      row.append(start);
      if (isPending) {
        const approver = appointment.host_name || 'the host';
        row.append(element('p', `${appointment.title} · Your appointment request is awaiting approval from ${approver}.`));
      } else {
        const details = [appointment.host_name, appointment.location].filter(Boolean).join(' · ');
        if (details) row.append(element('p', details));
      }
      const actions = element('div', '', 'rva-appointment-actions');
      const meeting = isPending ? null : secureLink(appointment.meeting_url);
      if (meeting) {
        const join = element('a', 'Join Call', 'rva-booking-secondary');
        join.href = meeting;
        join.target = '_blank';
        join.rel = 'noopener noreferrer';
        actions.append(join);
      }
      if (manage && appointment.can_manage) {
        const canReschedule = purposes.some(purpose => purpose.id === appointment.purpose_id
          && purpose.hosts.some(host => host.user_id === appointment.host_id));
        if (canReschedule) {
          actions.append(control('Reschedule', () => showForm(appointment), 'rva-booking-secondary'));
        }
        actions.append(control('Cancel', () => {
          if (!submitting && window.confirm('Cancel this appointment?')) void change(appointment);
        }, 'rva-booking-secondary'));
      }
      if (actions.childElementCount) row.append(actions);
      return row;
    }

    function updateSubmit() {
      const requesting = selectedSlot?.booking_mode === 'request';
      confirm.disabled = submitting || !selectedSlot;
      confirm.textContent = replacing ? 'Confirm New Time' : requesting ? 'Send Request' : 'Confirm Booking';
    }

    function renderSlots() {
      const visible = slots.filter(slot => localDay(new Date(slot.starts_at)) === localDay(selectedDay));
      const shown = allTimes ? visible : visible.slice(0, timesShown);
      slotList.replaceChildren(...shown.map(slot => {
        const time = timeLabel.format(new Date(slot.starts_at));
        const request = slot.booking_mode === 'request';
        const button = control(time, () => {
          selectedSlot = slot;
          for (const choice of slotList.children) choice.setAttribute('aria-pressed', String(choice === button));
          updateSubmit();
        });
        if (request) button.append(element('small', 'Request'));
        button.setAttribute('aria-pressed', String(slot === selectedSlot));
        return button;
      }));
      part('more-times').hidden = allTimes || visible.length <= timesShown;
      slotStatus.textContent = visible.length ? '' : 'No available times on this date.';
    }

    async function showSlots() {
      const version = ++slotVersion;
      selectedSlot = null;
      slots = [];
      slotList.replaceChildren();
      part('more-times').hidden = true;
      updateSubmit();
      if (!purposeSelect.value || !hostSelect.value) {
        slotStatus.textContent = 'Choose an appointment type and host.';
        return;
      }
      slotStatus.textContent = 'Loading times…';
      try {
        const data = await call('slots', {
          p_purpose_id: purposeSelect.value,
          p_host_user_id: hostSelect.value,
          p_range_start: windowStart.toISOString(),
          p_range_end: addDays(windowStart, daysShown).toISOString(),
          ...(replacing ? { p_booking_id: replacing.id } : {}),
        });
        if (!isCurrent() || version !== slotVersion) return;
        slots = (data || []).filter(slot => (
          (!openOnly && !replacing || slot.booking_mode !== 'request')
          && (!replacing || Date.parse(slot.starts_at) !== Date.parse(replacing.starts_at))
        ));
        renderSlots();
      } catch {
        if (!isCurrent() || version !== slotVersion) return;
        slotStatus.textContent = 'Times could not be loaded. Choose a date to try again.';
      }
    }

    function renderDays() {
      const end = addDays(windowStart, daysShown - 1);
      const firstMonth = monthLabel.format(windowStart);
      const lastMonth = monthLabel.format(end);
      part('date-range').textContent = firstMonth === lastMonth ? firstMonth : `${firstMonth} – ${lastMonth}`;
      part('prev-days').disabled = windowStart <= addDays(new Date(), 0);
      part('next-days').disabled = windowStart >= addDays(new Date(), 365);
      days.replaceChildren(...Array.from({ length: daysShown }, (_, index) => {
        const day = addDays(windowStart, index);
        const button = control('', () => {
          selectedDay = day;
          selectedSlot = null;
          allTimes = false;
          for (const choice of days.children) choice.setAttribute('aria-pressed', String(choice === button));
          updateSubmit();
          void showSlots();
        });
        button.setAttribute('aria-label', dateLabel.format(day));
        button.setAttribute('aria-pressed', String(localDay(day) === localDay(selectedDay)));
        button.append(element('span', dayName.format(day)), element('strong', String(day.getDate())));
        return button;
      }));
    }

    function moveDays(count) {
      const today = addDays(new Date(), 0);
      const next = addDays(windowStart, count);
      windowStart = next < today ? today : next;
      selectedDay = windowStart;
      allTimes = false;
      renderDays();
      void showSlots();
    }

    function showHost() {
      const purpose = purposes.find(row => row.id === purposeSelect.value);
      const host = purpose?.hosts.find(row => row.user_id === hostSelect.value);
      const names = (host?.display_name || '').trim().split(/\s+/).filter(Boolean);
      part('host-initials').textContent = names.slice(0, 2).map(name => Array.from(name)[0]).join('').toUpperCase();
      part('host-name').textContent = host?.display_name || 'Host unavailable';
      part('host-role').textContent = host?.role_label || ({ founder: 'Founder', coach: 'Coach', team: 'Team member' })[host?.host_type] || '';
      part('host-help').textContent = replacing
        ? 'Choose an open block to change your appointment.'
        : openOnly ? 'Choose an open block to book instantly.'
          : 'Choose an open block for instant booking or request a time outside open hours.';
      allTimes = false;
      void showSlots();
    }

    function showPurpose(preferredHost) {
      const purpose = purposes.find(row => row.id === purposeSelect.value);
      const hosts = (purpose?.hosts || []).filter(host => !replacing || host.user_id === replacing.host_id);
      hostSelect.replaceChildren(...hosts.map(host => new Option(host.display_name, host.user_id)));
      if (hosts.some(host => host.user_id === preferredHost)) hostSelect.value = preferredHost;
      part('host-field').hidden = hosts.length <= 1;
      questions.replaceChildren();
      if (!replacing) {
        for (const question of purpose?.preparation_questions || []) {
          const label = element('label', question.label);
          const input = element('textarea');
          input.name = question.key;
          input.required = Boolean(question.required);
          input.maxLength = 2000;
          input.rows = 2;
          label.append(input);
          questions.append(label);
        }
      }
      showHost();
    }

    function showForm(appointment = null, linkedSelection = null) {
      if (submitting || (!appointment && !form.hidden && !replacing)) return;
      const choices = purposes.filter(purpose => !appointment || purpose.id === appointment.purpose_id);
      if (!choices.length) return;
      replacing = appointment;
      openOnly = Boolean(linkedSelection);
      form.hidden = false;
      part('upcoming').hidden = true;
      upcomingTab.setAttribute('aria-pressed', 'false');
      bookTab.setAttribute('aria-pressed', 'true');
      part('booking-title').hidden = !appointment;
      part('booking-policy').hidden = Boolean(appointment);
      purposeSelect.replaceChildren(...choices.map(purpose => new Option(purpose.title, purpose.id)));
      if (choices.some(purpose => purpose.id === linkedSelection?.purposeId)) {
        purposeSelect.value = linkedSelection.purposeId;
      }
      purposeSelect.disabled = hostSelect.disabled = Boolean(appointment);
      windowStart = addDays(new Date(), 0);
      selectedDay = windowStart;
      renderDays();
      showPurpose(linkedSelection?.hostId);
      if (appointment) part('booking-title').focus();
    }

    async function change(appointment, startsAt = null) {
      if (submitting) return;
      submitting = true;
      updateSubmit();
      feedback.textContent = startsAt ? 'Rescheduling…' : 'Cancelling…';
      try {
        await call('change', { p_booking_id: appointment.id, p_starts_at: startsAt });
        if (!isCurrent()) return;
        closeForm();
        await load({ message: startsAt ? 'Appointment rescheduled.' : 'Appointment cancelled.' });
        if (isCurrent()) upcomingTab.focus();
      } catch {
        if (isCurrent()) {
          feedback.textContent = startsAt
            ? 'Rescheduling could not be confirmed. Reload to check your appointments.'
            : 'Cancellation could not be confirmed. Reload and try again.';
          retry.hidden = false;
        }
      } finally {
        submitting = false;
        if (isCurrent()) updateSubmit();
      }
    }

    upcomingTab.addEventListener('click', () => {
      if (submitting) return;
      closeForm();
      void load({ background: true });
    });
    bookTab.addEventListener('click', () => showForm());
    retry.addEventListener('click', () => void load());
    purposeSelect.addEventListener('change', () => showPurpose());
    hostSelect.addEventListener('change', showHost);
    part('prev-days').addEventListener('click', () => moveDays(-daysShown));
    part('next-days').addEventListener('click', () => moveDays(daysShown));
    part('more-times').addEventListener('click', () => {
      allTimes = true;
      renderSlots();
      slotList.children[timesShown]?.focus();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!isCurrent() || submitting || !selectedSlot || !form.reportValidity()) return;
      if (replacing) {
        await change(replacing, selectedSlot.starts_at);
        return;
      }
      submitting = true;
      updateSubmit();
      feedback.textContent = 'Submitting appointment…';
      try {
        const appointment = await call('book', {
          p_purpose_id: purposeSelect.value,
          p_host_user_id: hostSelect.value,
          p_starts_at: selectedSlot.starts_at,
          p_answers: Object.fromEntries([...questions.querySelectorAll('textarea')]
            .map(input => [input.name, input.value.trim()])),
        });
        if (!isCurrent()) return;
        closeForm();
        const message = appointment.status === 'requested' ? 'Appointment requested.' : 'Appointment booked.';
        await load({ message });
        if (isCurrent()) upcomingTab.focus();
      } catch {
        if (!isCurrent()) return;
        await showSlots();
        if (!isCurrent()) return;
        feedback.textContent = 'Booking could not be confirmed. Check your appointments before retrying.';
        retry.hidden = false;
      } finally {
        submitting = false;
        if (isCurrent()) updateSubmit();
      }
    });

    const timer = window.setInterval(() => {
      if (!document.hidden && !submitting) void load({ background: true });
    }, 30_000);
    void load();
    return () => {
      window.clearInterval(timer);
      root.replaceChildren();
    };
  }

  window.RVAClientScheduling = { mount };
})();
