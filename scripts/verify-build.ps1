# Run from Windows PowerShell or PowerShell 7 with .NET SDK 10 installed.
# Nonzero exit is a failed gate; warnings are treated as errors, not suppressed.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    function Run-Dotnet { param([string[]]$Arguments) & dotnet @Arguments; if ($LASTEXITCODE -ne 0) { throw "dotnet failed: $($Arguments -join ' ')" } }
    Run-Dotnet -Arguments @('--info')
    Run-Dotnet -Arguments @('clean','Matra.csproj','-c','Debug')
    Run-Dotnet -Arguments @('clean','Matra.csproj','-c','Release')
    Run-Dotnet -Arguments @('restore','Matra.csproj')
    Run-Dotnet -Arguments @('build','Matra.csproj','-c','Debug','--no-restore','-warnaserror')
    Run-Dotnet -Arguments @('build','Matra.csproj','-c','Release','--no-restore','-warnaserror')
    if (Get-Command node -ErrorAction SilentlyContinue) {
        Get-ChildItem scripts -Filter 'test-*.js' | ForEach-Object { & node $_.FullName; if ($LASTEXITCODE -ne 0) { throw "Node test failed: $($_.Name)" } }
        Get-ChildItem wwwroot/js -Filter '*.js' -Recurse | ForEach-Object { & node --check $_.FullName; if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $($_.Name)" } }
    } else { Write-Warning 'Node.js unavailable: JavaScript tests not executed.' }
    Write-Host 'Build gates passed. Browser/HTTP end-to-end verification is still required.'
} finally { Pop-Location }
