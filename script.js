// Fills in the current year in the footer (any element with class "year")
document.querySelectorAll('.year').forEach(function (el) {
  el.textContent = new Date().getFullYear();
});
