$ErrorActionPreference = 'Stop'
# Bypass the Git for Windows launcher on each bundle operation.
$gitBin = Join-Path $env:ProgramFiles 'Git\mingw64\bin'
if (Test-Path "$gitBin\git.exe") {
    $env:PATH = "$gitBin;$env:PATH"
}

$packages = go list ./... | Where-Object { $_ -notmatch '/internal/(cli|e2e|grokbuild)$' }
if ($LASTEXITCODE -ne 0 -or !$packages) { throw 'go list failed' }

# CLI tests change process-wide settings. Run disjoint groups in separate
# processes, each with its own TestMain and the usual package working directory.
$binary = Join-Path $env:RUNNER_TEMP 'cli.test.exe'
go test -c -o $binary ./internal/cli
if ($LASTEXITCODE -ne 0) { throw 'CLI test build failed' }
$names = @(& $binary '-test.list' '^(Test|Example|Fuzz)')
if ($LASTEXITCODE -ne 0 -or !$names.Count) { throw 'CLI test discovery failed' }
$workers = 3
$jobs = foreach ($i in 0..($workers - 1)) {
    $group = for ($j = $i; $j -lt $names.Count; $j += $workers) { $names[$j] }
    if (!$group) { continue }
    Write-Host "CLI group $i ($($group.Count) tests)"
    Start-Process $binary -WorkingDirectory "$PWD/internal/cli" -NoNewWindow -PassThru `
        -ArgumentList "-test.timeout=10m", "-test.run=^($($group -join '|'))$"
}

go test -count=1 $packages
$failed = $LASTEXITCODE -ne 0
foreach ($job in $jobs) {
    $job.WaitForExit()
    if ($job.ExitCode -ne 0) { $failed = $true }
}
if ($failed) { throw 'Windows Go tests failed' }
