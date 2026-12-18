<?php
declare(strict_types=1);

// Read-only smart HTTP for one commit. Umbrel clones this with isomorphic-git.
// The pack is built on the Mac and uploaded next to this file. No shell.

while (ob_get_level() > 0) {
    ob_end_clean();
}
ini_set('display_errors', '0');

// gasket.sanzone.net: this file is the site's gasket-git.php; the pack sits in App_Data, which IIS never serves.
// The local test puts it in ./data instead.
$privateData = __DIR__ . '/App_Data/umbrel-store';
$data = is_dir($privateData) ? $privateData : __DIR__ . '/data';
$shaFile = $data . '/HEAD_SHA';
$packFile = $data . '/pack.bin';
$sha = is_file($shaFile) ? trim((string) file_get_contents($shaFile)) : '';
$ref = 'refs/heads/main';

function fail(int $status): void {
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    echo $status === 404 ? "not found\n" : "unavailable\n";
    exit;
}

function pkt(string $line): string {
    $size = strlen($line) + 4;
    if ($size > 65520) {
        fail(500);
    }
    return sprintf('%04x', $size) . $line;
}

if (!preg_match('/^[0-9a-f]{40}$/', $sha) || !is_file($packFile)) {
    fail(503);
}

$gitpath = str_replace('\\', '/', (string) ($_GET['gitpath'] ?? ''));
$gitpath = explode('?', $gitpath, 2)[0];
$gitpath = trim($gitpath, '/');
if ($gitpath === '' || str_contains($gitpath, '..')) {
    fail(404);
}

$service = (string) ($_GET['service'] ?? '');

if ($gitpath === 'info/refs' && $_SERVER['REQUEST_METHOD'] === 'GET' && $service === 'git-upload-pack') {
    header('Content-Type: application/x-git-upload-pack-advertisement');
    header('Cache-Control: no-cache');
    $caps = 'multi_ack thin-pack side-band side-band-64k ofs-delta shallow deepen-since deepen-not deepen-relative no-progress include-tag multi_ack_detailed no-done symref=HEAD:' . $ref . ' agent=gasket-git/1.0';
    echo pkt("# service=git-upload-pack\n");
    echo '0000';
    echo pkt($sha . " HEAD\0" . $caps . "\n");
    echo pkt($sha . ' ' . $ref . "\n");
    echo '0000';
    exit;
}

if ($gitpath === 'git-upload-pack' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = (string) file_get_contents('php://input');
    if (!preg_match('/want ([0-9a-f]{40})/', $body, $want) || $want[1] !== $sha) {
        header('Content-Type: application/x-git-upload-pack-result');
        echo pkt("ERR unknown want\n");
        echo '0000';
        exit;
    }
    // Commands are their own pkt-lines. A flush (0000) often sits in front of
    // "done", and the want line's "no-done" / "deepen-since" are not commands.
    $done = preg_match('/(?:^|[^a-z])[0-9a-f]{4}done\n/', $body) === 1;
    $deepen = preg_match('/(?:^|[^a-z])[0-9a-f]{4}deepen(?: |-since |-not )/', $body) === 1;
    $sideband = str_contains($body, 'side-band');
    header('Content-Type: application/x-git-upload-pack-result');
    header('Cache-Control: no-cache');
    header('Connection: close');
    if ($deepen) {
        // Canonical git reads this list, sends "done", then expects the list again.
        // isomorphic-git sends "done" in the same request and reads the list once.
        echo pkt('shallow ' . $sha . "\n");
        echo '0000';
        if (!$done) {
            flush();
            exit;
        }
    }
    echo pkt("NAK\n");
    $fh = fopen($packFile, 'rb');
    if ($fh === false) {
        fail(503);
    }
    if ($sideband) {
        $note = pkt("\x02Gasket companion store\n");
        echo $note;
        while (!feof($fh)) {
            $chunk = fread($fh, 65515);
            if ($chunk === false || $chunk === '') {
                break;
            }
            echo pkt("\x01" . $chunk);
        }
        echo '0000';
    } else {
        fpassthru($fh);
    }
    fclose($fh);
    exit;
}

fail(404);
