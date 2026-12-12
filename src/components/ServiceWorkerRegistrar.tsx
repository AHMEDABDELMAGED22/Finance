'use client';

import { useEffect } from 'react';

/**
 * بيسجّل الـservice worker اللي بيخلي التطبيق يفتح من غير نت،
 * وبعدين بيبعتله الملفات اللي الصفحة حمّلتها عشان تتخزن للاستخدام أوفلاين.
 * مفيش أي حاجة في الشكل — بيشتغل في الخلفية وبس.
 */
export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') return;

    const sendLoadedFiles = (registration: ServiceWorkerRegistration) => {
      const worker = registration.active;
      if (!worker) return;
      const urls = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter(
          (url) =>
            url.includes('/_next/static/') ||
            url.startsWith('https://fonts.googleapis.com/') ||
            url.startsWith('https://fonts.gstatic.com/')
        );
      if (urls.length > 0) worker.postMessage({ type: 'cache-assets', urls });
    };

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((registration) => {
          sendLoadedFiles(registration);
          registration.addEventListener('updatefound', () => {
            const next = registration.installing;
            if (!next) return;
            next.addEventListener('statechange', () => {
              if (next.state === 'activated') sendLoadedFiles(registration);
            });
          });
        })
        .catch(() => {
          // لو التسجيل فشل، التطبيق يفضل شغال عادي بالنت.
        });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
      return () => window.removeEventListener('load', register);
    }
  }, []);

  return null;
}
