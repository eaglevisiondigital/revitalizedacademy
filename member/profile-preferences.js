(() => {
  'use strict';

  // A display preference only. Never use self-editable metadata to grant
  // access, satisfy enrollment, calculate a score or record profile answers.
  const profile = 'rva_profile_prompt_dismissed_v1';
  const removed = 'rva_profile_box_removed_v1';
  const photo = 'rva_photo_prompt_dismissed_v1';

  async function save(client, userId, key, value) {
    const session = await client.auth.getSession();
    if (!userId || session.error || session.data?.session?.user?.id !== userId) {
      throw Error('Member session changed');
    }
    const { data, error } = await client.auth.updateUser({ data: { [key]: value } });
    const user = data?.user;
    if (error || user?.id !== userId || (user.user_metadata?.[key] ?? null) !== value) {
      throw Error('Profile preference could not be confirmed');
    }
  }

  window.RVAProfilePreferences = Object.freeze({
    dismiss: (client, userId, kind) => save(client, userId, kind === 'photo' ? photo : profile, true),
    remove: (client, userId) => save(client, userId, removed, true),
    resume: (client, userId) => save(client, userId, profile, null)
  });
})();
