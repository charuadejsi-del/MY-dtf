# Local temporary server identity. Never modify root trust or firewall.
$ErrorActionPreference = 'Stop'
$cert = $null
$password = $null
try {
    $pfx = $env:NEXUS_PFX_PATH
    if (-not $pfx -or -not $env:NEXUS_PFX_PASSWORD) { throw 'Missing certificate parameters' }
    $password = ConvertTo-SecureString $env:NEXUS_PFX_PASSWORD -AsPlainText -Force
    $cert = New-SelfSignedCertificate -Type SSLServerAuthentication -Subject 'CN=Nexus Attendance Pilot' -TextExtension @('2.5.29.17={text}IPAddress=192.168.1.20') -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(1)
    $null = Export-PfxCertificate -Cert $cert -FilePath $pfx -Password $password -ErrorAction Stop
} finally {
    if ($cert) { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey -ErrorAction Stop }
    if ($password) { $password.Dispose() }
}
