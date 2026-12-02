const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, tick } = require('./helpers/member-health-fixture.cjs');

const habitId = 'assigned-habit';
const habitTitle = 'Walk after lunch';
const target = 2;

function memberFixture(t, handler) {
  let logged = false;
  const member = fixture({
    core: true,
    skipHealth: true,
    overrides: {
      my_app_bootstrap_v2: () => ({
        data: {
          access: {},
          daily_actions: {
            habit_count: 1,
            habits_completed_today: Number(logged),
            habits: [{ habit_id: habitId, title: habitTitle, target, completed_today: logged }]
          }
        }
      }),
      my_habits: () => ({
        data: [{
          id: habitId, title: habitTitle, status: 'active', frequency: 'daily',
          target_per_period: target, today_value: logged ? target : 0
        }]
      }),
      check_in_my_habit: async () => {
        const result = handler ? await handler() : { data: 'checkin-id' };
        if (!result.error) logged = true;
        return result;
      }
    }
  });
  member.w.alert = () => {};
  t.after(member.close);
  return member;
}

for (const selector of ['#rm-today-habits', '#rm-habits']) {
  test(`assigned habit check-in from ${selector} refreshes both member surfaces`, async t => {
    const member = memberFixture(t);
    await tick();
    const habit = member.d.querySelector(selector);
    assert.match(habit.textContent, /Walk after lunch/);
    member.el('rm-today-status').textContent = 'Meal completed.';
    habit.querySelector('button').click();
    await tick();

    const calls = member.calls.filter(call => call.name === 'check_in_my_habit');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].args.p_habit_id, habitId);
    assert.equal(calls[0].args.p_value, target);
    assert.equal(calls[0].args.p_note, null);
    assert.match(calls[0].args.p_checkin_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(member.d.querySelector('#rm-today-habits button').textContent, 'Done');
    assert.match(member.d.querySelector('#rm-habits button').textContent, /Logged Today/);
    assert.equal(member.d.querySelector('#rm-habits button').disabled, true);
    assert.equal(member.el('rm-today-status').textContent, 'Meal completed.');
  });
}

test('an in-flight habit check-in accepts one click and can be retried after failure', async t => {
  let finish;
  const member = memberFixture(t, () => new Promise(resolve => { finish = resolve; }));
  await tick();
  const button = member.d.querySelector('#rm-today-habits button');
  button.click();
  button.click();
  member.d.querySelector('#rm-habits button').click();
  assert.equal(member.calls.filter(call => call.name === 'check_in_my_habit').length, 1);
  assert.equal(button.disabled, true);
  finish({ error: { message: 'Synthetic check-in transport failure' } });
  await tick();
  assert.equal(button.disabled, false);
  assert.match(member.el('rm-today-habit-status').textContent, /Try again/);
  button.click();
  finish({ data: 'checkin-id' });
  await tick();
  assert.equal(member.d.querySelector('#rm-today-habits button').textContent, 'Done');
});

test('a late habit check-in response cannot reload a signed-out member dashboard', async t => {
  let finish;
  const member = memberFixture(t, () => new Promise(resolve => { finish = resolve; }));
  await tick();
  member.d.querySelector('#rm-today-habits button').click();
  member.emit('SIGNED_OUT', null);
  await tick();
  const callsAfterLogout = member.calls.length;
  finish({ data: 'checkin-id' });
  await tick();
  assert.equal(member.calls.length, callsAfterLogout);
  assert.equal(member.el('rm-today-habit-status').textContent, '');
  assert.equal(member.el('rm-today-habits').textContent, '');
  assert.equal(member.el('rm-habits').textContent, '');
});
