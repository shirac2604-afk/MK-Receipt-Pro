param(
  [Parameter(Mandatory = $true)]
  [string]$ExpectedThumbprint
)

$ErrorActionPreference = 'Stop'
$thumbprint = $ExpectedThumbprint.Trim().ToUpperInvariant()
if ($thumbprint -notmatch '^[0-9A-F]{40}$') {
  throw "Configure WINDOWS_SIGNER_THUMBPRINT with the approved signing certificate thumbprint."
}

$package = Get-Content package.json -Raw | ConvertFrom-Json
$installer = "release/Maptehot-LaHatzlaha-$($package.version)-Setup.exe"
$app = "release/win-unpacked/MaptehotLaHatzlaha.exe"
foreach ($file in @($installer, $app)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
    throw "Expected signed executable was not produced: $file"
  }
  $signature = Get-AuthenticodeSignature -LiteralPath $file
  if ($signature.Status -ne "Valid" -or -not $signature.SignerCertificate) {
    throw "Authenticode validation failed: $file"
  }
  if ($signature.SignerCertificate.Thumbprint.ToUpperInvariant() -ne $thumbprint) {
    throw "Unexpected signing certificate: $file"
  }
  if (-not $signature.TimeStamperCertificate) {
    throw "Missing trusted timestamp: $file"
  }
}
$hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $([IO.Path]::GetFileName($installer))" | Set-Content -Encoding ascii release/SHA256SUMS.txt
