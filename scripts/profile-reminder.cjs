'use strict';

// The deployed enrollment flow contains additional agreement and payment logic.
// Replace only the optional reminder shared by the locked and TEST scripts.
const original = `      if(context.full_access===true){
        const profile=node('article'),link=node('a','Complete your profile');
        link.href='/member/intake/';
        profile.append(link,node('p','Update your answers or download your coaching plan.'));
        el('enrollments').append(profile);
      }`;

module.exports = function profileReminder(locked) {
  if (locked.split(original).length !== 2) throw Error('Expected one unchanged onboarding profile reminder');
  return locked.replace(original, `      if(context.full_access===true && user.user_metadata?.rva_profile_prompt_dismissed_v1!==true){
        const profile=node('article'),link=node('a','Complete your profile');
        link.href='/member/intake/';
        const dismiss=node('button','Dismiss');
        dismiss.type='button';
        dismiss.className='secondary';
        const feedback=node('span');
        feedback.setAttribute('role','status');
        dismiss.addEventListener('click',()=>action(dismiss,async()=>{
          const current=()=>currentEpoch===epoch && serial===loadRun && identity===user.id;
          try {
            await import('/member/profile-preferences.js?v=1');
            if(!current())return;
            await window.RVAProfilePreferences.dismiss(client,user.id);
          } catch {
            if(current())feedback.textContent='Unable to dismiss the profile reminder. Please try again.';
            return;
          }
          if(!current())return;
          profile.replaceWith(feedback);
          feedback.textContent='Profile reminder dismissed.';
        }));
        profile.append(link,node('p','Update your answers or download your coaching plan.'),dismiss,feedback);
        el('enrollments').append(profile);
      }`);
};
