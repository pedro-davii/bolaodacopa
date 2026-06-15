// js/tempo.js
export let tempoRealNoCarregamento = 0;
export let performanceNoCarregamento = 0;

export async function sincronizarTempoServer() {
    try {
        // Tenta a API primária
        const response = await fetch("https://worldtimeapi.org/api/timezone/America/Sao_Paulo");
        if (!response.ok) throw new Error("Falha 1");
        const data = await response.json();
        tempoRealNoCarregamento = new Date(data.datetime).getTime();
    } catch (error) {
        try {
            // Tenta a API secundária caso a primeira caia
            const res2 = await fetch("https://timeapi.io/api/Time/current/zone?timeZone=America/Sao_Paulo");
            if (!res2.ok) throw new Error("Falha 2");
            const data2 = await res2.json();
            tempoRealNoCarregamento = new Date(data2.dateTime).getTime();
        } catch (err2) {
            console.warn("APIs bloqueadas. Usando hora local como base.");
            tempoRealNoCarregamento = new Date().getTime();
        }
    }
    // performance.now() funciona como um cronômetro desde que a página abriu.
    // É 100% imune a mudanças de hora no celular do usuário!
    performanceNoCarregamento = performance.now();
}

export function obterDataReal() {
    if (tempoRealNoCarregamento === 0) return new Date();
    
    // Calcula os milissegundos exatos desde que o usuário entrou na página
    const tempoDecorrido = performance.now() - performanceNoCarregamento;
    
    // Retorna a hora confiável somada apenas com o tempo de tela
    return new Date(tempoRealNoCarregamento + tempoDecorrido);
}