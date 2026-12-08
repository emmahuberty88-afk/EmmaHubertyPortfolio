// Fills in the current year in the footer (any element with class "year")
document.querySelectorAll('.year').forEach(function (el) {
  el.textContent = new Date().getFullYear();
});

const heroVideo = document.getElementById('heroVideo');
if (heroVideo) {
  heroVideo.addEventListener('ended', () => {
    heroVideo.removeAttribute('autoplay'); // so it doesn't restart itself
    heroVideo.load();                      // resets to the poster (thumbnail)
  }, { once: true });
}
const sections = document.querySelectorAll('.project-section');
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    entry.target.classList.toggle('is-active', entry.isIntersecting);
  });
}, { rootMargin: '-40% 0px -55% 0px' });  // active when a section crosses the middle of the screen

sections.forEach((section) => observer.observe(section));

// intro animation code 
// OPTIONAL: click the name to replay the landing. Paste at the bottom of script.js.
const nameEl = document.querySelector('.masthead .name');
if (nameEl) {
  nameEl.style.cursor = 'pointer';
  nameEl.addEventListener('click', () => {
    const targets = document.querySelectorAll(
      '.name span, .masthead .contact, .masthead .tagline, .masthead .portrait, .work'
    );
    targets.forEach((el) => { el.style.animation = 'none'; });
    void nameEl.offsetWidth;                       // forces a reflow so the animation can restart
    targets.forEach((el) => { el.style.animation = ''; });
  });
}