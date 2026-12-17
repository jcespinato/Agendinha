/** Chave no localStorage com a escolha do usuário: "light" | "dark" (ausente = segue o sistema). */
export const THEME_KEY = "agd-tema";

/** Roda antes da pintura para não piscar: aplica o tema salvo ou o do sistema. */
export const themeScript = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}})()`;
