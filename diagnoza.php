<?php
// Odbiera raport ze strony diagnostycznej gry (app/diagnoza.html) i dopisuje go do pliku diagnoza/raporty.jsonl
// w katalogu domowym konta, poza katalogiem strony, więc z przeglądarki nie da się go odczytać.
// Raport ma tylko dane techniczne: przeglądarkę, model telefonu, wyniki testów grafiki, kamery i WebXR.
// Adres IP nie jest zapisywany.

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function reply($status, $ok)
{
    http_response_code($status);
    echo json_encode(['ok' => $ok]);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    reply(405, false);
}

$body = file_get_contents('php://input', false, null, 0, 65536);
$report = json_decode($body === false ? '' : $body, true);
if (!is_array($report)) {
    reply(400, false);
}

// httpdocs/puzzle/diagnoza.php -> katalog domowy konta
$dir = dirname(__DIR__, 2) . '/diagnoza';
$file = $dir . '/raporty.jsonl';
if (!is_dir($dir) && !@mkdir($dir, 0700, true)) {
    reply(500, false);
}
if (is_file($file) && filesize($file) > 5 * 1024 * 1024) {
    reply(507, false); // ochrona przed zalaniem dysku
}

$line = json_encode(['odebrano' => gmdate('c'), 'raport' => $report], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($line === false || file_put_contents($file, $line . "\n", FILE_APPEND | LOCK_EX) === false) {
    reply(500, false);
}
reply(200, true);
