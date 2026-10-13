# serve.ps1 - local preview server for crispr-design.
#
# Why this exists: the site uses ES modules, which browsers refuse to load over
# file://, so the folder has to be served over HTTP. This needs nothing
# installed - no Python, no Node, no VS Code extension - only Windows
# PowerShell, which is already there.
#
# Run it from this folder:
#     powershell -ExecutionPolicy Bypass -File .\serve.ps1
#
# Then open http://localhost:5500/ in Chrome. Close the window to stop it.

$port = 5500
$root = [System.IO.Path]::GetFullPath($PSScriptRoot)

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$port/")

try {
    $listener.Start()
} catch {
    Write-Host ""
    Write-Host "Could not open port $port." -ForegroundColor Red
    Write-Host $_.Exception.Message
    Write-Host ""
    Write-Host "Most likely another server is already using it. Close the other"
    Write-Host "terminal, or change the number on the 'port' line at the top of"
    Write-Host "this file and open the matching address instead."
    exit 1
}

Write-Host ""
Write-Host "  CRISPR Design is being served." -ForegroundColor Green
Write-Host "  Open:   http://localhost:$port/"
Write-Host "  Folder: $root"
Write-Host "  Close this window to stop the server."
Write-Host ""

# Served with no-store, so the browser never shows a stale file: an ordinary
# refresh (F5) is enough, no need for Ctrl+Shift+R after every change.
$mime = @{
    ".html" = "text/html; charset=utf-8"
    ".js"   = "text/javascript; charset=utf-8"
    ".mjs"  = "text/javascript; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".map"  = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".ico"  = "image/x-icon"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".woff2" = "font/woff2"
    ".xls"  = "application/vnd.ms-excel"
    ".md"   = "text/plain; charset=utf-8"
    ".txt"  = "text/plain; charset=utf-8"
}

while ($listener.IsListening) {

    try {
        $context = $listener.GetContext()
    } catch {
        break
    }

    $request  = $context.Request
    $response = $context.Response

    $rel = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)
    $rel = $rel.TrimStart('/')
    if ($rel -eq "") { $rel = "index.html" }
    $rel = $rel.Replace('/', '\')

    $full = ""
    $safe = $false
    try {
        $full = [System.IO.Path]::GetFullPath((Join-Path $root $rel))
        # Never serve anything outside the project folder.
        $safe = $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)
    } catch {
        $safe = $false
    }

    if ($safe -and (Test-Path -LiteralPath $full -PathType Leaf)) {

        $bytes = [System.IO.File]::ReadAllBytes($full)
        $ext   = [System.IO.Path]::GetExtension($full).ToLower()

        if ($mime.ContainsKey($ext)) {
            $response.ContentType = $mime[$ext]
        } else {
            $response.ContentType = "application/octet-stream"
        }

        $response.Headers.Add("Cache-Control", "no-store, must-revalidate")
        $response.StatusCode = 200
        $response.ContentLength64 = $bytes.Length
        $response.OutputStream.Write($bytes, 0, $bytes.Length)

        Write-Host ("  200  " + $request.Url.AbsolutePath)

    } else {

        $body = [System.Text.Encoding]::UTF8.GetBytes("404 - not found: $rel")
        $response.StatusCode = 404
        $response.ContentType = "text/plain; charset=utf-8"
        $response.ContentLength64 = $body.Length
        $response.OutputStream.Write($body, 0, $body.Length)

        Write-Host ("  404  " + $request.Url.AbsolutePath) -ForegroundColor Yellow
    }

    $response.Close()
}

$listener.Stop()
