# Local, non-persistent ADMS protocol diagnostic. No attendance ACK, no payroll.
$ErrorActionPreference = 'Stop'
$serial = (Read-Host 'Enter the terminal serial number (SN)').Trim()
if ($serial -notmatch '^[A-Za-z0-9]{6,32}$') { throw 'Invalid serial' }
$cert = $null
$listener = $null
$hits = 0
$logBatches = 0
$validRows = 0
function Read-Headers($stream) {
    $buffer = [System.Collections.Generic.List[byte]]::new()
    while ($buffer.Count -lt 8192) {
        $b = $stream.ReadByte()
        if ($b -lt 0) { throw 'Connection ended' }
        $buffer.Add([byte]$b)
        $n = $buffer.Count
        if ($n -ge 4 -and $buffer[$n-4] -eq 13 -and $buffer[$n-3] -eq 10 -and $buffer[$n-2] -eq 13 -and $buffer[$n-1] -eq 10) {
            return [Text.Encoding]::ASCII.GetString($buffer.ToArray())
        }
    }
    throw 'Headers too large'
}
function Send-Reply($stream, [int]$status, [string]$body) {
    $payload = [Text.Encoding]::UTF8.GetBytes($body)
    $reason = if ($status -eq 200) {'OK'} else {'Service Unavailable'}
    $headers = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $status $reason"+[char]13+[char]10+"Content-Type: text/plain"+[char]13+[char]10+"Content-Length: "+$payload.Length+[char]13+[char]10+"Connection: close"+[char]13+[char]10+[char]13+[char]10)
    $stream.Write($headers,0,$headers.Length)
    $stream.Write($payload,0,$payload.Length)
    $stream.Flush()
}
try {
    $cert = New-SelfSignedCertificate -Type SSLServerAuthentication -Subject 'CN=Nexus ADMS Temporary Test' -TextExtension @('2.5.29.17={text}IPAddress=192.168.1.20') -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddHours(2)
    $listener = [Net.Sockets.TcpListener]::new([ipaddress]'192.168.1.20',8082)
    $listener.Start()
    Write-Host 'ADMS TEST V2 READY - make one test punch now. 120 seconds maximum.'
    $deadline = [DateTime]::UtcNow.AddSeconds(120)
    while ([DateTime]::UtcNow -lt $deadline -and $hits -lt 40 -and $validRows -eq 0) {
        if (-not $listener.Pending()) { Start-Sleep -Milliseconds 200; continue }
        $client = $listener.AcceptTcpClient()
        $ssl = $null
        try {
            if ($client.Client.RemoteEndPoint.Address.ToString() -ne '192.168.1.11') { continue }
            $hits++
            $client.ReceiveTimeout = 5000
            $client.SendTimeout = 5000
            $ssl = [Net.Security.SslStream]::new($client.GetStream(),$false)
            $task = $ssl.AuthenticateAsServerAsync($cert,$false,[Security.Authentication.SslProtocols]::Tls12,$false)
            if (-not $task.Wait(7000)) { throw 'TLS timeout' }
            $null = $task.GetAwaiter().GetResult()
            $ssl.ReadTimeout = 5000
            $ssl.WriteTimeout = 5000
            $header = Read-Headers $ssl
            $lines = $header -split '\r\n'
            if ($lines[0] -notmatch '^(GET|POST) (/[^\s]{1,2048}) HTTP/1\.[01]$') { throw 'Unsupported request' }
            $method = $Matches[1]
            $uri = [uri]('https://192.168.1.20'+$Matches[2])
            Add-Type -AssemblyName System.Web
            $q = [Web.HttpUtility]::ParseQueryString($uri.Query)
            if ($q['SN'] -cne $serial) { Write-Host 'SERIAL_MISMATCH'; Send-Reply $ssl 503 'Retry'; continue }
            $endpoint = $uri.AbsolutePath -replace '\.aspx$',''
            if ($method -eq 'GET' -and $endpoint -eq '/iclock/cdata' -and $q['options'] -eq 'all') {
                Write-Host 'ADMS_OPTIONS_REQUEST'
                # Construct the first line separately to avoid PowerShell array operator ambiguity.
                $options = @("GET OPTION FROM: $serial",'ATTLOGStamp=None','ErrorDelay=30','Delay=30','TransInterval=1','TransFlag=TransData AttLog','TimeZone=1','Realtime=1','ServerVer=2.2.14','PushProtVer=2.2.14','')
                Send-Reply $ssl 200 ($options -join [char]10)
            } elseif ($method -eq 'GET' -and $endpoint -in @('/iclock/getrequest','/iclock/ping')) {
                Write-Host 'ADMS_POLL'
                Send-Reply $ssl 200 'OK'
            } elseif ($method -eq 'POST' -and $endpoint -eq '/iclock/cdata' -and $q['table'] -ieq 'options') {
                # This is device configuration metadata, never attendance or biometric data.
                $cl = @($lines | Where-Object { $_ -match '^Content-Length:\s*[0-9]+
                $logBatches++
                $cl = @($lines | Where-Object { $_ -match '^Content-Length:\s*[0-9]+$' })
                if ($cl.Count -ne 1 -or @($lines | Where-Object { $_ -match '^Transfer-Encoding:' }).Count -ne 0) { throw 'Unsupported body framing' }
                $length = [long](($cl[0] -split ':',2)[1].Trim())
                if ($length -lt 1 -or $length -gt 262144) { throw 'Unsupported body length' }
                $body = New-Object byte[] ([int]$length)
                $offset = 0
                while ($offset -lt $length) {
                    $n = $ssl.Read($body,$offset,[int]($length-$offset))
                    if ($n -le 0) { throw 'Incomplete body' }
                    $offset += $n
                }
                $utf8 = [Text.UTF8Encoding]::new($false,$true)
                $records = @($utf8.GetString($body) -split '\r?\n' | Where-Object { $_ -ne '' })
                $count = 0
                if ($records.Count -le 2000) {
                    foreach ($record in $records) {
                        if ($record -cmatch '^[0-9A-Za-z_-]{1,32}\t\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\t\d{1,3}\t\d{1,3}(?:\t\d{0,16}){0,4}$') { $count++ }
                    }
                }
                [Array]::Clear($body,0,$body.Length)
                if ($count -gt 0 -and $count -eq $records.Count) {
                    $validRows = $count
                    Write-Host "RESULT: ATTLOG_FORMAT_OK - records: $count" -ForegroundColor Green
                } else { Write-Host 'RESULT: ATTLOG_FORMAT_UNKNOWN' -ForegroundColor Yellow }
                # Deliberately do not acknowledge attendance. The device should retain/retry.
                Send-Reply $ssl 503 'Retry'
                $records = $null; $record = $null
            } else {
                $kind = if ($endpoint -eq '/iclock/registry') {'REGISTRY'} elseif ($endpoint -eq '/iclock/cdata') {'OTHER_CDATA'} elseif ($endpoint -eq '/iclock/push') {'PUSH'} else {'OTHER'}
                $table = $q['table']; $safeTable = if ($table -match '^[A-Za-z][A-Za-z0-9_]{0,23}
                Send-Reply $ssl 503 'Retry'
            }
        } catch { Write-Host 'ADMS_REQUEST_FAILED (no payload displayed)' -ForegroundColor Yellow }
        finally { if ($ssl) { $ssl.Dispose() }; $client.Close() }
    }
    Write-Host "SUMMARY: connections=$hits attendance_batches=$logBatches format_valid_records=$validRows"
    if ($validRows -eq 0) { Write-Host 'RESULT: NO_VALID_ATTLOG' }
} catch { Write-Host ('TEST_ERROR: '+$_.Exception.GetBaseException().Message) }
finally {
    if ($listener) { $listener.Stop() }
    if ($cert) {
        try { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey -ErrorAction Stop }
        catch { Write-Host 'Temporary certificate cleanup needed.' }
    }
    Write-Host 'Test finished. No attendance stored or acknowledged. No payroll, firewall or trust settings changed.'
}
 })
                if ($cl.Count -ne 1 -or @($lines | Where-Object { $_ -match '^Transfer-Encoding:' }).Count -ne 0) { throw 'Unsupported options framing' }
                $length = [long](($cl[0] -split ':',2)[1].Trim())
                if ($length -lt 1 -or $length -gt 8192) { throw 'Unsupported options length' }
                $body = New-Object byte[] ([int]$length)
                $offset = 0
                try {
                    while ($offset -lt $length) {
                        $n = $ssl.Read($body,$offset,[int]($length-$offset))
                        if ($n -le 0) { throw 'Incomplete options' }
                        $offset += $n
                    }
                    $metadata = [Text.UTF8Encoding]::new($false,$true).GetString($body)
                    # Accept only compact key=value metadata, not enrollment templates or images.
                    if ($metadata -notmatch '^\s*~?[A-Za-z][A-Za-z0-9_~.-]{0,63}=' -or $metadata -match '(?i)(?:^|[,;\r\n\t])\s*(?:FP|FACE|BIOPHOTO|BIODATA|TMP|TEMPLATE|PHOTO|PIN|USER)\s*=') { throw 'Unsupported options content' }
                    Write-Host 'ADMS_DEVICE_OPTIONS_OK' -ForegroundColor Green
                    Send-Reply $ssl 200 'OK'
                } finally { [Array]::Clear($body,0,$body.Length); $metadata = $null }
            } elseif ($method -eq 'POST' -and $endpoint -eq '/iclock/cdata' -and $q['table'] -eq 'ATTLOG') {
                $logBatches++
                $cl = @($lines | Where-Object { $_ -match '^Content-Length:\s*[0-9]+$' })
                if ($cl.Count -ne 1 -or @($lines | Where-Object { $_ -match '^Transfer-Encoding:' }).Count -ne 0) { throw 'Unsupported body framing' }
                $length = [long](($cl[0] -split ':',2)[1].Trim())
                if ($length -lt 1 -or $length -gt 262144) { throw 'Unsupported body length' }
                $body = New-Object byte[] ([int]$length)
                $offset = 0
                while ($offset -lt $length) {
                    $n = $ssl.Read($body,$offset,[int]($length-$offset))
                    if ($n -le 0) { throw 'Incomplete body' }
                    $offset += $n
                }
                $utf8 = [Text.UTF8Encoding]::new($false,$true)
                $records = @($utf8.GetString($body) -split '\r?\n' | Where-Object { $_ -ne '' })
                $count = 0
                if ($records.Count -le 2000) {
                    foreach ($record in $records) {
                        if ($record -cmatch '^[0-9A-Za-z_-]{1,32}\t\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\t\d{1,3}\t\d{1,3}(?:\t\d{0,16}){0,4}$') { $count++ }
                    }
                }
                [Array]::Clear($body,0,$body.Length)
                if ($count -gt 0 -and $count -eq $records.Count) {
                    $validRows = $count
                    Write-Host "RESULT: ATTLOG_FORMAT_OK - records: $count" -ForegroundColor Green
                } else { Write-Host 'RESULT: ATTLOG_FORMAT_UNKNOWN' -ForegroundColor Yellow }
                # Deliberately do not acknowledge attendance. The device should retain/retry.
                Send-Reply $ssl 503 'Retry'
                $records = $null; $record = $null
            } else {
                $kind = if ($endpoint -eq '/iclock/registry') {'REGISTRY'} elseif ($endpoint -eq '/iclock/cdata') {'OTHER_CDATA'} elseif ($endpoint -eq '/iclock/push') {'PUSH'} else {'OTHER'}
                Write-Host "ADMS_UNSUPPORTED: $method $kind"
                Send-Reply $ssl 503 'Retry'
            }
        } catch { Write-Host 'ADMS_REQUEST_FAILED (no payload displayed)' -ForegroundColor Yellow }
        finally { if ($ssl) { $ssl.Dispose() }; $client.Close() }
    }
    Write-Host "SUMMARY: connections=$hits attendance_batches=$logBatches format_valid_records=$validRows"
    if ($validRows -eq 0) { Write-Host 'RESULT: NO_VALID_ATTLOG' }
} catch { Write-Host ('TEST_ERROR: '+$_.Exception.GetBaseException().Message) }
finally {
    if ($listener) { $listener.Stop() }
    if ($cert) {
        try { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey -ErrorAction Stop }
        catch { Write-Host 'Temporary certificate cleanup needed.' }
    }
    Write-Host 'Test finished. No records stored or acknowledged. No payroll, firewall or trust settings changed.'
}
) { $table } else { 'UNKNOWN_OR_ABSENT' }
                Write-Host "ADMS_UNSUPPORTED: $method $kind table=$safeTable"
                Send-Reply $ssl 503 'Retry'
            }
        } catch { Write-Host 'ADMS_REQUEST_FAILED (no payload displayed)' -ForegroundColor Yellow }
        finally { if ($ssl) { $ssl.Dispose() }; $client.Close() }
    }
    Write-Host "SUMMARY: connections=$hits attendance_batches=$logBatches format_valid_records=$validRows"
    if ($validRows -eq 0) { Write-Host 'RESULT: NO_VALID_ATTLOG' }
} catch { Write-Host ('TEST_ERROR: '+$_.Exception.GetBaseException().Message) }
finally {
    if ($listener) { $listener.Stop() }
    if ($cert) {
        try { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey -ErrorAction Stop }
        catch { Write-Host 'Temporary certificate cleanup needed.' }
    }
    Write-Host 'Test finished. No records stored or acknowledged. No payroll, firewall or trust settings changed.'
}
 })
                if ($cl.Count -ne 1 -or @($lines | Where-Object { $_ -match '^Transfer-Encoding:' }).Count -ne 0) { throw 'Unsupported options framing' }
                $length = [long](($cl[0] -split ':',2)[1].Trim())
                if ($length -lt 1 -or $length -gt 8192) { throw 'Unsupported options length' }
                $body = New-Object byte[] ([int]$length)
                $offset = 0
                try {
                    while ($offset -lt $length) {
                        $n = $ssl.Read($body,$offset,[int]($length-$offset))
                        if ($n -le 0) { throw 'Incomplete options' }
                        $offset += $n
                    }
                    $metadata = [Text.UTF8Encoding]::new($false,$true).GetString($body)
                    # Accept only compact key=value metadata, not enrollment templates or images.
                    if ($metadata -notmatch '^\s*~?[A-Za-z][A-Za-z0-9_~.-]{0,63}=' -or $metadata -match '(?i)(?:^|[,;\r\n\t])\s*(?:FP|FACE|BIOPHOTO|BIODATA|TMP|TEMPLATE|PHOTO|PIN|USER)\s*=') { throw 'Unsupported options content' }
                    Write-Host 'ADMS_DEVICE_OPTIONS_OK' -ForegroundColor Green
                    Send-Reply $ssl 200 'OK'
                } finally { [Array]::Clear($body,0,$body.Length); $metadata = $null }
            } elseif ($method -eq 'POST' -and $endpoint -eq '/iclock/cdata' -and $q['table'] -eq 'ATTLOG') {
                $logBatches++
                $cl = @($lines | Where-Object { $_ -match '^Content-Length:\s*[0-9]+$' })
                if ($cl.Count -ne 1 -or @($lines | Where-Object { $_ -match '^Transfer-Encoding:' }).Count -ne 0) { throw 'Unsupported body framing' }
                $length = [long](($cl[0] -split ':',2)[1].Trim())
                if ($length -lt 1 -or $length -gt 262144) { throw 'Unsupported body length' }
                $body = New-Object byte[] ([int]$length)
                $offset = 0
                while ($offset -lt $length) {
                    $n = $ssl.Read($body,$offset,[int]($length-$offset))
                    if ($n -le 0) { throw 'Incomplete body' }
                    $offset += $n
                }
                $utf8 = [Text.UTF8Encoding]::new($false,$true)
                $records = @($utf8.GetString($body) -split '\r?\n' | Where-Object { $_ -ne '' })
                $count = 0
                if ($records.Count -le 2000) {
                    foreach ($record in $records) {
                        if ($record -cmatch '^[0-9A-Za-z_-]{1,32}\t\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\t\d{1,3}\t\d{1,3}(?:\t\d{0,16}){0,4}$') { $count++ }
                    }
                }
                [Array]::Clear($body,0,$body.Length)
                if ($count -gt 0 -and $count -eq $records.Count) {
                    $validRows = $count
                    Write-Host "RESULT: ATTLOG_FORMAT_OK - records: $count" -ForegroundColor Green
                } else { Write-Host 'RESULT: ATTLOG_FORMAT_UNKNOWN' -ForegroundColor Yellow }
                # Deliberately do not acknowledge attendance. The device should retain/retry.
                Send-Reply $ssl 503 'Retry'
                $records = $null; $record = $null
            } else {
                $kind = if ($endpoint -eq '/iclock/registry') {'REGISTRY'} elseif ($endpoint -eq '/iclock/cdata') {'OTHER_CDATA'} elseif ($endpoint -eq '/iclock/push') {'PUSH'} else {'OTHER'}
                Write-Host "ADMS_UNSUPPORTED: $method $kind"
                Send-Reply $ssl 503 'Retry'
            }
        } catch { Write-Host 'ADMS_REQUEST_FAILED (no payload displayed)' -ForegroundColor Yellow }
        finally { if ($ssl) { $ssl.Dispose() }; $client.Close() }
    }
    Write-Host "SUMMARY: connections=$hits attendance_batches=$logBatches format_valid_records=$validRows"
    if ($validRows -eq 0) { Write-Host 'RESULT: NO_VALID_ATTLOG' }
} catch { Write-Host ('TEST_ERROR: '+$_.Exception.GetBaseException().Message) }
finally {
    if ($listener) { $listener.Stop() }
    if ($cert) {
        try { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey -ErrorAction Stop }
        catch { Write-Host 'Temporary certificate cleanup needed.' }
    }
    Write-Host 'Test finished. No records stored or acknowledged. No payroll, firewall or trust settings changed.'
}
