# Optional official PDF.js support assets, exact version only. No bundle replacement.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'wwwroot/lib/pdfjs'
$version = '6.5.438'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('matra-pdfjs-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try {
    Push-Location $temp
    try {
        $archive = (& npm pack "pdfjs-dist@$version" --silent | Select-Object -Last 1)
        if ($LASTEXITCODE -ne 0 -or -not $archive) { throw 'npm pack failed' }
        & tar -xf $archive
        if ($LASTEXITCODE -ne 0) { throw 'tar extraction failed' }
        $package = Join-Path $temp 'package'
        $metadata = Get-Content (Join-Path $package 'package.json') -Raw | ConvertFrom-Json
        if ($metadata.version -ne $version) { throw 'PDF.js package version mismatch' }
        foreach ($dir in @('cmaps','standard_fonts','wasm','iccs')) {
            if (-not (Test-Path (Join-Path $package $dir))) { throw "Missing official asset folder: $dir" }
        }
        foreach ($dir in @('cmaps','standard_fonts','wasm','iccs')) {
            Copy-Item (Join-Path $package $dir) -Destination $target -Recurse -Force
        }
        Copy-Item (Join-Path $package 'LICENSE') (Join-Path $target 'ASSETS-LICENSE.txt') -Force
        @{version=$version;installed=$true} | ConvertTo-Json -Compress | Set-Content (Join-Path $target 'assets-config.json') -Encoding Ascii
        Write-Host 'Installed matching official PDF support assets. Restart app and reload browser.'
    } finally { Pop-Location }
} finally { Remove-Item $temp -Recurse -Force }
