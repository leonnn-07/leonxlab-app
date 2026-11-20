import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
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
    const closeButton = useRef(null);
    const video = useRef(null);
    useEffect(() => {
        try {
            if (sessionStorage.getItem(DISMISSED_KEY) !== '1')
                setOpen(true);
        }
        catch {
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
                if (!alive)
                    return;
                const available = response.ok;
                setVideoSource(available ? MOBILE_VIDEO : DESKTOP_VIDEO);
                setIsMobileVideo(available);
            }
            catch {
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
        if (!open)
            return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        closeButton.current?.focus();
        const onKeyDown = (event) => {
            if (event.key === 'Escape')
                dismiss();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);
    useEffect(() => {
        const player = video.current;
        if (!open || !player)
            return;
        let alive = true;
        player.muted = false;
        void player.play().then(() => {
            if (alive)
                setSoundNeedsGesture(false);
        }).catch(() => {
            if (!alive)
                return;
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
        }
        catch {
            // The ad still closes when session storage is unavailable.
        }
    };
    const enableSound = () => {
        const player = video.current;
        if (!player)
            return;
        player.muted = false;
        setMuted(false);
        void player.play().then(() => setSoundNeedsGesture(false)).catch(() => {
            player.muted = true;
            setMuted(true);
            setSoundNeedsGesture(true);
        });
    };
    if (!open)
        return null;
    return (_jsx("div", { className: "promo-ad-backdrop", role: "presentation", onMouseDown: (event) => {
            if (event.target === event.currentTarget)
                dismiss();
        }, children: _jsxs("section", { className: "promo-ad-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "promo-ad-title", children: [_jsx("button", { ref: closeButton, type: "button", className: "promo-ad-close", onClick: dismiss, "aria-label": "Tutup iklan", children: _jsx("span", { "aria-hidden": "true", children: "\u00D7" }) }), _jsxs("div", { className: "promo-ad-heading", children: [_jsx("span", { className: "promo-ad-eyebrow", children: "Produk unggulan LeonXLab" }), _jsx("h2", { id: "promo-ad-title", children: "Kenalan dengan Fabiola" }), _jsx("p", { children: "Kontrol siaran donasi acara dengan satu aplikasi." })] }), _jsx("div", { className: `promo-ad-video-wrap${isMobileVideo ? ' is-mobile' : ''}`, children: _jsx("video", { ref: video, className: "promo-ad-video", src: videoSource, autoPlay: true, muted: muted, playsInline: true, preload: "metadata", onEnded: dismiss }, videoSource) }), _jsxs("div", { className: "promo-ad-footer", children: [_jsx("button", { type: "button", className: "promo-ad-sound", onClick: enableSound, disabled: !muted, children: soundNeedsGesture ? 'Putar dengan suara' : muted ? 'Aktifkan suara' : 'Suara aktif' }), _jsx("a", { href: "https://leonxlab.app/products/fabiola", className: "promo-ad-cta", children: "LeonXLab" })] })] }) }));
}
