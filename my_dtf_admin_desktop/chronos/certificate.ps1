# Local temporary server identity. Never modify root trust or firewall.
$ErrorActionPreference = 'Stop'
$cert = $null
$password = $null
try {
    $pfx = $env:NEXUS_PFX_PATH
    if (-not $pfx -or -not $env:NEXUS_PFX_PASSWORD) { throw 'Missing certificate parameters' }
    $ip = $env:NEXUS_LISTEN_IP
    if (-not $ip -or $ip -notmatch '^(\d{1,3}\.){3}\d{1,3}$') { throw 'Invalid listen address' }
    $password = ConvertTo-SecureString $env:NEXUS_PFX_PASSWORD -AsPlainText -Force
    $cert = New-SelfSignedCertificate -Type SSLServerAuthentication -Subject 'CN=debieb Graphic Chronos' -TextExtension @("2.5.29.17={text}IPAddress=$ip") -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(1)
    $null = Export-PfxCertificate -Cert $cert -FilePath $pfx -Password $password -ErrorAction Stop
} finally {
    if ($cert) { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey -ErrorAction Stop }
    if ($password) { $password.Dispose() }
}
