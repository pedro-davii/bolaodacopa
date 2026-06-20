// Verifica tema salvo ou a preferência do sistema (se o celular do usuário já usa dark mode)
const temaSalvo = localStorage.getItem('tema');
const prefereDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
const isDarkMode = temaSalvo === 'dark' || (!temaSalvo && prefereDark);

// Evita o piscar de tela branca aplicando imediatamente no HTML
if (isDarkMode) {
    document.documentElement.classList.add('dark-mode');
}

// Aplica no body assim que ele existir na tela e configura o ícone
document.addEventListener("DOMContentLoaded", () => {
    if (isDarkMode) {
        document.body.classList.add('dark-mode');
    }
    aplicarIconeTema(false); // false para não animar no load inicial
});

window.toggleDarkMode = function() {
    const isDarkAtual = document.body.classList.contains('dark-mode');
    const isDarkNovo = !isDarkAtual;
    
    document.body.classList.toggle('dark-mode', isDarkNovo);
    document.documentElement.classList.toggle('dark-mode', isDarkNovo);
    
    localStorage.setItem('tema', isDarkNovo ? 'dark' : 'light');
    aplicarIconeTema(true); // true para animar a troca
};

window.aplicarIconeTema = function(animar = false) {
    const isDark = document.body.classList.contains('dark-mode');
    const btnIcon = document.getElementById('btn-theme');
    
    if (btnIcon) {
        const svgSun = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
        const svgMoon = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

        if (animar) {
            btnIcon.style.transition = 'transform 0.3s ease, opacity 0.15s ease';
            btnIcon.style.transform = 'scale(0.5) rotate(-90deg)';
            btnIcon.style.opacity = '0';
            
            setTimeout(() => {
                btnIcon.innerHTML = isDark ? svgSun : svgMoon;
                btnIcon.style.transform = 'scale(1) rotate(0deg)';
                btnIcon.style.opacity = '1';
            }, 150);
        } else {
            btnIcon.innerHTML = isDark ? svgSun : svgMoon;
            // Prepara as propriedades para futuras animações
            btnIcon.style.transition = 'transform 0.3s ease, opacity 0.15s ease';
        }
    }
};