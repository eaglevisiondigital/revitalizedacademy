// Isolated copy of the application normalizer for the four fictional test cases.
export function applicationAnswers(body, answers) {
  const text = (value, max) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";
  const who = text(answers.enrollment_for, 20);
  const program = text(answers.program_interest, 160);
  // Disabled fields must clear an older choice on a reused workflow. The
  // answer column is non-null, including when a question did not apply.
  return {
    enrollment_for: who,
    completed_by_name: ["child", "spouse"].includes(who) ? text(answers.completed_by_name, 150) : "",
    full_name: text(body.full_name, 150),
    email: text(body.email, 254),
    phone: text(body.phone, 30),
    age: typeof answers.age === "number" && Number.isInteger(answers.age)
      ? String(answers.age) : text(answers.age, 3),
    sex: text(answers.sex, 32),
    referral_source: text(answers.referral_source, 300),
    biggest_goals: text(answers.biggest_goals, 2200),
    program_interest: program,
    holistic_billing_tier: program === "Holistic Foundations" ? text(answers.holistic_billing_tier, 100) : "",
    start_timeline: text(answers.start_timeline, 160),
    application_contact_consent: answers.application_contact_consent === "Yes" ? "Yes" : ""
  };
}
