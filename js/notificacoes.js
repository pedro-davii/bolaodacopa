// Sistema simples de notificações web — sem service worker, só Notification API
// 1. Mostra banner pedindo permissão se ainda for "default"
// 2. Agenda lembretes locais (setTimeout) para jogos do dia, 30min antes do início

const PREF_KEY = 'notif:dismissed';

export function notifSuportado() {
    return typeof window !== 'undefined' && 'Notification' in window;
}

export function notifStatus() {
    if (!notifSuportado()) return 'unsupported';
    return Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function pedirPermissao() {
    if (!notifSuportado()) return 'unsupported';
    try {
        const r = await Notification.requestPermission();
        return r;
    } catch {
        return 'denied';
    }
}

export function dispensarBanner() {
    try { localStorage.setItem(PREF_KEY, '1'); } catch {}
}
export function bannerDispensado() {
    try { return localStorage.getItem(PREF_KEY) === '1'; } catch { return false; }
}

/**
 * Renderiza o banner de pedido de permissão no topo do main.
 * Chame após o auth resolver para não atrapalhar a primeira renderização.
 */
export function renderizarBannerPermissao() {
    if (!notifSuportado()) return;
    if (notifStatus() !== 'default') return;
    if (bannerDispensado()) return;

    const main = document.querySelector('main');
    if (!main) return;
    if (document.getElementById('notif-banner')) return;

    const div = document.createElement('div');
    div.id = 'notif-banner';
    div.className = 'notif-banner';
    div.innerHTML = `
        <div class="notif-banner-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
            </svg>
        </div>
        <div class="notif-banner-text">
            <strong>Não perca nenhum jogo!</strong>
            <span>Receba um lembrete 30 minutos antes de cada partida.</span>
        </div>
        <div class="notif-banner-actions">
            <button class="notif-btn notif-btn-ghost" id="notif-dismiss">Agora não</button>
            <button class="notif-btn" id="notif-allow">Ativar</button>
        </div>
    `;
    main.insertBefore(div, main.firstChild);

    document.getElementById('notif-dismiss').addEventListener('click', () => {
        dispensarBanner();
        div.remove();
    });
    document.getElementById('notif-allow').addEventListener('click', async () => {
        const r = await pedirPermissao();
        if (r === 'granted') notificar('Notificações ativadas!', 'Te avisamos antes dos jogos começarem.');
        div.remove();
    });
}

export function notificar(titulo, corpo, opts = {}) {
    if (!notifSuportado() || Notification.permission !== 'granted') return null;
    try {
        return new Notification(titulo, {
            body: corpo,
            icon: opts.icon || undefined,
            badge: opts.badge || undefined,
            tag: opts.tag || undefined,
            silent: opts.silent || false
        });
    } catch (e) {
        console.warn('Notification falhou:', e);
        return null;
    }
}

const ANTECEDENCIA_MS = 30 * 60 * 1000;
const timersAgendados = new Set();

/**
 * Agenda lembretes locais para jogos do dia.
 * jogos: array de { id, timeA, timeB, dataIso, horario } com horario "HH:MM"
 */
export function agendarLembretesJogos(jogos) {
    if (!notifSuportado() || Notification.permission !== 'granted') return 0;
    let agendados = 0;
    const agora = Date.now();

    jogos.forEach(j => {
        if (!j.dataIso || !j.horario) return;
        const tagKey = `lembrete:${j.id}:${j.dataIso}:${j.horario}`;
        if (timersAgendados.has(tagKey)) return;

        // Constrói o timestamp do início do jogo em horário local de Brasília (-03:00)
        const inicio = new Date(`${j.dataIso}T${j.horario}:00-03:00`).getTime();
        const disparo = inicio - ANTECEDENCIA_MS;
        const delay = disparo - agora;
        if (delay <= 0 || delay > 24 * 60 * 60 * 1000) return; // Só agenda nas próximas 24h

        timersAgendados.add(tagKey);
        setTimeout(() => {
            notificar(
                'Jogo começando em 30min!',
                `${j.timeA} x ${j.timeB} — não esqueça de palpitar.`,
                { tag: tagKey }
            );
        }, delay);
        agendados++;
    });

    return agendados;
}
