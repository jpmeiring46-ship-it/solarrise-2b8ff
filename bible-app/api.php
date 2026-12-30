<?php
// Accounts and reading progress for the Bible app.
// Data is kept in one SQLite file outside the public web folder.
declare(strict_types=1);

const NIGHTS = 365;
const SESSION_DAYS = 90;
const COOKIE = 'bible_session';

$config = require __DIR__ . '/config.php';
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function reply(array $data, int $status = 200): never {
    http_response_code($status);
    echo json_encode($data);
    exit;
}
function fail(string $message, int $status = 400): never { reply(['error' => $message], $status); }

set_exception_handler(function (Throwable $e): void {
    error_log('Bible app: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Something went wrong on our side. Please try again in a minute.']);
});

function dataDir(array $config): string {
    if ($config['data_dir'] !== '') return rtrim($config['data_dir'], '/');
    // cPanel keeps every account in /home/name (or /home2/name and so on).
    if (preg_match('~^/home\d*/[^/]+~', __DIR__, $m)) return $m[0] . '/bible-data';
    // Never guess: a wrong folder could put the accounts on the public web.
    throw new RuntimeException('Set data_dir in config.php to a folder outside the public web folder.');
}

function db(array $config): PDO {
    $dir = dataDir($config);
    if (!is_dir($dir) && !mkdir($dir, 0700, true)) throw new RuntimeException("Cannot create $dir");
    $db = new PDO("sqlite:$dir/bible.sqlite", null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $db->exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
    $db->exec('
        CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS resets (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS progress (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, night INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (user_id, night));
        CREATE TABLE IF NOT EXISTS attempts (what TEXT NOT NULL, at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS attempts_what ON attempts (what, at);
    ');
    return $db;
}

function run(PDO $db, string $sql, array $args = []): PDOStatement {
    $q = $db->prepare($sql);
    $q->execute($args);
    return $q;
}

/** Counts this try, and stops when there were too many in the last 15 minutes. */
function limit(PDO $db, string $what, int $max): void {
    run($db, 'DELETE FROM attempts WHERE at < ?', [time() - 900]);
    run($db, 'INSERT INTO attempts VALUES (?, ?)', [$what, time()]);
    if (run($db, 'SELECT COUNT(*) FROM attempts WHERE what = ?', [$what])->fetchColumn() > $max)
        fail('Too many tries. Please wait 15 minutes and try again.', 429);
}

function sessionCookie(array $config, string $value, int $expires): void {
    setcookie(COOKIE, $value, [
        'expires' => $expires, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax',
        'secure' => str_starts_with($config['site_url'], 'https://'),
    ]);
}

function startSession(PDO $db, array $config, int $userId): void {
    $token = bin2hex(random_bytes(32));
    $expires = time() + SESSION_DAYS * 86400;
    run($db, 'DELETE FROM sessions WHERE expires < ?', [time()]);
    run($db, 'INSERT INTO sessions VALUES (?, ?, ?)', [hash('sha256', $token), $userId, $expires]);
    sessionCookie($config, $token, $expires);
}

function currentUser(PDO $db): ?array {
    $token = $_COOKIE[COOKIE] ?? '';
    if (!is_string($token) || $token === '') return null;
    return run($db, 'SELECT users.* FROM sessions JOIN users ON users.id = user_id WHERE token = ? AND expires > ?',
        [hash('sha256', $token), time()])->fetch() ?: null;
}

function account(PDO $db, array $user): array {
    $read = run($db, 'SELECT night, day FROM progress WHERE user_id = ? ORDER BY night', [$user['id']])->fetchAll(PDO::FETCH_KEY_PAIR);
    return ['email' => $user['email'], 'read' => (object) $read];
}

function newPassword(mixed $password): string {
    if (!is_string($password) || strlen($password) < 8) fail('Please choose a password of at least 8 characters.');
    if (strlen($password) > 72) fail('That password is too long. Please use 72 characters or fewer.');
    return password_hash($password, PASSWORD_BCRYPT);
}

$action = $_GET['action'] ?? '';
$in = [];
if ($action !== 'me') {
    // A custom header can't be sent from another website, so this blocks forged requests.
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_BIBLE_APP'] ?? '') !== '1') fail('Not allowed.', 403);
    $in = json_decode(file_get_contents('php://input', false, null, 0, 65536) ?: '', true);
    if (!is_array($in)) fail('Please try again.');
}

$db = db($config);
$ip = $_SERVER['REMOTE_ADDR'] ?? '';
$email = strtolower(trim(is_string($in['email'] ?? null) ? $in['email'] : ''));

switch ($action) {
case 'me':
    $user = currentUser($db);
    reply(['account' => $user ? account($db, $user) : null]);

case 'signup':
    limit($db, "signup $ip", 10);
    if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Please check the email address.');
    $hash = newPassword($in['password'] ?? null);
    if (run($db, 'INSERT OR IGNORE INTO users (email, password, created) VALUES (?, ?, ?)', [$email, $hash, time()])->rowCount() === 0)
        fail('That email already has an account. Please sign in.', 409);
    $user = run($db, 'SELECT * FROM users WHERE email = ?', [$email])->fetch();
    startSession($db, $config, $user['id']);
    reply(['account' => account($db, $user)]);

case 'login':
    limit($db, "login $ip", 30);
    limit($db, "login $ip $email", 10);
    $user = run($db, 'SELECT * FROM users WHERE email = ?', [$email])->fetch();
    $password = is_string($in['password'] ?? null) ? $in['password'] : '';
    // Do the same slow work either way, so the timing doesn't show which emails have accounts.
    $ok = $user ? password_verify($password, $user['password']) : !password_hash(substr($password, 0, 72), PASSWORD_BCRYPT);
    if (!$user || !$ok) fail("That email and password don't match.", 401);
    startSession($db, $config, $user['id']);
    reply(['account' => account($db, $user)]);

case 'logout':
    if (is_string($_COOKIE[COOKIE] ?? null)) run($db, 'DELETE FROM sessions WHERE token = ?', [hash('sha256', $_COOKIE[COOKIE])]);
    sessionCookie($config, '', 1);
    reply(['account' => null]);

case 'forgot':
    limit($db, "forgot $ip", 10);
    limit($db, "forgot $email", 3);
    $user = run($db, 'SELECT * FROM users WHERE email = ?', [$email])->fetch();
    if ($user) {
        $token = bin2hex(random_bytes(32));
        run($db, 'DELETE FROM resets WHERE user_id = ? OR expires < ?', [$user['id'], time()]);
        run($db, 'INSERT INTO resets VALUES (?, ?, ?)', [hash('sha256', $token), $user['id'], time() + 3600]);
        $link = rtrim($config['site_url'], '/') . "/#reset-$token";
        $sent = mail($user['email'], 'Choose a new password for Family Bible nights',
            "Hello,\r\n\r\nOpen this link to choose a new password. It works once, for one hour:\r\n\r\n$link\r\n\r\nIf you didn't ask for this, you can ignore this email.\r\n",
            ['From' => "Family Bible nights <{$config['mail_from']}>", 'Content-Type' => 'text/plain; charset=utf-8'],
            '-f' . $config['mail_from']);
        if (!$sent) error_log('Bible app: the server refused to send a password reset email.');
    }
    reply(['ok' => true]);

case 'reset':
    limit($db, "reset $ip", 10);
    $token = hash('sha256', is_string($in['token'] ?? null) ? $in['token'] : '');
    $hash = newPassword($in['password'] ?? null);
    $user = run($db, 'SELECT users.* FROM resets JOIN users ON users.id = user_id WHERE token = ? AND expires > ?', [$token, time()])->fetch();
    if (!$user || run($db, 'DELETE FROM resets WHERE token = ?', [$token])->rowCount() !== 1)
        fail('This link is too old or was already used. Please ask for a new one.');
    run($db, 'UPDATE users SET password = ? WHERE id = ?', [$hash, $user['id']]);
    run($db, 'DELETE FROM sessions WHERE user_id = ?', [$user['id']]);
    startSession($db, $config, $user['id']);
    reply(['account' => account($db, $user)]);
}

// Everything below needs a signed-in person.
$user = currentUser($db) ?? fail('Please sign in again.', 401);

switch ($action) {
case 'save':
    // changes: {"12": "2026-01-31", "13": ""}. A date marks a night read, "" marks it unread.
    $changes = $in['changes'] ?? null;
    if (!is_array($changes) || count($changes) > NIGHTS) fail('Could not save.');
    $db->beginTransaction();
    foreach ($changes as $night => $day) {
        if (!is_int($night) || $night < 1 || $night > NIGHTS || !is_string($day)) fail('Could not save.');
        if ($day === '') run($db, 'DELETE FROM progress WHERE user_id = ? AND night = ?', [$user['id'], $night]);
        elseif (preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D', $day, $d) && checkdate((int) $d[2], (int) $d[3], (int) $d[1]))
            run($db, 'INSERT OR IGNORE INTO progress VALUES (?, ?, ?)', [$user['id'], $night, $day]);
        else fail('Could not save.');
    }
    $db->commit();
    reply(['account' => account($db, $user)]);

case 'delete':
    limit($db, "delete {$user['id']}", 10);
    if (!is_string($in['password'] ?? null) || !password_verify($in['password'], $user['password'])) fail("That password isn't right.", 403);
    run($db, 'DELETE FROM users WHERE id = ?', [$user['id']]);
    sessionCookie($config, '', 1);
    reply(['account' => null]);
}
fail('Not found.', 404);
