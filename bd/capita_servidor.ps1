<#
  APS APP — Población capitada en el servidor (máquina virtual) (RN-231)
  -------------------------------------------------------------------------
  Desde la mudanza la base está en la máquina virtual y su PostgreSQL sólo
  escucha dentro de ella. Las bases de las EAPB siguen llegando al equipo de
  quien las recibe (correo, Descargas): la tarea de ese equipo, con
  «servidor» en su configuración, las revisa, las archiva allá y deja una
  copia en la carpeta compartida de aquí. Este script prepara la máquina
  virtual para recibirlas y cargarlas:

    1. C:\bases_eapb, con _AUTOMATICO\entrada, correo y por_revisar. Sólo la
       ven SYSTEM, los administradores y la cuenta que envía (traen
       documentos de identidad).
    2. La comparte como bases_eapb$ (oculta, cifrada), con permiso de
       cambio sólo para esa cuenta.
    3. bd\capita_automatica.local.json de la aplicación, apuntando a la base
       del .env (sólo se lee el servidor y el nombre de la base, nunca la
       clave).
    4. La tarea «Encuesta APS - poblacion capitada» como SYSTEM, cada 10
       minutos: la misma de bd\capita_automatica.ps1, con todos sus
       controles (cuántas personas trae contra la vigente, el mes, los
       regímenes) contra la base de aquí.
    5. Un ensayo: dice qué cargaría, sin escribir.

  Uso, en la máquina virtual, en PowerShell como administrador:
    powershell -ExecutionPolicy Bypass -File C:\EncuestaAPS\bd\capita_servidor.ps1 -Usuario 'SALUDLADERA\analisisdedatos'
    powershell -ExecutionPolicy Bypass -File C:\EncuestaAPS\bd\capita_servidor.ps1 -Quitar

  Después, en el equipo que envía, bd\capita_automatica.local.json lleva
    "servidor": "\\\\Prime.saludladera.gov.co\\bases_eapb$"
#>
param(
  [string]$Usuario,
  [string]$Carpeta = 'C:\bases_eapb',
  [string]$App = (Split-Path $PSScriptRoot),
  [string]$Recurso = 'bases_eapb$',
  [switch]$Quitar
)
$ErrorActionPreference = 'Stop'
$tarea = 'Encuesta APS - poblacion capitada'
function Fallar([string]$texto) { Write-Host $texto -ForegroundColor Red; exit 1 }

$esAdministrador = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
  ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esAdministrador) { Fallar 'Abra PowerShell como administrador.' }

if ($Quitar) {
  if (Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $tarea -Confirm:$false }
  if (Get-SmbShare -Name $Recurso -ErrorAction SilentlyContinue) { Remove-SmbShare -Name $Recurso -Force }
  Write-Host "Tarea y recurso compartido quitados. $Carpeta y lo archivado se conservan."
  exit 0
}

# --- Comprobaciones ------------------------------------------------------
if (-not $Usuario) { Fallar "Indique -Usuario 'DOMINIO\usuario': la cuenta del equipo que recibe las bases." }
foreach ($archivo in 'bd\capita_automatica.js', 'bd\capita_automatica.ps1', 'bd\cargar_poblacion_capitada.js', '.env') {
  if (-not (Test-Path (Join-Path $App $archivo))) { Fallar "No se encuentra $archivo en $App." }
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fallar 'No se encuentra Node.js (node).' }
try {
  $sid = (New-Object Security.Principal.NTAccount $Usuario).Translate([Security.Principal.SecurityIdentifier]).Value
} catch {
  Fallar "No se reconoce la cuenta $Usuario. ¿Esta máquina está en el dominio?"
}
$administradores = (New-Object Security.Principal.SecurityIdentifier 'S-1-5-32-544').Translate([Security.Principal.NTAccount]).Value

# --- 1. Carpeta, con permisos sólo para quien debe -----------------------
foreach ($c in 'correo', 'entrada', 'por_revisar') {
  New-Item -ItemType Directory -Force -Path (Join-Path $Carpeta "_AUTOMATICO\$c") | Out-Null
}
& icacls $Carpeta /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "*$($sid):(OI)(CI)M" | Out-Null
if ($LASTEXITCODE -ne 0) { Fallar "No se pudieron poner los permisos de $Carpeta." }
# Lo que ya hubiera adentro toma los permisos de la carpeta.
& icacls (Join-Path $Carpeta '*') /reset /T /C /Q | Out-Null
Write-Host "1. $Carpeta lista: la ven SYSTEM, $administradores y $Usuario."

# --- 2. Recurso compartido, oculto y cifrado -----------------------------
if (Get-SmbShare -Name $Recurso -ErrorAction SilentlyContinue) { Remove-SmbShare -Name $Recurso -Force }
New-SmbShare -Name $Recurso -Path $Carpeta -ChangeAccess $Usuario -FullAccess $administradores -EncryptData $true `
  -FolderEnumerationMode AccessBased -Description 'Encuesta APS: bases de poblacion capitada' | Out-Null
Write-Host "2. Compartida como \\$([Net.Dns]::GetHostEntry('').HostName)\$Recurso (cifrada), con cambio sólo para $Usuario."

# --- 3. Configuración de la tarea ----------------------------------------
Push-Location $App
try {
  $destino = (& node -e "require('dotenv').config({path:'.env',quiet:true});const c=process.env.DATABASE_URL||process.env.POSTGRES_URL;if(!c)process.exit(2);const u=new URL(c);console.log(u.hostname+u.pathname)" | Out-String).Trim()
} finally { Pop-Location }
if ($LASTEXITCODE -ne 0 -or -not $destino) { Fallar 'El .env de la aplicación no tiene DATABASE_URL.' }
$config = [ordered]@{
  carpeta = $Carpeta
  baseEsperada = $destino
  remitentes = @()
  caidaMaxima = 0.2
  aumentoMaximo = 0.35
  correo = $false
}
$rutaConfig = Join-Path $App 'bd\capita_automatica.local.json'
$config | ConvertTo-Json | Set-Content -LiteralPath $rutaConfig -Encoding UTF8
Write-Host "3. Configuración en $rutaConfig (base $destino)."

# --- 4. Tarea programada como SYSTEM -------------------------------------
$powershell = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$script = Join-Path $App 'bd\capita_automatica.ps1'
$accion = New-ScheduledTaskAction -Execute $powershell -WorkingDirectory $App -Argument ('-NoProfile -ExecutionPolicy Bypass -File "' + $script + '"')
$cuando = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 10)
$opciones = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 25)
$quien = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger $cuando -Settings $opciones -Principal $quien `
  -Description 'Encuesta APS: carga las bases de poblacion capitada que llegan a C:\bases_eapb\_AUTOMATICO\entrada' -Force | Out-Null
Write-Host "4. Tarea «$tarea»: cada 10 minutos, como SYSTEM."

# --- 5. Ensayo -----------------------------------------------------------
Write-Host '5. Ensayo (no escribe nada):'
& $powershell -NoProfile -ExecutionPolicy Bypass -File $script -Ensayo
if ($LASTEXITCODE -ne 0) { Fallar 'El ensayo falló: revise el mensaje de arriba.' }
Write-Host ''
Write-Host 'Listo. En el equipo que envía, agregue a bd\capita_automatica.local.json:' -ForegroundColor Green
Write-Host ('  "servidor": "\\\\' + [Net.Dns]::GetHostEntry('').HostName + '\\' + $Recurso + '"')
