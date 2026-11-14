// Strona diagnostyczna: rozpoznanie przeglądarki i czarnego obrazu z kamery na telefonie, do którego nie ma dostępu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { averageBrightness, browserOf, isBlack } from "../app/js/diagnoza-dane.js";

const CHROME = "Mozilla/5.0 (Linux; Android 15; DNP-NX9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";

test("browserOf rozpoznaje Chrome i wersje Chrome oraz Androida", () => {
  const browser = browserOf(CHROME, [{ brand: "Google Chrome", version: "142" }]);
  assert.equal(browser.name, "Chrome");
  assert.equal(browser.chrome, 142);
  assert.equal(browser.android, "15");
  assert.equal(browser.webview, false);
});

test("browserOf rozpoznaje WebView, przeglądarkę w aplikacji i przeglądarkę producenta", () => {
  const webview = "Mozilla/5.0 (Linux; Android 15; DNP-NX9 Build/HONORDNP; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36";
  assert.equal(browserOf(webview).name, "WebView");
  assert.equal(browserOf(`${webview} [FBAN/EMA;FBLC/pl_PL;FBAV/400.0]`).name, "w aplikacji: FBAN");
  assert.equal(browserOf(`${CHROME} HuaweiBrowser/15.0.4.301`).name, "HuaweiBrowser");
  assert.equal(browserOf(`${CHROME} SamsungBrowser/27.0`).name, "SamsungBrowser");
});

test("averageBrightness liczy średnią jasność pikseli RGBA, a isBlack rozpoznaje czarny obraz", () => {
  const black = new Uint8ClampedArray(4 * 100).fill(0);
  for (let i = 3; i < black.length; i += 4) black[i] = 255;
  assert.equal(averageBrightness(black), 0);
  assert.equal(isBlack(averageBrightness(black)), true);
  const grey = new Uint8ClampedArray([128, 128, 128, 255, 128, 128, 128, 255]);
  assert.equal(averageBrightness(grey), 128);
  assert.equal(isBlack(averageBrightness(grey)), false);
  assert.equal(isBlack(null), false, "brak pomiaru to nie czarny obraz");
});
