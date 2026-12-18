# NEXUS ATTENDANCE - temporary TLS handshake test only.
# No biometric data, attendance payloads, passwords, or certificates are exported.
$ErrorActionPreference = 'Stop'
$hostIp = '192.168.1.20'
$deviceIp = '192.168.1.11'
$port = 8082
$cert = $null
$listener = $null
$client = $null
$ssl = $null
try {
    $cert = New-SelfSignedCertificate -Type SSLServerAuthentication -Subject 'CN=Nexus Attendance Temporary Test' -TextExtension @('2.5.29.17={text}IPAddress=192.168.1.20') -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddHours(2)
    $listener = [System.Net.Sockets.TcpListener]::new([ipaddress]$hostIp,$port)
    $listener.Start()
    Write-Host 'TEST READY - 192.168.1.20:8082'
    Write-Host 'Make one test punch on the terminal. Maximum wait: 60 seconds.'
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    while ([DateTime]::UtcNow -lt $deadline) {
        if (-not $listener.Pending()) { Start-Sleep -Milliseconds 200; continue }
        $client = $listener.AcceptTcpClient()
        if ($client.Client.RemoteEndPoint.Address.ToString() -ne $deviceIp) {
            $client.Close(); $client = $null; continue
        }
        $client.ReceiveTimeout = 7000
        $client.SendTimeout = 7000
        $ssl = [System.Net.Security.SslStream]::new($client.GetStream(),$false)
        try {
            $task = $ssl.AuthenticateAsServerAsync($cert,$false,[System.Security.Authentication.SslProtocols]::Tls12,$false)
            if (-not $task.Wait(10000)) { throw 'TLS handshake timed out' }
            $task.GetAwaiter().GetResult()
            Write-Host ('RESULT: TLS_OK - ' + $ssl.SslProtocol) -ForegroundColor Green
            Write-Host 'Certificate accepted for this handshake; no attendance data read or acknowledged.'
        } catch {
            Write-Host 'RESULT: TLS_FAILED' -ForegroundColor Yellow
            Write-Host $_.Exception.GetBaseException().Message
        }
        return
    }
    Write-Host 'RESULT: NO_CONNECTION' -ForegroundColor Yellow
} catch {
    Write-Host 'RESULT: TEST_ERROR' -ForegroundColor Red
    Write-Host $_.Exception.GetBaseException().Message
} finally {
    if ($ssl) { $ssl.Dispose() }
    if ($client) { $client.Close() }
    if ($listener) { $listener.Stop() }
    if ($cert) {
        $certPath = 'Cert:\CurrentUser\My\' + $cert.Thumbprint
        try { Remove-Item -LiteralPath $certPath -DeleteKey -ErrorAction Stop }
        catch { Write-Host ('Temporary certificate cleanup needed: ' + $cert.Thumbprint) }
    }
    Write-Host 'Test finished. No firewall or certificate trust settings changed.'
}
