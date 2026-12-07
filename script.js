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