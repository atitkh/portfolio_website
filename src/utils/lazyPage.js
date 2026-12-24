import { lazy } from 'react';

const RELOADED = 'reloaded-for-new-version';

// Like React.lazy, for pages that live in their own file. After a new deploy the
// files an open tab knows about are gone, so a failed load reloads the page once.
export const lazyPage = (load) => lazy(async () => {
    try {
        const page = await load();
        sessionStorage.removeItem(RELOADED);
        return page;
    } catch (error) {
        if (sessionStorage.getItem(RELOADED)) throw error;
        sessionStorage.setItem(RELOADED, '1');
        window.location.reload();
        return new Promise(() => { }); // keep the loading screen until the reload
    }
});
