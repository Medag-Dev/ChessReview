// ChessAnalyx — Les messages de support sont intégrés dans la page Messages (sans bouton flottant).
document.addEventListener('click', event => {
  const trigger = event.target.closest('[data-open-chat]');
  if (!trigger) return;
  const navBtn = document.querySelector('.nav-item[data-page="messages"]') || document.querySelector('[data-page="messages"]');
  if (navBtn) navBtn.click();
});
