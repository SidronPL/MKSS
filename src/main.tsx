import { render } from 'preact';
import { App } from './ui/App';
import './ui/style.css';

render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}

// Aplikacja jest głównym rejestrem kontroli: prosimy przeglądarkę, by nie czyściła danych przy braku miejsca.
// (Na iOS skuteczność zależy od wersji systemu i od dodania aplikacji do ekranu początkowego.)
navigator.storage?.persist?.().catch(() => undefined);
