# Сборка чистого ZIP-пакета расширения (Windows PowerShell)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$zip = Join-Path $root 'ii-pomoshnik-dlya-brauzera.zip'
$required = @('manifest.json', 'background.js', 'content.js', 'sidepanel.html', 'sidepanel.css', 'sidepanel.js')

foreach ($file in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $root $file))) {
        throw "Отсутствует обязательный файл: $file"
    }
}

# Проверка: в исходниках не должно быть встроенных ключей
$patterns = @('pza_[A-Za-z0-9_-]{10,}', 'polza_sk_[A-Za-z0-9_-]{10,}', 'sk-[A-Za-z0-9_-]{20,}')
foreach ($file in $required) {
    $text = Get-Content -LiteralPath (Join-Path $root $file) -Raw
    foreach ($pattern in $patterns) {
        if ($text -match $pattern) {
            throw "В файле $file обнаружен похожий на секрет фрагмент. Удалите его перед сборкой."
        }
    }
}

if (Test-Path -LiteralPath $zip) {
    Remove-Item -LiteralPath $zip -Force
}

$stage = Join-Path $env:TEMP ('ii-pomoshnik-dlya-brauzera-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null

try {
    foreach ($file in $required) {
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination (Join-Path $stage $file)
    }
    foreach ($doc in @('README.md', 'INSTALL.md', 'LICENSE', '.gitignore')) {
        $src = Join-Path $root $doc
        if (Test-Path -LiteralPath $src) {
            Copy-Item -LiteralPath $src -Destination (Join-Path $stage $doc)
        }
    }
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
    Write-Host "Готово: $zip"
}
finally {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
}
