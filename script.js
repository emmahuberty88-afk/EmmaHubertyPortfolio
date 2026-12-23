/*
  script.js: loaded on every page.
  (cursor-blocks.js is separate; it adds the orange cursor and the knock-around effects.)
*/
(function () {
  'use strict';

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Footer year: fills any element with class "year"
  document.querySelectorAll('.year').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  // 2. Hero video: when it ends, go back to the poster instead of restarting
  var heroVideo = document.getElementById('heroVideo');
  if (heroVideo) {
    heroVideo.addEventListener('ended', function () {
      heroVideo.removeAttribute('autoplay');   // so it doesn't restart itself
      heroVideo.load();                        // resets to the poster (thumbnail)
    }, { once: true });
  }

  // 3. Project pages: the section crossing the middle of the screen gets .is-active (teal heading)
  var sections = document.querySelectorAll('.project-section');
  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        entry.target.classList.toggle('is-active', entry.isIntersecting);
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach(function (section) { observer.observe(section); });
  } else {
    sections.forEach(function (section) { section.classList.add('is-active'); });
  }

  // 4. Challenge -> solution rows: each row plays its reveal (problem, lightning arrow, solution)
  //    the first time it scrolls into view. Without JS or with "reduce motion", everything just shows.
  var rows = document.querySelectorAll('.cs-row');
  if (rows.length && 'IntersectionObserver' in window && !reduceMotion) {
    document.documentElement.classList.add('reveal-ready');
    var rowObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          rowObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -15% 0px', threshold: 0.2 });
    rows.forEach(function (row) { rowObserver.observe(row); });
  }

  // 5. Home page: click the name to replay the landing animation
  var nameEl = document.querySelector('.masthead .name');
  if (nameEl) {
    var targets = document.querySelectorAll(
      '.name span, .masthead .contact, .masthead .tagline, .masthead .portrait, .work'
    );
    nameEl.style.cursor = 'pointer';
    nameEl.addEventListener('click', function () {
      targets.forEach(function (el) { el.style.animation = 'none'; });
      void nameEl.offsetWidth;                 // forces a reflow so the animation can restart
      targets.forEach(function (el) { el.style.animation = ''; });
    });
  }
})();
