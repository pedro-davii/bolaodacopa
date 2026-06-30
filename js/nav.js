// Posiciona a "pílula" deslizante atrás do item ativo da bottom nav.
// Primeiro posicionamento é instantâneo (sem transição); só depois habilita a animação,
// para que numa eventual mudança de aba a pílula deslize do item antigo para o novo
// (e não comece do canto esquerdo).
function posicionarPilula() {
    const nav = document.querySelector('nav');
    if (!nav) return;
    const ul = nav.querySelector('ul');
    const ativo = nav.querySelector('li.ativo');
    if (!ul || !ativo) return;

    const ulRect = ul.getBoundingClientRect();
    const liRect = ativo.getBoundingClientRect();
    ul.style.setProperty('--nav-pill-left', `${liRect.left - ulRect.left}px`);
    ul.style.setProperty('--nav-pill-width', `${liRect.width}px`);
    nav.classList.add('nav-ready');

    // Habilita transições no próximo frame, após o primeiro posicionamento
    if (!nav.classList.contains('nav-animate')) {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => nav.classList.add('nav-animate'));
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', posicionarPilula, { once: true });
} else {
    posicionarPilula();
}
window.addEventListener('resize', posicionarPilula);
