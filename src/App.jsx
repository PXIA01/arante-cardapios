import { useEffect } from "react";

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
      <div id="toast-root" aria-live="assertive" aria-atomic="true" />
    </>
  );
}
