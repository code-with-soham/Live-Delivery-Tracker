# Run from any directory with PowerShell 7.4 or later.
$ErrorActionPreference = 'Stop'
$catalog = @{}
foreach ($name in 'openapi','socket-events','gps-policy','state-machine') {
    $catalog[$name] = Get-Content -Raw (Join-Path $PSScriptRoot "$name.json") | ConvertFrom-Json -AsHashtable
}
$api = $catalog.openapi
$socket = $catalog['socket-events']
$state = $catalog['state-machine']
function Check($condition, $label) {
    if (-not $condition) { throw "Contract check failed: $label" }
}
function Check-Refs($node, $root) {
    if ($node -is [System.Collections.IDictionary]) {
        if ($node.Contains('$ref')) {
            $target = $root
            foreach ($key in $node['$ref'].Substring(2).Split('/')) {
                Check ($target.Contains($key)) $node['$ref']
                $target = $target[$key]
            }
        }
        foreach ($child in $node.Values) { Check-Refs $child $root }
    } elseif ($node -is [array]) {
        foreach ($child in $node) { Check-Refs $child $root }
    }
}
foreach ($doc in $catalog.Values) { Check-Refs $doc $doc }
$ops = @($api.paths.Values | ForEach-Object { $_.Values } | ForEach-Object { $_.operationId })
Check (($ops | Sort-Object -Unique).Count -eq 27 -and $ops.Count -eq 27) 'REST operations'
Check ($socket.events.Count -eq 7 -and $state.states.Count -eq 9 -and $state.transitions.Count -eq 17) 'catalog inventory'
foreach ($edge in $state.transitions) {
    Check ($edge.from -in $state.states -and $edge.to -in $state.states -and $edge.from -notin $state.terminal) 'state transition'
}
function Example($label, $schema, $value, $expected, $definitions = @{}) {
    $root = @{'$defs'=$definitions; allOf=@($schema)}
    $actual = Test-Json -Json (ConvertTo-Json -Depth 50 -Compress -InputObject $value) -Schema (ConvertTo-Json -Depth 80 -Compress $root) -ErrorAction SilentlyContinue
    Check ($actual -eq $expected) $label
    Write-Output "PASS $label"
}
function ResponseData($op) {
    $op.responses['200'].content['application/json'].schema.properties.data
}
$id = '0123456789abcdef01234567'
$entry = @{orderId=$id; assignmentEpoch=1; assignedAt='2026-12-04T09:00:00Z'; endedAt='2026-12-04T09:01:00Z'; outcome='REJECTED'}
$history = ResponseData $api.paths['/partners/orders/history'].get
Check ($history.properties.items.items['$ref'] -eq '#/components/schemas/PartnerHistoryEntry') 'history binding'
Example 'former-partner summary' $api.components.schemas.PartnerHistoryEntry $entry $true
Example 'successor identity excluded' $api.components.schemas.PartnerHistoryEntry ($entry + @{partnerId=$id}) $false
$release = ResponseData $api.paths['/partners/orders/{id}/reject'].post
Check ($release['$ref'] -eq '#/components/schemas/ReleaseAck') 'reject binding'
Example 'release acknowledgement' $api.components.schemas.ReleaseAck @{orderId=$id;released=$true} $true
Example 'release excludes GPS' $api.components.schemas.ReleaseAck @{orderId=$id;released=$true;latestLocation=$null} $false
$ack = $socket.events['customer:tracking:join'].ack
$snapshot = @{orderId=$id;status='ASSIGNED';version=1;assignmentEpoch=1;trackingSeq=0;latestLocation=$null}
$point = @{latitude=0;longitude=0;accuracy=1;sampleAt=$entry.assignedAt;receivedAt=$entry.assignedAt;assignmentEpoch=1;trackingSeq=1;distanceMeters=12;distanceTarget='PICKUP'}
Example 'assigned status only' $ack @{ok=$true;data=$snapshot} $true $socket['$defs']
$snapshot.latestLocation=$point
Example 'assigned location denied' $ack @{ok=$true;data=$snapshot} $false $socket['$defs']
$snapshot.status='ACCEPTED'
$snapshot.trackingSeq=1
Example 'active location' $ack @{ok=$true;data=$snapshot} $true $socket['$defs']
foreach ($status in (@('PENDING') + $state.terminal)) {
    $snapshot.status=$status
    $snapshot.latestLocation=$null
    Example "$status join success excluded" $ack @{ok=$true;data=$snapshot} $false $socket['$defs']
}
$errorAck=@{ok=$false;error=@{code='INACTIVE_TRACKING';message='Tracking unavailable';requestId='test'}}
Example 'inactive error' $ack $errorAck $true $socket['$defs']
Example 'error excludes snapshot' $ack ($errorAck + @{data=$snapshot}) $false $socket['$defs']
Check ($api.paths['/auth/register'].post.responses.Contains('403')) 'registration closed response'
$logout = ResponseData $api.paths['/auth/logout'].post
Example 'session revoked acknowledgement' $logout @{revoked=$true} $true
Example 'logout excludes private session identifiers' $logout @{revoked=$true;jti='private'} $false
Check ($api.info.version -eq '0.3.0') 'session amendment version'
Check ($state.maxAssignmentsPerOrder -eq 20) 'assignment cap'
Write-Output 'PASS contract inventory, internal references, operation bindings and policy constants'
