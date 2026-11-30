<#
  APS APP — Bases de población capitada: del correo a la base de datos (RN-231)
  ----------------------------------------------------------------------------
  Lo que corre la tarea programada: saca los adjuntos (capita_correo.ps1), los
  si la configuración dice correo: true; mira también Descargas y entrada), los
  reconoce, revisa, archiva y carga (capita_automatica.js), y avisa en pantalla
  sólo si cargó algo, si algo quedó por revisar o si falló.

    powershell -File bd\capita_automatica.ps1            carga
    powershell -File bd\capita_automatica.ps1 -Ensayo    no archiva ni carga
    powershell -File bd\capita_automatica.ps1 -Instalar  crea la tarea: cada 30
                                                         minutos, con su sesión
    powershell -File bd\capita_automatica.ps1 -Quitar    la borra
#>
param([switch]$Ensayo, [switch]$Instalar, [switch]$Quitar, [string]$Config = (Join-Path $PSScriptRoot 'capita_automatica.local.json'))
$ErrorActionPreference = 'Stop'
$tarea = 'Encuesta APS - poblacion capitada'

if ($Quitar) { Unregister-ScheduledTask -TaskName $tarea -Confirm:$false; Write-Output 'Tarea borrada.'; exit 0 }
if ($Instalar) {
  # conhost --headless: sin la ventana negra cada media hora.
  $accion = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" -WorkingDirectory (Split-Path $PSScriptRoot) -Argument ('--headless "' +
    "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" + '" -NoProfile -ExecutionPolicy RemoteSigned -File "' + $PSCommandPath + '"')
  $cuando = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 30)
  $opciones = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 25) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  $quien = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger $cuando -Settings $opciones -Principal $quien -Force | Out-Null
  Write-Output 'Tarea creada: cada 30 minutos con su sesión abierta.'
  exit 0
}

function Avisar([string]$titulo, [string]$texto) {
  try {
    [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    $x = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
    $t = $x.GetElementsByTagName('text')
    [void]$t.Item(0).AppendChild($x.CreateTextNode($titulo))
    [void]$t.Item(1).AppendChild($x.CreateTextNode($texto))
    $app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $x))
  } catch { }
}

$c = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
$bitacora = Join-Path $c.carpeta '_AUTOMATICO\bitacora.txt'
New-Item -ItemType Directory -Force -Path (Split-Path $bitacora) | Out-Null
function Anotar($texto) { Add-Content -LiteralPath $bitacora -Encoding UTF8 -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm') + '  ' + $texto) }
# Un mismo problema se avisa una vez al día, no cada media hora.
function AvisarFalla([string]$texto) {
  Anotar $texto
  $marca = Join-Path $c.carpeta '_AUTOMATICO\ultima_falla.txt'
  $hoy = (Get-Date -Format 'yyyy-MM-dd') + ' ' + $texto
  if (-not (Test-Path -LiteralPath $marca) -or (Get-Content -LiteralPath $marca -Raw -Encoding UTF8).Trim() -ne $hoy.Trim()) {
    Set-Content -LiteralPath $marca -Encoding UTF8 -Value $hoy
    Avisar 'Población capitada: hay que revisar' $texto
  }
}

$ErrorActionPreference = 'Continue'
if ($c.correo) {
$correo = (& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $PSScriptRoot 'capita_correo.ps1') -Config $Config 2>&1 | Out-String).Trim()
if ($LASTEXITCODE -eq 2) { AvisarFalla 'Outlook no tiene una cuenta: no se revisó el correo.' }
elseif ($LASTEXITCODE -ne 0) { AvisarFalla 'No se pudo revisar el correo. Abra Outlook y compruebe que no pida la contraseña.'; Anotar $correo }
}

[Console]::OutputEncoding = [Text.Encoding]::UTF8
$argumentos = @('--max-old-space-size=6000', (Join-Path $PSScriptRoot 'capita_automatica.js'), '--config', $Config)
if (-not $Ensayo) { $argumentos += '--cargar' }
$salida = (& node $argumentos 2>&1 | Out-String).Trim()
$codigo = $LASTEXITCODE
Write-Output $salida
if ($codigo -ne 0) { AvisarFalla ('No se pudieron procesar las bases: ' + $salida); exit 1 }
if ($salida -notmatch '^Nada pendiente') { Anotar $salida }
$cargadas = @($salida -split "\r?\n" | Where-Object { $_ -match '^\[cargada\]' })
$porRevisar = @($salida -split "\r?\n" | Where-Object { $_ -match '^\[por revisar\]' })
if ($cargadas.Count) { Avisar 'Población capitada actualizada' (($cargadas | ForEach-Object { ($_ -split ' — ', 2)[1] }) -join '. ') }
if ($porRevisar.Count) { Avisar 'Población capitada: hay que revisar' (($porRevisar | ForEach-Object { ($_ -split ' — ', 2)[1] }) -join '. ') }
exit 0
