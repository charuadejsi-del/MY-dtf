# Local, non-persistent ADMS protocol diagnostic. No attendance ACK, no payroll.
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
function Get-FieldType([string]$value) {
    if ($value.Length -eq 0) { return 'EMPTY' }
    if ($value -cmatch '^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$') { return 'DATETIME' }
    if ($value -cmatch '^\d+$') { return 'UINT' }
    if ($value -cmatch '^[+-]\d+$') { return 'SIGNED' }
    if ($value -cmatch '^[0-9A-Za-z_-]{1,32}$') { return 'TOKEN' }
    if ($value -match '^(?:PIN|Time|DateTime|Status|Verify|Verified|WorkCode|Reserve|Mask|Temperature|Index|EventType)=') { return ('KEY_' + ($value -split '=',2)[0].ToUpperInvariant()) }
    if ($value -match '^[A-Za-z][A-Za-z0-9_]{0,30}=') { return 'OTHER_KEYVALUE' }
    return 'OTHER'
}
function Show-AttendanceShape([string[]]$rows) {
    Write-Host ('BATCH_ROWS=' + $rows.Count)
    $shapes = @{}
    foreach ($row in ($rows | Select-Object -First 20)) {
        $clean = $row.TrimEnd([char]13)
        $fields = @([regex]::Split($clean,'\t'))
        $types = @($fields | Select-Object -First 24 | ForEach-Object { Get-FieldType $_ })
        $shape = 'COLS=' + $fields.Count + ' TYPES=' + ($types -join ',')
        if ($fields.Count -eq 1) {
            $shape += ' SEMICOLONS=' + ([regex]::Matches($clean,';').Count) + ' COMMAS=' + ([regex]::Matches($clean,',').Count) + ' EQUALS=' + ([regex]::Matches($clean,'=').Count)
        }
        $shapes[$shape] = 1
    }
    foreach ($shape in ($shapes.Keys | Sort-Object)) { Write-Host $shape }
}

if ($SelfTest) {
    $sample = '123'+[char]9+'2026-12-18 08:00:00'+[char]9+'0'+[char]9+'-1'+[char]9+'MASK=0'+[char]9
    $result = & { Show-AttendanceShape @($sample) } 6>&1 | Out-String
    if ($result -notmatch 'COLS=6 TYPES=UINT,DATETIME,UINT,SIGNED,KEY_MASK,EMPTY' -or $result -match '123|2026-12-18') { throw 'Shape redaction self-test failed' }
    Write-Host 'SHAPE_SELFTEST_OK'; return
}

$serial = (Read-Host 'Enter the terminal serial number (SN)').Trim()
if ($serial -notmatch '^[A-Za-z0-9]{6,32}$') { throw 'Invalid serial' }
$secretPin = Read-Host 'Enter your own test employee ID (hidden)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secretPin)
try { $testPin = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secretPin.Dispose() }
if ($testPin -notmatch '^\d{1,32}$') { throw 'Invalid test employee ID' }
$testPin = $testPin.TrimStart('0')
$seen = @{}
$first = $null
$second = $null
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
    $started = Get-Date
    Write-Host 'DIRECTION TEST READY - select ENTREE on terminal, then punch once. 180 seconds maximum.'
    $deadline = [DateTime]::UtcNow.AddSeconds(180)
    while ([DateTime]::UtcNow -lt $deadline -and $hits -lt 40 -and $null -eq $second) {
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
                $cl = @($lines | Where-Object { $_ -match '^Content-Length:\s*[0-9]+$' })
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
                        if ($record -cmatch '^\d{1,32}\t\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\t\d{1,3}\t\d{1,3}(?:\t\d{1,16}){6}\t$') {
                            $fields = [regex]::Split($record,'\t')
                            $dt = [datetime]::MinValue
                            if ([datetime]::TryParseExact($fields[1],'yyyy-MM-dd HH:mm:ss',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::None,[ref]$dt) -and $dt.Year -ge 2000 -and $dt -le (Get-Date).AddDays(1)) {
                                $count++
                                if ($fields[0].TrimStart('0') -ceq $testPin -and $dt -ge $started.AddSeconds(-2) -and $dt -le (Get-Date).AddSeconds(5)) {
                                    $eventKey = $dt.Ticks.ToString()
                                    if (-not $seen.ContainsKey($eventKey)) {
                                        $seen[$eventKey] = 1
                                        if ($null -eq $first) {
                                            $first = @{at=$dt; status=$fields[2]; verify=$fields[3]}
                                            Write-Host ('ENTREE_SAMPLE: C3=' + $first.status + ' C4=' + $first.verify) -ForegroundColor Green
                                            Write-Host 'Now select SORTIE on terminal, then punch once.'
                                        } elseif ($null -eq $second -and $dt -gt $first.at -and $dt -ge $first.at.AddSeconds(2)) {
                                            $second = @{at=$dt; status=$fields[2]; verify=$fields[3]}
                                            Write-Host ('SORTIE_SAMPLE: C3=' + $second.status + ' C4=' + $second.verify) -ForegroundColor Green
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                Write-Host ('VALID_ROWS=' + $count + '/' + $records.Count)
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
                $table = $q['table']
                $safeTable = if ($table -match '^[A-Za-z][A-Za-z0-9_]{0,23}$') { $table } else { 'UNKNOWN_OR_ABSENT' }
                Write-Host "ADMS_UNSUPPORTED: $method $kind table=$safeTable"
                Send-Reply $ssl 503 'Retry'
            }
        } catch { Write-Host 'ADMS_REQUEST_FAILED (no payload displayed)' -ForegroundColor Yellow }
        finally { if ($ssl) { $ssl.Dispose() }; $client.Close() }
    }
    Write-Host "SUMMARY: connections=$hits attendance_batches=$logBatches format_valid_records=$validRows"
    if ($null -eq $first -or $null -eq $second) { Write-Host 'RESULT: DIRECTION_INCOMPLETE' } elseif ($first.status -eq $second.status) { Write-Host 'RESULT: SAME_C3_NEEDS_REVIEW' } else { Write-Host 'RESULT: DISTINCT_C3_NEEDS_CONFIRMATION' }
} catch { Write-Host ('TEST_ERROR: '+$_.Exception.GetBaseException().Message) }
finally {
    if ($listener) { $listener.Stop() }
    if ($cert) {
        try { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey -ErrorAction Stop }
        catch { Write-Host 'Temporary certificate cleanup needed.' }
    }
    $testPin = $null; $first = $null; $second = $null; $seen.Clear()
    Write-Host 'Test finished. No attendance stored or acknowledged. No payroll, firewall or trust settings changed.'
}
