(() => {
  'use strict';

  const PROD_API_URL = 'https://centrcifr.onrender.com';
  const TOKEN_KEY = 'centrcifr_auth_token_v1';
  const USER_KEY = 'centrcifr_auth_user_v1';

  function resolveApiBase() {
    const { hostname, port, protocol } = window.location;
    if (protocol === 'file:') return 'http://localhost:3001';
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
    if (isLocal && port && port !== '3001') {
      return 'http://localhost:3001';
    }
    if (!isLocal && PROD_API_URL) {
      return PROD_API_URL.replace(/\/+$/, '');
    }
    return '';
  }

  const API_BASE = resolveApiBase();
  let unauthorizedHandler = null;

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '';
  }

  function getStoredUser() {
    const raw = sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (_err) {
      return null;
    }
  }

  function setSession(token, user, { remember = false } = {}) {
    clearSession();
    const store = remember ? localStorage : sessionStorage;
    store.setItem(TOKEN_KEY, token);
    if (user) {
      store.setItem(USER_KEY, JSON.stringify(user));
    }
  }

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function setUnauthorizedHandler(fn) {
    unauthorizedHandler = typeof fn === 'function' ? fn : null;
  }

  async function apiFetch(endpoint, options = {}) {
    const { skipAuthRedirect = false, headers: customHeaders = {}, ...rest } = options;
    const headers = new Headers(customHeaders);
    const token = getToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...rest,
      headers,
    });

    if (response.status === 401 && !skipAuthRedirect) {
      clearSession();
      if (unauthorizedHandler) unauthorizedHandler();
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    if (!response.ok) {
      let errorMsg = 'Erro ao comunicar com o servidor.';
      try {
        const data = await response.json();
        if (data && data.error) errorMsg = data.error;
      } catch (_err) {
        // resposta não JSON
      }
      throw new Error(errorMsg);
    }

    return response;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  async function downloadFile(endpoint, filename) {
    const res = await apiFetch(endpoint);
    const blob = await res.blob();
    triggerBlobDownload(blob, filename);
  }

  async function openPdfInNewTab(endpoint, options = {}) {
    const res = await apiFetch(endpoint, options);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    return Boolean(opened);
  }

  // Dinâmica visual compartilhada entre todas as páginas (vídeo fixo, Play/Pause, Voltar ao Início, Scroll)
  function setupBackgroundAndScroll({ sectionIds = [] } = {}) {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bgVideo = document.getElementById('bg-video');
    const bgStage = document.querySelector('.bg-stage');
    const btnBgToggle = document.getElementById('btn-bg-toggle');
    const btnBackTop = document.getElementById('btn-back-top');
    const scrollProgress = document.getElementById('scroll-progress');
    const siteHeader = document.getElementById('site-header');

    if (bgVideo && btnBgToggle) {
      const syncVideoUi = () => {
        const paused = Boolean(bgVideo.paused || bgVideo.ended);
        btnBgToggle.classList.toggle('is-paused', paused);
        btnBgToggle.setAttribute('aria-pressed', String(paused));
        const label = paused ? 'Reproduzir vídeo de fundo' : 'Pausar vídeo de fundo';
        btnBgToggle.setAttribute('aria-label', label);
        btnBgToggle.title = label;
        if (bgStage) bgStage.classList.toggle('is-paused', paused);
      };

      bgVideo.addEventListener('play', syncVideoUi);
      bgVideo.addEventListener('playing', syncVideoUi);
      bgVideo.addEventListener('pause', syncVideoUi);

      if (prefersReduced) {
        bgVideo.pause();
        syncVideoUi();
      } else {
        const playAttempt = bgVideo.play();
        if (playAttempt && typeof playAttempt.then === 'function') {
          playAttempt.then(syncVideoUi).catch(syncVideoUi);
        } else {
          syncVideoUi();
        }
      }

      btnBgToggle.addEventListener('click', () => {
        if (bgVideo.paused) {
          bgVideo.play().then(syncVideoUi).catch(syncVideoUi);
        } else {
          bgVideo.pause();
          syncVideoUi();
        }
      });
    }

    if (btnBackTop) {
      btnBackTop.addEventListener('click', () => {
        window.scrollTo({
          top: 0,
          behavior: prefersReduced ? 'auto' : 'smooth',
        });
      });
    }

    const sections = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
    const navLinks = Array.from(document.querySelectorAll('.desktop-nav .nav-link'));

    let scrollTicking = false;
    function updateScrollEffects() {
      scrollTicking = false;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, scrollY / maxScroll));

      if (scrollProgress) scrollProgress.style.transform = `scaleX(${ratio})`;
      if (siteHeader) siteHeader.classList.toggle('is-scrolled', scrollY > 18);
      if (btnBackTop) btnBackTop.classList.toggle('is-visible', scrollY > 240);

      if (sections.length > 0 && navLinks.length > 0) {
        let activeId = sections[0].id;
        const probeY = scrollY + 180;
        for (const sec of sections) {
          if (sec.offsetTop <= probeY) activeId = sec.id;
        }
        navLinks.forEach((link) => {
          link.classList.toggle('is-active', link.getAttribute('href') === `#${activeId}`);
        });
      }
    }

    window.addEventListener(
      'scroll',
      () => {
        if (!scrollTicking) {
          scrollTicking = true;
          window.requestAnimationFrame(updateScrollEffects);
        }
      },
      { passive: true }
    );
    updateScrollEffects();

    const revealItems = Array.from(document.querySelectorAll('.reveal-item'));
    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      revealItems.forEach((el) => el.classList.add('is-visible'));
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.06, rootMargin: '0px 0px -24px 0px' }
      );
      revealItems.forEach((el) => observer.observe(el));
    }
  }

  window.CentrCifrAuth = {
    API_BASE,
    getToken,
    getStoredUser,
    setSession,
    clearSession,
    setUnauthorizedHandler,
    apiFetch,
    triggerBlobDownload,
    downloadFile,
    openPdfInNewTab,
    setupBackgroundAndScroll,
  };
})();
