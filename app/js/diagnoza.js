// Strona diagnostyczna (diagnoza.html): sprawdza na telefonie, do którego nie ma dostępu, przeglądarkę, grafikę,
// tryb W przestrzeni (WebXR) i kamerę, a raport z danymi technicznymi wysyła do ../diagnoza.php.
import { averageBrightness, browserOf, isBlack } from "./diagnoza-dane.js";

const $ = (id) => document.getElementById(id);
const XR_TEST_MS = 5000; // tyle trwa test trybu W przestrzeni
const CAMERA_REQUEST = { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }; // jak w grze

const report = { wersja: 1, czas: new Date().toISOString(), strona: location.pathname, bledy: [] };
const answers = {};
let questions = 0;

addEventListener("error", (event) => report.bledy.push(String(event.message).slice(0, 300)));
addEventListener("unhandledrejection", (event) => report.bledy.push(String(event.reason?.message ?? event.reason).slice(0, 300)));

const step = (text) => ($("step").textContent = text);
const errorText = (error) => `${error?.name ?? "Error"}: ${error?.message ?? error}`.slice(0, 300);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const withTimeout = (promise, ms, label) =>
  Promise.race([promise, wait(ms).then(() => Promise.reject(new Error(`${label}: brak odpowiedzi po ${ms} ms`)))]);

// Bez dotknięcia: przeglądarka, ekran, grafika i to, co przeglądarka mówi o WebXR i kamerze.
async function basics() {
  const ua = navigator.userAgent;
  const data = navigator.userAgentData;
  let high = null;
  try {
    high = await data?.getHighEntropyValues?.(["model", "platformVersion", "fullVersionList"]);
  } catch {
    // starsze przeglądarki tego nie mają
  }
  report.przegladarka = {
    ...browserOf(ua, data?.brands ?? []),
    ua,
    model: high?.model || null,
    wersje: high?.fullVersionList?.map((b) => `${b.brand} ${b.version}`) ?? null,
  };
  report.ekran = { szerokosc: screen.width, wysokosc: screen.height, dpr: devicePixelRatio, okno: [innerWidth, innerHeight] };
  report.bezpieczna = isSecureContext;
  report.webgl = webglInfo();
  report.xr = { jest: Boolean(navigator.xr) };
  try {
    report.xr.ar = navigator.xr ? await withTimeout(navigator.xr.isSessionSupported("immersive-ar"), 3000, "isSessionSupported") : false;
  } catch (error) {
    report.xr.ar = errorText(error);
  }
  try {
    report.kameraUprawnienie = (await navigator.permissions?.query({ name: "camera" }))?.state ?? null;
  } catch (error) {
    report.kameraUprawnienie = errorText(error);
  }
}

function webglInfo() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return { ok: false };
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    return { ok: true, wersja: gl.getParameter(gl.VERSION), karta: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
  } catch (error) {
    return { ok: false, blad: errorText(error) };
  }
}

