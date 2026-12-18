(() => {
  'use strict';

  function connect(client) {
    const service = window.RVAProfilePhoto;
    if (!service) return null;

    const el = id => document.getElementById(id);
    const add = el('profile-photo-add');
    const originalAvatar = el('member-avatar');
    const avatar = document.createElement('button');
    avatar.type = 'button';
    avatar.className = originalAvatar.className;
    avatar.id = originalAvatar.id;
    avatar.hidden = true;
    avatar.setAttribute('aria-label', 'Open your profile');
    avatar.setAttribute('aria-haspopup', 'dialog');
    originalAvatar.replaceWith(avatar);
    const dialog = el('profile-photo-dialog');
    const dialogTitle = el('profile-photo-title');
    const dialogDescription = el('profile-photo-description');
    const ageFacts = document.createElement('dl');
    ageFacts.className = 'member-profile-age';
    const ageLabel = document.createElement('dt');
    ageLabel.textContent = 'Self-reported age';
    const ageValue = document.createElement('dd');
    ageFacts.append(ageLabel, ageValue);
    dialogDescription.after(ageFacts);
    const homePanel = el('home-panel');
    const status = el('profile-photo-status');
    const upload = el('profile-photo-upload');
    const useCamera = el('profile-photo-camera');
    const skip = el('profile-photo-skip');
    const file = el('profile-photo-file');
    const cameraFile = el('profile-photo-native-camera');
    const choices = el('profile-photo-choices');
    const preview = el('profile-photo-preview');
    const video = el('profile-photo-video');
    const take = el('profile-photo-take');
    const skipKey = userId => 'rva:profile-photo:skipped:' + userId;
    const skippedHere = new Set();
    let scope;
    let cameraRevision = 0;
    let stream;

    async function refreshReportedAge() {
      const current = scope;
      if (!current || !dialog.open) return;
      const requested = (current.ageRequest || 0) + 1;
      current.ageRequest = requested;
      ageValue.textContent = 'Loading…';
      try {
        const { data, error } = await client.rpc('get_my_member_intake_age');
        if (scope !== current || current.ageRequest !== requested) return;
        if (error) throw error;
        ageValue.textContent = Number.isInteger(data) ? `${data} years` : 'Not provided';
      } catch {
        if (scope === current && current.ageRequest === requested) ageValue.textContent = 'Unavailable';
      }
    }

    function showPrompt() {
      if (!scope || scope.saving || dialog.open || homePanel.open) return;
      status.textContent = '';
      dialogTitle.textContent = scope.hasPhoto ? 'Your profile' : 'Add your profile photo';
      dialogDescription.textContent = scope.hasPhoto ? 'Manage your profile photo.'
        : 'Choose a photo of yourself or take one now.';
      skip.textContent = scope.hasPhoto || scope.dismissed ? 'Close' : 'Skip for now';
      dialog.showModal();
      void refreshReportedAge();
    }

    function wasSkipped(userId) {
      if (skippedHere.has(userId)) return true;
      try { return localStorage.getItem(skipKey(userId)) === '1'; }
      catch { return false; }
    }

    async function dismiss() {
      const current = scope;
      if (!current || current.saving || !dialog.open) return;
      stopCamera();
      if (!current.hasPhoto && !current.dismissed) {
        current.requested += 1;
        current.saving = true;
        current.dismissed = true;
        skippedHere.add(current.userId);
        try { localStorage.setItem(skipKey(current.userId), '1'); }
        catch { /* An unavailable store still allows skipping this visit. */ }
        setBusy(true);
        status.textContent = 'Saving your preference…';
        try {
          await window.RVAProfilePreferences.dismiss(client, current.userId, 'photo');
        } catch {
          if (scope === current) {
            status.textContent = 'Skipped for this visit. We couldn’t save your choice across devices.';
            skip.textContent = 'Close for now';
          }
          return;
        } finally {
          if (scope === current) {
            current.saving = false;
            setBusy(false);
          }
        }
        if (scope !== current) return;
      }
      dialog.close();
      if (!add.hidden) add.focus();
      else if (!avatar.hidden) avatar.focus();
    }

    function stopTracks(cameraStream) {
      for (const track of cameraStream?.getTracks() || []) track.stop();
    }

    function stopCamera() {
      cameraRevision += 1;
      stopTracks(stream);
      stream = undefined;
      video.srcObject = null;
      take.disabled = true;
      preview.hidden = true;
      choices.hidden = false;
    }

    function setBusy(busy) {
      upload.disabled = useCamera.disabled = skip.disabled = busy;
      dialog.setAttribute('aria-busy', String(busy));
    }

    function reset() {
      scope = undefined;
      avatar.replaceChildren();
      avatar.hidden = add.hidden = true;
      status.textContent = '';
      ageValue.textContent = '';
      setBusy(false);
      stopCamera();
      if (dialog.open) dialog.close();
    }

    function displayPhoto(current, url) {
      current.hasPhoto = Boolean(url);
      add.hidden = current.hasPhoto;
      if (!url) {
        current.pendingPhoto = null;
        avatar.replaceChildren();
        avatar.hidden = true;
        return;
      }
      if (url === avatar.firstElementChild?.getAttribute('src') || url === current.pendingPhoto?.getAttribute('src')) return;

      const photo = document.createElement('img');
      photo.alt = '';
      photo.referrerPolicy = 'no-referrer';
      current.pendingPhoto = photo;
      photo.addEventListener('load', () => {
        if (scope !== current || current.pendingPhoto !== photo) return;
        current.pendingPhoto = null;
        avatar.replaceChildren(photo);
        avatar.hidden = false;
      }, { once: true });
      photo.addEventListener('error', () => {
        if (scope !== current || current.pendingPhoto !== photo) return;
        current.pendingPhoto = null;
        if (!avatar.firstElementChild) add.hidden = false;
      }, { once: true });
      photo.src = url;
    }

    async function load(userId, metadata = {}) {
      if (scope?.userId !== userId) {
        reset();
        scope = { userId, requested: 0, hasPhoto: false, prompted: false, saving: false };
      }
      const current = scope;
      if (current.saving) return;
      current.dismissed ||= metadata?.rva_profile_prompt_dismissed_v1 === true ||
        metadata?.rva_photo_prompt_dismissed_v1 === true;
      const requested = ++current.requested;
      try {
        const url = await service.getOwn(client);
        if (scope !== current || current.requested !== requested) return;
        displayPhoto(current, url);
        if (!url && !current.prompted && !current.dismissed && !wasSkipped(userId)) {
          current.prompted = true;
          showPrompt();
        }
      } catch {
        if (scope === current && current.requested === requested && !current.hasPhoto) add.hidden = false;
      }
    }

    async function savePhoto(selected) {
      const current = scope;
      if (!selected || !current || current.saving || !dialog.open) return;
      current.saving = true;
      current.requested += 1;
      stopCamera();
      setBusy(true);
      status.textContent = 'Saving your photo…';
      try {
        const url = await service.save(client, current.userId, selected);
        if (scope !== current) return;
        displayPhoto(current, url);
        status.textContent = '';
        dialog.close();
        el('dashboard-greeting').focus();
      } catch {
        if (scope === current) status.textContent = 'Your photo couldn’t be saved. Try another JPEG, PNG, or WebP photo.';
      } finally {
        if (scope === current) {
          current.saving = false;
          setBusy(false);
        }
      }
    }

    async function startCamera() {
      if (!scope || scope.saving || !dialog.open) return;
      status.textContent = '';
      if (window.matchMedia('(pointer: coarse)').matches) {
        cameraFile.click();
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        status.textContent = 'Camera access is unavailable. You can upload a photo instead.';
        return;
      }

      const current = scope;
      const request = ++cameraRevision;
      useCamera.disabled = true;
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        if (scope !== current || cameraRevision !== request || !dialog.open) {
          stopTracks(nextStream);
          return;
        }
        stream = nextStream;
        video.srcObject = stream;
        choices.hidden = true;
        preview.hidden = false;
        await video.play();
        if (scope === current && cameraRevision === request) {
          take.disabled = false;
          take.focus();
        }
      } catch {
        if (scope !== current || cameraRevision !== request) return;
        stopCamera();
        status.textContent = 'Camera access is unavailable. You can upload a photo instead.';
      } finally {
        if (scope === current && !current.saving) useCamera.disabled = false;
      }
    }

    function takePhoto() {
      if (!stream || !scope || !video.videoWidth || !video.videoHeight) return;
      const request = cameraRevision;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.drawImage(video, 0, 0);
      take.disabled = true;
      canvas.toBlob(blob => {
        if (request !== cameraRevision) return;
        if (blob) void savePhoto(new File([blob], 'profile-photo.jpg', { type: 'image/jpeg' }));
        else {
          status.textContent = 'The camera photo couldn’t be captured. Try again or upload a photo.';
          take.disabled = false;
        }
      }, 'image/jpeg', 0.95);
    }

    add.addEventListener('click', showPrompt);
    avatar.addEventListener('click', showPrompt);
    skip.addEventListener('click', dismiss);
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    upload.addEventListener('click', () => file.click());
    for (const input of [file, cameraFile]) {
      input.addEventListener('change', () => {
        const selected = input.files?.[0];
        input.value = '';
        void savePhoto(selected);
      });
    }
    useCamera.addEventListener('click', () => void startCamera());
    take.addEventListener('click', takePhoto);
    el('profile-photo-camera-cancel').addEventListener('click', () => {
      stopCamera();
      useCamera.focus();
    });
    return { load, reset, refreshReportedAge };
  }

  window.RVAHomeProfilePhoto = Object.freeze({ connect });
})();
