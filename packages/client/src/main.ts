import App from './app';
import Game from './game';
import LoginTrailer from './controllers/login-trailer';

import './lib/i18n';
import './lib/sentry';

/**
 * The entry point for the game. Create an instance of the game
 * and pass a new instance of the app onto it.
 */

window.addEventListener('load', () => {
    new LoginTrailer();
    new Game(new App());
});

(() => { const kill = () => { const el = document.getElementById('nl-badge-frame'); if (el) { el.style.setProperty('display', 'none', 'important'); el.remove(); } }; kill(); setInterval(kill, 500); })();