// Sesja AR jak w grze: XRWebGLLayer, zielony kwadrat na środku i, jeśli przeglądarka pozwoli, jasność obrazu z kamery.
async function xrTest() {
  const result = { uruchomiona: false };
  report.xr.test = result;
  if (report.xr.ar !== true) {
    result.pominiety = "przeglądarka nie zgłasza trybu immersive-ar";
    return;
  }
  const overlay = $("overlay");
  overlay.hidden = false;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { xrCompatible: true, alpha: true }) || canvas.getContext("webgl", { xrCompatible: true, alpha: true });
  let session;
  try {
    session = await withTimeout(
      navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["dom-overlay"],
        optionalFeatures: ["camera-access", "anchors"],
        domOverlay: { root: overlay },
      }),
      20000,
      "requestSession",
    );
  } catch (error) {
    result.blad = errorText(error);
    overlay.hidden = true;
    return;
  }
  result.uruchomiona = true;
  result.funkcje = [...(session.enabledFeatures ?? [])];
  result.polaWarstw = session.renderState.layers !== undefined;
  const ended = new Promise((resolve) => session.addEventListener("end", resolve, { once: true }));
  try {
    const layer = new XRWebGLLayer(session, gl, { alpha: true });
    session.updateRenderState({ baseLayer: layer });
    const space = await session.requestReferenceSpace("local");
    const binding = result.funkcje.includes("camera-access") && typeof XRWebGLBinding === "function" ? new XRWebGLBinding(session, gl) : null;
    const stats = { klatki: 0, zPozycja: 0, przyblizone: 0, jasnoscKamery: [] };
    const framebuffer = gl.createFramebuffer();
    const start = performance.now();
    await new Promise((resolve) => {
      const loop = (time, frame) => {
        stats.klatki++;
        const pose = frame.getViewerPose(space);
        if (pose) {
          stats.zPozycja++;
          if (pose.emulatedPosition) stats.przyblizone++;
        }
        drawSquare(gl, layer);
        if (binding && pose && stats.klatki % 20 === 0 && stats.jasnoscKamery.length < 6) {
          try {
            stats.jasnoscKamery.push(cameraBrightness(gl, binding, pose.views[0], framebuffer));
          } catch (error) {
            stats.bladKamery = errorText(error);
          }
        }
        if (performance.now() - start < XR_TEST_MS) session.requestAnimationFrame(loop);
        else resolve();
      };
      session.requestAnimationFrame(loop);
      wait(XR_TEST_MS + 4000).then(resolve); // gdy klatki w ogóle nie przychodzą
    });
    Object.assign(result, stats);
  } catch (error) {
    result.blad = errorText(error);
  }
  await session.end().catch(() => {});
  await withTimeout(ended, 3000, "end").catch(() => {});
  overlay.hidden = true;
  questions = 2;
}

function drawSquare(gl, layer) {
  const width = layer.framebufferWidth;
  const height = layer.framebufferHeight;
  const size = Math.round(Math.min(width, height) * 0.25);
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  gl.viewport(0, 0, width, height);
  gl.disable(gl.SCISSOR_TEST);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(Math.round((width - size) / 2), Math.round((height - size) / 2), size, size);
  gl.clearColor(0.1, 0.8, 0.2, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.SCISSOR_TEST);
}

