# serve.ps1 - local preview server for crispr-design.
#
# Why this exists: the site uses ES modules, which browsers refuse to load over
# file://, so the folder has to be served over HTTP. This needs nothing
# installed - no Python, no Node, no VS Code extension - only Windows
# PowerShell, which is already there.
#
# Run it from this folder:
#     powershell -ExecutionPolicy Bypass -File .\serve.ps1
#     .\serve.cmd                      (the same thing, shorter)
#     .\serve.cmd -Port 5501           (when you want THAT port)
#     npm run serve -- -Port 5501       (the same, from the NPM SCRIPTS panel)
#
# Then open the address the script prints. Close the window to stop it.
#
# The port is a PARAMETER rather than a line to edit. It was a constant, and
# the error below told the reader to go and change the source - which is a
# poor answer for a runtime choice, leaves the repository dirty, and differs
# per machine and per moment: 5500 was held by something else on this machine
# one morning and free the same afternoon. serve.cmd has forwarded %* to here
# since it was written, so it was always meant to take arguments.
#
# With no -Port, it opens the first free port from 5500 upwards and prints
# which one it got. With -Port, it opens that one or stops.
param([int]$Port = 5500)

# ASKED FOR, OR MERELY DEFAULTED - and the two deserve opposite behaviour.
#
# 5500 is not reliably free on a development machine: it was held by something
# else here one morning and free the same afternoon, and it is the default of
# several editor preview extensions, so whether it answers depends on what
# else happens to be open. The script's answer to that was to stop and explain
# which flag to add - a correct sentence, and the wrong one, because nobody
# who types `npm run serve` cares WHICH port they get, they care that the site
# comes up.
# So a defaulted port walks up to the first one that is free. A port the
# reader actually named does not: asking for 5502 and silently being given
# 5503 would hand them an address that is not the one their other window, or
# their notes, is pointing at. PSBoundParameters is what tells the two apart -
# $Port alone cannot, since it holds 5500 either way.
#
# And the port that was OPENED is $chosen, not $port, because PowerShell
# variable names are CASE-INSENSITIVE: $port and $Port are one variable, so
# `$port = $try` inside the loop silently overwrote the parameter, `$port -ne
# $Port` could never be true, and the line telling the reader the server had
# moved never printed. Found by running it: 5500, 5501 and 5502 were all held,
# the server came up on 5503, and said nothing about it. Nothing in the source
# looks wrong, which is the whole problem with that trap.
$explicit = $PSBoundParameters.ContainsKey("Port")
$span = if ($explicit) { 0 } else { 10 }
$root = [System.IO.Path]::GetFullPath($PSScriptRoot)

$listener = $null
$chosen = $Port
$lastError = $null
foreach ($try in $Port..($Port + $span)) {
    $candidate = New-Object System.Net.HttpListener
    $candidate.Prefixes.Add("http://localhost:$try/")
    try {
        $candidate.Start()
        $listener = $candidate
        $chosen = $try
        break
    } catch {
        $lastError = $_.Exception.Message
        $candidate.Close()
    }
}

if ($null -eq $listener) {
    Write-Host ""
    if ($explicit) {
        Write-Host "Could not open port $Port." -ForegroundColor Red
        Write-Host $lastError
        Write-Host ""
        Write-Host "You asked for that port, so this stops rather than moving to"
        Write-Host "another one. Close whatever holds it, or name a free one:"
        Write-Host ""
        Write-Host "    .\serve.cmd -Port $($Port + 1)"
    } else {
        Write-Host "No free port between $Port and $($Port + $span)." -ForegroundColor Red
        Write-Host $lastError
        Write-Host ""
        Write-Host "Close one of the servers already running, or name a port:"
        Write-Host ""
        Write-Host "    .\serve.cmd -Port 8080"
    }
    Write-Host ""
    exit 1
}

Write-Host ""
Write-Host "  CRISPR Design is being served." -ForegroundColor Green
if (-not $explicit -and $chosen -ne $Port) {
    Write-Host "  Port $Port was taken, so this is on $chosen." -ForegroundColor Yellow
}
Write-Host "  Open:   http://localhost:$chosen/"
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
