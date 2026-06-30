// Skeletons reutilizáveis para estado de carregamento

export const skJogoCard = `
    <div class="jogo-card skeleton-card">
        <div class="card-header" style="justify-content: center;">
            <div class="skeleton skeleton-text" style="width: 150px; height: 14px; margin: 0;"></div>
        </div>
        <div class="card-body">
            <div class="time-col">
                <div class="skeleton skeleton-avatar" style="width: 56px; height: 56px;"></div>
                <div class="skeleton skeleton-text" style="width: 70px; height: 12px; margin: 0;"></div>
            </div>
            <div class="placar-area">
                <div class="skeleton skeleton-input" style="width: 56px; height: 56px;"></div>
                <span class="vs" style="color: transparent;">x</span>
                <div class="skeleton skeleton-input" style="width: 56px; height: 56px;"></div>
            </div>
            <div class="time-col">
                <div class="skeleton skeleton-avatar" style="width: 56px; height: 56px;"></div>
                <div class="skeleton skeleton-text" style="width: 70px; height: 12px; margin: 0;"></div>
            </div>
        </div>
        <div class="skeleton skeleton-btn" style="height: 48px; border-radius: 12px; margin-top: 0;"></div>
        <div class="skeleton skeleton-btn" style="height: 46px; border-radius: 12px; margin-top: 8px; background: transparent; border: 1px solid var(--border);"></div>
    </div>
`;

export function skJogosLista(qtd = 3) {
    return `<div style="display:flex; flex-direction:column; gap:24px; align-items:center;">${skJogoCard.repeat(qtd)}</div>`;
}

const skRankingItem = `
    <div class="ranking-item skeleton-card" style="opacity:1;">
        <div class="posicao-badge" style="display:flex; justify-content:center;">
            <div class="skeleton" style="width: 24px; height: 24px; border-radius: 6px;"></div>
        </div>
        <div class="skeleton skeleton-avatar" style="width: 48px; height: 48px; margin: 0;"></div>
        <div class="ranking-info">
            <div class="skeleton skeleton-text" style="width: 60%; height: 14px; margin: 0 0 8px;"></div>
            <div class="skeleton skeleton-text" style="width: 40%; height: 10px; margin: 0;"></div>
        </div>
        <div class="skeleton" style="width: 50px; height: 28px; border-radius: 8px;"></div>
    </div>
`;

const skPodiumSpot = (cls) => `
    <div class="retro-podium-spot ${cls} skeleton-card" style="opacity:1; animation: none;">
        <div class="skeleton skeleton-avatar" style="width: 56px; height: 56px; margin: 0 0 8px;"></div>
        <div class="skeleton skeleton-text" style="width: 70%; height: 12px; margin: 0 0 6px;"></div>
        <div class="skeleton skeleton-text" style="width: 50%; height: 18px; margin: 0;"></div>
    </div>
`;

export function skRanking(qtdLista = 4) {
    const podio = `
        <div class="retro-podium" style="max-width: 600px; margin: 0 auto;">
            ${skPodiumSpot('p2')}${skPodiumSpot('p1')}${skPodiumSpot('p3')}
        </div>
    `;
    const lista = `
        <div class="ranking-list" style="width:100%; max-width:600px; margin:16px auto 0; display:flex; flex-direction:column; gap:12px;">
            ${skRankingItem.repeat(qtdLista)}
        </div>
    `;
    return podio + lista;
}

const skExtrasCard = `
    <div class="extras-card skeleton-card" style="opacity:1; animation: none;">
        <div class="extras-card-header">
            <div class="skeleton skeleton-avatar" style="width: 38px; height: 38px; margin: 0;"></div>
            <div class="skeleton skeleton-text" style="flex:1; height: 14px; margin: 0;"></div>
        </div>
        <div class="skeleton skeleton-text" style="width: 80%; height: 12px; margin: 0;"></div>
        <div class="skeleton skeleton-text" style="width: 70%; height: 12px; margin: 0;"></div>
        <div class="skeleton skeleton-text" style="width: 75%; height: 12px; margin: 0;"></div>
    </div>
`;

