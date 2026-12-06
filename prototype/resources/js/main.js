import {toggleDarkMode, setInitialDarkMode} from './module/darkMode.js';
import {updatePageLanguage} from './module/language.js';

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const auth = await import('./services/auth.js');
        const theme = await import('./services/theme.js');
        const router = await import('./router.js');
        await auth.initAuth();
        theme.initTheme();
        router.initRouter();
        console.log("Main.js loaded");
    } catch (error) {
        console.error('Error initializing application:', error);
    }
});

function byId(id) {
    return document.getElementById(id);
}

export function initializeMain() {
    setInitialDarkMode();
    byId('darkModeToggle')?.addEventListener('click', toggleDarkMode);

    const mobileMenuButton = byId('mobile-menu-button');
    const navbar = byId('navbar-default');
    if (mobileMenuButton && navbar) {
        mobileMenuButton.addEventListener('click', () => {
            navbar.classList.toggle('hidden');
        });
    }

    const languageSelect = byId('language');
    const languageMap = globalThis.languageMap;
    if (languageSelect && languageMap) {
        const savedLanguage = localStorage.getItem('language') || 'en';
        languageSelect.value = savedLanguage;
        updatePageLanguage(savedLanguage, languageMap);

        languageSelect.addEventListener('change', function () {
            const selectedLanguage = this.value;
            localStorage.setItem('language', selectedLanguage);
            updatePageLanguage(selectedLanguage, languageMap);
        });
    }

    byId('logoutButton')?.addEventListener('click', logout);

    let historyArr = [];
    try {
        const stored = JSON.parse(sessionStorage.getItem('pageHistory'));
        if (Array.isArray(stored)) historyArr = stored;
    } catch (error) {
        console.error('Error reading page history:', error);
    }
    historyArr.push(window.location.href);
    sessionStorage.setItem('pageHistory', JSON.stringify(historyArr));
}

export function logout() {
    localStorage.removeItem('userToken');
    sessionStorage.removeItem('userToken');
    sessionStorage.removeItem('logout');
    sessionStorage.removeItem('username');
    sessionStorage.removeItem('theme');
    sessionStorage.removeItem('language');
    sessionStorage.removeItem('pageHistory');
    window.location.href = '../logout.html';
}
