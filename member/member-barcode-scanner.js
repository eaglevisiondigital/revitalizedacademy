const foodBarcodeFormats = ['ean_13', 'ean_8', 'upc_a'];
const scanUnavailable = 'Camera scanning is unavailable in this browser. Enter the barcode instead.';

export function scanBarcode(video, { signal } = {}) {
  const document = video.ownerDocument;
  const browser = document.defaultView;
  const Detector = browser?.BarcodeDetector;
  const camera = browser?.navigator.mediaDevices;
  if (!Detector || !camera?.getUserMedia) return Promise.reject(new Error(scanUnavailable));

  return new Promise((resolve, reject) => {
    let stream;
    let frameTimer;
    let scanTimer;
    let active = true;

    const observer = new browser.MutationObserver(() => {
      if (!video.isConnected) cancel();
    });

    function finish(error, barcode) {
      if (!active) return;
      active = false;
      browser.clearTimeout(frameTimer);
      browser.clearTimeout(scanTimer);
      observer.disconnect();
      signal?.removeEventListener('abort', cancel);
      document.removeEventListener('visibilitychange', visibilityChanged);
      browser.removeEventListener('pagehide', cancel);

      if (stream && video.srcObject === stream) {
        video.pause();
        video.srcObject = null;
      }
      for (const track of stream?.getTracks() || []) {
        track.removeEventListener('ended', cameraEnded);
        track.stop();
      }

      if (error) reject(error);
      else resolve(barcode);
    }

    function cancel() {
      finish(new DOMException('Camera scan canceled', 'AbortError'));
    }

    function visibilityChanged() {
      if (document.hidden) cancel();
    }

    function cameraEnded() {
      finish(new Error('The camera stopped. Enter the barcode instead.'));
    }

    async function detect(detector) {
      if (!active) return;
      if (video.readyState >= video.HAVE_CURRENT_DATA) {
        try {
          const results = await detector.detect(video);
          if (!active) return;
          const codes = new Set(results.map(result => result.rawValue).filter(value => /^(?:\d{8}|\d{12}|\d{13})$/.test(value)));
          if (codes.size === 1) {
            finish(null, codes.values().next().value);
            return;
          }
        } catch {
          finish(new Error('The camera could not read the barcode. Enter the barcode instead.'));
          return;
        }
      }
      frameTimer = browser.setTimeout(() => void detect(detector), 150);
    }

    async function start() {
      let detector;
      try {
        const supported = await Detector.getSupportedFormats();
        const formats = foodBarcodeFormats.filter(format => supported.includes(format));
        if (!active) return;
        if (!formats.length) {
          finish(new Error(scanUnavailable));
          return;
        }
        detector = new Detector({ formats });
      } catch {
        finish(new Error(scanUnavailable));
        return;
      }

      try {
        const input = await camera.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
        if (!active) {
          for (const track of input.getTracks()) track.stop();
          return;
        }

        stream = input;
        for (const track of stream.getTracks()) track.addEventListener('ended', cameraEnded);
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        scanTimer = browser.setTimeout(() => {
          finish(new Error('No barcode was detected. Enter the barcode instead.'));
        }, 30000);
        await video.play();
        await detect(detector);
      } catch (error) {
        const message = error?.name === 'NotAllowedError' ? 'Camera access was blocked.' : 'The camera could not start.';
        finish(new Error(`${message} Enter the barcode instead.`));
      }
    }

    if (signal?.aborted || !video.isConnected || document.hidden) {
      cancel();
      return;
    }
    signal?.addEventListener('abort', cancel, { once: true });
    document.addEventListener('visibilitychange', visibilityChanged);
    browser.addEventListener('pagehide', cancel, { once: true });
    observer.observe(document, { childList: true, subtree: true });
    void start();
  });
}
