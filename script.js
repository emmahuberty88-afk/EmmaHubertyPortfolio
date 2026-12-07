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
