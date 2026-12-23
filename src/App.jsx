import { useEffect, useRef, useState } from "react";
import { isAndroid, isIOS, isStandalone } from "./pwa.js";

/* Botão visível "Baixar app" (PWA instalável, sem loja/APK):
   - Android/Chrome com beforeinstallprompt: abre a instalação nativa.
   - Sem prompt (iPhone/Safari ou navegador sem suporte): mostra o
     passo a passo de "Adicionar à Tela de Início" / "Instalar app".
   - Já instalado (standalone/appinstalled): mostra "App instalado".
   Fica no canto inferior esquerdo, acima da barra do carrinho, para
   não cobrir carrinho (centro) nem copiloto/chat (direita). */
function InstallApp() {
  const promptRef = useRef(null);
  const [canPrompt, setCanPrompt] = useState(false);
  const [installed, setInstalled] = useState(() => isStandalone());
  const [showHelp, setShowHelp] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem("cardapios-install-dismissed") === "1"; }
    catch (e) { return false; }
  });

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      promptRef.current = e;
      setCanPrompt(true);
    };
    const onInstalled = () => {
      promptRef.current = null;
      setCanPrompt(false);
      setInstalled(true);
      setShowHelp(false);
    };
    const mq = window.matchMedia("(display-mode: standalone)");
    const onMode = () => { if (mq.matches) setInstalled(true); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (mq.addEventListener) mq.addEventListener("change", onMode);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (mq.removeEventListener) mq.removeEventListener("change", onMode);
    };
  }, []);

  if (dismissed) return null;

  const dismiss = () => {
    try { sessionStorage.setItem("cardapios-install-dismissed", "1"); } catch (e) { /* ok */ }
    setDismissed(true);
    setShowHelp(false);
  };

  const onClick = async () => {
    if (installed) { setShowHelp(true); return; }
    const prompt = promptRef.current;
    if (prompt) {
      promptRef.current = null;
      setCanPrompt(false);
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice && choice.outcome === "accepted") setInstalled(true);
      } catch (e) { setShowHelp(true); }
      return;
    }
    setShowHelp(true);
  };

  const ios = isIOS();
  const android = isAndroid();

  return (
    <>
      <div className="install-app">
        <button
          type="button"
          className="install-app-btn"
          onClick={onClick}
          aria-haspopup="dialog"
          aria-label={installed ? "App instalado" : "Baixar app Cardápios Inteligentes"}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {installed
              ? <path d="m4.8 12.6 4.6 4.6L19.2 7.4" />
              : <><path d="M12 4v10.5" /><path d="m7.8 10.8 4.2 4.2 4.2-4.2" /><path d="M4.5 19.5h15" /></>}
          </svg>
          {installed ? "App instalado" : canPrompt ? "Instalar app" : "Baixar app"}
        </button>
        <button type="button" className="install-app-x" onClick={dismiss}
          aria-label="Ocultar botão de baixar app">×</button>
      </div>

      {showHelp && (
        <div className="install-help-back" onClick={() => setShowHelp(false)}>
          <div className="install-help" role="dialog" aria-modal="true"
            aria-label="Como baixar o app" onClick={(e) => e.stopPropagation()}>
            <div className="install-help-head">
              <img src="/icons/icon-192.png" alt="" width="48" height="48" />
              <div>
                <h3>{installed ? "App já instalado" : "Baixar o app Cardápios"}</h3>
                <p className="muted small">Arante Softweres — Cardápios Inteligentes</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowHelp(false)}
                aria-label="Fechar">×</button>
            </div>
            {installed ? (
              <p className="muted">
                Você já está usando o app instalado, em tela cheia e com ícone na
                tela inicial do celular. Pedidos, painel e pagamentos continuam
                precisando de internet, com dados sempre atualizados.
              </p>
            ) : ios ? (
              <ol className="install-steps">
                <li>Toque no botão <strong>Compartilhar</strong> do Safari (quadrado com seta para cima).</li>
                <li>Role e toque em <strong>Adicionar à Tela de Início</strong>.</li>
                <li>Toque em <strong>Adicionar</strong>. O ícone Cardápios aparece na sua tela inicial.</li>
              </ol>
            ) : android ? (
              <ol className="install-steps">
                <li>Toque no menu <strong>⋮</strong> do Chrome, no canto superior.</li>
                <li>Toque em <strong>Instalar app</strong> (ou <strong>Adicionar à tela inicial</strong>).</li>
                <li>Confirme em <strong>Instalar</strong>. O ícone Cardápios aparece na sua tela inicial.</li>
              </ol>
            ) : (
              <ol className="install-steps">
                <li>No celular Android (Chrome): menu <strong>⋮ → Instalar app</strong>.</li>
                <li>No iPhone (Safari): <strong>Compartilhar → Adicionar à Tela de Início</strong>.</li>
                <li>No computador (Chrome/Edge): ícone de instalar na barra de endereço.</li>
              </ol>
            )}
            <p className="muted small" style={{ marginTop: ".8rem" }}>
              É o mesmo sistema, instalado direto do site — sem loja de aplicativos
              e sem baixar arquivo. Atualiza sozinho a cada acesso.
            </p>
            <button type="button" className="btn btn-gold btn-block" style={{ marginTop: "1rem" }}
              onClick={() => setShowHelp(false)}>Entendi</button>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  useEffect(() => {
    let active = true;
    import("./legacy-app.js").then(({ startCardapios }) => {
      if (active) startCardapios();
    });
    return () => { active = false; };
  }, []);

  return (
    <>
      <div id="app" tabIndex="-1" aria-live="polite" />
      <div id="overlay" className="overlay" hidden />
      <aside id="drawer" className="drawer" aria-hidden="true" aria-label="Menu de navegação" />
      <div id="modal-root" />
      <InstallApp />
      <div id="toast-root" aria-live="assertive" aria-atomic="true" />
    </>
  );
}
