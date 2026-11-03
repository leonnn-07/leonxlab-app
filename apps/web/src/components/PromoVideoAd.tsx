import { useEffect, useRef, useState } from 'react';

const DISMISSED_KEY = 'leonxlab-promo-ad-dismissed';
const DESKTOP_VIDEO = '/promo/fabiola-promo.mp4';
const MOBILE_VIDEO = '/promo/fabiola-promo-mobile.mp4';
const MOBILE_QUERY = '(max-width: 640px)';

export function PromoVideoAd() {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [soundNeedsGesture, setSoundNeedsGesture] = useState(false);
  const [videoSource, setVideoSource] = useState(DESKTOP_VIDEO);
  const [isMobileVideo, setIsMobileVideo] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISSED_KEY) !== '1') setOpen(true);
    } catch {
      setOpen(true);
    }
  }, []);

  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    let alive = true;
    const updateSource = async () => {
      if (!media.matches) {
        setVideoSource(DESKTOP_VIDEO);
        setIsMobileVideo(false);
        return;
      }
      try {
        const response = await fetch(MOBILE_VIDEO, { method: 'HEAD' });
        if (!alive) return;
        const available = response.ok;
        setVideoSource(available ? MOBILE_VIDEO : DESKTOP_VIDEO);
        setIsMobileVideo(available);
      } catch {
        if (alive) {
          setVideoSource(DESKTOP_VIDEO);
          setIsMobileVideo(false);
        }
      }
    };
    void updateSource();
    media.addEventListener('change', updateSource);
    return () => {
      alive = false;
      media.removeEventListener('change', updateSource);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    const player = video.current;
    if (!open || !player) return;
    let alive = true;
    player.muted = false;
    void player.play().then(() => {
      if (alive) setSoundNeedsGesture(false);
    }).catch(() => {
      if (!alive) return;
      player.muted = true;
      setMuted(true);
      setSoundNeedsGesture(true);
    });
    return () => {
      alive = false;
      player.pause();
    };
  }, [open, videoSource]);

  const dismiss = () => {
    setOpen(false);
    try {
      sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // The ad still closes when session storage is unavailable.
    }
  };

  const enableSound = () => {
    const player = video.current;
    if (!player) return;
    player.muted = false;
    setMuted(false);
    void player.play().then(() => setSoundNeedsGesture(false)).catch(() => {
      player.muted = true;
      setMuted(true);
      setSoundNeedsGesture(true);
    });
  };

  if (!open) return null;

  return (
    <div
      className="promo-ad-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <section className="promo-ad-dialog" role="dialog" aria-modal="true" aria-labelledby="promo-ad-title">
        <button ref={closeButton} type="button" className="promo-ad-close" onClick={dismiss} aria-label="Tutup iklan">
          <span aria-hidden="true">×</span>
        </button>
        <div className="promo-ad-heading">
          <span className="promo-ad-eyebrow">Produk unggulan LeonXLab</span>
          <h2 id="promo-ad-title">Kenalan dengan Fabiola</h2>
          <p>Kontrol siaran donasi acara dengan satu aplikasi.</p>
        </div>
        <div className={`promo-ad-video-wrap${isMobileVideo ? ' is-mobile' : ''}`}>
          <video
            ref={video}
            key={videoSource}
            className="promo-ad-video"
            src={videoSource}
            autoPlay
            muted={muted}
            playsInline
            preload="metadata"
            onEnded={dismiss}
          />
        </div>
        <div className="promo-ad-footer">
          <button type="button" className="promo-ad-sound" onClick={enableSound} disabled={!muted}>
            {soundNeedsGesture ? 'Putar dengan suara' : muted ? 'Aktifkan suara' : 'Suara aktif'}
          </button>
          <a href="https://leonxlab.app/products/fabiola" className="promo-ad-cta">LeonXLab</a>
        </div>
      </section>
    </div>
  );
}