export function skExtrasGrid(qtd = 4) {
    return `<div class="extras-grid">${skExtrasCard.repeat(qtd)}</div>`;
}

const skRetroHero = `
    <div class="retro-hero skeleton-card" style="animation: none;">
        <div class="skeleton skeleton-text" style="width: 60%; height: 38px; margin: 0 0 8px; background: rgba(255,255,255,0.15);"></div>
        <div class="skeleton skeleton-text" style="width: 40%; height: 12px; margin: 0 0 18px; background: rgba(255,255,255,0.12);"></div>
        <div class="retro-hero-stats">
            ${'<div class="retro-hero-stat"><div class="skeleton skeleton-text" style="width:60%; height:24px; margin:0 0 6px; background:rgba(255,255,255,0.15);"></div><div class="skeleton skeleton-text" style="width:40%; height:10px; margin:0; background:rgba(255,255,255,0.12);"></div></div>'.repeat(4)}
        </div>
    </div>
`;

const skRetroCard = `
    <div class="retro-card skeleton-card" style="animation: none;">
        <div class="retro-card-header">
            <div class="skeleton" style="width: 36px; height: 36px; border-radius: 10px;"></div>
            <div class="skeleton skeleton-text" style="width: 50%; height: 12px; margin: 0;"></div>
        </div>
        <div class="skeleton skeleton-text" style="width: 90%; height: 38px; margin: 0;"></div>
    </div>
`;

const skRetroCurio = `
    <div class="retro-curio skeleton-card" style="animation: none;">
        <div class="skeleton" style="width: 36px; height: 36px; border-radius: 10px; margin-bottom: 6px;"></div>
        <div class="skeleton skeleton-text" style="width: 70%; height: 10px; margin: 0;"></div>
        <div class="skeleton skeleton-text" style="width: 50%; height: 22px; margin: 0;"></div>
        <div class="skeleton skeleton-text" style="width: 80%; height: 10px; margin: 0;"></div>
    </div>
`;

export function skRetrospectiva() {
    return `
        ${skRetroHero}
        ${skRetroCard}
        ${skRetroCard}${skRetroCard}${skRetroCard}${skRetroCard}
        <div class="retro-curiosidades">
            ${skRetroCurio.repeat(6)}
        </div>
    `;
}

const skPalpiteJogoGrupo = `
    <div class="jogo-card skeleton-card" style="animation: none;">
        <div class="card-header" style="justify-content: center;">
            <div class="skeleton skeleton-text" style="width: 180px; height: 14px; margin: 0;"></div>
        </div>
        <div class="card-body">
            <div class="time-col">
                <div class="skeleton skeleton-avatar" style="width: 48px; height: 48px;"></div>
                <div class="skeleton skeleton-text" style="width: 60px; height: 12px; margin: 0;"></div>
            </div>
            <div class="placar-area">
                <div class="skeleton" style="width: 38px; height: 38px; border-radius: 8px;"></div>
                <span class="vs" style="color: transparent;">x</span>
                <div class="skeleton" style="width: 38px; height: 38px; border-radius: 8px;"></div>
            </div>
            <div class="time-col">
                <div class="skeleton skeleton-avatar" style="width: 48px; height: 48px;"></div>
                <div class="skeleton skeleton-text" style="width: 60px; height: 12px; margin: 0;"></div>
            </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; margin-top: 10px;">
            ${'<div class="skeleton skeleton-text" style="width:100%; height:14px; margin:0;"></div>'.repeat(3)}
        </div>
    </div>
`;

export function skPalpitesGeral(qtd = 3) {
    return `<div style="display:flex; flex-direction:column; gap:18px; align-items:center;">${skPalpiteJogoGrupo.repeat(qtd)}</div>`;
}
