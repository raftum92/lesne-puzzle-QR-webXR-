// Dane strony diagnostycznej (diagnoza.html): rozpoznanie przeglądarki i jasność obrazu z kamery. Bez DOM.

const IN_APP = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|GSA\//;
const VENDOR = /HuaweiBrowser|HonorBrowser|HBPC|SamsungBrowser|MiuiBrowser|HeyTapBrowser|VivoBrowser|OPR\/|EdgA|YaBrowser|Firefox/;

// Przeglądarka z nagłówka User-Agent i listy marek (navigator.userAgentData.brands, jeśli jest).
export function browserOf(ua, brands = []) {
  const chrome = /Chrome\/(\d+)/.exec(ua)?.[1];
  const android = /Android (\d+(?:\.\d+)?)/.exec(ua)?.[1] ?? null;
  const webview = /; wv\)/.test(ua);
  const inApp = IN_APP.exec(ua)?.[0] ?? null;
  const vendor = VENDOR.exec(ua)?.[0] ?? null;
  const name = inApp
    ? `w aplikacji: ${inApp}`
    : webview
      ? "WebView"
      : vendor ?? (chrome || brands.some((b) => b.brand === "Google Chrome") ? "Chrome" : "inna");
  return { name, chrome: chrome ? Number(chrome) : null, android, webview, inApp, vendor };
}

// Średnia jasność pikseli RGBA, od 0 (czarny) do 255 (biały), z wagami jasności dla oka.
export function averageBrightness(pixels) {
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    sum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    count++;
  }
  return count ? Math.round(sum / count) : null;
}

// Obraz z kamery prawie zupełnie czarny: nawet w ciemnym pokoju kamera daje szum jaśniejszy niż 8.
export const isBlack = (brightness) => brightness !== null && brightness < 8;
