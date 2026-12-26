// TEST #456 only. These read-only Academy exercises live exclusively in the
// function bundle. The published billing shell carries navigation labels only.
// The member never supplies a subject, lesson path, lookup URL or role.
const lessons = new Map([
  ['paid', {
    title: 'Weekly reflection',
    prompts: [
      'What worked well this week?',
      'What would you like to try next week?'
    ]
  }],
  ['programs', {
    title: 'Make a weekly plan',
    prompts: [
      'Choose one part of your routine you want to simplify. Describe a change small enough to try this week.',
      'Pick two days to practise. In your own calendar, pair the new step with something you already do on those days.',
      'Choose a day to reflect. Keep the step, change its timing or make it smaller based on what you learn.'
    ]
  }],
  ['workouts', {
    title: 'Prepare for a movement session',
    prompts: [
      'Pick a familiar activity that fits your existing plan and feels comfortable. Reserve a time and place for it.',
      'Think through setup, the activity itself and time to wind down. What do you want to have ready before you start?',
      'If your first time slot falls through, when else could you fit the session in?'
    ]
  }],
  ['habits', {
    title: 'Give a new habit a cue',
    prompts: [
      'Find a reliable cue in your day, like putting down your keys when you get home.',
      'Complete this sentence in your own words. After I ___, I will ___.',
      'Try it once. If you missed the cue, move a reminder to the place where you want to act.'
    ]
  }],
  ['nutrition', {
    title: 'Plan a simple meal',
    prompts: [
      'Select a meal you already enjoy that fits your needs. Check what you have and make a short list of missing ingredients.',
      'Pick one preparation step you can do ahead of time. Decide when it fits your week.',
      'Choose a backup meal for a busy day using what you already have.'
    ]
  }],
  ['progress', {
    title: 'Review one week of progress',
    prompts: [
      'Compare the days you planned to practise with the days you actually did. Look for one thing those days have in common.',
      'What helped on a day when your routine changed? What got in the way on a day you missed?',
      'Choose one adjustment to test and a date to review it.'
    ]
  }]
]);

export const academyOperations = Object.freeze([...lessons.keys()]);

// Caller has already verified the exact preview and synthetic Supabase identity.
// Use the same server-resolved subject for both reads. A stale positive status
// cannot grant access. The paid RPC rechecks the member role, active account,
// manual hold, agreement and current invoice. Replacement alone is insufficient.
export async function readAcademy({op, actor, summary, rpc}) {
  if (!lessons.has(op) || typeof actor !== 'string' ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(actor) ||
      summary?.role !== 'member' || summary.paid_access !== true ||
      !['current','grace'].includes(summary.state)) return null;

  const result = await rpc('paid', actor, {});
  if (result?.paid_access !== true) return null;
  const {title, prompts} = lessons.get(op);
  return {allowed: true, resource: {title, prompts: [...prompts]}};
}

// Build assertion only. Keep actual exercise text out of unguarded assets.
export function containsLessonText(text) {
  for (const lesson of lessons.values()) {
    if (lesson.prompts.some(prompt => text.includes(prompt))) return true;
  }
  return false;
}
