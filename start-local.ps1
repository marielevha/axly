$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$portableNode = Join-Path $PSScriptRoot '.tools\node-v22.23.5-win-x64'
if (Test-Path (Join-Path $portableNode 'node.exe')) {
    $env:PATH = "$portableNode;$env:PATH"
}
$env:NODE_USE_SYSTEM_CA = '1'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js est requis pour lancer le serveur.'
}
if (-not (Test-Path 'node_modules\next\dist\bin\next')) {
    & npm.cmd ci --ignore-scripts --no-audit --no-fund --fetch-retries=0 --cache .tools/npm-cache
    if ($LASTEXITCODE -ne 0) { throw 'Installation des dependances impossible.' }
}
& npm.cmd run dev -- --port 3100
exit $LASTEXITCODE
