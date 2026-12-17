/*
  script.js: loaded on every page.
  (cursor-blocks.js is separate and only loaded on the home page.)
*/
(function () {
  'use strict';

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

  // 4. Home page: click the name to replay the landing animation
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
