// js/tempo.js
export let tempoRealNoCarregamento = 0;
export let performanceNoCarregamento = 0;

export async function sincronizarTempoServer() {
    let timestamp = 0;

    try {
        const r1 = await fetch("https://worldtimeapi.org/api/timezone/America/Sao_Paulo", { cache: 'no-store' });
        if (!r1.ok) throw new Error("Erro API 1");
        const d1 = await r1.json();
        timestamp = new Date(d1.datetime).getTime();
        console.log("✅ Hora oficial obtida via WorldTimeAPI");
    } catch (e1) {
        try {
            const r2 = await fetch("https://api.binance.com/api/v3/time", { cache: 'no-store' });
            if (!r2.ok) throw new Error("Erro API 2");
            const d2 = await r2.json();
            timestamp = d2.serverTime;
            console.log("✅ Hora oficial obtida via Binance");
        } catch (e2) {
            try {
                const r3 = await fetch("https://timeapi.io/api/Time/current/zone?timeZone=America/Sao_Paulo", { cache: 'no-store' });
                if (!r3.ok) throw new Error("Erro API 3");
                const d3 = await r3.json();
                timestamp = new Date(d3.dateTime).getTime();
                console.log("✅ Hora oficial obtida via TimeApi");
            } catch (e3) {
                console.error("❌ Todas as APIs de tempo falharam!");
            }
        }
    }

    if (timestamp === 0) {
        alert("⚠️ ERRO DE SEGURANÇA: Não foi possível validar a hora oficial com o servidor. Se usa AdBlock, desative-o. A segurança do bolão pode estar comprometida.");
        timestamp = new Date().getTime(); // Usa a hora local apenas para a página não ficar em branco
    }

    tempoRealNoCarregamento = timestamp;
    performanceNoCarregamento = performance.now();
}

export function obterDataReal() {
    if (tempoRealNoCarregamento === 0) return new Date();
    const tempoDecorrido = performance.now() - performanceNoCarregamento;
    return new Date(tempoRealNoCarregamento + tempoDecorrido);
}