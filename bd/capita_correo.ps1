<#
  APS APP — Sacar del correo los adjuntos que pueden ser bases de población
  ----------------------------------------------------------------------------
  Usa el Outlook de escritorio (clásico) con la cuenta que la persona agregó en
  él: aquí no hay claves ni permisos guardados. Sólo lee: no marca, mueve,
  responde ni borra mensajes.

    powershell -File bd\capita_correo.ps1              guarda los adjuntos
    powershell -File bd\capita_correo.ps1 -Descubrir   sólo lista de quién y qué
                                                       adjuntos hay, sin guardar

  Mira la bandeja de entrada y sus subcarpetas, desde la fecha «desde» de la
  configuración. Guarda únicamente adjuntos xlsx, csv, txt o zip de remitentes
  autorizados, cada uno con su .datos.json (remitente, asunto, llegada). Qué es
  de verdad una base lo decide bd/capita_automatica.js por sus columnas.
#>
param([string]$Config = (Join-Path $PSScriptRoot 'capita_automatica.local.json'), [switch]$Descubrir)
$ErrorActionPreference = 'Stop'

$c = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
$raiz = Join-Path $c.carpeta '_AUTOMATICO'
$destino = Join-Path $raiz 'correo'
New-Item -ItemType Directory -Force -Path $destino | Out-Null
$archivoVistos = Join-Path $raiz 'vistos.txt'
$vistos = New-Object 'System.Collections.Generic.HashSet[string]'
if (Test-Path -LiteralPath $archivoVistos) { Get-Content -LiteralPath $archivoVistos | ForEach-Object { [void]$vistos.Add($_) } }

# Sin cuenta, abrir Outlook mostraría su asistente: se detiene antes.
if (-not (Get-ChildItem 'HKCU:\Software\Microsoft\Office\16.0\Outlook\Profiles' -ErrorAction SilentlyContinue)) {
  Write-Output 'SIN_CUENTA'
  exit 2
}

$autorizados = @($c.remitentes | ForEach-Object { "$_".Trim().ToLower() } | Where-Object { $_ })
function Autorizado([string]$remitente) {
  $r = $remitente.ToLower()
  if ($r -notmatch '^[^@\s]+@[^@\s]+$') { return $false }
  $dominio = $r.Substring($r.IndexOf('@'))
  return ($autorizados -contains $r) -or ($autorizados -contains $dominio)
}

# En Exchange el remitente interno llega como una ruta X500, no como correo.
function Remitente($m) {
  try {
    if ($m.SenderEmailType -eq 'EX') {
      $u = $m.Sender.GetExchangeUser()
      if ($u) { return "$($u.PrimarySmtpAddress)" }
    }
    return "$($m.SenderEmailAddress)"
  } catch { return '' }
}

$yaAbierto = [bool](Get-Process OUTLOOK -ErrorAction SilentlyContinue)
$outlook = New-Object -ComObject Outlook.Application
try {
  $sesion = $outlook.GetNamespace('MAPI')
  $sesion.Logon('', '', $false, $false)
  $almacen = $null
  if ($c.cuenta) {
    foreach ($a in $sesion.Accounts) { if ("$($a.SmtpAddress)" -eq "$($c.cuenta)") { $almacen = $a.DeliveryStore } }
    if (-not $almacen) { throw "Outlook no tiene la cuenta de la configuración." }
  } else { $almacen = $sesion.DefaultStore }

  # Recién abierto todavía no ha bajado lo nuevo.
  $sesion.SendAndReceive($false)
  if (-not $yaAbierto) { Start-Sleep -Seconds 60 } else { Start-Sleep -Seconds 10 }

  $desde = [datetime]::ParseExact("$($c.desde)", 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)
  $script:guardados = 0
  $lista = New-Object System.Collections.ArrayList

  function Recorrer($carpeta) {
    # Por número y no con foreach: Items no deja soltar cada mensaje.
    $filtro = '@SQL="urn:schemas:httpmail:hasattachment" = 1 AND "urn:schemas:httpmail:datereceived" >= ''' +
      $desde.ToUniversalTime().ToString('yyyy-MM-dd HH:mm') + ''''
    $mensajes = $carpeta.Items.Restrict($filtro)
    for ($n = 1; $n -le $mensajes.Count; $n++) {
      $m = $mensajes.Item($n)
      if ($m.Class -ne 43) { continue }
      $remitente = Remitente $m
      $permitido = Autorizado $remitente
      if (-not $Descubrir -and -not $permitido) { continue }
      for ($k = 1; $k -le $m.Attachments.Count; $k++) {
        $adj = $m.Attachments.Item($k)
        if ($adj.Type -ne 1) { continue }
        $nombre = "$($adj.FileName)"
        if ($nombre -notmatch '\.(xlsx|csv|txt|zip)$' -or $adj.Size -lt 10KB -or $adj.Size -gt 100MB) { continue }
        if ($Descubrir) {
          [void]$lista.Add([pscustomobject]@{ Llegada = $m.ReceivedTime.ToString('yyyy-MM-dd'); Remitente = $remitente
            Archivo = $nombre; KB = [int]($adj.Size / 1KB); Autorizado = $permitido })
          continue
        }
        $clave = "$($m.EntryID)|$k"
        $sha = [Security.Cryptography.SHA256]::Create()
        $huella = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($clave))).Replace('-', '').Substring(0, 32)
        if ($vistos.Contains($huella)) { continue }
        $extension = [IO.Path]::GetExtension($nombre).ToLower()
        $ruta = Join-Path $destino ($huella + $extension)
        # El .datos.json va primero: un archivo sin él no tendría remitente.
        $datos = @{ remitente = $remitente; asunto = "$($m.Subject)"; nombre = $nombre; recibido = $m.ReceivedTime.ToString('yyyy-MM-dd') }
        [IO.File]::WriteAllText($ruta + '.datos.json', ($datos | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
        $adj.SaveAsFile($ruta)
        Add-Content -LiteralPath $archivoVistos -Value $huella
        [void]$vistos.Add($huella)
        $script:guardados++
      }
    }
    foreach ($sub in $carpeta.Folders) { Recorrer $sub }
  }
  Recorrer $almacen.GetDefaultFolder(6)

  if ($Descubrir) { $lista | Sort-Object Llegada -Descending | Format-Table -AutoSize | Out-String -Width 220 | Write-Output }
  else { Write-Output "Adjuntos guardados: $script:guardados" }
} finally {
  if (-not $yaAbierto) { try { $outlook.Quit() } catch { } }
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($outlook)
}
