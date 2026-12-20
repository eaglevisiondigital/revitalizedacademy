// Both intake exits (Roadmap and Member Home) use the same signer-scoped RPC.
// Never carry document contents, member identifiers or invitation tokens in a URL.
window.RVAPendingAgreement = async function (client, current) {
  const {data, error} = await client.rpc('my_onboarding_context');
  if (!current() || error || ['inactive','suspended'].includes(data?.access_state)) return false;
  const pending = data?.agreements?.some(a =>
    ['sent','viewed'].includes(a.status) && !a.already_signed &&
    ['primary_client','secondary_client'].includes(a.signer_role) &&
    a.client_agreement_id && a.content_hash && a.content_text?.trim());
  if (!pending) return false;
  location.replace('/member/onboarding/');
  return true;
};
