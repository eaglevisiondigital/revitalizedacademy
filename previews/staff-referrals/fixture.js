const fictional = [
  ["A", "Morgan Sample", "FIRST", "share_link", "converted"],
  ["A", "Morgan Sample", "FIRST", "share_link", "converted"],
  ["A", "Morgan Sample", "FIRST", "staff_manual", "pending"],
  ["B", "Morgan Sample", "SECOND", "share_link", "converted"],
  ["B", "Morgan Sample", "SECOND", "staff_manual", "pending"],
  ["C", "Taylor Example", "THIRD", "staff_manual", "pending"],
  ["C", "Taylor Example", "THIRD", "staff_manual", "pending"],
  ["C", "Taylor Example", "THIRD", "share_link", "qualified"],
  ["C", "Taylor Example", "THIRD", "share_link", "qualified"],
  [null, "", "", null, "pending"]
].map(([referrer_contact_id, referrer_name, referral_code, source_channel, status]) => ({
  referrer_contact_id, referrer_name, referral_code, source_channel, status
}));
const titleCase = value => value.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
window.RA_REFERRAL_REPORT.render(document.getElementById("referral-report"), fictional, titleCase);
