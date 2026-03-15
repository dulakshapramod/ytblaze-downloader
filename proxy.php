<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit;
}

$rawInput = file_get_contents('php://input');
$inputData = json_decode($rawInput, true);

// v10 Payload Mapping
$payload = [
    'url' => $inputData['url'] ?? '',
    'vQuality' => $inputData['videoQuality'] ?? '720',
    'filenameStyle' => 'pretty'
];

if (($inputData['downloadMode'] ?? 'video') === 'audio') {
    $payload['isAudioOnly'] = true;
    $payload['vQuality'] = 'max'; // for audio
}

$instances = [
    'https://cobalt.lonelil.me/',
    'https://co.wuk.sh/',
    'https://api.cobalt.tools/'
];

$finalResponse = ['status' => 'error', 'text' => 'All servers failed'];

foreach ($instances as $instance) {
    $ch = curl_init($instance);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Accept: application/json',
        'Content-Type: application/json'
    ]);
    curl_setopt($ch, CURLOPT_USERAGENT, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
    curl_setopt($ch, CURLOPT_TIMEOUT, 15);

    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($httpCode >= 200 && $httpCode < 300) {
        $data = json_decode($response, true);
        if (isset($data['url']) || isset($data['status'])) {
            echo $response;
            exit;
        }
    }
}

echo json_encode(['status' => 'error', 'text' => 'Failed to connect to downloader servers. Please try again in a few minutes.']);
?>