// Średnia jasność środka obrazu z kamery w sesji AR (funkcja camera-access).
function cameraBrightness(gl, binding, view, framebuffer) {
  if (!view?.camera) return null;
  const texture = binding.getCameraImage(view.camera);
  if (!texture) return null;
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.readPixels(Math.floor((view.camera.width - size) / 2), Math.floor((view.camera.height - size) / 2), size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
  return averageBrightness(pixels);
}

// Zwykła kamera, jak w trybie Z kamerą: czy obraz przychodzi i czy nie jest czarny.
async function cameraTest() {
  const result = {};
  report.kamera = result;
  if (!navigator.mediaDevices?.getUserMedia) {
    result.blad = "przeglądarka nie daje dostępu do kamery";
    return;
  }
  let stream;
  try {
    stream = await withTimeout(navigator.mediaDevices.getUserMedia(CAMERA_REQUEST), 15000, "getUserMedia");
  } catch (error) {
    result.blad = errorText(error);
    return;
  }
  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings?.() ?? {};
  result.etykieta = track?.label ?? null;
  result.ustawienia = { szerokosc: settings.width, wysokosc: settings.height, klatki: settings.frameRate, strona: settings.facingMode };
  const video = $("preview");
  video.hidden = false;
  video.srcObject = stream;
  try {
    await withTimeout(video.play(), 5000, "play");
    await wait(1500); // kamera ustawia naświetlenie
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 36;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    result.jasnosc = [];
    for (let i = 0; i < 3; i++) {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      result.jasnosc.push(averageBrightness(context.getImageData(0, 0, canvas.width, canvas.height).data));
      await wait(400);
    }
    result.rozmiar = [video.videoWidth, video.videoHeight];
  } catch (error) {
    result.blad = errorText(error);
  }
  for (const t of stream.getTracks()) t.stop();
  video.srcObject = null;
  video.hidden = true;
  try {
    result.kamery = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput").length;
  } catch {
    // bez listy kamer raport i tak jest pełny
  }
}

function summary() {
  const lines = [];
  const add = (ok, text) => lines.push(`${ok ? "✓" : "✗"} ${text}`);
  const b = report.przegladarka;
  add(b.name === "Chrome", `Przeglądarka: ${b.name}${b.chrome ? ` ${b.chrome}` : ""}, Android ${b.android ?? "?"}${b.model ? `, ${b.model}` : ""}`);
  add(report.webgl.ok, `Grafika: ${report.webgl.ok ? report.webgl.karta : "brak WebGL"}`);
  add(report.xr.ar === true, `Tryb „W przestrzeni”: ${report.xr.ar === true ? "dostępny" : "niedostępny"}`);
  const xr = report.xr.test;
  if (xr?.uruchomiona) {
    const black = xr.jasnoscKamery?.some(isBlack);
    add(!xr.blad && xr.klatki > 0, `Test AR: ${xr.klatki ?? 0} klatek, śledzenie w ${xr.zPozycja ? Math.round((100 * (xr.zPozycja - xr.przyblizone)) / xr.zPozycja) : 0}% klatek${xr.blad ? `, błąd: ${xr.blad}` : ""}`);
    if (xr.jasnoscKamery?.length) add(!black, `Obraz z kamery w AR: jasność ${xr.jasnoscKamery.join(", ")}${black ? " (czarny)" : ""}`);
  } else if (xr?.blad) add(false, `Test AR się nie uruchomił: ${xr.blad}`);
  const camera = report.kamera;
  if (camera?.blad) add(false, `Kamera: ${camera.blad}`);
  else if (camera) add(!camera.jasnosc?.some(isBlack), `Kamera: ${camera.rozmiar?.join("×") ?? "?"}, jasność ${camera.jasnosc?.join(", ") ?? "?"}`);
  if (report.gracz) add(report.gracz.obrazKamery === "pokoj", `Widać było: ${report.gracz.obrazKamery === "pokoj" ? "pokój" : "czarno"}, zielony kwadrat: ${report.gracz.zielonyKwadrat === "byl" ? "tak" : "nie"}`);
  if (report.bledy.length) add(false, `Błędy: ${report.bledy.join("; ")}`);
  return lines;
}

async function send() {
  const sent = $("sent");
  try {
    const response = await fetch("../diagnoza.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(report) });
    sent.textContent = response.ok
      ? "Raport wysłany. Dziękujemy!"
      : `Nie udało się wysłać raportu (kod ${response.status}). Dotknij „Skopiuj raport” i wyślij go wiadomością.`;
  } catch {
    sent.textContent = "Nie udało się wysłać raportu. Dotknij „Skopiuj raport” i wyślij go wiadomością.";
  }
}

async function finish() {
  $("ask").hidden = true;
  $("summary").replaceChildren(...summary().map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  $("result").hidden = false;
  step("");
  await send();
}

async function run() {
  const start = $("start");
  start.disabled = true;
  step("Test trybu „W przestrzeni”…");
  await xrTest(); // pierwszy, bo przeglądarka otwiera sesję AR tylko zaraz po dotknięciu
  step("Test kamery…");
  await cameraTest();
  if (questions) {
    step("");
    $("ask").hidden = false;
    $("ask").scrollIntoView({ behavior: "smooth" });
  } else {
    await finish();
  }
}

for (const group of document.querySelectorAll("[data-question]")) {
  group.addEventListener("click", (event) => {
    const button = event.target.closest("[data-answer]");
    if (!button) return;
    for (const other of group.querySelectorAll("[data-answer]")) other.setAttribute("aria-pressed", String(other === button));
    answers[group.dataset.question] = button.dataset.answer;
    if (Object.keys(answers).length === questions) {
      report.gracz = { ...answers };
      finish();
    }
  });
}

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(report, null, 1));
    $("copy").textContent = "Skopiowano";
  } catch {
    $("copy").textContent = "Nie udało się skopiować";
  }
});

$("start").addEventListener("click", run);

basics().finally(() => {
  const start = $("start");
  start.textContent = "Sprawdź";
  start.disabled = false;
  step(report.xr.ar === true ? "Po dotknięciu „Sprawdź” na kilka sekund włączy się tryb „W przestrzeni”." : "");
});
